import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const RELEASES_URL = 'https://api.github.com/repos/lvxworld/lvx-in-radio/releases/latest';
const RELEASE_PAGE = 'https://github.com/lvxworld/lvx-in-radio/releases/';
const VERSION = /^\d+\.\d+\.\d+$/;

/** Versions have three numeric components; development builds may lead the latest release. */
export function isNewer(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !VERSION.test(a) || !VERSION.test(b)) return false;
  const left = a.split('.').map(BigInt), right = b.split('.').map(BigInt);
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] > right[i];
  return false;
}

function parseRelease(value) {
  const tag = typeof value?.tag_name === 'string' ? /^v(\d+\.\d+\.\d+)$/.exec(value.tag_name) : null;
  if (!tag || typeof value.html_url !== 'string' || !value.html_url.startsWith(RELEASE_PAGE)) return null;
  try {
    const url = new URL(value.html_url).href;
    // URL normalization must not let dot segments escape the approved repository path.
    return url.startsWith(RELEASE_PAGE) ? { version: tag[1], url } : null;
  } catch { return null; }
}

/** Announces releases only; owns the daily check and the listener's persistent Later choice. */
export class UpdateCheck extends EventEmitter {
  #current; #path; #url; #fetch; #intervalMs;
  #dismissed = null; #release = null; #timer = null; #checking = null;
  #saving = Promise.resolve();
  #abort = new AbortController(); #closed = false; #snapshot;

  constructor({ current, path, url = RELEASES_URL, fetch = globalThis.fetch, intervalMs = 86_400_000 }) {
    super();
    this.#current = current; this.#path = path; this.#url = url; this.#fetch = fetch; this.#intervalMs = intervalMs;
    this.#snapshot = { available: false, current };
  }

  async load() {
    this.#dismissed = null;
    try {
      const state = JSON.parse(await readFile(this.#path, 'utf8'));
      if (typeof state?.dismissed === 'string' && VERSION.test(state.dismissed)) this.#dismissed = state.dismissed;
    } catch { /* Missing or corrupt state means no version was dismissed. */ }
    this.#sync();
  }

  #sync() {
    if (this.#closed) return;
    const release = this.#release;
    const available = !!release && isNewer(release.version, this.#current) && (!this.#dismissed || isNewer(release.version, this.#dismissed));
    const next = { available, ...(available ? release : {}), current: this.#current };
    if (JSON.stringify(next) === JSON.stringify(this.#snapshot)) return;
    this.#snapshot = next;
    this.emit('change');
  }

  start() {
    if (this.#closed || this.#timer) return;
    void this.check();
    this.#timer = setInterval(() => { void this.check(); }, this.#intervalMs);
    this.#timer.unref();
  }

  check() {
    if (this.#closed) return Promise.resolve();
    this.#checking ??= this.#request().finally(() => { this.#checking = null; });
    return this.#checking;
  }

  async #request() {
    try {
      const response = await this.#fetch(this.#url, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.any([this.#abort.signal, AbortSignal.timeout(10_000)]),
      });
      if (!response.ok) return;
      const release = parseRelease(await response.json());
      if (this.#closed) return;
      this.#release = release;
      this.#sync();
    } catch { /* Offline, timeout, rate limit and unreadable responses are silent. */ }
  }

  snapshot() { return { ...this.#snapshot }; }

  async dismiss(version) {
    if (typeof version !== 'string' || !VERSION.test(version)) throw new TypeError('Invalid update version');
    const saved = this.#saving.then(() => this.#saveDismissal(version));
    this.#saving = saved.catch(() => {});
    return saved;
  }

  async #saveDismissal(version) {
    if (this.#dismissed && !isNewer(version, this.#dismissed)) return;
    await mkdir(dirname(this.#path), { recursive: true });
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify({ dismissed: version }));
      await rename(temporary, this.#path);
    } finally { await rm(temporary, { force: true }); }
    this.#dismissed = version;
    this.#sync();
  }

  close() {
    this.#closed = true;
    clearInterval(this.#timer); this.#timer = null;
    this.#abort.abort();
  }
}
