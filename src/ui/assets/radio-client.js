/** Browser side of the local radio API. */
window.LvxRadio = {
  async post(path, body) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      const error = new Error(failure.error || 'The request failed');
      error.status = response.status; error.body = failure;   // a refusal may carry a machine-readable reason
      throw error;
    }
    return response.status === 204 ? null : response.json();
  },

  tune(config, options = {}) {
    return this.post('/api/tune', { config, ...options });
  },

  prepare(config, identity) {
    return this.post('/api/prepare', { config, identity });
  },

  cancelPreparation() {
    return this.post('/api/prepare/cancel', {});
  },

  generateNow(trackId) {
    return this.post('/api/generate-now', { trackId });
  },

  dismissArrival() {
    return this.post('/api/arrival/dismiss', {});
  },

  cancelJob() {
    return this.post('/api/job/cancel', {});
  },

  renameStation(id, name) {
    return this.post('/api/station/name', { id, name });
  },

  steer(config) {
    return this.post('/api/steer', { config });
  },

  playback(state) {
    return this.post('/api/playback', state);
  },
  liveSettings(settings) { return this.post('/api/live/settings', settings); },
  refreshStations() { return this.post('/api/live/refresh', {}); },
  playbackError(trackId, mediaKey) { return this.post('/api/playback/error', { trackId, mediaKey }); },

  feedback(trackId, type) {
    return this.post('/api/feedback', { trackId, type });
  },

  deleteSong(trackId) { return this.post('/api/songs/delete', { trackId }); },

  setGeneration(enabled) {
    return this.post('/api/generation', { enabled });
  },

  async setupStatus() {
    const response = await fetch('/api/setup');
    return response.json();
  },

  downloadModel(acceptLicense) { return this.post('/api/setup/download', { acceptLicense }); },
  pauseModel() { return this.post('/api/setup/pause', {}); },

  async engineStatus() {
    const response = await fetch('/api/engine');
    return response.json();
  },

  async gpuPercent() {
    const response = await fetch('/api/gpu');
    return (await response.json()).percent;
  },

  /** Calls `listener` with each station snapshot. Returns the unsubscribe. */
  subscribe(listener) {
    const events = new EventSource('/api/events');
    events.onmessage = (event) => listener(JSON.parse(event.data));
    return () => events.close();
  },

  audioUrl(trackId, mediaKey) {
    return `/audio/${trackId}${mediaKey ? '?v=' + encodeURIComponent(mediaKey) : ''}`;
  },
};
