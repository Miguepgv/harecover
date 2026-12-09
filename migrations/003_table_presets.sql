-- Preferencias de mesa: tamaño / altura / forma + rango de comensales.
-- Las medidas en píxeles (width/height) se derivan del tamaño y la forma.

alter table dining_tables
  add column if not exists size_preset text not null default 'medium';

alter table dining_tables
  add column if not exists height_preset text not null default 'low';

alter table dining_tables
  add column if not exists min_seats integer not null default 1;

update dining_tables
set min_seats = greatest(1, least(seats, min_seats))
where min_seats > seats;

-- Mesas casi cuadradas que venían como "rect" pasan a "square"
update dining_tables
set shape = 'square'
where shape = 'rect'
  and abs(width - height) < 10;
