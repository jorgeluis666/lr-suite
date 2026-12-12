-- El primer mensaje de WhatsApp a quien se registra en el demo de Power KPI.
--
-- Power KPI pide ahora el teléfono en el formulario del demo, junto a una casilla («Acepto que
-- Agencia Lima Retail me escriba por WhatsApp»). Con el teléfono y la casilla marcada, el lead cae
-- al CRM y el agente le escribe solo: una plantilla aprobada por Meta que le dice quién escribe y
-- por qué, y que abre la ventana de 24 horas para que el agente conteste lo que responda.
--
-- No es una tanda hecha a mano, pero se construye con las piezas de las tandas
-- (20261201120000): una tanda permanente cuyos destinos nacen ya aprobados, porque la aprobación es
-- el consentimiento de la propia persona. Se reutilizan sus frenos —no escribirle a quien ya escribió,
-- el tope de intentos y de espera— y su forma de dejar el texto enviado en el hilo del lead. Lo que
-- se añade es lo propio de un envío automático:
--   · un interruptor, APAGADO de fábrica. Nada sale hasta que alguien lo enciende, y eso solo
--     tiene sentido cuando la plantilla ya está aprobada en Meta;
--   · que el mensaje caduque: si pasan 48 horas desde el registro sin salir (interruptor apagado,
--     plantilla pendiente, un fallo), ya no sale. Escribirle a alguien a los cuatro días de haber
--     pedido el demo es otra cosa y no es lo que consintió;
--   · un tope por día, para que un pico de altas no suelte cien plantillas de golpe y haga que
--     WhatsApp limite el número;
--   · la evidencia del consentimiento (cuándo y dónde se dio) guardada en el destino.
--
-- Y una decisión de fondo: el lead de Power KPI que trae teléfono entra al CRM con la clave
-- `wa:<número del negocio>:<teléfono>`, la misma que reconstruye el webhook de WhatsApp cuando esa
-- persona escribe. Así lo que conteste cae en SU ficha, con su canal «PowerKpi», en lugar de abrir
-- una segunda ficha «directo» de la misma persona. Quien ya estaba en el ACRM —por correo o por
-- teléfono— conserva su ficha y su canal, como siempre.
--
-- Y una etiqueta de origen dentro del canal PowerKpi: `subcanal`, 'demo' para quien solo vio el
-- tablero de demostración y 'tablero' para quien ya creó el suyo. Nexus la manda con cada lead
-- (`etiqueta`) y el CRM la muestra junto al origen («PowerKpi · Demo»). No es una de las etiquetas
-- de estado de 20261201160000, que son una por lead y las mueven reglas de envío: esto es de dónde
-- viene la persona, y 'tablero' nunca vuelve a 'demo' (quien creó un tablero ya vio el demo).
--
-- Lo que NO hace: no envía nada por sí misma. El envío lo hace la Edge Function acrm-primer-contacto,
-- que dispara pg_cron (20261212121000). Esta migración solo prepara la cola.
--
-- Se aplica con el workflow «Aplicar una migración» y es idempotente.
BEGIN;

DO $requisitos$
BEGIN
 IF to_regclass('public.lr_acrm_tandas') IS NULL THEN
  RAISE EXCEPTION 'Faltan las tandas del ACRM. Esta migración va después de 20261201120000.';
 END IF;
 IF to_regprocedure('private.lr_acrm_tel(text)') IS NULL THEN
  RAISE EXCEPTION 'Falta private.lr_acrm_tel (viene con 20261201120000).';
 END IF;
 IF to_regprocedure('private.lr_acrm_nexus_captura(jsonb)') IS NULL THEN
  RAISE EXCEPTION 'Falta private.lr_acrm_nexus_captura. Esta migración va después de 20261211120000.';
 END IF;
 -- Los mensajes del agente van sin autor y con origen 'agente'; esa regla llega con el bot de WhatsApp.
 IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='public' AND p.proname='lr_acrm_bot_respondio') THEN
  RAISE EXCEPTION 'Falta el bot de WhatsApp del ACRM. Esta migración va después de 20261110090000.';
 END IF;
