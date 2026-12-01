-- Afinación de criterio: enseñarle al asistente cómo se contesta, con ejemplos reales.
--
-- Hasta ahora el asistente se corregía de dos maneras: cambiando el conocimiento (lo que puede
-- decir) o cambiando el tono y los «nunca» de los estándares (cómo lo dice). Las dos describen la
-- respuesta con palabras. Lo que faltaba es enseñarla: un ejemplo del que se aprende más que de
-- tres párrafos de instrucciones, porque el modelo ve la forma en vez de leer su descripción.
--
-- Cada fila es una corrección que ya ocurrió: lo que preguntó el cliente, lo que el asistente
-- contestó, lo que había que contestar y —lo que de verdad enseña— la regla que explica la
-- diferencia. El criterio se guarda aparte a propósito: sin él, el modelo copia el ejemplo
-- palabra por palabra en casos parecidos pero distintos.
--
-- La respuesta cruda puede quedar vacía: a veces no hubo error, solo se quiere fijar una forma
-- de responder que todavía no se dio.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lr_suite_agenda_criterio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pregunta text NOT NULL,
  respuesta_cruda text NOT NULL DEFAULT '',
  respuesta_pulida text NOT NULL,
  criterio text NOT NULL DEFAULT '',
  orden integer NOT NULL DEFAULT 100,
  activo boolean NOT NULL DEFAULT true,
  creado_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lr_suite_agenda_criterio_orden_idx
  ON public.lr_suite_agenda_criterio(activo, orden);

COMMENT ON TABLE public.lr_suite_agenda_criterio IS
  'Ejemplos de respuesta que el asistente recibe en cada conversación: pregunta, respuesta pulida y el criterio que la explica.';
COMMENT ON COLUMN public.lr_suite_agenda_criterio.respuesta_cruda IS
  'Lo que contestó el asistente antes de la corrección. Solo para el panel: no entra al prompt, para no enseñarle lo que no debe decir.';
COMMENT ON COLUMN public.lr_suite_agenda_criterio.criterio IS
  'La regla que explica la diferencia. Sin esto el modelo copia el ejemplo en casos que se parecen pero no son.';

-- Las mismas cuatro políticas del resto de la Agenda: solo las dos cuentas de la Suite, con
-- sesión. La service_role de la Edge Function salta RLS por diseño y es la que lee los ejemplos.
DO $politicas$
BEGIN
  IF to_regprocedure('public.is_lr_suite_pending_user()') IS NULL THEN
    RAISE EXCEPTION 'Falta public.is_lr_suite_pending_user()';
  END IF;

  ALTER TABLE public.lr_suite_agenda_criterio ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.lr_suite_agenda_criterio FROM anon;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.lr_suite_agenda_criterio TO authenticated;

  DROP POLICY IF EXISTS "agenda lee" ON public.lr_suite_agenda_criterio;
  DROP POLICY IF EXISTS "agenda inserta" ON public.lr_suite_agenda_criterio;
  DROP POLICY IF EXISTS "agenda actualiza" ON public.lr_suite_agenda_criterio;
  DROP POLICY IF EXISTS "agenda borra" ON public.lr_suite_agenda_criterio;

  CREATE POLICY "agenda lee" ON public.lr_suite_agenda_criterio
    FOR SELECT TO authenticated USING (public.is_lr_suite_pending_user());
  CREATE POLICY "agenda inserta" ON public.lr_suite_agenda_criterio
    FOR INSERT TO authenticated WITH CHECK (public.is_lr_suite_pending_user());
  CREATE POLICY "agenda actualiza" ON public.lr_suite_agenda_criterio
    FOR UPDATE TO authenticated USING (public.is_lr_suite_pending_user())
    WITH CHECK (public.is_lr_suite_pending_user());
  CREATE POLICY "agenda borra" ON public.lr_suite_agenda_criterio
    FOR DELETE TO authenticated USING (public.is_lr_suite_pending_user());
END $politicas$;

COMMIT;

NOTIFY pgrst, 'reload schema';
