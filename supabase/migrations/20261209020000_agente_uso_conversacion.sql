-- El registro de uso aprende de qué conversación habla, y la transcripción deja de ser gratis.
--
-- Hasta hoy lr_suite_agente_uso guardaba una fila por llamada al modelo, pero sin decir a qué
-- conversación pertenecía. Con eso se puede saber lo que costó el mes; no se puede saber lo que
-- costó UNA conversación, que es el único número que sirve para poner un tope por cliente: una
-- conversación de veinte mensajes con tres notas de voz cuesta del orden de diez veces una de dos
-- mensajes, y el promedio del mes esconde justo esa diferencia.
--
-- Y la transcripción de las notas de voz no se anotaba en absoluto: voz.ts llamaba a Gemini y no
-- dejaba rastro. Eso es dinero que se gasta y no aparece en ninguna parte.
--
-- Esto se aplica AHORA y no cuando se diseñe el cobro, por una razón de tiempo y no técnica: lo que
-- no se registre este mes no se recupera. Las columnas se pueden rellenar hacia atrás; las llamadas
-- que ya se hicieron, no.
--
-- Lo que NO trae esta migración, a propósito:
--   · tenant_id. Hoy hay un solo cliente —Lima Retail— así que todas las filas son suyas y la
--     columna se puede añadir después rellenándola de un golpe, sin perder nada. Entra cuando se
--     construya el multicliente, que es donde se decide su forma.
--   · El precio de la transcripción. No está en precios.ts porque no se sabe lo que Google cobra
--     por este modelo, y meter una cifra inventada haría que el tablero mintiera. Se cuenta la
--     llamada y se guardan los bytes del audio; con el precio real delante, el costo de lo ya
--     registrado se calcula solo. Es el mismo criterio que ya se usa con la ejecución de código.
--   · Tocar lr_suite_agente_uso_resumen(). Su CTE hace u.* y sus sumas son explícitas, así que las
--     columnas nuevas entran sin romper nada y el tablero sigue viendo lo mismo. Mostrar el costo
--     por conversación es trabajo del panel, no de esta migración.
--
-- Orden al desplegar: primero esta migración, después las funciones. Al revés, las funciones nuevas
-- intentan escribir columnas que no existen; no se cae nada —anotar el uso nunca tumba la
-- conversación— pero se pierden las filas de ese rato.

BEGIN;

-- La conversación de WhatsApp a la que pertenece la llamada. Nulo en los agentes que no conversan
-- con nadie de fuera (pendientes, gasto, ficha…): ahí no hay conversación que medir.
ALTER TABLE public.lr_suite_agente_uso
  ADD COLUMN IF NOT EXISTS wa_id text;

-- Los bytes del audio que se mandó a transcribir. Es lo que permite calcular el costo de la
-- transcripción cuando se conozca la tarifa, y de paso dice si una conversación trae notas de voz
-- largas o cortas. Cero en todo lo que no sea audio.
ALTER TABLE public.lr_suite_agente_uso
  ADD COLUMN IF NOT EXISTS audio_bytes integer NOT NULL DEFAULT 0;

-- Para «cuánto costó esta conversación». Parcial porque la mayoría de las filas no tienen wa_id y
-- no hay por qué pagarles índice.
CREATE INDEX IF NOT EXISTS lr_suite_agente_uso_wa_idx
  ON public.lr_suite_agente_uso (wa_id, creado_at DESC)
  WHERE wa_id IS NOT NULL;

-- ── La transcripción, como un agente más del catálogo ──────────────────────
-- Entra en el catálogo para que el tablero la nombre y la sume aparte, en vez de disfrazarla de
-- llamada del asistente: si fuera una fila de «whatsapp», el modelo que el tablero muestra para el
-- asistente acabaría siendo el de Gemini, porque toma el de la última llamada.
--
-- Y como aquí el interruptor «activo» sí tiene que apagar algo —un interruptor que no apaga nada es
-- peor que no tenerlo—, voz.ts lo consulta antes de llamar a Google. Apagarlo devuelve el
-- comportamiento de siempre: la nota de voz se deriva al equipo sin transcribir.
INSERT INTO public.lr_suite_agente (clave, nombre, rol, donde, funcion, modelo, orden)
VALUES (
  'voz',
  'Notas de voz a texto',
  'Pasa a texto las notas de voz que llegan por WhatsApp para que el asistente pueda contestarlas. No conversa con nadie: bytes de audio dentro, palabras fuera.',
  'WhatsApp · se dispara solo',
  'whatsapp',
  'gemini-3.5-transcribe',
  25
)
ON CONFLICT (clave) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
