-- Saludo inicial y ejemplos de conversación.
--
-- Dos cosas que el panel no dejaba configurar y que cambian bastante cómo suena el asistente:
--
--   saludo    cómo abre cuando alguien escribe por primera vez. Hasta ahora lo improvisaba el
--             modelo en cada conversación, así que la primera frase de la agencia nunca era la
--             misma dos veces.
--   ejemplos  conversaciones de muestra. Enseñar «así se responde esto» funciona mejor que
--             describirlo con reglas, sobre todo para el tono y el largo.
--
-- Las dos son texto libre y van al prompt tal cual. Vacías, el asistente se comporta como hoy.

BEGIN;

ALTER TABLE public.lr_suite_agenda_estandares
  ADD COLUMN IF NOT EXISTS saludo text NOT NULL DEFAULT '';

ALTER TABLE public.lr_suite_agenda_estandares
  ADD COLUMN IF NOT EXISTS ejemplos text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.lr_suite_agenda_estandares.saludo IS
  'Cómo abre el primer mensaje de una conversación nueva. Vacío: lo redacta el modelo.';

COMMENT ON COLUMN public.lr_suite_agenda_estandares.ejemplos IS
  'Conversaciones de muestra que van al prompt como ejemplo de tono y forma.';

COMMIT;

NOTIFY pgrst, 'reload schema';
