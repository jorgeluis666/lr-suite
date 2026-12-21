(function (root) {
  'use strict';

  // Las operaciones sobre las subtareas de un pendiente: añadir, borrar, renombrar, mover, marcar,
  // reordenar, y el emparejado con el tablero. Salió del index.html sin tocar una sola línea de su
  // cuerpo.
  //
  // Esta es la cuarta tanda, y se cerró con los dos cortes de la tercera. Uno: lo que repinta está
  // atado al marco, así que openSubtaskOwnerSelect, applySubtaskBoardSync, openSubtaskSyncSelect,
  // finishInlineSubtaskEdit y beginSubtaskPointerDrag se quedaron en el index por llamar a
  // tasksModule. Dos, y es el que importa: lo que LEE un «let» que el index reasigna se queda, así
  // que resetDailySubtasks y findSyncedSubtaskPartner se quedaron por leer «tasks». Una copia
  // inyectada de un «let» vivo se congela en el valor que tenía al arrancar, y ese fallo no lo caza
  // ninguna prueba de texto. Ver MODULARIDAD.md.
  //
  // Lo que recibe son 16 nombres: 14 funciones y 2 «const» de arranque. Ninguno es un
  // «let» vivo, a propósito.

  // DEPENDENCIAS IMPLÍCITAS — 34 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 6 módulos:
  //   LRPendientesSubtareas   pendingSubtasks (21 veces), TASK_SUBTASKS_INDEX (21 veces),
  //                           subtaskChecklist (9 veces), generatedTaskId (7 veces),
  //                           isDailySubtask (7 veces), subtaskSyncId (4 veces),
  //                           normalizePendingSubtask (3 veces), taskDateInputValue (3 veces),
  //                           pendingSubtaskBlocks (3 veces),
  //                           flattenPendingSubtaskBlocks (3 veces), normalizeSubtaskProgress,
  //                           safeSubtaskLinkUrl, subtaskLinks, SUBTASK_LINKS_LIMIT,
  //                           normalizeSubtaskLink, subtaskChecklistItemLinks, pendingSubtaskStamp,
  //                           SUBTASK_CHECKLIST_LIMIT, normalizeSubtaskChecklistItem,
  //                           SUBTASK_CHECKLIST_TITLE_LIMIT, taskTimeInputValue, taskTombstones
  //   LRPendientesFormato     taskId (22 veces), isSyncedSubtask (3 veces),
  //                           isSubtaskSyncCopy (3 veces), selectEditableText, showFormFieldError,
  //                           reopenSubtaskProgress, completeSubtaskProgress,
  //                           removeSyncedSubtaskCopy
  //   LRPendientesLista       findPendingTaskById (22 veces)
  //   LRIdentidad             currentSuiteUserName (5 veces)
  //   LRFormato               normalizeText
  //   LRPendientesCronometro  saveTimerState

  let nextTaskStamp = () => {};
  let applySubtaskBoardSync = () => {};
  let syncBoardTargets = () => {};
  let showLiveActivity = () => {};
  let openSubtaskSyncSelect = () => {};
  let canCurrentUserControlTask = () => false;
  let setEditingPresence = () => {};
  let saveTaskState = () => {};
  let findSyncedSubtaskPartner = () => {};
  let SUBTASK_SYNC_FIELDS = [];
  let syncBoardFromDestino = () => {};
  let pendingBoardViewLabel = () => '';
  let TASK_UPDATED_AT_INDEX = -1;
  let taskEditStamp = () => {};
  let ofrecerDeshacer = () => {};
  let restoreDeletedSubtask = () => {};

  function configurar(deps) {
    if (deps.nextTaskStamp !== undefined) nextTaskStamp = deps.nextTaskStamp;
    if (deps.applySubtaskBoardSync !== undefined) applySubtaskBoardSync = deps.applySubtaskBoardSync;
    if (deps.syncBoardTargets !== undefined) syncBoardTargets = deps.syncBoardTargets;
    if (deps.showLiveActivity !== undefined) showLiveActivity = deps.showLiveActivity;
    if (deps.openSubtaskSyncSelect !== undefined) openSubtaskSyncSelect = deps.openSubtaskSyncSelect;
    if (deps.canCurrentUserControlTask !== undefined) canCurrentUserControlTask = deps.canCurrentUserControlTask;
    if (deps.setEditingPresence !== undefined) setEditingPresence = deps.setEditingPresence;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.findSyncedSubtaskPartner !== undefined) findSyncedSubtaskPartner = deps.findSyncedSubtaskPartner;
    if (deps.SUBTASK_SYNC_FIELDS !== undefined) SUBTASK_SYNC_FIELDS = deps.SUBTASK_SYNC_FIELDS;
    if (deps.syncBoardFromDestino !== undefined) syncBoardFromDestino = deps.syncBoardFromDestino;
    if (deps.pendingBoardViewLabel !== undefined) pendingBoardViewLabel = deps.pendingBoardViewLabel;
    if (deps.TASK_UPDATED_AT_INDEX !== undefined) TASK_UPDATED_AT_INDEX = deps.TASK_UPDATED_AT_INDEX;
    if (deps.taskEditStamp !== undefined) taskEditStamp = deps.taskEditStamp;
    if (deps.ofrecerDeshacer !== undefined) ofrecerDeshacer = deps.ofrecerDeshacer;
    if (deps.restoreDeletedSubtask !== undefined) restoreDeletedSubtask = deps.restoreDeletedSubtask;
  }

  // Marca para editar una tarea interna: siempre posterior a la que ya tenia, aunque el reloj de
  // este equipo vaya atrasado respecto del equipo que la creo o la edito antes.
  function nextSubtaskStamp(subtask) {
    return new Date(nextTaskStamp(pendingSubtaskStamp(subtask))).toISOString();
  }

  // ── El boton de compartir de una tarea interna ─────────────────────────
  // Una pulsada hace una de tres cosas, segun lo que tenga sentido en esa fila:
  // quitarla del tablero con el que ya esta compartida, mandarla al unico destino que hay
  // abierto, o preguntar a cual de ellos si alguna vez hubiera mas de uno.
  function handleSubtaskBoardSyncClick(button) {
    const parentTaskId = button.dataset.parentTaskId;
    const subtaskId = button.dataset.subtaskBoardSync;
    const { task } = findPendingTaskById(parentTaskId);
    const subtask = task ? pendingSubtasks(task).find((item) => item.id === subtaskId) : null;
    if (!subtask) return;
    if (isSyncedSubtask(subtask)) {
      applySubtaskBoardSync(parentTaskId, subtaskId);
      return;
    }
    const targets = syncBoardTargets(parentTaskId);
    if (!targets.length) {
      showLiveActivity("No hay ningún tablero ni lista a donde mandar esta tarea.");
      return;
    }
    if (targets.length === 1) {
      applySubtaskBoardSync(parentTaskId, subtaskId, targets[0].key);
      return;
    }
    openSubtaskSyncSelect(button, targets);
  }

  function beginInlineSubtaskEdit(element) {
    const { task, taskIndex } = findPendingTaskById(element.dataset.parentTaskId);
    if (!task || taskIndex < 0) return;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return;
    element.dataset.original = element.textContent.trim();
    element.dataset.cancelEdit = "false";
    element.contentEditable = "true";
    setEditingPresence({
      id: taskId(task, taskIndex),
      title: task[0]
    });
    element.focus();
    selectEditableText(element);
  }

  // El alta de una tarea interna sin formulario: la comparten el tablero y el agente IA.
  // Devuelve la tarea interna creada, o null si el pendiente no existe.
  function createPendingSubtask(taskIdValue, { title, owner, startDate = "", endDate = "" }) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0 || !String(title || "").trim()) return null;
    const subtasks = pendingSubtasks(task);
    // La nueva tarea interna entra primera: toma un orden menor al de la primera actual.
    const firstOrder = Number.isFinite(subtasks[0]?.order) ? subtasks[0].order : 0;
    subtasks.unshift(
      normalizePendingSubtask({
        id: generatedTaskId("subtask"),
        updatedAt: new Date().toISOString(),
        order: subtasks.length ? firstOrder - 1 : 0,
        title,
        owner,
        status: "Pendiente",
        createdAt: new Date().toISOString(),
        startDate,
        endDate
      })
    );
    task[TASK_SUBTASKS_INDEX] = subtasks;
    saveTaskState({ reason: "subtarea-creada" });
    return subtasks[0];
  }

  function addPendingSubtask(taskIdValue, form) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    const formData = new FormData(form);
    const title = String(formData.get("title") || "").trim();
    if (!title) {
      showFormFieldError(form, "title", "Escribe el nombre de la tarea interna.");
      return false;
    }
    return Boolean(
      createPendingSubtask(taskIdValue, {
        title,
        owner: String(formData.get("owner") || "").trim() || task[1] || currentSuiteUserName(),
        startDate: taskDateInputValue(formData.get("startDate")),
        endDate: taskDateInputValue(formData.get("endDate"))
      })
    );
  }

  function togglePendingSubtask(taskIdValue, subtaskId) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return false;
    const completed = normalizeText(subtask.status) === "completado";
    subtask.status = completed ? "Pendiente" : "Completado";
    subtask.completedAt = completed ? "" : new Date().toISOString();
    subtask.completedBy = completed ? "" : currentSuiteUserName();
    subtask.updatedAt = nextSubtaskStamp(subtask);
    // El reloj sigue al check: terminarla lo lleva al 100 % y reabrirla lo devuelve a donde
    // estaba, para no tener una tarea tachada marcando el 40 %.
    if (completed) reopenSubtaskProgress(subtask);
    else completeSubtaskProgress(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    // Una tarea compartida con el «Día a día» se termina una sola vez: la otra fila se
    // tacha sola.
    propagateSubtaskSync(subtask);
    saveTaskState({ reason: "subtarea-actualizada" });
    return true;
  }

  // Convierte una tarea interna en diaria, o la devuelve a normal con el mismo boton.
  // Al anclarla arriba cambia el orden de toda la lista, por eso se renumera al final.
  function togglePendingSubtaskDaily(taskIdValue, subtaskId) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return false;
    // Un seguimiento se dibuja dentro de la fila de su origen: anclarlo lo sacaria de ahi.
    if (subtask.followUpOf) return false;
    subtask.daily = !subtask.daily;
    subtask.updatedAt = nextSubtaskStamp(subtask);
    // La fecha propia de la marca: es la unica forma de saber, al fusionar, que esto fue un
    // clic en el boton y no el arrastre de otra pestaña con el estado viejo.
    subtask.dailyAt = subtask.updatedAt;
    task[TASK_SUBTASKS_INDEX] = subtasks;
    restampPendingSubtaskOrder(pendingSubtasks(task));
    saveTaskState({ reason: "subtarea-diaria" });
    return true;
  }

  // Enciende o apaga el robot de una tarea interna: «esta la estoy haciendo con Claude Code».
  // No cambia nada mas de la tarea; si está compartida con otro tablero, la otra fila
  // enciende el robot tambien, porque es la misma tarea.
  function togglePendingSubtaskClaude(taskIdValue, subtaskId) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return false;
    subtask.claude = !subtask.claude;
    subtask.updatedAt = nextSubtaskStamp(subtask);
    subtask.claudeAt = subtask.updatedAt;
    task[TASK_SUBTASKS_INDEX] = subtasks;
    propagateSubtaskSync(subtask);
    saveTaskState({ reason: "subtarea-claude" });
    return true;
  }

  // Guarda cuánto va de una tarea interna (0-100 %). No la termina ni la mueve: es solo la
  // señal de por dónde va el trabajo. Si la tarea está compartida con otro tablero, la otra
  // fila enseña el mismo reloj, porque es la misma tarea.
  function setPendingSubtaskProgress(taskIdValue, subtaskId, value) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return false;
    const porcentaje = normalizeSubtaskProgress(value);
    // Soltar el deslizador donde ya estaba no es un cambio: no se estampa la tarea.
    if (normalizeSubtaskProgress(subtask.progress) === porcentaje) return false;
    subtask.progress = porcentaje;
    subtask.updatedAt = nextSubtaskStamp(subtask);
    subtask.progressAt = subtask.updatedAt;
    task[TASK_SUBTASKS_INDEX] = subtasks;
    propagateSubtaskSync(subtask);
    saveTaskState({ reason: "subtarea-avance" });
    return true;
  }

  function propagateSubtaskSync(subtask) {
    const syncId = subtaskSyncId(subtask);
    if (!syncId) return false;
    const partner = findSyncedSubtaskPartner(syncId, subtask.id);
    if (!partner) return false;
    let changed = false;
    SUBTASK_SYNC_FIELDS.forEach((field) => {
      if (partner.subtask[field] === subtask[field]) return;
      partner.subtask[field] = subtask[field];
      changed = true;
    });
    // La lista de hitos va aparte de los campos sueltos: dos arrays nunca son iguales
    // con ===, asi que se comparan por contenido y se copia entera.
    const listaPropia = JSON.stringify(subtaskChecklist(subtask));
    if (JSON.stringify(subtaskChecklist(partner.subtask)) !== listaPropia) {
      partner.subtask.checklist = JSON.parse(listaPropia);
      changed = true;
    }
    if (!changed) return false;
    partner.subtask.updatedAt = nextSubtaskStamp(partner.subtask);
    partner.task[TASK_SUBTASKS_INDEX] = partner.subtasks;
    return true;
  }

  // Deja de compartir: se borra la copia y las dos filas pierden la marca. Da igual desde
  // cual de las dos se pulse.
  function unsyncSubtaskPair(entry) {
    const syncId = subtaskSyncId(entry.subtask);
    const partner = findSyncedSubtaskPartner(syncId, entry.subtask.id);
    const copy = isSubtaskSyncCopy(entry.subtask)
      ? entry
      : partner && isSubtaskSyncCopy(partner.subtask)
        ? partner
        : null;
    const origin = copy === entry ? partner : entry;
    if (copy) removeSyncedSubtaskCopy(copy);
    if (origin) {
      origin.subtask.syncId = "";
      origin.subtask.syncFromTaskId = "";
      origin.subtask.syncFromTitle = "";
      origin.subtask.updatedAt = nextSubtaskStamp(origin.subtask);
      origin.task[TASK_SUBTASKS_INDEX] = origin.subtasks;
    }
    return origin?.subtask?.title || entry.subtask.title || "";
  }

  // El boton de la fila. `destino` es la vista a la que se manda («dia»); al
  // quitar no hace falta, porque la pareja se busca por su marca. Devuelve un codigo para
  // que quien llama cuente lo que pasó.
  function toggleSubtaskBoardSync(taskIdValue, subtaskId, destino = "dia") {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return { estado: "sin-tarea" };
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return { estado: "bloqueada" };
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return { estado: "sin-tarea" };
    // Un seguimiento se dibuja dentro de la fila de su origen y una diaria esta anclada:
    // ninguno de los dos se comparte por su cuenta.
    if (subtask.followUpOf || isDailySubtask(subtask)) return { estado: "no-aplica" };
    const entry = { task, taskIdValue: taskId(task, taskIndex), subtask, subtasks };
    const board = syncBoardFromDestino(destino);
    const destinoLabel = board?.label || pendingBoardViewLabel(destino) || "ese tablero";

    if (isSyncedSubtask(subtask)) {
      const partner = findSyncedSubtaskPartner(subtaskSyncId(subtask), subtask.id);
      // Sin pareja la marca quedo huerfana (borraron la otra fila, o cerraron el tablero).
      // La copia se queda como tarea normal; la del origen se vuelve a mandar al tablero
      // elegido, que es lo que se esperaba al pulsar.
      if (partner) {
        if (!canCurrentUserControlTask(partner.taskIdValue)) return { estado: "bloqueada" };
        const titulo = unsyncSubtaskPair(entry);
        saveTimerState({ broadcast: false, shared: false, version: false });
        saveTaskState({ reason: "subtarea-compartida" });
        return { estado: "quitada", titulo };
      }
      if (isSubtaskSyncCopy(subtask)) {
        subtask.syncId = "";
        subtask.syncFromTaskId = "";
        subtask.syncFromTitle = "";
        subtask.updatedAt = nextSubtaskStamp(subtask);
        task[TASK_SUBTASKS_INDEX] = subtasks;
        saveTaskState({ reason: "subtarea-compartida" });
        return { estado: "quitada", titulo: subtask.title };
      }
    }

    if (!board) return { estado: "sin-tablero", destino, destinoLabel };
    if (board.taskIdValue === entry.taskIdValue) return { estado: "ya-esta-ahi", destino, destinoLabel };
    if (!canCurrentUserControlTask(board.taskIdValue)) return { estado: "bloqueada" };
    const syncId = subtaskSyncId(subtask) || generatedTaskId("sync");
    const now = new Date().toISOString();
    const boardSubtasks = pendingSubtasks(board.task);
    // Entra primera, igual que una tarea interna recien escrita.
    const firstOrder = Number.isFinite(boardSubtasks[0]?.order) ? boardSubtasks[0].order : 0;
    const copy = normalizePendingSubtask({
      ...subtask,
      id: generatedTaskId("subtask"),
      order: boardSubtasks.length ? firstOrder - 1 : 0,
      createdAt: now,
      updatedAt: now,
      carriedFrom: "",
      // La copia nace normal: no hereda ni la marca de diaria ni su fecha.
      daily: false,
      dailyAt: "",
      syncId,
      syncFromTaskId: entry.taskIdValue,
      syncFromTitle: String(task[0] || "")
    });
    if (!copy) return { estado: "sin-tarea" };
    boardSubtasks.unshift(copy);
    board.task[TASK_SUBTASKS_INDEX] = boardSubtasks;
    board.task[TASK_UPDATED_AT_INDEX] = nextTaskStamp(taskEditStamp(board.task));
    subtask.syncId = syncId;
    subtask.syncFromTaskId = "";
    subtask.syncFromTitle = "";
    subtask.updatedAt = nextSubtaskStamp(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    saveTaskState({ reason: "subtarea-compartida" });
    return {
      estado: "compartida",
      titulo: subtask.title,
      tablero: String(board.task[0] || ""),
      destino,
      destinoLabel
    };
  }

  function updatePendingSubtaskOwner(taskIdValue, subtaskId, owner) {
    const nextOwner = String(owner || "").trim();
    if (!nextOwner) return false;
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask || subtask.owner === nextOwner) return false;
    subtask.owner = nextOwner;
    // La marca de edicion evita que el responsable viejo de la BBDD pise al nuevo.
    subtask.updatedAt = nextSubtaskStamp(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    propagateSubtaskSync(subtask);
    saveTaskState({ reason: "subtarea-responsable" });
    return true;
  }

  function renamePendingSubtask(taskIdValue, subtaskId, title) {
    const nextTitle = String(title || "").trim();
    if (!nextTitle) return false;
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask || subtask.title === nextTitle) return false;
    // Una tarea diaria esta bloqueada: primero hay que quitarle la marca.
    if (isDailySubtask(subtask)) return false;
    subtask.title = nextTitle;
    // La marca de edicion evita que el nombre viejo de la BBDD pise el nuevo.
    subtask.updatedAt = nextSubtaskStamp(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    propagateSubtaskSync(subtask);
    saveTaskState({ reason: "subtarea-renombrada" });
    return true;
  }

  // Renumera la lista y marca lo que cambio de sitio. Devuelve si hubo algun cambio.
  function restampPendingSubtaskOrder(subtasks) {
    let changed = false;
    subtasks.forEach((subtask, index) => {
      if (subtask.order === index) return;
      subtask.order = index;
      // La marca de edicion evita que el orden viejo de la BBDD pise el nuevo.
      subtask.updatedAt = nextSubtaskStamp(subtask);
      changed = true;
    });
    return changed;
  }

  function movePendingSubtask(taskIdValue, subtaskId, direction) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    // Se mueven bloques, no filas sueltas: un seguimiento viaja con su tarea.
    const blocks = pendingSubtaskBlocks(subtasks);
    const currentIndex = blocks.findIndex((block) => block.subtask.id === subtaskId);
    if (currentIndex < 0) return false;
    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= blocks.length) return false;
    // Las diarias viven ancladas arriba: una normal no las puede pasar, y una diaria
    // no puede bajar al monton. Entre diarias si se pueden ordenar.
    if (isDailySubtask(blocks[currentIndex].subtask) !== isDailySubtask(blocks[targetIndex].subtask)) return false;
    const [moved] = blocks.splice(currentIndex, 1);
    blocks.splice(targetIndex, 0, moved);
    const next = flattenPendingSubtaskBlocks(blocks);
    restampPendingSubtaskOrder(next);
    task[TASK_SUBTASKS_INDEX] = next;
    saveTaskState({ reason: "subtarea-orden" });
    return true;
  }

  // Soltar una tarea interna sobre otra: entra antes o despues de ella segun por
  // que mitad de la fila se solto. Es el mismo orden manual que mueven las flechas.
  function reorderPendingSubtaskByDrop(taskIdValue, sourceId, targetId, direction = "before") {
    if (!sourceId || !targetId || sourceId === targetId) return false;
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const blocks = pendingSubtaskBlocks(subtasks);
    const sourceIndex = blocks.findIndex((block) => block.subtask.id === sourceId);
    if (sourceIndex < 0) return false;
    // Mismo anclaje que con las flechas: soltar una normal sobre una diaria no vale.
    const dropIndex = blocks.findIndex((block) => block.subtask.id === targetId);
    if (dropIndex < 0) return false;
    if (isDailySubtask(blocks[sourceIndex].subtask) !== isDailySubtask(blocks[dropIndex].subtask)) return false;
    const [moved] = blocks.splice(sourceIndex, 1);
    const targetIndex = blocks.findIndex((block) => block.subtask.id === targetId);
    if (targetIndex < 0) {
      blocks.splice(sourceIndex, 0, moved);
      return false;
    }
    blocks.splice(direction === "after" ? targetIndex + 1 : targetIndex, 0, moved);
    const next = flattenPendingSubtaskBlocks(blocks);
    if (!restampPendingSubtaskOrder(next)) return false;
    task[TASK_SUBTASKS_INDEX] = next;
    saveTaskState({ reason: "subtarea-orden" });
    return true;
  }

  function addPendingSubtaskLink(taskIdValue, subtaskId, url, label) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return "sin-tarea";
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return "bloqueada";
    const safeUrl = safeSubtaskLinkUrl(url);
    if (!safeUrl) return "url-invalida";
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return "sin-tarea";
    const links = subtaskLinks(subtask).slice();
    if (links.length >= SUBTASK_LINKS_LIMIT) return "limite";
    if (links.some((link) => link.url === safeUrl)) return "repetido";
    const link = normalizeSubtaskLink({ id: generatedTaskId("link"), url: safeUrl, label });
    if (!link) return "url-invalida";
    links.push(link);
    subtask.links = links;
    // La marca de edicion evita que la version sin el enlace pise a esta al fusionar.
    subtask.updatedAt = nextSubtaskStamp(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    saveTaskState({ reason: "subtarea-enlace" });
    return "ok";
  }

  function deletePendingSubtaskLink(taskIdValue, subtaskId, linkId) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return false;
    const links = subtaskLinks(subtask);
    const next = links.filter((link) => link.id !== linkId);
    if (next.length === links.length) return false;
    subtask.links = next;
    subtask.updatedAt = nextSubtaskStamp(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    saveTaskState({ reason: "subtarea-enlace" });
    return true;
  }

  // ── Los hitos de una tarea interna ──────────────────────────────────────
  // Las cuatro son iguales por dentro: buscan el pendiente, buscan la tarea, tocan su
  // lista y la mandan a la fila compartida si la tarea vive en dos tableros. Un hito no
  // tiene bloqueo propio: manda el del pendiente, igual que los enlaces. Una tarea
  // diaria si deja tocar sus hitos: lo que esta bloqueado en ella es la fila (nombre,
  // orden, borrado), no lo que se hace dentro.
  function findPendingSubtaskForEdit(taskIdValue, subtaskId) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return null;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return null;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return null;
    return { task, subtasks, subtask };
  }

  function savePendingSubtaskChecklist(entry, items) {
    entry.subtask.checklist = items;
    // La marca de edicion evita que la lista vieja de la BBDD pise a esta al fusionar.
    entry.subtask.updatedAt = nextSubtaskStamp(entry.subtask);
    entry.task[TASK_SUBTASKS_INDEX] = entry.subtasks;
    propagateSubtaskSync(entry.subtask);
    saveTaskState({ reason: "subtarea-lista" });
  }

  function addPendingSubtaskChecklistItem(taskIdValue, subtaskId, title) {
    // Esta sí distingue el motivo: es la única con casilla, y la casilla lo dice.
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return "sin-tarea";
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return "bloqueada";
    const entry = findPendingSubtaskForEdit(taskIdValue, subtaskId);
    if (!entry) return "sin-tarea";
    const items = subtaskChecklist(entry.subtask).slice();
    if (items.length >= SUBTASK_CHECKLIST_LIMIT) return "limite";
    const item = normalizeSubtaskChecklistItem({ id: generatedTaskId("hito"), title });
    if (!item) return "vacio";
    items.push(item);
    savePendingSubtaskChecklist(entry, items);
    return "ok";
  }

  function togglePendingSubtaskChecklistItem(taskIdValue, subtaskId, itemId) {
    const entry = findPendingSubtaskForEdit(taskIdValue, subtaskId);
    if (!entry) return false;
    const items = subtaskChecklist(entry.subtask).slice();
    const index = items.findIndex((item) => item.id === itemId);
    if (index < 0) return false;
    const done = !items[index].done;
    items[index] = {
      ...items[index],
      done,
      doneAt: done ? new Date().toISOString() : "",
      doneBy: done ? currentSuiteUserName() : ""
    };
    savePendingSubtaskChecklist(entry, items);
    return true;
  }

  function renamePendingSubtaskChecklistItem(taskIdValue, subtaskId, itemId, title) {
    const nextTitle = String(title || "")
      .trim()
      .slice(0, SUBTASK_CHECKLIST_TITLE_LIMIT);
    // Un hito vacio no se borra al editarlo: el re-render devuelve el nombre anterior.
    if (!nextTitle) return false;
    const entry = findPendingSubtaskForEdit(taskIdValue, subtaskId);
    if (!entry) return false;
    const items = subtaskChecklist(entry.subtask).slice();
    const index = items.findIndex((item) => item.id === itemId);
    if (index < 0 || items[index].title === nextTitle) return false;
    items[index] = { ...items[index], title: nextTitle };
    savePendingSubtaskChecklist(entry, items);
    return true;
  }

  // Soltar un hito sobre otro: entra antes o despues segun por que mitad de la fila se
  // solto, igual que las tareas internas. El orden de la lista es el del array, asi que
  // mover un hito es moverlo de sitio ahi.
  function reorderPendingSubtaskChecklistByDrop(taskIdValue, subtaskId, sourceId, targetId, direction = "before") {
    if (!sourceId || !targetId || sourceId === targetId) return false;
    const entry = findPendingSubtaskForEdit(taskIdValue, subtaskId);
    if (!entry) return false;
    const items = subtaskChecklist(entry.subtask).slice();
    const sourceIndex = items.findIndex((item) => item.id === sourceId);
    if (sourceIndex < 0) return false;
    const [moved] = items.splice(sourceIndex, 1);
    const targetIndex = items.findIndex((item) => item.id === targetId);
    if (targetIndex < 0) return false;
    items.splice(direction === "after" ? targetIndex + 1 : targetIndex, 0, moved);
    savePendingSubtaskChecklist(entry, items);
    return true;
  }

  // El enlace de un hito. Mismas reglas que el de la tarea interna: solo http, https o
  // mailto, sin repetidos y hasta SUBTASK_LINKS_LIMIT por hito.
  function addPendingSubtaskChecklistLink(taskIdValue, subtaskId, itemId, url, label) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return "sin-tarea";
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return "bloqueada";
    const safeUrl = safeSubtaskLinkUrl(url);
    if (!safeUrl) return "url-invalida";
    const entry = findPendingSubtaskForEdit(taskIdValue, subtaskId);
    if (!entry) return "sin-tarea";
    const items = subtaskChecklist(entry.subtask).slice();
    const index = items.findIndex((item) => item.id === itemId);
    if (index < 0) return "sin-tarea";
    const links = subtaskChecklistItemLinks(items[index]).slice();
    if (links.length >= SUBTASK_LINKS_LIMIT) return "limite";
    if (links.some((link) => link.url === safeUrl)) return "repetido";
    const link = normalizeSubtaskLink({ id: generatedTaskId("link"), url: safeUrl, label });
    if (!link) return "url-invalida";
    links.push(link);
    items[index] = { ...items[index], links };
    savePendingSubtaskChecklist(entry, items);
    return "ok";
  }

  function deletePendingSubtaskChecklistLink(taskIdValue, subtaskId, itemId, linkId) {
    const entry = findPendingSubtaskForEdit(taskIdValue, subtaskId);
    if (!entry) return false;
    const items = subtaskChecklist(entry.subtask).slice();
    const index = items.findIndex((item) => item.id === itemId);
    if (index < 0) return false;
    const links = subtaskChecklistItemLinks(items[index]);
    const next = links.filter((link) => link.id !== linkId);
    if (next.length === links.length) return false;
    items[index] = { ...items[index], links: next };
    savePendingSubtaskChecklist(entry, items);
    return true;
  }

  function deletePendingSubtaskChecklistItem(taskIdValue, subtaskId, itemId) {
    const entry = findPendingSubtaskForEdit(taskIdValue, subtaskId);
    if (!entry) return false;
    const items = subtaskChecklist(entry.subtask);
    const next = items.filter((item) => item.id !== itemId);
    if (next.length === items.length) return false;
    savePendingSubtaskChecklist(entry, next);
    return true;
  }

  function updatePendingSubtaskDate(taskIdValue, subtaskId, field, value) {
    if (field !== "startDate" && field !== "endDate") return false;
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return false;
    const nextValue = taskDateInputValue(value);
    if (subtask[field] === nextValue) return false;
    subtask[field] = nextValue;
    if (subtask.startDate && subtask.endDate && subtask.endDate < subtask.startDate) {
      if (field === "startDate") subtask.endDate = subtask.startDate;
      else subtask.startDate = subtask.endDate;
    }
    subtask.updatedAt = nextSubtaskStamp(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    propagateSubtaskSync(subtask);
    saveTaskState({ reason: "subtarea-fechas" });
    return true;
  }

  // Horario de la tarea interna: la hora a la que se trabaja, dentro de la misma casilla
  // del calendario que guarda sus fechas ("de 9:00 a. m. a 12:00 p. m.").
  function updatePendingSubtaskTime(taskIdValue, subtaskId, field, value) {
    if (field !== "startTime" && field !== "endTime") return false;
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const subtask = subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return false;
    const nextValue = taskTimeInputValue(value);
    if (subtask[field] === nextValue) return false;
    subtask[field] = nextValue;
    // Dentro del mismo dia la hora de fin no puede quedar antes de la de inicio; si la
    // tarea cruza la medianoche (fechas distintas) se respeta lo que escribio el usuario.
    const sameDay = !subtask.startDate || !subtask.endDate || subtask.endDate === subtask.startDate;
    if (sameDay && subtask.startTime && subtask.endTime && subtask.endTime < subtask.startTime) {
      if (field === "startTime") subtask.endTime = subtask.startTime;
      else subtask.startTime = subtask.endTime;
    }
    subtask.updatedAt = nextSubtaskStamp(subtask);
    task[TASK_SUBTASKS_INDEX] = subtasks;
    propagateSubtaskSync(subtask);
    saveTaskState({ reason: "subtarea-horario" });
    return true;
  }

  // Tarea de seguimiento: lo que queda por hacer de una tarea interna YA terminada
  // ("revisar actualizacion"). Entra como tarea nueva sin terminar justo debajo de la
  // terminada, con su mismo responsable por defecto, y guarda de cual viene.
  function addPendingSubtaskFollowUp(taskIdValue, subtaskId, title, owner) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return "sin-tarea";
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return "bloqueada";
    const subtasks = pendingSubtasks(task);
    const source = subtasks.find((item) => item.id === subtaskId) || null;
    if (!source) return "sin-tarea";
    if (normalizeText(source.status) !== "completado") return "no-terminada";
    const nextTitle = String(title || "").trim();
    if (!nextTitle) return "sin-titulo";
    const now = new Date().toISOString();
    const followUp = normalizePendingSubtask({
      id: generatedTaskId("subtask"),
      title: nextTitle,
      owner: String(owner || "").trim() || source.owner || task[1] || currentSuiteUserName(),
      status: "Pendiente",
      createdAt: now,
      updatedAt: now,
      followUpOf: source.id,
      followUpTitle: source.title
    });
    if (!followUp) return "sin-titulo";
    // Entra al final del bloque de su origen: detras de los seguimientos que ya tenia,
    // nunca al final de la lista, que es donde iria por no tener orden propio.
    const blocks = pendingSubtaskBlocks(subtasks);
    const block = blocks.find(
      (item) => item.subtask.id === source.id || item.followUps.some((child) => child.id === source.id)
    );
    if (!block) return "sin-tarea";
    block.followUps.push(followUp);
    const next = flattenPendingSubtaskBlocks(blocks);
    restampPendingSubtaskOrder(next);
    task[TASK_SUBTASKS_INDEX] = next;
    saveTaskState({ reason: "subtarea-seguimiento" });
    return "ok";
  }

  function deletePendingSubtask(taskIdValue, subtaskId) {
    const { task, taskIndex } = findPendingTaskById(taskIdValue);
    if (!task || taskIndex < 0) return false;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return false;
    const subtasks = pendingSubtasks(task);
    const removedIndex = subtasks.findIndex((item) => item.id === subtaskId);
    const removed = subtasks[removedIndex];
    // Una tarea diaria no se borra de un clic: primero se le quita la marca.
    if (isDailySubtask(removed)) return false;
    // Compartida con el «Día a día»: se va tambien la otra fila, no queda media tarea
    // enlazada a algo que ya no existe.
    if (isSyncedSubtask(removed)) {
      unsyncSubtaskPair({ task, taskIdValue: taskId(task, taskIndex), subtask: removed, subtasks });
    }
    taskTombstones()[String(subtaskId)] = {
      action: "subtarea-borrada",
      closedAt: Date.now(),
      closedBy: currentSuiteUserName(),
      title: removed?.title || ""
    };
    task[TASK_SUBTASKS_INDEX] = pendingSubtasks(task).filter((subtask) => subtask.id !== subtaskId);
    saveTimerState({ broadcast: false, shared: false, version: false });
    saveTaskState({ reason: "subtarea-borrada" });
    if (removed) offerSubtaskUndo(taskIdValue, removed, removedIndex);
    return true;
  }

  // Deshacer la vuelve a crear con un id nuevo, porque la lapida del id original ya pudo
  // sincronizarse y se fusiona por union.
  //
  // El nombre se queda tal cual: dos pruebas de Pendientes lo sustituyen por un doble para
  // medir el borrado sin pintar nada (tests/pendientes/agente-funciones.mjs y
  // tarea-compartida.mjs). Si algún día se renombra, hay que renombrarlo también ahí.
  function offerSubtaskUndo(parentTaskId, subtask, index) {
    ofrecerDeshacer({
      texto: "Tarea interna borrada",
      alDeshacer: () => restoreDeletedSubtask(parentTaskId, subtask, index)
    });
  }

  const api = {configurar, nextSubtaskStamp, handleSubtaskBoardSyncClick, beginInlineSubtaskEdit, createPendingSubtask, addPendingSubtask, togglePendingSubtask, togglePendingSubtaskDaily, togglePendingSubtaskClaude, setPendingSubtaskProgress, propagateSubtaskSync, unsyncSubtaskPair, toggleSubtaskBoardSync, updatePendingSubtaskOwner, renamePendingSubtask, restampPendingSubtaskOrder, movePendingSubtask, reorderPendingSubtaskByDrop, addPendingSubtaskLink, deletePendingSubtaskLink, findPendingSubtaskForEdit, savePendingSubtaskChecklist, addPendingSubtaskChecklistItem, togglePendingSubtaskChecklistItem, renamePendingSubtaskChecklistItem, reorderPendingSubtaskChecklistByDrop, addPendingSubtaskChecklistLink, deletePendingSubtaskChecklistLink, deletePendingSubtaskChecklistItem, updatePendingSubtaskDate, updatePendingSubtaskTime, addPendingSubtaskFollowUp, deletePendingSubtask, offerSubtaskUndo};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesOperaciones = api;
})(typeof window === 'undefined' ? globalThis : window);
