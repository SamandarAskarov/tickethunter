import { strings } from './i18n.js';

const tg = window.Telegram?.WebApp;
const inTelegram = Boolean(tg?.initData);
const root = document.getElementById('app');
const LANGS = { uz: 'Oʻz', ru: 'Ру', en: 'En' };
const ICON = {
  train: 'M7 3h10a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2ZM5 11h14M8.5 14.5h.01M15.5 14.5h.01M8 18l-2 3M16 18l2 3',
  bus: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11H4ZM4 12h16M8 4v8M14 4v8M7.5 17v3M16.5 17v3',
  plane: 'M10.5 13.5 3 11l1.5-1.5 7 .5L16 5.5c1-1 3-1.500 3.500-1s0 2.500-1 3.500L14 12.500l.5 7L13 21l-2.500-7.500Z',
  taxi: 'M3 17v-4l2-1 2-5h10l2 5 2 1v4ZM5 12h14M7 17v2.500M17 17v2.500M10 7V4h4v3',
};

let cfg;
let user = null;
let lang = 'uz';
let screen = 'home';
let form = { q: '', date: '' };
let problem = '';
let result = null;
let view = { mode: 'all', sort: 'price' };
let torn = 0; // coupon number to animate once after a free search
let notice = '';
let busy = false;

const t = () => strings[lang];

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false && x !== ''));
  return el;
}
function icon(mode) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', role: 'img', 'aria-label': t()[mode] })) svg.setAttribute(k, v);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICON[mode]);
  svg.append(p);
  return svg;
}

async function call(path, body) {
  let res;
  try {
    res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: inTelegram ? `tma ${tg.initData}` : 'dev' },
      body: body && JSON.stringify(body),
    });
  } catch { throw new Error('NETWORK'); }
  const data = await res.json().catch(() => ({ error: 'SERVER' }));
  if (!res.ok) throw new Error(data.error);
  return data;
}
const explain = (e) => t().e[e.message] || t().e.SERVER;

const cityName = (id) => cfg.cities.find((c) => c.id === id)?.name[lang] || id;
const money = (n) => `${new Intl.NumberFormat('ru-RU').format(n)} ${t().sum}`;
const addDay = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
function dateText(iso) {
  if (lang === 'uz') return `${Number(iso.slice(8))}-${UZ_MONTHS[Number(iso.slice(5, 7)) - 1]}`;
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
}
function openUrl(url) {
  if (inTelegram) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}
function go(to) {
  screen = to; problem = ''; notice = '';
  render(); window.scrollTo(0, 0);
}

async function setLang(l) {
  lang = l;
  render();
  if (user) try { user = (await call('/api/lang', { lang: l })).user; } catch { /* the choice still applies on this screen */ }
}
const top = (back) => h('header', { class: 'top' },
  back ? h('button', { class: 'link', type: 'button', onclick: () => go('home') }, t().back) : h('span', { class: 'brand' }, h('img', { src: '/logo.svg', alt: '', width: 34, height: 34 }), 'Ticket Hunter'),
  h('div', { class: 'langs', role: 'group', 'aria-label': t().language },
    Object.entries(LANGS).map(([l, label]) => h('button', { type: 'button', 'aria-pressed': String(l === lang), onclick: () => setLang(l) }, label))));

function strip(left) {
  const el = h('div', { class: 'strip', role: 'img', 'aria-label': t().freeLeft(left) },
    Array.from({ length: cfg.free }, (_, i) => i + 1).map((n) =>
      h('span', { class: `coupon${n === torn ? ' tear' : n > left ? ' used' : ''}` }, String(n))));
  torn = 0;
  return el;
}

function signup(name = '') {
  const input = h('input', { class: 'field', value: name, maxLength: 60, autocomplete: 'given-name', required: true, oninput: (e) => { tgName = e.target.value; } });
  return [top(), h('div', { class: 'stack' }, h('h1', {}, t().welcome), h('p', { class: 'soft' }, t().welcomeSub(cfg.free))),
    h('div', { style: 'margin-top:26px' }, strip(cfg.free)),
    h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      try { user = (await call('/api/register', { name: input.value, lang })).user; go('home'); } catch (err) { problem = explain(err); render(); }
    } }, h('label', {}, t().name, input), problem && h('p', { class: 'problem', role: 'alert' }, problem), h('button', { class: 'primary' }, t().create))];
}

