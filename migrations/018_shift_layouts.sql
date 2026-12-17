-- El plano del mediodía y el de la noche de una misma fecha son independientes.
-- Lo ya guardado se queda en el mediodía. La noche vuelve al plano habitual.

alter table daily_table_layouts
  add column if not exists shift text not null default 'day';

alter table daily_table_layouts
  drop constraint if exists daily_table_layouts_shift_check;

alter table daily_table_layouts
  add constraint daily_table_layouts_shift_check
  check (shift in ('day', 'night'));

alter table daily_table_layouts
  drop constraint if exists daily_table_layouts_pkey;

alter table daily_table_layouts
  add primary key (layout_date, shift, table_id);

alter table dining_tables
  add column if not exists service_shift text;

alter table dining_tables
  drop constraint if exists dining_tables_service_shift_check;

alter table dining_tables
  add constraint dining_tables_service_shift_check
  check (service_shift is null or service_shift in ('day', 'night'));

update dining_tables
set service_shift = 'day'
where service_date is not null and service_shift is null;
