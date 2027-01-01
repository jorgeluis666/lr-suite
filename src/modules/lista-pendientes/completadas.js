(function (root) {
  'use strict';

  // El histórico de completadas: lo que pasa cuando una tarea se cierra, cómo se recupera, el
  // archivo que se guarda aparte del tablero y la tabla que la persona se descarga.
  //
  // Salió entero, con sus tres objetos de estado y sus tres constantes de almacenamiento, porque
  // NADIE de fuera los usa: cierreTarea, closingTaskIds, restoringTaskKeys, COMPLETED_STORAGE_KEY,
  // LEGACY_COMPLETED_STORAGE_KEYS y HISTORY_WATERMARK_KEY solo los leían estas once funciones.
  // Llevárselos dentro bajó las inyecciones de 17 a 13: un grupo se abarata incluyendo su estado,
  // no dejándolo fuera. Ver MODULARIDAD.md.
  //
  // Recibe 13 nombres: cinco objetos que se MUTAN (tablero, state, taskTimer, sincro,
  // editingState), dos índices de arranque y seis funciones del marco. Ningún «let» que este
  // archivo reasigne.
  //
  // DEPENDENCIAS IMPLÍCITAS — 33 nombres que este archivo usa sin declararlos ni recibirlos:
  // los toma del ámbito global léxico que el index deja montado. Diez módulos, y ninguno del
  // index: cerrar una tarea toca el cronómetro, las subtareas, el orden y la sincronización.
  //   LRPendientesCronometro   elapsedSecondsForTask (2 veces), saveTimerState (2 veces),
  //                            activeTimerEntry, activeTimerWorkerName, currentUserOwnsActiveTimer,
  //                            finalizeTaskTimer, forceUnlockTaskTimer
  //   LRPendientesFormato      tumbaDeCompletada (3 veces), completedTaskKey (2 veces),
  //                            taskCreatedAt (2 veces), taskId (2 veces), completedTaskIdentity,
  //                            csvCell, formatTimer
  //   LRPendientesSubtareas    taskTombstones (6 veces), generatedTaskId (2 veces),
  //                            collapsedSubtaskIds, pendingSubtasks, subtasksDoneByUserMap
  //   LRPendientesSincronizacion SHARED_PENDING_APP_ID (3 veces),
  //                            ensureSharedPendingConnection (2 veces),
  //                            SHARED_PENDING_HISTORY_TABLE (2 veces), SHARED_PENDING_BACKUP_TABLE
  //   LRIdentidad              currentSuiteUserName (6 veces), suitePersonKey (2 veces)
  //   LRFormato                fmtDateTime (2 veces), normalizeText
  //   LRAcceso                 updateSuiteNotificationsDom (2 veces),
  //                            isCompletedTaskForActiveSuiteUser
  //   LRFechas                 localDayKey (2 veces), localMonthKey (2 veces)
  //   LRPendientesTableroPantalla tasksModule
  //   LRPendientesOrden        topTaskManualOrder

  let tablero = {tareas: [], completadas: [], version: 0};
  let state = {active: "", taskMonth: ""};
  let taskTimer = {activeById: {}, tombstonesById: {}, startedAt: null, elapsedById: {}, elapsedEditedAt: {}};
  let sincro = {destinos: []};
  let editingState = {};
  let TASK_UPDATED_AT_INDEX = 13;
  let TASK_MANUAL_ORDER_INDEX = 11;
  let refreshPendingSurfaces = () => {};
  let saveTaskState = () => {};
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  let setEditingPresence = () => {};
  let nextTaskStamp = () => 0;

  function configurar(deps = {}) {
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.state !== undefined) state = deps.state;
    if (deps.taskTimer !== undefined) taskTimer = deps.taskTimer;
    if (deps.sincro !== undefined) sincro = deps.sincro;
    if (deps.editingState !== undefined) editingState = deps.editingState;
    if (deps.TASK_UPDATED_AT_INDEX !== undefined) TASK_UPDATED_AT_INDEX = deps.TASK_UPDATED_AT_INDEX;
    if (deps.TASK_MANUAL_ORDER_INDEX !== undefined) TASK_MANUAL_ORDER_INDEX = deps.TASK_MANUAL_ORDER_INDEX;
    if (deps.refreshPendingSurfaces !== undefined) refreshPendingSurfaces = deps.refreshPendingSurfaces;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.setEditingPresence !== undefined) setEditingPresence = deps.setEditingPresence;
    if (deps.nextTaskStamp !== undefined) nextTaskStamp = deps.nextTaskStamp;
  }

  const COMPLETED_STORAGE_KEY = "lr-suite-standalone-completed-v4";

  const LEGACY_COMPLETED_STORAGE_KEYS = [
    "lr-suite-standalone-completed-v2"
  ];

  function mergeCompletedTaskHistory(...sources) {
    const merged = new Map();
    const tumbas = taskTombstones();
    sources.forEach((source) => {
      if (!Array.isArray(source)) return;
      source.forEach((task) => {
        if (!task || typeof task !== "object") return;
        if (!isCompletedTaskForActiveSuiteUser(task)) return;
        const identity = completedTaskIdentity(task);
        // Regresada a pendientes a propósito: no vuelve al historial aunque llegue de fuera.
        if (tumbas[`completed:${identity}`]) return;
        if (!merged.has(identity)) merged.set(identity, task);
      });
    });
    return [...merged.values()].sort((left, right) => {
      const leftDate = new Date(left.completedAt || left.fecha_finalizacion || 0).getTime() || 0;
      const rightDate = new Date(right.completedAt || right.fecha_finalizacion || 0).getTime() || 0;
      return rightDate - leftDate;
    });
  }

  function recoverLegacyCompletedTasks() {
    const recovered = LEGACY_COMPLETED_STORAGE_KEYS.flatMap((key) => {
      const value = readStoredJson(key, []);
      return Array.isArray(value) ? value : [];
    });
    tablero.completadas = mergeCompletedTaskHistory(tablero.completadas, recovered);
    return recovered.length > 0;
  }

  function completedDailySecondsForUser(name, dayKey = localDayKey()) {
    const userKey = suitePersonKey(name);
    return tablero.completadas.reduce((sum, task) => {
      if (!task || task.action === "eliminada") return sum;
      if (localDayKey(task.completedAt) !== dayKey) return sum;
      const dailySeconds = Number(task.dailySecondsByUser?.[dayKey]?.[userKey] || 0);
      return sum + dailySeconds;
    }, 0);
  }

  // La copia append-only del historial, y nada más.
  //
  // Antes esta función bajaba la fila compartida entera, la fusionaba y la volvía a subir
  // entera, y recién después insertaba el registro: tres viajes y dos copias del tablero por
  // cada tarea cerrada. Era de más. Quien llama aquí ya hizo, en las líneas de arriba, el
  // merge local del registro, la lápida y saveTaskState(), que es el guardado normal y que
  // además fusiona con lo que haya guardado el otro usuario antes de escribir. Repetirlo aquí
  // no añadía nada y podía pisar lo que ese guardado acababa de dejar.
  async function archiveCompletedTask(record) {
    const connected = await ensureSharedPendingConnection();
    if (!connected) {
      console.warn("Sin conexión con Supabase: la tarea queda cerrada en el estado compartido, sin copia en el historial.");
      return false;
    }
    const { error } = await sincro.cliente
      .from(SHARED_PENDING_HISTORY_TABLE)
      .insert({
        app_id: SHARED_PENDING_APP_ID,
        completed_at: record.completedAt,
        payload: record,
        record_id: record.completedRecordId
      });
    // 23505 es que ya estaba archivada, y PGRST205/42P01 que la tabla del historial no existe
    // en este proyecto: ninguno de los tres es un fallo del cierre.
    if (!error) return true;
    if (error.code === "23505" || error.code === "PGRST205" || error.code === "42P01") return true;
    // Un error local: sincro.error es el de la sincronización del tablero y pintarlo
    // aquí haría creer que el cierre no se guardó, cuando sí se guardó.
    console.warn("No se pudo crear la copia append-only del historial:", error.message);
    return false;
  }

  // Hasta dónde se trajo ya el historial. Guarda el archived_at más alto que se ha leído.
  const HISTORY_WATERMARK_KEY = "lr-suite-history-archived-at";

  // El historial completo se bajaba entero en cada carga, sin tope: cada tarea cerrada que se
  // acumula lo hace más pesado, y se paga en egress todos los días aunque no haya cambiado
  // nada. Ahora la primera vez se trae todo paginando, y de ahí en adelante solo lo nuevo.
  async function loadArchivedCompletedTasks() {
    if (!sincro.disponible || !sincro.cliente) return;
    let marca = "";
    try {
      marca = String(window.localStorage.getItem(HISTORY_WATERMARK_KEY) || "");
    } catch {
      marca = "";
    }

    const filas = [];
    const porPagina = 1000;
    for (let pagina = 0; pagina < 50; pagina += 1) {
      let consulta = sincro.cliente
        .from(SHARED_PENDING_HISTORY_TABLE)
        .select("payload,archived_at")
        .eq("app_id", SHARED_PENDING_APP_ID);
      // Con marca solo se pide lo posterior; sin ella, todo, una vez.
      if (marca) consulta = consulta.gt("archived_at", marca);
      const { data, error } = await consulta
        .order("archived_at", { ascending: true })
        .range(pagina * porPagina, pagina * porPagina + porPagina - 1);
      if (error) {
        if (error.code !== "PGRST205" && error.code !== "42P01") {
          console.warn("No se pudo cargar la copia histórica:", error.message);
        }
        return;
      }
      filas.push(...(data || []));
      if (!data || data.length < porPagina) break;
    }

    if (!filas.length) return;
    tablero.completadas = mergeCompletedTaskHistory(
      tablero.completadas,
      filas.map((row) => row.payload)
    );
    writeStoredJson(COMPLETED_STORAGE_KEY, tablero.completadas);
    // La marca se mueve solo después de guardar: si algo falla antes, la próxima carga vuelve
    // a pedir lo mismo en vez de dar por leído lo que no llegó a escribirse.
    const ultima = filas.reduce((mayor, row) => {
      const valor = String(row?.archived_at || "");
      return valor > mayor ? valor : mayor;
    }, marca);
    if (ultima && ultima !== marca) {
      try {
        window.localStorage.setItem(HISTORY_WATERMARK_KEY, ultima);
      } catch {
        // Sin espacio: la próxima carga vuelve a traerlo todo, que es lo que pasaba antes.
      }
    }
  }

  function migrateCompletedFromTasks() {
    const active = [];
    tablero.tareas.forEach((task, index) => {
      const id = taskId(task, index);
      if (task[3] === "Completado") {
        taskTombstones()[id] = {
          action: "completada",
          closedAt: Date.now(),
          closedBy: currentSuiteUserName(),
          title: task[0]
        };
        if (!tablero.completadas.some((completed) => completed.id === id)) {
          tablero.completadas.push({
            id,
            title: task[0],
            owner: task[1],
            createdAt: taskCreatedAt(task),
            startDate: task[5],
            dueDate: task[2],
            priority: task[4] || "Media",
            taskSnapshot: JSON.parse(JSON.stringify(task)),
            completedAt: new Date().toISOString(),
            completedBy: currentSuiteUserName(),
            action: "completada",
            totalSeconds: elapsedSecondsForTask(id)
          });
        }
      } else {
        active.push(task);
      }
    });
    tablero.tareas = active;
  }

  const closingTaskIds = new Set();

  const restoringTaskKeys = new Set();

  // ── Qué tarea se acaba de cerrar, y qué avisar ───────────────────────────────
  // Las dos eran «let» contiguos y las tocan las mismas tres funciones: moveTaskToCompleted y
  // restoreCompletedTask escriben, pendingTaskNoticeHtml lee. lastClosedTaskKey no empieza por
  // «pending» y por eso ninguna herramienta la veía con las demás, pero es del mismo asunto.
  //
  // closingTaskIds y restoringTaskKeys, aquí arriba, son del asunto también, pero son «const»
  // que se mutan: nadie las reasigna nunca, así que no congelan a nadie al salir y meterlas
  // sería ruido. Lo que decide quién entra no es de qué va la variable: es si reasignarla deja
  // a alguien mirando el valor viejo.
  const cierreTarea = {
    ultimaTarea: "",        // antes lastClosedTaskKey
    aviso: "",              // antes pendingTaskFeedback
  };

  function openCompletedTaskHistory() {
    state.notificationsTab = "pendientes";
    state.notificationsConfig = false;
    state.notificationsOpen = true;
    state.completedHistoryCollapsed = false;
    state.completedHistoryView = "todas";
    state.completedHistoryAll = true;
    state.completedHistoryFromBoard = true;
    updateSuiteNotificationsDom();
    document.getElementById("suiteNotificationsPanel")?.focus({ preventScroll: true });
    void loadArchivedCompletedTasks().then(() => {
      if (state.notificationsOpen) updateSuiteNotificationsDom();
    }).catch((error) => console.warn("No se pudo actualizar el historial:", error));
  }

  // Devuelve si de verdad cerró: false cuando no hay tal pendiente, cuando ya se está cerrando
  // —dos clics seguidos en la papelera— o cuando algo falló por el camino.
  function moveTaskToCompleted(id, action = "completada") {
    if (!id || closingTaskIds.has(id)) return false;
    const index = tablero.tareas.findIndex((task, taskIndex) => taskId(task, taskIndex) === id);
    if (index < 0) return false;

    closingTaskIds.add(id);
    const task = tablero.tareas[index];
    try {
      const entry = activeTimerEntry(id);
      const workedByName = entry ? activeTimerWorkerName(id) : currentSuiteUserName();
      const workedByKey = suitePersonKey(entry?.userKey || entry?.userName || workedByName);
      const totalSeconds = elapsedSecondsForTask(id);
      // Cerrar el timer ANTES de copiar dailyById: copiando primero, el último tramo del día
      // se quedaba fuera del registro y el tiempo se perdía al terminar la tarea. Si el timer
      // es de otra persona, se desbloquea en vez de finalizarlo como si fuera nuestro.
      if (entry) {
        if (currentUserOwnsActiveTimer(id)) finalizeTaskTimer(id, { persist: false });
        else forceUnlockTaskTimer(id);
      }
      const dailySecondsByUser = { ...(taskTimer.dailyById?.[id] || {}) };

      const completedRecord = {
        completedRecordId: generatedTaskId("completed"),
        id,
        title: task[0],
        owner: task[1],
        createdAt: taskCreatedAt(task),
        startDate: task[5],
        dueDate: task[2],
        priority: task[4] || "Media",
        taskSnapshot: JSON.parse(JSON.stringify(task)),
        completedAt: new Date().toISOString(),
        completedBy: currentSuiteUserName(),
        dailySecondsByUser,
        // El resumen diario mantiene el control; taskSnapshot conserva el tablero completo.
        subtasksDoneByUser: subtasksDoneByUserMap(task),
        action,
        totalSeconds,
        workedByKey,
        workedByName
      };

      taskTombstones()[id] = {
        action,
        closedAt: Date.now(),
        closedBy: currentSuiteUserName(),
        title: task[0]
      };
      tablero.completadas = mergeCompletedTaskHistory(tablero.completadas, [completedRecord]);
      cierreTarea.ultimaTarea = completedRecord.completedRecordId;
      // La cuenta de tareas internas la decía el confirm() que había antes de cerrar. Cerrar ya
      // no pregunta —se deshace desde este mismo aviso, que a diferencia de un toast no
      // caduca—, así que la cuenta se dice aquí: es la única información que el cuadro del
      // navegador aportaba de verdad, y no se ve si la tarjeta está plegada.
      const internas = pendingSubtasks(task);
      const sinCompletar = internas.filter((item) => normalizeText(item.status) !== "completado").length;
      cierreTarea.aviso =
        `«${task[0]}» se ${action === "eliminada" ? "eliminó" : "terminó"} con ` +
        `${internas.length} ${internas.length === 1 ? "tarea interna" : "tareas internas"}` +
        `${sinCompletar ? `, ${sinCompletar} sin completar` : ""}.`;
      tablero.tareas.splice(index, 1);
      collapsedSubtaskIds.delete(String(id));
      if (editingState.taskId === id) setEditingPresence(null);
      delete taskTimer.elapsedById[id];
      delete taskTimer.elapsedEditedAt?.[id];
      delete taskTimer.durationById[id];
      delete taskTimer.presetById[id];
      delete taskTimer.dailyById?.[id];

      saveTimerState({ broadcast: false, shared: false, version: false });
      saveTaskState({ reason: action });
      tasksModule();

      void archiveCompletedTask(completedRecord)
        .then((archived) => {
          if (!archived) {
            console.warn(
              "No se pudo guardar esta tarea en la BBDD historica; permanece cerrada en el estado compartido.",
              sincro.error || "Acceso rechazado por Supabase."
            );
          }
        })
        .catch((error) => {
          console.warn("No se pudo archivar la tarea cerrada:", error);
        })
        .finally(() => {
          closingTaskIds.delete(id);
        });
      return true;
    } catch (error) {
      closingTaskIds.delete(id);
      console.error("No se pudo cerrar la tarea:", error);
      window.alert("No se pudo cerrar la tarea. Recarga la pagina e intenta nuevamente.");
      return false;
    }
  }

  async function completedTaskSnapshot(record) {
    if (Array.isArray(record.taskSnapshot) && record.taskSnapshot[6] === record.id) {
      return JSON.parse(JSON.stringify(record.taskSnapshot));
    }
    // Las versiones anteriores archivaban solo un resumen. Recuperar por id evita
    // confundir tableros con el mismo nombre; el historial no se toca si falta el respaldo.
    if (!record.id || !record.completedAt || !await ensureSharedPendingConnection()) {
      throw new Error("No se pudo conectar para buscar el respaldo completo. Intenta de nuevo.");
    }
    const { data, error } = await sincro.cliente
      .from(SHARED_PENDING_BACKUP_TABLE)
      .select("tasks")
      .eq("app_id", SHARED_PENDING_APP_ID)
      .contains("tasks", [[record.id]])
      .lte("created_at", record.completedAt)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Error("No se pudo leer el respaldo. El pendiente sigue en el historial.");
    const snapshot = data?.[0]?.tasks?.find((item) => Array.isArray(item) && item[6] === record.id);
    if (!snapshot) throw new Error("No se encontró un respaldo completo de este pendiente. Se conservó el historial para revisarlo; no se restauró una copia vacía.");
    return JSON.parse(JSON.stringify(snapshot));
  }

  async function restoreCompletedTask(key) {
    if (restoringTaskKeys.has(key)) return;
    const task = tablero.completadas.find((record, index) => completedTaskKey(record, index) === key);
    if (!task || taskTombstones()[tumbaDeCompletada(task)]) {
      if (cierreTarea.ultimaTarea === key) cierreTarea.ultimaTarea = "";
      state.notificationsOpen = false;
      cierreTarea.aviso = "Este pendiente ya no está en el historial. Puede haberse restaurado desde otra sesión.";
      refreshPendingSurfaces();
      return false;
    }
    restoringTaskKeys.add(key);
    try {
      const restored = await completedTaskSnapshot(task);
      // Una sincronización puede haber cambiado la lista durante la lectura del respaldo.
      const index = tablero.completadas.findIndex((record, taskIndex) => completedTaskKey(record, taskIndex) === key);
      if (index < 0 || taskTombstones()[tumbaDeCompletada(task)]) {
        if (cierreTarea.ultimaTarea === key) cierreTarea.ultimaTarea = "";
        state.notificationsOpen = false;
        cierreTarea.aviso = "El pendiente ya fue restaurado desde otra sesión. Se actualizó el aviso.";
        refreshPendingSurfaces();
        return false;
      }
      const nextId = generatedTaskId();
      restored[6] = nextId;
      restored[3] = "Pendiente";
      restored[TASK_UPDATED_AT_INDEX] = nextTaskStamp();
      restored[TASK_MANUAL_ORDER_INDEX] = topTaskManualOrder();
      tablero.tareas.unshift(restored);
      if (task.totalSeconds) taskTimer.elapsedById[nextId] = task.totalSeconds;
      if (task.dailySecondsByUser) {
        taskTimer.dailyById = taskTimer.dailyById || {};
        taskTimer.dailyById[nextId] = JSON.parse(JSON.stringify(task.dailySecondsByUser));
      }
      taskTombstones()[tumbaDeCompletada(task)] = {
        action: "regresada",
        closedAt: Date.now(),
        closedBy: currentSuiteUserName(),
        title: task.title || ""
      };
      tablero.completadas.splice(index, 1);
      if (cierreTarea.ultimaTarea === key) cierreTarea.ultimaTarea = "";
      state.taskOwner = "Todos";
      state.taskStatus = "Todos";
      state.taskPriority = "Todas";
      state.taskView = "todos";
      state.taskMonth = localMonthKey(restored[5]) || localMonthKey(new Date().toISOString());
      state.notificationsOpen = false;
      saveTimerState({ broadcast: false, shared: false });
      saveTaskState({ reason: "pendiente-restaurado" });
      cierreTarea.aviso = `«${restored[0]}» se restauró con todas sus tareas.`;
      refreshPendingSurfaces();
      window.requestAnimationFrame?.(() => {
        const row = [...document.querySelectorAll(".task[data-task-id]")].find((element) => element.dataset.taskId === nextId);
        row?.scrollIntoView({ block: "center", behavior: "instant" });
      });
      return true;
    } catch (error) {
      window.alert(error?.message || "No se pudo restaurar el pendiente. Sigue en el historial.");
      return false;
    } finally {
      restoringTaskKeys.delete(key);
    }
  }

  function downloadCompletedTasksTable() {
    if (!tablero.completadas.length) {
      window.alert("Aún no hay tareas completadas para descargar.");
      return;
    }

    const headers = [
      "Pendiente",
      "Responsable",
      "Fecha de creación",
      "Fecha de finalización",
      "Usuario",
      "Acción",
      "Tiempo dedicado",
      "Fecha de inicio",
      "Fecha fin",
      "Prioridad"
    ];
    const rows = tablero.completadas.map((task) => [
      task.title,
      task.owner || "Sin asignar",
      task.createdAt ? fmtDateTime(task.createdAt) : "Sin fecha",
      task.completedAt ? fmtDateTime(task.completedAt) : "Sin fecha",
      task.completedBy || "Usuario local",
      task.action === "eliminada" ? "Borrado" : "Completado",
      formatTimer(task.totalSeconds || 0),
      task.startDate || "",
      task.dueDate || "",
      task.priority || ""
    ]);
    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "tareas-completadas-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const api = {configurar, cierreTarea, COMPLETED_STORAGE_KEY, LEGACY_COMPLETED_STORAGE_KEYS, moveTaskToCompleted, restoreCompletedTask, loadArchivedCompletedTasks, downloadCompletedTasksTable, migrateCompletedFromTasks, mergeCompletedTaskHistory, openCompletedTaskHistory, completedDailySecondsForUser, recoverLegacyCompletedTasks};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesCompletadas = api;
})(typeof window === 'undefined' ? globalThis : window);
