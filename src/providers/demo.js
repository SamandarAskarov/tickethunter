// Invented results for trying the app before real sources are connected. The UI marks every one as a sample.
import { distanceKm, roadKm } from '../cities.js';

function random(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const kindOf = {
  train: [{ kind: 'fast', speed: 120, perKm: 700 }, { kind: 'regular', speed: 65, perKm: 380 }, { kind: 'night', speed: 50, perKm: 300 }],
  bus: [{ kind: 'bus', speed: 62, perKm: 260 }, { kind: 'bus', speed: 62, perKm: 290 }, { kind: 'bus', speed: 58, perKm: 240 }, { kind: 'bus', speed: 62, perKm: 300 }],
  plane: [{ kind: 'direct', speed: 700, perKm: 850 }, { kind: 'direct', speed: 700, perKm: 1000 }],
};

export function demoTrips(mode, from, to, date) {
  const rnd = random(`${mode}|${from.id}|${to.id}|${date}`);
  const km = mode === 'plane' ? distanceKm(from, to) : roadKm(from, to);
  return kindOf[mode].map((k, i) => {
    const minutes = Math.round((km / k.speed) * 60 / 5) * 5 + (mode === 'plane' ? 35 : 10);
    const hour = k.kind === 'night' ? 20 + Math.floor(rnd() * 3) : 6 + i * 4 + Math.floor(rnd() * 3);
    const start = Date.parse(`${date}T00:00:00Z`) + (hour * 60 + Math.floor(rnd() * 12) * 5) * 60_000;
    const base = Math.max(20_000, km * k.perKm * (0.9 + rnd() * 0.25));
    const cls = (name, factor, max) =>
      ({ name, price: Math.round((base * factor) / 1000) * 1000, seats: 1 + Math.floor(rnd() * max) });
    // Sample arrival times are only shown where both cities share a time zone.
    const iso = (ms) => new Date(ms).toISOString().slice(0, 16);
    return {
      operator: '', kind: k.kind, number: '', depart: iso(start),
      arrive: from.tz === to.tz ? iso(start + minutes * 60_000) : null, minutes,
      transfers: mode === 'plane' ? 0 : undefined,
      classes: mode === 'train' ? [cls('economy', 1, 60), cls('business', 1.5, 14)]
        : [cls(mode === 'plane' ? 'economy' : 'seat', 1, mode === 'plane' ? 30 : 40)],
      url: null,
    };
  });
}
