(function (root) {
  'use strict';

  // Las subtareas de Pendientes: normalizarlas, mezclarlas cuando dos pestañas tocan la misma, sus
  // enlaces, sus marcas diarias y su casilla de verificación. Salió del index.html sin tocar una
  // sola línea de su cuerpo; lo que necesita de fuera llega por configurar() con el mismo nombre
  // que ya usaba, así que ninguna de sus llamadas cambió de forma. Ver MODULARIDAD.md.
  //
  // Esta es la primera tanda de Pendientes, no Pendientes entero. Se eligió midiendo: de las 547
  // declaraciones que solo son suyas, estas 95 son un grupo cerrado que no necesita nada más que
  // las dos de abajo. El resto sigue en el index.html.
  //
  // El estado NO se viene aquí. tasks lo reescriben trece sitios de fuera, así que findPendingTaskById
  // se quedó allí y entra inyectada. taskTimer es el objeto del cronómetro: se pasa por referencia
  // porque taskTombstones escribe una propiedad suya, no la variable.

  // DEPENDENCIAS IMPLÍCITAS — 6 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 3 módulos:
  //   LRIdentidad  suitePersonKey, currentSuiteUserName, isSameSuitePerson
  //   LRFechas     localDayKey (3 veces), parseDayKey
  //   LRFormato    normalizeText (10 veces)

  let findPendingTaskById = () => ({task: null, index: -1});
  let taskTimer = {};

  function configurar(deps) {
    if (deps.findPendingTaskById) findPendingTaskById = deps.findPendingTaskById;
    if (deps.taskTimer) taskTimer = deps.taskTimer;
  }

  function generatedTaskId(prefix = "task") {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(16).slice(2, 8);
  }

  function taskTombstones() {
    taskTimer.tombstonesById =
      taskTimer.tombstonesById && typeof taskTimer.tombstonesById === "object"
        ? taskTimer.tombstonesById
        : {};
    return taskTimer.tombstonesById;
  }

  function pendingSubtaskStamp(subtask) {
    const parsed = Date.parse(subtask?.updatedAt || subtask?.completedAt || subtask?.createdAt || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function mergePendingSubtaskLists(...sources) {
    const merged = new Map();
    const tombstones = taskTombstones();
    sources.forEach((source) => {
      if (!Array.isArray(source)) return;
      source.forEach((subtask, index) => {
        const normalized = normalizePendingSubtask(subtask, {
          owner: subtask?.owner || currentSuiteUserName()
        });
        if (!normalized) return;
        const id = normalized.id || `subtask-${index}`;
        // Una subtarea borrada no debe revivir cuando llega el estado de la BBDD.
        if (tombstones[id]) return;
        const current = merged.get(id);
        if (!current) {
          merged.set(id, normalized);
          return;
        }
        // Gana la version editada mas tarde, no la ultima fuente del merge: sin esto
        // el estado viejo de la BBDD deshacia el tachado recien marcado en pantalla.
        const currentStamp = pendingSubtaskStamp(current);
        const incomingStamp = pendingSubtaskStamp(normalized);
        const sameStamp = incomingStamp === currentStamp;
        const [base, other] = incomingStamp >= currentStamp ? [normalized, current] : [current, normalized];
        const done = normalizeText(base.status) === "completado";
        merged.set(id, {
          ...other,
          ...base,
          title: base.title || other.title,
          owner: base.owner || other.owner,
          status: base.status || other.status,
          createdAt:
            other.createdAt && (!base.createdAt || other.createdAt < base.createdAt)
              ? other.createdAt
              : base.createdAt,
          completedAt: done ? base.completedAt || other.completedAt : "",
          completedBy: done ? base.completedBy || other.completedBy : "",
          // La marca de diaria no la decide la version mas nueva de la tarea, sino cuando se
          // pulso el boton: una pestaña vieja que estampa la tarea por otra cosa (el salto de
          // dia, el orden) ya no se lleva la marca por delante.
          ...mergeSubtaskDailyMark(base, other),
          // La marca del robot sigue la misma regla que la de diaria: manda el ultimo clic
          // en el boton, no la version mas nueva de la tarea.
          ...mergeSubtaskClaudeMark(base, other),
          // El avance tambien: manda el ultimo movimiento del deslizador.
          ...mergeSubtaskProgressMark(base, other),
          // Los dias que una diaria ya cerró se suman, nunca se pisan: si cada navegador
          // la desmarcó por su cuenta, los dos cierres tienen que quedar.
          dailyLog: mergeSubtaskDailyLogs(other.dailyLog, base.dailyLog),
          // El dia del que se arrastra tampoco lo decide la version mas nueva: el campo se
          // escribe una sola vez, en el salto de dia, asi que quien no estuvo en ese
          // instante llega siempre con el hueco vacio y borraba la marca al fusionar.
          carriedFrom: base.carriedFrom || other.carriedFrom || "",
          order: Number.isFinite(base.order) ? base.order : other.order,
          startDate: sameStamp ? base.startDate || other.startDate : base.startDate,
          endDate: sameStamp ? base.endDate || other.endDate : base.endDate,
          // El horario sigue la regla de las fechas: con la misma marca se rellena el
          // hueco, y con marcas distintas manda la version nueva para que una hora
          // borrada a proposito no vuelva con el estado viejo de la BBDD.
          startTime: sameStamp ? base.startTime || other.startTime : base.startTime,
          endTime: sameStamp ? base.endTime || other.endTime : base.endTime,
          followUpOf: base.followUpOf || other.followUpOf || "",
          followUpTitle: base.followUpTitle || other.followUpTitle || "",
          // El enlace con el «Día a día» sigue a la version mas nueva, sin `||`: con el
          // hueco rellenado, una tarea que acaban de sacar del dia volvia a salir enlazada
          // en cuanto llegaba el estado viejo de la BBDD.
          syncId: base.syncId,
          syncFromTaskId: base.syncFromTaskId,
          syncFromTitle: base.syncFromTitle,
          // Igual que las fechas: gana la version mas nueva, asi un enlace borrado
          // no revive cuando llega el estado viejo de la BBDD.
          links: sameStamp ? (base.links?.length ? base.links : other.links || []) : base.links || [],
          // La lista de hitos sigue la misma regla que los enlaces: con la misma marca
          // se rellena el hueco, y con marcas distintas manda la version nueva, para que
          // un hito borrado a proposito no vuelva con el estado viejo de la BBDD.
          checklist: sameStamp
            ? base.checklist?.length
              ? base.checklist
              : other.checklist || []
            : base.checklist || [],
          updatedAt: base.updatedAt || other.updatedAt
        });
      });
    });
    return [...merged.values()];
  }

  // Lo que un pendiente se lleva al historial de sus tareas internas: solo la cuenta, por día
  // y por persona, igual que `dailySecondsByUser`. Guardar las subtareas enteras engordaría
  // para siempre el estado compartido, que se baja completo en cada sincronización.
  function subtasksDoneByUserMap(task) {
    const porDia = {};
    const anotar = (day, userKey) => {
      if (!day || !userKey) return;
      porDia[day] = { ...(porDia[day] || {}) };
      porDia[day][userKey] = Number(porDia[day][userKey] || 0) + 1;
    };
    pendingSubtasks(task).forEach((subtask) => {
      // Los dias que una tarea diaria cerró antes de desmarcarse sola: la fila está
      // abierta otra vez, pero esos cierres pasaron y viajan igual al historial.
      Object.entries(subtaskDailyLog(subtask)).forEach(([day, person]) => anotar(day, suitePersonKey(person)));
      if (normalizeText(subtask.status) !== "completado") return;
      // Sin fecha de cierre no se le puede asignar un día: no cuenta para ninguno en vez de
      // caer todo sobre hoy. Son las subtareas de antes de que se guardara quién y cuándo.
      anotar(
        localDayKey(subtask.completedAt || ""),
        suitePersonKey(subtask.completedBy || subtask.owner || task?.[1] || "")
      );
    });
    return porDia;
  }

  function taskDateInputValue(value) {
    const normalized = String(value || "").trim();
    const match = normalized.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : "";
  }

  // Hora de una tarea interna, siempre como "HH:MM" de 24 horas: es lo que guarda y
  // devuelve el <input type="time">, asi que lo que llegue de la BBDD con segundos
  // ("09:00:00") o con una hora sola ("9:00") entra igual sin romper el campo.
  function taskTimeInputValue(value) {
    const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})/);
    if (!match) return "";
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return "";
    if (hours > 23 || minutes > 59) return "";
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  function notifDayLabel(dayKey) {
    const match = String(dayKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
  }

  function subtaskFollowUpErrorMessage(result) {
    if (result === "bloqueada") return "Otro usuario tiene este pendiente abierto.";
    if (result === "sin-tarea") return "No se encontró la tarea interna.";
    if (result === "no-terminada") return "El seguimiento solo se agrega desde una tarea terminada.";
    return "Escribe qué quedó por hacer, por ejemplo: revisar actualización.";
  }

  function subtaskChecklistErrorMessage(result) {
    if (result === "limite") return `Una lista admite hasta ${SUBTASK_CHECKLIST_LIMIT} hitos.`;
    if (result === "bloqueada") return "Otro usuario tiene este pendiente abierto.";
    if (result === "sin-tarea") return "No se encontró la tarea interna.";
    return "Escribe el hito, por ejemplo: Reporte de Royal Baby.";
  }

  function subtaskChecklistLinkErrorMessage(result) {
    if (result === "repetido") return "Ese hito ya tiene ese enlace.";
    if (result === "limite") return `Un hito admite hasta ${SUBTASK_LINKS_LIMIT} enlaces.`;
    if (result === "bloqueada") return "Otro usuario tiene este pendiente abierto.";
    if (result === "sin-tarea") return "No se encontró el hito.";
    return "Pega un enlace válido, por ejemplo https://docs.google.com/...";
  }

  function subtaskLinkErrorMessage(result) {
    if (result === "repetido") return "Esa tarea interna ya tiene ese enlace.";
    if (result === "limite") return `Una tarea interna admite hasta ${SUBTASK_LINKS_LIMIT} enlaces.`;
    if (result === "bloqueada") return "Otro usuario tiene este pendiente abierto.";
    if (result === "sin-tarea") return "No se encontró la tarea interna.";
    return "Pega un enlace válido, por ejemplo https://docs.google.com/...";
  }

  function subtaskDropDirection(target, event) {
    const rect = target.getBoundingClientRect();
    return event.clientY > rect.top + rect.height / 2 ? "after" : "before";
  }

  const TASK_SUBTASKS_INDEX = 9;

  // Categoria de visualizacion del tablero: "dia" o "proyectos". Vacio significa
  // que manda la regla automatica (pendingTaskAutoView). Viaja con el pendiente para que
  // las dos personas vean el mismo reparto.
  const TASK_VIEW_INDEX = 14;

  // Lista a la que se mandó el pendiente, guardada entera ({id, title, createdAt}) y no
  // por id: asi el nombre de la lista viaja pegado al pendiente y la otra persona ve la
  // misma pestaña aunque la lista se creara en este navegador. Vacio: sin lista.
  const TASK_LIST_INDEX = 15;

  const PENDING_LIST_TITLE_LIMIT = 40;

  function pendingListIdFromTitle(title) {
    const slug = normalizeText(title)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    return `lista-${slug || Date.now().toString(36)}`;
  }

  function normalizePendingList(value, fallback = {}) {
    const source = value && typeof value === "object" ? value : { title: value };
    const title = String(source.title || source.name || fallback.title || "")
      .trim()
      .slice(0, PENDING_LIST_TITLE_LIMIT);
    if (!title) return null;
    const id = String(source.id || fallback.id || pendingListIdFromTitle(title)).trim();
    if (!id || PENDING_BOARD_VIEWS.some((view) => view.id === id)) return null;
    return {
      id,
      title,
      createdAt: source.createdAt || fallback.createdAt || new Date().toISOString()
    };
  }

  function pendingTaskList(task) {
    return normalizePendingList(Array.isArray(task) ? task[TASK_LIST_INDEX] : null);
  }

  // ── Categorias de visualizacion del tablero ─────────────────────────────
  // Dos cajones fijos para mirar el tablero sin perder nada —el pendiente del dia y todo
  // lo demas— mas las listas que se crean a mano, que salen como una pestaña cada una. La
  // pestana solo filtra; el reparto de cada pendiente se guarda con el pendiente
  // (TASK_VIEW_INDEX para las fijas, TASK_LIST_INDEX para las listas) y lo ven los dos.
  const PENDING_BOARD_VIEWS = [
    { id: "todos", label: "Todos" },
    { id: "dia", label: "Día a día" },
    { id: "proyectos", label: "Proyectos" }
  ];

  const PENDING_BOARD_VIEW_IDS = PENDING_BOARD_VIEWS.filter((view) => view.id !== "todos").map((view) => view.id);

  const PENDING_WEEKDAY_TITLES = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];

  // Nombre del pendiente del dia: «SÁBADO 14», como lo escribe Jorge a mano.
  function pendingDayTitle(value = Date.now()) {
    const date = typeof value === "string" ? parseDayKey(value) : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return `${PENDING_WEEKDAY_TITLES[date.getDay()]} ${date.getDate()}`;
  }

  // ¿El titulo es el de un dia («MIÉRCOLES 11»)? Solo esos se renombran solos al pasar el
  // dia: un tablero de «Día a día» con nombre propio conserva el suyo.
  function isPendingDayTitle(title) {
    const text = normalizeText(title).trim();
    if (!text) return false;
    const dias = PENDING_WEEKDAY_TITLES.map((dia) => normalizeText(dia)).join("|");
    return new RegExp(`^(${dias})(\\s+\\d{1,2})?$`).test(text);
  }

  function pendingTaskStoredView(task) {
    const stored = normalizeText(task?.[TASK_VIEW_INDEX] || "").trim();
    return PENDING_BOARD_VIEW_IDS.includes(stored) ? stored : "";
  }

  // Reparto automatico mientras nadie elija a mano: el pendiente con nombre de dia es el
  // del dia y el resto son proyectos. Solo lo alcanza lo que venia de antes: un pendiente
  // nuevo nace con su pestana escrita.
  function pendingTaskAutoView(task) {
    if (isPendingDayTitle(String(task?.[0] || ""))) return "dia";
    return "proyectos";
  }

  // Estar en una lista manda sobre todo lo demas: es la pestaña en la que se quiso ver.
  function pendingTaskView(task) {
    const list = pendingTaskList(task);
    if (list) return list.id;
    return pendingTaskStoredView(task) || pendingTaskAutoView(task);
  }

  // El dia del que se arrastra una tarea interna, para la etiqueta roja.
  //
  // `carriedFrom` se escribe UNA sola vez, en el instante en que el tablero del dia cambia
  // de nombre. Quien no estuvo en ese instante se queda sin marca: la pestaña que lleva
  // abierta desde ayer y recibe el tablero ya renombrado, el navegador del otro usuario que
  // abrio despues, o una fusion que llego con el hueco vacio. Pasaba de verdad: el martes 17
  // el tablero decia «MARTES 17» y ninguna tarea de ayer llevaba su etiqueta.
  //
  // Por eso la etiqueta no depende solo de lo escrito. En el tablero del dia de HOY, una
  // tarea abierta que nacio un dia anterior se arrastra, se le haya escrito el campo o no, y
  // el dia del que viene es el de su creacion: el mismo que habria escrito el salto de dia.
  function subtaskCarriedFrom(subtask, task) {
    if (!subtask || isDailySubtask(subtask)) return "";
    if (normalizeText(subtask.status) === "completado") return "";
    const escrito = String(subtask.carriedFrom || "").trim();
    if (escrito) return escrito;
    if (pendingTaskView(task) !== "dia") return "";
    const hoy = pendingDayTitle();
    if (!hoy || normalizeText(String(task?.[0] || "")) !== normalizeText(hoy)) return "";
    const nacio = localDayKey(subtask.createdAt || "");
    const hoyKey = localDayKey();
    if (!nacio || !hoyKey || nacio >= hoyKey) return "";
    return pendingDayTitle(nacio);
  }

  // Id para tareas internas antiguas guardadas sin id. Antes se inventaba uno al azar en cada
  // navegador, asi que la misma tarea llegaba con dos ids distintos y aparecia duplicada.
  function legacySubtaskId(title) {
    let hash = 2166136261;
    const text = normalizeText(title);
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `subtask-legacy-${(hash >>> 0).toString(36)}`;
  }

  // ── Enlaces de una tarea interna ────────────────────────────────────────
  // El boton que queda al lado del nombre para seguir las instrucciones: un
  // documento, una hoja, una carpeta de Drive.
  const SUBTASK_LINK_SCHEMES = ["http:", "https:", "mailto:"];

  const SUBTASK_LINKS_LIMIT = 6;

  const SUBTASK_LINK_LABEL_LIMIT = 16;

  // Nombre de la tarea terminada que queda guardado dentro de su tarea de seguimiento.
  const SUBTASK_FOLLOWUP_TITLE_LIMIT = 120;

  // Nombre del pendiente de origen que lleva pegada la copia del «Día a día».
  const SUBTASK_SYNC_TITLE_LIMIT = 60;

  function safeSubtaskLinkUrl(value) {
    const raw = String(value || "").trim().replace(/\s+/g, "");
    if (!raw) return "";
    const candidate = /^(https?:\/\/|mailto:)/i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(candidate);
      // Solo enlaces de verdad: lo que se pegue aqui lo abre tambien el otro usuario,
      // asi que un "javascript:" no puede llegar nunca al href.
      if (!SUBTASK_LINK_SCHEMES.includes(parsed.protocol)) return "";
      return parsed.href;
    } catch {
      return "";
    }
  }

  // Nombre corto por defecto del boton cuando no se escribe uno.
  function subtaskLinkLabelFromUrl(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return "ENLACE";
    }
    if (parsed.protocol === "mailto:") return "CORREO";
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (host === "docs.google.com") {
      if (path.startsWith("/document")) return "DOC";
      if (path.startsWith("/spreadsheets")) return "HOJA";
      if (path.startsWith("/presentation")) return "SLIDES";
      if (path.startsWith("/forms")) return "FORM";
      return "DOCS";
    }
    if (host === "drive.google.com") return "DRIVE";
    if (host === "forms.gle") return "FORM";
    if (host === "lookerstudio.google.com" || host === "datastudio.google.com") return "LOOKER";
    if (host === "ads.google.com") return "GOOGLE ADS";
    if (host.endsWith("facebook.com") || host.endsWith("meta.com")) return "META";
    if (host.endsWith("canva.com")) return "CANVA";
    if (host.endsWith("notion.so")) return "NOTION";
    if (host.endsWith("whatsapp.com") || host === "wa.me") return "WHATSAPP";
    const name = host.split(".")[0] || host;
    return name.slice(0, SUBTASK_LINK_LABEL_LIMIT).toUpperCase() || "ENLACE";
  }

  function normalizeSubtaskLink(value) {
    const source = value && typeof value === "object" ? value : { url: value };
    const url = safeSubtaskLinkUrl(source.url || source.href);
    if (!url) return null;
    const label = String(source.label || "").trim().slice(0, SUBTASK_LINK_LABEL_LIMIT);
    return {
      id: String(source.id || generatedTaskId("link")).trim(),
      url,
      label: label || subtaskLinkLabelFromUrl(url)
    };
  }

  function normalizeSubtaskLinks(value) {
    const list = Array.isArray(value) ? value : value ? [value] : [];
    const seen = new Set();
    return list
      .map((item) => normalizeSubtaskLink(item))
      .filter((link) => {
        if (!link || seen.has(link.url)) return false;
        seen.add(link.url);
        return true;
      })
      .slice(0, SUBTASK_LINKS_LIMIT);
  }

  function subtaskLinks(subtask) {
    return Array.isArray(subtask?.links) ? subtask.links : [];
  }

  // ── Lista de hitos de una tarea interna ─────────────────────────────────
  // El tercer nivel del tablero: pendiente › tarea interna › lista. Son los puntos
  // de control de una tarea que se hace por partes —dentro de «Revisar los reportes»,
  // un hito por marca—, para saber por donde va sin tener que partirla en tres tareas.
  //
  // Un hito NO es una tarea interna: no tiene responsable ni fechas, no sale en el
  // tablero del dia y no cuenta en el control de lo que cierra cada persona. Lo que
  // cuenta sigue siendo la tarea; la lista solo dice cuanto le falta.
  const SUBTASK_CHECKLIST_LIMIT = 30;

  const SUBTASK_CHECKLIST_TITLE_LIMIT = 120;

  function normalizeSubtaskChecklistItem(value) {
    const source = value && typeof value === "object" ? value : { title: value };
    const title = String(source.title || source.name || "")
      .trim()
      .slice(0, SUBTASK_CHECKLIST_TITLE_LIMIT);
    if (!title) return null;
    const done = Boolean(source.done);
    return {
      id: String(source.id || generatedTaskId("hito")).trim(),
      title,
      done,
      // Quien y cuando, igual que en la tarea: sin esto, un hito marcado por el otro
      // usuario no se distingue del que marque yo.
      doneAt: done ? String(source.doneAt || "") : "",
      doneBy: done ? String(source.doneBy || "").trim().slice(0, 40) : "",
      // Enlaces del hito: el mismo boton «+» de la tarea interna, un nivel mas abajo.
      // Se normalizan aqui porque la lista se relee entera en cada render: lo que no
      // pase por esta funcion se pierde.
      links: normalizeSubtaskLinks(source.links)
    };
  }

  function subtaskChecklistItemLinks(item) {
    return Array.isArray(item?.links) ? item.links : [];
  }

  function normalizeSubtaskChecklist(value) {
    const list = Array.isArray(value) ? value : value ? [value] : [];
    const seen = new Set();
    return list
      .map((item) => normalizeSubtaskChecklistItem(item))
      .filter((item) => {
        if (!item || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .slice(0, SUBTASK_CHECKLIST_LIMIT);
  }

  function subtaskChecklist(subtask) {
    return Array.isArray(subtask?.checklist) ? subtask.checklist : [];
  }

  function subtaskChecklistDoneCount(subtask) {
    return subtaskChecklist(subtask).filter((item) => item.done).length;
  }

  // Tarea diaria: la que se repite todos los dias. Queda anclada como primera del
  // pendiente, se pinta en rojo y se bloquea (no se mueve, no se renombra, no se
  // borra) hasta que alguien le quite la marca con el mismo boton. El check vale solo
  // para el dia en que se puso: al pasar el dia se desmarca sola (resetDailySubtasks).
  function isDailySubtask(subtask) {
    return Boolean(subtask?.daily);
  }

  // La marca de diaria lleva SU PROPIA fecha, aparte de la de la tarea. Sin esto se perdia
  // sola: al fusionar gana la version de la tarea editada mas tarde, y una pestaña vieja
  // —otra pestaña abierta de ayer, el navegador del otro usuario que todavia no habia
  // sincronizado, o uno con el index.html viejo en cache— vuelve a estampar esa misma tarea
  // sin tocar la marca (al pasar el dia le pone `carriedFrom`, o se reordena la lista). Esa
  // version gana por ser mas nueva y se lleva por delante un `daily` que nunca pidio quitar.
  // Con la fecha propia, la marca solo cambia cuando alguien pulsa el boton.
  function subtaskDailyStamp(subtask) {
    const parsed = Date.parse(subtask?.dailyAt || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  // Igual que la de diaria, la marca del robot lleva su propia fecha: asi solo cambia
  // cuando alguien pulsa el boton, y no se la lleva por delante una pestaña vieja que
  // estampe la tarea por otra cosa.
  function subtaskClaudeStamp(subtask) {
    const parsed = Date.parse(subtask?.claudeAt || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function mergeSubtaskClaudeMark(left, right) {
    const leftStamp = subtaskClaudeStamp(left);
    const rightStamp = subtaskClaudeStamp(right);
    if (leftStamp !== rightStamp) {
      const winner = leftStamp > rightStamp ? left : right;
      return { claude: Boolean(winner?.claude), claudeAt: String(winner?.claudeAt || "") };
    }
    return {
      claude: Boolean(left?.claude || right?.claude),
      claudeAt: String(left?.claudeAt || right?.claudeAt || "")
    };
  }

  // ── Avance de una tarea interna ────────────────────────────────────────
  // Cuánto va de esta tarea, de 0 a 100 %. Lo pone el deslizador que se abre al pulsar el
  // reloj de la fila, y lo ven los dos usuarios. No cambia nada más de la tarea: una tarea
  // al 80 % sigue abierta hasta que alguien le dé a «Hecho».
  const SUBTASK_PROGRESS_STEP = 5;

  // El anillo del reloj se dibuja con un círculo recortado: --gauge-length es la vuelta
  // entera (2·π·r) y el hueco que se deja (dashoffset) es lo que falta por avanzar. Las dos
  // medidas están también en el CSS (.subtask-gauge): si cambia una, cambia la otra.
  const SUBTASK_GAUGE_RADIUS = 8.6;

  const SUBTASK_GAUGE_LENGTH = 54.04;

  // Un número de 0 a 100 en saltos de 5, que es lo que da el deslizador. Cualquier otra cosa
  // —vacío, texto, un 7.3 de una versión vieja— se endereza aquí.
  function normalizeSubtaskProgress(value) {
    const numero = Number(value);
    if (!Number.isFinite(numero) || numero <= 0) return 0;
    return Math.min(100, Math.round(numero / SUBTASK_PROGRESS_STEP) * SUBTASK_PROGRESS_STEP);
  }

  // Igual que la marca del robot, el avance lleva su propia fecha: así manda el último
  // movimiento del deslizador y no se lo lleva por delante una pestaña vieja que estampe la
  // tarea por otra cosa.
  function subtaskProgressStamp(subtask) {
    const parsed = Date.parse(subtask?.progressAt || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function mergeSubtaskProgressMark(left, right) {
    const leftStamp = subtaskProgressStamp(left);
    const rightStamp = subtaskProgressStamp(right);
    if (leftStamp !== rightStamp) {
      const winner = leftStamp > rightStamp ? left : right;
      return {
        progress: normalizeSubtaskProgress(winner?.progress),
        progressAt: String(winner?.progressAt || ""),
        progressBack: normalizeSubtaskProgressBack(winner?.progressBack)
      };
    }
    // Ninguna de las dos dice cuándo se movió el deslizador (datos de antes de este campo):
    // se queda el avance mayor, que es trabajo hecho que nadie pidió deshacer.
    return {
      progress: Math.max(normalizeSubtaskProgress(left?.progress), normalizeSubtaskProgress(right?.progress)),
      progressAt: String(left?.progressAt || right?.progressAt || ""),
      progressBack: normalizeSubtaskProgressBack(left?.progressBack ?? right?.progressBack)
    };
  }

  // Dónde iba el reloj antes de que «Hecho» lo empujara al 100 %. Vacío es null, no 0: una
  // tarea que estaba en 0 % tiene que poder volver a 0 al reabrirse.
  function normalizeSubtaskProgressBack(value) {
    if (value === null || value === undefined || value === "") return null;
    const numero = Number(value);
    return Number.isFinite(numero) ? normalizeSubtaskProgress(numero) : null;
  }

  function subtaskProgressLabel(value) {
    const porcentaje = normalizeSubtaskProgress(value);
    if (porcentaje >= 100) return "Avance: 100 %, terminado. Pulsa para moverlo";
    if (porcentaje > 0) return `Avance: ${porcentaje} %. Pulsa para mover el deslizador`;
    return "Avance de esta tarea: pulsa y mueve el deslizador de 0 a 100 %";
  }

  // Dónde cae la punta de la aguja para un avance dado. El reloj empieza a las 12 (de ahí
  // el cuarto de vuelta que se resta) y gira en el sentido de las agujas.
  function subtaskGaugeTip(value) {
    const angulo = (normalizeSubtaskProgress(value) / 100) * Math.PI * 2 - Math.PI / 2;
    return {
      x: (12 + Math.cos(angulo) * SUBTASK_GAUGE_RADIUS).toFixed(2),
      y: (12 + Math.sin(angulo) * SUBTASK_GAUGE_RADIUS).toFixed(2)
    };
  }

  // Lo que queda sin pintar del anillo: 0 % es la vuelta entera de hueco, 100 % es cero.
  function subtaskGaugeOffset(value) {
    return (SUBTASK_GAUGE_LENGTH * (1 - normalizeSubtaskProgress(value) / 100)).toFixed(2);
  }

  // Resuelve la marca entre dos versiones de la misma tarea interna.
  function mergeSubtaskDailyMark(left, right) {
    const leftStamp = subtaskDailyStamp(left);
    const rightStamp = subtaskDailyStamp(right);
    if (leftStamp !== rightStamp) {
      const winner = leftStamp > rightStamp ? left : right;
      return { daily: Boolean(winner?.daily), dailyAt: String(winner?.dailyAt || "") };
    }
    // Ninguna de las dos dice cuando se pulso el boton (datos de antes de la fecha propia, o
    // una version que se comio el campo): la marca se pega, que es justo lo que se perdia.
    return {
      daily: Boolean(left?.daily || right?.daily),
      dailyAt: String(left?.dailyAt || right?.dailyAt || "")
    };
  }

  // Historial de la tarea diaria: el dia que se marcó y quien la marcó. Al desmarcarse
  // sola a la mañana siguiente el cierre no se pierde: las cuentas del dia y del mes lo
  // siguen sumando aunque la fila vuelva a estar abierta.
  // El estado compartido se baja entero en cada sincronizacion, asi que una diaria de
  // años no puede arrastrar un registro que crezca sin fin: se guardan los ultimos dias.
  const SUBTASK_DAILY_LOG_DAYS = 120;

  function normalizeSubtaskDailyLog(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const entries = Object.entries(value)
      .filter(([day, person]) => /^\d{4}-\d{2}-\d{2}$/.test(String(day)) && String(person || "").trim())
      .map(([day, person]) => [String(day), String(person).trim().slice(0, 40)])
      .sort((left, right) => (left[0] === right[0] ? 0 : left[0] < right[0] ? 1 : -1))
      .slice(0, SUBTASK_DAILY_LOG_DAYS);
    return Object.fromEntries(entries);
  }

  // Union de los dos historiales: un dia cerrado nunca se pierde porque llegue el estado
  // del otro navegador. Con el mismo dia en las dos, manda la ultima que se pasa.
  function mergeSubtaskDailyLogs(...logs) {
    return normalizeSubtaskDailyLog(Object.assign({}, ...logs.map((log) => normalizeSubtaskDailyLog(log))));
  }

  function subtaskDailyLog(subtask) {
    const log = subtask?.dailyLog;
    return log && typeof log === "object" && !Array.isArray(log) ? log : {};
  }

  function normalizePendingSubtask(value, fallback = {}) {
    const source =
      value && typeof value === "object"
        ? value
        : {
            title: value
          };
    const title = String(source.title || source.name || fallback.title || "").trim();
    if (!title) return null;
    const startDate = taskDateInputValue(source.startDate ?? fallback.startDate ?? "");
    const endDate = taskDateInputValue(source.endDate ?? fallback.endDate ?? "");
    const safeEndDate = endDate && startDate && endDate < startDate ? startDate : endDate;
    const startTime = taskTimeInputValue(source.startTime ?? fallback.startTime ?? "");
    const endTime = taskTimeInputValue(source.endTime ?? fallback.endTime ?? "");
    // La hora de fin solo se corrige cuando las dos horas caen el mismo dia: una tarea
    // de 10:00 p. m. a 2:00 a. m. del dia siguiente es valida y no debe aplanarse.
    const sameDay = !startDate || !safeEndDate || safeEndDate === startDate;
    const safeEndTime = startTime && endTime && sameDay && endTime < startTime ? startTime : endTime;
    const rawOrder = source.order ?? fallback.order;
    // Number(null) es 0, asi que el hueco se descarta antes de convertir.
    const order = rawOrder === null || rawOrder === undefined || rawOrder === "" ? NaN : Number(rawOrder);
    return {
      id: String(source.id || fallback.id || legacySubtaskId(title)).trim(),
      title,
      owner: String(source.owner || fallback.owner || "").trim(),
      status: String(source.status || fallback.status || "Pendiente").trim() || "Pendiente",
      // Marca de tarea diaria: viaja con la tarea interna para que los dos usuarios
      // vean el mismo anclaje al sincronizar.
      daily: Boolean(source.daily ?? fallback.daily ?? false),
      // Cuando se pulso el boton de diaria. Es lo que manda al fusionar: sin esta fecha, la
      // marca se perdia cada vez que otra pestaña estampaba la tarea por otra cosa.
      dailyAt: String(source.dailyAt || fallback.dailyAt || "").trim(),
      // Los dias que esta diaria ya cerró, antes de desmarcarse sola.
      dailyLog: mergeSubtaskDailyLogs(fallback.dailyLog, source.dailyLog),
      // Marca del robot: esta tarea se está haciendo con Claude Code. Viaja con la tarea
      // interna, con su propia fecha, para que los dos usuarios vean el mismo robot.
      claude: Boolean(source.claude ?? fallback.claude ?? false),
      claudeAt: String(source.claudeAt || fallback.claudeAt || "").trim(),
      // Cuánto va de esta tarea (0-100), con su propia fecha por la misma razón que el robot.
      progress: normalizeSubtaskProgress(source.progress ?? fallback.progress),
      progressAt: String(source.progressAt || fallback.progressAt || "").trim(),
      // En qué iba el reloj antes de que «Hecho» lo pusiera al 100 %, para devolverlo.
      progressBack: normalizeSubtaskProgressBack(source.progressBack ?? fallback.progressBack),
      // Los hitos de la tarea: el tercer nivel del tablero.
      checklist: normalizeSubtaskChecklist(source.checklist ?? fallback.checklist),
      // Dia del que se arrastra esta tarea cuando el tablero de «Día a día» cambia de
      // nombre («MIÉRCOLES 11»). Mientras siga abierta se pinta en rojo.
      carriedFrom: String(source.carriedFrom || fallback.carriedFrom || "")
        .trim()
        .slice(0, 40),
      order: Number.isFinite(order) ? order : null,
      // Sin fecha real queda vacia: antes se ponia la hora actual y una tarea interna antigua pasaba
      // a ser "la editada mas recientemente", pisando cambios reales del otro usuario al fusionar.
      createdAt: source.createdAt || fallback.createdAt || "",
      completedAt: source.completedAt || fallback.completedAt || "",
      completedBy: source.completedBy || fallback.completedBy || "",
      updatedAt:
        source.updatedAt ||
        fallback.updatedAt ||
        source.completedAt ||
        fallback.completedAt ||
        source.createdAt ||
        fallback.createdAt ||
        "",
      startDate,
      endDate: safeEndDate,
      startTime,
      endTime: safeEndTime,
      // Tarea de seguimiento: nace de una tarea interna ya terminada y guarda su nombre,
      // no solo el id, para que la etiqueta siga diciendo de donde viene aunque la
      // original se borre o el pendiente se duplique con ids nuevos.
      followUpOf: String(source.followUpOf || fallback.followUpOf || "").trim(),
      followUpTitle: String(source.followUpTitle || fallback.followUpTitle || "")
        .trim()
        .slice(0, SUBTASK_FOLLOWUP_TITLE_LIMIT),
      // Tarea compartida con el tablero de «Día a día»: las dos filas (la del proyecto y la
      // del dia) llevan el mismo syncId y se mueven juntas. La copia del dia guarda ademas
      // de que pendiente viene, para que se vea sin abrir el proyecto.
      syncId: String(source.syncId || fallback.syncId || "").trim(),
      syncFromTaskId: String(source.syncFromTaskId || fallback.syncFromTaskId || "").trim(),
      syncFromTitle: String(source.syncFromTitle || fallback.syncFromTitle || "")
        .trim()
        .slice(0, SUBTASK_SYNC_TITLE_LIMIT),
      links: normalizeSubtaskLinks(source.links ?? fallback.links)
    };
  }

  function pendingSubtasks(task) {
    if (!Array.isArray(task)) return [];
    const source = Array.isArray(task[TASK_SUBTASKS_INDEX]) ? task[TASK_SUBTASKS_INDEX] : [];
    const normalized = source.map((subtask) => normalizePendingSubtask(subtask)).filter(Boolean);
    // Manda el orden manual; las tareas que nunca se movieron conservan su posicion.
    const ordered = normalized
      .map((subtask, index) => ({ subtask, index }))
      .sort((left, right) => {
        const leftOrder = Number.isFinite(left.subtask.order) ? left.subtask.order : left.index;
        const rightOrder = Number.isFinite(right.subtask.order) ? right.subtask.order : right.index;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        return left.index - right.index;
      })
      .map((entry) => entry.subtask);
    // Cada seguimiento queda detras de su origen: asi la lista guardada tiene el mismo
    // orden que se ve, aunque el seguimiento se dibuje dentro de la fila de su origen.
    const blocks = pendingSubtaskBlocks(ordered);
    // Las tareas diarias van ancladas arriba, en el orden manual que tengan entre ellas.
    const anchored = [
      ...blocks.filter((block) => isDailySubtask(block.subtask)),
      ...blocks.filter((block) => !isDailySubtask(block.subtask))
    ];
    const grouped = flattenPendingSubtaskBlocks(anchored);
    task[TASK_SUBTASKS_INDEX] = grouped;
    return grouped;
  }

  // Una tarea de seguimiento se dibuja DENTRO de la fila de la tarea terminada de la
  // que nacio, no en una fila aparte. Para ordenar y mover, las dos cuentan como una
  // sola cosa: el bloque es la tarea mas los seguimientos que cuelgan de ella.
  function pendingSubtaskBlocks(subtasks) {
    const list = Array.isArray(subtasks) ? subtasks : [];
    const ids = new Set(list.map((subtask) => subtask.id));
    const isFollowUp = (subtask) =>
      Boolean(subtask.followUpOf) && subtask.followUpOf !== subtask.id && ids.has(subtask.followUpOf);
    const blocks = [];
    const blockById = new Map();
    list.forEach((subtask) => {
      if (isFollowUp(subtask)) return;
      const block = { subtask, followUps: [] };
      blocks.push(block);
      blockById.set(subtask.id, block);
    });
    // El seguimiento de un seguimiento cae en el mismo bloque, asi que se repasa la
    // lista hasta que nadie mas encuentra su origen.
    let pending = list.filter(isFollowUp);
    let progress = true;
    while (pending.length && progress) {
      progress = false;
      const rest = [];
      pending.forEach((subtask) => {
        const block = blockById.get(subtask.followUpOf);
        if (!block) {
          rest.push(subtask);
          return;
        }
        block.followUps.push(subtask);
        blockById.set(subtask.id, block);
        progress = true;
      });
      pending = rest;
    }
    // Si la cadena se rompio (un origen que apunta a su propio seguimiento), esa tarea
    // vuelve a ser una fila normal en vez de desaparecer del tablero.
    pending.forEach((subtask) => {
      const block = { subtask, followUps: [] };
      blocks.push(block);
      blockById.set(subtask.id, block);
    });
    return blocks;
  }

  function flattenPendingSubtaskBlocks(blocks) {
    return blocks.flatMap((block) => [block.subtask, ...block.followUps]);
  }

  function subtaskSyncId(subtask) {
    return String(subtask?.syncId || "").trim();
  }

  // Los bloques de tareas arrancan desplegados en cada carga del panel. Minimizar
  // uno se recuerda solo mientras dure la pestana, para que un re-render (sync
  // remoto, alta de tarea, cambio de filtro) no lo vuelva a abrir mientras se
  // esta trabajando en el.
  const collapsedSubtaskIds = new Set();

  function subtasksExpanded(parentTaskId) {
    return !collapsedSubtaskIds.has(String(parentTaskId || ""));
  }

  // ¿Esta tarea interna es de la persona elegida en el filtro «Responsable»? Una tarea sin
  // responsable no es de nadie y pasa siempre: el filtro esconde el trabajo de los demas,
  // no el que todavia no tiene dueño.
  function subtaskMatchesOwnerFilter(subtask, owner) {
    const subtaskOwner = String(subtask?.owner || "").trim();
    if (!subtaskOwner) return true;
    return isSameSuitePerson(subtaskOwner, owner);
  }

  // Las fechas de cada tarea interna casi nunca se usan: viven plegadas a la
  // derecha y solo se abren desde el calendario de su fila.
  const openSubtaskDateIds = new Set();

  function subtaskDatesKey(parentTaskId, subtaskId) {
    return `${String(parentTaskId || "")}::${String(subtaskId || "")}`;
  }

  function subtaskDatesExpanded(parentTaskId, subtaskId) {
    return openSubtaskDateIds.has(subtaskDatesKey(parentTaskId, subtaskId));
  }

  function setSubtaskDatesExpanded(parentTaskId, subtaskId, expanded) {
    const key = subtaskDatesKey(parentTaskId, subtaskId);
    if (expanded) openSubtaskDateIds.add(key);
    else openSubtaskDateIds.delete(key);
  }

  // El deslizador del avance vive plegado: se abre con el reloj de su fila y se cierra con
  // el mismo reloj. Mientras está abierto no se redibuja el tablero, para no quitarlo de
  // debajo del dedo a media carrera.
  const openSubtaskProgressIds = new Set();

  function subtaskProgressExpanded(parentTaskId, subtaskId) {
    return openSubtaskProgressIds.has(subtaskDatesKey(parentTaskId, subtaskId));
  }

  // La casilla para pegar el enlace vive plegada: se abre con el «+» de su fila.
  const openSubtaskLinkIds = new Set();

  function subtaskLinksExpanded(parentTaskId, subtaskId) {
    return openSubtaskLinkIds.has(subtaskDatesKey(parentTaskId, subtaskId));
  }

  // La lista de hitos vive plegada: en la fila queda la pastilla con el avance («2/5»)
  // y el boton de la lista; los dos la abren. Al agregar un hito se queda abierta, que
  // es como se escribe una lista: uno detras de otro.
  const openSubtaskChecklistIds = new Set();

  function subtaskChecklistExpanded(parentTaskId, subtaskId) {
    return openSubtaskChecklistIds.has(subtaskDatesKey(parentTaskId, subtaskId));
  }

  // La casilla del enlace de un hito, con su propio «+». Solo una abierta a la vez por
  // hito, igual que la de la tarea interna.
  const openSubtaskChecklistLinkIds = new Set();

  function subtaskChecklistLinkKey(parentTaskId, subtaskId, itemId) {
    return `${subtaskDatesKey(parentTaskId, subtaskId)}::${String(itemId || "")}`;
  }

  function subtaskChecklistLinksExpanded(parentTaskId, subtaskId, itemId) {
    return openSubtaskChecklistLinkIds.has(subtaskChecklistLinkKey(parentTaskId, subtaskId, itemId));
  }

  // La casilla del seguimiento tambien vive plegada: se abre con el «+» que solo
  // aparece en las tareas internas ya terminadas.
  const openSubtaskFollowUpIds = new Set();

  function subtaskFollowUpExpanded(parentTaskId, subtaskId) {
    return openSubtaskFollowUpIds.has(subtaskDatesKey(parentTaskId, subtaskId));
  }

  // "09:00" se lee como "9:00 a. m.": la hora se guarda en 24 horas y se muestra como
  // la escribe el equipo.
  function subtaskTimeLabel(value) {
    const time = taskTimeInputValue(value);
    if (!time) return "";
    const [hours, minutes] = time.split(":").map(Number);
    const suffix = hours < 12 ? "a. m." : "p. m.";
    const hour12 = hours % 12 === 0 ? 12 : hours % 12;
    return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
  }

  function subtaskScheduleLabel(subtask) {
    const start = subtaskTimeLabel(subtask?.startTime);
    const end = subtaskTimeLabel(subtask?.endTime);
    if (start && end) return `${start} a ${end}`;
    if (start) return `Desde ${start}`;
    if (end) return `Hasta ${end}`;
    return "";
  }

  // La pastilla de las fechas, hermana de la del horario: «11/11/2026» cuando la tarea
  // empieza y termina el mismo dia, «11/11 al 13/11/2026» cuando dura varios.
  function subtaskDateRangeLabel(subtask) {
    const start = notifDayLabel(subtask?.startDate);
    const end = notifDayLabel(subtask?.endDate);
    if (start && end) {
      if (start === end) return start;
      return `${start.slice(-4) === end.slice(-4) ? start.slice(0, 5) : start} al ${end}`;
    }
    if (start) return `Desde ${start}`;
    if (end) return `Hasta ${end}`;
    return "";
  }

  // Con las cuatro casillas puestas, las dos pastillas ya dicen todo: los campos se pliegan
  // solos y queda el calendario de la fila para volver a abrirlos.
  function subtaskScheduleComplete(subtask) {
    return Boolean(subtask?.startDate && subtask?.endDate && subtask?.startTime && subtask?.endTime);
  }

  function subtaskDatesEditorDone(parentTaskId, subtaskId) {
    const { task } = findPendingTaskById(parentTaskId);
    if (!task) return;
    const subtask = pendingSubtasks(task).find((item) => item.id === subtaskId);
    if (subtaskScheduleComplete(subtask)) setSubtaskDatesExpanded(parentTaskId, subtaskId, false);
  }

  function subtaskDatesSummary(subtask) {
    const start = notifDayLabel(subtask?.startDate);
    const end = notifDayLabel(subtask?.endDate);
    const schedule = subtaskScheduleLabel(subtask);
    const dates = start && end ? `Del ${start} al ${end}` : start ? `Inicia el ${start}` : end ? `Termina el ${end}` : "";
    if (dates && schedule) return `${dates}, de ${schedule}`;
    if (dates) return dates;
    if (schedule) return `Horario: ${schedule}`;
    return "Sin fechas ni horario. Clic para ponerlos";
  }

  const api = {configurar, generatedTaskId, taskTombstones, pendingSubtaskStamp, mergePendingSubtaskLists, subtasksDoneByUserMap, taskDateInputValue, taskTimeInputValue, notifDayLabel, subtaskFollowUpErrorMessage, subtaskChecklistErrorMessage, subtaskChecklistLinkErrorMessage, subtaskLinkErrorMessage, subtaskDropDirection, TASK_SUBTASKS_INDEX, TASK_VIEW_INDEX, TASK_LIST_INDEX, PENDING_LIST_TITLE_LIMIT, pendingListIdFromTitle, normalizePendingList, pendingTaskList, PENDING_BOARD_VIEWS, PENDING_BOARD_VIEW_IDS, PENDING_WEEKDAY_TITLES, pendingDayTitle, isPendingDayTitle, pendingTaskStoredView, pendingTaskAutoView, pendingTaskView, subtaskCarriedFrom, legacySubtaskId, SUBTASK_LINK_SCHEMES, SUBTASK_LINKS_LIMIT, SUBTASK_LINK_LABEL_LIMIT, SUBTASK_FOLLOWUP_TITLE_LIMIT, SUBTASK_SYNC_TITLE_LIMIT, safeSubtaskLinkUrl, subtaskLinkLabelFromUrl, normalizeSubtaskLink, normalizeSubtaskLinks, subtaskLinks, SUBTASK_CHECKLIST_LIMIT, SUBTASK_CHECKLIST_TITLE_LIMIT, normalizeSubtaskChecklistItem, subtaskChecklistItemLinks, normalizeSubtaskChecklist, subtaskChecklist, subtaskChecklistDoneCount, isDailySubtask, subtaskDailyStamp, subtaskClaudeStamp, mergeSubtaskClaudeMark, SUBTASK_PROGRESS_STEP, SUBTASK_GAUGE_RADIUS, SUBTASK_GAUGE_LENGTH, normalizeSubtaskProgress, subtaskProgressStamp, mergeSubtaskProgressMark, normalizeSubtaskProgressBack, subtaskProgressLabel, subtaskGaugeTip, subtaskGaugeOffset, mergeSubtaskDailyMark, SUBTASK_DAILY_LOG_DAYS, normalizeSubtaskDailyLog, mergeSubtaskDailyLogs, subtaskDailyLog, normalizePendingSubtask, pendingSubtasks, pendingSubtaskBlocks, flattenPendingSubtaskBlocks, subtaskSyncId, collapsedSubtaskIds, subtasksExpanded, subtaskMatchesOwnerFilter, openSubtaskDateIds, subtaskDatesKey, subtaskDatesExpanded, setSubtaskDatesExpanded, openSubtaskProgressIds, subtaskProgressExpanded, openSubtaskLinkIds, subtaskLinksExpanded, openSubtaskChecklistIds, subtaskChecklistExpanded, openSubtaskChecklistLinkIds, subtaskChecklistLinkKey, subtaskChecklistLinksExpanded, openSubtaskFollowUpIds, subtaskFollowUpExpanded, subtaskTimeLabel, subtaskScheduleLabel, subtaskDateRangeLabel, subtaskScheduleComplete, subtaskDatesEditorDone, subtaskDatesSummary};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesSubtareas = api;
})(typeof window === 'undefined' ? globalThis : window);
