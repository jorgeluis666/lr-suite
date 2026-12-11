-- LR Suite: lista unificada de contactos LinkedIn para miembros autorizados.
-- Conserva aportes separados por usuario e historial de cargas.
BEGIN;

CREATE TABLE IF NOT EXISTS public.lr_pros_colaboradores (
  usuario_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  nombre text NOT NULL CHECK(length(nombre) BETWEEN 2 AND 100),
  activo boolean NOT NULL DEFAULT true,
  administrador boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.lr_pros_colaboradores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lr_pros_colaboradores FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.lr_pros_colaboradores TO authenticated;

INSERT INTO public.lr_pros_colaboradores(usuario_id,nombre,activo,administrador)
SELECT u.id,CASE lower(u.email)
 WHEN 'jorgeluis@limaretail.com' THEN 'Jorge Luis'
 WHEN 'diegomachuca@limaretail.com' THEN 'Diego'
 END,true,true
FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL
 AND lower(u.email) IN ('jorgeluis@limaretail.com','diegomachuca@limaretail.com')
ON CONFLICT (usuario_id) DO UPDATE SET
 nombre=EXCLUDED.nombre,activo=true,administrador=true;

-- La puerta propia del CRM: estar activo en lr_pros_colaboradores con el correo confirmado. La
-- usan las políticas de lr_acrm_*, lr_demo_*, los contactos propios y veintitrés migraciones más,
-- así que lo que se le añada aquí vale para todas ellas de golpe.
--
-- Desde el 10-12-2026 pide además el módulo: estar en el equipo del CRM no es tenerlo marcado, y
-- `modulos` tiene que decidir lo que se puede pedir y no solo lo que se dibuja. Es el único sitio
-- donde se define esta función; supabase/migrations/20261210120000_permisos_por_modulo.sql la deja
-- igual en la base que ya está en marcha.
CREATE OR REPLACE FUNCTION public.lr_pros_usuario_habilitado()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $fn$
 SELECT EXISTS (
 SELECT 1 FROM public.lr_pros_colaboradores m
 JOIN auth.users u ON u.id=m.usuario_id
 WHERE m.usuario_id=(SELECT auth.uid()) AND m.activo
 AND u.email_confirmed_at IS NOT NULL
 ) AND public.lr_suite_tiene_modulo('prospeccion');
$fn$;
REVOKE ALL ON FUNCTION public.lr_pros_usuario_habilitado() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lr_pros_usuario_habilitado() TO authenticated;

DROP POLICY IF EXISTS lr_pros_colaboradores_lectura ON public.lr_pros_colaboradores;
CREATE POLICY lr_pros_colaboradores_lectura ON public.lr_pros_colaboradores
 FOR SELECT TO authenticated USING ((SELECT public.lr_pros_usuario_habilitado()));

DROP POLICY IF EXISTS lr_pros_contactos_propios_solo_dueno ON public.lr_pros_contactos_propios;
DROP POLICY IF EXISTS lr_pros_contactos_propios_equipo ON public.lr_pros_contactos_propios;
CREATE POLICY lr_pros_contactos_propios_equipo ON public.lr_pros_contactos_propios
 FOR SELECT TO authenticated USING ((SELECT public.lr_pros_usuario_habilitado()));

DROP POLICY IF EXISTS lr_pros_cargas_propias_solo_dueno ON public.lr_pros_cargas_propias;
DROP POLICY IF EXISTS lr_pros_cargas_propias_usuario ON public.lr_pros_cargas_propias;
CREATE POLICY lr_pros_cargas_propias_usuario ON public.lr_pros_cargas_propias
 FOR SELECT TO authenticated USING (
 usuario_id=(SELECT auth.uid()) AND (SELECT public.lr_pros_usuario_habilitado()));

-- La importación incremental pasa de la puerta de la Suite a la del CRM. Se hace leyendo su
-- definición y no reescribiéndola aquí, para no tener dos copias de un cuerpo de 200 líneas.
--
-- Las tres formas que puede tener ya: la del archivo que la crea
-- (prospeccion-conexiones-propias-v1.sql, que desde el 10-12-2026 pide el módulo), la de antes de
-- esa fecha, y la que deja este mismo archivo cuando ya se ejecutó. La tercera es la que faltaba:
-- reinstalar el módulo sobre una base donde esto ya había corrido paraba con «cambió el guard»
-- aunque no hubiera cambiado nada.
DO $fix$
DECLARE v_original text;v_new text;
 v_con_modulo constant text:='NOT (public.is_lr_suite_pending_user() and public.lr_suite_tiene_modulo(''prospeccion''))';
BEGIN
 v_original:=pg_get_functiondef('public.lr_pros_importar_mis_contactos(jsonb)'::regprocedure);
 IF v_original IS NULL THEN RAISE EXCEPTION 'No existe importación incremental'; END IF;
 IF strpos(v_original,'lr_pros_usuario_habilitado')>0 THEN
   RAISE NOTICE 'la importación incremental ya pasa por la puerta del CRM';
 ELSIF strpos(v_original,v_con_modulo)>0 THEN
   EXECUTE replace(v_original,v_con_modulo,'NOT public.lr_pros_usuario_habilitado()');
 ELSIF strpos(v_original,'NOT public.is_lr_suite_pending_user()')>0 THEN
   EXECUTE replace(v_original,'NOT public.is_lr_suite_pending_user()','NOT public.lr_pros_usuario_habilitado()');
 ELSE
   RAISE EXCEPTION 'Cambió el guard de importación, no se modifica automáticamente';
 END IF;
END $fix$;
REVOKE ALL ON FUNCTION public.lr_pros_importar_mis_contactos(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lr_pros_importar_mis_contactos(jsonb) TO authenticated;

CREATE OR REPLACE VIEW public.lr_pros_contactos_unificados
WITH (security_invoker=true) AS
WITH registros AS (
 SELECT c.id,c.usuario_id,c.linkedin_url,c.nombre,c.apellido,
 c.empresa,c.cargo,c.ubicacion,c.peru_verificado,c.actualizado_en,
 COALESCE('li:'||c.linkedin_url,c.clave) AS identidad,
 m.nombre AS aportador
 FROM public.lr_pros_contactos_propios c
 JOIN public.lr_pros_colaboradores m ON m.usuario_id=c.usuario_id
 WHERE m.activo
),
marcados AS (
 SELECT registros.*,
 ROW_NUMBER() OVER(PARTITION BY identidad
 ORDER BY (CASE WHEN nullif(empresa,'') IS NOT NULL THEN 1 ELSE 0 END
   +CASE WHEN nullif(cargo,'') IS NOT NULL THEN 1 ELSE 0 END
   +CASE WHEN nullif(ubicacion,'') IS NOT NULL THEN 1 ELSE 0 END) DESC,
 actualizado_en DESC,id) AS numero
 FROM registros
),
aportantes AS (
 SELECT identidad,COUNT(DISTINCT usuario_id)::int AS cantidad_fuentes,
 STRING_AGG(DISTINCT aportador,', ' ORDER BY aportador) AS aportado_por
 FROM registros GROUP BY identidad
)
SELECT m.id,m.nombre,m.apellido,m.empresa,m.cargo,m.linkedin_url,m.ubicacion,
 m.peru_verificado,m.actualizado_en,a.aportado_por,a.cantidad_fuentes
FROM marcados m JOIN aportantes a ON a.identidad=m.identidad
WHERE m.numero=1;
REVOKE ALL ON public.lr_pros_contactos_unificados FROM PUBLIC,anon;
GRANT SELECT ON public.lr_pros_contactos_unificados TO authenticated;

CREATE OR REPLACE FUNCTION public.lr_pros_autorizar_colaborador(
 p_email text,p_nombre text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth','pg_temp'
AS $fn$
DECLARE v_user uuid;v_email text:=lower(btrim(p_email));
BEGIN
 IF (SELECT COUNT(*) FROM public.lr_pros_colaboradores
     WHERE usuario_id=auth.uid() AND activo AND administrador)<>1 THEN
  RAISE EXCEPTION 'Solo un administrador puede agregar participantes' USING ERRCODE='42501';
 END IF;
 IF v_email IS NULL OR length(v_email)>254 OR length(coalesce(p_nombre,'')) NOT BETWEEN 2 AND 100 THEN
  RAISE EXCEPTION 'Email o nombre no válidos';
 END IF;
 SELECT u.id INTO v_user FROM auth.users u
 WHERE lower(u.email)=v_email AND u.email_confirmed_at IS NOT NULL;
 IF v_user IS NULL THEN RAISE EXCEPTION 'La cuenta debe existir y tener correo confirmado'; END IF;
 INSERT INTO public.lr_pros_colaboradores(usuario_id,nombre,activo,administrador)
 VALUES (v_user,btrim(p_nombre),true,false)
 ON CONFLICT(usuario_id) DO UPDATE SET nombre=EXCLUDED.nombre,activo=true;
 RETURN jsonb_build_object('status','authorized','usuario_id',v_user);
END $fn$;
REVOKE ALL ON FUNCTION public.lr_pros_autorizar_colaborador(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lr_pros_autorizar_colaborador(text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;