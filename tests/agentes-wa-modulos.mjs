// El panel «Qué hace el asistente en cada momento» (Agentes IA › WhatsApp › Instrucciones).
//
// Saca del index.html la sección y el guardado tal cual están escritos y los corre con el navegador
// de mentira: una prueba que reescribe la función en el test no prueba la que está publicada.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entre = (desde, hasta) => {
  const i = html.indexOf(desde);
  assert.ok(i >= 0, `existe «${desde.slice(0, 50)}»`);
  const j = html.indexOf(hasta, i + desde.length);
  assert.ok(j > i, `y termina en «${hasta.slice(0, 50)}»`);
  return html.slice(i, j);
};

const constantes = entre('      const AGENTES_WA_MODULOS = [', '      let agentesWaEstandares = null;');
const seccion = entre('      function agentesWaModulosHtml() {', '      // Cuándo deja de contestar y le pasa la conversación a una persona.');
const guardado = entre('        if (accion === "guardar-modulo") {', '        if (accion === "guardar-seguimiento") {');

// El navegador de mentira: lo justo para que la sección y el guardado corran.
function entorno(extra = {}) {
  const campos = {};
  const llamadas = [];
  const ctx = {
    escapeHtml: (s) => String(s).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])),
    badge: (texto) => `<span class="badge">${texto}</span>`,
    agendaTexto: (l) => (Array.isArray(l) ? l : []).join('\n'),
    agendaLineas: (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean),
    agentesOcupado: '', agentesAviso: '', agentesWaError: '', agentesWaEstandares: {tenant_id: 't-1'},
    agentesWaModulos: null, agentesWaModulosBorrador: {},
    renders: 0,
    escritura: null, llamadas, campos,
    document: {getElementById: (id) => campos[id] ? {value: campos[id].value, checked: campos[id].checked} : null},
    cliente: null,
  };
  // Con cierres y no con 	his: la página las llama sueltas, sin receptor.
  ctx.render = () => { ctx.renders++; };
  ctx.agentesWaEscribir = async (marca, trabajo, hecho) => { ctx.escritura = {marca, hecho}; await trabajo(ctx.cliente); };
  vm.createContext(ctx);
  vm.runInContext(constantes.replace(/\bconst\b/g, 'var').replace(/\blet\b/g, 'var'), ctx);
  vm.runInContext(seccion, ctx);
  vm.runInContext(`async function guardar(boton) { const accion = boton.dataset.agentesWa; ${guardado.replace(/^ +/gm, '')} }`, ctx);
  // El estado de la prueba va DESPUÉS de las constantes: ellas lo ponen a cero, como al abrir la página.
  Object.assign(ctx, extra);
  return ctx;
}

const reglas = [
  {modulo: 'reserva', tipo: 'siempre', texto: 'Pregunta por la sede', orden: 0},
  {modulo: 'reserva', tipo: 'nunca', texto: 'Agendes en feriado <b>', orden: 0},
  {modulo: 'humano', tipo: 'nunca', texto: 'Prometas un plazo', orden: 0},
];

test('sin la migración la sección avisa y el asistente sigue como siempre', () => {
  const c = entorno({agentesWaModulos: {error: 'relation "x" does not exist'}});
  const salida = c.agentesWaModulosHtml();
  assert.match(salida, /falta aplicar la migración/);
  assert.match(salida, /funciona como siempre/);
  assert.doesNotMatch(salida, /Guardar este momento/, 'y no ofrece guardar nada');
  assert.equal(entorno({agentesWaError: 'x'}).agentesWaModulosHtml(), '', 'sin la ficha, nada');
});

test('pinta una tarjeta por módulo, con sus reglas y su interruptor, y escapa el texto', () => {
  const c = entorno({agentesWaModulos: {tenant: 't-1', reglas, activos: ['reserva', 'humano', 'cierre']}});
  const salida = c.agentesWaModulosHtml();
  for (const clave of ['reserva', 'humano', 'seguimiento', 'cierre']) {
    assert.ok(salida.includes(`id="waMod-${clave}-activo"`), `interruptor de ${clave}`);
    assert.ok(salida.includes(`id="waMod-${clave}-siempre"`) && salida.includes(`id="waMod-${clave}-nunca"`), `campos de ${clave}`);
    assert.ok(salida.includes(`data-modulo="${clave}"`), `botón de ${clave}`);
  }
  assert.ok(salida.includes('Pregunta por la sede'), 'las reglas guardadas aparecen');
  assert.ok(salida.includes('Agendes en feriado &lt;b&gt;'), 'y el texto va escapado: nunca HTML crudo');
  assert.ok(!salida.includes('<b>'), 'sin etiquetas del usuario');
  assert.match(salida.match(/id="waMod-seguimiento-activo"[^>]*>/)[0], /^((?!checked).)*$/s, 'seguimiento va apagado');
  assert.match(salida.match(/id="waMod-reserva-activo"[^>]*>/)[0], /checked/, 'y reserva encendido');
  assert.match(salida, /núcleo que siempre está/, 'dice qué no se puede apagar');
});

