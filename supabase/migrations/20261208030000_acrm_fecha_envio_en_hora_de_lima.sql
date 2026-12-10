-- La fecha de envío de una cotización se lee en hora de Lima
--
-- `enviada` es una fecha de calendario: alguien escribe «1 de noviembre». Al convertirla a
-- instante, Postgres usa la zona de la sesión, que en Supabase es UTC, así que quedaba guardada
-- como las 00:00 UTC de ese día. Pero `lr_acrm_marcador` corta los meses en hora de Lima, y
-- noviembre empieza a las 05:00 UTC. Entre medias hay cinco horas en las que una cotización cae
-- en el mes anterior al suyo: la del día 1 nunca contaba en su propio mes, y todas las demás se
-- veían un día antes de lo que decía su ficha.
--
-- Esto lo arregla en el único sitio por donde entra una cotización nueva, private.lr_acrm_operar,
-- que es la misma función de 20261110010000 con las tres conversiones de `enviada` pasadas por un
-- ayudante que la interpreta como día de Lima. `cerrado_en` no se toca: usa now(), que ya es un
-- instante de verdad, no una fecha escrita.
--
-- El repaso del final arregla las filas que escribió el código viejo. **Hoy no hay ninguna**: las
-- 22 cotizaciones vivas tienen hora distinta de medianoche, o sea que su fecha salió de now() y
-- no de una fecha escrita a mano. Va igual, porque esta migración también corre sobre las copias
-- de prueba, donde sí hay filas así, y porque el día que alguien importe cotizaciones con su
-- fecha de envío —que es cuando el fallo muerde— conviene que el repaso ya esté hecho.

BEGIN;

-- ── El ayudante ────────────────────────────────────────────────────────────
-- El instante en que empieza ese día en Lima. STABLE y no IMMUTABLE porque depende de las reglas
-- de zona horaria, que son datos del servidor y pueden cambiar.
CREATE OR REPLACE FUNCTION private.lr_acrm_dia_lima(d date) RETURNS timestamptz
 LANGUAGE sql STABLE SET search_path='' AS $dia$
 SELECT (d::timestamp AT TIME ZONE 'America/Lima')
$dia$;

