-- Confirmación antes de reservar.
--
-- Reservar es lo único que el asistente hace que sale al mundo: crea la cita, el evento en el
-- calendario de Diego y manda la invitación. Hasta ahora podía ofrecer una hora y reservarla en
-- el mismo turno, sin que la persona dijera que sí a nada.
--
-- La garantía que se busca no es que el modelo pregunte —eso ya lo hace casi siempre, por
-- costumbre— sino que el servidor lo impida: no se reserva en el mismo turno en que se propone.
-- La primera llamada a reservar_cita no reserva, guarda aquí lo que se propuso y devuelve el
-- resumen para que el asistente lo enseñe y pida un sí. La segunda, que por fuerza llega después
-- de que la persona haya contestado algo, es la que reserva.
--
-- Qué guarda: { inicio, tipo, nombre, duracion_min, etiqueta, turno, creado_at }. «turno» es el
-- id del mensaje del cliente que la originó, y es lo que permite exigir que la confirmación
-- venga de otro mensaje distinto.

BEGIN;

ALTER TABLE public.lr_suite_agenda_conversaciones
  ADD COLUMN IF NOT EXISTS reserva_pendiente jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.lr_suite_agenda_conversaciones.reserva_pendiente IS
  'Reserva propuesta y aún sin confirmar. Se vacía al reservar, al cancelarla o al caducar.';

COMMIT;

NOTIFY pgrst, 'reload schema';
