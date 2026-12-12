-- Asignar y borrar conversaciones de la bandeja en masa.
--
-- La bandeja ya sabía asignar una conversación (lr_suite_agenda_asignar) y el CRM sabía borrar un
-- lead (lr_acrm_lead_borrar), pero de uno en uno. Limpiar una tanda de pruebas o repartir treinta
-- conversaciones nuevas entre el equipo eran treinta viajes. Estas dos funciones hacen lo mismo
-- sobre una lista de números, en una sola llamada y una sola transacción: o se hace todo o nada.
--
-- Borrar se lleva lo mismo que «borrar el lead + su conversación» de la ficha: el lead de WhatsApp
-- (clave wa:<negocio>:<número>) con sus acciones, y de la Agenda el hilo, las revisiones y las
-- solicitudes. Las citas y la bitácora no se tocan, por la misma razón de siempre: la reunión
-- existe en Google Calendar y la bitácora es el registro de lo que pasó.

-- Las dos piden además el módulo, como el resto desde los permisos por módulo: asignar lo hace quien
-- tenga Agenda o Prospección; borrar, solo Prospección (igual que lr_acrm_lead_borrar).

BEGIN;

CREATE OR REPLACE FUNCTION public.lr_suite_agenda_asignar_masivo(p_wa_ids text[], p_usuario uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_tocadas integer;
BEGIN
  IF NOT (public.is_lr_suite_pending_user() AND public.lr_suite_tiene_modulo('{agenda,prospeccion}'::text[])) THEN
    RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE = '42501';
  END IF;
  IF coalesce(array_length(p_wa_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'No hay conversaciones elegidas';
  END IF;
  IF p_usuario IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_usuario) THEN
    RAISE EXCEPTION 'Esa persona no existe';
  END IF;

  UPDATE public.lr_suite_agenda_conversaciones
  SET asignado_a = p_usuario
  WHERE wa_id = ANY (p_wa_ids);
  GET DIAGNOSTICS v_tocadas = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'asignadas', v_tocadas, 'asignado_a', p_usuario);
END
$fn$;

CREATE OR REPLACE FUNCTION public.lr_suite_agenda_borrar_masivo(p_wa_ids text[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_claves text[];
  v_leads integer := 0;
  v_conversaciones integer := 0;
BEGIN
  IF NOT (public.is_lr_suite_pending_user() AND public.lr_suite_tiene_modulo('prospeccion')) THEN
    RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE = '42501';
  END IF;
  IF coalesce(array_length(p_wa_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'No hay conversaciones elegidas';
  END IF;

  -- Los leads de WhatsApp de esos números: la clave es wa:<negocio>:<número>.
  SELECT coalesce(array_agg(c.clave), '{}') INTO v_claves
  FROM public.lr_acrm_capturas c
  WHERE c.clave LIKE 'wa:%' AND split_part(c.clave, ':', 3) = ANY (p_wa_ids);

  -- Las acciones no están en cascada y bloquearían el borrado: se quitan primero.
  DELETE FROM public.lr_acrm_acciones WHERE captura = ANY (v_claves);
  DELETE FROM public.lr_acrm_capturas WHERE clave = ANY (v_claves);
  GET DIAGNOSTICS v_leads = ROW_COUNT;

  DELETE FROM public.lr_suite_agenda_revisiones WHERE wa_id = ANY (p_wa_ids);
  DELETE FROM public.lr_suite_agenda_solicitudes WHERE wa_id = ANY (p_wa_ids);
  DELETE FROM public.lr_suite_agenda_conversaciones WHERE wa_id = ANY (p_wa_ids);
  GET DIAGNOSTICS v_conversaciones = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'leads', v_leads, 'conversaciones', v_conversaciones);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_asignar_masivo(text[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_asignar_masivo(text[], uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.lr_suite_agenda_borrar_masivo(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_borrar_masivo(text[]) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
