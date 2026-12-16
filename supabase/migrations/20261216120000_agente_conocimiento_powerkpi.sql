-- Lo que el agente de WhatsApp sabe de Power KPI.
--
-- El lead que se registra en el demo de Power KPI recibe la plantilla de primer contacto y, si
-- responde, lo atiende el agente de la agencia. Sin estas piezas el agente no sabía qué es Power
-- KPI y desviaba la charla hacia la agencia. Aquí va solo lo confirmado: sin precios, sin
-- resultados prometidos y con las fuentes de datos que hoy se conectan (Meta Ads, Google Ads y
-- hojas de Google; GA4 todavía no).
--
-- Idempotente: cada pieza se inserta solo si no hay otra con el mismo título en ese cliente. Para
-- afinar un texto se edita desde el panel de la Agenda, no repitiendo esta migración.
BEGIN;

INSERT INTO public.lr_suite_agenda_conocimiento (tenant_id, tipo, titulo, contenido, orden, activo)
SELECT public.lr_agente_tenant_cero(), v.tipo, v.titulo, v.contenido, v.orden, true
FROM (VALUES
  ('servicio', 'Power KPI: qué es',
   'Power KPI es una herramienta de Agencia Lima Retail para tener un tablero de control propio, con los datos de tu publicidad y tu negocio en una sola pantalla, sin pedirle el reporte a nadie cada mes. La persona se registra, ve un tablero de demostración y puede armar el suyo con sus propios datos. Se usa desde el navegador, no hay nada que instalar.',
   200),
  ('servicio', 'Para quién es Power KPI',
   'Para dueños de negocio, encargados de marketing y emprendedores que invierten en publicidad (Meta Ads, Google Ads) o venden online y quieren ver en un solo lugar cuánto gastan, qué resultados obtienen y cómo va el mes. No hace falta saber de analítica: el tablero se arma a partir de modelos ya preparados. Hoy se conectan Meta Ads, Google Ads y hojas de Google. Google Analytics 4 todavía no está conectado: si preguntan por GA4 o por analítica web, decir que se está trabajando y que en la llamada se ve qué se puede mostrar hoy con sus datos; no prometer fecha ni que ya viene.',
   201),
  ('faq', 'Power KPI: qué verá en la llamada',
   'En la llamada, de unos 30 minutos, miramos juntos su caso: qué datos tiene hoy y dónde están, qué tablero le serviría y cómo se conectaría. Se va con una idea clara de qué armar primero. No es una presentación de ventas ni lleva compromiso. Atiende Diego, del equipo.',
   202),
  ('objecion', 'Power KPI: ya tengo reportes o no tengo tiempo',
   'Si ya tiene reportes: el tablero no los reemplaza de golpe, los junta. Lo habitual es que los datos estén repartidos entre la plataforma de anuncios, una hoja y algún correo; Power KPI los pone en un mismo lugar y se actualiza solo. Si no tiene tiempo: por eso la llamada es corta y el tablero de demostración ya lo vio. Respuesta corta y proponer la llamada; no insistir con otra explicación.',
   203),
  ('regla', 'Power KPI: lo que no se promete por chat',
   'No dar precios, planes ni descuentos por chat; eso se ve en la llamada. No prometer resultados de ventas ni mejoras de rendimiento: el tablero muestra los datos, no los cambia. No afirmar que se conecta una fuente de datos que no sea Meta Ads, Google Ads u hojas de Google (GA4 no, aún). Si preguntan algo técnico que no está aquí (seguridad, quién ve sus datos, integraciones raras), decir que se lo explica Diego en la llamada y proponer día y hora. Si piden que no les escriban más, respetarlo y despedirse sin insistir.',
   204)
) AS v(tipo, titulo, contenido, orden)
WHERE NOT EXISTS (
  SELECT 1 FROM public.lr_suite_agenda_conocimiento c
  WHERE c.tenant_id = public.lr_agente_tenant_cero() AND c.titulo = v.titulo
);

COMMIT;

NOTIFY pgrst, 'reload schema';
