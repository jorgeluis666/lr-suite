// Quién dice ser el bot.
//
// El prompt llevaba escrito «Agencia Lima Retail», sus servicios, «Diego» y «llamada de exploración
// de 30 minutos». Con un cliente eso era correcto; con dos, es el sitio donde el bot de un cliente
// se presenta como otro. Ahora sale de la configuración, y esta prueba comprueba las dos mitades:
// que el negocio del cliente llega al prompt, y que una fila vacía sigue diciendo exactamente lo
// que decía Lima Retail antes de que esto fuera configurable.
//
// asistente.ts es de Deno; se empaqueta con esbuild con Claude y Supabase de mentira, igual que en
// bot-formato.mjs, para probar el código real sin llamar a nadie.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'agente-identidad-'));
writeFileSync(join(dir, 'anthropic.js'), `export default class { constructor(){ this.messages = {create: () => {}}; } }`);
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'asistente.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/asistente.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@anthropic-ai/sdk': join(dir, 'anthropic.js'), '@supabase/supabase-js': join(dir, 'supabase.js')}
});
globalThis.Deno = {env: {get: (k) => ({ANTHROPIC_API_KEY: 'x', SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'})[k]}};
globalThis.__db = {from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data: null, error: null})})})}), rpc: async () => ({data: null, error: null})};
const A = await import(pathToFileURL(salida).href);

const ctx = (identidad = {}) => ({
  conversacion: {wa_id: '51987654321', etapa: 'diagnostico', resumen: '', estado: 'bot'},
  config: {
    zona_horaria: 'America/Lima', tipos: [], duracion_default_min: 30, tope_respuestas: 0,
    modo_gancho: false, largo_gancho: 320, motivo_reunion: '',
    negocio_nombre: '', negocio_servicios: '', asesor_nombre: '', cita_nombre: '',
    ...identidad,
  },
  estandares: {idioma: 'español', largo_max: 700, requisitos_cita: [], siempre: [], nunca: [],
    derivar_si: [], tono: '', limites: {}, respuesta_segura: 'Te escribe una persona del equipo.'},
  conocimiento: [], huecosOfrecidos: [], lead: null, seguimiento: null, respuestasDadas: 0,
});

// ── Una fila vacía: el bot de Lima Retail no cambia ────────────────────────
// Esto es lo que protege al cliente que ya está en producción. Si esta parte falla, el bot que
// atiende hoy a gente de verdad empezó a decir otra cosa.
const comoAntes = A.promptSistema(ctx());
for (const frase of [
  'Agencia Lima Retail',
  'Google Ads, Meta Ads, Analítica, Desarrollo Web',
  'llamada de exploración de 30 minutos',
  'Diego',
]) {
  assert.ok(comoAntes.includes(frase),
    `con la configuración vacía el prompt sigue diciendo «${frase}», como antes de ser configurable`);
}

// ── Un cliente con lo suyo rellenado ───────────────────────────────────────
const suyo = A.promptSistema(ctx({
  negocio_nombre: 'Clínica Sur',
  negocio_servicios: 'odontología, ortodoncia, implantes',
  asesor_nombre: 'la doctora Ruiz',
  cita_nombre: 'cita de evaluación',
}));
for (const frase of ['Clínica Sur', 'odontología, ortodoncia, implantes', 'la doctora Ruiz',
  'cita de evaluación']) {
  assert.ok(suyo.includes(frase), `el prompt del cliente dice «${frase}»`);
}

// Y lo que de verdad importa: que no se le escape la agencia por ningún sitio. Un paciente de la
// clínica no puede leer el nombre de Lima Retail, ni el de Diego, ni que le ofrezcan Google Ads.
for (const ajeno of ['Lima Retail', 'Diego', 'Google Ads', 'exploración de 30 minutos']) {
  assert.ok(!suyo.includes(ajeno),
    `el prompt del cliente no menciona «${ajeno}», que es de otro negocio`);
}

// ── La zona horaria tampoco está escrita a mano ────────────────────────────
// Decía «la agenda va en hora de Lima (America/Mexico_City)», que se contradice solo.
const fuera = A.promptSistema(ctx({negocio_nombre: 'Clínica Sur'}));
assert.ok(!/hora de Lima/.test(fuera), 'el prompt no dice «hora de Lima» por su cuenta');

// Lo que esta prueba NO cubre: el prompt del revisor se arma dentro de revisar(), que no se
// exporta, así que aquí no se puede leer. Ese sitio también lleva ya negocioDe(ctx)
// —asistente.ts, «Revisas mensajes que el asistente de…»— y se revisa leyéndolo.

console.log('PASS: la configuración vacía deja el guion de Lima Retail intacto; con la ficha ' +
  'rellenada el prompt es del cliente y no se le escapa el nombre de la agencia.');
