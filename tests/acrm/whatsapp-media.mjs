// Lo que llega por WhatsApp que no es texto: qué se reconoce, qué puede mirar el modelo y cómo
// se baja de Meta. Es la pieza que hacía que una captura de pantalla —justo lo que hay que
// mirar— recibiera «solo puedo leer mensajes de texto».
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'media-'));
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'whatsapp.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/whatsapp.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});
globalThis.Deno = {env: {get: (k) => ({SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k', WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_ID: '555'})[k]}};
globalThis.__db = {from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data: null, error: null})})})})};
const W = await import(pathToFileURL(salida).href);

const sobre = (mensaje) => ({entry: [{id: '900', changes: [{value: {contacts: [{profile: {name: 'Gonza'}}], messages: [mensaje]}}]}]});

// ── Qué se reconoce ───────────────────────────────────────────────────────
const sticker = W.mensajesEntrantes(sobre({from: '51999', id: 'wamid.1', type: 'sticker', sticker: {id: 'm1', mime_type: 'image/webp'}}))[0];
assert.equal(sticker.media.clase, 'sticker');
assert.equal(W.elModeloLoPuedeVer(sticker.media), true, 'un sticker es un webp y el modelo lo ve');

const foto = W.mensajesEntrantes(sobre({from: '51999', id: 'wamid.2', type: 'image', image: {id: 'm2', mime_type: 'image/jpeg', caption: 'Mira mi cuenta'}}))[0];
assert.equal(foto.media.pie, 'Mira mi cuenta', 'el pie de foto es medio mensaje y no se pierde');
assert.equal(W.elModeloLoPuedeVer(foto.media), true);

const pdf = W.mensajesEntrantes(sobre({from: '51999', id: 'wamid.3', type: 'document', document: {id: 'm3', mime_type: 'application/pdf', filename: 'propuesta.pdf'}}))[0];
assert.equal(pdf.media.archivo, 'propuesta.pdf');
assert.equal(W.elModeloLoPuedeVer(pdf.media), false, 'un PDF no se mira: se dice que llegó');
assert.equal(W.elModeloLoPuedeVer(W.mensajesEntrantes(sobre({from: '51999', id: 'wamid.4', type: 'audio', audio: {id: 'm4', mime_type: 'audio/ogg'}}))[0].media), false);
// Un texto sigue sin traer media, que es lo que decide el camino en el webhook.
assert.equal(W.mensajesEntrantes(sobre({from: '51999', id: 'wamid.5', type: 'text', text: {body: 'hola'}}))[0].media, undefined);

// ── La descarga ───────────────────────────────────────────────────────────
const pedidas = [];
globalThis.fetch = async (url, opciones) => {
  pedidas.push({url: String(url), auth: opciones?.headers?.authorization});
  if (String(url).endsWith('/m2')) {
    return {ok: true, json: async () => ({url: 'https://lookaside.test/archivo', mime_type: 'image/jpeg', file_size: 1024})};
  }
  return {ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer};
};
const bajado = await W.descargarMedia('m2');
assert.equal(bajado.mime, 'image/jpeg');
assert.equal(bajado.base64, Buffer.from([1, 2, 3, 4]).toString('base64'));
// Las dos llamadas van con el token: la de descarga también, o Meta devuelve 401.
assert.equal(pedidas.length, 2);
assert.equal(pedidas[0].auth, 'Bearer tok');
assert.equal(pedidas[1].auth, 'Bearer tok');

// Lo que pesa de más no se baja: una foto de celular ronda los 2 MB.
globalThis.fetch = async () => ({ok: true, json: async () => ({url: 'https://lookaside.test/x', mime_type: 'image/jpeg', file_size: 9 * 1024 * 1024})});
assert.equal(await W.descargarMedia('m9'), null);
// Y si Meta falla, la conversación sigue sin la imagen en vez de romperse.
globalThis.fetch = async () => { throw new Error('sin red'); };
assert.equal(await W.descargarMedia('m2'), null);

console.log('✓ media: sticker e imagen se leen, lo demás se reconoce, y la descarga lleva el token');
