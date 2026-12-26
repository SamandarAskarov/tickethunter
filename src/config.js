const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

const packages = (env.PACKAGES || '10:50,30:120,100:300').split(',').map((p) => {
  const [credits, stars] = p.split(':').map(Number);
  if (!Number.isInteger(credits) || !Number.isInteger(stars) || credits < 1 || stars < 1) {
    throw new Error(`PACKAGES noto'g'ri: "${p}". Format: 10:50,30:120`);
  }
  return { id: `p${credits}`, credits, stars };
});

export const config = {
  botToken: env.BOT_TOKEN || '',
  webAppUrl: env.WEB_APP_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : ''),
  support: env.SUPPORT_CONTACT || '',
  port: num(env.PORT, 3000),
  freeSearches: num(env.FREE_SEARCHES, 5),
  packages,
  demo: (env.DEMO_MODE || 'true') === 'true',
  flights: { token: env.TRAVELPAYOUTS_TOKEN || '', marker: env.TRAVELPAYOUTS_MARKER || '' },
  taxi: {
    clid: env.YANDEX_TAXI_CLID || '',
    apikey: env.YANDEX_TAXI_APIKEY || '',
    sharedKm: num(env.TAXI_SHARED_SEAT_KM, 450),
    economyKm: num(env.TAXI_ECONOMY_KM, 2500),
    comfortKm: num(env.TAXI_COMFORT_KM, 3400),
  },
  rail: { url: env.RAIL_API_URL || '', key: env.RAIL_API_KEY || '' },
  bus: { url: env.BUS_API_URL || '', key: env.BUS_API_KEY || '' },
};
