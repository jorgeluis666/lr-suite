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
// El cliente de quien es el número: de aquí salen el token y el número, que antes eran los
// secretos de entorno. Los valores son los mismos de siempre, así que lo que se comprueba
// debajo no cambió de significado.
const LR = {tenantId: 'cero', phoneNumberId: '555', token: 'tok'};
const bajado = await W.descargarMedia(LR, 'm2');
assert.equal(bajado.mime, 'image/jpeg');
assert.equal(bajado.base64, Buffer.from([1, 2, 3, 4]).toString('base64'));
// Las dos llamadas van con el token: la de descarga también, o Meta devuelve 401.
assert.equal(pedidas.length, 2);
assert.equal(pedidas[0].auth, 'Bearer tok');
assert.equal(pedidas[1].auth, 'Bearer tok');

// Lo que pesa de más no se baja: una foto de celular ronda los 2 MB.
globalThis.fetch = async () => ({ok: true, json: async () => ({url: 'https://lookaside.test/x', mime_type: 'image/jpeg', file_size: 9 * 1024 * 1024})});
assert.equal(await W.descargarMedia(LR, 'm9'), null);
// Y si Meta falla, la conversación sigue sin la imagen en vez de romperse.
globalThis.fetch = async () => { throw new Error('sin red'); };
assert.equal(await W.descargarMedia(LR, 'm2'), null);

// ── Mandar un archivo ─────────────────────────────────────────────────────
// Son dos pasos: el archivo sube a /media y devuelve un id, y el mensaje apunta a ese id. Si se
// manda el mensaje con el archivo dentro, Meta lo rechaza.
const enviadas = [];
globalThis.fetch = async (url, opciones) => {
  enviadas.push({url: String(url), body: opciones?.body});
  if (String(url).endsWith('/media')) return {ok: true, json: async () => ({id: 'media-77'})};
  return {ok: true, json: async () => ({messages: [{id: 'wamid.out'}]})};
};
const subido = await W.subirMediaAMeta(LR, new Uint8Array([9, 9]), 'image/png', 'captura.png');
assert.equal(subido, 'media-77');
assert.match(enviadas[0].url, /\/555\/media$/, 'la subida va al número, no a /messages');

enviadas.length = 0;
assert.equal(await W.enviarMedia(LR, '51999', 'imagen', 'media-77', 'Mira esto'), 'wamid.out');
let cuerpo = JSON.parse(enviadas[0].body);
assert.equal(cuerpo.type, 'image');
assert.equal(cuerpo.image.id, 'media-77');
assert.equal(cuerpo.image.caption, 'Mira esto', 'la imagen lleva pie de foto');

// El documento lleva nombre de archivo; el sticker no admite ni pie ni nombre y Meta lo rechaza
// si se los manda.
enviadas.length = 0;
await W.enviarMedia(LR, '51999', 'documento', 'media-77', 'la propuesta', 'propuesta.pdf');
cuerpo = JSON.parse(enviadas[0].body);
assert.equal(cuerpo.document.filename, 'propuesta.pdf');
enviadas.length = 0;
await W.enviarMedia(LR, '51999', 'sticker', 'media-77', 'no debería ir');
cuerpo = JSON.parse(enviadas[0].body);
assert.equal(cuerpo.sticker.caption, undefined);
assert.equal(cuerpo.sticker.filename, undefined);

// Y lo que Meta rechaza se cuenta con su motivo, no con un «HTTP 400» pelado.
globalThis.fetch = async () => ({ok: false, status: 400, json: async () => ({error: {message: 'Sticker no cuadrado'}})});
await assert.rejects(() => W.enviarMedia(LR, '51999', 'sticker', 'media-77'), /Sticker no cuadrado/);

// ── Y lo que el multicliente tiene que garantizar ─────────────────────────
// Un segundo cliente escribe desde SU número y con SU token. Si esto falla, el adjunto de la
// Clínica Sur sale del WhatsApp de Lima Retail y lo ve su paciente.
const SUR = {tenantId: 'sur', phoneNumberId: '777', token: 'tok-sur'};
enviadas.length = 0;
globalThis.fetch = async (url, opciones) => {
  enviadas.push({url: String(url), auth: opciones?.headers?.authorization});
  if (String(url).endsWith('/media')) return {ok: true, json: async () => ({id: 'media-99'})};
  return {ok: true, json: async () => ({messages: [{id: 'wamid.sur'}]})};
};
await W.subirMediaAMeta(SUR, new Uint8Array([1]), 'image/png', 'x.png');
await W.enviarMedia(SUR, '51999', 'imagen', 'media-99', 'hola');
assert.match(enviadas[0].url, /\/777\/media$/, 'la subida va al número del cliente');
assert.match(enviadas[1].url, /\/777\/messages$/, 'y el mensaje sale de su número, no del nuestro');
for (const llamada of enviadas) {
  assert.equal(llamada.auth, 'Bearer tok-sur', 'con su token, no con el de Lima Retail');
}

// ── Cómo se clasifica y se nombra lo que se guarda ────────────────────────
const salidaMedia = join(dir, 'media.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/media.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salidaMedia, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});
const M = await import(pathToFileURL(salidaMedia).href);

// El mime manda, no la extensión: los nombres que llegan de un celular mienten a menudo.
assert.equal(M.claseDeMime('image/jpeg', 'foto.pdf'), 'imagen');
assert.equal(M.claseDeMime('audio/ogg; codecs=opus'), 'audio');
assert.equal(M.claseDeMime('application/pdf', 'x'), 'documento');
// Un webp solo puede viajar como sticker: WhatsApp no lo acepta como imagen.
assert.equal(M.claseDeMime('image/webp'), 'sticker');
// Sin mime se cae a la extensión, que es lo único que queda.
assert.equal(M.claseDeMime('', 'captura.PNG'), 'imagen');
assert.equal(M.claseDeMime('', 'cosa'), 'documento');

assert.equal(M.extensionDe('audio/ogg'), 'ogg');
assert.equal(M.extensionDe('application/zip', 'cosas.zip'), 'zip');
assert.equal(M.extensionDe('', ''), 'bin');

// La ruta del bucket no acepta cualquier cosa, y un nombre de archivo de un celular trae de todo.
assert.equal(M.nombreLimpio('Cotización #3 (final).pdf'), 'Cotizacion 3 final.pdf');
// Y el nombre no puede llevar la ruta a otra carpeta del bucket: las barras se van.
assert.equal(M.nombreLimpio('..' + '/' + 'otra' + '/' + 'cosa.pdf'), '..otracosa.pdf');

console.log('✓ media: sticker e imagen se leen, lo demás se reconoce, la descarga lleva el token y el envío sube antes de mandar');
