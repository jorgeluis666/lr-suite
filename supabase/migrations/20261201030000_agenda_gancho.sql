-- Respuestas gancho y un tope de mensajes antes de la reunión.
--
-- El asistente contestaba todo lo que sabía, y lo sabe casi todo: veintisiete piezas de
-- conocimiento dan para una asesoría entera por WhatsApp. El problema no es que conteste mal,
-- es que contesta tan bien que el prospecto se va satisfecho y sin reunión: la conversación se
-- resuelve sola y la agencia se queda sin la llamada, que es lo que de verdad vende.
--
-- Dos ajustes, los dos del panel y los dos comprobados en código, no sugeridos al modelo:
--
-- · tope_respuestas: cuántas respuestas puede dar informando. Al llegar al tope deja de dar
--   información nueva y se dedica a cerrar la reunión. 0 lo apaga y todo sigue como antes.
-- · modo_gancho: contesta en corto —lo justo para que se vea que sabemos del tema— y propone la
--   llamada. El detalle se ve en la reunión. largo_gancho es el tope de caracteres de ese modo,
--   más corto que largo_max, y lo comprueba el filtro.

BEGIN;

ALTER TABLE public.lr_suite_agenda_config
  ADD COLUMN IF NOT EXISTS tope_respuestas integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS modo_gancho boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS largo_gancho integer NOT NULL DEFAULT 320;

ALTER TABLE public.lr_suite_agenda_config
  DROP CONSTRAINT IF EXISTS lr_suite_agenda_config_tope_respuestas;
ALTER TABLE public.lr_suite_agenda_config
  ADD CONSTRAINT lr_suite_agenda_config_tope_respuestas
  CHECK (tope_respuestas BETWEEN 0 AND 50);

ALTER TABLE public.lr_suite_agenda_config
  DROP CONSTRAINT IF EXISTS lr_suite_agenda_config_largo_gancho;
ALTER TABLE public.lr_suite_agenda_config
  ADD CONSTRAINT lr_suite_agenda_config_largo_gancho
  CHECK (largo_gancho BETWEEN 80 AND 2000);

COMMENT ON COLUMN public.lr_suite_agenda_config.tope_respuestas IS
  'Respuestas con información antes de dedicarse a cerrar la reunión. 0: sin tope.';
COMMENT ON COLUMN public.lr_suite_agenda_config.modo_gancho IS
  'Responder en corto y proponer la llamada, en vez de explicarlo todo por WhatsApp.';
COMMENT ON COLUMN public.lr_suite_agenda_config.largo_gancho IS
  'Tope de caracteres cuando el modo gancho está encendido. Lo comprueba el filtro.';

COMMIT;

NOTIFY pgrst, 'reload schema';
