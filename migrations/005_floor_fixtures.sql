-- Piezas fijas del plano: palos (paredes), columnas y textos.
-- Forman parte del plano habitual y se ven todos los días.

create table if not exists floor_fixtures (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms(id) on delete cascade,
  kind text not null,
  text text not null default '',
  x double precision not null default 40,
  y double precision not null default 40,
  width double precision not null default 160,
  height double precision not null default 16,
  created_at timestamptz not null default now()
);

create index if not exists floor_fixtures_room_idx on floor_fixtures (room_id);
