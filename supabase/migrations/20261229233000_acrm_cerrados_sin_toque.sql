-- Lo cerrado no recibe nada automático: ni cola, ni primer contacto, ni reenganche.
--
-- «No interesado» entró con 20261229230000, pero cambiar de etapa nunca tocó las acciones: quien
-- decía que no seguía con su acción pendiente en la cola, el agente la seguía priorizando y
-- «preparar» hasta podía crearle un primer contacto nuevo. No era culpa de la etapa nueva: ganado
-- y perdido estaban igual desde el principio. Aquí se cierran los tres a la vez.
--
-- Qué cambia, y nada más:
--   · private.lr_acrm_etapa_sin_toque: la lista de las tres, en un solo sitio.
--   · lr_acrm_operar, rama 'etapa': al entrar en un cierre, se retira la acción pendiente. Es el
--     mismo DELETE que ya hacen las cotizaciones aprobadas o perdidas (20261110010000).
--   · lr_acrm_operar, rama 'preparar': no se le crea primer contacto a quien está en un cierre.
--     Sin esto el DELETE de arriba no serviría: la siguiente priorización la volvería a crear.
--   · lr_acrm_tanda, rama 'crear_de_etiqueta': el reenganche por etiqueta los salta al armarse.
--   · lr_acrm_tanda_siguiente: y también al enviarse, por si se cerró entre aprobar y mandar.
--     Queda 'frenado' con su motivo, como los otros seis frenos.
--   · lr_acrm_cotizaciones_al_dia: a un lead cerrado no se le regenera el toque de su cotización.
--     Esta es la segunda puerta de atrás: 'preparar' la llama antes que nada, así que sin esto el
--     toque volvía —y con otro responsable, porque el anterior se acababa de borrar—.
--   · Y de una vez, las acciones pendientes que hoy cuelgan de un lead ya cerrado.
--
-- Lo que NO cambia: el marcador (no_interesado sigue contando como respuesta y sin cierre), la
-- tanda que se arma a mano con una lista de teléfonos —pegarla es un acto deliberado, y por eso el
-- freno del envío solo mira las de segmento—, y el primer contacto del demo de Power KPI, que nace
-- de que la persona acaba de dejar sus datos.
--
-- Los cuatro cuerpos son copia literal de las funciones vigentes (20261229230000, 20261207140000
-- y 20261212150000).
-- Se puede correr dos veces. Prueba: tests/acrm/cerrados-sin-toque.mjs.
BEGIN;

