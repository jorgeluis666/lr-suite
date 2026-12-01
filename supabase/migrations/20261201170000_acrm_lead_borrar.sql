-- Borrar un lead del CRM.
--
-- No había forma de quitar uno. Lo más cercano era marcarlo «Perdido», que lo saca del embudo
-- pero lo deja en la tabla: eso sirve para un cliente que no compró, no para limpiar lo que deja
-- una tanda de pruebas. Y con el número del agente repartido para probar, la tabla se llena de
-- conversaciones que no son de nadie.
--
-- Borra de verdad y no marca una columna: todo lo que cuelga del lead —su fila del embudo, su
-- hilo, sus cotizaciones y sus acciones— está en cascada sobre lr_acrm_capturas, así que se va
-- junto y no quedan huérfanos. Por eso mismo no se puede deshacer, y por eso la pantalla lo
-- pregunta antes.
--
-- La conversación de la Agenda es aparte y se borra solo si se pide. Son dos cosas distintas: el
-- lead es la ficha comercial y la conversación es lo que el asistente recuerda de esa persona.
-- Dejarla viva después de borrar el lead tiene un efecto que sorprende en una prueba: cuando ese
-- número vuelva a escribir, el asistente seguirá acordándose de lo que hablaron.
--
-- Lo que no se borra nunca: las citas, porque la reunión existe en Google Calendar y quitar su
-- fila no la cancela, solo la escondería; y la bitácora, que es el registro de lo que pasó.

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

  -- El número solo si el lead es de WhatsApp: su clave es wa:<negocio>:<cliente>.
  IF v_clave LIKE 'wa:%' THEN
    v_wa := split_part(v_clave, ':', 3);
  END IF;

  DELETE FROM public.lr_acrm_capturas WHERE clave = v_clave;

  IF p_con_conversacion AND coalesce(v_wa, '') <> '' THEN
    -- De la Agenda, solo lo que es rastro de la conversación: los mensajes se van en cascada con
    -- ella, y las revisiones del filtro y las solicitudes se borran aquí porque solo tienen
    -- sentido junto al hilo que las produjo.
    --
    -- Las citas NO se tocan: la reunión existe de verdad en Google Calendar y borrar su fila no
    -- la cancela, solo la escondería de la Agenda. Si hay una cita y sobra, se cancela primero.
    -- La bitácora tampoco: es el registro de lo que pasó y ya se limpia sola a los 30 días.
    DELETE FROM public.lr_suite_agenda_revisiones WHERE wa_id = v_wa;
    DELETE FROM public.lr_suite_agenda_solicitudes WHERE wa_id = v_wa;
    DELETE FROM public.lr_suite_agenda_conversaciones WHERE wa_id = v_wa;
    v_conversacion := true;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'nombre', v_nombre,
    'mensajes', v_mensajes,
    'conversacion_borrada', v_conversacion
  );
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_acrm_lead_borrar(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_lead_borrar(text, boolean) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
