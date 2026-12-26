import { createHmac } from 'node:crypto';
import { config } from './config.js';

const T = {
  uz: {
    start: 'Ticket Hunter poyezd, avtobus, samolyot va taksi narxlarini bitta oynada solishtiradi.\n\nQayerga borishingizni yozing, masalan: Toshkent - Shahrisabz.',
    open: 'Chipta qidirish', paid: (n) => `Toʻlov qabul qilindi. Hisobingizga ${n} ta qidiruv qoʻshildi.`,
    support: (c) => `Toʻlov boʻyicha savol yoki Stars qaytarish uchun yozing: ${c}`,
    title: (n) => `${n} ta qidiruv`, desc: 'Ticket Hunter qidiruv paketi. Muddati cheklanmagan.', stale: 'Bu hisob eskirgan. Ilovada yangisini oching.',
  },
  ru: {
    start: 'Ticket Hunter сравнивает цены на поезд, автобус, самолёт и такси в одном окне.\n\nНапишите, куда едете, например: Ташкент - Шахрисабз.',
    open: 'Искать билеты', paid: (n) => `Оплата получена. Добавлено поисков: ${n}.`,
    support: (c) => `По вопросам оплаты и возврата Stars пишите: ${c}`,
    title: (n) => `Поисков: ${n}`, desc: 'Пакет поисков Ticket Hunter. Без срока действия.', stale: 'Этот счёт устарел. Откройте новый в приложении.',
  },
  en: {
    start: 'Ticket Hunter compares train, bus, plane and taxi prices in one place.\n\nType where you are going, for example: Tashkent - Shahrisabz.',
    open: 'Find tickets', paid: (n) => `Payment received. ${n} searches added to your account.`,
    support: (c) => `For payment questions or a Stars refund, write to ${c}`,
    title: (n) => `${n} searches`, desc: 'Ticket Hunter search pack. Never expires.', stale: 'This invoice is out of date. Open a new one in the app.',
  },
};
const pick = (l) => T[l] || (/^(ru|be|uk|kk)/.test(l || '') ? T.ru : /^en/.test(l || '') ? T.en : T.uz);

export async function api(method, body = {}, timeoutMs = 15_000) {
  const res = await fetch(`https://api.telegram.org/bot${config.botToken}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
  return json.result;
}

/** Digital goods inside Telegram may only be sold for Stars (currency XTR). */
export function createInvoice(user, orderId, pack) {
  const t = pick(user.lang);
  return api('createInvoiceLink', {
    title: t.title(pack.credits), description: t.desc, payload: orderId, provider_token: '',
    currency: 'XTR', prices: [{ label: t.title(pack.credits), amount: pack.stars }],
  });
}

export async function handleUpdate(update, db, call = api) {
  const pre = update.pre_checkout_query;
  if (pre) {
    const o = await db.order(pre.invoice_payload);
    const ok = Boolean(o && o.status === 'pending' && o.userId === pre.from.id
      && pre.currency === 'XTR' && pre.total_amount === o.stars);
    await call('answerPreCheckoutQuery', {
      pre_checkout_query_id: pre.id, ok, ...(ok ? {} : { error_message: pick(pre.from.language_code).stale }),
    });
    return;
  }
  const msg = update.message;
  if (!msg?.from) return;
  const t = pick((await db.user(msg.from.id))?.lang || msg.from.language_code);
  // A failed reply (for example, the user blocked the bot) must not make Telegram resend the update.
  const say = (text, extra) => call('sendMessage', { chat_id: msg.chat.id, text, ...extra }).catch((e) => console.error(e.message));

  if (msg.successful_payment) {
    const p = msg.successful_payment;
    const order = await db.completeOrder(p.invoice_payload, p.telegram_payment_charge_id);
    if (order) await say(t.paid(order.credits));
  } else if (msg.refunded_payment) {
    await db.refundOrder(msg.refunded_payment.telegram_payment_charge_id);
  } else if (/^\/paysupport\b/.test(msg.text || '')) {
    await say(t.support(config.support));
  } else if (msg.chat.type === 'private') {
    await say(t.start, { reply_markup: { inline_keyboard: [[{ text: t.open, web_app: { url: config.webAppUrl } }]] } });
  }
}

/** Telegram repeats this secret with every update, so nobody else can fake a payment message. */
export const webhookSecret = (token = config.botToken) => createHmac('sha256', token).update('tickethunter webhook').digest('hex');

/** Points the bot at the deployed site. Never takes over a bot that already works for another site. */
export async function connectBot(call = api) {
  const site = new URL(config.webAppUrl);
  const info = await call('getWebhookInfo');
  if (info.url && new URL(info.url).host !== site.host) throw new Error(`Bot boshqa saytga ulangan: ${new URL(info.url).host}`);
  await call('setWebhook', {
    url: `${site.origin}/api/bot`, secret_token: webhookSecret(), allowed_updates: ['message', 'pre_checkout_query'],
  });
  await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ticket Hunter', web_app: { url: site.origin } } });
  await call('setMyCommands', { commands: [{ command: 'start', description: 'Ticket Hunter' }, { command: 'paysupport', description: 'Toʻlov / Оплата / Payments' }] });
}
