// Los segmentos de broadcast por tiempo (migración 20261207140000): caliente, tibio y frío.
//
// Las reglas del equipo, tal como quedan escritas en la base:
//   · Dentro de las 24 h desde su último mensaje se le escribe con libertad: lo atiende el agente.
//   · Pasadas las 24 h el tiempo decide: hasta 7 días caliente, hasta 15 tibio, más de 15 frío. Los
//     días se cuentan desde su último mensaje, no desde que entró.
//   · Si está en manos de una persona que le debe la respuesta —derivado, o sin tokens— no es de
//     broadcast. Si ya agendó, tampoco.
//   · La respuesta del bot no es atención nuestra ni gasta un intento.
//   · Un reenganche por tramo, y si el lead vuelve a escribir el ciclo empieza otra vez.
//   · Lo que puso una persona no lo mueve nada.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const migracion = (nombre) => readFileSync(`../../supabase/migrations/${nombre}`, 'utf8');

await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES ('${uid(1)}','Jorge',true),('${uid(9)}','Fuera',false);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_acrm_capturas(clave text PRIMARY KEY,canal text NOT NULL DEFAULT 'meta_whatsapp',nombre text NOT NULL,
 capturado_en timestamptz NOT NULL DEFAULT now(),consulta text NOT NULL DEFAULT '',telefono text NOT NULL DEFAULT '',
 ultimo_mensaje_en timestamptz);
CREATE TABLE public.lr_acrm_mensajes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 captura text NOT NULL REFERENCES public.lr_acrm_capturas(clave) ON DELETE CASCADE,
 direccion text NOT NULL CHECK(direccion IN ('enviado','recibido')),
 texto text NOT NULL, enviado_en timestamptz NOT NULL,
 autor uuid, origen text NOT NULL DEFAULT 'manual');
CREATE TABLE public.lr_acrm_cotizaciones(id text PRIMARY KEY, captura text, estado text NOT NULL DEFAULT 'enviada');
CREATE TABLE public.lr_acrm_acciones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), captura text NOT NULL, canal text);
-- Lo que la regla le pregunta a la Agenda: quién derivó, quién agendó.
CREATE TABLE public.lr_suite_agenda_conversaciones(wa_id text PRIMARY KEY,
 estado text NOT NULL DEFAULT 'bot', atencion text);
