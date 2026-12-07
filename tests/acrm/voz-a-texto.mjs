// Las notas de voz pasadas a texto.
//
// Claude no oye —la Messages API acepta texto, imágenes y documentos—, así que la nota de voz pasa
// antes por un transcriptor y lo que sale ocupa el lugar del texto del mensaje. Lo que se prueba
// aquí es sobre todo cuándo NO hay que contestar: sin clave, con un error del proveedor, o cuando
// lo que vuelve es ruido. En todos esos casos la nota de voz tiene que seguir yendo al equipo.
//
// voz.ts es de Deno; se empaqueta con esbuild con Supabase de mentira y fetch interceptado.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'voz-'));
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'voz.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/voz.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});

const anotado = [];
globalThis.__db = {
  from: () => ({insert: (f) => { anotado.push(f); return Promise.resolve({error: null}); }}),
  rpc: async () => ({data: null, error: null})
};
const entorno = {SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'};
globalThis.Deno = {env: {get: (k) => entorno[k]}};

let pedido = null;
const responder = (estado, cuerpo) => {
  globalThis.fetch = async (url, opciones) => {
    pedido = {url, opciones};
    return {ok: estado === 200, status: estado,
      json: async () => cuerpo, text: async () => JSON.stringify(cuerpo)};
  };
};

const V = await import(pathToFileURL(salida).href);
const audio = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

test('sin clave cargada no se llama a nadie y no se transcribe', async () => {
  delete entorno.OPENAI_API_KEY;
  let llamado = false;
  globalThis.fetch = async () => { llamado = true; throw new Error('no debería llamarse'); };
  assert.equal(V.hayTranscripcion(), false, 'el webhook sabe que está apagado');
  assert.equal(await V.transcribir(audio, 'audio/ogg', '51900000000'), null);
  assert.equal(llamado, false, 'ni siquiera se intenta la llamada');
});

test('con clave, el audio va como archivo con su formato y en español', async () => {
  entorno.OPENAI_API_KEY = 'sk-de-mentira';
  responder(200, {text: 'Hola, quiero saber cuánto cuesta una campaña en Google Ads.'});

  const dicho = await V.transcribir(audio, 'audio/ogg', '51900000000');
  assert.equal(dicho, 'Hola, quiero saber cuánto cuesta una campaña en Google Ads.');
  assert.match(pedido.url, /api\.openai\.com\/v1\/audio\/transcriptions/);
  assert.equal(pedido.opciones.method, 'POST');
  assert.ok(/^Bearer /.test(pedido.opciones.headers.Authorization), 'la clave va en la cabecera');

  const forma = pedido.opciones.body;
  assert.equal(forma.get('model'), 'gpt-transcribe', 'el modelo vigente, no whisper-1');
  assert.equal(forma.get('language'), 'es');
  assert.match(forma.get('prompt'), /Lima Retail/, 'le damos los nombres propios de la casa');
  assert.equal(forma.get('file').name, 'nota.ogg', 'la extensión es lo que mira OpenAI');
});

test('el modelo se puede cambiar sin volver a desplegar', async () => {
  entorno.OPENAI_API_KEY = 'sk-de-mentira';
  entorno.OPENAI_TRANSCRIBE_MODEL = 'whisper-1';
  responder(200, {text: 'Buenas tardes, los llamo por lo de la pauta en Meta.'});
  await V.transcribir(audio, 'audio/ogg');
  assert.equal(pedido.opciones.body.get('model'), 'whisper-1');
  delete entorno.OPENAI_TRANSCRIBE_MODEL;
});

test('si el proveedor falla, no se contesta y queda en la bitácora', async () => {
  entorno.OPENAI_API_KEY = 'sk-de-mentira';
  anotado.length = 0;
  responder(429, {error: {message: 'rate limit'}});
  assert.equal(await V.transcribir(audio, 'audio/ogg', '51900000000'), null);
  assert.ok(anotado.some((f) => f.nivel === 'error' && f.origen === 'voz'), 'el error se anota');
});

test('las frases que el transcriptor se inventa con el silencio no cuentan', () => {
  // Son los subtítulos con los que se entrenó: salen con audio vacío o con puro ruido.
  for (const ruido of [
    'Subtítulos realizados por la comunidad de Amara.org',
    'subtitulos realizados por la comunidad de amara.org.',
    '¡Gracias por ver el video!',
    'Thanks for watching!'
  ]) assert.equal(V.sirveParaContestar(ruido), false, `«${ruido}» no da para contestar`);
});

test('lo demasiado corto tampoco: mejor que lo vea una persona', () => {
  for (const corto of ['', '   ', 'Sí', 'Ajá', 'Hola', 'ok gracias'])
    assert.equal(V.sirveParaContestar(corto), false, `«${corto}» no da para contestar`);
  assert.equal(V.sirveParaContestar('Quiero cotizar una campaña'), true);
});

test('una nota de voz de puro ruido se deriva igual que antes', async () => {
  entorno.OPENAI_API_KEY = 'sk-de-mentira';
  responder(200, {text: 'Subtítulos realizados por la comunidad de Amara.org'});
  assert.equal(await V.transcribir(audio, 'audio/ogg'), null, 'no se contesta a nadie');
});

test('un audio vacío o enorme ni se intenta', async () => {
  entorno.OPENAI_API_KEY = 'sk-de-mentira';
  let llamado = false;
  globalThis.fetch = async () => { llamado = true; throw new Error('no debería llamarse'); };
  assert.equal(await V.transcribir(new Uint8Array(0), 'audio/ogg'), null);
  assert.equal(await V.transcribir(new Uint8Array(25 * 1024 * 1024), 'audio/ogg'), null);
  assert.equal(llamado, false);
});