END $requisitos$;

-- ── 0. El subcanal ─────────────────────────────────────────────────────────
ALTER TABLE public.lr_acrm_capturas
 ADD COLUMN IF NOT EXISTS subcanal text NOT NULL DEFAULT '';
ALTER TABLE public.lr_acrm_capturas DROP CONSTRAINT IF EXISTS lr_acrm_capturas_subcanal_check;
ALTER TABLE public.lr_acrm_capturas ADD CONSTRAINT lr_acrm_capturas_subcanal_check
 CHECK (subcanal IN ('','demo','tablero'));

-- ── 1. La evidencia del consentimiento ─────────────────────────────────────
ALTER TABLE public.lr_acrm_tanda_destinos
 ADD COLUMN IF NOT EXISTS consentimiento_en timestamptz,
 ADD COLUMN IF NOT EXISTS consentimiento_fuente text NOT NULL DEFAULT '' CHECK(length(consentimiento_fuente) <= 200);

-- ── 2. La configuración: una sola fila ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.lr_acrm_primer_contacto_config(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 -- APAGADO de fábrica. Encenderlo: UPDATE public.lr_acrm_primer_contacto_config SET activo = true;
 activo boolean NOT NULL DEFAULT false,
 tanda uuid REFERENCES public.lr_acrm_tandas(id),
 -- El identificador del número de WhatsApp del negocio, para la clave del lead. Vacío: se deduce de
 -- los leads de WhatsApp que ya hay (el último con número real).
 phone_id text NOT NULL DEFAULT '' CHECK(phone_id ~ '^[0-9]{0,30}$'),
 tope_diario integer NOT NULL DEFAULT 30 CHECK(tope_diario BETWEEN 1 AND 200),
 vigencia_horas integer NOT NULL DEFAULT 48 CHECK(vigencia_horas BETWEEN 1 AND 720)
);
ALTER TABLE public.lr_acrm_primer_contacto_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lr_acrm_primer_contacto_config_leer ON public.lr_acrm_primer_contacto_config;
CREATE POLICY lr_acrm_primer_contacto_config_leer ON public.lr_acrm_primer_contacto_config
 FOR SELECT TO authenticated USING (public.lr_pros_usuario_habilitado());
GRANT SELECT ON public.lr_acrm_primer_contacto_config TO authenticated;

-- La tanda permanente. Solo se crea si aún no hay configuración: repetir la migración no abre otra.
-- La plantilla es la que Meta apruebe; el nombre de abajo es el que se le pide al crearla y se cambia
-- con un UPDATE si Meta la acepta con otro.
DO $semilla$
DECLARE v_tanda uuid;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.lr_acrm_primer_contacto_config) THEN
  INSERT INTO public.lr_acrm_tandas(nombre, segmento, plantilla, idioma, estado, tope_intentos, espera_dias)
  VALUES ('Power KPI · primer contacto', '', 'pk_primer_contacto', 'es', 'enviando', 3, 21)
  RETURNING id INTO v_tanda;
  INSERT INTO public.lr_acrm_primer_contacto_config(tanda) VALUES (v_tanda);
 END IF;
END $semilla$;

-- El identificador del número: el configurado o, si no hay, el del lead de WhatsApp más reciente con
-- un número de verdad (`wa:0:…` es el que inventan las tandas cuando no había lead).
CREATE OR REPLACE FUNCTION private.lr_acrm_primer_contacto_phone_id() RETURNS text
LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT coalesce(
  (SELECT nullif(c.phone_id,'') FROM public.lr_acrm_primer_contacto_config c),
  (SELECT split_part(x.clave,':',2) FROM public.lr_acrm_capturas x
   WHERE x.clave ~ '^wa:[0-9]{5,30}:[0-9]+$' ORDER BY x.capturado_en DESC LIMIT 1),
  '');
$fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_primer_contacto_phone_id() FROM PUBLIC, anon, authenticated;

-- ── 3. La captura de Nexus recibe el teléfono y el consentimiento ──────────
-- Misma función de 20261211120000 con tres cosas más:
--   · el teléfono se guarda en el lead (solo dígitos, con el 51 de los celulares de nueve);
--   · si trae teléfono y no había lead por correo, se busca por teléfono antes de crear uno, y el
--     que se crea lleva la clave de WhatsApp (ver arriba);
--   · con la casilla marcada y el origen Power KPI, el lead entra en la cola del primer mensaje.
-- La función devuelve además `primer_contacto`: true si quedó en cola, para que Nexus lo registre.
CREATE OR REPLACE FUNCTION private.lr_acrm_nexus_captura(p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_canal text; v_correo text; v_nombre text; v_empresa text; v_consulta text;
 v_web text; v_clave text; v_existe boolean; v_tel text; v_pid text; v_consiente boolean;
 v_pila text; v_tanda uuid; v_cola boolean := false; v_n int; v_sub text;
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
 v_nombre:=left(btrim(regexp_replace(coalesce(p_datos->>'nombre',''),'\s+',' ','g')),300);
 v_empresa:=left(btrim(coalesce(p_datos->>'empresa','')),200);
 v_consulta:=left(btrim(coalesce(p_datos->>'consulta','')),2000);
 v_web:=regexp_replace(btrim(coalesce(p_datos->>'web','')),'/+$','');
 IF v_web<>'' AND v_web !~* '^https?://' THEN v_web:='https://'||v_web; END IF;
 v_web:=left(v_web,300);
 v_tel:=private.lr_acrm_tel(p_datos->>'telefono');
 v_consiente:=lower(btrim(coalesce(p_datos->>'consentimiento_whatsapp',''))) IN ('true','t','1','si','sí');
 v_sub:=lower(btrim(coalesce(p_datos->>'etiqueta','')));
 IF v_sub NOT IN ('demo','tablero') THEN v_sub:=''; END IF;

 -- Si ese correo ya está en el ACRM, el lead es ese: no se crea otro. La más antigua manda, para
 -- que dos llamadas seguidas no elijan filas distintas.
 SELECT x.clave INTO v_clave FROM public.lr_acrm_capturas x
  WHERE x.correo=v_correo ORDER BY x.capturado_en, x.clave LIMIT 1;
 -- Sin lead por correo pero con teléfono: puede que esa persona ya hubiera escrito por WhatsApp.
 IF v_clave IS NULL AND v_tel<>'' THEN
  v_clave:=private.lr_acrm_tanda_captura(v_tel);
 END IF;
 IF v_clave IS NULL THEN
  v_pid:=private.lr_acrm_primer_contacto_phone_id();
  v_clave:=CASE WHEN v_tel<>'' AND v_pid<>'' THEN 'wa:'||v_pid||':'||v_tel ELSE 'nx:'||v_correo END;
 END IF;
 SELECT EXISTS(SELECT 1 FROM public.lr_acrm_capturas WHERE clave=v_clave) INTO v_existe;

 INSERT INTO public.lr_acrm_capturas(clave,canal,nombre,capturado_en,consulta,empresa,web,correo,telefono)
 VALUES(v_clave,v_canal,coalesce(nullif(v_nombre,''),v_correo),now(),v_consulta,v_empresa,v_web,v_correo,v_tel)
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
  correo=CASE WHEN lr_acrm_capturas.correo='' THEN excluded.correo ELSE lr_acrm_capturas.correo END,
  telefono=CASE WHEN coalesce(lr_acrm_capturas.telefono,'')='' THEN excluded.telefono ELSE lr_acrm_capturas.telefono END;

 -- La etiqueta de origen, solo en el canal PowerKpi (un lead de LinkedIn que además crea un tablero
 -- sigue siendo de LinkedIn y no se etiqueta). 'tablero' gana y no se deshace; 'demo' solo rellena.
 IF v_sub<>'' THEN
  UPDATE public.lr_acrm_capturas SET subcanal=CASE WHEN v_sub='tablero' OR subcanal='' THEN v_sub ELSE subcanal END
   WHERE clave=v_clave AND canal='nexus_powerkpi';
 END IF;

 -- La cola del primer mensaje. Solo el origen Power KPI, solo con teléfono, solo con la casilla
 -- marcada y solo con un nombre al que saludar: Meta no acepta una variable vacía, y un correo no es
 -- un nombre. Una persona, un mensaje: el mismo teléfono no entra dos veces en la tanda.
 IF v_canal='nexus_powerkpi' AND v_tel<>'' AND v_consiente THEN
  v_pila:=left(split_part(v_nombre,' ',1),40);
  SELECT tanda INTO v_tanda FROM public.lr_acrm_primer_contacto_config;
  IF v_tanda IS NOT NULL AND v_pila<>'' THEN
   INSERT INTO public.lr_acrm_tanda_destinos(tanda,telefono,nombre,frase,captura,estado,huella,
    aprobado_en,consentimiento_en,consentimiento_fuente)
   SELECT v_tanda,v_tel,v_pila,'',v_clave,'aprobado',
    private.lr_acrm_tanda_huella(t.plantilla,v_pila,''),now(),now(),'formulario del demo de Power KPI'
   FROM public.lr_acrm_tandas t WHERE t.id=v_tanda
   ON CONFLICT(tanda,telefono) DO NOTHING;
   GET DIAGNOSTICS v_n = ROW_COUNT;
   v_cola := v_n > 0;
  END IF;
 END IF;

 RETURN jsonb_build_object('ok',true,'clave',v_clave,'canal',
  (SELECT canal FROM public.lr_acrm_capturas WHERE clave=v_clave),'nuevo',NOT v_existe,
  'primer_contacto',v_cola);
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_nexus_captura(jsonb) FROM PUBLIC,anon,authenticated;

-- ── 4. A quién le toca ahora ───────────────────────────────────────────────
-- La Edge Function llama a esto y no a lr_acrm_tanda_siguiente: antes de entregar un destino aplica
-- lo que es propio del envío automático (interruptor, caducidad, tope diario y ventana abierta) y
-- después deja que decidan los frenos de siempre. Devuelve null cuando no hay nadie o no toca.
CREATE OR REPLACE FUNCTION private.lr_acrm_primer_contacto_siguiente() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c public.lr_acrm_primer_contacto_config%rowtype; v_hoy int;
BEGIN
 SELECT * INTO c FROM public.lr_acrm_primer_contacto_config;
 IF c.tanda IS NULL OR NOT c.activo THEN RETURN NULL; END IF;

 -- Lo que lleva demasiado esperando ya no sale, y queda dicho por qué.
 UPDATE public.lr_acrm_tanda_destinos
 SET estado='frenado', motivo='pasaron más de '||c.vigencia_horas||' horas desde que se registró'
 WHERE tanda=c.tanda AND estado='aprobado'
   AND aprobado_en < now() - make_interval(hours => c.vigencia_horas);

 -- Si ya le escribió al agente en las últimas 24 horas, la ventana está abierta y el agente puede
 -- contestarle con texto libre: mandarle encima una plantilla de bienvenida sería absurdo.
 UPDATE public.lr_acrm_tanda_destinos d
 SET estado='frenado', motivo='ya le escribió al agente: la ventana está abierta'
 WHERE d.tanda=c.tanda AND d.estado='aprobado' AND d.captura IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.lr_acrm_mensajes m
               WHERE m.captura=d.captura AND m.direccion='recibido'
                 AND m.enviado_en > now() - interval '24 hours');

 SELECT count(*)::int INTO v_hoy FROM public.lr_acrm_tanda_destinos
 WHERE tanda=c.tanda AND estado='enviado'
   AND (enviado_en AT TIME ZONE 'America/Lima')::date = (now() AT TIME ZONE 'America/Lima')::date;
 IF v_hoy >= c.tope_diario THEN RETURN NULL; END IF;

 RETURN private.lr_acrm_tanda_siguiente(c.tanda);
