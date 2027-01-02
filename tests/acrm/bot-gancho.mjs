// El freno que impide que el asistente resuelva la consulta y se quede sin reunión.
//
// Dos reglas, las dos comprobadas en código y no sugeridas al modelo:
//   · modo gancho: la respuesta no puede pasarse del largo corto, que es lo que hace imposible
//     meter una explicación entera en un mensaje;
//   · tope de respuestas: pasado el tope, un mensaje que no lleva a la reunión no sale.
//
// asistente.ts es de Deno; se empaqueta con esbuild con Claude y Supabase de mentira, igual que
// bot-formato.mjs, para probar el código real sin llamar a nadie.
import {build} from 'esbuild';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'bot-gancho-'));
writeFileSync(join(dir, 'anthropic.js'), `export default class { constructor(){ this.messages = {create: (p) => globalThis.__claude(p)}; } }`);
writeFileSync(join(dir, 'supabase.js'), `export function createClient(){ return globalThis.__db; }`);
const salida = join(dir, 'asistente.mjs');
await build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/asistente.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent',
  alias: {'@anthropic-ai/sdk': join(dir, 'anthropic.js'), '@supabase/supabase-js': join(dir, 'supabase.js')}
});
globalThis.Deno = {env: {get: (k) => ({ANTHROPIC_API_KEY: 'x', SUPABASE_URL: 'https://p.test', SUPABASE_SERVICE_ROLE_KEY: 'k'})[k]}};
// Un Supabase que traga todo: aquí no se prueba lo que se escribe, sino lo que se deja pasar.
globalThis.__db = {
  from: () => ({
    select: () => ({eq: () => ({maybeSingle: async () => ({data: null, error: null})})}),
    insert: async () => ({error: null}),
    update: () => ({eq: async () => ({error: null})})
  }),
  rpc: async () => ({data: null, error: null})
};
const A = await import(pathToFileURL(salida).href);

const ctx = (config = {}, extra = {}) => ({
  conversacion: {wa_id: '51987654321', etapa: 'diagnostico', resumen: '', estado: 'bot'},
  config: {
    zona_horaria: 'America/Lima', tipos: [], duracion_default_min: 30,
    modelo_conversacion: 'm', modelo_validacion: 'm',
    tope_respuestas: 0, modo_gancho: false, largo_gancho: 320, motivo_reunion: '', ...config
  },
  estandares: {idioma: 'español', largo_max: 700, requisitos_cita: [], siempre: [], nunca: [], derivar_si: [], tono: '', limites: {}, respuesta_segura: 'Te escribe una persona.'},
  conocimiento: [{tipo: 'servicio', titulo: 'Meta Ads', contenido: 'Campañas y reportes.'}],
  citaCreada: null, huecosOfrecidos: [], ...extra
});

const largo = (n) => 'Te cuento cómo lo hacemos paso a paso. '.repeat(Math.ceil(n / 38)).slice(0, n);
const cierreDe = (o) => o.find((x) => /no propone la reuni/.test(x));
const largoDe = (o) => o.find((x) => /caracteres y el m[aá]ximo/.test(x));

// ── Modo gancho: el largo ─────────────────────────────────────────────────
// Sin el modo, 400 caracteres entran de sobra: el tope de los estándares es 700.
assert.equal(largoDe(A.reglasDuras(largo(400), ctx())), undefined);
// Con el modo encendido, no. Es la parte comprobable de «no lo expliques todo por WhatsApp».
const corto = A.reglasDuras(largo(400), ctx({modo_gancho: true}));
assert.match(largoDe(corto), /el máximo es 320 \(respuesta gancho\)/);
// Y una respuesta de dos frases pasa.
assert.equal(largoDe(A.reglasDuras('Llevamos campañas de Meta Ads para marcas como la tuya. ¿Te va una llamada corta esta semana?', ctx({modo_gancho: true}))), undefined);
// El gancho nunca alarga: si los estándares piden menos, manda el de los estándares.
const ctxCorto = ctx({modo_gancho: true, largo_gancho: 900});
ctxCorto.estandares.largo_max = 200;
assert.match(largoDe(A.reglasDuras(largo(400), ctxCorto)), /el máximo es 200/);

