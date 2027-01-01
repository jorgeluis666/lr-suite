(function (root) {
  'use strict';

  // El cronómetro de Pendientes: arrancar y parar el tiempo de una tarea, repartirlo por persona y
  // por día, fundir lo que llega de otra pestaña con lo que hay aquí, y soltar un cronómetro que se
  // quedó colgado. Salió del index.html sin tocar una sola línea de su cuerpo.
  //
  // Esta es la tercera tanda. Se eligió midiendo, no por el nombre: un filtro por «Timer» cuela
  // —acrmAvisosTimer es del ACRM, agenteResumenTimer del agente, avisoDeshacerTimer del aviso de
  // deshacer— y esos siete se quitaron a mano. Después se cerró el grupo quitando lo que toca el
  // marco (lo que repinta está atado al marco, no a Pendientes) y, sobre todo, lo que LEE un «let»
  // que el index reasigna: taskByTimerId, localTaskIdForTimer, publishSharedTimerState y
  // toggleTaskTimer leen «tasks» o «sharedPendingApplying», así que se quedaron allí y entran
  // inyectadas. Una copia de un «let» vivo se congela en el valor que tenía al arrancar, y ese
  // fallo no lo caza ninguna prueba de texto. Ver MODULARIDAD.md.
  //
  // Lo que recibe son nueve nombres: ocho funciones y un «const» de arranque. Ninguno es un «let»
  // vivo, a propósito.

  // DEPENDENCIAS IMPLÍCITAS — 15 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 4 módulos:
  //   LRPendientesFormato    mergedTaskDailyTimerTotals (3 veces),
  //                          mergedDailyTimerTotals (3 veces), taskTimerFingerprintFromEntry,
  //                          timerDailySegments, taskTimerFingerprint, formatTimer,
  //                          selectEditableText
  //   LRIdentidad            isSameSuitePerson (7 veces), currentSuiteUserName (6 veces),
  //                          suitePersonKey (5 veces), currentSuiteUserKey (4 veces),
  //                          suitePendingOwnerName
  //   LRPendientesSubtareas  taskTombstones
  //   LRFormato              normalizeText
  //
  // Y este nombre lo declara el propio index.html y no lo exporta ningún módulo, así que
  // en otro proyecto hay que reimplementarlo:
  //   taskTimer (132 veces)

  let taskByTimerId = () => null;
  let localTaskIdForTimer = (id) => id;
  let touchTaskStateVersion = () => {};
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  let publishTaskSync = () => {};
  let queueSharedPendingSave = () => {};
  let pendingSyncSourceId = '';
  let updateTaskTimerDom = () => {};
  let publishSharedTimerState = () => {};

  function configurar(deps) {
    if (deps.taskByTimerId !== undefined) taskByTimerId = deps.taskByTimerId;
    if (deps.localTaskIdForTimer !== undefined) localTaskIdForTimer = deps.localTaskIdForTimer;
    if (deps.touchTaskStateVersion !== undefined) touchTaskStateVersion = deps.touchTaskStateVersion;
    if (deps.publishTaskSync !== undefined) publishTaskSync = deps.publishTaskSync;
    if (deps.queueSharedPendingSave !== undefined) queueSharedPendingSave = deps.queueSharedPendingSave;
    if (deps.pendingSyncSourceId !== undefined) pendingSyncSourceId = deps.pendingSyncSourceId;
    if (deps.updateTaskTimerDom !== undefined) updateTaskTimerDom = deps.updateTaskTimerDom;
    if (deps.publishSharedTimerState !== undefined) publishSharedTimerState = deps.publishSharedTimerState;
  }

  const TIMER_STORAGE_KEY = "lr-suite-standalone-task-timer-v4";

  const TIMER_STALE_ACTIVE_MS = 2 * 60 * 60 * 1000;

  let taskTimerInterval = null;

  function mergeTaskTombstones(...sources) {
    const merged = { ...taskTombstones() };
    sources.forEach((source) => {
      if (!source || typeof source !== "object") return;
      Object.entries(source).forEach(([id, tombstone]) => {
        if (!id || !tombstone) return;
        const currentAt = Number(merged[id]?.closedAt || 0);
        const incomingAt = Number(tombstone.closedAt || 0);
        if (!merged[id] || incomingAt >= currentAt) merged[id] = tombstone;
      });
    });
    taskTimer.tombstonesById = merged;
    return merged;
  }

  function mergeArchivedTaskTimer(timer) {
    const incoming = normalizeTaskTimer(timer);
    mergeTaskTombstones(incoming.tombstonesById);
    taskTimer.dailyById = mergedTaskDailyTimerTotals(taskTimer.dailyById, incoming.dailyById);
    taskTimer.dailyByUser = mergedDailyTimerTotals(taskTimer.dailyByUser, incoming.dailyByUser);
    taskTimer.elapsedById = { ...(taskTimer.elapsedById || {}) };
    taskTimer.elapsedEditedAt = { ...(taskTimer.elapsedEditedAt || {}) };
    Object.entries(incoming.elapsedById || {}).forEach(([id, seconds]) => {
      const localEditedAt = Number(taskTimer.elapsedEditedAt[id] || 0);
      const incomingEditedAt = Number(incoming.elapsedEditedAt?.[id] || 0);
      if (incomingEditedAt > localEditedAt) {
        taskTimer.elapsedById[id] = Number(seconds || 0);
        taskTimer.elapsedEditedAt[id] = incomingEditedAt;
      } else if (localEditedAt > 0) {
        // local explicit edit wins
      } else {
        taskTimer.elapsedById[id] = Math.max(Number(taskTimer.elapsedById[id] || 0), Number(seconds || 0));
      }
    });
    taskTimer.durationById = {
      ...(incoming.durationById || {}),
      ...(taskTimer.durationById || {})
    };
    taskTimer.presetById = {
      ...(incoming.presetById || {}),
      ...(taskTimer.presetById || {})
    };
  }

  function normalizeTaskTimer(timer) {
    const source = timer && typeof timer === "object" ? timer : {};
    const activeById = source.activeById && typeof source.activeById === "object" ? { ...source.activeById } : {};
    const activeByKey = source.activeByKey && typeof source.activeByKey === "object" ? { ...source.activeByKey } : {};
    const legacyCountdownIds = new Set([
      ...Object.keys(source.durationById || {}),
      ...Object.keys(source.presetById || {})
    ]);
    const elapsedById = { ...(source.elapsedById || {}) };
    legacyCountdownIds.forEach((id) => delete elapsedById[id]);
    if (source.activeTaskId && !activeById[source.activeTaskId]) {
      activeById[source.activeTaskId] = {
        userKey: source.activeUserKey || null,
        userName: source.activeUserName || null,
        startedAt: source.startedAt || null
      };
    }
    Object.entries(activeById).forEach(([id, entry]) => {
      const key = taskTimerKeyForId(id, entry);
      if (key && !activeByKey[key]) activeByKey[key] = entry;
    });
    return {
      activeTaskId: source.activeTaskId || null,
      activeUserKey: source.activeUserKey || null,
      activeUserName: source.activeUserName || null,
      activeById,
      activeByKey,
      dailyById: source.dailyById && typeof source.dailyById === "object" ? source.dailyById : {},
      dailyByUser: source.dailyByUser && typeof source.dailyByUser === "object" ? source.dailyByUser : {},
      durationById: {},
      presetById: {},
      tombstonesById: source.tombstonesById && typeof source.tombstonesById === "object" ? source.tombstonesById : {},
      elapsedById,
      elapsedEditedAt: source.elapsedEditedAt && typeof source.elapsedEditedAt === "object" ? source.elapsedEditedAt : {},
      startedAt: source.startedAt || null
    };
  }

  function applyTaskTimerSnapshot(timer) {
    const normalized = normalizeTaskTimer(timer);
    taskTimer.activeTaskId = normalized.activeTaskId;
    taskTimer.activeUserKey = normalized.activeUserKey;
    taskTimer.activeUserName = normalized.activeUserName;
    taskTimer.activeById = normalized.activeById;
    taskTimer.activeByKey = normalized.activeByKey;
    taskTimer.dailyById = normalized.dailyById;
    taskTimer.dailyByUser = normalized.dailyByUser;
    taskTimer.durationById = normalized.durationById;
    taskTimer.presetById = normalized.presetById;
    taskTimer.tombstonesById = normalized.tombstonesById;
    taskTimer.startedAt = normalized.startedAt;
    taskTimer.elapsedById = normalized.elapsedById;
    taskTimer.elapsedEditedAt = normalized.elapsedEditedAt;
    pruneActiveTimersByUser();
  }

  function timerEntryMatchesUser(id, entry, userName, userKey) {
    if (!entry) return false;
    const entryKey = String(entry.userKey || "").trim().toLowerCase();
    const normalizedKey = String(userKey || "").trim().toLowerCase();
    if (entryKey && normalizedKey && (entryKey === normalizedKey || isSameSuitePerson(entryKey, normalizedKey))) return true;
    if (userName && isSameSuitePerson(entry.userName, userName)) return true;
    if (userName && isSameSuitePerson(entry.taskOwner, userName)) return true;
    const task = taskByTimerId(id);
    return Boolean(userName && task?.[1] && isSameSuitePerson(task[1], userName));
  }

  function timerEntryPersonKey(id, entry) {
    const task = taskByTimerId(id);
    return (
      suitePersonKey(entry?.userKey) ||
      suitePersonKey(entry?.userName) ||
      suitePersonKey(entry?.taskOwner) ||
      suitePersonKey(task?.[1])
    );
  }

  function pruneActiveTimersByUser() {
    const candidates = [];
    const now = Date.now();
    Object.entries(taskTimer.activeById || {}).forEach(([id, entry]) => {
      if (!entry?.startedAt) return;
      if (now - Number(entry.startedAt) > TIMER_STALE_ACTIVE_MS) return;
      const localId = localTaskIdForTimer(id, entry);
      candidates.push({
        id: localId,
        key: taskTimerKeyForId(localId, entry),
        entry,
        user: timerEntryPersonKey(localId, entry) || `id:${id}`
      });
    });
    Object.entries(taskTimer.activeByKey || {}).forEach(([key, entry]) => {
      if (!entry?.startedAt) return;
      if (now - Number(entry.startedAt) > TIMER_STALE_ACTIVE_MS) return;
      const localId = localTaskIdForTimer("", entry);
      candidates.push({
        id: localId,
        key,
        entry,
        user: timerEntryPersonKey(localId, entry) || `key:${key}`
      });
    });

    const latestByUser = new Map();
    candidates.forEach((candidate) => {
      const current = latestByUser.get(candidate.user);
      if (!current || Number(candidate.entry.startedAt || 0) > Number(current.entry.startedAt || 0)) {
        latestByUser.set(candidate.user, candidate);
      }
    });

    const nextActiveById = {};
    const nextActiveByKey = {};
    latestByUser.forEach((candidate) => {
      const entry = candidate.entry;
      const localId = localTaskIdForTimer(candidate.id, entry);
      if (localId && taskByTimerId(localId)) nextActiveById[localId] = entry;
      const key = taskTimerKeyForId(localId, entry) || candidate.key || taskTimerFingerprintFromEntry(entry);
      if (key && localId && taskByTimerId(localId)) nextActiveByKey[key] = entry;
    });
    taskTimer.activeById = nextActiveById;
    taskTimer.activeByKey = nextActiveByKey;
  }

  function syncLegacyActiveTimerFields() {
    const ownedActiveId = currentUserActiveTaskId();
    const fallbackEntry = ownedActiveId ? null : activeTimerEntries()[0];
    const nextActiveId = ownedActiveId || fallbackEntry?.[0] || null;
    const nextEntry = nextActiveId ? activeTimerEntry(nextActiveId) : null;
    taskTimer.activeTaskId = nextActiveId;
    taskTimer.activeUserKey = nextEntry?.userKey || null;
    taskTimer.activeUserName = nextEntry?.userName || null;
    taskTimer.startedAt = nextEntry?.startedAt || null;
  }

  function mergeTaskTimerSnapshot(timer, options = {}) {
    const incoming = normalizeTaskTimer(timer);
    const incomingActiveById = incoming.activeById || {};
    const incomingActiveByKey = incoming.activeByKey || {};
    const nextActiveById = { ...(taskTimer.activeById || {}) };
    const nextActiveByKey = { ...(taskTimer.activeByKey || {}) };
    const sourceName = options.actorName || incoming.activeUserName || "";
    const sourceKey = incoming.activeUserKey || "";
    const sourceUpdatedAt = Number(options.updatedAt || 0);

    Object.entries(nextActiveById).forEach(([id, entry]) => {
      const missingFromIncoming = !incomingActiveById[id]?.startedAt;
      const sourceCanReplaceEntry =
        !sourceUpdatedAt || sourceUpdatedAt >= Number(entry?.startedAt || 0);
      if (
        missingFromIncoming &&
        sourceCanReplaceEntry &&
        timerEntryMatchesUser(id, entry, sourceName, sourceKey)
      ) {
        delete nextActiveById[id];
      }
    });
    Object.entries(nextActiveByKey).forEach(([key, entry]) => {
      const missingFromIncoming = !incomingActiveByKey[key]?.startedAt;
      const sourceCanReplaceEntry =
        !sourceUpdatedAt || sourceUpdatedAt >= Number(entry?.startedAt || 0);
      if (
        missingFromIncoming &&
        sourceCanReplaceEntry &&
        timerEntryMatchesUser(null, entry, sourceName, sourceKey)
      ) {
        delete nextActiveByKey[key];
      }
    });

    Object.entries(incomingActiveById).forEach(([id, entry]) => {
      if (!entry?.startedAt) return;
      const localId = localTaskIdForTimer(id, entry);
      nextActiveById[localId] = entry;
      if (localId !== id) delete nextActiveById[id];
      const key = taskTimerKeyForId(localId, entry);
      if (key) nextActiveByKey[key] = entry;
    });
    Object.entries(incomingActiveByKey).forEach(([key, entry]) => {
      if (!entry?.startedAt) return;
      nextActiveByKey[key] = entry;
      const localId = localTaskIdForTimer("", entry);
      if (localId) nextActiveById[localId] = entry;
    });

    taskTimer.activeById = nextActiveById;
    taskTimer.activeByKey = nextActiveByKey;
    taskTimer.dailyById = mergedTaskDailyTimerTotals(taskTimer.dailyById, incoming.dailyById);
    taskTimer.dailyByUser = mergedDailyTimerTotals(taskTimer.dailyByUser, incoming.dailyByUser);
    taskTimer.durationById = {};
    taskTimer.presetById = {};
    mergeTaskTombstones(incoming.tombstonesById);
    taskTimer.elapsedById = { ...(taskTimer.elapsedById || {}) };
    taskTimer.elapsedEditedAt = { ...(taskTimer.elapsedEditedAt || {}) };
    Object.entries(incoming.elapsedById || {}).forEach(([id, seconds]) => {
      const localEditedAt = Number(taskTimer.elapsedEditedAt[id] || 0);
      const incomingEditedAt = Number(incoming.elapsedEditedAt?.[id] || 0);
      if (incomingEditedAt > localEditedAt) {
        taskTimer.elapsedById[id] = Number(seconds || 0);
        taskTimer.elapsedEditedAt[id] = incomingEditedAt;
      } else if (localEditedAt > 0) {
        // local explicit edit wins — do not overwrite
      } else {
        taskTimer.elapsedById[id] = Math.max(Number(taskTimer.elapsedById[id] || 0), Number(seconds || 0));
      }
    });
    pruneActiveTimersByUser();
    syncLegacyActiveTimerFields();
  }

  function taskTimerSnapshotFromParts(activeById, elapsedById) {
    const latestByUser = new Map();
    Object.entries(activeById || {}).forEach(([id, entry]) => {
      if (!entry?.startedAt) return;
      const user = timerEntryPersonKey(id, entry) || `id:${id}`;
      const current = latestByUser.get(user);
      if (!current || Number(entry.startedAt || 0) > Number(current[1].startedAt || 0)) {
        latestByUser.set(user, [id, entry]);
      }
    });
    const activeEntries = [...latestByUser.values()];
    const activeByKey = {};
    activeEntries.forEach(([id, entry]) => {
      const key = taskTimerKeyForId(id, entry);
      if (key) activeByKey[key] = entry;
    });
    const currentName = currentSuiteUserName();
    const currentKey = currentSuiteUserKey();
    const preferredEntry =
      activeEntries.find(([id, entry]) => timerEntryMatchesUser(id, entry, currentName, currentKey)) ||
      activeEntries[0] ||
      null;
    const activeTaskId = preferredEntry?.[0] || null;
    const activeEntry = preferredEntry?.[1] || null;
    return {
      activeTaskId,
      activeUserKey: activeEntry?.userKey || null,
      activeUserName: activeEntry?.userName || null,
      activeById: Object.fromEntries(activeEntries),
      activeByKey,
      dailyById: taskTimer.dailyById || {},
      dailyByUser: taskTimer.dailyByUser || {},
      durationById: taskTimer.durationById || {},
      presetById: taskTimer.presetById || {},
      tombstonesById: taskTombstones(),
      elapsedById: elapsedById || {},
      startedAt: activeEntry?.startedAt || null
    };
  }

  function mergedTaskTimerForSharedSave(remoteTimer) {
    const remote = normalizeTaskTimer(remoteTimer);
    const local = normalizeTaskTimer(taskTimer);
    const nextActiveById = { ...(remote.activeById || {}) };
    const nextActiveByKey = { ...(remote.activeByKey || {}) };
    const currentName = currentSuiteUserName();
    const currentKey = currentSuiteUserKey();

    Object.entries(nextActiveById).forEach(([id, entry]) => {
      const localStillActive = Boolean(local.activeById?.[id]?.startedAt);
      if (!localStillActive && timerEntryMatchesUser(id, entry, currentName, currentKey)) {
        delete nextActiveById[id];
      }
    });
    Object.entries(nextActiveByKey).forEach(([key, entry]) => {
      const localStillActive = Boolean(local.activeByKey?.[key]?.startedAt);
      if (!localStillActive && timerEntryMatchesUser(null, entry, currentName, currentKey)) {
        delete nextActiveByKey[key];
      }
    });

    Object.entries(local.activeById || {}).forEach(([id, entry]) => {
      if (!entry?.startedAt) return;
      const localId = localTaskIdForTimer(id, entry);
      nextActiveById[localId] = entry;
      if (localId !== id) delete nextActiveById[id];
      const key = taskTimerKeyForId(localId, entry);
      if (key) nextActiveByKey[key] = entry;
    });
    Object.entries(local.activeByKey || {}).forEach(([key, entry]) => {
      if (!entry?.startedAt) return;
      nextActiveByKey[key] = entry;
      const localId = localTaskIdForTimer("", entry);
      if (localId) nextActiveById[localId] = entry;
    });

    const nextElapsedById = { ...(remote.elapsedById || {}) };
    const nextElapsedEditedAt = { ...(remote.elapsedEditedAt || {}) };
    Object.entries(local.elapsedById || {}).forEach(([id, seconds]) => {
      const localEditedAt = Number(local.elapsedEditedAt?.[id] || 0);
      const remoteEditedAt = Number(remote.elapsedEditedAt?.[id] || 0);
      if (localEditedAt > remoteEditedAt) {
        nextElapsedById[id] = Number(seconds || 0);
        nextElapsedEditedAt[id] = localEditedAt;
      } else if (remoteEditedAt === 0) {
        nextElapsedById[id] = Math.max(Number(nextElapsedById[id] || 0), Number(seconds || 0));
      }
    });

    const snapshot = taskTimerSnapshotFromParts(nextActiveById, nextElapsedById);
    snapshot.elapsedEditedAt = nextElapsedEditedAt;
    snapshot.activeByKey = { ...nextActiveByKey, ...snapshot.activeByKey };
    snapshot.dailyById = mergedTaskDailyTimerTotals(remote.dailyById, local.dailyById);
    snapshot.dailyByUser = mergedDailyTimerTotals(remote.dailyByUser, local.dailyByUser);
    snapshot.durationById = {
      ...(remote.durationById || {}),
      ...(local.durationById || {})
    };
    snapshot.presetById = {
      ...(remote.presetById || {}),
      ...(local.presetById || {})
    };
    snapshot.tombstonesById = mergeTaskTombstones(
      remote.tombstonesById,
      local.tombstonesById
    );
    return snapshot;
  }

  function addTimerDailySeconds(id, entry, endAt = Date.now()) {
    if (!entry?.startedAt) return;
    const userKey = timerEntryPersonKey(id, entry) || suitePersonKey(activeTimerWorkerName(id)) || "sin_usuario";
    if (!userKey) return;
    const segments = timerDailySegments(entry.startedAt, endAt);
    taskTimer.dailyByUser = taskTimer.dailyByUser && typeof taskTimer.dailyByUser === "object" ? taskTimer.dailyByUser : {};
    taskTimer.dailyById = taskTimer.dailyById && typeof taskTimer.dailyById === "object" ? taskTimer.dailyById : {};
    taskTimer.dailyById[id] = taskTimer.dailyById[id] && typeof taskTimer.dailyById[id] === "object" ? taskTimer.dailyById[id] : {};
    Object.entries(segments).forEach(([day, seconds]) => {
      taskTimer.dailyByUser[day] = { ...(taskTimer.dailyByUser[day] || {}) };
      taskTimer.dailyByUser[day][userKey] = Number(taskTimer.dailyByUser[day][userKey] || 0) + Number(seconds || 0);
      taskTimer.dailyById[id][day] = { ...(taskTimer.dailyById[id][day] || {}) };
      taskTimer.dailyById[id][day][userKey] = Number(taskTimer.dailyById[id][day][userKey] || 0) + Number(seconds || 0);
    });
  }

  function taskTimerKeyForId(id, entry) {
    const task = taskByTimerId(id);
    return taskTimerFingerprint(task) || taskTimerFingerprintFromEntry(entry);
  }

  function activeTimerEntry(id) {
    const activeEntry = taskTimer.activeById?.[id];
    if (activeEntry?.startedAt) return activeEntry;
    const key = taskTimerKeyForId(id, activeEntry);
    const keyedEntry = key ? taskTimer.activeByKey?.[key] : null;
    if (keyedEntry?.startedAt) return keyedEntry;
    if (taskTimer.activeTaskId === id && taskTimer.startedAt) {
      return {
        userKey: taskTimer.activeUserKey,
        userName: taskTimer.activeUserName,
        startedAt: taskTimer.startedAt
      };
    }
    return null;
  }

  function activeTimerEntries() {
    const entries = new Map();
    Object.entries(taskTimer.activeById || {}).forEach(([id, entry]) => {
      if (entry?.startedAt) entries.set(id, entry);
    });
    Object.entries(taskTimer.activeByKey || {}).forEach(([key, entry]) => {
      if (!entry?.startedAt) return;
      const localId = localTaskIdForTimer("", entry);
      if (localId && taskByTimerId(localId)) entries.set(localId, entry);
    });
    return [...entries.entries()];
  }

  function hasActiveTaskTimers() {
    return activeTimerEntries().length > 0 || Boolean(taskTimer.activeTaskId && taskTimer.startedAt && taskByTimerId(taskTimer.activeTaskId));
  }

  function activeTimerWorkerName(id = taskTimer.activeTaskId) {
    const entry = activeTimerEntry(id);
    const storedName = String(entry?.userName || "").trim();
    const normalizedStoredName = normalizeText(storedName);
    if (storedName && normalizedStoredName !== "otro usuario" && normalizedStoredName !== "usuario") return storedName;

    const storedKey = String(entry?.userKey || "").trim();
    if (storedKey) return suitePendingOwnerName({ key: storedKey }, storedKey);

    const task = taskByTimerId(id);
    if (task?.[1]) return task[1];

    return "Responsable";
  }

  function currentUserOwnsActiveTimer(id = taskTimer.activeTaskId) {
    const entry = activeTimerEntry(id);
    if (!entry) return false;
    const activeKey = String(entry.userKey || "").trim().toLowerCase();
    const currentKey = currentSuiteUserKey();
    if (activeKey && (activeKey === currentKey || isSameSuitePerson(activeKey, currentKey))) return true;

    const entryName = String(entry.userName || "").trim();
    const normalizedEntryName = normalizeText(entryName);
    const entryHasIdentity =
      Boolean(activeKey) ||
      (entryName && normalizedEntryName !== "otro usuario" && normalizedEntryName !== "usuario");
    if (
      entryHasIdentity &&
      entryName &&
      normalizedEntryName !== "otro usuario" &&
      normalizedEntryName !== "usuario" &&
      isSameSuitePerson(entryName, currentSuiteUserName())
    ) {
      return true;
    }
    if (!entryHasIdentity) {
      const task = taskByTimerId(id);
      return Boolean(task?.[1] && isSameSuitePerson(task[1], currentSuiteUserName()));
    }
    return false;
  }

  function currentUserActiveTaskId() {
    const ownedEntry = activeTimerEntries().find(([id]) => currentUserOwnsActiveTimer(id));
    if (ownedEntry) return ownedEntry[0];
    if (taskTimer.activeTaskId && currentUserOwnsActiveTimer(taskTimer.activeTaskId)) return taskTimer.activeTaskId;
    return null;
  }

  function clearCurrentUserActiveTimers() {
    const currentName = currentSuiteUserName();
    const currentKey = currentSuiteUserKey();
    Object.entries(taskTimer.activeById || {}).forEach(([id, entry]) => {
      if (!timerEntryMatchesUser(id, entry, currentName, currentKey)) return;
      addTimerDailySeconds(id, entry);
      taskTimer.elapsedById[id] = elapsedSecondsForTask(id);
      delete taskTimer.activeById[id];
    });
    Object.entries(taskTimer.activeByKey || {}).forEach(([key, entry]) => {
      if (!timerEntryMatchesUser(null, entry, currentName, currentKey)) return;
      delete taskTimer.activeByKey[key];
    });
    if (taskTimer.activeTaskId && !taskTimer.activeById[taskTimer.activeTaskId]) {
      taskTimer.activeTaskId = null;
      taskTimer.activeUserKey = null;
      taskTimer.activeUserName = null;
      taskTimer.startedAt = null;
    }
    pruneActiveTimersByUser();
  }

  function isTaskLockedByOtherUser(id) {
    const entry = activeTimerEntry(id);
    return Boolean(entry && !currentUserOwnsActiveTimer(id));
  }

  function saveTimerState(options = {}) {
    touchTaskStateVersion(options);
    writeStoredJson(TIMER_STORAGE_KEY, taskTimer);
    if (options.broadcast !== false) publishTaskSync();
    if (options.shared !== false) queueSharedPendingSave();
  }

  function taskTimerUiSignature() {
    return JSON.stringify(
      activeTimerEntries()
        .map(([id, entry]) => [
          id,
          Number(entry?.startedAt || 0),
          String(entry?.userKey || ""),
          String(entry?.userName || "")
        ])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0])))
    );
  }

  function sharedTimerPayload() {
    return {
      actorName: currentSuiteUserName(),
      sourceId: pendingSyncSourceId,
      taskTimer,
      updatedAt: Date.now()
    };
  }

  function elapsedSecondsForTask(id) {
    const saved = taskTimer.elapsedById[id] || 0;
    const entry = activeTimerEntry(id);
    if (entry?.startedAt) {
      return saved + Math.floor((Date.now() - entry.startedAt) / 1000);
    }
    return saved;
  }

  function timerSecondsForTask(id) {
    return elapsedSecondsForTask(id);
  }

  function beginTaskTimerDurationEdit(element) {
    const id = element.dataset.timerValue;
    if (!id || activeTimerEntry(id) || isTaskLockedByOtherUser(id)) return;
    element.dataset.timerOriginal = formatTimer(timerSecondsForTask(id));
    element.dataset.timerEditing = "true";
    element.contentEditable = "true";
    element.textContent = element.dataset.timerOriginal;
    element.focus();
    selectEditableText(element);
  }

  function ensureTaskTimerInterval() {
    if (taskTimerInterval) return;
    taskTimerInterval = window.setInterval(() => {
      // Solo refresca la pantalla. Antes tambien enviaba el temporizador completo por Realtime cada
      // segundo, lo que sumaba trafico de salida en Supabase; iniciar y detener ya lo publican.
      updateTaskTimerDom();
    }, 1000);
  }

  function stopTaskTimerIntervalIfIdle() {
    if (hasActiveTaskTimers() || !taskTimerInterval) return;
    window.clearInterval(taskTimerInterval);
    taskTimerInterval = null;
  }

  function finalizeTaskTimer(id, options = {}) {
    const entry = activeTimerEntry(id);
    if (!entry?.startedAt) return;
    if (!currentUserOwnsActiveTimer(id)) return;
    addTimerDailySeconds(id, entry);
    taskTimer.elapsedById[id] = elapsedSecondsForTask(id);
    const key = taskTimerKeyForId(id, entry);
    delete taskTimer.activeById[id];
    if (key) delete taskTimer.activeByKey[key];
    if (taskTimer.activeTaskId === id) {
      taskTimer.activeTaskId = null;
      taskTimer.activeUserKey = null;
      taskTimer.activeUserName = null;
      taskTimer.startedAt = null;
    }
    syncLegacyActiveTimerFields();
    if (options.persist !== false) {
      saveTimerState();
      publishSharedTimerState();
    }
    stopTaskTimerIntervalIfIdle();
  }

  function finalizeActiveTaskTimer() {
    const activeId = currentUserActiveTaskId() || taskTimer.activeTaskId;
    if (activeId) finalizeTaskTimer(activeId);
  }

  function forceUnlockTaskTimer(id) {
    const entry = activeTimerEntry(id);
    if (!entry?.startedAt) return;
    addTimerDailySeconds(id, entry);
    taskTimer.elapsedById[id] = elapsedSecondsForTask(id);
    const key = taskTimerKeyForId(id, entry);
    delete taskTimer.activeById[id];
    if (key) delete taskTimer.activeByKey[key];
    if (taskTimer.activeTaskId === id) {
      taskTimer.activeTaskId = null;
      taskTimer.activeUserKey = null;
      taskTimer.activeUserName = null;
      taskTimer.startedAt = null;
    }
    syncLegacyActiveTimerFields();
    saveTimerState();
    publishSharedTimerState();
    stopTaskTimerIntervalIfIdle();
  }

  const api = {configurar, TIMER_STORAGE_KEY, TIMER_STALE_ACTIVE_MS, mergeTaskTombstones, mergeArchivedTaskTimer, normalizeTaskTimer, applyTaskTimerSnapshot, timerEntryMatchesUser, timerEntryPersonKey, pruneActiveTimersByUser, syncLegacyActiveTimerFields, mergeTaskTimerSnapshot, taskTimerSnapshotFromParts, mergedTaskTimerForSharedSave, addTimerDailySeconds, taskTimerKeyForId, activeTimerEntry, activeTimerEntries, hasActiveTaskTimers, activeTimerWorkerName, currentUserOwnsActiveTimer, currentUserActiveTaskId, clearCurrentUserActiveTimers, isTaskLockedByOtherUser, saveTimerState, taskTimerUiSignature, sharedTimerPayload, elapsedSecondsForTask, timerSecondsForTask, beginTaskTimerDurationEdit, ensureTaskTimerInterval, stopTaskTimerIntervalIfIdle, finalizeTaskTimer, finalizeActiveTaskTimer, forceUnlockTaskTimer};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRPendientesCronometro = api;
})(typeof window === 'undefined' ? globalThis : window);
