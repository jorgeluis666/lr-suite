-- Dos controles de lanzamiento del asistente de WhatsApp.
--
-- 1) numeros_permitidos. Hasta ahora el asistente contestaba a cualquiera que escribiera al
--    número, o a nadie: la única palanca era apagarlo entero. Falta el escalón intermedio que
--    hace falta para probar con gente avisada antes de poner el número en un anuncio. Con la
--    lista vacía todo sigue igual —contesta a todos—; con números dentro, solo contesta a esos
--    y a los demás los guarda sin responder, para que el equipo los vea en Conversaciones.
--
--    Se guardan como los manda Meta: dígitos sin «+» ni espacios, por ejemplo 51987654321.
--
-- 2) mensaje_traspaso. La frase que recibe el cliente cuando la conversación pasa a una persona
--    estaba escrita en el código y no se podía cambiar sin desplegar. Vacío significa «usa la
--    de siempre», así que esto no cambia nada hasta que alguien escriba otra.
--
-- Las dos columnas son aditivas y con valor por defecto: nada de lo que ya corre se entera.

BEGIN;

ALTER TABLE public.lr_suite_agenda_config
  ADD COLUMN IF NOT EXISTS numeros_permitidos jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.lr_suite_agenda_estandares
  ADD COLUMN IF NOT EXISTS mensaje_traspaso text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.lr_suite_agenda_config.numeros_permitidos IS
  'Mientras tenga números, el asistente solo responde a esos. Vacío: responde a todos.';

COMMENT ON COLUMN public.lr_suite_agenda_estandares.mensaje_traspaso IS
  'Frase que recibe el cliente al pasar la conversación a una persona. Vacío: la del código.';

COMMIT;

NOTIFY pgrst, 'reload schema';