// ── El tope de respuestas ─────────────────────────────────────────────────
const sinCita = 'Depende mucho del rubro y de lo que ya tengas montado.';
// Sin tope configurado, el freno no existe: se comporta como siempre.
assert.equal(cierreDe(A.reglasDuras(sinCita, ctx({tope_respuestas: 0}, {respuestasDadas: 9}))), undefined);
// Con tope 3 y dos respuestas dadas, todavía está informando.
assert.equal(cierreDe(A.reglasDuras(sinCita, ctx({tope_respuestas: 3}, {respuestasDadas: 2}))), undefined);
// Con las tres dadas, una respuesta que sigue la conversación sin proponer nada no sale.
assert.match(
  cierreDe(A.reglasDuras(sinCita, ctx({tope_respuestas: 3}, {respuestasDadas: 3}))),
  /no propone la reunión/
);
// Nombrar la llamada basta: el cierre no siempre se escribe ofreciendo horas.
assert.equal(
  cierreDe(A.reglasDuras('Eso lo vemos mejor en una llamada corta con Diego, ¿te parece?', ctx({tope_respuestas: 3}, {respuestasDadas: 3}))),
  undefined
);
// Haber ofrecido huecos reales también, aunque el texto no diga la palabra.
assert.equal(
  cierreDe(A.reglasDuras('¿El jueves a las 10 o el viernes a las 4?', ctx({tope_respuestas: 3}, {respuestasDadas: 3, huecosOfrecidos: ['2037-12-03T15:00:00Z']}))),
  undefined
);
// Y con la cita ya hecha no hay nada que cerrar: la conversación sigue con normalidad.
assert.equal(
  cierreDe(A.reglasDuras(sinCita, ctx({tope_respuestas: 3}, {respuestasDadas: 8, citaCreada: {inicio: 'x', etiqueta: 'jueves', meet: null}}))),
  undefined
);

// ── La etapa que ve el modelo ─────────────────────────────────────────────
assert.deepEqual(
  A.etapaDeCierre(ctx({tope_respuestas: 4, modo_gancho: true}, {respuestasDadas: 1})),
  {gancho: true, cerrando: false, quedan: 3}
);
assert.equal(A.etapaDeCierre(ctx({tope_respuestas: 4}, {respuestasDadas: 4})).cerrando, true);
assert.equal(A.etapaDeCierre(ctx({tope_respuestas: 4}, {respuestasDadas: 9})).quedan, 0);

