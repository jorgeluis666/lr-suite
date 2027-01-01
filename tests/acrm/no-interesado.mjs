// «No interesado» (20261229230000): quien contestó que no busca esto sale de «Respondieron» sin
// perder que respondió, puede cambiar de opinión y no se confunde con una venta perdida.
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
INSERT INTO public.lr_pros_contactos_propios SELECT '${uid(1)}','https://www.linkedin.com/in/person-'||n,'Persona',n::text,'2026-11-01 05:00:00+00' FROM generate_series(1,4)n;
CREATE VIEW public.lr_pros_contactos_unificados AS SELECT DISTINCT linkedin_url FROM public.lr_pros_contactos_propios;
GRANT SELECT ON public.lr_pros_colaboradores,public.lr_pros_contactos_unificados TO authenticated,service_role;
CREATE PUBLICATION supabase_realtime;
CREATE TABLE public.lr_suite_private_data(key text primary key, payload jsonb);`);
const aplicar = (name) => db.exec(readFileSync('../../supabase/migrations/' + name, 'utf8'));
for (const name of [
  '20261109083029_acrm_contacto_compartido.sql', '20261109084815_acrm_pacing_acciones.sql',
  '20261109090317_acrm_atribucion_orden_eventos.sql', '20261109213000_acrm_embudo_mensajes.sql',
  '20261110010000_acrm_cotizaciones.sql', '20261110020000_acrm_cotizaciones_campos.sql',
  '20261110030000_acrm_cotizado_sigue_a_enviada.sql', '20261208030000_acrm_fecha_envio_en_hora_de_lima.sql'
]) await aplicar(name);

const sesion = () => db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false);SET ROLE authenticated;`);
const op = async (a, d) => (await db.query('SELECT public.lr_acrm_operar($1,$2) AS r', [a, JSON.stringify(d)])).rows[0].r;
const li = (n) => `li:https://www.linkedin.com/in/person-${n}`;
const fila = async (n) => (await db.query('SELECT * FROM public.lr_acrm_embudo WHERE captura=$1', [li(n)])).rows[0];
const mover = async (n, etapa) => op('etapa', {captura: li(n), etapa, version: (await fila(n)).version});

await sesion();
await op('mensaje', {captura: li(1), direccion: 'enviado', texto: 'Hola'});
await op('mensaje', {captura: li(1), direccion: 'recibido', texto: 'Por ahora no, gracias'});
const respondioEn = (await fila(1)).respondio_en;
await assert.rejects(mover(1, 'no_interesado'), /Etapa inválida/, 'sin la migración, la base no la conoce');

await db.exec('RESET ROLE');
await aplicar('20261229230000_acrm_no_interesado.sql');
await aplicar('20261229230000_acrm_no_interesado.sql'); // dos veces no rompe nada
await sesion();
assert.equal((await fila(1)).etapa, 'respondio', 'la migración no mueve a nadie');

await mover(1, 'no_interesado');
let e = await fila(1);
assert.equal(e.etapa, 'no_interesado');
assert.deepEqual(e.respondio_en, respondioEn, 'conserva cuándo respondió');
assert.equal(e.cerrado_en, null, 'no es una venta perdida: no cuenta como cierre');
await assert.rejects(mover(1, 'contactado'), /no retrocede/);
await mover(1, 'respondio');
assert.equal((await fila(1)).etapa, 'respondio', 'si cambia de opinión, vuelve a «Respondió»');

// Contestó fuera de la Suite: desde «Contactado» se marca directo y cuenta como respuesta.
await op('mensaje', {captura: li(2), direccion: 'enviado', texto: 'Hola'});
await mover(2, 'no_interesado');
assert.ok((await fila(2)).respondio_en, 'decir que no también es responder');
const mes = mesDeLima(new Date()); // en la zona del marcador, no en UTC: ver lib-mes.mjs
const canal = (await db.query('SELECT public.lr_acrm_marcador($1) AS r', [mes])).rows[0].r.canales.find((c) => c.canal === 'linkedin');
assert.equal(canal.respondieron, 2);
assert.equal(canal.perdidos, 0);

// Un mensaje más, en cualquier dirección, no lo saca de donde lo puso una persona.
await op('mensaje', {captura: li(2), direccion: 'recibido', texto: 'Gracias'});
assert.equal((await fila(2)).etapa, 'no_interesado');

// Con una cotización, vuelve al juego solo; y desde ahí ya no es «no interesado», es «perdido».
await op('cotizacion', {id: 'COT-1', captura: li(2), cliente: 'Persona 2', monto: 100, estado: 'enviada', enviada: '2026-12-01'});
assert.equal((await fila(2)).etapa, 'cotizado');
await assert.rejects(mover(2, 'no_interesado'), /no retrocede/);

console.log('PASS no-interesado: cuenta como respuesta, no como cierre; se reabre, se cotiza y la migración se puede repetir.');
