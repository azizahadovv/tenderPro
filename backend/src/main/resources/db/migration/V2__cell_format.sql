-- Katak bezagi (qalin, kursiv, matn va fon rangi, tekislash) — GSH'dagi kabi hamma xodimga bir xil ko'rinadi.
-- sheet: sahifa nomi; row_key: qator identifikatori (lot id va h.k.); col: ustun kaliti; fmt: JSON, masalan {"b":1,"c":"#c5221f"}
CREATE TABLE cell_format (
    sheet      text NOT NULL,
    row_key    text NOT NULL,
    col        text NOT NULL,
    fmt        text NOT NULL,
    updated_by text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (sheet, row_key, col)
);
