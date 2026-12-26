import { timingSafeEqual } from 'node:crypto';
import { config } from './config.js';
import { verifyInitData } from './auth.js';
import { cities } from './cities.js';
import { addDays, parseQuery, tashkentToday, validDate } from './parse.js';
import { isBillable, search } from './search.js';
import { createInvoice, handleUpdate, webhookSecret } from './bot.js';

const LANGS = ['uz', 'ru', 'en'];
const MAX_DAYS_AHEAD = 330;

class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new ApiError(status, code); };

async function readBody(req) {
  const text = await req.text();
  if (text.length > 100_000) fail(413, 'TOO_LARGE');
  try { return JSON.parse(text || '{}') || {}; } catch { return fail(400, 'BAD_JSON'); }
}

export function createApp(db, { dev = false, botToken = config.botToken, invoice = createInvoice, onUpdate = handleUpdate } = {}) {
  function telegramUser(req) {
    const [scheme, data] = (req.headers.get('authorization') || '').split(/ (.*)/s);
    if (scheme === 'tma' && botToken) {
      const u = verifyInitData(data || '', botToken);
      if (u) return u;
    }
    if (dev && scheme === 'dev') return { id: 1, first_name: '' };
    return fail(401, 'AUTH');
  }
  const account = async (req) => await db.user(telegramUser(req).id) || fail(403, 'NOT_REGISTERED');

  const routes = {
    'GET /api/config': () => ({
      free: config.freeSearches, packages: config.packages, dev,
      cities: cities.map(({ id, name }) => ({ id, name })), today: tashkentToday(),
    }),
    'POST /api/session': async (req) => {
      const tg = telegramUser(req);
      return { user: await db.user(tg.id), name: tg.first_name || '', lang: tg.language_code || '' };
    },
    'POST /api/register': async (req, body) => {
      const tg = telegramUser(req);
      const name = String(body.name || '').trim().slice(0, 60);
      if (!name) fail(400, 'NAME');
      if (!LANGS.includes(body.lang)) fail(400, 'LANG');
      await db.register(tg.id, name, body.lang);
      return { user: await db.user(tg.id) };
    },
    'POST /api/lang': async (req, body) => {
      const user = await account(req);
      if (!LANGS.includes(body.lang)) fail(400, 'LANG');
      await db.setLang(user.id, body.lang);
      return { user: { ...user, lang: body.lang } };
    },
    'POST /api/search': async (req, body) => {
      const user = await account(req);
      const today = tashkentToday();
      const parsed = parseQuery(String(body.q || '').slice(0, 200), today);
      const date = parsed.date || body.date || today;
      if (!parsed.from) fail(422, 'NO_ROUTE');
      if (!parsed.to) fail(422, 'NO_DESTINATION');
      if (parsed.from === parsed.to) fail(422, 'SAME_CITY');
      if (!validDate(date)) fail(422, 'BAD_DATE');
      if (date < today) fail(422, 'PAST_DATE');
      if (date > addDays(today, MAX_DAYS_AHEAD)) fail(422, 'TOO_FAR');

      const seen = await db.cached(user.id, parsed.from.id, parsed.to.id, date);
      if (seen) return { result: seen, user, charged: false };

      if (!user.freeLeft && !user.credits) fail(402, 'NO_CREDITS');
      if (await db.tooMany(user.id)) fail(429, 'RATE');
      if (!await db.lock(user.id)) fail(429, 'BUSY');
      let paidWith = null;
      let charged = false;
      try {
        paidWith = await db.take(user.id) || fail(402, 'NO_CREDITS');
        const result = await search(parsed.from, parsed.to, date);
        charged = isBillable(result);
        if (charged) await db.saveSearch(user.id, parsed.from.id, parsed.to.id, date, result);
        else await db.giveBack(user.id, paidWith);
        return { result, user: await db.user(user.id), charged };
      } catch (e) {
        if (paidWith) await db.giveBack(user.id, paidWith);
        throw e;
      } finally { await db.unlock(user.id); }
    },
    'POST /api/buy': async (req, body) => {
      const user = await account(req);
      const pack = config.packages.find((p) => p.id === body.package) || fail(400, 'PACKAGE');
      const orderId = await db.createOrder(user.id, pack);
      if (dev) return { devOrder: orderId };
      return { invoice: await invoice(user, orderId, pack) };
    },
    'POST /api/dev/pay': async (req, body) => {
      if (!dev) fail(404, 'NOT_FOUND');
      const user = await account(req);
      if ((await db.order(String(body.order)))?.userId !== user.id) fail(404, 'NOT_FOUND');
      await db.completeOrder(body.order, `dev-${body.order}`);
      return { user: await db.user(user.id) };
    },
    'POST /api/bot': async (req, body) => {
      const given = Buffer.from(req.headers.get('x-telegram-bot-api-secret-token') || '');
      const expected = Buffer.from(webhookSecret(botToken));
      if (!botToken || given.length !== expected.length || !timingSafeEqual(given, expected)) fail(401, 'AUTH');
      await onUpdate(body, db); // an error answers 500 and Telegram sends the update again
      return { ok: true };
    },
  };

  /** Web-standard handler: Request in, Response out. Used by Vercel and by the local server. */
  return async (req) => {
    const send = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    try {
      const key = `${req.method} ${new URL(req.url).pathname}`;
      if (!Object.hasOwn(routes, key)) fail(404, 'NOT_FOUND');
      return send(200, await routes[key](req, req.method === 'POST' ? await readBody(req) : {}));
    } catch (e) {
      if (!(e instanceof ApiError)) console.error(e);
      return send(e instanceof ApiError ? e.status : 500, { error: e instanceof ApiError ? e.code : 'SERVER' });
    }
  };
}
