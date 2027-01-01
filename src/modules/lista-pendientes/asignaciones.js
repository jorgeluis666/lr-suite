(function (root) {
  'use strict';

  // Los avisos de asignación de tareas: cuando a alguien le cae una tarea, qué se le enseña, dónde
  // se guarda hasta que lo cierra y cómo viaja a las demás pestañas. Once piezas y 78 líneas en
  // la tanda 62, el grupo más barato de toda la campaña: once cables para once piezas.
  //
  // ── Por qué es tan barato, y por qué eso no es mérito suyo ─────────────────────────────────
  //
  // Porque llegó tarde. Sus once dependencias estaban repartidas entre SIETE módulos, y los siete
  // ya existían: LRFormato, LRIdentidad, LRPendientesFormato, LRPendientesLista, LRPendientesAgente,
  // LRPendientesSincronizacion y LRSuiteAvisos, que salió en la tanda anterior. Si este grupo se
  // hubiera sacado el primero, habría arrastrado consigo medio index.
  //
  // Por eso ninguno de los siete servía de destino: el que más resolvía, resolvía dos. Un grupo
  // cuyas dependencias están repartidas por igual no pertenece a ningún módulo: pide el suyo.
  //
  // ── Lo que hay que saber antes de copiarlo ─────────────────────────────────────────────────
  //
  // pendingSyncSourceId entra como VALOR, no como función, y eso aquí es seguro: es un const que
  // lista.js calcula una vez al cargar y no cambia nunca. Otros dos módulos ya lo reciben igual.
  // Si algún día pasara a ser un «let» que alguien reasigna, este módulo se quedaría comparando
  // contra el valor viejo y dejaría pasar como ajenos sus propios avisos, sin ningún error.

  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  let escapeHtml = (s) => String(s == null ? "" : s);
  let fmtDateTime = () => "";
  let isSameSuitePerson = () => false;
  let currentSuiteUserName = () => "";
  let showLiveActivity = () => {};
  let pendingSyncSourceId = "";
  let agenteAvisar = () => {};
  let textoAvisoAsignacion = () => "";
  let createAssignmentNotice = () => null;
  let publishAssignmentNotification = () => {};

  function configurar(deps = {}) {
    if (deps.escapeHtml !== undefined) escapeHtml = deps.escapeHtml;
    if (deps.fmtDateTime !== undefined) fmtDateTime = deps.fmtDateTime;
    if (deps.isSameSuitePerson !== undefined) isSameSuitePerson = deps.isSameSuitePerson;
    if (deps.currentSuiteUserName !== undefined) currentSuiteUserName = deps.currentSuiteUserName;
    if (deps.showLiveActivity !== undefined) showLiveActivity = deps.showLiveActivity;
    if (deps.pendingSyncSourceId !== undefined) pendingSyncSourceId = deps.pendingSyncSourceId;
    if (deps.agenteAvisar !== undefined) agenteAvisar = deps.agenteAvisar;
    if (deps.textoAvisoAsignacion !== undefined) textoAvisoAsignacion = deps.textoAvisoAsignacion;
    if (deps.createAssignmentNotice !== undefined) createAssignmentNotice = deps.createAssignmentNotice;
    if (deps.publishAssignmentNotification !== undefined) publishAssignmentNotification = deps.publishAssignmentNotification;
  }

  const ASSIGNMENT_NOTICE_STORAGE_KEY = "lr-suite-standalone-assignment-notices-v1";

  function applyAssignmentNotificationPayload(payload) {
    if (!payload || payload.sourceId === pendingSyncSourceId || !payload.notice?.id) return;
    receiveAssignmentNotification(payload.notice);
  }

  function readAssignmentNotifications() {
    const notices = readStoredJson(ASSIGNMENT_NOTICE_STORAGE_KEY, []);
    return Array.isArray(notices) ? notices : [];
  }

  function saveAssignmentNotifications(notices) {
    localStorage.setItem(
      ASSIGNMENT_NOTICE_STORAGE_KEY,
      JSON.stringify(notices.slice(0, 20))
    );
  }

  function visibleAssignmentNotifications() {
    return readAssignmentNotifications()
      .filter((notice) => !notice.dismissed)
      .slice(0, 3);
  }

  function assignmentNotificationsHtml() {
    return visibleAssignmentNotifications()
      .map(
        (notice) => `
          <article class="assignment-notice">
            <div>
              <strong>${escapeHtml(notice.taskTitle || "Nuevo pendiente asignado")}</strong>
              <p>${escapeHtml(notice.assignedBy || "Otro usuario")} te asignó esta tarea · ${notice.createdAt ? fmtDateTime(notice.createdAt) : "Ahora"}</p>
            </div>
            <button class="btn" type="button" data-dismiss-assignment-notice="${escapeHtml(notice.id)}">Entendido</button>
          </article>
        `
      )
      .join("");
  }

  function wireAssignmentNotificationButtons() {
    document.querySelectorAll("[data-dismiss-assignment-notice]").forEach((button) => {
      button.addEventListener("click", () => dismissAssignmentNotification(button.dataset.dismissAssignmentNotice));
    });
  }

  function updateAssignmentNotificationsOnly() {
    const container = document.getElementById("assignmentNotifications");
    if (!container) return false;
    const html = assignmentNotificationsHtml();
    container.hidden = !html;
    container.innerHTML = html;
    wireAssignmentNotificationButtons();
    return true;
  }

  function dismissAssignmentNotification(id) {
    const notices = readAssignmentNotifications().map((notice) =>
      notice.id === id ? { ...notice, dismissed: true } : notice
    );
    saveAssignmentNotifications(notices);
    updateAssignmentNotificationsOnly();
  }

  function receiveAssignmentNotification(notice) {
    if (!notice?.id || !isSameSuitePerson(notice.assignedTo, currentSuiteUserName())) return;
    const notices = readAssignmentNotifications();
    if (notices.some((entry) => entry.id === notice.id)) return;
    const nextNotice = {
      ...notice,
      dismissed: false,
      receivedAt: new Date().toISOString()
    };
    saveAssignmentNotifications([nextNotice, ...notices]);
    showLiveActivity(`${nextNotice.assignedBy || "Otro usuario"} te asignó: ${nextNotice.taskTitle}`);
    updateAssignmentNotificationsOnly();
    // El agente de Pendientes lo cuenta en el chat y, si es el que está a la vista, se abre
    // solo. El aviso de arriba se va al rato; esto queda en la conversación.
    agenteAvisar("tasks", nextNotice.id, textoAvisoAsignacion(nextNotice));
  }

  function notifyTaskAssignment(task, id, assignedTo) {
    if (!assignedTo || isSameSuitePerson(assignedTo, currentSuiteUserName())) return;
    const notice = createAssignmentNotice(task, id, assignedTo);
    publishAssignmentNotification(notice);
    showLiveActivity(`Asignaste "${notice.taskTitle}" a ${assignedTo}.`);
  }

  const api = {configurar, applyAssignmentNotificationPayload, assignmentNotificationsHtml, wireAssignmentNotificationButtons, notifyTaskAssignment};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesAsignaciones = api;
})(typeof window === 'undefined' ? globalThis : window);
