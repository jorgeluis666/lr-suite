-- Las tandas de WhatsApp: escribirle a un segmento entero con una plantilla, pero no sin que
-- alguien lo haya leído antes.
--
-- Hasta ahora una reactivación se armaba en una hoja de cálculo y salía desde ManyChat. La hoja no
-- impide nada: se aprueba una fila y después se edita el texto, y lo que sale no es lo que alguien
-- leyó. Acá la aprobación deja huella —literalmente, un md5 de lo aprobado— y el envío se niega a
-- correr si el texto cambió desde entonces.
--
-- Lo que se aprueba es la frase variable, no el mensaje entero. El cuerpo fijo de la plantilla ya
-- pasó por Meta y es el mismo para todo el segmento; aprobarlo cuarenta y nueve veces no añade
-- nada. Lo que nadie había revisado nunca es el {{2}}: «Te pasamos el costo de tu tienda online,
-- S/950 + IGV», una cifra que un modelo sacó leyendo un hilo de hace meses. Ahí es donde se le
-- recuerda a alguien un precio que no le dimos.
--
-- Dos mitades con permisos distintos, a propósito:
--   · lr_acrm_tanda(accion, datos) la llama el navegador con la sesión de una persona. Crea la
--     tanda, aprueba, excluye y corrige frases. No envía nada.
--   · lr_acrm_tanda_siguiente / _enviado / _fallo las llama la función agenda-panel con la clave de
--     servicio. Son las únicas que marcan algo como enviado, y no las puede llamar un navegador.
-- Quien aprueba no envía desde la misma puerta por la que aprobó.
--
-- El freno que no se puede apagar: si el contacto escribió después de que se aprobara su mensaje,
-- no sale. Es el peor error posible —contestarle a alguien con una plantilla de reactivación
-- cuando acaba de preguntar algo— y es justo el que una hoja de cálculo no puede ver.
-- Los otros dos (tres intentos, veintiún días) son del armado de la lista, no del envío, así que
-- se guardan en la tanda y se pueden poner en cero: la tanda de aparcados existe precisamente para
-- escribirle a gente que ya lleva tres intentos.

BEGIN;

CREATE TABLE public.lr_acrm_tandas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 nombre text NOT NULL CHECK(length(nombre) BETWEEN 1 AND 120),
 -- La etiqueta del segmento tal como vive en ManyChat («wa_lead_nuevo»). Acá es una anotación, no
 -- una llave: los segmentos no están en esta base.
 segmento text NOT NULL DEFAULT '' CHECK(length(segmento) <= 60),
 plantilla text NOT NULL CHECK(length(plantilla) BETWEEN 1 AND 120),
 idioma text NOT NULL DEFAULT 'es' CHECK(idioma ~ '^[a-zA-Z_]{2,10}$'),
 estado text NOT NULL DEFAULT 'borrador' CHECK(estado IN ('borrador','enviando','cerrada')),
 -- Los dos frenos que sí se pueden apagar. 0 es apagado.
 tope_intentos integer NOT NULL DEFAULT 3 CHECK(tope_intentos BETWEEN 0 AND 20),
 espera_dias integer NOT NULL DEFAULT 21 CHECK(espera_dias BETWEEN 0 AND 365),
 creada_por uuid REFERENCES public.lr_pros_colaboradores(usuario_id),
 creada_en timestamptz NOT NULL DEFAULT now(),
 cerrada_en timestamptz
);

