-- Un recordatorio antes de que se cierre la ventana de 24 horas.
--
-- WhatsApp solo deja escribir texto libre durante las 24 horas siguientes al último mensaje del
-- cliente. Pasadas, hace falta una plantilla aprobada —y las nuestras viven en otra cuenta—, así
-- que una conversación que se enfría a las 24 horas y un minuto queda muerta hasta que la persona
-- vuelva sola. Casi nunca vuelve.
--
-- La regla: si lleva callado unas horas y la ventana está a punto de cerrarse, se le escribe una
-- vez. Si contesta, la ventana se reabre entera y la conversación sigue viva; si no contesta, se
-- cerró igual que se iba a cerrar y no se ha perdido nada más que un mensaje.
--
-- Los frenos van aquí, en SQL, y no en el código que envía: así se puede mirar a quién le tocaría
-- sin ejecutar nada. Nunca se escribe a alguien si:
--   · la conversación la tomó una persona, está cerrada o ya tiene cita;
--   · el último mensaje es del cliente (le debemos respuesta: eso es otro problema, no un
--     seguimiento, y mandarle un «¿seguimos?» sin haberle contestado es peor que callarse);
--   · ya se le escribió un seguimiento en esta misma ventana;
--   · se agotaron los seguimientos que la agencia permite por conversación;
--   · la ventana ya se cerró: ahí no sirve de nada, hace falta plantilla.

BEGIN;

ALTER TABLE public.lr_suite_agenda_conversaciones
  ADD COLUMN IF NOT EXISTS seguimientos integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ultimo_seguimiento_at timestamptz;

COMMENT ON COLUMN public.lr_suite_agenda_conversaciones.seguimientos IS
  'Cuántos recordatorios automáticos se le han enviado, en toda la conversación.';
COMMENT ON COLUMN public.lr_suite_agenda_conversaciones.ultimo_seguimiento_at IS
  'Cuándo se envió el último. Si es posterior al último mensaje del cliente, esta ventana ya tuvo el suyo.';

ALTER TABLE public.lr_suite_agenda_config
  ADD COLUMN IF NOT EXISTS seguimiento_activo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS seguimiento_horas integer NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS seguimiento_max integer NOT NULL DEFAULT 1;

ALTER TABLE public.lr_suite_agenda_config
  DROP CONSTRAINT IF EXISTS lr_suite_agenda_config_seguimiento;
ALTER TABLE public.lr_suite_agenda_config
  ADD CONSTRAINT lr_suite_agenda_config_seguimiento
  CHECK (seguimiento_horas BETWEEN 1 AND 20 AND seguimiento_max BETWEEN 0 AND 5);

COMMENT ON COLUMN public.lr_suite_agenda_config.seguimiento_activo IS
  'Si se escribe solo antes de que caduque la ventana de 24 horas.';
COMMENT ON COLUMN public.lr_suite_agenda_config.seguimiento_horas IS
  'Cuántas horas antes del cierre de la ventana se escribe. 4: a las 20 horas de silencio.';
COMMENT ON COLUMN public.lr_suite_agenda_config.seguimiento_max IS
  'Cuántos recordatorios como mucho por conversación, en toda su vida. 0 lo apaga.';

-- A quién le toca ahora mismo. Devuelve filas, no envía nada: el panel la usa para enseñar a
-- quién se le escribiría, y la Edge Function para saber a quién escribir.
--
-- p_ahora existe para poder probarla: con una hora fingida se comprueba la ventana sin esperar
-- veinte horas a que una conversación se enfríe.
CREATE OR REPLACE FUNCTION public.lr_suite_agenda_seguimiento_pendientes(
  p_tope integer DEFAULT 20,
  p_ahora timestamptz DEFAULT now()
)
RETURNS TABLE (
  wa_id text,
  nombre text,
  etapa text,
  ultimo_cliente timestamptz,
  horas_callado numeric,
  seguimientos integer
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $fn$
  WITH cfg AS (
    SELECT seguimiento_activo, seguimiento_horas, seguimiento_max
    FROM public.lr_suite_agenda_config
    WHERE app_id = 'lr-suite-agenda'
  ),
  ultimos AS (
    SELECT
      c.wa_id,
      c.nombre,
      c.etapa,
      c.seguimientos,
      c.ultimo_seguimiento_at,
      (SELECT max(m.creado_at) FROM public.lr_suite_agenda_mensajes m
        WHERE m.wa_id = c.wa_id AND m.rol = 'cliente') AS ultimo_cliente,
      (SELECT max(m.creado_at) FROM public.lr_suite_agenda_mensajes m
        WHERE m.wa_id = c.wa_id) AS ultimo_cualquiera
    FROM public.lr_suite_agenda_conversaciones c
    WHERE c.estado = 'bot'
      AND c.etapa NOT IN ('cerrado', 'agendado')
  )
  SELECT
    u.wa_id,
    u.nombre,
    u.etapa,
    u.ultimo_cliente,
    round(extract(epoch FROM (p_ahora - u.ultimo_cliente)) / 3600.0, 1) AS horas_callado,
    u.seguimientos
  FROM ultimos u, cfg
  WHERE cfg.seguimiento_activo
    AND cfg.seguimiento_max > 0
    AND u.ultimo_cliente IS NOT NULL
    -- La ventana sigue abierta pero le quedan pocas horas.
    AND p_ahora < u.ultimo_cliente + interval '24 hours'
    AND p_ahora >= u.ultimo_cliente + make_interval(hours => 24 - cfg.seguimiento_horas)
    -- El último mensaje no es suyo: si lo fuera, le debemos una respuesta, no un recordatorio.
    AND u.ultimo_cualquiera > u.ultimo_cliente
    -- Uno por ventana, y un máximo por conversación.
    AND u.seguimientos < cfg.seguimiento_max
    AND (u.ultimo_seguimiento_at IS NULL OR u.ultimo_seguimiento_at <= u.ultimo_cliente)
  ORDER BY u.ultimo_cliente
  LIMIT greatest(coalesce(p_tope, 20), 1)
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_seguimiento_pendientes(integer, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_seguimiento_pendientes(integer, timestamptz) TO authenticated, service_role;

-- Anotar el envío. Va aparte del envío mismo para que la cuenta no dependa de que el código
-- acierte: una fila, una llamada.
CREATE OR REPLACE FUNCTION public.lr_suite_agenda_seguimiento_anotar(p_wa_id text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $fn$
  UPDATE public.lr_suite_agenda_conversaciones
  SET seguimientos = seguimientos + 1,
      ultimo_seguimiento_at = now()
  WHERE wa_id = p_wa_id
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_seguimiento_anotar(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_seguimiento_anotar(text) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
