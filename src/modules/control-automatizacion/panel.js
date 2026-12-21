(function (root) {
  'use strict';

  // El panel de control de la automatización: qué componentes hay, cómo está cada uno de salud, en qué
  // etapa va, de dónde salen los datos, el historial de corridas, la cadencia y el descubrimiento.
  // 47 declaraciones y 694 líneas que el index.html ya no tiene que cargar: la mayor de todas.
  //
  // NADA se expulsó de esta familia, y es la primera vez que pasa. El marco de la pantalla existe
  // —lee state.active y panelClientes.vista, y por eso se queda en el index como todos los marcos—,
  // pero se llama rerenderAutomation, sin el prefijo, así que ni siquiera entró en la semilla.
  // Comprobado antes de sacar nada: ninguna de las 47 lo llama, ni toca state ni panelClientes.
  //
  // Las dieciséis que llegan por configurar() son casi todas constantes —AUTOMATION_HEALTH,
  // AUTOMATION_STAGES, AUTOMATION_SOURCES…—, que es la dependencia más barata que hay: no cambian
  // nunca, así que la foto que este módulo se queda de ellas vale para siempre.
  //
  // automationLoad y automationRerun son dos objetos que ya existían agrupados antes de esta tanda:
  // quien escribió la pantalla ordenó parte del estado por su cuenta. Viajan aquí y el index los
  // recupera. Que eso sea seguro depende de una cosa, y se ve en el propio index:
  //
  //     Object.assign(automationLoad, { started: false, checkedAt: 0, ... });
  //
  // Los MUTA, no los reasigna. La desestructuración copia la referencia, así que los dos lados ven el
  // mismo objeto. Un «automationLoad = {...}» lo rompería en silencio, y por eso la guarda lo ata.
  //
  // escapeHtml se usa en trece de estos cuerpos y no llega por configurar(): no hace falta. Un «const»
  // de nivel superior en un script clásico vive en el ámbito léxico global, que todos los archivos de
  // script comparten. Lo mismo hacen agentes-pantalla.js y acrm-whatsapp.js. Ver MODULARIDAD.md.

  // DEPENDENCIAS IMPLÍCITAS — 3 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 2 módulos:
  //   LRFormato  escapeHtml (51 veces), fmtNumber (5 veces)
  //   LRIconos   icons

  let panelAutomation = {};
  let suiteUserForEmail = () => {};
  let AUTOMATION_DEFAULT_COMPONENTS = [];
  let AUTOMATION_HEALTH = {};
  let AUTOMATION_MESSAGE_MS = 0;
  let AUTOMATION_THRESHOLDS = [];
  let AUTOMATION_STAGES = [];
  let modules = [];
  let metric = () => {};
  let AUTOMATION_SOURCES = [];
  let AUTOMATION_RUN_STATUS = {};
  let AUTOMATION_HISTORY = 0;
  let AUTOMATION_CADENCE = {};
  let AUTOMATION_FINANCIAL_TABS = {};
  let AUTOMATION_DISCOVERY = {};
  let ensureAutomationLoaded = () => {};

  function configurar(deps) {
    if (deps.panelAutomation !== undefined) panelAutomation = deps.panelAutomation;
    if (deps.suiteUserForEmail !== undefined) suiteUserForEmail = deps.suiteUserForEmail;
    if (deps.AUTOMATION_DEFAULT_COMPONENTS !== undefined) AUTOMATION_DEFAULT_COMPONENTS = deps.AUTOMATION_DEFAULT_COMPONENTS;
    if (deps.AUTOMATION_HEALTH !== undefined) AUTOMATION_HEALTH = deps.AUTOMATION_HEALTH;
    if (deps.AUTOMATION_MESSAGE_MS !== undefined) AUTOMATION_MESSAGE_MS = deps.AUTOMATION_MESSAGE_MS;
    if (deps.AUTOMATION_THRESHOLDS !== undefined) AUTOMATION_THRESHOLDS = deps.AUTOMATION_THRESHOLDS;
    if (deps.AUTOMATION_STAGES !== undefined) AUTOMATION_STAGES = deps.AUTOMATION_STAGES;
    if (deps.modules !== undefined) modules = deps.modules;
    if (deps.metric !== undefined) metric = deps.metric;
    if (deps.AUTOMATION_SOURCES !== undefined) AUTOMATION_SOURCES = deps.AUTOMATION_SOURCES;
    if (deps.AUTOMATION_RUN_STATUS !== undefined) AUTOMATION_RUN_STATUS = deps.AUTOMATION_RUN_STATUS;
    if (deps.AUTOMATION_HISTORY !== undefined) AUTOMATION_HISTORY = deps.AUTOMATION_HISTORY;
    if (deps.AUTOMATION_CADENCE !== undefined) AUTOMATION_CADENCE = deps.AUTOMATION_CADENCE;
    if (deps.AUTOMATION_FINANCIAL_TABS !== undefined) AUTOMATION_FINANCIAL_TABS = deps.AUTOMATION_FINANCIAL_TABS;
    if (deps.AUTOMATION_DISCOVERY !== undefined) AUTOMATION_DISCOVERY = deps.AUTOMATION_DISCOVERY;
    if (deps.ensureAutomationLoaded !== undefined) ensureAutomationLoaded = deps.ensureAutomationLoaded;
  }

  const automationLimaDateTime = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });

  const automationLimaTime = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    hour: "2-digit",
    minute: "2-digit"
  });

  const automationLoad = { started: false, loading: false, checkedAt: 0, error: "", missing: false, outdated: false };

  const automationRerun = { busy: {}, message: "", messageAt: 0, error: "" };

  // Reloj de Supabase: la hora que devolvió el RPC más lo transcurrido desde entonces. Sin RPC, el del equipo.
  function automationNow() {
    const serverNow = Date.parse(panelAutomation.status?.serverNow || "");
    return Number.isFinite(serverNow) ? serverNow + (Date.now() - panelAutomation.statusAt) : Date.now();
  }

  function automationTime(value) {
    const time = typeof value === "number" ? value : Date.parse(value || "");
    return Number.isFinite(time) && time > 0 ? time : null;
  }

  function automationHoursSince(time) {
    return time ? Math.max(0, (automationNow() - time) / 3600000) : null;
  }

  function automationDateText(time) {
    return time ? automationLimaDateTime.format(new Date(time)) : "—";
  }

  function automationClockText(time) {
    return time ? automationLimaTime.format(new Date(time)) : "";
  }

  function automationAgeText(hours) {
    if (hours === null || hours === undefined || !Number.isFinite(hours)) return "";
    if (hours < 1) return `hace ${Math.max(1, Math.round(hours * 60))} min`;
    const total = Math.round(hours);
    if (total < 48) return `hace ${total} h`;
    const days = Math.floor(total / 24);
    return total % 24 ? `hace ${days} d ${total % 24} h` : `hace ${days} d`;
  }

  function automationDurationText(ms) {
    if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return "—";
    const seconds = Math.round(ms / 1000);
    return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
  }

  function automationWho(value) {
    if (!value) return "";
    return suiteUserForEmail(value)?.name || value;
  }

  function automationTriggerText(trigger, requestedBy) {
    if (trigger === "manual") return requestedBy ? `manual · ${automationWho(requestedBy)}` : "manual";
    if (trigger === "instalacion") return "primera carga";
    if (trigger === "automatica") return "automática";
    return trigger || "";
  }

  // Verde hasta la mitad del umbral, ámbar hasta el umbral y rojo después. Lo semanal suma 7 días y lo
  // mensual 31.
  function automationFreshness(ageHours, cadence, threshold) {
    if (ageHours === null || ageHours === undefined || !Number.isFinite(ageHours)) return "sin-datos";
    const base = cadence === "semanal" ? 168 : cadence === "mensual" ? 744 : 0;
    if (ageHours <= base + threshold / 2) return "verde";
    if (ageHours <= base + threshold) return "ambar";
    return "rojo";
  }

  function automationIsMissingRpc(error) {
    return String(error?.code || "") === "PGRST202" || /could not find the function/i.test(String(error?.message || ""));
  }

  function automationStatusError(error) {
    if (automationIsMissingRpc(error)) {
      return "Falta instalar el control en Supabase: ejecuta src/modules/control-automatizacion/BBDD/control-automatizacion.sql en el SQL Editor. Mientras tanto el proceso se muestra sin su estado real.";
    }
    if (String(error?.code || "") === "42501") return "Tu usuario no tiene permiso para ver el estado de la automatización.";
    return `No se pudo leer el estado desde Supabase: ${error?.message || "error desconocido"}`;
  }

  function automationQueuedRunIds() {
    return (panelAutomation.status?.components || []).flatMap((component) =>
      (component.runs || []).filter((run) => run.status === "en_cola" && !run.overdue).map((run) => run.id)
    );
  }

  function automationRerunError(error) {
    if (automationIsMissingRpc(error)) return "Falta instalar el control en Supabase (control-automatizacion.sql).";
    if (String(error?.code || "") === "42501") return "Tu usuario no tiene permiso para ejecutar sincronizaciones.";
    return `No se pudo poner en cola: ${error?.message || "error desconocido"}`;
  }

  function automationCronRun(run, cronJob) {
    const status = run.status === "succeeded" ? "ok" : run.status === "failed" ? "error" : "en_curso";
    return {
      id: "",
      cronJob,
      origin: "automatica",
      who: "",
      status,
      startedAt: automationTime(run.startedAt),
      finishedAt: automationTime(run.finishedAt),
      durationMs: Number.isFinite(run.durationMs) ? run.durationMs : null,
      message: status === "error" ? String(run.message || "").replace(/^ERROR:\s*/i, "") : "",
      detail: null
    };
  }

  function automationLoggedRun(run) {
    const scheduledFor = automationTime(run.scheduledFor);
    const detail = run.detail && typeof run.detail === "object" ? run.detail : null;
    const warnings = Array.isArray(detail?.errors) ? detail.errors : [];
    let status = run.status;
    if (status === "en_cola") {
      status = run.overdue ? "vencida" : scheduledFor && automationNow() >= scheduledFor ? "en_curso" : "en_cola";
    } else if (status === "ok" && warnings.length) {
      status = "avisos";
    }
    const loaded = Array.isArray(detail?.files)
      ? `${fmtNumber(Number(detail.total) || 0)} archivos leídos`
      : detail?.rows
        ? `${fmtNumber(Number(detail.total) || 0)} filas cargadas`
        : "";
    const message =
      status === "error"
        ? run.error || ""
        : status === "vencida"
          ? "pg_cron no la ejecutó. Revisa los jobs «lr-suite-automation-run-…» en Supabase."
          : status === "en_cola"
            ? `Empieza a las ${automationClockText(scheduledFor)}`
            : status === "en_curso"
              ? "Ejecutándose…"
              : status === "avisos"
                ? warnings.slice(0, 2).join(" · ")
                : loaded;
    return {
      id: run.id,
      cronJob: "",
      origin: run.trigger === "manual" ? "manual" : "automatica",
      who: run.requestedBy || "",
      status,
      startedAt: automationTime(run.startedAt) || scheduledFor || automationTime(run.requestedAt),
      finishedAt: automationTime(run.finishedAt),
      durationMs: Number.isFinite(run.durationMs) ? run.durationMs : null,
      message,
      detail
    };
  }

  function automationComponents() {
    return Array.isArray(panelAutomation.status?.components)
      ? panelAutomation.status.components
      : AUTOMATION_DEFAULT_COMPONENTS.map((component) => ({ ...component, fallback: true }));
  }

  function automationView(component) {
    const cron = component.cronJob ? panelAutomation.status?.cron?.[component.cronJob] || null : null;
    const runs = [
      ...(Array.isArray(cron?.runs) ? cron.runs : []).map((run) => automationCronRun(run, component.cronJob)),
      ...(Array.isArray(component.runs) ? component.runs : []).map(automationLoggedRun)
    ].sort((left, right) => (right.startedAt || 0) - (left.startedAt || 0));
    const data = component.data && typeof component.data === "object" ? component.data : null;
    const files = Array.isArray(data?.files) ? data.files : [];
    const dataWarnings = [
      ...(Array.isArray(data?.errors) ? data.errors : []),
      ...files
        .filter((file) => file.status && file.status !== "ok")
        .map((file) => `${file.name}: ${file.status === "anterior" ? "no se pudo leer, se conserva la copia anterior" : "no se pudo leer"}`)
    ];
    const warnings = [];
    if (component.status === "activo" && component.cronJob && panelAutomation.status) {
      if (cron?.error) warnings.push(`No se pudo leer pg_cron: ${cron.error}`);
      else if (!cron || cron.missing) warnings.push(`No existe el job «${component.cronJob}» en pg_cron: no se ejecuta solo.`);
      else if (cron.active === false) warnings.push(`El job «${component.cronJob}» está desactivado en pg_cron.`);
    }
    const lastRun = runs[0] || null;
    let lastStatus = lastRun ? lastRun.status : "";
    if (lastStatus === "ok" && dataWarnings.length) lastStatus = "avisos";
    const lastOk = runs.find((run) => run.status === "ok" || run.status === "avisos") || null;
    const ageHours = Number.isFinite(component.ageHours)
      ? component.ageHours + (Date.now() - panelAutomation.statusAt) / 3600000
      : lastOk
        ? automationHoursSince(lastOk.finishedAt || lastOk.startedAt)
        : null;
    let health;
    if (component.status === "pendiente") health = "pendiente";
    else if (component.status === "pausado") health = "pausado";
    else if (component.fallback) health = automationLoad.loading || !automationLoad.started ? "cargando" : "sin-datos";
    else if (warnings.length || lastStatus === "error" || lastStatus === "vencida") health = "error";
    else {
      health = automationFreshness(ageHours, component.cadence, panelAutomation.prefs.threshold);
      if (health === "verde" && dataWarnings.length) health = "ambar";
    }
    return { ...component, cron, runs, lastRun, lastStatus, lastOk, data, dataWarnings, warnings, ageHours, health };
  }

  function automationHealthText(view) {
    const [label] = AUTOMATION_HEALTH[view.health] || AUTOMATION_HEALTH["sin-datos"];
    if (view.health === "pendiente" || view.health === "pausado" || view.health === "cargando") return label;
    if (view.fallback) return automationLoad.missing || automationLoad.outdated ? "Falta instalar el SQL" : label;
    if (view.health === "error") {
      if (view.warnings.length) return "Error · revisar pg_cron";
      return view.lastStatus === "vencida" ? "Error · no se ejecutó" : "Error · falló la última corrida";
    }
    const age = automationAgeText(view.ageHours);
    return age ? `${label} · ${age}` : label;
  }

  // La pieza más grave manda; si todas están pendientes (o pausadas), la etapa también.
  function automationStageHealth(views) {
    const measured = views.filter((view) => view.health !== "pendiente" && view.health !== "pausado");
    if (!measured.length) return views.some((view) => view.health === "pausado") ? "pausado" : "pendiente";
    return measured.reduce(
      (worst, view) => (AUTOMATION_HEALTH[view.health][2] > AUTOMATION_HEALTH[worst][2] ? view.health : worst),
      measured[0].health
    );
  }

  function automationStageText(views) {
    const health = automationStageHealth(views);
    const pending = views.filter((view) => view.health === "pendiente").length;
    const [label] = AUTOMATION_HEALTH[health];
    return health !== "pendiente" && pending ? `${label} · ${pending} ${pending === 1 ? "pendiente" : "pendientes"}` : label;
  }

  function automationDefaultSelection(views) {
    const active = views.filter((view) => view.health !== "pendiente" && view.health !== "pausado");
    const worst = [...active].sort((left, right) => AUTOMATION_HEALTH[right.health][2] - AUTOMATION_HEALTH[left.health][2])[0];
    if (worst && AUTOMATION_HEALTH[worst.health][2] >= AUTOMATION_HEALTH.ambar[2]) return worst.id;
    return views.find((view) => view.stage === "carga" && view.health !== "pendiente")?.id || views[0]?.id || "";
  }

  function automationToolbar() {
    const busy = automationLoad.loading;
    const checkedAt = automationTime(panelAutomation.status?.serverNow) || automationLoad.checkedAt;
    const text = busy
      ? "Revisando el proceso…"
      : automationRerun.message && Date.now() - automationRerun.messageAt < AUTOMATION_MESSAGE_MS
        ? automationRerun.message
        : checkedAt
          ? `Revisado a las ${automationClockText(checkedAt)} · hora de Lima`
          : "";
    const threshold = String(panelAutomation.prefs.threshold);
    return `
      <div class="automation-toolbar">
        <button class="btn primary" type="button" data-automation-refresh ${busy ? "disabled" : ""}>
          <span class="financial-sync-icon ${busy ? "spinning" : ""}">${icons.refresh}</span>
          ${busy ? "Actualizando…" : "Actualizar"}
        </button>
        <label class="small automation-threshold">Umbral de frescura
          <select data-automation-pref="threshold" aria-label="Umbral de frescura">${AUTOMATION_THRESHOLDS.map(
            (hours) =>
              `<option value="${hours}" ${String(hours) === threshold ? "selected" : ""}>${hours === 168 ? "7 días" : `${hours} h`}${hours === 48 ? " (predeterminado)" : ""}</option>`
          ).join("")}</select>
        </label>
        <p class="small automation-toolbar-status" role="status" aria-live="polite">${escapeHtml(text)}</p>
      </div>
    `;
  }

  function automationNotices(views) {
    const notices = [];
    if (automationRerun.error) {
      notices.push(`<div class="financial-notice error" role="alert">${escapeHtml(automationRerun.error)}</div>`);
    }
    if (automationLoad.error) {
      const soft = automationLoad.missing || automationLoad.outdated;
      notices.push(`<div class="financial-notice ${soft ? "" : "error"}">${escapeHtml(automationLoad.error)}</div>`);
    }
    // Un job de pg_cron que usan varias piezas da un solo aviso, con las piezas afectadas.
    const warnings = new Map();
    views.forEach((view) => {
      view.warnings.forEach((warning) => warnings.set(warning, [...(warnings.get(warning) || []), view.name]));
    });
    warnings.forEach((names, warning) => {
      notices.push(`<div class="financial-notice error">${escapeHtml(`${warning} Afecta a: ${names.join(", ")}.`)}</div>`);
    });
    return notices.join("");
  }

  // Corridas sin repetir: un job de pg_cron que usan varias piezas cuenta una vez (con el nombre de su carga).
  function automationExecutions(views) {
    const order = { carga: 0, descarga: 1, drive: 2, modulo: 3, asistente: 4 };
    const seen = new Set();
    const items = [];
    [...views]
      .sort((left, right) => (order[left.stage] ?? 9) - (order[right.stage] ?? 9))
      .forEach((view) => {
        view.runs.forEach((run) => {
          const key = run.cronJob ? `cron|${run.cronJob}|${run.startedAt}` : `run|${run.id}`;
          if (seen.has(key)) return;
          seen.add(key);
          items.push({ view, run });
        });
      });
    return items.sort((left, right) => (right.run.startedAt || 0) - (left.run.startedAt || 0));
  }

  function automationMetrics(views) {
    const loading = !panelAutomation.status && (automationLoad.loading || !automationLoad.started);
    const stages = AUTOMATION_STAGES.map((stage) => ({
      stage,
      health: automationStageHealth(views.filter((view) => view.stage === stage.id))
    }));
    const upToDate = stages.filter((item) => item.health === "verde").length;
    const problems = stages.filter((item) => ["error", "rojo", "ambar"].includes(item.health)).map((item) => item.stage.title);
    const pendingStages = stages.filter((item) => item.health === "pendiente").map((item) => item.stage.title);
    const active = views.filter((view) => view.status === "activo").length;
    const pending = views.filter((view) => view.status === "pendiente").length;
    const weekAgo = automationNow() - 7 * 86400000;
    const errors = automationExecutions(views).filter(
      ({ run }) => (run.status === "error" || run.status === "vencida") && (run.startedAt || 0) >= weekAgo
    );
    const modules = views.filter((view) => view.stage === "modulo" && view.status === "activo" && view.ageHours !== null);
    const oldest = [...modules].sort((left, right) => right.ageHours - left.ageHours)[0];
    const ready = Boolean(panelAutomation.status);
    return `
      <div class="metrics">
        ${metric(
          "Etapas al día",
          loading ? "…" : ready ? `${upToDate} de ${stages.length}` : "—",
          escapeHtml(
            problems.length
              ? `Con problemas: ${problems.join(", ")}`
              : pendingStages.length
                ? `Pendiente: ${pendingStages.join(", ")}`
                : ready
                  ? "Todo el proceso funciona"
                  : "Sin estado real todavía"
          )
        )}
        ${metric("Piezas activas", `${active} de ${views.length}`, escapeHtml(`${pending} ${pending === 1 ? "pendiente" : "pendientes"} de implementar`))}
        ${metric(
          "Errores en 7 días",
          loading ? "…" : ready ? fmtNumber(errors.length) : "—",
          escapeHtml(errors.length ? `Último: ${errors[0].view.name}, ${automationDateText(errors[0].run.startedAt)}` : ready ? "Ninguna corrida falló" : "Sin estado real todavía")
        )}
        ${metric(
          "Dato más antiguo del dashboard",
          loading ? "…" : oldest ? automationAgeText(oldest.ageHours) : "—",
          escapeHtml(modules.length ? modules.map((view) => `${view.name} ${automationAgeText(view.ageHours)}`).join(" · ") : "Sin módulos con datos todavía")
        )}
      </div>
    `;
  }

  function automationNodeHtml(view, selectedId, label = view.name, sub = view.brand || "", text = automationHealthText(view)) {
    const selected = view.id === selectedId;
    return `
      <button class="automation-node ${selected ? "selected" : ""} ${view.health === "pendiente" ? "pending" : ""}" type="button" data-automation-select="${escapeHtml(view.id)}" aria-pressed="${selected ? "true" : "false"}">
        <span class="automation-node-name">${escapeHtml(label)}</span>
        ${sub ? `<span class="automation-sub">${escapeHtml(sub)}</span>` : ""}
        <span class="automation-light ${view.health}">${escapeHtml(text)}</span>
      </button>
    `;
  }

  // Sin número de paso (el asistente, que va aparte) no lleva la bolita ni se anuncia como un paso.
  function automationStageHtml(step, title, desc, health, statusText, body) {
    return `
      <section class="automation-stage" aria-label="${escapeHtml(step ? `Paso ${step}: ${title}` : title)}">
        <div class="automation-stage-head">
          ${step ? `<span class="automation-step">${step}</span>` : ""}
          <div>
            <strong>${escapeHtml(title)}</strong>
            <span class="automation-sub">${escapeHtml(desc)}</span>
          </div>
        </div>
        <span class="automation-light ${health}">${escapeHtml(statusText)}</span>
        <div class="automation-nodes">${body}</div>
      </section>
    `;
  }

  // El proceso del gráfico: fuentes → descarga automática → carpetas de Drive → carga (automática y botón
  // manual) → dashboard.
  function automationFlow(views, selectedId) {
    const arrow = '<span class="automation-arrow" aria-hidden="true"></span>';
    const sources = AUTOMATION_SOURCES.map((source) => {
      const downloads = views.filter((view) => view.stage === "descarga" && view.source === source.id);
      const health = automationStageHealth(downloads);
      const target = downloads[0] || { id: "", health };
      const text = health === "pendiente" ? "Sin descarga automática" : automationHealthText({ ...target, health });
      return { source, view: { ...target, health }, text };
    });
    const sourcesHealth = automationStageHealth(sources.map((item) => item.view));
    const sourceNodes = sources.map((item) => automationNodeHtml(item.view, selectedId, item.source.label, "", item.text)).join("");
    const stageHtml = (stage) => {
      const stageViews = views.filter((view) => view.stage === stage.id);
      let body = stageViews.map((view) => automationNodeHtml(view, selectedId)).join("");
      if (!stageViews.length) body = '<p class="small muted">Sin piezas registradas.</p>';
      if (stage.id === "carga") body += automationManualBox(views);
      return automationStageHtml(stage.step, stage.title, stage.desc, automationStageHealth(stageViews), automationStageText(stageViews), body);
    };
    const stagesHtml = AUTOMATION_STAGES.filter((stage) => !stage.aparte).map(stageHtml);
    const asideHtml = AUTOMATION_STAGES.filter((stage) => stage.aparte).map(stageHtml).join("");
    return `
      <div class="panel">
        <div class="panel-head automation-panel-head">
          <strong>Proceso de automatización</strong>
          <p class="small">Cómo llegan los datos de las plataformas al dashboard, para todas las marcas. Elige una pieza para ver su detalle.</p>
        </div>
        <div class="automation-flow">
          ${automationStageHtml(
            1,
            "Fuentes",
            "Plataformas de anuncios.",
            sourcesHealth,
            sourcesHealth === "pendiente" ? "Sin conexión automática" : AUTOMATION_HEALTH[sourcesHealth][0],
            sourceNodes
          )}
          ${stagesHtml.map((html) => `${arrow}${html}`).join("")}
        </div>
        ${asideHtml ? `<div class="automation-flow aparte">${asideHtml}</div>` : ""}
      </div>
    `;
  }

  function automationManualBox(views) {
    const runnable = views.filter((view) => view.canRun);
    const last = automationManualLoads(views)[0];
    return `
      <div class="automation-manual-box">
        <strong>Botón de carga manual</strong>
        <span class="automation-sub">${escapeHtml(
          runnable.length
            ? `«Ejecutar ahora» en ${runnable.length} ${runnable.length === 1 ? "carga" : "cargas"}`
            : panelAutomation.status
              ? "Ninguna carga lo tiene todavía"
              : "Disponible al instalar el SQL"
        )}</span>
        <span class="automation-sub">${escapeHtml(
          last ? `Última: ${automationDateText(last.run.startedAt)}${last.run.who ? ` · ${automationWho(last.run.who)}` : ""}` : "Sin cargas manuales registradas"
        )}</span>
        <button class="automation-link" type="button" data-automation-scroll="automation-manual">Ver cargas manuales</button>
      </div>
    `;
  }

  function automationOriginText(run) {
    if (!run) return "";
    if (run.origin === "manual") return run.who ? `Manual · ${automationWho(run.who)}` : "Manual";
    return "Automática";
  }

  function automationRunWhen(run) {
    return run.status === "en_cola" ? `Programada ${automationClockText(run.startedAt)}` : automationDateText(run.startedAt);
  }

  function automationRunBadge(run) {
    const [label, tone] = AUTOMATION_RUN_STATUS[run.status] || ["—", ""];
    return `<span class="badge ${tone}">${escapeHtml(label)}</span>`;
  }

  function automationRunsTable(view) {
    if (!view.runs.length) {
      return `<p class="small muted">${view.fallback ? "Se verán al instalar el SQL." : "Todavía no hay corridas registradas."}</p>`;
    }
    const body = view.runs
      .slice(0, AUTOMATION_HISTORY)
      .map(
        (run) => `
          <tr>
            <td>${escapeHtml(automationRunWhen(run))}</td>
            <td>${escapeHtml(automationOriginText(run))}</td>
            <td>${automationRunBadge(run)}</td>
            <td class="right">${escapeHtml(automationDurationText(run.durationMs))}</td>
            <td class="automation-message">${escapeHtml(run.message || "—")}</td>
          </tr>
        `
      )
      .join("");
    return `
      <div class="automation-runs-wrap">
        <table class="automation-runs">
          <thead>
            <tr><th>Inicio (Lima)</th><th>Origen</th><th>Estado</th><th class="right">Duración</th><th>Detalle</th></tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  }

  // Lista de HTML ya escapado.
  function automationFacts(view) {
    const items = [];
    if (view.brand) items.push(escapeHtml(`Marca: ${view.brand}`));
    const source = AUTOMATION_SOURCES.find((item) => item.id === view.source);
    if (source) items.push(escapeHtml(`Fuente: ${source.label}`));
    items.push(escapeHtml(`Frecuencia esperada: ${AUTOMATION_CADENCE[view.cadence] || view.cadence || "diaria"}`));
    if (view.cronJob) {
      items.push(
        escapeHtml(
          view.cron?.schedule
            ? `pg_cron «${view.cronJob}»: ${view.cron.schedule} (hora UTC)${view.cron.active === false ? " · desactivado" : ""}`
            : `pg_cron «${view.cronJob}»`
        )
      );
    }
    const data = view.data;
    const dataAt = automationTime(data?.at);
    if (dataAt) {
      const origin = automationTriggerText(data.trigger, data.requestedBy);
      items.push(escapeHtml(`Último dato: ${automationDateText(dataAt)} (${automationAgeText(view.ageHours)})${origin ? ` · ${origin}` : ""}`));
    } else if (view.lastOk) {
      items.push(escapeHtml(`Última corrida correcta: ${automationDateText(view.lastOk.finishedAt || view.lastOk.startedAt)}`));
    } else if (!view.fallback) {
      items.push(escapeHtml("Todavía no hay datos guardados."));
    }
    const rows = Object.entries(data?.rows || {});
    if (rows.length) items.push(escapeHtml(`Filas con datos: ${rows.map(([key, count]) => `${AUTOMATION_FINANCIAL_TABS[key] || key} ${fmtNumber(count)}`).join(" · ")}`));
    const files = Array.isArray(data?.files) ? data.files : [];
    if (files.length) {
      const ok = files.filter((file) => file.status === "ok").length;
      items.push(escapeHtml(`Archivos en la carpeta: ${files.length}${ok === files.length ? ", todos leídos bien" : ` (${ok} leídos bien)`}`));
    }
    const lastChange = automationTime(data?.lastChange);
    if (lastChange && view.data?.at !== data.lastChange) items.push(escapeHtml(`Último cambio en los archivos: ${automationDateText(lastChange)}`));
    if (AUTOMATION_DISCOVERY[data?.discovery]) items.push(escapeHtml(`Listado de la carpeta: ${AUTOMATION_DISCOVERY[data.discovery]}`));
    return items;
  }

  function automationErrorList(view) {
    const errors = view.runs
      .filter((run) => run.status === "error" || run.status === "vencida")
      .slice(0, 5)
      .map((run) => `${automationDateText(run.startedAt)} · ${automationOriginText(run)}: ${run.message || "sin detalle"}`);
    const items = [...view.warnings, ...view.dataWarnings.map((warning) => `Última corrida: ${warning}`), ...errors];
    if (!items.length) {
      const count = Math.min(view.runs.length, AUTOMATION_HISTORY);
      return `<p class="small muted">${count ? `Sin errores en las últimas ${count} corridas.` : "Sin corridas registradas todavía."}</p>`;
    }
    return `<ul class="automation-list">${items.map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ul>`;
  }

  function automationDetailPanel(view) {
    if (!view) return "";
    const stage = AUTOMATION_STAGES.find((item) => item.id === view.stage);
    const [label, tone] = AUTOMATION_HEALTH[view.health] || AUTOMATION_HEALTH["sin-datos"];
    const busy = Boolean(automationRerun.busy[view.id]);
    const queued = view.runs.some((run) => run.origin === "manual" && (run.status === "en_cola" || run.status === "en_curso"));
    const runButton = view.canRun
      ? `<button class="btn" type="button" data-automation-rerun="${escapeHtml(view.id)}" ${busy || queued ? "disabled" : ""} title="La corrida empieza en el minuto siguiente.">${icons.refresh} ${busy ? "Enviando…" : queued ? "En cola…" : "Ejecutar ahora"}</button>`
      : "";
    const pending = view.status === "pendiente";
    return `
      <div class="panel" id="automation-detail">
        <div class="automation-detail-head">
          <div>
            <span class="automation-sub">${escapeHtml(stage ? (stage.step ? `Paso ${stage.step} · ${stage.title}` : stage.title) : "")}</span>
            <strong>${escapeHtml(view.name)}</strong>
            ${view.description ? `<p class="small">${escapeHtml(view.description)}</p>` : ""}
            ${
              pending
                ? '<p class="small">Todavía no existe. Cuando se implemente para cualquier marca, se registra en Supabase y su estado aparece aquí solo.</p>'
                : ""
            }
          </div>
          <div class="automation-actions"><span class="badge ${tone}">${escapeHtml(label)}</span>${runButton}</div>
        </div>
        ${
          pending
            ? ""
            : `<div class="automation-detail">
                <div>
                  <p class="automation-detail-title">Últimas corridas</p>
                  ${automationRunsTable(view)}
                </div>
                <div>
                  <p class="automation-detail-title">Ficha</p>
                  <ul class="automation-list">${automationFacts(view)
                    .map((item) => `<li>${item}</li>`)
                    .join("")}</ul>
                  <p class="automation-detail-title">Errores recientes</p>
                  ${automationErrorList(view)}
                </div>
              </div>`
        }
      </div>
    `;
  }

  function automationExecutionsPanel(views) {
    const all = automationExecutions(views);
    const onlyErrors = panelAutomation.prefs.runs === "errors";
    const items = (onlyErrors ? all.filter(({ run }) => run.status === "error" || run.status === "vencida") : all).slice(0, 20);
    const stageTitle = (view) => AUTOMATION_STAGES.find((stage) => stage.id === view.stage)?.title || "";
    const body = items
      .map(
        ({ view, run }) => `
          <tr>
            <td>${escapeHtml(automationRunWhen(run))}</td>
            <td><strong>${escapeHtml(view.name)}</strong><span class="automation-sub">${escapeHtml(stageTitle(view))}</span></td>
            <td>${escapeHtml(automationOriginText(run))}</td>
            <td>${automationRunBadge(run)}</td>
            <td class="right">${escapeHtml(automationDurationText(run.durationMs))}</td>
            <td class="automation-message">${escapeHtml(run.message || "—")}</td>
          </tr>
        `
      )
      .join("");
    return `
      <div class="panel">
        <div class="panel-head automation-panel-head automation-panel-head-row">
          <div>
            <strong>Ejecuciones</strong>
            <p class="small">Todas las corridas del proceso, automáticas y manuales, de la más reciente a la más antigua.</p>
          </div>
          <label class="small automation-threshold">Mostrar
            <select data-automation-pref="runs" aria-label="Ejecuciones a mostrar">
              <option value="all" ${onlyErrors ? "" : "selected"}>Todas</option>
              <option value="errors" ${onlyErrors ? "selected" : ""}>Solo errores</option>
            </select>
          </label>
        </div>
        ${
          body
            ? `<div class="table-wrap">
                <table class="automation-table">
                  <thead>
                    <tr><th>Inicio (Lima)</th><th>Pieza</th><th>Origen</th><th>Estado</th><th class="right">Duración</th><th>Detalle</th></tr>
                  </thead>
                  <tbody>${body}</tbody>
                </table>
              </div>`
            : `<p class="empty">${
                panelAutomation.status ? (onlyErrors ? "Sin errores en las corridas recientes." : "Todavía no hay corridas registradas.") : "Se verán al instalar el SQL."
              }</p>`
        }
      </div>
    `;
  }

  // Corridas pedidas a mano. Las cargas también se piden con el botón «Actualizar» de su propio módulo:
  // esa corrida no pasa por la cola, pero su fila guarda quién la pidió.
  function automationManualLoads(views) {
    const items = [];
    const seen = new Set();
    views.forEach((view) => {
      view.runs
        .filter((run) => run.origin === "manual" && run.id)
        .forEach((run) => {
          if (seen.has(run.id)) return;
          seen.add(run.id);
          items.push({ view, run });
        });
      if (view.stage !== "carga") return;
      const at = automationTime(view.data?.at);
      const logged = view.runs.some((run) => run.origin === "manual" && at && Math.abs((run.finishedAt || run.startedAt || 0) - at) < 3 * 60000);
      if (view.data?.trigger === "manual" && at && !logged) {
        items.push({
          view,
          run: { id: "", origin: "manual", who: view.data.requestedBy || "", status: "ok", startedAt: at, message: "Botón «Actualizar» del módulo", detail: null }
        });
      }
    });
    return items.sort((left, right) => (right.run.startedAt || 0) - (left.run.startedAt || 0)).slice(0, 15);
  }

  function automationLoadedText(view, run) {
    if (run.status !== "ok" && run.status !== "avisos") return run.message || "—";
    const detail = run.detail || {};
    const rows = detail.rows || (!run.id ? view.data?.rows : null);
    if (rows && typeof rows === "object") {
      const tabs = Object.keys(rows).map((key) => AUTOMATION_FINANCIAL_TABS[key] || key);
      const total = Number.isFinite(Number(detail.total)) && detail.rows ? ` (${fmtNumber(Number(detail.total))} filas)` : "";
      return `Pestañas: ${tabs.join(", ")}${total}${run.message && !run.id ? ` · ${run.message}` : ""}`;
    }
    const names = (Array.isArray(detail.files) ? detail.files : []).map((file) => file.name).filter(Boolean);
    if (names.length) return `${names.length} archivos: ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` y ${names.length - 2} más` : ""}`;
    return run.message || "—";
  }

  function automationManualPanel(views) {
    const body = automationManualLoads(views)
      .map(
        ({ view, run }) => `
          <tr>
            <td>${escapeHtml(automationRunWhen(run))}</td>
            <td><strong>${escapeHtml(view.name)}</strong>${view.brand ? `<span class="automation-sub">${escapeHtml(view.brand)}</span>` : ""}</td>
            <td>${escapeHtml(automationWho(run.who) || "—")}</td>
            <td>${automationRunBadge(run)}</td>
            <td class="automation-message">${escapeHtml(automationLoadedText(view, run))}</td>
          </tr>
        `
      )
      .join("");
    return `
      <div class="panel" id="automation-manual">
        <div class="panel-head automation-panel-head">
          <strong>Cargas manuales</strong>
          <p class="small">Corridas pedidas a mano («Ejecutar ahora» o el botón «Actualizar» de cada módulo): quién, cuándo y qué se cargó. Las automáticas no aparecen aquí.</p>
        </div>
        ${
          body
            ? `<div class="table-wrap">
                <table class="automation-table">
                  <thead>
                    <tr><th>Fecha (Lima)</th><th>Carga</th><th>Quién</th><th>Resultado</th><th>Qué se cargó</th></tr>
                  </thead>
                  <tbody>${body}</tbody>
                </table>
              </div>`
            : `<p class="empty">${panelAutomation.status ? "Sin cargas manuales en el historial reciente." : "Se verán al instalar el SQL."}</p>`
        }
      </div>
    `;
  }

  function automationFootnote() {
    return `
      <div class="panel automation-notes">
        <strong>Cómo se lee</strong>
        <ul>
          <li>Cada pieza del proceso está registrada en Supabase. <strong>Activa</strong>: funciona y se mide. <strong>Pendiente</strong>: todavía no existe; cuando se implemente, para cualquier marca, aparece aquí sola.</li>
          <li>Estado de una pieza activa: <strong>Error</strong> si su última corrida falló o su job de pg_cron no está programado; si no, la antigüedad de su último dato: verde hasta la mitad del umbral, ámbar hasta el umbral y rojo después (lo semanal suma 7 días y lo mensual 31). La etapa toma el estado de su pieza más grave.</li>
          <li>Las antigüedades se miden con el reloj de Supabase y las fechas están en hora de Lima, así no dependen del reloj del equipo.</li>
          <li><strong>Ejecutar ahora</strong> (botón de carga manual): la corrida entra en cola, pg_cron la empieza en el minuto siguiente y esta pantalla se actualiza sola.</li>
        </ul>
      </div>
    `;
  }

  // El proceso de automatización ya no es un módulo aparte: vive dentro de Clientes, que es
  // donde se mira cómo le llegan los datos a cada marca. Esto devuelve el cuerpo sin cabecera
  // propia, porque la pone la barra de Clientes.
  function automationSectionHtml() {
    ensureAutomationLoaded();
    const views = automationComponents().map(automationView);
    if (!views.some((view) => view.id === panelAutomation.selected)) panelAutomation.selected = automationDefaultSelection(views);
    const selected = views.find((view) => view.id === panelAutomation.selected) || null;
    return `
      <div class="automation-module">
        ${automationNotices(views)}
        ${automationMetrics(views)}
        ${automationFlow(views, panelAutomation.selected)}
        ${automationDetailPanel(selected)}
        ${automationExecutionsPanel(views)}
        ${automationManualPanel(views)}
        ${automationFootnote()}
      </div>
    `;
  }

  const api = {configurar, automationLimaDateTime, automationLimaTime, automationLoad, automationRerun, automationNow, automationTime, automationHoursSince, automationDateText, automationClockText, automationAgeText, automationDurationText, automationWho, automationTriggerText, automationFreshness, automationIsMissingRpc, automationStatusError, automationQueuedRunIds, automationRerunError, automationCronRun, automationLoggedRun, automationComponents, automationView, automationHealthText, automationStageHealth, automationStageText, automationDefaultSelection, automationToolbar, automationNotices, automationExecutions, automationMetrics, automationNodeHtml, automationStageHtml, automationFlow, automationManualBox, automationOriginText, automationRunWhen, automationRunBadge, automationRunsTable, automationFacts, automationErrorList, automationDetailPanel, automationExecutionsPanel, automationManualLoads, automationLoadedText, automationManualPanel, automationFootnote, automationSectionHtml};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRAutomation = api;
})(typeof window === 'undefined' ? globalThis : window);
