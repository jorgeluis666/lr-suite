(function (root) {
  'use strict';

  // ── La pantalla de las subtareas de Pendientes ────────────────────────────────────────────────
  // Lo que se VE y se TOCA de una subtarea: su HTML dentro de la tarjeta del pendiente, el arrastre
  // para reordenarlas, el arrastre de los hitos de su lista de verificación, los desplegables de
  // responsable y de tablero compartido, el guardado del título al salir del campo, el deshacer de
  // una subtarea borrada y el reseteo diario de las que se marcan cada día.
  //
  // La aritmética de las subtareas ya vivía fuera, en subtareas.js: normalizarlas, mezclarlas
  // cuando dos pestañas tocan la misma, sus enlaces y sus marcas. Lo que quedaba en el index era
  // justo la capa de pantalla, igual que agentes-pantalla.js es la pantalla de agente-nucleo.js.
  // Por eso archivo aparte y no más líneas dentro de subtareas.js, que ya tiene 977.
  //
  // NINGUNA DE LAS DOCE REASIGNA NADA DEL INDEX, que es lo que hace esta tanda posible: las doce
  // inyecciones de abajo son objetos que se mutan (state, tablero), números y funciones. El «let»
  // que bloquea la PANTALLA DEL TABLERO —lastTasksRenderSignature— no lo toca ninguna de estas.
  //
  // Las dos listas de «de aquí no se arrastra» viajan dentro porque solo las lee su propia función.
  //
  // DEPENDENCIAS IMPLÍCITAS — 64 nombres que este archivo usa sin declararlos y sin recibirlos por
  // configurar(). No llegan por ningún cable visible: el index.html los declara con «const» al
  // desestructurar los módulos, y un const de nivel superior vive en el ámbito global léxico, que
  // la cadena de ámbitos de este IIFE alcanza. NO están en window, así que no se ven con window.X.
  // Copiar este archivo a otro proyecto sin llevarse lo de abajo da ReferenceError AL LLAMAR a la
  // función que los usa, no al cargar: el fallo queda callado hasta que alguien abre el tablero.
  // Para llevarse este archivo hay que llevarse también estos 10 módulos:
  //   LRPendientesSubtareas    SUBTASK_CHECKLIST_LIMIT, SUBTASK_CHECKLIST_TITLE_LIMIT,
  //                            SUBTASK_LINKS_LIMIT, SUBTASK_LINK_LABEL_LIMIT,
  //                            SUBTASK_PROGRESS_STEP, TASK_SUBTASKS_INDEX, generatedTaskId,
  //                            isDailySubtask, mergeSubtaskDailyLogs, normalizePendingSubtask,
  //                            normalizeSubtaskProgress, pendingSubtaskBlocks, pendingSubtasks,
  //                            subtaskCarriedFrom, subtaskChecklist, subtaskChecklistDoneCount,
  //                            subtaskChecklistExpanded, subtaskChecklistItemLinks,
  //                            subtaskChecklistLinksExpanded, subtaskDailyLog,
  //                            subtaskDateRangeLabel, subtaskDatesExpanded, subtaskDatesSummary,
  //                            subtaskDropDirection, subtaskFollowUpExpanded, subtaskLinks,
  //                            subtaskLinksExpanded, subtaskMatchesOwnerFilter,
  //                            subtaskProgressExpanded, subtaskProgressLabel,
  //                            subtaskScheduleLabel, subtaskSyncId, subtasksExpanded
  //   LRPendientesFormato      clearChecklistDropGuides, clearChecklistDropTargets,
  //                            clearSubtaskDropGuides, clearSubtaskDropTargets, isClaudeSubtask,
  //                            isSubtaskSyncCopy, isSyncedSubtask, pendingSubtaskGaugeIcon,
  //                            reopenSubtaskProgress, resetDailySubtaskChecklist, taskId
  //   LRPendientesOperaciones  nextSubtaskStamp, propagateSubtaskSync, renamePendingSubtask,
  //                            renamePendingSubtaskChecklistItem, reorderPendingSubtaskByDrop,
  //                            reorderPendingSubtaskChecklistByDrop, toggleSubtaskBoardSync,
  //                            updatePendingSubtaskOwner
  //   LRPendientesLista        PENDING_SUBTASK_ROBOT_ICON, findPendingTaskById,
  //                            pendingBoardViewLabel
  //   LRIdentidad              currentSuiteUserName, isSameSuitePerson, suitePersonKey
  //   LRFormato                escapeHtml, normalizeText
  //   LRIconos                 icons
  //   LRPendientesAgente       agenteEliminaciones
  //   LRFechas                 localDayKey
  //   LRPendientesCronometro   isTaskLockedByOtherUser

  let state = {active: "", taskView: "", taskMonth: ""};
  let tablero = {tareas: [], completadas: [], version: 0};
  let TASK_UPDATED_AT_INDEX = 13;
  let tasksModule = () => {};
  let setEditingPresence = () => {};
  let canCurrentUserControlTask = () => true;
  let showLiveActivity = () => {};
  let saveTaskState = () => {};
  let nextTaskStamp = () => "";
  let taskEditStamp = () => "";
  let syncBoardTargets = () => [];
  let ensureSyncBoardForList = () => null;

  function configurar(deps) {
    if (!deps) return;
    if (deps.state !== undefined) state = deps.state;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.TASK_UPDATED_AT_INDEX !== undefined) TASK_UPDATED_AT_INDEX = deps.TASK_UPDATED_AT_INDEX;
    if (deps.tasksModule !== undefined) tasksModule = deps.tasksModule;
    if (deps.setEditingPresence !== undefined) setEditingPresence = deps.setEditingPresence;
    if (deps.canCurrentUserControlTask !== undefined) canCurrentUserControlTask = deps.canCurrentUserControlTask;
    if (deps.showLiveActivity !== undefined) showLiveActivity = deps.showLiveActivity;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.nextTaskStamp !== undefined) nextTaskStamp = deps.nextTaskStamp;
    if (deps.taskEditStamp !== undefined) taskEditStamp = deps.taskEditStamp;
    if (deps.syncBoardTargets !== undefined) syncBoardTargets = deps.syncBoardTargets;
    if (deps.ensureSyncBoardForList !== undefined) ensureSyncBoardForList = deps.ensureSyncBoardForList;
  }

  function openSubtaskOwnerSelect(element) {
    const parentTaskId = element.dataset.parentTaskId;
    const subtaskId = element.dataset.subtaskOwnerSelect;
    const { task, taskIndex } = findPendingTaskById(parentTaskId);
    if (!task || taskIndex < 0) return;
    if (!canCurrentUserControlTask(taskId(task, taskIndex))) return;
    const subtask = pendingSubtasks(task).find((item) => item.id === subtaskId);
    if (!subtask) return;

    const options = String(element.dataset.options || "")
      .split("|")
      .filter(Boolean)
      .map((option) => decodeURIComponent(option));
    // Un responsable que ya no esta en la lista sigue disponible para no perderlo.
    if (subtask.owner && !options.includes(subtask.owner)) options.unshift(subtask.owner);

    const select = document.createElement("select");
    select.className = "badge-select task-subtask-owner-select";
    options.forEach((option) => {
      const item = document.createElement("option");
      item.value = option;
      item.textContent = option;
      select.appendChild(item);
    });
    select.value = subtask.owner || options[0] || "";
    setEditingPresence({ id: taskId(task, taskIndex), title: task[0] });

    const closeWithoutChange = () => {
      setEditingPresence(null);
      tasksModule();
    };

    select.addEventListener("change", () => {
      updatePendingSubtaskOwner(parentTaskId, subtaskId, select.value);
      setEditingPresence(null);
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

  function applySubtaskBoardSync(parentTaskId, subtaskId, destino = "dia") {
    const destinoFinal = ensureSyncBoardForList(destino);
    if (!destinoFinal) {
      showLiveActivity("Esa lista ya no existe.");
      tasksModule();
      return { estado: "sin-lista" };
    }
    const resultado = toggleSubtaskBoardSync(parentTaskId, subtaskId, destinoFinal);
    const destinoLabel = resultado.destinoLabel || pendingBoardViewLabel(destino) || "ese tablero";
    const avisos = {
      compartida: `«${resultado.titulo}» también está en ${resultado.tablero || destinoLabel}. Se termina una sola vez.`,
      quitada: `«${resultado.titulo}» dejó de estar compartida.`,
      "sin-tablero": `No hay ningún tablero de «${destinoLabel}» abierto. Créalo primero.`,
      "ya-esta-ahi": `Esta tarea ya vive en el tablero de ${destinoLabel}.`,
      bloqueada: "Hay un tablero con el timer de la otra persona en marcha. Espera a que lo cierre.",
      "no-aplica": "Las tareas diarias y los seguimientos no se comparten."
    };
    if (avisos[resultado.estado]) showLiveActivity(avisos[resultado.estado]);
    if (resultado.estado === "compartida" || resultado.estado === "quitada") tasksModule();
    return resultado;
  }

  // Con los dos tableros abiertos hay que elegir. El boton se cambia por un desplegable en
  // su mismo sitio, como el del responsable: sin ventanas ni menus que tapen la fila.
  function openSubtaskSyncSelect(button, targets) {
    const parentTaskId = button.dataset.parentTaskId;
    const subtaskId = button.dataset.subtaskBoardSync;
    const select = document.createElement("select");
    select.className = "badge-select task-subtask-sync-select";
    select.setAttribute("aria-label", "Compartir esta tarea con");
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "¿A dónde?";
    select.appendChild(placeholder);
    targets.forEach((target) => {
      const option = document.createElement("option");
      option.value = target.key;
      // El nombre del tablero al lado de la vista: «Día a día · LUNES 16» o
      // «Atención al Cliente · RECLAMOS» dice a que pendiente va a parar la tarea. Una
      // lista vacia sale con su nombre a secas: el pendiente nace al elegirla.
      const boardTitle = String(target.task?.[0] || "").trim();
      option.textContent = boardTitle && boardTitle !== target.label ? `${target.label} · ${boardTitle}` : target.label;
      select.appendChild(option);
    });
    select.value = "";

    const close = () => {
      tasksModule();
    };
    select.addEventListener("change", () => {
      if (!select.value) {
        close();
        return;
      }
      applySubtaskBoardSync(parentTaskId, subtaskId, select.value);
    });
    select.addEventListener("blur", close);
    select.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    });

    button.replaceWith(select);
    select.focus();
  }

  function finishInlineSubtaskEdit(element) {
    if (element.contentEditable !== "true") return;
    const canceled = element.dataset.cancelEdit === "true";
    const fallback = element.dataset.original || "";
    const nextValue = canceled ? fallback : element.textContent.trim();
    element.contentEditable = "false";
    delete element.dataset.original;
    delete element.dataset.cancelEdit;
    setEditingPresence(null);
    // El mismo doble clic sirve para los dos niveles: la fila lleva el id de la tarea y,
    // si lo que se edita es un hito de su lista, tambien el del hito.
    const checklistItemId = element.dataset.checklistItem;
    if (checklistItemId) {
      renamePendingSubtaskChecklistItem(
        element.dataset.parentTaskId,
        element.dataset.editableSubtask,
        checklistItemId,
        nextValue
      );
    } else {
      // Un titulo vacio no borra la tarea: el re-render devuelve el nombre anterior.
      renamePendingSubtask(element.dataset.parentTaskId, element.dataset.editableSubtask, nextValue);
    }
    tasksModule();
  }

  // Controles con vida propia dentro de la fila: un pointerdown sobre ellos no
  // arranca el arrastre, para no robarle el clic al check, a las flechas, al
  // calendario ni al doble clic que edita el titulo o el responsable.
  // La lista de hitos entera queda fuera del arrastre: dentro se marca, se edita y se
  // borra, y tirar de ahi movia la tarea en vez de atender el clic.
  const SUBTASK_DRAG_IGNORE_SELECTOR =
    'button, input, select, textarea, label, a, [contenteditable="true"], .task-subtask-checklist';

  function beginSubtaskPointerDrag(row, startEvent) {
    if (startEvent.button !== undefined && startEvent.button !== 0) return;
    if (startEvent.target instanceof Element && startEvent.target.closest(SUBTASK_DRAG_IGNORE_SELECTOR)) return;

    const parentTaskId = row.dataset.parentTaskId || "";
    const sourceId = row.dataset.subtaskId || "";
    if (!parentTaskId || !sourceId) return;

    const { task, taskIndex } = findPendingTaskById(parentTaskId);
    if (!task || taskIndex < 0) return;
    const parentId = taskId(task, taskIndex);
    if (!canCurrentUserControlTask(parentId)) return;

    // El arrastre no sale de la lista del mismo pendiente: una tarea interna solo
    // se reordena entre sus hermanas.
    const list = row.closest(".task-subtask-list");
    if (!list) return;

    const startPoint = { x: startEvent.clientX, y: startEvent.clientY };
    const dragState = {
      active: false,
      lastTarget: null,
      lastDirection: "before",
      pointerId: startEvent.pointerId
    };

    const cleanup = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", stop);
      document.removeEventListener("pointercancel", cancel);
      setEditingPresence(null);
      clearSubtaskDropTargets();
    };

    const activate = () => {
      if (dragState.active) return;
      dragState.active = true;
      row.classList.add("dragging");
      // Sin esto el navegador deja seleccionado el texto por el que se paso.
      window.getSelection()?.removeAllRanges();
      setEditingPresence({
        action: "Moviendo",
        id: parentId,
        title: task[0]
      });
    };

    const targetFromPoint = (event) => {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const direct = hit?.closest(".task-subtask-item[data-subtask-draggable]");
      if (direct) {
        if (direct === row || direct.closest(".task-subtask-list") !== list) return null;
        return direct;
      }
      // En el hueco entre dos filas se toma la mas cercana: sin esto la guia
      // parpadeaba al pasar por el espacio y soltar justo ahi no movia nada.
      // Solo dentro de la propia lista, para que pasar por encima de la barra
      // lateral o de otro pendiente no mueva nada.
      if (!hit || !list.contains(hit)) return null;
      let nearest = null;
      let bestDistance = Infinity;
      list.querySelectorAll(".task-subtask-item[data-subtask-draggable]").forEach((candidate) => {
        if (candidate === row) return;
        const rect = candidate.getBoundingClientRect();
        const distance = Math.abs(event.clientY - (rect.top + rect.height / 2));
        if (distance < bestDistance) {
          bestDistance = distance;
          nearest = candidate;
        }
      });
      return nearest;
    };

    const updateGuide = (event) => {
      const target = targetFromPoint(event);
      clearSubtaskDropGuides();
      dragState.lastTarget = target;
      if (!target) return;
      dragState.lastDirection = subtaskDropDirection(target, event);
      target.classList.toggle("drop-before", dragState.lastDirection === "before");
      target.classList.toggle("drop-after", dragState.lastDirection === "after");
    };

    const move = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      const distance = Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y);
      if (!dragState.active && distance < 6) return;
      event.preventDefault();
      activate();
      updateGuide(event);
    };

    const stop = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      // Un clic suelto (sin arrastre) sigue su camino: no se toca el evento.
      if (!dragState.active) {
        cleanup();
        return;
      }
      event.preventDefault();
      updateGuide(event);
      const target = dragState.lastTarget;
      const direction = dragState.lastDirection;
      const targetId = target?.dataset.subtaskId || "";
      cleanup();
      if (targetId && targetId !== sourceId) {
        if (reorderPendingSubtaskByDrop(parentTaskId, sourceId, targetId, direction)) {
          tasksModule();
        }
      }
    };

    const cancel = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      cleanup();
    };

    document.addEventListener("pointermove", move, { passive: false });
    document.addEventListener("pointerup", stop, { passive: false });
    document.addEventListener("pointercancel", cancel);
  }

  // ── Arrastrar un hito dentro de su lista ────────────────────────────────
  // Mismo gesto que el de las tareas internas, un nivel mas abajo: se tira de la fila
  // del hito y se suelta sobre otro de la MISMA lista. La fila de la tarea no se entera,
  // porque su arrastre ignora todo lo que haya dentro de `.task-subtask-checklist`.
  const CHECKLIST_DRAG_IGNORE_SELECTOR = 'button, input, select, textarea, label, a, [contenteditable="true"]';

  function beginChecklistPointerDrag(row, startEvent) {
    if (startEvent.button !== undefined && startEvent.button !== 0) return;
    if (startEvent.target instanceof Element && startEvent.target.closest(CHECKLIST_DRAG_IGNORE_SELECTOR)) return;

    const parentTaskId = row.dataset.parentTaskId || "";
    const subtaskId = row.dataset.subtaskId || "";
    const sourceId = row.dataset.checklistItemId || "";
    if (!parentTaskId || !subtaskId || !sourceId) return;

    const { task, taskIndex } = findPendingTaskById(parentTaskId);
    if (!task || taskIndex < 0) return;
    const parentId = taskId(task, taskIndex);
    if (!canCurrentUserControlTask(parentId)) return;

    // Un hito solo se reordena entre los de su propia tarea.
    const list = row.closest(".task-subtask-checklist");
    if (!list) return;

    const startPoint = { x: startEvent.clientX, y: startEvent.clientY };
    const dragState = {
      active: false,
      lastTarget: null,
      lastDirection: "before",
      pointerId: startEvent.pointerId
    };

    const cleanup = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", stop);
      document.removeEventListener("pointercancel", cancel);
      setEditingPresence(null);
      clearChecklistDropTargets();
    };

    const activate = () => {
      if (dragState.active) return;
      dragState.active = true;
      row.classList.add("dragging");
      window.getSelection()?.removeAllRanges();
      setEditingPresence({
        action: "Moviendo",
        id: parentId,
        title: task[0]
      });
    };

    const targetFromPoint = (event) => {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const direct = hit?.closest(".task-subtask-checklist-item[data-checklist-draggable]");
      if (direct) {
        if (direct === row || direct.closest(".task-subtask-checklist") !== list) return null;
        return direct;
      }
      if (!hit || !list.contains(hit)) return null;
      let nearest = null;
      let bestDistance = Infinity;
      list.querySelectorAll(".task-subtask-checklist-item[data-checklist-draggable]").forEach((candidate) => {
        if (candidate === row) return;
        const rect = candidate.getBoundingClientRect();
        const distance = Math.abs(event.clientY - (rect.top + rect.height / 2));
        if (distance < bestDistance) {
          bestDistance = distance;
          nearest = candidate;
        }
      });
      return nearest;
    };

    const updateGuide = (event) => {
      const target = targetFromPoint(event);
      clearChecklistDropGuides();
      dragState.lastTarget = target;
      if (!target) return;
      dragState.lastDirection = subtaskDropDirection(target, event);
      target.classList.toggle("drop-before", dragState.lastDirection === "before");
      target.classList.toggle("drop-after", dragState.lastDirection === "after");
    };

    const move = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      const distance = Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y);
      if (!dragState.active && distance < 6) return;
      event.preventDefault();
      activate();
      updateGuide(event);
    };

    const stop = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      // Un clic suelto (sin arrastre) sigue su camino: marcar, editar y borrar un hito
      // se hacen con un clic normal sobre la misma fila.
      if (!dragState.active) {
        cleanup();
        return;
      }
      event.preventDefault();
      updateGuide(event);
      const target = dragState.lastTarget;
      const direction = dragState.lastDirection;
      const targetId = target?.dataset.checklistItemId || "";
      cleanup();
      if (targetId && targetId !== sourceId) {
        if (reorderPendingSubtaskChecklistByDrop(parentTaskId, subtaskId, sourceId, targetId, direction)) {
          tasksModule();
        }
      }
    };

    const cancel = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      cleanup();
    };

    document.addEventListener("pointermove", move, { passive: false });
    document.addEventListener("pointerup", stop, { passive: false });
    document.addEventListener("pointercancel", cancel);
  }

  function resetDailySubtasks() {
    const hoy = localDayKey();
    if (!hoy) return;
    let cambios = false;
    tablero.tareas.forEach((task, index) => {
      if (!Array.isArray(task)) return;
      if (task[3] === "Completado") return;
      if (isTaskLockedByOtherUser(taskId(task, index))) return;
      const subtasks = pendingSubtasks(task);
      let tocado = false;
      subtasks.forEach((subtask) => {
        if (!isDailySubtask(subtask)) return;
        // Sin fecha de cierre no se sabe de que dia es el check: se deja como esta antes
        // que borrar sin querer algo que se acaba de marcar hoy.
        const cerrada = normalizeText(subtask.status) === "completado";
        const diaDelCheck = cerrada ? localDayKey(subtask.completedAt || "") : "";
        const reabrir = Boolean(diaDelCheck) && diaDelCheck < hoy;
        let cambiada = false;
        if (reabrir) {
          const quien = suitePersonKey(subtask.completedBy || subtask.owner || task[1] || "");
          if (quien) {
            subtask.dailyLog = mergeSubtaskDailyLogs(subtaskDailyLog(subtask), { [diaDelCheck]: quien });
          }
          subtask.status = "Pendiente";
          subtask.completedAt = "";
          subtask.completedBy = "";
          // La diaria empieza el dia como empezo el anterior: el reloj vuelve a donde estaba
          // antes de que el check lo subiera al 100 %.
          reopenSubtaskProgress(subtask);
          cambiada = true;
        }
        // Una diaria a medias tambien amanece limpia: los hitos de ayer se desmarcan aunque
        // la tarea entera nunca se diera por hecha.
        if (resetDailySubtaskChecklist(subtask, hoy, reabrir ? diaDelCheck : "")) cambiada = true;
        if (!cambiada) return;
        subtask.updatedAt = nextSubtaskStamp(subtask);
        // Si la diaria esta compartida con otro tablero, la otra fila se desmarca igual.
        propagateSubtaskSync(subtask);
        tocado = true;
      });
      if (!tocado) return;
      task[TASK_SUBTASKS_INDEX] = subtasks;
      task[TASK_UPDATED_AT_INDEX] = nextTaskStamp(taskEditStamp(task));
      cambios = true;
    });
    if (cambios) saveTaskState({ reason: "diaria-reabierta" });
  }

  // La otra mitad de la pareja. Se busca por `syncId` en todo el tablero: asi sigue
  // funcionando aunque el pendiente cambie de nombre, de vista o de posicion.
  function findSyncedSubtaskPartner(syncId, selfSubtaskId) {
    const id = String(syncId || "").trim();
    if (!id) return null;
    for (let index = 0; index < tablero.tareas.length; index += 1) {
      const task = tablero.tareas[index];
      if (!Array.isArray(task)) continue;
      const subtasks = pendingSubtasks(task);
      const subtask = subtasks.find((item) => subtaskSyncId(item) === id && item.id !== selfSubtaskId);
      if (subtask) return { task, taskIdValue: taskId(task, index), subtask, subtasks };
    }
    return null;
  }

  function restoreDeletedSubtask(parentTaskId, subtask, index) {
    const { task } = findPendingTaskById(parentTaskId);
    if (!task) return;
    const subtasks = pendingSubtasks(task);
    const now = new Date().toISOString();
    subtasks.splice(
      Math.min(Math.max(index, 0), subtasks.length),
      0,
      // Vuelve como tarea normal: la pareja del «Día a día» se deshizo al borrarla, y
      // revivir la marca la dejaria enlazada a una fila que ya no existe.
      normalizePendingSubtask({
        ...subtask,
        id: generatedTaskId("subtask"),
        updatedAt: now,
        syncId: "",
        syncFromTaskId: "",
        syncFromTitle: ""
      })
    );
    // Se renumera para que la tarea vuelva exactamente a su lugar.
    subtasks.forEach((item, order) => {
      if (item.order === order) return;
      item.order = order;
      // La marca de edicion evita que el orden viejo de la BBDD pise el nuevo.
      item.updatedAt = nextSubtaskStamp(item);
    });
    task[TASK_SUBTASKS_INDEX] = subtasks;
    saveTaskState({ reason: "subtarea-restaurada" });
    if (typeof agenteEliminaciones !== "undefined") {
      for (const [clave, eliminacion] of agenteEliminaciones) {
        if (eliminacion.tarea_id === parentTaskId && eliminacion.subtask.id === subtask.id) agenteEliminaciones.delete(clave);
      }
    }
    if (state.active === "tasks") tasksModule();
  }

  function pendingSubtasksContent(task, parentTaskId, owners, locked = false, controls = "") {
    const subtasks = pendingSubtasks(task);
    // A nombre de quién nace una tarea interna escrita aquí. Con una persona en el filtro
    // «Responsable» se está viendo su trabajo y nada más, así que lo que se agregue es suyo:
    // antes salía el responsable del tablero, y en un tablero de Jorge con el filtro en Diego
    // la tarea nacía de Jorge sin que se notara. Sin filtro manda el tablero, como siempre.
    const ownerFilter = state.taskOwner && state.taskOwner !== "Todos" ? state.taskOwner : "";
    const defaultOwner = ownerFilter || task?.[1] || currentSuiteUserName();
    const actionDisabled = locked ? "disabled" : "";
    const ownerOptions = owners.map((owner) => encodeURIComponent(owner)).join("|");
    const open = subtasksExpanded(parentTaskId);
    // El filtro «Responsable» de arriba manda tambien aqui dentro: recortaba los pendientes
    // pero dejaba a la vista las tareas internas de la otra persona, que es justo lo que no
    // se quiere ver al filtrar. Las tareas sin responsable se quedan: no son de nadie, y
    // esconderlas haria desaparecer trabajo sin avisar. (ownerFilter se calcula arriba, que es
    // donde decide tambien a nombre de quien nace una tarea nueva.)
    const allBlocks = pendingSubtaskBlocks(subtasks);
    const visibleBlocks = ownerFilter
      ? allBlocks.filter((block) => subtaskMatchesOwnerFilter(block.subtask, ownerFilter))
      : allBlocks;
    const visibleSubtasks = ownerFilter
      ? visibleBlocks.flatMap((block) => [block.subtask, ...block.followUps])
      : subtasks;
    const hiddenCount = subtasks.length - visibleSubtasks.length;
    // A donde puede mandar sus tareas este pendiente. Sin destinos (el propio tablero del
    // dia cuando el de Claude esta cerrado, por ejemplo) el boton solo sale en las filas
    // que ya estan compartidas, para poder quitarlas.
    const syncTargets = syncBoardTargets(parentTaskId);
    const completedCount = visibleSubtasks.filter((subtask) => normalizeText(subtask.status) === "completado").length;
    return {
      toolbar: `
        <div class="task-toolbar">
          ${controls}
          <span class="task-subtasks-progress" title="${completedCount} de ${visibleSubtasks.length} tareas completadas${ownerFilter ? ` · ${escapeHtml(ownerFilter)}` : ""}">${completedCount}/${visibleSubtasks.length}${hiddenCount ? ` · ${hiddenCount} ${hiddenCount === 1 ? "oculta" : "ocultas"}` : ""}</span>
          <button class="task-subtasks-toggle" type="button" data-subtasks-toggle aria-expanded="${open}" aria-controls="subtasks-${escapeHtml(parentTaskId)}" aria-label="${open ? "Minimizar tareas" : "Mostrar tareas"}" title="${open ? "Minimizar tareas" : "Mostrar tareas"}">${open ? "−" : "+"}</button>
        </div>
      `,
      body: `
      <div class="task-subtasks" id="subtasks-${escapeHtml(parentTaskId)}" data-subtasks-panel="${escapeHtml(parentTaskId)}" ${open ? "" : "hidden"}>
        <div class="task-subtask-body">
          <form class="task-subtask-form" data-subtask-form data-parent-task-id="${escapeHtml(parentTaskId)}">
            <input name="title" placeholder="Agregar tarea interna" autocomplete="off" />
            <select name="owner">${owners.map((owner) => `<option value="${escapeHtml(owner)}" ${isSameSuitePerson(owner, defaultOwner) ? "selected" : ""}>${escapeHtml(owner)}</option>`).join("")}</select>
            <label class="task-subtask-date">Inicio <input name="startDate" type="date" /></label>
            <label class="task-subtask-date">Fin <input name="endDate" type="date" /></label>
            <button class="btn primary" type="submit">Agregar</button>
          </form>
          <div class="task-subtask-list">
            ${
              visibleBlocks.length
                ? visibleBlocks
                    .map((block, blockIndex, blocks) => {
                      const subtask = block.subtask;
                      const done = normalizeText(subtask.status) === "completado";
                      const daily = isDailySubtask(subtask);
                      // El robot encendido: esta tarea se está haciendo con Claude Code.
                      const usaClaude = isClaudeSubtask(subtask);
                      // Arrastrada: quedo abierta cuando el tablero del dia cambio de nombre.
                      const carriedFrom = done ? "" : subtaskCarriedFrom(subtask, task);
                      // Una diaria esta bloqueada aunque el pendiente no lo este.
                      const rowLocked = locked || daily;
                      // Con el filtro puesto la lista esta incompleta: subir una fila la
                      // cruzaria con otra que no se ve, asi que el orden se queda quieto.
                      const orderLocked = rowLocked || Boolean(ownerFilter);
                      const dailyBlocks = blocks.filter((item) => isDailySubtask(item.subtask)).length;
                      const moveUpDisabled =
                        locked || Boolean(ownerFilter) || blockIndex === 0 || (!daily && blockIndex === dailyBlocks);
                      const moveDownDisabled =
                        locked ||
                        Boolean(ownerFilter) ||
                        blockIndex === blocks.length - 1 ||
                        (daily && blockIndex === dailyBlocks - 1);
                      const followUps = block.followUps;
                      const scheduleLabel = subtaskScheduleLabel(subtask);
                      const dateRangeLabel = subtaskDateRangeLabel(subtask);
                      const hasDates = Boolean(subtask.startDate || subtask.endDate || scheduleLabel);
                      const datesOpen = subtaskDatesExpanded(parentTaskId, subtask.id);
                      const datesSummary = subtaskDatesSummary(subtask);
                      const followUpOpen = done && !locked && subtaskFollowUpExpanded(parentTaskId, subtask.id);
                      const followUpOwner = subtask.owner || defaultOwner;
                      const links = subtaskLinks(subtask);
                      const linksOpen = !locked && subtaskLinksExpanded(parentTaskId, subtask.id);
                      const linksFull = links.length >= SUBTASK_LINKS_LIMIT;
                      // Cuánto va de esta tarea: el reloj de la fila y el deslizador que
                      // abre. Un seguimiento no lo lleva: vive dentro de la fila de su origen.
                      const progress = normalizeSubtaskProgress(subtask.progress);
                      const progressOpen = !locked && !subtask.followUpOf && subtaskProgressExpanded(parentTaskId, subtask.id);
                      const progressLabel = subtaskProgressLabel(progress);
                      // La lista de hitos: el tercer nivel. Una tarea diaria si tiene lista
                      // —lo que esta bloqueado en ella es la fila, no lo que lleva dentro—,
                      // y un seguimiento no, porque vive dentro de la fila de su origen.
                      const checklist = subtask.followUpOf ? [] : subtaskChecklist(subtask);
                      const checklistDone = subtaskChecklistDoneCount(subtask);
                      const checklistOpen = !locked && !subtask.followUpOf && subtaskChecklistExpanded(parentTaskId, subtask.id);
                      const checklistFull = checklist.length >= SUBTASK_CHECKLIST_LIMIT;
                      const checklistLabel = checklist.length
                        ? `Lista de esta tarea: ${checklistDone} de ${checklist.length} hitos hechos`
                        : "Lista: parte esta tarea en hitos para llevar el control";
                      // Compartir con el «Día a día» o con una lista: el boton aparece al
                      // pasar el raton y se queda fijo cuando la tarea ya esta compartida.
                      // No sale en los seguimientos ni en las diarias.
                      const synced = isSyncedSubtask(subtask);
                      const syncCopy = isSubtaskSyncCopy(subtask);
                      const showSync = !subtask.followUpOf && !daily && (synced || syncTargets.length > 0);
                      // De donde viene o a donde fue: en la copia esta escrito, y en el
                      // original se busca la otra mitad para poder nombrarla.
                      const syncPartnerBoard = synced && !syncCopy ? findSyncedSubtaskPartner(subtaskSyncId(subtask), subtask.id) : null;
                      const syncBoardName = syncCopy
                        ? subtask.syncFromTitle
                        : String(syncPartnerBoard?.task?.[0] || "");
                      const syncLabel = synced
                        ? syncCopy
                          ? `Quitar de este tablero: la tarea se queda solo en «${syncBoardName || "su pendiente"}»`
                          : syncBoardName
                            ? `Quitar de «${syncBoardName}»: la tarea se queda solo aquí`
                            : "Quitar del tablero compartido"
                        : syncTargets.length > 1
                          ? "Mandar a otro tablero o a una lista: la misma tarea en los dos sitios, se termina una sola vez"
                          : `Mandar a ${syncTargets[0]?.label || "otro tablero"}: la misma tarea en los dos sitios, se termina una sola vez`;
                      return `
                        <div class="task-subtask-item ${done ? "done" : ""} ${daily ? "daily" : ""} ${followUpOpen ? "followup-open" : ""}" ${orderLocked ? "" : `data-subtask-draggable data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" title="Arrastra la fila para reordenar esta tarea"`}>
                          <span class="task-subtask-order" aria-label="Ordenar tarea interna">
                            <button class="task-subtask-order-button" type="button" data-subtask-move="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" data-subtask-move-direction="up" aria-label="Subir tarea interna" title="Subir tarea interna" ${moveUpDisabled ? "disabled" : ""}></button>
                            <button class="task-subtask-order-button" type="button" data-subtask-move="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" data-subtask-move-direction="down" aria-label="Bajar tarea interna" title="Bajar tarea interna" ${moveDownDisabled ? "disabled" : ""}></button>
                          </span>
                          <button class="task-subtask-check" type="button" data-subtask-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} aria-label="${done ? "Reabrir" : "Completar"} tarea interna">${done ? "✓" : ""}</button>
                          <span class="task-subtask-main">
                            ${
                              daily
                                ? `<span class="task-subtask-daily-tag" title="Tarea diaria: queda anclada como primera, está bloqueada y el check se borra solo al día siguiente">Diaria</span>`
                                : ""
                            }
                            ${
                              carriedFrom
                                ? `<span class="task-subtask-carried-tag" title="Quedó abierta el ${escapeHtml(carriedFrom)} y se arrastra desde entonces">Viene del ${escapeHtml(carriedFrom)}</span>`
                                : ""
                            }
                            ${
                              subtask.followUpTitle
                                ? `<span class="task-subtask-followup-tag" title="Seguimiento de la tarea terminada: ${escapeHtml(subtask.followUpTitle)}">Seguimiento</span>`
                                : ""
                            }
                            ${
                              syncCopy
                                ? `<span class="task-subtask-sync-tag" title="Es la misma tarea de «${escapeHtml(subtask.syncFromTitle || "otro pendiente")}»: lo que se marque aquí se marca allá">${escapeHtml(subtask.syncFromTitle || "Proyecto")}</span>`
                                : ""
                            }
                            <span class="task-subtask-title" ${rowLocked ? (daily ? `title="Tarea diaria bloqueada: quita la marca para poder editarla"` : "") : `data-editable-subtask="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" title="Doble clic o Enter para editar"`}>${escapeHtml(subtask.title)}</span>
                            ${followUps
                              .map((followUp) => {
                                const followUpDone = normalizeText(followUp.status) === "completado";
                                const followUpHint = `Seguimiento de "${followUp.followUpTitle || subtask.title}"${followUp.owner ? ` · ${followUp.owner}` : ""}`;
                                return `<span class="task-subtask-followup ${followUpDone ? "done" : ""}" title="${escapeHtml(followUpHint)}">
                                  <button class="task-subtask-followup-check" type="button" data-subtask-toggle="${escapeHtml(followUp.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} aria-label="${followUpDone ? "Reabrir" : "Completar"} el seguimiento ${escapeHtml(followUp.title)}">${followUpDone ? "✓" : ""}</button>
                                  <span class="task-subtask-followup-text" ${locked ? "" : `data-editable-subtask="${escapeHtml(followUp.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" title="Doble clic o Enter para editar"`}>${escapeHtml(followUp.title)}</span>
                                  <button class="task-subtask-followup-remove" type="button" data-subtask-delete="${escapeHtml(followUp.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} aria-label="Borrar el seguimiento ${escapeHtml(followUp.title)}" title="Borrar este seguimiento">×</button>
                                </span>`;
                              })
                              .join("")}
                            ${
                              done
                                ? `<button class="task-subtask-followup-add ${followUpOpen ? "open" : ""}" type="button" data-subtask-followup-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-expanded="${followUpOpen ? "true" : "false"}" ${actionDisabled} aria-label="${followUpOpen ? "Cerrar la casilla del seguimiento" : followUps.length ? "Agregar otro punto de seguimiento a esta tarea terminada" : "Agregar un punto de seguimiento a esta tarea terminada"}" title="${followUpOpen ? "Cerrar la casilla del seguimiento" : followUps.length ? "Agregar otro punto: sigue en esta misma linea, sin terminar" : "Agregar un punto de seguimiento: sigue en esta misma linea, sin terminar"}">+</button>`
                                : ""
                            }
                          </span>
                          ${
                            followUpOpen
                              ? `
                            <form class="task-subtask-followup-form" data-subtask-followup-form data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-label="Seguimiento de ${escapeHtml(subtask.title)}">
                              <input name="title" type="text" placeholder="¿Qué quedó por hacer? Ej.: revisar actualización" autocomplete="off" aria-label="Seguimiento de ${escapeHtml(subtask.title)}" />
                              <select name="owner" aria-label="Responsable del seguimiento">${owners
                                .map(
                                  (owner) =>
                                    `<option value="${escapeHtml(owner)}" ${isSameSuitePerson(owner, followUpOwner) ? "selected" : ""}>${escapeHtml(owner)}</option>`
                                )
                                .join("")}</select>
                              <button class="btn primary" type="submit">Agregar</button>
                            </form>
                          `
                              : ""
                          }
                          ${
                            links.length
                              ? `<span class="task-subtask-links">${links
                                  .map(
                                    (link) =>
                                      `<a class="task-subtask-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" title="Abrir ${escapeHtml(link.url)}">${icons.link}<span>${escapeHtml(link.label)}</span></a>`
                                  )
                                  .join("")}</span>`
                              : ""
                          }
                          ${
                            checklist.length
                              ? `<button class="task-subtask-checklist-count ${checklistDone === checklist.length ? "complete" : ""}" type="button" data-subtask-checklist-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-expanded="${checklistOpen ? "true" : "false"}" aria-label="${checklistOpen ? "Cerrar" : "Abrir"} la lista de esta tarea" title="${escapeHtml(checklistLabel)}">${icons.checks}<span>${checklistDone}/${checklist.length}</span></button>`
                              : ""
                          }
                          ${
                            dateRangeLabel
                              ? `<span class="task-subtask-time task-subtask-daterange" title="Fechas de esta tarea interna: ${escapeHtml(datesSummary)}">${icons.calendar}<span>${escapeHtml(dateRangeLabel)}</span></span>`
                              : ""
                          }
                          ${
                            scheduleLabel
                              ? `<span class="task-subtask-time" title="Horario de esta tarea interna: ${escapeHtml(scheduleLabel)}">${icons.clock}<span>${escapeHtml(scheduleLabel)}</span></span>`
                              : ""
                          }
                          <span class="task-subtask-owner" ${locked ? "" : `data-subtask-owner-select="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" data-options="${escapeHtml(ownerOptions)}" tabindex="0" role="button" title="Doble clic para cambiar el responsable"`}>${escapeHtml(subtask.owner || "Sin responsable")}</span>
                          ${
                            subtask.followUpOf
                              ? ""
                              : `<span class="task-subtask-progress ${progressOpen ? "open" : ""}">
                            <span class="task-subtask-progress-panel">
                              <input class="task-subtask-progress-slider" type="range" min="0" max="100" step="${SUBTASK_PROGRESS_STEP}" value="${progress}" data-subtask-progress-input="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} aria-label="Avance de ${escapeHtml(subtask.title)}, de 0 a 100 por ciento" title="Arrastra de 0 a 100 %" />
                            </span>
                            <button class="task-subtask-progress-toggle ${progress > 0 ? "has-progress" : ""} ${progress > 0 && progress < 100 ? "is-running" : ""} ${progress >= 100 ? "is-complete" : ""}" type="button" data-subtask-progress-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-expanded="${progressOpen ? "true" : "false"}" ${actionDisabled} aria-label="${escapeHtml(progressLabel)}" title="${escapeHtml(progressLabel)}">${pendingSubtaskGaugeIcon(progress)}</button>
                          </span>`
                          }
                          <button class="task-subtask-claude-toggle ${usaClaude ? "is-claude" : ""}" type="button" data-subtask-claude="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-pressed="${usaClaude ? "true" : "false"}" ${actionDisabled} aria-label="${usaClaude ? "Quitar la marca de Claude Code" : "Marcar que esta tarea se hace con Claude Code"}" title="${usaClaude ? "Esta tarea se está haciendo con Claude Code. Pulsa para apagar el robot" : "Marcar que esta tarea se hace con Claude Code: el robot se enciende y lo ven los dos"}">${PENDING_SUBTASK_ROBOT_ICON}</button>
                          <button class="task-subtask-link-add ${links.length ? "has-links" : ""} ${linksOpen ? "open" : ""}" type="button" data-subtask-link-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-expanded="${linksOpen ? "true" : "false"}" ${actionDisabled} aria-label="${linksOpen ? "Cerrar la casilla del enlace" : "Agregar un enlace a esta tarea interna"}" title="${linksOpen ? "Cerrar la casilla del enlace" : "Agregar un enlace: se crea un botón al lado de la tarea"}">+</button>
                          ${
                            subtask.followUpOf
                              ? ""
                              : `<button class="task-subtask-checklist-toggle ${checklist.length ? "has-items" : ""} ${checklistOpen ? "open" : ""}" type="button" data-subtask-checklist-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-expanded="${checklistOpen ? "true" : "false"}" ${actionDisabled} aria-label="${checklistOpen ? "Cerrar la lista de hitos" : "Abrir la lista de hitos de esta tarea"}" title="${escapeHtml(checklistOpen ? "Cerrar la lista" : checklistLabel)}">${icons.checks}</button>`
                          }
                          ${
                            showSync
                              ? `<button class="task-subtask-sync-toggle ${synced ? "is-synced" : ""}" type="button" data-subtask-board-sync="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-pressed="${synced ? "true" : "false"}" ${actionDisabled} aria-label="${synced ? "Quitar esta tarea del tablero compartido" : "Compartir esta tarea con otro tablero"}" title="${escapeHtml(syncLabel)}">${icons.sync}</button>`
                              : ""
                          }
                          ${
                            subtask.followUpOf
                              ? ""
                              : `<button class="task-subtask-daily-toggle ${daily ? "is-daily" : ""}" type="button" data-subtask-daily="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-pressed="${daily ? "true" : "false"}" ${actionDisabled} aria-label="${daily ? "Quitar la marca de tarea diaria" : "Convertir en tarea diaria"}" title="${daily ? "Quitar de diarias: vuelve a ser una tarea normal" : "Convertir en tarea diaria: queda anclada como primera y bloqueada"}">${icons.refresh}</button>`
                          }
                          <span class="task-subtask-dates ${hasDates ? "has-dates" : ""} ${datesOpen ? "open" : ""}">
                            <span class="task-subtask-date-fields">
                              <label class="task-subtask-date ${subtask.startDate ? "" : "is-empty"}">Inicio <input type="date" data-subtask-date="startDate" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" value="${escapeHtml(subtask.startDate || "")}" ${actionDisabled} /></label>
                              <label class="task-subtask-date ${subtask.endDate ? "" : "is-empty"}">Fin <input type="date" data-subtask-date="endDate" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" value="${escapeHtml(subtask.endDate || "")}" ${actionDisabled} /></label>
                              <label class="task-subtask-date ${subtask.startTime ? "" : "is-empty"}">Desde <input type="time" data-subtask-time="startTime" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" value="${escapeHtml(subtask.startTime || "")}" ${actionDisabled} /></label>
                              <label class="task-subtask-date ${subtask.endTime ? "" : "is-empty"}">Hasta <input type="time" data-subtask-time="endTime" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" value="${escapeHtml(subtask.endTime || "")}" ${actionDisabled} /></label>
                            </span>
                            <button class="task-subtask-date-toggle" type="button" data-subtask-dates-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-expanded="${datesOpen ? "true" : "false"}" aria-label="${datesOpen ? "Ocultar" : "Mostrar"} las fechas de esta tarea interna" title="${escapeHtml(datesSummary)}">${icons.calendar}</button>
                          </span>
                          ${
                            done
                              ? daily
                                ? `<button class="btn task-subtask-done" type="button" data-subtask-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} title="Reabrir la tarea diaria para el dia de hoy">Reabrir</button>`
                                : `<button class="btn task-subtask-delete" type="button" data-subtask-delete="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} title="Borrar tarea interna">Borrar</button>`
                              : `<button class="btn task-subtask-done" type="button" data-subtask-toggle="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} title="Marcar tarea interna como hecha">Hecho</button>`
                          }
                          ${
                            linksOpen
                              ? `
                            <form class="task-subtask-link-form" data-subtask-link-form data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}">
                              <input name="url" type="text" placeholder="${linksFull ? "Ya hay " + SUBTASK_LINKS_LIMIT + " enlaces en esta tarea" : "Pega el enlace (https://...)"}" autocomplete="off" ${linksFull ? "disabled" : ""} />
                              <input name="label" type="text" placeholder="Nombre del botón (DOC)" maxlength="${SUBTASK_LINK_LABEL_LIMIT}" autocomplete="off" ${linksFull ? "disabled" : ""} />
                              <button class="btn primary" type="submit" ${linksFull ? "disabled" : ""}>Guardar</button>
                              ${links
                                .map(
                                  (link) =>
                                    `<button class="task-subtask-link-remove" type="button" data-subtask-link-delete="${escapeHtml(link.id)}" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" title="Quitar ${escapeHtml(link.url)}">${escapeHtml(link.label)} ×</button>`
                                )
                                .join("")}
                            </form>
                          `
                              : ""
                          }
                          ${
                            checklistOpen
                              ? `
                            <div class="task-subtask-checklist" aria-label="Lista de ${escapeHtml(subtask.title)}">
                              ${
                                checklist.length
                                  ? checklist
                                      .map((item) => {
                                        const hechoPor = item.doneBy ? ` · lo marcó ${item.doneBy}` : "";
                                        const itemLinks = subtaskChecklistItemLinks(item);
                                        const itemLinksOpen = !locked && subtaskChecklistLinksExpanded(parentTaskId, subtask.id, item.id);
                                        const itemLinksFull = itemLinks.length >= SUBTASK_LINKS_LIMIT;
                                        // Un hito se arrastra solo si la lista entera se puede mover: con el
                                        // pendiente bloqueado por otro usuario, aqui dentro tampoco se ordena.
                                        const itemDragAttrs = locked
                                          ? ""
                                          : `data-checklist-draggable data-checklist-item-id="${escapeHtml(item.id)}" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" title="Arrastra el hito para reordenarlo"`;
                                        return `<span class="task-subtask-checklist-item ${item.done ? "done" : ""}" ${itemDragAttrs}>
                                  <button class="task-subtask-checklist-check" type="button" data-subtask-checklist-check="${escapeHtml(item.id)}" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} aria-label="${item.done ? "Desmarcar" : "Marcar"} el hito ${escapeHtml(item.title)}" title="${escapeHtml(item.done ? `Hecho${hechoPor}` : "Marcar este hito como hecho")}">${item.done ? "✓" : ""}</button>
                                  <span class="task-subtask-checklist-text" data-editable-subtask="${escapeHtml(subtask.id)}" data-checklist-item="${escapeHtml(item.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" title="Doble clic o Enter para editar">${escapeHtml(item.title)}</span>
                                  ${
                                    itemLinks.length
                                      ? `<span class="task-subtask-links">${itemLinks
                                          .map(
                                            (link) =>
                                              `<a class="task-subtask-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" title="Abrir ${escapeHtml(link.url)}">${icons.link}<span>${escapeHtml(link.label)}</span></a>`
                                          )
                                          .join("")}</span>`
                                      : ""
                                  }
                                  <button class="task-subtask-checklist-link-add ${itemLinks.length ? "has-links" : ""} ${itemLinksOpen ? "open" : ""}" type="button" data-subtask-checklist-link-toggle="${escapeHtml(item.id)}" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" aria-expanded="${itemLinksOpen ? "true" : "false"}" ${actionDisabled} aria-label="${itemLinksOpen ? "Cerrar la casilla del enlace" : `Agregar un enlace al hito ${escapeHtml(item.title)}`}" title="${itemLinksOpen ? "Cerrar la casilla del enlace" : "Agregar un enlace: se crea un botón al lado del hito"}">+</button>
                                  <button class="task-subtask-checklist-remove" type="button" data-subtask-checklist-delete="${escapeHtml(item.id)}" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" ${actionDisabled} aria-label="Quitar el hito ${escapeHtml(item.title)}" title="Quitar este hito">×</button>
                                  ${
                                    itemLinksOpen
                                      ? `<form class="task-subtask-link-form task-subtask-checklist-link-form" data-subtask-checklist-link-form data-checklist-item-id="${escapeHtml(item.id)}" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}">
                                    <input name="url" type="text" placeholder="${itemLinksFull ? "Ya hay " + SUBTASK_LINKS_LIMIT + " enlaces en este hito" : "Pega el enlace (https://...)"}" autocomplete="off" ${itemLinksFull ? "disabled" : ""} />
                                    <input name="label" type="text" placeholder="Nombre del botón (DOC)" maxlength="${SUBTASK_LINK_LABEL_LIMIT}" autocomplete="off" ${itemLinksFull ? "disabled" : ""} />
                                    <button class="btn primary" type="submit" ${itemLinksFull ? "disabled" : ""}>Guardar</button>
                                    ${itemLinks
                                      .map(
                                        (link) =>
                                          `<button class="task-subtask-link-remove" type="button" data-subtask-checklist-link-delete="${escapeHtml(link.id)}" data-checklist-item-id="${escapeHtml(item.id)}" data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}" title="Quitar ${escapeHtml(link.url)}">${escapeHtml(link.label)} ×</button>`
                                      )
                                      .join("")}
                                  </form>`
                                      : ""
                                  }
                                </span>`;
                                      })
                                      .join("")
                                  : `<span class="task-subtask-checklist-empty">Esta tarea aún no tiene hitos.</span>`
                              }
                              <form class="task-subtask-checklist-form" data-subtask-checklist-form data-subtask-id="${escapeHtml(subtask.id)}" data-parent-task-id="${escapeHtml(parentTaskId)}">
                                <input name="title" type="text" placeholder="${checklistFull ? "Ya hay " + SUBTASK_CHECKLIST_LIMIT + " hitos en esta lista" : "Nuevo hito. Ej.: Reporte de Royal Baby"}" maxlength="${SUBTASK_CHECKLIST_TITLE_LIMIT}" autocomplete="off" aria-label="Nuevo hito de ${escapeHtml(subtask.title)}" ${checklistFull ? "disabled" : ""} />
                                <button class="btn primary" type="submit" ${checklistFull ? "disabled" : ""}>Agregar</button>
                              </form>
                            </div>
                          `
                              : ""
                          }
                        </div>
                      `;
                    })
                    .join("")
                : ownerFilter
                  ? `<div class="task-subtask-empty">Sin tareas de ${escapeHtml(ownerFilter)} en este tablero.</div>`
                  : '<div class="task-subtask-empty">Aun no hay tareas internas.</div>'
            }
          </div>
        </div>
      </div>
    `
    };
  }
  const api = {
    configurar,
    pendingSubtasksContent,
    beginSubtaskPointerDrag,
    beginChecklistPointerDrag,
    openSubtaskOwnerSelect,
    resetDailySubtasks,
    openSubtaskSyncSelect,
    restoreDeletedSubtask,
    finishInlineSubtaskEdit,
    applySubtaskBoardSync,
    findSyncedSubtaskPartner,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesSubtareasPantalla = api;
})(typeof window === 'undefined' ? globalThis : window);
