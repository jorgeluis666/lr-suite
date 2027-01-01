(function (root) {
  'use strict';

  // LR Suite · sincronización de la lista de pendientes
  //
  // Todo lo que habla con la base compartida de Supabase: conectar, suscribirse al canal en vivo,
  // sondear si hay algo nuevo, publicar lo que cambia aquí y guardar con reintentos. Veintiocho piezas,
  // 541 líneas, salidas del index en la vigesimonovena tanda.
  //
  // LO QUE NO SE TRAJO, Y POR QUÉ
  // Siete funciones de la misma familia se quedaron en el index porque REPINTAN LA PANTALLA:
  // applySharedPendingRow, applySharedLivePayload, applySharedTimerPayload, flushSharedPendingSave,
  // validateSharedPendingState y loadSharedPendingDb llaman a renderTasksIfActive o a
  // renderPresenceFromSync, y recoverSharedSession toca «state», el objeto del marco. Esa es la
  // frontera: lo que habla con Supabase se va, lo que dibuja se queda. Las siete llegan por configurar().
  //
  // LOS TRES OBJETOS QUE LLEGAN POR REFERENCIA
  // sincro, tablero y taskTimer se MUTAN, nunca se reasignan: por eso los dos lados ven siempre lo
  // mismo. Si algún día alguien les hace «sincro = {...}» aquí dentro, el index se queda mirando el
  // objeto viejo y nada avisa. Mutar sus campos, siempre; reasignarlos, nunca.
  //
  // LO QUE SE QUEDA DENTRO
  // sharedPendingInitializing, sharedPendingSaveTimer, sharedPendingRemoteDirty, sharedLiveRetryDelay
  // y sharedPendingResumeListenersReady son «let» que solo se tocan aquí. No se exportan a propósito:
  // una copia en el index sería una foto del valor de arranque que nunca se entera de nada.
  //
  // LO QUE EXPORTA
  // Diecinueve nombres que el index recupera —las cuatro claves SHARED_PENDING_*, ensureSharedPendingConnection,
  // connectSharedPendingUser, initSharedPendingLive, initSharedPendingDb, queueSharedPendingSave,
  // saveSharedPendingState, checkSharedPendingRemote, ensureSharedRealtimeAlive,
  // setupSharedPendingResumeListeners, recoverSharedPendingBackups, removeSharedChannelsByTopic,
  // updateSharedPendingHealth y los tres publishShared*— y ocho que hoy nadie de fuera llama, pero que
  // son la cara pública del módulo: replacePendingTaskListFromShared, waitForSharedPendingLibrary,
  // sharedPendingPayload, scheduleSharedLiveReconnect, subscribeSharedLiveChannel,
  // pullSharedPendingState, readSharedPendingStamp y publishSharedChangedPing.

  // DEPENDENCIAS IMPLÍCITAS — 33 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  //
  // Eran 13 antes de la tanda 60 y ahora son 33, en 10 módulos en vez de 5. No es que el archivo
  // empeorara: las veintiocho piezas que entraron ya tenían estas dependencias, pero vivían en el
  // index, donde nadie las contaba. La cuenta que sube es la cuenta que por fin se ve.
  // Para llevarse este archivo hay que llevarse también estos módulos:
  //   LRPendientesCronometro   TIMER_STORAGE_KEY (6 veces), taskTimerUiSignature (4 veces),
  //                            ensureTaskTimerInterval (3 veces), hasActiveTaskTimers (3 veces),
  //                            mergeTaskTimerSnapshot (3 veces), mergeTaskTombstones (3 veces),
  //                            stopTaskTimerIntervalIfIdle (3 veces), applyTaskTimerSnapshot,
  //                            mergeArchivedTaskTimer, mergedTaskTimerForSharedSave,
  //                            sharedTimerPayload
  //   LRAcceso                 getSuiteAccessSession (8 veces), panelSuite (8 veces),
  //                            suiteSessionDiagnostics (3 veces), suiteClockSkewWarning (2 veces),
  //                            cargarPerfilesSuite, clearLegacySuiteSession, suiteAuthStorage,
  //                            suiteUserForEmail
  //   LRPendientesFormato      isSharedAuthError (4 veces), sharedRowStamp (4 veces),
  //                            isSharedChannelDown, isStorageCapacityError
  //   LRPendientesLista        saveLocalPendingBackup (2 veces), mergePendingPresence,
  //                            PENDING_BACKUP_VALIDATION_MS
  //   LRPendientesCompletadas  loadArchivedCompletedTasks, recoverLegacyCompletedTasks
  //   LRIdentidad              currentSuiteUserName (2 veces)
  //   LRSupabase               ensureSharedPendingClient (6 veces)
  //   LRAnuncios               loadPrivateAds
  //   LRPendientesTableroPantalla renderTasksIfActive (6 veces)
  //   LRPendientesSubtareas    taskTombstones

  let mergePendingTaskLists = () => {};
  // El estado de la sincronización: veinte campos, de «disponible» a «ultimoVistoRemoto». Llega por
  // referencia y se MUTA, nunca se reasigna: eso es lo que hace que los dos lados vean lo mismo.
  let sincro = {};
  let updatePendingSyncStatusDom = () => {};
  let motivoSinLibreria = () => {};
  // El tablero: tareas, completadas y version. También por referencia y también se muta.
  let tablero = {};
  // Quién soy en el canal: un texto con Math.random() que el index fabrica al arrancar. Sirve para
  // no aplicarse a uno mismo lo que uno acaba de publicar.
  let pendingSyncSourceId = '';
  // El cronómetro, igual: el módulo escribe propiedades suyas, no la variable.
  let taskTimer = {};
  let applyPresenceSyncPayload = () => {};
  let applyAssignmentNotificationPayload = () => {};
  let currentPendingPresenceEntry = () => {};
  let writePendingPresence = () => {};
  let rememberTaskFieldSignatures = () => {};
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  let TASKS_STORAGE_KEY = '';      // claves del localStorage, no listas
  let mergeCompletedTaskHistory = () => {};
  let COMPLETED_STORAGE_KEY = '';
  let alAbrirLaBaseCompartida = [];  // lista de arranques, no función

  let state = {active: "", taskMonth: ""};
  let panelClientes = {};
  let PRESENCE_STORAGE_KEY = "";
  let renderPresenceFromSync = () => {};
  let ensureTaskIds = () => {};
  let ensureTaskStartDates = () => {};
  let persistTaskStateVersion = () => {};
  let showLiveActivity = () => {};
  let updateTaskTimerDom = () => {};
  let applyTaskSyncPayload = () => {};
  let loadClientesPrivados = () => {};
  let loadClientesCarpetas = () => {};
  let render = () => {};
  let saveTaskState = () => {};
  let refreshTaskStateFromStorage = () => {};
  let pruneTaskTombstones = () => {};

  function configurar(deps) {
    if (deps.mergePendingTaskLists !== undefined) mergePendingTaskLists = deps.mergePendingTaskLists;
    if (deps.sincro !== undefined) sincro = deps.sincro;
    if (deps.updatePendingSyncStatusDom !== undefined) updatePendingSyncStatusDom = deps.updatePendingSyncStatusDom;
    if (deps.motivoSinLibreria !== undefined) motivoSinLibreria = deps.motivoSinLibreria;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.pendingSyncSourceId !== undefined) pendingSyncSourceId = deps.pendingSyncSourceId;
    if (deps.taskTimer !== undefined) taskTimer = deps.taskTimer;
    if (deps.applyPresenceSyncPayload !== undefined) applyPresenceSyncPayload = deps.applyPresenceSyncPayload;
    if (deps.applyAssignmentNotificationPayload !== undefined) applyAssignmentNotificationPayload = deps.applyAssignmentNotificationPayload;
    if (deps.currentPendingPresenceEntry !== undefined) currentPendingPresenceEntry = deps.currentPendingPresenceEntry;
    if (deps.writePendingPresence !== undefined) writePendingPresence = deps.writePendingPresence;
    if (deps.rememberTaskFieldSignatures !== undefined) rememberTaskFieldSignatures = deps.rememberTaskFieldSignatures;
    if (deps.TASKS_STORAGE_KEY !== undefined) TASKS_STORAGE_KEY = deps.TASKS_STORAGE_KEY;
    if (deps.mergeCompletedTaskHistory !== undefined) mergeCompletedTaskHistory = deps.mergeCompletedTaskHistory;
    if (deps.COMPLETED_STORAGE_KEY !== undefined) COMPLETED_STORAGE_KEY = deps.COMPLETED_STORAGE_KEY;
    if (deps.alAbrirLaBaseCompartida !== undefined) alAbrirLaBaseCompartida = deps.alAbrirLaBaseCompartida;
    if (deps.state !== undefined) state = deps.state;
    if (deps.panelClientes !== undefined) panelClientes = deps.panelClientes;
    if (deps.PRESENCE_STORAGE_KEY !== undefined) PRESENCE_STORAGE_KEY = deps.PRESENCE_STORAGE_KEY;
    if (deps.renderPresenceFromSync !== undefined) renderPresenceFromSync = deps.renderPresenceFromSync;
    if (deps.ensureTaskIds !== undefined) ensureTaskIds = deps.ensureTaskIds;
    if (deps.ensureTaskStartDates !== undefined) ensureTaskStartDates = deps.ensureTaskStartDates;
    if (deps.persistTaskStateVersion !== undefined) persistTaskStateVersion = deps.persistTaskStateVersion;
    if (deps.showLiveActivity !== undefined) showLiveActivity = deps.showLiveActivity;
    if (deps.updateTaskTimerDom !== undefined) updateTaskTimerDom = deps.updateTaskTimerDom;
    if (deps.applyTaskSyncPayload !== undefined) applyTaskSyncPayload = deps.applyTaskSyncPayload;
    if (deps.loadClientesPrivados !== undefined) loadClientesPrivados = deps.loadClientesPrivados;
    if (deps.loadClientesCarpetas !== undefined) loadClientesCarpetas = deps.loadClientesCarpetas;
    if (deps.render !== undefined) render = deps.render;
    if (deps.saveTaskState !== undefined) saveTaskState = deps.saveTaskState;
    if (deps.refreshTaskStateFromStorage !== undefined) refreshTaskStateFromStorage = deps.refreshTaskStateFromStorage;
    if (deps.pruneTaskTombstones !== undefined) pruneTaskTombstones = deps.pruneTaskTombstones;
  }

  const SHARED_PENDING_APP_ID = "lr-suite-pending";

  const SHARED_PENDING_TABLE = "lr_suite_pending_state";

  const SHARED_PENDING_HISTORY_TABLE = "lr_suite_pending_history";

  const SHARED_PENDING_BACKUP_TABLE = "lr_suite_pending_backups";

  let sharedPendingInitializing = false;

  let sharedPendingSaveTimer = null;

  // Llegó un aviso de cambio con la pestaña oculta y no se consultó nada: hay algo que mirar
  // al volver. Lo pone el aviso «changed» y lo limpia el listener de reanudación.
  let sharedPendingRemoteDirty = false;

  let sharedLiveRetryDelay = 1000;

  let sharedPendingResumeListenersReady = false;

  function replacePendingTaskListFromShared(source) {
    return mergePendingTaskLists(Array.isArray(source) ? source : []);
  }

  function updateSharedPendingHealth(patch = {}) {
    sincro.salud = {
      ...sincro.salud,
      checkedAt: Date.now(),
      ...patch
    };
    updatePendingSyncStatusDom();
  }

  // Los scripts de la cabecera se resuelven antes de que corra este: para cuando alguien
  // pregunta, la librería está o no está, y esperar no la trae. Antes se esperaban 10 s en
  // balde y recién entonces aparecía un mensaje que no decía qué había fallado.
  async function waitForSharedPendingLibrary() {
    return !motivoSinLibreria();
  }

  async function ensureSharedPendingConnection() {
    if (sincro.disponible && sincro.cliente) return true;

    const motivo = motivoSinLibreria();
    if (motivo) {
      sincro.error = motivo;
      sincro.estado = "local";
      updateSharedPendingHealth({ readOk: false, storageOk: false, writeOk: false });
      return false;
    }

    if (sharedPendingInitializing) {
      const startedAt = Date.now();
      while (sharedPendingInitializing && Date.now() - startedAt < 10000) {
        await new Promise((resolve) => window.setTimeout(resolve, 200));
      }
      if (sincro.disponible && sincro.cliente) return true;
    }

    await initSharedPendingDb();
    return Boolean(sincro.disponible && sincro.cliente);
  }

  async function connectSharedPendingUser() {
    await waitForSharedPendingLibrary();
    if (!ensureSharedPendingClient()) return false;
    sincro.disponible = false;
    await initSharedPendingDb();
    return sincro.disponible;
  }

  function sharedPendingPayload(overrides = {}) {
    return {
      app_id: SHARED_PENDING_APP_ID,
      actor_name: currentSuiteUserName(),
      completed_tasks: overrides.completedTasks || tablero.completadas,
      // La presencia ya no viaja en la fila. Viaja por broadcast, que es instantáneo y no se
      // cobra: meterla aquí hacía que cada guardado la subiera y cada lectura la bajara otra
      // vez, dentro del mismo paquete que el tablero entero. El primer guardado vacía la
      // columna; quien entre después verá a los demás con el siguiente latido.
      presence: {},
      source_id: pendingSyncSourceId,
      state_version: tablero.version || 0,
      task_timer: overrides.taskTimer || taskTimer,
      tasks: tablero.tareas,
      updated_at: new Date().toISOString()
    };
  }

  function publishSharedTimerState() {
    if (!sincro.canal || !sincro.suscrito || sincro.aplicando) return;
    sincro.canal.send({
      event: "timer",
      payload: sharedTimerPayload(),
      type: "broadcast"
    });
  }

  function publishSharedPresence(entry) {
    if (!sincro.canal || !sincro.suscrito || !entry?.id) return;
    sincro.canal.send({
      event: "presence",
      payload: {
        entry,
        sourceId: pendingSyncSourceId,
        updatedAt: Date.now()
      },
      type: "broadcast"
    });
  }

  function publishSharedAssignment(notice) {
    if (!sincro.canal || !sincro.suscrito || !notice?.id) return;
    sincro.canal.send({
      event: "assignment",
      payload: {
        notice,
        sourceId: pendingSyncSourceId,
        updatedAt: Date.now()
      },
      type: "broadcast"
    });
  }

  function initSharedPendingLive() {
    if (sincro.listo) return;
    // El canal es privado (Realtime Authorization): sin sesion de Supabase no se puede unir.
    if (!getSuiteAccessSession()) return;
    const client = ensureSharedPendingClient();
    if (!client) return;
    sincro.listo = true;
    setupSharedPendingResumeListeners();
    subscribeSharedLiveChannel();
  }

  // Quita el canal del cliente aunque su unsubscribe falle: si queda en la lista, client.channel()
  // con el mismo nombre devuelve el canal roto y subscribe() lanza "tried to subscribe multiple times".
  async function removeSharedChannelsByTopic(client, name) {
    const topic = `realtime:${name}`;
    const stale = client.getChannels().filter((channel) => channel.topic === topic);
    for (const channel of stale) {
      try {
        await client.removeChannel(channel);
      } catch {
        // Se fuerza abajo.
      }
      if (client.getChannels().includes(channel)) {
        try {
          channel.teardown();
        } catch {
          // Se quita a mano abajo.
        }
        if (client.getChannels().includes(channel)) client.realtime?._remove?.(channel);
      }
    }
  }

  function scheduleSharedLiveReconnect() {
    if (sincro.reconexionTimer || !sincro.listo || !getSuiteAccessSession()) return;
    const delay = sharedLiveRetryDelay;
    sharedLiveRetryDelay = Math.min(sharedLiveRetryDelay * 2, 30000);
    sincro.reconexionTimer = window.setTimeout(() => {
      sincro.reconexionTimer = null;
      subscribeSharedLiveChannel();
    }, delay);
  }

  async function subscribeSharedLiveChannel() {
    const client = ensureSharedPendingClient();
    if (!client || !sincro.listo || !getSuiteAccessSession()) return;
    window.clearTimeout(sincro.reconexionTimer);
    sincro.reconexionTimer = null;
    sincro.canal = null;
    sincro.suscrito = false;
    await removeSharedChannelsByTopic(client, "lr-suite-pending-live");
    // El canal es privado: Realtime tiene que llevar el JWT vigente del usuario, no el anon key.
    try {
      await client.realtime.setAuth();
    } catch {
      // Si falla, el join da CHANNEL_ERROR y se reintenta.
    }
    // Otra llamada pudo crear el canal mientras se esperaba arriba.
    if (sincro.canal || !sincro.listo || !getSuiteAccessSession()) return;
    const channel = client.channel("lr-suite-pending-live", {
      config: {
        // Antes era publico: cualquiera con la anon key podia escuchar el estado de las tareas y
        // enviar eventos "state" que los navegadores aplicaban y guardaban.
        private: true,
        broadcast: {
          self: false
        }
      }
    });
    sincro.canal = channel;
    channel
      .on("broadcast", { event: "state" }, (event) => applySharedLivePayload(event.payload))
      .on("broadcast", { event: "timer" }, (event) => applySharedTimerPayload(event.payload))
      .on("broadcast", { event: "changed" }, (event) => {
        if (event.payload?.sourceId === pendingSyncSourceId) return;
        // Con la pestaña en segundo plano no se consulta nada: se anota y se revisa al
        // volver. Una pestaña abierta y olvidada iba al servidor por cada cambio ajeno.
        if (document.visibilityState === "hidden") {
          sharedPendingRemoteDirty = true;
          return;
        }
        // Primero la consulta minima de updated_at: si ya se tiene esa version no se baja nada.
        checkSharedPendingRemote();
      })
      .on("broadcast", { event: "presence" }, (event) => applyPresenceSyncPayload(event.payload))
      .on("broadcast", { event: "assignment" }, (event) => applyAssignmentNotificationPayload(event.payload))
      .subscribe((status) => {
        // Estados de un canal ya reemplazado (o cerrado al salir) no deben tocar el actual.
        if (channel !== sincro.canal) return;
        sincro.suscrito = status === "SUBSCRIBED";
        if (status === "SUBSCRIBED") {
          sharedLiveRetryDelay = 1000;
          sincro.estado = sincro.disponible ? "shared" : "live";
          publishPresenceSync(currentPendingPresenceEntry());
          // Lo guardado antes de tener el canal listo (la subida inicial al entrar) no se aviso:
          // el otro navegador revisa updated_at (consulta minima) y baja la fila solo si cambio.
          publishSharedChangedPing();
          // Lo que cambio mientras el canal estuvo caido no llega por broadcast: se revisa la BBDD.
          checkSharedPendingRemote();
        } else if (isSharedChannelDown(status)) {
          scheduleSharedLiveReconnect();
        }
      });
  }

  async function pullSharedPendingState() {
    if (!sincro.disponible || !sincro.cliente) return;
    if (sincro.bajando) {
      // Llego otro aviso durante la lectura: se lee de nuevo al terminar para no quedarse con
      // la version de antes de ese cambio.
      sincro.bajarOtraVez = true;
      return;
    }
    sincro.bajando = true;
    sincro.bajarOtraVez = false;
    try {
      const { data, error } = await sincro.cliente
        .from(SHARED_PENDING_TABLE)
        .select("tasks,completed_tasks,task_timer,actor_name,state_version,updated_at")
        .eq("app_id", SHARED_PENDING_APP_ID)
        .maybeSingle();
      if (error) {
        if (isSharedAuthError(error)) recoverSharedSession(error);
        updateSharedPendingHealth({ readOk: false });
        return;
      }
      updateSharedPendingHealth({ readOk: true, lastReadAt: Date.now() });
      if (!data) return;
      // source_id propio no se descarta aqui: la fila puede traer cambios del otro usuario
      // fusionados despues de nuestra ultima escritura.
      // La marca se guarda solo si la fila se aplicó: antes se guardaba primero, así que una
      // fila que falló quedaba dada por vista y no se reintentaba hasta el siguiente cambio
      // ajeno.
      if (applySharedPendingRow({ ...data, source_id: "shared-pull" }) !== false) {
        sincro.ultimoVistoRemoto = sharedRowStamp(data);
      }
    } finally {
      sincro.bajando = false;
      if (sincro.bajarOtraVez) pullSharedPendingState();
    }
  }

  // Consulta barata: solo updated_at (unos bytes). Si la fila no cambio, no se baja nada mas.
  async function readSharedPendingStamp() {
    const { data, error } = await sincro.cliente
      .from(SHARED_PENDING_TABLE)
      .select("updated_at")
      .eq("app_id", SHARED_PENDING_APP_ID)
      .maybeSingle();
    if (error) {
      if (isSharedAuthError(error)) recoverSharedSession(error);
      return { error };
    }
    return { stamp: sharedRowStamp(data) };
  }

  async function checkSharedPendingRemote() {
    if (!sincro.disponible || !sincro.cliente) return;
    const { stamp, error } = await readSharedPendingStamp();
    if (error) {
      updateSharedPendingHealth({ readOk: false });
      return;
    }
    sincro.ultimaComprobacion = Date.now();
    updateSharedPendingHealth({ readOk: true, lastReadAt: Date.now() });
    if (stamp && stamp !== sincro.ultimoVistoRemoto) await pullSharedPendingState();
  }

  // Aviso liviano "hay cambios en la BBDD" despues de cada guardado. El evento "state" lleva el
  // tablero completo y Supabase descarta en silencio los mensajes que pasan su limite de tamaño;
  // este no depende del tamaño: quien lo recibe lee la fila al instante.
  function publishSharedChangedPing() {
    if (!sincro.canal || !sincro.suscrito) return;
    sincro.canal.send({
      event: "changed",
      payload: {
        sourceId: pendingSyncSourceId,
        stateVersion: tablero.version || 0
      },
      type: "broadcast"
    });
  }

  function ensureSharedRealtimeAlive() {
    if (!getSuiteAccessSession()) return;
    if (sincro.listo && !sincro.suscrito && !sincro.reconexionTimer) subscribeSharedLiveChannel();
  }

  // Al volver a la pestaña o recuperar internet: los timers estaban frenados por el navegador y el
  // socket pudo haberse caido. Se revisan los canales y se trae el estado actual.
  function setupSharedPendingResumeListeners() {
    if (sharedPendingResumeListenersReady) return;
    sharedPendingResumeListenersReady = true;
    const resume = () => {
      if (document.visibilityState === "hidden") return;
      ensureSharedRealtimeAlive();
      checkSharedPendingRemote();
      sharedPendingRemoteDirty = false;
      // Al volver hay que decir «sigo aquí» de inmediato: el latido se detuvo mientras la
      // pestaña estaba oculta y para los demás ya habríamos caducado.
      writePendingPresence(null, { latido: true });
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
  }

  async function saveSharedPendingState() {
    if (!sincro.disponible || !sincro.cliente || sincro.aplicando) return;
    sincro.error = "";
    let nextTaskTimer = taskTimer;
    // Antes de escribir hay que fusionar lo que el otro usuario haya guardado. Primero se consulta
    // solo updated_at: si la fila no cambio desde la ultima vez, no se baja el tablero completo.
    const { stamp: remoteStamp, error: stampError } = await readSharedPendingStamp();
    let data = null;
    let readError = stampError || null;
    if (!readError && (!remoteStamp || remoteStamp !== sincro.ultimoVistoRemoto)) {
      const result = await sincro.cliente
        .from(SHARED_PENDING_TABLE)
        .select("tasks,completed_tasks,task_timer")
        .eq("app_id", SHARED_PENDING_APP_ID)
        .maybeSingle();
      data = result.data;
      readError = result.error;
    }
    if (readError) {
      sincro.error = readError.message;
      sincro.estado = readError.code === "PGRST205" ? "missing" : "error";
      updateSharedPendingHealth({
        readOk: false,
        storageOk: false,
        writeOk: false
      });
      console.warn("No se pudo leer pendientes compartidos antes de sincronizar:", readError.message);
      return;
    }
    updateSharedPendingHealth({ readOk: true, lastReadAt: Date.now() });
    mergeTaskTombstones(data?.task_timer?.tombstonesById);
    if (Array.isArray(data?.tasks)) {
      tablero.tareas = mergePendingTaskLists(tablero.tareas, data.tasks);
      rememberTaskFieldSignatures();
      writeStoredJson(TASKS_STORAGE_KEY, tablero.tareas);
    }
    if (Array.isArray(data?.completed_tasks)) {
      tablero.completadas = mergeCompletedTaskHistory(tablero.completadas, data.completed_tasks);
      writeStoredJson(COMPLETED_STORAGE_KEY, tablero.completadas);
    }
    if (data?.task_timer && typeof data.task_timer === "object") {
      nextTaskTimer = mergedTaskTimerForSharedSave(data.task_timer);
      applyTaskTimerSnapshot(nextTaskTimer);
      writeStoredJson(TIMER_STORAGE_KEY, taskTimer);
    }
    const payload = sharedPendingPayload({ taskTimer: nextTaskTimer });
    const { error } = await sincro.cliente
      .from(SHARED_PENDING_TABLE)
      .upsert(payload, { onConflict: "app_id" });
    if (error) {
      if (isSharedAuthError(error)) recoverSharedSession(error);
      sincro.error = error.message;
      sincro.estado = isStorageCapacityError(error) ? "storage" : error.code === "PGRST205" ? "missing" : "error";
      updateSharedPendingHealth({
        storageOk: false,
        writeOk: false
      });
      console.warn("No se pudo sincronizar pendientes compartidos:", error.message);
      return;
    }
    sincro.error = "";
    sincro.estado = "shared";
    sincro.ultimoVistoRemoto = sharedRowStamp(payload);
    publishSharedChangedPing();
    updateSharedPendingHealth({
      lastWriteAt: Date.now(),
      storageOk: true,
      writeOk: true
    });
    // Aqui el navegador hacia su propia copia en lr_suite_pending_backups. Sobraba: el trigger
    // backup_lr_suite_pending_state() de la BBDD ya guarda una en cada cambio de la fila
    // (reason "trigger-bbdd"), asi que cada guardado dejaba dos filas casi iguales. Ademas, si el
    // tablero no habia cambiado, la clave se repetia y Postgres devolvia 23505: un 409 en la
    // consola en cada arranque. La recuperacion sigue leyendo esa tabla; solo dejo de escribirla.
  }

  // Los respaldos los escribe la BBDD, no el navegador (ver saveSharedPendingState). Aqui solo
  // se leen, cuando el tablero local se quedo vacio y hay que rearmarlo.
  async function recoverSharedPendingBackups() {
    if (!sincro.disponible || !sincro.cliente) return false;
    const { data, error } = await sincro.cliente
      .from(SHARED_PENDING_BACKUP_TABLE)
      .select("tasks,completed_tasks,task_timer,state_version")
      .eq("app_id", SHARED_PENDING_APP_ID)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) {
      if (error.code !== "PGRST205" && error.code !== "42P01") {
        console.warn("No se pudieron validar los backups de pendientes:", error.message);
      }
      return false;
    }
    const previousState = JSON.stringify([tablero.tareas, tablero.completadas, taskTimer]);
    (data || []).forEach((backup) => {
      mergeArchivedTaskTimer(backup?.task_timer);
    });
    tablero.tareas = mergePendingTaskLists(tablero.tareas, ...(data || []).map((backup) => backup.tasks));
    rememberTaskFieldSignatures();
    tablero.completadas = mergeCompletedTaskHistory(
      tablero.completadas,
      ...(data || []).map((backup) => backup.completed_tasks)
    );
    writeStoredJson(TASKS_STORAGE_KEY, tablero.tareas);
    writeStoredJson(COMPLETED_STORAGE_KEY, tablero.completadas);
    writeStoredJson(TIMER_STORAGE_KEY, taskTimer);
    return previousState !== JSON.stringify([tablero.tareas, tablero.completadas, taskTimer]);
  }

  // Los demas navegadores se enteran por el aviso "changed" que se envia despues de guardar. Antes
  // ademas se mandaba el tablero completo por Realtime en cada cambio (y la fila entera llegaba otra
  // vez por postgres_changes): eso agoto la cuota de trafico de salida del plan de Supabase.
  function queueSharedPendingSave() {
    if (sincro.aplicando) return;
    sincro.guardadoPendiente = true;
    window.clearTimeout(sharedPendingSaveTimer);
    window.clearTimeout(sincro.reintentoTimer);
    sincro.reintentoTimer = null;
    sharedPendingSaveTimer = window.setTimeout(flushSharedPendingSave, 250);
    updatePendingSyncStatusDom();
  }

  async function initSharedPendingDb() {
    if (sincro.disponible || sharedPendingInitializing) return;
    // Sin sesion no se lee ni se escribe la BBDD compartida: antes cualquier visitante de la pagina
    // se conectaba como anonimo y podia sobrescribir los pendientes con su copia local.
    if (!getSuiteAccessSession()) {
      sincro.estado = "local";
      return;
    }
    sharedPendingInitializing = true;
    try {
      await loadSharedPendingDb();
    } finally {
      // Antes, un error a mitad de camino dejaba esto en true para siempre y la BBDD no volvia a conectarse.
      sharedPendingInitializing = false;
      // Va en el finally a propósito: aunque la carga falle, lo que esté apuntado arranca
      // igual con la copia local de este navegador, que es mejor que no hacer nada al abrir
      // la app. Quién está apuntado lo dice cada módulo, no Pendientes.
      for (const arranque of alAbrirLaBaseCompartida) arranque();
    }
  }

  // ----------------------------------------------------------------------------------------
  // La tanda 60: las veintiocho piezas que la vigesimonovena dejó en el index «porque repintan
  // la pantalla». Aquella frontera tenía sentido entonces, cuando las pantallas vivían en el
  // index; hoy son módulos, así que ya no hay nada que separar. Con ellas vienen los seis «let»
  // que se reasignan y las seis constantes de canal: solo los tocaba este grupo.

  const ASSIGNMENT_SYNC_EVENT_KEY = "lr-suite-standalone-assignment-sync-event-v1";

  const ASSIGNMENT_SYNC_CHANNEL = "lr-suite-pending-assignment-v1";

  const PRESENCE_SYNC_EVENT_KEY = "lr-suite-standalone-presence-sync-event-v1";

  const PRESENCE_SYNC_CHANNEL = "lr-suite-pending-presence-v1";

  const TASK_SYNC_EVENT_KEY = "lr-suite-standalone-task-sync-event-v1";

  const TASK_SYNC_CHANNEL = "lr-suite-pending-sync-v1";

  let taskSyncChannel = null;

  let taskSyncReady = false;

  let assignmentSyncChannel = null;

  let presenceSyncChannel = null;

  // La copia completa del tablero que se dejaba en localStorage para avisar a las otras pestañas.
  // Con BroadcastChannel el aviso ya viaja por el canal, así que esa copia era el mismo mensaje
  // entregado dos veces y ocupando espacio. Sin canal (navegadores muy viejos) sigue siendo el
  // único aviso y no se toca.
  function retirarCopiaDeSincronizacion() {
    if (!("BroadcastChannel" in window)) return;
    try {
      localStorage.removeItem(TASK_SYNC_EVENT_KEY);
    } catch {
      // Sin acceso al almacenamiento no hay nada que borrar.
    }
  }

  function hasStoredSupabaseToken() {
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        if (/^sb-.*-auth-token$/.test(localStorage.key(index) || "")) return true;
      }
    } catch {
      // Sin localStorage se mira la cookie.
    }
    return /(?:^|;\s*)lrs_sb[-_][^=]*_0=/.test(document.cookie);
  }

  async function restoreSuiteAccessSession() {
    clearLegacySuiteSession();
    const motivo = motivoSinLibreria();
    if (motivo) {
      // Sin esto se volvía a la portada sin una palabra, y parecía una sesión caída.
      state.suiteAccessError = motivo;
      return;
    }
    const client = ensureSharedPendingClient();
    if (!client) return;
    let { data } = await client.auth.getSession();
    if (!data?.session && hasStoredSupabaseToken()) {
      // Hay token guardado pero no se pudo leer/renovar a la primera (red lenta al refrescar con
      // F5): se reintenta antes de mandar al login.
      await new Promise((resolve) => window.setTimeout(resolve, 1200));
      ({ data } = await client.auth.getSession());
    }
    // Última red: supabase-js dice "sin sesión" pero nuestro almacenamiento sí la tiene (copia en
    // localStorage o cookie). Se la devolvemos con setSession, que renueva el token si hace falta.
    let recuperadaDeCopia = "";
    if (!data?.session && hasStoredSupabaseToken()) {
      try {
        const copia = JSON.parse(suiteAuthStorage.getItem(client.auth.storageKey) || "null");
        if (copia?.access_token && copia?.refresh_token) {
          const { data: recuperada, error: errorCopia } = await client.auth.setSession({
            access_token: copia.access_token,
            refresh_token: copia.refresh_token
          });
          if (recuperada?.session) {
            data = recuperada;
            recuperadaDeCopia = "recuperada";
          } else {
            recuperadaDeCopia = `copia rechazada: ${errorCopia?.status || ""} ${errorCopia?.code || errorCopia?.message || ""}`.trim();
          }
        } else {
          recuperadaDeCopia = "copia sin tokens";
        }
      } catch (errorCopia) {
        recuperadaDeCopia = `copia ilegible: ${errorCopia?.message || errorCopia}`;
      }
    }
    // Los permisos de esta sesión se releen en cada arranque: si el superadmin le quitó un
    // módulo a alguien, su siguiente recarga ya no lo tiene.
    const email = data?.session?.user?.email || "";
    const perfiles = email ? await cargarPerfilesSuite(email) : "";
    const user = suiteUserForEmail(email);
    // Si volvemos al login teniendo token guardado, que el aviso diga por qué en vez de callar.
    if (!user && !state.suiteAccessError && (email || hasStoredSupabaseToken())) {
      state.suiteAccessError =
        `No se pudo restaurar tu sesión tras recargar. [${email ? `sesion si · perfiles ${perfiles || "?"}` : "sesion no"}` +
        `${recuperadaDeCopia ? ` · ${recuperadaDeCopia}` : ""} · ${suiteSessionDiagnostics(Boolean(email))}]`;
    }
    if (email && !user && perfiles === "baja") {
      // Lo dice la BBDD, no un silencio: se cierra la sesión y se explica, en vez de devolver a
      // la portada sin una palabra y con la sesión todavía abierta.
      state.suiteAccessError = "Tu cuenta ya no tiene acceso a LR Suite.";
      try { await client.auth.signOut({ scope: "local" }); } catch (error) { /* ya da igual */ }
    }
    panelSuite.accessSession = user ? user.key : "";
    if (panelSuite.accessSession) {
      initSharedPendingLive();
      // Nadie espera esta promesa: sin el catch, un fallo quedaba solo en la consola y
      // Pendientes se quedaba en local sin decir por qué.
      connectSharedPendingUser().catch((error) => {
        console.warn("No se pudo conectar Pendientes al arrancar:", error);
        sincro.estado = "error";
        sincro.error = sincro.error || (error?.message || String(error));
      });
      // Cotizaciones y P&G ya no: se piden al abrir su módulo.
      loadClientesPrivados();
      loadClientesCarpetas();
      loadPrivateAds();
    }
    client.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_OUT" && session) return;
      if (!panelSuite.accessSession) return;
      panelSuite.accessSession = "";
      panelClientes.ingresos = [];
      // Cierre que no pidio el usuario (Supabase no pudo renovar la sesion): antes volvia al login
      // sin explicar nada.
      if (!state.suiteAccessError) {
        const clockWarning = suiteClockSkewWarning();
        state.suiteAccessError = `${clockWarning || "Tu sesión se cerró. Vuelve a entrar."} [${suiteSessionDiagnostics(false)}]`;
      }
      render();
    });
  }

  function taskSyncPayload() {
    pruneTaskTombstones();
    return {
      actorName: currentSuiteUserName(),
      completedTasks: tablero.completadas,
      sourceId: pendingSyncSourceId,
      stateVersion: tablero.version || 0,
      taskTimer,
      tombstonesById: taskTombstones(),
      tasks: tablero.tareas,
      updatedAt: Date.now()
    };
  }

  // El aviso a las otras pestañas va por BroadcastChannel, con el estado entero (lápidas y versión
  // incluidas). Solo sin canal se usa la copia en localStorage, cuyo evento «storage» hace de
  // aviso. Las otras pestañas reciben además el evento de las claves del tablero que se acaban
  // de escribir, como siempre.
  function publishTaskSync() {
    const payload = taskSyncPayload();
    if (taskSyncChannel) {
      taskSyncChannel.postMessage(payload);
      return;
    }
    try {
      localStorage.setItem(TASK_SYNC_EVENT_KEY, JSON.stringify(payload));
    } catch {
      // La suite debe seguir funcionando aunque el navegador limite eventos de storage.
    }
  }

  function applySharedPendingRow(row) {
    if (!row || row.source_id === pendingSyncSourceId) return;
    const previousTasksSignature = JSON.stringify([tablero.tareas, tablero.completadas]);
    const incomingVersion = Number(row.state_version ?? (row.updated_at ? new Date(row.updated_at).getTime() : 0));
    mergeTaskTombstones(row.task_timer?.tombstonesById);
    const isNewer = !tablero.version || incomingVersion >= tablero.version;
    // Mientras esta bandera esté en true no se sube nada a Supabase ni se marcan las ediciones
    // locales. Sin el finally, cualquier error aquí dentro —el navegador lleno era el caso
    // real— la dejaba trabada: la pestaña seguía diciendo «BBDD verificada» y lo que el usuario
    // escribía ya no salía de su navegador.
    sincro.aplicando = true;
    let normalizedStartDates = false;
    try {
      if (JSON.stringify(tablero.tareas) !== JSON.stringify(row.tasks || [])) {
        saveLocalPendingBackup("antes-de-aplicar-bbdd");
      }
      tablero.tareas = isNewer ? mergePendingTaskLists(row.tasks, tablero.tareas) : mergePendingTaskLists(tablero.tareas, row.tasks);
      rememberTaskFieldSignatures();
      tablero.completadas = mergeCompletedTaskHistory(tablero.completadas, row.completed_tasks);
      if (isNewer && row.task_timer && typeof row.task_timer === "object") {
        mergeTaskTimerSnapshot(row.task_timer, {
          actorName: row.actor_name,
          updatedAt: incomingVersion
        });
      }
      ensureTaskIds();
      normalizedStartDates = ensureTaskStartDates();
      tablero.version = normalizedStartDates ? Date.now() : Math.max(tablero.version, incomingVersion || 0);
      persistTaskStateVersion();
      writeStoredJson(TASKS_STORAGE_KEY, tablero.tareas);
      writeStoredJson(COMPLETED_STORAGE_KEY, tablero.completadas);
      writeStoredJson(TIMER_STORAGE_KEY, taskTimer);
    } catch (error) {
      console.warn("No se pudo aplicar la copia remota de pendientes.", error);
      sincro.error = "No se pudo aplicar la copia remota: " + (error?.message || error);
      // Se avisa devolviendo false, no lanzando: quien llama decide si reintenta la fila, y el
      // resto de la carga inicial sigue adelante.
      return false;
    } finally {
      sincro.aplicando = false;
    }
    if (normalizedStartDates) queueSharedPendingSave();
    if (hasActiveTaskTimers()) ensureTaskTimerInterval();
    else stopTaskTimerIntervalIfIdle();
    publishTaskSync();
    if (previousTasksSignature !== JSON.stringify([tablero.tareas, tablero.completadas])) {
      showLiveActivity(`${row.actor_name || "Otro usuario"} actualizó pendientes.`);
    }
    renderTasksIfActive();
    return true;
  }

  function applySharedLivePayload(payload) {
    if (!payload || payload.sourceId === pendingSyncSourceId) return;
    if (!Array.isArray(payload.tasks) || !Array.isArray(payload.completedTasks)) return;
    const incomingVersion = Number(payload.stateVersion ?? payload.updatedAt ?? 0);
    mergeTaskTombstones(payload.tombstonesById, payload.taskTimer?.tombstonesById);
    const isNewer = !tablero.version || incomingVersion >= tablero.version;
    sincro.ultimoEstado = Math.max(sincro.ultimoEstado, incomingVersion || Number(payload.updatedAt || 0));
    const previousTasksSignature = JSON.stringify([tablero.tareas, tablero.completadas]);
    const previousTimerUiSignature = taskTimerUiSignature();
    // Mismo blindaje que en applySharedPendingRow, por la misma razón.
    sincro.aplicando = true;
    let normalizedStartDates = false;
    try {
      if (JSON.stringify(tablero.tareas) !== JSON.stringify(payload.tasks || [])) {
        saveLocalPendingBackup("antes-de-aplicar-bbdd-vivo");
      }
      tablero.tareas = isNewer ? mergePendingTaskLists(payload.tasks, tablero.tareas) : mergePendingTaskLists(tablero.tareas, payload.tasks);
      rememberTaskFieldSignatures();
      tablero.completadas = mergeCompletedTaskHistory(tablero.completadas, payload.completedTasks);
      if (isNewer && payload.taskTimer && typeof payload.taskTimer === "object") {
        mergeTaskTimerSnapshot(payload.taskTimer, {
          actorName: payload.actorName,
          updatedAt: Number(payload.updatedAt || incomingVersion)
        });
      }
      if (payload.presence && typeof payload.presence === "object") {
        mergePendingPresence(payload.presence);
      }
      ensureTaskIds();
      normalizedStartDates = ensureTaskStartDates();
      tablero.version = normalizedStartDates ? Date.now() : Math.max(tablero.version, sincro.ultimoEstado);
      persistTaskStateVersion();
      writeStoredJson(TASKS_STORAGE_KEY, tablero.tareas);
      writeStoredJson(COMPLETED_STORAGE_KEY, tablero.completadas);
      writeStoredJson(TIMER_STORAGE_KEY, taskTimer);
    } catch (error) {
      console.warn("No se pudo aplicar la copia remota en vivo.", error);
      sincro.error = "No se pudo aplicar la copia remota: " + (error?.message || error);
      return false;
    } finally {
      sincro.aplicando = false;
    }
    if (normalizedStartDates) queueSharedPendingSave();
    const hasTaskChanges = previousTasksSignature !== JSON.stringify([tablero.tareas, tablero.completadas]);
    const hasTimerUiChanges = previousTimerUiSignature !== taskTimerUiSignature();
    if (hasActiveTaskTimers()) ensureTaskTimerInterval();
    else stopTaskTimerIntervalIfIdle();
    if (hasTaskChanges || hasTimerUiChanges) {
      showLiveActivity(`${payload.actorName || "Otro usuario"} actualizó pendientes en vivo.`);
    }
    if (hasTaskChanges || hasTimerUiChanges) {
      renderTasksIfActive();
    } else {
      renderPresenceFromSync();
      updateTaskTimerDom();
    }
  }

  function applySharedTimerPayload(payload) {
    if (!payload || payload.sourceId === pendingSyncSourceId) return;
    if (!payload.taskTimer || typeof payload.taskTimer !== "object") return;

    const incomingTimer = payload.taskTimer;
    const hasTimerChanges = JSON.stringify(incomingTimer) !== JSON.stringify(taskTimer);
    if (!hasTimerChanges) return;

    const previousTimerUiSignature = taskTimerUiSignature();
    mergeTaskTimerSnapshot(incomingTimer, {
      actorName: payload.actorName,
      updatedAt: Number(payload.updatedAt || 0)
    });
    writeStoredJson(TIMER_STORAGE_KEY, taskTimer);

    if (hasActiveTaskTimers()) ensureTaskTimerInterval();
    else stopTaskTimerIntervalIfIdle();

    if (previousTimerUiSignature !== taskTimerUiSignature()) {
      renderTasksIfActive();
    } else {
      updateTaskTimerDom();
      renderPresenceFromSync();
    }
  }

  let sharedSessionRecovery = null;

  let sharedSessionRecoveryFailures = 0;

  async function recoverSharedSession(cause = null) {
    if (sharedSessionRecovery) return sharedSessionRecovery;
    sharedSessionRecovery = (async () => {
      const client = ensureSharedPendingClient();
      if (!client || !getSuiteAccessSession()) return false;
      const readSession = async () => {
        try {
          const { data } = await client.auth.getSession();
          return data?.session || null;
        } catch {
          return null;
        }
      };
      const adopt = async () => {
        try {
          await client.realtime.setAuth();
        } catch {
          // El canal se reconecta solo con el token nuevo.
        }
        sincro.error = "";
        sharedSessionRecoveryFailures = 0;
        return true;
      };
      try {
        let session = await readSession();
        panelSuite.sessionAtFailure = Boolean(session);
        if (!session) {
          // Otra pestaña puede estar renovando la sesion (comparten el almacenamiento): se espera un
          // momento antes de dar la sesion por perdida.
          await new Promise((resolve) => window.setTimeout(resolve, 1500));
          session = await readSession();
        }
        if (!session) panelSuite.lastRefreshError = "sin sesion guardada";
        if (session) {
          const { data: refreshed, error } = await client.auth.refreshSession();
          if (!error && refreshed?.session) return adopt();
          panelSuite.lastRefreshError = error ? `${error.code || error.status || ""} ${error.message || ""}`.trim() : "sin sesion nueva";
          const current = await readSession();
          if (current && current.access_token !== session.access_token) return adopt();
          // Un corte de red o un error 5xx al renovar no significa que la sesión esté perdida:
          // cerrarla aquí obligaba a poner la clave otra vez sin motivo. Solo se cierra cuando
          // Supabase dice que el token de renovación ya no vale.
          const status = Number(error?.status || 0);
          const code = String(error?.code || "");
          const definitive = [400, 401, 403].includes(status) || /refresh_token|session_not_found|session_expired|invalid_grant/i.test(code);
          if (error && !definitive) {
            console.warn("No se pudo renovar la sesion por ahora; se conserva:", error);
            return false;
          }
        }
      } catch (error) {
        console.warn("No se pudo renovar la sesion de Supabase:", error);
      }
      sharedSessionRecoveryFailures += 1;
      const detail = cause?.message ? ` (${cause.message})` : "";
      const clockWarning = suiteClockSkewWarning();
      const diagnostics = suiteSessionDiagnostics(Boolean(await readSession()));
      state.suiteAccessError = clockWarning
        ? `${clockWarning} [${diagnostics}]`
        : `Tu sesión venció. Vuelve a entrar para seguir sincronizando.${detail} [${diagnostics}]`;
      console.warn("Sesion de Supabase perdida:", cause, diagnostics);
      await panelSuite.cerrarSesion();
      return false;
    })();
    try {
      return await sharedSessionRecovery;
    } finally {
      sharedSessionRecovery = null;
    }
  }

  async function flushSharedPendingSave() {
    if (sincro.aplicando) {
      sincro.guardadoPendiente = true;
      sincro.reintentoTimer = window.setTimeout(flushSharedPendingSave, 500);
      updatePendingSyncStatusDom();
      return;
    }
    if (sincro.guardando) {
      sincro.guardadoPendiente = true;
      updatePendingSyncStatusDom();
      return;
    }

    sincro.guardando = true;
    window.clearTimeout(sincro.reintentoTimer);
    sincro.reintentoTimer = null;
    updatePendingSyncStatusDom();

    try {
      const connected = await ensureSharedPendingConnection();
      if (!connected) {
        sincro.guardadoPendiente = true;
        sincro.reintentoTimer = window.setTimeout(flushSharedPendingSave, 3000);
        updatePendingSyncStatusDom();
        return;
      }

      sincro.guardadoPendiente = false;
      await saveSharedPendingState();

      if (sincro.error) {
        sincro.guardadoPendiente = true;
        sincro.reintentoTimer = window.setTimeout(flushSharedPendingSave, 3000);
        updatePendingSyncStatusDom();
        return;
      }

      renderTasksIfActive();
    } finally {
      sincro.guardando = false;
      if (sincro.guardadoPendiente && !sincro.reintentoTimer) {
        sincro.reintentoTimer = window.setTimeout(flushSharedPendingSave, 300);
      }
      updatePendingSyncStatusDom();
    }
  }

  async function validateSharedPendingState({ force = false } = {}) {
    if (sincro.aplicando || !getSuiteAccessSession()) return;
    const connected = await ensureSharedPendingConnection();
    if (!connected) {
      updateSharedPendingHealth({ readOk: false, storageOk: false, writeOk: false });
      return;
    }
    // Leer los respaldos baja hasta 40 copias completas del tablero: se intenta una sola vez por
    // sesion, no en cada revision.
    if (!tablero.tareas.length && !sincro.copiaIntentada) {
      sincro.copiaIntentada = true;
      const recovered = await recoverSharedPendingBackups();
      if (recovered) {
        tablero.version = Date.now();
        saveTaskState({ reason: "recuperacion-automatica" });
        renderTasksIfActive();
        return;
      }
    }
    ensureSharedRealtimeAlive();
    // Con la pestaña oculta no se consulta: al volver, el listener de visibilidad revisa al instante.
    if (document.visibilityState === "hidden") return;
    // Y fuera de Pendientes no hace falta cada cinco segundos: con el canal en vivo suscrito,
    // un cambio ajeno llega solo por el aviso «changed». Los cinco segundos los eligió el
    // dueño para cuando se está mirando el tablero, y ahí se respetan; en los demás módulos
    // basta una red de seguridad cada tres minutos por si el canal se cayó sin avisar.
    if (
      !force &&
      state.active !== "tasks" &&
      sincro.suscrito &&
      Date.now() - sincro.ultimaComprobacion < 180000
    ) {
      return;
    }
    // Consulta barata de updated_at; la fila completa solo se baja si otro usuario la cambio.
    await checkSharedPendingRemote();
  }

  function alAbrirBaseCompartida(arranque) {
    alAbrirLaBaseCompartida.push(arranque);
  }

  async function loadSharedPendingDb() {
    const client = ensureSharedPendingClient();
    if (!client) {
      sincro.estado = "local";
      return;
    }

    const { data, error } = await client
      .from(SHARED_PENDING_TABLE)
      .select("app_id,tasks,completed_tasks,task_timer,source_id,actor_name,state_version,updated_at")
      .eq("app_id", SHARED_PENDING_APP_ID)
      .maybeSingle();

    if (error) {
      if (isSharedAuthError(error)) recoverSharedSession(error);
      sincro.error = error.message;
      sincro.estado = error.code === "PGRST205" ? "missing" : "error";
      console.warn("BBDD compartida de pendientes no disponible:", error.message);
      return;
    }

    sincro.disponible = true;
    sincro.estado = "shared";

    // La revisión periódica y los avisos al volver a la pestaña se instalan antes de tocar
    // nada: si algo de lo que viene falla, la pestaña se queda sin ellos y no vuelve a
    // intentar sincronizar en toda la sesión. Es lo que pasaba con el navegador lleno.
    setupSharedPendingResumeListeners();
    window.clearInterval(sincro.validacionTimer);
    sincro.validacionTimer = window.setInterval(
      validateSharedPendingState,
      PENDING_BACKUP_VALIDATION_MS
    );

    let recoveredFromBackup = false;
    try {
      if (data) {
        if (applySharedPendingRow({ ...data, source_id: "shared-load" }) !== false) {
          sincro.ultimoVistoRemoto = sharedRowStamp(data);
        }
      } else {
        await saveSharedPendingState();
      }
      // Cómo llegó la fila, para poder decidir después si hace falta devolverla.
      const comoLlego = data ? JSON.stringify([data.tasks || [], data.completed_tasks || []]) : null;
      await loadArchivedCompletedTasks();
      recoveredFromBackup =
        !Array.isArray(data?.tasks) || !data.tasks.length
          ? await recoverSharedPendingBackups()
          : false;
      recoverLegacyCompletedTasks();
      // Antes se subía el tablero entero en cada carga, aunque no hubiera cambiado una coma:
      // abrir la suite por la mañana y no tocar nada costaba una escritura completa. Ahora
      // solo se guarda si la fila no existía, si hubo que recuperarla de un respaldo o si lo
      // que quedó en memoria de verdad difiere de lo que vino. Ante la duda, se guarda.
      const comoQueda = JSON.stringify([tablero.tareas, tablero.completadas]);
      if (!data || recoveredFromBackup || comoQueda !== comoLlego) {
        await saveSharedPendingState();
      }
    } catch (error) {
      console.warn("La carga inicial de pendientes no terminó completa.", error);
      sincro.error = sincro.error || "No se pudo completar la carga: " + (error?.message || error);
    }
    if (recoveredFromBackup) renderTasksIfActive();
  }

  function publishPresenceSync(entry) {
    const payload = {
      entry,
      sourceId: pendingSyncSourceId,
      updatedAt: Date.now()
    };
    presenceSyncChannel?.postMessage(payload);
    publishSharedPresence(entry);
    try {
      localStorage.setItem(PRESENCE_SYNC_EVENT_KEY, JSON.stringify(payload));
    } catch {
      // La presencia sigue usando el almacenamiento local como respaldo.
    }
  }

  function publishAssignmentNotification(notice) {
    const payload = {
      notice,
      sourceId: pendingSyncSourceId,
      updatedAt: Date.now()
    };
    assignmentSyncChannel?.postMessage(payload);
    publishSharedAssignment(notice);
    try {
      localStorage.setItem(ASSIGNMENT_SYNC_EVENT_KEY, JSON.stringify(payload));
    } catch {
      // Las notificaciones usan storage como respaldo local.
    }
  }

  function initTaskRealtimeSync() {
    if (taskSyncReady) return;
    taskSyncReady = true;

    if ("BroadcastChannel" in window) {
      taskSyncChannel = new BroadcastChannel(TASK_SYNC_CHANNEL);
      taskSyncChannel.addEventListener("message", (event) => {
        applyTaskSyncPayload(event.data);
      });
      presenceSyncChannel = new BroadcastChannel(PRESENCE_SYNC_CHANNEL);
      presenceSyncChannel.addEventListener("message", (event) => {
        applyPresenceSyncPayload(event.data);
      });
      assignmentSyncChannel = new BroadcastChannel(ASSIGNMENT_SYNC_CHANNEL);
      assignmentSyncChannel.addEventListener("message", (event) => {
        applyAssignmentNotificationPayload(event.data);
      });
    }

    window.addEventListener("storage", (event) => {
      if (event.key === TASK_SYNC_EVENT_KEY) {
        applyTaskSyncPayload(readStoredJson(TASK_SYNC_EVENT_KEY, null));
        return;
      }
      if ([TASKS_STORAGE_KEY, COMPLETED_STORAGE_KEY, TIMER_STORAGE_KEY].includes(event.key)) {
        refreshTaskStateFromStorage();
        return;
      }
      if (event.key === PRESENCE_SYNC_EVENT_KEY) {
        applyPresenceSyncPayload(readStoredJson(PRESENCE_SYNC_EVENT_KEY, null));
        return;
      }
      if (event.key === ASSIGNMENT_SYNC_EVENT_KEY) {
        applyAssignmentNotificationPayload(readStoredJson(ASSIGNMENT_SYNC_EVENT_KEY, null));
        return;
      }
      if (event.key === PRESENCE_STORAGE_KEY) {
        renderPresenceFromSync();
      }
    });
  }

  const api = {configurar, restoreSuiteAccessSession, recoverSharedSession, loadSharedPendingDb, applySharedLivePayload, applySharedPendingRow, flushSharedPendingSave, initTaskRealtimeSync, validateSharedPendingState, applySharedTimerPayload, alAbrirBaseCompartida, retirarCopiaDeSincronizacion, publishTaskSync, publishPresenceSync, publishAssignmentNotification, SHARED_PENDING_APP_ID, SHARED_PENDING_TABLE, SHARED_PENDING_HISTORY_TABLE, SHARED_PENDING_BACKUP_TABLE, replacePendingTaskListFromShared, updateSharedPendingHealth, waitForSharedPendingLibrary, ensureSharedPendingConnection, connectSharedPendingUser, sharedPendingPayload, publishSharedTimerState, publishSharedPresence, publishSharedAssignment, initSharedPendingLive, removeSharedChannelsByTopic, scheduleSharedLiveReconnect, subscribeSharedLiveChannel, pullSharedPendingState, readSharedPendingStamp, checkSharedPendingRemote, publishSharedChangedPing, ensureSharedRealtimeAlive, setupSharedPendingResumeListeners, saveSharedPendingState, recoverSharedPendingBackups, queueSharedPendingSave, initSharedPendingDb};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesSincronizacion = api;
})(typeof window === 'undefined' ? globalThis : window);
