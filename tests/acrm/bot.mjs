// El bot de WhatsApp en el ACRM (migración 20261110090000): lo que responde queda en el hilo sin
// autor del equipo, mueve el embudo, cierra la tarea de responder y, si agenda, deja la reunión
// como hito. Y el equipo puede tomar la conversación desde la ficha para que el bot calle.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {mesDeLima} from './lib-mes.mjs';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${uid(1)}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES('${uid(1)}','Jorge Luis',true);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_pros_contactos_propios(usuario_id uuid,linkedin_url text,nombre text,apellido text,primera_carga_en timestamptz);
CREATE VIEW public.lr_pros_contactos_unificados AS SELECT DISTINCT linkedin_url FROM public.lr_pros_contactos_propios;
GRANT SELECT ON public.lr_pros_colaboradores,public.lr_pros_contactos_unificados TO authenticated,service_role;
CREATE PUBLICATION supabase_realtime;
CREATE TABLE public.lr_suite_private_data(key text primary key, payload jsonb);
-- La tabla de conversaciones de la Agenda, como la deja agenda.sql.
CREATE TABLE public.lr_suite_agenda_conversaciones(wa_id text primary key, nombre text,
 estado text not null default 'bot' check (estado in ('bot','humano')), etapa text not null default 'nuevo',
 resumen text not null default '', atencion text check (atencion in ('validacion','solicitud','error')),
 mensajes_count integer not null default 0, ultimo_mensaje_at timestamptz not null default now(), created_at timestamptz not null default now());
