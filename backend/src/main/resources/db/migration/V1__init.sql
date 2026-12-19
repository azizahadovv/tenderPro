-- NSB Lot Tizimi — baza sxemasi (Google Sheets varaqlariga mos)

CREATE TABLE app_user (
  id            BIGSERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('ADMIN','BROKER','PRICER','VIEWER')),
  broker_name   TEXT,                       -- "Broker" ustunidagi nom (Aziz, Malika...)
  api_key       TEXT UNIQUE,                -- agent (narxlash) uchun
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE firm (
  id     SERIAL PRIMARY KEY,
  name   TEXT NOT NULL UNIQUE,
  stir   TEXT,
  sort   INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

-- Sozlamalar ro'yxatlari: BROKER, STATUS, MOS, CATEGORY, QATNASHILDI, SHARTNOMA, SH_HOLAT
CREATE TABLE ref_item (
  id    SERIAL PRIMARY KEY,
  kind  TEXT NOT NULL,
  value TEXT NOT NULL,
  sort  INT NOT NULL DEFAULT 0,
  color TEXT,
  UNIQUE (kind, value)
);

CREATE TABLE setting (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE SEQUENCE lot_seq_no START 1;

-- Manba varaqlar (Elektron Do'kon / Auksion / Tender) + Arxiv (archived_at)
CREATE TABLE lot (
  id            BIGSERIAL PRIMARY KEY,
  seq_no        INT,                                  -- A №
  list          TEXT NOT NULL,                        -- "Elektron Do'kon" | "Auksion" | "Tender"
  link          TEXT NOT NULL,                        -- B
  link_key      TEXT NOT NULL,                        -- normUrl(link)
  platform      TEXT NOT NULL DEFAULT 'boshqa',       -- shop | auc | et | xt | coop | ebirja | boshqa
  name          TEXT,                                 -- C
  c_note        TEXT,                                 -- C katak izohi (platforma tavsifi)
  qty           NUMERIC(18,3),                        -- D
  price         NUMERIC(18,2),                        -- E
  total         NUMERIC(18,2),                        -- F
  buyer         TEXT,                                 -- G
  end_time      TIMESTAMPTZ,                          -- H
  mos           TEXT,                                 -- I
  broker        TEXT,                                 -- J
  status        TEXT,                                 -- K
  our_price     TEXT,                                 -- L (matn: "$1000" / "5 535 000 so'm")
  note          TEXT,                                 -- M (Izoh matni)
  note_url      TEXT,                                 -- M havola (HYPERLINK)
  lot_desc      TEXT,                                 -- N Lot tavsifi (Hisoblansin)
  lot_desc_url  TEXT,
  extra_o       TEXT,                                 -- O
  extra_p       TEXT,                                 -- P
  duplicate_of  BIGINT REFERENCES lot(id),            -- 🔁 TAKROR
  fetch_error   TEXT,                                 -- ❌ xato
  archived_at   TIMESTAMPTZ,                          -- Arxiv
  row_order     INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by    TEXT,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by    TEXT
);
CREATE UNIQUE INDEX ux_lot_link_key ON lot(link_key) WHERE duplicate_of IS NULL;
CREATE INDEX ix_lot_end_time ON lot(end_time);
CREATE INDEX ix_lot_status ON lot(status);
CREATE INDEX ix_lot_list ON lot(list) WHERE archived_at IS NULL;
CREATE INDEX ix_lot_archived ON lot(archived_at);

-- Qatnashishga tayyor (+ muddati o'tganlar: expired_at IS NOT NULL)
CREATE TABLE qt_entry (
  id            BIGSERIAL PRIMARY KEY,
  lot_id        BIGINT NOT NULL UNIQUE REFERENCES lot(id),
  prixod_price  TEXT,                                 -- I  ← manba L
  narx_berdi    TEXT,                                 -- J  ← manba J
  perech_price  NUMERIC(18,2),                        -- K
  broker_price  NUMERIC(18,2),                        -- L
  qatnashildi   TEXT,                                 -- N
  shartnoma     TEXT,                                 -- O
  royxat        TEXT,                                 -- P
  taxminiy      NUMERIC(18,2),                        -- Q
  firm_id       INT REFERENCES firm(id),              -- T
  izoh          TEXT,                                 -- muddati o'tganlar T
  expired_at    TIMESTAMPTZ,                          -- Ko'chirilgan vaqt
  row_order     INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by    TEXT,
  foyda_pct     NUMERIC(10,2) GENERATED ALWAYS AS (
    CASE WHEN perech_price > 0 AND broker_price > 0
         THEN round((broker_price - perech_price) / perech_price * 100, 2) END) STORED
);
CREATE INDEX ix_qt_expired ON qt_entry(expired_at);

-- CHiqgan shartnoma holati
CREATE TABLE contract (
  id         BIGSERIAL PRIMARY KEY,
  lot_id     BIGINT NOT NULL UNIQUE REFERENCES lot(id),
  buyer      TEXT,
  end_time   TIMESTAMPTZ,
  amount     NUMERIC(18,2),                           -- E SHartnoma Summasi
  state      TEXT,                                    -- F Bajarilgan / Bajarilmagan
  note       TEXT,                                    -- G
  row_order  INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- LOG
CREATE TABLE change_log (
  id      BIGSERIAL PRIMARY KEY,
  at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  who     TEXT,
  sheet   TEXT,
  row_no  INT,
  link    TEXT,
  col     TEXT,
  old_val TEXT,
  new_val TEXT
);
CREATE INDEX ix_change_log_at ON change_log(at DESC);

-- Savollar
CREATE TABLE question (
  id       BIGSERIAL PRIMARY KEY,
  at       TIMESTAMPTZ,
  lot_id   BIGINT REFERENCES lot(id),
  link     TEXT,
  product  TEXT,
  end_time TIMESTAMPTZ,
  question TEXT,
  answer   TEXT,
  state    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Hisobot-in-price: har lot uchun blok + qatorlar
CREATE TABLE price_report (
  id         BIGSERIAL PRIMARY KEY,
  lot_id     BIGINT REFERENCES lot(id),
  link       TEXT,
  title      TEXT NOT NULL,
  sort       INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT
);
CREATE TABLE price_report_row (
  id          BIGSERIAL PRIMARY KEY,
  report_id   BIGINT NOT NULL REFERENCES price_report(id) ON DELETE CASCADE,
  pos         INT NOT NULL DEFAULT 0,
  no          TEXT,
  product     TEXT,
  qty         TEXT,
  unit_price  TEXT,
  total       TEXT,
  source_text TEXT,
  source_url  TEXT,
  descr       TEXT,
  is_total    BOOLEAN NOT NULL DEFAULT FALSE
);

-- Firma balanslari (bot o'rniga qo'lda yoki bo'sh)
CREATE TABLE firm_balance (
  firm_id    INT NOT NULL REFERENCES firm(id),
  platform   TEXT NOT NULL,
  free_amt   NUMERIC(18,2) NOT NULL DEFAULT 0,
  blocked    NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_amt  NUMERIC(18,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, platform)
);

-- Zalog_log tarixi (import)
CREATE TABLE zalog_log (
  id        BIGSERIAL PRIMARY KEY,
  at        TIMESTAMPTZ,
  bot_key   TEXT,
  firm      TEXT,
  stir      TEXT,
  platform  TEXT,
  total_amt NUMERIC(18,2),
  free_amt  NUMERIC(18,2),
  blocked   NUMERIC(18,2),
  detail    TEXT,
  read_at   TEXT,
  state     TEXT,
  acc_id    TEXT
);

CREATE TABLE sync_log (
  id   BIGSERIAL PRIMARY KEY,
  at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  func TEXT,
  msg  TEXT
);

CREATE TABLE fetch_cache (
  link_key   TEXT PRIMARY KEY,
  payload    JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Boshlang'ich ma'lumotlar
INSERT INTO ref_item(kind, value, sort) VALUES
 ('BROKER','Ali',1),('BROKER','Otabek',2),('BROKER','Aziz',3),('BROKER','Timur',4),
 ('BROKER','Ismatov',5),('BROKER','Zufar',6),('BROKER','Ozod',7),('BROKER','Shoxrux',8),('BROKER','Malika',9),
 ('STATUS','Hisoblandi',1),('STATUS','Hisoblanmadi',2),('STATUS','Bunaqa tovar yo''q',3),('STATUS','Narxi to''g''ri kelmaydi',4),
 ('MOS','Mos',1),('MOS','Mos emas',2),
 ('QATNASHILDI','Qatnashildi',1),('QATNASHILDI','Qatnashilmadi',2),
 ('SHARTNOMA','chiqdi',1),('SHARTNOMA','CHiqmadi',2),
 ('SH_HOLAT','Bajarilgan',1),('SH_HOLAT','Bajarilmagan',2),
 ('CATEGORY','Оборудование компьютерное, электронное и оптическое',1),
 ('CATEGORY','Машины и оборудование, не включенные в другие группировки',2),
 ('CATEGORY','Оборудование электрическое',3);

INSERT INTO firm(name, stir, sort) VALUES
 ('"NEW STAR BUKHARA" МЧЖ','302037932',1),
 ('YASHIN  BUSINESSMAN MCHJ','310621622',2),
 ('INTER TECHNO TRUST MCHJ','308974032',3),
 ('NSB TECH MCHJ','310955791',4),
 ('ООО SHOFIRKON MEGA FAYZ',NULL,5),
 ('CITY BOYS FAYZ MCHJ',NULL,6),
 ('"UMIDABONU AZIZBEK SAVDO" MCHJ',NULL,7);

INSERT INTO setting(key, value) VALUES
 ('bhm','440000'),
 ('zalog.pct','3'),
 ('komissiya.pct','0.15'),
 ('zalog.extra.max_bhm','100'),
 ('zalog.extra.threshold.pct','20'),
 ('status.auto.hours','24'),
 ('cutoff.hour','23'),
 ('proxy.url','https://square-forest-c096nsb-koprik.yashinbekya.workers.dev'),
 ('proxy.key','Yashin-Buxoro-777'),
 ('color.d1','#EA9999'),('color.d2','#B6D7A8'),('color.d3','#6AA84F'),('color.d4','#38761D'),
 ('color.expired','#B7B7B7'),('color.h1','#CC0000'),('color.dup','#F8D7DA');
