// La primera tanda de Pendientes, ya fuera del index.html.
//
// Por qué existe: el módulo exporta un objeto y el index.html lo desestructura con los mismos
// nombres. Si los dos lados se desincronizan —alguien renombra en un sitio, o añade una función y
// olvida exportarla— no hay error al cargar: el nombre queda en undefined y revienta el día que
// alguien abra una subtarea. Esto los ata.
//
// Lo que NO se movió, y conviene saberlo antes de tocarlo: findPendingTaskById se quedó en el
// index.html porque lee tasks, que reescriben trece sitios de fuera, y taskTimer va por referencia
// porque taskTombstones escribe una propiedad suya. Las dos entran por configurar() con su mismo
// nombre. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const modulo = fs.readFileSync(path.join(raiz, 'src/modules/lista-pendientes/subtareas.js'), 'utf8');

const api = require(path.join(raiz, 'src/modules/lista-pendientes/subtareas.js'));

function desestructurados() {
  // Sin llaves dentro: si no, el match empieza en el primer «const {» del archivo y se traga medio
  // index.html.
  const m = html.match(/const \{([^{}]*)\} = window\.LRPendientesSubtareas;/);
  assert.ok(m, 'El index.html ya no desestructura window.LRPendientesSubtareas');
  return m[1].split(',').map((s) => s.trim()).filter(Boolean);
}

test('todo lo que el index.html pide, el módulo lo exporta', () => {
  const faltan = desestructurados().filter((n) => !(n in api));
  assert.deepStrictEqual(faltan, [], `El index.html pide nombres que el módulo no exporta: ${faltan}`);
});

test('el index.html carga el módulo antes de usarlo', () => {
  const etiqueta = html.indexOf('src/modules/lista-pendientes/subtareas.js');
  const uso = html.indexOf('window.LRPendientesSubtareas');
  assert.notStrictEqual(etiqueta, -1, 'Falta la etiqueta <script> del módulo: todo sería undefined');
  assert.ok(etiqueta < uso, 'El módulo se usa antes de cargarse');
});

test('ninguno de los movidos quedó también en el index.html', () => {
  // Un duplicado no da error de sintaxis si uno es función y el otro no, pero deja dos versiones
  // vivas y gana la que se declare después. Sería invisible hasta que diverjan.
  const dobles = Object.keys(api).filter((n) => n !== 'configurar'
    && new RegExp(`^      (?:const|let|var|function|async function) ${n}\\b`, 'm').test(html));
  assert.deepStrictEqual(dobles, [], `Siguen declarados en el index.html: ${dobles}`);
});

test('el módulo recibe lo que no se pudo llevar', () => {
  assert.ok(/window\.LRPendientesSubtareas\.configurar\(\{[^]*?findPendingTaskById,[^]*?taskTimer,/.test(html),
    'El index.html ya no inyecta findPendingTaskById y taskTimer: el módulo trabajaría a ciegas');
  assert.strictEqual(typeof api.configurar, 'function', 'El módulo ya no acepta configurar()');
});

test('el módulo no se trajo estado que la Suite reescribe', () => {
  // tasks lo reescriben trece sitios fuera del módulo. Si alguien lo mueve aquí, esas trece
  // asignaciones dejarían de verse desde dentro y el tablero mostraría una lista congelada.
  assert.ok(!/^  (?:const|let|var) tasks =/m.test(modulo), 'tasks se mudó al módulo');
  assert.ok(!/^  (?:const|let|var) taskTimer =[^>]/m.test(modulo.replace(/let taskTimer = \{\};/, '')),
    'taskTimer se mudó al módulo en vez de inyectarse');
});

test('sigue siendo un módulo del contrato de la casa', () => {
  assert.ok(modulo.startsWith('(function (root) {'), 'Perdió el envoltorio IIFE');
  assert.ok(modulo.includes("'use strict';"), 'Perdió el use strict');
  assert.ok(modulo.includes('module.exports = api;') && modulo.includes('root.LRPendientesSubtareas = api;'),
    'Perdió la exportación doble: o no lo ve el navegador, o no lo ven las pruebas');
});
