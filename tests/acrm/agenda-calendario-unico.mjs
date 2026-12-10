// El free/busy mira un solo calendario: el que está configurado.
//
// Antes miraba tres cosas a la vez —el calendario de la agenda, el `primary` de la cuenta que dio
// el refresh token, y los de GOOGLE_CALENDARIOS_EXTRA— y las horas desaparecían sin dejar rastro:
// el 8-12-2026 el asistente dijo que el jueves al mediodía no estaba libre. Era verdad, pero por
// una reunión que vivía en otro calendario; quien abría el de la agenda lo veía vacío y no había
// forma de explicar el desacuerdo sin leer el código.
//
// google.ts es de Deno; se empaqueta con esbuild con Supabase de mentira, igual que el resto.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'agenda-calendario-'));
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'google.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/google.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});

// La variable sigue puesta a propósito: la prueba vale justamente porque ya no se lee.
const entorno = {
  GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secreto', GOOGLE_REFRESH_TOKEN: 'refresco',
  SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k',
  GOOGLE_CALENDARIOS_EXTRA: 'otra@limaretail.com, tercera@limaretail.com',
};
globalThis.Deno = {env: {get: (k) => entorno[k]}};

let pedido = null;
globalThis.fetch = async (url, opciones) => {
  if (String(url).includes('oauth2')) {
    return {ok: true, status: 200, json: async () => ({access_token: 't', expires_in: 3600})};
  }
  pedido = {url: String(url), cuerpo: JSON.parse(opciones.body)};
  return {
    ok: true, status: 200,
    json: async () => ({calendars: {'performance@limaretail.com': {busy: [
      {start: '2026-12-10T17:00:00Z', end: '2026-12-10T18:00:00Z'},
    ]}}}),
  };
};

const G = await import(pathToFileURL(salida).href);

const franjas = await G.ocupado(
  new Date('2026-12-10T14:00:00Z'),
  new Date('2026-12-10T23:00:00Z'),
  'performance@limaretail.com',
);

// Lo que se le pregunta a Google: un calendario, el configurado y ninguno más.
assert.match(pedido.url, /\/freeBusy$/);
assert.deepEqual(pedido.cuerpo.items, [{id: 'performance@limaretail.com'}],
  'solo el calendario configurado, ni «primary» ni los de la variable de entorno');
assert.equal(pedido.cuerpo.timeMin, '2026-12-10T14:00:00.000Z');
assert.equal(pedido.cuerpo.timeMax, '2026-12-10T23:00:00.000Z');

// Y lo que devuelve sigue siendo la lista de franjas ocupadas, en milisegundos.
assert.deepEqual(franjas, [{
  inicio: Date.parse('2026-12-10T17:00:00Z'),
  fin: Date.parse('2026-12-10T18:00:00Z'),
}]);

// Con esas franjas, el mediodía de Lima (17:00 UTC) está pisado y las 11:00 no.
assert.equal(G.pisa('2026-12-10T17:00:00Z', '2026-12-10T17:30:00Z', franjas), true);
assert.equal(G.pisa('2026-12-10T16:00:00Z', '2026-12-10T16:30:00Z', franjas), false);

// Sin calendario configurado no se pregunta nada: nada bloquea, y tampoco se gasta una llamada.
pedido = null;
assert.deepEqual(await G.ocupado(new Date(), new Date(), ''), []);
assert.equal(pedido, null, 'sin calendar_id no se llama a Google');

console.log('✓ agenda: el free/busy mira solo el calendario configurado');