CREATE OR REPLACE FUNCTION private.lr_acrm_etapa_sin_toque(p_etapa text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT p_etapa IN ('no_interesado','ganado','perdido');
$fn$;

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
    AND NOT EXISTS(SELECT 1 FROM public.lr_acrm_embudo b WHERE b.captura=x.clave AND private.lr_acrm_etapa_sin_toque(b.etapa))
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
  IF nueva NOT IN ('nuevo','contactado','respondio','no_interesado','cotizado','ganado','perdido') THEN RAISE EXCEPTION 'Etapa inválida'; END IF;
  SELECT * INTO e FROM public.lr_acrm_embudo WHERE captura=p_datos->>'captura' FOR UPDATE;
  IF e.captura IS NULL THEN RAISE EXCEPTION 'Ese prospecto no está en el embudo'; END IF;
  IF e.version IS DISTINCT FROM (p_datos->>'version')::int THEN RAISE EXCEPTION 'El embudo cambió. Actualiza la lista.'; END IF;
  IF private.lr_acrm_etapa_orden(nueva)<private.lr_acrm_etapa_orden(e.etapa) AND e.etapa<>'perdido' THEN
   RAISE EXCEPTION 'El embudo no retrocede: % ya está en %',e.captura,e.etapa;
  END IF;
  UPDATE public.lr_acrm_embudo SET etapa=nueva,
   contactado_en=coalesce(contactado_en,CASE WHEN nueva IN ('contactado','respondio','no_interesado','cotizado','ganado') THEN now() END),
   respondio_en=coalesce(respondio_en,CASE WHEN nueva IN ('respondio','no_interesado','cotizado','ganado') THEN now() END),
   cotizado_en=CASE WHEN nueva='cotizado' THEN coalesce(cotizado_en,now()) ELSE cotizado_en END,
   cerrado_en=CASE WHEN nueva IN ('ganado','perdido') THEN coalesce(cerrado_en,now()) ELSE NULL END,
   cotizacion=coalesce(nullif(p_datos->>'cotizacion',''),cotizacion),
   monto=coalesce((p_datos->>'monto')::numeric,monto),
   nota=coalesce(left(nullif(p_datos->>'nota',''),300),nota),
   version=version+1,actualizado_en=now(),actualizado_por=v_uid
  WHERE captura=e.captura;
  -- Lo cerrado no tiene siguiente toque: su acción pendiente se retira, como con las
  -- cotizaciones aprobadas o perdidas. Si vuelve a «respondio», se le agenda de nuevo.
  IF private.lr_acrm_etapa_sin_toque(nueva) THEN
   DELETE FROM public.lr_acrm_acciones WHERE captura=e.captura AND estado='pendiente';
  END IF;
 ELSIF p_accion='turno_ia' THEN
  INSERT INTO public.lr_acrm_ia_limite(usuario,solicitado_en) VALUES(v_uid,now()) ON CONFLICT(usuario)
  DO UPDATE SET solicitado_en=now() WHERE lr_acrm_ia_limite.solicitado_en<now()-interval '60 seconds';
  IF NOT FOUND THEN RAISE EXCEPTION 'Espera un minuto antes de volver a priorizar'; END IF;
 ELSE RAISE EXCEPTION 'Acción inválida';
 END IF;
 RETURN jsonb_build_object('ok',true,'creadas',n,'id',v_id);
END $fn$;

CREATE OR REPLACE FUNCTION private.lr_acrm_cotizaciones_al_dia() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c record; v_owner uuid; v_vence timestamptz; v_texto text; n integer:=0;
BEGIN
 DELETE FROM public.lr_acrm_acciones a
 USING public.lr_acrm_cotizaciones q
 WHERE a.tipo='cotizacion' AND a.estado='pendiente' AND a.captura=q.captura
   AND (q.estado IN ('aprobada','perdida') OR q.contactos_hechos>=8 OR q.enviada IS NULL
        OR EXISTS(SELECT 1 FROM public.lr_acrm_embudo e WHERE e.captura=q.captura AND private.lr_acrm_etapa_sin_toque(e.etapa)));

 FOR c IN
  SELECT q.*, coalesce(q.proximo_seguimiento::timestamp,
              q.enviada + ((public.lr_acrm_cadencia())[q.contactos_hechos+1] || ' days')::interval) AS toca
  FROM public.lr_acrm_cotizaciones q
  WHERE q.estado NOT IN ('aprobada','perdida') AND q.contactos_hechos<8 AND q.enviada IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM public.lr_acrm_embudo e WHERE e.captura=q.captura AND private.lr_acrm_etapa_sin_toque(e.etapa))
    AND (q.proximo_seguimiento IS NOT NULL
         OR q.enviada + (((public.lr_acrm_cadencia())[8]) || ' days')::interval
            >= (now() AT TIME ZONE 'America/Lima')::date)
 LOOP
  v_vence := c.toca;
  v_texto := 'Contacto ' || (c.contactos_hechos+1) || ' de 8 por la cotización de ' || coalesce(nullif(c.cliente,''),'un cliente');
  IF EXISTS(SELECT 1 FROM public.lr_acrm_acciones a
            WHERE a.captura=c.captura AND a.tipo='cotizacion' AND a.estado='pendiente' AND a.vence_en=v_vence) THEN
   CONTINUE;
  END IF;
  DELETE FROM public.lr_acrm_acciones a
  WHERE a.captura=c.captura AND a.tipo='cotizacion' AND a.estado='pendiente';
  SELECT responsable INTO v_owner FROM public.lr_acrm_acciones
  WHERE captura=c.captura ORDER BY creado_en DESC LIMIT 1;
  IF v_owner IS NULL OR NOT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=v_owner AND activo) THEN
   SELECT m.usuario_id INTO v_owner FROM public.lr_pros_colaboradores m
   LEFT JOIN public.lr_acrm_acciones a ON a.responsable=m.usuario_id AND a.estado='pendiente'
   WHERE m.activo GROUP BY m.usuario_id,m.nombre ORDER BY count(a.id),m.nombre LIMIT 1;
  END IF;
  IF v_owner IS NULL THEN CONTINUE; END IF;
  INSERT INTO public.lr_acrm_acciones(captura,responsable,accion,vence_en,tipo)
  VALUES(c.captura,v_owner,left(v_texto,240),v_vence,'cotizacion');
  n:=n+1;
 END LOOP;
 RETURN n;
