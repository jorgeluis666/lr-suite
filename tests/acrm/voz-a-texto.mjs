// Las notas de voz pasadas a texto.
//
// Claude no oye —la Messages API acepta texto, imágenes y documentos—, así que la nota de voz pasa
// antes por Gemini y lo que sale ocupa el lugar del texto del mensaje. Lo que se prueba aquí es
// sobre todo cuándo NO hay que contestar: sin clave, con un error del proveedor, o cuando lo que
// vuelve es ruido. En todos esos casos la nota de voz tiene que seguir yendo al equipo.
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

// Lo que se escribe en la base, con la tabla de cada fila. `anotado` guarda las filas a secas
// porque las pruebas de siempre miran ahí; `escrito` guarda además en qué tabla cayó cada una, que
// es lo que hace falta para distinguir la bitácora del registro de uso.
const anotado = [];
const escrito = [];
// Lo que dice el catálogo de agentes cuando se le pregunta por 'voz'. Null = no está en el
// catálogo, que es el caso de siempre y no bloquea nada.
let catalogo = null;
globalThis.__db = {
  from: (tabla) => ({
    insert: (f) => { anotado.push(f); escrito.push({tabla, fila: f}); return Promise.resolve({error: null}); },
    select: () => ({eq: () => ({maybeSingle: async () => ({data: catalogo, error: null})})})
  }),
  rpc: async () => ({data: null, error: null})
};
const usos = () => escrito.filter((e) => e.tabla === 'lr_suite_agente_uso').map((e) => e.fila);
const entorno = {SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'};
globalThis.Deno = {env: {get: (k) => entorno[k]}};

let pedido = null;
const responder = (estado, cuerpo) => {
  globalThis.fetch = async (url, opciones) => {
    pedido = {url, opciones, cuerpo: JSON.parse(opciones.body)};
    return {ok: estado === 200, status: estado,
      json: async () => cuerpo, text: async () => JSON.stringify(cuerpo)};
  };
};

// Gemini devuelve el texto en output_text; el REST crudo lo trae dentro de steps.
const dijo = (texto) => ({output_text: texto});

const V = await import(pathToFileURL(salida).href);
const audio = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

test('sin clave cargada no se llama a nadie y no se transcribe', async () => {
  delete entorno.GEMINI_API_KEY;
  let llamado = false;
  globalThis.fetch = async () => { llamado = true; throw new Error('no debería llamarse'); };
  assert.equal(V.hayTranscripcion(), false, 'el webhook sabe que está apagado');
  assert.equal(await V.transcribir(audio, 'audio/ogg', '51900000000'), null);
  assert.equal(llamado, false, 'ni siquiera se intenta la llamada');
});

test('con clave, el audio va en línea y en español de Perú', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  responder(200, dijo('Hola, quiero saber cuánto cuesta una campaña en Google Ads.'));

  const dicho = await V.transcribir(audio, 'audio/ogg', '51900000000');
  assert.equal(dicho, 'Hola, quiero saber cuánto cuesta una campaña en Google Ads.');
  assert.match(pedido.url, /generativelanguage\.googleapis\.com\/v1beta\/interactions/);
  assert.equal(pedido.opciones.method, 'POST');
  assert.equal(pedido.opciones.headers['x-goog-api-key'], 'de-mentira',
    'la clave va en su cabecera, no en la URL: la URL se guarda en registros');

  assert.equal(pedido.cuerpo.model, 'gemini-3.5-transcribe', 'el modelo de transcribir, no el de conversar');
  const [parte] = pedido.cuerpo.input;
  assert.equal(parte.type, 'audio');
  assert.equal(parte.mime_type, 'audio/ogg', 'el formato que trajo WhatsApp, tal cual');
  assert.equal(parte.data, 'AQIDBAUGBwg=', 'el audio va en base64 dentro de la misma petición');

  const config = pedido.cuerpo.generation_config.transcription_config;
  assert.deepEqual(config.language_codes, ['es-PE']);
  assert.ok(config.custom_vocabulary.includes('Lima Retail'), 'le damos los nombres propios de la casa');
  assert.equal(config.mode, 'smart', 'sin muletillas y puntuado: así se parece a un mensaje escrito');
});

