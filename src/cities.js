// id, uz, ru, en, lat, lon, IATA, rail, country, time zone, extra spellings
const UZ = 'Asia/Tashkent';
const rows = [
  ['tashkent', 'Toshkent', 'Ташкент', 'Tashkent', 41.311, 69.279, 'TAS', 1, 'uz', UZ],
  ['samarkand', 'Samarqand', 'Самарканд', 'Samarkand', 39.654, 66.976, 'SKD', 1, 'uz', UZ],
  ['bukhara', 'Buxoro', 'Бухара', 'Bukhara', 39.768, 64.421, 'BHK', 1, 'uz', UZ],
  ['shahrisabz', 'Shahrisabz', 'Шахрисабз', 'Shahrisabz', 39.058, 66.834, null, 1, 'uz', UZ, 'shaxrisabz', 'shakhrisabz'],
  ['karshi', 'Qarshi', 'Карши', 'Karshi', 38.861, 65.789, 'KSQ', 1, 'uz', UZ],
  ['termez', 'Termiz', 'Термез', 'Termez', 37.224, 67.278, 'TMJ', 1, 'uz', UZ],
  ['urgench', 'Urganch', 'Ургенч', 'Urgench', 41.55, 60.633, 'UGC', 1, 'uz', UZ],
  ['khiva', 'Xiva', 'Хива', 'Khiva', 41.378, 60.364, null, 1, 'uz', UZ],
  ['nukus', 'Nukus', 'Нукус', 'Nukus', 42.461, 59.617, 'NCU', 1, 'uz', UZ],
  ['navoi', 'Navoiy', 'Навои', 'Navoi', 40.084, 65.379, 'NVI', 1, 'uz', UZ],
  ['zarafshan', 'Zarafshon', 'Зарафшан', 'Zarafshan', 41.573, 64.207, null, 0, 'uz', UZ],
  ['jizzakh', 'Jizzax', 'Джизак', 'Jizzakh', 40.116, 67.842, null, 1, 'uz', UZ],
  ['gulistan', 'Guliston', 'Гулистан', 'Gulistan', 40.49, 68.784, null, 1, 'uz', UZ],
  ['andijan', 'Andijon', 'Андижан', 'Andijan', 40.783, 72.344, 'AZN', 1, 'uz', UZ],
  ['namangan', 'Namangan', 'Наманган', 'Namangan', 40.998, 71.673, 'NMA', 1, 'uz', UZ],
  ['fergana', 'Fargʻona', 'Фергана', 'Fergana', 40.389, 71.784, 'FEG', 1, 'uz', UZ],
  ['margilan', 'Margʻilon', 'Маргилан', 'Margilan', 40.471, 71.725, null, 1, 'uz', UZ],
  ['kokand', 'Qoʻqon', 'Коканд', 'Kokand', 40.529, 70.943, null, 1, 'uz', UZ],
  ['kitab', 'Kitob', 'Китаб', 'Kitab', 39.122, 66.876, null, 1, 'uz', UZ],
  ['denau', 'Denov', 'Денау', 'Denau', 38.268, 67.893, null, 1, 'uz', UZ],
  ['angren', 'Angren', 'Ангрен', 'Angren', 41.017, 70.144, null, 1, 'uz', UZ],
  ['moscow', 'Moskva', 'Москва', 'Moscow', 55.756, 37.617, 'MOW', 0, 'ru', 'Europe/Moscow', 'moskvu', 'moskvy'],
  ['petersburg', 'Sankt-Peterburg', 'Санкт-Петербург', 'Saint Petersburg', 59.934, 30.335, 'LED', 0, 'ru', 'Europe/Moscow', 'peterburg', 'piter'],
  ['kazan', 'Qozon', 'Казань', 'Kazan', 55.796, 49.106, 'KZN', 0, 'ru', 'Europe/Moscow'],
  ['yekaterinburg', 'Yekaterinburg', 'Екатеринбург', 'Yekaterinburg', 56.838, 60.597, 'SVX', 0, 'ru', 'Asia/Yekaterinburg', 'ekaterinburg'],
  ['novosibirsk', 'Novosibirsk', 'Новосибирск', 'Novosibirsk', 55.03, 82.92, 'OVB', 0, 'ru', 'Asia/Novosibirsk'],
  ['istanbul', 'Istanbul', 'Стамбул', 'Istanbul', 41.008, 28.978, 'IST', 0, 'tr', 'Europe/Istanbul', 'stambul', 'istambul'],
  ['dubai', 'Dubay', 'Дубай', 'Dubai', 25.205, 55.271, 'DXB', 0, 'ae', 'Asia/Dubai'],
  ['almaty', 'Olmaota', 'Алматы', 'Almaty', 43.238, 76.889, 'ALA', 0, 'kz', 'Asia/Almaty', 'almata', 'alma ata'],
  ['astana', 'Ostona', 'Астана', 'Astana', 51.169, 71.449, 'NQZ', 0, 'kz', 'Asia/Almaty'],
  ['dushanbe', 'Dushanbe', 'Душанбе', 'Dushanbe', 38.56, 68.787, 'DYU', 0, 'tj', 'Asia/Dushanbe'],
  ['seoul', 'Seul', 'Сеул', 'Seoul', 37.566, 126.978, 'SEL', 0, 'kr', 'Asia/Seoul'],
  ['delhi', 'Dehli', 'Дели', 'Delhi', 28.614, 77.209, 'DEL', 0, 'in', 'Asia/Kolkata'],
  ['jeddah', 'Jidda', 'Джидда', 'Jeddah', 21.486, 39.193, 'JED', 0, 'sa', 'Asia/Riyadh'],
  ['bangkok', 'Bangkok', 'Бангкок', 'Bangkok', 13.756, 100.502, 'BKK', 0, 'th', 'Asia/Bangkok'],
  ['frankfurt', 'Frankfurt', 'Франкфурт', 'Frankfurt', 50.11, 8.682, 'FRA', 0, 'de', 'Europe/Berlin'],
  ['london', 'London', 'Лондон', 'London', 51.507, -0.128, 'LON', 0, 'gb', 'Europe/London'],
  ['newyork', 'Nyu-York', 'Нью-Йорк', 'New York', 40.713, -74.006, 'NYC', 0, 'us', 'America/New_York'],
];

export const cities = rows.map(([id, uz, ru, en, lat, lon, iata, rail, country, tz, ...alt]) =>
  ({ id, name: { uz, ru, en }, lat, lon, iata, rail: Boolean(rail), country, tz, alt }));
export const cityById = new Map(cities.map((c) => [c.id, c]));

export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const roadKm = (a, b) => Math.round(distanceKm(a, b) * 1.25);

/** The city itself if we have its airport code, otherwise the closest Uzbek city that has one. */
export function airportFor(city) {
  if (city.iata) return city;
  return cities.filter((c) => c.iata && c.country === city.country)
    .sort((a, b) => distanceKm(city, a) - distanceKm(city, b))[0];
}
