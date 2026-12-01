-- Dónde viven las plantillas de WhatsApp.
--
-- Las plantillas no son del número, son de la cuenta de WhatsApp (la WABA) que lo contiene, y
-- para pedirle la lista a Meta hace falta su identificador. No se puede deducir del número con
-- una llamada fiable: la del Graph que lo devolvería no está en todas las versiones.
--
-- Lo que sí llega solo es el webhook: cada aviso de Meta trae la WABA en entry[].id. Así que la
-- primera vez que alguien escriba, se guarda aquí y no hay que configurar nada ni pedirle al
-- equipo que vaya a buscar un número a la consola de Meta. El secreto WHATSAPP_WABA_ID sigue
-- mandando si alguien prefiere ponerlo a mano.

BEGIN;

ALTER TABLE public.lr_suite_agenda_config
  ADD COLUMN IF NOT EXISTS waba_id text;

COMMENT ON COLUMN public.lr_suite_agenda_config.waba_id IS
  'Cuenta de WhatsApp (WABA) del número, aprendida del primer webhook. Es donde viven las plantillas.';

COMMIT;

NOTIFY pgrst, 'reload schema';
