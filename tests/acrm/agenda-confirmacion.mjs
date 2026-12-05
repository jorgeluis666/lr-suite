// Cuándo una hora está confirmada por el cliente, y cuándo no.
//
// La regla de negocio: si ya le ofrecimos un horario y él eligió uno en su siguiente mensaje, eso
// es la confirmación. Pedirle que confirme otra vez es hacerle repetir el día y la hora que acaba
// de decir, y es lo que estaba pasando en WhatsApp. Lo que no cambia es el freno de verdad: nunca
// se agenda en el mismo mensaje en que se ofrece la hora.
//
// asistente.ts es de Deno; se empaqueta con esbuild con Claude y Supabase de mentira, igual que
// bot-gancho.mjs, para probar el código real sin llamar a nadie.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'agenda-confirmacion-'));
writeFileSync(join(dir, 'anthropic.js'), `export default class { constructor(){ this.messages = {create: (p) => globalThis.__claude(p)}; } }`);
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'asistente.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/asistente.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@anthropic-ai/sdk': join(dir, 'anthropic.js'), '@supabase/supabase-js': join(dir, 'supabase.js')}
});
globalThis.Deno = {env: {get: (k) => ({ANTHROPIC_API_KEY: 'x', SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'})[k]}};
globalThis.__db = {
  from: () => ({
    select: () => ({eq: () => ({maybeSingle: async () => ({data: null, error: null})})}),
    insert: async () => ({error: null}),
    update: () => ({eq: async () => ({error: null})})
  }),
  rpc: async () => ({data: null, error: null})
};
const A = await import(pathToFileURL(salida).href);

const LUNES = '2026-12-07T21:30:00.000Z';   // lunes 7, 4:30 pm en Lima
const LUNES_TARDE = '2026-12-07T22:30:00.000Z'; // la otra opción que se ofreció
const ahora = () => new Date().toISOString();
const haceRato = (minutos) => new Date(Date.now() - minutos * 60_000).toISOString();

// ── Lo que arregla: la hora elegida de las que se ofrecieron ──────────────
// Se le ofrecieron dos horas en el turno «msg-1» y en el siguiente mensaje eligió una.
assert.equal(
  A.reservaConfirmada(
    {ofrecidos: [LUNES, LUNES_TARDE], turno: 'msg-1', creado_at: haceRato(40)},
    LUNES,
    'msg-2',
  ),
  true,
  'elegir una hora ofrecida en el mensaje siguiente ya es confirmarla',
);

// Y sigue valiendo el camino de antes: reservar_cita devolvió su resumen y el cliente dijo que sí.
assert.equal(
  A.reservaConfirmada({inicio: LUNES, turno: 'msg-1', creado_at: haceRato(5)}, LUNES, 'msg-2'),
  true,
);

// ── Lo que no se toca: nunca en el mismo mensaje ──────────────────────────
// Ofrecer y reservar en el mismo turno sería agendar sin que el cliente haya contestado.
assert.equal(
  A.reservaConfirmada(
    {ofrecidos: [LUNES, LUNES_TARDE], turno: 'msg-1', creado_at: ahora()},
    LUNES,
    'msg-1',
  ),
  false,
  'ofrecer y cerrar en el mismo turno no puede contar como confirmado',
);

// Una hora que no se le propuso nunca: ni ofrecida ni resumida. Esa sí se confirma aparte.
assert.equal(
  A.reservaConfirmada(
    {ofrecidos: [LUNES_TARDE], turno: 'msg-1', creado_at: haceRato(10)},
    LUNES,
    'msg-2',
  ),
  false,
);

// Y sin nada guardado tampoco, que es la primera llamada de toda conversación.
assert.equal(A.reservaConfirmada({}, LUNES, 'msg-2'), false);

// Caducada: un «sí» de mañana no cierra la hora que se propuso hoy.
assert.equal(
  A.reservaConfirmada(
    {ofrecidos: [LUNES], turno: 'msg-1', creado_at: haceRato(60 * 3)},
    LUNES,
    'msg-2',
  ),
  false,
);

// ── Y el asistente sabe qué horas tiene ya sobre la mesa ──────────────────
// Sin esto volvía a ofrecer horarios que el cliente ya había elegido.
const ctx = (pendiente) => ({
  conversacion: {wa_id: '51987654321', etapa: 'diagnostico', resumen: '', estado: 'bot', reserva_pendiente: pendiente},
  config: {
    zona_horaria: 'America/Lima', tipos: [], duracion_default_min: 30,
    modelo_conversacion: 'm', modelo_validacion: 'm',
    tope_respuestas: 0, modo_gancho: false, largo_gancho: 320, motivo_reunion: '',
  },
  estandares: {idioma: 'español', largo_max: 700, requisitos_cita: [], siempre: [], nunca: [], derivar_si: [], tono: '', limites: {}, respuesta_segura: 'Te escribe una persona.'},
  conocimiento: [{tipo: 'servicio', titulo: 'Meta Ads', contenido: 'Campañas y reportes.'}],
  citaCreada: null, huecosOfrecidos: [],
});

const conHoras = A.promptSistema(ctx({ofrecidos: [LUNES, LUNES_TARDE], turno: 'msg-1', creado_at: haceRato(10)}));
assert.match(conHoras, /Horarios que ya están sobre la mesa/);
assert.match(conHoras, new RegExp(LUNES.replace(/[.]/g, '\\.')));
assert.match(conHoras, /no se lo preguntes otra vez/);

// Sin nada propuesto el bloque no aparece: el prompt no se llena de secciones vacías.
assert.doesNotMatch(A.promptSistema(ctx({})), /Horarios que ya están sobre la mesa/);

console.log('ok: confirmación de la hora');
