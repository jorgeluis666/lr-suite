-- El «CRM fase 1» deja de estar al alcance de la clave anónima.
--
-- QUÉ ES ESTO. El 2 de noviembre de 2026 se aplicó a la base un src/modules/crm/BBDD/crm.sql de 803
-- líneas: cuatro tablas (lr_suite_crm_contactos, _identidades, _vinculos, _duplicados), media
-- docena de vistas y dieciséis funciones que unen en una ficha por persona lo que la Suite ya sabe
-- de cada contacto, repartido hoy en mc_leads, lr_suite_prospectos, las conversaciones y las citas
-- de la Agenda y la clave «quotes» de lr_suite_private_data.
--
-- Ese archivo nunca llegó a main: vive en la rama claude/festive-bell-5hzqao, que no tuvo PR ni se
-- fusionó. O sea, lo contrario del caso que teme la casa: no un archivo de BBDD que contradice a su
-- migración, sino un archivo que no está en el repositorio y cuyo SQL sí está en la base. Por eso
-- el inventario de los permisos por módulo no lo vio: el inventario sale del repositorio.
--
-- POR QUÉ HAY QUE CERRARLO. Las cuatro tablas están vacías, así que no hay datos expuestos. El
-- problema son tres RPC con `grant execute ... to authenticated` cuya única puerta es
-- lr_suite_crm_puede(), que es la puerta a secas de la Suite («esta cuenta está dada de alta»).
-- lr_suite_crm_sincronizar() es security definer y lee las fuentes por la vista lr_suite_crm_toques,
-- que es security_invoker: dentro de una función definer el «invoker» es el dueño de la función
-- —aquí postgres—, que se salta las RLS. Así que una cuenta con modulos = '{}' podía, con la clave
-- anónima, llamar a esa función, copiar en lr_suite_crm_* los teléfonos, los correos y los perfiles
-- de todos los contactos, y leerlos por la política «crm lee», que también es la puerta a secas.
-- Eso desvía los permisos por módulo que instaló 20261210120000_permisos_por_modulo.sql el mismo
-- día: lo que la política del módulo tapa en la fuente, la función definer lo copia a un sitio
-- legible.
--
-- QUÉ HACE. Le quita a `authenticated` —el rol con el que PostgREST atiende a la clave anónima— todo
-- lo que empiece por lr_suite_crm_: las tablas, las vistas y las funciones. No borra nada:
-- service_role se queda con todo, así que una Edge Function o un pg_cron del día de mañana siguen
-- pudiendo, y basta un `grant` para devolverlo cuando la fase 2 decida de qué módulo es esto (el id
-- «crm» no está en los doce de la barra lateral, y por eso aquí no se acota por módulo: no hay
-- módulo todavía que acotar).
--
-- Se recorre el catálogo por nombre en vez de escribir la lista: así entra también lo que crm.sql
-- crea con SQL dinámico (lr_suite_crm_toques, _actividades, lr_suite_crm_fuentes_incluidas()), que
-- en una lista escrita a mano se habría quedado fuera.
--
-- OJO, LO QUE ESTO NO ARREGLA. Si alguien retoma la rama claude/festive-bell-5hzqao y vuelve a
-- aplicar crm.sql, sus `grant` y sus políticas «crm lee» vuelven y el desvío con ellos. Ese archivo
-- tiene que cambiar su sección «quién puede» y sus políticas antes de volver a correr. Esta
-- migración no puede impedirlo desde aquí.
--
-- Es idempotente, y en una instalación nueva no hace nada: si esos objetos no existen, no hay nada
-- que quitar y no falla.

begin;

-- ── Las tablas y las vistas ─────────────────────────────────────────────────────────────────────
do $relaciones$
declare
  v record;
  v_cuantas integer := 0;
begin
  for v in
    select c.oid::regclass::text as objeto, c.relkind as clase
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname like 'lr\_suite\_crm\_%'
      and c.relkind in ('r', 'p', 'v', 'm')
    order by 1
  loop
    execute format('revoke all on %s from authenticated, anon, PUBLIC', v.objeto);
    v_cuantas := v_cuantas + 1;
    raise notice 'sin permisos para authenticated: % (%)', v.objeto, v.clase;
  end loop;

  if v_cuantas = 0 then
    raise notice 'no hay tablas ni vistas lr_suite_crm_* en esta base: nada que quitar';
  else
    raise notice '% tablas y vistas del CRM fase 1 quedan solo para service_role', v_cuantas;
  end if;
end $relaciones$;

-- ── Las funciones ───────────────────────────────────────────────────────────────────────────────
-- Aquí está lo que de verdad abría el desvío: sincronizar(), fusionar() y distintos(). Se quitan
-- todas las del prefijo y no solo esas tres, porque las demás son sus auxiliares y ninguna tiene
-- que estar al alcance del navegador mientras el módulo no exista.
do $funciones$
declare
  v record;
  v_cuantas integer := 0;
begin
  for v in
    select p.oid::regprocedure::text as firma
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'lr\_suite\_crm\_%'
      and p.prokind = 'f'
    order by 1
  loop
    execute format('revoke all on function %s from authenticated, anon, PUBLIC', v.firma);
    v_cuantas := v_cuantas + 1;
    raise notice 'sin permisos para authenticated: %', v.firma;
  end loop;

  if v_cuantas = 0 then
    raise notice 'no hay funciones lr_suite_crm_* en esta base: nada que quitar';
  else
    raise notice '% funciones del CRM fase 1 quedan solo para service_role', v_cuantas;
  end if;
end $funciones$;

commit;

notify pgrst, 'reload schema';

-- Para ver que quedó, en el campo «comprobación» del workflow «Aplicar una migración»:
--   select 'relacion ' || c.oid::regclass::text as objeto,
--          has_table_privilege('authenticated', c.oid, 'select') as authenticated_puede
--     from pg_class c join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname = 'public' and c.relname like 'lr\_suite\_crm\_%'
--      and c.relkind in ('r','p','v','m')
--   union all
--   select 'funcion ' || p.oid::regprocedure::text,
--          has_function_privilege('authenticated', p.oid, 'execute')
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname like 'lr\_suite\_crm\_%' and p.prokind = 'f'
--   order by 1;
--
-- Las dos columnas de authenticated_puede tienen que salir todas en false.
