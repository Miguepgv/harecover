create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  service_date date not null,
  guest_name text not null,
  phone text,
  pax integer not null default 2,
  notes text,
  created_at timestamptz not null default now(),
  check (pax between 1 and 20)
);

create index if not exists waitlist_venue_date_idx
  on waitlist (venue_id, service_date, created_at);
