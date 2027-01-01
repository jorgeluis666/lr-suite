// El guardado del estado de Pendientes, probado por lo que hace y no por cómo está escrito.
//
// Por qué existe: la tanda 64 sacó saveTaskState del index a src/modules/lista-pendientes/estado.js.
// Es el código que escribe las tareas del usuario en el almacén, así que un fallo aquí no se ve: se
// pierde trabajo. Las guardas de texto (tests/pendientes-modulos.cjs) atan los nombres de los dos
// lados; estas atan la conducta.

const test = require('node:test');
const assert = require('node:assert');

// Desde la tanda 66 el modulo no recibe el almacen cableado: lo pide al nucleo, que escribe en
// localStorage. Asi que la prueba le da uno falso y mira lo que acaba dentro. Cubre mas que antes:
// el camino entero, modulo -> src/core/almacen.js -> almacen, y no solo la funcion inyectada.
const guardado = new Map();
global.localStorage = {
  getItem: (k) => (guardado.has(k) ? guardado.get(k) : null),
  setItem: (k, v) => { guardado.set(k, String(v)); },
  removeItem: (k) => { guardado.delete(k); },
};

const estado = require('../src/modules/lista-pendientes/estado.js');


const TAREA = (id, titulo, marca) => {
  const t = new Array(16).fill('');
  t[0] = titulo; t[5] = '2026-12-01'; t[6] = id; t[9] = []; t[13] = marca === undefined ? 0 : marca;
  return t;
};

function banco(extra = {}) {
  guardado.clear();
  // Lo que los tests inspeccionan: lo que hay en el almacen, ya parseado.
  const almacen = new Proxy({}, {
    get: (_, k) => {
      if (!guardado.has(k)) return undefined;
      try { return JSON.parse(guardado.get(k)); } catch (e) { return guardado.get(k); }
    },
    has: (_, k) => guardado.has(k),
    ownKeys: () => [...guardado.keys()],
    getOwnPropertyDescriptor: () => ({enumerable: true, configurable: true}),
  });
  const tablero = {tareas: [TAREA('id1', 'Revisar')], completadas: [], version: 0};
  const sincro = {aplicando: false};
  const taskTimer = {tombstonesById: {}};
  const llamadas = {copia: 0, difundir: 0, compartido: 0};
  estado.configurar(Object.assign({
    tablero, sincro, taskTimer,
    taskId: (t, i) => t[6] || String(i),
    taskCreatedAt: () => 1764547200000,
    taskTombstones: () => taskTimer.tombstonesById,
    saveLocalPendingBackup: () => { llamadas.copia += 1; },
    publishTaskSync: () => { llamadas.difundir += 1; },
    queueSharedPendingSave: () => { llamadas.compartido += 1; },
    pendingSubtaskStamp: () => 0,
    taskDateInputValue: (v) => v,
    localDayKey: () => '2026-12-31',
    COMPLETED_STORAGE_KEY: 'comp', TASK_UPDATED_AT_INDEX: 13, TASK_SUBTASKS_INDEX: 9
  }, extra));
  return {almacen, tablero, sincro, taskTimer, llamadas};
}

test('guardar escribe las tareas, las completadas y la versión', () => {
  const b = banco();
  b.tablero.completadas = [{id: 'c1'}];
  estado.saveTaskState();
  assert.deepStrictEqual(b.almacen['lr-suite-standalone-tasks-v4'].length, 1, 'no guardó las tareas');
  assert.deepStrictEqual(b.almacen.comp, [{id: 'c1'}], 'no guardó las completadas');
  assert.ok(b.almacen['lr-suite-standalone-task-state-version-v1'], 'no guardó la versión');
  assert.deepStrictEqual(b.llamadas, {copia: 1, difundir: 1, compartido: 1}, 'no avisó a los demás');
});

test('las opciones apagan la copia, la difusión y el guardado compartido', () => {
  const b = banco();
  estado.saveTaskState({backup: false, broadcast: false, shared: false});
  assert.deepStrictEqual(b.llamadas, {copia: 0, difundir: 0, compartido: 0});
  assert.ok(b.almacen['lr-suite-standalone-tasks-v4'], 'pero las tareas sí se guardan igual');
});

test('solo se estampa la tarea que cambió', () => {
  const b = banco();
  estado.rememberTaskFieldSignatures();           // punto de partida
  b.tablero.tareas.push(TAREA('id2', 'Nueva'));
  estado.saveTaskState();
  const guardadas = b.almacen['lr-suite-standalone-tasks-v4'];
  assert.strictEqual(guardadas[0][13], 0, 'la que no cambió no debería recibir marca nueva');
  assert.ok(guardadas[1][13] > 0, 'la nueva sí tiene que quedar marcada');
});

test('mientras se aplica lo que llega de fuera no se estampa ni se sube la versión', () => {
  // Si se estampara, cada fusión marcaría como «editado aquí» todo lo que viene del otro lado y las
  // dos pestañas se pisarían en bucle.
  const b = banco();
  b.sincro.aplicando = true;
  b.tablero.tareas = [TAREA('id1', 'Cambiado a mano')];
  b.tablero.version = 0;
  estado.saveTaskState();
  assert.strictEqual(b.almacen['lr-suite-standalone-tasks-v4'][0][13], 0, 'estampó durante la fusión');
  assert.strictEqual(b.tablero.version, 0, 'subió la versión durante la fusión');
});