-- ── La función de siempre, con la fecha bien leída ─────────────────────────
CREATE OR REPLACE FUNCTION private.lr_acrm_operar(p_accion text,p_datos jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_uid uuid:=auth.uid(); r record; c record; a public.lr_acrm_acciones%rowtype; e public.lr_acrm_embudo%rowtype;
 q public.lr_acrm_cotizaciones%rowtype; v_id uuid; n integer:=0; limite integer; fecha date; nueva text; cuando timestamptz; v_clave text;
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501'; END IF;
 IF p_accion='meta' THEN
  fecha:=(p_datos->>'mes')::date;
  INSERT INTO public.lr_acrm_metas(mes,canal,objetivo) VALUES(fecha,p_datos->>'canal',(p_datos->>'objetivo')::int)
  ON CONFLICT(mes,canal) DO UPDATE SET objetivo=EXCLUDED.objetivo;
 ELSIF p_accion='preparar' THEN
  PERFORM pg_catalog.pg_advisory_xact_lock(982431);
  -- Primero los toques de cotización que tocan: son compromisos con alguien que ya pidió precio.
  n:=private.lr_acrm_cotizaciones_al_dia();
  FOR r IN SELECT usuario_id FROM public.lr_pros_colaboradores WHERE activo ORDER BY nombre LOOP
   SELECT greatest(0,5-count(*))::int INTO limite FROM public.lr_acrm_acciones WHERE responsable=r.usuario_id AND estado='pendiente';
   FOR c IN SELECT x.*,o.version AS ov FROM public.lr_acrm_capturas x
    LEFT JOIN public.lr_acrm_contactos o ON o.linkedin_url=substr(x.clave,4)
    WHERE x.canal='linkedin' AND (o.estado IS NULL OR o.estado='asignado') AND (o.responsable IS NULL OR o.responsable=r.usuario_id)
    AND NOT EXISTS(SELECT 1 FROM public.lr_acrm_acciones existente WHERE existente.captura=x.clave AND existente.tipo='primer_contacto')
    ORDER BY x.capturado_en DESC,x.clave LIMIT limite LOOP
     IF c.ov IS NULL THEN PERFORM public.lr_acrm_contactar(substr(c.clave,4),'asignar',r.usuario_id,0); END IF;
     INSERT INTO public.lr_acrm_acciones(captura,responsable,accion,vence_en,tipo)
     VALUES(c.clave,r.usuario_id,'Enviar primer mensaje por LinkedIn',now(),'primer_contacto'); n:=n+1;
   END LOOP;
  END LOOP;
 ELSIF p_accion='crear' THEN
  IF NOT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=(p_datos->>'responsable')::uuid AND activo) THEN RAISE EXCEPTION 'Responsable no habilitado'; END IF;
  INSERT INTO public.lr_acrm_acciones(captura,responsable,accion,vence_en)
  VALUES(p_datos->>'captura',(p_datos->>'responsable')::uuid,p_datos->>'accion',(p_datos->>'vence_en')::timestamptz) RETURNING id INTO v_id;
 ELSIF p_accion IN ('editar','completar') THEN
  SELECT * INTO a FROM public.lr_acrm_acciones WHERE id=(p_datos->>'id')::uuid FOR UPDATE;
  IF a.id IS NULL OR a.version IS DISTINCT FROM (p_datos->>'version')::int OR a.estado<>'pendiente' THEN RAISE EXCEPTION 'La acción cambió. Actualiza la lista.'; END IF;
  IF a.responsable<>v_uid THEN RAISE EXCEPTION 'Solo el responsable puede editar o completar su acción'; END IF;
  IF p_accion='completar' THEN
   IF a.tipo='primer_contacto' THEN RAISE EXCEPTION 'Registra el envío desde la reserva del perfil'; END IF;
   -- Completar un toque de cotización es marcar ese contacto como hecho: lo demás se recalcula.
   IF a.tipo='cotizacion' THEN
    UPDATE public.lr_acrm_cotizaciones SET contactos_hechos=least(8,contactos_hechos+1),
     version=version+1,actualizado_en=now(),actualizado_por=v_uid
    WHERE captura=a.captura AND estado NOT IN ('aprobada','perdida');
   END IF;
   UPDATE public.lr_acrm_acciones SET estado='hecha',completado_en=now(),completado_por=v_uid,version=version+1 WHERE id=a.id;
   IF a.tipo='cotizacion' THEN PERFORM private.lr_acrm_cotizaciones_al_dia(); END IF;
  ELSE
   UPDATE public.lr_acrm_acciones SET accion=p_datos->>'accion',vence_en=(p_datos->>'vence_en')::timestamptz,
    version=version+1,prioridad_ia=NULL,motivo_ia=NULL,ia_en=NULL WHERE id=a.id;
  END IF;
 ELSIF p_accion='mensaje' THEN
  IF NOT EXISTS(SELECT 1 FROM public.lr_acrm_capturas WHERE clave=p_datos->>'captura') THEN RAISE EXCEPTION 'Ese prospecto no existe'; END IF;
  IF coalesce(p_datos->>'direccion','') NOT IN ('enviado','recibido') THEN RAISE EXCEPTION 'La dirección es enviado o recibido'; END IF;
  cuando:=coalesce((p_datos->>'enviado_en')::timestamptz,now());
  IF cuando>now()+interval '5 minutes' THEN RAISE EXCEPTION 'Un mensaje no puede estar fechado en el futuro'; END IF;
  INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,autor,origen)
  VALUES(p_datos->>'captura',p_datos->>'direccion',left(p_datos->>'texto',4000),cuando,
   CASE WHEN p_datos->>'direccion'='enviado' THEN v_uid ELSE NULL END,
   CASE WHEN coalesce(p_datos->>'origen','manual')='agente' THEN 'agente' ELSE 'manual' END)
  RETURNING id INTO v_id;
 -- Guardar una cotización. Si no trae captura, estrena una de canal 'directo'.
 ELSIF p_accion='cotizacion' THEN
  IF coalesce(p_datos->>'id','')='' THEN RAISE EXCEPTION 'La cotización necesita un id'; END IF;
  v_clave:=nullif(p_datos->>'captura','');
  IF v_clave IS NULL THEN
   v_clave:='co:'||(p_datos->>'id');
   INSERT INTO public.lr_acrm_capturas(clave,canal,nombre,capturado_en)
   VALUES(v_clave,'directo',left(coalesce(nullif(p_datos->>'cliente',''),'Cliente sin nombre'),300),
    coalesce(private.lr_acrm_dia_lima((p_datos->>'enviada')::date),now()))
   ON CONFLICT(clave) DO NOTHING;
  ELSIF NOT EXISTS(SELECT 1 FROM public.lr_acrm_capturas WHERE clave=v_clave) THEN
   RAISE EXCEPTION 'Ese prospecto no existe';
  END IF;
  INSERT INTO public.lr_acrm_cotizaciones(id,captura,cliente,contacto,telefono,email,servicio,origen,
   monto,facturado,gastos,estado,enviada,archivo_url,archivo_tipo,desglose,actualizado_por)
  VALUES(p_datos->>'id',v_clave,
   left(coalesce(p_datos->>'cliente',''),300),left(coalesce(p_datos->>'contacto',''),300),
   left(coalesce(p_datos->>'telefono',''),60),left(coalesce(p_datos->>'email',''),200),
   left(coalesce(p_datos->>'servicio',''),300),left(coalesce(p_datos->>'origen',''),60),
   coalesce((p_datos->>'monto')::numeric,0),coalesce((p_datos->>'facturado')::numeric,0),
   coalesce((p_datos->>'gastos')::numeric,0),coalesce(nullif(p_datos->>'estado',''),'enviada'),
   (p_datos->>'enviada')::date,nullif(p_datos->>'archivo_url',''),nullif(p_datos->>'archivo_tipo',''),
   coalesce(p_datos->'desglose','[]'::jsonb),v_uid)
  ON CONFLICT(id) DO UPDATE SET
   cliente=EXCLUDED.cliente,contacto=EXCLUDED.contacto,telefono=EXCLUDED.telefono,email=EXCLUDED.email,
   servicio=EXCLUDED.servicio,origen=EXCLUDED.origen,monto=EXCLUDED.monto,facturado=EXCLUDED.facturado,
   gastos=EXCLUDED.gastos,estado=EXCLUDED.estado,enviada=EXCLUDED.enviada,
   archivo_url=EXCLUDED.archivo_url,archivo_tipo=EXCLUDED.archivo_tipo,desglose=EXCLUDED.desglose,
   version=lr_acrm_cotizaciones.version+1,actualizado_en=now(),actualizado_por=v_uid;
  -- El embudo sigue a la cotización: enviada es «cotizado», aprobada es «ganado».
  SELECT * INTO q FROM public.lr_acrm_cotizaciones WHERE id=p_datos->>'id';
  INSERT INTO public.lr_acrm_embudo(captura,etapa,cotizado_en,cotizacion,monto,actualizado_por)
  VALUES(v_clave,CASE WHEN q.estado='aprobada' THEN 'ganado' WHEN q.estado='perdida' THEN 'perdido' ELSE 'cotizado' END,
   coalesce(private.lr_acrm_dia_lima(q.enviada),now()),q.id,q.monto,v_uid)
  ON CONFLICT(captura) DO UPDATE SET
   etapa=CASE WHEN q.estado='aprobada' THEN 'ganado' WHEN q.estado='perdida' THEN 'perdido'
              WHEN private.lr_acrm_etapa_orden(lr_acrm_embudo.etapa)<3 THEN 'cotizado' ELSE lr_acrm_embudo.etapa END,
   cotizado_en=coalesce(lr_acrm_embudo.cotizado_en,private.lr_acrm_dia_lima(q.enviada),now()),
   cerrado_en=CASE WHEN q.estado IN ('aprobada','perdida') THEN coalesce(lr_acrm_embudo.cerrado_en,now()) ELSE NULL END,
   cotizacion=q.id,monto=q.monto,version=lr_acrm_embudo.version+1,actualizado_en=now(),actualizado_por=v_uid;
  PERFORM private.lr_acrm_cotizaciones_al_dia();
 -- Marcar o desmarcar toques a mano, como hacían los puntos del módulo viejo.
 ELSIF p_accion='cotizacion_toque' THEN
  UPDATE public.lr_acrm_cotizaciones SET contactos_hechos=greatest(0,least(8,(p_datos->>'hechos')::int)),
   version=version+1,actualizado_en=now(),actualizado_por=v_uid
  WHERE id=p_datos->>'id';
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa cotización no existe'; END IF;
  PERFORM private.lr_acrm_cotizaciones_al_dia();
 ELSIF p_accion='etapa' THEN
  nueva:=p_datos->>'etapa';
  IF nueva NOT IN ('nuevo','contactado','respondio','cotizado','ganado','perdido') THEN RAISE EXCEPTION 'Etapa inválida'; END IF;
  SELECT * INTO e FROM public.lr_acrm_embudo WHERE captura=p_datos->>'captura' FOR UPDATE;
  IF e.captura IS NULL THEN RAISE EXCEPTION 'Ese prospecto no está en el embudo'; END IF;
  IF e.version IS DISTINCT FROM (p_datos->>'version')::int THEN RAISE EXCEPTION 'El embudo cambió. Actualiza la lista.'; END IF;
  IF private.lr_acrm_etapa_orden(nueva)<private.lr_acrm_etapa_orden(e.etapa) AND e.etapa<>'perdido' THEN
   RAISE EXCEPTION 'El embudo no retrocede: % ya está en %',e.captura,e.etapa;
  END IF;
  UPDATE public.lr_acrm_embudo SET etapa=nueva,
   contactado_en=coalesce(contactado_en,CASE WHEN nueva IN ('contactado','respondio','cotizado','ganado') THEN now() END),
   respondio_en=coalesce(respondio_en,CASE WHEN nueva IN ('respondio','cotizado','ganado') THEN now() END),
   cotizado_en=CASE WHEN nueva='cotizado' THEN coalesce(cotizado_en,now()) ELSE cotizado_en END,
   cerrado_en=CASE WHEN nueva IN ('ganado','perdido') THEN coalesce(cerrado_en,now()) ELSE NULL END,
   cotizacion=coalesce(nullif(p_datos->>'cotizacion',''),cotizacion),
   monto=coalesce((p_datos->>'monto')::numeric,monto),
   nota=coalesce(left(nullif(p_datos->>'nota',''),300),nota),
   version=version+1,actualizado_en=now(),actualizado_por=v_uid
  WHERE captura=e.captura;
 ELSIF p_accion='turno_ia' THEN
  INSERT INTO public.lr_acrm_ia_limite(usuario,solicitado_en) VALUES(v_uid,now()) ON CONFLICT(usuario)
  DO UPDATE SET solicitado_en=now() WHERE lr_acrm_ia_limite.solicitado_en<now()-interval '60 seconds';
  IF NOT FOUND THEN RAISE EXCEPTION 'Espera un minuto antes de volver a priorizar'; END IF;
 ELSE RAISE EXCEPTION 'Acción inválida';
 END IF;
 RETURN jsonb_build_object('ok',true,'creadas',n,'id',v_id);
