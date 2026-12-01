-- Borrar un lead también se lleva sus acciones.
--
-- Di por hecho que todo lo que cuelga de una captura estaba en cascada, y no: de las siete tablas
-- que la referencian, seis lo están y lr_acrm_acciones no —su clave foránea es NO ACTION—, así
-- que bloquea el borrado. Con el lead de prueba no se notó porque no tenía ninguna acción; con un
-- lead de verdad, que siempre tiene al menos la tarea de responder, salta el error de la base.
--
-- Se borran aquí y no se cambia la clave foránea a propósito: que una acción pendiente impida
-- borrar un lead por accidente está bien como red, y esta función es la única puerta por la que
-- se borra a sabiendas.

BEGIN;

CREATE OR REPLACE FUNCTION public.lr_acrm_lead_borrar(
  p_clave text,
  p_con_conversacion boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_clave text := btrim(coalesce(p_clave, ''));
  v_nombre text;
  v_wa text;
  v_mensajes integer := 0;
  v_acciones integer := 0;
  v_conversacion boolean := false;
BEGIN
  IF NOT public.is_lr_suite_pending_user() THEN
    RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE = '42501';
  END IF;
  IF v_clave = '' THEN
    RAISE EXCEPTION 'Falta el lead';
  END IF;

  SELECT nombre INTO v_nombre FROM public.lr_acrm_capturas WHERE clave = v_clave;
  IF v_nombre IS NULL THEN
    RAISE EXCEPTION 'Ese lead ya no existe';
  END IF;

  SELECT count(*) INTO v_mensajes FROM public.lr_acrm_mensajes WHERE captura = v_clave;

  IF v_clave LIKE 'wa:%' THEN
    v_wa := split_part(v_clave, ':', 3);
  END IF;

  -- Las acciones primero: son las únicas que no se van solas y las que bloqueaban el borrado.
  DELETE FROM public.lr_acrm_acciones WHERE captura = v_clave;
  GET DIAGNOSTICS v_acciones = ROW_COUNT;

  -- Y ahora el lead. Con él se van en cascada su embudo, su hilo, sus cotizaciones y sus
  -- etiquetas; los destinos de tanda y las sesiones del demo se quedan apuntando a nadie.
  DELETE FROM public.lr_acrm_capturas WHERE clave = v_clave;

  IF p_con_conversacion AND coalesce(v_wa, '') <> '' THEN
    -- De la Agenda, solo lo que es rastro de la conversación. Las citas no: la reunión existe en
    -- Google Calendar y borrar su fila no la cancela. La bitácora tampoco: se limpia sola.
    DELETE FROM public.lr_suite_agenda_revisiones WHERE wa_id = v_wa;
    DELETE FROM public.lr_suite_agenda_solicitudes WHERE wa_id = v_wa;
    DELETE FROM public.lr_suite_agenda_conversaciones WHERE wa_id = v_wa;
    v_conversacion := true;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'nombre', v_nombre,
    'mensajes', v_mensajes,
    'acciones', v_acciones,
    'conversacion_borrada', v_conversacion
  );
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_acrm_lead_borrar(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_lead_borrar(text, boolean) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