CREATE TABLE public.lr_suite_agenda_citas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 wa_id text, estado text NOT NULL DEFAULT 'confirmada');
GRANT SELECT ON public.lr_acrm_capturas, public.lr_acrm_mensajes TO authenticated;`);

// Lo anterior, antes de la migración nueva: un lead que una regla había dejado en «lead nuevo» y
// otro que una persona había marcado como «no contactar».
await db.exec(migracion('20261201160000_acrm_etiquetas.sql'));
await db.exec(migracion('20261201180000_acrm_etiquetas_afinar.sql'));
await db.exec(`INSERT INTO public.lr_acrm_capturas(clave,nombre) VALUES
 ('wa:0:51900000090','Quedó del modelo anterior'),('wa:0:51900000091','Lo fijó una persona'),
 ('wa:0:51900000092','Fijado a mano con una etiqueta que ya no existe');
 INSERT INTO public.lr_acrm_lead_etiqueta(captura,etiqueta,origen,fijada) VALUES
 ('wa:0:51900000090','wa_lead_nuevo','regla',false),
 ('wa:0:51900000091','descartado_no_contactar','persona',true),
 ('wa:0:51900000092','wa_react_curso_ads','persona',true);
 INSERT INTO public.lr_acrm_etiqueta_historia(captura,de,a,motivo,origen)
 VALUES ('wa:0:51900000092',NULL,'wa_react_curso_ads','Preguntó por el curso','persona');`);

await db.exec(migracion('20261201120000_acrm_tandas.sql'));
await db.exec(migracion('20261201200000_acrm_tanda_de_etiqueta.sql'));
await db.exec(migracion('20261201220000_acrm_etiqueta_mensaje.sql'));
await db.exec(migracion('20261207140000_acrm_segmentos_por_tiempo.sql'));
// Y la que los borra del todo, que es la que deja el catálogo como lo ve el equipo.
await db.exec(migracion('20261208120000_acrm_retirar_segmentos_viejos.sql'));

// ── La migración deja el catálogo y limpia lo viejo ──────────────────────
const activas = (await db.query('SELECT id,estado FROM public.lr_acrm_etiquetas WHERE activa ORDER BY orden')).rows;
assert.deepEqual(activas.map((e) => e.id),
  ['wa_agendado', 'wa_conversacion_viva', 'wa_conversando', 'wa_caliente', 'wa_tibio', 'wa_frio', 'descartado_no_contactar']);
assert.deepEqual(activas.filter((e) => e.estado === 'envio').map((e) => e.id), ['wa_caliente', 'wa_tibio', 'wa_frio'],
  'solo tres segmentos de broadcast, y son los de tiempo');
assert.deepEqual((await db.query('SELECT id FROM public.lr_acrm_etiquetas ORDER BY orden')).rows.map((e) => e.id),
  ['wa_agendado', 'wa_conversacion_viva', 'wa_conversando', 'wa_caliente', 'wa_tibio', 'wa_frio', 'descartado_no_contactar'],
  'las de situación, nacidas del historial de ManyChat, ya no están ni desactivadas: el catálogo es solo el nuevo');
assert.equal(Number((await db.query(`SELECT count(*) n FROM public.lr_acrm_etiqueta_historia WHERE a='wa_react_curso_ads'`)).rows[0].n), 1,
  'la historia de por qué se le escribió a cada lead no se toca');
assert.equal((await db.query(`SELECT nombre FROM public.lr_acrm_etiquetas WHERE id='wa_conversacion_viva'`)).rows[0].nombre,
  'Con una persona', '«conversación viva» pasa a ser lo que dice la regla 4');

const quedan = (await db.query('SELECT captura,etiqueta FROM public.lr_acrm_lead_etiqueta ORDER BY captura')).rows;
assert.deepEqual(quedan, [{captura: 'wa:0:51900000091', etiqueta: 'descartado_no_contactar'}],
  'lo que puso una regla bajo el modelo anterior se descarta y lo que puso una persona se queda');

// ── Utilidades ───────────────────────────────────────────────────────────
const lead = (clave, nombre = clave) =>
  db.query('INSERT INTO public.lr_acrm_capturas(clave,nombre,ultimo_mensaje_en) VALUES($1,$2,now())', [clave, nombre]);
const msg = (clave, dir, horas, origen) =>
  db.query(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen)
            VALUES($1,$2,'x',now()-($3::numeric * interval '1 hour'),$4)`,
    [clave, dir, horas, origen || (dir === 'recibido' ? 'webhook' : 'manual')]);
const regla = async (clave) =>
  (await db.query('SELECT * FROM private.lr_acrm_etiqueta_por_regla($1)', [clave])).rows[0]?.etiqueta ?? null;
const L = (n) => `wa:0:5190000${String(n).padStart(4, '0')}`;
const dia = (d) => d * 24;

// ── Las 24 horas y los tres tramos ───────────────────────────────────────
await lead(L(1)); await msg(L(1), 'recibido', 2);
assert.equal(await regla(L(1)), 'wa_conversando', 'escribió hace 2 horas: lo atiende el agente');

await lead(L(2)); await msg(L(2), 'recibido', 25);
assert.equal(await regla(L(2)), 'wa_caliente', 'a las 25 horas se acaba la ventana y entra a caliente');

