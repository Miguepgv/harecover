-- Multi-bar support: each venue has its own rooms, tables, combinations and reservations.

create table if not exists venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

insert into venues (id, name, slug)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Harecover', 'harecover')
on conflict (slug) do nothing;

alter table rooms
  add column if not exists venue_id uuid references venues(id) on delete cascade;

alter table table_combinations
  add column if not exists venue_id uuid references venues(id) on delete cascade;

alter table reservations
  add column if not exists venue_id uuid references venues(id) on delete cascade;

update rooms
set venue_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'
where venue_id is null;

update table_combinations
set venue_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'
where venue_id is null;

update reservations
set venue_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'
where venue_id is null;

create index if not exists rooms_venue_idx on rooms (venue_id);
create index if not exists combinations_venue_idx on table_combinations (venue_id);
create index if not exists reservations_venue_date_idx on reservations (venue_id, reservation_date);
