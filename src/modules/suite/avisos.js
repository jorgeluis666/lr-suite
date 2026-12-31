(function (root) {
  'use strict';

  // La campana de la barra superior de LR Suite: lo que avisa, lo que abre y a quién escribe.
  // Veintiuna piezas y 513 líneas en la tanda 61. Reúne tres cosas que el usuario ve como una:
  // el resumen de pendientes y de gasto que cuelga de la campana, la pantalla de destinatarios
  // del correo diario, y la tira de «actividad en vivo» que aparece bajo la barra.
  //
  // ── Por qué el aviso en vivo viaja con la campana ───────────────────────────────────────────
  //
  // liveActivityMessage es un «let» que showLiveActivity reasigna y pendingNotificationsHtml lee.
  // Dos tandas anteriores dejaron pendingNotificationsHtml en el index justo por eso, y lo
  // anotaron: inyectar ese «let» por valor habría dado un módulo que siempre lo ve vacío, con el
  // aviso sin aparecer nunca y sin un solo error en consola. La salida no era un cable más listo,
  // sino mover el dueño entero: las cuatro piezas del aviso viven aquí y showLiveActivity se
  // exporta, porque la llaman el index y otros tres módulos.
  //
  // ── Qué NO se trajo ─────────────────────────────────────────────────────────────────────────
  //
  // Los avisos de asignación de tareas (readAssignmentNotifications y las diez de su familia) son
  // de Pendientes, no de la Suite: se quedan fuera y entran por assignmentNotificationsHtml. Se
  // midió traerlos y el grupo subía de 35 cables a 42.
  //
  // Las cinco funciones gasto* y las dos de pendientes* vienen de sus módulos: aquí solo se
  // dibujan. Esa es la frontera de este archivo: la campana no calcula nada, solo lo muestra.

  let state = {active: "", taskMonth: ""};
  let tablero = {tareas: [], completadas: [], version: 0};
  let panelGasto = {datos: null, cargado: false};
  let panelSuite = {};
  let icons = {};
  let saveActiveModule = () => {};
  let metric = () => "";
  let assignmentNotificationsHtml = () => "";
  let presenceCardHtml = () => "";
  let render = () => {};
  let focusGastoMarca = () => {};
  let ensureGastoCargado = () => {};
  let escapeHtml = (s) => String(s == null ? "" : s);
  let updateSuiteNotificationsDom = () => {};
  let currentSuiteUserCanAccessModule = () => true;
  let ensureSharedPendingClient = () => null;
  let getSuiteAccessSession = () => "";
  let fmtDateTime = () => "";
  let gastoNotificationItems = () => [];
  let gastoMesEtiqueta = () => "";
  let currentSuiteUserName = () => "";
  let pendingTaskMatchesOwnerFilter = () => true;
  let taskMatchesMonth = () => true;
  let pendingTaskView = () => ({});
  let isSameSuitePerson = () => false;
  let localMonthKey = () => "";
  let completedTaskKey = () => "";
  let formatTimer = () => "";
  let pendingCollaboratorCards = () => "";
  let pendingTaskIsOverdue = () => false;
  let pendingSyncStatusHtml = () => "";
  let gastoNotificationSummary = () => ({});
  let gastoModeloVigente = () => null;
  let gastoInformeVejez = () => null;
  let gastoNotificationItemHtml = () => "";
  // Dos módulos de la casa que la campana llamaba como global directa, sin red. Copiado el
  // archivo a otro proyecto, abrir la campana lanzaba TypeError y la dejaba en blanco.
  let LRPendientesGuia = {html: () => "", conectar: () => {}};
  let LRPendientesCatalogo = {};

  function configurar(deps = {}) {
    if (deps.state !== undefined) state = deps.state;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.panelGasto !== undefined) panelGasto = deps.panelGasto;
    if (deps.panelSuite !== undefined) panelSuite = deps.panelSuite;
    if (deps.icons !== undefined) icons = deps.icons;
    if (deps.saveActiveModule !== undefined) saveActiveModule = deps.saveActiveModule;
    if (deps.metric !== undefined) metric = deps.metric;
    if (deps.assignmentNotificationsHtml !== undefined) assignmentNotificationsHtml = deps.assignmentNotificationsHtml;
    if (deps.presenceCardHtml !== undefined) presenceCardHtml = deps.presenceCardHtml;
    if (deps.render !== undefined) render = deps.render;
    if (deps.focusGastoMarca !== undefined) focusGastoMarca = deps.focusGastoMarca;
    if (deps.ensureGastoCargado !== undefined) ensureGastoCargado = deps.ensureGastoCargado;
    if (deps.escapeHtml !== undefined) escapeHtml = deps.escapeHtml;
    if (deps.updateSuiteNotificationsDom !== undefined) updateSuiteNotificationsDom = deps.updateSuiteNotificationsDom;
    if (deps.currentSuiteUserCanAccessModule !== undefined) currentSuiteUserCanAccessModule = deps.currentSuiteUserCanAccessModule;
    if (deps.ensureSharedPendingClient !== undefined) ensureSharedPendingClient = deps.ensureSharedPendingClient;
    if (deps.getSuiteAccessSession !== undefined) getSuiteAccessSession = deps.getSuiteAccessSession;
    if (deps.fmtDateTime !== undefined) fmtDateTime = deps.fmtDateTime;
    if (deps.gastoNotificationItems !== undefined) gastoNotificationItems = deps.gastoNotificationItems;
    if (deps.gastoMesEtiqueta !== undefined) gastoMesEtiqueta = deps.gastoMesEtiqueta;
    if (deps.currentSuiteUserName !== undefined) currentSuiteUserName = deps.currentSuiteUserName;
    if (deps.pendingTaskMatchesOwnerFilter !== undefined) pendingTaskMatchesOwnerFilter = deps.pendingTaskMatchesOwnerFilter;
    if (deps.taskMatchesMonth !== undefined) taskMatchesMonth = deps.taskMatchesMonth;
    if (deps.pendingTaskView !== undefined) pendingTaskView = deps.pendingTaskView;
    if (deps.isSameSuitePerson !== undefined) isSameSuitePerson = deps.isSameSuitePerson;
    if (deps.localMonthKey !== undefined) localMonthKey = deps.localMonthKey;
    if (deps.completedTaskKey !== undefined) completedTaskKey = deps.completedTaskKey;
    if (deps.formatTimer !== undefined) formatTimer = deps.formatTimer;
    if (deps.pendingCollaboratorCards !== undefined) pendingCollaboratorCards = deps.pendingCollaboratorCards;
    if (deps.pendingTaskIsOverdue !== undefined) pendingTaskIsOverdue = deps.pendingTaskIsOverdue;
    if (deps.pendingSyncStatusHtml !== undefined) pendingSyncStatusHtml = deps.pendingSyncStatusHtml;
    if (deps.gastoNotificationSummary !== undefined) gastoNotificationSummary = deps.gastoNotificationSummary;
    if (deps.gastoModeloVigente !== undefined) gastoModeloVigente = deps.gastoModeloVigente;
    if (deps.gastoInformeVejez !== undefined) gastoInformeVejez = deps.gastoInformeVejez;
    if (deps.gastoNotificationItemHtml !== undefined) gastoNotificationItemHtml = deps.gastoNotificationItemHtml;
    if (deps.LRPendientesGuia !== undefined) LRPendientesGuia = deps.LRPendientesGuia;
    if (deps.LRPendientesCatalogo !== undefined) LRPendientesCatalogo = deps.LRPendientesCatalogo;
  }

  let liveActivityMessage = "";

  let liveActivityTimer = null;

  function updateLiveActivityNotice() {
    const notice = document.getElementById("liveActivityNotice");
    if (!notice) return;
    notice.hidden = !liveActivityMessage;
    notice.textContent = liveActivityMessage;
  }

  function showLiveActivity(message) {
    liveActivityMessage = message;
    updateLiveActivityNotice();
    window.clearTimeout(liveActivityTimer);
    liveActivityTimer = window.setTimeout(() => {
      liveActivityMessage = "";
      updateLiveActivityNotice();
    }, 4500);
  }

  // La campana avisa de una sola cosa: cómo va el gasto. Dos familias, las dos piden una
  // decisión el mismo día: el pacing de cada marca —si se va a pasar, si va justo o si va a
  // dejar presupuesto sin usar— y las anomalías que empujan el gasto diario hacia arriba.
  // Todo sale del mismo informe que mira el módulo, así que no hay ninguna lectura de más.
  const GASTO_NOTIF_FAMILIAS = [
    { id: "todas", label: "Todas" },
    { id: "pacing", label: "Pacing" },
    { id: "diario", label: "Gasto diario" }
  ];

  // Ruedita del panel: los correos que reciben las alertas de gasto por correo (8:30 a. m.), las
  // mismas que dice esta campana. La lista vive en la tabla lr_suite_notificaciones de Supabase y
  // el workflow alertas-gasto la lee al enviar
  // (src/modules/alertas-gasto/BBDD/alertas-gasto-correo.sql).
  const NOTIFICATIONS_TABLE = "lr_suite_notificaciones";

  const NOTIFICATIONS_ID = "alertas-gasto";

  const NOTIFICATION_EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;

  function notificationRecipientsCopy(list) {
    return (Array.isArray(list) ? list : []).map((item) => ({
      nombre: String(item?.nombre || ""),
      email: String(item?.email || "")
    }));
  }

  async function openNotificationSettings() {
    state.notificationsConfig = true;
    state.notificationRecipients = { list: [], status: "loading" };
    updateSuiteNotificationsDom();
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession()) {
      state.notificationRecipients = { list: [], status: "error", message: "Inicia sesión en la Suite para ver los correos.", tone: "late" };
    } else {
      const { data, error } = await client
        .from(NOTIFICATIONS_TABLE)
        .select("destinatarios, actualizado_en, actualizado_por")
        .eq("id", NOTIFICATIONS_ID)
        .maybeSingle();
      state.notificationRecipients = error
        ? {
            list: [],
            status: "error",
            message: /schema cache|does not exist|PGRST205/i.test(error.message)
              ? "Falta instalar la tabla de correos: ejecuta alertas-gasto-correo.sql en Supabase."
              : `No se pudo leer la lista de correos: ${error.message}`,
            tone: "late"
          }
        : {
            list: notificationRecipientsCopy(data?.destinatarios),
            status: "ready",
            updatedAt: data?.actualizado_en || "",
            updatedBy: data?.actualizado_por || ""
          };
    }
    if (state.notificationsOpen && state.notificationsConfig) updateSuiteNotificationsDom();
  }

  async function saveNotificationRecipients() {
    const settings = state.notificationRecipients;
    const seen = new Set();
    const list = settings.list
      .map((item) => ({ nombre: item.nombre.trim().slice(0, 60), email: item.email.trim().toLowerCase() }))
      .filter((item) => item.nombre || item.email)
      .filter((item) => !seen.has(item.email) && seen.add(item.email));
    const invalid = list.find((item) => !NOTIFICATION_EMAIL_RE.test(item.email));
    if (invalid) {
      Object.assign(settings, { message: `Revisa el correo «${invalid.email || "vacío"}».`, tone: "late" });
      updateSuiteNotificationsDom();
      return;
    }
    Object.assign(settings, { status: "saving", message: "" });
    updateSuiteNotificationsDom();
    const client = ensureSharedPendingClient();
    const now = new Date().toISOString();
    const author = currentSuiteUserName();
    const { error } = client && getSuiteAccessSession()
      ? await client
          .from(NOTIFICATIONS_TABLE)
          .upsert({ id: NOTIFICATIONS_ID, destinatarios: list, actualizado_en: now, actualizado_por: author })
      : { error: { message: "no hay sesión de Supabase" } };
    state.notificationRecipients = error
      ? { ...settings, status: "ready", message: `No se pudo guardar: ${error.message}`, tone: "late" }
      : {
          list: notificationRecipientsCopy(list),
          status: "ready",
          updatedAt: now,
          updatedBy: author,
          message: list.length
            ? "Guardado: las próximas alertas llegan a estos correos."
            : "Guardado sin correos: las alertas no se enviarán.",
          tone: list.length ? "ok" : "warn"
        };
    if (state.notificationsOpen && state.notificationsConfig) updateSuiteNotificationsDom();
  }

  function notificationSettingsHtml() {
    const settings = state.notificationRecipients || { list: [], status: "loading" };
    const editable = settings.status === "ready";
    const off = editable ? "" : "disabled";
    const rows = settings.list
      .map(
        (item, index) => `
          <div class="notif-recipient">
            <input type="text" value="${escapeHtml(item.nombre)}" placeholder="Nombre" maxlength="60" aria-label="Nombre" data-recipient="${index}" data-recipient-field="nombre" ${off}>
            <input type="email" value="${escapeHtml(item.email)}" placeholder="correo@empresa.com" aria-label="Correo" data-recipient="${index}" data-recipient-field="email" ${off}>
            <button class="notif-recipient-remove" type="button" title="Quitar este correo" aria-label="Quitar este correo" data-recipient-remove="${index}" ${off}>×</button>
          </div>
        `
      )
      .join("");
    const statusText =
      { loading: "Cargando la lista…", saving: "Guardando…" }[settings.status] || settings.message || "";
    const changed = settings.updatedAt
      ? ` Último cambio: ${new Date(settings.updatedAt).toLocaleString("es-PE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}${settings.updatedBy ? ` (${escapeHtml(settings.updatedBy)})` : ""}.`
      : "";
    return `
      <div class="notif-head">
        <div>
          <strong>Correos de las alertas de gasto</strong>
          <p>Llegan todos los días a las 8:30 a. m. con lo mismo que avisa esta campana.</p>
        </div>
        <div class="notif-head-actions">
          <button class="notif-close" type="button" data-notifications-back>Volver</button>
        </div>
      </div>
      <div class="notif-recipients">
        ${rows || (editable ? '<div class="notif-empty">Sin correos: las alertas no se enviarán.</div>' : "")}
        ${editable ? '<button class="notif-recipient-add" type="button" data-recipient-add>+ Agregar correo</button>' : ""}
      </div>
      <div class="notif-settings-foot">
        <span class="notif-settings-msg ${settings.status === "ready" || settings.status === "error" ? escapeHtml(settings.tone || "") : ""}">${escapeHtml(statusText)}</span>
        ${editable || settings.status === "saving" ? `<button class="notif-save" type="button" data-recipient-save ${off}>Guardar</button>` : ""}
      </div>
      <p class="notif-foot">Lo pueden cambiar las cuentas de la Suite.${changed}</p>
    `;
  }

  // Los mismos filtros del tablero (responsable, estado, prioridad, mes y pestaña), para que
  // la campana cuente lo mismo que se está viendo en el módulo.
  function pendingNotificationsSummary() {
    const filteredTasks = tablero.tareas.filter((task) => {
      const statusMatch = state.taskStatus === "Todos" || task[3] === state.taskStatus;
      const priorityMatch = state.taskPriority === "Todas" || task[4] === state.taskPriority;
      // La misma regla que el tablero: no basta con ser el responsable del pendiente, hay
      // que tener trabajo dentro. Si no, la campana contaba tableros que el módulo ya no
      // enseña.
      const ownerMatch = state.taskOwner === "Todos" || pendingTaskMatchesOwnerFilter(task, state.taskOwner);
      return statusMatch && priorityMatch && ownerMatch && taskMatchesMonth(task, state.taskMonth);
    });
    const visible =
      state.taskView === "todos"
        ? filteredTasks
        : filteredTasks.filter((task) => pendingTaskView(task) === state.taskView);
    const completedByOwner = tablero.completadas.filter((task) => {
      // Un pendiente cerrado ya no tiene lista que recortar: manda quien lo tenía a su
      // cargo, comparado por persona y no letra a letra.
      const ownerMatch =
        state.completedHistoryAll ||
        state.taskOwner === "Todos" ||
        isSameSuitePerson(task.owner, state.taskOwner);
      const monthMatch = state.completedHistoryAll || localMonthKey(task.completedAt || task.fecha_finalizacion || "") === state.taskMonth;
      return ownerMatch && monthMatch;
    });
    const completedVisible = completedByOwner.filter((task) => {
      if (state.completedHistoryView === "eliminadas") return task.action === "eliminada";
      if (state.completedHistoryView === "todas") return true;
      return task.action !== "eliminada";
    });
    return { visible, completedByOwner, completedVisible };
  }

  // Historial de tareas cerradas, control del día de cada persona, los cuatro contadores y el
  // estado de la BBDD. Vivía al pie del módulo de Pendientes; ahora es la pestaña «Pendientes»
  // de la campana, así que se consulta desde cualquier módulo.
  function pendingNotificationsHtml() {
    const { visible, completedByOwner, completedVisible } = pendingNotificationsSummary();
    const completedHistoryOptions = [
      ["completadas", "Completadas", completedByOwner.filter((task) => task.action !== "eliminada").length],
      ["eliminadas", "Eliminadas", completedByOwner.filter((task) => task.action === "eliminada").length],
      ["todas", "Todas", completedByOwner.length]
    ];
    const completedHistoryTitle =
      state.completedHistoryView === "eliminadas"
        ? "Tareas eliminadas"
        : state.completedHistoryView === "todas"
          ? "Historial de tareas"
          : "Tareas completadas";
    const completedEmptyMessage =
      state.completedHistoryView === "eliminadas"
        ? "Aún no hay tareas eliminadas para este filtro."
        : "Aún no hay tareas completadas para este filtro.";
    const assignmentNoticeHtml = assignmentNotificationsHtml();
    return `
      <div class="notif-pendientes">
        <div class="completed-card">
          <div class="panel-head completed-head">
            <div>
              <strong>${completedHistoryTitle}</strong>
              <p class="small">${completedVisible.length} pendientes visibles${!state.completedHistoryAll && state.taskOwner !== "Todos" ? ` de ${escapeHtml(state.taskOwner)}` : ""} · ${state.completedHistoryAll ? "Todos los meses y responsables" : state.taskMonth} · ${tablero.completadas.length} en historial total</p>
            </div>
            <div class="history-actions">
              <button class="btn" id="toggleCompletedCollapsed" type="button" aria-expanded="${state.completedHistoryCollapsed ? "false" : "true"}">${state.completedHistoryCollapsed ? "&#9656; Mostrar" : "&#9662; Minimizar"}</button>
              ${
                state.completedHistoryCollapsed
                  ? ""
                  : `<div class="history-tabs" role="tablist" aria-label="Filtro de historial de pendientes">
                ${completedHistoryOptions.map(([id, label, count]) => `<button class="btn history-tab ${state.completedHistoryView === id ? "active" : ""}" type="button" data-completed-history-view="${id}">${label} (${count})</button>`).join("")}
              </div>
              <button class="btn primary" id="downloadCompletedTasks" type="button" ${tablero.completadas.length ? "" : "disabled"}>Descargar tabla</button>`
              }
            </div>
          </div>
          <div class="completed-list" ${state.completedHistoryCollapsed ? 'style="display: none;"' : ""}>
            ${
              completedVisible.length
                ? completedVisible
                    .map((task) => {
                      const completedIndex = tablero.completadas.indexOf(task);
                      const key = completedTaskKey(task, completedIndex);

                      return `
                          <article class="completed-task">
                            <div>
                              <strong>${escapeHtml(task.title)}</strong>
                              <p class="small">${escapeHtml(task.owner || "Sin asignar")} · ${task.action === "eliminada" ? "Eliminada" : "Completada"} por ${escapeHtml(task.completedBy || "Usuario local")}</p>
                            </div>
                            <span class="completed-meta">Creación: ${task.createdAt ? fmtDateTime(task.createdAt) : "Sin fecha"}</span>
                            <span class="completed-meta">Finalización: ${fmtDateTime(task.completedAt)}</span>
                            <span class="completed-meta">Acción: ${task.action === "eliminada" ? "Borrado" : "Completado"} · Tiempo: ${formatTimer(task.totalSeconds || 0)}</span>
                            <button class="btn" type="button" data-restore-completed-task="${escapeHtml(key)}">Restaurar</button>
                          </article>
                        `;
                    })
                    .join("")
                : `<div class="empty">${completedEmptyMessage}</div>`
            }
          </div>
        </div>
        <div class="task-footer-status">
          <div class="task-overview">
            <div class="presence-grid">
              ${pendingCollaboratorCards().map(presenceCardHtml).join("")}
            </div>
            <div class="metrics">
              ${metric("Pendientes abiertos", visible.length, "Tareas visibles todavía activas")}
              ${metric("Vencidos", tablero.tareas.filter(pendingTaskIsOverdue).length, "Pendientes con fecha límite pasada")}
              ${metric("Completados", completedByOwner.filter((task) => task.action !== "eliminada").length, "Historial filtrado de tareas cerradas")}
              ${metric("Bloqueados", tablero.tareas.filter((task) => task[3] === "Bloqueado").length, "Requieren destrabe operativo")}
            </div>
          </div>
          <div class="live-activity" id="liveActivityNotice" ${liveActivityMessage ? "" : "hidden"}>${escapeHtml(liveActivityMessage)}</div>
          ${pendingSyncStatusHtml()}
          <div class="assignment-notices" id="assignmentNotifications" ${assignmentNoticeHtml ? "" : "hidden"}>${assignmentNoticeHtml}</div>
        </div>
      </div>
    `;
  }

  // La campana vive en la barra de todos los módulos y su pestaña «pendientes» la pinta
  // Pendientes. Mientras la campana llamaba a esas cuatro funciones por su nombre, cualquier
  // módulo que repintara los avisos —Clientes y Gasto lo hacen al cargar su pacing— entraba por
  // ahí en todo Pendientes: eran 716 declaraciones compartidas con cada uno, y cortando esta
  // sola atadura bajan a 59. La campana ya pedía la guía así (LRPendientesGuia, unas líneas más
  // abajo); esto es lo mismo para el resto.
  const avisosDePendientes = {
    html: () => "",
    restaurar: null,
    descargar: null,
    enlazarAsignaciones: null,
  };

  function registrarAvisosDePendientes(acciones) {
    Object.assign(avisosDePendientes, acciones);
  }

  function suiteNotificationsHtml() {
    const scope = GASTO_NOTIF_FAMILIAS.some((familia) => familia.id === state.notificationsScope)
      ? state.notificationsScope
      : "todas";
    const puedeVerGasto = currentSuiteUserCanAccessModule("gasto");
    const items = gastoNotificationItems(scope);
    const summary = gastoNotificationSummary(gastoNotificationItems("todas"));
    const modelo = puedeVerGasto ? gastoModeloVigente() : { informe: null, mes: "" };
    const vejez = gastoInformeVejez(modelo);
    const countTone = summary.late ? "late" : summary.warn ? "warn" : summary.total ? "" : "none";
    const headline = !puedeVerGasto
      ? "No tienes acceso a Alertas de Gasto"
      : !panelGasto.cargado && !panelGasto.error
        ? "Leyendo las alertas de gasto…"
        : panelGasto.error
          ? panelGasto.error
          : !modelo.informe
            ? "Todavía no hay informe cargado"
            : summary.total
              ? [
                  `${summary.total} ${summary.total === 1 ? "aviso" : "avisos"}`,
                  summary.late ? `${summary.late} para hoy` : "",
                  `${escapeHtml(gastoMesEtiqueta(modelo.mes))}`
                ]
                  .filter(Boolean)
                  .join(" · ")
              : `Todo en ritmo en ${gastoMesEtiqueta(modelo.mes)}`;
    const vacio = !puedeVerGasto
      ? "Pide acceso al módulo para ver estos avisos."
      : !panelGasto.cargado && !panelGasto.error
        ? "Leyendo las alertas de gasto…"
        : !modelo.informe
          ? "Sube el informe de Google Ads en Alertas de Gasto para que haya qué avisar."
          : scope === "pacing"
            ? "Ninguna marca se sale de lo asignado."
            : scope === "diario"
              ? "Ningún salto en el gasto diario ni tope suelto."
              : "Las marcas van en ritmo y el gasto diario no dio saltos.";
    const tab = ["pendientes", "funciones-ia"].includes(state.notificationsTab) ? state.notificationsTab : "gasto";
    return `
      <button
        class="notif-toggle ${state.notificationsOpen ? "open" : ""}"
        id="suiteNotificationsToggle"
        type="button"
        aria-expanded="${state.notificationsOpen ? "true" : "false"}"
        aria-controls="suiteNotificationsPanel"
        title="Alertas de gasto"
      >
        ${icons.bell}
        <span class="notif-toggle-text">Notificaciones</span>
        <span class="notif-count ${countTone}">${summary.total}</span>
      </button>
      <div class="notif-panel ${tab === "funciones-ia" ? "funciones-ia" : ""} ${state.completedHistoryFromBoard && state.notificationsTab === "pendientes" ? "from-board" : ""} ${!state.notificationsConfig && tab === "pendientes" ? "pendientes" : ""}" id="suiteNotificationsPanel" tabindex="-1" role="dialog" aria-label="Notificaciones" ${state.notificationsOpen ? "" : "hidden"}>
        ${
          state.notificationsConfig
            ? ""
            : `<div class="notif-tabs" role="tablist" aria-label="Secciones del panel">
          <button class="${tab === "gasto" ? "active" : ""}" type="button" role="tab" aria-selected="${tab === "gasto" ? "true" : "false"}" data-notifications-tab="gasto">Gasto (${summary.total})</button>
          <button class="${tab === "pendientes" ? "active" : ""}" type="button" role="tab" aria-selected="${tab === "pendientes" ? "true" : "false"}" data-notifications-tab="pendientes">Pendientes</button>
          <button class="${tab === "funciones-ia" ? "active" : ""}" type="button" role="tab" aria-selected="${tab === "funciones-ia" ? "true" : "false"}" data-notifications-tab="funciones-ia">Funciones IA</button>
          <button class="notif-close" type="button" data-close-notifications>Cerrar</button>
        </div>`
        }
        ${state.notificationsConfig ? notificationSettingsHtml() : tab === "funciones-ia" ? LRPendientesGuia.html(LRPendientesCatalogo) : tab === "pendientes" ? avisosDePendientes.html() : `
        <div class="notif-head">
          <div>
            <strong>Alertas de Gasto</strong>
            <p>${headline}</p>
          </div>
          <div class="notif-head-actions">
            <button class="notif-settings" type="button" title="Correos de las alertas diarias" aria-label="Configurar los correos de las alertas diarias" data-notifications-settings>${icons.settings}</button>
          </div>
        </div>
        <div class="notif-scope">
          ${GASTO_NOTIF_FAMILIAS.map(
            (familia) =>
              `<button class="${scope === familia.id ? "active" : ""}" type="button" data-notifications-scope="${familia.id}">${familia.label}${
                familia.id === "pacing" && summary.pacing
                  ? ` (${summary.pacing})`
                  : familia.id === "diario" && summary.diario
                    ? ` (${summary.diario})`
                    : ""
              }</button>`
          ).join("")}
        </div>
        ${
          vejez
            ? `<div class="notif-vejez ${vejez.tono}" role="status"><strong>${escapeHtml(vejez.titulo)}</strong><span>${escapeHtml(vejez.texto)}</span></div>`
            : ""
        }
        <div class="notif-list">
          ${items.length ? items.map(gastoNotificationItemHtml).join("") : `<div class="notif-empty">${escapeHtml(vacio)}</div>`}
        </div>
        <p class="notif-foot">El pacing sale del informe del mes; el gasto diario se compara con el mes anterior. Haz clic en un aviso para abrirlo en Alertas de Gasto.</p>`}
      </div>
    `;
  }

  function toggleSuiteNotifications(open) {
    state.completedHistoryFromBoard = false;
    state.notificationsOpen = typeof open === "boolean" ? open : !state.notificationsOpen;
    if (!state.notificationsOpen) state.notificationsConfig = false;
    updateSuiteNotificationsDom();
  }

  function openGastoFromNotification(marca) {
    state.notificationsOpen = false;
    if (!currentSuiteUserCanAccessModule("gasto")) {
      updateSuiteNotificationsDom();
      return;
    }
    if (state.active !== "gasto") {
      state.active = "gasto";
      saveActiveModule("gasto");
    }
    render();
    focusGastoMarca(marca);
  }

  function wireSuiteNotificationControls() {
    const guia = document.querySelector("#suiteNotifications .agente-guia");
    if (guia) LRPendientesGuia.conectar(guia);
    document.getElementById("suiteNotificationsToggle")?.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleSuiteNotifications();
    });
    document.querySelectorAll("[data-close-notifications]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        toggleSuiteNotifications(false);
      });
    });
    document.querySelectorAll("[data-notifications-scope]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const elegida = button.dataset.notificationsScope;
        state.notificationsScope = GASTO_NOTIF_FAMILIAS.some((familia) => familia.id === elegida)
          ? elegida
          : "todas";
        updateSuiteNotificationsDom();
      });
    });
    document.querySelectorAll("[data-notification-gasto]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        openGastoFromNotification(button.dataset.notificationGasto);
      });
    });
    document.querySelectorAll("[data-notifications-tab]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        state.notificationsTab = ["pendientes", "funciones-ia"].includes(button.dataset.notificationsTab) ? button.dataset.notificationsTab : "gasto";
        state.completedHistoryFromBoard = false;
        updateSuiteNotificationsDom();
      });
    });
    // El historial de pendientes: los mismos botones de antes, ahora dentro del panel.
    document.getElementById("toggleCompletedCollapsed")?.addEventListener("click", (event) => {
      event.stopPropagation();
      state.completedHistoryCollapsed = !state.completedHistoryCollapsed;
      localStorage.setItem(
        "lr-suite-standalone-completed-collapsed-v1",
        state.completedHistoryCollapsed ? "1" : "0"
      );
      updateSuiteNotificationsDom();
    });
    document.getElementById("downloadCompletedTasks")?.addEventListener("click", (event) => {
      event.stopPropagation();
      avisosDePendientes.descargar?.();
    });
    document.querySelectorAll("[data-completed-history-view]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        state.completedHistoryView = button.dataset.completedHistoryView;
        updateSuiteNotificationsDom();
      });
    });
    document.querySelectorAll("[data-restore-completed-task]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        void avisosDePendientes.restaurar?.(button, button.dataset.restoreCompletedTask);
      });
    });
    avisosDePendientes.enlazarAsignaciones?.();
    // Los botones de la ruedita repintan el panel: no dejan subir el clic, que si no lo cerraría
    // (el botón ya no estaría dentro de la zona).
    const onClick = (selector, handler) =>
      document.querySelectorAll(selector).forEach((button) => {
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          handler(button);
        });
      });
    onClick("[data-notifications-settings]", () => openNotificationSettings());
    onClick("[data-notifications-back]", () => {
      state.notificationsConfig = false;
      updateSuiteNotificationsDom();
    });
    onClick("[data-recipient-add]", () => {
      state.notificationRecipients.list.push({ nombre: "", email: "" });
      state.notificationRecipients.message = "";
      updateSuiteNotificationsDom();
      document.querySelector(`[data-recipient="${state.notificationRecipients.list.length - 1}"][data-recipient-field="nombre"]`)?.focus();
    });
    onClick("[data-recipient-remove]", (button) => {
      state.notificationRecipients.list.splice(Number(button.dataset.recipientRemove), 1);
      state.notificationRecipients.message = "";
      updateSuiteNotificationsDom();
    });
    onClick("[data-recipient-save]", () => saveNotificationRecipients());
    document.querySelectorAll("[data-recipient]").forEach((input) => {
      input.addEventListener("input", () => {
        const item = state.notificationRecipients?.list[Number(input.dataset.recipient)];
        if (item) item[input.dataset.recipientField] = input.value;
      });
    });
  }

  function wireSuiteNotifications() {
    wireSuiteNotificationControls();
    // La campana vive en la barra de todos los módulos, así que es ella la que pide el informe
    // de gasto: son unos pocos KB una vez por sesión, los mismos que luego reusa el módulo.
    if (currentSuiteUserCanAccessModule("gasto")) ensureGastoCargado();
    if (!panelSuite.notificationsOutsideReady) {
      panelSuite.notificationsOutsideReady = true;
      document.addEventListener("click", (event) => {
        if (!state.notificationsOpen) return;
        if (event.target instanceof Element && event.target.closest("#suiteNotifications")) return;
        toggleSuiteNotifications(false);
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && state.notificationsOpen) toggleSuiteNotifications(false);
      });
    }
  }

  const api = {configurar, suiteNotificationsHtml, wireSuiteNotifications, wireSuiteNotificationControls, registrarAvisosDePendientes, pendingNotificationsHtml, pendingNotificationsSummary, toggleSuiteNotifications, openGastoFromNotification, openNotificationSettings, saveNotificationRecipients, notificationSettingsHtml, notificationRecipientsCopy, showLiveActivity, updateLiveActivityNotice, avisosDePendientes};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRSuiteAvisos = api;
})(typeof window === 'undefined' ? globalThis : window);