await lead(L(3)); await msg(L(3), 'recibido', 165);
assert.equal(await regla(L(3)), 'wa_caliente', 'a 6,9 días sigue caliente');
await lead(L(4)); await msg(L(4), 'recibido', 170);
assert.equal(await regla(L(4)), 'wa_tibio', 'a 7,1 días pasa a tibio');
await lead(L(5)); await msg(L(5), 'recibido', dia(14.9));
assert.equal(await regla(L(5)), 'wa_tibio', 'a 14,9 días sigue tibio');
await lead(L(6)); await msg(L(6), 'recibido', dia(15.1));
assert.equal(await regla(L(6)), 'wa_frio', 'a 15,1 días es frío');

// Los días se cuentan desde su último mensaje, no desde que entró.
await lead(L(7)); await db.query(`UPDATE public.lr_acrm_capturas SET capturado_en = now() - interval '40 days' WHERE clave=$1`, [L(7)]);
await msg(L(7), 'recibido', dia(40)); await msg(L(7), 'recibido', 3);
assert.equal(await regla(L(7)), 'wa_conversando', 'entró hace 40 días pero escribió hace 3 horas: no es frío');

// El bot contesta siempre y al instante: su respuesta no es atención nuestra.
await lead(L(8)); await msg(L(8), 'recibido', dia(3)); await msg(L(8), 'enviado', dia(3) - 0.1, 'agente');
assert.equal(await regla(L(8)), 'wa_caliente', 'que el bot le haya contestado no cambia el tramo');

// Quien nunca escribió no es de esta segmentación.
await lead(L(9)); await msg(L(9), 'enviado', 5);
assert.equal(await regla(L(9)), null, 'un contacto al que solo le escribimos nosotros no se segmenta');

// ── Ya agendó ────────────────────────────────────────────────────────────
await lead(L(10)); await msg(L(10), 'recibido', dia(20));
await db.query(`INSERT INTO public.lr_suite_agenda_citas(wa_id,estado) VALUES('51900000010','confirmada')`);
assert.equal(await regla(L(10)), 'wa_agendado', 'con una reunión confirmada no hay nada que reenganchar');
await lead(L(11)); await msg(L(11), 'recibido', dia(20));
await db.query(`INSERT INTO public.lr_suite_agenda_citas(wa_id,estado) VALUES('51900000011','cancelada')`);
assert.equal(await regla(L(11)), 'wa_frio', 'una reunión cancelada no cuenta como agendada');

// ── En manos de una persona ──────────────────────────────────────────────
await lead(L(12)); await msg(L(12), 'recibido', dia(9));
await db.query(`INSERT INTO public.lr_suite_agenda_conversaciones(wa_id,estado,atencion) VALUES('51900000012','humano','solicitud')`);
assert.equal(await regla(L(12)), 'wa_conversacion_viva',
  'derivado y sin respuesta de una persona: no es de broadcast aunque lleve 9 días');

// En cuanto una persona le contesta y se calla, vuelve al tiempo.
await msg(L(12), 'enviado', dia(8), 'manual');
assert.equal(await regla(L(12)), 'wa_tibio', 'contestado por una persona, entra al tramo que le toca');

// Sin tokens: sin mensaje fijo, y una persona le debe la respuesta.
await lead(L(13)); await msg(L(13), 'recibido', dia(2));
await db.query(`INSERT INTO public.lr_suite_agenda_conversaciones(wa_id,estado,atencion) VALUES('51900000013','bot','error')`);
const sinTokens = (await db.query('SELECT * FROM private.lr_acrm_etiqueta_por_regla($1)', [L(13)])).rows[0];
assert.equal(sinTokens.etiqueta, 'wa_conversacion_viva');
assert.match(sinTokens.motivo, /No se pudo atender con el agente/, 'y el motivo lo dice');