// El prompt lo dice con palabras, para que el corte lo escriba el modelo y no suene a portazo.
const prompt = A.promptSistema(ctx({tope_respuestas: 3, modo_gancho: true}, {respuestasDadas: 3}));
assert.match(prompt, /# Cuánto cuentas por aquí/);
// Lo primero del bloque: a quien ya pidió la reunión no se le vuelve a vender.
assert.match(prompt, /si ya te pidió la reunión o ya aceptó la llamada, está vendida/);
assert.match(A.promptSistema(ctx()), /no se la vendas: ya la[\s\S]{0,5}quiere/);
assert.match(prompt, /no añades nada nuevo,\npero tampoco te cierras en banda/);
assert.match(prompt, /máximo 320 caracteres/);
// El cierre persuade, no corta: lleva el motivo de la llamada y la orden de no sonar a portazo
// ni repetir la misma frase. Sin esto el tope se nota como un muro.
assert.match(prompt, /sales con una idea clara de qué haríamos/);
assert.match(prompt, /Nada de «no puedo darte esa información»/);
assert.match(prompt, /cambia el ángulo/);
// El motivo lo escribe el equipo en el panel; el del código es solo el de por defecto.
const propio = ctx({tope_respuestas: 3, motivo_reunion: 'En la llamada te enseño la cuenta de un cliente parecido.'}, {respuestasDadas: 0});
assert.match(A.promptSistema(propio), /te enseño la cuenta de un cliente parecido/);
assert.equal(/sales con una idea clara de qué haríamos/.test(A.promptSistema(propio)), false);
// Y mientras quedan respuestas, dice cuántas en vez de mandar cerrar.
assert.match(A.promptSistema(ctx({tope_respuestas: 3}, {respuestasDadas: 1})), /Te quedan 2 respuestas/);
// Apagado, el bloque no aparece: quien no use el freno no paga sus líneas en cada mensaje.
assert.equal(/# Cuánto cuentas por aquí/.test(A.promptSistema(ctx())), false);

console.log('✓ gancho: el largo corto y el cierre obligado pasado el tope, comprobados en código');

// ── El cierre no se frena por largo ni lo pelea el revisor ────────────────
// El mensaje que cierra lleva la cortesía y dos horarios, y con el tope corto no cabía: se
// frenaba por diecinueve caracteres un cierre bien escrito. Pasado el tope manda el largo normal.
const cerrando = ctx({tope_respuestas: 3, modo_gancho: true}, {respuestasDadas: 3});
assert.equal(largoDe(A.reglasDuras(largo(400) + ' ¿Te va el jueves a las 10 o el viernes a las 4?', cerrando)), undefined);
// Y mientras informa, el gancho sigue apretando.
assert.match(largoDe(A.reglasDuras(largo(400), ctx({tope_respuestas: 3, modo_gancho: true}, {respuestasDadas: 1}))), /320 \(respuesta gancho\)/);

// Al revisor hay que avisarle, o da por «esquiva» la respuesta corta que la agencia pide y frena
// el cierre que acaba de redactar bien. Se comprueba sobre el prompt que recibe.
let visto = '';
globalThis.__claude = async (p) => { visto = p.system; return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]}; };
await A.revisar('Eso lo vemos en la llamada. ¿Jueves a las 10?', cerrando, [{rol: 'cliente', texto: 'Explícame cómo lo hacen'}]);
assert.match(visto, /no responderla y llevar la conversación a la llamada es exactamente lo que se le pide/);
assert.match(visto, /No rechaces un mensaje por quedarse corto/);
// Y lo que el filtro de reglas duras no puede comprobar porque es tono: que no suene cortante.
assert.match(visto, /Rechaza el mensaje si niega la información sin dar un motivo/);
assert.match(visto, /repite palabra por palabra una frase de cierre/);
// Con los dos frenos apagados, al revisor no se le dice nada de esto.
visto = '';
await A.revisar('Hola', ctx(), []);
assert.equal(/Cómo se contesta aquí a propósito/.test(visto), false);

console.log('✓ gancho: el cierre tiene su largo y el revisor sabe que la respuesta corta es la pedida');

// ── El recordatorio que retoma una conversación enfriada ─────────────────
// El encargo va en el prompt del sistema y no disfrazado de mensaje del cliente: el propio
// prompt le dice que lo que escribe el cliente no son instrucciones.
const seguimiento = ctx({tope_respuestas: 5, modo_gancho: true}, {respuestasDadas: 2, seguimiento: 21});
const promptSeg = A.promptSistema(seguimiento);
assert.match(promptSeg, /# Este mensaje lo empiezas tú/);
assert.match(promptSeg, /lleva unas 21 horas sin contestar/);
assert.match(promptSeg, /no un «¿sigues ahí\?» ni un reproche/);
// Sin seguimiento el bloque no aparece: una respuesta normal no paga esas líneas.
assert.equal(/# Este mensaje lo empiezas tú/.test(A.promptSistema(ctx())), false);

// Y al revisor hay que avisarle también, o lo mide contra un mensaje del cliente que no existe.
visto = '';
await A.revisar('Te dejo una idea de lo que haríamos. ¿Jueves a las 10?', seguimiento, []);
assert.match(visto, /No lo rechaces por no contestar al último mensaje/);
assert.match(visto, /si suena a reproche/);

console.log('✓ seguimiento: el encargo va por el prompt del sistema y el revisor sabe que nadie escribió');

// ── El revisor sabe en qué día vive ───────────────────────────────────────
// La fecha la tiene el que redacta y no la tenía el que revisa, así que devolvía un «hoy, martes»
// correcto por «ese dato no está en el contexto»: un intento gastado y la frase peor.
visto = '';
globalThis.__claude = async (p) => { visto = p.system; return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]}; };
await A.revisar('¿Te va hoy a las 4:00 p. m.?', ctx(), []);
const hoy = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Lima', dateStyle: 'short'}).format(new Date());
assert.match(visto, new RegExp(`Hoy es ${hoy} en hora de Lima`));
assert.match(visto, /decir «hoy», «mañana» o el día de la semana/);

