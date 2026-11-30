-- Asignar una conversación de WhatsApp a alguien del equipo.
--
-- La bandeja del CRM se ordena por carpetas —sin asignar, las mías, las de cada persona— y eso
-- necesita saber de quién es cada conversación. Hasta ahora solo se sabía si la atendía el
-- asistente o «una persona», sin decir cuál, así que dos personas podían estar contestando el
-- mismo chat sin enterarse.
--
-- Tomar la conversación y asignarla son cosas distintas a propósito: tomarla hace callar al
-- asistente, asignarla dice quién responde. Normalmente van juntas, pero se puede repartir una
-- conversación que el asistente sigue atendiendo.

BEGIN;

ALTER TABLE public.lr_suite_agenda_conversaciones
  ADD COLUMN IF NOT EXISTS asignado_a uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS lr_suite_agenda_conversaciones_asignado_idx
  ON public.lr_suite_agenda_conversaciones(asignado_a);

COMMENT ON COLUMN public.lr_suite_agenda_conversaciones.asignado_a IS
  'Quién del equipo responde esta conversación. Vacío: sin asignar.';

-- Asignar: a alguien, a mí o a nadie. Devuelve a quién quedó, para pintar sin volver a leer.
CREATE OR REPLACE FUNCTION public.lr_suite_agenda_asignar(p_wa_id text, p_usuario uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_wa text := btrim(coalesce(p_wa_id, ''));
  v_tocadas integer;
BEGIN
  IF NOT public.is_lr_suite_pending_user() THEN
    RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE = '42501';
  END IF;
  IF v_wa = '' THEN
    RAISE EXCEPTION 'Falta la conversación';
  END IF;
  -- Solo a alguien que exista; si no, quedaría asignada a un hueco.
  IF p_usuario IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_usuario) THEN
    RAISE EXCEPTION 'Esa persona no existe';
  END IF;

  UPDATE public.lr_suite_agenda_conversaciones
  SET asignado_a = p_usuario
  WHERE wa_id = v_wa;
  GET DIAGNOSTICS v_tocadas = ROW_COUNT;

  IF v_tocadas = 0 THEN
    RAISE EXCEPTION 'Esa conversación no existe';
  END IF;

  RETURN jsonb_build_object('ok', true, 'wa_id', v_wa, 'asignado_a', p_usuario);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_asignar(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_asignar(text, uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
