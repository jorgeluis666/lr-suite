-- Pases de un solo uso para llamar a agenda-seguimiento sin guardar la llave maestra en GitHub.
--
-- La función exigía la service_role key en la cabecera, y eso dejaba el recordatorio de 24 horas
-- parado esperando a que alguien copiara esa clave del panel de Supabase al repositorio. Dos
-- problemas: el proyecto ya usa el sistema nuevo de claves, donde la antigua ni se muestra sin ser
-- Owner, y una llave que lo puede todo guardada en un segundo sitio es una llave más que vigilar.
--
-- En su lugar: quien quiera llamar a la función pide antes un pase a la base. Pedirlo exige el
-- token de base de datos del repositorio (SUPABASE_DB_TOKEN), que ya existía para aplicar
-- migraciones; el pase caduca en diez minutos y muere al usarse. Quien solo conozca la URL de la
-- función no puede conseguir uno.
--
-- El portero de Supabase sigue pidiendo una clave en la cabecera Authorization: ahí va la clave
-- publicable, que es pública por diseño y vive en lr-suite-config.js. El permiso de verdad es el
-- pase.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lr_suite_agenda_pases (
  pase text PRIMARY KEY,
  creado_at timestamptz NOT NULL DEFAULT now(),
  usado_at timestamptz
);

COMMENT ON TABLE public.lr_suite_agenda_pases IS
  'Permisos de un solo uso para llamar a las funciones de la Agenda de servidor a servidor.';

DO $politicas$
BEGIN
  ALTER TABLE public.lr_suite_agenda_pases ENABLE ROW LEVEL SECURITY;
  -- Sin políticas y sin permisos: nadie con sesión de la Suite ve ni crea pases. Solo la base y
  -- quien llegue con el token de base de datos.
  REVOKE ALL ON public.lr_suite_agenda_pases FROM anon, authenticated;
END $politicas$;

-- Pedir un pase. La llama el workflow a través de la API de gestión, que corre como dueño de la
-- base; no se concede a nadie más. De paso recoge los viejos, para que la tabla no crezca.
CREATE OR REPLACE FUNCTION public.lr_suite_agenda_pase_nuevo()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_pase text;
BEGIN
  DELETE FROM public.lr_suite_agenda_pases WHERE creado_at < now() - interval '1 day';
  v_pase := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO public.lr_suite_agenda_pases (pase) VALUES (v_pase);
  RETURN v_pase;
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_pase_nuevo() FROM PUBLIC, anon, authenticated;

-- Usar el pase. La llama la Edge Function con su propia clave de servicio. Devuelve true una sola
-- vez: el mismo pase repetido, o uno de hace más de diez minutos, ya no vale.
CREATE OR REPLACE FUNCTION public.lr_suite_agenda_pase_usar(p_pase text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_ok boolean := false;
BEGIN
  IF coalesce(btrim(p_pase), '') = '' THEN
    RETURN false;
  END IF;

  UPDATE public.lr_suite_agenda_pases
     SET usado_at = now()
   WHERE pase = p_pase
     AND usado_at IS NULL
     AND creado_at > now() - interval '10 minutes'
  RETURNING true INTO v_ok;

  RETURN coalesce(v_ok, false);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agenda_pase_usar(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_suite_agenda_pase_usar(text) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
