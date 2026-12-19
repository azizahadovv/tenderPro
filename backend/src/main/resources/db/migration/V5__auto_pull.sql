-- Platformalardan avtomatik tortish: ko'rilgan lotlar (qayta qo'shilmasligi uchun, o'chirilganlari ham)
CREATE TABLE pull_seen (
    link_key  TEXT PRIMARY KEY,
    platform  TEXT NOT NULL DEFAULT '',
    title     TEXT,
    category  TEXT,
    matched   BOOLEAN NOT NULL DEFAULT FALSE,
    added     BOOLEAN NOT NULL DEFAULT FALSE,
    seen_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bazada bor (arxivdagilari ham) lotlar ko'rilgan hisoblanadi
INSERT INTO pull_seen (link_key, platform, title, matched, added)
SELECT DISTINCT ON (k) k, platform, left(name, 300), TRUE, TRUE
FROM (SELECT regexp_replace(link_key, '#arx[0-9]+$', '') AS k, platform, name, id
      FROM lot WHERE link_key IS NOT NULL AND link_key <> '' AND link_key NOT LIKE '#bosh%') t
ORDER BY k, id
ON CONFLICT DO NOTHING;

INSERT INTO setting (key, value) VALUES
    ('autopull.enabled', '0'),
    ('autopull.max_per_run', '30'),
    ('autopull.pages', '3'),
    ('autopull.platforms', 'shop,auc,et,xt,coop')
ON CONFLICT (key) DO NOTHING;
