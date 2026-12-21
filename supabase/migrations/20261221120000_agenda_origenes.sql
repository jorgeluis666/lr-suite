-- Instrucciones del asistente de WhatsApp según de dónde llegó la persona.
--
-- El número de WhatsApp es el de toda la agencia y le escriben desde varios sitios: anuncios de Meta,
-- anuncios de Google a la web, la web de Power KPI, su plugin y quien se registró en el demo (a ese
-- ya le escribimos nosotros primero). Cada origen pide una conversación distinta, y hasta ahora ese
-- guion estaba escrito en el código. Aquí queda en una tabla que se edita desde el panel de la Agenda.
--
-- Cómo se reconoce el origen (lo resuelve la función, no esta tabla):
--   1. Vino de un anuncio de Meta            → meta_ads   (lo dice el propio anuncio)
--   2. Le escribimos la plantilla del demo   → demo_powerkpi (lo dice la tanda del primer contacto)
--   3. Su primer mensaje lleva un código [x] → el origen cuyo `codigo` sea x (los enlaces de WhatsApp
--      de cada web llevan el texto precargado con su código, p. ej. «Hola, quiero info [gads]»)
--   4. Ninguna de las anteriores             → directo
--
-- `instrucciones` admite marcadores que el código sustituye: {anuncio}, {etapa}, {consulta},
-- {primer_contacto} y {negocio}. Vacío, el origen no añade nada al prompt (como hasta hoy con «directo»).

BEGIN;

CREATE TABLE IF NOT EXISTS public.lr_suite_agenda_origenes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT public.lr_agente_tenant_cero()
    REFERENCES public.lr_agente_tenants(id) ON DELETE CASCADE,
  clave text NOT NULL CHECK (clave ~ '^[a-z][a-z0-9_]{1,40}$'),
  nombre text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
  -- El código corto que lleva el enlace de WhatsApp de esa web. Vacío: ese origen no se reconoce
  -- por código (Meta y el demo se reconocen por otros datos).
  codigo text NOT NULL DEFAULT '' CHECK (codigo ~ '^[a-z0-9_-]{0,20}$'),
  instrucciones text NOT NULL DEFAULT '' CHECK (length(instrucciones) <= 3000),
  activo boolean NOT NULL DEFAULT true,
  orden integer NOT NULL DEFAULT 100,
  creado_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, clave)
);

-- Dos orígenes de un mismo cliente no pueden compartir código: el bot no sabría cuál aplicar.
CREATE UNIQUE INDEX IF NOT EXISTS lr_suite_agenda_origenes_codigo_idx
  ON public.lr_suite_agenda_origenes (tenant_id, codigo) WHERE codigo <> '';

COMMENT ON TABLE public.lr_suite_agenda_origenes IS
  'Instrucciones del asistente de WhatsApp por origen del contacto (Meta Ads, Google Ads, web y plugin de Power KPI, demo).';

DO $politicas$
BEGIN
  IF to_regprocedure('public.is_lr_suite_pending_user()') IS NULL
     OR to_regprocedure('public.lr_suite_tiene_modulo(text)') IS NULL THEN
    RAISE EXCEPTION 'Faltan public.is_lr_suite_pending_user() o public.lr_suite_tiene_modulo(text)';
  END IF;

  ALTER TABLE public.lr_suite_agenda_origenes ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.lr_suite_agenda_origenes FROM anon;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.lr_suite_agenda_origenes TO authenticated;

  DROP POLICY IF EXISTS "agenda lee" ON public.lr_suite_agenda_origenes;
  DROP POLICY IF EXISTS "agenda inserta" ON public.lr_suite_agenda_origenes;
  DROP POLICY IF EXISTS "agenda actualiza" ON public.lr_suite_agenda_origenes;
  DROP POLICY IF EXISTS "agenda borra" ON public.lr_suite_agenda_origenes;

  -- Además de la puerta de la Suite, el módulo «agenda»: quien no lo tiene no lee ni escribe estos guiones.
  CREATE POLICY "agenda lee" ON public.lr_suite_agenda_origenes
    FOR SELECT TO authenticated
    USING (public.is_lr_suite_pending_user() AND (SELECT public.lr_suite_tiene_modulo('agenda'::text)));
  CREATE POLICY "agenda inserta" ON public.lr_suite_agenda_origenes
    FOR INSERT TO authenticated
    WITH CHECK (public.is_lr_suite_pending_user() AND (SELECT public.lr_suite_tiene_modulo('agenda'::text)));
  CREATE POLICY "agenda actualiza" ON public.lr_suite_agenda_origenes
    FOR UPDATE TO authenticated
    USING (public.is_lr_suite_pending_user() AND (SELECT public.lr_suite_tiene_modulo('agenda'::text)))
    WITH CHECK (public.is_lr_suite_pending_user() AND (SELECT public.lr_suite_tiene_modulo('agenda'::text)));
  CREATE POLICY "agenda borra" ON public.lr_suite_agenda_origenes
    FOR DELETE TO authenticated
    USING (public.is_lr_suite_pending_user() AND (SELECT public.lr_suite_tiene_modulo('agenda'::text)));
