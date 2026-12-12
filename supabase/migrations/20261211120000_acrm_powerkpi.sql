-- El canal «PowerKpi» del ACRM: los leads de la app de Power KPI.
--
-- Power KPI (app.powerkpi.pe) es un segundo despliegue de Nexus, y sus leads no son los del demo de
-- Lima Retail ni los del auditor: son quien se registra para ver el tablero de demostración de
-- Power KPI y quien, ya dentro, crea su propio tablero. Hasta hoy esos leads se habrían mezclado
-- con el canal `nexus_demo` o no habrían llegado. Esta migración abre el séptimo canal,
-- 'nexus_powerkpi', y enseña a la función de ingesta de Nexus a escribirlo con el origen
-- `powerkpi`.
--
-- Cambia tres cosas y nada más:
--   1. el CHECK de `lr_acrm_capturas.canal` admite 'nexus_powerkpi';
--   2. `private.lr_acrm_nexus_captura` traduce el origen `powerkpi` a ese canal;
--   3. `lr_acrm_marcador` cuenta el canal nuevo (copia de la de 20261127090000 con un canal más).
--
-- Lo que NO cambia, y conviene no deshacer: la clave de un lead sigue siendo `nx:<correo>` y un
-- correo que ya estaba en el ACRM por otro canal NO se duplica ni cambia de canal. Quien ya estaba
-- por LinkedIn y luego crea un tablero en Power KPI sigue siendo de LinkedIn, con la visita nueva
-- en su ficha; el canal es el origen de verdad de la persona, no el último sitio donde estuvo.
--
-- `public.lr_acrm_captura_externa` no se toca: sigue comprobando la clave de ingesta y llamando a
-- la función privada. La clave tampoco cambia, así que Nexus no necesita nada nuevo en su config.
--
-- Se ejecuta entera en el SQL Editor de Supabase —o con el workflow «Aplicar una migración»— y
-- es idempotente.
BEGIN;

DO $requisitos$
BEGIN
 IF to_regprocedure('private.lr_acrm_nexus_captura(jsonb)') IS NULL THEN
  RAISE EXCEPTION 'Falta private.lr_acrm_nexus_captura. Esta migración va después de 20261127090000.';
 END IF;
END $requisitos$;

-- ── 1. El séptimo canal ────────────────────────────────────────────────────
ALTER TABLE public.lr_acrm_capturas DROP CONSTRAINT IF EXISTS lr_acrm_capturas_canal_check;
ALTER TABLE public.lr_acrm_capturas ADD CONSTRAINT lr_acrm_capturas_canal_check
 CHECK (canal IN ('linkedin','meta_whatsapp','directo','ads_library','nexus_demo','nexus_auditoria','nexus_powerkpi'));

