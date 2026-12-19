# BrokerPro — web dastur + Windows ilova

Google Sheets'dagi «Broker Avtomatlashtirish» (Apps Script) tizimining to'liq ko'chirmasi: o'z bazasi (PostgreSQL),
Java backend (Spring Boot 3, Java 21), React interfeys (Google Sheets ko'rinishida), Tauri qobig'i (exe).

```
lot-tizimi/
├── backend/        Spring Boot API + avtomatlar + React build (static/)
├── frontend/       React + Vite (npm run build → backend/src/main/resources/static)
├── desktop/        Tauri 2 — Windows exe (saytni oynada ochadi)
├── import/         Google Sheets → PostgreSQL import (dump/import.sql)
├── deploy/         nginx konfiguratsiyasi, .env namunasi
├── docker-compose.yml
└── SPEC.md         Barcha biznes qoidalar (Apps Script'dan ko'chirilgan)
```

## Varaqlar (tab'lar) — Sheets'dagi kabi
📊 Dashboard · 📅 Kunlik hisobot · Elektron Do'kon · Auksion · Tender · Hisoblansin · Qatnashishga tayyor ·
Qatnashishga tayyor muddati o'tganlar · CHiqgan shartnoma holati · Savollar · Hisobot-in-price · Zalog paneli · Arxiv · LOG · SYNC_LOG · Sozlamalar

Katakni ikki marta bosib tahrirlanadi, dropdownlar (Mos / Broker / Status / Qatnashildi / Shartnoma / Firma), ko'p qatorli paste,
deadline ranglari (Sozlamalar), har tahrir LOG'ga, hamma ochiq oynalar WebSocket orqali o'zi yangilanadi.
Manba varaqlarda pastdagi qatorga lot linki(lari) qo'yiladi → platformadan ma'lumot avtomatik tortiladi.

## Rollar
| Rol | Huquq |
|---|---|
| ADMIN (rahbar) | hammasi; Status (K) ustuni; Sozlamalar; foydalanuvchilar; Lot vositalari |
| BROKER | lot kiritish, Mos/Broker/Bizning narx/Izoh, QT (K, L, N, O, Q, Firma), shartnoma, savollar |
| PRICER (Aziz / agent) | yuqoridagilar + Status faqat «Narxi to'g'ri kelmaydi» / «Bunaqa tovar yo'q»; Hisobot-in-price; API kalit |
| VIEWER | faqat ko'rish |

Birinchi kirish: **admin / admin123** (ADMIN_PASSWORD env). Keyin Sozlamalar → Foydalanuvchilar.

## Avtomatlar (Apps Script triggerlari o'rnida)
| Davr | Ish |
|---|---|
| har 5 daq | Hisoblandi → Qatnashishga tayyor; boshqa status → QT'dan; «chiqdi» → shartnoma; muddati o'tganlar (23:00 kesimi) |
| har 10 daq | tugashiga ≤1 soat, «Qatnashildimi» bo'sh → Qatnashilmadi / CHiqmadi |
| har 15 daq | Lot tavsifi (N) to'ldirish |
| har soat | muddati o'tganlar → Arxiv; 24 soat qolgan, status bo'sh → «Hisoblanmadi» (LOG: avtomatik) |

## Agent (narxlash) uchun API
Sozlamalar → Foydalanuvchilar → PRICER foydalanuvchi → «API kalit». So'rovlarda `X-Api-Key: <kalit>`.
```
GET   /api/lots?list=Hisoblansin                 Hisoblansin ro'yxati (JSON)
PATCH /api/lots/{id}  {col:"ourPrice"|"note"|"noteUrl"|"status", value}   L / M / K
PATCH /api/lots       [{id, col, value}, ...]    ko'p katak birdan
POST  /api/lots       {list:"Elektron Do'kon", links:["https://..."]}      lot qo'shish (lot yig'uvchi bot uchun)
GET/POST /api/questions,  GET/POST /api/price-reports
```

## VPS'ga o'rnatish (Docker)
```bash
git clone <repo> lot-tizimi && cd lot-tizimi
cp deploy/.env.example .env     # parollarni o'zgartiring
docker compose up -d --build    # http://SERVER:8090
# Google Sheets'dagi ma'lumotlarni ko'chirish (bir marta):
docker compose exec -T db psql -U nsb -d lot_tizimi < import/dump/import.sql
```
Domen: `deploy/nginx-lot.conf` → `/etc/nginx/sites-available/`, `certbot --nginx -d tenderpro.nsb.uz`.

## Lokal ishga tushirish (dasturchi uchun)
```bash
# PostgreSQL: baza lot_tizimi, foydalanuvchi nsb/nsb
cd frontend && npm install && npm run build      # → backend/src/main/resources/static
cd ../backend && mvn spring-boot:run             # http://localhost:8080
# yoki frontend'ni alohida: cd frontend && npm run dev (http://localhost:5173, API → 8080 proxy)
```

## Import'ni qayta olish
`import/make_sql.py` — `import/dump/*.json` (Google Sheets'dan MCP orqali olingan nusxa) dan `import/dump/import.sql` yasaydi.
Yakuniy o'tishdan oldin dump qayta olinadi va SQL qayta yuklanadi (eski ma'lumot TRUNCATE qilinadi).