END $fn$;
REVOKE ALL ON FUNCTION private.lr_acrm_primer_contacto_siguiente() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.lr_acrm_primer_contacto_siguiente() TO service_role;

CREATE OR REPLACE FUNCTION public.lr_acrm_primer_contacto_siguiente() RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.lr_acrm_primer_contacto_siguiente();
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_primer_contacto_siguiente() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_primer_contacto_siguiente() TO service_role;

-- ── 4b. Salió ──────────────────────────────────────────────────────────────
-- Como lr_acrm_tanda_enviado, pero el mensaje queda como del agente: nadie del equipo lo escribió ni
-- lo aprobó una persona, y la tabla de mensajes no admite un «enviado» sin autor salvo que sea del
-- agente. En el hilo se ve igual que cualquier otro mensaje del bot, con el texto que recibió la
-- persona.
CREATE OR REPLACE FUNCTION public.lr_acrm_primer_contacto_enviado(p_destino uuid, p_texto text, p_wa text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE d public.lr_acrm_tanda_destinos%rowtype; v_cap text;
BEGIN
 SELECT x.* INTO d FROM public.lr_acrm_tanda_destinos x
  JOIN public.lr_acrm_primer_contacto_config c ON c.tanda=x.tanda
  WHERE x.id=p_destino FOR UPDATE OF x;
 IF d.id IS NULL THEN RAISE EXCEPTION 'Ese destino no es del primer contacto'; END IF;
 IF d.estado='enviado' THEN RETURN jsonb_build_object('ok',true,'repetido',true); END IF;
 v_cap:=coalesce(d.captura, private.lr_acrm_tanda_captura(d.telefono));
 IF v_cap IS NULL THEN RETURN jsonb_build_object('ok',false,'motivo','sin_captura'); END IF;
 INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,autor,origen)
 VALUES(v_cap,'enviado',left(coalesce(nullif(p_texto,''),'(plantilla sin texto)'),4000),now(),NULL,'agente');
 UPDATE public.lr_acrm_tanda_destinos
 SET estado='enviado',enviado_en=now(),captura=v_cap,wa_message_id=left(coalesce(p_wa,''),200),motivo=''
 WHERE id=d.id;
 RETURN jsonb_build_object('ok',true,'captura',v_cap);
END $fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_primer_contacto_enviado(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_primer_contacto_enviado(uuid,text,text) TO service_role;

-- ── 5. Cuántos esperan, sin gastar ninguno ─────────────────────────────────
-- Para que pg_cron no lance el workflow cuando no hay nada que mandar, y para la simulación: el
-- registro de Actions es público, así que de aquí solo salen cifras, nunca teléfonos.
CREATE OR REPLACE FUNCTION public.lr_acrm_primer_contacto_pendientes() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object(
  'activo', c.activo,
  'esperando', (SELECT count(*) FROM public.lr_acrm_tanda_destinos d
                WHERE d.tanda=c.tanda AND d.estado='aprobado'),
  'enviados_hoy', (SELECT count(*) FROM public.lr_acrm_tanda_destinos d
                   WHERE d.tanda=c.tanda AND d.estado='enviado'
                     AND (d.enviado_en AT TIME ZONE 'America/Lima')::date = (now() AT TIME ZONE 'America/Lima')::date),
  'tope_diario', c.tope_diario)
 FROM public.lr_acrm_primer_contacto_config c;
$fn$;
REVOKE ALL ON FUNCTION public.lr_acrm_primer_contacto_pendientes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lr_acrm_primer_contacto_pendientes() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
