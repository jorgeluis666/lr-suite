-- ============================================================================
-- La bitácora del asistente acepta también los orígenes `agenda` y `push`
--
-- El motor (supabase/functions/_shared/asistente.ts) escribe dos orígenes más que el CHECK de
-- public.lr_suite_agenda_log.origen no admitía:
--
--   · `agenda`  no se pudo dejar el pedido de fin de semana / no se pudieron cancelar las citas anteriores
--   · `push`    no se pudo avisar del fin de semana
--
-- La base los rechazaba y anotar() se traga el error a propósito, así que esos apuntes de error
-- nunca se escribieron. Es el mismo fallo que ya se corrigió con `datos` y `voz`
-- (20261211070000_agenda_log_origenes.sql). Idempotente; lo mismo vive en
-- src/modules/agenda/BBDD/agenda.sql. tests/acrm/agenda-log-origenes.mjs compara el CHECK, el
-- tipo Origen y las llamadas reales.
-- ============================================================================

do $bitacora$
begin
  if to_regclass('public.lr_suite_agenda_log') is null then
    raise exception 'Falta public.lr_suite_agenda_log. Ejecuta antes src/modules/agenda/BBDD/agenda.sql';
  end if;
end $bitacora$;

alter table public.lr_suite_agenda_log
  drop constraint if exists lr_suite_agenda_log_origen_check;

alter table public.lr_suite_agenda_log
  add constraint lr_suite_agenda_log_origen_check
  check (origen in ('webhook', 'claude', 'validacion', 'calendar', 'panel', 'datos', 'voz', 'agenda', 'push'));
