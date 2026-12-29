-- El borrado masivo de la bandeja acepta también el módulo «whatsapp».
--
-- Lo dejó abierto la cuadragésima segunda tanda, cuando el Agente WhatsApp salió del CRM a su
-- propio módulo. Aquella migración recorrió las tres tablas y las dos funciones de asignar, pero no
-- lr_suite_agenda_borrar_masivo: el borrado siguió pidiendo «prospeccion» mientras la bandeja que lo
-- ofrece pasaba a vivir en «whatsapp». A quien tenga solo el módulo nuevo, la bandeja le pinta el
-- botón, le pide confirmación y el borrado le falla con «Cuenta no autorizada». No pierde nada
-- —falla del lado seguro—, pero se le ofrece algo que no puede hacer.
--
-- Se escapó por dos motivos a la vez, y el segundo es el que vuelve:
--   1. La lista de nombres de aquella migración no la incluía.
--   2. Su replace buscaba «'{agenda,prospeccion}'», y esta función no usa la forma de lista: dice
--      lr_suite_tiene_modulo('prospeccion'), en singular. Aunque hubiera estado en la lista, el
--      replace no habría encontrado nada —y habría seguido adelante sin decirlo—.
--
-- Por eso aquí el replace COMPRUEBA que encontró lo que buscaba y revienta si no. Una migración que
-- no hace nada y acaba en verde es peor que una que falla: deja el permiso como estaba y, encima,
-- la sensación de que ya está arreglado.
--
-- Qué NO cambia: borrar sigue fuera del alcance de «agenda». El archivo que creó estas dos funciones
-- lo dice expreso —«asignar lo hace quien tenga Agenda o Prospección; borrar, solo Prospección»— y
-- ampliarlo sería dar un permiso nuevo a quien hoy no lo tiene, que no es lo que esta migración
-- viene a hacer. Lo único que entra es el módulo donde la bandeja vive ahora.
--
-- Es idempotente: si la función ya nombra «whatsapp», no hace nada y lo dice.

begin;

do $migracion$
declare
  v_def text;
  v_viejo constant text := 'lr_suite_tiene_modulo(''prospeccion'')';
  v_nuevo constant text := 'lr_suite_tiene_modulo(''{prospeccion,whatsapp}''::text[])';
begin
  if to_regprocedure('public.lr_suite_agenda_borrar_masivo(text[])') is null then
    raise exception 'Falta public.lr_suite_agenda_borrar_masivo(text[]). Aplica antes supabase/migrations/20261212130000_agenda_acciones_masivas.sql';
  end if;

  select pg_get_functiondef(to_regprocedure('public.lr_suite_agenda_borrar_masivo(text[])')) into v_def;

  if position(v_nuevo in v_def) > 0 then
    raise notice 'lr_suite_agenda_borrar_masivo ya nombra whatsapp: no se toca.';
    return;
  end if;

  -- La comprobación que faltó en la tanda 42: si el patrón no está, no se sigue adelante en silencio.
  if position(v_viejo in v_def) = 0 then
    raise exception 'lr_suite_agenda_borrar_masivo no contiene %. Su cuerpo cambió: revísalo a mano antes de seguir.', v_viejo;
  end if;

  execute replace(v_def, v_viejo, v_nuevo);
  raise notice 'lr_suite_agenda_borrar_masivo ahora acepta prospeccion y whatsapp.';
end $migracion$;

commit;

-- Para verlo después (la segunda tiene que devolver una fila con los dos módulos):
--
--   select p.oid::regprocedure::text as funcion,
--          pg_get_functiondef(p.oid) ilike '%{prospeccion,whatsapp}%' as nombra_whatsapp
--     from pg_proc p
--     join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public'
--      and p.proname in ('lr_suite_agenda_asignar', 'lr_suite_agenda_asignar_masivo',
--                        'lr_suite_agenda_borrar_masivo');
