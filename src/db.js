import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const CACHE_MS = 10 * 60 * 1000;

export function openDb(path, freeLimit) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, lang TEXT NOT NULL,
      free_used INTEGER NOT NULL DEFAULT 0, credits INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS searches (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      from_id TEXT NOT NULL, to_id TEXT NOT NULL, date TEXT NOT NULL,
      result TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS searches_user ON searches(user_id, created_at);
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      credits INTEGER NOT NULL, stars INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', charge_id TEXT UNIQUE, created_at INTEGER NOT NULL);
  `);
  const q = (sql) => db.prepare(sql);
  const s = {
    get: q('SELECT * FROM users WHERE id = ?'),
    add: q('INSERT OR IGNORE INTO users (id, name, lang, created_at) VALUES (?, ?, ?, ?)'),
    lang: q('UPDATE users SET lang = ? WHERE id = ?'),
    takeFree: q('UPDATE users SET free_used = free_used + 1 WHERE id = ? AND free_used < ?'),
    takePaid: q('UPDATE users SET credits = credits - 1 WHERE id = ? AND credits > 0'),
    backFree: q('UPDATE users SET free_used = free_used - 1 WHERE id = ? AND free_used > 0'),
    addCredits: q('UPDATE users SET credits = MAX(0, credits + ?) WHERE id = ?'),
    save: q('INSERT INTO searches (user_id, from_id, to_id, date, result, created_at) VALUES (?, ?, ?, ?, ?, ?)'),
    cached: q(`SELECT result FROM searches WHERE user_id = ? AND from_id = ? AND to_id = ? AND date = ?
               AND created_at > ? ORDER BY created_at DESC LIMIT 1`),
    recent: q(`SELECT from_id AS "from", to_id AS "to" FROM searches WHERE user_id = ?
               GROUP BY from_id, to_id ORDER BY MAX(created_at) DESC LIMIT 3`),
    newOrder: q('INSERT INTO orders (id, user_id, credits, stars, created_at) VALUES (?, ?, ?, ?, ?)'),
    order: q('SELECT * FROM orders WHERE id = ?'),
    paid: q(`UPDATE orders SET status = 'paid', charge_id = ? WHERE id = ? AND status = 'pending'`),
    refunded: q(`UPDATE orders SET status = 'refunded' WHERE charge_id = ? AND status = 'paid' RETURNING *`),
  };
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };

  return {
    close: () => db.close(),
    user(id) {
      const u = s.get.get(id);
      return u && {
        id: u.id, name: u.name, lang: u.lang, credits: u.credits,
        freeLeft: Math.max(0, freeLimit - u.free_used), recent: s.recent.all(id),
      };
    },
    register: (id, name, lang) => s.add.run(id, name, lang, Date.now()),
    setLang: (id, lang) => s.lang.run(lang, id),
    /** Takes one search. Returns 'free', 'paid', or null when nothing is left. */
    take(id) {
      if (s.takeFree.run(id, freeLimit).changes) return 'free';
      if (s.takePaid.run(id).changes) return 'paid';
      return null;
    },
    giveBack: (id, kind) => (kind === 'free' ? s.backFree.run(id) : s.addCredits.run(1, id)),
    cached(id, from, to, date) {
      const r = s.cached.get(id, from, to, date, Date.now() - CACHE_MS);
      return r ? JSON.parse(r.result) : null;
    },
    saveSearch: (id, from, to, date, result) =>
      s.save.run(id, from, to, date, JSON.stringify(result), Date.now()),
    createOrder(userId, pack) {
      const id = randomUUID();
      s.newOrder.run(id, userId, pack.credits, pack.stars, Date.now());
      return id;
    },
    order: (id) => s.order.get(id),
    /** Idempotent: Telegram may deliver the same payment twice, credits are added once. */
    completeOrder: (id, chargeId) => tx(() => {
      const o = s.order.get(id);
      if (!o || !s.paid.run(chargeId, id).changes) return false;
      s.addCredits.run(o.credits, o.user_id);
      return true;
    }),
    refundOrder: (chargeId) => tx(() => {
      const o = s.refunded.get(chargeId);
      if (o) s.addCredits.run(-o.credits, o.user_id);
      return Boolean(o);
    }),
  };
}