function home() {
  const tomorrow = addDay(cfg.today, 1);
  form.date ||= cfg.today;
  const other = ![cfg.today, tomorrow].includes(form.date);
  const setDate = (d) => { if (d) { form.date = d; render(); } };
  const input = h('input', {
    class: 'field', id: 'q', value: form.q, placeholder: t().placeholder, maxLength: 200, autocomplete: 'off', enterKeyHint: 'search',
    'aria-label': t().ask, oninput: (e) => { form.q = e.target.value; },
  });
  return [top(), (user.freeLeft > 0 || torn > 0) && strip(user.freeLeft),
    h('div', { class: 'balance' },
      h('span', { class: 'small' }, user.credits ? t().credits(user.credits) : t().freeLeft(user.freeLeft)),
      h('button', { class: 'link small', type: 'button', onclick: () => go('pay') }, t().buyMore)),
    h('h1', {}, t().ask),
    h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); runSearch(); } }, input,
      h('div', { class: 'chips' },
        h('button', { type: 'button', class: 'chip', 'aria-pressed': String(form.date === cfg.today), onclick: () => setDate(cfg.today) }, t().today),
        h('button', { type: 'button', class: 'chip', 'aria-pressed': String(form.date === tomorrow), onclick: () => setDate(tomorrow) }, t().tomorrow),
        h('span', { class: `chip${other ? ' on' : ''}` }, other ? dateText(form.date) : t().otherDate,
          h('input', { type: 'date', min: cfg.today, value: form.date, 'aria-label': t().otherDate, onclick: (e) => { try { e.target.showPicker(); } catch { /* native tap opens it */ } }, onchange: (e) => setDate(e.target.value) }))),
      problem && h('p', { class: 'problem', role: 'alert' }, problem),
      busy ? h('div', { class: 'wait' }, h('i')) : null,
      h('button', { class: 'primary', disabled: busy }, busy ? t().finding : t().find)),
    user.recent.length > 0 && h('section', { class: 'recent' }, h('h2', {}, t().recent),
      h('div', { class: 'chips' }, user.recent.map((r) => h('button', {
        class: 'chip', type: 'button', onclick: () => { form.q = `${cityName(r.from)} - ${cityName(r.to)}`; render(); document.getElementById('q').focus(); },
      }, `${cityName(r.from)} - ${cityName(r.to)}`))))];
}

async function runSearch() {
  if (busy) return;
  busy = true; problem = ''; render();
  const before = user.freeLeft;
  try {
    const r = await call('/api/search', form);
    user = r.user; result = r.result; view = { mode: 'all', sort: 'price' };
    form.date = result.date;
    busy = false;
    go('results');
    if (!r.charged && !result.sources.some((s) => s.status === 'live' || s.status === 'demo')) { notice = t().notCharged; render(); }
    torn = user.freeLeft < before ? before : 0;
  } catch (e) {
    busy = false;
    if (e.message === 'NO_CREDITS') return go('pay');
    problem = explain(e); render();
  }
}

const minPrice = (trip) => Math.min(...trip.classes.map((c) => c.price));
const duration = (m) => t().dur(Math.floor(m / 60), m % 60);

