-- Encender y apagar un agente desde su fila, sin pasar por la ficha entera.
--
-- Guardar la ficha se hace con lr_suite_agente_guardar, que escribe todos los campos: usarla
-- para cambiar solo el interruptor borraría las notas internas y devolvería el orden a su valor
-- por defecto. Esta toca una columna y nada más.
--
-- El interruptor no servía de mucho hasta ahora: de los agentes del catálogo solo el supervisor
-- de Clientes comprobaba «activo» antes de correr. En el mismo cambio que trae esta migración,
-- las Edge Functions de los demás pasan a comprobarlo también, así que apagarlo los detiene de
-- verdad.

BEGIN;

CREATE OR REPLACE FUNCTION public.lr_suite_agente_encender(p_clave text, p_activo boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_clave text := lower(btrim(coalesce(p_clave, '')));
  v_quien text;
  v_tocadas integer;
BEGIN
  IF NOT public.is_lr_suite_pending_user() THEN
    RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE = '42501';
  END IF;
  IF v_clave = '' THEN
    RAISE EXCEPTION 'Falta la clave del agente';
  END IF;
  IF p_activo IS NULL THEN
    RAISE EXCEPTION 'Falta decir si queda encendido o apagado';
  END IF;

  SELECT u.email INTO v_quien FROM auth.users u WHERE u.id = auth.uid();

  UPDATE public.lr_suite_agente
  SET activo = p_activo,
      actualizado_at = now(),
      actualizado_por = v_quien
  WHERE clave = v_clave;
  GET DIAGNOSTICS v_tocadas = ROW_COUNT;

  IF v_tocadas = 0 THEN
    RAISE EXCEPTION 'Ese agente no está en el catálogo';
  END IF;

  RETURN jsonb_build_object('ok', true, 'clave', v_clave, 'activo', p_activo);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_agente_encender(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_agente_encender(text, boolean) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
