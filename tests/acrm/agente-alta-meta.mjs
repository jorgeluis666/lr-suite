// ¿Existen de verdad el número y el token, y van juntos? (comprobarNumeroEnMeta)
//
// Esta es la mitad del alta que la base no puede hacer. La base puede saber que un token no está
// vacío; solo Meta sabe si sirve. Y el error que importa no es el token inválido —ese falla solo—
// sino el token VÁLIDO pegado en el cliente equivocado: Meta contesta 200, todo parece bien, y el
// bot de la Clínica Sur acabaría escribiendo desde el número de otro negocio. Se detecta porque
// Meta dice por qué número está contestando, y tiene que ser el que se pidió.
//
// Lo que se comprueba aquí, además de los casos: que el token no aparezca en lo que la función
// devuelve. Ese texto va a la bitácora y a la pantalla.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'agente-alta-meta-'));
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'whatsapp.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/whatsapp.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});

globalThis.Deno = {env: {get: (k) => ({
  SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k',
  WHATSAPP_PHONE_ID: '109999999999999', WHATSAPP_TOKEN: 'token-de-lima-retail',
})[k]}};
globalThis.__db = {from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data: null})})})})};

const W = await import(pathToFileURL(salida).href);
const TOKEN = 'EAAG' + 'x'.repeat(40);

// ── El número y el token van juntos ────────────────────────────────────────
const pedidas = [];
globalThis.fetch = async (url, opciones) => {
  pedidas.push({url: String(url), auth: opciones?.headers?.authorization});
  return {ok: true, json: async () => ({
    id: '777000777', display_phone_number: '+51 999 000 777', verified_name: 'Clínica Sur',
  })};
};
const bien = await W.comprobarNumeroEnMeta('777000777', TOKEN);
assert.equal(bien.ok, true, 'el número y el token que van juntos pasan');
assert.equal(bien.numero, '+51 999 000 777', 'y devuelve el número para mostrarlo en la pantalla');
assert.equal(bien.nombre, 'Clínica Sur');
// Se pregunta por el número que se está dando de alta, con el token que se está dando de alta: no
// con los secretos de entorno, que son los de Lima Retail.
assert.match(pedidas[0].url, /\/777000777\?/, 'pregunta por ese número');
assert.equal(pedidas[0].auth, `Bearer ${TOKEN}`, 'y con ese token, no con el nuestro');

// ── El token válido pegado en el cliente equivocado ────────────────────────
// Meta contesta 200 y todo parece correcto, pero está contestando por OTRO número. Es el error que
// comete una persona que tiene dos pestañas abiertas, y el único que ningún formulario detecta.
globalThis.fetch = async () => ({ok: true, json: async () => ({
  id: '109999999999999', display_phone_number: '+51 1 700 0000', verified_name: 'Agencia Lima Retail',
})});
const cruzado = await W.comprobarNumeroEnMeta('777000777', TOKEN);
assert.equal(cruzado.ok, false, 'un token de otro número no pasa, aunque Meta conteste 200');
assert.match(cruzado.motivo, /otro número/, 'y el motivo dice exactamente eso');
assert.match(cruzado.motivo, /109999999999999/, 'nombrando por qué número contestó Meta');

// ── Lo que Meta rechaza ────────────────────────────────────────────────────
globalThis.fetch = async () => ({ok: false, status: 401, json: async () => ({
  error: {message: 'Error validating access token: Session has expired'},
})});
const vencido = await W.comprobarNumeroEnMeta('777000777', TOKEN);
assert.equal(vencido.ok, false);
assert.match(vencido.motivo, /Session has expired/,
  'el motivo de Meta se devuelve tal cual: es el que distingue vencido de sin permisos');

// ── Sin red, y vacíos ──────────────────────────────────────────────────────
globalThis.fetch = async () => { throw new Error('sin red'); };
assert.equal((await W.comprobarNumeroEnMeta('777000777', TOKEN)).ok, false,
  'si no se puede preguntar, no se da de alta: nunca se asume que el token sirve');

let llamo = false;
globalThis.fetch = async () => { llamo = true; return {ok: true, json: async () => ({})}; };
assert.equal((await W.comprobarNumeroEnMeta('', TOKEN)).ok, false);
assert.equal((await W.comprobarNumeroEnMeta('777000777', '  ')).ok, false);
assert.equal(llamo, false, 'con el número o el token vacíos no se molesta a Meta');

// ── Y el token no sale en ningún motivo, ni cuando Meta lo repite ──────────
// Este caso apareció escribiendo esta prueba y es la grieta que tenía el diseño: el motivo va a
// `anotar(...)` y la bitácora SÍ se puede leer, así que un error de parámetro de Meta —que repite
// el valor recibido— era la única forma de que el token saliera de la tabla que nadie puede leer.
// Ahora se tapa antes de devolverlo.
globalThis.fetch = async () => ({ok: false, status: 400, json: async () => ({
  error: {message: `Invalid parameter for token ${TOKEN}`},
})});
const conEco = await W.comprobarNumeroEnMeta('777000777', TOKEN);
assert.equal(conEco.ok, false);
assert.ok(!conEco.motivo.includes(TOKEN), 'el token no aparece en el motivo');
assert.match(conEco.motivo, /«el token»/, 'se tapa, y se ve que había uno');

// Y recortado tampoco: un mensaje puede traer solo un trozo.
globalThis.fetch = async () => ({ok: false, status: 400, json: async () => ({
  error: {message: `Bad value: ${TOKEN.slice(0, 24)}...`},
})});
const recortado = await W.comprobarNumeroEnMeta('777000777', TOKEN);
assert.ok(!recortado.motivo.includes(TOKEN.slice(0, 20)),
  'ni el principio del token se escapa en un mensaje que lo trae cortado');

console.log('PASS: el número y el token se comprueban juntos contra Meta, un token válido de otro ' +
  'número se rechaza aunque Meta conteste 200, el motivo de Meta llega tal cual, sin red no se da ' +
  'de alta, con los campos vacíos no se le pregunta, y el token se tapa si Meta lo repite.');