END
$politicas$;

-- Los seis orígenes de partida, con el guion que hasta hoy vivía en el código (Meta y demo) y uno
-- razonable para los demás. Ninguno da precios: el asistente nunca los da por WhatsApp.
-- ON CONFLICT DO NOTHING: si el equipo ya los editó, volver a correr esto no los pisa.
INSERT INTO public.lr_suite_agenda_origenes (clave, nombre, codigo, instrucciones, orden) VALUES
('meta_ads', 'Anuncios de Meta', '',
 'Escribió desde un anuncio de Meta de {negocio} (anuncio {anuncio}) y está en la etapa «{etapa}» del embudo comercial. Es un lead de venta: tu objetivo es entender en pocos mensajes qué necesita su marca y agendar una reunión de diagnóstico. Asesora lo justo para que la reunión tenga sentido, y propón horarios en cuanto sepas lo necesario; no lo dejes ir sin proponerla. Su primera consulta fue: {consulta}.',
 10),
('google_ads', 'Anuncios de Google (web)', 'gads',
 'Llegó desde un anuncio de Google a la web de {negocio}: buscó algo concreto y ya sabe lo que quiere. Pregúntale qué necesita resolver y de qué rubro es su negocio, responde lo justo con lo que sabes y propón una reunión corta de diagnóstico. Su primer mensaje fue: {consulta}.',
 20),
('powerkpi_web', 'Power KPI · web', 'pkweb',
 'Escribió desde la web de Power KPI: quiere saber qué es y cómo se vería con sus datos. Explica en pocas líneas qué hace Power KPI según tu conocimiento, pregunta qué quiere medir y de dónde salen sus datos (Meta Ads, Google Ads, hojas de Google), y ofrécele ver el demo o una reunión corta. Su primer mensaje fue: {consulta}.',
 30),
('powerkpi_plugin', 'Power KPI · plugin', 'pkplugin',
 'Escribió desde el plugin de Power KPI: ya lo está usando o evaluando. Pregúntale en qué punto está y qué necesita (conectar una fuente, entender una cifra, armar su tablero) y ayúdale con lo que sabes de Power KPI. Si pide algo que no está en tu conocimiento, no lo inventes: ofrécele una reunión con el equipo. Su primer mensaje fue: {consulta}.',
 40),
('demo_powerkpi', 'Demo de Power KPI', '',
 'Le escribimos nosotros primero, después de que probara el tablero de demostración de Power KPI. Este fue el mensaje que recibió: «{primer_contacto}». Tu objetivo es retomarlo: saluda por su nombre si lo sabes, pregúntale qué le pareció el demo y ofrécele las dos salidas del mensaje —que le cuentes cómo armar el suyo con sus propios datos, o agendar una reunión corta—. Si responde solo con un saludo, no preguntes «¿en qué te puedo ayudar?»: recuérdale en una frase por qué le escribes y hazle esa pregunta. Cuando quiera la reunión, propón horarios.',
 50),
('directo', 'Directo (sin origen conocido)', '',
 '',
 90)
ON CONFLICT (tenant_id, clave) DO NOTHING;

NOTIFY pgrst, 'reload schema';
COMMIT;
