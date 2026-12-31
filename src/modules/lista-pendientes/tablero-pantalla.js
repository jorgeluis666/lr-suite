(function (root) {
  'use strict';

  // La pantalla del tablero de Pendientes: la última de las trece, y la que más tardó.
  //
  // No salió antes porque reasignaba tres «let» que alguien de fuera leía. Las tandas 53 y 54 se
  // llevaron a esos lectores —el orden del tablero y la pantalla de las subtareas—, y con ellos
  // el motivo: ahora los tres viajan dentro y nadie los echa de menos. No hizo falta agrupar
  // nada; hizo falta vaciar alrededor. Ver MODULARIDAD.md.
  //
  // Recibe 16 nombres: cuatro objetos de estado que se MUTAN (state, tablero, taskTimer,
  // editingState), dos constantes de arranque y diez funciones del marco. Ningún «let» que este
  // archivo reasigne, que es justo lo que lo tuvo fuera hasta ahora.
  // DEPENDENCIAS IMPLÍCITAS — 161 nombres que este archivo usa sin declararlos y sin recibirlos
  // por configurar(). No llegan por ningún cable visible: el index.html los declara con «const» al
  // desestructurar los módulos, y un const de nivel superior vive en el ámbito global léxico, que
  // la cadena de ámbitos de este IIFE alcanza. NO están en window, así que no se ven con window.X.
  // Copiar este archivo a otro proyecto sin llevarse lo de abajo da ReferenceError AL LLAMAR a la
  // función que los usa, no al cargar: el fallo queda callado hasta que alguien abre el tablero.
  //
  // Son muchos porque esto es el tablero: dibuja cada tarea con lo que trece módulos saben de ella.
  // La cifra no es deuda, es la medida de la pantalla; lo que sí sería deuda es que creciera sin
  // que nadie lo notara, y para eso está la guarda de tests/dependencias.
  // Para llevarse este archivo hay que llevarse también estos 14 módulos:
  //   LRPendientesFormato           beginRouteHeadingEdit (1 vez), beginRouteResponsibleEdit (1 vez),
  //                                 captureNewTaskDraft (1 vez), collapseOpenSubtaskDates (1 vez),
  //                                 collapseOpenSubtaskProgress (1 vez), criticalRouteHeadingKey (4 veces),
  //                                 daysSinceTaskStart (1 vez), esProblemaDeSincronizacion (1 vez),
  //                                 focusSubtaskChecklistInput (3 veces),
  //                                 focusSubtaskChecklistLinkInput (2 veces),
  //                                 focusSubtaskFollowUpInput (1 vez), focusSubtaskLinkInput (2 veces),
  //                                 formatTimer (3 veces), hayEdicionEnCurso (2 veces),
  //                                 isPendingTaskViewFixed (2 veces), paintSubtaskGauge (2 veces),
  //                                 parseTimerDuration (2 veces), pendingTaskIsOverdue (1 vez),
  //                                 pendingTaskMatchesOwnerFilter (1 vez), restoreNewTaskDraft (1 vez),
  //                                 selectEditableText (2 veces), setSubtaskChecklistExpanded (2 veces),
  //                                 setSubtaskChecklistLinksExpanded (3 veces),
  //                                 setSubtaskFollowUpExpanded (3 veces), setSubtaskLinksExpanded (3 veces),
  //                                 setSubtaskProgressExpanded (1 vez), setSubtasksExpanded (4 veces),
  //                                 showFormFieldError (4 veces), taskCreatedAt (1 vez), taskId (18 veces),
  //                                 taskLiveEditHtml (1 vez), taskMatchesMonth (1 vez),
  //                                 taskOwnerOptionsHtml (2 veces), taskPriorityWeight (2 veces),
  //                                 taskSortDateValue (2 veces), wireNewTaskDateSync (1 vez)
  //   LRPendientesLista             addPendingTask (2 veces), closePendingListDialog (4 veces),
  //                                 createPendingList (1 vez), deletePendingList (1 vez),
  //                                 downloadPendingTaskMarkdown (1 vez), duplicatePendingTask (1 vez),
  //                                 findPendingTaskById (2 veces), forcePendingSync (2 veces),
  //                                 normalizePendingCategory (2 veces), openPendingListDialog (1 vez),
  //                                 pendingBoardViewLabel (4 veces), pendingBoardViews (1 vez),
  //                                 pendingCategoryById (1 vez), pendingEditorsByTask (1 vez),
  //                                 pendingListById (2 veces), pendingListDialogHtml (1 vez),
  //                                 pendingManualCategoryGroups (1 vez), pendingSyncStatusInfo (1 vez),
  //                                 pendingTaskColor (2 veces), pendingTaskListButtonHtml (1 vez),
  //                                 pendingTaskNoticeHtml (1 vez), pendingTaskPaletteHtml (1 vez),
  //                                 renamePendingCategory (1 vez), restorePendingTaskFromButton (1 vez),
  //                                 rollPendingDayBoards (1 vez), savePendingBoardView (3 veces),
  //                                 sendPendingTaskToList (1 vez), updatePendingCategoryResponsible (1 vez),
  //                                 updatePendingSyncStatusDom (2 veces), writePendingPresence (1 vez)
  //   LRPendientesSubtareas         PENDING_BOARD_VIEW_IDS (1 vez), TASK_LIST_INDEX (2 veces),
  //                                 TASK_VIEW_INDEX (1 vez), pendingSubtasks (1 vez),
  //                                 pendingTaskView (8 veces), setSubtaskDatesExpanded (1 vez),
  //                                 subtaskChecklistErrorMessage (1 vez), subtaskChecklistExpanded (1 vez),
  //                                 subtaskChecklistLinkErrorMessage (1 vez),
  //                                 subtaskChecklistLinksExpanded (1 vez), subtaskDatesEditorDone (2 veces),
  //                                 subtaskDatesExpanded (1 vez), subtaskFollowUpErrorMessage (1 vez),
  //                                 subtaskFollowUpExpanded (1 vez), subtaskLinkErrorMessage (1 vez),
  //                                 subtaskLinksExpanded (1 vez), subtaskMatchesOwnerFilter (1 vez),
  //                                 subtaskProgressExpanded (1 vez), taskDateInputValue (7 veces)
  //   LRPendientesOperaciones       addPendingSubtask (1 vez), addPendingSubtaskChecklistItem (1 vez),
  //                                 addPendingSubtaskChecklistLink (1 vez), addPendingSubtaskFollowUp (1 vez),
  //                                 addPendingSubtaskLink (1 vez), beginInlineSubtaskEdit (1 vez),
  //                                 deletePendingSubtask (1 vez), deletePendingSubtaskChecklistItem (1 vez),
  //                                 deletePendingSubtaskChecklistLink (1 vez),
  //                                 deletePendingSubtaskLink (1 vez), handleSubtaskBoardSyncClick (1 vez),
  //                                 movePendingSubtask (1 vez), setPendingSubtaskProgress (1 vez),
  //                                 togglePendingSubtask (1 vez), togglePendingSubtaskChecklistItem (1 vez),
  //                                 togglePendingSubtaskClaude (1 vez), togglePendingSubtaskDaily (1 vez),
  //                                 updatePendingSubtaskDate (1 vez), updatePendingSubtaskTime (1 vez)
  //   LRPendientesCronometro        activeTimerEntry (2 veces), activeTimerWorkerName (4 veces),
  //                                 beginTaskTimerDurationEdit (1 vez), clearCurrentUserActiveTimers (1 vez),
  //                                 currentUserOwnsActiveTimer (2 veces), ensureTaskTimerInterval (1 vez),
  //                                 finalizeTaskTimer (1 vez), forceUnlockTaskTimer (2 veces),
  //                                 isTaskLockedByOtherUser (1 vez), pruneActiveTimersByUser (2 veces),
  //                                 saveTimerState (2 veces), syncLegacyActiveTimerFields (3 veces),
  //                                 taskTimerKeyForId (1 vez), taskTimerUiSignature (1 vez),
  //                                 timerSecondsForTask (4 veces)
  //   LRPendientesOrden             beginTaskPointerDrag (2 veces), compareTasksByManualOrder (1 vez),
  //                                 criticalRouteColor (1 vez), criticalRouteHeading (2 veces),
  //                                 criticalTaskRouteMap (1 vez), ensureTaskManualOrder (1 vez),
  //                                 moveTaskWithArrow (1 vez), responsibleSummaryForTasks (2 veces),
  //                                 setCriticalRouteHeading (1 vez), setCriticalRouteResponsible (1 vez),
  //                                 suggestedCriticalRoutes (1 vez), taskManualOrder (1 vez)
  //   LRPendientesSubtareasPantalla beginChecklistPointerDrag (1 vez), beginSubtaskPointerDrag (1 vez),
  //                                 finishInlineSubtaskEdit (1 vez), openSubtaskOwnerSelect (2 veces),
  //                                 pendingSubtasksContent (1 vez), resetDailySubtasks (1 vez)
  //   LRIdentidad                   currentSuiteUserIsSuperadmin (1 vez), currentSuiteUserKey (1 vez),
  //                                 currentSuiteUserName (2 veces), hasSuiteAccess (1 vez),
  //                                 isSameSuitePerson (3 veces), suitePendingOwnerName (1 vez)
  //   LRFechas                      localDayKey (3 veces), localMonthKey (3 veces), suiteMonthLabels (1 vez)
  //   LRPendientesAgente            agenteUI (1 vez), tasksAgenteResolverPendiente (1 vez)
  //   LRFormato                     escapeHtml (26 veces), normalizeText (3 veces)
  //   LRIconos                      icons (12 veces)
  //   LRAcceso                      panelSuite (1 vez)
  //   LRPendientesSincronizacion    publishSharedTimerState (1 vez)
  //
  // Y estas ocho no son de ningún módulo: las declara el propio index.html y llegan igual, por el
  // mismo ámbito global léxico. Se quedan allí a propósito —tres son del histórico de completadas
  // y una del dock del agente— así que al copiar este archivo hay que llevarse también su código:
  //   agenteAbrir, badge, completeTask, editableTaskBadge, moveTaskToCompleted,
  //   notifyTaskAssignment, openCompletedTaskHistory, tareaDelCampo

  let state = {active: "", taskView: "", taskMonth: "", taskOwner: ""};
  let tablero = {tareas: [], completadas: [], version: 0};
  let taskTimer = {activeById: {}, tombstonesById: {}, startedAt: null, elapsedById: {}, elapsedEditedAt: {}};
  let editingState = {};
  let criticalRoutePalette = [];
  let TASK_COLOR_INDEX = 10;
  let showLiveActivity = () => {};
  let setEditingPresence = () => {};
  let saveTaskState = () => {};
  let canCurrentUserControlTask = () => true;
  let updateTaskTimerDom = () => {};
  let salirSuave = () => {};
  let renderPresenceFromSync = () => {};
  let updateLiveActivityNotice = () => {};
  let shell = () => "";
  let header = () => "";

  function configurar(deps = {}) {
    if (deps.state !== undefined) state = deps.state;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.taskTimer !== undefined) taskTimer = deps.taskTimer;
    if (deps.editingState !== undefined) editingState = deps.editingState;
    if (deps.criticalRoutePalette !== undefined) criticalRoutePalette = deps.criticalRoutePalette;
    if (deps.TASK_COLOR_INDEX !== undefined) TASK_COLOR_INDEX = deps.TASK_COLOR_INDEX;
    if (deps.showLiveActivity !== undefined) showLiveActivity = deps.showLiveActivity;
    if (deps.setEditingPresence !== undefined) setEditingPresence = deps.setEditingPresence;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.canCurrentUserControlTask !== undefined) canCurrentUserControlTask = deps.canCurrentUserControlTask;
    if (deps.updateTaskTimerDom !== undefined) updateTaskTimerDom = deps.updateTaskTimerDom;
    if (deps.salirSuave !== undefined) salirSuave = deps.salirSuave;
    if (deps.renderPresenceFromSync !== undefined) renderPresenceFromSync = deps.renderPresenceFromSync;
    if (deps.updateLiveActivityNotice !== undefined) updateLiveActivityNotice = deps.updateLiveActivityNotice;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.header !== undefined) header = deps.header;
  }

  // Los meses de Pendientes: desde el más antiguo que tenga una tarea o una completada hasta
  // medio año por delante, porque el panel se usa para planificar con fecha futura.
  function taskMonthOptions() {
    const extras = [state.taskMonth];
    tablero.tareas.forEach((task) => {
      extras.push(localMonthKey(taskDateInputValue(task[5]) || ""));
      extras.push(localMonthKey(taskDateInputValue(task[2]) || ""));
    });
    tablero.completadas.forEach((task) => {
      extras.push(localMonthKey(task?.completedAt || ""));
    });
    return suiteMonthLabels(extras.filter(Boolean), 6);
  }

  let lastTasksRenderSignature = "";

  function editableTaskBadgeHtml(index, field, value, options, locked = false, extraClass = "") {
    if (locked) return badge(value, extraClass);
    return editableTaskBadge(index, field, value, options, extraClass);
  }

  function tasksRenderSignature() {
    return JSON.stringify([
      tablero.tareas,
      tablero.completadas,
      taskTimerUiSignature(),
      state.taskOwner,
      state.taskStatus,
      state.taskPriority,
      state.taskMonth,
      state.taskView,
      state.completedHistoryView
    ]);
  }

  // Queda un redibujo a medias esperando a que la persona suelte el campo.
  let tasksRerenderPending = false;

  let salidaDeFocoLista = false;

  function escucharSalidaDeFoco() {
    if (salidaDeFocoLista) return;
    salidaDeFocoLista = true;
    // Un solo oyente para todo el documento: el focusout no dice todavía quién recibe el
    // foco, así que se mira en el siguiente ciclo.
    document.addEventListener("focusout", () => {
      window.setTimeout(() => {
        if (!tasksRerenderPending || hayEdicionEnCurso()) return;
        renderTasksIfActive();
      }, 0);
    });
  }

  function renderTasksIfActive() {
    if (state.active !== "tasks" || !hasSuiteAccess()) return;
    escucharSalidaDeFoco();
    pruneActiveTimersByUser();
    syncLegacyActiveTimerFields();
    const nextSignature = tasksRenderSignature();
    if (document.querySelector(".task-module") && nextSignature === lastTasksRenderSignature) {
      renderPresenceFromSync();
      updateTaskTimerDom();
      updateLiveActivityNotice();
      updatePendingSyncStatusDom();
      return;
    }
    // Hay cambios de verdad, pero alguien está escribiendo: se anota y se espera. Mientras
    // tanto se refresca lo que no destruye nada —presencia, cronómetro y estado de la BBDD—,
    // así la pantalla no se queda congelada del todo.
    if (hayEdicionEnCurso()) {
      tasksRerenderPending = true;
      renderPresenceFromSync();
      updateTaskTimerDom();
      updatePendingSyncStatusDom();
      return;
    }
    const draft = captureNewTaskDraft();
    tasksModule();
    restoreNewTaskDraft(draft);
    tasksRerenderPending = false;
  }

  function finishTaskTimerDurationEdit(element, cancel = false) {
    if (element.dataset.timerEditing !== "true") return;
    const id = element.dataset.timerValue;
    const original = element.dataset.timerOriginal || "00:00:00";
    const duration = cancel ? parseTimerDuration(original) : parseTimerDuration(element.textContent);
    if (duration === null) {
      window.alert("Ingresa la duración en formato HH:MM:SS.");
      element.focus();
      selectEditableText(element);
      return;
    }
    element.contentEditable = "false";
    delete element.dataset.timerEditing;
    delete element.dataset.timerOriginal;
    if (!cancel) {
      taskTimer.elapsedById[id] = duration;
      taskTimer.elapsedEditedAt = taskTimer.elapsedEditedAt || {};
      taskTimer.elapsedEditedAt[id] = Date.now();
      delete taskTimer.presetById[id];
      delete taskTimer.durationById[id];
      saveTimerState();
    }
    tasksModule();
  }

  function toggleTaskTimer(id) {
    const existingEntry = activeTimerEntry(id);
    if (existingEntry && !currentUserOwnsActiveTimer(id)) {
      window.alert(`${activeTimerWorkerName(id)} esta trabajando esta tarea. Espera a que finalice su timer.`);
      return;
    }
    if (existingEntry) {
      finalizeTaskTimer(id);
    } else {
      delete taskTimer.presetById[id];
      delete taskTimer.durationById[id];
      clearCurrentUserActiveTimers();
      syncLegacyActiveTimerFields();
      taskTimer.activeTaskId = id;
      taskTimer.activeUserKey = currentSuiteUserKey();
      taskTimer.activeUserName = currentSuiteUserName();
      taskTimer.startedAt = Date.now();
      const taskIndex = tablero.tareas.findIndex((task, index) => taskId(task, index) === id);
      taskTimer.activeById[id] = {
        taskCreatedAt: tablero.tareas[taskIndex] ? taskCreatedAt(tablero.tareas[taskIndex]) : "",
        taskOwner: tablero.tareas[taskIndex]?.[1] || "",
        taskTitle: tablero.tareas[taskIndex]?.[0] || "",
        userKey: taskTimer.activeUserKey,
        userName: taskTimer.activeUserName,
        startedAt: taskTimer.startedAt
      };
      const timerKey = taskTimerKeyForId(id, taskTimer.activeById[id]);
      if (timerKey) taskTimer.activeByKey[timerKey] = taskTimer.activeById[id];
      if (tablero.tareas[taskIndex]) tablero.tareas[taskIndex][3] = "En proceso";
      saveTaskState();
      saveTimerState();
      ensureTaskTimerInterval();
      publishSharedTimerState();
    }
    updateTaskTimerDom();
  }

  function beginInlineTaskEdit(element) {
    const { task, index } = tareaDelCampo(element);
    if (task && !canCurrentUserControlTask(taskId(task, index))) return;
    element.dataset.original = element.textContent.trim();
    element.dataset.cancelEdit = "false";
    element.contentEditable = "true";
    if (task) {
      setEditingPresence({
        id: taskId(task, index),
        title: task[0]
      });
    }
    element.focus();
    selectEditableText(element);
  }

  function openTaskBadgeSelect(element) {
    const field = Number(element.dataset.field);
    const { task, index, id: idDeLaTarea } = tareaDelCampo(element);
    if (!task) return;
    if (!canCurrentUserControlTask(taskId(task, index))) return;

    const options = String(element.dataset.options || "")
      .split("|")
      .filter(Boolean)
      .map((option) => decodeURIComponent(option));
    const select = document.createElement("select");
    select.className = "badge-select";
    select.dataset.index = String(index);
    select.dataset.field = String(field);
    options.forEach((option) => {
      const item = document.createElement("option");
      item.value = option;
      item.textContent = option;
      select.appendChild(item);
    });
    select.value = task[field] || element.textContent.trim();
    setEditingPresence({ id: taskId(task, index), title: task[0] });

    const closeWithoutChange = () => {
      setEditingPresence(null);
      tasksModule();
    };

    select.addEventListener("change", () => {
      // Se vuelve a resolver por id: entre abrir el desplegable y elegir una opción puede
      // haber llegado un cambio del otro usuario y la posición ya no sirve.
      const actual = findPendingTaskById(idDeLaTarea);
      if (!actual.task) {
        setEditingPresence(null);
        showLiveActivity("Ese pendiente ya no está, así que el cambio no se guardó.");
        tasksModule();
        return;
      }
      if (field === 3 && normalizeText(select.value) === "completado") {
        setEditingPresence(null);
        completeTask(idDeLaTarea);
        tasksModule();
        return;
      }
      actual.task[field] = select.value;
      setEditingPresence(null);
      saveTaskState();
      tasksModule();
    });
    select.addEventListener("blur", closeWithoutChange);
    select.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeWithoutChange();
      }
      if (event.key === "Enter") {
        event.preventDefault();
        select.dispatchEvent(new Event("change"));
      }
    });

    element.replaceWith(select);
    select.focus();
  }

  function updatePendingTaskOwner(index, owner) {
    const task = tablero.tareas[index];
    if (!task || !owner || !canCurrentUserControlTask(taskId(task, index))) {
      tasksModule();
      return;
    }
    if (isSameSuitePerson(task[1], owner)) return;
    task[1] = owner;
    saveTaskState();
    notifyTaskAssignment(task, taskId(task, index), owner);
    tasksModule();
  }

  function finishInlineTaskEdit(element) {
    if (element.contentEditable !== "true") return;
    const field = Number(element.dataset.field);
    const { task, index } = tareaDelCampo(element);
    // La tarea desapareció mientras se escribía (la cerró el otro usuario, o se borró): se
    // sale sin guardar. Antes se escribía igual, en la tarea que hubiera caído en esa
    // posición.
    if (!task) {
      element.contentEditable = "false";
      delete element.dataset.original;
      delete element.dataset.cancelEdit;
      setEditingPresence(null);
      showLiveActivity("Ese pendiente ya no está, así que el cambio no se guardó.");
      tasksModule();
      return;
    }
    if (!canCurrentUserControlTask(taskId(task, index))) {
      element.contentEditable = "false";
      setEditingPresence(null);
      tasksModule();
      return;
    }
    const fallback = element.dataset.original || "";
    const previousValue = task[field] || "";
    const canceled = element.dataset.cancelEdit === "true";
    const nextValue =
      canceled ? fallback : element.textContent.trim();

    if (nextValue) {
      task[field] = nextValue;
    }

    element.contentEditable = "false";
    delete element.dataset.original;
    delete element.dataset.cancelEdit;
    setEditingPresence(null);
    saveTaskState();
    if (
      field === 1 &&
      nextValue &&
      !canceled &&
      !isSameSuitePerson(previousValue, nextValue)
    ) {
      notifyTaskAssignment(task, taskId(task, index), nextValue);
    }
    tasksModule();
  }

  function finishRouteHeadingEdit(element) {
    if (element.contentEditable !== "true") return;
    const key = element.dataset.routeHeadingKey;
    const categoryId = element.dataset.pendingCategoryId;
    const fallback = element.dataset.original || "";
    const canceled = element.dataset.cancelEdit === "true";
    const nextValue = canceled ? fallback : element.textContent.trim();
    element.contentEditable = "false";
    delete element.dataset.original;
    delete element.dataset.cancelEdit;
    if (!canceled) {
      if (categoryId) renamePendingCategory(categoryId, nextValue);
      else setCriticalRouteHeading(key, nextValue);
    }
    tasksModule();
  }

  function finishRouteResponsibleEdit(element) {
    if (element.contentEditable !== "true") return;
    const key = element.dataset.routeResponsibleKey;
    const categoryId = element.dataset.pendingCategoryId;
    const fallback = element.dataset.original || "";
    const canceled = element.dataset.cancelEdit === "true";
    const nextValue = canceled ? fallback : element.textContent.trim();
    element.contentEditable = "false";
    delete element.dataset.original;
    delete element.dataset.cancelEdit;
    if (!canceled) {
      if (categoryId) updatePendingCategoryResponsible(categoryId, nextValue);
      else setCriticalRouteResponsible(key, nextValue);
    }
    tasksModule();
  }

  function deleteTask(id) {
    return moveTaskToCompleted(id, "eliminada");
  }

  function handleTaskModuleClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const historyButton = target.closest("[data-open-completed-history]");
    const undoButton = target.closest("[data-undo-completed-task]");
    if (historyButton || undoButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      dialogoListas.menuAbiertoId = "";
      document.querySelectorAll(".pending-list-menu").forEach((menu) => menu.remove());
      if (historyButton) openCompletedTaskHistory();
      else void restorePendingTaskFromButton(undoButton, undoButton.dataset.undoCompletedTask);
      return;
    }

    // Las fechas de una tarea interna se pliegan en cuanto se trabaja en otro sitio: lo que
    // quedo puesto ya se lee en sus pastillas.
    collapseOpenSubtaskDates(target.closest(".task-subtask-dates"));
    collapseOpenSubtaskProgress(target.closest(".task-subtask-progress"));

    // El menú de listas se cierra, y la papelera se desarma, al tocar otra cosa del tablero.
    if (dialogoListas.borrarArmadoId && !target.closest("[data-board-list-delete]")) {
      dialogoListas.borrarArmadoId = "";
    }
    if (dialogoListas.menuAbiertoId && !target.closest(".task-list-pick")) {
      dialogoListas.menuAbiertoId = "";
      tasksModule();
      return;
    }

    const agentTaskButton = target.closest("[data-agente-tarea]");
    if (agentTaskButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      void tasksAgenteResolverPendiente(agentTaskButton.dataset.agenteTarea);
      return;
    }

    const agentButton = target.closest("[data-agente-abrir]");
    if (agentButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      agenteAbrir(!agenteUI.abierto);
      return;
    }

    const syncButton = target.closest("[data-force-pending-sync]");
    if (syncButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      forcePendingSync();
      return;
    }

    const unlockButton = target.closest("[data-force-unlock-task]");
    if (unlockButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const id = unlockButton.dataset.forceUnlockTask;
      const workerName = activeTimerWorkerName(id);
      if (
        window.confirm(
          `¿Destrabar esta tarea? Se pausará el timer de ${workerName} y su tiempo quedará guardado.`
        )
      ) {
        forceUnlockTaskTimer(id);
        tasksModule();
      }
      return;
    }

    const timerButton = target.closest("[data-timer-toggle]");
    if (timerButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      toggleTaskTimer(timerButton.dataset.timerToggle);
      return;
    }

    const subtaskMoveButton = target.closest("[data-subtask-move]");
    if (subtaskMoveButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (
        movePendingSubtask(
          subtaskMoveButton.dataset.parentTaskId,
          subtaskMoveButton.dataset.subtaskMove,
          subtaskMoveButton.dataset.subtaskMoveDirection
        )
      ) {
        tasksModule();
      }
      return;
    }

    const subtaskChecklistToggle = target.closest("[data-subtask-checklist-toggle]");
    if (subtaskChecklistToggle) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = subtaskChecklistToggle.dataset.parentTaskId;
      const subtaskId = subtaskChecklistToggle.dataset.subtaskChecklistToggle;
      const expanded = !subtaskChecklistExpanded(parentTaskId, subtaskId);
      setSubtaskChecklistExpanded(parentTaskId, subtaskId, expanded);
      tasksModule();
      if (expanded) focusSubtaskChecklistInput(parentTaskId, subtaskId);
      return;
    }

    const subtaskChecklistCheck = target.closest("[data-subtask-checklist-check]");
    if (subtaskChecklistCheck) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (
        togglePendingSubtaskChecklistItem(
          subtaskChecklistCheck.dataset.parentTaskId,
          subtaskChecklistCheck.dataset.subtaskId,
          subtaskChecklistCheck.dataset.subtaskChecklistCheck
        )
      ) {
        tasksModule();
      }
      return;
    }

    const subtaskChecklistDelete = target.closest("[data-subtask-checklist-delete]");
    if (subtaskChecklistDelete) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = subtaskChecklistDelete.dataset.parentTaskId;
      const subtaskId = subtaskChecklistDelete.dataset.subtaskId;
      if (
        deletePendingSubtaskChecklistItem(
          parentTaskId,
          subtaskId,
          subtaskChecklistDelete.dataset.subtaskChecklistDelete
        )
      ) {
        tasksModule();
        focusSubtaskChecklistInput(parentTaskId, subtaskId);
      }
      return;
    }

    const checklistLinkToggle = target.closest("[data-subtask-checklist-link-toggle]");
    if (checklistLinkToggle) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = checklistLinkToggle.dataset.parentTaskId;
      const subtaskId = checklistLinkToggle.dataset.subtaskId;
      const itemId = checklistLinkToggle.dataset.subtaskChecklistLinkToggle;
      const expanded = !subtaskChecklistLinksExpanded(parentTaskId, subtaskId, itemId);
      setSubtaskChecklistLinksExpanded(parentTaskId, subtaskId, itemId, expanded);
      tasksModule();
      if (expanded) focusSubtaskChecklistLinkInput(parentTaskId, subtaskId, itemId);
      return;
    }

    const checklistLinkDelete = target.closest("[data-subtask-checklist-link-delete]");
    if (checklistLinkDelete) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = checklistLinkDelete.dataset.parentTaskId;
      const subtaskId = checklistLinkDelete.dataset.subtaskId;
      const itemId = checklistLinkDelete.dataset.checklistItemId;
      if (
        deletePendingSubtaskChecklistLink(
          parentTaskId,
          subtaskId,
          itemId,
          checklistLinkDelete.dataset.subtaskChecklistLinkDelete
        )
      ) {
        tasksModule();
        focusSubtaskChecklistLinkInput(parentTaskId, subtaskId, itemId);
      }
      return;
    }

    const subtaskLinkToggle = target.closest("[data-subtask-link-toggle]");
    if (subtaskLinkToggle) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = subtaskLinkToggle.dataset.parentTaskId;
      const subtaskId = subtaskLinkToggle.dataset.subtaskLinkToggle;
      const expanded = !subtaskLinksExpanded(parentTaskId, subtaskId);
      setSubtaskLinksExpanded(parentTaskId, subtaskId, expanded);
      tasksModule();
      if (expanded) focusSubtaskLinkInput(parentTaskId, subtaskId);
      return;
    }

    const subtaskLinkDeleteButton = target.closest("[data-subtask-link-delete]");
    if (subtaskLinkDeleteButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = subtaskLinkDeleteButton.dataset.parentTaskId;
      const subtaskId = subtaskLinkDeleteButton.dataset.subtaskId;
      if (deletePendingSubtaskLink(parentTaskId, subtaskId, subtaskLinkDeleteButton.dataset.subtaskLinkDelete)) {
        tasksModule();
        focusSubtaskLinkInput(parentTaskId, subtaskId);
      }
      return;
    }

    const subtaskFollowUpToggle = target.closest("[data-subtask-followup-toggle]");
    if (subtaskFollowUpToggle) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = subtaskFollowUpToggle.dataset.parentTaskId;
      const subtaskId = subtaskFollowUpToggle.dataset.subtaskFollowupToggle;
      const expanded = !subtaskFollowUpExpanded(parentTaskId, subtaskId);
      setSubtaskFollowUpExpanded(parentTaskId, subtaskId, expanded);
      tasksModule();
      if (expanded) focusSubtaskFollowUpInput(parentTaskId, subtaskId);
      return;
    }

    const subtaskDatesButton = target.closest("[data-subtask-dates-toggle]");
    if (subtaskDatesButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = subtaskDatesButton.dataset.parentTaskId;
      const subtaskId = subtaskDatesButton.dataset.subtaskDatesToggle;
      const expanded = !subtaskDatesExpanded(parentTaskId, subtaskId);
      setSubtaskDatesExpanded(parentTaskId, subtaskId, expanded);
      // Se abre en el sitio, sin redibujar el tablero, para no perder el foco.
      const wrapper = subtaskDatesButton.closest(".task-subtask-dates");
      wrapper?.classList.toggle("open", expanded);
      subtaskDatesButton.setAttribute("aria-expanded", expanded ? "true" : "false");
      if (expanded) wrapper?.querySelector("input")?.focus();
      return;
    }

    const subtaskBoardSyncButton = target.closest("[data-subtask-board-sync]");
    if (subtaskBoardSyncButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      handleSubtaskBoardSyncClick(subtaskBoardSyncButton);
      return;
    }

    const subtaskDailyButton = target.closest("[data-subtask-daily]");
    if (subtaskDailyButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (togglePendingSubtaskDaily(subtaskDailyButton.dataset.parentTaskId, subtaskDailyButton.dataset.subtaskDaily)) {
        tasksModule();
      }
      return;
    }

    const subtaskClaudeButton = target.closest("[data-subtask-claude]");
    if (subtaskClaudeButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (togglePendingSubtaskClaude(subtaskClaudeButton.dataset.parentTaskId, subtaskClaudeButton.dataset.subtaskClaude)) {
        tasksModule();
      }
      return;
    }

    const subtaskProgressButton = target.closest("[data-subtask-progress-toggle]");
    if (subtaskProgressButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const parentTaskId = subtaskProgressButton.dataset.parentTaskId;
      const subtaskId = subtaskProgressButton.dataset.subtaskProgressToggle;
      const expanded = !subtaskProgressExpanded(parentTaskId, subtaskId);
      setSubtaskProgressExpanded(parentTaskId, subtaskId, expanded);
      // Igual que las fechas: se abre en el sitio, sin redibujar el tablero, para que el
      // deslizador aparezca al lado del reloj y se pueda arrastrar de inmediato.
      const wrapper = subtaskProgressButton.closest(".task-subtask-progress");
      wrapper?.classList.toggle("open", expanded);
      subtaskProgressButton.setAttribute("aria-expanded", expanded ? "true" : "false");
      // El foco se pide en el cuadro siguiente: así el panel ya está pintado y el
      // deslizador se puede mover con las flechas sin tocarlo otra vez.
      if (expanded) {
        window.requestAnimationFrame(() => wrapper?.querySelector(".task-subtask-progress-slider")?.focus());
      }
      return;
    }

    const subtaskToggleButton = target.closest("[data-subtask-toggle]");
    if (subtaskToggleButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (togglePendingSubtask(subtaskToggleButton.dataset.parentTaskId, subtaskToggleButton.dataset.subtaskToggle)) {
        tasksModule();
      }
      return;
    }

    const subtaskDeleteButton = target.closest("[data-subtask-delete]");
    if (subtaskDeleteButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (deletePendingSubtask(subtaskDeleteButton.dataset.parentTaskId, subtaskDeleteButton.dataset.subtaskDelete)) {
        tasksModule();
      }
      return;
    }

    const completeButton = target.closest(".complete[data-task-id]");
    if (completeButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      // La tarjeta se apaga antes de que la lista se repinte sin ella.
      void salirSuave(completeButton.closest(".task")).then(() => completeTask(completeButton.dataset.taskId));
      return;
    }

    const mdButton = target.closest("[data-download-task-md]");
    if (mdButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      downloadPendingTaskMarkdown(mdButton.dataset.downloadTaskMd);
      return;
    }

    const copyButton = target.closest("[data-copy-task]");
    if (copyButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (duplicatePendingTask(copyButton.dataset.copyTask)) {
        tasksModule();
      }
      return;
    }

    const deleteButton = target.closest("[data-delete-task]");
    if (deleteButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      void salirSuave(deleteButton.closest(".task")).then(() => deleteTask(deleteButton.dataset.deleteTask));
    }
  }

  // ── La ventana de «Crear lista» y el menú de cada pendiente ─────────────
  // Lo que se está escribiendo vive aquí y no en el DOM: el tablero se redibuja solo
  // cada vez que llega algo de Supabase, y el nombre a medio escribir se perdía.
  //
  // Las cinco eran «let» sueltos y entran juntas porque son un solo asunto: las tocan las mismas
  // siete funciones —openPendingListDialog, closePendingListDialog, wirePendingListControls,
  // pendingListDialogHtml, pendingTaskListButtonHtml, handleTaskModuleClick y tasksModule— y
  // ninguna de fuera. Agrupar por el prefijo «pendingList» habría dejado fuera
  // openPendingListMenuId, que es del menú y empieza por «open»: el prefijo del nombre no es el
  // asunto de la variable.
  //
  // Lo que NO está aquí: pendingListCatalog, que es el dato guardado y no la pantalla —lo tocan
  // createPendingList, deletePendingList, savePendingListCatalog y pendingLists, otras cuatro—.
  const dialogoListas = {
    abierto: false,               // antes pendingListDialogOpen
    borradorNombre: "",           // antes pendingListDraftName
    borradorIds: new Set(),       // antes pendingListDraftIds
    menuAbiertoId: "",            // antes openPendingListMenuId
    // La papelera de una lista pide dos pulsadas: esta guarda cuál está esperando la segunda.
    borrarArmadoId: "",           // antes pendingListDeleteArmedId
  };

  // Todo lo que se puede pulsar de las listas: el boton rojo de la barra, la papelera de
  // la pestaña abierta, el boton de cada pendiente con su menu, y la ventana de crear.
  function wirePendingListControls() {
    document.querySelectorAll("[data-pending-list-new]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        openPendingListDialog();
        tasksModule();
        document.getElementById("pendingListName")?.focus();
      });
    });

    document.querySelectorAll("[data-board-list-delete]").forEach((element) => {
      const borrar = (event) => {
        event.preventDefault();
        event.stopPropagation();
        const list = pendingListById(element.dataset.boardListDelete);
        if (!list) return;
        // Sin confirm(), como el resto del tablero: el cuadro del navegador corta la
        // interfaz. La primera pulsada avisa y la segunda borra.
        if (dialogoListas.borrarArmadoId !== list.id) {
          dialogoListas.borrarArmadoId = list.id;
          showLiveActivity(`Pulsa otra vez la papelera para borrar la lista «${list.title}». Sus pendientes vuelven a Proyectos.`);
          tasksModule();
          return;
        }
        dialogoListas.borrarArmadoId = "";
        const resultado = deletePendingList(list.id);
        if (state.taskView === list.id) {
          state.taskView = "todos";
          savePendingBoardView(state.taskView);
        }
        showLiveActivity(
          resultado.devueltos
            ? `Se borró la lista «${list.title}». ${resultado.devueltos === 1 ? "Su pendiente volvió" : `Sus ${resultado.devueltos} pendientes volvieron`} a Proyectos.`
            : `Se borró la lista «${list.title}».`
        );
        tasksModule();
      };
      element.addEventListener("click", borrar);
      element.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        borrar(event);
      });
    });

    document.querySelectorAll("[data-pending-list-menu]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const id = button.dataset.pendingListMenu;
        dialogoListas.menuAbiertoId = dialogoListas.menuAbiertoId === id ? "" : id;
        tasksModule();
      });
    });

    document.querySelectorAll("[data-pending-list-send]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const resultado = sendPendingTaskToList(button.dataset.pendingListSend, button.dataset.listId || "");
        dialogoListas.menuAbiertoId = "";
        if (resultado.estado === "movido") showLiveActivity(`Pendiente mandado a «${resultado.list.title}».`);
        if (resultado.estado === "quitado") showLiveActivity(`Pendiente fuera de «${resultado.list.title}».`);
        if (resultado.estado === "bloqueado") showLiveActivity("Ese pendiente lo está trabajando la otra persona.");
        tasksModule();
      });
    });

    // Mandar el pendiente entero a una pestaña fija («Día a día» o «Proyectos»). Va por el
    // mismo camino que el selector de Vista: sale de la lista que tuviera, avisa, guarda y
    // redibuja igual, y respeta el tablero fijo del día y el pendiente que la otra persona
    // tiene tomado.
    document.querySelectorAll("[data-pending-view-send]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const { task, taskIndex } = findPendingTaskById(button.dataset.pendingViewSend);
        const viewId = button.dataset.viewId || "";
        dialogoListas.menuAbiertoId = "";
        // Ya está en esa pestaña: updatePendingTaskView se sale sin redibujar y el menú
        // se quedaría abierto.
        if (!task || taskIndex < 0 || pendingTaskView(task) === viewId) {
          tasksModule();
          return;
        }
        updatePendingTaskView(taskIndex, viewId);
      });
    });

    const nameInput = document.getElementById("pendingListName");
    if (nameInput) {
      nameInput.addEventListener("input", () => {
        dialogoListas.borradorNombre = nameInput.value;
      });
      nameInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          document.querySelector("[data-pending-list-create]")?.click();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          closePendingListDialog();
          tasksModule();
        }
      });
    }

    document.querySelectorAll("[data-pending-list-task]").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const id = checkbox.dataset.pendingListTask;
        if (checkbox.checked) dialogoListas.borradorIds.add(id);
        else dialogoListas.borradorIds.delete(id);
        // Se redibuja para que la cuenta de marcados y el resaltado sigan al clic.
        tasksModule();
      });
    });

    document.querySelector("[data-pending-list-backdrop]")?.addEventListener("click", (event) => {
      if (event.target !== event.currentTarget) return;
      closePendingListDialog();
      tasksModule();
    });

    document.querySelector("[data-pending-list-cancel]")?.addEventListener("click", (event) => {
      event.preventDefault();
      closePendingListDialog();
      tasksModule();
    });

    document.querySelector("[data-pending-list-create]")?.addEventListener("click", (event) => {
      event.preventDefault();
      const resultado = createPendingList(dialogoListas.borradorNombre, [...dialogoListas.borradorIds]);
      if (resultado.estado === "sin-nombre") {
        showLiveActivity("La lista necesita un nombre.");
        document.getElementById("pendingListName")?.focus();
        return;
      }
      if (resultado.estado === "repetida") {
        showLiveActivity(`Ya hay una lista que se llama «${resultado.list.title}».`);
        return;
      }
      const creada = resultado.list;
      closePendingListDialog();
      // Se abre la pestaña de la lista recien creada: es lo que se quiere ver despues.
      state.taskView = creada.id;
      savePendingBoardView(state.taskView);
      showLiveActivity(
        resultado.movidos
          ? `Lista «${creada.title}» creada con ${resultado.movidos} ${resultado.movidos === 1 ? "pendiente" : "pendientes"}.`
          : `Lista «${creada.title}» creada. Mándale pendientes con el botón de cada uno.`
      );
      tasksModule();
    });
  }

  // La Vista del pendiente: una de las fijas o una lista. Elegir una lista saca al
  // pendiente de la que tuviera; elegir una fija lo saca de toda lista.
  function updatePendingTaskView(index, viewId) {
    const task = tablero.tareas[index];
    const list = pendingListById(viewId);
    if (!task || (!list && !PENDING_BOARD_VIEW_IDS.includes(viewId)) || !canCurrentUserControlTask(taskId(task, index))) {
      tasksModule();
      return;
    }
    if (isPendingTaskViewFixed(task)) {
      showLiveActivity(`«${task[0]}» es un tablero fijo de ${pendingBoardViewLabel(pendingTaskView(task))}.`);
      tasksModule();
      return;
    }
    if (pendingTaskView(task) === viewId) return;
    if (list) {
      task[TASK_LIST_INDEX] = list;
    } else {
      task[TASK_LIST_INDEX] = "";
      task[TASK_VIEW_INDEX] = viewId;
    }
    saveTaskState({ reason: "vista-pendiente" });
    showLiveActivity(`«${task[0]}» pasó a ${pendingBoardViewLabel(viewId)}.`);
    tasksModule();
  }

  function setPendingTaskColor(taskIdValue, color) {
    const normalizedColor = String(color || "").toLowerCase();
    const taskIndex = tablero.tareas.findIndex((task, index) => taskId(task, index) === taskIdValue);
    if (taskIndex < 0 || !criticalRoutePalette.includes(normalizedColor)) return;
    tablero.tareas[taskIndex][TASK_COLOR_INDEX] = normalizedColor;
    saveTaskState({ reason: "color-tarea" });
    tasksModule();
  }

  function categoryTaskFormHtml(category, owners) {
    const normalizedCategory = normalizePendingCategory(category);
    const defaultOwner = normalizedCategory?.owner || currentSuiteUserName();
    const defaultStart = normalizedCategory?.startDate || localDayKey();
    const defaultDue = normalizedCategory?.dueDate || "";
    const defaultPriority = normalizedCategory?.priority || "Media";
    return `
      <form class="category-task-form" data-category-task-form data-category-id="${escapeHtml(normalizedCategory?.id || "")}">
        <label class="form-field task-title-field"><span>Tarea</span><input name="title" placeholder="Nueva tarea para esta categoria" autocomplete="off" /></label>
        <label class="form-field"><span>Responsable</span><select name="owner">${owners.map((owner) => `<option value="${escapeHtml(owner)}" ${isSameSuitePerson(owner, defaultOwner) ? "selected" : ""}>${escapeHtml(owner)}</option>`).join("")}</select></label>
        <label class="form-field"><span>Inicio</span><input name="startDate" type="date" value="${defaultStart}" /></label>
        <label class="form-field"><span>Fin</span><input name="dueDate" type="date" value="${defaultDue}" /></label>
        <label class="form-field"><span>Prioridad</span><select name="priority">${["Alta", "Media", "Baja"].map((priority) => `<option ${priority === defaultPriority ? "selected" : ""}>${priority}</option>`).join("")}</select></label>
        <button class="btn primary" type="submit">Agregar tarea</button>
      </form>
    `;
  }

  function wireTaskInteractions() {
    document.querySelectorAll("[data-task-move]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        moveTaskWithArrow(button);
      });
    });

    document.querySelectorAll("[data-task-select-badge]").forEach((element) => {
      element.addEventListener("dblclick", () => openTaskBadgeSelect(element));
      element.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openTaskBadgeSelect(element);
        }
      });
    });

    document.querySelectorAll("[data-editable-task]").forEach((element) => {
      element.addEventListener("dblclick", () => beginInlineTaskEdit(element));
      element.addEventListener("blur", () => finishInlineTaskEdit(element));
      element.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          element.blur();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          element.dataset.cancelEdit = "true";
          element.textContent = element.dataset.original || element.textContent;
          element.blur();
        }
      });
    });

    document.querySelectorAll("[data-task-owner-select]").forEach((select) => {
      select.addEventListener("change", () => updatePendingTaskOwner(Number(select.dataset.index), select.value));
    });

    document.querySelectorAll("[data-task-view-select]").forEach((select) => {
      select.addEventListener("change", () => updatePendingTaskView(Number(select.dataset.index), select.value));
    });

    document.querySelectorAll("[data-subtask-owner-select]").forEach((element) => {
      element.addEventListener("dblclick", () => openSubtaskOwnerSelect(element));
      element.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openSubtaskOwnerSelect(element);
        }
      });
    });

    document.querySelectorAll("[data-editable-subtask]").forEach((element) => {
      element.addEventListener("dblclick", () => beginInlineSubtaskEdit(element));
      element.addEventListener("blur", () => finishInlineSubtaskEdit(element));
      element.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          element.blur();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          element.dataset.cancelEdit = "true";
          element.textContent = element.dataset.original || element.textContent;
          element.blur();
        }
      });
    });

    document.querySelectorAll("[data-route-heading-key]").forEach((element) => {
      element.addEventListener("dblclick", () => beginRouteHeadingEdit(element));
      element.addEventListener("blur", () => finishRouteHeadingEdit(element));
      element.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          element.blur();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          element.dataset.cancelEdit = "true";
          element.textContent = element.dataset.original || element.textContent;
          element.blur();
        }
      });
    });

    document.querySelectorAll("[data-route-responsible-key]").forEach((element) => {
      element.addEventListener("dblclick", () => beginRouteResponsibleEdit(element));
      element.addEventListener("blur", () => finishRouteResponsibleEdit(element));
      element.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          element.blur();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          element.dataset.cancelEdit = "true";
          element.textContent = element.dataset.original || element.textContent;
          element.blur();
        }
      });
    });

    document.querySelectorAll("[data-task-date]").forEach((input) => {
      input.addEventListener("focus", (event) => {
        const { task, index } = tareaDelCampo(event.target);
        if (!task) return;
        if (!canCurrentUserControlTask(taskId(task, index))) return;
        setEditingPresence({
          id: taskId(task, index),
          title: task[0]
        });
      });
      input.addEventListener("blur", () => setEditingPresence(null));
      input.addEventListener("change", (event) => {
        const field = Number(event.target.dataset.field);
        const { task, index } = tareaDelCampo(event.target);
        if (!task) {
          showLiveActivity("Ese pendiente ya no está, así que la fecha no se guardó.");
          tasksModule();
          return;
        }
        if (!canCurrentUserControlTask(taskId(task, index))) return;
        const valor = event.target.value;
        const inicio = field === 5 ? valor : taskDateInputValue(task[5]);
        const fin = field === 2 ? valor : taskDateInputValue(task[2]);
        // Fin antes que Inicio escondía el pendiente en todos los meses, así que no se acepta.
        if (field === 2 && inicio && fin && fin < inicio) {
          event.target.value = taskDateInputValue(task[2]);
          showLiveActivity("La fecha Fin no puede ser anterior a la de Inicio.");
          return;
        }
        task[field] = valor;
        // Si se adelanta el Inicio por detrás del Fin, el Fin lo acompaña en vez de invertirse.
        if (field === 5 && inicio && fin && fin < inicio) {
          task[2] = valor;
          showLiveActivity("Se movió la fecha Fin para que no quede antes del Inicio.");
        }
        saveTaskState();
        tasksModule();
      });
    });

    document.querySelectorAll("[data-timer-toggle]").forEach((button) => {
      button.addEventListener("click", () => toggleTaskTimer(button.dataset.timerToggle));
    });

    document.querySelectorAll("[data-timer-value]").forEach((element) => {
      element.addEventListener("dblclick", (event) => {
        event.preventDefault();
        beginTaskTimerDurationEdit(element);
      });
      element.addEventListener("blur", () => finishTaskTimerDurationEdit(element));
      element.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          element.blur();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          finishTaskTimerDurationEdit(element, true);
        }
      });
    });

    document.querySelectorAll(".complete").forEach((button) => {
      button.addEventListener("click", () => void salirSuave(button.closest(".task")).then(() => completeTask(button.dataset.taskId)));
    });

    document.querySelectorAll("[data-delete-task]").forEach((button) => {
      button.addEventListener("click", () => void salirSuave(button.closest(".task")).then(() => deleteTask(button.dataset.deleteTask)));
    });

    document
      .querySelectorAll(".task button, .task input, .task select, .task summary, .task [role='textbox']")
      .forEach((control) => {
        control.addEventListener("pointerdown", (event) => event.stopPropagation());
      });

    updateTaskTimerDom();
  }

  function tasksModule() {
    pruneActiveTimersByUser();
    syncLegacyActiveTimerFields();
    ensureTaskManualOrder();
    rollPendingDayBoards();
    resetDailySubtasks();
    const syncStatus = pendingSyncStatusInfo();
    const statuses = ["Todos", "Pendiente", "En proceso", "Bloqueado"];
    const priorities = ["Todas", "Alta", "Media", "Baja"];
    const isOverdue = pendingTaskIsOverdue;
    writePendingPresence(
      editingState.taskId
        ? {
            id: editingState.taskId,
            title: editingState.taskTitle,
            action: editingState.taskAction
          }
        : null
    );
    const editorsByTask = pendingEditorsByTask();
    const owners = [
      ...new Set(
        [...panelSuite.users]
          .sort((left, right) => (left.order || 99) - (right.order || 99) || (left.name || left.key).localeCompare(right.name || right.key, "es"))
          .map((user) => suitePendingOwnerName(user))
          .filter(Boolean)
      )
    ];
    if (state.taskOwner !== "Todos" && !owners.includes(state.taskOwner)) {
      state.taskOwner = "Todos";
    }
    // Los filtros de siempre primero: con esa lista se cuentan las pestanas, y la pestana
    // elegida recorta lo que se dibuja.
    const filteredTasks = tablero.tareas.filter((task) => {
      const statusMatch = state.taskStatus === "Todos" || task[3] === state.taskStatus;
      const priorityMatch = state.taskPriority === "Todas" || task[4] === state.taskPriority;
      // «Responsable» es «enséñame lo de esta persona», y lo suyo son sus tareas internas:
      // el tablero del dia es de Diego y dentro hay trabajo de Jorge, y al reves. Por eso
      // el pendiente entra cuando guarda trabajo suyo; dentro, la lista se recorta a lo de
      // esa persona en pendingSubtasksContent().
      const ownerMatch =
        state.taskOwner === "Todos" || pendingTaskMatchesOwnerFilter(task, state.taskOwner);
      const monthMatch = taskMatchesMonth(task, state.taskMonth);
      return statusMatch && priorityMatch && ownerMatch && monthMatch;
    });
    // Las pestañas de ahora: las fijas y una por lista. Si la lista que estaba abierta se
    // borró (aquí o en el otro navegador), se vuelve a «Todos» en vez de quedarse en vacío.
    const boardViews = pendingBoardViews();
    if (!boardViews.some((view) => view.id === state.taskView)) state.taskView = "todos";
    const boardViewCounts = new Map(boardViews.map((view) => [view.id, 0]));
    filteredTasks.forEach((task) => {
      boardViewCounts.set("todos", boardViewCounts.get("todos") + 1);
      const viewId = pendingTaskView(task);
      boardViewCounts.set(viewId, (boardViewCounts.get(viewId) || 0) + 1);
    });
    // «Día a día» siempre es un pendiente solo, el tablero de hoy: un «1» ahi no decia
    // nada. Lo que se quiere saber de un vistazo es cuanto queda por hacer hoy, asi que
    // esa pestana cuenta las tareas internas sin terminar, no los tableros.
    const dayBoardOpenCount = filteredTasks
      .filter((task) => pendingTaskView(task) === "dia")
      .reduce(
        (total, task) =>
          total +
          pendingSubtasks(task).filter(
            (subtask) =>
              normalizeText(subtask.status) !== "completado" &&
              // Con una persona en el filtro, el numero cuenta lo que esa persona va a ver.
              (state.taskOwner === "Todos" || subtaskMatchesOwnerFilter(subtask, state.taskOwner))
          ).length,
        0
      );
    boardViewCounts.set("dia", dayBoardOpenCount);
    const boardViewCountTitle = (viewId, count) =>
      viewId === "dia"
        ? count === 1
          ? "1 tarea sin terminar en el tablero de hoy"
          : `${count} tareas sin terminar en el tablero de hoy`
        : count === 1
          ? "1 pendiente"
          : `${count} pendientes`;
    const visible =
      state.taskView === "todos" ? filteredTasks : filteredTasks.filter((task) => pendingTaskView(task) === state.taskView);
    const manualCategoryGroups = pendingManualCategoryGroups(visible);
    const categorizedTaskIds = new Set(
      manualCategoryGroups.flatMap((group) =>
        group.tasks.map((task) => {
          const index = tablero.tareas.indexOf(task);
          return taskId(task, index);
        })
      )
    );
    const routeVisible = visible.filter((task) => {
      const index = tablero.tareas.indexOf(task);
      return !categorizedTaskIds.has(taskId(task, index));
    });
    const criticalRoutes = suggestedCriticalRoutes(routeVisible);
    const criticalTaskMap = criticalTaskRouteMap(criticalRoutes);
    const routeGroupTasks = (routeIndex) => criticalRoutes[routeIndex]?.items.map((item) => item.task).filter(Boolean) || [];
    const routedTasks = new Set(criticalRoutes.flatMap((route) => route.items.map((item) => item.task)));
    const unassignedRouteTasks = routeVisible
      .filter((task) => !routedTasks.has(task))
      .sort((left, right) => compareTasksByManualOrder(left, right) || taskPriorityWeight(left) - taskPriorityWeight(right) || taskSortDateValue(left) - taskSortDateValue(right));
    const taskGroups = [
      ...manualCategoryGroups,
      ...criticalRoutes.map((route, routeIndex) => {
        const groupTasks = routeGroupTasks(routeIndex);
        const headingKey = criticalRouteHeadingKey(routeIndex);
        const heading = criticalRouteHeading(route, routeIndex);
        const meta = responsibleSummaryForTasks(headingKey, groupTasks);
        return {
          category: normalizePendingCategory({
            id: headingKey,
            title: heading.replace(/^Claude sugiere:\s*/i, ""),
            color: criticalRouteColor(routeIndex),
            owner: meta.replace(/^Responsables:\s*/i, ""),
            responsibleLabel: meta,
            startDate: localDayKey(),
            priority: "Media"
          }),
          headingKey,
          heading,
          metaKey: headingKey,
          meta,
          tasks: groupTasks
        };
      }),
      {
        headingKey: criticalRouteHeadingKey("unassigned"),
        heading: criticalRouteHeading(null, "unassigned"),
        metaKey: criticalRouteHeadingKey("unassigned"),
        meta: responsibleSummaryForTasks(criticalRouteHeadingKey("unassigned"), unassignedRouteTasks),
        tasks: unassignedRouteTasks
      }
      // Con una pestana puesta, una categoria vacia solo seria una cabecera suelta.
    ].filter((group) => group.tasks.length || (group.manualCategory && state.taskView === "todos"));
    // El grupo con el pendiente de menor orden manual (el recien creado) va primero; los
    // demas grupos conservan su orden, asi lo nuevo queda arriba de todo el tablero.
    const groupTopOrder = (group) => Math.min(Number.MAX_SAFE_INTEGER, ...group.tasks.map(taskManualOrder));
    const leadGroupIndex = taskGroups.reduce(
      (best, group, index) => (groupTopOrder(group) < groupTopOrder(taskGroups[best]) ? index : best),
      0
    );
    if (leadGroupIndex > 0) taskGroups.unshift(...taskGroups.splice(leadGroupIndex, 1));
    // Orden plano del tablero: las flechas se mueven sobre esta lista, cruzando
    // de grupo cuando hace falta, y solo se apagan en los extremos reales.
    const boardTasks = taskGroups.flatMap((group) => group.tasks);
    shell(`
      <section class="module task-module">
        <div class="panel task-entry-card">
        ${header(
          "Panel de Pendientes",
          "Seguimiento colaborativo editable por responsable, fecha de inicio, fecha fin y tiempo dedicado.",
          `<div class="header-tools">
            <button class="btn control task-history-button" type="button" data-open-completed-history title="Ver y restaurar pendientes terminados o eliminados">${icons.clock} Terminados</button>
            <label class="control">${icons.calendar}
              <select id="taskMonth">
                ${taskMonthOptions().map(([id, , label]) => `<option value="${id}" ${state.taskMonth === id ? "selected" : ""}>${label}</option>`).join("")}
              </select>
            </label>
          </div>`
        )}
        <div class="task-create-panel">
          <!-- Escribir el nombre y pulsar Agregar. Responsable (quien lo crea), inicio
               (hoy), fin y prioridad (Media) salen por defecto y se cambian en la propia
               fila del pendiente, que es donde ya se editaban. -->
          <form class="task-new-form" id="newTaskForm">
            <input class="task-new-title" name="title" placeholder="Nuevo pendiente" autocomplete="off" aria-label="Nuevo pendiente" />
            <button class="btn primary task-new-submit" type="submit">Agregar</button>
          </form>
        </div>
        </div>
        ${pendingTaskNoticeHtml()}
        <div class="panel">
          <!-- Una sola fila manda en el tablero: las pestañas a la izquierda y los filtros
               a la derecha. El título «Tablero de pendientes» y su cuenta de tareas
               visibles se fueron: lo decían las pestañas, que ya traen su número. -->
          <div class="board-bar">
            <div class="board-view-bar" role="tablist" aria-label="Categoría de tableros">
              ${boardViews
                .map((view) => {
                  const count = boardViewCounts.get(view.id) || 0;
                  const active = state.taskView === view.id;
                  // La papelera solo sale en la lista que está abierta: borrarla no borra
                  // sus pendientes, que vuelven a Proyectos.
                  const armada = dialogoListas.borrarArmadoId === view.id;
                  const borrar =
                    view.list && active
                      ? `<span class="board-view-delete ${armada ? "armed" : ""}" role="button" tabindex="0" data-board-list-delete="${escapeHtml(view.id)}" aria-label="Borrar la lista «${escapeHtml(view.label)}»" title="${armada ? "Pulsa otra vez para borrar la lista" : "Borrar esta lista: sus pendientes vuelven a Proyectos, no se borra ninguno"}">${icons.trash}</span>`
                      : "";
                  return `<button class="btn board-view-tab ${view.list ? "board-view-list" : ""} ${active ? "active" : ""}" type="button" role="tab" aria-selected="${active ? "true" : "false"}" data-board-view="${escapeHtml(view.id)}" title="${escapeHtml(boardViewCountTitle(view.id, count))}">${escapeHtml(view.label)} <span class="board-view-count">${count}</span>${borrar}</button>`;
                })
                .join("")}
              <button class="btn board-view-new" type="button" data-pending-list-new aria-label="Crear una lista nueva" title="Crear una lista: se abre como una pestaña más y eliges con qué pendientes nace">${icons.listPlus}<span>Crear lista</span></button>
            </div>
            <div class="filters">
              <label class="control">Responsable <select id="taskOwner">${["Todos", ...owners].map((owner) => `<option ${owner === state.taskOwner ? "selected" : ""}>${escapeHtml(owner)}</option>`).join("")}</select></label>
              <label class="control">Estado <select id="taskStatus">${statuses.map((status) => `<option ${status === state.taskStatus ? "selected" : ""}>${status}</option>`).join("")}</select></label>
              <label class="control">Prioridad <select id="taskPriority">${priorities.map((priority) => `<option ${priority === state.taskPriority ? "selected" : ""}>${priority}</option>`).join("")}</select></label>
              <button class="btn board-subtasks-toggle" type="button" data-subtasks-toggle-all aria-label="Minimizar todos los pendientes" title="Minimizar todos los pendientes">−</button>
            </div>
          </div>
          <p class="pending-sync-message pending-sync-top-message" id="pendingSyncTopMessage" ${esProblemaDeSincronizacion(syncStatus.tone) ? "" : "hidden"}>${escapeHtml(syncStatus.detail)}</p>
          <div class="tasks">

            ${
              taskGroups.length
                ? taskGroups
                    .map(
                      (group) => `
                        <div class="task-owner-group" data-group-key="${escapeHtml(group.headingKey || "")}">
                          <h3 class="task-owner-heading" style="--category-color:${escapeHtml(group.category?.color || "#2563eb")}"><span class="route-heading-title editable-field" data-route-heading-key="${escapeHtml(group.headingKey || "")}" ${group.manualCategory && group.category?.id ? `data-pending-category-id="${escapeHtml(group.category.id)}"` : ""} title="Doble clic o Enter para editar titulo">${escapeHtml(group.heading || group.owner)}</span>${group.meta ? `<span class="route-heading-meta editable-field" data-route-responsible-key="${escapeHtml(group.metaKey || group.headingKey || "")}" ${group.manualCategory && group.category?.id ? `data-pending-category-id="${escapeHtml(group.category.id)}"` : ""} title="Doble clic o Enter para editar responsable de cabecera">${escapeHtml(group.meta)}</span>` : ""}</h3>
                          ${categoryTaskFormHtml(group.category, owners)}
                          ${group.tasks
                            .map((task, groupTaskIndex) => {
                              const taskIndex = tablero.tareas.indexOf(task);
                              const id = taskId(task, taskIndex);
                              // El id viene del estado compartido en Supabase: se escapa antes de ir a atributos HTML.
                              const safeId = escapeHtml(id);
                              const timerActive = Boolean(activeTimerEntry(id));
                              const timerOwnedByCurrentUser = timerActive && currentUserOwnsActiveTimer(id);
                              const timerHighlighted = timerActive;
                              const lockedByOther = isTaskLockedByOtherUser(id);
                              const viewFixed = isPendingTaskViewFixed(task);
                              const activeProcessBadge = timerOwnedByCurrentUser && normalizeText(task[3]) === "en proceso" ? "process-active" : "";
                              const timerWorkerName = activeTimerWorkerName(id);
                              const hasRemoteEditor = editorsByTask.has(id);
                              const startDateValue = taskDateInputValue(task[5]);
                              const dueDateValue = taskDateInputValue(task[2]);
                              // Los topes del calendario solo se ponen si las fechas que ya
                              // hay son coherentes: hay tareas viejas guardadas al revés, y
                              // un min/max que contradiga su propio valor deja el campo en
                              // estado inválido y sin forma de corregirlo desde el calendario.
                              const fechasOrdenadas = !startDateValue || !dueDateValue || startDateValue <= dueDateValue;
                              const taskAgeDays = daysSinceTaskStart(task);
                              const taskAgeStatus = taskAgeDays > 3 ? "overdue" : "";
                              const criticalRoute = criticalTaskMap.get(id);
                              const taskColor = pendingTaskColor(task, criticalRoute);
                              const boardIndex = boardTasks.indexOf(task);
                              const moveUpDisabled = lockedByOther || boardIndex === 0;
                              const moveDownDisabled = lockedByOther || boardIndex === boardTasks.length - 1;

                              const taskControls = `
                            <label class="task-owner-pick task-owner-head" title="Responsable del pendiente">Resp. <select data-task-owner-select data-index="${taskIndex}" aria-label="Responsable del pendiente" ${lockedByOther ? "disabled" : ""}>${taskOwnerOptionsHtml(task[1], owners)}</select></label>
                            <div class="task-actions">
                              <span class="timer-box ${timerHighlighted ? "active" : ""} ${timerSecondsForTask(id) > 0 ? "has-time" : ""}" data-timer-box="${safeId}">
                                <span class="timer-value" data-timer-value="${safeId}" role="textbox" tabindex="0" aria-label="Tiempo acumulado. Doble clic o Enter para editar." title="Doble clic o Enter para editar el tiempo acumulado">${formatTimer(timerSecondsForTask(id))}</span>
                                <button class="btn ${timerOwnedByCurrentUser ? "timer-active" : ""}" data-timer-toggle="${safeId}" data-timer-icon title="${timerOwnedByCurrentUser ? "Pausar" : "Iniciar"}" aria-label="${timerOwnedByCurrentUser ? "Pausar" : "Iniciar"} cronómetro">${timerOwnedByCurrentUser ? icons.pause : icons.play}</button>
                              </span>
                              <button class="btn complete task-icon-action" type="button" data-task-id="${safeId}" title="Terminar pendiente" aria-label="Terminar pendiente">${icons.check}</button>
                            </div>
                            <div class="task-meta-top">${editableTaskBadgeHtml(taskIndex, 3, task[3], statuses.filter((status) => status !== "Todos"), lockedByOther, activeProcessBadge)}</div>
                            <button class="task-options-toggle" type="button" popovertarget="task-options-${safeId}" title="Fechas, prioridad, responsable y más" aria-label="Más opciones del pendiente">${icons.settings}</button>
                            <div class="task-options-panel" id="task-options-${safeId}" popover aria-label="Opciones del pendiente" role="dialog">
                              <div class="task-options-heading"><strong>Opciones del pendiente</strong><button type="button" popovertarget="task-options-${safeId}" popovertargetaction="hide" aria-label="Cerrar opciones">×</button></div>
                            <div class="task-dates">
                              <label class="task-date ${startDateValue ? "" : "empty"}">Inicio <input class="date-field" type="date" data-task-date data-index="${taskIndex}" data-field="5" value="${startDateValue}" ${fechasOrdenadas && dueDateValue ? `max="${dueDateValue}"` : ""} ${lockedByOther ? "disabled" : ""} /></label>
                              <label class="task-date ${dueDateValue ? "" : "empty"}">Fin <input class="date-field" type="date" data-task-date data-index="${taskIndex}" data-field="2" value="${dueDateValue}" ${fechasOrdenadas && startDateValue ? `min="${startDateValue}"` : ""} ${lockedByOther ? "disabled" : ""} /></label>
                            </div>
                              <div class="task-mobile-options">
                                <span>Tiempo</span><span class="timer-value" data-timer-value="${safeId}" role="textbox" tabindex="0" aria-label="Tiempo acumulado. Doble clic o Enter para editar." title="Doble clic o Enter para editar el tiempo acumulado">${formatTimer(timerSecondsForTask(id))}</span>
                                ${editableTaskBadgeHtml(taskIndex, 3, task[3], statuses.filter((status) => status !== "Todos"), lockedByOther, activeProcessBadge)}
                              </div>
                              <span class="task-age ${taskAgeStatus}" title="Días desde la fecha de inicio">Días <strong>${taskAgeDays}</strong></span>
                            <div class="task-meta-top">
                              ${editableTaskBadgeHtml(taskIndex, 4, task[4], priorities.filter((priority) => priority !== "Todas"), lockedByOther)}
                              ${isOverdue(task) ? badge("Vencido") : ""}
                              <label class="task-owner-pick" title="Responsable del pendiente">Resp. <select data-task-owner-select data-index="${taskIndex}" aria-label="Responsable del pendiente" ${lockedByOther ? "disabled" : ""}>${taskOwnerOptionsHtml(task[1], owners)}</select></label>
                              <label class="task-owner-pick task-view-pick" title="${viewFixed ? `Tablero fijo de ${escapeHtml(pendingBoardViewLabel(pendingTaskView(task)))}: siempre se ve en esa pestaña` : "Categoría del tablero: decide en qué pestaña se ve"}">Vista <select data-task-view-select data-index="${taskIndex}" aria-label="Categoría del tablero" ${lockedByOther || viewFixed ? "disabled" : ""}>${boardViews
                                .filter((view) => view.id !== "todos")
                                .map((view) => `<option value="${view.id}" ${pendingTaskView(task) === view.id ? "selected" : ""}>${escapeHtml(view.label)}</option>`)
                                .join("")}</select></label>
                            </div>
                              <button class="btn task-delete-option" type="button" data-delete-task="${safeId}">${icons.trash} Borrar pendiente</button>
                            </div>
                              `;

                              const subtaskContent = pendingSubtasksContent(task, id, owners, lockedByOther, taskControls);

                              return `
                        <article class="task with-subtasks ${hasRemoteEditor ? "remote-editing" : ""} ${timerOwnedByCurrentUser ? "timer-owned" : ""} ${lockedByOther ? "locked-by-other" : ""} ${criticalRoute ? "critical-route-task" : ""}" data-task-id="${safeId}" data-task-draggable style="--critical-route-color:${escapeHtml(taskColor)}" ${criticalRoute ? `data-critical-route="${criticalRoute.routeIndex}" data-critical-step="${criticalRoute.stepIndex}"` : ""}>
                          <div class="task-order-controls" aria-label="Ordenar tarea">
                              <button class="critical-step-badge" type="button" data-task-color-dot="${safeId}" data-task-drag-handle="${safeId}" title="Arrastrar para ordenar o hacer clic para elegir color" aria-label="Mover o elegir color del pendiente"></button>
                            <button class="task-order-button" type="button" data-task-move="${safeId}" data-task-move-direction="up" aria-label="Subir tarea" title="Subir tarea" ${moveUpDisabled ? "disabled" : ""}></button>
                            <button class="task-order-button" type="button" data-task-move="${safeId}" data-task-move-direction="down" aria-label="Bajar tarea" title="Bajar tarea" ${moveDownDisabled ? "disabled" : ""}></button>
                          </div>
                          <div class="task-main">
                            <div class="task-title-row">
                              <h2 class="editable-field" ${lockedByOther ? "" : `data-editable-task data-index="${taskIndex}" data-field="0" title="Doble clic o Enter para editar"`}>${escapeHtml(task[0])}</h2>
                              <button class="task-copy" type="button" data-download-task-md="${safeId}" title="Descargar este pendiente con todas sus tareas y listas en Markdown (.md)" aria-label="Descargar pendiente en Markdown">${icons.download}</button>
                              ${lockedByOther ? "" : `<button class="task-copy" type="button" data-copy-task="${safeId}" title="Copiar este tablero con sus tareas" aria-label="Copiar este tablero">${icons.copy}</button>`}
                              ${lockedByOther ? "" : `<button class="task-copy task-agente" type="button" data-agente-tarea="${safeId}" title="Que el agente IA resuelva este pendiente, tarea por tarea" aria-label="Resolver este pendiente con el agente IA">${icons.chat}</button>`}
                              ${lockedByOther || viewFixed ? "" : pendingTaskListButtonHtml(task, id)}
                              <span class="task-live-slot" data-live-edit-for="${safeId}">${taskLiveEditHtml(id, editorsByTask)}</span>
                              ${subtaskContent.toolbar}
                            </div>
                          </div>
                          ${subtaskContent.body}
                          ${
                            lockedByOther
                              ? `<div class="task-lock-overlay">
                                  <div class="task-lock-message">
                                    <div class="task-lock-title">${escapeHtml(timerWorkerName)} esta trabajando esta tarea</div>
                                    <div class="task-lock-detail">La tarea esta bloqueada hasta que finalice el timer.</div>
                                    ${currentSuiteUserIsSuperadmin() ? `<button class="btn" type="button" data-force-unlock-task="${safeId}">Destrabar tarea</button>` : ""}
                                  </div>
                                  <div class="task-lock-timer">
                                    <strong data-timer-value="${safeId}">${formatTimer(timerSecondsForTask(id))}</strong>
                                    <span>${escapeHtml(timerWorkerName)}</span>
                                  </div>
                                </div>`
                              : ""
                          }
                        </article>
                      `;
                            })
                            .join("")}
                        </div>
                      `
                    )
                    .join("")
                : `<div class="empty">${state.taskView === "todos" ? "Sin pendientes visibles." : `Sin pendientes en ${escapeHtml(pendingBoardViewLabel(state.taskView))}. Con el desplegable «Vista» de cada tablero se mueven aquí.`}</div>`
            }
          </div>
        </div>
        ${pendingListDialogHtml()}
      </section>
    `);
    document.querySelector(".task-module")?.addEventListener("click", handleTaskModuleClick, true);

    document.getElementById("newTaskForm").addEventListener("submit", (event) => {
      event.preventDefault();
      if (addPendingTask(event.currentTarget)) {
        state.taskOwner = "Todos";
        state.taskStatus = "Todos";
        state.taskPriority = "Todas";
        event.currentTarget.reset();
        if (event.currentTarget.elements.startDate) event.currentTarget.elements.startDate.value = localDayKey();
        if (event.currentTarget.elements.priority) event.currentTarget.elements.priority.value = "Media";
        tasksModule();
      }
    });

    document.querySelectorAll("[data-category-task-form]").forEach((form) => {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const category = pendingCategoryById(form.dataset.categoryId, taskGroups);
        if (addPendingTask(form, category)) {
          state.taskOwner = "Todos";
          state.taskStatus = "Todos";
          state.taskPriority = "Todas";
          form.reset();
          tasksModule();
        }
      });
    });

    document.querySelectorAll("[data-task-drag-handle]").forEach((item) => {
      item.addEventListener("pointerdown", (event) => {
        beginTaskPointerDrag(item, event);
      });
      // El punto mide 14 px y era el único sitio desde donde se podía arrastrar: toda la
      // columna de orden (menos las flechas) agarra el pendiente.
      item.closest(".task-order-controls")?.addEventListener("pointerdown", (event) => {
        if (event.target instanceof Element && event.target.closest("button")) return;
        beginTaskPointerDrag(item, event);
      });
    });

    document.querySelectorAll("[data-subtask-draggable]").forEach((row) => {
      row.addEventListener("pointerdown", (event) => {
        beginSubtaskPointerDrag(row, event);
      });
    });

    document.querySelectorAll("[data-checklist-draggable]").forEach((row) => {
      row.addEventListener("pointerdown", (event) => {
        beginChecklistPointerDrag(row, event);
      });
    });

    document.querySelectorAll("[data-subtask-form]").forEach((form) => {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (addPendingSubtask(form.dataset.parentTaskId, form)) {
          form.reset();
          tasksModule();
        }
      });
    });

    document.querySelectorAll("[data-subtask-checklist-form]").forEach((form) => {
      const parentTaskId = form.dataset.parentTaskId;
      const subtaskId = form.dataset.subtaskId;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = addPendingSubtaskChecklistItem(parentTaskId, subtaskId, form.elements.title?.value || "");
        if (result !== "ok") {
          showFormFieldError(form, "title", subtaskChecklistErrorMessage(result));
          return;
        }
        form.reset();
        // La lista se queda abierta y el cursor en la casilla: se escriben de corrido.
        tasksModule();
        focusSubtaskChecklistInput(parentTaskId, subtaskId);
      });
      form.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setSubtaskChecklistExpanded(parentTaskId, subtaskId, false);
        tasksModule();
      });
    });

    document.querySelectorAll("[data-subtask-checklist-link-form]").forEach((form) => {
      const parentTaskId = form.dataset.parentTaskId;
      const subtaskId = form.dataset.subtaskId;
      const itemId = form.dataset.checklistItemId;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = addPendingSubtaskChecklistLink(
          parentTaskId,
          subtaskId,
          itemId,
          form.elements.url?.value || "",
          form.elements.label?.value || ""
        );
        if (result !== "ok") {
          showFormFieldError(form, "url", subtaskChecklistLinkErrorMessage(result));
          return;
        }
        form.reset();
        // La casilla se cierra al guardar: queda el boton del enlace al lado del hito.
        setSubtaskChecklistLinksExpanded(parentTaskId, subtaskId, itemId, false);
        tasksModule();
      });
      form.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setSubtaskChecklistLinksExpanded(parentTaskId, subtaskId, itemId, false);
        tasksModule();
      });
    });

    document.querySelectorAll("[data-subtask-link-form]").forEach((form) => {
      const parentTaskId = form.dataset.parentTaskId;
      const subtaskId = form.dataset.subtaskId;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = addPendingSubtaskLink(
          parentTaskId,
          subtaskId,
          form.elements.url?.value || "",
          form.elements.label?.value || ""
        );
        if (result !== "ok") {
          showFormFieldError(form, "url", subtaskLinkErrorMessage(result));
          return;
        }
        form.reset();
        // La casilla se cierra al guardar: queda solo el boton + para sumar otro enlace.
        setSubtaskLinksExpanded(parentTaskId, subtaskId, false);
        tasksModule();
      });
      form.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setSubtaskLinksExpanded(parentTaskId, subtaskId, false);
        tasksModule();
      });
    });

    document.querySelectorAll("[data-subtask-followup-form]").forEach((form) => {
      const parentTaskId = form.dataset.parentTaskId;
      const subtaskId = form.dataset.subtaskId;
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = addPendingSubtaskFollowUp(
          parentTaskId,
          subtaskId,
          form.elements.title?.value || "",
          form.elements.owner?.value || ""
        );
        if (result !== "ok") {
          showFormFieldError(form, "title", subtaskFollowUpErrorMessage(result));
          return;
        }
        form.reset();
        // Igual que la casilla del enlace: al guardar se cierra y queda el «+».
        setSubtaskFollowUpExpanded(parentTaskId, subtaskId, false);
        setSubtasksExpanded(parentTaskId, true);
        tasksModule();
      });
      form.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setSubtaskFollowUpExpanded(parentTaskId, subtaskId, false);
        tasksModule();
      });
    });

    document.querySelectorAll(".task-options-panel").forEach((panel) => {
      panel.addEventListener("toggle", (event) => {
        if (event.newState !== "open") return;
        const trigger = panel.previousElementSibling;
        const bottom = trigger.getBoundingClientRect().bottom + 6;
        panel.style.top = `${Math.max(8, Math.min(bottom, window.innerHeight - panel.offsetHeight - 8))}px`;
      });
    });

    const subtaskPanels = document.querySelectorAll(".task-module [data-subtasks-panel]");
    const toggleAllSubtasks = document.querySelector("[data-subtasks-toggle-all]");
    const updateToggleAllSubtasks = () => {
      const anyExpanded = Array.from(subtaskPanels).some((panel) => !panel.hidden);
      toggleAllSubtasks.disabled = subtaskPanels.length === 0;
      toggleAllSubtasks.setAttribute("aria-expanded", String(anyExpanded));
      toggleAllSubtasks.title = anyExpanded ? "Minimizar todos los pendientes" : "Expandir todos los pendientes";
      toggleAllSubtasks.setAttribute("aria-label", toggleAllSubtasks.title);
      toggleAllSubtasks.textContent = anyExpanded ? "−" : "+";
    };
    const updateSubtaskPanel = (panel, open) => {
      const toggle = panel.closest(".task").querySelector("[data-subtasks-toggle]");
      setSubtasksExpanded(panel.dataset.subtasksPanel, open);
      panel.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.title = open ? "Minimizar tareas" : "Mostrar tareas";
      toggle.setAttribute("aria-label", toggle.title);
      toggle.textContent = open ? "−" : "+";
    };
    toggleAllSubtasks.addEventListener("click", () => {
      // El control actua sobre la vista filtrada sin redibujar formularios ni timers.
      const open = !Array.from(subtaskPanels).some((panel) => !panel.hidden);
      subtaskPanels.forEach((panel) => updateSubtaskPanel(panel, open));
      updateToggleAllSubtasks();
    });
    subtaskPanels.forEach((panel) => {
      const toggle = panel.closest(".task").querySelector("[data-subtasks-toggle]");
      toggle.addEventListener("click", () => {
        updateSubtaskPanel(panel, panel.hidden);
        updateToggleAllSubtasks();
      });
    });
    updateToggleAllSubtasks();
    wireNewTaskDateSync();

    document.querySelectorAll("[data-force-pending-sync]").forEach((button) => {
      button.addEventListener("click", forcePendingSync);
    });

    document.querySelectorAll("[data-subtask-date]").forEach((input) => {
      input.addEventListener("change", () => {
        if (
          updatePendingSubtaskDate(
            input.dataset.parentTaskId,
            input.dataset.subtaskId,
            input.dataset.subtaskDate,
            input.value
          )
        ) {
          setSubtasksExpanded(input.dataset.parentTaskId, true);
          subtaskDatesEditorDone(input.dataset.parentTaskId, input.dataset.subtaskId);
          tasksModule();
        }
      });
    });

    // El deslizador del avance. Mientras se arrastra solo se mueve el reloj; se guarda al
    // soltar, que es cuando el navegador manda el «change» del rango.
    document.querySelectorAll("[data-subtask-progress-input]").forEach((input) => {
      const wrapper = input.closest(".task-subtask-progress");
      input.addEventListener("input", () => paintSubtaskGauge(wrapper, input.value));
      input.addEventListener("change", () => {
        paintSubtaskGauge(wrapper, input.value);
        setPendingSubtaskProgress(input.dataset.parentTaskId, input.dataset.subtaskProgressInput, input.value);
      });
    });

    document.querySelectorAll("[data-subtask-time]").forEach((input) => {
      input.addEventListener("change", () => {
        if (
          updatePendingSubtaskTime(
            input.dataset.parentTaskId,
            input.dataset.subtaskId,
            input.dataset.subtaskTime,
            input.value
          )
        ) {
          setSubtasksExpanded(input.dataset.parentTaskId, true);
          subtaskDatesEditorDone(input.dataset.parentTaskId, input.dataset.subtaskId);
          tasksModule();
        }
      });
    });

    const closeCriticalRoutePickers = () => {
      document.querySelectorAll(".critical-route-picker").forEach((element) => element.remove());
    };

    document.querySelectorAll("[data-task-color-dot]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const taskIdValue = button.dataset.taskColorDot;
        const taskIndex = tablero.tareas.findIndex((task, index) => taskId(task, index) === taskIdValue);
        if (taskIndex < 0) return;
        closeCriticalRoutePickers();
        const picker = document.createElement("div");
        picker.className = "critical-route-picker open";
        picker.setAttribute("role", "group");
        picker.setAttribute("aria-label", "Colores del pendiente");
        picker.innerHTML = pendingTaskPaletteHtml(taskIdValue, pendingTaskColor(tablero.tareas[taskIndex], criticalTaskMap.get(taskIdValue)));
        document.body.appendChild(picker);
        const rect = button.getBoundingClientRect();
        const pickerRect = picker.getBoundingClientRect();
        const viewportGap = 8;
        picker.style.left = `${Math.min(Math.max(rect.right + 8, viewportGap), window.innerWidth - pickerRect.width - viewportGap)}px`;
        picker.style.top = `${Math.min(Math.max(rect.top - 12, viewportGap), window.innerHeight - pickerRect.height - viewportGap)}px`;
        picker.querySelectorAll("[data-task-color-swatch]").forEach((swatch) => {
          swatch.addEventListener("click", (swatchEvent) => {
            swatchEvent.preventDefault();
            swatchEvent.stopPropagation();
            closeCriticalRoutePickers();
            setPendingTaskColor(swatch.dataset.taskColorSwatch, swatch.dataset.color);
          });
        });
        window.setTimeout(() => document.addEventListener("click", closeCriticalRoutePickers, { once: true }), 0);
      });
    });

    document.querySelectorAll("[data-force-unlock-task]").forEach((button) => {
      button.addEventListener("click", () => {
        const workerName = activeTimerWorkerName(button.dataset.forceUnlockTask);
        if (
          !window.confirm(
            `¿Destrabar esta tarea? Se pausará el timer de ${workerName} y su tiempo quedará guardado.`
          )
        ) {
          return;
        }
        forceUnlockTaskTimer(button.dataset.forceUnlockTask);
        tasksModule();
      });
    });

    document.getElementById("taskMonth").addEventListener("change", (event) => {
      state.taskMonth = event.target.value;
      tasksModule();
    });
    document.getElementById("taskOwner").addEventListener("change", (event) => {
      state.taskOwner = event.target.value;
      tasksModule();
    });
    document.getElementById("taskStatus").addEventListener("change", (event) => {
      state.taskStatus = event.target.value;
      tasksModule();
    });
    document.getElementById("taskPriority").addEventListener("change", (event) => {
      state.taskPriority = event.target.value;
      tasksModule();
    });
    document.querySelectorAll("[data-board-view]").forEach((button) => {
      button.addEventListener("click", (event) => {
        // La papelera va dentro de la pestaña: su clic no debe cambiar de pestaña.
        if (event.target.closest("[data-board-list-delete]")) return;
        state.taskView = button.dataset.boardView;
        savePendingBoardView(state.taskView);
        tasksModule();
      });
    });

    wirePendingListControls();

    wireTaskInteractions();

    lastTasksRenderSignature = tasksRenderSignature();
  }

  // dialogoListas sale en el api porque LRPendientesLista lo recibe por configurar(): es un
  // objeto que se MUTA, así que la referencia que viaja es la misma que lee este archivo.
  const api = {configurar, dialogoListas, renderTasksIfActive, tasksModule, toggleTaskTimer, updatePendingTaskOwner, taskMonthOptions, deleteTask, updatePendingTaskView, setPendingTaskColor};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesTableroPantalla = api;
})(typeof window === 'undefined' ? globalThis : window);
