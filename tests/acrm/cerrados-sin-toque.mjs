// Lo cerrado no recibe nada automático (20261229233000): ni cola, ni primer contacto, ni
// reenganche por etiqueta. Los tres cierres son «no interesado», «ganado» y «perdido».
//
// Lo que se puede romper sin ruido:
//   · Que cambiar de etapa deje la acción pendiente puesta: el agente la prioriza y alguien le
//     escribe a quien ya dijo que no.
//   · Que «preparar» le cree un primer contacto nuevo. Sin esto, el borrado no sirve de nada:
//     la siguiente priorización lo repone.
//   · Que se lleve por delante las acciones de quien sigue en juego.
//   · Que las que ya estaban puestas antes de la migración se queden ahí para siempre.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${uid(1)}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES('${uid(1)}','Jorge Luis',true);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_pros_contactos_propios(usuario_id uuid,linkedin_url text,nombre text,apellido text,primera_carga_en timestamptz);
INSERT INTO public.lr_pros_contactos_propios SELECT '${uid(1)}','https://www.linkedin.com/in/person-'||n,'Persona',n::text,'2026-11-01 05:00:00+00' FROM generate_series(1,8)n;
CREATE VIEW public.lr_pros_contactos_unificados AS SELECT DISTINCT linkedin_url FROM public.lr_pros_contactos_propios;
GRANT SELECT ON public.lr_pros_colaboradores,public.lr_pros_contactos_unificados TO authenticated,service_role;
CREATE PUBLICATION supabase_realtime;
CREATE TABLE public.lr_suite_private_data(key text primary key, payload jsonb);`);
const aplicar = (name) => db.exec(readFileSync(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8'));
for (const name of [
  '20261109083029_acrm_contacto_compartido.sql', '20261109084815_acrm_pacing_acciones.sql',
  '20261109090317_acrm_atribucion_orden_eventos.sql', '20261109213000_acrm_embudo_mensajes.sql',
  '20261110010000_acrm_cotizaciones.sql', '20261110020000_acrm_cotizaciones_campos.sql',
  '20261110030000_acrm_cotizado_sigue_a_enviada.sql',
  // Tandas y etiquetas: no se ejercitan aquí, pero lr_acrm_tanda declara sus filas con %rowtype y
  // sin esas tablas no compila al crearse.
  '20261114110000_acrm_telefono.sql', '20261201120000_acrm_tandas.sql', '20261201160000_acrm_etiquetas.sql',
  '20261208030000_acrm_fecha_envio_en_hora_de_lima.sql',
  '20261212150000_acrm_cotizacion_proximo_seguimiento.sql',
  '20261229230000_acrm_no_interesado.sql'
]) await aplicar(name);

const sesion = () => db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false);SET ROLE authenticated;`);
const op = async (a, d) => (await db.query('SELECT public.lr_acrm_operar($1,$2) AS r', [a, JSON.stringify(d)])).rows[0].r;
const li = (n) => `li:https://www.linkedin.com/in/person-${n}`;
const fila = async (n) => (await db.query('SELECT * FROM public.lr_acrm_embudo WHERE captura=$1', [li(n)])).rows[0];
const mover = async (n, etapa) => op('etapa', {captura: li(n), etapa, version: (await fila(n)).version});
const pendientes = async (n) => (await db.query(
  `SELECT count(*)::int AS c FROM public.lr_acrm_acciones WHERE captura=$1 AND estado='pendiente'`, [li(n)]
)).rows[0].c;
const agendar = async (n) => op('crear', {
  captura: li(n), responsable: uid(1), accion: 'Escribirle por LinkedIn', vence_en: '2026-12-30 14:00:00+00'
});
// Deja al lead en «contactado» con una acción pendiente, que es como llega a la cola de verdad.
const enLaCola = async (n) => {
  await op('mensaje', {captura: li(n), direccion: 'enviado', texto: 'Hola'});
  await agendar(n);
  assert.equal(await pendientes(n), 1, `la acción de ${n} tendría que estar pendiente`);
};

await sesion();

// ── Lo que ya estaba puesto antes de la migración ────────────────────────
await enLaCola(1);
await mover(1, 'perdido');
assert.equal(await pendientes(1), 1, 'antes de la migración, cerrar no retiraba nada');

await db.exec('RESET ROLE');
await aplicar('20261229233000_acrm_cerrados_sin_toque.sql');
await aplicar('20261229233000_acrm_cerrados_sin_toque.sql'); // dos veces no rompe nada
await sesion();
assert.equal(await pendientes(1), 0, 'la migración retira las que colgaban de un lead ya cerrado');

