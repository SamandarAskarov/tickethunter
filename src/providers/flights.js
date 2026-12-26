// Aviasales Data API: cheapest tickets seen by Aviasales users in the last 48 hours.
// It gives real prices but no seat counts.
import { config } from '../config.js';
import { getJson } from '../http.js';

let rate = { value: 0, at: 0 };
async function usdToUzs() {
  if (Date.now() - rate.at > 6 * 3600_000) {
    const [row] = await getJson('https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/');
    const value = Number(row.Rate);
    if (!(value > 0)) throw new Error('CBU rate missing');
    rate = { value, at: Date.now() };
  }
  return rate.value;
}

export function localTime(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export const flightsReady = () => Boolean(config.flights.token);

export async function searchFlights(from, to, date) {
  const url = new URL('https://api.travelpayouts.com/aviasales/v3/prices_for_dates');
  url.search = new URLSearchParams({
    origin: from.iata, destination: to.iata, departure_at: date, one_way: 'true',
    currency: 'usd', sorting: 'price', limit: '30',
  });
  const [body, uzs] = await Promise.all([getJson(url, { 'X-Access-Token': config.flights.token }), usdToUzs()]);
  if (!body?.success) throw new Error(`Travelpayouts: ${body?.error || 'no success'}`);
  return body.data.map((t) => {
    const minutes = t.duration_to || t.duration || null;
    const link = new URL(t.link, 'https://www.aviasales.com');
    if (config.flights.marker) link.searchParams.set('marker', config.flights.marker);
    return {
      operator: t.airline, number: `${t.airline} ${t.flight_number}`,
      depart: t.departure_at.slice(0, 16),
      arrive: minutes ? localTime(Date.parse(t.departure_at) + minutes * 60_000, to.tz) : null,
      minutes, transfers: t.transfers,
      classes: [{ name: 'economy', price: Math.round((t.price * uzs) / 1000) * 1000, seats: null }],
      url: link.href,
    };
  });
}
