import { config } from '../src/config.js';
import { api, connectBot } from '../src/bot.js';

for (const [name, ok] of [['BOT_TOKEN', config.botToken], ['WEB_APP_URL (https)', /^https:\/\//.test(config.webAppUrl)], ['SUPPORT_CONTACT', config.support]]) {
  if (!ok) { console.error(`.env da ${name} toʻldirilmagan`); process.exit(1); }
}
await connectBot();
const [me, hook] = await Promise.all([api('getMe'), api('getWebhookInfo')]);
console.log(`Ulandi: https://t.me/${me.username} -> ${hook.url}`);
