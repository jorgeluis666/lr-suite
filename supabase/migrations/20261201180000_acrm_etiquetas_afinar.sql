-- Afinar la segmentación con lo que enseñó la primera pasada sobre los leads de verdad.
--
-- La simulación del 1-12-2026 devolvió 5.657 «lead nuevo» y, sobre todo, **cero** «conversación
-- viva». Lo segundo es imposible —hay conversaciones abiertas ahora mismo— y las dos cifras tienen
-- causas distintas:
--
-- 1. Los 5.657 no eran un error de la regla sino del censo. «Nadie le ha escrito» es literalmente
--    cierto para casi seis mil registros, porque la mayoría son contactos importados de los
--    Connections.csv de LinkedIn y prospectos de la hoja de Ads Library. Nunca fueron leads de
--    WhatsApp. Segmentar por conversación a quien no tiene conversación no dice nada.
--
-- 2. El cero sí era un error. «Conversación viva» estaba definida como «el último mensaje es
--    suyo», que es lo correcto en un canal donde contesta una persona. Acá contesta un bot, al
--    instante y siempre, así que el último mensaje es casi siempre nuestro y la condición no se
--    cumple nunca. Lo que había que preguntar no era quién habló último, sino **si hay algo que
--    una persona le debe**: escribió, y desde entonces lo único que salió fue la respuesta
--    automática.
--
-- De ahí sale la otra corrección, la misma idea por el otro lado: la respuesta del bot tampoco es
-- un intento. Un intento es la casa saliendo a buscar a alguien; contestar cuando te escriben es
-- lo contrario. Contarlo inflaba los intentos justo de quien sí había respondido, que es a quien
-- menos hay que dejar de escribirle.

BEGIN;

-- El pulso, ahora distinguiendo lo que mandó una persona de lo que contestó el bot (origen
-- 'agente'). Hay que soltar primero la función que lo usa: cambiarle las columnas a una que
-- devuelve tabla obliga a rehacerla.
DROP FUNCTION IF EXISTS private.lr_acrm_etiqueta_por_regla(text);
DROP FUNCTION IF EXISTS private.lr_acrm_pulso(text);

CREATE FUNCTION private.lr_acrm_pulso(p_captura text)
RETURNS TABLE (
 entrantes int, salientes int,
 ultimo_entrante timestamptz, ultimo_saliente timestamptz,
 -- El último mensaje que mandó alguien del equipo. La respuesta del bot no cuenta: que una
 -- máquina haya contestado no significa que la conversación esté atendida.
 ultimo_saliente_humano timestamptz,
 intentos int)
LANGUAGE sql STABLE SET search_path='' AS $fn$
 WITH m AS (SELECT direccion, origen, enviado_en FROM public.lr_acrm_mensajes WHERE captura = p_captura),
      e AS (SELECT max(enviado_en) AS ult FROM m WHERE direccion = 'recibido')
 SELECT
  count(*) FILTER (WHERE direccion = 'recibido')::int,
  count(*) FILTER (WHERE direccion = 'enviado')::int,
  (SELECT ult FROM e),
  max(enviado_en) FILTER (WHERE direccion = 'enviado'),
  max(enviado_en) FILTER (WHERE direccion = 'enviado' AND origen <> 'agente'),
  (SELECT count(DISTINCT ((enviado_en AT TIME ZONE 'America/Lima')::date))::int FROM m
   WHERE direccion = 'enviado' AND origen <> 'agente'
     AND enviado_en > coalesce((SELECT ult FROM e), '-infinity'::timestamptz))
 FROM m;
$fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_pulso(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.lr_acrm_etiqueta_por_regla(p_captura text)
RETURNS TABLE (etiqueta text, motivo text)
LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE
 p record; v_cotiza boolean; v_reunion boolean; v_cap record;
 -- Una conversación no está viva para siempre. Quien escribió hace tres semanas y nadie le
 -- contestó es un fallo nuestro, pero ya no es algo que atender hoy: cae a las demás reglas y
 -- entra por la puerta de la reactivación.
 c_ventana constant interval := interval '7 days';
BEGIN
 SELECT * INTO p FROM private.lr_acrm_pulso(p_captura);
 SELECT * INTO v_cap FROM public.lr_acrm_capturas WHERE clave = p_captura;
 IF v_cap.clave IS NULL THEN RETURN; END IF;

 SELECT EXISTS (SELECT 1 FROM public.lr_acrm_cotizaciones
                WHERE captura = p_captura AND estado IN ('enviada','revision')) INTO v_cotiza;
 SELECT EXISTS (SELECT 1 FROM public.lr_acrm_acciones
                WHERE captura = p_captura AND canal = 'reunion') INTO v_reunion;

 -- 1. Escribió hace poco y lo único que salió desde entonces fue el bot. Eso es una persona
 -- esperando a una persona, y manda sobre todo lo demás.
 IF p.ultimo_entrante IS NOT NULL
    AND p.ultimo_entrante > now() - c_ventana
    AND (p.ultimo_saliente_humano IS NULL OR p.ultimo_entrante > p.ultimo_saliente_humano) THEN
  RETURN QUERY SELECT 'wa_conversacion_viva'::text,
   CASE WHEN p.ultimo_saliente IS NOT NULL AND (p.ultimo_saliente_humano IS NULL OR p.ultimo_saliente > p.ultimo_saliente_humano)
        THEN 'Escribió y solo le contestó el bot'::text
        ELSE 'Escribió y la respuesta es nuestra'::text END;
  RETURN;
 END IF;

 -- 2. Se le acabaron los intentos. Con recorrido detrás no es lo mismo que sin él.
 IF p.intentos >= 3 THEN
  IF v_cotiza OR v_reunion THEN
   RETURN QUERY SELECT 'wa_aparcado_sin_respuesta'::text, (p.intentos || ' intentos sin respuesta, con cotización o reunión detrás')::text;
  ELSE
   RETURN QUERY SELECT 'wa_agotado_no_enviar'::text, (p.intentos || ' intentos sin respuesta y sin recorrido')::text;
  END IF;
  RETURN;
 END IF;

 IF v_cotiza THEN
  RETURN QUERY SELECT 'wa_react_cotizacion_enviada'::text, 'Tiene una cotización sin cerrar'::text;
  RETURN;
 END IF;
 IF v_reunion THEN
  RETURN QUERY SELECT 'wa_react_reunion_pendiente'::text, 'Quedó una reunión por rehacer'::text;
  RETURN;
 END IF;

 -- 3. Nadie del equipo le ha escrito nunca. Que el bot le haya contestado no lo hace contactado.
 IF p.ultimo_saliente_humano IS NULL THEN
  RETURN QUERY SELECT 'wa_lead_nuevo'::text, 'Entró y todavía no se le ha escrito'::text;
  RETURN;
 END IF;

 -- 4. Nunca dijo nada por su cuenta.
 IF p.entrantes <= 1 THEN
  RETURN QUERY SELECT 'wa_frio_sin_contexto'::text, 'Solo el mensaje con el que llegó'::text;
  RETURN;
 END IF;

 -- 5. Habló, se le respondió y se quedó callado. De qué habló no lo dicen las fechas.
 RETURN;
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_etiqueta_por_regla(text) FROM PUBLIC, anon, authenticated;

-- Quién entra en la segmentación. Un contacto que alguien importó de su Connections.csv no es un
-- lead de WhatsApp al que haya que escribirle: no tiene teléfono, no tiene conversación y aparecer
-- en una agenda de LinkedIn no es haber levantado la mano.
CREATE OR REPLACE FUNCTION private.lr_acrm_resegmentar(p_simulacion boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_uid uuid := auth.uid();
 c record; r record;
 v_movidos int := 0; v_igual int := 0; v_dudosos int := 0; v_fijados int := 0; v_mirados int := 0;
 v_cambios jsonb := '[]'::jsonb;
BEGIN
 IF v_uid IS NOT NULL AND NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;

 FOR c IN
  SELECT cap.clave FROM public.lr_acrm_capturas cap
  WHERE cap.telefono <> '' OR cap.clave LIKE 'wa:%'
     OR EXISTS (SELECT 1 FROM public.lr_acrm_mensajes m WHERE m.captura = cap.clave)
 LOOP
  v_mirados := v_mirados + 1;
  SELECT * INTO r FROM private.lr_acrm_etiqueta_por_regla(c.clave);
  IF r.etiqueta IS NULL THEN v_dudosos := v_dudosos + 1; CONTINUE; END IF;

  IF EXISTS (SELECT 1 FROM public.lr_acrm_lead_etiqueta WHERE captura = c.clave AND fijada) THEN
   v_fijados := v_fijados + 1;
   CONTINUE;
  END IF;
  IF EXISTS (SELECT 1 FROM public.lr_acrm_lead_etiqueta WHERE captura = c.clave AND etiqueta = r.etiqueta) THEN
   v_igual := v_igual + 1;
   CONTINUE;
  END IF;

  v_movidos := v_movidos + 1;
  IF jsonb_array_length(v_cambios) < 200 THEN
   v_cambios := v_cambios || jsonb_build_object(
    'captura', c.clave,
    'de', (SELECT etiqueta FROM public.lr_acrm_lead_etiqueta WHERE captura = c.clave),
    'a', r.etiqueta, 'motivo', r.motivo);
  END IF;
  IF NOT p_simulacion THEN PERFORM private.lr_acrm_etiquetar(c.clave, r.etiqueta, r.motivo, 'regla'); END IF;
 END LOOP;

 RETURN jsonb_build_object('ok', true, 'simulacion', p_simulacion, 'mirados', v_mirados,
  'movidos', v_movidos, 'sin_cambio', v_igual, 'dudosos', v_dudosos, 'fijados', v_fijados,
  'cambios', v_cambios);
END $fn$;

CREATE OR REPLACE FUNCTION private.lr_acrm_etiquetas_dudosas(p_tope int DEFAULT 40)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c record; r record; v jsonb := '[]'::jsonb;
BEGIN
 FOR c IN
  SELECT cap.clave, cap.nombre FROM public.lr_acrm_capturas cap
  WHERE cap.telefono <> '' OR cap.clave LIKE 'wa:%'
     OR EXISTS (SELECT 1 FROM public.lr_acrm_mensajes m WHERE m.captura = cap.clave)
  ORDER BY cap.ultimo_mensaje_en DESC NULLS LAST
 LOOP
  EXIT WHEN jsonb_array_length(v) >= greatest(1, least(p_tope, 200));
  IF EXISTS (SELECT 1 FROM public.lr_acrm_lead_etiqueta WHERE captura = c.clave AND fijada) THEN CONTINUE; END IF;
  SELECT * INTO r FROM private.lr_acrm_etiqueta_por_regla(c.clave);
  CONTINUE WHEN r.etiqueta IS NOT NULL;
  v := v || jsonb_build_object(
   'captura', c.clave, 'nombre', c.nombre,
   'etiqueta_hoy', (SELECT etiqueta FROM public.lr_acrm_lead_etiqueta WHERE captura = c.clave),
   'conversacion', (SELECT jsonb_agg(jsonb_build_object('de', direccion, 'texto', left(texto, 400), 'cuando', enviado_en) ORDER BY enviado_en)
                    FROM (SELECT direccion, texto, enviado_en FROM public.lr_acrm_mensajes
                          WHERE captura = c.clave ORDER BY enviado_en DESC LIMIT 12) u));
 END LOOP;
 RETURN jsonb_build_object('ok', true, 'leads', v);
END $fn$;

NOTIFY pgrst, 'reload schema';
COMMIT;
