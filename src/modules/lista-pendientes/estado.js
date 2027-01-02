(function (root) {
  'use strict';

  // Guardar el estado de Pendientes: qué se escribe en el almacén cuando algo cambia, y las marcas
  // de edición con que cada pestaña distingue lo suyo de lo que le llega por sincronización.
  // Quince piezas y 104 líneas de la tanda 64.
  //
  // ── Lo que NO está aquí, y por qué ─────────────────────────────────────────────────────────
  //
  // El encendido (loadTaskState) y la fusión (applyTaskSyncPayload) se quedaron en el index a
  // propósito. No son «guardar»: loadTaskState llama a media Suite —arranca la sincronización en
  // vivo, la presencia, las copias de seguridad, la recuperación de historiales antiguos— y sacarla
  // costaba 44 cables en vez de 17. Con ella fuera, este grupo es el guardado y nada más.
  //
  // Las dos se quedan llamando a piezas de aquí (ensureTaskIds, ensureTaskStartDates,
  // rememberTaskFieldSignatures, saveTaskState, persistTaskStateVersion, pruneTaskTombstones y
  // TASKS_STORAGE_KEY), así que todas salen en la API.
  //
  // El almacén genérico —readStoredJson, writeStoredJson, writeStoredValue— tampoco está, y no por
  // tamaño: lo usan siete módulos de áreas que no son Pendientes (acceso, cotizaciones, agenda).
  // No es del estado de Pendientes; es de la Suite, y merece su sitio en el núcleo, no aquí.
  //
  // ── Lo que hay que saber antes de copiarlo ─────────────────────────────────────────────────
  //
  // tablero, sincro y taskTimer entran como VALOR, no como función, y aquí es seguro porque los
  // tres son const que nadie reasigna nunca: solo se mutan por dentro (tablero.tareas = …,
  // taskTimer.tombstonesById = …), y esas mutaciones las ve todo el mundo porque el objeto es el
  // mismo. Si algún día alguien reemplazara uno entero, este módulo se quedaría escribiendo en el
  // viejo y las tareas dejarían de guardarse sin dar un solo error.
  //
  // lastTaskStamp y taskFieldSignatures sí se reasignan, pero solo desde aquí dentro, así que se
  // vinieron con el grupo. Son la memoria de qué tenía cada tarea la última vez que se miró: si se
  // quedaran fuera, cada pestaña creería que no ha cambiado nada y no estamparía ninguna edición.

  let tablero = {tareas: [], completadas: [], version: 0};
  let sincro = {aplicando: false};
  let taskTimer = {tombstonesById: {}};
  let taskId = (task, index) => String(index);
  let taskCreatedAt = () => 0;
  let taskTombstones = () => ({});
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  const writeStoredValue = almacen.writeStoredValue || (() => false);
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  let saveLocalPendingBackup = () => {};
  let publishTaskSync = () => {};
  let queueSharedPendingSave = () => {};
  let pendingSubtaskStamp = () => 0;
  let taskDateInputValue = () => "";
  let localDayKey = () => "";
  // La clave de verdad, la misma que usa completadas.js. No vale aqui un nombre inventado: si
  // alguien cablea writeStoredJson y se olvida de esta clave, el historial de completadas se
  // escribiria en un sitio que nadie lee y se perderia de vista sin dar un solo error.
  // tests/estado-guardado.cjs ata este valor al de completadas.js.
  let COMPLETED_STORAGE_KEY = "lr-suite-standalone-completed-v4";
  let TASK_UPDATED_AT_INDEX = 13;
  let TASK_SUBTASKS_INDEX = 9;
  // La tanda 67: lo que las tres piezas recien llegadas necesitan y el modulo no tenia. Los
  // respaldos no mienten, como enseno la 66: el que fusiona listas devuelve la lista que ya
  // habia —nunca una vacia, que borraria el tablero—, el que identifica completadas devuelve el
  // propio registro, de modo que el Set no casa con nada y retirarClavesAntiguas no retira nada,
  // y la lista de claves viejas llega vacia: sin configurar no hay ninguna que recorrer.
  let pendingSyncSourceId = null;
  let mergeTaskTombstones = () => {};
  let mergePendingTaskLists = (actuales) => actuales;
  let mergeCompletedTaskHistory = (actuales) => actuales;
  let mergeTaskTimerSnapshot = () => {};
  let hasActiveTaskTimers = () => false;
  let ensureTaskTimerInterval = () => {};
  let stopTaskTimerIntervalIfIdle = () => {};
  let renderTasksIfActive = () => {};
  let retirarCopiaDeSincronizacion = () => {};
  let completedTaskIdentity = (registro) => registro;
  let LEGACY_COMPLETED_STORAGE_KEYS = [];
  // La misma clave que usa cronometro.js, por lo mismo que COMPLETED_STORAGE_KEY aqui arriba.
  let TIMER_STORAGE_KEY = "lr-suite-standalone-task-timer-v4";

  // Los valores de arriba son para que las funciones no revienten antes de configurar(), no para
  // trabajar con ellos, y por eso TIENEN QUE SER INERTES: writeStoredJson y writeStoredValue no
  // escriben, y saveLocalPendingBackup, publishTaskSync y queueSharedPendingSave no avisan a nadie.
  // Ahí está la red, y no en una bandera: si alguien montara este módulo sin configurarlo, con un
  // tablero vacío por defecto, lo que lo salva de dejar dos listas vacías encima de las tareas de
  // verdad es que la escritura por defecto no hace nada. Probé a añadir un «if (!configurado)
  // return» y no detenía ningún daño que los defaults no detuvieran ya: era adorno.
  // tests/estado-guardado.cjs vigila que sigan siendo inertes.

  // Hasta la tanda 65, quien montara este modulo sin configurarlo no rompia nada: writeStoredJson
  // valia () => {} por defecto y no escribia. La 66 le dio el almacen de verdad desde que carga, y
  // con el la capacidad de hacer dano: saveTaskState() vuelca tablero.tareas, que por defecto es
  // una lista vacia, ENCIMA de las tareas de verdad. Esta bandera es lo que lo impide ahora.
  //
  // En la tanda 64 se probo una bandera igual y se retiro, porque una mordida demostro que no
  // detenia ningun dano: la red eran los valores por defecto inertes. Al quitarlos hay que
  // devolverla. tests/estado-guardado.cjs mide que un modulo sin configurar no escriba.
  let configurado = false;

  function configurar(deps = {}) {
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.sincro !== undefined) sincro = deps.sincro;
    if (deps.taskTimer !== undefined) taskTimer = deps.taskTimer;
    if (deps.taskId !== undefined) taskId = deps.taskId;
    if (deps.taskCreatedAt !== undefined) taskCreatedAt = deps.taskCreatedAt;
    if (deps.taskTombstones !== undefined) taskTombstones = deps.taskTombstones;
    if (deps.saveLocalPendingBackup !== undefined) saveLocalPendingBackup = deps.saveLocalPendingBackup;
    if (deps.publishTaskSync !== undefined) publishTaskSync = deps.publishTaskSync;
    if (deps.queueSharedPendingSave !== undefined) queueSharedPendingSave = deps.queueSharedPendingSave;
    if (deps.pendingSubtaskStamp !== undefined) pendingSubtaskStamp = deps.pendingSubtaskStamp;
    if (deps.taskDateInputValue !== undefined) taskDateInputValue = deps.taskDateInputValue;
    if (deps.localDayKey !== undefined) localDayKey = deps.localDayKey;
    if (deps.COMPLETED_STORAGE_KEY !== undefined) COMPLETED_STORAGE_KEY = deps.COMPLETED_STORAGE_KEY;
    if (deps.TASK_UPDATED_AT_INDEX !== undefined) TASK_UPDATED_AT_INDEX = deps.TASK_UPDATED_AT_INDEX;
    if (deps.TASK_SUBTASKS_INDEX !== undefined) TASK_SUBTASKS_INDEX = deps.TASK_SUBTASKS_INDEX;
    if (deps.pendingSyncSourceId !== undefined) pendingSyncSourceId = deps.pendingSyncSourceId;
    if (deps.mergeTaskTombstones !== undefined) mergeTaskTombstones = deps.mergeTaskTombstones;
    if (deps.mergePendingTaskLists !== undefined) mergePendingTaskLists = deps.mergePendingTaskLists;
    if (deps.mergeCompletedTaskHistory !== undefined) mergeCompletedTaskHistory = deps.mergeCompletedTaskHistory;
    if (deps.mergeTaskTimerSnapshot !== undefined) mergeTaskTimerSnapshot = deps.mergeTaskTimerSnapshot;
    if (deps.hasActiveTaskTimers !== undefined) hasActiveTaskTimers = deps.hasActiveTaskTimers;
    if (deps.ensureTaskTimerInterval !== undefined) ensureTaskTimerInterval = deps.ensureTaskTimerInterval;
    if (deps.stopTaskTimerIntervalIfIdle !== undefined) stopTaskTimerIntervalIfIdle = deps.stopTaskTimerIntervalIfIdle;
    if (deps.renderTasksIfActive !== undefined) renderTasksIfActive = deps.renderTasksIfActive;
    if (deps.retirarCopiaDeSincronizacion !== undefined) retirarCopiaDeSincronizacion = deps.retirarCopiaDeSincronizacion;
    if (deps.completedTaskIdentity !== undefined) completedTaskIdentity = deps.completedTaskIdentity;
    if (deps.LEGACY_COMPLETED_STORAGE_KEYS !== undefined) LEGACY_COMPLETED_STORAGE_KEYS = deps.LEGACY_COMPLETED_STORAGE_KEYS;
    if (deps.TIMER_STORAGE_KEY !== undefined) TIMER_STORAGE_KEY = deps.TIMER_STORAGE_KEY;
    configurado = true;
  }

  const TASKS_STORAGE_KEY = "lr-suite-standalone-tasks-v4";
  const TASK_STATE_VERSION_STORAGE_KEY = "lr-suite-standalone-task-state-version-v1";

  // ── Marca de edicion por pendiente ──────────────────────────────────────
  // Antes la fusion decidia con la version global del tablero (Date.now() del ultimo cambio de cada
  // navegador): si Diego habia tocado cualquier cosa despues, o su reloj iba adelantado, el cambio de
  // Jorge en OTRO pendiente se descartaba y el siguiente guardado de Diego lo borraba de la BBDD.
  // Ahora cada pendiente lleva su propia marca y gana la version editada mas tarde de ese pendiente.
  // Este comentario se quedo en el index en la tanda 64, sin el codigo que explica; vuelve con el.
  // La marca es un reloj logico: nunca menor que la ultima marca vista, asi un reloj atrasado no
  // hace perder ediciones hechas despues de ver las del otro.
  let taskFieldSignatures = new Map();
  let lastTaskStamp = 0;

  function nextTaskStamp(previousStamp = 0) {
    lastTaskStamp = Math.max(Date.now(), lastTaskStamp + 1, Number(previousStamp || 0) + 1);
    return lastTaskStamp;
  }

  function taskEditStamp(task) {
    const stamp = Number(task?.[TASK_UPDATED_AT_INDEX]);
    return Number.isFinite(stamp) ? stamp : 0;
  }

  // Campos propios del pendiente: se excluyen las subtareas (tienen su propia marca) y la marca.
  function taskFieldSignature(task) {
    const copy = task.slice();
    copy[TASK_SUBTASKS_INDEX] = null;
    copy[TASK_UPDATED_AT_INDEX] = null;
    return JSON.stringify(copy);
  }

  // Toma la lista actual como punto de partida: lo que cambie desde aqui es edicion local.
  function rememberTaskFieldSignatures() {
    taskFieldSignatures = new Map();
    tablero.tareas.forEach((task, index) => {
      if (!Array.isArray(task)) return;
      taskFieldSignatures.set(taskId(task, index), taskFieldSignature(task));
      lastTaskStamp = Math.max(lastTaskStamp, taskEditStamp(task));
      const subtasks = Array.isArray(task[TASK_SUBTASKS_INDEX]) ? task[TASK_SUBTASKS_INDEX] : [];
      subtasks.forEach((subtask) => {
        lastTaskStamp = Math.max(lastTaskStamp, pendingSubtaskStamp(subtask));
      });
    });
  }

  function stampLocallyEditedTasks() {
    tablero.tareas.forEach((task, index) => {
      if (!Array.isArray(task)) return;
      const id = taskId(task, index);
      if (taskFieldSignatures.get(id) !== taskFieldSignature(task)) {
        task[TASK_UPDATED_AT_INDEX] = nextTaskStamp();
      }
    });
    rememberTaskFieldSignatures();
  }

  function ensureTaskIds() {
    tablero.tareas = tablero.tareas.map((task, index) => {
      taskId(task, index);
      taskCreatedAt(task);
      return task;
    });
  }

  function ensureTaskStartDates() {
    let changed = false;
    tablero.tareas = tablero.tareas.map((task) => {
      if (!Array.isArray(task)) return task;
      if (!taskDateInputValue(task[5])) {
        task[5] = localDayKey(taskCreatedAt(task)) || localDayKey();
        changed = true;
      }
      return task;
    });
    return changed;
  }

  function persistTaskStateVersion() {
    if (!configurado) return;
    if (!tablero.version) return;
    writeStoredValue(TASK_STATE_VERSION_STORAGE_KEY, String(tablero.version));
  }

  function touchTaskStateVersion(options = {}) {
    if (options.version === false || sincro.aplicando) {
      persistTaskStateVersion();
      return;
    }
    tablero.version = Date.now();
    persistTaskStateVersion();
  }

  function pruneTaskTombstones() {
    const tombstones = taskTombstones();
    const entries = Object.entries(tombstones)
      .filter(([id, tombstone]) => id && tombstone && Number(tombstone.closedAt || 0) > 0)
      .sort((left, right) => Number(right[1].closedAt || 0) - Number(left[1].closedAt || 0));
    const retained = {};
    // Las de completadas regresadas van aparte y no entran en el tope: son pocas, y si una se
    // pierde el registro resucita en el historial en la siguiente fusión.
    entries
      .filter(([id]) => id.startsWith("completed:"))
      .forEach(([id, tombstone]) => {
        retained[id] = tombstone;
      });
    entries
      .filter(([id]) => !id.startsWith("completed:"))
      .slice(0, 1000)
      .forEach(([id, tombstone]) => {
        retained[id] = tombstone;
      });
    taskTimer.tombstonesById = retained;
    return retained;
  }

  function saveTaskState(options = {}) {
    // Ver la nota de «configurado» arriba: sin configurar, esto volcaria listas vacias.
    if (!configurado) return;
    // Cada pendiente que cambio en este navegador desde la ultima fusion recibe su marca de edicion.
    if (!sincro.aplicando) stampLocallyEditedTasks();
    pruneTaskTombstones();
    touchTaskStateVersion(options);
    writeStoredJson(TASKS_STORAGE_KEY, tablero.tareas);
    writeStoredJson(COMPLETED_STORAGE_KEY, tablero.completadas);
    if (options.backup !== false) saveLocalPendingBackup(options.reason || "cambio");
    if (options.broadcast !== false) publishTaskSync();
    if (options.shared !== false) queueSharedPendingSave();
  }

  // ── Lo que entra de fuera, y la limpieza de claves viejas ──────────────
  // Las tres llegaron del index en la tanda 67. applyTaskSyncPayload es la puerta de entrada de
  // todo lo que llega de otra pestana o de la BBDD; refreshTaskStateFromStorage es esa misma
  // puerta leyendo del almacenamiento, y por eso viajan juntas: la segunda no sabe hacer nada
  // sin la primera. loadTaskState se quedo en el index a proposito: no es estado, es el
  // encendido de Pendientes —arranca el tiempo real, la presencia y dos setInterval—, y su
  // sitio es un modulo de arranque, no este. Ver MODULARIDAD.md.
  function applyTaskSyncPayload(payload) {
    if (!payload || payload.sourceId === pendingSyncSourceId) return;
    if (!Array.isArray(payload.tasks) || !Array.isArray(payload.completedTasks)) return;
    const incomingVersion = Number(payload.stateVersion ?? payload.updatedAt ?? 0);
    mergeTaskTombstones(payload.tombstonesById, payload.taskTimer?.tombstonesById);
    const isNewer = !tablero.version || incomingVersion >= tablero.version;
    tablero.version = Math.max(tablero.version, incomingVersion || 0);
    persistTaskStateVersion();
    tablero.tareas = mergePendingTaskLists(tablero.tareas, payload.tasks);
    rememberTaskFieldSignatures();
    tablero.completadas = mergeCompletedTaskHistory(tablero.completadas, payload.completedTasks);
    if (isNewer && payload.taskTimer && typeof payload.taskTimer === "object") {
      mergeTaskTimerSnapshot(payload.taskTimer, {
        actorName: payload.actorName,
        updatedAt: incomingVersion
      });
    }
    ensureTaskIds();
    const normalizedStartDates = ensureTaskStartDates();
    if (normalizedStartDates) {
      tablero.version = Date.now();
      saveTaskState();
      return;
    }
    if (hasActiveTaskTimers()) ensureTaskTimerInterval();
    else stopTaskTimerIntervalIfIdle();
    renderTasksIfActive();
  }

  function refreshTaskStateFromStorage() {
    applyTaskSyncPayload({
      completedTasks: readStoredJson(COMPLETED_STORAGE_KEY, tablero.completadas),
      sourceId: "storage",
      taskTimer: readStoredJson(TIMER_STORAGE_KEY, taskTimer),
      tasks: readStoredJson(TASKS_STORAGE_KEY, tablero.tareas),
      updatedAt: Date.now()
    });
  }

  function retirarClavesAntiguas() {
    // Esto BORRA claves. Sin configurar, LEGACY_COMPLETED_STORAGE_KEYS llega vacia y no
    // recorreria ninguna, pero un cableado a medias si podria darle claves y no el resto:
    // la bandera lo corta antes, igual que en saveTaskState.
    if (!configurado) return;
    retirarCopiaDeSincronizacion();
    const guardado = readStoredJson(COMPLETED_STORAGE_KEY, null);
    if (!Array.isArray(guardado)) return;
    const enHistorial = new Set(guardado.filter((r) => r && typeof r === "object").map(completedTaskIdentity));
    LEGACY_COMPLETED_STORAGE_KEYS.forEach((key) => {
      const viejos = readStoredJson(key, null);
      if (viejos === null) return;
      const lista = Array.isArray(viejos) ? viejos.filter((r) => r && typeof r === "object") : [];
      if (lista.some((r) => !enHistorial.has(completedTaskIdentity(r)))) return;
      try {
        localStorage.removeItem(key);
      } catch {
        // Sin acceso al almacenamiento, la clave se queda; se vuelve a intentar al cargar.
      }
    });
  }
  const api = {configurar, TASKS_STORAGE_KEY, TASK_STATE_VERSION_STORAGE_KEY, nextTaskStamp,
    taskEditStamp, taskFieldSignature, rememberTaskFieldSignatures, stampLocallyEditedTasks,
    ensureTaskIds, ensureTaskStartDates, persistTaskStateVersion, touchTaskStateVersion,
    pruneTaskTombstones, saveTaskState, applyTaskSyncPayload, refreshTaskStateFromStorage,
    retirarClavesAntiguas};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesEstado = api;
})(typeof window === 'undefined' ? globalThis : window);