// ── La pasada del día ────────────────────────────────────────────────────
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
const simulado = (await db.query('SELECT public.lr_acrm_resegmentar(true) AS r')).rows[0].r;
assert.equal(simulado.simulacion, true);
assert.equal(simulado.dudosos, 0, 'con el tiempo decidiendo, no queda nadie por leer');
assert.ok(simulado.movidos >= 10, 'cuenta lo que movería');
assert.equal(Number((await db.query('SELECT count(*) n FROM public.lr_acrm_lead_etiqueta')).rows[0].n), 1, 'y no escribe nada');
assert.equal(simulado.fijados, 0, 'quien nunca escribió ni entra en la cuenta');

const aplicado = (await db.query('SELECT public.lr_acrm_resegmentar(false) AS r')).rows[0].r;
assert.equal(aplicado.movidos, simulado.movidos, 'aplicar mueve lo mismo que simuló');
assert.equal(aplicado.reparto.wa_caliente >= 3, true, 'el reparto dice cuántos hay en cada segmento');
const otraVez = (await db.query('SELECT public.lr_acrm_resegmentar(false) AS r')).rows[0].r;
assert.equal(otraVez.movidos, 0, 'correrlo dos veces el mismo día no mueve nada');
// El +1 es la fila de historia de la etiqueta retirada, que la limpieza deja a propósito.
assert.equal(Number((await db.query('SELECT count(*) n FROM public.lr_acrm_etiqueta_historia')).rows[0].n), aplicado.movidos + 1,
  'y la historia guarda los cambios, no las pasadas');

// Lo que puso una persona no lo mueve nada: ni aunque ahora escriba y le toque otro tramo.
await db.exec('RESET ROLE;');
await msg('wa:0:51900000091', 'recibido', dia(20));
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
const conFijado = (await db.query('SELECT public.lr_acrm_resegmentar(false) AS r')).rows[0].r;
assert.equal(conFijado.fijados, 1, 'la pasada lo ve y lo respeta');
await db.exec('RESET ROLE;');
const fijado = (await db.query(`SELECT etiqueta FROM public.lr_acrm_lead_etiqueta WHERE captura='wa:0:51900000091'`)).rows[0];
assert.equal(fijado.etiqueta, 'descartado_no_contactar', 'quien fijó una persona sigue como estaba');

