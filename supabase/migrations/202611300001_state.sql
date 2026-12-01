create table public.caja (
  id integer primary key,
  rev bigint not null,
  body text not null
);
alter table public.caja enable row level security;
revoke all privileges on table public.caja from public, anon, authenticated;
revoke all privileges on table public.caja from service_role;
grant select, insert, update on table public.caja to service_role;
comment on table public.caja is 'Estado original de Renara V69; acceso exclusivamente mediante backend autorizado. Sin datos de semilla.';
comment on column public.caja.rev is 'Revision original para control de concurrencia; no reiniciar al restaurar.';
comment on column public.caja.body is 'JSON original almacenado como texto para preservar datos e integridad.';
