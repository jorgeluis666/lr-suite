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

  // DEPENDENCIAS IMPLÍCITAS — 13 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 5 módulos:
  //   LRPendientesCronometro  TIMER_STORAGE_KEY, sharedTimerPayload, mergeTaskTombstones,
  //                           mergedTaskTimerForSharedSave, applyTaskTimerSnapshot,
  //                           mergeArchivedTaskTimer
  //   LRPendientesFormato     isSharedAuthError (3 veces), sharedRowStamp (3 veces),
  //                           isSharedChannelDown, isStorageCapacityError
  //   LRAcceso                getSuiteAccessSession (6 veces)
  //   LRSupabase              ensureSharedPendingClient (3 veces)
  //   LRIdentidad             currentSuiteUserName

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
  let applySharedLivePayload = () => {};
  let applySharedTimerPayload = () => {};
  let applyPresenceSyncPayload = () => {};
  let applyAssignmentNotificationPayload = () => {};
  let publishPresenceSync = () => {};
  let currentPendingPresenceEntry = () => {};
  let recoverSharedSession = () => {};
  let applySharedPendingRow = () => {};
  let writePendingPresence = () => {};
  let rememberTaskFieldSignatures = () => {};
  let writeStoredJson = () => {};
  let TASKS_STORAGE_KEY = '';      // claves del localStorage, no listas
  let mergeCompletedTaskHistory = () => {};
  let COMPLETED_STORAGE_KEY = '';
  let flushSharedPendingSave = () => {};
  let loadSharedPendingDb = () => {};
  let alAbrirLaBaseCompartida = [];  // lista de arranques, no función

  function configurar(deps) {
    if (deps.mergePendingTaskLists !== undefined) mergePendingTaskLists = deps.mergePendingTaskLists;
    if (deps.sincro !== undefined) sincro = deps.sincro;
    if (deps.updatePendingSyncStatusDom !== undefined) updatePendingSyncStatusDom = deps.updatePendingSyncStatusDom;
    if (deps.motivoSinLibreria !== undefined) motivoSinLibreria = deps.motivoSinLibreria;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.pendingSyncSourceId !== undefined) pendingSyncSourceId = deps.pendingSyncSourceId;
    if (deps.taskTimer !== undefined) taskTimer = deps.taskTimer;
    if (deps.applySharedLivePayload !== undefined) applySharedLivePayload = deps.applySharedLivePayload;
    if (deps.applySharedTimerPayload !== undefined) applySharedTimerPayload = deps.applySharedTimerPayload;
    if (deps.applyPresenceSyncPayload !== undefined) applyPresenceSyncPayload = deps.applyPresenceSyncPayload;
    if (deps.applyAssignmentNotificationPayload !== undefined) applyAssignmentNotificationPayload = deps.applyAssignmentNotificationPayload;
    if (deps.publishPresenceSync !== undefined) publishPresenceSync = deps.publishPresenceSync;
    if (deps.currentPendingPresenceEntry !== undefined) currentPendingPresenceEntry = deps.currentPendingPresenceEntry;
    if (deps.recoverSharedSession !== undefined) recoverSharedSession = deps.recoverSharedSession;
    if (deps.applySharedPendingRow !== undefined) applySharedPendingRow = deps.applySharedPendingRow;
    if (deps.writePendingPresence !== undefined) writePendingPresence = deps.writePendingPresence;
    if (deps.rememberTaskFieldSignatures !== undefined) rememberTaskFieldSignatures = deps.rememberTaskFieldSignatures;
    if (deps.writeStoredJson !== undefined) writeStoredJson = deps.writeStoredJson;
    if (deps.TASKS_STORAGE_KEY !== undefined) TASKS_STORAGE_KEY = deps.TASKS_STORAGE_KEY;
    if (deps.mergeCompletedTaskHistory !== undefined) mergeCompletedTaskHistory = deps.mergeCompletedTaskHistory;
    if (deps.COMPLETED_STORAGE_KEY !== undefined) COMPLETED_STORAGE_KEY = deps.COMPLETED_STORAGE_KEY;
    if (deps.flushSharedPendingSave !== undefined) flushSharedPendingSave = deps.flushSharedPendingSave;
    if (deps.loadSharedPendingDb !== undefined) loadSharedPendingDb = deps.loadSharedPendingDb;
    if (deps.alAbrirLaBaseCompartida !== undefined) alAbrirLaBaseCompartida = deps.alAbrirLaBaseCompartida;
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

  const api = {configurar, SHARED_PENDING_APP_ID, SHARED_PENDING_TABLE, SHARED_PENDING_HISTORY_TABLE, SHARED_PENDING_BACKUP_TABLE, replacePendingTaskListFromShared, updateSharedPendingHealth, waitForSharedPendingLibrary, ensureSharedPendingConnection, connectSharedPendingUser, sharedPendingPayload, publishSharedTimerState, publishSharedPresence, publishSharedAssignment, initSharedPendingLive, removeSharedChannelsByTopic, scheduleSharedLiveReconnect, subscribeSharedLiveChannel, pullSharedPendingState, readSharedPendingStamp, checkSharedPendingRemote, publishSharedChangedPing, ensureSharedRealtimeAlive, setupSharedPendingResumeListeners, saveSharedPendingState, recoverSharedPendingBackups, queueSharedPendingSave, initSharedPendingDb};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesSincronizacion = api;
})(typeof window === 'undefined' ? globalThis : window);
