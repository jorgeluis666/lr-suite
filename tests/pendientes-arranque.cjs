// El arranque de Pendientes, probado por lo que hace.
//
// Por qué existe: la tanda 68 sacó loadTaskState del index a arranque.js, y con ella la decisión de
// que este módulo PIDE sus piezas a otros seis en vez de recibirlas cableadas. Esa decisión solo es
// segura si el módulo sabe decir qué le falta en vez de fallar por dentro, que es lo que se mide
// aquí. Las guardas de texto (tests/pantallas-en-modulos.cjs) atan los deberes; estas, la conducta.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const RUTA = path.join(raiz, 'src', 'modules', 'lista-pendientes', 'arranque.js');
const index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');

const guardado = new Map();
global.localStorage = {
  getItem: (k) => (guardado.has(k) ? guardado.get(k) : null),
  setItem: (k, v) => { guardado.set(k, String(v)); },
  removeItem: (k) => { guardado.delete(k); },
};

const fresco = () => { delete require.cache[require.resolve(RUTA)]; return require(RUTA); };

// Los seis módulos y el núcleo, de mentira pero con todos los nombres que el contrato pide.
function montarModulos(quitar = null) {
  const hechos = {llamadas: [], relojes: []};
  // Relojes falsos: los de verdad dejarian a Node sin terminar nunca, y ademas asi se puede medir
  // que el arranque deja los dos puestos, que es parte de lo que hace un encendido.
  globalThis.setInterval = (fn, ms) => { hechos.relojes.push(ms); return hechos.relojes.length; };
  const fn = (nombre, valor) => (...args) => { hechos.llamadas.push(nombre); return typeof valor === 'function' ? valor(...args) : valor; };
  const arranque = fresco();
  for (const [global, nombres] of Object.entries(arranque.PIEZAS)) {
    globalThis[global] = {};
    for (const n of nombres) {
      if (n.endsWith('_STORAGE_KEY')) globalThis[global][n] = 'clave-' + n;
      else if (n === 'ensureTaskStartDates') globalThis[global][n] = fn(n, false);
      else if (n === 'hasActiveTaskTimers') globalThis[global][n] = fn(n, false);
      else if (n === 'readStoredJson') globalThis[global][n] = fn(n, (clave, respaldo) => {
        const v = guardado.get(clave);
        return v === undefined ? respaldo : JSON.parse(v);
      });
      else if (n === 'initSharedPendingDb') globalThis[global][n] = fn(n, () => Promise.resolve());
      else if (n === 'getSuiteAccessSession') globalThis[global][n] = fn(n, '');
      else globalThis[global][n] = fn(n, undefined);
    }
  }
  if (quitar) {
    const [g, pieza] = quitar.split('.');
    if (pieza) delete globalThis[g][pieza]; else delete globalThis[g];
  }
  return {arranque, hechos};
}

const tablero = () => ({tareas: [], completadas: [], version: 0});

test('sin configurar, arrancar lanza y no escribe nada', () => {
  // Sin configurar, el tablero por defecto está vacío y saveTaskState lo volcaría encima de las
  // tareas de verdad. Es el daño que la tanda 66 encontró en estado.js; aquí, además, callárselo
  // dejaría al usuario mirando un tablero vacío creyendo que perdió su trabajo.
  const {arranque} = montarModulos();
  guardado.clear();
  guardado.set('clave-TASKS_STORAGE_KEY', JSON.stringify([['Tarea de verdad']]));
  assert.throws(() => arranque.arrancar(), /nadie configuro/,
    'un módulo sin configurar arrancó igual');
  assert.strictEqual(guardado.get('clave-TASKS_STORAGE_KEY'), JSON.stringify([['Tarea de verdad']]),
    'el arranque sin configurar tocó el almacén');
});

test('si falta un módulo entero, lo dice por su nombre', () => {
  const {arranque} = montarModulos('LRPendientesCronometro');
  arranque.configurar({tablero: tablero(), sincro: {aplicando: false}, editingState: {},
    renderPresenceFromSync: () => {}});
  assert.deepEqual(arranque.piezasQueFaltan(), ['LRPendientesCronometro (entero)']);
  assert.throws(() => arranque.arrancar(), /LRPendientesCronometro \(entero\)/,
    'no nombró el módulo que falta: el fallo saldría como un TypeError cualquiera');
});

test('si falta una pieza suelta, la dice con su módulo y su nombre', () => {
  const {arranque} = montarModulos('LRPendientesLista.writePendingPresence');
  arranque.configurar({tablero: tablero(), sincro: {aplicando: false}, editingState: {},
    renderPresenceFromSync: () => {}});
  assert.deepEqual(arranque.piezasQueFaltan(), ['LRPendientesLista.writePendingPresence']);
  assert.throws(() => arranque.arrancar(), /LRPendientesLista\.writePendingPresence/);
});

