import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE_S = 24 * 3600;

/** Validates Telegram Mini App initData. Returns the Telegram user or null. */
export function verifyInitData(initData, botToken, nowS = Date.now() / 1000) {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') || '';
  params.delete('hash');
  const check = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(check).digest();
  const given = Buffer.from(hash, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const age = nowS - Number(params.get('auth_date'));
  if (!(age < MAX_AGE_S)) return null;
  try {
    const user = JSON.parse(params.get('user'));
    return Number.isSafeInteger(user?.id) ? user : null;
  } catch { return null; }
}
