(function (root) {
  'use strict';

  // ── El orden del tablero de pendientes: a mano y por ruta crítica ──────────────────────────────
  // Dos asuntos que se mueven juntos porque hacen lo mismo desde dos lados: decidir en qué orden y
  // en qué grupo sale cada pendiente. El orden manual es lo que el usuario arrastra o mueve con las
  // flechas; la ruta crítica es el grupo que el algoritmo sugiere a partir de las palabras del
  // título, y que el orden manual puede desobedecer.
  //
  // POR QUÉ ESTAS DIECINUEVE Y NO LA PANTALLA. La tanda 53 iba a llevarse tasksModule con ellas, y
  // al medirlo pedía 48 inyecciones —el CRM pidió 9—. El motivo es un «let»:
  // lastTasksRenderSignature se reasigna dentro de tasksModule y se lee desde renderTasksIfActive,
  // que se queda en el index porque la llaman ocho sitios. Un let reasignado no sobrevive a
  // configurar(): el módulo se quedaría con la foto del arranque y la pantalla dejaría de
  // repintarse SIN UN ERROR EN CONSOLA. Antes de mover la pantalla hay que agrupar ese estado en un
  // objeto, como se hizo diez veces ya. Ver MODULARIDAD.md.
  //
  // Estas diecinueve sí salen porque no tocan «state» —el criterio que la cabecera de lista.js lleva
  // explicando desde su tanda— y porque los tres nombres que reasignan o mutan viajan con ellas:
  //   · draggedTaskId            «let» que el arrastre reasigna siete veces, y solo él lo usa
  //   · criticalRouteDefinitions el catálogo de rutas, que solo lee suggestedCriticalRoutes
  //   · los dos …Overrides       se MUTAN, no se reasignan, así que esos sí se pueden inyectar
  //
  // Archivo propio y no dentro de lista.js a propósito: esa cabecera ya avisa de que lleva cinco
  // asuntos juntos y de que partirlo sería rediseñar. Añadirle un sexto empeora lo que ya documenta.

  // DEPENDENCIAS IMPLÍCITAS — 9 nombres que este archivo usa sin declararlos y sin recibirlos por
  // configurar(). No llegan por ningún cable visible: el index.html los declara con «const» al
  // desestructurar los módulos, y un const de nivel superior vive en el ámbito global léxico, que la
  // cadena de ámbitos de este IIFE alcanza. NO están en window, así que no se ven con window.X.
  // Copiar este archivo sin llevarse lo de abajo da ReferenceError AL LLAMAR, no al cargar.
  //
  // AQUÍ ESCRIBÍ «ninguna» Y ERA MENTIRA. Mi medición solo buscaba nombres declarados en el index, y
  // estos nueve no están ahí: vienen de otro módulo, así que ni aparecían. Lo cazó la guarda
  // tests/dependencias/cabeceras.cjs, que no se fía de lo que diga la cabecera y vuelve a contar.
  //
  // Para llevarse este archivo hay que llevarse también este módulo:
  //   LRPendientesFormato  taskId (8 veces), clearTaskDropTargets (5 veces),
  //                        taskSortDateValue (4 veces), criticalRouteHeadingKey (2 veces),
  //                        routeTaskScore (2 veces), clearTaskDropGuides,
  //                        defaultCriticalRouteHeading, defaultResponsibleSummaryForTasks,
  //                        taskDropDirection
  //
  // Uno solo, y eso sí es lo bueno de este corte: la ruta crítica y el orden son aritmética sobre el
  // tablero, sin iconos, sin Supabase y sin «state».

  let tablero = {tareas: [], completadas: [], version: 0};
  let TASK_CATEGORY_INDEX = 8;
  let TASK_MANUAL_ORDER_INDEX = 11;
  let TASK_ROUTE_PIN_INDEX = 12;
  let CRITICAL_ROUTE_HEADINGS_STORAGE_KEY = '';
  let CRITICAL_ROUTE_RESPONSIBLES_STORAGE_KEY = '';
  let criticalRouteHeadingOverrides = {};
  let criticalRouteResponsibleOverrides = {};
  let defaultCriticalRouteColors = [];
  let canCurrentUserControlTask = () => true;
  let setEditingPresence = () => {};
  let saveTaskState = () => {};
  let tasksModule = () => {};

  function configurar(deps) {
    if (!deps) return;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.TASK_CATEGORY_INDEX !== undefined) TASK_CATEGORY_INDEX = deps.TASK_CATEGORY_INDEX;
    if (deps.TASK_MANUAL_ORDER_INDEX !== undefined) TASK_MANUAL_ORDER_INDEX = deps.TASK_MANUAL_ORDER_INDEX;
    if (deps.TASK_ROUTE_PIN_INDEX !== undefined) TASK_ROUTE_PIN_INDEX = deps.TASK_ROUTE_PIN_INDEX;
    if (deps.CRITICAL_ROUTE_HEADINGS_STORAGE_KEY !== undefined) CRITICAL_ROUTE_HEADINGS_STORAGE_KEY = deps.CRITICAL_ROUTE_HEADINGS_STORAGE_KEY;
    if (deps.CRITICAL_ROUTE_RESPONSIBLES_STORAGE_KEY !== undefined) CRITICAL_ROUTE_RESPONSIBLES_STORAGE_KEY = deps.CRITICAL_ROUTE_RESPONSIBLES_STORAGE_KEY;
    if (deps.criticalRouteHeadingOverrides !== undefined) criticalRouteHeadingOverrides = deps.criticalRouteHeadingOverrides;
    if (deps.criticalRouteResponsibleOverrides !== undefined) criticalRouteResponsibleOverrides = deps.criticalRouteResponsibleOverrides;
    if (deps.defaultCriticalRouteColors !== undefined) defaultCriticalRouteColors = deps.defaultCriticalRouteColors;
    if (deps.canCurrentUserControlTask !== undefined) canCurrentUserControlTask = deps.canCurrentUserControlTask;
    if (deps.setEditingPresence !== undefined) setEditingPresence = deps.setEditingPresence;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.tasksModule !== undefined) tasksModule = deps.tasksModule;
  }

  let draggedTaskId = null;

  // Al ordenar a mano, el resto del tablero se queda donde el usuario lo esta
  // viendo. Sin esto, sacar un pendiente de una ruta podia dejarla con uno solo,
  // disolverla y arrastrar a su compañero a otro grupo.
  function pinVisibleTasksToTheirGroups() {
    document.querySelectorAll("[data-task-draggable]").forEach((row) => {
      const groupKey = row.closest(".task-owner-group")?.dataset.groupKey || "";
      if (!groupKey) return;
      const index = tablero.tareas.findIndex((task, taskIndex) => taskId(task, taskIndex) === row.dataset.taskId);
      if (index < 0) return;
      const task = tablero.tareas[index];
      if (task[TASK_CATEGORY_INDEX] || taskRoutePin(task)) return;
      task[TASK_ROUTE_PIN_INDEX] = groupKey;
    });
  }

  function reorderTaskByDrop(sourceId, targetId, direction = "before") {
    if (!sourceId || !targetId || sourceId === targetId) {
      clearTaskDropTargets();
      draggedTaskId = null;
      return;
    }

    pinVisibleTasksToTheirGroups();

    // El tablero se dibuja por orden manual, pero el arreglo no tiene por qué estar en ese orden
    // (tareas nuevas, fusiones con otras sesiones). reordenarSoloLaMovida toma como vecinas las
    // del arreglo, así que sin esto el pendiente soltado recibía un orden entre dos tareas que
    // no eran las de al lado en pantalla y el arrastre «no hacía nada». Primero se fijan los ids
    // (se derivan de la posición) y luego se ordena el arreglo como se ve.
    tablero.tareas.forEach((task, index) => { if (Array.isArray(task)) taskId(task, index); });
    ensureTaskManualOrder();
    tablero.tareas.sort(compareTasksByManualOrder);

    // El grupo del destino se lee del DOM antes de mover, porque el re-render
    // posterior reconstruye las filas.
    const targetGroupKey =
      document
        .querySelector(`[data-task-draggable][data-task-id="${CSS.escape(targetId)}"]`)
        ?.closest(".task-owner-group")?.dataset.groupKey || "";

    const previousOrder = tablero.tareas.map((task, index) => taskId(task, index)).join("|");
    const sourceIndex = tablero.tareas.findIndex((task, index) => taskId(task, index) === sourceId);
    if (sourceIndex < 0) {
      clearTaskDropTargets();
      draggedTaskId = null;
      return;
    }

    const [movedTask] = tablero.tareas.splice(sourceIndex, 1);
    const targetIndex = tablero.tareas.findIndex((task, index) => taskId(task, index) === targetId);
    if (targetIndex < 0) {
      tablero.tareas.splice(sourceIndex, 0, movedTask);
      clearTaskDropTargets();
      draggedTaskId = null;
      return;
    }

    const previousGroupPin = taskRoutePin(movedTask);
    const previousCategory = movedTask[TASK_CATEGORY_INDEX];
    adoptGroupFromNeighbour(movedTask, tablero.tareas[targetIndex], targetGroupKey);
    const nuevoIndice = direction === "after" ? targetIndex + 1 : targetIndex;
    tablero.tareas.splice(nuevoIndice, 0, movedTask);
    reordenarSoloLaMovida(movedTask, nuevoIndice);
    draggedTaskId = null;
    const nextOrder = tablero.tareas.map((task, index) => taskId(task, index)).join("|");
    const groupChanged =
      taskRoutePin(movedTask) !== previousGroupPin || movedTask[TASK_CATEGORY_INDEX] !== previousCategory;
    if (nextOrder === previousOrder && !groupChanged) {
      clearTaskDropTargets();
      return;
    }
    saveTaskState({ reason: "orden-manual" });
    tasksModule();
  }

  function moveTaskWithArrow(button) {
    const taskIdToMove = button.dataset.taskMove;
    const direction = button.dataset.taskMoveDirection;
    if (!taskIdToMove || !canCurrentUserControlTask(taskIdToMove)) return;
    const item = button.closest("[data-task-draggable]");
    if (!item) return;
    // Se recorre el tablero entero, no solo el grupo: al pasar el borde el
    // pendiente se cambia de grupo en vez de quedarse atascado.
    const board = item.closest(".tasks") || document;
    const visibleItems = Array.from(board.querySelectorAll("[data-task-draggable]"));
    const currentIndex = visibleItems.findIndex((candidate) => candidate.dataset.taskId === taskIdToMove);
    if (currentIndex < 0) return;
    const target = direction === "up" ? visibleItems[currentIndex - 1] : visibleItems[currentIndex + 1];
    if (!target?.dataset.taskId) return;
    reorderTaskByDrop(taskIdToMove, target.dataset.taskId, direction === "up" ? "before" : "after");
  }

  function ensureTaskManualOrder() {
    let changed = false;
    tablero.tareas.forEach((task, index) => {
      if (!Array.isArray(task)) return;
      if (!hasManualOrder(task)) {
        task[TASK_MANUAL_ORDER_INDEX] = index;
        changed = true;
      }
    });
    return changed;
  }

  // Un hueco del arreglo vuelve como null al pasar por JSON, y Number(null) es 0:
  // sin este filtro esas tareas quedaban todas con orden 0, empatadas, y el tablero
  // caia de vuelta al orden por fecha y prioridad.
  function hasManualOrder(task) {
    const raw = task?.[TASK_MANUAL_ORDER_INDEX];
    if (raw === null || raw === undefined || raw === "") return false;
    return Number.isFinite(Number(raw));
  }

  // Arrastrar un pendiente renumeraba los 12, así que al fusionar parecía que los doce habían
  // cambiado: si Diego movía uno mientras yo movía otro, ganaba uno entero y el movimiento
  // del otro desaparecía. Ahora solo cambia de orden la tarea que se movió, con un valor
  // intermedio entre sus dos vecinas, igual que ya hacía topTaskManualOrder al crear una
  // nueva. Dos movimientos distintos tocan tareas distintas y se pueden fusionar los dos.
  //
  // Los intermedios se agotan: entre 1 y 2 caben 1,5 · 1,25 · 1,125… Cuando el hueco baja de
  // una milésima se renumera todo una vez, que con dos personas pasa muy de vez en cuando.
  function reordenarSoloLaMovida(movedTask, nuevoIndice) {
    const previa = tablero.tareas[nuevoIndice - 1];
    const siguiente = tablero.tareas[nuevoIndice + 1];
    const ordenPrevia = Array.isArray(previa) ? taskManualOrder(previa) : null;
    const ordenSiguiente = Array.isArray(siguiente) ? taskManualOrder(siguiente) : null;
    const finito = (valor) => valor !== null && Number.isFinite(valor) && valor !== Number.MAX_SAFE_INTEGER;

    if (finito(ordenPrevia) && finito(ordenSiguiente)) {
      if (ordenSiguiente - ordenPrevia < 0.001) {
        // Sin sitio entre las dos: se renumera todo y se vuelve a intentar.
        tablero.tareas.forEach((task, index) => {
          if (Array.isArray(task)) task[TASK_MANUAL_ORDER_INDEX] = index;
        });
        return;
      }
      movedTask[TASK_MANUAL_ORDER_INDEX] = (ordenPrevia + ordenSiguiente) / 2;
      return;
    }
    if (finito(ordenPrevia)) {
      movedTask[TASK_MANUAL_ORDER_INDEX] = ordenPrevia + 1;
      return;
    }
    if (finito(ordenSiguiente)) {
      movedTask[TASK_MANUAL_ORDER_INDEX] = ordenSiguiente - 1;
      return;
    }
    // Ninguna vecina tiene orden todavía: se numera todo una vez y queda la base puesta.
    tablero.tareas.forEach((task, index) => {
      if (Array.isArray(task)) task[TASK_MANUAL_ORDER_INDEX] = index;
    });
  }

  // Orden para que un pendiente nuevo quede primero sin renumerar (ni reescribir) los demas.
  function topTaskManualOrder() {
    const orders = tablero.tareas.filter(hasManualOrder).map((task) => Number(task[TASK_MANUAL_ORDER_INDEX]));
    return orders.length ? Math.min(...orders) - 1 : 0;
  }

  function taskManualOrder(task) {
    return hasManualOrder(task) ? Number(task[TASK_MANUAL_ORDER_INDEX]) : Number.MAX_SAFE_INTEGER;
  }

  function taskRoutePin(task) {
    const pin = task?.[TASK_ROUTE_PIN_INDEX];
    return typeof pin === "string" && pin ? pin : "";
  }

  // Al mover un pendiente junto a otro, adopta el grupo del vecino: si el vecino
  // esta en una categoria manual entra en esa categoria, y si esta en una ruta
  // sugerida queda fijado a esa ruta.
  function adoptGroupFromNeighbour(task, neighbourTask, neighbourGroupKey) {
    if (!Array.isArray(task) || !Array.isArray(neighbourTask)) return;
    const neighbourCategory = neighbourTask[TASK_CATEGORY_INDEX];
    if (neighbourCategory) {
      task[TASK_CATEGORY_INDEX] = neighbourCategory;
      task[TASK_ROUTE_PIN_INDEX] = "";
      return;
    }
    task[TASK_CATEGORY_INDEX] = "";
    task[TASK_ROUTE_PIN_INDEX] = neighbourGroupKey || "";
  }

  function compareTasksByManualOrder(left, right) {
    return taskManualOrder(left) - taskManualOrder(right);
  }

  function beginTaskPointerDrag(handle, startEvent) {
    if (startEvent.button !== undefined && startEvent.button !== 0) return;
    const sourceItem = handle.closest("[data-task-draggable]");
    if (!sourceItem) return;
    if (!canCurrentUserControlTask(sourceItem.dataset.taskId)) return;

    const sourceId = handle.dataset.taskDragHandle || sourceItem.dataset.taskId;
    const sourceIndex = tablero.tareas.findIndex((task, index) => taskId(task, index) === sourceId);
    if (sourceIndex < 0) return;

    const startPoint = { x: startEvent.clientX, y: startEvent.clientY };
    const dragState = {
      active: false,
      lastTarget: null,
      lastDirection: "before",
      pointerId: startEvent.pointerId,
      sourceId,
      sourceItem
    };

    let lastPoint = { clientX: startEvent.clientX, clientY: startEvent.clientY };
    let scrollFrame = 0;
    let cleanup = () => {
      window.cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      try {
        if (dragState.pointerId !== undefined && handle.hasPointerCapture?.(dragState.pointerId)) {
          handle.releasePointerCapture(dragState.pointerId);
        }
      } catch {
        // El navegador puede cancelar la captura si cambia la ventana activa.
      }
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", stop);
      document.removeEventListener("pointercancel", cancel);
      setEditingPresence(null);
      draggedTaskId = null;
      clearTaskDropTargets();
    };

    const activate = () => {
      if (dragState.active) return;
      dragState.active = true;
      draggedTaskId = sourceId;
      sourceItem.classList.add("dragging");
      setEditingPresence({
        action: "Moviendo",
        id: sourceId,
        title: tablero.tareas[sourceIndex][0]
      });
    };

    const targetFromPoint = (event) => {
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-task-draggable]");
      if (!target || target.dataset.taskId === sourceId) return null;
      return target;
    };

    const updateGuide = (event) => {
      const target = targetFromPoint(event);
      clearTaskDropGuides();
      dragState.lastTarget = target;
      if (!target) return;
      dragState.lastDirection = taskDropDirection(target, event);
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
      event.preventDefault();
      if (!dragState.active) {
        cleanup();
        return;
      }
      updateGuide(event);
      const target = dragState.lastTarget;
      const direction = dragState.lastDirection;
      cleanup();
      if (target?.dataset.taskId && target.dataset.taskId !== sourceId) {
        reorderTaskByDrop(sourceId, target.dataset.taskId, direction);
      }
    };

    const cancel = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      cleanup();
    };

    // Con el tablero largo el final no cabe en pantalla: pegado al borde superior o inferior la
    // página se desplaza sola mientras se arrastra, que es lo que faltaba para llegar al último.
    const autoScroll = () => {
      scrollFrame = 0;
      if (!dragState.active) return;
      const edge = 90;
      const y = lastPoint.clientY;
      let delta = 0;
      if (y < edge) delta = -Math.ceil(((edge - y) / edge) * 22);
      else if (y > window.innerHeight - edge) delta = Math.ceil(((y - (window.innerHeight - edge)) / edge) * 22);
      if (delta) {
        window.scrollBy(0, delta);
        updateGuide(lastPoint);
        scrollFrame = window.requestAnimationFrame(autoScroll);
      }
    };
    const trackPointer = (event) => {
      if (event.pointerId !== dragState.pointerId) return;
      lastPoint = { clientX: event.clientX, clientY: event.clientY };
      if (dragState.active && !scrollFrame) scrollFrame = window.requestAnimationFrame(autoScroll);
    };
    const detach = cleanup;
    cleanup = () => {
      document.removeEventListener("pointermove", trackPointer);
      detach();
    };

    startEvent.preventDefault();
    handle.setPointerCapture?.(startEvent.pointerId);
    document.addEventListener("pointermove", move, { passive: false });
    document.addEventListener("pointermove", trackPointer);
    document.addEventListener("pointerup", stop, { passive: false });
    document.addEventListener("pointercancel", cancel);
  }

  function setCriticalRouteHeading(key, value) {
    if (!key) return;
    const nextValue = String(value || "").trim();
    if (nextValue) {
      criticalRouteHeadingOverrides[key] = nextValue;
    } else {
      delete criticalRouteHeadingOverrides[key];
    }
    try {
      localStorage.setItem(CRITICAL_ROUTE_HEADINGS_STORAGE_KEY, JSON.stringify(criticalRouteHeadingOverrides));
    } catch {
      // El titulo se mantiene en memoria aunque el navegador bloquee localStorage.
    }
  }

  function setCriticalRouteResponsible(key, value) {
    if (!key) return;
    const nextValue = String(value || "").trim();
    if (nextValue) {
      criticalRouteResponsibleOverrides[key] = nextValue;
    } else {
      delete criticalRouteResponsibleOverrides[key];
    }
    try {
      localStorage.setItem(CRITICAL_ROUTE_RESPONSIBLES_STORAGE_KEY, JSON.stringify(criticalRouteResponsibleOverrides));
    } catch {
      // El responsable se mantiene en memoria aunque el navegador bloquee localStorage.
    }
  }

  // Hubo un color de ruta guardado por el usuario, pero nunca llegó a guardarse: la clave no
  // se escribía en ningún sitio y la lectura corría antes de que existiera su constante, así
  // que siempre devolvía []. Quedan los colores por defecto, que es lo que se veía.
  function criticalRouteColor(routeIndex) {
    return defaultCriticalRouteColors[routeIndex % defaultCriticalRouteColors.length];
  }

  const criticalRouteDefinitions = [
    {
      title: "Medicion -> Leads -> Contenido",
      keywords: ["sgtm", "pixel", "medicion", "tracking", "tag manager", "lead", "leads", "inversion", "contacto", "contenido", "reel", "reels", "grilla"]
    },
    {
      title: "Landing -> Trafico -> SEO",
      keywords: ["landing", "cotizacion", "charly", "merchant", "center", "seo", "campana", "campanas", "implementacion"]
    },
    {
      title: "Paneles -> Reporte -> Decision",
      keywords: ["panel", "dashboard", "reporte", "revision", "analisis", "rekluta", "rb", "amandor"]
    },
    {
      title: "Leads comerciales",
      keywords: ["contacto", "lead", "leads", "presentacion", "servicio", "medicion", "excambiare", "grilla"]
    }
  ];

  function suggestedCriticalRoutes(visibleTasks) {
    const usedTasks = new Set();
    return criticalRouteDefinitions
      .map((route, routeIndex) => {
        const routeKey = criticalRouteHeadingKey(routeIndex);
        // Los fijados a mano entran siempre en su grupo, sin pasar por el puntaje
        // ni por el tope de 4; los fijados a otro grupo no pueden caer aqui.
        const pinnedHere = visibleTasks
          .filter((task) => taskRoutePin(task) === routeKey)
          .map((task) => ({ task, score: routeTaskScore(task, route) }));
        pinnedHere.forEach((item) => usedTasks.add(item.task));
        const items = visibleTasks
          .map((task) => ({ task, score: routeTaskScore(task, route) }))
          .filter((item) => !taskRoutePin(item.task) && item.score > 0 && !usedTasks.has(item.task))
          .sort((left, right) => right.score - left.score || taskSortDateValue(left.task) - taskSortDateValue(right.task))
          .slice(0, 4)
          .concat(pinnedHere)
          .sort(
            (left, right) =>
              compareTasksByManualOrder(left.task, right.task) ||
              taskSortDateValue(left.task) - taskSortDateValue(right.task) ||
              right.score - left.score
          )
          .map((item) => {
            usedTasks.add(item.task);
            return { task: item.task };
          });
        return { ...route, items };
      })
      // Una ruta con un solo pendiente se descarta, salvo que alguien lo haya
      // movido ahi a mano: en ese caso el grupo debe seguir existiendo.
      .filter((route) => route.items.length >= 2 || route.items.some((item) => taskRoutePin(item.task)))
      .slice(0, 4);
  }

  function criticalTaskRouteMap(routes) {
    const map = new Map();
    routes.forEach((route, routeIndex) => {
      route.items.forEach((item, stepIndex) => {
        const index = tablero.tareas.indexOf(item.task);
        if (index < 0) return;
        const id = taskId(item.task, index);
        if (!map.has(id)) map.set(id, { routeIndex, stepIndex, route, item });
      });
    });
    return map;
  }

  function criticalRouteHeading(route, routeIndex) {
    return criticalRouteHeadingOverrides[criticalRouteHeadingKey(routeIndex)] || defaultCriticalRouteHeading(route, routeIndex);
  }

  function responsibleSummaryForTasks(key, groupTasks) {
    return criticalRouteResponsibleOverrides[key] || defaultResponsibleSummaryForTasks(groupTasks);
  }
  // Quince nombres salen, y la cuenta tiene su historia: en el primer intento eran once, porque
  // busqué las piezas que el index llama y me dejé cuatro. Las encontró el revisor del pull request.
  // Sin ellas, crear o restaurar un pendiente, arrastrar una tarea y guardar el título o el
  // responsable de una ruta lanzaban ReferenceError, cada uno al tocar esa parte, nunca al cargar.
  // reorderTaskByDrop no la llama el index: se la pasa a LRPendientesAgente. Ver MODULARIDAD.md.
  const api = {
    configurar,
    criticalRouteColor, suggestedCriticalRoutes, criticalTaskRouteMap, criticalRouteHeading,
    responsibleSummaryForTasks, setCriticalRouteHeading, setCriticalRouteResponsible,
    ensureTaskManualOrder, hasManualOrder, taskManualOrder, topTaskManualOrder,
    compareTasksByManualOrder, moveTaskWithArrow, reorderTaskByDrop, beginTaskPointerDrag,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesOrden = api;
})(typeof window === 'undefined' ? globalThis : window);
