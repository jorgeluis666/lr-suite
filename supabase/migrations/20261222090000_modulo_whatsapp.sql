-- El Agente WhatsApp pasa a ser un módulo propio, y la base tiene que enterarse.
--
-- ── Qué cambió arriba ───────────────────────────────────────────────────────────────────────────
-- Hasta la cuadragésima segunda tanda la bandeja de WhatsApp era un «div» hermano de la tabla de
-- leads dentro del CRM, y un botón decidía cuál de los dos se veía. Ahora es un módulo de la barra
-- lateral, con su id: «whatsapp».
--
-- ── Por qué hace falta esto ─────────────────────────────────────────────────────────────────────
-- Desde el 10-12-2026 el permiso por módulo no decide solo lo que se dibuja: lo decide la base, con
-- public.lr_suite_tiene_modulo(). Las tres tablas que lee la bandeja —conversaciones, mensajes y la
-- config del bot— están abiertas a array['agenda', 'prospeccion'], y lo mismo las dos funciones de
-- asignar, que la bandeja llama por RPC desde el navegador.
--
-- Sin este archivo, a quien se le marque «whatsapp» y NO tenga además el CRM o la Agenda le sale la
-- bandeja vacía, sin un error que lo explique. No es una hipótesis: es exactamente lo que ya pasó
-- cuando esas tablas se acotaron a «agenda», y está escrito en src/modules/agenda/BBDD/agenda.sql y
-- en src/modules/usuarios-claves/README.md. Es el mismo fallo, un módulo más tarde.
--
-- Quien tenga el CRM o la Agenda —hoy, todos— sigue viendo la bandeja igual aunque esto no se haya
-- ejecutado. Por eso el despliegue del código no depende de este archivo; lo que depende es poder
-- dar el módulo nuevo SIN dar el CRM entero, que es justo para lo que sirve haberlo separado.
--
-- ── Dónde más está escrito ──────────────────────────────────────────────────────────────────────
-- src/modules/agenda/BBDD/agenda.sql lleva el mismo array en el mismo commit. Si solo estuviera
-- aquí, reinstalar la Agenda devolvería sus políticas a array['agenda', 'prospeccion'] y la bandeja
-- se vaciaría meses después sin que nadie atara una cosa con la otra.
--
-- Es idempotente: volver a ejecutarlo no hace nada nuevo.

-- ── 1. Las tres tablas que comparten la Agenda, el CRM y la bandeja ─────────────────────────────
do $politicas$
declare
  v_tabla text;
  v_tablas constant text[] := array[
    'lr_suite_agenda_config',
    'lr_suite_agenda_conversaciones',
    'lr_suite_agenda_mensajes'
  ];
  v_modulos constant text[] := array['agenda', 'prospeccion', 'whatsapp'];
begin
  if to_regprocedure('public.is_lr_suite_pending_user()') is null
    or to_regprocedure('public.lr_suite_tiene_modulo(text[])') is null then
    raise exception
      'Faltan las llaves de LR Suite. Ejecuta antes src/modules/usuarios-claves/BBDD/perfiles.sql';
  end if;

  foreach v_tabla in array v_tablas loop
    if to_regclass('public.' || v_tabla) is null then
      raise notice 'no está instalada en esta base: %', v_tabla;
      continue;
    end if;
    -- Mismos nombres y mismo cuerpo que src/modules/agenda/BBDD/agenda.sql: lo único que cambia es
    -- el array. Se recrean en vez de parchear el texto del catálogo porque así dicen lo mismo que
    -- su archivo de origen, y reinstalar la Agenda después de esto no cambia nada.
    execute format('drop policy if exists "agenda lee" on public.%I', v_tabla);
    execute format('drop policy if exists "agenda inserta" on public.%I', v_tabla);
    execute format('drop policy if exists "agenda actualiza" on public.%I', v_tabla);
    execute format('drop policy if exists "agenda borra" on public.%I', v_tabla);

    execute format(
      'create policy "agenda lee" on public.%I for select to authenticated
         using (public.is_lr_suite_pending_user()
                and (select public.lr_suite_tiene_modulo(%L::text[])))', v_tabla, v_modulos);
    execute format(
      'create policy "agenda inserta" on public.%I for insert to authenticated
         with check (public.is_lr_suite_pending_user()
                     and (select public.lr_suite_tiene_modulo(%L::text[])))', v_tabla, v_modulos);
    execute format(
      'create policy "agenda actualiza" on public.%I for update to authenticated
         using (public.is_lr_suite_pending_user()
                and (select public.lr_suite_tiene_modulo(%L::text[])))
         with check (public.is_lr_suite_pending_user()
                     and (select public.lr_suite_tiene_modulo(%L::text[])))', v_tabla, v_modulos, v_modulos);
    execute format(
      'create policy "agenda borra" on public.%I for delete to authenticated
         using (public.is_lr_suite_pending_user()
                and (select public.lr_suite_tiene_modulo(%L::text[])))', v_tabla, v_modulos);
    raise notice 'políticas de % al día: %', v_tabla, v_modulos;
  end loop;
end $politicas$;

-- ── 2. Las dos funciones de asignar, que la bandeja llama por RPC ───────────────────────────────
-- Son security definer y llevan la llave dentro, puesta por 20261210120000_permisos_por_modulo.sql
-- con pg_get_functiondef(). Aquí se hace lo mismo: se saca su definición y se le añade el módulo
-- nuevo a la lista, sin reescribir el cuerpo a mano —que es lo que se desactualiza.
do $funciones$
declare
  v record;
  v_def text;
  v_viejo constant text := '{agenda,prospeccion}';
  v_nuevo constant text := '{agenda,prospeccion,whatsapp}';
  v_cuantas integer := 0;
begin
  for v in
    select p.oid, p.oid::regprocedure::text as firma
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('lr_suite_agenda_asignar', 'lr_suite_agenda_asignar_masivo')
  loop
    v_def := pg_get_functiondef(v.oid);
    -- Ya pasada, o nunca envuelta: en los dos casos no hay nada que hacer aquí.
    if position(v_viejo in v_def) = 0 then
      if position(v_nuevo in v_def) = 0 then
        raise notice '%() no pide la lista de módulos; se deja como está', v.firma;
      end if;
      continue;
    end if;
    execute replace(v_def, v_viejo, v_nuevo);
    v_cuantas := v_cuantas + 1;
    raise notice '%() pasa a aceptar también «whatsapp»', v.firma;
  end loop;
  if v_cuantas = 0 then
    raise notice 'ninguna función que cambiar: o ya estaban al día o no están instaladas';
  end if;
end $funciones$;

-- ── 3. Comprobación, de solo lectura ────────────────────────────────────────────────────────────
-- Las tres tablas tienen que decir «whatsapp» en sus cuatro políticas, y las dos funciones en su
-- cuerpo. Lo que salga con «al día = false» es lo que no quedó.
--
--   select tablename, policyname,
--          (coalesce(qual, '') || coalesce(with_check, '')) like '%whatsapp%' as "al día"
--     from pg_policies
--    where schemaname = 'public'
--      and tablename in ('lr_suite_agenda_config', 'lr_suite_agenda_conversaciones',
--                        'lr_suite_agenda_mensajes')
--    order by tablename, policyname;
--
--   select p.oid::regprocedure::text as funcion,
--          pg_get_functiondef(p.oid) like '%whatsapp%' as "al día"
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public'
--      and p.proname in ('lr_suite_agenda_asignar', 'lr_suite_agenda_asignar_masivo');