CREATE TABLE public.lr_acrm_tanda_destinos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tanda uuid NOT NULL REFERENCES public.lr_acrm_tandas(id) ON DELETE CASCADE,
 -- Solo dígitos, igual que lr_acrm_capturas.telefono: el mismo número escrito de cuatro maneras
 -- tiene que ser uno.
 telefono text NOT NULL CHECK(telefono ~ '^[0-9]{7,20}$'),
 nombre text NOT NULL DEFAULT '' CHECK(length(nombre) <= 300),
 -- El {{2}}. Vacío cuando la plantilla no lo lleva.
 frase text NOT NULL DEFAULT '' CHECK(length(frase) <= 600),
 -- El lead de este número, si lo hay. Se resuelve al crear la tanda y se crea al enviar: a quien
 -- se excluye no se le abre ficha en el CRM.
 captura text REFERENCES public.lr_acrm_capturas(clave) ON DELETE SET NULL,
 estado text NOT NULL DEFAULT 'pendiente'
  CHECK(estado IN ('pendiente','aprobado','excluido','frenado','enviado','fallo')),
 -- md5 de lo que se aprobó. Si hoy no coincide con lo que dice la fila, nadie aprobó esto.
 huella text NOT NULL DEFAULT '' CHECK(length(huella) <= 40),
 aprobado_por uuid REFERENCES public.lr_pros_colaboradores(usuario_id),
 aprobado_en timestamptz,
 motivo text NOT NULL DEFAULT '' CHECK(length(motivo) <= 300),
 enviado_en timestamptz,
 wa_message_id text CHECK(wa_message_id IS NULL OR length(wa_message_id) <= 200),
 UNIQUE(tanda, telefono)
);

CREATE INDEX lr_acrm_tanda_destinos_cola ON public.lr_acrm_tanda_destinos(tanda, estado);

-- Se leen con la sesión de cualquier colaborador activo; se escriben solo por las funciones de
-- abajo, que es lo que hace que la huella signifique algo.
ALTER TABLE public.lr_acrm_tandas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lr_acrm_tanda_destinos ENABLE ROW LEVEL SECURITY;
CREATE POLICY lr_acrm_tandas_leer ON public.lr_acrm_tandas FOR SELECT TO authenticated
 USING (public.lr_pros_usuario_habilitado());
CREATE POLICY lr_acrm_tanda_destinos_leer ON public.lr_acrm_tanda_destinos FOR SELECT TO authenticated
 USING (public.lr_pros_usuario_habilitado());
GRANT SELECT ON public.lr_acrm_tandas TO authenticated;
GRANT SELECT ON public.lr_acrm_tanda_destinos TO authenticated;

