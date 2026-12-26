import { config } from './config.js';
import { airportFor, distanceKm, roadKm } from './cities.js';
import { flightsReady, searchFlights } from './providers/flights.js';
import { searchPartner } from './providers/partner.js';
import { estimateTaxi, searchTaxi, taxiReady } from './providers/taxi.js';
import { demoTrips } from './providers/demo.js';

const SITE = { train: 'https://eticket.railway.uz/', bus: 'https://avtoticket.uz/', plane: 'https://www.aviasales.com/' };

function plan(from, to) {
  const jobs = [];
  const domestic = from.country === 'uz' && to.country === 'uz';
  if (from.rail && to.rail) {
    jobs.push({ mode: 'train', ready: Boolean(config.rail.url), run: (d) => searchPartner(config.rail, from, to, d), from, to });
  }
  if (domestic) {
    jobs.push({ mode: 'bus', ready: Boolean(config.bus.url), run: (d) => searchPartner(config.bus, from, to, d), from, to });
  }
  const a = airportFor(from);
  const b = airportFor(to);
  if (a && b && a !== b && distanceKm(a, b) > 180) {
    const via = [[from, a], [to, b]].filter(([x, y]) => x !== y)
      .map(([x, y]) => ({ city: x.id, airport: y.id, km: roadKm(x, y) }));
    jobs.push({ mode: 'plane', ready: flightsReady(), run: (d) => searchFlights(a, b, d), from: a, to: b, via });
  }
  if (domestic) jobs.push({ mode: 'taxi', ready: taxiReady(), run: () => searchTaxi(from, to), from, to });
  return jobs;
}

async function runJob(job, date) {
  const base = { mode: job.mode, via: job.via, site: SITE[job.mode] };
  if (job.ready) {
    try {
      const trips = await job.run(date);
      if (trips.length || job.mode !== 'taxi') return { ...base, status: 'live', trips };
    } catch (e) {
      console.error(`[${job.mode}]`, e.message);
      if (job.mode !== 'taxi') return { ...base, status: 'error', trips: [] };
    }
  }
  if (job.mode === 'taxi') return { ...base, status: 'estimate', trips: estimateTaxi(job.from, job.to) };
  // A connected source that fails never falls back to samples: invented prices must not look like an answer.
  if (config.demo) return { ...base, status: 'demo', trips: demoTrips(job.mode, job.from, job.to, date) };
  return { ...base, status: 'off', trips: [] };
}

export async function search(from, to, date) {
  const sources = await Promise.all(plan(from, to).map((j) => runJob(j, date)));
  return { from: from.id, to: to.id, date, foundAt: Date.now(), sources };
}

/** A search costs one credit only if it found tickets or a live taxi price. Estimates alone are free. */
export const isBillable = (r) => r.sources.some((s) => s.trips.length && (s.status === 'live' || s.status === 'demo'));
