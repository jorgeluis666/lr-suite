-- Los segmentos de broadcast se definen por tiempo: caliente, tibio y frío.
--
-- El modelo anterior (20261201160000 en adelante) partía de la situación de cada lead —nuevo,
-- frío, cotizado, agotado— y salía del historial de ManyChat. Esos contactos se limpiaron y se
-- están trayendo de vuelta con un broadcast que los invita a escribirle al agente. El historial
-- que daba sentido a aquellas diez etiquetas ya no existe, y las reglas del equipo son otras:
--
--   · El lead entra y lo atiende el agente.
--   · Si no se llega a agendar, lo sigue una persona del equipo.
--   · Pasadas 24 horas desde su último mensaje, ya no se le puede escribir libremente: solo con
--     plantillas. Desde ahí se acumula en un segmento, y un lunes o un viernes una persona decide
--     si sale el reenganche.
--   · El segmento lo da el tiempo: hasta 7 días desde su último mensaje es caliente, hasta 15
--     tibio, y más de 15 frío. Cada tramo lleva su mensaje; el de frío son ganchos que valida el
--     equipo.
--
-- Los días se cuentan desde el último mensaje del lead, no desde que entró: quien conversó ayer
-- pero entró hace veinte días no es un lead frío.
--
-- Una cosa más que aquí queda escrita en la base y no en la costumbre: un lead recibe un
-- reenganche por tramo. Una vez como caliente, otra como tibio, otra como frío, y como mucho tres.
-- Si el lead escribe de nuevo, el ciclo empieza otra vez.

BEGIN;

-- ── El catálogo ───────────────────────────────────────────────────────────
INSERT INTO public.lr_acrm_etiquetas(id, nombre, que, estado, orden, plantilla) VALUES
 ('wa_agendado', 'Ya tiene reunión', 'Agendó con el agente o con el equipo: no entra a ningún broadcast', 'fuera', 5, ''),
 ('wa_conversando', 'En conversación', 'Escribió hace menos de 24 horas: lo atiende el agente. Todavía no es de broadcast', 'fuera', 15, ''),
 ('wa_caliente', 'Caliente', 'Pasaron las 24 horas y su último mensaje fue hace 7 días o menos', 'envio', 20, 'lr_lead_nuevo_b'),
 ('wa_tibio', 'Tibio', 'Su último mensaje fue hace entre 8 y 15 días', 'envio', 30, ''),
 ('wa_frio', 'Frío', 'Su último mensaje fue hace más de 15 días. Reenganche con ganchos que valida el equipo', 'envio', 40, '')
ON CONFLICT (id) DO NOTHING;

-- «Conversación viva» pasa a ser lo que dice la regla 4: derivado a una persona, que le debe una
-- respuesta. No es «le contestó solo el bot»: eso lo resuelve el bot.
UPDATE public.lr_acrm_etiquetas SET
 nombre = 'Con una persona',
 que = 'Derivado al equipo: una persona le debe una respuesta',
 estado = 'fuera', orden = 10
WHERE id = 'wa_conversacion_viva';

-- Las de situación nacieron del historial de ManyChat y se retiran. No se borran: la historia las
-- nombra y una fila fijada a mano podría seguir apuntando a una.
UPDATE public.lr_acrm_etiquetas SET activa = false
WHERE id IN ('wa_lead_nuevo', 'wa_react_reunion_pendiente', 'wa_react_cotizacion_enviada',
             'wa_react_consulta_sin_precio', 'wa_react_curso_ads', 'wa_frio_sin_contexto',
             'wa_aparcado_sin_respuesta', 'wa_agotado_no_enviar');

-- Lo que una regla había puesto bajo el modelo anterior se descarta y se recalcula. Lo que puso
-- una persona se queda.
DELETE FROM public.lr_acrm_lead_etiqueta
WHERE NOT fijada
  AND etiqueta IN ('wa_lead_nuevo', 'wa_react_reunion_pendiente', 'wa_react_cotizacion_enviada',
                   'wa_react_consulta_sin_precio', 'wa_react_curso_ads', 'wa_frio_sin_contexto',
                   'wa_aparcado_sin_respuesta', 'wa_agotado_no_enviar', 'wa_conversacion_viva');

