(function (root) {
  'use strict';

  // Las piezas de Pendientes que no tocan estado: dar formato a un pendiente en Markdown, pintar el
  // medidor de subtareas, repartir el tiempo de un día, decidir si una tarea cae en un mes, armar el
  // texto de un aviso de asignación. Salió del index.html sin tocar una sola línea de su cuerpo.
  //
  // Esta es la segunda tanda. Se eligió al revés que la primera: en vez de partir de un tema, se
  // marcó todo nombre que alguien reasigna en cualquier parte del script —431 de ellos— y se movió
  // solo lo que no depende de ninguno. Por eso este módulo **no recibe nada**: no hay configurar(),
  // porque no hay nada que inyectar. Ver MODULARIDAD.md.
  //
  // Si al añadir algo aquí hiciera falta un configurar(), es señal de que esa pieza toca estado y
  // va en otra tanda, no en esta.

  // DEPENDENCIAS IMPLÍCITAS — 39 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 5 módulos:
  //   LRPendientesSubtareas  taskDateInputValue (7 veces), subtaskDatesKey (4 veces),
  //                          normalizeSubtaskProgress (3 veces), subtaskChecklist, subtaskGaugeTip,
  //                          SUBTASK_GAUGE_RADIUS, subtaskGaugeOffset, subtaskSyncId,
  //                          pendingSubtasks, collapsedSubtaskIds, openSubtaskProgressIds,
  //                          openSubtaskLinkIds, openSubtaskChecklistIds,
  //                          openSubtaskChecklistLinkIds, openSubtaskFollowUpIds, notifDayLabel,
  //                          pendingTaskList, pendingTaskStoredView, pendingTaskAutoView,
  //                          normalizeSubtaskProgressBack, taskTombstones, TASK_SUBTASKS_INDEX,
  //                          subtaskDateRangeLabel, subtaskLinks, subtaskChecklistDoneCount,
  //                          subtaskChecklistItemLinks, pendingSubtaskBlocks,
  //                          subtaskMatchesOwnerFilter, subtaskProgressLabel,
  //                          subtaskChecklistLinkKey, setSubtaskDatesExpanded
  //   LRIdentidad            suitePersonKey (3 veces), isSameSuitePerson (3 veces),
  //                          currentSuiteUserName
  //   LRFormato              normalizeText (10 veces), escapeHtml (3 veces)
  //   LRFechas               localDayKey (9 veces), localMonthKey (3 veces)
  //   LRIconos               icons

  function taskId(task, index) {
    if (!task[6]) task[6] = `task-${String(index + 1).padStart(3, "0")}`;
    return task[6];
  }

  function taskCreatedAt(task) {
    if (!task[7]) task[7] = new Date().toISOString();
    return task[7];
  }

  function completedTaskKey(task, index) {
    if (!task.completedRecordId) {
      task.completedRecordId = `completed-${task.id || "task"}-${task.completedAt || "sin-fecha"}-${index}`;
    }
    return task.completedRecordId;
  }

  function completedTaskIdentity(task) {
    return (
      task?.completedRecordId ||
      [
        task?.id || "task",
        task?.completedAt || task?.fecha_finalizacion || "sin-fecha",
        task?.action || task?.accion || "completada",
        normalizeText(task?.title || task?.titulo || ""),
        suitePersonKey(task?.owner || task?.responsable || "")
      ].join("|")
    );
  }

  // La lápida de una completada que alguien devolvió a pendientes. Usa la misma identidad
  // con la que el historial deduplica, así que tapa exactamente el mismo registro.
  function tumbaDeCompletada(task) {
    return `completed:${completedTaskIdentity(task)}`;
  }

  function taskStartDay(task) {
    return taskDateInputValue(task?.[5]) || localDayKey(taskCreatedAt(task)) || localDayKey();
  }

  function daysSinceTaskStart(task) {
    const startKey = taskStartDay(task);
    const start = new Date(`${startKey}T00:00:00`);
    const today = new Date(`${localDayKey()}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(today.getTime())) return 0;
    return Math.max(0, Math.floor((today - start) / 86400000));
  }

  function pendingBackupSignature(snapshot) {
    const value = JSON.stringify([
      snapshot.tasks || [],
      snapshot.completedTasks || [],
      snapshot.taskTimer || {},
      snapshot.tombstonesById || {}
    ]);
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function taskMatchesMonth(task, monthId) {
    if (!monthId) return true;
    const startMonth = localMonthKey(taskDateInputValue(task[5]) || "");
    const endMonth = localMonthKey(taskDateInputValue(task[2]) || "");
    if (!startMonth && !endMonth) return true;
    // Un pendiente atrasado sigue a la vista en el mes en curso hasta que se cierre. Si no,
    // justo los más urgentes desaparecían del tablero al cambiar de mes, mientras la métrica
    // «Vencidos» los seguía contando.
    if (endMonth && endMonth < monthId && monthId === localMonthKey() && task[3] !== "Completado") return true;
    if (startMonth && endMonth) {
      // Ordenar el rango: con las fechas invertidas, el pendiente no se veía en ningún mes.
      const from = startMonth <= endMonth ? startMonth : endMonth;
      const to = startMonth <= endMonth ? endMonth : startMonth;
      return from <= monthId && monthId <= to;
    }
    if (startMonth) return monthId >= startMonth;
    return monthId <= endMonth;
  }

  function mergedDailyTimerTotals(left, right) {
    const merged = {};
    [left, right].forEach((source) => {
      if (!source || typeof source !== "object") return;
      Object.entries(source).forEach(([day, totals]) => {
        if (!totals || typeof totals !== "object") return;
        merged[day] = { ...(merged[day] || {}) };
        Object.entries(totals).forEach(([userKey, seconds]) => {
          merged[day][userKey] = Math.max(
            Number(merged[day][userKey] || 0),
            Number(seconds || 0)
          );
        });
      });
    });
    return merged;
  }

  function mergedTaskDailyTimerTotals(left, right) {
    const merged = {};
    [left, right].forEach((source) => {
      if (!source || typeof source !== "object") return;
      Object.entries(source).forEach(([taskIdValue, dailyTotals]) => {
        if (!dailyTotals || typeof dailyTotals !== "object") return;
        merged[taskIdValue] = mergedDailyTimerTotals(merged[taskIdValue], dailyTotals);
      });
    });
    return merged;
  }

  function timerDailySegments(startAt, endAt = Date.now()) {
    const start = Number(startAt || 0);
    const end = Number(endAt || 0);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return {};

    const segments = {};
    let cursor = start;
    while (cursor < end) {
      const cursorDate = new Date(cursor);
      const nextDay = new Date(cursorDate);
      nextDay.setHours(24, 0, 0, 0);
      const segmentEnd = Math.min(end, nextDay.getTime());
      const dayKey = localDayKey(cursor);
      if (dayKey) {
        segments[dayKey] = (segments[dayKey] || 0) + Math.max(0, Math.floor((segmentEnd - cursor) / 1000));
      }
      cursor = segmentEnd;
    }
    return segments;
  }

  function formatWorkedMinutes(seconds) {
    const minutes = Math.floor(Number(seconds || 0) / 60);
    return `${minutes} min`;
  }

  function taskTimerFingerprint(task) {
    if (!task) return "";
    const base = `${normalizeText(task[0]).trim()}|${suitePersonKey(task[1])}`;
    return task[7] ? `${base}|${task[7]}` : base;
  }

  function taskTimerFingerprintFromEntry(entry) {
    if (!entry) return "";
    const base = `${normalizeText(entry.taskTitle).trim()}|${suitePersonKey(entry.taskOwner)}`;
    return entry.taskCreatedAt ? `${base}|${entry.taskCreatedAt}` : base;
  }

  function captureNewTaskDraft() {
    const form = document.getElementById("newTaskForm");
    if (!form) return null;
    const activeElement = document.activeElement;
    return {
      activeName: form.contains(activeElement) ? activeElement.name : "",
      dueDate: form.elements.dueDate?.value || "",
      owner: form.elements.owner?.value || "",
      priority: form.elements.priority?.value || "",
      startDate: form.elements.startDate?.value || "",
      title: form.elements.title?.value || ""
    };
  }

  function restoreNewTaskDraft(draft) {
    if (!draft) return;
    const form = document.getElementById("newTaskForm");
    if (!form) return;
    if (form.elements.title) form.elements.title.value = draft.title;
    if (form.elements.owner && draft.owner) form.elements.owner.value = draft.owner;
    if (form.elements.startDate) form.elements.startDate.value = draft.startDate;
    if (form.elements.dueDate) form.elements.dueDate.value = draft.dueDate;
    if (form.elements.priority && draft.priority) form.elements.priority.value = draft.priority;
    if (draft.activeName && form.elements[draft.activeName]) {
      form.elements[draft.activeName].focus();
    }
  }

  function syncNewTaskTodayDates(event) {
    const input = event.currentTarget;
    const today = localDayKey();
    if (!input?.value || input.value !== today) return;

    const form = input.form || document.getElementById("newTaskForm");
    if (!form) return;
    if (form.elements.startDate) form.elements.startDate.value = today;
    if (form.elements.dueDate) form.elements.dueDate.value = today;
  }

  function wireNewTaskDateSync() {
    document.querySelectorAll("#newTaskForm, [data-category-task-form]").forEach((form) => {
      [form.elements.startDate, form.elements.dueDate].forEach((input) => {
        if (!input) return;
        input.addEventListener("input", syncNewTaskTodayDates);
        input.addEventListener("change", syncNewTaskTodayDates);
      });
    });
  }

  // ¿Hay alguien escribiendo ahora mismo en el tablero? Si lo hay, redibujar le borra lo que
  // lleva tecleado y le mueve el cursor. Vale para el texto en línea, para los campos de los
  // formularios que ya tienen algo escrito —uno vacío no justifica bloquear el redibujo para
  // siempre— y para los desplegables abiertos.
  function hayEdicionEnCurso() {
    const activo = document.activeElement;
    if (!activo || !activo.closest?.(".task-module")) return false;
    if (activo.isContentEditable) return true;
    const etiqueta = activo.tagName;
    if (etiqueta === "INPUT" || etiqueta === "TEXTAREA") return String(activo.value || "") !== "";
    if (etiqueta === "SELECT") {
      return activo.classList.contains("badge-select") || activo.classList.contains("task-subtask-owner-select");
    }
    return false;
  }

  function isStorageCapacityError(error) {
    const text = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
    return /quota|storage|space|disk|size|limit|full|insufficient|exceeded/i.test(text);
  }

  function pendingHealthTime(value) {
    if (!value) return "sin confirmar";
    return new Date(value).toLocaleTimeString("es-PE", {
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function isSharedChannelDown(status) {
    return status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED";
  }

  // Lee la fila compartida y la aplica en pantalla. Solo se llama cuando hay algo nuevo (aviso
  // "changed" o updated_at distinto), porque cada lectura baja el tablero completo.
  function sharedRowStamp(row) {
    const stamp = Date.parse(row?.updated_at || "");
    return Number.isFinite(stamp) ? stamp : 0;
  }

  // "permission denied for table ..." (42501) o un JWT vencido: la pantalla seguia abierta pero la
  // sesion de Supabase se habia perdido, asi que las consultas llegaban como anonimas y la suite se
  // quedaba en "Modo local" sin avisar. Se intenta renovar la sesion y, si no hay, se vuelve al login.
  function isSharedAuthError(error) {
    const code = String(error?.code || "");
    const message = String(error?.message || "");
    return code === "42501" || code === "PGRST301" || code === "PGRST303" || /permission denied|jwt/i.test(message);
  }

  function taskLiveEditHtml(id, editorsByTask) {
    const editors = editorsByTask.get(id) || [];
    if (!editors.length) return "";
    const detail = editors
      .map((entry) => {
        const action = entry.editingTaskAction || "Editando";
        return `${entry.name || "Otro usuario"} ${action.toLowerCase()}`;
      })
      .join(", ");
    return `<span class="task-live-edit">${escapeHtml(detail)}</span>`;
  }

  // La línea naranja del tablero es para los problemas, no para el trabajo normal. Guardar es
  // trabajo normal: aparecía y desaparecía en cada tachado y en cada borrado, y como ocupa
  // sitio, la lista entera daba un salto cada vez. El estado «guardando» no se pierde: sigue
  // en el icono de la barra de arriba, que cambia sin mover la página, y en su globo de
  // detalle. Aquí abajo solo se asoma lo que pide hacer algo.
  function esProblemaDeSincronizacion(tone) {
    return tone === "warn" || tone === "danger";
  }

  function pendingStatusIcon(tone) {
    if (tone === "busy") return icons.refresh;
    return `<svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7z"></path>${tone === "ok" ? '<path d="m8 12 3 3 5-6"></path>' : '<path d="M12 8v5"></path><path d="M12 16h.01"></path>'}</svg>`;
  }

  function createAssignmentNotice(task, id, assignedTo) {
    return {
      assignedBy: currentSuiteUserName(),
      assignedTo,
      createdAt: new Date().toISOString(),
      id: `assignment-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}`,
      taskId: id,
      taskTitle: task?.[0] || "Nuevo pendiente asignado",
      // La fecha y la prioridad viajan con el aviso: son lo que decide si hay que soltar lo
      // que se está haciendo. Sin esto, el agente solo podría decir el título.
      taskDue: task?.[2] || "",
      taskPriority: task?.[4] || ""
    };
  }

  // Lo que el agente escribe en el chat cuando a alguien le cae un pendiente nuevo.
  function textoAvisoAsignacion(notice) {
    const quien = notice.assignedBy || "Otro usuario";
    const lineas = [`${quien} te asignó un pendiente: «${notice.taskTitle}».`];
    const detalles = [];
    const vence = taskDateInputValue(notice.taskDue);
    if (vence) {
      const hoy = localDayKey();
      const cuando = vence < hoy ? "vencido" : vence === hoy ? "vence hoy" : `vence el ${notifDayLabel(vence)}`;
      detalles.push(cuando);
    }
    if (notice.taskPriority) detalles.push(`prioridad ${String(notice.taskPriority).toLowerCase()}`);
    if (detalles.length) lineas.push(detalles.join(" · ") + ".");
    lineas.push("Dime «ordena mi día» y lo ubico entre lo que ya tienes.");
    return lineas.join("\n");
  }

  // Comparar las claves de día en texto y no dos Date: new Date("2026-11-02") es medianoche
  // UTC, que en Lima cae a las 19:00 del día anterior, así que una tarea que vencía hoy ya
  // aparecía vencida. localDayKey() usa la fecha local del equipo.
  function pendingTaskIsOverdue(task) {
    const due = taskDateInputValue(task[2]);
    if (!due) return false;
    return task[3] !== "Completado" && due < localDayKey();
  }

  function formatTimer(seconds) {
    const normalized = Math.max(0, Math.floor(Number(seconds || 0)));
    const hrs = Math.floor(normalized / 3600);
    const mins = Math.floor((normalized % 3600) / 60);
    const secs = normalized % 60;
    return [hrs, mins, secs].map((value) => String(value).padStart(2, "0")).join(":");
  }

  function parseTimerDuration(value) {
    const parts = String(value || "").trim().split(":");
    if (!parts.length || parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
    const numbers = parts.map(Number);
    const seconds = numbers.pop() || 0;
    const minutes = numbers.pop() || 0;
    const hours = numbers.pop() || 0;
    if (minutes > 59 || seconds > 59) return null;
    return hours * 3600 + minutes * 60 + seconds;
  }

  function selectEditableText(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  // Opciones del responsable: los usuarios de la Suite. Un responsable que ya no esta en la lista se
  // conserva como primera opcion para no perderlo al guardar otro cambio.
  function taskOwnerOptionsHtml(currentOwner, owners) {
    const current = String(currentOwner || "").trim();
    const options = current && !owners.some((owner) => isSameSuitePerson(owner, current)) ? [current, ...owners] : owners;
    // Un pendiente sin responsable guardado: sin esta opcion el desplegable ensenaba al
    // primer usuario de la lista como si fuera suyo. Ahora lo dice y se queda vacio.
    const placeholder = current ? "" : `<option value="" selected>Sin responsable</option>`;
    return (
      placeholder +
      options
        .map((owner) => `<option value="${escapeHtml(owner)}" ${isSameSuitePerson(owner, current) ? "selected" : ""}>${escapeHtml(owner)}</option>`)
        .join("")
    );
  }

  function beginRouteHeadingEdit(element) {
    element.dataset.original = element.textContent.trim();
    element.dataset.cancelEdit = "false";
    element.contentEditable = "true";
    element.focus();
    selectEditableText(element);
  }

  function beginRouteResponsibleEdit(element) {
    element.dataset.original = element.textContent.trim();
    element.dataset.cancelEdit = "false";
    element.contentEditable = "true";
    element.focus();
    selectEditableText(element);
  }

  function taskDropDirection(target, event) {
    const rect = target.getBoundingClientRect();
    return event.clientY > rect.top + rect.height / 2 ? "after" : "before";
  }

  function clearTaskDropGuides() {
    document.querySelectorAll(".task.drop-before, .task.drop-after").forEach((element) => {
      element.classList.remove("drop-before", "drop-after");
    });
  }

  function clearTaskDropTargets() {
    document.querySelectorAll(".task.dragging").forEach((element) => {
      element.classList.remove("dragging");
    });
    clearTaskDropGuides();
  }

  function focusSubtaskLinkInput(parentTaskId, subtaskId) {
    const form = document.querySelector(
      `[data-subtask-link-form][data-parent-task-id="${CSS.escape(String(parentTaskId || ""))}"][data-subtask-id="${CSS.escape(String(subtaskId || ""))}"]`
    );
    const input = form?.elements?.url;
    if (input && !input.disabled) input.focus();
  }

  function focusSubtaskFollowUpInput(parentTaskId, subtaskId) {
    const form = document.querySelector(
      `[data-subtask-followup-form][data-parent-task-id="${CSS.escape(String(parentTaskId || ""))}"][data-subtask-id="${CSS.escape(String(subtaskId || ""))}"]`
    );
    const input = form?.elements?.title;
    if (input && !input.disabled) input.focus();
  }

  function focusSubtaskChecklistInput(parentTaskId, subtaskId) {
    const form = document.querySelector(
      `[data-subtask-checklist-form][data-parent-task-id="${CSS.escape(String(parentTaskId || ""))}"][data-subtask-id="${CSS.escape(String(subtaskId || ""))}"]`
    );
    const input = form?.elements?.title;
    if (input && !input.disabled) input.focus();
  }

  function focusSubtaskChecklistLinkInput(parentTaskId, subtaskId, itemId) {
    const form = document.querySelector(
      `[data-subtask-checklist-link-form][data-parent-task-id="${CSS.escape(String(parentTaskId || ""))}"][data-subtask-id="${CSS.escape(String(subtaskId || ""))}"][data-checklist-item-id="${CSS.escape(String(itemId || ""))}"]`
    );
    const input = form?.elements?.url;
    if (input && !input.disabled) input.focus();
  }

  function clearSubtaskDropGuides() {
    document.querySelectorAll(".task-subtask-item.drop-before, .task-subtask-item.drop-after").forEach((element) => {
      element.classList.remove("drop-before", "drop-after");
    });
  }

  function clearSubtaskDropTargets() {
    document.querySelectorAll(".task-subtask-item.dragging").forEach((element) => {
      element.classList.remove("dragging");
    });
    clearSubtaskDropGuides();
  }

  function clearChecklistDropGuides() {
    document
      .querySelectorAll(".task-subtask-checklist-item.drop-before, .task-subtask-checklist-item.drop-after")
      .forEach((element) => {
        element.classList.remove("drop-before", "drop-after");
      });
  }

  function clearChecklistDropTargets() {
    document.querySelectorAll(".task-subtask-checklist-item.dragging").forEach((element) => {
      element.classList.remove("dragging");
    });
    clearChecklistDropGuides();
  }

  function pendingCategoryIdFromTitle(title) {
    const slug = normalizeText(title)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
    return `category-${slug || Date.now().toString(36)}`;
  }

  // El tablero fijo: el del dia. Nadie lo puso ahi a mano, entro por su nombre y ahi se
  // queda, con la Vista bloqueada para no sacarlo sin querer. Lo que se crea desde ahora
  // nace en Proyectos con la pestana escrita, asi que nunca cae aqui por como se llame.
  function isPendingTaskViewFixed(task) {
    return !pendingTaskList(task) && !pendingTaskStoredView(task) && pendingTaskAutoView(task) !== "proyectos";
  }

  // Una tarea diaria se hace todos los dias, asi que su check vale solo para el dia en
  // que se puso: al pasar el dia se desmarca sola y vuelve a salir pendiente, sin que
  // nadie tenga que darle a «Reabrir». El cierre de ayer no se tira: queda anotado en
  // `dailyLog` con el dia y la persona, para que el control del mes —el del tablero y el
  // del correo de la 1 y las 5— siga contando esa tarea en el dia que se hizo.
  // Los hitos de la diaria vuelven a cero igual que su check: la lista es el paso a paso
  // de ESE dia («Abrir alertas de gasto», «Revisar los presupuestos ingresados»), no una
  // lista que se completa una vez y se queda hecha para siempre. Asi que el 5/5 de ayer
  // amanece en 0/5 aunque nadie haya llegado a marcar la tarea entera como hecha.
  //
  // Un hito sin fecha propia no se sabe de que dia es, y se deja como esta antes que borrar
  // sin querer algo que se acaba de marcar hoy. La excepcion es la diaria que se cerro otro
  // dia: si el check de la tarea es de ayer, lo que lleva dentro tambien.
  function resetDailySubtaskChecklist(subtask, hoy, diaDeRespaldo) {
    const items = subtaskChecklist(subtask);
    if (!items.length) return false;
    let tocado = false;
    const siguientes = items.map((item) => {
      if (!item?.done) return item;
      const dia = localDayKey(item.doneAt || "") || diaDeRespaldo;
      if (!dia || dia >= hoy) return item;
      tocado = true;
      return { ...item, done: false, doneAt: "", doneBy: "" };
    });
    if (tocado) subtask.checklist = siguientes;
    return tocado;
  }

  function pendingCategoryMeta(category, groupTasks) {
    if (category?.responsibleLabel) return category.responsibleLabel;
    if (category?.owner) return `Responsables: ${category.owner}`;
    return defaultResponsibleSummaryForTasks(groupTasks);
  }

  function clearFormFieldError(input) {
    if (!input) return;
    input.classList.remove("field-invalid");
    input.removeAttribute("aria-invalid");
    const errorId = input.getAttribute("aria-describedby");
    if (errorId) document.getElementById(errorId)?.remove();
    input.removeAttribute("aria-describedby");
  }

  function showFormFieldError(form, fieldName, message) {
    const input = form?.elements?.[fieldName];
    if (!input) return;
    clearFormFieldError(input);
    const error = document.createElement("small");
    const errorId = `form-error-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    error.id = errorId;
    error.className = "form-field-error";
    error.textContent = message;
    error.setAttribute("role", "alert");
    input.classList.add("field-invalid");
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", errorId);
    (input.closest("label") || input.parentElement || form).appendChild(error);
    input.addEventListener("input", () => clearFormFieldError(input), { once: true });
    input.focus();
  }

  // Tarea que se está haciendo con Claude Code: la marca el robot rojo de la fila y la ven
  // los dos usuarios. Es solo una señal de quién está trabajando esa tarea; no la bloquea,
  // no la ancla y no la mueve de tablero.
  function isClaudeSubtask(subtask) {
    return Boolean(subtask?.claude);
  }

  // Terminar una tarea pone su reloj al 100 %: no queda trabajo a medias en algo ya hecho.
  // Se apunta en qué iba para devolverlo si alguien la reabre, y así un «Hecho» por error
  // no se lleva por delante el 70 % que llevaba.
  function completeSubtaskProgress(subtask) {
    if (!subtask || subtask.followUpOf) return;
    const actual = normalizeSubtaskProgress(subtask.progress);
    // Ya estaba al 100 % a mano: no hay nada que devolver después.
    if (actual >= 100) return;
    subtask.progressBack = actual;
    subtask.progress = 100;
    subtask.progressAt = subtask.updatedAt || new Date().toISOString();
  }

  // Reabrirla devuelve el reloj a donde estaba. Si el 100 % lo puso una persona con el
  // deslizador no hay nada apuntado y la tarea vuelve a estar abierta al 100 %, que es lo
  // que dijo esa persona.
  function reopenSubtaskProgress(subtask) {
    if (!subtask || subtask.followUpOf) return;
    const guardado = normalizeSubtaskProgressBack(subtask.progressBack);
    if (guardado === null) return;
    subtask.progress = guardado;
    subtask.progressBack = null;
    subtask.progressAt = subtask.updatedAt || new Date().toISOString();
  }

  // El reloj del botón de avance. Tres piezas: el anillo gris de fondo, el anillo de color
  // que se llena, la punta de la aguja, y el número dentro (un visto al llegar a 100, que
  // tres cifras no caben).
  function pendingSubtaskGaugeIcon(value) {
    const porcentaje = normalizeSubtaskProgress(value);
    const punta = subtaskGaugeTip(porcentaje);
    return (
      '<svg class="subtask-gauge" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      `<circle class="gauge-track" cx="12" cy="12" r="${SUBTASK_GAUGE_RADIUS}" />` +
      `<circle class="gauge-fill" cx="12" cy="12" r="${SUBTASK_GAUGE_RADIUS}" style="stroke-dashoffset: ${subtaskGaugeOffset(porcentaje)}" />` +
      `<circle class="gauge-tip" cx="${punta.x}" cy="${punta.y}" r="1.7" />` +
      `<text class="gauge-text" x="12" y="12.4">${porcentaje >= 100 ? "✓" : porcentaje}</text>` +
      "</svg>"
    );
  }

  function isSyncedSubtask(subtask) {
    return Boolean(subtaskSyncId(subtask));
  }

  // La copia que vive en el tablero de destino (la que se puede quitar sin tocar el origen).
  function isSubtaskSyncCopy(subtask) {
    return Boolean(subtaskSyncId(subtask) && subtask?.syncFromTaskId);
  }

  // Quita la copia del dia y deja la fila del proyecto como estaba. Devuelve si quito algo.
  function removeSyncedSubtaskCopy(entry) {
    if (!entry) return false;
    taskTombstones()[String(entry.subtask.id)] = {
      action: "subtarea-borrada",
      closedAt: Date.now(),
      closedBy: currentSuiteUserName(),
      title: entry.subtask.title || ""
    };
    entry.task[TASK_SUBTASKS_INDEX] = entry.subtasks.filter((item) => item.id !== entry.subtask.id);
    return true;
  }

  // Copiar un tablero: el duplicado nace justo debajo del original, en su mismo
  // grupo y color, con las tareas internas otra vez pendientes. El cronometro no
  // se copia porque el tiempo vive aparte, por id, asi que arranca en cero.
  // Descarga un pendiente completo en Markdown: título, datos del tablero, cada tarea
  // interna (con su responsable, fechas, enlaces y seguimientos) y su lista de hitos.
  // Siempre exporta TODAS las tareas, aunque el filtro de «Responsable» esté puesto.
  function pendingTaskToMarkdown(task) {
    const text = (value) => String(value ?? "").replace(/\s*\n\s*/g, " ").trim();
    const lines = [`# ${text(task[0]) || "Pendiente"}`, ""];
    const meta = [
      ["Responsable", task[1]],
      ["Estado", task[3]],
      ["Prioridad", task[4]],
      ["Inicio", taskDateInputValue(task[5])],
      ["Fin", taskDateInputValue(task[2])]
    ].filter(([, value]) => text(value));
    meta.forEach(([label, value]) => lines.push(`- **${label}:** ${text(value)}`));
    const subtasks = pendingSubtasks(task);
    const done = subtasks.filter((subtask) => normalizeText(subtask.status) === "completado").length;
    lines.push("", `## Tareas (${done}/${subtasks.length})`, "");
    const writeSubtask = (subtask, indent) => {
      const isDone = normalizeText(subtask.status) === "completado";
      const range = subtaskDateRangeLabel(subtask);
      const details = [subtask.owner, range, isDone ? "" : subtask.status !== "Pendiente" ? subtask.status : ""]
        .map(text)
        .filter(Boolean);
      const pad = "  ".repeat(indent);
      lines.push(`${pad}- [${isDone ? "x" : " "}] ${text(subtask.title)}${details.length ? ` — ${details.join(" · ")}` : ""}`);
      subtaskLinks(subtask).forEach((link) => lines.push(`${pad}  - [${text(link.label) || link.url}](${link.url})`));
      const checklist = subtaskChecklist(subtask);
      if (checklist.length) {
        lines.push(`${pad}  - Lista (${subtaskChecklistDoneCount(subtask)}/${checklist.length}):`);
        checklist.forEach((item) => {
          lines.push(`${pad}    - [${item.done ? "x" : " "}] ${text(item.title)}`);
          subtaskChecklistItemLinks(item).forEach((link) =>
            lines.push(`${pad}      - [${text(link.label) || link.url}](${link.url})`)
          );
        });
      }
    };
    if (!subtasks.length) lines.push("_Sin tareas internas._");
    pendingSubtaskBlocks(subtasks).forEach((block) => {
      writeSubtask(block.subtask, 0);
      block.followUps.forEach((followUp) => writeSubtask(followUp, 1));
    });
    return lines.join("\n") + "\n";
  }

  function criticalRouteHeadingKey(routeIndex) {
    return Number.isInteger(routeIndex) ? `route-${routeIndex}` : "unassigned";
  }

  function isValidHexColor(value) {
    return /^#[0-9a-f]{6}$/i.test(String(value || ""));
  }

  function taskSortDateValue(task) {
    const value = task?.[5] || task?.[2] || taskCreatedAt(task) || "";
    const time = value ? new Date(value).getTime() : 0;
    return Number.isFinite(time) ? time : 0;
  }

  function routeTaskScore(task, route) {
    const title = normalizeText(task?.[0] || "");
    let score = 0;
    route.keywords.forEach((keyword, index) => {
      if (title.includes(normalizeText(keyword))) score += 100 - index;
    });
    if (normalizeText(task?.[4] || "") === "alta") score += 18;
    if (task?.[2] && new Date(task[2]) < new Date(localDayKey())) score += 25;
    return score;
  }

  function defaultCriticalRouteHeading(route, routeIndex) {
    const headings = [
      "Claude sugiere: Medicion, leads y contenido",
      "Claude sugiere: Landing, trafico y SEO",
      "Claude sugiere: Paneles, reportes y decision",
      "Claude sugiere: Activacion comercial y seguimiento"
    ];
    if (Number.isInteger(routeIndex)) return headings[routeIndex] || `Claude sugiere: ${route.title}`;
    return "Claude sugiere: Priorizar y clasificar pendientes sueltos";
  }

  function defaultResponsibleSummaryForTasks(groupTasks) {
    const names = [...new Set(groupTasks.map((task) => task?.[1]).filter(Boolean))];
    if (!names.length) return "Sin responsable asignado";
    return `Responsables: ${names.join(", ")}`;
  }

  function taskPriorityWeight(task) {
    const priority = normalizeText(task?.[4] || "media");
    if (priority === "alta") return 0;
    if (priority === "media") return 1;
    return 2;
  }

  function setSubtasksExpanded(parentTaskId, expanded) {
    const id = String(parentTaskId || "");
    if (!id) return;
    if (expanded) collapsedSubtaskIds.delete(id);
    else collapsedSubtaskIds.add(id);
  }

  // ¿Tiene esta persona algo que hacer en este pendiente? Con tareas internas manda la
  // lista: entra si alguna es suya. Sin tareas internas no hay nada que recortar y manda
  // el responsable del pendiente.
  // Antes bastaba con ser el responsable del pendiente, y como casi todos los crea la
  // misma persona, filtrar por ella no quitaba ni uno: de diez pendientes salían los
  // diez, incluidos los tableros donde todo el trabajo es del otro, que aparecían vacíos
  // («0/0 · 2 ocultas»). El responsable del pendiente se compara por persona y no letra a
  // letra: «Jorge Luis» y «jorge luis» son el mismo.
  function pendingTaskMatchesOwnerFilter(task, owner) {
    const subtasks = pendingSubtasks(task);
    if (!subtasks.length) return isSameSuitePerson(task?.[1], owner);
    return subtasks.some((subtask) => subtaskMatchesOwnerFilter(subtask, owner));
  }

  function setSubtaskProgressExpanded(parentTaskId, subtaskId, expanded) {
    const key = subtaskDatesKey(parentTaskId, subtaskId);
    if (expanded) openSubtaskProgressIds.add(key);
    else openSubtaskProgressIds.delete(key);
  }

  // Mueve el reloj sin redibujar nada: es lo que sigue al dedo mientras se arrastra, y lo
  // que deja el botón en su sitio cuando se suelta.
  function paintSubtaskGauge(wrapper, value) {
    const boton = wrapper?.querySelector("[data-subtask-progress-toggle]");
    if (!boton) return;
    const porcentaje = normalizeSubtaskProgress(value);
    const punta = subtaskGaugeTip(porcentaje);
    const relleno = boton.querySelector(".gauge-fill");
    if (relleno) relleno.style.strokeDashoffset = subtaskGaugeOffset(porcentaje);
    const aguja = boton.querySelector(".gauge-tip");
    if (aguja) {
      aguja.setAttribute("cx", punta.x);
      aguja.setAttribute("cy", punta.y);
    }
    const numero = boton.querySelector(".gauge-text");
    if (numero) numero.textContent = porcentaje >= 100 ? "✓" : String(porcentaje);
    boton.classList.toggle("has-progress", porcentaje > 0);
    boton.classList.toggle("is-running", porcentaje > 0 && porcentaje < 100);
    boton.classList.toggle("is-complete", porcentaje >= 100);
    const texto = subtaskProgressLabel(porcentaje);
    boton.title = texto;
    boton.setAttribute("aria-label", texto);
  }

  function setSubtaskLinksExpanded(parentTaskId, subtaskId, expanded) {
    const key = subtaskDatesKey(parentTaskId, subtaskId);
    if (expanded) openSubtaskLinkIds.add(key);
    else openSubtaskLinkIds.delete(key);
  }

  function setSubtaskChecklistExpanded(parentTaskId, subtaskId, expanded) {
    const key = subtaskDatesKey(parentTaskId, subtaskId);
    if (expanded) openSubtaskChecklistIds.add(key);
    else openSubtaskChecklistIds.delete(key);
  }

  function setSubtaskChecklistLinksExpanded(parentTaskId, subtaskId, itemId, expanded) {
    const key = subtaskChecklistLinkKey(parentTaskId, subtaskId, itemId);
    if (expanded) openSubtaskChecklistLinkIds.add(key);
    else openSubtaskChecklistLinkIds.delete(key);
  }

  function setSubtaskFollowUpExpanded(parentTaskId, subtaskId, expanded) {
    const key = subtaskDatesKey(parentTaskId, subtaskId);
    if (expanded) openSubtaskFollowUpIds.add(key);
    else openSubtaskFollowUpIds.delete(key);
  }

  // Al clicar fuera, la casilla abierta se cierra en el sitio (sin redibujar, para no
  // perder lo que se este escribiendo en otra fila).
  function collapseOpenSubtaskDates(exceptWrapper) {
    document.querySelectorAll(".task-subtask-dates.open").forEach((wrapper) => {
      if (wrapper === exceptWrapper) return;
      const button = wrapper.querySelector("[data-subtask-dates-toggle]");
      if (!button) return;
      setSubtaskDatesExpanded(button.dataset.parentTaskId, button.dataset.subtaskDatesToggle, false);
      wrapper.classList.remove("open");
      button.setAttribute("aria-expanded", "false");
    });
  }

  // El deslizador del avance se pliega igual: en cuanto se trabaja en otra fila se va, y el
  // reloj se queda diciendo por dónde iba.
  function collapseOpenSubtaskProgress(exceptWrapper) {
    document.querySelectorAll(".task-subtask-progress.open").forEach((wrapper) => {
      if (wrapper === exceptWrapper) return;
      const button = wrapper.querySelector("[data-subtask-progress-toggle]");
      if (!button) return;
      setSubtaskProgressExpanded(button.dataset.parentTaskId, button.dataset.subtaskProgressToggle, false);
      wrapper.classList.remove("open");
      button.setAttribute("aria-expanded", "false");
    });
  }

  // Excel y Google Sheets tratan como fórmula cualquier celda que empiece por =, +, - o @, y
  // lo hacen aunque venga entre comillas. Un título de pendiente como
  // =HYPERLINK("http://sitio/?"&A1,"Haz clic") se ejecuta al abrir el archivo descargado, con
  // los datos de la hoja de quien lo abre. Un apóstrofo delante lo deja en texto, y Excel no
  // lo muestra. La tabulación y el retorno de carro van por lo mismo: algunos lectores los
  // usan para partir la celda.
  function csvCell(value) {
    let texto = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(texto)) texto = "'" + texto;
    return '"' + texto.replace(/"/g, '""') + '"';
  }

  const api = {taskId, taskCreatedAt, completedTaskKey, completedTaskIdentity, tumbaDeCompletada, taskStartDay, daysSinceTaskStart, pendingBackupSignature, taskMatchesMonth, mergedDailyTimerTotals, mergedTaskDailyTimerTotals, timerDailySegments, formatWorkedMinutes, taskTimerFingerprint, taskTimerFingerprintFromEntry, captureNewTaskDraft, restoreNewTaskDraft, syncNewTaskTodayDates, wireNewTaskDateSync, hayEdicionEnCurso, isStorageCapacityError, pendingHealthTime, isSharedChannelDown, sharedRowStamp, isSharedAuthError, taskLiveEditHtml, esProblemaDeSincronizacion, pendingStatusIcon, createAssignmentNotice, textoAvisoAsignacion, pendingTaskIsOverdue, formatTimer, parseTimerDuration, selectEditableText, taskOwnerOptionsHtml, beginRouteHeadingEdit, beginRouteResponsibleEdit, taskDropDirection, clearTaskDropGuides, clearTaskDropTargets, focusSubtaskLinkInput, focusSubtaskFollowUpInput, focusSubtaskChecklistInput, focusSubtaskChecklistLinkInput, clearSubtaskDropGuides, clearSubtaskDropTargets, clearChecklistDropGuides, clearChecklistDropTargets, pendingCategoryIdFromTitle, isPendingTaskViewFixed, resetDailySubtaskChecklist, pendingCategoryMeta, clearFormFieldError, showFormFieldError, isClaudeSubtask, completeSubtaskProgress, reopenSubtaskProgress, pendingSubtaskGaugeIcon, isSyncedSubtask, isSubtaskSyncCopy, removeSyncedSubtaskCopy, pendingTaskToMarkdown, criticalRouteHeadingKey, isValidHexColor, taskSortDateValue, routeTaskScore, defaultCriticalRouteHeading, defaultResponsibleSummaryForTasks, taskPriorityWeight, setSubtasksExpanded, pendingTaskMatchesOwnerFilter, setSubtaskProgressExpanded, paintSubtaskGauge, setSubtaskLinksExpanded, setSubtaskChecklistExpanded, setSubtaskChecklistLinksExpanded, setSubtaskFollowUpExpanded, collapseOpenSubtaskDates, collapseOpenSubtaskProgress, csvCell};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesFormato = api;
})(typeof window === 'undefined' ? globalThis : window);
