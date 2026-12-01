-- La cola de la Afinación de criterio: lo que el asistente contestó de verdad, para aprobarlo o
-- corregirlo.
--
-- La sección nació con un formulario en blanco: para cargar un ejemplo había que abrir el
-- Registro, buscar una respuesta torcida, copiarla, volver y pegarla. Eso no lo hace nadie dos
-- veces, y por eso la lista llevaba un día vacía mientras en las conversaciones reales pasaban
-- cosas que corregir —«conocer tu sello» en vez de «tu marca», por ejemplo—.
--
-- Ahora la pantalla trae los pares de verdad: lo que preguntó el cliente y lo que se le
-- respondió. Se aprueba, se corrige —y la corrección se guarda como ejemplo con su regla— o se
-- descarta. Lo revisado no vuelve a salir.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lr_suite_agenda_criterio_revisado (
  mensaje bigint PRIMARY KEY
    REFERENCES public.lr_suite_agenda_mensajes(id) ON DELETE CASCADE,
  veredicto text NOT NULL CHECK (veredicto IN ('aprobado', 'corregido', 'descartado')),
  -- El ejemplo que salió de corregirlo, si lo hubo.
  criterio uuid REFERENCES public.lr_suite_agenda_criterio(id) ON DELETE SET NULL,
  quien text,
  revisado_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.lr_suite_agenda_criterio_revisado IS
  'Qué respuestas del asistente ya miró una persona, para no volver a ofrecerlas en la cola.';

DO $politicas$
BEGIN
  ALTER TABLE public.lr_suite_agenda_criterio_revisado ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.lr_suite_agenda_criterio_revisado FROM anon;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.lr_suite_agenda_criterio_revisado TO authenticated;
  DROP POLICY IF EXISTS "agenda lee" ON public.lr_suite_agenda_criterio_revisado;
  DROP POLICY IF EXISTS "agenda escribe" ON public.lr_suite_agenda_criterio_revisado;
  CREATE POLICY "agenda lee" ON public.lr_suite_agenda_criterio_revisado
    FOR SELECT TO authenticated USING (public.is_lr_suite_pending_user());
  CREATE POLICY "agenda escribe" ON public.lr_suite_agenda_criterio_revisado
    FOR ALL TO authenticated USING (public.is_lr_suite_pending_user())
    WITH CHECK (public.is_lr_suite_pending_user());
END $politicas$;

-- Lo que falta por mirar: cada respuesta del asistente con la pregunta que la provocó.
--
-- El orden no es solo por fecha. Primero lo que el filtro tuvo que corregir o frenar, que es
-- donde casi siempre está lo que hay que arreglar; después lo más reciente. Así la primera
-- pantalla es la que más enseña y no hay que bajar buscando.
CREATE OR REPLACE FUNCTION public.lr_suite_agenda_criterio_cola(p_tope integer DEFAULT 15)
RETURNS TABLE (
  mensaje bigint,
  wa_id text,
  nombre text,
  cuando timestamptz,
  pregunta text,
  respuesta text,
  veredicto text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $fn$
  WITH pares AS (
    SELECT
      m.id,
      m.wa_id,
      m.creado_at,
      m.texto AS respuesta,
      -- La última cosa que escribió el cliente antes de esta respuesta. Sin esto el ejemplo no
      -- se entiende: una respuesta suelta no dice a qué contestaba.
      (SELECT c.texto FROM public.lr_suite_agenda_mensajes c
        WHERE c.wa_id = m.wa_id AND c.rol = 'cliente' AND c.creado_at < m.creado_at
        ORDER BY c.creado_at DESC LIMIT 1) AS pregunta
    FROM public.lr_suite_agenda_mensajes m
    WHERE m.rol = 'asistente'
      AND btrim(coalesce(m.texto, '')) <> ''
      AND NOT EXISTS (
        SELECT 1 FROM public.lr_suite_agenda_criterio_revisado v WHERE v.mensaje = m.id
      )
  )
  SELECT
    p.id AS mensaje,
    p.wa_id,
    coalesce(nullif(co.nombre, ''), '+' || p.wa_id) AS nombre,
    p.creado_at AS cuando,
    p.pregunta,
    p.respuesta,
    -- Qué dijo el filtro de esa respuesta, si se le puede atar. Se busca la revisión del mismo
    -- número cuyo texto enviado coincide: es lo que hay, y basta para ordenar la cola.
    coalesce((
      SELECT r.veredicto FROM public.lr_suite_agenda_revisiones r
      WHERE r.wa_id = p.wa_id AND r.enviado = p.respuesta
      ORDER BY r.creado_at DESC LIMIT 1
    ), 'aprobado') AS veredicto
  FROM pares p
  LEFT JOIN public.lr_suite_agenda_conversaciones co ON co.wa_id = p.wa_id
  WHERE p.pregunta IS NOT NULL
  ORDER BY
    (coalesce((
      SELECT r.veredicto FROM public.lr_suite_agenda_revisiones r
      WHERE r.wa_id = p.wa_id AND r.enviado = p.respuesta
      ORDER BY r.creado_at DESC LIMIT 1
    ), 'aprobado') = 'aprobado'),
    p.creado_at DESC
  LIMIT greatest(coalesce(p_tope, 15), 1)
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_criterio_cola(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_criterio_cola(integer) TO authenticated;

-- Aprobar, corregir o descartar, en una sola llamada. Corregir crea el ejemplo y lo deja atado a
-- la respuesta de la que salió, para poder volver y ver de dónde vino cada regla.
CREATE OR REPLACE FUNCTION public.lr_suite_agenda_criterio_revisar(
  p_mensaje bigint,
  p_veredicto text,
  p_pulida text DEFAULT NULL,
  p_criterio text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_quien text;
  v_pregunta text;
  v_respuesta text;
  v_wa text;
  v_cuando timestamptz;
  v_id uuid;
BEGIN
  IF NOT public.is_lr_suite_pending_user() THEN
    RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE = '42501';
  END IF;
  IF p_veredicto NOT IN ('aprobado', 'corregido', 'descartado') THEN
    RAISE EXCEPTION 'Veredicto desconocido: %', p_veredicto;
  END IF;

  SELECT u.email INTO v_quien FROM auth.users u WHERE u.id = auth.uid();

  SELECT m.texto, m.wa_id, m.creado_at INTO v_respuesta, v_wa, v_cuando
  FROM public.lr_suite_agenda_mensajes m WHERE m.id = p_mensaje AND m.rol = 'asistente';
  IF v_respuesta IS NULL THEN
    RAISE EXCEPTION 'Esa respuesta ya no está';
  END IF;

  SELECT c.texto INTO v_pregunta FROM public.lr_suite_agenda_mensajes c
   WHERE c.wa_id = v_wa AND c.rol = 'cliente' AND c.creado_at < v_cuando
   ORDER BY c.creado_at DESC LIMIT 1;

  IF p_veredicto = 'corregido' THEN
    IF coalesce(btrim(p_pulida), '') = '' THEN
      RAISE EXCEPTION 'Falta la respuesta corregida';
    END IF;
    INSERT INTO public.lr_suite_agenda_criterio
      (pregunta, respuesta_cruda, respuesta_pulida, criterio, orden, activo)
    VALUES (
      left(coalesce(v_pregunta, '(sin pregunta)'), 2000),
      left(v_respuesta, 4000),
      left(btrim(p_pulida), 4000),
      left(btrim(coalesce(p_criterio, '')), 2000),
      100,
      true
    )
    RETURNING id INTO v_id;
  END IF;

  INSERT INTO public.lr_suite_agenda_criterio_revisado (mensaje, veredicto, criterio, quien)
  VALUES (p_mensaje, p_veredicto, v_id, v_quien)
  ON CONFLICT (mensaje) DO UPDATE
    SET veredicto = EXCLUDED.veredicto,
        criterio = EXCLUDED.criterio,
        quien = EXCLUDED.quien,
        revisado_at = now();

  RETURN jsonb_build_object('ok', true, 'veredicto', p_veredicto, 'criterio', v_id);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_criterio_revisar(bigint, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_criterio_revisar(bigint, text, text, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
