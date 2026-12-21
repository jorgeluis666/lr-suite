-- Los ejemplos de criterio reciben su tenant_id
--
-- leerCriterios (supabase/functions/_shared/datos.ts) filtra por `tenant_id`, pero
-- lr_suite_agenda_criterio quedó fuera de la lista de tablas a las que la migración multicliente
-- (20261209093000) añadió esa columna. La consulta fallaba en cada mensaje con «column tenant_id
-- does not exist»; el código lo anota como error de «datos» y sigue sin ejemplos, así que el
-- asistente nunca vio los criterios y la Agenda acumulaba errores (22 en 7 días).
--
-- Mismo tratamiento que las demás tablas: nullable, relleno con el cliente cero, default y not null.
-- Idempotente.

alter table public.lr_suite_agenda_criterio
  add column if not exists tenant_id uuid references public.lr_agente_tenants(id);

update public.lr_suite_agenda_criterio
  set tenant_id = public.lr_agente_tenant_cero()
  where tenant_id is null;

alter table public.lr_suite_agenda_criterio
  alter column tenant_id set default public.lr_agente_tenant_cero();

alter table public.lr_suite_agenda_criterio
  alter column tenant_id set not null;

create index if not exists lr_suite_agenda_criterio_tenant_idx
  on public.lr_suite_agenda_criterio(tenant_id);
