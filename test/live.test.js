// Live adapters against answers shaped like the providers' documentation (no real network calls).
import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { cityById } from '../src/cities.js';
import { search } from '../src/search.js';

const flight = {
  origin: 'TAS', destination: 'IST', price: 200, airline: 'HY', flight_number: '271', departure_at: '2026-12-29T07:00:00+05:00',
  transfers: 0, duration: 320, duration_to: 320, link: '/search/TAS2912IST1?t=abc&x=1',
};
function mock(t, answers) {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, opts) => {
    seen.push([String(url), opts.headers]);
    const [, body] = Object.entries(answers).find(([host]) => String(url).includes(host));
    return body instanceof Error ? new Response('no', { status: 500 }) : new Response(JSON.stringify(body));
  };
  t.after(() => { globalThis.fetch = real; });
  return seen;
}
const source = (r, mode) => r.sources.find((s) => s.mode === mode);

test('a failing source reports an error and never shows samples', async (t) => {
  config.flights.token = 'k';
  t.after(() => { config.flights.token = ''; });
  mock(t, { travelpayouts: new Error(), 'cbu.uz': [{ Rate: '12000' }] });
  const s = source(await search(cityById.get('tashkent'), cityById.get('istanbul'), '2026-12-29'), 'plane');
  assert.deepEqual([s.status, s.trips.length], ['error', 0]);
});

test('flights: price in soum, arrival in local time, partner link', async (t) => {
  Object.assign(config.flights, { token: 'k', marker: '42' });
  t.after(() => Object.assign(config.flights, { token: '', marker: '' }));
  const seen = mock(t, { travelpayouts: { success: true, data: [flight] }, 'cbu.uz': [{ Rate: '12000' }] });
  const s = source(await search(cityById.get('tashkent'), cityById.get('istanbul'), '2026-12-29'), 'plane');
  assert.equal(s.status, 'live');
  assert.equal(s.trips[0].classes[0].price, 2_400_000);
  assert.equal(s.trips[0].arrive, '2026-12-29T10:20');
  assert.equal(s.trips[0].url, 'https://www.aviasales.com/search/TAS2912IST1?t=abc&x=1&marker=42');
  assert.ok(seen.every(([u]) => !u.includes('token=')), 'token stays out of URLs');
});

test('taxi: Yandex tariffs when connected, estimate when it fails', async (t) => {
  Object.assign(config.taxi, { clid: 'c', apikey: 'k' });
  t.after(() => Object.assign(config.taxi, { clid: '', apikey: '' }));
  const [a, b] = ['tashkent', 'shahrisabz'].map((x) => cityById.get(x));
  mock(t, { yandex: { currency: 'UZS', time: 18000, options: [{ class_name: 'econom', price: 900000 }, { class_name: 'business', price: 1200000 }] } });
  const live = source(await search(a, b, '2026-12-29'), 'taxi');
  assert.deepEqual([live.status, live.trips.map((x) => x.kind)], ['live', ['economy', 'comfort']]);
  mock(t, { yandex: new Error() });
  assert.equal(source(await search(a, b, '2026-12-29'), 'taxi').status, 'estimate');
});
