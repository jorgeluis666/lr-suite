-- Cada diez minutos, mirar si alguien espera su primer mensaje.
--
-- El mismo camino que el seguimiento del asistente: pg_cron le pide a GitHub que lance el workflow
-- «Primer contacto de Power KPI», y el workflow llama a la Edge Function acrm-primer-contacto. La
-- llave de GitHub ya está guardada (lr_suite_notificaciones_claves, id 'github-actions').
--
-- Una diferencia de fondo: aquí el disparador mira la cola ANTES de molestar a GitHub. Con el
-- interruptor apagado, o sin nadie esperando, no se lanza nada —ni un minuto de Actions ni una
-- llamada a Meta—, de modo que dejar el cron puesto no cuesta nada mientras no haya leads.
--
-- Cada diez minutos porque quien acaba de registrarse espera su mensaje mientras el tablero de
-- demostración sigue abierto, y a los veinte minutos ya es tarde para que parezca una respuesta.
-- De 7 de la mañana a 9 de la noche de Lima (UTC-5): fuera de ese horario nadie recibe un mensaje de
-- una empresa, y quien se registre de madrugada lo recibe cuando abra el día, siempre que no hayan
-- pasado las 48 horas de vigencia.
--
-- Idempotente: cron.schedule con un nombre que ya existe reemplaza el job.
BEGIN;

CREATE OR REPLACE FUNCTION public.lr_acrm_disparar_primer_contacto(p_simulacion boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text;
  v_estado jsonb;
  v_response extensions.http_response;
BEGIN
  v_estado := public.lr_acrm_primer_contacto_pendientes();
  IF NOT p_simulacion
     AND (v_estado IS NULL
          OR NOT coalesce((v_estado->>'activo')::boolean, false)
          OR coalesce((v_estado->>'esperando')::int, 0) = 0) THEN
    RETURN 0;
  END IF;

  SELECT clave INTO v_token FROM public.lr_suite_notificaciones_claves WHERE id = 'github-actions';
  IF coalesce(v_token, '') = '' THEN
    RAISE EXCEPTION 'Falta la llave de GitHub (lr_suite_notificaciones_claves, id github-actions)';
  END IF;

  BEGIN
    PERFORM extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
  EXCEPTION WHEN others THEN
    NULL;
  END;

  v_response := extensions.http((
    'POST',
    'https://api.github.com/repos/jorgeluis666/lr-suite/actions/workflows/acrm-primer-contacto.yml/dispatches',
    array[
      extensions.http_header('Authorization', 'Bearer ' || v_token),
      extensions.http_header('Accept', 'application/vnd.github+json'),
      extensions.http_header('X-GitHub-Api-Version', '2022-11-28'),
      extensions.http_header('User-Agent', 'lr-suite-pg-cron')
    ],
    'application/json',
    json_build_object(
      'ref', 'main',
      'inputs', json_build_object(
        'simulacion', CASE WHEN p_simulacion THEN 'true' ELSE 'false' END,
        'tope', '8'
      )
    )::text
  )::extensions.http_request);

  IF v_response.status >= 300 THEN
    RAISE WARNING 'GitHub respondió % al lanzar el primer contacto: %', v_response.status, v_response.content;
  END IF;
  RETURN v_response.status;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.lr_acrm_disparar_primer_contacto(boolean) FROM public, anon, authenticated;

-- De 7 de la mañana a 9 de la noche de Lima (12:00 a 01:59 UTC), cada diez minutos.
SELECT cron.schedule(
  'lr-acrm-primer-contacto',
  '*/10 12-23,0,1 * * *',
  $cron$SELECT public.lr_acrm_disparar_primer_contacto()$cron$
);

COMMIT;