function tripRow({ trip, mode, status }) {
  const L = t();
  const title = trip.number && trip.operator && !trip.number.startsWith(trip.operator) ? `${trip.operator} ${trip.number}` : trip.number || trip.operator || L.kind[trip.kind];
  const sub = trip.operator === 'Yandex Go' ? L.kind[trip.kind] || trip.kind : null;
  let times;
  let day;
  if (trip.depart) {
    const start = Number(trip.depart.slice(11, 13)) * 60 + Number(trip.depart.slice(14, 16));
    const days = trip.arrive ? Math.round((Date.parse(trip.arrive.slice(0, 10)) - Date.parse(trip.depart.slice(0, 10))) / 864e5) : 0;
    times = h('p', { class: 'times row' },
      h('span', {}, h('b', {}, trip.depart.slice(11)), trip.arrive && [' – ', h('b', {}, trip.arrive.slice(11))], days > 0 && h('span', { class: 'soft small' }, ` ${L.nextDay(days)}`)),
      h('span', { class: 'soft small' }, [trip.minutes && duration(trip.minutes), trip.transfers > 0 && L.transfers(trip.transfers)].filter(Boolean).join(', ')));
    if (trip.minutes) {
      const bar = h('i');
      bar.style.left = `${start / 14.4}%`;
      bar.style.width = `${Math.min(trip.minutes, 1440 - start) / 14.4}%`;
      day = h('div', { class: 'day', 'aria-hidden': 'true' }, bar);
    }
  } else {
    times = h('p', { class: 'times row' }, h('span', {}, L.anyTime), trip.minutes && h('span', { class: 'soft small' }, duration(trip.minutes)));
  }
  const fares = trip.classes.map((c) => h('div', { class: 'row' },
    h('span', {}, L.cls[c.name] || c.name, trip.classes.length > 1 && h('span', { class: 'soft' }, ` ${money(c.price)}`)),
    mode !== 'taxi' && h('span', { class: c.seats !== null && c.seats <= 5 ? 'few' : 'soft' }, c.seats === null ? L.seatsUnknown : L.seats(c.seats))));
  return h('li', { class: 'trip', 'data-mode': mode },
    h('div', { class: 'row' }, h('span', { class: 'who' }, icon(mode), title, L[status] && status !== 'live' && h('span', { class: 'tag' }, L[status])), h('span', { class: 'price' }, money(minPrice(trip)))),
    sub && h('p', { class: 'soft small' }, sub), times, day, h('div', { class: 'fares' }, fares),
    trip.url && h('button', { class: 'link small', type: 'button', onclick: () => openUrl(trip.url) }, mode === 'taxi' ? L.order : L.open));
}

function results() {
  const L = t();
  const all = result.sources.flatMap((s) => s.trips.map((trip) => ({ trip, mode: s.mode, status: s.status })));
  const key = {
    price: (x) => minPrice(x.trip), fast: (x) => x.trip.minutes ?? Infinity,
    // Taxis leave whenever you like, so they go last when sorting by departure.
    early: (x) => (x.trip.depart ? Date.parse(x.trip.depart) : Infinity),
  }[view.sort];
  const shown = all.filter((x) => view.mode === 'all' || x.mode === view.mode).sort((a, b) => (key(a) === key(b) ? minPrice(a.trip) - minPrice(b.trip) : key(a) - key(b)));
  const modes = result.sources.filter((s) => s.trips.length).map((s) => s.mode);
  const cheapest = (m) => money(Math.min(...all.filter((x) => m === 'all' || x.mode === m).map((x) => minPrice(x.trip))));
  const press = (patch) => () => { view = { ...view, ...patch }; render(); };
  const visible = result.sources.filter((s) => view.mode === 'all' || s.mode === view.mode);

  const notes = visible.flatMap((s) => {
    const out = [];
    if (['off', 'error'].includes(s.status) || !s.trips.length) {
      const key = s.trips.length || s.status === 'live' ? 'none' : s.status;
      out.push(h('div', {}, h('p', {}, L[key](L[s.mode])), s.site && h('button', { class: 'link small', type: 'button', onclick: () => openUrl(s.site) }, L.site)));
    }
    for (const v of s.via || []) if (s.trips.length) out.push(h('p', { class: 'soft' }, L.via(cityName(v.city), cityName(v.airport), v.km)));
    if (s.mode === 'plane' && s.status === 'live' && s.trips.length) out.push(h('p', { class: 'soft' }, L.flightNote));
    if (s.status === 'estimate') out.push(h('p', { class: 'soft' }, `${L.taxi}: ${L.estimateNote(s.trips[0].km)}`));
    return out;
  });

  return [top(true), h('h1', { class: 'route' }, `${cityName(result.from)} – ${cityName(result.to)}`),
    h('p', { class: 'when soft' }, dateText(result.date)),
    result.sources.some((s) => s.status === 'demo') && h('p', { class: 'banner' }, L.sampleBanner),
    notice && h('p', { class: 'banner', role: 'status' }, notice),
    all.length > 0 && [
      h('div', { class: 'modes', role: 'group' }, ['all', ...modes].map((m) => h('button', { type: 'button', 'aria-pressed': String(view.mode === m), onclick: press({ mode: m }) }, L[m], h('span', {}, L.from(cheapest(m)))))),
      h('div', { class: 'sort', role: 'group' }, [['price', 'cheapest'], ['fast', 'fastest'], ['early', 'earliest']].map(([s, k]) => h('button', { type: 'button', 'aria-pressed': String(view.sort === s), onclick: press({ sort: s }) }, L[k]))),
      shown.some((x) => x.trip.depart) && h('div', { class: 'axis', 'aria-hidden': 'true' }, ['00', '06', '12', '18', '24'].map((x) => h('span', {}, x))),
      h('ul', { class: 'trips' }, shown.map(tripRow)),
    ],
    notes.length > 0 && h('section', { class: 'sources' }, notes)];
}