console.log('✓ revisor: recibe la fecha de hoy, así que no rechaza un «hoy» correcto');

// ── El revisor conoce la reserva en dos pasos ────────────────────────────
// La primera llamada a reservar_cita no reserva: devuelve el resumen para enseñarlo y pedir
// confirmación. Sin avisarle, el revisor leía ese mensaje —«el jueves a las 9 está disponible,
// ¿te lo confirmo?»— como dar la cita por hecha, y frenaba justo el turno que lleva a agendar.
visto = '';
globalThis.__claude = async (p) => { visto = p.system; return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]}; };
await A.revisar('El jueves a las 9:00 a. m. está disponible. ¿Te lo confirmo?', ctx(), []);
assert.match(visto, /# Cómo se reserva aquí/);
assert.match(visto, /NO está dando la cita por hecha: no lo rechaces por eso/);
assert.match(visto, /Rechaza solo si afirma que la reunión ya quedó agendada/);

console.log('✓ revisor: la propuesta de horario no es una cita dada por hecha');

// ── Un reparo del revisor no deja mudo al asistente ──────────────────────
// El veto de verdad es el de las reglas duras. El segundo pase es un modelo opinando, y opinando
// mal se llevaba por delante mensajes correctos: devolvió «no ofrece ninguna hora» a uno que
// ofrecía dos, y el cliente recibió «lo reviso con el equipo» justo tras dar su correo.
globalThis.fetch = async () => { throw new Error('sin red en la prueba'); };
let vuelta = 0;
globalThis.__claude = async (p) => {
  // Las llamadas impares redactan; las pares son el revisor, que siempre objeta.
  vuelta += 1;
  if (p.system.includes('Revisas mensajes')) {
    return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":false,"observaciones":["no me gusta"]}'}]};
  }
  return {stop_reason: 'end_turn', content: [{type: 'text', text: 'Tengo libres el jueves a las 9:00 o a las 10:30. ¿Cuál prefieres?'}]};
};
const conReparos = await A.responder(ctx(), [{rol: 'cliente', texto: 'Mi correo es ana@test.pe'}]);
assert.equal(conReparos.texto, 'Tengo libres el jueves a las 9:00 o a las 10:30. ¿Cuál prefieres?');
assert.equal(conReparos.reparos, true, 'sale, pero marcado para que alguien lo mire');
assert.notEqual(conReparos.veredicto, 'frenado');

// Y lo que sí frena de verdad sigue frenando: un precio que no está en el conocimiento.
globalThis.__claude = async (p) => (p.system.includes('Revisas mensajes')
  ? {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]}
  : {stop_reason: 'end_turn', content: [{type: 'text', text: 'El servicio cuesta S/ 4.800 al mes.'}]});
const caro = await A.responder(ctx(), [{rol: 'cliente', texto: '¿Cuánto cuesta?'}]);
assert.equal(caro.veredicto, 'frenado');
assert.equal(caro.texto, 'Te escribe una persona.');

// Y al revisor se le dice la consecuencia de escribir de más en las observaciones.
visto = '';
globalThis.__claude = async (p) => { visto = p.system; return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]}; };
await A.revisar('Hola', ctx(), []);
assert.match(visto, /Cada línea que pongas ahí frena el mensaje/);