CREATE TABLE public.lr_suite_agenda_config(app_id text primary key default 'lr-suite-agenda', bot_activo boolean not null default true);
INSERT INTO public.lr_suite_agenda_config DEFAULT VALUES;
CREATE TABLE public.lr_suite_agenda_citas(id uuid primary key default gen_random_uuid(), inicio timestamptz not null, fin timestamptz not null,
 tipo text not null default 'reunion', estado text not null default 'confirmada', nombre text not null, wa_id text, meet_url text,
 origen text not null default 'asistente', created_at timestamptz not null default now());`);
for (const name of [
  '20261109083029_acrm_contacto_compartido.sql', '20261109084815_acrm_pacing_acciones.sql',
  '20261109090317_acrm_atribucion_orden_eventos.sql', '20261109213000_acrm_embudo_mensajes.sql',
  '20261110010000_acrm_cotizaciones.sql', '20261110020000_acrm_cotizaciones_campos.sql',
  '20261110030000_acrm_cotizado_sigue_a_enviada.sql', '20261110070000_acrm_hitos.sql',
  '20261110090000_acrm_bot_whatsapp.sql', '20261112060618_acrm_contactado_por.sql',
  '20261122034545_acrm_atribuir_primer_contacto.sql'
]) await db.exec(readFileSync('../../supabase/migrations/' + name, 'utf8'));

const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const lead = 'wa:123456789:51987654321';
const etapa = async () => (await q('SELECT etapa FROM public.lr_acrm_embudo WHERE captura=$1', [lead]))[0].etapa;

// ── Llega un lead de un anuncio ────────────────────────────────────────────
await db.exec('RESET ROLE;SET ROLE service_role;');
await q('SELECT public.lr_acrm_recibir_meta($1)', [JSON.stringify({id: 'wamid.1', phone_id: '123456789', telefono: '51987654321',
  nombre: 'Ana Lead', fecha: new Date(Date.now() - 60000).toISOString(), consulta: '¿Cuánto cuesta Meta Ads?', anuncio_id: '120200001'})]);
assert.equal(await etapa(), 'nuevo');
assert.equal((await q("SELECT count(*)::int n FROM public.lr_acrm_acciones WHERE captura=$1 AND tipo='respuesta' AND estado='pendiente'", [lead]))[0].n, 1,
  'el lead deja su tarea de responder');

// ── El bot responde ────────────────────────────────────────────────────────
const r = (await q('SELECT public.lr_acrm_bot_respondio($1,$2) AS r', [lead, 'Hola Ana, ¿de qué es tu marca?']))[0].r;
assert.deepEqual(r, {ok: true, respuestas_cerradas: 1}, 'la tarea de responder se cierra sola');
const m = (await q("SELECT autor,origen,direccion FROM public.lr_acrm_mensajes WHERE captura=$1 AND direccion='enviado'", [lead]))[0];
assert.deepEqual([m.autor, m.origen], [null, 'agente'], 'el mensaje del bot va sin autor del equipo');
assert.equal(await etapa(), 'contactado', 'y mueve el embudo como cualquier respuesta');
const autor = async () => (await q('SELECT contactado_por FROM public.lr_acrm_capturas WHERE clave=$1', [lead]))[0].contactado_por;
assert.equal(await autor(), null, 'el bot deja el lead sin responsable humano');
await assert.rejects(q("INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen) VALUES($1,'enviado','x',now(),'manual')", [lead]),
  /check/i, 'un mensaje enviado a mano sigue necesitando autor');

// ── El lead contesta y el bot agenda ───────────────────────────────────────
await q('SELECT public.lr_acrm_recibir_meta($1)', [JSON.stringify({id: 'wamid.2', phone_id: '123456789', telefono: '51987654321',
  nombre: 'Ana Lead', fecha: new Date().toISOString(), consulta: 'Una tienda de ropa, ¿podemos hablar el jueves?'})]);
assert.equal(await etapa(), 'respondio');
await q('SELECT public.lr_acrm_bot_respondio($1,$2,$3,$4,$5)', [lead, 'Listo, quedó el jueves a las 11.', 'wamid.out', '2099-11-12T16:00:00Z', 'jueves 12 a las 11:00']);
const hito = (await q("SELECT canal,accion,vence_en FROM public.lr_acrm_acciones WHERE captura=$1 AND canal='reunion'", [lead]))[0];
assert.ok(hito, 'la reunión queda como hito en la ficha');
assert.match(hito.accion, /Reunión agendada por el bot · jueves 12 a las 11:00/);
assert.equal(new Date(hito.vence_en).toISOString(), '2099-11-12T16:00:00.000Z');
assert.deepEqual((await q("SELECT public.lr_acrm_bot_respondio('wa:1:0000000','x') AS r"))[0].r, {ok: false, motivo: 'sin_captura'});

// ── Si el bot transfiere a una persona, la tarea de responder sigue abierta ──
await q('SELECT public.lr_acrm_recibir_meta($1)', [JSON.stringify({id: 'wamid.3', phone_id: '123456789', telefono: '51987654321',
  nombre: 'Ana Lead', fecha: new Date().toISOString(), consulta: 'Quiero hablar con una persona'})]);
const t = (await q('SELECT public.lr_acrm_bot_respondio($1,$2,NULL,NULL,NULL,true) AS r', [lead, 'Le paso tu consulta a un compañero del equipo para que te atienda directamente. Te escribe en breve.']))[0].r;
assert.equal(t.respuestas_cerradas, 0, 'transferir no cierra la tarea: la respuesta la debe una persona');
assert.equal((await q("SELECT count(*)::int n FROM public.lr_acrm_acciones WHERE captura=$1 AND tipo='respuesta' AND estado='pendiente'", [lead]))[0].n, 1);

// ── Nadie de afuera puede hacerlo hablar ───────────────────────────────────
await db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','${uid(1)}',false);SET ROLE authenticated;`);
await assert.rejects(q('SELECT public.lr_acrm_bot_respondio($1,$2)', [lead, 'x']), /permission denied/, 'solo la función del bot, con service_role');

// El marcador no le cuenta al equipo lo que escribió el bot.
// El mes en hora de Lima, que es como lo recorta el marcador: con date_trunc sobre now() el día 1
// se pedía un mes y se medía otro, y el cero de abajo salía sin probar nada. Ver lib-mes.mjs.
const marcador = (await q("SELECT public.lr_acrm_marcador('" + mesDeLima(new Date()) + "'::date) AS m"))[0].m;
assert.equal(marcador.personas[0].mensajes, 0, 'la racha y los mensajes del equipo no incluyen al bot');
assert.equal(marcador.personas[0].racha, 0);
await q("SELECT public.lr_acrm_operar('mensaje',$1)", [JSON.stringify({captura: lead, direccion: 'enviado', texto: 'Te atiendo personalmente.'})]);
assert.equal(await autor(), uid(1), 'la primera respuesta humana se atribuye aunque el bot ya haya movido la etapa');

