// De quién es el mensaje: los tres caminos del resolvedor.
//
// Es la pieza que decide dónde se guarda una conversación, así que se prueba con el código real
// (empaquetado con esbuild, Supabase de mentira) y no leyéndolo. Lo que importa de cada camino:
//
//   · un número dado de alta va a su cliente, con su token;
//   · el número de Lima Retail, o un aviso sin número, van al cliente cero con los secretos de
//     entorno: es el comportamiento de siempre, y es lo que hace que el despliegue no se note;
//   · un número que nadie dio de alta NO se atiende. Hoy no puede pasar —una app, un número—, y el
//     día que pase será porque alguien conectó un número sin registrarlo: atenderlo como Lima
//     Retail le mezclaría las conversaciones a los dos.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'agente-enrutado-'));
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'cliente.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/cliente.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});

const CERO = '00000000-0000-0000-0000-00000000ce70';
const SUR = '11111111-1111-1111-1111-111111111111';
const NUESTRO = '109999999999999';

globalThis.Deno = {env: {get: (k) => ({
  SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k',
  WHATSAPP_PHONE_ID: NUESTRO, WHATSAPP_TOKEN: 'token-de-lima-retail',
})[k]}};

// Los números dados de alta, y lo que quedó anotado en la bitácora.
let numeros = {};
const bitacora = [];
globalThis.__db = {
  rpc: async (nombre) => nombre === 'lr_agente_tenant_cero'
    ? {data: CERO, error: null}
    : {data: null, error: null},
  from: (tabla) => ({
    insert: async (fila) => { if (tabla === 'lr_suite_agenda_log') bitacora.push(fila); return {error: null}; },
    select: () => ({eq: (_c, valor) => ({maybeSingle: async () => ({
      data: numeros[valor] ?? null, error: null,
    })})}),
  }),
};

const C = await import(pathToFileURL(salida).href);

// ── Camino 2: como siempre ─────────────────────────────────────────────────
// Se prueba primero a propósito: es el que no puede romperse nunca.
for (const [caso, numero] of [['el número de Lima Retail', NUESTRO], ['un aviso sin número', '']]) {
  const cliente = await C.clienteDelMensaje(numero);
  assert.equal(cliente?.tenantId, CERO, `${caso} se atiende como Lima Retail`);
  assert.equal(cliente.token, 'token-de-lima-retail', `${caso} usa el token de entorno`);
  assert.equal(cliente.phoneNumberId, NUESTRO, `${caso} escribe desde el número de entorno`);
}

// ── Camino 3: un número desconocido no se atiende ──────────────────────────
bitacora.length = 0;
assert.equal(await C.clienteDelMensaje('108888888888888'), null,
  'un número que nadie dio de alta no se atiende');
assert.equal(bitacora.length, 1, 'y queda anotado, que es como se descubre');
assert.equal(bitacora[0].nivel, 'error', 'como error: alguien conectó un número sin registrarlo');
assert.match(bitacora[0].evento, /no está dado de alta/);

// ── Camino 1: un cliente dado de alta ──────────────────────────────────────
numeros['107777777777777'] = {tenant_id: SUR, token: 'token-de-clinica-sur', activo: true};
const sur = await C.clienteDelMensaje('107777777777777');
assert.equal(sur.tenantId, SUR, 'el número dado de alta va a su cliente');
assert.equal(sur.token, 'token-de-clinica-sur', 'y escribe con SU token, no con el nuestro');
assert.equal(sur.phoneNumberId, '107777777777777', 'y desde su propio número');

// Un número desactivado tampoco se atiende, y eso es información, no error.
bitacora.length = 0;
numeros['107777777777777'].activo = false;
assert.equal(await C.clienteDelMensaje('107777777777777'), null,
  'un número desactivado no se atiende');
assert.equal(bitacora[0].nivel, 'info', 'desactivar un número es una decisión, no un fallo');

// Y si la fila de Lima Retail llega a existir en la tabla, manda el token de entorno: una fila con
// un token mal copiado no puede dejar mudo al cliente que está en producción.
numeros[NUESTRO] = {tenant_id: CERO, token: 'token-mal-copiado', activo: true};
const cero = await C.clienteDelMensaje(NUESTRO);
assert.equal(cero.tenantId, CERO);
assert.equal(cero.token, 'token-de-lima-retail',
  'para el cliente cero manda el secreto de entorno, no la fila');

// ── Y que el webhook lea el número, que antes se tiraba ────────────────────
const salidaWa = join(dir, 'whatsapp.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/whatsapp.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salidaWa, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});
const W = await import(pathToFileURL(salidaWa).href);

const aviso = {entry: [{id: 'waba-1', changes: [{value: {
  metadata: {display_phone_number: '51999999999', phone_number_id: '107777777777777'},
  contacts: [{profile: {name: 'Ana'}}],
  messages: [{from: '51987654321', id: 'wamid.1', type: 'text', text: {body: '¿atienden hoy?'}}],
}}]}]};
const [entrante] = W.mensajesEntrantes(aviso);
assert.equal(entrante.phoneNumberId, '107777777777777',
  'el mensaje entrante trae a qué número del negocio llegó');
assert.equal(entrante.waId, '51987654321', 'y sigue trayendo todo lo de antes');
assert.equal(entrante.texto, '¿atienden hoy?');

// Un aviso sin metadata no debe reventar: cae en el camino 2.
const [sinMeta] = W.mensajesEntrantes({entry: [{changes: [{value: {
  messages: [{from: '51987654321', id: 'wamid.2', type: 'text', text: {body: 'hola'}}],
}}]}]});
assert.equal(sinMeta.phoneNumberId, '', 'un aviso sin metadata deja el número vacío y no revienta');

console.log('PASS: el número de siempre y el aviso sin número van a Lima Retail con su token de ' +
  'entorno; un número dado de alta va a su cliente con el suyo; uno desconocido o desactivado no ' +
  'se atiende y queda anotado; y el mensaje entrante ya trae a qué número llegó.');
