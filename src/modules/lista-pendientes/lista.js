(function (root) {
  'use strict';

  // ── La lista de pendientes: sus datos, sus catálogos y sus trozos de pantalla ──────────────────
  // El tercer módulo de la lista de pendientes, y el último grande. Los otros dos son
  // sincronizacion.js (todo lo que habla con Supabase) y cronometro.js. Lo que queda aquí es el
  // resto: 71 declaraciones que no repintan el tablero ni hablan con la base.
  //
  // NO es un solo asunto, y conviene saberlo antes de copiarlo a otro proyecto. Son cinco:
  //   · catálogos guardados en este navegador — categorías manuales, listas y la vista del tablero,
  //     cada uno con su clave de localStorage, su getStored… y su save…
  //   · copias locales de seguridad — saveLocalPendingBackup, compactLocalPendingBackups,
  //     recoverLocalPendingBackups y las dos constantes que las gobiernan
  //   · fusión de dos lados — mergePendingTaskLists, mergePendingTaskRecord, mergePendingPresence:
  //     qué gana cuando la misma tarea cambió aquí y allá
  //   · presencia y estado de la sincronización — quién está mirando qué, y el semáforo que lo dice
  //   · trozos de HTML que no son el tablero — la ventana de «Crear lista», el botón de cada lista,
  //     la paleta de colores, las fichas de colaboradores, la barra de acciones de arriba
  //
  // Están juntos porque los une a quién NO necesitan: ninguno llama a renderTasksIfActive ni toca
  // «state», que es lo que mantiene a las trece restantes dentro del index. Partirlo en cinco sería
  // rediseñar, no extraer, y esta tanda no rediseña.
  //
  // Las trece que se quedaron en el index están todas atadas al marco: las echaron
  // renderTasksIfActive, «state» y tasksModule. La única con otro motivo es
  // pendingNotificationsHtml, que además lee liveActivityMessage, un «let» que el index reasigna.
  //

  // DEPENDENCIAS IMPLÍCITAS — 41 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 9 módulos:
  //   LRPendientesSubtareas       pendingTaskList (6 veces), TASK_LIST_INDEX (5 veces),
  //                               TASK_SUBTASKS_INDEX (4 veces), taskTombstones (4 veces),
  //                               pendingTaskView (4 veces), PENDING_BOARD_VIEWS (4 veces),
  //                               pendingSubtasks (3 veces), normalizePendingList (3 veces),
  //                               taskDateInputValue, generatedTaskId, mergePendingSubtaskLists,
  //                               PENDING_LIST_TITLE_LIMIT, pendingDayTitle, isPendingDayTitle,
  //                               isDailySubtask, TASK_VIEW_INDEX, pendingTaskStoredView,
  //                               pendingTaskAutoView, normalizePendingSubtask
  //   LRPendientesFormato         taskId (8 veces), pendingBackupSignature, pendingHealthTime,
  //                               pendingStatusIcon, showFormFieldError,
  //                               esProblemaDeSincronizacion, tumbaDeCompletada,
  //                               pendingCategoryIdFromTitle, isValidHexColor, pendingCategoryMeta,
  //                               pendingTaskToMarkdown
  //   LRPendientesCronometro      mergeTaskTombstones, mergeArchivedTaskTimer,
  //                               isTaskLockedByOtherUser
  //   LRFormato                   escapeHtml (23 veces), normalizeText (8 veces)
  //   LRFechas                    localDayKey, localMonthKey
  //   LRIdentidad                 currentSuiteUserName (3 veces)
  //   LRIconos                    icons (3 veces)
  //   LRPendientesSincronizacion  updateSharedPendingHealth
  //   LRPendientesOperaciones     nextSubtaskStamp

  let taskEditStamp = () => {};
  // Índices de columna de una tarea. A -1 y no a 0: un 0 es un índice válido, así que usarlos sin
  // configurar leería la primera columna sin quejarse; con -1 sale undefined y se nota.
  let TASK_CATEGORY_INDEX = -1;
  let TASK_COLOR_INDEX = -1;
  let hasManualOrder = () => {};
  let TASK_MANUAL_ORDER_INDEX = -1;
  let taskTimer = {};
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  let TASK_BACKUP_STORAGE_KEY = '';
  // Los objetos de estado del index. Llegan por referencia y se MUTAN, nunca se reasignan: eso es
  // lo que hace que los dos lados vean lo mismo.
  let tablero = {};
  let mergeCompletedTaskHistory = () => {};
  let PRESENCE_STORAGE_KEY = '';
  let prunePresenceMap = () => {};
  // OJO: en el index esto es un «let» que se declara en false y QUE NADIE PONE NUNCA EN TRUE, ni
  // antes de sacar este módulo. La guarda de abajo que lo mira no se dispara jamás. Se deja igual
  // para no cambiar comportamiento en una extracción, pero o falta quien lo encienda o sobra.
  let applyingPresenceSync = false;
  let publishPresenceSync = () => {};
  let sincro = {};
  let showLiveActivity = () => {};
  let flushSharedPendingSave = () => {};
  let validateSharedPendingState = () => {};
  let cierreTarea = {};
  let restoreCompletedTask = () => {};
  let criticalRoutePalette = [];    // lista de colores, no función
  let canCurrentUserControlTask = () => {};
  let saveTaskState = () => {};
  let dialogoListas = {};
  let TASK_UPDATED_AT_INDEX = -1;
  let nextTaskStamp = () => {};
  let criticalRouteColor = () => {};
  let createPendingTask = () => {};

  function configurar(deps) {
    if (deps.taskEditStamp !== undefined) taskEditStamp = deps.taskEditStamp;
    if (deps.TASK_CATEGORY_INDEX !== undefined) TASK_CATEGORY_INDEX = deps.TASK_CATEGORY_INDEX;
    if (deps.TASK_COLOR_INDEX !== undefined) TASK_COLOR_INDEX = deps.TASK_COLOR_INDEX;
    if (deps.hasManualOrder !== undefined) hasManualOrder = deps.hasManualOrder;
    if (deps.TASK_MANUAL_ORDER_INDEX !== undefined) TASK_MANUAL_ORDER_INDEX = deps.TASK_MANUAL_ORDER_INDEX;
    if (deps.taskTimer !== undefined) taskTimer = deps.taskTimer;
    if (deps.TASK_BACKUP_STORAGE_KEY !== undefined) TASK_BACKUP_STORAGE_KEY = deps.TASK_BACKUP_STORAGE_KEY;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.mergeCompletedTaskHistory !== undefined) mergeCompletedTaskHistory = deps.mergeCompletedTaskHistory;
    if (deps.PRESENCE_STORAGE_KEY !== undefined) PRESENCE_STORAGE_KEY = deps.PRESENCE_STORAGE_KEY;
    if (deps.prunePresenceMap !== undefined) prunePresenceMap = deps.prunePresenceMap;
    if (deps.applyingPresenceSync !== undefined) applyingPresenceSync = deps.applyingPresenceSync;
    if (deps.publishPresenceSync !== undefined) publishPresenceSync = deps.publishPresenceSync;
    if (deps.sincro !== undefined) sincro = deps.sincro;
    if (deps.showLiveActivity !== undefined) showLiveActivity = deps.showLiveActivity;
    if (deps.flushSharedPendingSave !== undefined) flushSharedPendingSave = deps.flushSharedPendingSave;
    if (deps.validateSharedPendingState !== undefined) validateSharedPendingState = deps.validateSharedPendingState;
    if (deps.cierreTarea !== undefined) cierreTarea = deps.cierreTarea;
    if (deps.restoreCompletedTask !== undefined) restoreCompletedTask = deps.restoreCompletedTask;
    if (deps.criticalRoutePalette !== undefined) criticalRoutePalette = deps.criticalRoutePalette;
    if (deps.canCurrentUserControlTask !== undefined) canCurrentUserControlTask = deps.canCurrentUserControlTask;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.dialogoListas !== undefined) dialogoListas = deps.dialogoListas;
    if (deps.TASK_UPDATED_AT_INDEX !== undefined) TASK_UPDATED_AT_INDEX = deps.TASK_UPDATED_AT_INDEX;
    if (deps.nextTaskStamp !== undefined) nextTaskStamp = deps.nextTaskStamp;
    if (deps.criticalRouteColor !== undefined) criticalRouteColor = deps.criticalRouteColor;
    if (deps.createPendingTask !== undefined) createPendingTask = deps.createPendingTask;
  }

  // Respaldo del tiempo real: cada 5 s se lee la BBDD (solo se escribe si hay cambios locales).
  const PENDING_BACKUP_VALIDATION_MS = 5000;

  // Antes 40 copias completas (con historial) llenaban el almacenamiento del navegador. Con tres
  // basta: la copia de verdad está en Supabase, con su propio respaldo por trigger.
  const MAX_LOCAL_PENDING_BACKUPS = 3;

  const CURRENT_PENDING_SCHEMA_VERSION = 4;

  const pendingSessionId = `pending-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const pendingSyncSourceId = `pending-sync-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  let pendingConnectivityListenersReady = false;

  function mergePendingTaskRecord(current, incoming) {
    const currentStamp = taskEditStamp(current);
    const incomingStamp = taskEditStamp(incoming);
    const [base, other] = incomingStamp > currentStamp ? [incoming, current] : [current, incoming];
    const merged = [...base];
    // Sin condicion: la lista fusionada ya es la union de ambas fuentes, y si queda
    // vacia es porque las subtareas se borraron, asi que tampoco deben conservarse.
    merged[TASK_SUBTASKS_INDEX] = mergePendingSubtaskLists(current?.[TASK_SUBTASKS_INDEX], incoming?.[TASK_SUBTASKS_INDEX]);
    // Relleno de campos vacios solo entre versiones sin marca o con la misma marca (datos viejos):
    // con marcas distintas, un campo vaciado a proposito (quitar la categoria) no debe volver.
    if (currentStamp === incomingStamp) {
      [TASK_CATEGORY_INDEX, TASK_COLOR_INDEX].forEach((fieldIndex) => {
        if (!merged[fieldIndex] && other?.[fieldIndex]) merged[fieldIndex] = other[fieldIndex];
      });
      // El orden manual es numerico y 0 es valido, asi que no sirve el `!merged[i]`
      // de arriba. Sin esto, al fusionar el estado que llega de la sincronizacion la
      // tarea se quedaba sin orden y el tablero la reordenaba por fecha y prioridad.
      if (!hasManualOrder(merged) && hasManualOrder(other)) {
        merged[TASK_MANUAL_ORDER_INDEX] = other[TASK_MANUAL_ORDER_INDEX];
      }
    }
    return merged;
  }

  function mergePendingTaskLists(...sources) {
    const merged = new Map();
    const tombstones = taskTombstones();
    sources.forEach((source) => {
      if (!Array.isArray(source)) return;
      source.forEach((task, index) => {
        if (!Array.isArray(task)) return;
        const id = taskId(task, index);
        if (tombstones[id]) return;
        if (merged.has(id)) {
          merged.set(id, mergePendingTaskRecord(merged.get(id), task));
          return;
        }
        merged.set(id, task);
      });
    });
    return [...merged.values()];
  }

  // Respaldo local sin el historial de completadas: el historial ya vive en la BBDD (y en su tabla
  // append-only) y era lo que hacia pesar cada copia.
  // Sin historial (vive en Supabase y en su propia clave) y sin las lápidas repetidas dentro de
  // taskTimer: la copia ya las lleva en tombstonesById, y recoverLocalPendingBackups lee los dos.
  function compactLocalPendingBackup(backup) {
    if (!backup || typeof backup !== "object") return backup;
    const taskTimer = backup.taskTimer && typeof backup.taskTimer === "object"
      ? { ...backup.taskTimer, tombstonesById: undefined }
      : backup.taskTimer;
    return { ...backup, completedTasks: [], taskTimer };
  }

  // El almacenamiento del navegador (unos 5 MB) se llenaba con hasta 40 copias completas del tablero.
  // Sin espacio, Supabase no podia guardar la sesion al entrar: las consultas salian como anonimas
  // ("permission denied for table ...") y la suite sacaba al usuario. Esto deja el respaldo local
  // en su tamaño normal; si aun asi falta espacio, se quedan solo con la copia mas reciente.
  function compactLocalPendingBackups(maxCopies = MAX_LOCAL_PENDING_BACKUPS) {
    try {
      const list = readStoredJson(TASK_BACKUP_STORAGE_KEY, []);
      if (!Array.isArray(list)) {
        localStorage.removeItem(TASK_BACKUP_STORAGE_KEY);
        return;
      }
      const compacted = list.slice(0, maxCopies).map(compactLocalPendingBackup);
      localStorage.setItem(TASK_BACKUP_STORAGE_KEY, JSON.stringify(compacted));
    } catch {
      try {
        localStorage.removeItem(TASK_BACKUP_STORAGE_KEY);
      } catch {
        // Sin acceso al almacenamiento no hay nada que liberar.
      }
    }
  }

  function currentPendingBackup(reason = "cambio") {
    return {
      actorName: currentSuiteUserName(),
      completedTasks: tablero.completadas,
      createdAt: new Date().toISOString(),
      reason,
      stateVersion: tablero.version || Date.now(),
      tasks: tablero.tareas,
      taskTimer,
      tombstonesById: taskTombstones()
    };
  }

  function pendingTasksDigest() {
    return pendingBackupSignature({
      completedTasks: [],
      tasks: tablero.tareas,
      taskTimer: {},
      tombstonesById: taskTombstones()
    });
  }

  function saveLocalPendingBackup(reason = "cambio") {
    const snapshot = currentPendingBackup(reason);
    const signature = pendingBackupSignature(snapshot);
    const backups = readStoredJson(TASK_BACKUP_STORAGE_KEY, []);
    const list = Array.isArray(backups) ? backups : [];
    if (list[0]?.signature === signature) return;
    list.unshift(compactLocalPendingBackup({ ...snapshot, signature }));
    writeStoredJson(TASK_BACKUP_STORAGE_KEY, list.slice(0, MAX_LOCAL_PENDING_BACKUPS).map(compactLocalPendingBackup));
  }

  function recoverLocalPendingBackups() {
    const backups = readStoredJson(TASK_BACKUP_STORAGE_KEY, []);
    if (!Array.isArray(backups) || !backups.length) return false;
    backups.forEach((backup) => {
      mergeTaskTombstones(
        backup?.tombstonesById,
        backup?.taskTimer?.tombstonesById
      );
      mergeArchivedTaskTimer(backup?.taskTimer);
    });
    const previousTasks = JSON.stringify(tablero.tareas);
    tablero.tareas = mergePendingTaskLists(
      tablero.tareas,
      ...backups.map((backup) => backup?.tasks)
    );
    tablero.completadas = mergeCompletedTaskHistory(
      tablero.completadas,
      ...backups.map((backup) => backup?.completedTasks)
    );
    return previousTasks !== JSON.stringify(tablero.tareas);
  }

  function readPendingPresence() {
    const presence = readStoredJson(PRESENCE_STORAGE_KEY, {});
    const now = Date.now();
    // 75 s de tolerancia porque el latido pasó de 10 a 30 s: con los 20 s de antes, alguien
    // conectado aparecería y desaparecería entre latido y latido.
    return Object.values(presence || {}).filter((entry) => {
      return entry && now - Number(entry.updatedAt || 0) < 75000;
    });
  }

  function mergePendingPresence(nextPresence) {
    const presence = readStoredJson(PRESENCE_STORAGE_KEY, {});
    Object.values(nextPresence || {}).forEach((entry) => {
      if (!entry?.id) return;
      const currentEntry = presence[entry.id];
      if (Number(currentEntry?.updatedAt || 0) > Number(entry.updatedAt || 0)) return;
      presence[entry.id] = entry;
    });
    prunePresenceMap(presence);
    // writeStoredJson libera espacio y reintenta en vez de lanzar. Un setItem suelto aquí
    // dejaba trabada la sincronización entera: ver applySharedPendingRow.
    writeStoredJson(PRESENCE_STORAGE_KEY, presence);
    return presence;
  }

  function currentPendingPresenceEntry(task = null) {
    return {
      id: pendingSessionId,
      name: currentSuiteUserName(),
      editingTaskId: task?.id || null,
      editingTaskTitle: task?.title || null,
      editingTaskAction: task?.action || (task?.id ? "Editando" : null),
      updatedAt: Date.now()
    };
  }

  // El latido (cada 30 s) siempre publica: si no, los demás nos darían por desconectados al
  // pasar los 75 s. Lo que no repite es lo que no cambió: tasksModule llamaba aquí en cada
  // redibujo, y eso eran decenas de envíos idénticos por minuto.
  let ultimaFirmaPresencia = "";

  function writePendingPresence(task = null, { latido = false } = {}) {
    if (applyingPresenceSync) return;
    const entry = currentPendingPresenceEntry(task);
    const firma = JSON.stringify([entry.name, entry.editingTaskId, entry.editingTaskTitle, entry.editingTaskAction]);
    if (!latido && firma === ultimaFirmaPresencia) return;
    ultimaFirmaPresencia = firma;
    const presence = prunePresenceMap(readStoredJson(PRESENCE_STORAGE_KEY, {}));
    presence[pendingSessionId] = entry;
    writeStoredJson(PRESENCE_STORAGE_KEY, presence);
    publishPresenceSync(entry);
  }

  // La cuenta está en src/modules/lista-pendientes/control.js, la misma que usa el correo.
  function pendingScoreForUser(name, dayKey = localDayKey(), monthKey = localMonthKey()) {
    return window.LRControl.contar({ cerrados: tablero.completadas, tareas: tablero.tareas, subtareas: pendingSubtasks }, name, dayKey, monthKey);
  }

  function pendingCollaboratorCards() {
    const presence = readPendingPresence();
    return ["Jorge Luis", "Diego"].map((name) => {
      const normalizedName = normalizeText(name).split(" ")[0];
      const activePresence = presence.find((entry) =>
        normalizeText(entry.name).includes(normalizedName)
      );
      return { name, activePresence };
    });
  }

  function pendingEditorsByTask() {
    const editors = new Map();
    readPendingPresence().forEach((entry) => {
      if (!entry?.editingTaskId || entry.id === pendingSessionId) return;
      const taskEditors = editors.get(entry.editingTaskId) || [];
      taskEditors.push(entry);
      editors.set(entry.editingTaskId, taskEditors);
    });
    return editors;
  }

  function pendingSyncStatusInfo() {
    if (sincro.estado === "storage") {
      return {
        tone: "danger",
        label: "BBDD sin espacio",
        detail: sincro.error || "Supabase no esta aceptando escrituras. Revisa cuota, limite o politicas."
      };
    }
    if (sincro.guardando || sincro.guardadoPendiente) {
      return {
        tone: "busy",
        label: "Sincronizando BBDD",
        detail: "Guardando la copia visible de este navegador en Supabase."
      };
    }
    if (sincro.disponible && sincro.cliente) {
      if (sincro.salud.readOk && sincro.salud.writeOk && sincro.salud.storageOk) {
        return {
          tone: "ok",
          label: "BBDD verificada",
          detail: `Lectura OK · Guardado OK · Espacio OK · Ultima prueba ${pendingHealthTime(sincro.salud.lastWriteAt)} · ${tablero.tareas.length} pendientes · Lista ${pendingTasksDigest()}.`
        };
      }
      return {
        tone: "warn",
        label: "BBDD conectada",
        detail: `Conectada, esperando confirmar guardado y espacio. Ultima lectura ${pendingHealthTime(sincro.salud.lastReadAt)}.`
      };
    }
    if (sincro.estado === "missing") {
      return {
        tone: "warn",
        label: "Tabla pendiente",
        detail: "Falta instalar o publicar la tabla de pendientes en Supabase."
      };
    }
    if (sincro.error) {
      return {
        tone: "warn",
        label: "Modo local",
        detail: sincro.error
      };
    }
    return {
      tone: "warn",
      label: "Modo local",
      detail: "Esta pantalla aun no confirma conexion con Supabase."
    };
  }

  function pendingTopActionsHtml() {
    const status = pendingSyncStatusInfo();
    const description = `${status.label}: ${status.detail}`;
    return `<div class="pending-top-actions" role="group" aria-label="Herramientas de Pendientes">
      <button class="pending-icon agent" type="button" data-agente-abrir title="Agente IA" aria-label="Abrir Agente IA">${icons.chat}</button>
      <button class="pending-icon" type="button" data-force-pending-sync data-sync-icon title="Sincronizar BBDD" aria-label="Sincronizar BBDD" ${sincro.guardando ? "disabled" : ""}>${icons.refresh}</button>
      <details class="pending-status-menu">
        <summary class="pending-icon ${status.tone}" id="pendingSyncTopLabel" title="${escapeHtml(description)}" aria-label="${escapeHtml(description)}">${pendingStatusIcon(status.tone)}</summary>
        <p class="pending-status-popover" id="pendingSyncToolbarDetail" role="status">${escapeHtml(description)}</p>
      </details>
    </div>`;
  }

  function pendingSyncStatusHtml() {
    const status = pendingSyncStatusInfo();
    return `
      <div class="pending-sync-bar">
        <div class="pending-sync-detail">
          <span class="pending-sync-label ${status.tone}" id="pendingSyncLabel">${escapeHtml(status.label)}</span>
          <p class="pending-sync-message" id="pendingSyncMessage">${escapeHtml(status.detail)}</p>
        </div>
      </div>
    `;
  }

  function updatePendingSyncStatusDom() {
    const label = document.getElementById("pendingSyncLabel");
    const message = document.getElementById("pendingSyncMessage");
    const buttons = document.querySelectorAll("[data-force-pending-sync]");
    const status = pendingSyncStatusInfo();
    // El estado compacto vive en la barra superior; los problemas siguen visibles en el tablero.
    const topLabel = document.getElementById("pendingSyncTopLabel");
    const topMessage = document.getElementById("pendingSyncTopMessage");
    if (topLabel) {
      topLabel.className = `pending-icon ${status.tone}`;
      topLabel.innerHTML = pendingStatusIcon(status.tone);
      topLabel.title = `${status.label}: ${status.detail}`;
      topLabel.setAttribute("aria-label", topLabel.title);
    }
    const toolbarDetail = document.getElementById("pendingSyncToolbarDetail");
    if (toolbarDetail) toolbarDetail.textContent = `${status.label}: ${status.detail}`;
    if (topMessage) {
      topMessage.textContent = status.detail;
      topMessage.hidden = !esProblemaDeSincronizacion(status.tone);
    }
    if (label) {
      label.className = `pending-sync-label ${status.tone}`;
      label.textContent = status.label;
    }
    if (message) message.textContent = status.detail;
    buttons.forEach((button) => {
      button.disabled = sincro.guardando;
      const actionLabel = sincro.guardando ? "Sincronizando..." : "Sincronizar BBDD";
      button.title = actionLabel;
      button.setAttribute("aria-label", actionLabel);
      button.setAttribute("aria-busy", String(sincro.guardando));
      if (!button.hasAttribute("data-sync-icon")) button.textContent = actionLabel;
    });
  }

  async function forcePendingSync() {
    sincro.guardadoPendiente = true;
    showLiveActivity("Sincronizando pendientes con la BBDD...");
    await flushSharedPendingSave();
    if (sincro.disponible && !sincro.error) {
      // El botón «Sincronizar BBDD» consulta siempre, sin esperar a los tres minutos.
      await validateSharedPendingState({ force: true });
      showLiveActivity("Pendientes sincronizados con Supabase.");
    } else {
      showLiveActivity("No se pudo confirmar la sincronizacion con Supabase.");
    }
    updatePendingSyncStatusDom();
  }

  function setupPendingConnectivityMonitor() {
    if (pendingConnectivityListenersReady) return;
    pendingConnectivityListenersReady = true;
    window.addEventListener("online", () => {
      sincro.error = "";
      sincro.estado = sincro.disponible ? "shared" : "local";
      forcePendingSync();
    });
    window.addEventListener("offline", () => {
      sincro.estado = "local";
      sincro.error = "Sin internet. La app conserva una copia local y reintentara al reconectar.";
      updateSharedPendingHealth({ readOk: false, storageOk: false, writeOk: false });
    });
  }

  function pendingTaskNoticeHtml() {
    const archived = tablero.completadas.find((record) => record.completedRecordId === cierreTarea.ultimaTarea && !taskTombstones()[tumbaDeCompletada(record)]);
    if (!archived && !cierreTarea.aviso) return "";
    const message = cierreTarea.aviso || `«${archived.title}» se archivó con todas sus tareas.`;
    return `<div class="pending-undo-notice" role="status">
      <span>${escapeHtml(message)}</span>
      ${archived ? `<button class="btn" type="button" data-undo-completed-task="${escapeHtml(cierreTarea.ultimaTarea)}">Deshacer</button>` : ""}
      <button class="btn" type="button" data-open-completed-history>Ver terminados</button>
    </div>`;
  }

  async function restorePendingTaskFromButton(button, key) {
    if (button.disabled) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Restaurando…";
    button.setAttribute("aria-busy", "true");
    try {
      await restoreCompletedTask(key);
    } finally {
      button.disabled = false;
      button.textContent = label;
      button.removeAttribute("aria-busy");
    }
  }

  const PENDING_MANUAL_CATEGORIES_STORAGE_KEY = "lr-suite-pending-manual-categories-v1";

  let manualPendingCategories = getStoredPendingCategories();

  function normalizePendingCategory(value, fallback = {}) {
    const source =
      value && typeof value === "object"
        ? value
        : {
            title: value
          };
    const title = String(source.title || source.name || fallback.title || "").trim();
    if (!title) return null;
    const id = String(source.id || source.key || fallback.id || pendingCategoryIdFromTitle(title)).trim();
    const color = isValidHexColor(source.color || fallback.color)
      ? String(source.color || fallback.color).toLowerCase()
      : criticalRoutePalette[Math.abs(id.length) % criticalRoutePalette.length];
    return {
      id,
      title,
      color,
      owner: String(source.owner || fallback.owner || "").trim(),
      responsibleLabel: String(source.responsibleLabel || fallback.responsibleLabel || "").trim(),
      startDate: taskDateInputValue(source.startDate || fallback.startDate || ""),
      dueDate: taskDateInputValue(source.dueDate || fallback.dueDate || ""),
      priority: String(source.priority || fallback.priority || "Media").trim() || "Media",
      createdAt: source.createdAt || fallback.createdAt || new Date().toISOString()
    };
  }

  function getStoredPendingCategories() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PENDING_MANUAL_CATEGORIES_STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.map((category) => normalizePendingCategory(category)).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  function savePendingCategories() {
    try {
      localStorage.setItem(PENDING_MANUAL_CATEGORIES_STORAGE_KEY, JSON.stringify(manualPendingCategories));
    } catch {
      // Las categorias se mantienen en memoria aunque el navegador bloquee localStorage.
    }
  }

  function upsertPendingCategory(category) {
    const normalized = normalizePendingCategory(category);
    if (!normalized) return null;
    const currentIndex = manualPendingCategories.findIndex((item) => item.id === normalized.id);
    if (currentIndex >= 0) {
      manualPendingCategories[currentIndex] = {
        ...manualPendingCategories[currentIndex],
        ...normalized
      };
    } else {
      manualPendingCategories.unshift(normalized);
    }
    savePendingCategories();
    return normalized;
  }

  // ── Listas del tablero ──────────────────────────────────────────────────
  // Una lista es una pestaña mas, hecha a mano: «Cierre de mes», «Pauta», lo que haga
  // falta. Se crea con el boton rojo de la barra, que abre una ventana para ponerle
  // nombre y marcar con que pendientes nace.
  //
  // Donde vive: el catalogo entero en este navegador (igual que las categorias) y, pegada
  // a cada pendiente que la usa, la lista completa (TASK_LIST_INDEX). Esa copia pegada es
  // la que hace que la otra persona vea la pestaña sin tocar la tabla de Supabase: llega
  // con los pendientes, como las categorias. Una lista recien creada y todavia vacia solo
  // se ve aqui hasta que entre el primer pendiente.
  const PENDING_LISTS_STORAGE_KEY = "lr-suite-pending-lists-v1";

  function getStoredPendingLists() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PENDING_LISTS_STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.map((list) => normalizePendingList(list)).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  function savePendingListCatalog() {
    try {
      localStorage.setItem(PENDING_LISTS_STORAGE_KEY, JSON.stringify(pendingListCatalog));
    } catch {
      // Las listas siguen en memoria aunque el navegador bloquee localStorage.
    }
  }

  // Lo guardado aqui mas lo que llega pegado a los pendientes, sin repetir y por antiguedad.
  function pendingLists() {
    const map = new Map();
    pendingListCatalog.forEach((list) => {
      const normalized = normalizePendingList(list);
      if (normalized) map.set(normalized.id, normalized);
    });
    tablero.tareas.forEach((task) => {
      const list = pendingTaskList(task);
      if (list && !map.has(list.id)) map.set(list.id, list);
    });
    return [...map.values()].sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)));
  }

  function pendingListById(id) {
    const listId = String(id || "");
    if (!listId) return null;
    return pendingLists().find((list) => list.id === listId) || null;
  }

  // Crea la lista y mete de una vez los pendientes marcados en la ventana.
  function createPendingList(title, taskIds = []) {
    const nombre = String(title || "").trim();
    if (!nombre) return { estado: "sin-nombre" };
    const existente = pendingLists().find((list) => normalizeText(list.title) === normalizeText(nombre));
    if (existente) return { estado: "repetida", list: existente };
    const list = normalizePendingList({ title: nombre });
    if (!list) return { estado: "sin-nombre" };
    pendingListCatalog = [...pendingListCatalog, list];
    savePendingListCatalog();
    const elegidos = new Set((taskIds || []).map((value) => String(value)));
    let movidos = 0;
    tablero.tareas.forEach((task, index) => {
      if (!Array.isArray(task) || !elegidos.has(taskId(task, index))) return;
      if (!canCurrentUserControlTask(taskId(task, index))) return;
      task[TASK_LIST_INDEX] = list;
      movidos += 1;
    });
    if (movidos) saveTaskState({ reason: "lista-creada" });
    return { estado: "creada", list, movidos };
  }

  // Borrar la lista no borra nada: sus pendientes vuelven a su pestaña de siempre.
  function deletePendingList(listId) {
    const list = pendingListById(listId);
    if (!list) return { estado: "sin-lista" };
    let devueltos = 0;
    tablero.tareas.forEach((task, index) => {
      if (!Array.isArray(task) || pendingTaskList(task)?.id !== list.id) return;
      if (!canCurrentUserControlTask(taskId(task, index))) return;
      task[TASK_LIST_INDEX] = "";
      devueltos += 1;
    });
    pendingListCatalog = pendingListCatalog.filter((item) => item.id !== list.id);
    savePendingListCatalog();
    if (devueltos) saveTaskState({ reason: "lista-borrada" });
    return { estado: "borrada", list, devueltos };
  }

  // Manda un pendiente a una lista, o lo saca de la que tenga con listId vacio.
  function sendPendingTaskToList(taskIdValue, listId) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return { estado: "sin-pendiente" };
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return { estado: "bloqueado" };
    const actual = pendingTaskList(task);
    if (!listId) {
      if (!actual) return { estado: "ya-esta-ahi" };
      task[TASK_LIST_INDEX] = "";
      saveTaskState({ reason: "lista-pendiente" });
      return { estado: "quitado", list: actual };
    }
    const list = pendingListById(listId);
    if (!list) return { estado: "sin-lista" };
    if (actual?.id === list.id) return { estado: "ya-esta-ahi", list };
    task[TASK_LIST_INDEX] = list;
    saveTaskState({ reason: "lista-pendiente" });
    return { estado: "movido", list };
  }

  function openPendingListDialog() {
    dialogoListas.abierto = true;
    dialogoListas.borradorNombre = "";
    dialogoListas.borradorIds = new Set();
    dialogoListas.menuAbiertoId = "";
  }

  function closePendingListDialog() {
    dialogoListas.abierto = false;
    dialogoListas.borradorNombre = "";
    dialogoListas.borradorIds = new Set();
  }

  // Los pendientes que se pueden marcar al crear la lista: los que siguen abiertos.
  function pendingListDialogTasks() {
    return tablero.tareas
      .map((task, index) => ({ task, index, id: taskId(task, index) }))
      .filter(({ task }) => Array.isArray(task) && normalizeText(task[3]) !== "completado");
  }

  function pendingListDialogHtml() {
    if (!dialogoListas.abierto) return "";
    const candidatos = pendingListDialogTasks();
    const filas = candidatos.length
      ? candidatos
          .map(({ task, id }) => {
            const lista = pendingTaskList(task);
            const marcado = dialogoListas.borradorIds.has(id);
            return `<label class="pending-list-option ${marcado ? "checked" : ""}">
                <input type="checkbox" data-pending-list-task="${escapeHtml(id)}" ${marcado ? "checked" : ""} />
                <span class="pending-list-option-title">${escapeHtml(task[0] || "Sin nombre")}</span>
                <span class="pending-list-option-meta">${escapeHtml(lista ? lista.title : pendingBoardViewLabel(pendingTaskView(task)))}</span>
              </label>`;
          })
          .join("")
      : `<p class="pending-list-empty">No hay pendientes abiertos que marcar. La lista se crea vacía y luego le mandas pendientes con el botón de cada uno.</p>`;
    return `
      <div class="pending-list-backdrop" data-pending-list-backdrop>
        <div class="pending-list-dialog" role="dialog" aria-modal="true" aria-labelledby="pendingListDialogTitle">
          <div class="pending-list-dialog-head">
            <h3 id="pendingListDialogTitle">Nueva lista</h3>
            <p>La lista sale como una pestaña más del tablero. Marca con qué pendientes quieres que nazca; después puedes mandarle más.</p>
          </div>
          <label class="pending-list-name">Nombre de la lista
            <input type="text" id="pendingListName" maxlength="${PENDING_LIST_TITLE_LIMIT}" autocomplete="off" placeholder="Cierre de mes" value="${escapeHtml(dialogoListas.borradorNombre)}" />
          </label>
          <div class="pending-list-picker">${filas}</div>
          <div class="pending-list-dialog-actions">
            <span class="pending-list-count">${dialogoListas.borradorIds.size} ${dialogoListas.borradorIds.size === 1 ? "pendiente marcado" : "pendientes marcados"}</span>
            <button class="btn" type="button" data-pending-list-cancel>Cancelar</button>
            <button class="btn primary" type="button" data-pending-list-create>Crear lista</button>
          </div>
        </div>
      </div>`;
  }

  // El boton de la cabecera del pendiente: lo manda a otra pestaña —el «Día a día», los
  // «Proyectos» o una lista—, lo saca de la lista que tenga o abre la ventana para crear
  // una nueva.
  //
  // Las pestañas fijas salen aqui ademas de en el selector de Vista: son el mismo cambio
  // (updatePendingTaskView), pero mandar un proyecto al dia se buscaba al otro extremo de
  // la fila, donde nadie lo encontraba, y desde aqui esta junto al nombre del pendiente.
  function pendingTaskListButtonHtml(task, taskIdValue) {
    const actual = pendingTaskList(task);
    const vistaActual = pendingTaskView(task);
    const lists = pendingLists();
    const abierto = dialogoListas.menuAbiertoId === taskIdValue;
    const fijas = PENDING_BOARD_VIEWS.filter((view) => view.id !== "todos")
      .map(
        (view) =>
          `<button class="pending-list-menu-item ${vistaActual === view.id ? "current" : ""}" type="button" data-pending-view-send="${escapeHtml(taskIdValue)}" data-view-id="${escapeHtml(view.id)}">${escapeHtml(view.label)}</button>`
      )
      .join("");
    const opciones = lists
      .map(
        (list) =>
          `<button class="pending-list-menu-item ${actual?.id === list.id ? "current" : ""}" type="button" data-pending-list-send="${escapeHtml(taskIdValue)}" data-list-id="${escapeHtml(list.id)}">${escapeHtml(list.title)}</button>`
      )
      .join("");
    const menu = abierto
      ? `<div class="pending-list-menu" role="menu">
          <span class="pending-list-menu-head">Mandar a</span>
          ${fijas}
          <span class="pending-list-menu-head separa">Listas</span>
          ${opciones || `<span class="pending-list-menu-empty">Todavía no hay ninguna lista.</span>`}
          ${actual ? `<button class="pending-list-menu-item quitar" type="button" data-pending-list-send="${escapeHtml(taskIdValue)}" data-list-id="">Quitar de «${escapeHtml(actual.title)}»</button>` : ""}
          <button class="pending-list-menu-item nueva" type="button" data-pending-list-new>Crear una lista nueva…</button>
        </div>`
      : "";
    const titulo = actual
      ? `Este pendiente está en la lista «${actual.title}». Pulsa para mandarlo a otra pestaña o sacarlo`
      : `Este pendiente se ve en ${pendingBoardViewLabel(vistaActual) || "el tablero"}. Pulsa para mandarlo a otra pestaña o a una lista`;
    return `<span class="task-list-pick">
        <button class="task-copy task-list-send ${actual ? "has-list" : ""}" type="button" data-pending-list-menu="${escapeHtml(taskIdValue)}" aria-expanded="${abierto ? "true" : "false"}" aria-label="${escapeHtml(titulo)}" title="${escapeHtml(titulo)}">${icons.listMove}</button>
        ${menu}
      </span>`;
  }

  function pendingTaskCategory(task) {
    return normalizePendingCategory(task?.[TASK_CATEGORY_INDEX]);
  }

  function setPendingTaskCategory(task, category) {
    const normalized = normalizePendingCategory(category);
    if (!Array.isArray(task) || !normalized) return null;
    task[TASK_CATEGORY_INDEX] = normalized;
    return normalized;
  }

  // El robot del boton «la estoy haciendo con Claude Code» de cada tarea interna. Cada pieza
  // va suelta (cuerpo, ojos, brazos, antena) porque la animacion mueve cada una por su lado.
  const PENDING_SUBTASK_ROBOT_ICON =
    '<svg class="subtask-robot" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<g class="robot-body">' +
    '<path d="M12 4.2v2.4" />' +
    '<circle class="robot-spark" cx="12" cy="2.8" r="1.5" />' +
    '<path class="robot-arm-left" d="M5.2 12.4H2.6v3.2" />' +
    '<path class="robot-arm-right" d="M18.8 12.4h2.6v3.2" />' +
    '<rect x="4.6" y="6.6" width="14.8" height="13" rx="4.2" />' +
    '<circle class="robot-eye" cx="9.4" cy="12.4" r="1.5" />' +
    '<circle class="robot-eye" cx="14.6" cy="12.4" r="1.5" />' +
    '<path d="M9.8 16.4h4.4" />' +
    "</g>" +
    "</svg>";

  const PENDING_BOARD_VIEW_STORAGE_KEY = "lr-suite-standalone-task-board-view-v1";

  // El catalogo de listas se lee despues de PENDING_BOARD_VIEWS: normalizePendingList lo
  // necesita para no dejar que una lista se llame como una pestaña fija.
  let pendingListCatalog = getStoredPendingLists();

  function pendingBoardViewLabel(viewId) {
    return PENDING_BOARD_VIEWS.find((view) => view.id === viewId)?.label || pendingListById(viewId)?.title || "";
  }

  // Las pestañas que se dibujan: las fijas y, detras, una por cada lista creada a mano.
  function pendingBoardViews() {
    return [...PENDING_BOARD_VIEWS, ...pendingLists().map((list) => ({ id: list.id, label: list.title, list }))];
  }

  function isPendingBoardView(viewId) {
    return PENDING_BOARD_VIEWS.some((view) => view.id === viewId) || Boolean(pendingListById(viewId));
  }

  function getStoredPendingBoardView() {
    try {
      const stored = localStorage.getItem(PENDING_BOARD_VIEW_STORAGE_KEY) || "";
      // Las listas todavia no estan cargadas cuando esto corre, asi que aqui solo se
      // comprueba el formato: la pestaña de una lista borrada se corrige al dibujar.
      return stored ? stored : "todos";
    } catch {
      return "todos";
    }
  }

  function savePendingBoardView(viewId) {
    try {
      localStorage.setItem(PENDING_BOARD_VIEW_STORAGE_KEY, viewId);
    } catch {
      // La pestana elegida se pierde al recargar si el navegador bloquea localStorage.
    }
  }

  // Al pasar el dia, el tablero de «Día a día» se llama como hoy y lo que quedó abierto
  // del dia anterior se marca para que salga en rojo: es lo que se arrastra.
  function rollPendingDayBoards() {
    const tituloHoy = pendingDayTitle();
    if (!tituloHoy) return;
    let cambios = false;
    tablero.tareas.forEach((task, index) => {
      if (!Array.isArray(task)) return;
      if (pendingTaskView(task) !== "dia") return;
      if (task[3] === "Completado") return;
      const anterior = String(task[0] || "").trim();
      if (!isPendingDayTitle(anterior)) return;
      if (normalizeText(anterior) === normalizeText(tituloHoy)) return;
      if (isTaskLockedByOtherUser(taskId(task, index))) return;
      task[0] = tituloHoy;
      pendingSubtasks(task).forEach((subtask) => {
        if (isDailySubtask(subtask)) return;
        if (normalizeText(subtask.status) === "completado") return;
        // Se guarda el dia del que viene la primera vez: lo util es saber desde cuando
        // se arrastra, no el ultimo salto.
        if (subtask.carriedFrom) return;
        subtask.carriedFrom = anterior.slice(0, 40);
        subtask.updatedAt = nextSubtaskStamp(subtask);
      });
      task[TASK_UPDATED_AT_INDEX] = nextTaskStamp(taskEditStamp(task));
      cambios = true;
    });
    if (cambios) saveTaskState({ reason: "dia-a-dia" });
  }

  // manualPendingCategories vive solo en este navegador. Una categoría creada por la otra
  // persona llega pegada a sus tareas, no en esa lista, así que buscarla solo ahí devolvía
  // null: renombrarla fabricaba una categoría nueva con el mismo id y perdía el responsable,
  // y cambiarle el responsable perdía el título. Por eso se busca también dentro de las
  // tareas, que es donde está lo que vino de fuera.
  function pendingCategoryById(id, groups = []) {
    const categoryId = String(id || "");
    if (!categoryId) return null;
    const fromGroup = groups.find((group) => group.category?.id === categoryId)?.category;
    if (fromGroup) return fromGroup;
    const local = manualPendingCategories.find((category) => category.id === categoryId);
    if (local) return local;
    for (const task of tablero.tareas) {
      const category = pendingTaskCategory(task);
      if (category?.id === categoryId) return category;
    }
    return null;
  }

  function renamePendingCategory(categoryId, title) {
    const existente = pendingCategoryById(categoryId);
    // Si no existe, no se inventa: antes se creaba una categoría nueva con ese id y el
    // cambio parecía funcionar hasta que se recargaba.
    if (!existente) return false;
    const category = normalizePendingCategory(existente, { id: categoryId });
    const nextCategory = normalizePendingCategory({ ...category, title });
    if (!nextCategory) return false;
    upsertPendingCategory(nextCategory);
    tablero.tareas.forEach((task) => {
      const taskCategory = pendingTaskCategory(task);
      if (taskCategory?.id === categoryId) task[TASK_CATEGORY_INDEX] = { ...taskCategory, title: nextCategory.title };
    });
    saveTaskState({ reason: "categoria-renombrada" });
    return true;
  }

  function updatePendingCategoryResponsible(categoryId, responsibleLabel) {
    const existente = pendingCategoryById(categoryId);
    if (!existente) return false;
    const category = normalizePendingCategory(existente, { id: categoryId });
    if (!category) return false;
    const nextCategory = upsertPendingCategory({
      ...category,
      responsibleLabel: String(responsibleLabel || "").trim()
    });
    if (!nextCategory) return false;
    tablero.tareas.forEach((task) => {
      const taskCategory = pendingTaskCategory(task);
      if (taskCategory?.id === categoryId) task[TASK_CATEGORY_INDEX] = { ...taskCategory, responsibleLabel: nextCategory.responsibleLabel };
    });
    saveTaskState({ reason: "responsable-categoria" });
    return true;
  }

  function pendingManualCategoryGroups(visibleTasks) {
    const categoryMap = new Map();
    manualPendingCategories.forEach((category) => {
      const normalized = normalizePendingCategory(category);
      if (normalized) categoryMap.set(normalized.id, { category: normalized, tasks: [] });
    });
    visibleTasks.forEach((task) => {
      const category = pendingTaskCategory(task);
      if (!category) return;
      const current = categoryMap.get(category.id) || { category, tasks: [] };
      current.category = { ...current.category, ...category };
      current.tasks.push(task);
      categoryMap.set(category.id, current);
    });
    return [...categoryMap.values()]
      .filter((group) => group.tasks.length || manualPendingCategories.some((category) => category.id === group.category.id))
      .sort((left, right) => String(right.category.createdAt || "").localeCompare(String(left.category.createdAt || "")))
      .map((group) => ({
        category: group.category,
        headingKey: group.category.id,
        heading: group.category.title,
        metaKey: group.category.id,
        meta: pendingCategoryMeta(group.category, group.tasks),
        manualCategory: true,
        tasks: group.tasks
      }));
  }

  function findPendingTaskById(id) {
    const taskIndex = tablero.tareas.findIndex((task, index) => taskId(task, index) === id);
    return {
      task: taskIndex >= 0 ? tablero.tareas[taskIndex] : null,
      taskIndex
    };
  }

  function downloadPendingTaskMarkdown(id) {
    const { task } = findPendingTaskById(id);
    if (!task) return false;
    const slug =
      String(task[0] || "pendiente")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "pendiente";
    const blob = new Blob([pendingTaskToMarkdown(task)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return true;
  }

  function duplicatePendingTask(id) {
    const { task, taskIndex } = findPendingTaskById(id);
    if (!task || taskIndex < 0) return false;
    const now = new Date().toISOString();
    const copy = task.slice();
    copy[0] = `${task[0]} (copia)`;
    copy[3] = "Pendiente";
    copy[6] = generatedTaskId("task");
    copy[7] = now;
    // La copia se queda en la pestana del original, pero escrita: asi no hereda el
    // caracter de tablero fijo y se puede mover a otra vista. Si el original estaba en
    // una lista, la copia entra en la misma, con su propio objeto.
    const listaOriginal = pendingTaskList(task);
    copy[TASK_VIEW_INDEX] = listaOriginal ? pendingTaskStoredView(task) || pendingTaskAutoView(task) : pendingTaskView(task);
    copy[TASK_LIST_INDEX] = listaOriginal ? { ...listaOriginal } : "";
    // La categoria se clona: compartir el objeto con el original haria que
    // cualquier retoque en uno apareciera en el otro.
    if (copy[TASK_CATEGORY_INDEX] && typeof copy[TASK_CATEGORY_INDEX] === "object") {
      copy[TASK_CATEGORY_INDEX] = { ...copy[TASK_CATEGORY_INDEX] };
    }
    copy[TASK_SUBTASKS_INDEX] = pendingSubtasks(task)
      .map((subtask, index) =>
        normalizePendingSubtask({
          ...subtask,
          id: generatedTaskId("subtask"),
          order: index,
          status: "Pendiente",
          completedAt: "",
          completedBy: "",
          createdAt: now,
          updatedAt: now,
          // La copia del pendiente no hereda el enlace con el «Día a día»: dos filas
          // distintas con el mismo syncId se pisarian entre ellas.
          syncId: "",
          syncFromTaskId: "",
          syncFromTitle: ""
        })
      )
      .filter(Boolean);
    // Sin marca propia: saveTaskState le pone la suya al ver que es un pendiente nuevo.
    copy[TASK_UPDATED_AT_INDEX] = 0;
    tablero.tareas.splice(taskIndex + 1, 0, copy);
    saveTaskState({ reason: "pendiente-duplicado" });
    return true;
  }

  function defaultPendingTaskColor(task) {
    const seed = String(task?.[6] || task?.[0] || "pendiente");
    let hash = 0;
    for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
    return criticalRoutePalette[hash % criticalRoutePalette.length];
  }

  function pendingTaskColor(task, criticalRoute = null) {
    const stored = String(task?.[TASK_COLOR_INDEX] || "").toLowerCase();
    if (criticalRoutePalette.includes(stored)) return stored;
    return criticalRoute ? criticalRouteColor(criticalRoute.routeIndex) : defaultPendingTaskColor(task);
  }

  function pendingTaskPaletteHtml(taskIdValue, currentColor) {
    return criticalRoutePalette
      .map(
        (color) => `<button class="critical-route-swatch ${color.toLowerCase() === currentColor ? "active" : ""}" type="button" data-task-color-swatch="${escapeHtml(taskIdValue)}" data-color="${color}" style="--swatch-color:${color}" aria-label="Usar color ${color}"></button>`
      )
      .join("");
  }

  function addPendingTask(form, category = null) {
    const formData = new FormData(form);
    const title = String(formData.get("title") || "").trim();
    const owner = String(formData.get("owner") || "").trim() || currentSuiteUserName();
    const startDate = String(formData.get("startDate") || "").trim() || localDayKey();
    const dueDate = String(formData.get("dueDate") || "").trim();
    const priority = String(formData.get("priority") || "Media").trim() || "Media";

    if (!title) {
      showFormFieldError(form, "title", "Escribe el nombre del pendiente.");
      return false;
    }

    if (dueDate && dueDate < startDate) {
      showFormFieldError(form, "dueDate", "La fecha Fin no puede ser anterior a la de Inicio.");
      return false;
    }

    createPendingTask({ title, owner, startDate, dueDate, priority, category });
    return true;
  }

  const api = {configurar, PENDING_BACKUP_VALIDATION_MS, MAX_LOCAL_PENDING_BACKUPS, CURRENT_PENDING_SCHEMA_VERSION, pendingSessionId, pendingSyncSourceId, mergePendingTaskRecord, mergePendingTaskLists, compactLocalPendingBackup, compactLocalPendingBackups, currentPendingBackup, pendingTasksDigest, saveLocalPendingBackup, recoverLocalPendingBackups, readPendingPresence, mergePendingPresence, currentPendingPresenceEntry, writePendingPresence, pendingScoreForUser, pendingCollaboratorCards, pendingEditorsByTask, pendingSyncStatusInfo, pendingTopActionsHtml, pendingSyncStatusHtml, updatePendingSyncStatusDom, forcePendingSync, setupPendingConnectivityMonitor, pendingTaskNoticeHtml, restorePendingTaskFromButton, PENDING_MANUAL_CATEGORIES_STORAGE_KEY, manualPendingCategories, normalizePendingCategory, getStoredPendingCategories, savePendingCategories, upsertPendingCategory, PENDING_LISTS_STORAGE_KEY, getStoredPendingLists, savePendingListCatalog, pendingLists, pendingListById, createPendingList, deletePendingList, sendPendingTaskToList, openPendingListDialog, closePendingListDialog, pendingListDialogTasks, pendingListDialogHtml, pendingTaskListButtonHtml, pendingTaskCategory, setPendingTaskCategory, PENDING_SUBTASK_ROBOT_ICON, PENDING_BOARD_VIEW_STORAGE_KEY, pendingBoardViewLabel, pendingBoardViews, isPendingBoardView, getStoredPendingBoardView, savePendingBoardView, rollPendingDayBoards, pendingCategoryById, renamePendingCategory, updatePendingCategoryResponsible, pendingManualCategoryGroups, findPendingTaskById, downloadPendingTaskMarkdown, duplicatePendingTask, defaultPendingTaskColor, pendingTaskColor, pendingTaskPaletteHtml, addPendingTask};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesLista = api;
})(typeof window === 'undefined' ? globalThis : window);