test('el modelo se puede cambiar sin volver a desplegar', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  entorno.GEMINI_TRANSCRIBE_MODEL = 'gemini-4-hydrogen';
  responder(200, dijo('Buenas tardes, los llamo por lo de la pauta en Meta.'));
  await V.transcribir(audio, 'audio/ogg');
  assert.equal(pedido.cuerpo.model, 'gemini-4-hydrogen');
  delete entorno.GEMINI_TRANSCRIBE_MODEL;
});

test('el texto también se encuentra cuando viene dentro de steps', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  responder(200, {steps: [{content: [{text: 'Necesito que me llamen por el presupuesto de diciembre.'}]}]});
  assert.equal(await V.transcribir(audio, 'audio/ogg'),
    'Necesito que me llamen por el presupuesto de diciembre.');
});

test('si el proveedor falla, no se contesta y queda en la bitácora', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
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
  entorno.GEMINI_API_KEY = 'de-mentira';
  responder(200, dijo('Subtítulos realizados por la comunidad de Amara.org'));
  assert.equal(await V.transcribir(audio, 'audio/ogg'), null, 'no se contesta a nadie');
});

// ── Lo que cuesta transcribir ──────────────────────────────────────────────
// Antes esta llamada se pagaba y no dejaba rastro: no había forma de saber lo que costaba atender
// una conversación con notas de voz, que es justo el número que hace falta para ponerle un tope.

test('cada transcripción deja su fila, con la conversación y los bytes del audio', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  escrito.length = 0;
  responder(200, dijo('Quiero cotizar una campaña para mi tienda de ropa.'));

  await V.transcribir(audio, 'audio/ogg', '51900000000');

  const [fila, ...sobran] = usos();
  assert.equal(sobran.length, 0, 'una llamada, una fila');
  assert.equal(fila.agente, 'voz', 'suma aparte del asistente: si no, el tablero mostraría Gemini como el modelo del bot');
  assert.equal(fila.llamada, 'transcripcion');
  assert.equal(fila.wa_id, '51900000000', 'sin esto solo se sabe lo que costó el mes, no la conversación');
  assert.equal(fila.audio_bytes, 8, 'los bytes no sirven para el costo —eso son los tokens— sino para decirle al cliente cuántos minutos de audio lleva');
  assert.equal(fila.modelo, 'gemini-3.5-transcribe');
  assert.equal(fila.usuario, null, 'del otro lado escribe un prospecto, no alguien de la agencia');
});

// Hasta el 9/12/2026 esta prueba fijaba el costo en cero, porque la tabla de precios solo conocía a
// Anthropic y calcular habría puesto el precio de Claude a una llamada de Gemini. Ya está la tarifa
// de Google, así que ahora lo que hay que comprobar es que sale la cifra correcta.
//
// Los tokens de abajo son los que Google publica como estimación de un minuto de audio: 1.500 de
// entrada (25 por segundo) y 175 de texto de salida. Son una magnitud realista y nada más, y
// conviene no leer de aquí más de lo que hay: esos 25 tokens por segundo están discutidos —hay
// fuentes que dicen 32—, así que esta prueba NO demuestra lo que cuesta un minuto de audio.
//
// Lo que fija, que es lo único que tiene que estar bien, es **el precio por token**. Y da igual que
// la equivalencia con los segundos sea discutible, porque voz.ts no estima: anota los tokens que
// devuelve Gemini. La duración nunca entra en la cuenta. Si alguien toca la tabla de precios, esta
// cifra dice en dinero qué cambió.
const UN_MINUTO = {usageMetadata: {promptTokenCount: 1500, candidatesTokenCount: 175}};

test('el costo sale de la tarifa de Gemini y de los tokens que Gemini devuelve', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  escrito.length = 0;
  responder(200, {...dijo('Buenos días, los contacto por lo de la pauta en Instagram.'), ...UN_MINUTO});

  await V.transcribir(audio, 'audio/ogg', '51900000000');

  const fila = usos()[0];
  assert.equal(fila.entrada, 1500, 'los tokens de audio que devolvió Gemini, no una estimación nuestra');
  assert.equal(fila.salida, 175);
  // 1.500 × US$2/millón + 175 × US$12/millón
  assert.equal(fila.costo_usd, 0.0051, 'el precio por token aplicado a los tokens que devolvió Gemini');
});

