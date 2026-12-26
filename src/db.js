import { randomUUID } from 'node:crypto';

// The Redis database is shared with other apps, so every key starts with "tkt:".
const K = {
  user: (id) => `tkt:u:${id}`,
  paid: (id) => `tkt:u:${id}:paid`, // order id → searches bought
  recent: (id) => `tkt:u:${id}:recent`,
  busy: (id) => `tkt:u:${id}:busy`,
  rate: (id) => `tkt:u:${id}:rate:${Math.floor(Date.now() / 60_000)}`,
  search: (id, from, to, date) => `tkt:u:${id}:s:${from}:${to}:${date}`,
  order: (id) => `tkt:o:${id}`,
  charge: (id) => `tkt:charge:${id}`,
};
const CACHE_S = 600;
const ORDER_S = 24 * 3600;
const PER_MINUTE = 15;
const object = (flat) => Object.fromEntries(Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]));
const sum = (values) => values.reduce((n, v) => n + Number(v), 0);

export function openDb(kv, freeLimit) {
  const db = {
    async user(id) {
      const [flat, paid, recent] = await kv([['HGETALL', K.user(id)], ['HVALS', K.paid(id)], ['LRANGE', K.recent(id), 0, 2]]);
      const u = object(flat);
      if (!u.name) return null;
      return {
        id, name: u.name, lang: u.lang,
        credits: Math.max(0, sum(paid) - Number(u.spent || 0)),
        freeLeft: Math.max(0, freeLimit - Number(u.free || 0)),
        recent: recent.map((r) => { const [from, to] = r.split(':'); return { from, to }; }),
      };
    },
    register: (id, name, lang) => kv([
      ['HSETNX', K.user(id), 'lang', lang], ['HSETNX', K.user(id), 'at', Date.now()], ['HSETNX', K.user(id), 'name', name],
    ]),
    setLang: (id, lang) => kv([['HSET', K.user(id), 'lang', lang]]),
    async tooMany(id) {
      const [n] = await kv([['INCR', K.rate(id)], ['EXPIRE', K.rate(id), 120]]);
      return n > PER_MINUTE;
    },
    lock: async (id) => (await kv([['SET', K.busy(id), 1, 'NX', 'EX', 30]]))[0] === 'OK',
    unlock: (id) => kv([['DEL', K.busy(id)]]),
    /** Takes one search. Returns 'free', 'spent', or null when nothing is left. */
    async take(id) {
      const [free] = await kv([['HINCRBY', K.user(id), 'free', 1]]);
      if (free <= freeLimit) return 'free';
      const [, spent, paid] = await kv([['HINCRBY', K.user(id), 'free', -1], ['HINCRBY', K.user(id), 'spent', 1], ['HVALS', K.paid(id)]]);
      if (spent <= sum(paid)) return 'spent';
      await db.giveBack(id, 'spent');
      return null;
    },
    giveBack: (id, kind) => kv([['HINCRBY', K.user(id), kind, -1]]),
    async cached(id, from, to, date) {
      const [text] = await kv([['GET', K.search(id, from, to, date)]]);
      return text ? JSON.parse(text) : null;
    },
    saveSearch: (id, from, to, date, result) => kv([
      ['SET', K.search(id, from, to, date), JSON.stringify(result), 'EX', CACHE_S],
      ['LREM', K.recent(id), 0, `${from}:${to}`], ['LPUSH', K.recent(id), `${from}:${to}`], ['LTRIM', K.recent(id), 0, 2],
    ]),
    async createOrder(userId, pack) {
      const id = randomUUID();
      await kv([['HSET', K.order(id), 'user', userId, 'credits', pack.credits, 'stars', pack.stars, 'status', 'pending'], ['EXPIRE', K.order(id), ORDER_S]]);
      return id;
    },
    async order(id) {
      const [flat] = await kv([['HGETALL', K.order(id)]]);
      const o = object(flat);
      return o.user ? { userId: Number(o.user), credits: Number(o.credits), stars: Number(o.stars), status: o.status } : null;
    },
    /** Idempotent: searches are stored per order, so a payment delivered twice counts once. */
    async completeOrder(id, chargeId) {
      const o = await db.order(id);
      if (!o) return null;
      const [added] = await kv([
        ['HSETNX', K.paid(o.userId), id, o.credits], ['HSETNX', K.order(id), 'charge', chargeId], ['HSET', K.order(id), 'status', 'paid'],
        ['PERSIST', K.order(id)], ['SET', K.charge(chargeId), id],
      ]);
      return added ? o : null;
    },
    async refundOrder(chargeId) {
      const [id] = await kv([['GET', K.charge(chargeId)]]);
      const o = id && await db.order(id);
      if (o) await kv([['HSET', K.paid(o.userId), id, 0], ['HSET', K.order(id), 'status', 'refunded']]);
      return Boolean(o);
    },
  };
  return db;
}
