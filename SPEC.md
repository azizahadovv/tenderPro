# BrokerPro — texnik topshiriq (Apps Script → Java web/exe)

Manba: Google Sheets "1Новая таблица" (ID 1B_QSbkU…) + Apps Script "Broker Avtomatlashtirish" (6 fayl, ~4 700 qator).
Maqsad: Google Sheets'ning o'zidek ishlaydigan web dastur (Spring Boot + PostgreSQL + React) va Windows exe (Tauri qobig'i). Hammasi to'liq ko'chiriladi, Zalog botidan tashqari (firma kabinet balansi kerak emas).

## 1. Domen va ustunlar

### 1.1 Lot (manba varaqlar: Elektron Do'kon, Auksion, Tender)
| Ustun | Nomi | Kim yozadi |
|---|---|---|
| A | № | avtomat, unikal ketma-ket raqam (NSB_LOT_SEQ) |
| B | Lot linki | qo'lda (kalit). normUrl = trim+lower+trailing-slash siz |
| C | Tovar nomi | avtomat (platformadan). Izoh (note) = to'liq tavsif |
| D | Soni | avtomat |
| E | Narxi | avtomat |
| F | Summasi | avtomat (total yoki D×E) |
| G | Buyurtmachi | avtomat faqat bo'sh bo'lsa; qo'lda ham |
| H | Tugash vaqti | avtomat; deadline rangi |
| I | Mos keladi | dropdown Mos / Mos emas; yangi lot → avtomat "Mos" |
| J | Broker | dropdown (Sozlamalar) |
| K | Status | dropdown: Hisoblandi / Hisoblanmadi / Bunaqa tovar yo'q / Narxi to'g'ri kelmaydi; faqat rahbar |
| L | Bizning narx | matn ($ yoki so'm) |
| M | Izoh | matn yoki havola (HYPERLINK) |
Ro'yxat (list) = Elektron Do'kon / Auksion / Tender.

### 1.2 Hisoblansin = ko'zgu (view) — Mos + muddati o'tmagan lotlar, H bo'yicha saralangan
A..M manbadan; N = Lot tavsifi (avtomat, platformadan to'liq matn; cooperation/ebirja → havola "⚠️ Tavsif to'ldirilmadi"); O, P — qo'shimcha.
I..M ni Hisoblansin'da tahrirlash = manbani tahrirlash (+LOG). Muddati o'tganlar har kuni 23:00 kesimida (nsbKesimVaqti_) chiqib ketadi.
"Mos emas" → darhol Hisoblansin'dan chiqadi.

### 1.3 Qatnashishga tayyor (QT) — status "Hisoblandi" lotlar
| Ustun | Nomi | Manba |
|---|---|---|
| A–H | lot A–H | manbadan avtomat |
| I | Prixod narxi | ← manba L (Bizning narx); keyin Hisoblansin L o'zgarsa yangilanadi (prixodSync) |
| J | Narx berdi | ← manba J (Broker) |
| K | Perechesleniya Prixod narxi | qo'lda |
| L | Broker bergan narx | qo'lda |
| M | Foyda % | = (L−K)/K×100, 2 kasr |
| N | Qatnashildimi? | Qatnashildi / Qatnashilmadi; avtomat: tugashga ≤1 soat qolgan va bo'sh → Qatnashilmadi |
| O | Shartnoma chiqdi | chiqdi / CHiqmadi; N=Qatnashilmadi → O=CHiqmadi avtomat; O=chiqdi → Shartnoma varag'iga |
| P | Ro'yxat (avto) | manba varaq nomi |
| Q | Taxminiy yutilish narxlari | qo'lda |
| R | Zalog | formula (quyida) |
| S | Yutilish foizi (ehtimoli) | = clamp(1 − (L−Q)/Q×2, 0, 1), 2 kasr; L,Q>0 bo'lsa |
| T | Firma | dropdown (firmalar ro'yxati) |
Tartib: H bo'yicha o'sish. Status Hisoblandi emas → QT'dan o'chadi. Muddati o'tganlar 23:00 kesimida "QT muddati o'tganlar" ga ko'chadi (A..R + S "Ko'chirilgan vaqt" + T "Izoh").

**Zalog (R)** = F×3% + EXTRA + round(L×D×0.15%, 2), bu yerda
EXTRA = (L×D ≤ F×80%) ? min(F − L×D, 44 000 000) : 0. (44 000 000 = 100 BHM; BHM sozlamada.)
F, L yoki D bo'sh → bo'sh.

### 1.4 CHiqgan shartnoma holati
№, Lot linki, Buyurtmachi, Tugash vaqti (QT'dan), SHartnoma Summasi (qo'lda), Shartnoma holati (Bajarilgan/Bajarilmagan), Izoh. QT/QT-otgan'da O=chiqdi bo'lgan lot shu yerda bo'lishi shart (sweep har 5 daq).

### 1.5 Arxiv — manbadan muddati o'tgan (23:00 kesimi) lotlar: A..M + Ro'yxat + Arxivlangan vaqt. Manbadan o'chadi.
### 1.6 LOG — Vaqt, Kim, Varaq, Qator, Lot linki, Ustun, Eski, Yangi. I..M tahrirlari; avtomat statuslar "avtomatik".
### 1.7 Savollar — Sana, Lot linki, Tovar, Tugash vaqti, Savol (agent), Javob, Holat (Bajarildi).
### 1.8 Hisobot-in-price — lot sarlavhasi (№ — nom — link), jadval: №, Tovar nomi, Soni, Birlik narxi, Umumiy narxi (=C×D), Link/manba (havola), Tavsif; JAMI qatori. Header #BDD7EE, JAMI #FCE4D6, border #BFBFBF.
### 1.9 Sozlamalar — Brokerlar, Kategoriyalar, Statuslar, Mos qiymatlari, deadline ranglari, Firmalar, BHM, proxy.
### 1.10 Firmalar — 7 ta (NEW STAR BUKHARA, YASHIN BUSINESSMAN, INTER TECHNO TRUST, NSB TECH, SHOFIRKON MEGA FAYZ, CITY BOYS FAYZ, UMIDABONU AZIZBEK SAVDO) + STIR.

## 2. Platformalardan lot tortish (fetchLot)
- xarid.uzex.uz/shop/lot-details/{id} → GET https://xarid-api-shop.uzex.uz/Common/GetLot/{id}
- xarid.uzex.uz/auction/detail/{id} → GET https://xarid-api-auction.uzex.uz/Common/GetLot/{id}
- etender.uzex.uz/lot/{id} → GET https://apietender.uzex.uz/api/common/GetTrade/{id}/0
- xt-xarid.uz/procedure/{id} → POST https://api.xt-xarid.uz/urpc {jsonrpc:2.0, method:get_proc, params:{proc_id}}
- cooperation.uz, ebirja.uz → xato "sozlanmagan" (qo'lda kiritiladi).
Headers: Accept json, Referer/Origin = sayt, brauzer UA. Hozir Cloudflare Worker ko'prik (proxyUrl ?key&origin&url) ishlatiladi; VPS'dan to'g'ridan-to'g'ri urinib, bloklansa proxy orqali.
Natija: name, qty, price, total, buyer, endTime, note (tovarlar ro'yxati + shartlar). 6 soat kesh. Maydon xaritalari Kod.gs 202–533, 2103–2116 da.
Lot tavsifi (N) — az_shop_/az_auction_/az_etender_/az_xt_ (3881–4004) formatida to'liq matn.

Link kiritilganda: takror tekshiruvi (3 ro'yxat bo'ylab, birinchi joylashuv asl) → "🔁 TAKROR — varaq, qator" + qizil fon #f8d7da; aks holda fetch → qator to'ldiriladi, № beriladi, Mos=Mos (I bo'sh bo'lsa), kunlik hisoblagichga qo'shiladi, Hisoblansin yangilanadi. Link o'chirilsa C,D,E,F,H,I tozalanadi (G,J–M qoladi). Xato → C = "❌ xabar".

## 3. Avtomatlar (scheduler)
| Davr | Ish |
|---|---|
| har tahrir | onEdit mantiqi (real vaqtda, API orqali) |
| 5 daq | qtSinxronlash: Hisoblandi → QT; boshqa status → QT'dan o'chir; shartnoma sweep; Hisoblansin'dan muddati o'tganlarni o'chir (23:00 kesimi); QT tartibla |
| 10 daq | qtAvtoQatnashilmadi (≤1 soat, N bo'sh → Qatnashilmadi/CHiqmadi); QT muddati o'tganlarni ko'chir |
| 10 daq | Dashboard qiymatlari |
| 15 daq | Lot tavsifi (N) to'ldirish; sayt 429/5xx → shu host 10 daq dam |
| 60 daq | arxivgaKochirish + hisoblansinStatusAvto (24 soat qolgan, Mos, K bo'sh → Hisoblanmadi, LOG "avtomatik") + QT muddati o'tganlar |
| 30 daq | Prays List havolalarini tuzatish (gid/qator siljishi) — Prays List Google Sheet'da qoladi |
Deadline ranglari (H bo'yicha, butun qator): o'tgan #B7B7B7, ≤1 kun #EA9999, ≤2 kun #B6D7A8, ≤3 kun #6AA84F, >3 kun #38761D, ≤1 soat #CC0000.

## 4. Hisobotlar (backend hisoblaydi)
### 4.1 📊 Dashboard — bugun qisqacha (yetishmaydigan/kerak/bo'sh/blok zalog, bugun tugaydigan, bugun qatnashildi, status yo'q, bugun tugaydi hisoblanmagan, narx berilmagan, firma tanlanmagan, ochiq savollar, shartnomalar); bo'limlar 1–9 (zalog firmalar/platformalar, lot ko'rsatkichlari bugun vs oldingi ish kuni, brokerlar natijasi, varaqlar holati jadvali, Hisoblansin holati, QT holati, kunlik hisobot: tanlangan kun / oldingi ish kuni / shu oy / jami).
### 4.2 📅 Kunlik hisobot — davr (Bugun/Kecha/7 kun/30 kun/Shu oy/Sana oralig'i/Jami) + 3 filtr. _DK manba: Hisoblansin ∪ Arxiv(Mos, Hisoblansin'da yo'q) — lot kesimi tugash sanasi; tur: H=Hisoblandi, B=tovar yo'q/kelmaydi, NY=narx bor lekin status emas, NN=narx yo'q. QT ∪ QT-otgan — qatnashish/natija; foyda=(L−K)×D, tannarx=K×D, shartnoma summa=L×D; natija Y/YQ. Kartalar: berilgan, hisoblandi, NY, NN, boshqa, qatnashildi (summa=lot summasi), qatnashilmadi, yutildi (L×D), yutqazildi, foyda, zarar, sof natija; tekshiruv; ogohlantirishlar (5 ta); kunlik grafik seriyasi (≤62 kun); lotlar jadvali.
### 4.3 Zalog paneli — firma × (bugun / keyingi ish kuni / keyingi kunlar) kerak zalog = Σ R (N bo'sh, H≥now); yetishmaydi = kerak − bo'sh (bo'sh balans bot bo'lmagani uchun 0 yoki qo'lda kiritiladigan balans); platformalar bo'yicha (link regex); lot ko'rsatkichlari bugun vs oldingi ish kuni; brokerlar bugun/kecha. Ish kunlari: WORKDAY (shanba-yakshanba).
### 4.4 Eski Dashboard (B yorliqlar, C qiymat) — 1632–1686 qoidalari; broker jadvali H:M.

## 5. Rollar
- RAHBAR: hammasi, Status (K) o'zgartirish, Sozlamalar, foydalanuvchilar.
- BROKER (Ali, Otabek, Aziz, Timur, Ismatov, Zufar, Ozod, Shoxrux, Malika): lot kiritish, I/J/L/M, QT K/L/N/O/Q/T, shartnoma E/F/G. Status K — faqat rahbar.
- NARXLOVCHI (Aziz): Hisoblansin L/M (+K faqat "Narxi to'g'ri kelmaydi" / "Bunaqa tovar yo'q" "—" bilan), Hisobot-in-price, Savollar.
- AGENT (API kaliti): narxlash agenti uchun REST (Hisoblansin L/M/K, Hisobot-in-price, Savollar o'qish/yozish).
Hamma tahrir LOG'ga.

## 6. Import — barcha varaqlar bazaga (lotlar, QT, QT-otgan, shartnoma, arxiv, LOG, savollar, hisobot-in-price, zalog_log tarixi, sozlamalar). Izohlardagi HYPERLINK formulalar → {text,url}.

## 7. Texnologiya
Java 21, Spring Boot 3.4 (web, data-jpa, security, validation, scheduling, websocket), PostgreSQL 16, Flyway, jjwt; React 18 + Vite + TypeScript, AG Grid Community (Sheets-ga o'xshash jadval, ko'p qatorli paste, dropdown, ranglar), Tauri 2 (exe). Docker compose VPS uchun.