-- ── A qué tramo ya se le escribió ─────────────────────────────────────────
-- Cuenta lo enviado desde el último mensaje del lead: si escribió otra vez, es un ciclo nuevo y
-- puede volver a recibir el de cada tramo.
CREATE FUNCTION private.lr_acrm_recibio_tramo(p_captura text, p_segmento text) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT coalesce(p_segmento, '') <> '' AND EXISTS (
  SELECT 1
  FROM public.lr_acrm_tanda_destinos d
  JOIN public.lr_acrm_tandas t ON t.id = d.tanda
  WHERE d.captura = p_captura AND d.estado = 'enviado' AND t.segmento = p_segmento
    AND d.enviado_en > coalesce(
     (SELECT max(m.enviado_en) FROM public.lr_acrm_mensajes m
      WHERE m.captura = p_captura AND m.direccion = 'recibido'), '-infinity'::timestamptz));
$fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_recibio_tramo(text, text) FROM PUBLIC, anon, authenticated;

-- ── La regla ──────────────────────────────────────────────────────────────
-- Devuelve nada para quien nunca escribió: un contacto importado de LinkedIn o de una hoja no es
-- un lead de WhatsApp y segmentarlo por tiempo no dice nada.
CREATE OR REPLACE FUNCTION private.lr_acrm_etiqueta_por_regla(p_captura text)
RETURNS TABLE (etiqueta text, motivo text)
LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE
 p record; v_tel text; v_conv record; v_edad interval;
BEGIN
 SELECT * INTO p FROM private.lr_acrm_pulso(p_captura);
 IF p.ultimo_entrante IS NULL THEN RETURN; END IF;

 v_tel := private.lr_acrm_tel_de_lead(p_captura);
 IF v_tel <> '' THEN
  SELECT c.estado, c.atencion INTO v_conv
  FROM public.lr_suite_agenda_conversaciones c WHERE c.wa_id = v_tel;

  -- 1. Ya agendó. No hay nada que reenganchar: la meta se cumplió.
  IF EXISTS (SELECT 1 FROM public.lr_suite_agenda_citas
             WHERE wa_id = v_tel AND estado IN ('confirmada', 'atendida')) THEN
   RETURN QUERY SELECT 'wa_agendado'::text, 'Tiene una reunión agendada'::text;
   RETURN;
  END IF;

  -- 2. Está en manos de una persona y esa persona le debe la respuesta: lo derivó el agente, lo
  -- tomó el equipo, o no hubo tokens y nadie le ha contestado. Mientras sea así no es de
  -- broadcast, pasen las horas que pasen.
  IF (v_conv.estado = 'humano' OR v_conv.atencion IS NOT NULL)
     AND (p.ultimo_saliente_humano IS NULL OR p.ultimo_entrante > p.ultimo_saliente_humano) THEN
   RETURN QUERY SELECT 'wa_conversacion_viva'::text,
    (CASE WHEN v_conv.atencion = 'error'
          THEN 'No se pudo atender con el agente: la contesta una persona'
          ELSE 'Derivado al equipo: una persona le debe una respuesta' END)::text;
   RETURN;
  END IF;
 END IF;

 v_edad := now() - p.ultimo_entrante;

 -- 3. Dentro de las 24 horas se le puede escribir con libertad, y de eso se ocupa el agente.
 IF v_edad < interval '24 hours' THEN
  RETURN QUERY SELECT 'wa_conversando'::text, 'Escribió hace menos de 24 horas'::text;
  RETURN;
 END IF;

 -- 4. Pasadas las 24 horas, el tiempo decide. Los dos cortes son los de la regla: 7 y 15 días.
 IF v_edad <= interval '7 days' THEN
  RETURN QUERY SELECT 'wa_caliente'::text, ('Su último mensaje fue hace ' || floor(extract(epoch FROM v_edad) / 86400)::int || ' días')::text;
 ELSIF v_edad <= interval '15 days' THEN
  RETURN QUERY SELECT 'wa_tibio'::text, ('Su último mensaje fue hace ' || floor(extract(epoch FROM v_edad) / 86400)::int || ' días')::text;
 ELSE
  RETURN QUERY SELECT 'wa_frio'::text, ('Su último mensaje fue hace ' || floor(extract(epoch FROM v_edad) / 86400)::int || ' días')::text;
 END IF;
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_etiqueta_por_regla(text) FROM PUBLIC, anon, authenticated;