function pay() {
  const L = t();
  return [top(true), h('div', { class: 'stack' }, h('h1', {}, L.payTitle),
    user.freeLeft + user.credits === 0 && h('p', {}, L.freeLeft(0)), h('p', { class: 'soft' }, L.paySub)),
  h('div', { class: 'packs' }, cfg.packages.map((p) => h('button', { class: 'pack', type: 'button', disabled: busy, onclick: () => buy(p) }, h('span', {}, L.pack(p.credits)), h('span', {}, L.stars(p.stars))))),
  cfg.dev && h('p', { class: 'soft small' }, L.devPay),
  problem && h('p', { class: 'problem', role: 'alert' }, problem), notice && h('p', { class: 'banner', role: 'status' }, notice)];
}

async function buy(pack) {
  busy = true; problem = ''; notice = ''; render();
  try {
    const r = await call('/api/buy', { package: pack.id });
    if (r.devOrder) {
      user = (await call('/api/dev/pay', { order: r.devOrder })).user;
      notice = t().paid;
    } else {
      const status = await new Promise((ok) => tg.openInvoice(r.invoice, ok));
      if (status === 'failed') problem = t().payFailed;
      if (status === 'paid' || status === 'pending') {
        // The bot confirms the payment separately, so give it a few seconds to arrive.
        const before = user.credits;
        for (let i = 0; i < 8 && user.credits <= before; i++) {
          await new Promise((ok) => setTimeout(ok, 1000));
          user = (await call('/api/session', {})).user;
        }
        notice = user.credits > before ? t().paid : t().payPending;
      }
    }
  } catch (e) { problem = explain(e); }
  busy = false; render();
}

let tgName = '';
function render() {
  document.documentElement.lang = lang;
  const body = !cfg ? [h('div', { class: 'wait' }, h('i'))]
    : !user && !inTelegram && !cfg.dev ? [top(), h('div', { class: 'stack' }, h('h1', {}, t().openInTelegram), h('p', { class: 'soft' }, t().openInTelegramSub))]
      : !user ? signup(tgName) : { home, results, pay }[screen]();
  root.replaceChildren(...body.flat().filter((x) => x instanceof Node));
  if (inTelegram) tg.BackButton[user && screen !== 'home' ? 'show' : 'hide']();
}

function theme() {
  const dark = inTelegram ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (inTelegram) { const bg = dark ? '#0f2233' : '#e6eef1'; tg.setHeaderColor(bg); tg.setBackgroundColor(bg); }
}

async function init() {
  theme();
  if (inTelegram) { tg.ready(); tg.expand(); tg.onEvent('themeChanged', theme); tg.BackButton.onClick(() => go('home')); }
  render();
  try {
    cfg = await call('/api/config');
    if (inTelegram || cfg.dev) {
      const s = await call('/api/session', {});
      user = s.user; tgName = s.name;
      lang = user?.lang || (strings[s.lang] ? s.lang : 'uz');
    }
    render();
  } catch (e) {
    root.replaceChildren(h('div', { class: 'stack' }, h('p', { class: 'problem', role: 'alert' }, explain(e)), h('button', { class: 'primary', onclick: () => location.reload() }, '↻')));
  }
}
init();
