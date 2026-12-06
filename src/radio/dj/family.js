// A deliberately small deny list for Christmas radio, in addition to the writer brief.
// Whole words and phrases avoid rejecting harmless words such as "shell" or "bright".
const DENIED = [
  'naughty', 'nice list', 'watching you', 'watch you', 'i can see you', 'we can see you',
  'i see you', 'we see you', 'i know where', 'we know where', 'while you sleep', 'when you sleep',
  'keeping an eye on you', 'i know if', 'we know if', 'bring you', 'bringing you', 'send you', 'sending you',
  'your name', 'your age', 'how old', 'address', 'where do you live', 'where you live',
  'where are you', 'phone number', 'your birthday', 'your school', 'your password',
  'gift', 'gifts', 'present', 'presents', 'buy', 'purchase', 'purchases', 'shop', 'shopping',
  'a toy', 'toys', 'reward', 'rewards',
  'discount', 'sale', 'sponsored', 'brand', 'brands', 'amazon', 'apple', 'disney', 'nike',
  'coca cola', 'coke', 'pepsi', 'lego', 'barbie', 'mcdonalds', "mcdonald's", 'tiktok', 'youtube',
  'scary', 'scared', 'frighten', 'frightening', 'monster', 'monsters', 'ghost', 'ghosts',
  'kill', 'killing', 'murder', 'dead', 'death', 'blood', 'bloody', 'violence', 'violent',
  'gun', 'guns', 'weapon', 'weapons', 'fight', 'fighting', 'sex', 'sexual', 'porn', 'naked',
  'alcohol', 'beer', 'wine', 'drunk', 'drugs', 'cocaine', 'cannabis', 'suicide',
  'fuck', 'fucking', 'shit', 'bullshit', 'bitch', 'bastard', 'asshole', 'damn', 'hell',
  'go', 'click', 'visit', 'download', 'subscribe', 'sign up', 'head to', 'come over',
  'meet me', 'meet us', 'follow me', 'follow us', 'tell me', 'tell us', 'send me', 'send us',
  'share your', 'leave your', 'take a', 'put on', 'turn on', 'turn up', 'turn off',
  'you should', 'you must', 'you need to',
];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const denied = new RegExp(`(?<![\\p{L}\\p{N}])(?:${DENIED.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'iu');

export function familySafe(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  const normalized = text.normalize('NFKC').replace(/[’‘]/g, "'").replace(/[-‐‑‒–—]/g, ' ').replace(/\s+/g, ' ');
  return !denied.test(normalized);
}