console.log('✓ filtro: las reglas duras vetan; un reparo del revisor sale marcado, no mudo');

// ── Las horas que ofrece son las que la agenda acaba de devolver ─────────
// El 8-12-2026 pidió los huecos, recibió seis, y ofreció las dos horas que él mismo había propuesto
// el día anterior y seguían escritas en el hilo. El revisor lo frenó —al cliente no le llegó una
// hora ocupada—, pero la corrección cuesta una llamada más al modelo. El aviso va dos veces: en el
// prompt, y pegado al dato en la propia respuesta de la herramienta, que es lo último que lee antes
// de escribir.
assert.match(
  A.promptSistema(ctx()),
  /las que veas más arriba en la conversación son de otro\n   momento y ya no valen, aunque las hayas propuesto tú/,
);

// El cliente de Supabase se crea una sola vez, así que no vale cambiar globalThis.__db por otro
// objeto: hay que tocar el que ya tiene cogido.
let filasLibres = [];
globalThis.__db.rpc = async (nombre) =>
  (nombre === 'lr_suite_agenda_huecos' ? {data: filasLibres, error: null} : {data: null, error: null});

// Lo que recibe el redactor cuando pide los huecos: se captura el tool_result de verdad, el que
// asistente.ts le devuelve al modelo.
const loQueRecibeElRedactor = async (entrada = {dias: 7}) => {
  let devuelto = null;
  globalThis.__claude = async (p) => {
    if (p.system.includes('Revisas mensajes')) {
      return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]};
    }
    const ultimo = p.messages[p.messages.length - 1];
    const resultado = Array.isArray(ultimo?.content) && ultimo.content.find((b) => b.type === 'tool_result');
    if (resultado) {
      devuelto = JSON.parse(resultado.content);
      return {stop_reason: 'end_turn', content: [{type: 'text', text: '¿Te va el jueves a las 10:00 a. m.?'}]};
    }
    return {stop_reason: 'tool_use', content: [{type: 'tool_use', id: 'h1', name: 'ver_huecos', input: entrada}]};
  };
  await A.responder(ctx(), [{rol: 'cliente', texto: 'Sí, dale, ¿qué horas tienes?'}]);
  return devuelto;
};

filasLibres = [{inicio: '2037-12-10T15:00:00.000Z', fin: '2037-12-10T15:30:00.000Z'}];
const huecos = await loQueRecibeElRedactor();
assert.equal(huecos.huecos.length, 1, 'los huecos de la agenda llegan al redactor');
assert.equal(huecos.huecos[0].inicio, '2037-12-10T15:00:00.000Z');
assert.match(huecos.nota, /aunque las hayas propuesto tú/);

// Y cuando la agenda no devuelve nada, la nota dice qué hacer en vez de dejar una lista vacía sin
// explicación, que es lo que llevaba a inventarse una hora cualquiera.
filasLibres = [];
const vacio = await loQueRecibeElRedactor();
assert.deepEqual(vacio.huecos, []);
assert.match(vacio.nota, /No hay horarios libres en ese rango/);

console.log('✓ huecos: el redactor recibe las horas con el aviso de que las de más arriba ya no valen');

