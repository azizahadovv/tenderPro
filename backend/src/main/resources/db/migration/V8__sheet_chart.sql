-- Saqlangan diagrammalar: ta'rifi saqlanadi (qaysi qatorlar va ustunlar), sonlar jonli hisoblanadi
create table if not exists sheet_chart (
    id         bigserial primary key,
    sheet      text not null,
    title      text not null,
    spec       text not null,
    created_by text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index if not exists sheet_chart_sheet on sheet_chart (sheet);
