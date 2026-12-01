// «Actualización de etiquetas»: el botón de la ficha del Agente CRM · Supervisor.
//
// Lo que se comprueba es el reparto de trabajo entre la base y el modelo, que es lo que hace que
// esto no cueste una fortuna: al agente solo se le manda la conversación de los que una regla no
// pudo decidir, y sin un dato más de la ficha. Y del lado de la base, que una pantalla no pueda
// escribir una etiqueta como si la hubiera calculado una regla.
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const dom = new JSDOM('<!doctype html><div id="r"></div>');
global.window = dom.window;
global.document = dom.window.document;
new Function(readFileSync('../../src/modules/prospeccion/acrm-resegmentar.js', 'utf8'))();
const R = dom.window.LRACRMResegmentar;

// ── Lo que se le manda al modelo ─────────────────────────────────────────
const leads = [{
  captura: 'wa:0:51999',
  nombre: 'Marisa',
  telefono: '51999000111',
  etiqueta_hoy: null,
  conversacion: [
    {de: 'recibido', texto: 'me interesa el curso de Meta Ads', cuando: '2026-11-02T10:00:00Z'},
    {de: 'enviado', texto: 'te cuento', cuando: '2026-11-02T10:05:00Z'}
  ]
}];
const [paraEl] = R.paraElAgente(leads);
assert.deepEqual(Object.keys(paraEl).sort(), ['captura', 'conversacion'],
  'al modelo le va la conversación y la clave, no el teléfono ni el resto de la ficha');
assert.equal(paraEl.conversacion[0].de, 'cliente', 'y el lado se dice en castellano, no «recibido»');
assert.equal(paraEl.conversacion[1].de, 'nosotros');

// Un lead sin conversación no se manda: no hay nada que leer y se pagaría igual.
assert.equal(R.paraElAgente([{captura: 'x', conversacion: []}]).length, 0);
// Ni más de los que caben en una pasada.
assert.equal(
  R.paraElAgente(Array.from({length: 80}, (_, i) => ({captura: 'c' + i, conversacion: [{de: 'recibido', texto: 'hola'}]}))).length,
  R.TOPE_AGENTE, 'el tope es el que es: una pasada no son cuatro mil leads');
// Un mensaje larguísimo se recorta antes de salir.
const largo = R.paraElAgente([{captura: 'y', conversacion: [{de: 'recibido', texto: 'a'.repeat(900)}]}]);
assert.equal(largo[0].conversacion[0].texto.length, 400);

assert.deepEqual(R.resumenCambios([{a: 'wa_lead_nuevo'}, {a: 'wa_lead_nuevo'}, {a: 'wa_frio_sin_contexto'}]),
  [['wa_lead_nuevo', 2], ['wa_frio_sin_contexto', 1]],
  'el reparto se enseña de mayor a menor, que es como se mira');

// ── Lo que la base deja escribir desde una pantalla ──────────────────────
const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES ('${uid(1)}','Jorge',true);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_acrm_capturas(clave text PRIMARY KEY,canal text NOT NULL DEFAULT 'meta_whatsapp',nombre text NOT NULL,
 capturado_en timestamptz NOT NULL DEFAULT now(),consulta text NOT NULL DEFAULT '',telefono text NOT NULL DEFAULT '',ultimo_mensaje_en timestamptz);
CREATE TABLE public.lr_acrm_mensajes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 captura text NOT NULL REFERENCES public.lr_acrm_capturas(clave) ON DELETE CASCADE,
 direccion text NOT NULL CHECK(direccion IN ('enviado','recibido')), texto text NOT NULL,
 enviado_en timestamptz NOT NULL, autor uuid, origen text NOT NULL DEFAULT 'manual');
CREATE TABLE public.lr_acrm_cotizaciones(id text PRIMARY KEY, captura text, estado text NOT NULL DEFAULT 'enviada');
CREATE TABLE public.lr_acrm_acciones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), captura text NOT NULL, canal text);
INSERT INTO public.lr_acrm_capturas(clave,nombre) VALUES ('wa:0:51999000111','Marisa');`);
await db.exec(readFileSync('../../supabase/migrations/20261201160000_acrm_etiquetas.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261201180000_acrm_etiquetas_afinar.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261202010000_acrm_etiquetar_desde_el_panel.sql', 'utf8'));
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);

const etiquetar = (datos) => db.query('SELECT public.lr_acrm_etiquetar($1) AS r', [JSON.stringify(datos)]);
const leer = async () => (await db.query(
  `SELECT etiqueta,origen,fijada FROM public.lr_acrm_lead_etiqueta WHERE captura='wa:0:51999000111'`)).rows[0];

// Aprobar una propuesta del agente: eso sí.
await etiquetar({captura: 'wa:0:51999000111', etiqueta: 'wa_react_curso_ads', motivo: 'Preguntó por el curso', origen: 'agente'});
assert.deepEqual(await leer(), {etiqueta: 'wa_react_curso_ads', origen: 'agente', fijada: false});

// Una decisión del equipo también, y esa queda fijada.
await etiquetar({captura: 'wa:0:51999000111', etiqueta: 'descartado_no_contactar', motivo: 'Pidió la baja', origen: 'persona'});
assert.equal((await leer()).fijada, true);

// Pero una pantalla no puede escribir como si lo hubiera calculado una regla: si pudiera, una
// decisión a mano quedaría disfrazada de cálculo y la siguiente pasada la pisaría sin avisar.
await assert.rejects(
  etiquetar({captura: 'wa:0:51999000111', etiqueta: 'wa_lead_nuevo', origen: 'regla'}),
  /solo se etiqueta como/);

console.log('resegmentar.mjs: todo en orden');