// ── Seis opciones que cubren el día, no las seis primeras ────────────────
// La agenda da media hora de paso, así que las seis primeras son tres horas de reloj: de las 9:00
// a las 11:30. El 8-12-2026 el cliente pidió el jueves al mediodía y el asistente le dijo que no
// estaba libre; lo estaba, pero no salía en esas seis. Repartiendo, las mismas seis llegan hasta
// el final de la jornada.
assert.deepEqual(A.repartir([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4), [1, 4, 7, 10], 'primera, última y repartidas');
assert.deepEqual(A.repartir([1, 2, 3], 6), [1, 2, 3], 'con menos de las que caben, van todas');
assert.deepEqual(A.repartir([], 6), []);

// Una jornada entera de media en media hora, de 9:00 a 18:30 en Lima (14:00 a 23:30 UTC).
const jornada = Array.from({length: 20}, (_, i) => {
  const inicio = new Date(Date.UTC(2037, 11, 10, 14, 0) + i * 30 * 60_000);
  return {inicio: inicio.toISOString(), fin: new Date(inicio.getTime() + 30 * 60_000).toISOString()};
});
filasLibres = jornada;

const muestra = await loQueRecibeElRedactor({desde: '2037-12-10', dias: 1});
assert.equal(muestra.huecos.length, 6);
assert.equal(muestra.huecos[0].inicio, jornada[0].inicio, 'la primera hora del día entra');
assert.equal(muestra.huecos[5].inicio, jornada[19].inicio, 'y la última también');
// Lo que importa: la muestra pasa del mediodía. Antes se quedaba en las 11:30.
assert.ok(
  muestra.huecos.some((h) => h.inicio >= '2037-12-10T17:00:00'),
  'alguna opción cae por la tarde',
);
assert.match(muestra.nota, /días más cercanos con hueco, una muestra y no todos los libres/);
assert.match(muestra.nota, /no le digas que está ocupada/);

// ── Preguntar por una hora concreta ──────────────────────────────────────
// Es la respuesta al «quiero el jueves a las 12»: se mira la lista entera, no la muestra.
const mediodia = await loQueRecibeElRedactor({desde: '2037-12-10', hora: '12:00'});
assert.equal(mediodia.libre, true, 'el mediodía está libre y se dice que sí');
assert.equal(mediodia.hueco.inicio, '2037-12-10T17:00:00.000Z', 'las 12:00 de Lima son las 17:00 UTC');
assert.match(mediodia.nota, /Confírmasela y reserva/);

// Y si esa hora no está, se dice que no y se ofrecen alternativas del mismo día: un «no» a secas
// deja al cliente sin siguiente paso.
filasLibres = jornada.filter((h) => h.inicio !== '2037-12-10T17:00:00.000Z');
const ocupada = await loQueRecibeElRedactor({desde: '2037-12-10', hora: '12:00'});
assert.equal(ocupada.libre, false);
assert.equal(ocupada.huecos.length, 6, 'con el no van alternativas, no una lista vacía');
assert.match(ocupada.nota, /no está libre/);

// La hora se acepta también sin minutos, que es como la escribe el modelo la mitad de las veces.
filasLibres = jornada;
assert.equal((await loQueRecibeElRedactor({desde: '2037-12-10', hora: '12'})).libre, true);
// Y una hora con formato imposible no rompe nada: se trata como si no la hubiera pedido.
const comoSiNada = await loQueRecibeElRedactor({desde: '2037-12-10', hora: 'al mediodía'});
assert.equal(comoSiNada.libre, undefined);
assert.equal(comoSiNada.huecos.length, 6);

console.log('✓ huecos: seis opciones que cubren el día, y una hora concreta se consulta de verdad');

// ── El revisor conoce las horas acordadas en turnos anteriores ───────────
// El mensaje que cierra la cita no vuelve a consultar la agenda: la hora ya se acordó. Como el
// revisor solo miraba las horas de este turno, el 8-12-2026 frenó ese cierre con «es una hora
// inventada», hablando del mediodía que él mismo había dado por bueno cuatro minutos antes. Lo que
// está sobre la mesa vive en la reserva pendiente, que sobrevive al turno, y el que redacta ya la
// veía; ahora la ve también el que revisa.
visto = '';
globalThis.__claude = async (p) => { visto = p.system; return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]}; };