test('con todo en su sitio, arranca y devuelve las tareas guardadas al tablero', () => {
  const {arranque, hechos} = montarModulos();
  const t = tablero();
  arranque.configurar({tablero: t, sincro: {aplicando: false}, editingState: {},
    renderPresenceFromSync: () => {}});
  guardado.clear();
  guardado.set('clave-TASKS_STORAGE_KEY', JSON.stringify([['Revisar'], ['Llamar']]));
  guardado.set('clave-COMPLETED_STORAGE_KEY', JSON.stringify([{id: 'c1'}]));
  assert.deepEqual(arranque.piezasQueFaltan(), [], 'el montaje de la prueba está incompleto');
  arranque.arrancar();
  assert.deepEqual(t.tareas.map((x) => x[0]), ['Revisar', 'Llamar'],
    'las tareas guardadas no volvieron al tablero: el usuario vería el tablero vacío');
  assert.deepEqual(t.completadas, [{id: 'c1'}], 'el historial de completadas no volvió');
  // Y que el encendido haga de encendido: levanta el tiempo real y deja el primer latido puesto.
  for (const paso of ['initTaskRealtimeSync', 'initSharedPendingLive', 'initSharedPendingDb',
    'writePendingPresence', 'setupPendingConnectivityMonitor', 'retirarClavesAntiguas']) {
    assert.ok(hechos.llamadas.includes(paso), `el arranque no llamó a ${paso}`);
  }
  // Los dos relojes del encendido: el latido de presencia y el repintado de quién está conectado.
  assert.deepEqual(hechos.relojes.slice().sort((x, y) => x - y), [5000, 30000],
    'el arranque no dejó puestos los dos relojes: nadie vería a los demás conectados');
});

test('el contrato PIEZAS dice la verdad: cada pieza existe en el módulo que la declara', () => {
  // Lo que más fácil se pudre: el contrato nombra una pieza que cambió de archivo. Aquí se compara
  // con los archivos de verdad, no con el montaje de la prueba.
  const arranque = fresco();
  const DONDE = {
    LRAlmacen: 'src/core/almacen.js',
    LRAcceso: 'src/modules/acceso/sesion.js',
    LRPendientesEstado: 'src/modules/lista-pendientes/estado.js',
    LRPendientesCronometro: 'src/modules/lista-pendientes/cronometro.js',
    LRPendientesCompletadas: 'src/modules/lista-pendientes/completadas.js',
    LRPendientesLista: 'src/modules/lista-pendientes/lista.js',
    LRPendientesSincronizacion: 'src/modules/lista-pendientes/sincronizacion.js',
  };
  for (const [global, nombres] of Object.entries(arranque.PIEZAS)) {
    const ruta = DONDE[global];
    assert.ok(ruta, `PIEZAS nombra ${global} y esta prueba no sabe en qué archivo vive`);
    const texto = fs.readFileSync(path.join(raiz, ruta), 'utf8');
    const api = texto.match(/const api = \{[\s\S]*?\};/);
    assert.ok(api, `no encuentro el api de ${ruta}`);
    for (const n of nombres) {
      assert.ok(new RegExp(`(?:^|[ {,\\n])${n}[,}\\n]`).test(api[0]),
        `arranque.js pide ${global}.${n}, pero ${ruta} ya no lo exporta: fallaría al arrancar`);
    }
  }
});

test('el index carga el arranque, le pasa los cuatro suyos y lo llama', () => {
  assert.match(index, /<script src="\.\/src\/modules\/lista-pendientes\/arranque\.js\?v=\d+"><\/script>/,
    'el index no carga arranque.js: window.LRPendientesArranque sería undefined');
  const cfg = index.match(/window\.LRPendientesArranque\?\.configurar\?\.\(\{[\s\S]*?\}\);/);
  assert.ok(cfg, 'el index no configura el arranque');
  for (const dep of ['tablero', 'sincro', 'editingState', 'renderPresenceFromSync']) {
    assert.ok(cfg[0].includes(dep), `el index no le pasa ${dep}`);
  }
  // Sin «?.» a propósito: si el archivo no llegó, tiene que reventar y verse en la portada.
  assert.match(index, /window\.LRPendientesArranque\.arrancar\(\);/,
    'el index no arranca Pendientes, o lo hace con «?.» y un fallo de instalación no se vería');
  // Y que el aviso nombre el archivo. Se probó sirviendo una copia sin él: el error de JavaScript a
  // secas deja al usuario con «Cannot read properties of undefined», que no dice dónde mirar.
  assert.match(index,
    /if \(!window\.LRPendientesArranque\) \{\s*\n\s*throw new Error\("falta el archivo src\/modules\/lista-pendientes\/arranque\.js"\);/,
    'el index no avisa con el nombre del archivo: quien instale la Suite no sabría cuál falta');
  // El orden que importa es el de EJECUCIÓN, no el del texto. arrancar() se escribe dentro de
  // bootSuite(), que se declara arriba del todo, así que por posición parece anterior al configurar;
  // quien la dispara de verdad es arrancarSuite(), al final. Medir el texto aquí daba un rojo con
  // todo bien puesto — el mismo error que tenía la guarda del almacén antes de esta tanda.
  const disparo = index.indexOf('arrancarSuite();');
  assert.notEqual(disparo, -1, 'nadie dispara el arranque de la Suite');
  assert.ok(index.indexOf('window.LRPendientesArranque?.configurar') < disparo,
    'el index dispara la Suite antes de configurar el arranque: lanzaría por no estar configurado');
});