END $fn$;

CREATE OR REPLACE FUNCTION private.lr_acrm_tanda(p_accion text, p_datos jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_uid uuid := auth.uid();
 v_tanda public.lr_acrm_tandas%rowtype;
 d public.lr_acrm_tanda_destinos%rowtype;
 e public.lr_acrm_etiquetas%rowtype;
 v_id uuid; v_tel text; v_fila jsonb; v_creados int := 0; v_descartados int := 0; v_n int;
 v_ya int := 0; v_lead record; v_plantilla text;
BEGIN
 IF v_uid IS NULL OR NOT public.lr_pros_usuario_habilitado() THEN
  RAISE EXCEPTION 'Cuenta no autorizada' USING ERRCODE='42501';
 END IF;

 IF p_accion = 'crear_de_etiqueta' THEN
  SELECT * INTO e FROM public.lr_acrm_etiquetas WHERE id = p_datos->>'etiqueta';
  IF e.id IS NULL THEN RAISE EXCEPTION 'Esa etiqueta no existe'; END IF;
  IF e.estado = 'fuera' THEN
   RAISE EXCEPTION 'A «%» no se le escribe: su etiqueta está marcada como fuera de los envíos', e.nombre;
  END IF;
  IF NOT private.lr_acrm_etiqueta_lista(e.id) THEN
   RAISE EXCEPTION 'El mensaje de «%» todavía no está aprobado', e.nombre;
  END IF;
  v_plantilla := e.plantilla_aprobada;

  -- Los tres días de espera son los que separan un lunes de un viernes. Con los 21 de antes,
  -- el reenganche del tramo siguiente nunca llegaría a tiempo.
  INSERT INTO public.lr_acrm_tandas(nombre, segmento, plantilla, idioma, tope_intentos, espera_dias, creada_por)
  VALUES (
   left(btrim(coalesce(nullif(p_datos->>'nombre',''), e.nombre)), 120),
   e.id, left(v_plantilla, 120),
   coalesce(nullif(btrim(coalesce(p_datos->>'idioma','')), ''), 'es'),
   coalesce((p_datos->>'tope_intentos')::int, 3),
   coalesce((p_datos->>'espera_dias')::int, 3),
   v_uid)
  RETURNING id INTO v_id;

  -- Quién está hoy en el segmento se calcula ahora, con la regla en vivo, y no con lo guardado:
  -- una etiqueta guardada ayer puede estar vencida.
  FOR v_lead IN
   SELECT c.clave AS captura, c.nombre
   FROM public.lr_acrm_capturas c
   WHERE EXISTS (SELECT 1 FROM public.lr_acrm_mensajes m WHERE m.captura = c.clave AND m.direccion = 'recibido')
     AND NOT EXISTS (SELECT 1 FROM public.lr_acrm_lead_etiqueta f WHERE f.captura = c.clave AND f.fijada)
     AND NOT EXISTS (SELECT 1 FROM public.lr_acrm_embudo b
                     WHERE b.captura = c.clave AND private.lr_acrm_etapa_sin_toque(b.etapa))
     AND (SELECT r.etiqueta FROM private.lr_acrm_etiqueta_por_regla(c.clave) r) = e.id
   ORDER BY c.ultimo_mensaje_en DESC NULLS LAST
   LIMIT 500
  LOOP
   v_tel := private.lr_acrm_tel_de_lead(v_lead.captura);
   IF v_tel = '' THEN v_descartados := v_descartados + 1; CONTINUE; END IF;
   -- Un reenganche por tramo: quien ya lo recibió, no.
   IF private.lr_acrm_recibio_tramo(v_lead.captura, e.id) THEN v_ya := v_ya + 1; CONTINUE; END IF;
   INSERT INTO public.lr_acrm_tanda_destinos(tanda, telefono, nombre, frase, captura)
   VALUES (v_id, v_tel, left(btrim(coalesce(v_lead.nombre,'')), 300), '', v_lead.captura)
   ON CONFLICT (tanda, telefono) DO NOTHING;
   IF FOUND THEN v_creados := v_creados + 1; ELSE v_descartados := v_descartados + 1; END IF;
  END LOOP;

  IF v_creados = 0 THEN
   DELETE FROM public.lr_acrm_tandas WHERE id = v_id;
   RAISE EXCEPTION 'Nadie de «%» está pendiente de este reenganche (%).', e.nombre,
    CASE WHEN v_ya > 0 THEN v_ya || ' ya lo recibieron' ELSE 'no hay nadie en el tramo o nadie tiene número' END;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'creados', v_creados,
   'descartados', v_descartados, 'ya_recibieron', v_ya);
 END IF;

 IF p_accion = 'plantilla_de_etiqueta' THEN
  RETURN private.lr_acrm_etiqueta_mensaje('proponer', p_datos);
 END IF;

 IF p_accion = 'crear' THEN
  IF coalesce(btrim(p_datos->>'nombre'),'') = '' THEN RAISE EXCEPTION 'La tanda necesita un nombre'; END IF;
  IF coalesce(btrim(p_datos->>'plantilla'),'') = '' THEN RAISE EXCEPTION 'La tanda necesita una plantilla'; END IF;
  IF jsonb_typeof(p_datos->'destinos') <> 'array' OR jsonb_array_length(p_datos->'destinos') = 0 THEN
   RAISE EXCEPTION 'La tanda necesita al menos un destino';
  END IF;
  IF jsonb_array_length(p_datos->'destinos') > 500 THEN
   RAISE EXCEPTION 'Son demasiados destinos para una sola tanda (el tope es 500)';
  END IF;

  INSERT INTO public.lr_acrm_tandas(nombre, segmento, plantilla, idioma, tope_intentos, espera_dias, creada_por)
  VALUES (
   left(btrim(p_datos->>'nombre'), 120),
   left(btrim(coalesce(p_datos->>'segmento','')), 60),
   left(btrim(p_datos->>'plantilla'), 120),
   coalesce(nullif(btrim(coalesce(p_datos->>'idioma','')), ''), 'es'),
   coalesce((p_datos->>'tope_intentos')::int, 3),
   coalesce((p_datos->>'espera_dias')::int, 3),
   v_uid)
  RETURNING id INTO v_id;

  FOR v_fila IN SELECT * FROM jsonb_array_elements(p_datos->'destinos') LOOP
   v_tel := private.lr_acrm_tel(v_fila->>'telefono');
   IF v_tel = '' THEN v_descartados := v_descartados + 1; CONTINUE; END IF;
   INSERT INTO public.lr_acrm_tanda_destinos(tanda, telefono, nombre, frase, captura)
   VALUES (v_id, v_tel,
    left(btrim(coalesce(v_fila->>'nombre','')), 300),
    left(btrim(coalesce(v_fila->>'frase','')), 600),
    private.lr_acrm_tanda_captura(v_tel))
   ON CONFLICT (tanda, telefono) DO NOTHING;
   IF FOUND THEN v_creados := v_creados + 1; ELSE v_descartados := v_descartados + 1; END IF;
  END LOOP;

  IF v_creados = 0 THEN RAISE EXCEPTION 'Ninguna fila traía un número usable'; END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'creados', v_creados, 'descartados', v_descartados);
 END IF;

 IF p_accion IN ('aprobar','excluir','frase','nombre') THEN
  SELECT * INTO d FROM public.lr_acrm_tanda_destinos WHERE id = (p_datos->>'id')::uuid FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION 'Ese destino no existe'; END IF;
  SELECT * INTO v_tanda FROM public.lr_acrm_tandas WHERE id = d.tanda;
  IF d.estado IN ('enviado','fallo') THEN RAISE EXCEPTION 'Ese mensaje ya salió: no se puede cambiar'; END IF;

  IF p_accion = 'aprobar' THEN
   IF btrim(d.nombre) = '' THEN
    RAISE EXCEPTION 'Este contacto no tiene nombre y la plantilla lo necesita. Escríbele uno o exclúyelo.';
   END IF;
   UPDATE public.lr_acrm_tanda_destinos SET
    estado = 'aprobado',
    huella = private.lr_acrm_tanda_huella(v_tanda.plantilla, d.nombre, d.frase),
    aprobado_por = v_uid, aprobado_en = now(), motivo = ''
   WHERE id = d.id;
  ELSIF p_accion = 'excluir' THEN
   UPDATE public.lr_acrm_tanda_destinos SET
    estado = 'excluido', huella = '', aprobado_por = NULL, aprobado_en = NULL,
    motivo = left(btrim(coalesce(p_datos->>'motivo','')), 300)
   WHERE id = d.id;
  ELSE
   UPDATE public.lr_acrm_tanda_destinos SET
    frase = CASE WHEN p_accion = 'frase' THEN left(btrim(coalesce(p_datos->>'frase','')), 600) ELSE frase END,
    nombre = CASE WHEN p_accion = 'nombre' THEN left(btrim(coalesce(p_datos->>'nombre','')), 300) ELSE nombre END,
    estado = 'pendiente', huella = '', aprobado_por = NULL, aprobado_en = NULL, motivo = ''
   WHERE id = d.id;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', d.id);
 END IF;

 IF p_accion = 'aprobar_todos' THEN
  SELECT * INTO v_tanda FROM public.lr_acrm_tandas WHERE id = (p_datos->>'tanda')::uuid;
  IF v_tanda.id IS NULL THEN RAISE EXCEPTION 'Esa tanda no existe'; END IF;
  UPDATE public.lr_acrm_tanda_destinos SET
   estado = 'aprobado',
   huella = private.lr_acrm_tanda_huella(v_tanda.plantilla, nombre, frase),
   aprobado_por = v_uid, aprobado_en = now(), motivo = ''
  WHERE tanda = v_tanda.id AND estado = 'pendiente' AND btrim(nombre) <> '';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'aprobados', v_n,
   'sin_nombre', (SELECT count(*) FROM public.lr_acrm_tanda_destinos
                  WHERE tanda = v_tanda.id AND estado = 'pendiente' AND btrim(nombre) = ''));
 END IF;

 IF p_accion = 'borrar' THEN
  SELECT * INTO v_tanda FROM public.lr_acrm_tandas WHERE id = (p_datos->>'tanda')::uuid FOR UPDATE;
  IF v_tanda.id IS NULL THEN RAISE EXCEPTION 'Esa tanda no existe'; END IF;
  IF EXISTS (SELECT 1 FROM public.lr_acrm_tanda_destinos WHERE tanda = v_tanda.id AND estado = 'enviado') THEN
   RAISE EXCEPTION 'De esta tanda ya salieron mensajes: no se borra';
  END IF;
  DELETE FROM public.lr_acrm_tandas WHERE id = v_tanda.id;
  RETURN jsonb_build_object('ok', true);
 END IF;

 RAISE EXCEPTION 'Acción inválida';
