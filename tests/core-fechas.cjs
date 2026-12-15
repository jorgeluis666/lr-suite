const {test} = require('node:test');
const assert = require('node:assert/strict');
const f = require('../src/core/fechas.js');

test('el núcleo exporta lo que el index.html desarma, ni más ni menos', () => {
 // Esta lista es la del `const {...} = window.LRFechas` del index.html. Si alguien quita un nombre
 // de aquí sin quitarlo de allá, el tablero entero cae al cargar: el bloque muere en esa línea.
 const esperados = ['SHEET_MONTH_NAMES', 'SHEET_MONTH_SHORT', 'SUITE_MONTH_FLOOR', 'monthLabelFor',
  'monthShortFor', 'shiftMonthKey', 'suiteMonthLabels', 'localDayKey', 'localMonthKey',
  'parseDayKey', 'dayKeyFrom', 'dayCount', 'sumarDias'];
 assert.deepEqual(Object.keys(f).sort(), esperados.slice().sort());
});

test('las claves de día y de mes salen de la hora local, no de UTC', () => {
 // Si esto usara toISOString(), en Lima (UTC-5) toda la tarde caería en el día siguiente.
 assert.equal(f.localDayKey(new Date(2026, 11, 15, 23, 30)), '2026-12-15');
 assert.equal(f.localMonthKey(new Date(2026, 11, 31, 20, 0)), '2026-12');
 assert.equal(f.localDayKey('no-es-fecha'), '');
 assert.equal(f.localMonthKey('no-es-fecha'), '');
});

test('localMonthKey recorta la clave de día sin construir una fecha', () => {
 // El atajo existe para no pasar por Date con un "2026-03-09", que se interpretaría como UTC
 // y en Lima devolvería el mes anterior el día 1.
 assert.equal(f.localMonthKey('2026-03-09'), '2026-03');
 assert.equal(f.localMonthKey('2026-01-01'), '2026-01');
 assert.equal(f.localMonthKey(' 2026-07-15 '), '2026-07');
});

test('los meses se nombran desde la clave, nunca escribiendo el crudo', () => {
 assert.equal(f.monthLabelFor('2027-01'), 'Enero 2027');
 assert.equal(f.monthShortFor('2026-03'), 'Mar');
 assert.equal(f.monthLabelFor('2026-13'), '2026-13');   // mes fuera de rango: devuelve la clave
 assert.equal(f.monthLabelFor('vacío'), 'vacío');
 assert.equal(f.monthLabelFor(''), '');
 assert.equal(f.SHEET_MONTH_NAMES.length, 12);
 assert.equal(f.SHEET_MONTH_SHORT.length, 12);
});

test('el cambio de año no rompe ni los meses ni los días', () => {
 // Esto es lo que falló de verdad: una lista escrita a mano con los doce meses de 2026 dejó el
 // selector de Pendientes sin ninguna opción el 1 de enero de 2027.
 assert.equal(f.shiftMonthKey('2026-12', 1), '2027-01');
 assert.equal(f.shiftMonthKey('2027-01', -1), '2026-12');
 assert.equal(f.shiftMonthKey('2026-06', 12), '2027-06');
 assert.equal(f.shiftMonthKey('mal', 1), '');
 assert.equal(f.sumarDias('2026-12-30', 3), '2027-01-02');
 assert.equal(f.sumarDias('2027-01-02', -3), '2026-12-30');
});

test('suiteMonthLabels nunca deja fuera el mes elegido', () => {
 // La razón de ser de extraIds: si el selector marca un mes que no está en la lista, el tablero
 // muestra una etiqueta y filtra por otra, sin forma de volver sin recargar.
 const conViejo = f.suiteMonthLabels(['2025-03']);
 assert.equal(conViejo[0][0], '2025-03');
 assert.ok(conViejo.every(([id, corto, largo]) => id && corto && largo));

 const actual = f.localMonthKey();
 const porDefecto = f.suiteMonthLabels();
 assert.equal(porDefecto[0][0], f.SUITE_MONTH_FLOOR);
 assert.ok(porDefecto.some(([id]) => id === actual), 'el mes en curso tiene que estar');
 assert.ok(porDefecto.some(([id]) => id === f.shiftMonthKey(actual, 2)), 'y dos meses por delante');
 assert.deepEqual(porDefecto.map(([id]) => id), [...porDefecto.map(([id]) => id)].sort());
 assert.ok(porDefecto.length < 600, 'el tope del bucle no se alcanza en uso normal');
});

test('los días se cuentan con los dos extremos dentro', () => {
 assert.equal(f.dayCount('2026-01-01', '2026-01-31'), 31);
 assert.equal(f.dayCount('2026-01-01', '2026-01-01'), 1);
 assert.equal(f.dayKeyFrom(2026, 2, 9), '2026-02-09');
 assert.equal(f.parseDayKey('2026-02-09').getMonth(), 1);  // febrero es 1
});

test('se puede cargar en Node y en el navegador con el mismo archivo', () => {
 const raiz = {};
 const fuente = require('node:fs').readFileSync(require.resolve('../src/core/fechas.js'), 'utf8');
 new Function('module', 'window', fuente)(undefined, raiz);
 assert.equal(raiz.LRFechas.monthLabelFor('2027-01'), 'Enero 2027');
});
