-- Avisos push: que un lead nuevo suene aunque LR Suite no esté abierta.
--
-- Ya había un aviso del sistema en la bandeja, pero lo dispara la propia página preguntando cada
-- minuto: con la pestaña cerrada no hay quien pregunte. Un push de verdad lo entrega el servidor
-- del navegador —Google, Mozilla— y aparece con solo tener Chrome corriendo.
--
-- Aquí viven las dos piezas que eso necesita: las claves VAPID, que identifican al sitio ante ese
-- servidor, y las suscripciones de cada navegador.

BEGIN;

-- Una sola fila. La privada no la lee nadie salvo la Edge Function con su clave de servicio: por
-- eso la tabla no tiene políticas y se le revoca todo a los usuarios con sesión.
CREATE TABLE IF NOT EXISTS public.lr_suite_push_vapid (
  id text PRIMARY KEY DEFAULT 'lr-suite',
  publica text NOT NULL,
  privada jsonb NOT NULL,
  creado_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.lr_suite_push_vapid IS
  'Claves VAPID del sitio para los avisos push. La privada no sale de aquí.';

-- Cada navegador que dijo que sí. La misma persona puede tener varios: oficina, casa, portátil.
CREATE TABLE IF NOT EXISTS public.lr_suite_push_suscripciones (
  endpoint text PRIMARY KEY,
  p256dh text NOT NULL,
  secreto_auth text NOT NULL,
  usuario uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  navegador text,
  creado_at timestamptz NOT NULL DEFAULT now(),
  usado_at timestamptz,
  fallos integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS lr_suite_push_suscripciones_usuario
  ON public.lr_suite_push_suscripciones(usuario);

COMMENT ON TABLE public.lr_suite_push_suscripciones IS
  'Navegadores a los que se les puede mandar un aviso push, uno por instalación.';

DO $politicas$
BEGIN
  ALTER TABLE public.lr_suite_push_vapid ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.lr_suite_push_vapid FROM anon, authenticated;

  ALTER TABLE public.lr_suite_push_suscripciones ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.lr_suite_push_suscripciones FROM anon;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.lr_suite_push_suscripciones TO authenticated;
  -- Cada quien ve y borra las suyas. Las de otro ni se leen: un endpoint ajeno sirve para
  -- escribirle avisos a esa persona.
  DROP POLICY IF EXISTS "push propias" ON public.lr_suite_push_suscripciones;
  CREATE POLICY "push propias" ON public.lr_suite_push_suscripciones
    FOR ALL TO authenticated
    USING (usuario = auth.uid() AND public.is_lr_suite_pending_user())
    WITH CHECK (usuario = auth.uid() AND public.is_lr_suite_pending_user());
END $politicas$;

-- La clave pública sí es pública: el navegador la necesita para suscribirse. Se da por función
-- para no abrir la tabla entera, que al lado tiene la privada.
CREATE OR REPLACE FUNCTION public.lr_suite_push_clave_publica()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $fn$
  SELECT publica FROM public.lr_suite_push_vapid WHERE id = 'lr-suite'
$fn$;

REVOKE ALL ON FUNCTION public.lr_suite_push_clave_publica() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lr_suite_push_clave_publica() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
