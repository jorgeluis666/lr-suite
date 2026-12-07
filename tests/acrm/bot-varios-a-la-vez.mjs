// Qué pasa cuando llegan varios mensajes de WhatsApp en el mismo segundo.
//
// El 7-12-2026 entraron un sticker, una nota de voz y un emoji en dos segundos. La nota de voz se
// contesta con una frase fija, sin consultar al modelo, así que su respuesta se guardó antes de que
// los otros dos leyeran el historial. Los dos vieron una conversación que acababa en un mensaje
// nuestro y Claude los rechazó con «400 does not support assistant message prefill»: el cliente se
// quedó sin respuesta al sticker y al emoji.
//
// asistente.ts es de Deno; se empaqueta con esbuild con Claude y Supabase de mentira, para probar
// el código real sin llamar a nadie.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'bot-varios-'));
writeFileSync(join(dir, 'anthropic.js'), `export default class { constructor(){ this.messages = {create: (p) => globalThis.__claude(p)}; } }`);
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'asistente.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/asistente.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@anthropic-ai/sdk': join(dir, 'anthropic.js'), '@supabase/supabase-js': join(dir, 'supabase.js')}
});
globalThis.Deno = {env: {get: (k) => ({ANTHROPIC_API_KEY: 'x', SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'})[k]}};
const tabla = () => {
  const q = {insert: () => Promise.resolve({error: null}),
    update: () => ({eq: () => Promise.resolve({error: null})}),
    select: () => q, eq: () => q, order: () => q, limit: () => Promise.resolve({data: [], error: null}),
    maybeSingle: () => Promise.resolve({data: null, error: null})};
  return q;
};
globalThis.__db = {from: tabla, rpc: async () => ({data: null, error: null})};
const A = await import(pathToFileURL(salida).href);

const ctx = (extra = {}) => ({
  conversacion: {wa_id: '51987654321', etapa: 'diagnostico', resumen: '', estado: 'bot'},
  config: {zona_horaria: 'America/Lima', tipos: [], duracion_default_min: 30, modelo_conversacion: 'm', modelo_validacion: 'm'},
  estandares: {idioma: 'español', largo_max: 700, requisitos_cita: [], siempre: [], nunca: [], derivar_si: [], tono: '', limites: {}, respuesta_segura: 'Te escribe una persona del equipo.'},
  conocimiento: [], citaCreada: null, huecosOfrecidos: [], ...extra
});

// Captura lo que se le manda a Claude y responde cualquier cosa.
let visto = null;
globalThis.__claude = async (p) => {
  visto = p;
  return {stop_reason: 'end_turn', content: [{type: 'text', text: 'Listo.'}]};
};

test('varios mensajes a la vez: la conversación siempre acaba en el cliente', async () => {
  // Lo que leyó el sticker: su propio mensaje, los otros dos que entraron a la vez y la respuesta
  // fija que la nota de voz alcanzó a guardar antes.
  await A.redactar(ctx({turno: 'wamid.sticker'}), [
    {rol: 'cliente', texto: 'Hola', wa_message_id: 'wamid.hola'},
    {rol: 'asistente', texto: '¡Hola! ¿Qué vende tu marca?', wa_message_id: 'wamid.r1'},
    {rol: 'cliente', texto: '(sticker)', wa_message_id: 'wamid.sticker'},
    {rol: 'cliente', texto: '(audio)', wa_message_id: 'wamid.audio'},
    {rol: 'cliente', texto: '😛', wa_message_id: 'wamid.emoji'},
    {rol: 'asistente', texto: 'Recibí una nota de voz, pero todavía no las escucho.', wa_message_id: 'wamid.r2'}
  ]);

  const ms = visto.messages;
  assert.equal(ms[ms.length - 1].role, 'user', 'no se le entrega a Claude un turno nuestro al final');
  assert.ok(!ms.some((m) => typeof m.content === 'string' && /todavía no las escucho/.test(m.content)),
    'la respuesta fija que llegó primero no se cuela al final');
  assert.equal(ms.length, 5, 'el resto de la conversación se conserva entero');
  assert.equal(ms[1].role, 'assistant', 'incluida nuestra respuesta de en medio');
});

test('una conversación normal no se toca', async () => {
  await A.redactar(ctx({turno: 'wamid.2'}), [
    {rol: 'cliente', texto: 'Hola', wa_message_id: 'wamid.1'},
    {rol: 'asistente', texto: '¿Qué vende tu marca?', wa_message_id: 'wamid.r1'},
    {rol: 'cliente', texto: 'Ropa de bebé', wa_message_id: 'wamid.2'}
  ]);
  assert.equal(visto.messages.length, 3);
  assert.equal(visto.messages[2].content, 'Ropa de bebé');
});

test('la imagen se pega al mensaje que la trajo, no al último', async () => {
  // El sticker entró primero; el emoji, medio segundo después. La imagen es del sticker.
  await A.redactar(ctx({turno: 'wamid.sticker', imagen: {base64: 'AAAA', mime: 'image/webp'}}), [
    {rol: 'cliente', texto: '(sticker)', wa_message_id: 'wamid.sticker'},
    {rol: 'cliente', texto: '😛', wa_message_id: 'wamid.emoji'}
  ]);

  const ms = visto.messages;
  assert.ok(Array.isArray(ms[0].content), 'la imagen va en el mensaje del sticker');
  assert.equal(ms[0].content[0].type, 'image');
  assert.equal(ms[0].content[0].source.media_type, 'image/webp');
  assert.equal(ms[0].content[1].text, '(sticker)');
  assert.equal(ms[1].content, '😛', 'y el mensaje de después se queda como estaba');
});

test('sin wa_message_id que coincida, la imagen va al último mensaje del cliente', async () => {
  await A.redactar(ctx({turno: 'wamid.perdido', imagen: {base64: 'AAAA', mime: 'image/jpeg'}}), [
    {rol: 'cliente', texto: 'Mira esto', wa_message_id: 'wamid.otro'}
  ]);
  assert.ok(Array.isArray(visto.messages[0].content));
  assert.equal(visto.messages[0].content[0].type, 'image');
});
