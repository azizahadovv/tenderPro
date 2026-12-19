-- Avto-tortish navbati: mos kelgan, lekin bir yurish chegarasiga sig'magan lotlar keyingi yurishda qo'shiladi
ALTER TABLE pull_seen ADD COLUMN link TEXT;
ALTER TABLE pull_seen ADD COLUMN list TEXT;
CREATE INDEX pull_seen_queue ON pull_seen (seen_at) WHERE matched AND NOT added;

INSERT INTO setting (key, value) VALUES
    ('autopull.shop.max_requests', '600'),
    ('autopull.shop.last_id', '')
ON CONFLICT (key) DO NOTHING;
