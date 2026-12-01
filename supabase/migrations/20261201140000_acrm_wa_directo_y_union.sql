-- Las dos puertas de la landing llegan al mismo sitio.
--
-- En limaretail.com/agentes-ia-whatsapp hay dos formas de empezar una conversación: la caja del
-- demo y el botón flotante de WhatsApp. Las dos tenían que acabar en el CRM, y no era así:
--
--   · Quien escribe por WhatsApp sin venir de un anuncio no tenía lead. El webhook guardaba la
--     conversación en la Agenda y, al anotarla en el CRM, lr_acrm_bot_respondio contestaba
--     «sin_captura» y no pasaba nada. Solo los de pauta entraban, porque a esos los da de alta
--     acrm-meta. De las tres conversaciones que había el 1-12-2026, dos no tenían lead.
--   · Y quien deja sus datos en el demo entraba con la clave web:<sesión>, de manera que la misma
--     persona que prueba el demo y luego escribe por WhatsApp salía dos veces en la tabla.
--
-- Aquí van las dos piezas que faltaban: dar de alta al que escribe directo, y unir por teléfono
-- el lead del demo con el de WhatsApp cuando son la misma persona.

BEGIN;

-- ── 1. Quien escribe por WhatsApp es un lead, venga o no de un anuncio ─────
-- No pisa nada: si la captura ya existe —porque vino de pauta y la creó acrm-meta— se deja como
-- está, con su anuncio y su atribución. Solo rellena el nombre si estaba vacío.
--
-- Canal «directo», que es el que significa «llegó por su cuenta» y el que ya usa el demo. No se
-- inventa uno nuevo: el marcador y los conteos tienen la lista de canales escrita.
CREATE OR REPLACE FUNCTION public.lr_acrm_wa_captura(
  p_clave text,
  p_telefono text,
  p_nombre text DEFAULT '',
  p_consulta text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_tel text := regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g');
  v_nombre text := left(btrim(coalesce(p_nombre, '')), 120);
  v_nueva boolean := false;
BEGIN
  IF coalesce(btrim(p_clave), '') = '' OR v_tel = '' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'faltan la clave o el teléfono');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.lr_acrm_capturas WHERE clave = p_clave) THEN
    INSERT INTO public.lr_acrm_capturas (clave, canal, nombre, capturado_en, consulta, telefono)
    VALUES (
      p_clave,
      'directo',
      coalesce(nullif(v_nombre, ''), '+' || v_tel),
      now(),
      left(btrim(coalesce(p_consulta, '')), 2000),
      v_tel
    );
    v_nueva := true;
  ELSE
    -- Las capturas que crea acrm-meta llevan el número solo dentro de la clave y dejan la columna
    -- vacía. Rellenarla es lo que permite cruzarlas por teléfono con el lead del demo.
    UPDATE public.lr_acrm_capturas
    SET telefono = v_tel
    WHERE clave = p_clave AND coalesce(telefono, '') = '';

    -- El nombre del perfil de WhatsApp llega con el primer mensaje: si la captura entró sin
    -- nombre —o con el número por rótulo— se completa, pero nunca se reemplaza uno escrito.
    UPDATE public.lr_acrm_capturas
    SET nombre = v_nombre
    WHERE clave = p_clave
      AND v_nombre <> ''
      AND (coalesce(nombre, '') = '' OR nombre = '+' || v_tel);
  END IF;

  RETURN jsonb_build_object('ok', true, 'clave', p_clave, 'nueva', v_nueva);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_acrm_wa_captura(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_wa_captura(text, text, text, text) TO service_role;

-- ── 2. El lead del demo y el de WhatsApp son la misma persona ─────────────
-- Si hay una captura del demo (web:…) y otra con el mismo teléfono que no es del demo, se queda
-- la que no es del demo y absorbe lo suyo. Gana esa y no la del demo por dos razones: su clave se
-- reconstruye a partir del número, así que los mensajes que lleguen después caen solos en ella, y
-- es la que lleva la atribución del anuncio cuando vino de pauta.
--
-- Solo se tocan pares donde una de las dos es del demo. Unir por teléfono dos leads de pauta, o
-- uno de pauta con uno de LinkedIn, es otra decisión y no se toma aquí.
CREATE OR REPLACE FUNCTION public.lr_acrm_unir_demo(p_telefono text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_tel text := regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g');
  v_web text;
  v_queda text;
BEGIN
  IF v_tel = '' THEN RETURN jsonb_build_object('ok', true, 'unidos', 0); END IF;

  SELECT clave INTO v_web FROM public.lr_acrm_capturas
   WHERE clave LIKE 'web:%' AND regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g') = v_tel
   ORDER BY capturado_en LIMIT 1;
  IF v_web IS NULL THEN RETURN jsonb_build_object('ok', true, 'unidos', 0); END IF;

  -- El número puede estar en la columna o solo dentro de la clave: las capturas que crea
  -- acrm-meta se llaman wa:<número del negocio>:<cliente> y dejan la columna vacía. Mirar solo la
  -- columna era no encontrar nunca al de WhatsApp, que es justo con quien hay que unir.
  SELECT clave INTO v_queda FROM public.lr_acrm_capturas
   WHERE clave NOT LIKE 'web:%'
     AND (regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g') = v_tel
          OR (clave LIKE 'wa:%' AND split_part(clave, ':', 3) = v_tel))
   ORDER BY (clave LIKE 'wa:%') DESC, capturado_en LIMIT 1;
  IF v_queda IS NULL THEN RETURN jsonb_build_object('ok', true, 'unidos', 0); END IF;

  -- La conversación del demo pasa al hilo del que queda. Los mensajes guardan su hora original,
  -- así que al mezclarse quedan en orden: primero lo que habló con el demo, luego WhatsApp.
  UPDATE public.lr_acrm_mensajes SET captura = v_queda WHERE captura = v_web;
  UPDATE public.lr_acrm_acciones SET captura = v_queda WHERE captura = v_web;

  -- Lo que el que queda no sabía y el del demo sí. Nunca al revés: si los dos traen un dato, el
  -- del que queda manda, que es el que lleva la atribución.
  UPDATE public.lr_acrm_capturas d
  SET nombre = CASE WHEN coalesce(d.nombre, '') IN ('', '+' || v_tel) AND coalesce(w.nombre, '') <> ''
                    THEN w.nombre ELSE d.nombre END,
      empresa = CASE WHEN coalesce(d.empresa, '') = '' THEN w.empresa ELSE d.empresa END,
      email   = CASE WHEN coalesce(d.email, '') = '' THEN w.email ELSE d.email END,
      consulta = CASE WHEN coalesce(d.consulta, '') = '' THEN w.consulta ELSE d.consulta END,
      -- El teléfono también: las capturas de acrm-meta lo llevan solo en la clave, y dejarlo
      -- escrito es lo que hace que el siguiente cruce no tenga que destripar la clave.
      telefono = CASE WHEN coalesce(d.telefono, '') = '' THEN v_tel ELSE d.telefono END,
      capturado_en = least(d.capturado_en, w.capturado_en)
  FROM public.lr_acrm_capturas w
  WHERE d.clave = v_queda AND w.clave = v_web;

  -- El embudo: el del demo se va, pero si había llegado más lejos se queda su etapa. Las fechas
  -- de hito se rellenan solo donde faltaban.
  UPDATE public.lr_acrm_embudo e
  SET contactado_en = coalesce(e.contactado_en, v.contactado_en),
      respondio_en  = coalesce(e.respondio_en, v.respondio_en),
      cotizado_en   = coalesce(e.cotizado_en, v.cotizado_en)
  FROM public.lr_acrm_embudo v
  WHERE e.captura = v_queda AND v.captura = v_web;
  DELETE FROM public.lr_acrm_embudo WHERE captura = v_web;

  -- La sesión del demo apunta ahora al lead bueno, para que no quede señalando a un fantasma.
  UPDATE public.lr_demo_sesiones SET captura = v_queda WHERE captura = v_web;
  DELETE FROM public.lr_acrm_capturas WHERE clave = v_web;

  RETURN jsonb_build_object('ok', true, 'unidos', 1, 'queda', v_queda, 'absorbido', v_web);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_acrm_unir_demo(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_unir_demo(text) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
