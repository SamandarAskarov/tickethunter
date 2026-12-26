import { config } from '../config.js';
import { roadKm } from '../cities.js';
import { getJson } from '../http.js';

const CLASS = { econom: 'economy', business: 'comfort', comfortplus: 'comfortplus', minivan: 'minivan' };

export function yandexLink(from, to) {
  const u = new URL('https://3.redirect.appmetrica.yandex.com/route');
  u.search = new URLSearchParams({
    'start-lat': from.lat, 'start-lon': from.lon, 'end-lat': to.lat, 'end-lon': to.lon,
    ref: 'tickethunter', appmetrica_tracking_id: '1178268795219780156',
  });
  return u.href;
}

export const taxiReady = () => Boolean(config.taxi.clid && config.taxi.apikey);

export async function searchTaxi(from, to) {
  const u = new URL('https://taxi-routeinfo.taxi.yandex.net/taxi_info');
  u.search = new URLSearchParams({
    clid: config.taxi.clid, rll: `${from.lon},${from.lat}~${to.lon},${to.lat}`,
    class: Object.keys(CLASS).join(','), lang: 'uz',
  });
  const body = await getJson(u, { 'YaTaxi-Api-Key': config.taxi.apikey });
  if (!body) return []; // empty answer: the region or tariff is not served
  if (body.currency !== 'UZS') throw new Error(`Yandex: unexpected currency ${body.currency}`);
  return body.options.filter((o) => o.price > 0).map((o) => ({
    operator: 'Yandex Go', kind: CLASS[o.class_name] || o.class_name,
    minutes: body.time ? Math.round(body.time / 60) : null,
    classes: [{ name: 'car', price: Math.round(o.price), seats: null }],
    url: yandexLink(from, to),
  }));
}

/** Rough figures from distance and the per-km rates in .env. Always shown as an estimate. */
export function estimateTaxi(from, to) {
  const km = roadKm(from, to);
  const minutes = Math.round((km / 75) * 60);
  const price = (perKm) => Math.round((km * perKm) / 10_000) * 10_000 || 10_000;
  return [['shared', 'seat', config.taxi.sharedKm], ['economy', 'car', config.taxi.economyKm], ['comfort', 'car', config.taxi.comfortKm]]
    .map(([kind, name, perKm]) => ({
      operator: '', kind, minutes, km,
      classes: [{ name, price: price(perKm), seats: null }],
      url: kind === 'shared' ? null : yandexLink(from, to),
    }));
}