END $fn$;

CREATE OR REPLACE FUNCTION private.lr_acrm_tanda_siguiente(p_tanda uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 t public.lr_acrm_tandas%rowtype;
 d public.lr_acrm_tanda_destinos%rowtype;
 v_motivo text; v_ultimo timestamptz; v_hoy text; v_es_segmento boolean;
BEGIN
 SELECT * INTO t FROM public.lr_acrm_tandas WHERE id = p_tanda;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Esa tanda no existe'; END IF;
 v_es_segmento := EXISTS (SELECT 1 FROM public.lr_acrm_etiquetas WHERE id = t.segmento AND activa AND estado = 'envio');

 LOOP
  SELECT * INTO d FROM public.lr_acrm_tanda_destinos
  WHERE tanda = p_tanda AND estado = 'aprobado'
  ORDER BY aprobado_en, id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF d.id IS NULL THEN RETURN NULL; END IF;

  v_motivo := '';
  IF d.huella <> private.lr_acrm_tanda_huella(t.plantilla, d.nombre, d.frase) THEN
   v_motivo := 'el texto cambió después de aprobarse';
  ELSIF d.captura IS NOT NULL THEN
   IF EXISTS (SELECT 1 FROM public.lr_acrm_mensajes
              WHERE captura = d.captura AND direccion = 'recibido' AND enviado_en > coalesce(d.aprobado_en, t.creada_en)) THEN
    v_motivo := 'escribió después de aprobarse: lo atiende una persona';
   ELSIF v_es_segmento AND EXISTS (SELECT 1 FROM public.lr_acrm_embudo b
              WHERE b.captura = d.captura AND private.lr_acrm_etapa_sin_toque(b.etapa)) THEN
    v_motivo := 'se cerró después de aprobarse';
   ELSIF v_es_segmento AND coalesce((SELECT r.etiqueta FROM private.lr_acrm_etiqueta_por_regla(d.captura) r), '') <> t.segmento THEN
    SELECT r.etiqueta INTO v_hoy FROM private.lr_acrm_etiqueta_por_regla(d.captura) r;
    v_motivo := 'ya no está en este segmento' || CASE WHEN v_hoy IS NOT NULL THEN ': hoy es «' || v_hoy || '»' ELSE '' END;
   ELSIF v_es_segmento AND private.lr_acrm_recibio_tramo(d.captura, t.segmento) THEN
    v_motivo := 'ya recibió el reenganche de este tramo';
   ELSIF t.tope_intentos > 0 AND private.lr_acrm_tanda_intentos(d.captura) >= t.tope_intentos THEN
    v_motivo := 'ya lleva ' || t.tope_intentos || ' intentos sin responder';
   ELSIF t.espera_dias > 0 THEN
    -- La espera cuenta lo que mandó una persona o un broadcast, no la respuesta automática del
    -- bot: esa llega justo después de su último mensaje y, contada, el tramo caliente quedaría
    -- cerrado durante los primeros días.
    SELECT max(enviado_en) INTO v_ultimo FROM public.lr_acrm_mensajes
    WHERE captura = d.captura AND direccion = 'enviado' AND origen <> 'agente';
    IF v_ultimo IS NOT NULL AND v_ultimo > now() - make_interval(days => t.espera_dias) THEN
     v_motivo := 'se le escribió hace menos de ' || t.espera_dias || ' días';
    END IF;
   END IF;
  END IF;

  IF v_motivo = '' THEN
   RETURN jsonb_build_object(
    'destino', d.id, 'telefono', d.telefono, 'nombre', d.nombre, 'frase', d.frase,
    'plantilla', t.plantilla, 'idioma', t.idioma);
  END IF;
  UPDATE public.lr_acrm_tanda_destinos SET estado = 'frenado', motivo = v_motivo WHERE id = d.id;
 END LOOP;
END $fn$;

-- Las que ya estaban puestas antes de esta migración.
DELETE FROM public.lr_acrm_acciones a
USING public.lr_acrm_embudo e
WHERE a.captura = e.captura AND a.estado = 'pendiente' AND private.lr_acrm_etapa_sin_toque(e.etapa);

NOTIFY pgrst, 'reload schema';
COMMIT;
