-- El archivo de cada cotización (PDF o imagen), subido desde «Seguimiento de Cotizaciones».
--
-- Bucket PRIVADO: el repositorio es público y una cotización lleva importes y nombres de clientes.
-- En lr_acrm_cotizaciones.archivo_url se guarda la ruta dentro del bucket, no una URL: las firmadas
-- caducan. Solo las cuentas habilitadas del equipo leen, suben, reemplazan y borran.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('cotizaciones', 'cotizaciones', false, 10485760,
        ARRAY['application/pdf','image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = 10485760,
      allowed_mime_types = ARRAY['application/pdf','image/png','image/jpeg','image/webp'];

DROP POLICY IF EXISTS cotizaciones_archivos_leer ON storage.objects;
CREATE POLICY cotizaciones_archivos_leer ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'cotizaciones' AND public.lr_pros_usuario_habilitado());

DROP POLICY IF EXISTS cotizaciones_archivos_subir ON storage.objects;
CREATE POLICY cotizaciones_archivos_subir ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'cotizaciones' AND public.lr_pros_usuario_habilitado());

DROP POLICY IF EXISTS cotizaciones_archivos_cambiar ON storage.objects;
CREATE POLICY cotizaciones_archivos_cambiar ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'cotizaciones' AND public.lr_pros_usuario_habilitado())
  WITH CHECK (bucket_id = 'cotizaciones' AND public.lr_pros_usuario_habilitado());

DROP POLICY IF EXISTS cotizaciones_archivos_borrar ON storage.objects;
CREATE POLICY cotizaciones_archivos_borrar ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'cotizaciones' AND public.lr_pros_usuario_habilitado());

COMMIT;
