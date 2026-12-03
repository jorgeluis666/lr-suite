-- Lo que el equipo responde desde la bandeja también va al hilo del CRM.
--
-- La bandeja del CRM manda el mensaje por WhatsApp y lo guarda en la Agenda, pero no lo anotaba
-- en el lead. Nadie se había dado cuenta porque todavía no se había respondido a mano ni una vez
-- —cero mensajes de equipo en toda la base—, y el día que alguien lo hiciera, en la ficha del
-- lead parecería que nadie le contestó.
--
-- No sirve lr_acrm_bot_respondio: esa escribe sin autor y con origen «agente», que es como se
-- marca lo que escribe el bot. Un mensaje de una persona tiene que llevar su nombre, porque de
-- ahí salen el marcador del mes y las rachas del equipo.

BEGIN;

CREATE OR REPLACE FUNCTION public.lr_acrm_equipo_respondio(
  p_clave text,
  p_texto text,
  p_correo text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_autor uuid;
  v_cerradas integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.lr_acrm_capturas WHERE clave = p_clave) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'sin_captura');
  END IF;

  SELECT u.id INTO v_autor FROM auth.users u WHERE lower(u.email) = lower(btrim(coalesce(p_correo, '')));
  IF v_autor IS NULL THEN
    -- Sin autor no se puede anotar como de una persona: la tabla lo prohíbe, y marcarlo como
    -- del bot sería mentir en el sitio donde se cuenta quién atiende a quién.
    RETURN jsonb_build_object('ok', false, 'motivo', 'sin_autor');
  END IF;

  INSERT INTO public.lr_acrm_mensajes (captura, direccion, texto, enviado_en, autor, origen)
  VALUES (p_clave, 'enviado', left(coalesce(nullif(p_texto, ''), '(sin texto)'), 4000), now(), v_autor, 'manual');

  -- La consulta ya tiene respuesta, la haya dado el bot o una persona.
  UPDATE public.lr_acrm_acciones
  SET estado = 'hecha', completado_en = now(), version = version + 1
  WHERE captura = p_clave AND tipo = 'respuesta' AND estado = 'pendiente';
  GET DIAGNOSTICS v_cerradas = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'tareas_cerradas', v_cerradas);
END
$fn$;

REVOKE ALL ON FUNCTION public.lr_acrm_equipo_respondio(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_equipo_respondio(text, text, text) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
