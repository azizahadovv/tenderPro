-- Navbatdagi lotning tayyor ma'lumoti (sahifasi yo'q manbalar uchun, masalan cooperation): JSON
alter table pull_seen add column if not exists data text;
