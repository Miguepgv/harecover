create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  width integer not null default 900,
  height integer not null default 640,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists dining_tables (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms(id) on delete cascade,
  label text not null,
  x double precision not null default 40,
  y double precision not null default 40,
  width double precision not null default 88,
  height double precision not null default 88,
  seats integer not null default 4,
  shape text not null default 'rect',
  created_at timestamptz not null default now()
);

create table if not exists table_combinations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_pax integer not null,
  max_pax integer not null,
  priority integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists table_combination_members (
  combination_id uuid not null references table_combinations(id) on delete cascade,
  table_id uuid not null references dining_tables(id) on delete cascade,
  primary key (combination_id, table_id)
);

create table if not exists reservations (
  id uuid primary key default gen_random_uuid(),
  reservation_date date not null,
  reservation_time time not null,
  guest_name text not null,
  phone text,
  pax integer not null,
  notes text,
  preferred_table_id uuid references dining_tables(id) on delete set null,
  status text not null default 'confirmed',
  created_at timestamptz not null default now()
);

create table if not exists reservation_tables (
  reservation_id uuid not null references reservations(id) on delete cascade,
  table_id uuid not null references dining_tables(id) on delete cascade,
  primary key (reservation_id, table_id)
);

create index if not exists reservations_date_idx on reservations (reservation_date);
create index if not exists dining_tables_room_idx on dining_tables (room_id);