-- El número, como lo guarda el resto del ACRM: solo dígitos, con el 51 delante si es un celular
-- peruano de nueve. Vacío si lo que llegó no deja un número usable.
CREATE FUNCTION private.lr_acrm_tel(p_texto text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT CASE
  WHEN t ~ '^9[0-9]{8}$' THEN '51' || t
  WHEN t ~ '^[0-9]{7,20}$' THEN t
  ELSE ''
 END FROM (SELECT regexp_replace(coalesce(p_texto,''), '[^0-9]', '', 'g') AS t) s;
$fn$;

-- Lo aprobado: la plantilla con la que sale, el nombre que entra en {{1}} y la frase de {{2}}.
-- Cambiar cualquiera de los tres invalida la aprobación, que es el punto.
CREATE FUNCTION private.lr_acrm_tanda_huella(p_plantilla text, p_nombre text, p_frase text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT md5(coalesce(p_plantilla,'') || E'\u001f' || coalesce(p_nombre,'') || E'\u001f' || coalesce(p_frase,''));
$fn$;

-- El lead de un número, si ya está en el CRM. Puede estar por su teléfono (cualquier canal) o por
-- la clave con la que entró su conversación de WhatsApp.
CREATE FUNCTION private.lr_acrm_tanda_captura(p_tel text) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT clave FROM public.lr_acrm_capturas
 WHERE p_tel <> '' AND (telefono = p_tel OR clave = 'wa:0:' || p_tel OR clave LIKE 'wa:%:' || p_tel)
 ORDER BY (telefono = p_tel) DESC, capturado_en ASC
 LIMIT 1;
$fn$;

-- Ayudantes de las funciones de abajo; nadie las llama desde fuera.
REVOKE ALL ON FUNCTION private.lr_acrm_tel(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.lr_acrm_tanda_huella(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.lr_acrm_tanda_captura(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.lr_acrm_tanda(p_accion text, p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_uid uuid := auth.uid();
 v_tanda public.lr_acrm_tandas%rowtype;
 d public.lr_acrm_tanda_destinos%rowtype;
 v_id uuid; v_tel text; v_fila jsonb; v_creados int := 0; v_descartados int := 0; v_n int;
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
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
   -- Sin número no hay a quién escribirle; repetido dentro de la misma tanda es el mismo contacto
   -- pegado dos veces, y mandarle dos plantillas seguidas es lo que no queremos.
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
   -- Meta no acepta una variable vacía: «Hola {{1}},» sin nombre no es «Hola,», es un envío
   -- rechazado. Un contacto que en WhatsApp se llama «👽» necesita que alguien le escriba un
   -- nombre acá o se queda fuera de la tanda y se le escribe a mano.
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
   -- Corregir el texto deshace la aprobación. Es el seguro que una hoja de cálculo no tiene:
   -- aprobar y después editar deja de ser una forma de mandar algo que nadie leyó.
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
  -- Los que no tienen nombre se quedan pendientes: aprobar en bloque no puede colar un envío que
  -- Meta va a rechazar.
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
REVOKE ALL ON FUNCTION private.lr_acrm_tanda(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_tanda(text, jsonb) TO authenticated;

CREATE FUNCTION public.lr_acrm_tanda(p_accion text, p_datos jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_tanda(p_accion, p_datos);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_tanda(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_tanda(text, jsonb) TO authenticated;

-- ── El lado del envío: solo la clave de servicio ──────────────────────────
-- Un intento es un día con al menos un mensaje saliente posterior al último mensaje real del
-- contacto: tres mensajes el mismo día son un intento, no tres. Es la regla que salió de leer 518
-- conversaciones y acá está escrita donde se cumple, no en un documento.
CREATE FUNCTION private.lr_acrm_tanda_intentos(p_captura text) RETURNS integer
LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT count(DISTINCT ((m.enviado_en AT TIME ZONE 'America/Lima')::date))::int
 FROM public.lr_acrm_mensajes m
 WHERE m.captura = p_captura AND m.direccion = 'enviado'
   AND m.enviado_en > coalesce(
    (SELECT max(e.enviado_en) FROM public.lr_acrm_mensajes e
     WHERE e.captura = p_captura AND e.direccion = 'recibido'),
    '-infinity'::timestamptz);
$fn$;

-- El siguiente al que le toca. Va descartando por el camino: lo que un freno para queda marcado
-- «frenado» con su motivo, y se sigue con el de después. Devuelve null cuando no queda nadie.
CREATE FUNCTION private.lr_acrm_tanda_siguiente(p_tanda uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 t public.lr_acrm_tandas%rowtype;
 d public.lr_acrm_tanda_destinos%rowtype;
 v_motivo text; v_ultimo timestamptz;
BEGIN
 SELECT * INTO t FROM public.lr_acrm_tandas WHERE id = p_tanda;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Esa tanda no existe'; END IF;

 LOOP
  SELECT * INTO d FROM public.lr_acrm_tanda_destinos
  WHERE tanda = p_tanda AND estado = 'aprobado'
  ORDER BY aprobado_en, id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF d.id IS NULL THEN RETURN NULL; END IF;

  v_motivo := '';
  -- Lo aprobado y lo que dice la fila tienen que ser lo mismo. Si no, alguien cambió el texto
  -- después de que lo leyeran.
  IF d.huella <> private.lr_acrm_tanda_huella(t.plantilla, d.nombre, d.frase) THEN
   v_motivo := 'el texto cambió después de aprobarse';
  ELSIF d.captura IS NOT NULL THEN
   -- El freno que no se apaga.
   IF EXISTS (SELECT 1 FROM public.lr_acrm_mensajes
              WHERE captura = d.captura AND direccion = 'recibido' AND enviado_en > coalesce(d.aprobado_en, t.creada_en)) THEN
    v_motivo := 'escribió después de aprobarse: lo atiende una persona';
   ELSIF t.tope_intentos > 0 AND private.lr_acrm_tanda_intentos(d.captura) >= t.tope_intentos THEN
    v_motivo := 'ya lleva ' || t.tope_intentos || ' intentos sin responder';
   ELSIF t.espera_dias > 0 THEN
    SELECT max(enviado_en) INTO v_ultimo FROM public.lr_acrm_mensajes
    WHERE captura = d.captura AND direccion = 'enviado';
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
REVOKE ALL ON FUNCTION private.lr_acrm_tanda_siguiente(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.lr_acrm_tanda_siguiente(uuid) TO service_role;

CREATE FUNCTION public.lr_acrm_tanda_siguiente(p_tanda uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_tanda_siguiente(p_tanda);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_tanda_siguiente(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_tanda_siguiente(uuid) TO service_role;

-- Salió. El texto que se guarda es el que recibió el contacto, con las variables ya puestas: quien
-- abra la conversación mañana tiene que leer lo que se envió. Si el número no tenía lead, ahora lo
-- tiene: a quien la casa le escribe es un lead, y así la Historia de Mensajes lo cuenta.
CREATE FUNCTION private.lr_acrm_tanda_enviado(p_destino uuid, p_texto text, p_wa text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE d public.lr_acrm_tanda_destinos%rowtype; v_cap text;
BEGIN
 SELECT * INTO d FROM public.lr_acrm_tanda_destinos WHERE id = p_destino FOR UPDATE;
 IF d.id IS NULL THEN RAISE EXCEPTION 'Ese destino no existe'; END IF;
 IF d.estado = 'enviado' THEN RETURN jsonb_build_object('ok', true, 'repetido', true); END IF;

 v_cap := coalesce(d.captura, private.lr_acrm_tanda_captura(d.telefono));
 IF v_cap IS NULL THEN
  v_cap := 'wa:0:' || d.telefono;
  INSERT INTO public.lr_acrm_capturas(clave, canal, nombre, capturado_en, consulta, telefono)
  VALUES (v_cap, 'meta_whatsapp', coalesce(nullif(d.nombre,''), d.telefono), now(), '', d.telefono)
  ON CONFLICT (clave) DO NOTHING;
 END IF;

 INSERT INTO public.lr_acrm_mensajes(captura, direccion, texto, enviado_en, autor, origen)
 VALUES (v_cap, 'enviado', left(coalesce(nullif(p_texto,''), '(plantilla sin texto)'), 4000), now(), d.aprobado_por, 'manual');

 UPDATE public.lr_acrm_tanda_destinos
 SET estado = 'enviado', enviado_en = now(), captura = v_cap,
     wa_message_id = left(coalesce(p_wa,''), 200), motivo = ''
 WHERE id = d.id;
 RETURN jsonb_build_object('ok', true, 'captura', v_cap);
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_tanda_enviado(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.lr_acrm_tanda_enviado(uuid, text, text) TO service_role;

CREATE FUNCTION public.lr_acrm_tanda_enviado(p_destino uuid, p_texto text, p_wa text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_tanda_enviado(p_destino, p_texto, p_wa);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_tanda_enviado(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_tanda_enviado(uuid, text, text) TO service_role;

-- No salió. Queda con su motivo a la vista y fuera de la cola: reintentar a ciegas es la forma de
-- mandar dos veces lo mismo.
CREATE FUNCTION private.lr_acrm_tanda_fallo(p_destino uuid, p_motivo text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 UPDATE public.lr_acrm_tanda_destinos
 SET estado = 'fallo', motivo = left(coalesce(p_motivo,'Error al enviar'), 300)
 WHERE id = p_destino AND estado <> 'enviado';
 RETURN jsonb_build_object('ok', FOUND);
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_tanda_fallo(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.lr_acrm_tanda_fallo(uuid, text) TO service_role;

CREATE FUNCTION public.lr_acrm_tanda_fallo(p_destino uuid, p_motivo text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_tanda_fallo(p_destino, p_motivo);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_tanda_fallo(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_tanda_fallo(uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