-- ── La pasada del día ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.lr_acrm_resegmentar(p_simulacion boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_uid uuid := auth.uid();
 c record; r record;
 v_movidos int := 0; v_igual int := 0; v_fijados int := 0; v_mirados int := 0;
 v_cambios jsonb := '[]'::jsonb; v_reparto jsonb := '{}'::jsonb;
BEGIN
 IF v_uid IS NOT NULL AND NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;

 FOR c IN
  SELECT cap.clave FROM public.lr_acrm_capturas cap
  WHERE EXISTS (SELECT 1 FROM public.lr_acrm_mensajes m
                WHERE m.captura = cap.clave AND m.direccion = 'recibido')
 LOOP
  v_mirados := v_mirados + 1;

  IF EXISTS (SELECT 1 FROM public.lr_acrm_lead_etiqueta WHERE captura = c.clave AND fijada) THEN
   v_fijados := v_fijados + 1;
   CONTINUE;
  END IF;

  SELECT * INTO r FROM private.lr_acrm_etiqueta_por_regla(c.clave);
  IF r.etiqueta IS NULL THEN CONTINUE; END IF;
  v_reparto := v_reparto || jsonb_build_object(r.etiqueta, coalesce((v_reparto->>r.etiqueta)::int, 0) + 1);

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
  'movidos', v_movidos, 'sin_cambio', v_igual, 'dudosos', 0, 'fijados', v_fijados,
  'reparto', v_reparto, 'cambios', v_cambios);
END $fn$;

-- ── Cuántos hay en cada segmento, hoy ─────────────────────────────────────
-- Una sola pasada para todos y con la regla en vivo, no con lo guardado: sin una actualización
-- diaria las etiquetas guardadas envejecen, y un contador que miente en la pantalla donde se
-- decide a quién escribirle es peor que no tenerlo.
CREATE FUNCTION private.lr_acrm_alcance_todas() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_res jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(jsonb_object_agg(x.etiqueta, jsonb_build_object(
   'leads', x.leads, 'con_telefono', x.con_tel, 'pendientes', x.pend)), '{}'::jsonb) INTO v_res
 FROM (
  SELECT r.etiqueta,
   count(*) AS leads,
   count(*) FILTER (WHERE private.lr_acrm_tel_de_lead(c.clave) <> '') AS con_tel,
   -- Los que todavía no recibieron el reenganche de este tramo: a quienes se les puede escribir.
   count(*) FILTER (WHERE private.lr_acrm_tel_de_lead(c.clave) <> ''
                    AND NOT private.lr_acrm_recibio_tramo(c.clave, r.etiqueta)) AS pend
  FROM public.lr_acrm_capturas c
  CROSS JOIN LATERAL private.lr_acrm_etiqueta_por_regla(c.clave) r
  WHERE EXISTS (SELECT 1 FROM public.lr_acrm_mensajes m WHERE m.captura = c.clave AND m.direccion = 'recibido')
    AND NOT EXISTS (SELECT 1 FROM public.lr_acrm_lead_etiqueta f WHERE f.captura = c.clave AND f.fijada)
  GROUP BY r.etiqueta) x;
 RETURN v_res;
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_alcance_todas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_alcance_todas() TO authenticated;

