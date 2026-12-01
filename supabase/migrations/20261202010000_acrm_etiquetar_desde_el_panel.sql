-- Poder aplicar desde el navegador lo que el agente propone.
--
-- `private.lr_acrm_etiquetar` existía desde 20261201160000 y se le dio permiso a `authenticated`,
-- pero sin envoltorio en `public` no hay forma de llamarla: PostgREST solo expone ese esquema. El
-- resultado era que las reglas podían mover una etiqueta y una persona no.
--
-- Va con su propia comprobación: desde el panel solo se admite mover por `agente` —lo que alguien
-- aprueba de una propuesta— o por `persona` —una decisión del equipo, que ninguna regla deshace—.
-- `regla` se la reserva lr_acrm_resegmentar: si una pantalla pudiera escribir con ese origen, una
-- decisión a mano quedaría disfrazada de cálculo.

BEGIN;

CREATE FUNCTION public.lr_acrm_etiquetar(p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE v_origen text := coalesce(p_datos->>'origen', 'agente');
BEGIN
 IF v_origen NOT IN ('agente','persona') THEN
  RAISE EXCEPTION 'Desde el panel solo se etiqueta como «agente» o como «persona»';
 END IF;
 RETURN jsonb_build_object('ok', true, 'movido', private.lr_acrm_etiquetar(
  p_datos->>'captura', p_datos->>'etiqueta', coalesce(p_datos->>'motivo',''), v_origen));
END $fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_etiquetar(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_acrm_etiquetar(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