-- ── 2. El origen que escribe Nexus ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.lr_acrm_nexus_captura(p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_canal text; v_correo text; v_nombre text; v_empresa text; v_consulta text;
 v_web text; v_clave text; v_existe boolean;
BEGIN
 v_canal:=CASE lower(btrim(coalesce(p_datos->>'origen','')))
  WHEN 'demo' THEN 'nexus_demo' WHEN 'auditoria' THEN 'nexus_auditoria'
  WHEN 'powerkpi' THEN 'nexus_powerkpi' ELSE '' END;
 IF v_canal='' THEN
  RAISE EXCEPTION 'El origen tiene que ser demo, auditoria o powerkpi: %',coalesce(p_datos->>'origen','');
 END IF;
 v_correo:=left(lower(btrim(coalesce(p_datos->>'correo',''))),200);
 IF v_correo !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
  RAISE EXCEPTION 'El lead tiene que traer un correo: %',v_correo;
 END IF;
 -- El nombre llega de un formulario de otra aplicación: se le quitan los espacios de más, que
 -- en la tabla maestra se ven como un error de la agencia y no de quien lo escribió.
 v_nombre:=left(btrim(regexp_replace(coalesce(p_datos->>'nombre',''),'\s+',' ','g')),300);
 v_empresa:=left(btrim(coalesce(p_datos->>'empresa','')),200);
 v_consulta:=left(btrim(coalesce(p_datos->>'consulta','')),2000);
 v_web:=regexp_replace(btrim(coalesce(p_datos->>'web','')),'/+$','');
 IF v_web<>'' AND v_web !~* '^https?://' THEN v_web:='https://'||v_web; END IF;
 v_web:=left(v_web,300);

 -- Si ese correo ya está en el ACRM, el lead es ese: no se crea otro. La más antigua manda, para
 -- que dos llamadas seguidas no elijan filas distintas.
 SELECT x.clave INTO v_clave FROM public.lr_acrm_capturas x
  WHERE x.correo=v_correo ORDER BY x.capturado_en, x.clave LIMIT 1;
 IF v_clave IS NULL THEN v_clave:='nx:'||v_correo; END IF;
 SELECT EXISTS(SELECT 1 FROM public.lr_acrm_capturas WHERE clave=v_clave) INTO v_existe;

 INSERT INTO public.lr_acrm_capturas(clave,canal,nombre,capturado_en,consulta,empresa,web,correo)
 VALUES(v_clave,v_canal,coalesce(nullif(v_nombre,''),v_correo),now(),v_consulta,v_empresa,v_web,v_correo)
 ON CONFLICT(clave) DO UPDATE SET
  -- Su origen es el de verdad: ni el canal ni la fecha de captura se tocan.
  nombre=CASE WHEN v_nombre<>'' AND lr_acrm_capturas.nombre IN ('',v_correo)
              THEN v_nombre ELSE lr_acrm_capturas.nombre END,
  -- La segunda visita se añade en otra línea; la misma, no se repite.
  consulta=CASE
   WHEN v_consulta='' THEN lr_acrm_capturas.consulta
   WHEN lr_acrm_capturas.consulta='' THEN v_consulta
   WHEN position(v_consulta IN lr_acrm_capturas.consulta)>0 THEN lr_acrm_capturas.consulta
   ELSE left(lr_acrm_capturas.consulta||E'\n'||v_consulta,2000) END,
  empresa=CASE WHEN lr_acrm_capturas.empresa='' THEN excluded.empresa ELSE lr_acrm_capturas.empresa END,
  web=CASE WHEN lr_acrm_capturas.web='' THEN excluded.web ELSE lr_acrm_capturas.web END,
  correo=CASE WHEN lr_acrm_capturas.correo='' THEN excluded.correo ELSE lr_acrm_capturas.correo END;

 RETURN jsonb_build_object('ok',true,'clave',v_clave,'canal',
  (SELECT canal FROM public.lr_acrm_capturas WHERE clave=v_clave),'nuevo',NOT v_existe);
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_nexus_captura(jsonb) FROM PUBLIC,anon,authenticated;

-- ── 3. El marcador cuenta el canal nuevo ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.lr_acrm_marcador(p_mes date) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
WITH limites AS (
 SELECT date_trunc('month',p_mes)::date AS inicio,(date_trunc('month',p_mes)+interval '1 month')::date AS fin,
 (now() AT TIME ZONE 'America/Lima')::date AS hoy
), rango AS (
 SELECT (inicio::timestamp AT TIME ZONE 'America/Lima') AS desde,(fin::timestamp AT TIME ZONE 'America/Lima') AS hasta,hoy FROM limites
), vivos AS (
 SELECT e.*,x.canal FROM public.lr_acrm_embudo e JOIN public.lr_acrm_capturas x ON x.clave=e.captura
), canales AS (
 SELECT c.canal,
  count(*) FILTER(WHERE v.contactado_en>=r.desde AND v.contactado_en<r.hasta)::int AS contactados,
  count(*) FILTER(WHERE v.respondio_en>=r.desde AND v.respondio_en<r.hasta)::int AS respondieron,
  count(*) FILTER(WHERE v.cotizado_en>=r.desde AND v.cotizado_en<r.hasta)::int AS cotizados,
  count(*) FILTER(WHERE v.etapa='ganado' AND v.cerrado_en>=r.desde AND v.cerrado_en<r.hasta)::int AS ganados,
  count(*) FILTER(WHERE v.etapa='perdido' AND v.cerrado_en>=r.desde AND v.cerrado_en<r.hasta)::int AS perdidos,
  coalesce(sum(v.monto) FILTER(WHERE v.etapa='ganado' AND v.cerrado_en>=r.desde AND v.cerrado_en<r.hasta),0)::numeric AS monto_ganado,
  coalesce(sum(v.monto) FILTER(WHERE v.cotizado_en>=r.desde AND v.cotizado_en<r.hasta),0)::numeric AS monto_cotizado,
  count(*) FILTER(WHERE v.etapa='nuevo')::int AS sin_tocar
 FROM (SELECT unnest(ARRAY['linkedin','meta_whatsapp','directo','ads_library','nexus_demo','nexus_auditoria','nexus_powerkpi']) AS canal) c
 CROSS JOIN rango r LEFT JOIN vivos v ON v.canal=c.canal
 GROUP BY c.canal
), dias AS (
 SELECT m.autor,(m.enviado_en AT TIME ZONE 'America/Lima')::date AS dia
 FROM public.lr_acrm_mensajes m WHERE m.direccion='enviado' AND m.autor IS NOT NULL
 GROUP BY 1,2
), tramos AS (
 SELECT autor,dia,dia-(row_number() OVER(PARTITION BY autor ORDER BY dia))::int AS grupo FROM dias
), rachas AS (
 SELECT t.autor,max(t.dia) AS fin,count(*)::int AS largo FROM tramos t GROUP BY t.autor,t.grupo
), personas AS (
 SELECT p.usuario_id,p.nombre,
  coalesce(count(m.id) FILTER(WHERE m.enviado_en>=r.desde AND m.enviado_en<r.hasta),0)::int AS mensajes,
  coalesce(count(DISTINCT m.captura) FILTER(WHERE m.enviado_en>=r.desde AND m.enviado_en<r.hasta),0)::int AS prospectos,
  coalesce((SELECT max(largo) FROM rachas ra WHERE ra.autor=p.usuario_id AND ra.fin>=r.hoy-1),0)::int AS racha,
  (SELECT max(dia) FROM dias d WHERE d.autor=p.usuario_id) AS ultimo_dia
 FROM public.lr_pros_colaboradores p CROSS JOIN rango r
 LEFT JOIN public.lr_acrm_mensajes m ON m.autor=p.usuario_id AND m.direccion='enviado'
 WHERE p.activo GROUP BY p.usuario_id,p.nombre,r.desde,r.hasta,r.hoy
), cierres AS (
 SELECT e.actualizado_por AS usuario,
  count(*) FILTER(WHERE e.etapa='cotizado' AND e.cotizado_en>=r.desde AND e.cotizado_en<r.hasta)::int AS cotizados,
  count(*) FILTER(WHERE e.etapa='ganado' AND e.cerrado_en>=r.desde AND e.cerrado_en<r.hasta)::int AS ganados
 FROM public.lr_acrm_embudo e CROSS JOIN rango r WHERE e.actualizado_por IS NOT NULL GROUP BY e.actualizado_por
)
SELECT jsonb_build_object(
 'mes',to_char(date_trunc('month',p_mes),'YYYY-MM'),
 'canales',(SELECT coalesce(jsonb_agg(to_jsonb(canales) ORDER BY canal),'[]'::jsonb) FROM canales),
 'personas',(SELECT coalesce(jsonb_agg(to_jsonb(personas)||jsonb_build_object(
   'cotizados',coalesce((SELECT cotizados FROM cierres WHERE usuario=personas.usuario_id),0),
   'ganados',coalesce((SELECT ganados FROM cierres WHERE usuario=personas.usuario_id),0))
   ORDER BY personas.mensajes DESC,personas.nombre),'[]'::jsonb) FROM personas)
);
$fn$;

COMMIT;

NOTIFY pgrst, 'reload schema';
