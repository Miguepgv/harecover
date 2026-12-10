-- Las mesas rectangulares pueden ir en horizontal o en vertical.
alter table dining_tables
  add column if not exists orientation text not null default 'horizontal';
