-- ============================================================================
-- La bitácora del asistente acepta los siete orígenes que el motor escribe
--
-- El CHECK de public.lr_suite_agenda_log.origen nació con cinco valores —webhook, claude,
-- validacion, calendar, panel— y el motor escribe dos más:
--
--   · `voz`    supabase/functions/_shared/voz.ts     (4 apuntes: transcribir una nota de voz)
--   · `datos`  supabase/functions/_shared/datos.ts   (1 apunte: leer los ejemplos de criterio)
--
-- La base los rechazaba por violar la restricción. Y como anotar() se traga el error a propósito
-- —un bot que deja de contestar porque no pudo escribir su log es peor que un log incompleto—,
-- esos cinco apuntes no se escribieron nunca y nada avisó. Faltaban justo los de cuando algo
-- falla, que es cuando alguien va a mirar la bitácora.
--
-- Nadie lo vio porque `supabase functions deploy` empaqueta con esbuild, que borra los tipos sin
-- comprobarlos: las cinco llamadas contradecían el tipo `Origen` de _shared/base.ts y se
-- desplegaron sin una queja. El tipo queda ampliado en el mismo cambio que esta migración.
--
-- Esto no recupera lo que no se escribió: la bitácora se conserva un mes y lo perdido se perdió.
-- Desde aquí, esos apuntes entran.
--
-- Lo mismo vive en src/modules/agenda/BBDD/agenda.sql, que es el archivo que se ejecuta al
-- instalar el módulo: una instalación nueva nace ya con los siete. Es idempotente y se puede
-- aplicar en cualquier orden respecto a ese archivo.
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
  check (origen in ('webhook', 'claude', 'validacion', 'calendar', 'panel', 'datos', 'voz'));

comment on constraint lr_suite_agenda_log_origen_check on public.lr_suite_agenda_log is
  'Los siete orígenes que escribe el motor. Si se añade uno en las Edge Functions, va aquí y en '
  'el tipo Origen de supabase/functions/_shared/base.ts; tests/acrm/agenda-log-origenes.mjs '
  'compara las tres listas y falla si se separan.';
