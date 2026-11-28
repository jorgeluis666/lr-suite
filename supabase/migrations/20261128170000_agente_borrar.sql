-- Eliminar un agente del catálogo desde el tablero.
--
-- Hasta ahora se podía añadir y editar, pero no quitar: un agente registrado por error, o uno que
-- se dejó de usar, se quedaba en la lista para siempre. Esto borra su ficha y, por la clave
-- foránea con ON DELETE CASCADE, también el material que tuviera cargado.
--
-- Lo que NO borra es el gasto: lr_suite_agente_uso guarda lo que ya costó, y esa cuenta no se
-- toca por quitar una ficha. El tablero une catálogo y registro, así que una clave borrada que
-- vuelva a llamar al modelo reaparecerá en la lista marcada como «Sin ficha», que es justo lo que
-- hay que ver cuando algo sigue corriendo sin estar anotado.
--
-- Se aplica desde el editor SQL, como el resto.
BEGIN;

CREATE OR REPLACE FUNCTION public.lr_suite_agente_borrar(p_clave text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_clave text := lower(btrim(coalesce(p_clave, '')));
  v_borradas integer;
BEGIN
  IF NOT public.is_lr_suite_pending_user() THEN
    RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE = '42501';
  END IF;
  IF v_clave = '' THEN
    RAISE EXCEPTION 'Falta la clave del agente';
  END IF;

  DELETE FROM public.lr_suite_agente WHERE clave = v_clave;
  GET DIAGNOSTICS v_borradas = ROW_COUNT;

  IF v_borradas = 0 THEN
    RAISE EXCEPTION 'Ese agente no está en el catálogo';
  END IF;

  RETURN jsonb_build_object('ok', true, 'clave', v_clave);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agente_borrar(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agente_borrar(text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
