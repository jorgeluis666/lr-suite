-- La actualización diaria de los segmentos.
--
-- Con segmentos por tiempo, un lead cambia de tramo solo: el que era caliente el lunes es tibio a
-- los ocho días sin que nadie haya hecho nada. Las etiquetas guardadas envejecen si nadie vuelve a
-- calcularlas, y aunque los contadores de la pantalla y las listas de una tanda ya se calculan en
-- vivo, la historia —por qué un lead está donde está— solo se escribe cuando se mueve la etiqueta.
--
-- Corre a las 6 de la mañana de Lima (11:00 UTC; Lima es UTC-5 todo el año), antes de que empiece el
-- día de trabajo, para que la bandeja y las tandas partan con etiquetas frescas.
--
-- Cada pasada deja una fila en el registro, también cuando falla. Sin eso, un trabajo programado
-- que se rompe es indistinguible de uno que no tuvo nada que hacer, y un lunes sin reenganches no
-- diría por qué.
--
-- No envía nada ni llama a ningún modelo: solo cuenta fechas. Los envíos siguen necesitando a una
-- persona que apruebe.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lr_acrm_resegmentar_log (
 id bigserial PRIMARY KEY,
 corrio_en timestamptz NOT NULL DEFAULT now(),
 ok boolean NOT NULL,
 mirados integer,
 movidos integer,
 sin_cambio integer,
 fijados integer,
 reparto jsonb,
 error text CHECK (error IS NULL OR length(error) <= 300)
);

ALTER TABLE public.lr_acrm_resegmentar_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lr_acrm_resegmentar_log_leer ON public.lr_acrm_resegmentar_log;
CREATE POLICY lr_acrm_resegmentar_log_leer ON public.lr_acrm_resegmentar_log FOR SELECT TO authenticated
 USING (public.lr_pros_usuario_habilitado());
GRANT SELECT ON public.lr_acrm_resegmentar_log TO authenticated;

CREATE OR REPLACE FUNCTION private.lr_acrm_resegmentar_diario() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r jsonb;
BEGIN
 BEGIN
  r := private.lr_acrm_resegmentar(false);
  INSERT INTO public.lr_acrm_resegmentar_log(ok, mirados, movidos, sin_cambio, fijados, reparto)
  VALUES (true, (r->>'mirados')::int, (r->>'movidos')::int, (r->>'sin_cambio')::int,
          (r->>'fijados')::int, r->'reparto');
 EXCEPTION WHEN others THEN
  -- Un fallo se anota y no se propaga: que el trabajo muera sin dejar rastro es peor que fallar.
  INSERT INTO public.lr_acrm_resegmentar_log(ok, error) VALUES (false, left(SQLERRM, 300));
 END;
 -- Tres meses de registro sobran: el interés está en lo reciente.
 DELETE FROM public.lr_acrm_resegmentar_log WHERE corrio_en < now() - interval '90 days';
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_resegmentar_diario() FROM PUBLIC, anon, authenticated;

-- cron.schedule con un nombre que ya existe reemplaza el trabajo: repetir esto no lo duplica.
SELECT cron.schedule(
 'lr-suite-acrm-resegmentar',
 '0 11 * * *',
 $cron$SELECT private.lr_acrm_resegmentar_diario()$cron$
);

-- La primera pasada, ahora: las etiquetas no esperan hasta mañana a existir.
SELECT private.lr_acrm_resegmentar_diario();

COMMIT;