CREATE FUNCTION public.lr_acrm_alcance_todas() RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_alcance_todas();
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_alcance_todas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_alcance_todas() TO authenticated;

-- ── La tanda: quién entra, y a quién se le frena al enviar ────────────────
CREATE OR REPLACE FUNCTION private.lr_acrm_tanda(p_accion text, p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_uid uuid := auth.uid();
 v_tanda public.lr_acrm_tandas%rowtype;
 d public.lr_acrm_tanda_destinos%rowtype;
 e public.lr_acrm_etiquetas%rowtype;
 v_id uuid; v_tel text; v_fila jsonb; v_creados int := 0; v_descartados int := 0; v_n int;
 v_ya int := 0; v_lead record; v_plantilla text;
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;

 IF p_accion = 'crear_de_etiqueta' THEN
  SELECT * INTO e FROM public.lr_acrm_etiquetas WHERE id = p_datos->>'etiqueta';
  IF e.id IS NULL THEN RAISE EXCEPTION 'Esa etiqueta no existe'; END IF;
  IF e.estado = 'fuera' THEN
   RAISE EXCEPTION 'A «%» no se le escribe: su etiqueta está marcada como fuera de los envíos', e.nombre;
  END IF;
  IF NOT private.lr_acrm_etiqueta_lista(e.id) THEN
   RAISE EXCEPTION 'El mensaje de «%» todavía no está aprobado', e.nombre;
  END IF;
  v_plantilla := e.plantilla_aprobada;

  -- Los tres días de espera son los que separan un lunes de un viernes. Con los 21 de antes,
  -- el reenganche del tramo siguiente nunca llegaría a tiempo.
  INSERT INTO public.lr_acrm_tandas(nombre, segmento, plantilla, idioma, tope_intentos, espera_dias, creada_por)
  VALUES (
   left(btrim(coalesce(nullif(p_datos->>'nombre',''), e.nombre)), 120),
   e.id, left(v_plantilla, 120),
   coalesce(nullif(btrim(coalesce(p_datos->>'idioma','')), ''), 'es'),
   coalesce((p_datos->>'tope_intentos')::int, 3),
   coalesce((p_datos->>'espera_dias')::int, 3),
   v_uid)
  RETURNING id INTO v_id;

  -- Quién está hoy en el segmento se calcula ahora, con la regla en vivo, y no con lo guardado:
  -- una etiqueta guardada ayer puede estar vencida.
  FOR v_lead IN
   SELECT c.clave AS captura, c.nombre
   FROM public.lr_acrm_capturas c
   WHERE EXISTS (SELECT 1 FROM public.lr_acrm_mensajes m WHERE m.captura = c.clave AND m.direccion = 'recibido')
     AND NOT EXISTS (SELECT 1 FROM public.lr_acrm_lead_etiqueta f WHERE f.captura = c.clave AND f.fijada)
     AND (SELECT r.etiqueta FROM private.lr_acrm_etiqueta_por_regla(c.clave) r) = e.id
   ORDER BY c.ultimo_mensaje_en DESC NULLS LAST
   LIMIT 500
  LOOP
   v_tel := private.lr_acrm_tel_de_lead(v_lead.captura);
   IF v_tel = '' THEN v_descartados := v_descartados + 1; CONTINUE; END IF;
   -- Un reenganche por tramo: quien ya lo recibió, no.
   IF private.lr_acrm_recibio_tramo(v_lead.captura, e.id) THEN v_ya := v_ya + 1; CONTINUE; END IF;
   INSERT INTO public.lr_acrm_tanda_destinos(tanda, telefono, nombre, frase, captura)
   VALUES (v_id, v_tel, left(btrim(coalesce(v_lead.nombre,'')), 300), '', v_lead.captura)
   ON CONFLICT (tanda, telefono) DO NOTHING;
   IF FOUND THEN v_creados := v_creados + 1; ELSE v_descartados := v_descartados + 1; END IF;
  END LOOP;

  IF v_creados = 0 THEN
   DELETE FROM public.lr_acrm_tandas WHERE id = v_id;
   RAISE EXCEPTION 'Nadie de «%» está pendiente de este reenganche (%).', e.nombre,
    CASE WHEN v_ya > 0 THEN v_ya || ' ya lo recibieron' ELSE 'no hay nadie en el tramo o nadie tiene número' END;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'creados', v_creados,
   'descartados', v_descartados, 'ya_recibieron', v_ya);
 END IF;

 IF p_accion = 'plantilla_de_etiqueta' THEN
  RETURN private.lr_acrm_etiqueta_mensaje('proponer', p_datos);
 END IF;

 IF p_accion = 'crear' THEN
  IF coalesce(btrim(p_datos->>'nombre'),'') = '' THEN RAISE EXCEPTION 'La tanda necesita un nombre'; END IF;
  IF coalesce(btrim(p_datos->>'plantilla'),'') = '' THEN RAISE EXCEPTION 'La tanda necesita una plantilla'; END IF;
  IF jsonb_typeof(p_datos->'destinos') <> 'array' OR jsonb_array_length(p_datos->'destinos') = 0 THEN
   RAISE EXCEPTION 'La tanda necesita al menos un destino';
  END IF;
  IF jsonb_array_length(p_datos->'destinos') > 500 THEN
   RAISE EXCEPTION 'Son demasiados destinos para una sola tanda (el tope es 500)';
  END IF;

  INSERT INTO public.lr_acrm_tandas(nombre, segmento, plantilla, idioma, tope_intentos, espera_dias, creada_por)
  VALUES (
   left(btrim(p_datos->>'nombre'), 120),
   left(btrim(coalesce(p_datos->>'segmento','')), 60),
   left(btrim(p_datos->>'plantilla'), 120),
   coalesce(nullif(btrim(coalesce(p_datos->>'idioma','')), ''), 'es'),
   coalesce((p_datos->>'tope_intentos')::int, 3),
   coalesce((p_datos->>'espera_dias')::int, 3),
   v_uid)
  RETURNING id INTO v_id;

  FOR v_fila IN SELECT * FROM jsonb_array_elements(p_datos->'destinos') LOOP
   v_tel := private.lr_acrm_tel(v_fila->>'telefono');
   IF v_tel = '' THEN v_descartados := v_descartados + 1; CONTINUE; END IF;
   INSERT INTO public.lr_acrm_tanda_destinos(tanda, telefono, nombre, frase, captura)
   VALUES (v_id, v_tel,
    left(btrim(coalesce(v_fila->>'nombre','')), 300),
    left(btrim(coalesce(v_fila->>'frase','')), 600),
    private.lr_acrm_tanda_captura(v_tel))
   ON CONFLICT (tanda, telefono) DO NOTHING;
   IF FOUND THEN v_creados := v_creados + 1; ELSE v_descartados := v_descartados + 1; END IF;
  END LOOP;

  IF v_creados = 0 THEN RAISE EXCEPTION 'Ninguna fila traía un número usable'; END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'creados', v_creados, 'descartados', v_descartados);
 END IF;

 IF p_accion IN ('aprobar','excluir','frase','nombre') THEN
  SELECT * INTO d FROM public.lr_acrm_tanda_destinos WHERE id = (p_datos->>'id')::uuid FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION 'Ese destino no existe'; END IF;
  SELECT * INTO v_tanda FROM public.lr_acrm_tandas WHERE id = d.tanda;
  IF d.estado IN ('enviado','fallo') THEN RAISE EXCEPTION 'Ese mensaje ya salió: no se puede cambiar'; END IF;

  IF p_accion = 'aprobar' THEN
   IF btrim(d.nombre) = '' THEN
    RAISE EXCEPTION 'Este contacto no tiene nombre y la plantilla lo necesita. Escríbele uno o exclúyelo.';
   END IF;
   UPDATE public.lr_acrm_tanda_destinos SET
    estado = 'aprobado',
    huella = private.lr_acrm_tanda_huella(v_tanda.plantilla, d.nombre, d.frase),
    aprobado_por = v_uid, aprobado_en = now(), motivo = ''
   WHERE id = d.id;
  ELSIF p_accion = 'excluir' THEN
   UPDATE public.lr_acrm_tanda_destinos SET
    estado = 'excluido', huella = '', aprobado_por = NULL, aprobado_en = NULL,
    motivo = left(btrim(coalesce(p_datos->>'motivo','')), 300)
   WHERE id = d.id;
  ELSE
   UPDATE public.lr_acrm_tanda_destinos SET
    frase = CASE WHEN p_accion = 'frase' THEN left(btrim(coalesce(p_datos->>'frase','')), 600) ELSE frase END,
    nombre = CASE WHEN p_accion = 'nombre' THEN left(btrim(coalesce(p_datos->>'nombre','')), 300) ELSE nombre END,
    estado = 'pendiente', huella = '', aprobado_por = NULL, aprobado_en = NULL, motivo = ''
   WHERE id = d.id;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', d.id);
 END IF;

 IF p_accion = 'aprobar_todos' THEN
  SELECT * INTO v_tanda FROM public.lr_acrm_tandas WHERE id = (p_datos->>'tanda')::uuid;
  IF v_tanda.id IS NULL THEN RAISE EXCEPTION 'Esa tanda no existe'; END IF;
  UPDATE public.lr_acrm_tanda_destinos SET
   estado = 'aprobado',
   huella = private.lr_acrm_tanda_huella(v_tanda.plantilla, nombre, frase),
   aprobado_por = v_uid, aprobado_en = now(), motivo = ''
  WHERE tanda = v_tanda.id AND estado = 'pendiente' AND btrim(nombre) <> '';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'aprobados', v_n,
   'sin_nombre', (SELECT count(*) FROM public.lr_acrm_tanda_destinos
                  WHERE tanda = v_tanda.id AND estado = 'pendiente' AND btrim(nombre) = ''));
 END IF;

 IF p_accion = 'borrar' THEN
  SELECT * INTO v_tanda FROM public.lr_acrm_tandas WHERE id = (p_datos->>'tanda')::uuid FOR UPDATE;
  IF v_tanda.id IS NULL THEN RAISE EXCEPTION 'Esa tanda no existe'; END IF;
  IF EXISTS (SELECT 1 FROM public.lr_acrm_tanda_destinos WHERE tanda = v_tanda.id AND estado = 'enviado') THEN
   RAISE EXCEPTION 'De esta tanda ya salieron mensajes: no se borra';
  END IF;
  DELETE FROM public.lr_acrm_tandas WHERE id = v_tanda.id;
  RETURN jsonb_build_object('ok', true);
 END IF;

 RAISE EXCEPTION 'Acción inválida';