END $fn$;

-- ── Las filas que dejó el código viejo ─────────────────────────────────────
-- Una fecha escrita a mano se reconoce porque quedó clavada a las 00:00:00 UTC en punto; un
-- now() nunca cae ahí (lleva microsegundos). Se reinterpretan como el día de Lima que querían
-- decir. En la base de producción esto toca cero filas; se comprueba con el AT TIME ZONE 'UTC',
-- que no depende de la zona de la sesión que lo ejecute.
UPDATE public.lr_acrm_embudo SET
 cotizado_en=CASE WHEN (cotizado_en AT TIME ZONE 'UTC')::time='00:00:00'
  THEN private.lr_acrm_dia_lima((cotizado_en AT TIME ZONE 'UTC')::date) ELSE cotizado_en END,
 cerrado_en=CASE WHEN (cerrado_en AT TIME ZONE 'UTC')::time='00:00:00'
  THEN private.lr_acrm_dia_lima((cerrado_en AT TIME ZONE 'UTC')::date) ELSE cerrado_en END
WHERE (cotizado_en AT TIME ZONE 'UTC')::time='00:00:00'
   OR (cerrado_en AT TIME ZONE 'UTC')::time='00:00:00';

UPDATE public.lr_acrm_capturas SET
 capturado_en=private.lr_acrm_dia_lima((capturado_en AT TIME ZONE 'UTC')::date)
WHERE (capturado_en AT TIME ZONE 'UTC')::time='00:00:00';

COMMIT;
