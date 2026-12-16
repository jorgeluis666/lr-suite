-- «Marcar como perdida»: el motivo y el momento en que se cerró una cotización que no se ganó.
--
-- El estado 'perdida' ya existía (cierra el seguimiento y pasa el prospecto a «perdido» en el
-- embudo), pero se cambiaba como cualquier otro campo y no quedaba por qué se perdió ni cuándo.
-- Aquí la pérdida guarda su motivo (de una lista corta, para poder contarlos) y un detalle libre.
--
-- · motivo_perdida / detalle_perdida / perdida_en viven en la misma fila de la cotización.
-- · Un trigger las mantiene coherentes con el estado, vengan de donde vengan: la fecha se sella
--   cuando la cotización pasa a 'perdida' por cualquier camino (ficha, importación, esta RPC), y
--   las tres se borran si vuelve a abrirse.
-- · lr_acrm_cotizacion_perdida() es la operación del botón: valida el motivo, cierra, mueve el
--   embudo y retira el siguiente toque de la cola, todo en una sola transacción.
BEGIN;

ALTER TABLE public.lr_acrm_cotizaciones
 ADD COLUMN IF NOT EXISTS motivo_perdida text
  CHECK(motivo_perdida IS NULL OR motivo_perdida IN
   ('precio','competencia','sin_respuesta','sin_presupuesto','pospuesto','sin_necesidad','alcance','otro')),
 ADD COLUMN IF NOT EXISTS detalle_perdida text CHECK(detalle_perdida IS NULL OR length(detalle_perdida)<=500),
 ADD COLUMN IF NOT EXISTS perdida_en timestamptz;
COMMENT ON COLUMN public.lr_acrm_cotizaciones.motivo_perdida IS 'Por qué se perdió. NULL si no está perdida (o se perdió antes de existir esta columna).';
COMMENT ON COLUMN public.lr_acrm_cotizaciones.perdida_en IS 'Cuándo se marcó como perdida. NULL si no está perdida.';

-- Las que ya estaban perdidas: la mejor fecha de cierre que se conoce es la última vez que se tocaron.
UPDATE public.lr_acrm_cotizaciones SET perdida_en=actualizado_en WHERE estado='perdida' AND perdida_en IS NULL;

CREATE INDEX IF NOT EXISTS lr_acrm_cotizaciones_perdida_en ON public.lr_acrm_cotizaciones(perdida_en DESC) WHERE estado='perdida';

CREATE OR REPLACE FUNCTION private.lr_acrm_cotizaciones_perdida_coherente() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF NEW.estado='perdida' THEN
  IF TG_OP='INSERT' OR OLD.estado IS DISTINCT FROM 'perdida' THEN
   NEW.perdida_en:=coalesce(NEW.perdida_en,now());
  END IF;
 ELSE
  NEW.motivo_perdida:=NULL; NEW.detalle_perdida:=NULL; NEW.perdida_en:=NULL;
 END IF;
 RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS lr_acrm_cotizaciones_perdida_coherente ON public.lr_acrm_cotizaciones;
CREATE TRIGGER lr_acrm_cotizaciones_perdida_coherente BEFORE INSERT OR UPDATE ON public.lr_acrm_cotizaciones
 FOR EACH ROW EXECUTE FUNCTION private.lr_acrm_cotizaciones_perdida_coherente();

-- ── La operación del botón ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.lr_acrm_cotizacion_perdida(p_id text, p_motivo text, p_detalle text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_uid uuid:=auth.uid(); q public.lr_acrm_cotizaciones%rowtype; v_detalle text:=nullif(btrim(coalesce(p_detalle,'')),'');
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501'; END IF;
 IF p_motivo IS NULL OR p_motivo NOT IN ('precio','competencia','sin_respuesta','sin_presupuesto','pospuesto','sin_necesidad','alcance','otro') THEN
  RAISE EXCEPTION 'Elige el motivo de la pérdida';
 END IF;
 IF p_motivo='otro' AND v_detalle IS NULL THEN RAISE EXCEPTION 'Cuéntanos el motivo en el detalle'; END IF;
 IF length(coalesce(v_detalle,''))>500 THEN RAISE EXCEPTION 'El detalle no puede pasar de 500 caracteres'; END IF;
 SELECT * INTO q FROM public.lr_acrm_cotizaciones WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Esa cotización no existe'; END IF;
 IF q.estado='aprobada' THEN RAISE EXCEPTION 'Esa cotización ya está aprobada: no se puede marcar como perdida'; END IF;

 UPDATE public.lr_acrm_cotizaciones SET estado='perdida',motivo_perdida=p_motivo,detalle_perdida=v_detalle,
  perdida_en=coalesce(q.perdida_en,now()),
  version=version+1,actualizado_en=now(),actualizado_por=v_uid
 WHERE id=p_id;

 -- El embudo sigue a la cotización, como en lr_acrm_cotizaciones_guardar(); la fecha de envío cuenta
 -- como día de Lima (20261208030000).
 INSERT INTO public.lr_acrm_embudo(captura,etapa,cotizado_en,cotizacion,monto,actualizado_por)
 VALUES(q.captura,'perdido',coalesce(private.lr_acrm_dia_lima(q.enviada),now()),q.id,q.monto,v_uid)
 ON CONFLICT(captura) DO UPDATE SET etapa='perdido',
  cotizado_en=coalesce(lr_acrm_embudo.cotizado_en,EXCLUDED.cotizado_en),
  cerrado_en=coalesce(lr_acrm_embudo.cerrado_en,now()),
  cotizacion=EXCLUDED.cotizacion,monto=EXCLUDED.monto,
  version=lr_acrm_embudo.version+1,actualizado_en=now(),actualizado_por=v_uid;

 -- Sin siguiente toque: su acción pendiente sale de la cola.
 PERFORM private.lr_acrm_cotizaciones_al_dia();
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_cotizacion_perdida(text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_cotizacion_perdida(text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.lr_acrm_cotizacion_perdida(p_id text, p_motivo text, p_detalle text DEFAULT NULL) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_cotizacion_perdida(p_id,p_motivo,p_detalle);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_cotizacion_perdida(text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_cotizacion_perdida(text,text,text) TO authenticated;

NOTIFY pgrst,'reload schema';
COMMIT;
