create table if not exists table_day_opens (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  table_id uuid not null references dining_tables(id) on delete cascade,
  open_date date not null,
  unique (table_id, open_date)
);
