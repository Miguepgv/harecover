alter table reservations add column if not exists email text;
alter table reservations add column if not exists source text not null default 'staff';
alter table reservations add column if not exists guest_confirmed_at timestamptz;
alter table reservations add column if not exists confirm_token text;
alter table reservations add column if not exists day_email_sent_at timestamptz;

create unique index if not exists reservations_confirm_token_idx
  on reservations (confirm_token)
  where confirm_token is not null;

create table if not exists online_shifts (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  service_date date,
  weekday smallint,
  shift text not null,
  is_open boolean not null default false,
  opens_at text not null default '13:00',
  closes_at text not null default '16:30',
  slots text[] not null default '{}',
  check (shift in ('day', 'night')),
  check (weekday is null or weekday between 1 and 7),
  check (
    (service_date is not null and weekday is null)
    or (service_date is null and weekday is not null)
  )
);

create unique index if not exists online_shifts_date_idx
  on online_shifts (venue_id, service_date, shift)
  where service_date is not null;

create unique index if not exists online_shifts_week_idx
  on online_shifts (venue_id, weekday, shift)
  where service_date is null;

create table if not exists table_blocks (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  table_id uuid not null references dining_tables(id) on delete cascade,
  block_date date,
  created_at timestamptz not null default now()
);

create unique index if not exists table_blocks_day_idx
  on table_blocks (table_id, block_date)
  where block_date is not null;

create unique index if not exists table_blocks_forever_idx
  on table_blocks (table_id)
  where block_date is null;

create table if not exists online_mail (
  venue_id uuid primary key references venues(id) on delete cascade,
  from_name text not null default '',
  from_email text not null default '',
  smtp_host text not null default '',
  smtp_port integer not null default 587,
  smtp_user text not null default '',
  smtp_password text not null default '',
  confirm_subject text not null default '',
  confirm_body text not null default '',
  day_subject text not null default '',
  day_body text not null default ''
);
