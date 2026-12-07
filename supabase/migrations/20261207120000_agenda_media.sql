-- Imágenes, stickers, notas de voz y documentos en la bandeja de WhatsApp.
--
-- Hasta ahora el hilo era solo texto. Una imagen la bajaba el webhook, se la enseñaba al modelo y
-- tiraba los bytes: en la bandeja quedaba «(imagen)» y nadie podía volver a verla. Una nota de voz
-- ni se bajaba. Un prospecto que manda la captura de su cuenta de anuncios estaba mandándola al
-- vacío.
--
-- DÓNDE VIVEN LOS ARCHIVOS. En un bucket privado de Supabase Storage, «wa-media». Privado y sin
-- políticas a propósito: así solo entran la clave de servicio (las Edge Functions) y las URL
-- firmadas que el panel pide para enseñarlos. La clave anónima es pública por diseño y el
-- repositorio también, así que un bucket público sería publicar las conversaciones de los clientes.
--
-- POR QUÉ UNA COPIA Y NO UN PROXY A META. Meta borra el archivo a los ~30 días y su URL de
-- descarga caduca en minutos, así que un proxy dejaría el hilo roto para atrás y volvería a bajar
-- de Meta en cada vista. La copia se paga una vez. El plan gratuito da 1 GB y cada archivo tiene
-- tope de 4 MB; al ritmo real de la bandeja —unos pocos adjuntos al día, casi todos fotos de
-- menos de 300 KB— eso es holgura de años, así que no hay barrido de limpieza que mantener.

BEGIN;

-- Las columnas del adjunto. El hilo lo lee lr_suite_agenda_chat con un «select *», así que con
-- añadirlas aquí ya llegan a la bandeja sin tocar la función.
--
-- media_ruta es la ruta dentro del bucket, no una URL: una URL firmada caduca y guardarla sería
-- guardar basura. La bandeja pide la firma cuando abre la conversación.
ALTER TABLE public.lr_suite_agenda_mensajes
  ADD COLUMN IF NOT EXISTS media_clase text
    CHECK (media_clase IN ('imagen', 'sticker', 'audio', 'video', 'documento', 'otro')),
  ADD COLUMN IF NOT EXISTS media_ruta text,
  ADD COLUMN IF NOT EXISTS media_mime text,
  ADD COLUMN IF NOT EXISTS media_archivo text,
  ADD COLUMN IF NOT EXISTS media_bytes integer;

COMMENT ON COLUMN public.lr_suite_agenda_mensajes.media_ruta IS
  'Ruta del archivo dentro del bucket privado wa-media. Nunca una URL: las firmadas caducan.';

-- El bucket. 4 MB es el mismo tope que ya aplica el webhook al bajar de Meta; aquí queda también
-- del lado del servidor, para que una subida desde la bandeja no lo pueda saltar.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('wa-media', 'wa-media', false, 4194304)
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = 4194304;

COMMIT;