END $fn$;

-- Los intentos son los de una persona, no los del bot. El bot contesta siempre y al instante, así
-- que contarlo sumaba un intento a todo el que alguna vez habló, y el tercer reenganche —el de
-- frío— llegaría ya con el tope cumplido.
CREATE OR REPLACE FUNCTION private.lr_acrm_tanda_intentos(p_captura text) RETURNS integer
LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT count(DISTINCT ((m.enviado_en AT TIME ZONE 'America/Lima')::date))::int
 FROM public.lr_acrm_mensajes m
 WHERE m.captura = p_captura AND m.direccion = 'enviado' AND m.origen <> 'agente'
   AND m.enviado_en > coalesce(
    (SELECT max(e.enviado_en) FROM public.lr_acrm_mensajes e
     WHERE e.captura = p_captura AND e.direccion = 'recibido'),
    '-infinity'::timestamptz);
$fn$;

-- Al enviar: los mismos frenos de siempre y dos más.
--   · Que el lead siga en el segmento de la tanda. Entre armarla y mandarla pueden pasar días: si
--     escribió, o si cambió de tramo, el mensaje que se aprobó ya no es el suyo. Se calcula en
--     vivo, no con la etiqueta guardada, que puede estar vencida.
--   · Que no haya recibido ya el reenganche de este tramo.
CREATE OR REPLACE FUNCTION private.lr_acrm_tanda_siguiente(p_tanda uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 t public.lr_acrm_tandas%rowtype;
 d public.lr_acrm_tanda_destinos%rowtype;
 v_motivo text; v_ultimo timestamptz; v_hoy text; v_es_segmento boolean;
BEGIN
 SELECT * INTO t FROM public.lr_acrm_tandas WHERE id = p_tanda;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Esa tanda no existe'; END IF;
 v_es_segmento := EXISTS (SELECT 1 FROM public.lr_acrm_etiquetas WHERE id = t.segmento AND activa AND estado = 'envio');

 LOOP
  SELECT * INTO d FROM public.lr_acrm_tanda_destinos
  WHERE tanda = p_tanda AND estado = 'aprobado'
  ORDER BY aprobado_en, id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF d.id IS NULL THEN RETURN NULL; END IF;

  v_motivo := '';
  IF d.huella <> private.lr_acrm_tanda_huella(t.plantilla, d.nombre, d.frase) THEN
   v_motivo := 'el texto cambió después de aprobarse';
  ELSIF d.captura IS NOT NULL THEN
   IF EXISTS (SELECT 1 FROM public.lr_acrm_mensajes
              WHERE captura = d.captura AND direccion = 'recibido' AND enviado_en > coalesce(d.aprobado_en, t.creada_en)) THEN
    v_motivo := 'escribió después de aprobarse: lo atiende una persona';
   ELSIF v_es_segmento AND coalesce((SELECT r.etiqueta FROM private.lr_acrm_etiqueta_por_regla(d.captura) r), '') <> t.segmento THEN
    SELECT r.etiqueta INTO v_hoy FROM private.lr_acrm_etiqueta_por_regla(d.captura) r;
    v_motivo := 'ya no está en este segmento' || CASE WHEN v_hoy IS NOT NULL THEN ': hoy es «' || v_hoy || '»' ELSE '' END;
   ELSIF v_es_segmento AND private.lr_acrm_recibio_tramo(d.captura, t.segmento) THEN
    v_motivo := 'ya recibió el reenganche de este tramo';
   ELSIF t.tope_intentos > 0 AND private.lr_acrm_tanda_intentos(d.captura) >= t.tope_intentos THEN
    v_motivo := 'ya lleva ' || t.tope_intentos || ' intentos sin responder';
   ELSIF t.espera_dias > 0 THEN
    -- La espera cuenta lo que mandó una persona o un broadcast, no la respuesta automática del
    -- bot: esa llega justo después de su último mensaje y, contada, el tramo caliente quedaría
    -- cerrado durante los primeros días.
    SELECT max(enviado_en) INTO v_ultimo FROM public.lr_acrm_mensajes
    WHERE captura = d.captura AND direccion = 'enviado' AND origen <> 'agente';
    IF v_ultimo IS NOT NULL AND v_ultimo > now() - make_interval(days => t.espera_dias) THEN
     v_motivo := 'se le escribió hace menos de ' || t.espera_dias || ' días';
    END IF;
   END IF;
  END IF;

  IF v_motivo = '' THEN
   RETURN jsonb_build_object(
    'destino', d.id, 'telefono', d.telefono, 'nombre', d.nombre, 'frase', d.frase,
    'plantilla', t.plantilla, 'idioma', t.idioma);
  END IF;
  UPDATE public.lr_acrm_tanda_destinos SET estado = 'frenado', motivo = v_motivo WHERE id = d.id;
 END LOOP;
END $fn$;

NOTIFY pgrst, 'reload schema';
COMMIT;
