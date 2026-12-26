# Ticket Hunter

Poyezd, avtobus, samolyot va taksi narxlarini solishtiradigan Telegram Mini App (oʻzbek, rus, ingliz).
Node.js 24+ kerak, boshqa kutubxona oʻrnatilmaydi.

Tuzilishi Fincon, Trejor va Ovqatcha bilan bir xil: Vercel funksiyasi, umumiy Upstash Redis (kalitlar `tkt:` bilan boshlanadi), bot webhook orqali.

## Kompyuterda sinash

```powershell
npm start
```

http://localhost:3000 ni oching. Bu sinov rejimi: tayyor sinov foydalanuvchisi, pul yechilmaydi, server oʻchsa maʼlumotlar ham oʻchadi.
Testlar: `npm test`

## Joylash

`main` ga push qilinsa, Vercel oʻzi joylaydi. Sozlamalar Vercel → Settings → Environment Variables ichida:
`BOT_TOKEN`, `WEB_APP_URL`, `SUPPORT_CONTACT`, `DEMO_MODE` va quyidagi manba kalitlari. Oʻzgartirgandan keyin qayta deploy qiling.
Redis uchun: Vercel → Storage → Upstash Redis.

Sayt manzili yoki token oʻzgarsa, `.env` ni ham yangilab, botni qayta ulang:

```powershell
npm run bot
```

Toʻlov Telegram Stars orqali. Telegram qoidasiga koʻra ilova ichida raqamli xizmat faqat Stars bilan sotiladi,
shuning uchun Payme/Click qoʻshilmagan. Paket narxlari: `PACKAGES`.

## Maʼlumot manbalari

| Transport | Manba | Nima kerak | Kalitsiz |
|---|---|---|---|
| Samolyot | Aviasales Data API | Travelpayouts’da roʻyxatdan oʻtib token olish | Namuna |
| Taksi | Yandex narx prognozi API | Yandex’dan `clid` va `apikey` soʻrash | Masofaga qarab taxmin |
| Poyezd | Oʻzbekiston temir yoʻllari | Hamkorlik shartnomasi | Namuna |
| Avtobus | Avtoticket | Hamkorlik shartnomasi | Namuna |

- Samolyot narxlari oxirgi 48 soatda topilganlari. Bu API boʻsh joylar sonini bermaydi.
- Poyezd va avtobus saytlari begona dasturlarning soʻrovini rad etadi, ularni aylanib oʻtish koʻzda tutilmagan.
- `DEMO_MODE=false` qilinsa namunalar oʻrniga „ulanmagan“ yozuvi va rasmiy sayt tugmasi chiqadi. **Haqiqiy foydalanuvchilarga ochishdan oldin shunday qiling.**
- Ulangan manba javob bermasa, xato koʻrsatiladi. Oʻrniga namuna qoʻyilmaydi.

### Hamkor API formati (poyezd, avtobus)

`GET {RAIL_API_URL}?from=tashkent&to=shahrisabz&date=2026-12-29`, `Authorization: Bearer {RAIL_API_KEY}`

```json
{ "trips": [ {
  "operator": "...", "number": "...",
  "depart": "2026-12-29T06:30", "arrive": "2026-12-29T11:10",
  "classes": [ { "name": "economy", "price": 100000, "seats": 12 } ],
  "url": "https://..."
} ] }
```

Hamkor boshqa format bersa, faqat `src/providers/partner.js` oʻzgaradi. Shahar kodlari: `src/cities.js`.

## Qidiruv qachon hisobdan yechiladi

- Chipta yoki jonli taksi narxi topilsa, 1 ta (sinov rejimidagi namunalar ham hisoblanadi).
- Hech narsa topilmasa, xato boʻlsa yoki faqat taxminiy taksi chiqsa, yechilmaydi.
- Xuddi shu yoʻnalish va sana 10 daqiqa ichida qayta qidirilsa, yechilmaydi.
