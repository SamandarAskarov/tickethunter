import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { memoryKv } from '../src/kv.js';
import { webhookSecret } from '../src/bot.js';
import { config } from '../src/config.js';
import { isBillable } from '../src/search.js';

config.demo = true; // the tests do not depend on the local .env

function start(opts) {
  const app = createApp(openDb(memoryKv(), 5), opts);
  return async (path, body, headers = { Authorization: 'dev' }) => {
    const res = await app(new Request(`http://x${path}`, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) }));
    return { status: res.status, body: await res.json() };
  };
}

test('five free searches, then payment, then searching again', async (t) => {
  const call = start({ dev: true, botToken: '' });
  assert.equal((await call('/api/search', { q: 'Toshkent - Buxoro' })).body.error, 'NOT_REGISTERED');
  assert.equal((await call('/api/register', { name: 'Test', lang: 'uz' })).body.user.freeLeft, 5);
  assert.equal((await call('/api/search', { q: 'nimadir' })).body.error, 'NO_ROUTE');
  assert.equal((await call('/api/search', { q: 'Toshkent - Buxoro 2020-01-01' })).body.error, 'PAST_DATE');

  const to = ['Shahrisabz', 'Buxoro', 'Xiva', 'Nukus', 'Termiz'];
  for (const [i, city] of to.entries()) {
    const r = await call('/api/search', { q: `Toshkent - ${city} ertaga` });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.freeLeft, 4 - i);
  }
  const again = await call('/api/search', { q: 'Toshkent - Buxoro ertaga' });
  assert.equal(again.body.charged, false, 'repeat within 10 minutes is free');
  const blocked = await call('/api/search', { q: 'Toshkent - Andijon ertaga' });
  assert.deepEqual([blocked.status, blocked.body.error], [402, 'NO_CREDITS']);

  const { devOrder } = (await call('/api/buy', { package: 'p10' })).body;
  await call('/api/dev/pay', { order: devOrder });
  assert.equal((await call('/api/dev/pay', { order: devOrder })).body.user.credits, 10);
  assert.equal((await call('/api/search', { q: 'Toshkent - Andijon ertaga' })).body.user.credits, 9);
});

test('unconnected sources are labelled, and cost nothing when samples are off', async (t) => {
  const call = start({ dev: true, botToken: '' });
  await call('/api/register', { name: 'T', lang: 'en' });
  const status = (r) => Object.fromEntries(r.body.result.sources.map((s) => [s.mode, s.status]));
  assert.deepEqual(status(await call('/api/search', { q: 'Tashkent Shahrisabz' })), { train: 'demo', bus: 'demo', plane: 'demo', taxi: 'estimate' });
  config.demo = false;
  t.after(() => { config.demo = true; });
  const off = await call('/api/search', { q: 'Tashkent Khiva' });
  assert.deepEqual(status(off), { train: 'off', bus: 'off', plane: 'off', taxi: 'estimate' });
  assert.equal(off.body.user.freeLeft, 4);
  assert.equal(isBillable(off.body.result), false);
});

test('with a bot token the dev login and dev payment are closed', async (t) => {
  const call = start({ dev: false, botToken: 'x' });
  assert.equal((await call('/api/session', {})).status, 401);
  assert.equal((await call('/api/session', {}, { Authorization: 'tma hash=00' })).status, 401);
  assert.equal((await call('/api/dev/pay', { order: 'a' })).status, 404);
});

test('parallel searches cannot spend more than the limit', async () => {
  const db = openDb(memoryKv(), 5);
  await db.register(1, 'T', 'uz');
  const got = await Promise.all(Array.from({ length: 12 }, () => db.take(1)));
  assert.equal(got.filter(Boolean).length, 5);
  assert.equal((await db.user(1)).credits, 0);
});

test('webhook accepts only Telegram, and asks for a retry when handling fails', async () => {
  const seen = [];
  const call = start({ botToken: 'x', onUpdate: async (u) => { seen.push(u); if (u.bad) throw new Error('expected in this test'); } });
  assert.equal((await call('/api/bot', { a: 1 }, {})).status, 401);
  assert.equal((await call('/api/bot', { a: 1 }, { 'x-telegram-bot-api-secret-token': 'wrong' })).status, 401);
  assert.equal(seen.length, 0);
  const headers = { 'x-telegram-bot-api-secret-token': webhookSecret('x') };
  assert.equal((await call('/api/bot', { a: 1 }, headers)).status, 200);
  assert.equal((await call('/api/bot', { bad: 1 }, headers)).status, 500);
});
