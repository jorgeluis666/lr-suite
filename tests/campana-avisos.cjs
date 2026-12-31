// La campana de avisos no debe conocer a Pendientes por el nombre.
//
// Por qué esta prueba existe: la campana vive en la barra de todos los módulos y pinta también la
// pestaña de pendientes. Mientras llamaba a cuatro funciones de Pendientes directamente, cualquier
// módulo que repintara los avisos entraba por ahí en todo el módulo: Clientes y Gasto compartían
// 716 declaraciones con Pendientes, y al cortar esta atadura bajaron a 103 y 93. Si alguien vuelve
// a escribir el nombre dentro de la campana, el acoplamiento vuelve entero y en silencio.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const raiz = require('node:path').join(__dirname, '..');
const html = fs.readFileSync(require('node:path').join(raiz, 'index.html'), 'utf8');
// Tres de las cuatro prestadas siguen en el index y restorePendingTaskFromButton se fue a
// lista.js. Lo que esta prueba vigila es que existan y que la campana no las nombre, no dónde
// vivan: si solo se mira el index, sacar un módulo rompe la prueba sin que nada esté mal.
const lista = fs.readFileSync(
  require('node:path').join(raiz, 'src', 'modules', 'lista-pendientes', 'lista.js'), 'utf8');
// Y la tanda 59 se llevó downloadCompletedTasksTable al módulo del histórico de completadas.
const completadas = fs.readFileSync(
  require('node:path').join(raiz, 'src', 'modules', 'lista-pendientes', 'completadas.js'), 'utf8');

function cuerpo(nombre) {
  const re = new RegExp(`^( *)(?:async )?function ${nombre}\\([^]*?^\\1}`, 'm');
  const m = html.match(re) || lista.match(re) || completadas.match(re);
  assert.ok(m, `No encuentro ${nombre} ni en el index.html ni en lista.js ni en completadas.js`);
  return m[0];
}

const PRESTADAS = {
  html: 'pendingNotificationsHtml',
  restaurar: 'restorePendingTaskFromButton',
  descargar: 'downloadCompletedTasksTable',
  enlazarAsignaciones: 'wireAssignmentNotificationButtons',
};

test('la campana no nombra ninguna función de Pendientes', () => {
  const campana = cuerpo('suiteNotificationsHtml') + cuerpo('wireSuiteNotificationControls');
  for (const fn of Object.values(PRESTADAS)) {
    assert.ok(!campana.includes(fn), `La campana volvió a llamar a ${fn} por su nombre`);
  }
});

test('la campana las pide por el registro', () => {
  const campana = cuerpo('suiteNotificationsHtml') + cuerpo('wireSuiteNotificationControls');
  for (const clave of Object.keys(PRESTADAS)) {
    assert.ok(
      campana.includes(`avisosDePendientes.${clave}`),
      `La campana ya no usa avisosDePendientes.${clave}`
    );
  }
});

test('Pendientes registra las cuatro, y ninguna de más', () => {
  const m = html.match(/registrarAvisosDePendientes\(\{[^]*?\n      \}\);/);
  assert.ok(m, 'Falta la llamada a registrarAvisosDePendientes');
  const registradas = [...m[0].matchAll(/^\s{8}(\w+):/gm)].map((x) => x[1]);
  assert.deepStrictEqual(registradas.sort(), Object.keys(PRESTADAS).sort());
  for (const [clave, fn] of Object.entries(PRESTADAS)) {
    assert.ok(
      // Hasta el final de esa línea, no hasta la primera coma: «(button, key)» lleva una dentro.
      new RegExp(`^\\s*${clave}:.*\\b${fn}\\(`, 'm').test(m[0]),
      `${clave} ya no apunta a ${fn}`
    );
  }
});

test('el registro se declara antes de usarse, que es un const y no se iza', () => {
  const declaracion = html.indexOf('const avisosDePendientes = {');
  const registro = html.indexOf('registrarAvisosDePendientes({');
  assert.ok(declaracion > 0 && registro > 0);
  assert.ok(
    declaracion < registro,
    'El registro se ejecuta antes de declarar avisosDePendientes: eso da ReferenceError al cargar'
  );
});

test('las cuatro funciones prestadas siguen existiendo y están fuera de la campana', () => {
  for (const fn of Object.values(PRESTADAS)) {
    assert.ok(cuerpo(fn).length > 0);
  }
  // La guía ya se pedía así antes de este cambio; sirve de referencia de que el patrón es el de casa.
  assert.ok(html.includes('LRPendientesGuia.conectar('), 'Desapareció el precedente de LRPendientesGuia');
});
