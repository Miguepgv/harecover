-- Disposición del plano por día. La posición base sigue en dining_tables.
-- Si no hay fila para una mesa y una fecha, ese día usa el plano habitual.

create table if not exists daily_table_layouts (
  layout_date date not null,
  table_id uuid not null references dining_tables(id) on delete cascade,
  x double precision not null,
  y double precision not null,
  group_id uuid not null,
  primary key (layout_date, table_id)
);

create index if not exists daily_table_layouts_date_idx
  on daily_table_layouts (layout_date);

create index if not exists daily_table_layouts_group_idx
  on daily_table_layouts (layout_date, group_id);
