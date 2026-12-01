-- Cada dos horas, mirar a quién se le está cerrando la ventana.
--
-- El mismo camino que las alertas de gasto: pg_cron le pide a GitHub que lance el workflow, y el
-- workflow llama a la Edge Function. La llave de GitHub ya está guardada desde entonces
-- (lr_suite_notificaciones_claves, id 'github-actions'), así que aquí no hay secreto nuevo.
--
-- Por qué no cada hora: una conversación entra en la lista durante las últimas horas de su
-- ventana —cuatro por defecto—, así que pasar cada dos la coge de sobra, y son la mitad de
-- vueltas. Y por qué no de noche: el horario de abajo va de las 6 de la mañana a las 8 de la
-- noche de Lima. Una ventana que caduca de madrugada se pierde a propósito; escribirle a alguien
-- a las tres de la mañana para que no se cierre un chat es peor que perder el chat.

BEGIN;

CREATE OR REPLACE FUNCTION public.lr_suite_disparar_seguimiento(p_simulacion boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text;
  v_response extensions.http_response;
BEGIN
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
    'https://api.github.com/repos/jorgeluis666/lr-suite/actions/workflows/agenda-seguimiento.yml/dispatches',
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
        'tope', '10'
      )
    )::text
  )::extensions.http_request);

  IF v_response.status >= 300 THEN
    RAISE WARNING 'GitHub respondió % al lanzar el seguimiento: %', v_response.status, v_response.content;
  END IF;
  RETURN v_response.status;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.lr_suite_disparar_seguimiento(boolean) FROM public, anon, authenticated;

-- De 6 de la mañana a 8 de la noche de Lima, cada dos horas (Lima es UTC-5).
-- cron.schedule con un nombre que ya existe reemplaza el job: repetir esto no lo duplica.
SELECT cron.schedule(
  'lr-suite-agenda-seguimiento',
  '0 11,13,15,17,19,21,23,1 * * *',
  $cron$SELECT public.lr_suite_disparar_seguimiento()$cron$
);

COMMIT;
