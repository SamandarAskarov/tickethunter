import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { config, devMode } from './config.js';
import { openDb } from './db.js';
import { verifyInitData } from './auth.js';
import { cities } from './cities.js';
import { addDays, parseQuery, tashkentToday, validDate } from './parse.js';
import { isBillable, search } from './search.js';
import { createInvoice, startBot } from './bot.js';

const LANGS = ['uz', 'ru', 'en'];
const MAX_DAYS_AHEAD = 330;
const PER_MINUTE = 15;

class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new ApiError(status, code); };

async function readBody(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 10_000) fail(413, 'TOO_LARGE');
  }
  try { return JSON.parse(text || '{}') || {}; } catch { return fail(400, 'BAD_JSON'); }
}

export function createApp(db, { dev = devMode, botToken = config.botToken, invoice = createInvoice } = {}) {
  const busy = new Set();
  const recentCalls = new Map();

  function telegramUser(req) {
    const [scheme, data] = (req.headers.authorization || '').split(/ (.*)/s);
    if (scheme === 'tma' && botToken) {
      const u = verifyInitData(data || '', botToken);
      if (u) return u;
    }
    if (dev && scheme === 'dev') return { id: 1, first_name: '' };
    return fail(401, 'AUTH');
  }
  const account = (req) => db.user(telegramUser(req).id) || fail(403, 'NOT_REGISTERED');

  function throttle(id) {
    const now = Date.now();
    const list = (recentCalls.get(id) || []).filter((t) => now - t < 60_000);
    if (list.length >= PER_MINUTE) fail(429, 'RATE');
    recentCalls.set(id, [...list, now]);
  }

  const routes = {
    'GET /api/config': () => ({
      free: config.freeSearches, packages: config.packages, dev,
      cities: cities.map(({ id, name }) => ({ id, name })), today: tashkentToday(),
    }),
    'POST /api/session': (req) => {
      const tg = telegramUser(req);
      return { user: db.user(tg.id) || null, name: tg.first_name || '', lang: tg.language_code || '' };
    },
    'POST /api/register': (req, body) => {
      const tg = telegramUser(req);
      const name = String(body.name || '').trim().slice(0, 60);
      if (!name) fail(400, 'NAME');
      if (!LANGS.includes(body.lang)) fail(400, 'LANG');
      db.register(tg.id, name, body.lang);
      return { user: db.user(tg.id) };
    },
    'POST /api/lang': (req, body) => {
      const user = account(req);
      if (!LANGS.includes(body.lang)) fail(400, 'LANG');
      db.setLang(user.id, body.lang);
      return { user: db.user(user.id) };
    },
    'POST /api/search': async (req, body) => {
      const user = account(req);
      const today = tashkentToday();
      const parsed = parseQuery(String(body.q || '').slice(0, 200), today);
      const date = parsed.date || body.date || today;
      if (!parsed.from) fail(422, 'NO_ROUTE');
      if (!parsed.to) fail(422, 'NO_DESTINATION');
      if (parsed.from === parsed.to) fail(422, 'SAME_CITY');
      if (!validDate(date)) fail(422, 'BAD_DATE');
      if (date < today) fail(422, 'PAST_DATE');
      if (date > addDays(today, MAX_DAYS_AHEAD)) fail(422, 'TOO_FAR');

      const seen = db.cached(user.id, parsed.from.id, parsed.to.id, date);
      if (seen) return { result: seen, user, charged: false };

      if (busy.has(user.id)) fail(429, 'BUSY');
      throttle(user.id);
      const paidWith = db.take(user.id) || fail(402, 'NO_CREDITS');
      busy.add(user.id);
      let charged = false;
      try {
        const result = await search(parsed.from, parsed.to, date);
        charged = isBillable(result);
        if (charged) db.saveSearch(user.id, parsed.from.id, parsed.to.id, date, result);
        else db.giveBack(user.id, paidWith);
        return { result, user: db.user(user.id), charged };
      } catch (e) {
        if (!charged) db.giveBack(user.id, paidWith);
        throw e;
      } finally { busy.delete(user.id); }
    },
    'POST /api/buy': async (req, body) => {
      const user = account(req);
      const pack = config.packages.find((p) => p.id === body.package) || fail(400, 'PACKAGE');
      const orderId = db.createOrder(user.id, pack);
      if (dev) return { devOrder: orderId };
      return { invoice: await invoice(user, orderId, pack) };
    },
    'POST /api/dev/pay': (req, body) => {
      if (!dev) fail(404, 'NOT_FOUND');
      const user = account(req);
      if (db.order(String(body.order))?.user_id !== user.id) fail(404, 'NOT_FOUND');
      db.completeOrder(body.order, `dev-${body.order}`);
      return { user: db.user(user.id) };
    },
  };

  const files = { '/': 'index.html', '/app.js': 'app.js', '/i18n.js': 'i18n.js', '/style.css': 'style.css' };
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
  const headers = {
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
  };

  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const send = (status, body, type = 'application/json') => {
      res.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` });
      res.end(body);
    };
    try {
      if (req.method === 'GET' && Object.hasOwn(files, pathname)) {
        const file = files[pathname];
        return send(200, await readFile(new URL(`../public/${file}`, import.meta.url)), types[file.split('.').pop()]);
      }
      const key = `${req.method} ${pathname}`;
      if (!Object.hasOwn(routes, key)) fail(404, 'NOT_FOUND');
      const body = req.method === 'POST' ? await readBody(req) : {};
      return send(200, JSON.stringify(await routes[key](req, body)));
    } catch (e) {
      if (!(e instanceof ApiError)) console.error(e);
      return send(e.status || 500, JSON.stringify({ error: e.code && e.status ? e.code : 'SERVER' }));
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!devMode && !/^https:\/\//.test(config.webAppUrl)) {
    console.error('WEB_APP_URL https:// bilan boshlanishi kerak.');
    process.exit(1);
  }
  if (!devMode && !config.support) {
    console.error('SUPPORT_CONTACT kerak: /paysupport buyrugʻi toʻlov boʻyicha aloqani koʻrsatadi.');
    process.exit(1);
  }
  const db = openDb(config.dbPath, config.freeSearches);
  // No token means no real sign-in, so do not accept connections from other machines.
  createApp(db).listen(config.port, devMode ? '127.0.0.1' : config.host, () => {
    console.log(`http://localhost:${config.port}  ${devMode ? '(sinov rejimi, BOT_TOKEN yoʻq)' : ''}`);
  });
  if (!devMode) startBot(db).catch((e) => { console.error(e.message); process.exit(1); });
}
