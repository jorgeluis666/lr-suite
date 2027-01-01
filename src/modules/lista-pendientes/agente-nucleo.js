(function (root) {
  'use strict';

  // El cerebro del agente, su dock y lo que el agente puede hacer sobre el tablero: lo que
  // entiende una orden, la ejecuta, arma el resumen diario, redacta el cierre, y la ventana
  // flotante desde la que se habla con él.
  //
  // El núcleo salió en la sexta tanda, el dock en la 57 y el adaptador del tablero en la 58.
  // Las tres piezas estaban cableadas entre sí a través del index: él le inyectaba al núcleo las
  // funciones del dock, y al dock las del núcleo. Juntarlas borró once cables de un tirón.
  //
  // La 58 es la PRIMERA tanda de la campaña que sube los cables de un módulo, de 30 a 37, y se
  // hizo a sabiendas. tasksAgenteEjecutarExtendido llama al histórico de completadas y a la
  // sincronización de destinos, que siguen en el index; mientras sigan allí, esas nueve entradas
  // son el precio. Lo que se compra con ellas: lo que el agente puede hacer sobre el tablero es
  // lógica de producto, y en el index era lógica que el cliente no podía recibir actualizada.
  // Si algún día sale el histórico, cuatro de las nueve se van solas. Ver MODULARIDAD.md.
  //
  // Recibe 37 nombres: 4 objetos que viajan por referencia (tablero, taskTimer, state, sincro),
  // 2 «const» de arranque y el resto funciones. Ningún «let» vivo, a propósito.
  //
  // agenteResumenTimer y agente sí viven aquí dentro, y son los dos únicos «let» vivos del
  // archivo: nadie fuera los menciona, así que nadie se queda con una copia congelada.

  // DEPENDENCIAS IMPLÍCITAS — 87 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  //
  // Eran 41 antes de la 58 y son 87 ahora. No es que el archivo empeorara: esas dependencias ya
  // existían, pero vivían en el index, donde nadie las contaba. La cuenta que sube es la cuenta
  // que por fin se ve.
  // Para llevarse este archivo hay que llevarse también estos 14 módulos:
  //   LRPendientesOperaciones  addPendingSubtaskChecklistItem, addPendingSubtaskFollowUp,
  //                            addPendingSubtaskLink, createPendingSubtask, deletePendingSubtask,
  //                            deletePendingSubtaskChecklistItem, deletePendingSubtaskLink,
  //                            nextSubtaskStamp, propagateSubtaskSync, renamePendingSubtask,
  //                            renamePendingSubtaskChecklistItem, reorderPendingSubtaskByDrop,
  //                            togglePendingSubtask, togglePendingSubtaskChecklistItem,
  //                            togglePendingSubtaskClaude, togglePendingSubtaskDaily
  //   LRPendientesFormato      taskId (11 veces), formatTimer (6 veces), isSyncedSubtask (3 veces),
  //                            completedTaskKey (2 veces), setSubtasksExpanded (2 veces),
  //                            taskMatchesMonth (2 veces), isClaudeSubtask, isPendingTaskViewFixed,
  //                            setSubtaskChecklistExpanded, setSubtaskFollowUpExpanded,
  //                            setSubtaskLinksExpanded, timerDailySegments
  //   LRPendientesCronometro   activeTimerEntry (6 veces), timerSecondsForTask (5 veces),
  //                            isTaskLockedByOtherUser (3 veces), activeTimerWorkerName (2 veces),
  //                            currentUserActiveTaskId, elapsedSecondsForTask, finalizeTaskTimer,
  //                            forceUnlockTaskTimer, saveTimerState, timerEntryMatchesUser
  //   LRPendientesLista        isPendingBoardView (2 veces), createPendingList, deletePendingList,
  //                            duplicatePendingTask, forcePendingSync, pendingBoardViews,
  //                            renamePendingCategory, savePendingBoardView, sendPendingTaskToList,
  //                            updatePendingCategoryResponsible
  //   LRPendientesSubtareas    pendingSubtasks (18 veces), taskDateInputValue (14 veces),
  //                            isDailySubtask (3 veces), pendingTaskView (3 veces),
  //                            pendingTaskList (2 veces), subtaskChecklist (2 veces),
  //                            generatedTaskId, setSubtaskDatesExpanded, subtaskLinks,
  //                            subtaskSyncId
  //   LRIdentidad              currentSuiteUserName (13 veces), suitePersonKey (12 veces),
  //                            isSameSuitePerson (8 veces), hasSuiteAccess (3 veces),
  //                            currentSuiteUserIsSuperadmin, suitePendingOwnerName
  //   LRPendientesTableroPantalla
  //                            tasksModule (4 veces), deleteTask, setPendingTaskColor,
  //                            taskMonthOptions, updatePendingTaskView
  //   LRFechas                 localDayKey (9 veces), parseDayKey (3 veces), sumarDias (3 veces),
  //                            localMonthKey
  //   LRPendientesSubtareasPantalla
  //                            applySubtaskBoardSync, findSyncedSubtaskPartner,
  //                            restoreDeletedSubtask
  //   LRPendientesOrden        compareTasksByManualOrder, setCriticalRouteHeading,
  //                            setCriticalRouteResponsible
  //   LRAcceso                 currentSuiteUserCanAccessModule, panelSuite
  //   LRSupabase               ensureSharedPendingClient, sharedPendingConfig
  //   LRFormato                normalizeText (9 veces), escapeHtml (8 veces)
  //   LRIconos                 icons
  //
  // Y usa el objeto global entero de otro módulo, no un nombre suelto suyo:
  //   LRPendientesCatalogo

  let state = {active: ""};
  let saveActiveModule = () => {};
  let render = () => {};
  let gastoAgenteInforme = () => {};
  let sincro = {destinos: []};
  let criticalRoutePalette = [];
  let canCurrentUserControlTask = () => true;
  let loadArchivedCompletedTasks = () => [];
  let syncBoardTargets = () => [];
  let restoreCompletedTask = () => {};
  let openCompletedTaskHistory = () => {};
  let downloadCompletedTasksTable = () => {};
  let syncBoardFromDestino = () => {};
  let gastoAgenteEjecutar = () => {};
  let gastoAgenteEtiqueta = () => {};
  let acrmAgenteInforme = () => {};
  let acrmAgenteEjecutar = () => {};
  let acrmAgenteEtiqueta = () => {};
  let findPendingTaskById = () => {};
  let pendingScoreForUser = () => {};
  let dailyWorkedSecondsForUser = () => {};
  let tablero = {tareas: [], completadas: []};
  let pendingTaskCategory = () => {};
  let TASK_COLOR_INDEX = 10;
  let manualPendingCategories = () => [];
  let pendingListById = () => {};
  let createPendingTask = () => {};
  let toggleTaskTimer = () => {};
  let completeTask = () => {};
  let reorderTaskByDrop = () => {};
  let saveTaskState = () => {};
  let updatePendingTaskOwner = () => {};
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  let openTasksDailySecondsForUser = () => {};
  let activeDailySecondsForUser = () => {};
  let taskTimer = {};

  function configurar(deps) {
    if (deps.state !== undefined) state = deps.state;
    if (deps.saveActiveModule !== undefined) saveActiveModule = deps.saveActiveModule;
    if (deps.render !== undefined) render = deps.render;
    if (deps.gastoAgenteInforme !== undefined) gastoAgenteInforme = deps.gastoAgenteInforme;
    if (deps.sincro !== undefined) sincro = deps.sincro;
    if (deps.criticalRoutePalette !== undefined) criticalRoutePalette = deps.criticalRoutePalette;
    if (deps.canCurrentUserControlTask !== undefined) canCurrentUserControlTask = deps.canCurrentUserControlTask;
    if (deps.loadArchivedCompletedTasks !== undefined) loadArchivedCompletedTasks = deps.loadArchivedCompletedTasks;
    if (deps.syncBoardTargets !== undefined) syncBoardTargets = deps.syncBoardTargets;
    if (deps.restoreCompletedTask !== undefined) restoreCompletedTask = deps.restoreCompletedTask;
    if (deps.openCompletedTaskHistory !== undefined) openCompletedTaskHistory = deps.openCompletedTaskHistory;
    if (deps.downloadCompletedTasksTable !== undefined) downloadCompletedTasksTable = deps.downloadCompletedTasksTable;
    if (deps.syncBoardFromDestino !== undefined) syncBoardFromDestino = deps.syncBoardFromDestino;
    if (deps.gastoAgenteEjecutar !== undefined) gastoAgenteEjecutar = deps.gastoAgenteEjecutar;
    if (deps.gastoAgenteEtiqueta !== undefined) gastoAgenteEtiqueta = deps.gastoAgenteEtiqueta;
    if (deps.acrmAgenteInforme !== undefined) acrmAgenteInforme = deps.acrmAgenteInforme;
    if (deps.acrmAgenteEjecutar !== undefined) acrmAgenteEjecutar = deps.acrmAgenteEjecutar;
    if (deps.acrmAgenteEtiqueta !== undefined) acrmAgenteEtiqueta = deps.acrmAgenteEtiqueta;
    if (deps.findPendingTaskById !== undefined) findPendingTaskById = deps.findPendingTaskById;
    if (deps.pendingScoreForUser !== undefined) pendingScoreForUser = deps.pendingScoreForUser;
    if (deps.dailyWorkedSecondsForUser !== undefined) dailyWorkedSecondsForUser = deps.dailyWorkedSecondsForUser;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.pendingTaskCategory !== undefined) pendingTaskCategory = deps.pendingTaskCategory;
    if (deps.TASK_COLOR_INDEX !== undefined) TASK_COLOR_INDEX = deps.TASK_COLOR_INDEX;
    if (deps.manualPendingCategories !== undefined) manualPendingCategories = deps.manualPendingCategories;
    if (deps.pendingListById !== undefined) pendingListById = deps.pendingListById;
    if (deps.createPendingTask !== undefined) createPendingTask = deps.createPendingTask;
    if (deps.toggleTaskTimer !== undefined) toggleTaskTimer = deps.toggleTaskTimer;
    if (deps.completeTask !== undefined) completeTask = deps.completeTask;
    if (deps.reorderTaskByDrop !== undefined) reorderTaskByDrop = deps.reorderTaskByDrop;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.updatePendingTaskOwner !== undefined) updatePendingTaskOwner = deps.updatePendingTaskOwner;
    if (deps.openTasksDailySecondsForUser !== undefined) openTasksDailySecondsForUser = deps.openTasksDailySecondsForUser;
    if (deps.activeDailySecondsForUser !== undefined) activeDailySecondsForUser = deps.activeDailySecondsForUser;
    if (deps.taskTimer !== undefined) taskTimer = deps.taskTimer;
  }

  const AGENTE_MAX_TAREAS = 30;

  const AGENTE_MAX_INTERNAS = 10;

  const AGENTE_LARGO_MENSAJE = 4000;

  const AGENTE_ESTADOS = ["Pendiente", "En proceso", "Bloqueado"];

  const AGENTE_PRIORIDADES = ["Alta", "Media", "Baja"];

  // Lo que no puede hacer el navegador: Google Calendar se toca con el refresh token de la
  // agencia, que vive en la Edge Function. Estas dos herramientas se ejecutan allá.
  const AGENTE_EN_SERVIDOR = new Set(["ver_agenda", "agendar_reunion"]);

  // ── Un agente por módulo ─────────────────────────────────────────────────────────────
  // El panel, el icono, la confirmación de cada acción y el formato de los mensajes son los
  // mismos para todos. Lo que cambia vive en el perfil: a qué Edge Function le habla, qué
  // contexto le manda, qué herramientas sabe ejecutar y cómo se presenta.
  //
  // Cada perfil guarda su propia conversación, así que cambiar de módulo cambia de agente sin
  // que ninguno vea lo del otro: el de Pendientes nunca recibe el informe de gasto, y el de
  // gasto nunca recibe el tablero. Para sumar un módulo basta con otra entrada aquí y su
  // función en supabase/functions.
  const AGENTE_PERFILES = {
    tasks: {
      id: "tasks",
      funcion: "pendientes-agente",
      titulo: "Agente IA",
      subtitulo: "Te acompaña a cerrar tus pendientes",
      // Color del icono flotante: así se sabe con cuál se está hablando antes de leer nada.
      tono: "pendientes",
      // El cronómetro del día solo tiene sentido en Pendientes.
      conTiempo: true,
      apertura: "Resume cómo voy y dime por dónde sigo.",
      sugerencias: [
        "¿Por dónde sigo ahora?",
        "Arma mi plan de hoy",
        "¿Cómo voy de tiempo?",
        "Parte esta tarea en pasos"
      ],
      // Consultar la agenda no cambia nada, así que no se le pide permiso a nadie: se responde
      // sola y la conversación sigue. Todo lo que mueve algo pasa por la confirmación.
      sinConfirmar: new Set(LRPendientesCatalogo.consultas),
      contexto: () => tasksAgenteInforme(),
      ejecutar: (nombre, entrada) => tasksAgenteEjecutar(nombre, entrada),
      etiqueta: (uso) => tasksAgenteEtiqueta(uso)
    },
    gasto: {
      id: "gasto",
      funcion: "gasto-agente",
      titulo: "Agente de Gasto",
      subtitulo: "Vigila el pacing del mes, marca por marca",
      tono: "gasto",
      conTiempo: false,
      apertura: "Dime cómo va el mes y qué marca hay que tocar hoy.",
      sugerencias: [
        "¿Qué marca se va a pasar?",
        "¿Quién deja plata sin usar?",
        "¿Qué cambió ayer?",
        "Reparte lo que queda"
      ],
      // Mirar una marca solo mueve la pantalla: no hay nada que confirmar.
      sinConfirmar: new Set(["ver_marca"]),
      contexto: () => gastoAgenteInforme(),
      ejecutar: (nombre, entrada) => gastoAgenteEjecutar(nombre, entrada),
      etiqueta: (uso) => gastoAgenteEtiqueta(uso)
    },
    prospeccion: {
      id: "prospeccion",
      funcion: "acrm-agente",
      titulo: "Agente de Prospección",
      subtitulo: "De lead a venta, sin perder a nadie",
      tono: "acrm",
      conTiempo: false,
      apertura: "",
      sugerencias: [
        "¿Cómo va el marcador?",
        "¿A quién contacto ahora?",
        "¿Dónde se rompe el embudo?",
        "Ya le escribí, anótalo"
      ],
      // Abrir la ficha y leer el hilo solo son lecturas: no hay nada que confirmar. Registrar
      // un mensaje o mover una etapa sí, porque mueven el marcador del mes.
      sinConfirmar: new Set(["ver_contacto", "ver_hilo"]),
      contexto: () => acrmAgenteInforme(),
      ejecutar: (nombre, entrada) => acrmAgenteEjecutar(nombre, entrada),
      etiqueta: (uso) => acrmAgenteEtiqueta(uso)
    }
  };

  // Lo del panel en sí, que es uno solo y se reusa.
  const agenteUI = { abierto: false, montado: false, perfil: "" };

  // Una conversación por perfil, en paralelo: al volver a un módulo, su agente sigue donde se
  // quedó.
  const agenteEstados = {};

  function agenteEstado(id) {
    if (!agenteEstados[id]) {
      agenteEstados[id] = {
        ocupado: false,
        error: "",
        // Historial tal como lo pide la API: los turnos del asistente se guardan completos
        // (pensamiento incluido) y se devuelven sin tocar, que es lo que exige el modelo.
        mensajes: [],
        // tool_use_id -> { ok, texto }: lo que se le muestra a la persona de cada acción.
        notas: {},
        // Avisos que escribe la propia suite, no el modelo: «te asignaron esto». Se pintan
        // como burbuja del agente pero viven FUERA de `mensajes` a propósito. Si entraran
        // ahí, una conversación podría empezar con un turno del asistente y la siguiente
        // llamada a la API fallaría, porque el primer mensaje tiene que ser del usuario.
        avisos: [],
        propuesta: null
      };
    }
    return agenteEstados[id];
  }

  function agenteLimpio(valor, largo = 160) {
    return String(valor ?? "")
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, largo);
  }

  function agenteDuracion(segundos) {
    const total = Math.max(0, Math.floor(Number(segundos || 0)));
    const horas = Math.floor(total / 3600);
    const minutos = Math.floor((total % 3600) / 60);
    if (!horas && !minutos) return "menos de 1 min";
    // Las horas justas se dicen «3 h», no «3 h 0 min»: el cero no aporta nada y se lee mal en
    // los mensajes del día, donde esta duración sale varias veces por línea.
    if (!horas) return `${minutos} min`;
    return minutos ? `${horas} h ${minutos} min` : `${horas} h`;
  }

  function agenteHoyTexto() {
    return new Date().toLocaleDateString("es-PE", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  function agenteFechaHora(iso) {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) return agenteLimpio(iso, 40);
    return fecha.toLocaleString("es-PE", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  // «Failed to fetch» no le dice nada a nadie: casi siempre es que la Edge Function todavía
  // no está desplegada o que se cayó la conexión.
  function agenteMensajeError(error) {
    const texto = String(error?.message || error || "").trim();
    if (!texto || /failed to fetch|networkerror|load failed/i.test(texto)) {
      // Nombra la función del módulo en el que se está: con dos agentes, «pendientes-agente»
      // fijo mandaba a revisar la función equivocada.
      const funcion = agentePerfil()?.funcion || "pendientes-agente";
      return `No se pudo contactar al agente. Revisa tu conexión y que la función «${funcion}» esté desplegada en Supabase.`;
    }
    return texto;
  }

  // El responsable que proponga el modelo se amarra a un usuario real de la Suite; si no
  // coincide con ninguno, la tarea queda con quien está conversando.
  function agenteResponsable(nombre, respaldo = "") {
    const pedido = String(nombre || "").trim();
    const conocido = agenteResponsables().find((owner) => isSameSuitePerson(owner, pedido));
    return conocido || respaldo || currentSuiteUserName();
  }

  function agenteCronometro() {
    const id = currentUserActiveTaskId();
    const entrada = id ? activeTimerEntry(id) : null;
    if (!id || !entrada?.startedAt) return null;
    const { task } = findPendingTaskById(id);
    return {
      id,
      titulo: task ? task[0] : entrada.taskTitle || "una tarea",
      segundos: elapsedSecondsForTask(id),
      tramo: Math.floor((Date.now() - entrada.startedAt) / 1000)
    };
  }

  // ── El control que lleva el agente ───────────────────────────────────────────────────
  // Cuánto cierra cada persona, hoy y en el mes. Va dentro del contexto del agente porque es
  // la mitad del trabajo que no se ve en el tablero: el tablero dice qué falta, el control
  // dice quién lo está sacando. Es lo mismo que le llega a cada uno por correo a la 1 y a las
  // 5 p. m. (scripts/correo/resumen-persona.mjs).
  function agenteMarcador() {
    const hoy = localDayKey();
    const mes = localMonthKey();
    return agenteResponsables().map((nombre) => ({
      nombre,
      ...pendingScoreForUser(nombre, hoy, mes),
      segundos: dailyWorkedSecondsForUser(nombre, hoy)
    }));
  }

  function agenteMarcadorLineas() {
    return agenteMarcador().map(
      (fila) =>
        `- ${agenteLimpio(fila.nombre, 80)}: hoy ${fila.pendientesDia} ` +
        `${fila.pendientesDia === 1 ? "pendiente cerrado" : "pendientes cerrados"}, ${fila.tareasDia} ` +
        `${fila.tareasDia === 1 ? "tarea interna hecha" : "tareas internas hechas"} y ` +
        `${agenteDuracion(fila.segundos)} trabajados. En lo que va del mes: ${fila.pendientesMes} ` +
        `${fila.pendientesMes === 1 ? "pendiente" : "pendientes"} y ${fila.tareasMes} ` +
        `${fila.tareasMes === 1 ? "tarea" : "tareas"}.`
    );
  }

  // El grupo que ve la persona no es un campo del pendiente: unos grupos son categorías hechas
  // a mano y otros los arma sola la ruta sugerida. El único sitio donde ya están resueltos es
  // el tablero dibujado, así que se leen de ahí, que además es exactamente lo que ella ve.
  function agenteGruposDelTablero() {
    const mapa = new Map();
    document.querySelectorAll(".task-owner-group").forEach((grupo) => {
      // «Claude sugiere: …» es cómo se rotula en pantalla un grupo que armó el algoritmo; al
      // agente le sobra ese prefijo y le puede sonar a que ya hubo una recomendación.
      const titulo = agenteLimpio(
        String(grupo.querySelector(".route-heading-title")?.textContent || "").replace(/^Claude sugiere:\s*/i, ""),
        80
      );
      if (!titulo) return;
      grupo.querySelectorAll("[data-task-draggable][data-task-id]").forEach((fila) => {
        if (fila.dataset.taskId) mapa.set(fila.dataset.taskId, titulo);
      });
    });
    return mapa;
  }

  // Solo https, y el dominio se enseña en la acción propuesta: la dirección la escribe el
  // modelo, así que la persona ve a dónde se la lleva antes de aceptar.
  function agenteDominio(valor) {
    try {
      const url = new URL(String(valor || "").trim());
      return url.protocol === "https:" ? url.hostname.replace(/^www\./, "") : "";
    } catch {
      return "";
    }
  }

  // El encargo viaja por el portapapeles porque es lo único que funciona igual en los dos
  // destinos: la dirección de Claude admite el texto en la URL pero no es una función
  // publicada, y la plataforma de turno no admite ninguno. Si no llega escrito, se pega.
  async function agenteCopiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch {
      try {
        const caja = document.createElement("textarea");
        caja.value = texto;
        caja.style.position = "fixed";
        caja.style.opacity = "0";
        document.body.appendChild(caja);
        caja.select();
        const copiado = document.execCommand("copy");
        caja.remove();
        return copiado;
      } catch {
        return false;
      }
    }
  }

  // Los IDs se resuelven al ejecutar, no al proponer: el tablero puede cambiar entre ambos.
  const agenteEliminaciones = new Map();

  function agentePagina(filas, desde = 0) {
    return { total: filas.length, desde, siguiente: desde + 20 < filas.length ? desde + 20 : null, filas: filas.slice(desde, desde + 20) };
  }

  function tasksAgenteDatosPendiente(task) {
    const id = taskId(task, tablero.tareas.indexOf(task));
    return { tarea_id: id, titulo: task[0], responsable: task[1], inicio: taskDateInputValue(task[5]), fin: taskDateInputValue(task[2]), estado: task[3], prioridad: task[4], vista: pendingTaskView(task), lista: pendingTaskList(task), categoria: pendingTaskCategory(task), color: task[TASK_COLOR_INDEX], segundos: timerSecondsForTask(id), bloqueada: isTaskLockedByOtherUser(id), internas: pendingSubtasks(task).length };
  }

  function tasksAgenteGrupos() {
    const grupos = new Map();
    [...manualPendingCategories, ...tablero.tareas.map(pendingTaskCategory).filter(Boolean)].forEach((grupo) => {
      grupos.set(grupo.id, { grupo_id: grupo.id, titulo: grupo.title, responsables: grupo.responsibleLabel, tipo: "categoria" });
    });
    document.querySelectorAll(".task-owner-group").forEach((grupo) => {
      const encabezado = grupo.querySelector(".route-heading-title");
      const clave = encabezado?.dataset.routeHeadingKey;
      if (!clave || encabezado.dataset.pendingCategoryId) return;
      grupos.set(clave, { grupo_id: clave, titulo: encabezado.textContent, tipo: "ruta", alcance: "este navegador" });
    });
    return [...grupos.values()];
  }

  function agenteValidarEntrada(nombre, entrada) {
    const error = LRPendientesCatalogo.validar(nombre, entrada);
    if (error) return error;
    for (const campo of ["inicio", "fin", "fecha"]) {
      // agendar_reunion recibe un instante ISO, no una fecha de tablero.
      if (nombre === "agendar_reunion") continue;
      const valor = entrada[campo];
      if (valor && (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || !Number.isFinite(Date.parse(valor)) || new Date(valor).toISOString().slice(0, 10) !== valor)) return `Fecha inválida: ${campo}.`;
    }
    if (entrada.mes && !/^\d{4}-(0[1-9]|1[0-2])$/.test(entrada.mes)) return "Mes inválido; usa AAAA-MM.";
    for (const campo of ["hora_inicio", "hora_fin"]) {
      if (entrada[campo] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(entrada[campo])) return `Hora inválida: ${campo}.`;
    }
    if (entrada.responsable && !(nombre === "filtrar_tablero" && entrada.responsable === "Todos") && !agenteResponsables().some((persona) => isSameSuitePerson(persona, entrada.responsable))) return "El responsable no existe en la Suite. Consulta consultar_organizacion.";
    return "";
  }

  function tasksAgenteEtiquetaExtendida(uso) {
    const herramienta = LRPendientesCatalogo.herramientas.find((item) => item.name === uso.name);
    if (!herramienta) return `Acción desconocida (${agenteLimpio(uso.name, 40)})`;
    const entrada = uso.input || {};
    const etiquetas = { tarea_id: "Pendiente", tarea_interna_id: "Tarea interna", historial_id: "Registro", eliminacion_id: "Eliminación", lista_id: "Lista", grupo_id: "Grupo", referencia_id: "Referencia", hito_id: "Hito", enlace_id: "Enlace", titulo: "Título", responsable: "Responsable", inicio: "Inicio", fin: "Fin", hora_inicio: "Desde", hora_fin: "Hasta", diaria: "Diaria", activa: "Claude", compartir: "Compartir", destino: "Destino", hecho: "Hecho", segundos: "Segundos", vista: "Vista", color: "Color", posicion: "Posición", responsables: "Etiqueta de responsables", tareas_ids: "Pendientes" };
    const { task } = findPendingTaskById(String(entrada.tarea_id || ""));
    const interna = task && pendingSubtasks(task).find((item) => item.id === entrada.tarea_interna_id);
    const detalles = Object.entries(entrada).map(([campo, valor]) => {
      if (campo === "tarea_id" && task) valor = task[0];
      if (campo === "tarea_interna_id" && interna) valor = interna.title;
      if (campo === "historial_id") valor = tablero.completadas.find((item, i) => completedTaskKey(item, i) === valor)?.title || valor;
      if (campo === "lista_id") valor = pendingListById(valor)?.title || valor;
      if (campo === "hito_id" && interna) valor = subtaskChecklist(interna).find((item) => item.id === valor)?.title || valor;
      if (campo === "enlace_id" && interna) valor = subtaskLinks(interna).find((item) => item.id === valor)?.url || valor;
      return `${etiquetas[campo] || campo}: ${valor === true ? "sí" : valor === false ? "no" : valor === "" ? "quitar" : agenteLimpio(Array.isArray(valor) ? valor.join(", ") : valor, 300)}`;
    });
    if (uso.name === "eliminar_pendiente" && task) detalles.push(`Incluye ${pendingSubtasks(task).length} tareas internas; recuperable en Terminados`);
    if (uso.name === "eliminar_tarea_interna" && interna && isSyncedSubtask(interna)) detalles.push("También se elimina su copia compartida");
    return `${herramienta.description.split(". ")[0]} · ${detalles.join(" · ")}`;
  }

  function tasksAgenteEtiqueta(uso) {
    const entrada = uso?.input || {};
    const { task } = findPendingTaskById(String(entrada.tarea_id || "").trim());
    const titulo = task ? `«${agenteLimpio(task[0])}»` : "un pendiente que ya no está en el tablero";
    if (uso.name === "iniciar_cronometro") return `Iniciar el cronómetro de ${titulo}`;
    if (uso.name === "pausar_cronometro") return `Pausar el cronómetro de ${titulo}`;
    if (uso.name === "completar_tarea") return `Dar por terminada ${titulo}`;
    if (uso.name === "crear_pendiente") {
      return `Crear el pendiente «${agenteLimpio(entrada.titulo)}»` +
        (entrada.responsable ? ` para ${agenteLimpio(entrada.responsable, 60)}` : "") +
        (entrada.fin ? `, con fin ${agenteLimpio(entrada.fin, 20)}` : "");
    }
    if (uso.name === "crear_tarea_interna") {
      return `Agregar la tarea interna «${agenteLimpio(entrada.titulo)}» dentro de ${titulo}`;
    }
    if (uso.name === "marcar_tarea_interna") {
      const interna = task
        ? pendingSubtasks(task).find((item) => item.id === String(entrada.tarea_interna_id || "").trim())
        : null;
      const nombre = interna ? `«${agenteLimpio(interna.title)}»` : "una tarea interna";
      return `${entrada.hecha === false ? "Reabrir" : "Marcar como hecha"} ${nombre} de ${titulo}`;
    }
    if (uso.name === "ver_agenda") return "Mirar los huecos libres en Google Calendar";
    if (uso.name === "agendar_reunion") {
      const invitados = Array.isArray(entrada.invitados)
        ? entrada.invitados.map((correo) => agenteLimpio(correo, 60)).filter(Boolean)
        : [];
      return (
        `Agendar «${agenteLimpio(entrada.titulo)}» en Google Calendar` +
        (entrada.inicio ? ` el ${agenteFechaHora(entrada.inicio)}` : "") +
        (entrada.duracion_min ? `, ${Number(entrada.duracion_min)} min` : "") +
        (invitados.length ? `, invitando a ${invitados.join(", ")}` : ", sin invitados")
      );
    }
    if (uso.name === "entregar_tarea") {
      const destino = String(entrada.destino || "").trim();
      const donde = destino === "claude" ? "Claude" : agenteDominio(entrada.url) || "la plataforma";
      const interna = String(entrada.tarea_interna_id || "").trim() && task
        ? pendingSubtasks(task).find((item) => item.id === String(entrada.tarea_interna_id).trim())
        : null;
      const que = interna ? `«${agenteLimpio(interna.title)}»` : titulo;
      return `Abrir ${donde} con el encargo de ${que}`;
    }
    if (uso.name === "mover_pendiente") {
      const { task: referencia } = findPendingTaskById(String(entrada.referencia_id || "").trim());
      const vecino = referencia ? `«${agenteLimpio(referencia[0])}»` : "otro pendiente";
      return `Mover ${titulo} ${entrada.posicion === "antes" ? "arriba de" : "debajo de"} ${vecino}`;
    }
    if (uso.name === "corregir_texto") {
      const internaId = String(entrada.tarea_interna_id || "").trim();
      const interna = internaId && task
        ? pendingSubtasks(task).find((item) => item.id === internaId)
        : null;
      const que = internaId
        ? `la tarea interna ${interna ? `«${agenteLimpio(interna.title)}»` : "indicada"} de ${titulo}`
        : titulo;
      return `Corregir el texto de ${que}: «${agenteLimpio(entrada.titulo)}»`;
    }
    if (uso.name === "cambiar_campos") {
      const cambios = [
        entrada.estado ? `estado ${agenteLimpio(entrada.estado, 30)}` : "",
        entrada.prioridad ? `prioridad ${agenteLimpio(entrada.prioridad, 30)}` : "",
        entrada.responsable ? `responsable ${agenteLimpio(entrada.responsable, 60)}` : "",
        "inicio" in entrada ? `inicio ${agenteLimpio(entrada.inicio, 20) || "sin fecha"}` : "",
        "fin" in entrada ? `fin ${agenteLimpio(entrada.fin, 20) || "sin fecha"}` : ""
      ].filter(Boolean);
      return `Cambiar en ${titulo}: ${cambios.join(", ") || "nada"}`;
    }
    return tasksAgenteEtiquetaExtendida(uso);
  }

  // Asíncrona por «entregar_tarea», que abre una ventana y copia al portapapeles. Quien la
  // llama ya la espera.
  async function tasksAgenteEjecutar(nombre, entrada = {}) {
    const errorEntrada = agenteValidarEntrada(nombre, entrada);
    if (errorEntrada) return { ok: false, motivo: errorEntrada };
    const extendida = await tasksAgenteEjecutarExtendido(nombre, entrada);
    if (extendida) return extendida;
    const texto = (clave) => String(entrada?.[clave] ?? "").trim();

    if (nombre === "crear_pendiente") {
      const titulo = agenteLimpio(texto("titulo"), 240);
      if (!titulo) return { ok: false, motivo: "Falta el nombre del pendiente." };
      const inicio = taskDateInputValue(texto("inicio")) || localDayKey();
      const fin = taskDateInputValue(texto("fin"));
      if (fin && fin < inicio) {
        return { ok: false, motivo: "La fecha de fin es anterior a la de inicio." };
      }
      const prioridad = AGENTE_PRIORIDADES.includes(texto("prioridad")) ? texto("prioridad") : "Media";
      const responsable = agenteResponsable(texto("responsable"));
      const creado = createPendingTask({
        title: titulo,
        owner: responsable,
        startDate: inicio,
        dueDate: fin,
        priority: prioridad
      });
      return {
        ok: true,
        tarea_id: creado.id,
        nota: `Pendiente creado: «${titulo}» · ${responsable} · prioridad ${prioridad}${fin ? ` · fin ${fin}` : ""}.`
      };
    }

    const { task, taskIndex } = findPendingTaskById(texto("tarea_id"));
    if (!task || taskIndex < 0) {
      return {
        ok: false,
        motivo: "No encontré ese pendiente en el tablero. Pregúntale de cuál se trata en vez de adivinar."
      };
    }
    const id = taskId(task, taskIndex);
    const titulo = agenteLimpio(task[0]);

    if (isTaskLockedByOtherUser(id)) {
      return {
        ok: false,
        motivo: `«${titulo}» está bloqueada: ${activeTimerWorkerName(id)} la está trabajando con su cronómetro.`
      };
    }

    if (nombre === "iniciar_cronometro") {
      if (activeTimerEntry(id)) {
        return { ok: true, nota: `El cronómetro de «${titulo}» ya estaba corriendo.` };
      }
      const anterior = agenteCronometro();
      toggleTaskTimer(id);
      return {
        ok: true,
        nota:
          `Cronómetro iniciado en «${titulo}»; queda En proceso.` +
          (anterior
            ? ` Se pausó «${agenteLimpio(anterior.titulo)}» con ${formatTimer(anterior.segundos)}.`
            : "")
      };
    }

    if (nombre === "pausar_cronometro") {
      if (!activeTimerEntry(id)) {
        return { ok: false, motivo: `«${titulo}» no tenía el cronómetro corriendo.` };
      }
      finalizeTaskTimer(id);
      return { ok: true, nota: `Cronómetro pausado en «${titulo}»: ${formatTimer(timerSecondsForTask(id))} acumulados.` };
    }

    if (nombre === "completar_tarea") {
      const acumulado = formatTimer(timerSecondsForTask(id));
      completeTask(id);
      if (findPendingTaskById(id).taskIndex >= 0) {
        return { ok: false, motivo: "No se pudo cerrar el pendiente; sigue en el tablero." };
      }
      return {
        ok: true,
        nota: `«${titulo}» quedó completada con ${acumulado}. Está en el historial por si hay que regresarla.`
      };
    }

    if (nombre === "crear_tarea_interna") {
      const nombreInterna = agenteLimpio(texto("titulo"), 240);
      if (!nombreInterna) return { ok: false, motivo: "Falta el nombre de la tarea interna." };
      if (texto("inicio") && texto("fin") && texto("fin") < texto("inicio")) return { ok: false, motivo: "La fecha de fin es anterior a la de inicio." };
      const interna = createPendingSubtask(id, {
        title: nombreInterna,
        owner: agenteResponsable(texto("responsable"), task[1]),
        startDate: taskDateInputValue(texto("inicio")),
        endDate: taskDateInputValue(texto("fin"))
      });
      if (!interna) return { ok: false, motivo: "No se pudo crear la tarea interna." };
      return {
        ok: true,
        tarea_interna_id: interna.id,
        nota: `Tarea interna agregada a «${titulo}»: «${nombreInterna}».`
      };
    }

    if (nombre === "marcar_tarea_interna") {
      const internaId = texto("tarea_interna_id");
      const interna = pendingSubtasks(task).find((item) => item.id === internaId);
      if (!interna) {
        return { ok: false, motivo: "Esa tarea interna no está en el pendiente. Revisa el id del tablero." };
      }
      const quieroHecha = entrada?.hecha !== false;
      const estaHecha = normalizeText(interna.status) === "completado";
      if (quieroHecha === estaHecha) {
        return {
          ok: true,
          nota: `«${agenteLimpio(interna.title)}» ya estaba ${estaHecha ? "hecha" : "pendiente"}.`
        };
      }
      if (!togglePendingSubtask(id, internaId)) {
        return { ok: false, motivo: "No se pudo cambiar esa tarea interna." };
      }
      return {
        ok: true,
        nota: `«${agenteLimpio(interna.title)}» quedó ${quieroHecha ? "marcada como hecha" : "de vuelta en pendiente"}.`
      };
    }

    // Entregar no toca el tablero: abre donde se va a ejecutar la tarea y deja el encargo
    // copiado. La ventana se abre antes de copiar para no gastar el permiso de ventana
    // emergente que da el clic de «Hazlo».
    if (nombre === "entregar_tarea") {
      const destino = texto("destino");
      const instruccion = String(entrada?.instruccion ?? "").trim().slice(0, 4000);
      if (!instruccion) return { ok: false, motivo: "Falta el encargo que hay que mandar." };
      const internaId = texto("tarea_interna_id");
      const interna = internaId ? pendingSubtasks(task).find((item) => item.id === internaId) : null;
      if (internaId && !interna) {
        return { ok: false, motivo: "Esa tarea interna no está en el pendiente. Revisa el id del tablero." };
      }
      const que = interna ? agenteLimpio(interna.title) : titulo;

      let direccion = "";
      let donde = "";
      if (destino === "claude") {
        // El texto en la URL es un intento: si Claude no lo recoge, queda el portapapeles.
        direccion = `https://claude.ai/new?q=${encodeURIComponent(instruccion.slice(0, 1500))}`;
        donde = "Claude";
      } else if (destino === "chrome") {
        donde = agenteDominio(entrada.url);
        if (!donde) {
          return { ok: false, motivo: "Para abrirlo en el navegador hace falta la dirección https de la plataforma." };
        }
        direccion = String(entrada.url).trim();
      } else {
        return { ok: false, motivo: "El destino tiene que ser «chrome» o «claude»." };
      }

      // Un enlace con target="_blank", no window.open: dentro del clic de «Hazlo» el navegador
      // lo abre sin tratarlo como ventana emergente, y window.open devuelve null en demasiados
      // sitios (con "noopener", o cuando el navegador reusa la pestaña) como para fiarse de su
      // respuesta para decidir si se abrió o no.
      const enlace = document.createElement("a");
      enlace.href = direccion;
      enlace.target = "_blank";
      enlace.rel = "noopener noreferrer";
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      const copiado = await agenteCopiar(instruccion);
      return {
        ok: true,
        nota:
          `«${que}» se abrió en ${donde}.` +
          (copiado
            ? " El encargo quedó copiado: si no aparece escrito, pégalo."
            : " No se pudo copiar el encargo; está aquí arriba para copiarlo a mano.")
      };
    }

    // Mover es exactamente lo mismo que arrastrar: se reusa el camino del drag & drop para que
    // el pendiente adopte el grupo del vecino y el orden quede guardado igual que a mano.
    if (nombre === "mover_pendiente") {
      const referenciaId = texto("referencia_id");
      if (!referenciaId || referenciaId === id) {
        return { ok: false, motivo: "Falta el pendiente de referencia, o es el mismo que se quiere mover." };
      }
      const { task: referencia, taskIndex: referenciaIndex } = findPendingTaskById(referenciaId);
      if (!referencia || referenciaIndex < 0) {
        return { ok: false, motivo: "No encontré el pendiente de referencia en el tablero." };
      }
      const posicion = texto("posicion");
      if (posicion !== "antes" && posicion !== "despues") {
        return { ok: false, motivo: "La posición tiene que ser «antes» o «despues»." };
      }
      const ordenPrevio = tablero.tareas.map((item, indice) => taskId(item, indice)).join("|");
      reorderTaskByDrop(id, referenciaId, posicion === "antes" ? "before" : "after");
      if (tablero.tareas.map((item, indice) => taskId(item, indice)).join("|") === ordenPrevio) {
        return { ok: true, nota: `«${titulo}» ya estaba en ese sitio del tablero.` };
      }
      return {
        ok: true,
        nota: `«${titulo}» quedó ${posicion === "antes" ? "arriba de" : "debajo de"} «${agenteLimpio(referencia[0])}».`
      };
    }

    // Solo el texto. Las fechas, el responsable y el estado se cambian con cambiar_campos, que
    // es lo que la persona ve escrito en la acción propuesta.
    if (nombre === "corregir_texto") {
      const nuevo = agenteLimpio(texto("titulo"), 240);
      if (!nuevo) return { ok: false, motivo: "Falta el texto corregido." };
      const internaId = texto("tarea_interna_id");
      if (internaId) {
        const interna = pendingSubtasks(task).find((item) => item.id === internaId);
        if (!interna) {
          return { ok: false, motivo: "Esa tarea interna no está en el pendiente. Revisa el id del tablero." };
        }
        const antes = agenteLimpio(interna.title);
        if (antes === nuevo) return { ok: true, nota: `«${antes}» ya decía exactamente eso.` };
        if (!renamePendingSubtask(id, internaId, nuevo)) {
          return { ok: false, motivo: "No se pudo cambiar el texto de esa tarea interna." };
        }
        return { ok: true, nota: `Tarea interna de «${titulo}»: «${antes}» → «${nuevo}».` };
      }
      if (agenteLimpio(task[0]) === nuevo) {
        return { ok: true, nota: `«${titulo}» ya decía exactamente eso.` };
      }
      task[0] = nuevo;
      saveTaskState({ reason: "agente-texto" });
      return { ok: true, nota: `Pendiente renombrado: «${titulo}» → «${nuevo}».` };
    }

    if (nombre === "cambiar_campos") {
      const cambios = [];
      const estado = texto("estado");
      const prioridad = texto("prioridad");
      const responsable = texto("responsable");
      const inicio = "inicio" in entrada ? texto("inicio") : taskDateInputValue(task[5]);
      const fin = "fin" in entrada ? texto("fin") : taskDateInputValue(task[2]);

      if (estado && !AGENTE_ESTADOS.includes(estado)) {
        return { ok: false, motivo: `El estado «${agenteLimpio(estado, 40)}» no existe en el tablero.` };
      }
      if (prioridad && !AGENTE_PRIORIDADES.includes(prioridad)) {
        return { ok: false, motivo: `La prioridad «${agenteLimpio(prioridad, 40)}» no existe en el tablero.` };
      }
      const inicioFinal = inicio;
      const finFinal = fin;
      if (inicioFinal && finFinal && finFinal < inicioFinal) {
        return { ok: false, motivo: "Esas fechas dejarían el fin antes del inicio." };
      }

      if (estado && task[3] !== estado) {
        task[3] = estado;
        cambios.push(`estado ${estado}`);
      }
      if (prioridad && task[4] !== prioridad) {
        task[4] = prioridad;
        cambios.push(`prioridad ${prioridad}`);
      }
      if ("inicio" in entrada && taskDateInputValue(task[5]) !== inicio) {
        task[5] = inicio;
        cambios.push(`inicio ${inicio}`);
      }
      if ("fin" in entrada && taskDateInputValue(task[2]) !== fin) {
        task[2] = fin;
        cambios.push(`fin ${fin}`);
      }
      if (cambios.length) saveTaskState({ reason: "agente-ia" });

      if (responsable) {
        const nuevo = agenteResponsable(responsable, task[1]);
        if (!isSameSuitePerson(task[1], nuevo)) {
          updatePendingTaskOwner(taskIndex, nuevo);
          cambios.push(`responsable ${nuevo}`);
        }
      }

      if (!cambios.length) return { ok: true, nota: `«${titulo}» ya estaba así: no hubo nada que cambiar.` };
      return { ok: true, nota: `«${titulo}»: ${cambios.join(", ")}.` };
    }

    return { ok: false, motivo: "Esa herramienta no existe." };
  }

  // Abrir dónde se trabaja con el encargo copiado es lo mismo en todos los módulos —la
  // plataforma de anuncios, el WhatsApp de un prospecto—, así que vive una sola vez. Nunca
  // manda nada: abre y copia, y quien lo revisa decide.
  async function agenteEntregarTarea(entrada = {}) {
    const instruccion = String(entrada?.instruccion ?? "").trim().slice(0, 4000);
    if (!instruccion) return { ok: false, motivo: "Falta el encargo que hay que mandar." };
    const donde = agenteDominio(entrada.url);
    if (!donde) {
      return { ok: false, motivo: "Para abrirlo en el navegador hace falta la dirección https de la plataforma." };
    }
    // window.open devuelve null aunque haya funcionado: un enlace de verdad no miente.
    const enlace = document.createElement("a");
    enlace.href = String(entrada.url).trim();
    enlace.target = "_blank";
    enlace.rel = "noopener noreferrer";
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    const copiado = await agenteCopiar(instruccion);
    return {
      ok: true,
      nota:
        `Se abrió ${donde}.` +
        (copiado
          ? " El encargo quedó copiado: si no aparece escrito, pégalo."
          : " No se pudo copiar el encargo; está aquí arriba para copiarlo a mano.")
    };
  }

  async function agenteEjecutarSeguro(uso) {
    try {
      if (AGENTE_EN_SERVIDOR.has(uso.name)) return await agenteAgenda(uso.name, uso.input || {});
      const perfil = agentePerfil();
      if (!perfil) return { ok: false, motivo: "El módulo de este agente ya no está abierto." };
      return await perfil.ejecutar(uso.name, uso.input || {});
    } catch (error) {
      console.error("El agente no pudo ejecutar una acción:", error);
      return { ok: false, error: true, motivo: `La acción falló: ${error?.message || error}` };
    }
  }

  // ── Conversación ─────────────────────────────────────────────────────────────────────
  // `funcion` es la Edge Function del perfil: cada agente le habla a la suya y solo a la suya.
  async function agentePeticion(cuerpo, funcion = "pendientes-agente") {
    const client = ensureSharedPendingClient();
    if (!client) throw new Error("Sin conexión con Supabase: el agente necesita la BBDD compartida.");
    const { data: sesion } = await client.auth.getSession();
    const token = sesion?.session?.access_token;
    if (!token) throw new Error("La sesión caducó: vuelve a entrar a la Suite.");
    const config = sharedPendingConfig();
    const respuesta = await fetch(`${config.url}/functions/v1/${funcion}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        apikey: config.anonKey
      },
      body: JSON.stringify(cuerpo)
    });
    const salida = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      // El detalle crudo del fallo no se le enseña a nadie en el panel, pero queda en la
      // consola: es lo que hace falta para saber qué pasó sin ir a los registros de Supabase.
      if (salida?.detalle) console.error(`${funcion}:`, salida.detalle);
      throw new Error(salida?.error || `El agente respondió ${respuesta.status}.`);
    }
    return salida;
  }

  // Una acción de agenda es la misma conversación vista desde el otro lado: el fallo de red
  // no corta el chat, vuelve como resultado de la herramienta para que el modelo lo sepa.
  async function agenteAgenda(herramienta, entrada) {
    try {
      const salida = await agentePeticion({ accion: "calendario", herramienta, entrada });
      if (!salida || typeof salida !== "object") {
        return { ok: false, motivo: "La agenda no devolvió nada." };
      }
      return salida;
    } catch (error) {
      return { ok: false, error: true, motivo: agenteMensajeError(error) };
    }
  }

  // ── Dibujo del panel ─────────────────────────────────────────────────────────────────
  function agenteEnfasis(texto) {
    return escapeHtml(texto).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }

  function agenteTextoHtml(texto) {
    const piezas = [];
    let lista = [];
    const cerrarLista = () => {
      if (!lista.length) return;
      piezas.push(`<ul>${lista.join("")}</ul>`);
      lista = [];
    };
    String(texto || "")
      .split("\n")
      .map((linea) => linea.trim())
      .filter(Boolean)
      .forEach((linea) => {
        const vinheta = linea.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
        if (vinheta) {
          lista.push(`<li>${agenteEnfasis(vinheta[1])}</li>`);
          return;
        }
        cerrarLista();
        piezas.push(`<p>${agenteEnfasis(linea)}</p>`);
      });
    cerrarLista();
    return piezas.join("");
  }

  function agenteTiempoHtml() {
    const corriendo = agenteCronometro();
    const dia = dailyWorkedSecondsForUser(currentSuiteUserName());
    if (!corriendo) {
      return `<span>Sin cronómetro corriendo</span><span>Hoy llevas <strong>${agenteDuracion(dia)}</strong> de trabajo registrado.</span>`;
    }
    const largo = corriendo.tramo >= 3600;
    return (
      `<span>Corriendo: <strong>${escapeHtml(agenteLimpio(corriendo.titulo, 70))}</strong></span>` +
      `<span><strong>${formatTimer(corriendo.segundos)}</strong> en esta tarea · ${agenteDuracion(dia)} hoy` +
      `${largo ? " · llevas más de una hora seguida" : ""}</span>`
    );
  }

  // La tira del cronómetro es de Pendientes; en los módulos cuyo agente no lleva tiempo, se
  // esconde en vez de mentir con un cero.
  function agenteTiempoDom() {
    const caja = document.getElementById("agenteTiempo");
    if (!caja) return;
    if (!agentePerfil()?.conTiempo) {
      caja.hidden = true;
      caja.innerHTML = "";
      return;
    }
    caja.hidden = false;
    caja.className = `agente-tiempo ${agenteCronometro() ? "corriendo" : ""}`;
    caja.innerHTML = agenteTiempoHtml();
  }

  function agenteBurbuja(clase, texto) {
    return `<div class="agente-msg ${clase}">${agenteTextoHtml(texto)}</div>`;
  }

  // La etiqueta de una acción la escribe el perfil: cada módulo nombra lo suyo.
  function agenteEtiqueta(uso) {
    const perfil = agentePerfil();
    return perfil ? perfil.etiqueta(uso) : `Acción (${agenteLimpio(uso?.name, 40)})`;
  }

  function agenteClick(evento) {
    const objetivo = evento.target;
    if (!(objetivo instanceof Element)) return;
    if (objetivo.closest("[data-agente-cerrar]")) {
      agenteAbrir(false);
      return;
    }
    if (objetivo.closest("[data-agente-confirmar]")) {
      void agenteResolver(true);
      return;
    }
    if (objetivo.closest("[data-agente-rechazar]")) {
      void agenteResolver(false);
      return;
    }
    if (objetivo.closest("[data-agente-reintentar]")) {
      void agenteTurno();
      return;
    }
    const chip = objetivo.closest("[data-agente-chip]");
    if (chip) void agenteEnviar(chip.dataset.agenteChip);
  }

  function agenteMontar() {
    if (agenteUI.montado) return;
    // Zona flotante: la tarjeta del chat y, debajo, el icono que lo vuelve a abrir cuando
    // está minimizado. Las dos piezas cuelgan del <body> para sobrevivir al redibujado.
    const zona = document.createElement("div");
    zona.className = "agente-flotante";
    zona.id = "agenteFlotante";
    zona.hidden = true;
    const dock = document.createElement("aside");
    dock.className = "agente-dock";
    dock.id = "agenteDock";
    dock.setAttribute("aria-label", "Agente IA del módulo");
    dock.innerHTML = `
      <div class="agente-cabecera">
        <div class="agente-cabecera-texto">
          <strong id="agenteTitulo">Agente IA</strong>
          <p class="small" id="agenteSubtitulo">Te acompaña a cerrar tus pendientes</p>
        </div>
        <button class="agente-cerrar" type="button" data-agente-cerrar title="Minimizar el agente" aria-label="Minimizar el agente">&minus;</button>
      </div>
      <div class="agente-tiempo" id="agenteTiempo"></div>
      <div class="agente-mensajes" id="agenteMensajes"></div>
      <div class="agente-chips" id="agenteChips"></div>
      <p class="agente-aviso" id="agenteAviso" hidden></p>
      <form class="agente-forma" id="agenteForma">
        <textarea rows="1" placeholder="Escribe aquí… (Enter envía)" aria-label="Mensaje para el agente"></textarea>
        <button class="btn primary" type="submit">Enviar</button>
      </form>
    `;
    zona.appendChild(dock);

    const burbuja = document.createElement("button");
    burbuja.className = "agente-burbuja";
    burbuja.id = "agenteBurbuja";
    burbuja.type = "button";
    burbuja.setAttribute("aria-label", "Abrir el agente IA");
    burbuja.innerHTML = icons.chat;
    const punto = document.createElement("span");
    punto.className = "agente-burbuja-punto";
    punto.id = "agenteBurbujaPunto";
    punto.hidden = true;
    burbuja.appendChild(punto);
    // Con un aviso esperando en otra conversación, la burbuja lleva ahí: el punto manda sobre
    // el agente del módulo en el que estás, porque es lo que no has visto.
    burbuja.addEventListener("click", () => {
      const esperando = agenteAvisoPendiente();
      if (esperando) {
        agenteIrAlAviso(esperando.perfilId);
        return;
      }
      agenteAbrir(true);
    });
    zona.appendChild(burbuja);

    document.body.appendChild(zona);
    dock.addEventListener("click", agenteClick);

    const forma = dock.querySelector("#agenteForma");
    const campo = forma.querySelector("textarea");
    forma.addEventListener("submit", (evento) => {
      evento.preventDefault();
      const valor = campo.value;
      campo.value = "";
      campo.style.height = "";
      void agenteEnviar(valor);
    });
    campo.addEventListener("keydown", (evento) => {
      if (evento.key !== "Enter" || evento.shiftKey) return;
      evento.preventDefault();
      forma.requestSubmit();
    });
    campo.addEventListener("input", () => {
      campo.style.height = "auto";
      campo.style.height = `${Math.min(campo.scrollHeight, 140)}px`;
    });
    document.addEventListener("keydown", (evento) => {
      if (evento.key === "Escape" && agenteUI.abierto) agenteAbrir(false);
    });
    agenteUI.montado = true;
  }

  // La cabecera, el icono y su color los pone el perfil: el panel es uno solo, pero tiene que
  // decir con cuál de los agentes se está hablando.
  function agenteCabeceraDom() {
    const perfil = agentePerfil();
    if (!perfil) return;
    const titulo = document.getElementById("agenteTitulo");
    const subtitulo = document.getElementById("agenteSubtitulo");
    if (titulo) titulo.textContent = perfil.titulo;
    if (subtitulo) subtitulo.textContent = perfil.subtitulo;
    const burbuja = document.getElementById("agenteBurbuja");
    if (burbuja) {
      burbuja.className = `agente-burbuja tono-${perfil.tono}`;
      burbuja.title = `Abrir el ${perfil.titulo}: ${perfil.subtitulo.toLowerCase()}`;
    }
    document.getElementById("agenteDock")?.setAttribute("aria-label", perfil.titulo);
  }

  // El icono de cada pendiente manda al agente a ese y no a otro. Abre el panel sin su resumen
  // de apertura —que aquí sobra, porque ya sabemos de cuál se trata— y le pide que lo saque
  // adelante tarea por tarea, empezando por la primera que siga pendiente.
  async function tasksAgenteResolverPendiente(id) {
    const { task, taskIndex } = findPendingTaskById(String(id || "").trim());
    if (!task || taskIndex < 0) return;
    agenteMontar();
    agenteUI.abierto = true;
    agenteSincronizarDock();
    window.setTimeout(() => document.querySelector("#agenteForma textarea")?.focus(), 240);
    const siguiente = pendingSubtasks(task).find(
      (interna) => normalizeText(interna.status) !== "completado"
    );
    await agenteEnviar(
      `Ocúpate de «${agenteLimpio(task[0])}» (id ${id}) y sácalo adelante tarea por tarea` +
        (siguiente ? `, empezando por «${agenteLimpio(siguiente.title)}».` : ".") +
        " No me resumas el tablero: resuelve la primera y sigue con la siguiente en cuanto esa quede hecha."
    );
  }

  // Un aviso escrito por la suite en la conversación de un agente. Si ese agente es el que
  // está a la vista, el chat se abre solo para que el aviso no pase desapercibido; si la
  // persona está en otro módulo, queda esperando y aparece en cuanto entre.
  function agenteAvisar(perfilId, id, texto) {
    const estado = agenteEstado(perfilId);
    if (estado.avisos.some((aviso) => aviso.id === id)) return;
    estado.avisos.push({ id, texto, en: new Date().toISOString() });
    if (agentePerfil()?.id !== perfilId) {
      // El aviso es de otra conversación: no se abre nada, pero la burbuja tiene que encender
      // su punto AHORA. Sin esta línea el punto esperaba al siguiente redibujo del módulo, que
      // en un módulo quieto no llega nunca: el saludo de la mañana se quedaba invisible hasta
      // que la persona cambiara de pantalla por su cuenta.
      agenteSincronizarDock();
      return;
    }
    agenteAbrir(true, { conApertura: false });
    agenteDibujar();
  }

  // ══ Resumen de apertura y análisis de cierre ═════════════════════════════════════════
  // Dos mensajes al día en la conversación del agente de Pendientes:
  //
  //   · Al abrir la app: lo que se cerró el día anterior. Diego ve lo suyo; Jorge Luis ve lo
  //     de Diego y lo suyo, porque es quien lleva la carga de los dos.
  //   · A las 7:30 p. m.: qué tomó más tiempo ese día —cronómetro en mano— y qué pendiente
  //     tardó más días en terminarse. Son dos preguntas distintas: una la contesta el reloj
  //     del día y la otra el calendario, y cada una señala un atasco de otro tipo.
  //
  // Los escribe el navegador, no el modelo: salen del historial que ya está en memoria
  // (`completedTasks` y los cronómetros), así que aparecen al instante, les dicen lo mismo a
  // los dos y no cuestan una llamada a Claude por persona y por día. Entran por el mismo
  // camino que «te asignaron un pendiente» (`agenteAvisar`): la tarjeta se abre sola si la
  // persona está en Pendientes y el mensaje espera ahí si está en otro módulo. Las mismas
  // cifras viajan en el contexto del agente, así que a un «¿por qué me tomó tanto?» contesta
  // con ellas y no con lo que se imagine.
  //
  // Cada mensaje se da una sola vez al día y por persona. La marca vive en este navegador
  // (localStorage), no en Supabase: es un mensaje de pantalla y no un registro, así que entrar
  // desde otra computadora puede volver a mostrarlo y eso no rompe nada.
  const AGENTE_RESUMEN_CLAVE = "lr-suite-agente-resumen-v1";

  // 7:30 p. m. en minutos desde medianoche, en la hora del equipo (la del navegador).
  const AGENTE_CIERRE_MINUTOS = 19 * 60 + 30;

  // Hasta dónde se mira atrás cuando «ayer» no tiene nada: un lunes, el resumen de un domingo
  // vacío no le dice nada a nadie.
  const AGENTE_RESUMEN_DIAS_ATRAS = 7;

  const AGENTE_RESUMEN_MAX_FILAS = 6;

  // Quién ve el trabajo del equipo entero y no solo el suyo. Las claves son las de
  // control.js: «jorge», «diego».
  const AGENTE_RESUMEN_VE_TODO = ["jorge"];

  function agenteResumenMarcas() {
    const guardado = readStoredJson(AGENTE_RESUMEN_CLAVE, {});
    return guardado && typeof guardado === "object" ? guardado : {};
  }

  function agenteResumenMarcado(tipo) {
    return String(agenteResumenMarcas()[suitePersonKey(currentSuiteUserName())]?.[tipo] || "");
  }

  function agenteResumenMarcar(tipo, dia) {
    const persona = suitePersonKey(currentSuiteUserName());
    if (!persona) return;
    const marcas = agenteResumenMarcas();
    marcas[persona] = { ...(marcas[persona] || {}), [tipo]: dia };
    writeStoredJson(AGENTE_RESUMEN_CLAVE, marcas);
  }

  // A quién le toca salir en el resumen de quien está mirando. El otro va primero: lo propio
  // ya se vivió de primera mano y lo que no se sabe es cómo le fue al otro.
  function agenteResumenPersonas() {
    const yo = currentSuiteUserName();
    if (!AGENTE_RESUMEN_VE_TODO.includes(suitePersonKey(yo))) return [yo];
    return [...agenteResponsables().filter((nombre) => !isSameSuitePerson(nombre, yo)), yo];
  }

  // Días de calendario entre dos fechas, contados en días de Lima.
  function agenteDiasEntre(desde, hasta) {
    const inicio = window.LRControl.dia(desde);
    const fin = window.LRControl.dia(hasta);
    if (!inicio || !fin) return null;
    const dias = Math.round((parseDayKey(fin) - parseDayKey(inicio)) / 86400000);
    return Number.isFinite(dias) && dias >= 0 ? dias : null;
  }

  function agenteDiaTexto(dia) {
    const fecha = parseDayKey(dia);
    if (!fecha || Number.isNaN(fecha.getTime())) return agenteLimpio(dia, 20);
    return fecha.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });
  }

  // El tiempo que una persona cronometró en un día cualquiera. `dailyWorkedSecondsForUser`
  // vale para hoy, pero del historial solo mira los pendientes que se cerraron ESE día: para
  // un día pasado se perdería el tiempo de ayer de una tarea que se cerró hoy.
  function agenteSegundosDelDia(nombre, dia) {
    const persona = suitePersonKey(nombre);
    const delHistorial = tablero.completadas.reduce((suma, registro) => {
      if (!registro || registro.action === "eliminada") return suma;
      return suma + Number(registro.dailySecondsByUser?.[dia]?.[persona] || 0);
    }, 0);
    return delHistorial + openTasksDailySecondsForUser(nombre, dia) + activeDailySecondsForUser(nombre, dia);
  }

  // Lo que una persona cerró en un día: los pendientes salen del historial y las tareas
  // internas de las subtareas de lo que sigue abierto, más la cuenta que cada pendiente
  // cerrado se llevó consigo (el historial no guarda las subtareas una por una).
  function agenteTrabajoDePersona(nombre, dia) {
    const persona = suitePersonKey(nombre);
    const pendientes = tablero.completadas
      .filter(
        (registro) =>
          registro &&
          registro.action !== "eliminada" &&
          window.LRControl.dia(registro.completedAt) === dia &&
          suitePersonKey(registro.completedBy || registro.owner) === persona
      )
      .map((registro) => ({
        titulo: agenteLimpio(registro.title, 90),
        segundos: Number(registro.totalSeconds || 0),
        segundosDia: Number(registro.dailySecondsByUser?.[dia]?.[persona] || 0),
        dias: agenteDiasEntre(registro.startDate || registro.createdAt, registro.completedAt)
      }))
      .sort((izquierda, derecha) => derecha.segundos - izquierda.segundos);

    const internas = [];
    tablero.tareas.forEach((task) => {
      pendingSubtasks(task).forEach((interna) => {
        // La diaria que se desmarcó sola al pasar el dia: ese dia sí se cerró, y lo que
        // lo prueba es su historial, no el check de la fila.
        const delHistorialDiario = (interna.dailyLog || {})[dia];
        if (delHistorialDiario) {
          if (suitePersonKey(delHistorialDiario) === persona) internas.push(agenteLimpio(interna.title, 90));
          return;
        }
        if (normalizeText(interna.status) !== "completado") return;
        if (window.LRControl.dia(interna.completedAt) !== dia) return;
        if (suitePersonKey(interna.completedBy || interna.owner || task[1]) !== persona) return;
        internas.push(agenteLimpio(interna.title, 90));
      });
    });
    const internasCerradas = tablero.completadas.reduce((suma, registro) => {
      if (!registro || registro.action === "eliminada") return suma;
      return suma + Number(registro.subtasksDoneByUser?.[dia]?.[persona] || 0);
    }, 0);

    return {
      nombre,
      pendientes,
      internas,
      internasTotal: internas.length + internasCerradas,
      segundos: agenteSegundosDelDia(nombre, dia)
    };
  }

  function agenteDiaConTrabajo(dia) {
    return agenteResumenPersonas().some((nombre) => {
      const trabajo = agenteTrabajoDePersona(nombre, dia);
      return Boolean(trabajo.pendientes.length || trabajo.internasTotal || trabajo.segundos);
    });
  }

  // «El día anterior» es ayer, salvo que ayer no haya habido movimiento: entonces se busca
  // hacia atrás el último día con trabajo y el texto dice de qué día habla.
  function agenteDiaDelResumen() {
    const hoy = localDayKey();
    for (let atras = 1; atras <= AGENTE_RESUMEN_DIAS_ATRAS; atras += 1) {
      const dia = sumarDias(hoy, -atras);
      if (agenteDiaConTrabajo(dia)) return dia;
    }
    return sumarDias(hoy, -1);
  }

  // El mensaje de la mañana.
  function agenteResumenAperturaTexto(dia) {
    const hoy = localDayKey();
    const lineas = [
      `Buen día, ${agenteLimpio(currentSuiteUserName(), 80)}. Esto se cerró ${
        dia === sumarDias(hoy, -1) ? "ayer" : "el"
      } ${agenteDiaTexto(dia)}:`
    ];
    let hubo = false;
    agenteResumenPersonas().forEach((nombre) => {
      const trabajo = agenteTrabajoDePersona(nombre, dia);
      const cifras = [];
      if (trabajo.pendientes.length) {
        cifras.push(`${trabajo.pendientes.length} ${trabajo.pendientes.length === 1 ? "pendiente" : "pendientes"}`);
      }
      if (trabajo.internasTotal) {
        cifras.push(`${trabajo.internasTotal} ${trabajo.internasTotal === 1 ? "tarea interna" : "tareas internas"}`);
      }
      if (trabajo.segundos) cifras.push(`${agenteDuracion(trabajo.segundos)} de cronómetro`);
      if (!cifras.length) {
        lineas.push(`**${agenteLimpio(nombre, 80)}**: no cerró nada ese día.`);
        return;
      }
      hubo = true;
      lineas.push(`**${agenteLimpio(nombre, 80)}**: ${cifras.join(", ")}.`);
      trabajo.pendientes.slice(0, AGENTE_RESUMEN_MAX_FILAS).forEach((pendiente) => {
        lineas.push(
          `- «${pendiente.titulo}»` +
            (pendiente.segundos ? ` · ${agenteDuracion(pendiente.segundos)}` : " · sin cronómetro")
        );
      });
      if (trabajo.pendientes.length > AGENTE_RESUMEN_MAX_FILAS) {
        lineas.push(`- (y ${trabajo.pendientes.length - AGENTE_RESUMEN_MAX_FILAS} pendientes más)`);
      }
      // Las tareas internas van en una sola línea: son pasos dentro de un pendiente y en
      // lista taparían lo que de verdad se cerró.
      if (trabajo.internas.length) {
        const muestra = trabajo.internas.slice(0, AGENTE_RESUMEN_MAX_FILAS).map((titulo) => `«${titulo}»`);
        const resto = trabajo.internas.length - muestra.length;
        lineas.push(`- Tareas internas: ${muestra.join(", ")}${resto ? ` y ${resto} más` : ""}.`);
      }
    });
    if (!hubo) {
      lineas.push("No hay nada cerrado en los últimos días: el historial no registra movimiento.");
    }
    // Y cómo arranca hoy quien lo está leyendo, para no dejar el mensaje en el pasado.
    const mios = tablero.tareas.filter((task) => isSameSuitePerson(task[1], currentSuiteUserName()) && task[3] !== "Completado");
    const vencidos = mios.filter((task) => {
      const fin = taskDateInputValue(task[2]);
      return fin && fin < hoy;
    });
    lineas.push(
      `Hoy te quedan ${mios.length} ${mios.length === 1 ? "pendiente abierto" : "pendientes abiertos"}` +
        (vencidos.length ? `, ${vencidos.length} ya ${vencidos.length === 1 ? "vencido" : "vencidos"}.` : ".")
    );
    lineas.push("Dime «¿por dónde sigo?» y ordenamos el día.");
    return lineas.join("\n");
  }

  // Todo lo que tuvo cronómetro en un día, cerrado o no, de mayor a menor. Lo usan el mensaje
  // de las 7:30 p. m. y el contexto que recibe el agente.
  function agenteCierreFilas(dia) {
    const personas = agenteResumenPersonas();
    const filas = [];
    personas.forEach((nombre) => {
      agenteTrabajoDePersona(nombre, dia).pendientes.forEach((pendiente) => {
        filas.push({
          titulo: pendiente.titulo,
          nombre,
          // El tiempo del día cuando el registro lo tiene; si es de antes de que se guardara
          // por día, su total es lo único que hay.
          segundosHoy: pendiente.segundosDia || pendiente.segundos,
          segundos: pendiente.segundos,
          dias: pendiente.dias,
          estado: "cerrado"
        });
      });
    });
    // Y lo que sigue abierto pero se trabajó ese día.
    tablero.tareas.forEach((task, indice) => {
      const id = taskId(task, indice);
      const porPersona = taskTimer.dailyById?.[id]?.[dia] || {};
      const activo = activeTimerEntry(id);
      personas.forEach((nombre) => {
        let segundosHoy = Number(porPersona[suitePersonKey(nombre)] || 0);
        if (activo?.startedAt && timerEntryMatchesUser(id, activo, nombre, "")) {
          segundosHoy += Number(timerDailySegments(activo.startedAt, Date.now())[dia] || 0);
        }
        if (!segundosHoy) return;
        filas.push({
          titulo: agenteLimpio(task[0], 90),
          nombre,
          segundosHoy,
          segundos: timerSecondsForTask(id),
          // Sin cerrar, lo que se puede medir es cuántos días lleva abierto. task[7] es la
          // fecha de creación: se lee directo, porque taskCreatedAt la escribiría.
          dias: agenteDiasEntre(taskDateInputValue(task[5]) || task[7], new Date().toISOString()),
          estado: `sigue ${String(task[3] || "Pendiente").toLowerCase()}`
        });
      });
    });
    return filas.sort((izquierda, derecha) => derecha.segundosHoy - izquierda.segundosHoy);
  }

  // El promedio de lo que cuesta cerrar un pendiente en el mes, para saber si lo de hoy fue
  // de verdad mucho o es lo normal. Solo cuentan los que tuvieron cronómetro.
  function agenteCierrePromedioMes(dia) {
    const mes = window.LRControl.mesDeDia(dia);
    const personas = agenteResumenPersonas().map((nombre) => suitePersonKey(nombre));
    const tiempos = tablero.completadas
      .filter(
        (registro) =>
          registro &&
          registro.action !== "eliminada" &&
          Number(registro.totalSeconds || 0) > 0 &&
          window.LRControl.mesDeDia(window.LRControl.dia(registro.completedAt)) === mes &&
          personas.includes(suitePersonKey(registro.completedBy || registro.owner))
      )
      .map((registro) => Number(registro.totalSeconds));
    if (!tiempos.length) return 0;
    return Math.round(tiempos.reduce((suma, valor) => suma + valor, 0) / tiempos.length);
  }

  // El mensaje de las 7:30 p. m.
  function agenteCierreTexto(dia) {
    const filas = agenteCierreFilas(dia);
    const lineas = [`Cierre del ${agenteDiaTexto(dia)}. Esto es lo que más tiempo tomó:`];
    if (!filas.length) {
      lineas.push("Hoy no quedó tiempo cronometrado en ningún pendiente, así que no hay nada que comparar.");
      lineas.push("Si trabajaste sin cronómetro, dime en qué y lo anoto en la tarea.");
      return lineas.join("\n");
    }
    filas.slice(0, 5).forEach((fila) => {
      const detalles = [agenteLimpio(fila.nombre, 80), fila.estado];
      if (fila.dias !== null) {
        detalles.push(
          fila.estado === "cerrado"
            ? `${fila.dias} ${fila.dias === 1 ? "día" : "días"} desde su inicio hasta cerrarse`
            : `abierto desde hace ${fila.dias} ${fila.dias === 1 ? "día" : "días"}`
        );
      }
      lineas.push(`- «${fila.titulo}» · ${agenteDuracion(fila.segundosHoy)} hoy · ${detalles.join(" · ")}`);
    });

    const promedio = agenteCierrePromedioMes(dia);
    const mayor = filas[0];
    if (promedio && mayor.segundosHoy > promedio * 1.5) {
      lineas.push(
        `«${mayor.titulo}» se llevó ${agenteDuracion(mayor.segundosHoy)} cuando el promedio del mes es ` +
          `${agenteDuracion(promedio)} por pendiente cerrado: ahí se fue el día.`
      );
    } else if (promedio) {
      lineas.push(`Para comparar: cerrar un pendiente este mes está tomando ${agenteDuracion(promedio)} en promedio.`);
    }

    // Lo que más tardó en terminarse no suele ser lo que más cronómetro tuvo: son los que se
    // quedaron esperando días entre un avance y el siguiente.
    const masDias = filas
      .filter((fila) => fila.estado === "cerrado" && Number(fila.dias) > 0)
      .sort((izquierda, derecha) => derecha.dias - izquierda.dias)[0];
    if (masDias && masDias.titulo !== mayor.titulo) {
      lineas.push(
        `El que más tardó en terminarse fue «${masDias.titulo}»: ${masDias.dias} ` +
          `${masDias.dias === 1 ? "día" : "días"} desde su inicio, con ${agenteDuracion(masDias.segundos)} de trabajo real.`
      );
    }

    const totales = agenteResumenPersonas()
      .map((nombre) => `${agenteLimpio(nombre, 80)} ${agenteDuracion(agenteSegundosDelDia(nombre, dia))}`)
      .join(" · ");
    lineas.push(`Cronómetro del día: ${totales}.`);
    lineas.push("Si algo se te fue de las manos, dime cuál y lo partimos en pasos para mañana.");
    return lineas.join("\n");
  }

  // Las mismas cifras, resumidas, para el contexto del agente: sin esto, a un «¿por qué me
  // demoré tanto ayer?» el modelo solo podría contestar con lo que ve del mes.
  function agenteResumenLineasContexto() {
    const dia = agenteDiaDelResumen();
    const lineas = [`Último día con movimiento antes de hoy (${dia}):`];
    agenteResumenPersonas().forEach((nombre) => {
      const trabajo = agenteTrabajoDePersona(nombre, dia);
      lineas.push(
        `- ${agenteLimpio(nombre, 80)}: ${trabajo.pendientes.length} ` +
          `${trabajo.pendientes.length === 1 ? "pendiente cerrado" : "pendientes cerrados"}, ` +
          `${trabajo.internasTotal} ${trabajo.internasTotal === 1 ? "tarea interna" : "tareas internas"}, ` +
          `${agenteDuracion(trabajo.segundos)} de cronómetro.` +
          (trabajo.pendientes.length
            ? ` Lo que más le tomó: «${trabajo.pendientes[0].titulo}» (${agenteDuracion(trabajo.pendientes[0].segundos)}).`
            : "")
      );
    });
    const hoy = agenteCierreFilas(localDayKey()).slice(0, 5);
    if (hoy.length) {
      lineas.push("Lo que más cronómetro lleva hoy:");
      hoy.forEach((fila) =>
        lineas.push(
          `- «${fila.titulo}» · ${agenteLimpio(fila.nombre, 80)} · ${agenteDuracion(fila.segundosHoy)} hoy · ${fila.estado}`
        )
      );
    }
    return lineas;
  }

  // ── Los objetivos de cierre del día ──────────────────────────────────────────────────
  // La tercera pieza de la mañana, y la única que NO escribe el navegador. El saludo y el
  // resumen son aritmética: salen del historial y por eso son instantáneos y gratis. Decidir
  // qué conviene cerrar hoy no lo es —qué cliente está en riesgo, qué desatasca a la otra
  // persona, qué se cierra en una sentada— y una fórmula fija lo haría mal: pondría arriba lo
  // más viejo, que muchas veces es justo lo que no corre prisa. Eso es criterio, que es lo que
  // el agente tiene y la fórmula no.
  //
  // Cuesta una llamada al modelo por persona y día, y esa llamada se ve en «Agentes IA» como
  // cualquier otra. Se pide cuando el chat está de verdad en pantalla, no al arrancar la app:
  // quien entra a mirar otra cosa y se va no paga una respuesta que nadie iba a leer.
  const AGENTE_OBJETIVOS_PETICION =
    "Ponme los objetivos de cierre de hoy. No empieces por la foto del tablero: el resumen del " +
    "día ya lo tengo arriba. Dime directamente qué pendientes conviene dar por terminados antes " +
    "de que acabe el día, por su nombre, por qué esos, y propónme la primera acción.";

  function agenteObjetivosRevisar() {
    const hoy = localDayKey();
    if (agenteResumenMarcado("objetivos") === hoy) return;
    // El saludo va primero: los objetivos son su continuación, no un mensaje suelto.
    if (agenteResumenMarcado("apertura") !== hoy) return;
    if (agentePerfil()?.id !== "tasks" || !agenteUI.abierto) return;
    const estado = agenteEstado("tasks");
    if (estado.ocupado || estado.propuesta) return;
    // Con conversación empezada manda la persona: no se le cuela una pregunta en medio de lo
    // que estaba haciendo. Si hoy abrió el chat para otra cosa, los objetivos no salen y los
    // pide cuando quiera.
    if (estado.mensajes.length) return;
    // Se marca ANTES de preguntar: si la llamada falla, no se reintenta cada minuto durante
    // todo el día. Quedarse sin objetivos un día se arregla preguntando; un bucle de llamadas
    // al modelo, no.
    agenteResumenMarcar("objetivos", hoy);
    void agenteEnviar(AGENTE_OBJETIVOS_PETICION);
  }

  // ── Cuándo se lanza cada uno ─────────────────────────────────────────────────────────
  // Al entrar, cada minuto y al volver a la pestaña. Lo del minuto es por las 7:30 p. m.: a
  // esa hora la pestaña suele estar abierta pero en segundo plano, donde el navegador estira
  // los temporizadores, y el aviso de visibilidad lo recupera en cuanto alguien la mira.
  let agenteResumenTimer = 0;

  function agenteResumenDiarioRevisar() {
    if (!hasSuiteAccess() || !suitePersonKey(currentSuiteUserName())) return;
    try {
      const hoy = localDayKey();
      if (agenteResumenMarcado("apertura") !== hoy) {
        agenteAvisar("tasks", `resumen-apertura-${hoy}`, agenteResumenAperturaTexto(agenteDiaDelResumen()));
        agenteResumenMarcar("apertura", hoy);
      }
      const ahora = new Date();
      if (
        ahora.getHours() * 60 + ahora.getMinutes() >= AGENTE_CIERRE_MINUTOS &&
        agenteResumenMarcado("cierre") !== hoy
      ) {
        agenteAvisar("tasks", `resumen-cierre-${hoy}`, agenteCierreTexto(hoy));
        agenteResumenMarcar("cierre", hoy);
      }
      // Detrás del saludo, en el mismo tic: el aviso acaba de abrir la tarjeta, así que el
      // chat ya está en pantalla y los objetivos llegan unos segundos después.
      agenteObjetivosRevisar();
    } catch (error) {
      // Un fallo armando el texto no puede dejar sin resumen al resto de la jornada ni
      // reventar la carga de Pendientes: se anota y se reintenta en el siguiente minuto.
      console.warn("No se pudo preparar el resumen del agente.", error);
    }
  }

  function agenteResumenDiarioInstalar() {
    agenteResumenDiarioRevisar();
    if (agenteResumenTimer) return;
    agenteResumenTimer = window.setInterval(agenteResumenDiarioRevisar, 60000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) agenteResumenDiarioRevisar();
    });
  }

  // El agente vive pegado a su módulo: al cambiar a uno que no tiene agente, o al cerrar
  // sesión, desaparecen la tarjeta y el icono. Al volver, su conversación sigue donde estaba.
  // Minimizado deja el icono flotante; el panel se esconde sin perder nada.
  // Un aviso sin leer en la conversación de OTRO agente. El del módulo en el que estás no
  // cuenta: ese se abre solo. Se mira el mapa de estados directamente y no agenteEstado(), que
  // crearía una conversación vacía por cada agente solo para preguntarle si tiene algo.
  function agenteAvisoPendiente() {
    if (!hasSuiteAccess()) return null;
    const actual = agentePerfil()?.id || "";
    for (const id of Object.keys(AGENTE_PERFILES)) {
      if (id === actual) continue;
      if (agenteEstados[id]?.avisos?.some((aviso) => !aviso.visto)) {
        return { perfilId: id, perfil: AGENTE_PERFILES[id] };
      }
    }
    return null;
  }

  // El perfil del módulo abierto, o nada si ese módulo no tiene agente.
  function agentePerfil() {
    return AGENTE_PERFILES[state.active] || null;
  }

  // El estado del agente que está a la vista. Se reapunta al cambiar de módulo.
  let agente = agenteEstado("tasks");

  function agenteMesTexto() {
    const opcion = taskMonthOptions().find(([id]) => id === state.taskMonth);
    return opcion ? opcion[2] : state.taskMonth;
  }

  function agenteResponsables() {
    return [
      ...new Set(
        [...panelSuite.users].map((usuario) => suitePendingOwnerName(usuario)).filter(Boolean)
      )
    ];
  }

  function agenteLlamar() {
    const perfil = agentePerfil();
    if (!perfil) throw new Error("Este módulo no tiene agente.");
    return agentePeticion(
      {
        mensajes: agente.mensajes,
        // El contexto lo arma el perfil: el de Pendientes manda el tablero y el de gasto el
        // informe. Ninguno ve lo del otro.
        tablero: perfil.contexto(),
        usuario: currentSuiteUserName(),
        hoy: agenteHoyTexto()
      },
      perfil.funcion
    );
  }

  async function agenteTurno() {
    agente.ocupado = true;
    agente.error = "";
    agenteDibujar();
    try {
      // Las consultas se responden solas y se vuelve a preguntar; el tope evita que una
      // cadena de consultas se quede dando vueltas.
      for (let vuelta = 0; vuelta < 6; vuelta += 1) {
        const salida = await agenteLlamar();
        const contenido = Array.isArray(salida?.contenido) ? salida.contenido : [];
        if (!contenido.length) throw new Error("El agente devolvió una respuesta vacía.");
        agente.mensajes.push({ role: "assistant", content: contenido });

        // Buscar y calcular corren en el servidor de Anthropic. Si ese lado llega a su tope de
        // vueltas devuelve el turno en pausa: se vuelve a pedir sin añadir nada, porque la API
        // ve la búsqueda a medias y la retoma sola. Un mensaje nuestro aquí la cortaría.
        if (salida?.stop_reason === "pause_turn") {
          agenteDibujar();
          continue;
        }

        const usos = contenido.filter((bloque) => bloque?.type === "tool_use");
        if (!usos.length) {
          agente.propuesta = null;
          return;
        }
        const sinConfirmar = agentePerfil()?.sinConfirmar || new Set();
        if (!usos.every((uso) => sinConfirmar.has(uso.name))) {
          agente.propuesta = { usos };
          return;
        }
        agente.mensajes.push({ role: "user", content: await agenteResultados(usos, true) });
        agenteDibujar();
      }
      agente.error = "El agente se quedó consultando en círculos. Pregúntale de nuevo.";
    } catch (error) {
      agente.error = agenteMensajeError(error);
    } finally {
      agente.ocupado = false;
      agenteDibujar();
    }
  }

  // Las acciones rechazadas también vuelven al modelo: necesita saber que no se hicieron
  // para no seguir conversando como si el tablero hubiera cambiado.
  async function agenteResultados(usos, aceptar) {
    const resultados = [];
    for (const uso of usos) {
      const salida = aceptar
        ? await agenteEjecutarSeguro(uso)
        : { ok: false, motivo: "La persona no autorizó esta acción." };
      agente.notas[uso.id] = {
        ok: Boolean(salida.ok),
        texto: salida.nota || salida.motivo || (salida.ok ? "Hecho." : "No se hizo.")
      };
      resultados.push({
        type: "tool_result",
        tool_use_id: uso.id,
        content: JSON.stringify(salida),
        is_error: Boolean(salida.error)
      });
    }
    return resultados;
  }

  async function agenteResolver(aceptar) {
    if (!agente.propuesta || agente.ocupado) return;
    const usos = agente.propuesta.usos;
    agente.propuesta = null;
    agente.ocupado = true;
    agenteDibujar();
    const resultados = await agenteResultados(usos, aceptar);
    agente.ocupado = false;
    agente.mensajes.push({ role: "user", content: resultados });
    if (aceptar && state.active === "tasks") tasksModule();
    await agenteTurno();
  }

  async function agenteEnviar(valor) {
    const mensaje = agenteLimpio(valor, AGENTE_LARGO_MENSAJE);
    if (!mensaje || agente.ocupado) return;
    // Si había una acción esperando y la persona sigue escribiendo, esa acción queda sin
    // hacer: se le dice al modelo antes de pasarle el mensaje nuevo.
    if (agente.propuesta) {
      const usos = agente.propuesta.usos;
      agente.propuesta = null;
      agente.mensajes.push({ role: "user", content: await agenteResultados(usos, false) });
    }
    agente.mensajes.push({ role: "user", content: mensaje });
    await agenteTurno();
  }

  function agentePropuestaHtml() {
    return `
      <div class="agente-accion">
        <p>${agente.propuesta.usos.length > 1 ? "Acciones propuestas" : "Acción propuesta"}</p>
        <ul>${agente.propuesta.usos.map((uso) => `<li>${escapeHtml(agenteEtiqueta(uso))}</li>`).join("")}</ul>
        <div class="agente-accion-botones">
          <button class="btn primary" type="button" data-agente-confirmar>Hazlo</button>
          <button class="btn" type="button" data-agente-rechazar>Ahora no</button>
        </div>
      </div>
    `;
  }

  function agenteMensajesHtml() {
    const piezas = [];
    agente.mensajes.forEach((mensaje) => {
      const contenido = mensaje.content;
      if (mensaje.role === "user") {
        if (typeof contenido === "string") {
          piezas.push(agenteBurbuja("usuario", contenido));
          return;
        }
        (Array.isArray(contenido) ? contenido : []).forEach((bloque) => {
          if (bloque?.type === "text") piezas.push(agenteBurbuja("usuario", bloque.text));
          if (bloque?.type !== "tool_result") return;
          const nota = agente.notas[bloque.tool_use_id];
          if (!nota) return;
          piezas.push(
            `<div class="agente-nota ${nota.ok ? "hecho" : ""}">${nota.ok ? "✓" : "✗"} ${escapeHtml(nota.texto)}</div>`
          );
        });
        return;
      }
      (Array.isArray(contenido) ? contenido : []).forEach((bloque) => {
        if (bloque?.type === "text" && String(bloque.text || "").trim()) {
          piezas.push(agenteBurbuja("agente", bloque.text));
        }
        // Buscar y calcular tardan unos segundos y no se piden: se dice que pasaron, para que
        // la espera tenga nombre y se sepa de dónde salió el dato.
        if (bloque?.type === "server_tool_use") {
          const consulta = agenteLimpio(bloque.input?.query || "", 70);
          const detalle =
            bloque.name === "web_search"
              ? `Buscó en la web${consulta ? `: «${consulta}»` : ""}`
              : "Hizo las cuentas con código";
          piezas.push(`<div class="agente-nota hecho">✓ ${escapeHtml(detalle)}</div>`);
        }
      });
    });

    if (!piezas.length) {
      const perfil = agentePerfil();
      piezas.push(
        agenteBurbuja(
          "agente",
          perfil?.id === "prospeccion"
            ? `Hola ${currentSuiteUserName()}. Veo la cola de prospección que tienes en pantalla.\n` +
                "Puedo decirte a quién le toca respuesta hoy, dónde se está rompiendo el embudo y qué se puede cerrar.\n" +
                "Lo que mueva el marcador no se guarda sin que lo confirmes."
            : perfil?.id === "gasto"
            ? `Hola ${currentSuiteUserName()}. Veo el informe de gasto que tienes en pantalla.\n` +
                "Puedo decirte qué marca se va a pasar, quién va a dejar presupuesto sin usar y qué tocar hoy.\n" +
                "Nada se cambia sin que lo confirmes."
            : `Hola ${currentSuiteUserName()}. Veo tu tablero de ${agenteMesTexto()} y el tiempo que llevas hoy.\n` +
                "Puedo ayudarte a elegir por dónde seguir, partir un pendiente en tareas internas, llevar el cronómetro y cerrar lo que ya terminaste.\n" +
                "Nada se mueve sin que lo confirmes."
        )
      );
    }
    // Los avisos de la suite van al final: son lo último que pasó.
    (agente.avisos || []).forEach((aviso) => piezas.push(agenteBurbuja("agente", aviso.texto)));
    if (agente.propuesta) piezas.push(agentePropuestaHtml());
    if (agente.ocupado) piezas.push('<div class="agente-escribiendo">Pensando…</div>');
    return piezas.join("");
  }

  function agenteDibujar() {
    if (!agenteUI.montado) return;
    agenteCabeceraDom();
    agenteTiempoDom();
    const lista = document.getElementById("agenteMensajes");
    if (lista) {
      lista.innerHTML = agenteMensajesHtml();
      lista.scrollTop = lista.scrollHeight;
    }
    const aviso = document.getElementById("agenteAviso");
    if (aviso) {
      // Si lo último fue un mensaje de la persona, se puede volver a pedir la respuesta sin
      // que tenga que escribirlo de nuevo.
      const reintentable =
        Boolean(agente.error) && !agente.ocupado && agente.mensajes[agente.mensajes.length - 1]?.role === "user";
      aviso.innerHTML = `${escapeHtml(agente.error)}${
        reintentable ? ' <button class="agente-chip" type="button" data-agente-reintentar>Reintentar</button>' : ""
      }`;
      aviso.hidden = !agente.error;
    }
    const chips = document.getElementById("agenteChips");
    if (chips) {
      // Se quedan a la vista durante la apertura (pregunta + resumen) y se van en cuanto la
      // conversación arranca de verdad.
      const sugerencias = agentePerfil()?.sugerencias || [];
      chips.hidden = agente.mensajes.length > 2;
      chips.innerHTML = agente.mensajes.length > 2
        ? ""
        : sugerencias.map(
            (sugerencia) => `<button class="agente-chip" type="button" data-agente-chip="${escapeHtml(sugerencia)}">${escapeHtml(sugerencia)}</button>`
          ).join("");
    }
    const enviar = document.querySelector("#agenteForma button[type=submit]");
    if (enviar) enviar.disabled = agente.ocupado;
  }

  // conApertura: false lo abre sin lanzar la pregunta inicial al modelo. Lo usan los avisos
  // automáticos, que abren el chat solos: cobrar una llamada a Claude cada vez que alguien
  // asigna un pendiente no tiene sentido, y además taparía el aviso con otra respuesta.
  function agenteAbrir(abrir = true, { conApertura = true } = {}) {
    agenteMontar();
    agenteUI.abierto = abrir;
    agenteSincronizarDock();
    if (!abrir) return;
    window.setTimeout(() => document.querySelector("#agenteForma textarea")?.focus(), 240);
    if (!conApertura) return;
    // Al abrirlo no espera a que le pregunten: entra con la foto de su módulo y una propuesta.
    const apertura = agentePerfil()?.apertura;
    if (apertura && !agente.mensajes.length && !agente.ocupado) void agenteEnviar(apertura);
  }

  // Llevar a la persona al módulo del agente que la está esperando. No abre nada por su
  // cuenta: al dibujarse ese módulo, el aviso sin leer abre la tarjeta como siempre.
  function agenteIrAlAviso(perfilId) {
    if (!currentSuiteUserCanAccessModule(perfilId)) return;
    state.active = perfilId;
    saveActiveModule(perfilId);
    render();
  }

  function agenteSincronizarDock() {
    const perfil = hasSuiteAccess() ? agentePerfil() : null;
    // Donde hay agente, el icono flotante está siempre: es la puerta del chat aunque nunca se
    // haya abierto en esta sesión. Y donde no lo hay, aparece igual si otro agente tiene algo
    // sin leer: si no, el saludo de la mañana se queda esperando en Pendientes sin que nada
    // lo diga, que es justo lo que pasaba al abrir la app en otro módulo.
    const esperando = agenteAvisoPendiente();
    if (perfil || esperando) agenteMontar();
    if (!agenteUI.montado) return;
    // Cambiar de módulo cambia de agente: se reapunta el estado antes de dibujar nada, así
    // cada conversación se queda en la suya.
    if (perfil && agenteUI.perfil !== perfil.id) {
      agenteUI.perfil = perfil.id;
      agente = agenteEstado(perfil.id);
    }
    // Un aviso que nadie ha visto abre la tarjeta al entrar al módulo. El resumen del día y
    // las asignaciones llegan casi siempre con la persona en otra pantalla —la app abre en el
    // último módulo que usó—, y ahí se quedaban dentro del icono sin que nada avisara.
    if (perfil && agente.avisos?.some((aviso) => !aviso.visto)) agenteUI.abierto = true;
    const visible = agenteUI.abierto && Boolean(perfil);
    const zona = document.getElementById("agenteFlotante");
    if (zona) {
      zona.hidden = !perfil && !esperando;
      zona.classList.toggle("abierto", visible);
    }
    document.getElementById("agenteDock")?.classList.toggle("abierto", visible);
    if (perfil) agenteCabeceraDom();

    // El punto de la burbuja: lo que espera en OTRA conversación. El título dice cuál, porque
    // un punto rojo sin explicación solo sirve para inquietar.
    const punto = document.getElementById("agenteBurbujaPunto");
    if (punto) punto.hidden = !esperando;
    const burbuja = document.getElementById("agenteBurbuja");
    if (burbuja && esperando) {
      burbuja.title = `${esperando.perfil.titulo}: tienes un mensaje sin leer`;
      burbuja.setAttribute("aria-label", burbuja.title);
    }

    if (visible) {
      // Ya está en pantalla: queda leído, así que minimizar la tarjeta no la vuelve a abrir en
      // el siguiente redibujo.
      agente.avisos?.forEach((aviso) => {
        aviso.visto = true;
      });
      agenteDibujar();
      // El chat acaba de quedar a la vista: si es el de Pendientes y hoy todavía no hay
      // objetivos, se piden ahora y no en el próximo minuto.
      agenteObjetivosRevisar();
    }
  }

  // ── Lo que el agente ve del tablero ──────────────────────────────────────────────────
  // Texto plano, acotado: los pendientes del mes que está mirando la persona, los suyos
  // primero, con el id exacto que necesitan las herramientas.
  function tasksAgenteInforme() {
    const yo = currentSuiteUserName();
    const delMes = tablero.tareas.filter((task) => taskMatchesMonth(task, state.taskMonth));
    const ordenadas = [...delMes].sort(
      (izquierda, derecha) =>
        (isSameSuitePerson(derecha[1], yo) ? 1 : 0) - (isSameSuitePerson(izquierda[1], yo) ? 1 : 0) ||
        compareTasksByManualOrder(izquierda, derecha)
    );
    const corriendo = agenteCronometro();
    const grupos = agenteGruposDelTablero();
    const lineas = [
      `Quien te escribe: ${agenteLimpio(yo, 80)}`,
      `Fecha de hoy: ${localDayKey()}`,
      `Mes abierto en el tablero: ${agenteMesTexto()}`,
      "Este contexto es parcial. Usa consultar_pendientes para otros meses o tareas omitidas; consultar_pendiente para IDs de internas, hitos y enlaces; consultar_organizacion para listas, grupos y destinos; consultar_historial para restaurar; consultar_funciones para tus capacidades.",
      `Tiempo trabajado hoy por esta persona: ${agenteDuracion(dailyWorkedSecondsForUser(yo))}`,
      corriendo
        ? `Cronómetro: corriendo en «${agenteLimpio(corriendo.titulo)}» (id ${corriendo.id}), ${agenteDuracion(corriendo.tramo)} en este tramo, ${formatTimer(corriendo.segundos)} acumulado en total.`
        : "Cronómetro: ninguno corriendo ahora mismo.",
      "",
      "Control de lo que cierra cada persona (el mismo que les llega por correo a la 1 y a las 5 p. m.):",
      ...agenteMarcadorLineas(),
      "",
      // Las cifras de los dos mensajes del día (el resumen de la mañana y el cierre de las
      // 7:30 p. m.), para que el agente pueda hablar de ellas sin inventar nada.
      ...agenteResumenLineasContexto(),
      "",
      `Pendientes del mes: ${delMes.length}${delMes.length > AGENTE_MAX_TAREAS ? ` (se listan los ${AGENTE_MAX_TAREAS} primeros)` : ""}`
    ];

    ordenadas.slice(0, AGENTE_MAX_TAREAS).forEach((task, posicion) => {
      const id = taskId(task, tablero.tareas.indexOf(task));
      const internas = pendingSubtasks(task);
      const hechas = internas.filter((interna) => normalizeText(interna.status) === "completado").length;
      // El grupo es la pista más fuerte de a qué objetivo sirve el pendiente (una marca, una
      // tanda de prospección): sin él, el agente solo puede adivinar por el título.
      const grupo = grupos.get(id);
      lineas.push(
        `${posicion + 1}. [${id}] «${agenteLimpio(task[0])}»` +
          (grupo ? ` · grupo «${grupo}»` : "") +
          ` · responsable ${agenteLimpio(task[1], 80) || "sin asignar"}` +
          ` · ${task[3] || "Pendiente"} · prioridad ${task[4] || "Media"}` +
          ` · inicio ${taskDateInputValue(task[5]) || "sin fecha"} · fin ${taskDateInputValue(task[2]) || "sin fecha"}` +
          ` · tiempo ${formatTimer(timerSecondsForTask(id))}` +
          (internas.length ? ` · tareas internas ${hechas}/${internas.length}` : "") +
          (isTaskLockedByOtherUser(id)
            ? ` · BLOQUEADA: ${agenteLimpio(activeTimerWorkerName(id), 80)} la está trabajando`
            : "")
      );
      internas.slice(0, AGENTE_MAX_INTERNAS).forEach((interna) => {
        lineas.push(
          `    - [${interna.id}] «${agenteLimpio(interna.title)}» ` +
            (normalizeText(interna.status) === "completado" ? "(hecha)" : "(pendiente)") +
            (interna.owner ? ` · ${agenteLimpio(interna.owner, 80)}` : "") +
            (interna.endDate ? ` · fin ${interna.endDate}` : "")
        );
      });
      if (internas.length > AGENTE_MAX_INTERNAS) {
        lineas.push(`    - (y ${internas.length - AGENTE_MAX_INTERNAS} tareas internas más)`);
      }
    });

    if (!delMes.length) lineas.push("(No hay pendientes en este mes.)");
    return lineas.join("\n");
  }

  async function tasksAgenteEjecutarExtendido(nombre, entrada) {
    const texto = (campo) => String(entrada[campo] ?? "").trim();
    const bien = (nota, datos = {}) => ({ ok: true, nota, ...datos });
    const mal = (motivo) => ({ ok: false, motivo });
    const resultado = (valor, nota) => valor === true || valor === "ok" ? bien(nota) : mal(`No se aplicó el cambio (${valor || "sin cambio o acción no permitida"}). Consulta el estado actual.`);
    switch (nombre) {
      case "consultar_funciones": return bien("Catálogo de funciones disponible.", { funciones: LRPendientesCatalogo.herramientas, consultas: LRPendientesCatalogo.consultas });
      case "consultar_pendientes": {
        const filas = tablero.tareas.filter((task) => (!entrada.buscar || normalizeText(task[0]).includes(normalizeText(entrada.buscar))) && (!entrada.mes || taskMatchesMonth(task, entrada.mes)) && (!entrada.vista || pendingTaskView(task) === entrada.vista) && (!entrada.responsable || isSameSuitePerson(task[1], entrada.responsable)) && (!entrada.estado || task[3] === entrada.estado) && (!entrada.prioridad || task[4] === entrada.prioridad)).map(tasksAgenteDatosPendiente);
        return bien("Pendientes consultados.", agentePagina(filas, entrada.desde));
      }
      case "consultar_historial":
        await loadArchivedCompletedTasks();
        return bien("Historial disponible en esta sesión; la consulta incluye el archivo remoto si hay conexión.", agentePagina(tablero.completadas.map((item, i) => ({ historial_id: completedTaskKey(item, i), tarea_id: item.id, titulo: item.title, responsable: item.owner, accion: item.action, fecha: item.completedAt, segundos: item.totalSeconds })).filter((item) => !entrada.buscar || normalizeText(item.titulo).includes(normalizeText(entrada.buscar))), entrada.desde));
      case "consultar_organizacion": return bien("Organización consultada.", { responsables: agenteResponsables(), vistas: pendingBoardViews(), grupos: tasksAgenteGrupos(), colores: criticalRoutePalette, destinos: syncBoardTargets().map((item) => ({ destino: item.key, titulo: item.task?.[0] || item.label })), filtros: { mes: state.taskMonth, vista: state.taskView, responsable: state.taskOwner, estado: state.taskStatus, prioridad: state.taskPriority } });
      case "consultar_control": {
        const dia = entrada.fecha || localDayKey();
        const mes = entrada.mes || dia.slice(0, 7);
        return bien("Control consultado.", { fecha: dia, mes, personas: agenteResponsables().map((persona) => ({ persona, ...pendingScoreForUser(persona, dia, mes), segundos: dailyWorkedSecondsForUser(persona, dia) })) });
      }
      case "restaurar_pendiente": {
        const antes = new Set(tablero.tareas.map((task, i) => taskId(task, i)));
        if (!await restoreCompletedTask(texto("historial_id"))) return mal("No se restauró el pendiente; revisa el historial o su respaldo.");
        const nueva = tablero.tareas.find((task, i) => !antes.has(taskId(task, i)));
        return bien("Pendiente restaurado con sus tareas y tiempo.", { tarea_id: nueva?.[6] });
      }
      case "restaurar_tarea_interna": {
        const eliminacion = agenteEliminaciones.get(texto("eliminacion_id"));
        if (!eliminacion) return mal("Esa eliminación no está disponible para deshacer en esta sesión.");
        const { task } = findPendingTaskById(eliminacion.tarea_id);
        if (!task || !canCurrentUserControlTask(eliminacion.tarea_id)) return mal("El pendiente no existe o está bloqueado.");
        const anteriores = new Set(pendingSubtasks(task).map((item) => item.id));
        restoreDeletedSubtask(eliminacion.tarea_id, eliminacion.subtask, eliminacion.index);
        const nueva = pendingSubtasks(task).find((item) => !anteriores.has(item.id));
        if (!nueva) return mal("No se pudo restaurar la tarea interna.");
        agenteEliminaciones.delete(texto("eliminacion_id"));
        return bien("Tarea interna restaurada sin compartir.", { tarea_id: eliminacion.tarea_id, tarea_interna_id: nueva.id });
      }
      case "crear_lista": {
        for (const id of entrada.tareas_ids || []) {
          if (!findPendingTaskById(id).task || !canCurrentUserControlTask(id)) return mal("Uno de los pendientes no existe o está bloqueado. No se creó la lista.");
        }
        const salida = createPendingList(texto("titulo"), entrada.tareas_ids || []);
        return ["creada", "repetida"].includes(salida.estado) ? bien(`Lista ${salida.estado}.`, { lista_id: salida.list.id, movidos: salida.movidos || 0 }) : mal("No se pudo crear la lista.");
      }
      case "eliminar_lista": {
        if (tablero.tareas.some((task, i) => pendingTaskList(task)?.id === entrada.lista_id && !canCurrentUserControlTask(taskId(task, i)))) return mal("La lista tiene pendientes bloqueados; no se eliminó.");
        const salida = deletePendingList(texto("lista_id"));
        return resultado(salida.estado === "borrada", "Lista eliminada; los pendientes se conservaron.");
      }
      case "editar_grupo": {
        const grupo = tasksAgenteGrupos().find((item) => item.grupo_id === entrada.grupo_id);
        if (!grupo) return mal("Ese grupo ya no existe; consulta la organización.");
        if (!("titulo" in entrada) && !("responsables" in entrada)) return mal("Falta el título o la etiqueta de responsables.");
        if (grupo.tipo === "categoria") {
          if (tablero.tareas.some((task, i) => pendingTaskCategory(task)?.id === entrada.grupo_id && !canCurrentUserControlTask(taskId(task, i)))) return mal("El grupo incluye un pendiente bloqueado.");
          if ("titulo" in entrada) renamePendingCategory(entrada.grupo_id, texto("titulo"));
          if ("responsables" in entrada) updatePendingCategoryResponsible(entrada.grupo_id, texto("responsables"));
        } else {
          if ("titulo" in entrada) setCriticalRouteHeading(entrada.grupo_id, texto("titulo"));
          if ("responsables" in entrada) setCriticalRouteResponsible(entrada.grupo_id, texto("responsables"));
        }
        return bien("Cabecera actualizada; no se reasignaron tareas.");
      }
      case "filtrar_tablero": {
        if (entrada.vista && !isPendingBoardView(entrada.vista)) return mal("La vista no existe.");
        const campos = { mes: "taskMonth", vista: "taskView", responsable: "taskOwner", estado: "taskStatus", prioridad: "taskPriority" };
        for (const [campo, clave] of Object.entries(campos)) if (entrada[campo]) state[clave] = entrada[campo];
        if (entrada.vista) savePendingBoardView(entrada.vista);
        tasksModule();
        return bien("Filtros del tablero actualizados.");
      }
      case "abrir_historial": openCompletedTaskHistory(); return bien("Historial abierto.");
      case "exportar_historial":
        await loadArchivedCompletedTasks();
        if (!tablero.completadas.length) return mal("No hay registros para exportar.");
        downloadCompletedTasksTable(); return bien("Descarga del historial solicitada al navegador.");
      case "sincronizar_tablero":
        await forcePendingSync();
        return sincro.disponible && !sincro.error ? bien("Tablero sincronizado.") : mal(sincro.error || "No se pudo confirmar la sincronización.");
    }
    const { task, taskIndex } = findPendingTaskById(texto("tarea_id"));
    if (!task) return null; // El ejecutor existente comunica el ID inexistente.
    const id = taskId(task, taskIndex);
    if (nombre === "consultar_pendiente") return bien("Detalle consultado.", { pendiente: tasksAgenteDatosPendiente(task), tareas_internas: agentePagina(pendingSubtasks(task), entrada.desde) });
    if (nombre === "desbloquear_pendiente") {
      if (!currentSuiteUserIsSuperadmin()) return mal("Solo un superadministrador puede destrabar el cronómetro de otra persona.");
      forceUnlockTaskTimer(id);
      return resultado(!activeTimerEntry(id), "Cronómetro desbloqueado conservando su tiempo.");
    }
    if (!canCurrentUserControlTask(id)) return mal("El pendiente está bloqueado por el cronómetro de otra persona.");
    switch (nombre) {
      case "eliminar_pendiente":
        deleteTask(id);
        return resultado(!findPendingTaskById(id).task, "Pendiente eliminado y conservado en Terminados.");
      case "duplicar_pendiente": {
        const ids = new Set(tablero.tareas.map((item) => item[6]));
        if (!duplicatePendingTask(id)) return mal("No se pudo duplicar.");
        return bien("Pendiente duplicado.", { tarea_id: tablero.tareas.find((item) => !ids.has(item[6]))?.[6] });
      }
      case "ajustar_tiempo":
        if (activeTimerEntry(id)) return mal("Pausa primero el cronómetro para corregir su duración.");
        taskTimer.elapsedById[id] = entrada.segundos;
        taskTimer.elapsedEditedAt = taskTimer.elapsedEditedAt || {};
        taskTimer.elapsedEditedAt[id] = Date.now();
        delete taskTimer.presetById[id];
        delete taskTimer.durationById[id];
        saveTimerState();
        return bien("Tiempo acumulado corregido; el registro diario no cambia.");
      case "asignar_lista": {
        const salida = sendPendingTaskToList(id, texto("lista_id"));
        return resultado(["movido", "quitado", "ya-esta-ahi"].includes(salida.estado), "Lista del pendiente actualizada.");
      }
      case "cambiar_vista":
        if (!isPendingBoardView(entrada.vista) || entrada.vista === "todos") return mal("Elige Día a día, Proyectos o una lista existente.");
        if (isPendingTaskViewFixed(task)) return mal("Este tablero tiene una vista fija.");
        updatePendingTaskView(taskIndex, entrada.vista);
        return resultado(pendingTaskView(task) === entrada.vista, "Vista del pendiente actualizada.");
      case "cambiar_color":
        if (!criticalRoutePalette.includes(texto("color").toLowerCase())) return mal("Ese color no está en la paleta.");
        setPendingTaskColor(id, texto("color")); return bien("Color actualizado.");
      case "mostrar_detalle":
        if (entrada.panel === "tareas") { setSubtasksExpanded(id, entrada.abierto); tasksModule(); return bien("Panel de tareas actualizado."); }
    }
    let interna = pendingSubtasks(task).find((item) => item.id === texto("tarea_interna_id"));
    if (!interna) return entrada.tarea_interna_id ? mal("La tarea interna ya no está en este pendiente.") : null;
    const internaId = interna.id;
    const pareja = isSyncedSubtask(interna) ? findSyncedSubtaskPartner(subtaskSyncId(interna), interna.id) : null;
    if (pareja && !canCurrentUserControlTask(pareja.taskIdValue)) return mal("El tablero de la copia compartida está bloqueado.");
    // Buscar la pareja normaliza las listas: vuelve a tomar la referencia vigente.
    interna = pendingSubtasks(task).find((item) => item.id === internaId);
    switch (nombre) {
      case "eliminar_tarea_interna": {
        if (isDailySubtask(interna)) return mal("Primero quita la marca diaria de esta tarea.");
        const snapshot = JSON.parse(JSON.stringify(interna));
        const index = pendingSubtasks(task).findIndex((item) => item.id === internaId);
        if (!deletePendingSubtask(id, internaId)) return mal("No se pudo borrar la tarea interna.");
        const clave = generatedTaskId("eliminacion");
        agenteEliminaciones.set(clave, { tarea_id: id, subtask: snapshot, index });
        return bien("Tarea interna eliminada; puedes deshacer en esta sesión.", { eliminacion_id: clave });
      }
      case "cambiar_tarea_interna": {
        const campos = { responsable: "owner", inicio: "startDate", fin: "endDate", hora_inicio: "startTime", hora_fin: "endTime" };
        const cambios = Object.fromEntries(Object.entries(campos).filter(([campo]) => campo in entrada).map(([campo, clave]) => [clave, texto(campo)]));
        if (!Object.keys(cambios).length) return mal("No indicaste qué campo cambiar.");
        const siguiente = { ...interna, ...cambios };
        if (siguiente.startDate && siguiente.endDate && siguiente.endDate < siguiente.startDate) return mal("El fin no puede ser anterior al inicio.");
        if ((!siguiente.startDate || !siguiente.endDate || siguiente.startDate === siguiente.endDate) && siguiente.startTime && siguiente.endTime && siguiente.endTime < siguiente.startTime) return mal("La hora de fin no puede ser anterior al inicio en el mismo día.");
        Object.assign(interna, cambios, { updatedAt: nextSubtaskStamp(interna) });
        propagateSubtaskSync(interna);
        saveTaskState({ reason: "agente-subtarea-campos" });
        return bien("Responsable, fechas u horario actualizados.");
      }
      case "mover_tarea_interna": return resultado(reorderPendingSubtaskByDrop(id, internaId, texto("referencia_id"), entrada.posicion === "antes" ? "before" : "after"), "Tarea interna reordenada con sus seguimientos.");
      case "configurar_tarea_diaria": return resultado(isDailySubtask(interna) === entrada.diaria || togglePendingSubtaskDaily(id, internaId), entrada.diaria ? "Tarea diaria activada." : "Marca diaria quitada.");
      case "marcar_claude": return resultado(isClaudeSubtask(interna) === entrada.activa || togglePendingSubtaskClaude(id, internaId), "Marca de Claude actualizada.");
      case "compartir_tarea_interna": {
        if (Boolean(pareja) === entrada.compartir && !isSyncedSubtask(interna)) {
          return bien("La tarea ya está sin compartir.");
        }
        if (pareja && entrada.compartir) {
          if (entrada.compartir && entrada.destino && pareja && syncBoardFromDestino(entrada.destino)?.taskIdValue !== pareja.taskIdValue) return mal("Ya está compartida con otro tablero; deja de compartir antes de cambiar el destino.");
          return bien("La tarea ya tiene ese estado de compartición.");
        }
        if (entrada.compartir && !syncBoardTargets(id).some((item) => item.key === entrada.destino)) return mal("Selecciona un destino de consultar_organizacion.");
        if (interna.followUpOf || isDailySubtask(interna)) return mal("Las diarias y los seguimientos no se comparten.");
        const salida = applySubtaskBoardSync(id, internaId, entrada.compartir ? entrada.destino : "dia");
        if (salida.estado === "quitada") return bien("Tarea desvinculada. Si querías compartirla, vuelve a elegir el destino.");
        return resultado(salida.estado === "compartida", "Tarea compartida.");
      }
      case "crear_seguimiento": return resultado(addPendingSubtaskFollowUp(id, internaId, texto("titulo"), texto("responsable")), "Seguimiento agregado.");
      case "agregar_enlace": return resultado(addPendingSubtaskLink(id, internaId, texto("url"), texto("etiqueta")), "Enlace agregado.");
      case "eliminar_enlace": return resultado(deletePendingSubtaskLink(id, internaId, texto("enlace_id")), "Enlace eliminado.");
      case "agregar_hito": return resultado(addPendingSubtaskChecklistItem(id, internaId, texto("titulo")), "Hito agregado.");
      case "editar_hito": return resultado(renamePendingSubtaskChecklistItem(id, internaId, texto("hito_id"), texto("titulo")), "Hito actualizado.");
      case "marcar_hito": {
        const hito = subtaskChecklist(interna).find((item) => item.id === entrada.hito_id);
        if (!hito) return mal("El hito no existe.");
        return resultado(hito.done === entrada.hecho || togglePendingSubtaskChecklistItem(id, internaId, entrada.hito_id), "Estado del hito actualizado.");
      }
      case "eliminar_hito": return resultado(deletePendingSubtaskChecklistItem(id, internaId, texto("hito_id")), "Hito eliminado.");
      case "mostrar_detalle": {
        const paneles = { fechas: setSubtaskDatesExpanded, enlaces: setSubtaskLinksExpanded, hitos: setSubtaskChecklistExpanded, seguimiento: setSubtaskFollowUpExpanded };
        paneles[entrada.panel](id, internaId, entrada.abierto);
        setSubtasksExpanded(id, true);
        tasksModule();
        return bien("Detalle actualizado.");
      }
    }
    return null;
  }

  const api = {configurar, AGENTE_MAX_TAREAS, AGENTE_MAX_INTERNAS, AGENTE_LARGO_MENSAJE, AGENTE_ESTADOS, AGENTE_PRIORIDADES, AGENTE_EN_SERVIDOR, AGENTE_PERFILES, agenteUI, agenteEstados, agenteEstado, agenteLimpio, agenteDuracion, agenteHoyTexto, agenteFechaHora, agenteMensajeError, agenteResponsable, agenteCronometro, agenteMarcador, agenteMarcadorLineas, agenteGruposDelTablero, agenteDominio, agenteCopiar, agenteEliminaciones, agentePagina, tasksAgenteDatosPendiente, tasksAgenteGrupos, agenteValidarEntrada, tasksAgenteEtiquetaExtendida, tasksAgenteEtiqueta, tasksAgenteEjecutar, agenteEntregarTarea, agenteEjecutarSeguro, agentePeticion, agenteAgenda, agenteEnfasis, agenteTextoHtml, agenteTiempoHtml, agenteTiempoDom, agenteBurbuja, agenteEtiqueta, agenteClick, agenteMontar, agenteCabeceraDom, tasksAgenteResolverPendiente, agenteAvisar, AGENTE_RESUMEN_CLAVE, AGENTE_CIERRE_MINUTOS, AGENTE_RESUMEN_DIAS_ATRAS, AGENTE_RESUMEN_MAX_FILAS, AGENTE_RESUMEN_VE_TODO, agenteResumenMarcas, agenteResumenMarcado, agenteResumenMarcar, agenteResumenPersonas, agenteDiasEntre, agenteDiaTexto, agenteSegundosDelDia, agenteTrabajoDePersona, agenteDiaConTrabajo, agenteDiaDelResumen, agenteResumenAperturaTexto, agenteCierreFilas, agenteCierrePromedioMes, agenteCierreTexto, agenteResumenLineasContexto, AGENTE_OBJETIVOS_PETICION, agenteObjetivosRevisar, agenteResumenDiarioRevisar, agenteResumenDiarioInstalar, agenteAvisoPendiente, agenteMesTexto, agenteResponsables, agenteSincronizarDock};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesAgente = api;
})(typeof window === 'undefined' ? globalThis : window);
