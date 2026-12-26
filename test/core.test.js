import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { parseQuery } from '../src/parse.js';
import { cities } from '../src/cities.js';
import { verifyInitData } from '../src/auth.js';
import { openDb } from '../src/db.js';
import { memoryKv } from '../src/kv.js';
import { normalizeTrips } from '../src/providers/partner.js';
import { localTime } from '../src/providers/flights.js';
import { handleUpdate } from '../src/bot.js';

const TODAY = '2026-12-26';
const p = (q) => { const r = parseQuery(q, TODAY); return [r.from?.id ?? null, r.to?.id ?? null, r.date]; };

test('parses routes in three languages', () => {
  const T = 'tashkent', S = 'shahrisabz';
  for (const [q, want] of [
    ['Toshkent - Shahrisabz', [T, S, null]],
    ['toshkentdan shahrisabzga ertaga', [T, S, '2026-12-27']],
    ['Shahrisabzga Toshkentdan', [T, S, null]],
    ['Ташкент - Шахрисабз завтра', [T, S, '2026-12-27']],
    ['из Ташкента в Самарканд 5 января', [T, 'samarkand', '2027-01-05']],
    ['в Бухару из Ташкента', [T, 'bukhara', null]],
    ['Тошкент Шаҳрисабз', [T, S, null]],
    ['from Tashkent to New York January 5', [T, 'newyork', '2027-01-05']],
    ['Qoʻqon-Fargʻona 30.12', ['kokand', 'fergana', '2026-12-30']],
    ["Qo'qon Farg'ona 2027-01-02", ['kokand', 'fergana', '2027-01-02']],
    ['Москва Санкт-Петербург послезавтра', ['moscow', 'petersburg', '2026-12-28']],
    ['Toshkent Buxoro 7-mart', [T, 'bukhara', '2027-03-07']],
    ['tashkent bukhara the day after tomorrow', [T, 'bukhara', '2026-12-28']],
    ['Tashkent', [T, null, null]], ['salom dunyo', [null, null, null]],
  ]) assert.deepEqual(p(q), want, q);
});

test('every city name is recognised as itself', () => {
  for (const c of cities) for (const n of Object.values(c.name)) assert.equal(parseQuery(n, TODAY).from?.id, c.id, n);
});

test('initData: accepts valid, rejects tampered, stale and foreign', () => {
  const token = 'test-token';
  const make = (over = {}) => {
    const f = { auth_date: '1000000', query_id: 'q', signature: 's', user: JSON.stringify({ id: 7, first_name: 'A' }), ...over };
    const s = Object.entries(f).map(([k, v]) => `${k}=${v}`).sort().join('\n');
    const secret = createHmac('sha256', 'WebAppData').update(token).digest();
    return new URLSearchParams({ ...f, hash: createHmac('sha256', secret).update(s).digest('hex') });
  };
  assert.equal(verifyInitData(make().toString(), token, 1000100).id, 7);
  const bad = make(); bad.set('user', '{"id":8}');
  assert.equal(verifyInitData(bad.toString(), token, 1000100), null);
  assert.equal(verifyInitData(make().toString(), token, 1000000 + 90000), null);
  assert.equal(verifyInitData(make().toString(), 'other', 1000100), null);
  assert.equal(verifyInitData('', token), null);
});

test('payments: checks the order, credits once, refund takes back', async () => {
  const db = openDb(memoryKv(), 5);
  await db.register(7, 'A', 'uz');
  const id = await db.createOrder(7, { credits: 10, stars: 50 });
  const calls = [];
  const call = async (m, b) => { calls.push([m, b]); };
  const pre = (o) => handleUpdate({ pre_checkout_query: { id: 'x', from: { id: 7 }, currency: 'XTR', total_amount: 50, invoice_payload: id, ...o } }, db, call);
  await pre({}); assert.equal(calls.at(-1)[1].ok, true);
  await pre({ total_amount: 1 }); assert.equal(calls.at(-1)[1].ok, false);
  await pre({ from: { id: 8 } }); assert.equal(calls.at(-1)[1].ok, false);
  const paid = { message: { from: { id: 7 }, chat: { id: 7 }, successful_payment: { invoice_payload: id, telegram_payment_charge_id: 'c1' } } };
  await handleUpdate(paid, db, call);
  await handleUpdate(paid, db, call);
  assert.equal(calls.filter(([m]) => m === 'sendMessage').length, 1);
  assert.equal((await db.user(7)).credits, 10);
  await handleUpdate({ message: { from: { id: 7 }, chat: { id: 7 }, refunded_payment: { telegram_payment_charge_id: 'c1' } } }, db, call);
  assert.equal((await db.user(7)).credits, 0);
  await handleUpdate(paid, db, call);
  assert.equal((await db.user(7)).credits, 0, 'a late duplicate does not undo the refund');
});

test('partner trips: sold-out trips dropped, malformed answers rejected', () => {
  const t = { operator: 'X', number: '1', depart: '2026-12-29T22:00', arrive: '2026-12-30T04:30' };
  const r = normalizeTrips({ trips: [{ ...t, classes: [{ name: 'economy', price: 100000, seats: 3 }] }, { ...t, classes: [{ name: 'economy', price: 1, seats: 0 }] }] });
  assert.equal(r.length, 1);
  assert.equal(r[0].minutes, 390);
  assert.throws(() => normalizeTrips({}));
});

test('arrival is shown in destination time', () => {
  assert.equal(localTime(Date.parse('2026-12-29T10:00:00+05:00') + 5 * 3600_000, 'Europe/Istanbul'), '2026-12-29T13:00');
});
