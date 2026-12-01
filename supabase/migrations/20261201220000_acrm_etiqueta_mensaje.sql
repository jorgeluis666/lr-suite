-- El mensaje de cada etiqueta, con su aprobación.
--
-- La aprobación por contacto ya existía: una fila por persona, con el texto que le llegaría. Pero
-- eso es el último paso. Antes hay otro, y es el que se pedía: decidir **qué mensaje le toca a
-- cada etiqueta** y dejarlo aprobado. Una etiqueta es un grupo de gente en la misma situación, y
-- el mensaje que le corresponde se decide una vez, no cada semana ni lead a lead.
--
-- La aprobación va atada a la plantilla aprobada, no a la etiqueta: si alguien cambia el mensaje
-- después, la etiqueta vuelve a «sin aprobar» sola. Es la misma idea de la huella de las tandas,
-- y por el mismo motivo: aprobar y después cambiar el texto no puede ser una forma de colar algo
-- que nadie leyó.
--
-- Y de ahí sale el enganche que faltaba: una tanda solo se arma desde una etiqueta **con su
-- mensaje aprobado**. El orden queda escrito en la base y no en la costumbre de quien la use:
-- etiqueta → mensaje → aprobación → tanda → aprobación por contacto → envío.

BEGIN;

ALTER TABLE public.lr_acrm_etiquetas
 ADD COLUMN plantilla_aprobada text NOT NULL DEFAULT '' CHECK (length(plantilla_aprobada) <= 120),
 ADD COLUMN aprobada_por uuid REFERENCES public.lr_pros_colaboradores(usuario_id),
 ADD COLUMN aprobada_en timestamptz,
 -- Lo que alguien quiere cambiar del mensaje antes de aprobarlo. Es la columna «Cambio
 -- propuesto» de la hoja, que hasta ahora vivía en una hoja de cálculo.
 ADD COLUMN nota text NOT NULL DEFAULT '' CHECK (length(nota) <= 600);

-- Una etiqueta está lista para enviar cuando tiene plantilla y la aprobada es esa misma.
CREATE FUNCTION private.lr_acrm_etiqueta_lista(p_etiqueta text) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT coalesce(e.plantilla <> '' AND e.plantilla = e.plantilla_aprobada AND e.aprobada_en IS NOT NULL, false)
 FROM public.lr_acrm_etiquetas e WHERE e.id = p_etiqueta;
$fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_etiqueta_lista(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_etiqueta_lista(text) TO authenticated, service_role;

CREATE FUNCTION private.lr_acrm_etiqueta_mensaje(p_accion text, p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_uid uuid := auth.uid(); e public.lr_acrm_etiquetas%rowtype;
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;
 SELECT * INTO e FROM public.lr_acrm_etiquetas WHERE id = p_datos->>'etiqueta' FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Esa etiqueta no existe'; END IF;

 IF p_accion = 'proponer' THEN
  -- Cambiar el mensaje deshace la aprobación: lo aprobado era el otro.
  UPDATE public.lr_acrm_etiquetas SET
   plantilla = left(btrim(coalesce(p_datos->>'plantilla','')), 120),
   plantilla_aprobada = '', aprobada_por = NULL, aprobada_en = NULL
  WHERE id = e.id;
  RETURN jsonb_build_object('ok', true, 'aprobada', false);
 END IF;

 IF p_accion = 'aprobar' THEN
  IF e.estado = 'fuera' THEN
   RAISE EXCEPTION 'A «%» no se le escribe: su etiqueta está fuera de los envíos', e.nombre;
  END IF;
  IF btrim(e.plantilla) = '' THEN
   RAISE EXCEPTION 'Elige primero qué mensaje le toca a «%»', e.nombre;
  END IF;
  UPDATE public.lr_acrm_etiquetas SET
   plantilla_aprobada = e.plantilla, aprobada_por = v_uid, aprobada_en = now()
  WHERE id = e.id;
  RETURN jsonb_build_object('ok', true, 'aprobada', true);
 END IF;

 IF p_accion = 'nota' THEN
  UPDATE public.lr_acrm_etiquetas SET nota = left(btrim(coalesce(p_datos->>'nota','')), 600) WHERE id = e.id;
  RETURN jsonb_build_object('ok', true);
 END IF;

 RAISE EXCEPTION 'Acción inválida';
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_etiqueta_mensaje(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_etiqueta_mensaje(text, jsonb) TO authenticated;

CREATE FUNCTION public.lr_acrm_etiqueta_mensaje(p_accion text, p_datos jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_etiqueta_mensaje(p_accion, p_datos);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_etiqueta_mensaje(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_etiqueta_mensaje(text, jsonb) TO authenticated;

-- Y el enganche: sin mensaje aprobado no hay tanda. Se reemplaza solo esa comprobación dentro de
-- la acción que ya existía.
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

 -- Se queda como atajo de lo que ahora vive en lr_acrm_etiqueta_mensaje: elegir el mensaje de
 -- una etiqueta es proponerlo, y proponer deshace la aprobación anterior.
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
