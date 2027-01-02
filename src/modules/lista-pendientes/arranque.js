// El arranque de Pendientes.
//
// Salio del index en la tanda 68. Es lo ultimo que quedaba del estado alli, y no se habia movido
// antes porque no es estado: es el encendido. Lee lo guardado, recupera lo que haya que migrar,
// levanta el tiempo real y la BBDD compartida, escribe la primera presencia y deja dos relojes
// corriendo. Por eso tiene archivo propio y no entro en estado.js: un modulo del estado con
// setInterval dentro ya no es un modulo del estado.
//
// COMO CONSIGUE SUS PIEZAS, y por que no es como en la tanda 66. Necesita 27 nombres, y 23 son de
// otros seis modulos. Alli los modulos piden al CARGAR, y aqui eso seria un ciclo: lista.js
// depende de estado.js, que depende del almacen… Pero este modulo no necesita nada al cargar,
// solo al ARRANCAR, y para entonces todos los <script> ya pasaron. Asi que pide en el momento de
// la llamada. Son 23 cables que el index no tiene que repartir.
//
// Y NO LLEVA RED, tambien a proposito. En la 66 la red estaba bien: perder el guardado es malo,
// perder la pantalla entera es peor. Aqui es al reves. Si falta un modulo y el arranque sigue
// como si nada, el usuario ve el tablero VACIO y cree que perdio su trabajo; un fallo callado en
// el encendido es el peor de todos. Asi que comprueba lo que le falta y lanza un Error que lo
// nombra. No escribe en la pantalla: de eso ya sabe bootSuite() en el index, que recoge el error
// y lo pone en la portada con la version. tests/pendientes-arranque.cjs mide las dos cosas.
(function (root) {
  'use strict';

  // Los cuatro que SI vienen del index, porque es el index quien los declara. tablero, sincro y
  // editingState entran como valor y es seguro: son objetos que se mutan por dentro, nadie los
  // reemplaza. Si alguien reemplazara uno entero, este modulo leeria del viejo.
  let tablero = {tareas: [], completadas: [], version: 0};
  let sincro = {aplicando: false};
  let editingState = {};
  let renderPresenceFromSync = () => {};
  let configurado = false;

  function configurar(deps = {}) {
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.sincro !== undefined) sincro = deps.sincro;
    if (deps.editingState !== undefined) editingState = deps.editingState;
    if (deps.renderPresenceFromSync !== undefined) renderPresenceFromSync = deps.renderPresenceFromSync;
    configurado = true;
  }

  // Lo que se le pide a cada modulo al arrancar. Esta lista es el contrato: si una de estas
  // piezas cambia de archivo, arrancar() lo dice por su nombre en vez de fallar por dentro.
  const PIEZAS = {
    LRAlmacen: ['readStoredJson'],
    LRAcceso: ['getSuiteAccessSession'],
    LRPendientesEstado: ['TASKS_STORAGE_KEY', 'TASK_STATE_VERSION_STORAGE_KEY', 'ensureTaskIds',
      'ensureTaskStartDates', 'rememberTaskFieldSignatures', 'retirarClavesAntiguas', 'saveTaskState'],
    LRPendientesCronometro: ['TIMER_STORAGE_KEY', 'applyTaskTimerSnapshot', 'ensureTaskTimerInterval',
      'hasActiveTaskTimers', 'saveTimerState'],
    LRPendientesCompletadas: ['COMPLETED_STORAGE_KEY', 'migrateCompletedFromTasks',
      'recoverLegacyCompletedTasks'],
    LRPendientesLista: ['recoverLocalPendingBackups', 'setupPendingConnectivityMonitor',
      'writePendingPresence'],
    LRPendientesSincronizacion: ['initSharedPendingDb', 'initSharedPendingLive', 'initTaskRealtimeSync'],
  };

  // Que falta, por su nombre. Un modulo entero ausente sale como «LRPendientesLista (entero)»; una
  // pieza suelta, como «LRPendientesLista.writePendingPresence».
  function piezasQueFaltan() {
    const faltan = [];
    for (const [global, nombres] of Object.entries(PIEZAS)) {
      const modulo = root[global];
      if (!modulo) { faltan.push(global + ' (entero)'); continue; }
      for (const nombre of nombres) {
        if (modulo[nombre] === undefined) faltan.push(global + '.' + nombre);
      }
    }
    return faltan;
  }

  // Los dos setInterval de abajo van por root y no por window, que es como estaban en el index. El
  // modulo ya recibe root —window en el navegador, globalThis en Node—, asi que asumir window de
  // mas era justo lo que impide copiar un archivo: en el index funcionaba porque alli window existe
  // siempre. Es el unico cambio al cuerpo que venia del index; lo demas es palabra por palabra.
  function arrancar() {
    // Sin configurar, tablero es una lista vacia y saveTaskState la volcaria encima de las tareas
    // de verdad. Es el mismo dano que la 66 encontro en estado.js; alli lo para un return callado,
    // aqui no: en el encendido callarse es lo peor que se puede hacer.
    // El nombre va sin el «.configurar()» pegado a proposito: la guarda de globales sueltas de
    // tests/pantallas-en-modulos.cjs no sabe distinguir una llamada de un nombre dentro de un texto,
    // y lo tomaba por una llamada a ciegas. Prefiere equivocarse por exceso, que es lo correcto en
    // una guarda, y el mensaje se lee igual de bien en la portada.
    if (!configurado) throw new Error('Pendientes: nadie configuro LRPendientesArranque, falta su configurar');
    const faltan = piezasQueFaltan();
    if (faltan.length) {
      throw new Error('a Pendientes le faltan piezas de sus modulos: ' + faltan.join(', '));
    }

    // Ya se comprobo que estan las 23: aqui se recogen con el mismo nombre que tenian en el index,
    // para que el cuerpo de abajo sea palabra por palabra el que llevaba funcionando.
    const {readStoredJson} = root.LRAlmacen;
    const {getSuiteAccessSession} = root.LRAcceso;
    const {TASKS_STORAGE_KEY, TASK_STATE_VERSION_STORAGE_KEY, ensureTaskIds, ensureTaskStartDates,
      rememberTaskFieldSignatures, retirarClavesAntiguas, saveTaskState} = root.LRPendientesEstado;
    const {TIMER_STORAGE_KEY, applyTaskTimerSnapshot, ensureTaskTimerInterval, hasActiveTaskTimers,
      saveTimerState} = root.LRPendientesCronometro;
    const {COMPLETED_STORAGE_KEY, migrateCompletedFromTasks,
      recoverLegacyCompletedTasks} = root.LRPendientesCompletadas;
    const {recoverLocalPendingBackups, setupPendingConnectivityMonitor,
      writePendingPresence} = root.LRPendientesLista;
    const {initSharedPendingDb, initSharedPendingLive,
      initTaskRealtimeSync} = root.LRPendientesSincronizacion;

    const savedTasks = readStoredJson(TASKS_STORAGE_KEY, null);
    const savedCompleted = readStoredJson(COMPLETED_STORAGE_KEY, null);
    const savedTimer = readStoredJson(TIMER_STORAGE_KEY, null);
    tablero.version =
      Number(readStoredJson(TASK_STATE_VERSION_STORAGE_KEY, 0) || 0) || 0;

    if (Array.isArray(savedTasks)) tablero.tareas = savedTasks;
    if (Array.isArray(savedCompleted)) tablero.completadas = savedCompleted;
    recoverLegacyCompletedTasks();
    if (savedTimer && typeof savedTimer === "object") {
      applyTaskTimerSnapshot(savedTimer);
    }

    ensureTaskIds();
    const normalizedStartDates = ensureTaskStartDates();
    if (normalizedStartDates) tablero.version = Date.now();
    recoverLocalPendingBackups();
    migrateCompletedFromTasks();
    // Lo cargado de este navegador es el punto de partida: no cuenta como edicion nueva.
    rememberTaskFieldSignatures();
    initTaskRealtimeSync();
    initSharedPendingLive();
    // Tampoco se espera: el catch evita que el fallo se pierda en la consola.
    initSharedPendingDb().catch((error) => {
      console.warn("No se pudo iniciar la BBDD compartida de pendientes:", error);
      sincro.estado = "error";
      sincro.error = sincro.error || (error?.message || String(error));
    });
    saveTaskState({ broadcast: false, shared: false, version: normalizedStartDates, reason: "inicio" });
    saveTimerState({ broadcast: false, shared: false, version: false });
    retirarClavesAntiguas();
    if (hasActiveTaskTimers()) ensureTaskTimerInterval();
    writePendingPresence(null, { latido: true });
    // Cada 10 s era un envío por pestaña y por persona, también con la pestaña en segundo
    // plano, donde nadie mira. A 30 s, con los 75 s de tolerancia del lector, siguen
    // apareciendo como conectados sin un hueco visible.
    root.setInterval(() => {
      if (document.visibilityState === "hidden" || !getSuiteAccessSession()) return;
      writePendingPresence(
        editingState.taskId
          ? {
              id: editingState.taskId,
              title: editingState.taskTitle,
              action: editingState.taskAction
            }
          : null,
        { latido: true }
      );
    }, 30000);
    root.setInterval(renderPresenceFromSync, 5000);
    setupPendingConnectivityMonitor();
  }

  const api = {configurar, arrancar, piezasQueFaltan, PIEZAS};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesArranque = api;
})(typeof window === 'undefined' ? globalThis : window);