// ── Los tres cierres retiran la acción pendiente ─────────────────────────
for (const [n, cierre] of [[2, 'no_interesado'], [3, 'ganado'], [4, 'perdido']]) {
  await enLaCola(n);
  await mover(n, cierre);
  assert.equal(await pendientes(n), 0, `al entrar en «${cierre}» no queda nada pendiente`);
}

// ── Quien sigue en juego conserva la suya ────────────────────────────────
await enLaCola(5);
await mover(5, 'cotizado');
assert.equal(await pendientes(5), 1, 'cotizar no es cerrar: su seguimiento sigue');
await op('mensaje', {captura: li(6), direccion: 'enviado', texto: 'Hola'});
await op('mensaje', {captura: li(6), direccion: 'recibido', texto: 'Cuéntame más'});
await agendar(6);
assert.equal((await fila(6)).etapa, 'respondio');
assert.equal(await pendientes(6), 1, 'a quien responde no se le toca la cola');

// Y si cambia de opinión, se le puede volver a agendar: la etapa no bloquea nada.
await mover(2, 'respondio');
await agendar(2);
assert.equal(await pendientes(2), 1, 'quien vuelve a «Respondió» vuelve a tener cola');

// ── «preparar» no le estrena un primer contacto a quien está cerrado ─────
// Es la otra mitad: sin esto, la siguiente priorización repone lo que se acaba de borrar.
await op('mensaje', {captura: li(7), direccion: 'enviado', texto: 'Hola'});
await mover(7, 'no_interesado');
assert.equal(await pendientes(7), 0);
await op('preparar');
assert.equal(await pendientes(7), 0, 'a quien dijo que no no se le estrena un primer contacto');
const estrenadas = (await db.query(
  `SELECT count(*)::int AS c FROM public.lr_acrm_acciones WHERE tipo='primer_contacto' AND estado='pendiente'`
)).rows[0].c;
assert.ok(estrenadas > 0, 'y a los que siguen libres sí se les prepara trabajo');
assert.equal(await pendientes(4), 0, 'tampoco al que se perdió');

// ── La otra puerta de atrás: el toque de la cotización ───────────────────
// «preparar» llama a cotizaciones_al_dia antes que a nada, y esa función reponía el toque de
// cualquier cotización viva sin mirar el embudo, con otro responsable encima.
await op('cotizacion', {
  id: 'COT-8', captura: li(8), cliente: 'Persona 8', monto: 500, estado: 'enviada', enviada: '2026-12-20'
});
assert.equal((await fila(8)).etapa, 'cotizado', 'la cotización lo pone en «Cotizado»');
await op('preparar');
assert.ok(await pendientes(8) > 0, 'con la cotización viva, su toque existe');
await mover(8, 'perdido');
assert.equal(await pendientes(8), 0, 'cerrarlo retira el toque');
await op('preparar');
assert.equal(await pendientes(8), 0, 'y preparar no se lo repone aunque la cotización siga «enviada»');

// ── El reenganche por etiqueta ───────────────────────────────────────────
// La rama crear_de_etiqueta necesita media máquina de segmentos para correr, así que aquí se
// comprueba sobre el SQL que de verdad se despliega: que su consulta lleva el filtro.
const sql = readFileSync(new URL('../../supabase/migrations/20261229233000_acrm_cerrados_sin_toque.sql', import.meta.url), 'utf8');
const rama = sql.slice(sql.indexOf("IF p_accion = 'crear_de_etiqueta' THEN"), sql.indexOf("IF p_accion = 'plantilla_de_etiqueta' THEN"));
assert.ok(rama.includes('lr_acrm_etapa_sin_toque'), 'el reenganche por etiqueta tiene que saltarse a los cerrados');
assert.ok(
  rama.indexOf('lr_acrm_etapa_sin_toque') < rama.indexOf('LIMIT 500'),
  'y el filtro va en la consulta que elige a quién se le escribe'
);
// Y al enviar, por si se cerró entre aprobar y mandar: ahí queda «frenado» con su motivo, y solo
// en las tandas de segmento, porque pegar una lista a mano es un acto deliberado.
const envio = sql.slice(sql.indexOf('FUNCTION private.lr_acrm_tanda_siguiente'));
const freno = envio.slice(envio.indexOf('v_es_segmento AND EXISTS'), envio.indexOf("v_motivo := 'ya no está en este segmento'"));
assert.ok(freno.includes('lr_acrm_etapa_sin_toque'), 'el envío del reenganche tiene que mirar la etapa');
assert.ok(freno.includes('se cerró después de aprobarse'), 'y dejar dicho por qué se frenó');

console.log('PASS cerrados-sin-toque: los tres cierres salen de la cola, preparar no los repone y el reenganche los salta.');
