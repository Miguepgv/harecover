alter table reservations
  add column if not exists booked_by text;
