-- Dublikat kaliti endi http/https, www, ?… / #… qismi va oxiridagi "/" yoki tinish belgisiga bog'liq emas.
-- Mavjud yozuvlar kaliti qayta hisoblanadi; arxiv yozuvlaridagi "#arx…" qo'shimchasi saqlanadi.
UPDATE lot
SET link_key = regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(btrim(link)), '^https?://', ''), '^www\.', ''), '[?#].*$', ''), '[/,;.\s]+$', '')
               || coalesce(substring(link_key from '#arx.*$'), '')
WHERE link <> '' AND link_key NOT LIKE '#bosh%';