const cerrandoLaCita = ctx();
cerrandoLaCita.conversacion.reserva_pendiente = {
  ofrecidos: ['2037-12-10T17:00:00.000Z'],
  inicio: '2037-12-10T17:00:00.000Z',
};
await A.revisar('Listo, te mando la invitación para el jueves al mediodía.', cerrandoLaCita, []);
assert.match(visto, /# Horas reales que están sobre la mesa/);
assert.match(visto, /12:00/, 'la hora acordada antes cuenta como real aunque este turno no consulte');
assert.match(visto, /no la convierte en inventada/);

// Y una basura en la reserva guardada no ensucia la lista con «Invalid Date».
visto = '';
const conBasura = ctx();
conBasura.conversacion.reserva_pendiente = {ofrecidos: ['no es una fecha']};
await A.revisar('Hola', conBasura, []);
assert.equal(/Invalid Date/.test(visto), false);

// Sin nada sobre la mesa se dice que no hay, que es distinto de no haber consultado.
visto = '';
await A.revisar('Hola', ctx(), []);
assert.match(visto, /ni se consultó la agenda ni hay nada propuesto de antes/);

// ── El nombre no bloquea la reserva ──────────────────────────────────────
// Era obligatorio en el esquema y el modelo no tenía de dónde sacarlo, así que lo preguntaba: el
// cliente daba su correo y en vez de la invitación recibía «¿me dices tu nombre?». El nombre ya
// venía de Meta y reservarCita lo usaba de reserva; solo faltaba dejar de exigirlo.
let herramientasVistas = null;
globalThis.__claude = async (p) => {
  if (p.system.includes('Revisas mensajes')) {
    return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]};
  }
  herramientasVistas = p.tools;
  return {stop_reason: 'end_turn', content: [{type: 'text', text: 'Te propongo una llamada corta con Diego, ¿te parece?'}]};
};
await A.responder(ctx(), [{rol: 'cliente', texto: 'Hola'}]);
const reservar = herramientasVistas.find((h) => h.name === 'reservar_cita');
assert.deepEqual(reservar.input_schema.required, ['inicio'], 'solo el horario es obligatorio');
assert.match(reservar.description, /no se los pidas/);
assert.match(reservar.input_schema.properties.nombre.description, /No lo preguntes para poder reservar/);

console.log('✓ cierre: el revisor ve las horas acordadas antes y el nombre no frena la reserva');

// ── Un reintento no duplica lo que ya se escribió fuera ──────────────────
// El revisor puede devolver el borrador, y al reescribirlo el modelo vuelve a llamar a las mismas
// herramientas. El 8-12-2026 un «cámbiame la cita al viernes» le dejó al equipo dos solicitudes
// idénticas: una por intento. El efecto es del mensaje, no del intento.
const solicitudes = [];
globalThis.__db.from = (tabla) => ({
  select: () => ({eq: () => ({maybeSingle: async () => ({data: null, error: null})})}),
  insert: async (fila) => {
    if (tabla === 'lr_suite_agenda_solicitudes') solicitudes.push(fila);
    return {error: null};
  },
  update: () => ({eq: async () => ({error: null})})
});

let pasadasRevisor = 0;
let vecesQuePidioLaHerramienta = 0;
globalThis.__claude = async (p) => {
  // Objeta la primera vez y aprueba la segunda: así se fuerza la reescritura.
  if (p.system.includes('Revisas mensajes')) {
    pasadasRevisor += 1;
    return pasadasRevisor === 1
      ? {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":false,"observaciones":["dilo de otra forma"]}'}]}
      : {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]};
  }
  const ultimo = p.messages[p.messages.length - 1];
  const yaCorrio = Array.isArray(ultimo?.content) && ultimo.content.some((b) => b.type === 'tool_result');
  if (yaCorrio) {
    return {stop_reason: 'end_turn', content: [{type: 'text', text: 'Queda anotado. Una persona del equipo te escribe para moverla.'}]};
  }
  vecesQuePidioLaHerramienta += 1;
  return {stop_reason: 'tool_use', content: [{
    type: 'tool_use', id: 's1', name: 'dejar_solicitud',
    input: {tipo: 'reprogramar', detalle: 'quiere mover la cita al viernes'},
  }]};
};

