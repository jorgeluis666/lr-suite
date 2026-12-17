-- El envoltorio público de «siguiente» era SECURITY INVOKER y llamaba a private.*, esquema al que
-- el rol del servicio no tiene acceso: el primer envío real falló con «permission denied for schema
-- private». Como «pendientes» y «enviado», pasa a SECURITY DEFINER: corre con los permisos del
-- dueño y el permiso de ejecutarlo sigue siendo solo de service_role.
BEGIN;

CREATE OR REPLACE FUNCTION public.lr_acrm_primer_contacto_siguiente() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 SELECT private.lr_acrm_primer_contacto_siguiente();
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_primer_contacto_siguiente() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_primer_contacto_siguiente() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