test('la versión no sube cuando se pide que no suba', () => {
  const b = banco();
  b.tablero.version = 5;
  estado.touchTaskStateVersion({version: false});
  assert.strictEqual(b.tablero.version, 5);
  estado.touchTaskStateVersion();
  assert.ok(b.tablero.version > 5, 'sin pedirlo, sí sube');
});

test('las lápidas se podan al tope, y las de completadas no entran en el tope', () => {
  const b = banco();
  const muchas = {};
  for (let i = 0; i < 1200; i += 1) muchas['t' + i] = {closedAt: 1000 + i};
  for (let i = 0; i < 5; i += 1) muchas['completed:c' + i] = {closedAt: 10 + i};
  muchas.sinFecha = {closedAt: 0};
  b.taskTimer.tombstonesById = muchas;
  const quedan = estado.pruneTaskTombstones();
  const normales = Object.keys(quedan).filter((k) => !k.startsWith('completed:'));
  const completadas = Object.keys(quedan).filter((k) => k.startsWith('completed:'));
  assert.strictEqual(normales.length, 1000, 'el tope de las normales es 1000');
  assert.strictEqual(completadas.length, 5, 'las de completadas van aparte, con tope propio');
  assert.ok(!Object.keys(quedan).includes('sinFecha'), 'una lápida sin fecha de cierre no vale');
  assert.ok(quedan.t1199, 'se quedan las más recientes');
  assert.ok(!quedan.t0, 'y se van las más viejas');
});

test('la clave de completadas por defecto es la de verdad', () => {
  // El resto de los valores por defecto se salvan por ser inertes; este no puede serlo, porque una
  // clave de almacen siempre apunta a algun sitio. Si apunta al sitio equivocado y alguien cablea
  // writeStoredJson sin pasar la clave, el historial se guarda donde nadie lo lee: no se ve el
  // fallo, se ve el historial vacio. Por eso se ata al valor que usa el modulo que lo lee.
  const leer = (archivo) => require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'src', 'modules', 'lista-pendientes', archivo), 'utf8');
  const suya = leer('estado.js').match(/let COMPLETED_STORAGE_KEY = "([^"]+)"/);
  const ajena = leer('completadas.js').match(/const COMPLETED_STORAGE_KEY = "([^"]+)"/);
  assert.ok(suya && ajena, 'No encuentro alguna de las dos claves');
  assert.strictEqual(suya[1], ajena[1],
    'El valor por defecto de estado.js no es la clave que lee completadas.js');
});

test('los valores por defecto son inertes', () => {
  // Esto es lo que protege a quien monte los módulos sin configurarlos —el día que esta Suite se
  // instale en casa de un cliente, quien lo haga no tiene por qué saberse el orden—. Con un tablero
  // vacío por defecto, lo único que evita dejar dos listas vacías encima de las tareas de verdad es
  // que la escritura por defecto no escriba. Si alguien le pone un valor por defecto que sí actúe,
  // esta prueba cae.
  const texto = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'src', 'modules', 'lista-pendientes', 'estado.js'), 'utf8');
  // El almacen ya no esta en esta lista: desde la tanda 66 no se cablea, se pide al nucleo. Su red
  // es otra y se comprueba aqui abajo, en la bandera «configurado».
  for (const dep of ['saveLocalPendingBackup', 'publishTaskSync', 'queueSharedPendingSave']) {
    assert.match(texto, new RegExp(`^  let ${dep} = \\(\\) => \\{\\};$`, 'm'),
      `el valor por defecto de ${dep} tiene que no hacer nada: es la red de quien no llame a configurar()`);
  }
  // El almacen se pide al nucleo CON RED: si el archivo no llego, el modulo se carga igual y los
  // respaldos son inertes. Sin el «|| {}» esto reventaria al cargar, como le pasa a anuncios.js.
  assert.match(texto, /const almacen = root\.LRAlmacen \|\|[\s\S]*?\|\| \{\};/,
    'el almacen tiene que pedirse al nucleo con red: sin el «|| {}» el modulo revienta al cargar');
  for (const pieza of ['writeStoredJson', 'writeStoredValue']) {
    assert.match(texto, new RegExp(`const ${pieza} = almacen\\.${pieza} \\|\\| \\(`),
      `${pieza} tiene que venir del almacen con un respaldo detras`);
  }

  // Y la red que sustituye a los valores por defecto del almacen: sin configurar no se escribe.
  // Sin esto, montar el modulo y llamar a saveTaskState() volcaria dos listas vacias encima de las
  // tareas de verdad. Es el dano que los defaults inertes evitaban hasta la tanda 65.
  assert.match(texto, /^  let configurado = false;$/m,
    'hace falta la bandera: el almacen ya no trae valores por defecto que frenen la escritura');
  assert.match(texto, /function saveTaskState\(options = \{\}\) \{[\s\S]*?if \(!configurado\) return;/,
    'saveTaskState tiene que salirse si nadie lo configuro');

  // Y que de verdad no escriba: módulo recién cargado, sin configurar, no toca el almacén.
  delete require.cache[require.resolve('../src/modules/lista-pendientes/estado.js')];
  const virgen = require('../src/modules/lista-pendientes/estado.js');
  let escrituras = 0;
  const antes = global.localStorage;
  global.localStorage = {setItem: () => { escrituras += 1; }, getItem: () => null, removeItem: () => {}};
  virgen.saveTaskState();
  virgen.persistTaskStateVersion();
  if (antes === undefined) delete global.localStorage; else global.localStorage = antes;
  assert.strictEqual(escrituras, 0, 'escribió sin que nadie lo configurara');
});
