// El prompt comercial del bot, convertido en reglas que no dependen del modelo:
//   · las banderas [FLAG: …] nunca llegan al cliente; [FLAG: PAUSE_BOT] transfiere de verdad;
//   · transferir_a_humano responde la frase fija de la agencia y el bot deja de atender;
//   · el filtro frena el markdown (# y **) y más de 2 horarios ofrecidos.
//
// asistente.ts es de Deno; se empaqueta con esbuild con Claude y Supabase de mentira, para probar
// el código real sin llamar a nadie.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'bot-formato-'));
writeFileSync(join(dir, 'anthropic.js'), `export default class { constructor(){ this.messages = {create: (p) => globalThis.__claude(p)}; } }`);
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'asistente.mjs');
await build({
  // fileURLToPath, no .pathname: en Windows .pathname deja la barra de delante y el %20 del
  // espacio de «Proyectos IA», y esbuild no encuentra el archivo.
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/asistente.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@anthropic-ai/sdk': join(dir, 'anthropic.js'), '@supabase/supabase-js': join(dir, 'supabase.js')}
});
globalThis.Deno = {env: {get: (k) => ({ANTHROPIC_API_KEY: 'x', SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'})[k]}};
const escrito = [];
const tabla = (nombre) => {
  const q = {insert: (fila) => { escrito.push([nombre, 'insert', fila]); return Promise.resolve({error: null}); },
    update: (fila) => ({eq: () => { escrito.push([nombre, 'update', fila]); return Promise.resolve({error: null}); }}),
    select: () => q, eq: () => q, order: () => q, limit: () => Promise.resolve({data: [], error: null})};
  return q;
};
globalThis.__db = {from: tabla, rpc: async () => ({data: null, error: null})};
const A = await import(pathToFileURL(salida).href);

const ctx = (extra = {}) => ({
  conversacion: {wa_id: '51987654321', etapa: 'diagnostico', resumen: '', estado: 'bot'},
  config: {zona_horaria: 'America/Lima', tipos: [], duracion_default_min: 30, modelo_conversacion: 'm', modelo_validacion: 'm'},
  estandares: {idioma: 'español', largo_max: 700, requisitos_cita: [], siempre: [], nunca: [], derivar_si: [], tono: '', limites: {}, respuesta_segura: 'Te escribe una persona del equipo.'},
  conocimiento: [{tipo: 'servicio', titulo: 'Google Ads', contenido: 'Gestión enfocada en conversión.'}],
  citaCreada: null, huecosOfrecidos: [], ...extra
});

// ── El prompt lleva lo que pidió la agencia ──
const prompt = A.promptSistema(ctx());
// Se compara con los espacios normalizados: dónde parte cada línea es cosa de cómo está escrito el
// archivo, no de lo que el prompt dice, y desde que el negocio y la cita salen de la configuración
// las frases se parten en otro sitio. Lo que se comprueba es la frase.
const seguido = prompt.replace(/\s+/g, ' ');
for (const frase of ['parte del equipo comercial de Agencia Lima Retail', 'llamada de exploración de 30 minutos con nuestro equipo (Diego)', 'como máximo 2 horarios', 'Máximo 2 a 3 oraciones', 'ÚNICAMENTE', 'transferir_a_humano'])
  assert.ok(seguido.includes(frase), `el prompt incluye «${frase}»`);

// ── Cómo se presenta: una persona más del equipo, sin mentir si le preguntan en serio ──
// El cliente no tiene por qué oír «agente», «humano», «asesor» ni «transferir»: son palabras de un
// sistema. Pero decirle que es una persona a quien pregunta de verdad si habla con un bot es otra
// cosa, y el prompt lo prohíbe por escrito.
assert.ok(!prompt.includes('Agente Comercial Senior'), 'ya no se presenta como un agente');
assert.ok(prompt.includes('Hablas como una persona más del equipo'), 'habla como alguien del equipo');
assert.ok(prompt.includes('no hables de «humanos», de «asesores» ni de «transferir»'), 'y no usa el vocabulario del sistema');
assert.ok(prompt.includes('nunca digas\nque eres una persona'), 'pero nunca dice que es una persona si le preguntan en serio');
assert.ok(prompt.includes('asistente virtual del equipo'), 'contesta con sinceridad lo que es');
for (const palabra of ['transferir', 'asesores', 'humano'])
  assert.ok(!A.TRANSFERENCIA.toLowerCase().includes(palabra), `la frase de derivación no dice «${palabra}»`);
assert.match(A.TRANSFERENCIA, /compañero del equipo/, 'dice que lo sigue otro miembro del equipo');

// ── Banderas: fuera del texto ──
assert.deepEqual(A.sinBanderas('Perfecto, te agendé el jueves a las 15:00. [FLAG: SCHEDULED_SUCCESS]'), {texto: 'Perfecto, te agendé el jueves a las 15:00.', pausa: false, semaforo: null});

// ── El semáforo de ventas ──
// El modelo cierra cada respuesta con una marca de color. Lo que se comprueba aquí es lo que pasa
// con el código REAL —esto empaqueta asistente.ts de verdad—, y lo primero es lo único que de
// verdad puede hacer daño: que la marca no llegue al cliente por WhatsApp.
for (const [marca, color] of [['LEAD_VERDE', 'verde'], ['LEAD_AMARILLO', 'amarillo'], ['LEAD_GRIS', 'gris']]) {
  const r = A.sinBanderas('Te espero el jueves.\n[FLAG: ' + marca + ']');
  assert.equal(r.texto, 'Te espero el jueves.', 'la marca ' + marca + ' llegaría al cliente');
  assert.equal(r.semaforo, color, marca + ' no se traduce a ' + color);
}
// Mal escrita por el modelo: se borra igual, y sin color, en vez de viajar dentro del mensaje.
assert.deepEqual(A.sinBanderas('Hola. [flag:lead_verde]'), {texto: 'Hola.', pausa: false, semaforo: 'verde'}, 'en minúsculas y sin espacio también cuenta');
assert.deepEqual(A.sinBanderas('Hola. [FLAG: LEAD_INVENTADO]'), {texto: 'Hola.', pausa: false, semaforo: null}, 'una marca que nadie conoce se borra y no pone color');
assert.equal(A.sinBanderas('El precio es S/ 300 [oferta]').texto, 'El precio es S/ 300 [oferta]', 'un corchete del texto del cliente no se toca');
// Callar no es decir gris: sin marca se devuelve null y quien guarda conserva el color que había.
assert.equal(A.sinBanderas('Hola, ¿cómo estás?').semaforo, null, 'sin marca no debe inventarse un color');
// Y las dos cosas a la vez, que es el caso que mezcla las dos banderas.
assert.deepEqual(A.sinBanderas('Te paso con alguien. [FLAG: PAUSE_BOT]\n[FLAG: LEAD_VERDE]'), {texto: 'Te paso con alguien.', pausa: true, semaforo: 'verde'}, 'pausa y color conviven');

// El prompt tiene que pedir las tres, o el color no se movería y nada lo explicaría.
for (const marca of ['LEAD_VERDE', 'LEAD_AMARILLO', 'LEAD_GRIS'])
  assert.ok(prompt.includes('[FLAG: ' + marca + ']'), 'el prompt no pide ' + marca);
assert.ok(!prompt.includes('No escribas banderas'), 'sigue la orden vieja de no escribir ninguna');
assert.match(prompt, /única bandera que escribes/, 'se perdió el límite a una sola');
assert.equal(A.sinBanderas('Te paso con un asesor [flag: pause_bot]').pausa, true);

// ── Filtro: markdown y horarios ──
const reglas = (t, extra) => A.reglasDuras(t, ctx(extra));
assert.deepEqual(reglas('¿Te queda mejor el jueves a las 10:00 am o a las 3:30 pm?'), [], 'dos horarios pasan');
assert.match(reglas('Tengo 10:00 am, 11:30 am o 3:30 pm.').join(), /máximo es 2/);
assert.match(reglas('## Servicios\nHacemos **Google Ads**.').join(), /markdown/);
assert.deepEqual(reglas('Hacemos *Google Ads* enfocado en conversión.'), [], 'la negrita de WhatsApp con un * pasa');

// ── Transferir: la herramienta ──
escrito.length = 0;
let llamadas = 0;
globalThis.__claude = async () => (++llamadas === 1
  ? {stop_reason: 'tool_use', content: [{type: 'tool_use', id: 't1', name: 'transferir_a_humano', input: {motivo: 'Pidió hablar con una persona'}}]}
  : {stop_reason: 'end_turn', content: [{type: 'text', text: 'Claro, ya te paso.\n[FLAG: LEAD_VERDE]'}]});
let c = ctx();
let r = await A.responder(c, [{rol: 'cliente', texto: 'Quiero hablar con una persona'}]);
assert.deepEqual([r.texto, r.transferido, r.veredicto], [A.TRANSFERENCIA, true, 'aprobado'], 'responde la frase fija de la agencia');
assert.ok(escrito.some(([t, op, f]) => t === 'lr_suite_agenda_conversaciones' && op === 'update' && f.estado === 'humano'), 'y el bot deja de atender');
assert.ok(escrito.some(([t, op, f]) => t === 'lr_suite_agenda_solicitudes' && /Pidió hablar con una persona/.test(f.detalle)), 'el motivo queda para el equipo');
// Y EL COLOR SE CAPTURA IGUAL, aunque la respuesta redactada se tire. Es el caso que más importa y
// el que se escapaba: quien pide hablar con una persona para cerrar es el verde por excelencia, y
// ahí el modelo transfiere y responder() se salía antes de leer la marca. Como una conversación en
// «humano» ya no vuelve a pasar por el asistente, ese color no se corregía nunca.
assert.equal(c.semaforo, 'verde', 'el color se perdió al transferir: el lead más caliente se queda gris para siempre');

// ── Transferir: la bandera escrita en el texto hace lo mismo ──
escrito.length = 0;
globalThis.__claude = async () => ({stop_reason: 'end_turn', content: [{type: 'text', text: 'Voy a transferir tu consulta. [FLAG: PAUSE_BOT]'}]});
r = await A.responder(ctx(), [{rol: 'cliente', texto: 'Esto es un desastre'}]);
assert.deepEqual([r.texto, r.transferido], [A.TRANSFERENCIA, true]);
assert.ok(escrito.some(([, op, f]) => op === 'update' && f.estado === 'humano'));

// ── En modo prueba del panel, transferir no toca nada ──
escrito.length = 0; llamadas = 0;
globalThis.__claude = async () => (++llamadas === 1
  ? {stop_reason: 'tool_use', content: [{type: 'tool_use', id: 't1', name: 'transferir_a_humano', input: {motivo: 'x'}}]}
  : {stop_reason: 'end_turn', content: [{type: 'text', text: ''}]});
r = await A.responder(ctx({prueba: true}), [{rol: 'cliente', texto: 'Quiero una persona'}]);
assert.equal(r.texto, A.TRANSFERENCIA);
// El consumo del modelo (lr_suite_agente_uso) sí se escribe: probar desde el panel también gasta y
// tiene que contarse. La bitácora (lr_suite_agenda_log) también: anota qué herramienta pidió el
// modelo, y en una prueba eso es justo lo que se quiere ver. Lo que no se toca es la conversación
// del cliente ni la cola del equipo.
const noDebia = escrito.filter(([t]) => t !== 'lr_suite_agente_uso' && t !== 'lr_suite_agenda_log');
assert.deepEqual(noDebia, [], 'probar en el panel no transfiere de verdad');

// Y cada fila de consumo dice de qué conversación habla. Sin el wa_id solo se puede saber lo que
// costó el mes; con él se sabe lo que costó atender a una persona, que es el número con el que se
// le pone un tope a una cuenta.
const consumo = escrito.filter(([t, op]) => t === 'lr_suite_agente_uso' && op === 'insert');
assert.ok(consumo.length > 0, 'la llamada al modelo deja su fila de consumo');
for (const [, , fila] of consumo) {
  assert.equal(fila.wa_id, '51987654321', 'la fila de consumo sabe de qué conversación es');
}

console.log('PASS bot-formato: el prompt lleva el rol comercial, la llamada de 30 min con Diego, 2 horarios y 2-3 oraciones; las banderas no llegan al cliente; PAUSE_BOT y transferir_a_humano responden la frase fija y callan al bot; el filtro frena markdown y más de 2 horarios; el semáforo de ventas se lee y se borra del texto.');
