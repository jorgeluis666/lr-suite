// El estado de la sincronización vive en un objeto, no en variables sueltas.
//
// Por qué existe: a estas ocho las escriben los dos lados. signOutSuite pone «disponible» en false
// y deja el canal en null; el código de sincronización de Pendientes las escribe también. Mientras
// fueron «let» sueltos, nada que las tocara podía salir del index.html, porque una copia inyectada
// se quedaría congelada en el valor que tenía al arrancar. Como objeto viajan por referencia.
//
// Si alguien vuelve a declarar una suelta, el día que se mueva el código que la usa el fallo no se
// vería: cada lado leería su propia copia y el tablero diría que está sincronizado cuando no lo
// está. Esto lo impide. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const CAMPOS = ['disponible', 'canal', 'listo', 'suscrito', 'reconexionTimer', 'validacionTimer',
  'error', 'estado'];
const VIEJAS = ['sharedPendingAvailable', 'sharedLiveChannel', 'sharedLiveReady',
  'sharedLiveSubscribed', 'sharedLiveReconnectTimer', 'sharedPendingValidationTimer',
  'sharedPendingError', 'sharedPendingStatus'];

function objeto() {
  const m = html.match(/const sincro = \{[^]*?\n {6}\};/);
  assert.ok(m, 'Ya no existe el objeto «sincro»: el estado volvió a estar suelto');
  return m[0];
}

test('el objeto existe y lleva los ocho campos', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en sincro: ${faltan}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  // Si fuera «let» y alguien le asignara un objeto nuevo, quien tuviera la referencia vieja se
  // quedaría mirando un objeto que ya no usa nadie. Es el mismo fallo, más difícil de ver.
  assert.ok(/const sincro = \{/.test(html), 'sincro dejó de ser const');
  assert.ok(!/(^|[^.\w])sincro\s*=[^=]/m.test(html.replace('const sincro =', '')),
    'Alguien reasigna sincro entero: las referencias de fuera se quedarían con el objeto viejo');
});

test('ninguna de las ocho volvió a declararse suelta', () => {
  const sueltas = VIEJAS.filter((v) => new RegExp(`^ {6}(?:let|const|var) ${v}\\b`, 'm').test(html));
  assert.deepStrictEqual(sueltas, [], `Volvieron a estar sueltas: ${sueltas}`);
});

test('no queda código llamándolas por su nombre viejo', () => {
  // Los comentarios «// antes sharedX» del propio objeto sí pueden quedarse: dicen de dónde viene.
  // Van al final de la línea, así que no basta con descartar las líneas que empiezan por //. Y sin
  // ancla final: el archivo es CRLF, «.» no cruza el \r y «$» no llegaría a casar nunca.
  const sinComentarios = html.split('\n').map((l) => l.replace(/\/\/.*/, '')).join('\n');
  const vivas = VIEJAS.filter((v) => new RegExp(`(^|[^.\\w])${v}\\b`).test(sinComentarios));
  assert.deepStrictEqual(vivas, [], `Siguen usándose: ${vivas}`);
});

test('los dos lados escriben el mismo objeto', () => {
  // Esta es la razón de ser del cambio: si signOutSuite dejara de tocarlo, cerrar sesión no
  // apagaría la sincronización y la pestaña seguiría creyendo que tiene canal.
  const m = html.match(/^ {6}async function signOutSuite\(\)[^]*?^ {6}\}/m);
  assert.ok(m, 'No encuentro signOutSuite');
  assert.ok(/sincro\.disponible = false/.test(m[0]),
    'signOutSuite ya no apaga la sincronización al cerrar sesión');
  assert.ok(/sincro\.canal = null/.test(m[0]), 'signOutSuite ya no suelta el canal en vivo');
});