// ── Cuántos hay, en una pasada y en vivo ─────────────────────────────────
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
const alcance = (await db.query('SELECT public.lr_acrm_alcance_todas() AS r')).rows[0].r;
assert.ok(alcance.wa_caliente.leads >= 2 && alcance.wa_caliente.con_telefono === alcance.wa_caliente.leads);
assert.equal(alcance.wa_caliente.pendientes, alcance.wa_caliente.con_telefono, 'ninguno ha recibido aún su reenganche');
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(9)}',false);`);
await assert.rejects(db.query('SELECT public.lr_acrm_alcance_todas()'), /no autorizada/);
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false);`);

// ── Una tanda desde un segmento ──────────────────────────────────────────
const tanda = async (accion, datos) =>
  (await db.query('SELECT public.lr_acrm_tanda($1,$2) AS r', [accion, JSON.stringify(datos)])).rows[0].r;
const mensaje = async (accion, datos) =>
  (await db.query('SELECT public.lr_acrm_etiqueta_mensaje($1,$2) AS r', [accion, JSON.stringify(datos)])).rows[0].r;

// Sin el mensaje aprobado no hay tanda.
await assert.rejects(tanda('crear_de_etiqueta', {etiqueta: 'wa_caliente'}), /todavía no está aprobado/);
// La casa sugiere un mensaje para caliente; aprobarlo sigue siendo decisión de una persona.
assert.equal((await db.query(`SELECT plantilla FROM public.lr_acrm_etiquetas WHERE id='wa_caliente'`)).rows[0].plantilla,
  'lr_lead_nuevo_b', 'caliente trae sugerido el mensaje genérico de «sigues con el mismo objetivo»');
await mensaje('aprobar', {etiqueta: 'wa_caliente'});

// A los que no son de broadcast no se les arma tanda.
for (const id of ['wa_conversando', 'wa_conversacion_viva', 'wa_agendado']) {
  await assert.rejects(tanda('crear_de_etiqueta', {etiqueta: id}), /fuera de los envíos/, `${id} no se convierte en tanda`);
}

// Un lead caliente que no hará nada raro: es el que sí debe recibir el mensaje.
await db.exec('RESET ROLE;');
await lead(L(40)); await msg(L(40), 'recibido', dia(4));
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
const creada = await tanda('crear_de_etiqueta', {etiqueta: 'wa_caliente'});
assert.equal(creada.ya_recibieron, 0);
const miembros = (await db.query(
  `SELECT d.captura FROM public.lr_acrm_tanda_destinos d WHERE d.tanda=$1 ORDER BY d.captura`, [creada.id])).rows.map((r) => r.captura);
assert.ok(miembros.includes(L(2)) && miembros.includes(L(3)) && miembros.includes(L(8)) && miembros.includes(L(40)),
  'entran los calientes: 25 horas, 6,9 días y el que solo contestó el bot');
assert.ok(!miembros.includes(L(1)) && !miembros.includes(L(4)) && !miembros.includes(L(10)),
  'y no entran el que está en ventana, el tibio ni el que ya agendó');
const tdef = (await db.query('SELECT espera_dias,tope_intentos FROM public.lr_acrm_tandas WHERE id=$1', [creada.id])).rows[0];
assert.equal(tdef.espera_dias, 3, 'la espera por omisión son 3 días, los que separan un lunes de un viernes');

// ── Al enviar ────────────────────────────────────────────────────────────
await db.exec('RESET ROLE;');
const siguiente = async (id) => (await db.query('SELECT public.lr_acrm_tanda_siguiente($1) AS r', [id])).rows[0].r;
const estadoDe = async (id, c) => (await db.query(
  'SELECT estado,motivo FROM public.lr_acrm_tanda_destinos WHERE tanda=$1 AND captura=$2', [id, c])).rows[0];

// Aprobar a todos los de la tanda, con nombre.
await db.exec(`UPDATE public.lr_acrm_tanda_destinos SET nombre = 'Lead' WHERE tanda='${creada.id}'`);
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
await tanda('aprobar_todos', {tanda: creada.id});
await db.exec('RESET ROLE;');
// Entre aprobar y enviar pasan horas, y es en ese hueco donde las cosas cambian.
await db.query(`UPDATE public.lr_acrm_tanda_destinos SET aprobado_en = now() - interval '3 hours' WHERE tanda=$1`, [creada.id]);

// L(2) escribe después de aprobarse: no sale.
await msg(L(2), 'recibido', 0.5);
// L(3) agenda antes de que se envíe: ya no está en el segmento, se calcula en vivo.
await db.query(`INSERT INTO public.lr_suite_agenda_citas(wa_id,estado) VALUES('51900000003','confirmada')`);
// L(8) ya recibió el reenganche de este tramo por otra tanda, creada después.
const otra = await db.query(`INSERT INTO public.lr_acrm_tandas(nombre,segmento,plantilla,creada_por)
  VALUES('Anterior','wa_caliente','lr_lead_nuevo_b',$1) RETURNING id`, [uid(1)]);
await db.query(`INSERT INTO public.lr_acrm_tanda_destinos(tanda,telefono,nombre,captura,estado,enviado_en)
  VALUES($1,'51900000008','Lead',$2,'enviado',now()-interval '1 hour')`, [otra.rows[0].id, L(8)]);

const salieron = [];
for (let i = 0; i < 20; i += 1) {
  const sig = await siguiente(creada.id);
  if (!sig) break;
  salieron.push(sig.telefono);
  await db.query(`SELECT public.lr_acrm_tanda_enviado($1,'texto','wamid')`, [sig.destino]);
}
assert.deepEqual(salieron, ['51900000040'], 'de los cuatro aprobados sale uno solo: a los otros tres los para la base');
assert.ok(!salieron.includes('51900000002'), 'quien escribió después de aprobarse no recibe nada');
assert.match((await estadoDe(creada.id, L(2))).motivo, /escribió después de aprobarse/);
assert.ok(!salieron.includes('51900000003'), 'quien agendó entre armar la tanda y enviarla tampoco');
assert.match((await estadoDe(creada.id, L(3))).motivo, /ya no está en este segmento: hoy es «wa_agendado»/);
assert.ok(!salieron.includes('51900000008'), 'quien ya recibió el reenganche de este tramo, no');
assert.match((await estadoDe(creada.id, L(8))).motivo, /ya recibió el reenganche de este tramo|ya no está en este segmento/);

// ── Un reenganche por tramo, y el ciclo que vuelve a empezar ─────────────
const recibio = async (c, seg) => (await db.query('SELECT private.lr_acrm_recibio_tramo($1,$2) AS r', [c, seg])).rows[0].r;
assert.equal(await recibio(L(8), 'wa_caliente'), true);
assert.equal(await recibio(L(8), 'wa_tibio'), false, 'recibir el de caliente no gasta el de tibio');
await msg(L(8), 'recibido', 0.2);
assert.equal(await recibio(L(8), 'wa_caliente'), false, 'si vuelve a escribir, el ciclo empieza de nuevo');

// La nueva tanda de caliente ya no incluye a quienes recibieron su reenganche.
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
const segunda = await tanda('crear_de_etiqueta', {etiqueta: 'wa_caliente'}).catch((e) => ({error: e.message}));
assert.match(segunda.error || '', /1 ya lo recibieron/,
  'con todos ya enviados o fuera del tramo no se arma nada, y el mensaje dice cuántos ya lo recibieron');
await db.exec('RESET ROLE;');

// ── La espera y los intentos son de personas, no del bot ─────────────────
const fresco = L(30);
await lead(fresco); await msg(fresco, 'recibido', dia(3));
await msg(fresco, 'enviado', dia(3) - 0.05, 'agente');     // el bot contestó hace casi 3 días
await msg(fresco, 'enviado', dia(2.9), 'agente');
const t2 = (await db.query(`INSERT INTO public.lr_acrm_tandas(nombre,segmento,plantilla,tope_intentos,espera_dias,creada_por)
  VALUES('Prueba de bot','wa_caliente','lr_lead_nuevo_b',3,3,$1) RETURNING id`, [uid(1)])).rows[0].id;
await db.query(`INSERT INTO public.lr_acrm_tanda_destinos(tanda,telefono,nombre,captura,estado,aprobado_en,huella)
  VALUES($1,'51900000030','Lead',$2,'aprobado',now(),private.lr_acrm_tanda_huella('lr_lead_nuevo_b','Lead',''))`, [t2, fresco]);
assert.equal((await db.query('SELECT private.lr_acrm_tanda_intentos($1) AS n', [fresco])).rows[0].n, 0,
  'las respuestas del bot no son intentos');
const saleBot = await siguiente(t2);
assert.ok(saleBot, 'y no bloquean la espera: el bot contestó hace menos de 3 días y aun así sale');

// Un mensaje de una persona, en cambio, sí hace esperar.
const respetado = L(31);
await lead(respetado); await msg(respetado, 'recibido', dia(4)); await msg(respetado, 'enviado', 20, 'manual');
await db.query(`INSERT INTO public.lr_acrm_tanda_destinos(tanda,telefono,nombre,captura,estado,aprobado_en,huella)
  VALUES($1,'51900000031','Lead',$2,'aprobado',now(),private.lr_acrm_tanda_huella('lr_lead_nuevo_b','Lead',''))`, [t2, respetado]);
await db.query(`UPDATE public.lr_acrm_tanda_destinos SET estado='enviado' WHERE tanda=$1 AND captura=$2`, [t2, fresco]);
assert.equal(await siguiente(t2), null, 'a quien una persona le escribió hace 20 horas no se le escribe otra vez');
assert.match((await estadoDe(t2, respetado)).motivo, /menos de 3 días/);

// ── La actualización diaria ──────────────────────────────────────────────
// pg_cron no existe en PGlite: se le pone un cron.schedule de mentira que anota lo que se le pidió.
await db.exec('RESET ROLE;');
await db.exec(`CREATE SCHEMA cron;
 CREATE TABLE cron.trabajos(nombre text PRIMARY KEY, horario text, orden text);
 CREATE FUNCTION cron.schedule(n text, h text, o text) RETURNS bigint LANGUAGE sql AS $$
  INSERT INTO cron.trabajos VALUES (n, h, o)
  ON CONFLICT (nombre) DO UPDATE SET horario = excluded.horario, orden = excluded.orden RETURNING 1::bigint $$;`);
await db.exec(migracion('20261207170000_acrm_resegmentar_diario.sql'));

const trabajo = (await db.query(`SELECT horario, orden FROM cron.trabajos WHERE nombre='lr-suite-acrm-resegmentar'`)).rows[0];
assert.equal(trabajo.horario, '0 11 * * *', 'corre a las 11:00 UTC, las 6 de la mañana de Lima');
assert.match(trabajo.orden, /lr_acrm_resegmentar_diario/, 'y llama a la pasada que deja registro, no a la cruda');

const registro = async () => (await db.query('SELECT * FROM public.lr_acrm_resegmentar_log ORDER BY id')).rows;
let log = await registro();
assert.equal(log.length, 1, 'la primera pasada ocurre al aplicar la migración');
assert.equal(log[0].ok, true);
assert.ok(log[0].mirados >= 10 && log[0].reparto, 'y anota a cuántos miró y cómo quedó el reparto');

await db.query('SELECT private.lr_acrm_resegmentar_diario()');
log = await registro();
assert.equal(log.length, 2);
assert.equal(log[1].movidos, 0, 'la segunda pasada del mismo día no mueve a nadie');

// Un fallo se anota y no se propaga: un trabajo que muere sin dejar rastro es peor que uno que falla.
await db.exec('ALTER TABLE public.lr_acrm_lead_etiqueta RENAME TO lr_acrm_lead_etiqueta_x');
await db.query('SELECT private.lr_acrm_resegmentar_diario()');
await db.exec('ALTER TABLE public.lr_acrm_lead_etiqueta_x RENAME TO lr_acrm_lead_etiqueta');
log = await registro();
assert.equal(log.at(-1).ok, false, 'si la pasada falla, el registro lo dice');
assert.ok(log.at(-1).error && log.at(-1).error.length <= 300, 'con el motivo, recortado');

// Tres meses de registro y no más.
await db.query(`INSERT INTO public.lr_acrm_resegmentar_log(corrio_en, ok) VALUES (now() - interval '100 days', true)`);
await db.query('SELECT private.lr_acrm_resegmentar_diario()');
assert.equal(Number((await db.query(`SELECT count(*) n FROM public.lr_acrm_resegmentar_log WHERE corrio_en < now() - interval '90 days'`)).rows[0].n), 0,
  'lo de hace más de 90 días se borra');

// El equipo puede leer el registro, pero nadie lo dispara desde una pantalla.
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
assert.ok((await db.query('SELECT count(*) n FROM public.lr_acrm_resegmentar_log')).rows.length === 1, 'quien tiene sesión lo ve');
await assert.rejects(db.query('SELECT private.lr_acrm_resegmentar_diario()'), /permission denied/,
  'pero la pasada diaria no se puede lanzar desde una sesión de usuario');
await db.exec('RESET ROLE;');

console.log('etiquetas.mjs: todo en orden');