test('lo escrito y no guardado se conserva si la validación falla', () => {
  const c = entorno({agentesWaModulos: {tenant: 't-1', reglas, activos: ['reserva']},
    agentesWaModulosBorrador: {reserva: {siempre: ['borrador mío'], nunca: [], encendido: true}}});
  assert.ok(c.agentesWaModulosHtml().includes('borrador mío'), 'el borrador manda sobre lo guardado');
});

// Lo que viene del contexto de vm trae otro Array: se compara por su JSON, no por su prototipo.
const plano = (x) => JSON.parse(JSON.stringify(x));
const boton = (modulo) => ({dataset: {agentesWa: 'guardar-modulo', modulo}});
// Como el de Supabase: cada operación devuelve un constructor al que se le encadenan filtros y que se
// ejecuta al esperarlo (con await). Lo que se ejecutó queda en registro, en orden.
const clientes = () => {
  const registro = [];
  const cadena = (tabla) => {
    const paso = {tabla, op: null, datos: null, filtros: []};
    let hecho = false;
    const c = {
      delete() { paso.op = 'delete'; return c; },
      insert(d) { paso.op = 'insert'; paso.datos = d; return c; },
      update(d) { paso.op = 'update'; paso.datos = d; return c; },
      eq(k, v) { paso.filtros.push([k, v]); return c; },
      then(ok, ko) {
        if (!hecho) { hecho = true; registro.push(paso); }
        return Promise.resolve({error: null}).then(ok, ko);
      },
    };
    return c;
  };
  return {registro, cliente: {from: cadena}};
};
test('guardar un módulo borra SUS reglas, escribe las nuevas con el cliente y actualiza el interruptor', async () => {
  const {registro, cliente} = clientes();
  const c = entorno({agentesWaModulos: {tenant: 't-1', reglas, activos: ['reserva', 'humano', 'seguimiento', 'cierre']}, cliente});
  c.campos['waMod-reserva-siempre'] = {value: 'Pregunta por la sede\n  Confirma el correo  \n'};
  c.campos['waMod-reserva-nunca'] = {value: 'Agendes en feriado'};
  c.campos['waMod-reserva-activo'] = {checked: false};
  await c.guardar(boton('reserva'));
  assert.equal(c.escritura.marca, 'wa-modulo-reserva');
  const [borrar, poner, interruptor] = registro;
  assert.equal(borrar.op, 'delete');
  assert.deepEqual(plano(borrar.filtros), [['tenant_id', 't-1'], ['modulo', 'reserva']], 'solo borra las de este módulo y este cliente');
  assert.deepEqual(plano(poner.datos).map(({tipo, texto, orden, tenant_id, modulo}) => [tipo, texto, orden, tenant_id, modulo]), [
    ['siempre', 'Pregunta por la sede', 0, 't-1', 'reserva'],
    ['siempre', 'Confirma el correo', 1, 't-1', 'reserva'],
    ['nunca', 'Agendes en feriado', 0, 't-1', 'reserva'],
  ], 'las líneas llegan limpias y con su cliente');
  assert.deepEqual(plano(interruptor.datos.modulos_activos), ['humano', 'seguimiento', 'cierre'], 'apagar reserva deja los demás como estaban');
});

test('más de diez reglas o una regla fuera de 3 a 300 caracteres no se guarda y no se pierde lo escrito', async () => {
  for (const [siempre, nunca, aviso] of [
    [Array.from({length: 7}, (_, i) => `regla ${i}`).join('\n'), Array.from({length: 4}, (_, i) => `otra ${i}`).join('\n'), /hasta 10 reglas/],
    ['ab', '', /de 3 a 300/],
    ['x'.repeat(301), '', /de 3 a 300/],
  ]) {
    const {registro, cliente} = clientes();
    const c = entorno({agentesWaModulos: {tenant: 't-1', reglas, activos: ['reserva']}, cliente});
    c.campos['waMod-humano-siempre'] = {value: siempre};
    c.campos['waMod-humano-nunca'] = {value: nunca};
    c.campos['waMod-humano-activo'] = {checked: true};
    await c.guardar(boton('humano'));
    assert.match(c.agentesAviso, aviso);
    assert.equal(c.escritura, null, 'no escribe nada');
    assert.equal(registro.length, 0, 'ni toca la base');
    assert.ok(c.agentesWaModulosBorrador.humano, 'y deja el borrador para repintarlo');
    assert.equal(c.renders, 1, 'repinta una vez para mostrar el aviso');
  }
});

test('un módulo que no existe no hace nada', async () => {
  const {registro, cliente} = clientes();
  const c = entorno({agentesWaModulos: {tenant: 't-1', reglas, activos: []}, cliente});
  await c.guardar(boton('cobro'));
  assert.equal(c.escritura, null);
  assert.equal(registro.length, 0);
});

test('el panel no usa innerHTML para esta sección', () => {
  assert.doesNotMatch(seccion + guardado, /\.innerHTML\s*=/, 'todo pasa por escapeHtml');
});
