import { cities } from './cities.js';

const CYR = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '',
  ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'x',
};

/** One spelling for Uzbek Latin/Cyrillic, Russian and English: "Бухара", "Bukhara" and "Buhara" all meet. */
export function fold(text) {
  return text.toLowerCase()
    .replace(/[а-яёўқғҳ]/g, (c) => CYR[c] ?? '')
    .replace(/[ʻʼ‘’'`´]/g, '')
    .replace(/kh/g, 'x')
    .replace(/(?<![sc])h/g, 'x')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1]));
    }
    prev = cur;
  }
  return prev[b.length];
}

const names = cities.flatMap((city) =>
  [...new Set([...Object.values(city.name), ...city.alt].map(fold))].map((name) => ({ name, city })));

function matchCity(word) {
  const exact = names.find((n) => n.name === word);
  if (exact) return { city: exact.city, score: 0 };
  let best = null;
  for (const n of names) {
    const allowed = n.name.length >= 8 ? 2 : n.name.length >= 5 ? 1 : 0;
    if (!allowed || word.length < 5) continue;
    const d = editDistance(word, n.name);
    if (d <= allowed && (!best || d < best.score)) best = { city: n.city, score: d };
  }
  return best;
}

const MONTHS = ['yanv|jan', 'fev|feb', 'mart|march', 'apr', 'may', 'iyun|june', 'iyul|july', 'avg|aug', 'sen', 'okt|oct', 'noy|nov', 'dek|dec'];
const monthOf = (w) => MONTHS.findIndex((m) => new RegExp(`^(${m})`).test(w)) + 1;

export const tashkentToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(now);
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function validDate(iso) {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}
const pad = (n) => String(n).padStart(2, '0');

/** Pulls a date out of the text. Returns { date, rest }. */
function takeDate(raw, today) {
  const withYear = (y, m, d) => {
    if (y) return `${y}-${pad(m)}-${pad(d)}`;
    const iso = `${today.slice(0, 4)}-${pad(m)}-${pad(d)}`;
    return iso < today ? `${Number(today.slice(0, 4)) + 1}-${pad(m)}-${pad(d)}` : iso;
  };
  let m = raw.match(/\b(\d{4})-(\d\d)-(\d\d)\b/);
  if (m) return { date: m[0], rest: raw.replace(m[0], ' ') };
  m = raw.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?(?!\d)/);
  if (m) return { date: withYear(m[3], m[2], m[1]), rest: raw.replace(m[0], ' ') };

  const text = fold(raw);
  for (const [re, days] of [
    [/\b(indin(ga)?|poslezavtra|(the )?day after tomorrow)\b/, 2],
    [/\b(ertaga|zavtra|tomorrow)\b/, 1],
    [/\b(bugun(ga)?|segodnya|today)\b/, 0],
  ]) if (re.test(text)) return { date: addDays(today, days), rest: text.replace(re, ' ') };

  const words = text.split(' ');
  for (let i = 0; i < words.length; i++) {
    const month = monthOf(words[i]);
    if (!month) continue;
    for (const j of [i - 1, i + 1]) {
      const day = words[j]?.match(/^(\d{1,2})(st|nd|rd|th)?$/)?.[1];
      if (day) return { date: withYear(null, month, day), rest: words.filter((_, k) => k !== i && k !== j).join(' ') };
    }
  }
  return { date: null, rest: raw };
}

/** "Toshkent - Shahrisabz ertaga" → { from, to, date }. from/to are null when not recognised. */
export function parseQuery(raw, today = tashkentToday()) {
  const { date, rest } = takeDate(raw, today);
  const words = fold(rest).split(' ').filter(Boolean);
  const found = [];
  for (let i = 0; i < words.length && found.length < 2; i++) {
    const options = [];
    for (const size of [2, 1]) {
      if (i + size > words.length) continue;
      const text = words.slice(i, i + size).join(' ');
      const direct = matchCity(text);
      if (direct) options.push({ ...direct, size, isFrom: false });
      const suffix = text.match(/^(.{3,})(dan|tan|ga|ka|qa)$/);
      const stem = suffix && matchCity(suffix[1]);
      if (stem) options.push({ ...stem, size, isFrom: /[dt]an/.test(suffix[2]) });
    }
    options.sort((a, b) => a.score - b.score || b.size - a.size);
    const hit = options[0];
    if (!hit) continue;
    if (/^(iz|from|s)$/.test(words[i - 1] || '')) hit.isFrom = true;
    found.push(hit);
    i += hit.size - 1;
  }
  let [a, b] = found;
  if (b?.isFrom && !a.isFrom) [a, b] = [b, a];
  return { from: a?.city ?? null, to: b?.city ?? null, date };
}
