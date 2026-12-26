// Rail and bus. Neither eticket.railway.uz nor avtoticket.uz lets third-party software query it, so these
// need a partner agreement. The expected response format is described in README.md.
import { getJson } from '../http.js';

const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;

export function normalizeTrips(body) {
  if (!Array.isArray(body?.trips)) throw new Error('Partner API: "trips" missing');
  return body.trips.map((t) => {
    if (!TIME.test(t.depart) || !TIME.test(t.arrive)) throw new Error('Partner API: bad time');
    const classes = (t.classes || []).filter((c) => c.price > 0).map((c) => ({
      name: String(c.name), price: Math.round(c.price), seats: Number.isInteger(c.seats) ? c.seats : null,
    }));
    return {
      operator: String(t.operator || ''), number: String(t.number || ''),
      depart: t.depart.slice(0, 16), arrive: t.arrive.slice(0, 16),
      minutes: Math.round((Date.parse(t.arrive) - Date.parse(t.depart)) / 60_000),
      classes, url: /^https:\/\//.test(t.url) ? t.url : null,
    };
  }).filter((t) => t.classes.some((c) => c.seats !== 0) && t.minutes > 0);
}

export async function searchPartner({ url, key }, from, to, date) {
  const u = new URL(url);
  u.searchParams.set('from', from.id);
  u.searchParams.set('to', to.id);
  u.searchParams.set('date', date);
  return normalizeTrips(await getJson(u, key ? { Authorization: `Bearer ${key}` } : {}));
}
