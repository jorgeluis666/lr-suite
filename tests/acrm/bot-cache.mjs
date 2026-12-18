// La caché de prompt del bot de la Agenda: el prompt va en dos bloques y solo el primero lleva la
// marca. Si lo que cambia de un mensaje a otro se colara en el bloque fijo, la caché no acertaría
// nunca y cada mensaje pagaría además el recargo de escribirla.
//
// Se empaqueta asistente.ts con esbuild y un Claude de mentira que anota lo que recibe.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'bot-cache-'));
writeFileSync(join(dir, 'anthropic.js'), `export default class { constructor(){ this.messages = {create: (p) => globalThis.__claude(p)}; } }`);
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'asistente.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/asistente.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@anthropic-ai/sdk': join(dir, 'anthropic.js'), '@supabase/supabase-js': join(dir, 'supabase.js')}
});
globalThis.Deno = {env: {get: (k) => ({ANTHROPIC_API_KEY: 'x', SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'})[k]}};
globalThis.__db = {
  from: () => ({
    select: () => ({eq: () => ({maybeSingle: async () => ({data: null, error: null})})}),
    insert: async () => ({error: null}),
    update: () => ({eq: async () => ({error: null})})
  }),
  rpc: async () => ({data: null, error: null})
};
const A = await import(pathToFileURL(salida).href);

const ctx = (config = {}, extra = {}) => ({
  conversacion: {wa_id: '51987654321', etapa: 'diagnostico', resumen: '', estado: 'bot'},
  config: {
    zona_horaria: 'America/Lima', tipos: [], duracion_default_min: 30,
    modelo_conversacion: 'm', modelo_validacion: 'm',
    tope_respuestas: 0, modo_gancho: false, largo_gancho: 320, motivo_reunion: '', ...config
  },
  estandares: {idioma: 'español', largo_max: 700, requisitos_cita: [], siempre: [], nunca: [], derivar_si: [], tono: '', limites: {}, respuesta_segura: 'Te escribe una persona.'},
  conocimiento: [{tipo: 'servicio', titulo: 'Meta Ads', contenido: 'Campañas y reportes.'}],
  citaCreada: null, huecosOfrecidos: [], ...extra
});

// ── 1. Las dos mitades pegadas son el prompt de siempre ────────────────────
const base = ctx({tope_respuestas: 5}, {respuestasDadas: 2});
const {fijo, variable} = A.promptSistemaPartes(base);
assert.equal(fijo + variable, A.promptSistema(base), 'promptSistema es fijo + variable');

// ── 2. El bloque fijo no se entera de lo que cambia entre mensajes ─────────
// Distintos mensajes, distintas conversaciones: el fijo tiene que ser el mismo, byte a byte.
const otros = [
  ctx({tope_respuestas: 5}, {respuestasDadas: 4}),
  ctx({tope_respuestas: 5}, {respuestasDadas: 5}),
  ctx({tope_respuestas: 5}, {seguimiento: 6}),
  ctx({tope_respuestas: 5}, {respuestasDadas: 1, lead: {anuncio: 'Anuncio de prueba', consulta: 'precios', etapa: 'nuevo'}}),
  {...ctx({tope_respuestas: 5}, {respuestasDadas: 2}), conversacion: {wa_id: '51900000000', etapa: 'cerrando', resumen: 'Nota del equipo', estado: 'bot'}},
];
for (const [i, o] of otros.entries()) {
  assert.equal(A.promptSistemaPartes(o).fijo, fijo, `caso ${i + 1}: el bloque fijo no cambia`);
}
// Y lo que cambia sí está en el variable: si no, el modelo dejaría de enterarse.
assert.match(A.promptSistemaPartes(otros[0]).variable, /Te quedan 1 respuesta/);
assert.match(A.promptSistemaPartes(otros[2]).variable, /Este mensaje lo empiezas tú/);
assert.match(A.promptSistemaPartes(otros[3]).variable, /Anuncio de prueba/);
assert.match(A.promptSistemaPartes(otros[4]).variable, /Nota del equipo/);
assert.match(A.promptSistemaPartes(otros[4]).variable, /# Estado de esta conversación/);
// El fijo lleva lo grande y estable.
for (const t of ['# Cómo te presentas', '# Lo que sabes del negocio', '# Estándares de la agencia', '# Seguridad', 'Campañas y reportes.']) {
  assert.ok(fijo.includes(t), `el fijo lleva «${t}»`);
}
for (const t of ['# Estado de esta conversación', '# Cuánto cuentas por aquí']) {
  assert.ok(!fijo.includes(t), `el fijo NO lleva «${t}»`);
}

// ── 3. Lo que se manda a la API ────────────────────────────────────────────
const recibidos = [];
globalThis.__claude = async (p) => {
  if (typeof p.system === 'string') {
    return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]};
  }
  recibidos.push(p);
  return {stop_reason: 'end_turn', content: [{type: 'text', text: 'Hola, ¿en qué te ayudo?'}], usage: {input_tokens: 10, output_tokens: 5}};
};
await A.redactar(base, [{rol: 'cliente', texto: 'Hola'}]);
assert.equal(recibidos.length, 1);
const sistema = recibidos[0].system;
assert.ok(Array.isArray(sistema) && sistema.length === 2, 'el system va en dos bloques');
assert.deepEqual(sistema[0].cache_control, {type: 'ephemeral'}, 'el primero lleva la marca de caché');
assert.equal(sistema[1].cache_control, undefined, 'el segundo, no: es el que cambia');
assert.equal(sistema[0].text.startsWith(fijo), true, 'el primero empieza por el fijo');
assert.equal(sistema[1].text, variable, 'el segundo es el variable tal cual');
assert.ok(recibidos[0].tools.length > 0, 'las herramientas van en la misma llamada: la marca las cubre también');

console.log('PASS caché de prompt: el system va en dos bloques, el fijo es idéntico entre mensajes y conversaciones y lleva la marca, y lo que cambia por mensaje viaja detrás, sin ella.');