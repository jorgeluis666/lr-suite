-- Armar una tanda eligiendo una etiqueta, en vez de pegando una lista.
--
-- Hasta ahora una tanda nacía de un texto pegado: teléfono, nombre y frase. Era lo único posible
-- mientras los segmentos vivieran en ManyChat. Desde que las etiquetas están en la base
-- (20261201160000) la lista ya no hace falta: se elige la etiqueta y los destinos salen de quién
-- está hoy en ella.
--
-- Eso es lo que convierte la pantalla en lo que se pedía: una tabla con la etiqueta a un lado, el
-- mensaje que le toca, y la columna de aprobación. Y es lo que hace que la segmentación dinámica
-- sirva de algo: si la etiqueta se mueve sola con los días, la tanda que sale de ella también.
--
-- El teléfono sale de la captura o de la clave de su conversación —`wa:<negocio>:<número>`—, que
-- son los dos sitios donde el resto del ACRM lo busca. A quien no tenga ninguno de los dos no se
-- le puede escribir, así que no entra y se cuenta aparte.
--
-- La plantilla puede venir en la llamada o estar ya asignada a la etiqueta. Lo segundo es el
-- camino normal: una etiqueta tiene un mensaje que le corresponde, y asignarlo una vez evita
-- elegirlo cada semana.

BEGIN;

-- El teléfono con el que se le escribe a un lead: el suyo, o el que lleva dentro la clave de su
-- conversación de WhatsApp. Vacío si no hay ninguno.
CREATE FUNCTION private.lr_acrm_tel_de_lead(p_clave text) RETURNS text
LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT coalesce(
  nullif(private.lr_acrm_tel(c.telefono), ''),
  CASE WHEN c.clave LIKE 'wa:%:%' THEN private.lr_acrm_tel(split_part(c.clave, ':', 3)) END,
  '')
 FROM public.lr_acrm_capturas c WHERE c.clave = p_clave;
$fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_tel_de_lead(text) FROM PUBLIC, anon, authenticated;

-- Cuántos de una etiqueta se podrían escribir hoy, para poder decirlo antes de armar nada.
-- DEFINER porque se apoya en lr_acrm_tel_de_lead, que no se le presta a nadie: lo que esto deja
-- ver son dos conteos, no los números.
CREATE FUNCTION private.lr_acrm_etiqueta_alcance(p_etiqueta text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object(
  'etiqueta', p_etiqueta,
  'leads', count(*),
  'con_telefono', count(*) FILTER (WHERE private.lr_acrm_tel_de_lead(le.captura) <> ''))
 FROM public.lr_acrm_lead_etiqueta le WHERE le.etiqueta = p_etiqueta;
$fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_etiqueta_alcance(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_etiqueta_alcance(text) TO authenticated, service_role;

CREATE FUNCTION public.lr_acrm_etiqueta_alcance(p_etiqueta text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_etiqueta_alcance(p_etiqueta);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_etiqueta_alcance(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_etiqueta_alcance(text) TO authenticated, service_role;

-- Una acción más de lr_acrm_tanda. Se añade sin tocar las que ya había: `crear` con una lista
-- pegada sigue funcionando igual, que es como se arma una tanda con frases escritas a mano.
CREATE OR REPLACE FUNCTION private.lr_acrm_tanda(p_accion text, p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_uid uuid := auth.uid();
 v_tanda public.lr_acrm_tandas%rowtype;
 d public.lr_acrm_tanda_destinos%rowtype;
 e public.lr_acrm_etiquetas%rowtype;
 v_id uuid; v_tel text; v_fila jsonb; v_creados int := 0; v_descartados int := 0; v_n int;
 v_lead record; v_plantilla text;
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;

 -- ── Desde una etiqueta ──────────────────────────────────────────────────
 IF p_accion = 'crear_de_etiqueta' THEN
  SELECT * INTO e FROM public.lr_acrm_etiquetas WHERE id = p_datos->>'etiqueta';
  IF e.id IS NULL THEN RAISE EXCEPTION 'Esa etiqueta no existe'; END IF;
  IF e.estado = 'fuera' THEN
   RAISE EXCEPTION 'A «%» no se le escribe: su etiqueta está marcada como fuera de los envíos', e.nombre;
  END IF;
  v_plantilla := btrim(coalesce(nullif(p_datos->>'plantilla',''), e.plantilla, ''));
  IF v_plantilla = '' THEN
   RAISE EXCEPTION 'Esa etiqueta todavía no tiene un mensaje asignado. Elige una plantilla.';
  END IF;

  INSERT INTO public.lr_acrm_tandas(nombre, segmento, plantilla, idioma, tope_intentos, espera_dias, creada_por)
  VALUES (
   left(btrim(coalesce(nullif(p_datos->>'nombre',''), e.nombre)), 120),
   e.id, left(v_plantilla, 120),
   coalesce(nullif(btrim(coalesce(p_datos->>'idioma','')), ''), 'es'),
   coalesce((p_datos->>'tope_intentos')::int, 3),
   coalesce((p_datos->>'espera_dias')::int, 21),
   v_uid)
  RETURNING id INTO v_id;

  FOR v_lead IN
   SELECT le.captura, c.nombre
   FROM public.lr_acrm_lead_etiqueta le
   JOIN public.lr_acrm_capturas c ON c.clave = le.captura
   WHERE le.etiqueta = e.id
   ORDER BY c.ultimo_mensaje_en DESC NULLS LAST
   LIMIT 500
  LOOP
   v_tel := private.lr_acrm_tel_de_lead(v_lead.captura);
   IF v_tel = '' THEN v_descartados := v_descartados + 1; CONTINUE; END IF;
   INSERT INTO public.lr_acrm_tanda_destinos(tanda, telefono, nombre, frase, captura)
   VALUES (v_id, v_tel, left(btrim(coalesce(v_lead.nombre,'')), 300), '', v_lead.captura)
   ON CONFLICT (tanda, telefono) DO NOTHING;
   IF FOUND THEN v_creados := v_creados + 1; ELSE v_descartados := v_descartados + 1; END IF;
  END LOOP;

  IF v_creados = 0 THEN
   DELETE FROM public.lr_acrm_tandas WHERE id = v_id;
   RAISE EXCEPTION 'Nadie de «%» tiene un número al que escribirle', e.nombre;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'creados', v_creados, 'descartados', v_descartados);
 END IF;

 -- ── El mensaje que le toca a una etiqueta ───────────────────────────────
 -- Asignarlo una vez evita elegirlo cada semana, y es lo que cierra el ciclo: etiqueta nueva →
 -- mensaje aprobado → tanda.
 IF p_accion = 'plantilla_de_etiqueta' THEN
  UPDATE public.lr_acrm_etiquetas
  SET plantilla = left(btrim(coalesce(p_datos->>'plantilla','')), 120)
  WHERE id = p_datos->>'etiqueta';
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa etiqueta no existe'; END IF;
  RETURN jsonb_build_object('ok', true);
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
   coalesce((p_datos->>'espera_dias')::int, 21),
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

NOTIFY pgrst, 'reload schema';
COMMIT;