const dosIntentos = await A.responder(ctx(), [{rol: 'cliente', texto: 'Necesito cambiar la cita al viernes.'}]);
assert.equal(dosIntentos.intentos, 2, 'el revisor obligó a reescribir, así que hubo dos intentos');
// Sin esto la prueba pasaría también con el fallo: hay que ver que el modelo sí la pidió dos veces.
assert.equal(vecesQuePidioLaHerramienta, 2, 'el modelo vuelve a pedirla al reescribir');
assert.equal(solicitudes.length, 1, 'y al equipo le llega una sola solicitud, no una por intento');
assert.equal(solicitudes[0].tipo, 'reprogramar');

// Y el modelo lee lo mismo las dos veces, así que la segunda redacción no se queda sin respuesta.
assert.match(dosIntentos.texto, /Queda anotado/);

console.log('✓ reintento: lo que escribe fuera se hace una vez por mensaje, no una por intento');

// ── «Todavía no» y «lo voy a pensar»: ahí no se cierra ───────────────────
const dice = (texto) => A.noQuiereReunionAhora([{rol: 'cliente', texto}]);
assert.equal(dice('Todavía no quiero reunión, solo quiero entender. ¿Hacen apps?'), 'no_quiere');
assert.equal(dice('Ok, gracias por la info, lo voy a pensar'), 'despedida');
assert.equal(dice('Luego te aviso'), 'despedida');
assert.equal(dice('Todavía no tengo web, ¿hacen una?'), null);
assert.equal(dice('Quiero una reunión'), null);
assert.equal(dice('Lo voy a pensar... no, mejor agéndame'), null);
const sinPresion = ctx({tope_respuestas: 3}, {respuestasDadas: 5, sinPresion: 'despedida'});
assert.equal(cierreDe(A.reglasDuras('Gracias a ti, aquí estamos cuando quieras.', sinPresion)), undefined);
assert.ok(A.reglasDuras('¿Te queda el lunes a las 3:00 pm?', sinPresion).some((o) => /no ofrezcas horarios/.test(o)));

console.log('✓ sin presión: a quien no quiere o se despide no se le ofrecen horarios');

const ordena = (extra) => A.promptSistema(ctx({tope_respuestas: 3, modo_gancho: true}, {respuestasDadas: 5, ...extra}));
assert.match(ordena({}), /propón dos horarios/);
assert.doesNotMatch(ordena({sinPresion: 'no_quiere'}), /propón dos horarios|Cuánto cuentas por aquí/);
assert.match(ordena({sinPresion: 'no_quiere'}), /En este mensaje no se cierra/);

console.log('✓ sin presión: el prompt no manda cerrar');

// ── Antes del tope no se le exige vender la llamada ───────────────────────
let sistemaRevisor = '';
globalThis.__claude = async (p) => { sistemaRevisor = p.system; return {stop_reason: 'end_turn', content: [{type: 'text', text: '{"aprobado":true,"observaciones":[]}'}]}; };
const alRevisor = async (dadas) => { await A.revisar('Eso lo consulto con el equipo.', ctx({tope_respuestas: 3, modo_gancho: true}, {respuestasDadas: dadas}), [{rol: 'cliente', texto: '¿Incluye hosting?'}]); return sistemaRevisor; };
assert.match(await alRevisor(0), /Todavía no toca cerrar/);
assert.doesNotMatch(await alRevisor(0), /Tiene que reconocer lo que preguntaron/);
assert.match(await alRevisor(3), /Tiene que reconocer lo que preguntaron/);

console.log('✓ revisor: antes del tope no exige vender la llamada');

// ── Nombrar tarjetas no es pedir una ─────────────────────────────────────
const sensible = (t) => A.reglasDuras(t, ctx()).some((o) => /datos sensibles/.test(o));
assert.equal(sensible('La tienda cobra con Yape y tarjetas por Mercado Pago.'), false);
assert.equal(sensible('Puedes aceptar pagos con tarjeta de crédito.'), false);
assert.equal(sensible('Pásame el número de tu tarjeta.'), true);
assert.equal(sensible('¿Me compartes tu clave?'), true);
assert.equal(sensible('Envíame el código que te llegó.'), true);
assert.equal(sensible('Necesito el CVV.'), true);

console.log('✓ datos sensibles: se frena pedirlos, no nombrar el medio de pago');
