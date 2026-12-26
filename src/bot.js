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
    const o = db.order(pre.invoice_payload);
    const ok = Boolean(o && o.status === 'pending' && o.user_id === pre.from.id
      && pre.currency === 'XTR' && pre.total_amount === o.stars);
    await call('answerPreCheckoutQuery', {
      pre_checkout_query_id: pre.id, ok, ...(ok ? {} : { error_message: pick(pre.from.language_code).stale }),
    });
    return;
  }
  const msg = update.message;
  if (!msg?.from) return;
  const t = pick(db.user(msg.from.id)?.lang || msg.from.language_code);
  const say = (text, extra) => call('sendMessage', { chat_id: msg.chat.id, text, ...extra });

  if (msg.successful_payment) {
    const p = msg.successful_payment;
    if (db.completeOrder(p.invoice_payload, p.telegram_payment_charge_id)) {
      await say(t.paid(db.order(p.invoice_payload).credits));
    }
  } else if (msg.refunded_payment) {
    db.refundOrder(msg.refunded_payment.telegram_payment_charge_id);
  } else if (/^\/paysupport\b/.test(msg.text || '')) {
    await say(t.support(config.support));
  } else if (msg.chat.type === 'private') {
    await say(t.start, { reply_markup: { inline_keyboard: [[{ text: t.open, web_app: { url: config.webAppUrl } }]] } });
  }
}

export async function startBot(db) {
  const me = await api('getMe');
  await api('deleteWebhook');
  await api('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ticket Hunter', web_app: { url: config.webAppUrl } } });
  await api('setMyCommands', { commands: [{ command: 'start', description: 'Ticket Hunter' }, { command: 'paysupport', description: 'Toʻlov / Оплата / Payments' }] });
  console.log(`Bot ishga tushdi: https://t.me/${me.username}`);
  let offset = 0;
  let tries = 0;
  for (;;) {
    try {
      const updates = await api('getUpdates', { offset, timeout: 30, allowed_updates: ['message', 'pre_checkout_query'] }, 40_000);
      for (const u of updates) {
        try { await handleUpdate(u, db); } catch (e) {
          // Retry a failed update a few times so that a payment is not lost to a brief outage.
          if (++tries < 4) throw e;
          console.error('Update tashlab ketildi', u.update_id, e.message);
        }
        tries = 0;
        offset = u.update_id + 1;
      }
    } catch (e) {
      console.error('[bot]', e.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
