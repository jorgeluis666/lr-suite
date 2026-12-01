-- Las etiquetas del CRM, y dónde está cada lead hoy.
--
-- Hasta ahora los segmentos vivían en dos sitios y en ninguno de los dos se podían consultar: como
-- etiquetas dentro de ManyChat, y como diez constantes escritas a mano en acrm-mensajes.js con su
-- fecha de corte bien visible, precisamente porque la base no sabía nada de ellos.
--
-- El problema de fondo no es dónde se guardan: es que una etiqueta no es un hecho fijo. «Lead
-- nuevo» deja de serlo a los tres días; quien no contestó dos veces no está donde estaba al tercer
-- intento; quien respondió ayer pasa a ser una conversación viva aunque lleve meses en la lista.
-- Las respuestas no son inmediatas y los días siguen pasando, así que la etiqueta tiene que
-- moverse sola. Eso es lo que hay acá: una etiqueta por lead, con su motivo, desde cuándo, y quién
-- la puso.
--
-- Quién la puso importa tanto como cuál es:
--   · «regla» la puso lr_acrm_resegmentar leyendo fechas y conteos. Se recalcula cada vez.
--   · «agente» la propuso el Agente CRM · Supervisor leyendo lo que la persona escribió. Una regla
--     ve que alguien contestó; no ve que dijo «me interesa pero recién en marzo». Para eso está.
--   · «persona» la puso alguien del equipo. Esa no la mueve nada: es el único freno que vale
--     contra una reclasificación automática, y es lo que sostiene descartado_no_contactar.
--
-- Lo que esta migración NO hace: llamar a ningún modelo. Las reglas resuelven lo que se puede
-- resolver contando días, y dejan marcado lo que no (lr_acrm_etiquetas_dudosas). El agente se
-- ocupa solo de esas, que son las caras y las que de verdad necesitan leer la conversación.

BEGIN;

CREATE TABLE public.lr_acrm_etiquetas (
 id text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{2,39}$'),
 nombre text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 120),
 que text NOT NULL DEFAULT '' CHECK (length(que) <= 400),
 -- Qué se hace con los de esta etiqueta, que es lo único que de verdad decide un envío.
 estado text NOT NULL CHECK (estado IN ('envio','mano','fuera')),
 -- La plantilla que le toca a esta etiqueta cuando salga una tanda. Vacía mientras no se haya
 -- decidido; es el punto donde se engancha un mensaje ya aprobado a una etiqueta nueva.
 plantilla text NOT NULL DEFAULT '' CHECK (length(plantilla) <= 120),
 orden integer NOT NULL DEFAULT 100,
 activa boolean NOT NULL DEFAULT true,
 creada_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.lr_acrm_lead_etiqueta (
 captura text PRIMARY KEY REFERENCES public.lr_acrm_capturas(clave) ON DELETE CASCADE,
 etiqueta text NOT NULL REFERENCES public.lr_acrm_etiquetas(id) ON UPDATE CASCADE,
 motivo text NOT NULL DEFAULT '' CHECK (length(motivo) <= 300),
 origen text NOT NULL DEFAULT 'regla' CHECK (origen IN ('regla','agente','persona')),
 desde timestamptz NOT NULL DEFAULT now(),
 -- Puesta por una persona: ninguna regla ni ningún agente la mueve.
 fijada boolean NOT NULL DEFAULT false
);
CREATE INDEX lr_acrm_lead_etiqueta_por_etiqueta ON public.lr_acrm_lead_etiqueta(etiqueta);

