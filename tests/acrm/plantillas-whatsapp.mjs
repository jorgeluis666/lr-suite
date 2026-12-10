// Las plantillas de WhatsApp: lo que la Suite le pide a Meta y lo que le manda.
//
// Es la pieza que permite reabrir una conversación pasadas las 24 horas, y la que no se puede
// probar a mano sin enviarle un mensaje de verdad a alguien. Aquí se prueba el código real de
// _shared/whatsapp.ts con un fetch de mentira: qué pide, qué filtra y qué cuerpo arma.
//
// whatsapp.ts es de Deno; se empaqueta con esbuild con Supabase de mentira, igual que bot-formato.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'plantillas-'));
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'whatsapp.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/whatsapp.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@supabase/supabase-js': join(dir, 'supabase.js')}
});

globalThis.Deno = {env: {get: (k) => ({
  SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k',
  WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_ID: '555', META_APP_SECRET: 's'
})[k]}};

// La config de la Agenda, con la cuenta ya aprendida de un webhook.
let wabaGuardada = '900';
const escrito = [];
const config = () => {
  const q = {
    select: () => q, eq: () => q,
    maybeSingle: () => Promise.resolve({data: {waba_id: wabaGuardada}, error: null}),
    update: (fila) => ({eq: () => ({is: () => { escrito.push(fila); return Promise.resolve({error: null}); }})})
  };
  return q;
};
globalThis.__db = {from: config, rpc: async () => ({data: null, error: null})};

const W = await import(pathToFileURL(salida).href);

// ── Lo que se le pide a Meta ──────────────────────────────────────────────
const peticiones = [];
const responder = (cuerpo, ok = true) => {
  globalThis.fetch = async (url, opciones) => {
    peticiones.push({url: String(url), opciones});
    return {ok, status: ok ? 200 : 400, json: async () => cuerpo};
  };
};

const META = {data: [
  {name: 'lr_lead_nuevo_a', language: 'es', status: 'APPROVED', category: 'MARKETING', components: [
    {type: 'HEADER', text: 'Hola {{1}}'},
    {type: 'BODY', text: 'Vimos que te interesó {{2}}. ¿Te llamamos esta semana?'},
    {type: 'FOOTER', text: 'Lima Retail'}
  ]},
  {name: 'lr_pausada', language: 'es', status: 'PAUSED', category: 'MARKETING', components: [{type: 'BODY', text: 'Nada'}]},
  {name: 'lr_aparcado_cierre', language: 'es', status: 'APPROVED', category: 'UTILITY', components: [{type: 'BODY', text: 'Sin variables.'}]}
]};

responder(META);
const lista = await W.plantillas();
assert.equal(lista.ok, true);
// Una plantilla pausada no se ofrece: ofrecerla es ofrecer un envío que Meta rechaza.
assert.deepEqual(lista.lista.map((p) => p.nombre), ['lr_aparcado_cierre', 'lr_lead_nuevo_a']);
// Se le pregunta a la cuenta, no al número, y con el token de la Suite.
assert.match(peticiones[0].url, /\/900\/message_templates\?/);
assert.equal(peticiones[0].opciones.headers.authorization, 'Bearer tok');

const nueva = lista.lista.find((p) => p.nombre === 'lr_lead_nuevo_a');
// Dos variables, contadas por el número más alto y no por cuántas marcas hay.
assert.equal(nueva.variables, 2);
assert.equal(nueva.encabezado, 'Hola {{1}}');
assert.equal(nueva.pie, 'Lima Retail');
assert.equal(lista.lista.find((p) => p.nombre === 'lr_aparcado_cierre').variables, 0);

// ── Lo que ve el cliente ──────────────────────────────────────────────────
// El texto que se guarda en el hilo es el de verdad, no «(plantilla lr_lead_nuevo_a)».
assert.equal(
  W.plantillaRellenada(nueva, ['Ana', 'Meta Ads']),
  'Hola Ana\n\nVimos que te interesó Meta Ads. ¿Te llamamos esta semana?\n\nLima Retail'
);
// Lo que no se rellena se queda marcado en vez de desaparecer: así se nota que falta.
assert.match(W.plantillaRellenada(nueva, ['Ana']), /interesó \{\{2\}\}/);

// ── El envío ──────────────────────────────────────────────────────────────
peticiones.length = 0;
responder({messages: [{id: 'wamid.1'}]});
// La plantilla sale del número del cliente y con su token. Los valores son los mismos que tenía
// el entorno, así que lo de debajo sigue comprobando lo mismo.
const LR = {tenantId: 'cero', phoneNumberId: '555', token: 'tok'};
const id = await W.enviarPlantilla(LR, '51999', 'lr_lead_nuevo_a', 'es', ['Ana', 'Meta Ads']);
assert.equal(id, 'wamid.1');
const enviado = JSON.parse(peticiones[0].opciones.body);
assert.equal(peticiones[0].url.includes('/555/messages'), true);
assert.equal(enviado.type, 'template');
assert.equal(enviado.template.name, 'lr_lead_nuevo_a');
assert.equal(enviado.template.language.code, 'es');
assert.deepEqual(enviado.template.components[0].parameters.map((p) => p.text), ['Ana', 'Meta Ads']);

// Sin variables no se manda «components» vacío: Meta lo rechaza.
peticiones.length = 0;
await W.enviarPlantilla(LR, '51999', 'lr_aparcado_cierre', 'es', []);
assert.equal('components' in JSON.parse(peticiones[0].opciones.body).template, false);

// Un rechazo de Meta llega con su motivo, no como «HTTP 400» a secas.
responder({error: {message: 'Template name does not exist'}}, false);
await assert.rejects(
  () => W.enviarPlantilla(LR, '51999', 'lr_viejo', 'es', []),
  /Template name does not exist/
);

// ── La cuenta se aprende del webhook ──────────────────────────────────────
assert.equal(W.wabaDeWebhook({entry: [{id: '1011'}]}), '1011');
assert.equal(W.wabaDeWebhook({}), '');
escrito.length = 0;
await W.guardarWaba('1011');
assert.deepEqual(escrito, [{waba_id: '1011'}]);
// Vacío no escribe nada: un webhook raro no puede borrar lo que ya se sabía.
escrito.length = 0;
await W.guardarWaba('');
assert.deepEqual(escrito, []);

// Sin cuenta conocida, la lista no revienta: dice qué falta.
wabaGuardada = '';
responder({});
const sinCuenta = await W.plantillas();
assert.equal(sinCuenta.ok, false);
assert.match(sinCuenta.motivo, /cuenta de WhatsApp/);

console.log('✓ plantillas: lista filtrada, relleno, envío y la cuenta aprendida del webhook');
