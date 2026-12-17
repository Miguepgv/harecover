-- Mesas que solo existen en el plano de un día. Null = mesa del plano habitual.
alter table dining_tables add column if not exists service_date date;

create index if not exists dining_tables_service_date_idx
  on dining_tables (service_date);