test('si Gemini no devuelve el consumo, el costo es cero y la bitácora lo dice', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  escrito.length = 0;
  responder(200, dijo('Buenos días, los contacto por lo de la pauta en Instagram.'));

  await V.transcribir(audio, 'audio/ogg', '51900000000');

  // Esto importa más desde que el costo se calcula: sin tokens, la fila diría que la llamada fue
  // gratis. Un cero que nadie explica es indistinguible de una llamada barata, así que la única
  // defensa es que quede dicho en la bitácora con los nombres de los campos que llegaron.
  assert.equal(usos()[0].costo_usd, 0, 'sin tokens no hay nada que multiplicar');
  const aviso = escrito.find((e) => e.tabla === 'lr_suite_agenda_log' &&
    String(e.fila.evento ?? '').includes('consumo'));
  assert.ok(aviso, 'y queda anotado que el transcriptor no devolvió un consumo legible');
});

test('un modelo de Gemini desconocido se cobra como Gemini, no como Claude', async () => {
  // El modelo se elige por variable de entorno, así que cambiarlo no toca la tabla de precios.
  // Antes, un nombre que la tabla no conociera caía en el precio por defecto —Sonnet—, y la fila
  // habría dicho un costo de Anthropic para una llamada de Google sin que nada chillara.
  entorno.GEMINI_API_KEY = 'de-mentira';
  entorno.GEMINI_TRANSCRIBE_MODEL = 'gemini-4.0-transcribe-que-no-existe';
  escrito.length = 0;
  responder(200, {...dijo('Buenos días, los contacto por lo de la pauta en Instagram.'), ...UN_MINUTO});

  await V.transcribir(audio, 'audio/ogg', '51900000000');
  delete entorno.GEMINI_TRANSCRIBE_MODEL;

  const fila = usos()[0];
  assert.equal(fila.modelo, 'gemini-4.0-transcribe-que-no-existe', 'la fila guarda el nombre tal cual');
  // El respaldo de la familia es el más caro que conocemos, el de transcripción en vivo:
  // 1.500 × US$3,50/millón + 175 × US$21/millón.
  assert.equal(fila.costo_usd, 0.008925, 'se cobra con el Gemini más caro, que es el error que no esconde gasto');
  assert.notEqual(fila.costo_usd, 0.00475, 'y no con el precio de Sonnet, que es lo que pasaba antes');
  assert.ok(fila.costo_usd > 0.0051, 'cobrar de menos es el único error que no se descubre hasta la factura');
});

test('una nota de voz que sale ruido se anota igual: el dinero se gastó', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  escrito.length = 0;
  responder(200, dijo('Subtítulos realizados por la comunidad de Amara.org'));

  assert.equal(await V.transcribir(audio, 'audio/ogg', '51900000000'), null, 'no se contesta');
  assert.equal(usos().length, 1, 'pero la llamada se pagó y tiene que contarse');
});

test('si el proveedor falla no se anota consumo: esa llamada no se cobra', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  escrito.length = 0;
  responder(500, {error: {message: 'boom'}});
  assert.equal(await V.transcribir(audio, 'audio/ogg', '51900000000'), null);
  assert.equal(usos().length, 0);
});

test('con el catálogo apagado no se llama a Google: la nota va al equipo', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  escrito.length = 0;
  catalogo = {activo: false};
  let llamado = false;
  globalThis.fetch = async () => { llamado = true; throw new Error('no debería llamarse'); };

  assert.equal(await V.transcribir(audio, 'audio/ogg', '51900000000'), null);
  assert.equal(llamado, false, 'el interruptor del tablero sí apaga algo');
  assert.equal(usos().length, 0, 'lo que no se llama no se cobra');
  catalogo = null;
});

test('un audio vacío o enorme ni se intenta', async () => {
  entorno.GEMINI_API_KEY = 'de-mentira';
  let llamado = false;
  globalThis.fetch = async () => { llamado = true; throw new Error('no debería llamarse'); };
  assert.equal(await V.transcribir(new Uint8Array(0), 'audio/ogg'), null);
  assert.equal(await V.transcribir(new Uint8Array(15 * 1024 * 1024), 'audio/ogg'), null);
  assert.equal(llamado, false);
});
