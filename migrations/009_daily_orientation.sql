-- Giro de las mesas juntas, solo para ese día. Null usa la orientación del plano habitual.
alter table daily_table_layouts
  add column if not exists orientation text;

alter table daily_table_layouts
  drop constraint if exists daily_table_layouts_orientation_check;

alter table daily_table_layouts
  add constraint daily_table_layouts_orientation_check
  check (orientation is null or orientation in ('horizontal', 'vertical'));
