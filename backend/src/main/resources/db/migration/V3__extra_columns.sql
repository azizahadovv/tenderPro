-- Foydalanuvchi qo'shadigan erkin ustunlar (GSH'dagi yangi ustun kabi) va ularning katak qiymatlari
CREATE TABLE extra_column (
    id         BIGSERIAL PRIMARY KEY,
    sheet      TEXT NOT NULL,
    title      TEXT NOT NULL,
    sort       INT NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX extra_column_sheet ON extra_column (sheet);

CREATE TABLE extra_cell (
    col_id     BIGINT NOT NULL REFERENCES extra_column (id) ON DELETE CASCADE,
    row_key    TEXT NOT NULL,
    value      TEXT NOT NULL,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (col_id, row_key)
);