-- Las etiquetas se mueven, y sin historia no hay forma de responder «¿por qué le escribimos a
-- este?» tres semanas después. Solo se escribe cuando de verdad cambia.
CREATE TABLE public.lr_acrm_etiqueta_historia (
 id bigserial PRIMARY KEY,
 captura text NOT NULL,
 de text,
 a text NOT NULL,
 motivo text NOT NULL DEFAULT '',
 origen text NOT NULL DEFAULT 'regla',
 cuando timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lr_acrm_etiqueta_historia_por_lead ON public.lr_acrm_etiqueta_historia(captura, cuando DESC);

ALTER TABLE public.lr_acrm_etiquetas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lr_acrm_lead_etiqueta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lr_acrm_etiqueta_historia ENABLE ROW LEVEL SECURITY;
CREATE POLICY lr_acrm_etiquetas_leer ON public.lr_acrm_etiquetas FOR SELECT TO authenticated
 USING (public.lr_pros_usuario_habilitado());
CREATE POLICY lr_acrm_lead_etiqueta_leer ON public.lr_acrm_lead_etiqueta FOR SELECT TO authenticated
 USING (public.lr_pros_usuario_habilitado());
CREATE POLICY lr_acrm_etiqueta_historia_leer ON public.lr_acrm_etiqueta_historia FOR SELECT TO authenticated
 USING (public.lr_pros_usuario_habilitado());
GRANT SELECT ON public.lr_acrm_etiquetas, public.lr_acrm_lead_etiqueta, public.lr_acrm_etiqueta_historia TO authenticated;

-- El catálogo que hasta hoy estaba escrito a mano en acrm-mensajes.js, con las mismas diez
-- etiquetas y los mismos tres estados. Se puede cambiar después; lo que importa es que deje de
-- estar en un archivo de JavaScript.
INSERT INTO public.lr_acrm_etiquetas(id, nombre, que, estado, orden) VALUES
 ('wa_conversacion_viva', 'Conversación viva', 'Contestó y la pelota está de nuestro lado. Lo atiende una persona, no una plantilla', 'mano', 10),
 ('wa_lead_nuevo', 'Lead nuevo', 'Entró hace poco y todavía no se le ha escrito', 'envio', 20),
 ('wa_react_reunion_pendiente', 'Reunión que se cayó', 'Dijo que sí a un Meet y se cayó en la coordinación', 'envio', 30),
 ('wa_react_cotizacion_enviada', 'Cotización sin cerrar', 'Recibió una cifra concreta y no cerró', 'envio', 40),
 ('wa_react_consulta_sin_precio', 'Pidió precio y no lo recibió', 'Preguntó cuánto cuesta y recibió «agendemos una reunión»', 'envio', 50),
 ('wa_react_curso_ads', 'Curso Ads Academy', 'Otro producto, otro precio y otro remitente', 'envio', 60),
 ('wa_frio_sin_contexto', 'Solo el mensaje del anuncio', 'No llegó a decir qué quería, y aún no agota sus intentos', 'envio', 70),
 ('wa_aparcado_sin_respuesta', 'Aparcado', 'Hubo cotización o reunión, pero lleva 3 o más intentos sin contestar', 'fuera', 80),
 ('wa_agotado_no_enviar', 'Agotado', '3 o más intentos sin respuesta y sin recorrido real', 'fuera', 90),
 ('descartado_no_contactar', 'No contactar', 'Pidió la baja, es cliente, proveedor o una consulta ajena', 'fuera', 100);

-- ── Las cuentas de siempre, ahora en un solo sitio ────────────────────────
-- Un intento es un día con al menos un mensaje saliente posterior al último mensaje real del
-- contacto: tres mensajes el mismo día son un intento, no tres. Es la regla que salió de leer 518
-- conversaciones, y acá vive una sola vez.
CREATE FUNCTION private.lr_acrm_pulso(p_captura text)
RETURNS TABLE (entrantes int, salientes int, ultimo_entrante timestamptz, ultimo_saliente timestamptz, intentos int)
LANGUAGE sql STABLE SET search_path='' AS $fn$
 WITH m AS (SELECT direccion, enviado_en FROM public.lr_acrm_mensajes WHERE captura = p_captura),
      e AS (SELECT max(enviado_en) AS ult FROM m WHERE direccion = 'recibido')
 SELECT
  count(*) FILTER (WHERE direccion = 'recibido')::int,
  count(*) FILTER (WHERE direccion = 'enviado')::int,
  (SELECT ult FROM e),
  max(enviado_en) FILTER (WHERE direccion = 'enviado'),
  (SELECT count(DISTINCT ((enviado_en AT TIME ZONE 'America/Lima')::date))::int FROM m
   WHERE direccion = 'enviado' AND enviado_en > coalesce((SELECT ult FROM e), '-infinity'::timestamptz))
 FROM m;
$fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_pulso(text) FROM PUBLIC, anon, authenticated;

-- La etiqueta que le toca hoy a un lead, o NULL si las fechas no alcanzan para decidirlo y hay que
-- leer lo que escribió. Lo que distingue a wa_react_curso_ads de wa_react_consulta_sin_precio es
-- de qué habló la conversación, y eso ninguna cuenta lo ve: esos son los que quedan en NULL.
CREATE FUNCTION private.lr_acrm_etiqueta_por_regla(p_captura text)
RETURNS TABLE (etiqueta text, motivo text)
LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE p record; v_cotiza boolean; v_reunion boolean; v_cap record;
BEGIN
 SELECT * INTO p FROM private.lr_acrm_pulso(p_captura);
 SELECT * INTO v_cap FROM public.lr_acrm_capturas WHERE clave = p_captura;
 IF v_cap.clave IS NULL THEN RETURN; END IF;

 SELECT EXISTS (SELECT 1 FROM public.lr_acrm_cotizaciones
                WHERE captura = p_captura AND estado IN ('enviada','revision')) INTO v_cotiza;
 SELECT EXISTS (SELECT 1 FROM public.lr_acrm_acciones
                WHERE captura = p_captura AND canal = 'reunion') INTO v_reunion;

 -- 1. Contestó y le debemos la respuesta. Manda sobre todo lo demás: escribirle una plantilla de
 -- reactivación a quien acaba de preguntar algo es el peor error del catálogo.
 IF p.ultimo_entrante IS NOT NULL
    AND (p.ultimo_saliente IS NULL OR p.ultimo_entrante > p.ultimo_saliente) THEN
  RETURN QUERY SELECT 'wa_conversacion_viva', 'Escribió y la respuesta es nuestra';
  RETURN;
 END IF;

 -- 2. Se le acabaron los intentos. Con recorrido —cotización o reunión— no es lo mismo que sin él:
 -- a uno se le puede escribir una última vez y al otro no.
 IF p.intentos >= 3 THEN
  IF v_cotiza OR v_reunion THEN
   RETURN QUERY SELECT 'wa_aparcado_sin_respuesta', p.intentos || ' intentos sin respuesta, con cotización o reunión detrás';
  ELSE
   RETURN QUERY SELECT 'wa_agotado_no_enviar', p.intentos || ' intentos sin respuesta y sin recorrido';
  END IF;
  RETURN;
 END IF;

 -- 3. Todavía quedan intentos y hay algo concreto que retomar.
 IF v_cotiza THEN
  RETURN QUERY SELECT 'wa_react_cotizacion_enviada', 'Tiene una cotización sin cerrar';
  RETURN;
 END IF;
 IF v_reunion THEN
  RETURN QUERY SELECT 'wa_react_reunion_pendiente', 'Quedó una reunión por rehacer';
  RETURN;
 END IF;

 -- 4. Nadie le ha escrito nunca.
 IF p.salientes = 0 THEN
  RETURN QUERY SELECT 'wa_lead_nuevo', 'Entró y todavía no se le ha escrito';
  RETURN;
 END IF;

 -- 5. Nunca dijo nada por su cuenta: lo que hay es el mensaje del anuncio y poco más.
 IF p.entrantes <= 1 THEN
  RETURN QUERY SELECT 'wa_frio_sin_contexto', 'Solo el mensaje con el que llegó';
  RETURN;
 END IF;

 -- 6. Habló, se le respondió y se quedó callado. De qué habló no lo dicen las fechas.
 RETURN;
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_etiqueta_por_regla(text) FROM PUBLIC, anon, authenticated;

-- Mover a un lead de etiqueta. Devuelve true solo si de verdad cambió, que es cuando se escribe
-- en la historia: recalcular todos los días no puede llenar la historia de líneas iguales.
CREATE FUNCTION private.lr_acrm_etiquetar(p_captura text, p_etiqueta text, p_motivo text, p_origen text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_actual public.lr_acrm_lead_etiqueta%rowtype;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.lr_acrm_etiquetas WHERE id = p_etiqueta) THEN
  RAISE EXCEPTION 'Esa etiqueta no existe: %', p_etiqueta;
 END IF;
 SELECT * INTO v_actual FROM public.lr_acrm_lead_etiqueta WHERE captura = p_captura FOR UPDATE;

 -- Lo que puso una persona no lo mueve ni una regla ni el agente.
 IF v_actual.captura IS NOT NULL AND v_actual.fijada AND p_origen <> 'persona' THEN RETURN false; END IF;
 IF v_actual.captura IS NOT NULL AND v_actual.etiqueta = p_etiqueta THEN
  UPDATE public.lr_acrm_lead_etiqueta SET motivo = left(coalesce(p_motivo,''), 300) WHERE captura = p_captura;
  RETURN false;
 END IF;

 INSERT INTO public.lr_acrm_lead_etiqueta(captura, etiqueta, motivo, origen, desde, fijada)
 VALUES (p_captura, p_etiqueta, left(coalesce(p_motivo,''), 300), p_origen, now(), p_origen = 'persona')
 ON CONFLICT (captura) DO UPDATE SET
  etiqueta = excluded.etiqueta, motivo = excluded.motivo, origen = excluded.origen,
  desde = now(), fijada = excluded.fijada;

 INSERT INTO public.lr_acrm_etiqueta_historia(captura, de, a, motivo, origen)
 VALUES (p_captura, v_actual.etiqueta, p_etiqueta, left(coalesce(p_motivo,''), 300), p_origen);
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_etiquetar(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_etiquetar(text, text, text, text) TO authenticated, service_role;

-- La segmentación del día: pasa las reglas por todos los leads con conversación y mueve lo que
-- haya que mover. En simulación no escribe nada, que es como se mira antes de aplicar.
CREATE FUNCTION private.lr_acrm_resegmentar(p_simulacion boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_uid uuid := auth.uid();
 c record; r record;
 v_movidos int := 0; v_igual int := 0; v_dudosos int := 0; v_fijados int := 0;
 v_cambios jsonb := '[]'::jsonb;
BEGIN
 IF v_uid IS NOT NULL AND NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;

 FOR c IN SELECT clave FROM public.lr_acrm_capturas LOOP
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

 RETURN jsonb_build_object('ok', true, 'simulacion', p_simulacion,
  'movidos', v_movidos, 'sin_cambio', v_igual, 'dudosos', v_dudosos, 'fijados', v_fijados,
  'cambios', v_cambios);
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_resegmentar(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_resegmentar(boolean) TO authenticated, service_role;

CREATE FUNCTION public.lr_acrm_resegmentar(p_simulacion boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_resegmentar(p_simulacion);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_resegmentar(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_resegmentar(boolean) TO authenticated, service_role;

-- Los que las reglas no pueden decidir, con su conversación recortada: es lo que se le da a leer
-- al Agente CRM · Supervisor y nada más. Mandarle los cuatro mil leads sería pagar por releer
-- todos los días lo que una cuenta ya resolvió.
CREATE FUNCTION private.lr_acrm_etiquetas_dudosas(p_tope int DEFAULT 40)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c record; r record; v jsonb := '[]'::jsonb;
BEGIN
 FOR c IN SELECT clave, nombre FROM public.lr_acrm_capturas ORDER BY ultimo_mensaje_en DESC NULLS LAST LOOP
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
REVOKE ALL ON FUNCTION private.lr_acrm_etiquetas_dudosas(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_etiquetas_dudosas(int) TO authenticated, service_role;

CREATE FUNCTION public.lr_acrm_etiquetas_dudosas(p_tope int DEFAULT 40) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_etiquetas_dudosas(p_tope);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_etiquetas_dudosas(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_etiquetas_dudosas(int) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
