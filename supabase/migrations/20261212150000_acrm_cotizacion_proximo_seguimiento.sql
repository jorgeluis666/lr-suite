-- «Próximo seguimiento» editable en la ficha de la cotización.
--
-- Hasta ahora el día del siguiente toque salía solo de la cadencia (enviada + 1, 3, 5, 12… días) y
-- lr_acrm_cotizaciones_al_dia() lo recalculaba cada vez, así que una fecha movida a mano en la cola
-- volvía a su sitio. Esta columna guarda la fecha que puso una persona para el toque que toca ahora.
--
-- Vive lo que dura ese toque: en cuanto cambia el número de contactos hechos, la fecha de envío o la
-- cotización se cierra, un trigger la borra y la cadencia vuelve a mandar.
BEGIN;

ALTER TABLE public.lr_acrm_cotizaciones ADD COLUMN IF NOT EXISTS proximo_seguimiento date;
COMMENT ON COLUMN public.lr_acrm_cotizaciones.proximo_seguimiento IS
  'Fecha puesta a mano para el toque que toca. NULL = la que da la cadencia. Se borra sola al avanzar el toque.';

CREATE OR REPLACE FUNCTION private.lr_acrm_cotizaciones_proximo_limpiar() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 -- Si la misma sentencia puso una fecha nueva, esa manda; si no, avanzar el toque la borra.
 IF NEW.proximo_seguimiento IS NOT DISTINCT FROM OLD.proximo_seguimiento
    AND (NEW.contactos_hechos IS DISTINCT FROM OLD.contactos_hechos
      OR NEW.enviada IS DISTINCT FROM OLD.enviada
      OR NEW.estado IN ('aprobada','perdida')) THEN
  NEW.proximo_seguimiento:=NULL;
 END IF;
 RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS lr_acrm_cotizaciones_proximo_limpiar ON public.lr_acrm_cotizaciones;
CREATE TRIGGER lr_acrm_cotizaciones_proximo_limpiar BEFORE UPDATE ON public.lr_acrm_cotizaciones
 FOR EACH ROW EXECUTE FUNCTION private.lr_acrm_cotizaciones_proximo_limpiar();

-- Igual que la de 20261110010000, pero el toque que toca cae en proximo_seguimiento si hay uno.
CREATE OR REPLACE FUNCTION private.lr_acrm_cotizaciones_al_dia() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c record; v_owner uuid; v_vence timestamptz; v_texto text; n integer:=0;
BEGIN
 DELETE FROM public.lr_acrm_acciones a
 USING public.lr_acrm_cotizaciones q
 WHERE a.tipo='cotizacion' AND a.estado='pendiente' AND a.captura=q.captura
   AND (q.estado IN ('aprobada','perdida') OR q.contactos_hechos>=8 OR q.enviada IS NULL);

 FOR c IN
  SELECT q.*, coalesce(q.proximo_seguimiento::timestamp,
              q.enviada + ((public.lr_acrm_cadencia())[q.contactos_hechos+1] || ' days')::interval) AS toca
  FROM public.lr_acrm_cotizaciones q
  WHERE q.estado NOT IN ('aprobada','perdida') AND q.contactos_hechos<8 AND q.enviada IS NOT NULL
    AND (q.proximo_seguimiento IS NOT NULL
         OR q.enviada + (((public.lr_acrm_cadencia())[8]) || ' days')::interval
            >= (now() AT TIME ZONE 'America/Lima')::date)
 LOOP
  v_vence := c.toca;
  v_texto := 'Contacto ' || (c.contactos_hechos+1) || ' de 8 por la cotización de ' || coalesce(nullif(c.cliente,''),'un cliente');
  IF EXISTS(SELECT 1 FROM public.lr_acrm_acciones a
            WHERE a.captura=c.captura AND a.tipo='cotizacion' AND a.estado='pendiente' AND a.vence_en=v_vence) THEN
   CONTINUE;
  END IF;
  DELETE FROM public.lr_acrm_acciones a
  WHERE a.captura=c.captura AND a.tipo='cotizacion' AND a.estado='pendiente';
  SELECT responsable INTO v_owner FROM public.lr_acrm_acciones
  WHERE captura=c.captura ORDER BY creado_en DESC LIMIT 1;
  IF v_owner IS NULL OR NOT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=v_owner AND activo) THEN
   SELECT m.usuario_id INTO v_owner FROM public.lr_pros_colaboradores m
   LEFT JOIN public.lr_acrm_acciones a ON a.responsable=m.usuario_id AND a.estado='pendiente'
   WHERE m.activo GROUP BY m.usuario_id,m.nombre ORDER BY count(a.id),m.nombre LIMIT 1;
  END IF;
  IF v_owner IS NULL THEN CONTINUE; END IF;
  INSERT INTO public.lr_acrm_acciones(captura,responsable,accion,vence_en,tipo)
  VALUES(c.captura,v_owner,left(v_texto,240),v_vence,'cotizacion');
  n:=n+1;
 END LOOP;
 RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_cotizaciones_al_dia() FROM PUBLIC,anon,authenticated;

-- Poner (o quitar, con NULL) la fecha del próximo toque de una cotización.
CREATE OR REPLACE FUNCTION private.lr_acrm_cotizacion_proximo(p_id text, p_fecha date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_uid uuid:=auth.uid(); v_envio date;
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501'; END IF;
 SELECT enviada INTO v_envio FROM public.lr_acrm_cotizaciones WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Esa cotización no existe'; END IF;
 IF p_fecha IS NOT NULL AND v_envio IS NOT NULL AND p_fecha<v_envio THEN
  RAISE EXCEPTION 'El próximo seguimiento no puede ser anterior al envío';
 END IF;
 UPDATE public.lr_acrm_cotizaciones SET proximo_seguimiento=p_fecha,
  version=version+1,actualizado_en=now(),actualizado_por=v_uid WHERE id=p_id;
 PERFORM private.lr_acrm_cotizaciones_al_dia();
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_cotizacion_proximo(text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.lr_acrm_cotizacion_proximo(text,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.lr_acrm_cotizacion_proximo(p_id text, p_fecha date) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_cotizacion_proximo(p_id,p_fecha);
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_cotizacion_proximo(text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_cotizacion_proximo(text,date) TO authenticated;

NOTIFY pgrst,'reload schema';
COMMIT;