// ── El equipo toma la conversación desde la ficha ──────────────────────────
const inicial = (await q('SELECT public.lr_acrm_bot_estado($1) AS e', [lead]))[0].e;
assert.deepEqual([inicial.estado, inicial.fase, inicial.bot_activo], ['bot', 'sin_chat', true], 'sin conversación todavía, atiende el bot');
const otro = 'wa:123456789:51911122233';
const fase = async () => (await q('SELECT public.lr_acrm_bot_tablero($1) AS t', [[lead, otro, 'li:https://www.linkedin.com/in/x']]))[0].t;
assert.deepEqual((await fase()).estados, {[lead]: 'sin_chat', [otro]: 'sin_chat'}, 'la tabla solo pregunta por los leads de WhatsApp');
await db.exec(`RESET ROLE;INSERT INTO public.lr_suite_agenda_conversaciones(wa_id,etapa) VALUES('51987654321','diagnostico'),('51911122233','datos');SET ROLE authenticated;`);
assert.deepEqual((await fase()).estados, {[lead]: 'respondiendo', [otro]: 'buscando'});
await db.exec(`RESET ROLE;INSERT INTO public.lr_suite_agenda_citas(inicio,fin,nombre,wa_id) VALUES(now()+interval '2 days',now()+interval '2 days 30 minutes','Ana','51987654321'),
 (now()+interval '3 days',now()+interval '3 days 30 minutes','Otro','51900000000'),(now()+interval '4 days',now()+interval '4 days 30 minutes','Equipo','51900000001');
 UPDATE public.lr_suite_agenda_citas SET origen='equipo' WHERE nombre='Equipo';SET ROLE authenticated;`);
const tablero = await fase();
assert.equal(tablero.estados[lead], 'agendada', 'con cita por venir, la tabla dice «Cita agendada»');
assert.deepEqual([tablero.activo, tablero.agendados_hoy], [true, 2], 'agendados hoy cuenta solo las citas que puso el bot');
assert.ok((await q('SELECT public.lr_acrm_bot_estado($1) AS e', [lead]))[0].e.cita.inicio, 'la ficha trae la próxima cita');
assert.equal((await q('SELECT public.lr_acrm_bot_control($1,true) AS r', [lead]))[0].r.estado, 'humano');
await db.exec('RESET ROLE;');
assert.equal((await q("SELECT estado FROM public.lr_suite_agenda_conversaciones WHERE wa_id='51987654321'"))[0].estado, 'humano', 'el bot calla');
await db.exec(`RESET ROLE;UPDATE public.lr_suite_agenda_conversaciones SET atencion='solicitud';SELECT set_config('request.jwt.claim.sub','${uid(1)}',false);SET ROLE authenticated;`);
await q('SELECT public.lr_acrm_bot_control($1,false)', [lead]);
const vuelta = (await q('SELECT public.lr_acrm_bot_estado($1) AS e', [lead]))[0].e;
assert.deepEqual([vuelta.estado, vuelta.atencion], ['bot', null], 'al devolverla, vuelve el bot y se limpia la alerta');
await q('SELECT public.lr_acrm_bot_control($1,true)', [otro]);
assert.equal((await fase()).estados[otro], 'humano', 'tomada por el equipo, la tabla dice «Control humano»');
await assert.rejects(q("SELECT private.lr_acrm_bot_fase('51987654321')"), /permission denied/, 'la fase solo se lee por el tablero y la ficha');
await assert.rejects(q("SELECT public.lr_acrm_bot_control('li:https://www.linkedin.com/in/x',true)"), /Solo los leads de WhatsApp/);
await db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000009',false);SET ROLE authenticated;`);
await assert.rejects(q('SELECT public.lr_acrm_bot_control($1,true)', [lead]), /autorizada/, 'sin estar habilitado en el ACRM, no');

console.log('PASS bot: lo que responde el bot queda en el hilo sin autor, mueve el embudo, cierra la tarea de responder, no suma al marcador del equipo y su reunión queda como hito; si transfiere, la tarea sigue abierta; la tabla ve en qué va con cada lead y las citas que agendó hoy; solo la service_role lo anota, y el equipo toma y devuelve la conversación desde la ficha.');
await db.close();
