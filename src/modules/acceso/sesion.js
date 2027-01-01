(function (root) {
  'use strict';

  // El acceso a LR Suite: quién entra, con qué sesión de Supabase, qué puede ver y en qué orden,
  // y la pantalla donde el superadmin lo reparte. Mil ciento cincuenta líneas en dos viajes: 542 en
  // la vigesimoséptima tanda y 370 más en la 48, cuando entró «Usuarios y Claves». Diecisiete
  // inyecciones en total. Es el módulo más céntrico de los diecinueve y conviene saber por qué
  // antes de copiarlo a ninguna parte.
  //
  // ── Qué NO se trajo, y por qué ───────────────────────────────────────────────────────────────
  //
  // Hay una semilla que saca cuatro líneas más por una inyección menos y se lleva writeStoredJson y
  // readStoredJson. Está mal: tienen 23 usos desde doce sitios del index, casi todos de Pendientes
  // —loadTaskState, saveSharedPendingState, applySharedPendingRow—. Guardar un JSON en el navegador
  // no es cosa del acceso. Entran por configurar(), como debe ser.
  //
  // writeRawCookie y readRawCookie sí se trajeron: solo los llaman las tres funciones de cookie de
  // esta misma familia. La diferencia entre un ayudante propio y uno de la casa no la dice ninguna
  // herramienta; hay que mirar quién lo llama.
  //
  // recoverSharedSession y registrarCierreDeSesion se quedan en el index a propósito: echar a la
  // persona de la aplicación entera es cosa del marco, no de un módulo. Por su lógica, este módulo
  // llega hasta saber que el token caducó.
  //
  // signOutSuite era el tercero de esa lista y dejó de serlo en la tanda 48. Sigue siendo del marco
  // y sigue viviendo en el index; lo que cambió es que ahora entra por configurar(), porque el botón
  // «Cerrar sesión» está en la pantalla de esta casa. Es el criterio nuevo de la campaña: lo que
  // está atado al marco no se queda fuera del módulo, recibe el marco.
  //
  // ── Lo que necesita y NO está en configurar() ────────────────────────────────────────────────
  //
  // La lista va más abajo, bajo DEPENDENCIAS IMPLÍCITAS, y la mantiene al día una guarda
  // (tests/dependencias/cabeceras.cjs). Aquí queda lo que esa lista no puede decir sola:
  //
  // Ojo con LRIdentidad, porque es un CICLO y es el primero del proyecto: este módulo usa
  // src/core/identidad.js, y a identidad.js el index le inyecta panelSuite y getSuiteAccessSession,
  // que son de aquí. No se muerde la cola porque van por caminos distintos —una dirección por
  // inyección, la otra por el ámbito compartido— y porque nadie llama a nadie hasta que el index ha
  // terminado de enchufar las dos cosas. Quien separe estos dos archivos tiene que romper el ciclo
  // antes, y la forma natural es que identidad.js deje de pedir el estado y lo reciba ya resuelto.
  //
  // ── Dónde va el configurar() ─────────────────────────────────────────────────────────────────
  //
  // Abajo del todo del index, no arriba: bootSuite() es la última de las trece y se declara en las
  // últimas cien líneas. Justo debajo del configurar() el index llama a arrancarSuite(), que es de
  // aquí, así que para entonces ya está todo enchufado.
  //
  // El index recupera 39 de los 71 nombres que esto exporta, y VEINTE de esos 39 no los usa: se los
  // pasa a los configurar() de otros diez módulos —Finanzas, Anuncios, Keywords, Automatización,
  // Agenda, Gasto, Cotizaciones, el ACRM, la identidad y el cliente compartido—, que necesitan saber
  // quién mira y si puede. Eso es lo que hace a este módulo el centro de la aplicación.

  // DEPENDENCIAS IMPLÍCITAS — 6 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 3 módulos:
  //   LRFormato    escapeHtml (21 veces), normalizeText
  //   LRIdentidad  suitePersonKey, currentSuiteUserKey, currentSuiteUserIsSuperadmin
  //   LRSupabase   ensureSharedPendingClient (4 veces)
  //
  // Las tres primeras subieron en la tanda 48 con la pantalla: escapeHtml pasó de cuatro usos a
  // veintiuno y currentSuiteUserIsSuperadmin es nuevo. Es lo que cuesta componer HTML aquí dentro,
  // y es acoplamiento invisible: sin LRFormato cargado, la pestaña revienta al abrirse y no antes.

  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  const freeLocalStorageSpace = almacen.freeLocalStorageSpace || (() => {});
  let agendarVolcadoDeSesion = () => {};
  let modules = [];                    // la herramienta lo tipa como función y es «const modules = [»
  let getStoredModuleOrder = () => {};
  let saveModuleOrder = () => {};
  let migrateDiegoCredentialsOnce = () => {};
  let LEGACY_AUTH_KEYS = [];
  let motivoSinLibreria = () => {};
  let suiteNotificationsHtml = () => {};
  let wireSuiteNotificationControls = () => {};
  let bootSuite = () => {};
  let state = {};
  let shell = () => {};
  let header = () => "";
  let signOutSuite = () => {};

  function configurar(deps) {
    if (deps.agendarVolcadoDeSesion !== undefined) agendarVolcadoDeSesion = deps.agendarVolcadoDeSesion;
    if (deps.modules !== undefined) modules = deps.modules;
    if (deps.getStoredModuleOrder !== undefined) getStoredModuleOrder = deps.getStoredModuleOrder;
    if (deps.saveModuleOrder !== undefined) saveModuleOrder = deps.saveModuleOrder;
    if (deps.migrateDiegoCredentialsOnce !== undefined) migrateDiegoCredentialsOnce = deps.migrateDiegoCredentialsOnce;
    if (deps.LEGACY_AUTH_KEYS !== undefined) LEGACY_AUTH_KEYS = deps.LEGACY_AUTH_KEYS;
    if (deps.motivoSinLibreria !== undefined) motivoSinLibreria = deps.motivoSinLibreria;
    if (deps.suiteNotificationsHtml !== undefined) suiteNotificationsHtml = deps.suiteNotificationsHtml;
    if (deps.wireSuiteNotificationControls !== undefined) wireSuiteNotificationControls = deps.wireSuiteNotificationControls;
    if (deps.bootSuite !== undefined) bootSuite = deps.bootSuite;
    if (deps.state !== undefined) state = deps.state;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.header !== undefined) header = deps.header;
    if (deps.signOutSuite !== undefined) signOutSuite = deps.signOutSuite;
  }

  const SUITE_SUPERADMIN_ROLE = "superadmin";

  const SUITE_MEMBER_ROLE = "usuario";

  // Superadmin es una sola cuenta: la que administra accesos y permisos. Antes esta lista
  // llevaba las dos cuentas de la casa, así que Diego administraba igual que Jorge Luis. No es
  // una convención de esta pantalla: la BBDD lo sostiene con una restricción de tabla
  // (src/modules/usuarios-claves/BBDD/perfiles.sql), y el rol se deduce del correo y nunca de
  // lo que venga guardado, que en el navegador se puede escribir a mano.
  const SUITE_SUPERADMIN_KEYS = ["jorgeluis@limaretail.com"];

  // El módulo de accesos no entra en lo que ve un usuario por defecto; el superadmin puede
  // marcárselo igual que cualquier otro.
  const SUITE_ADMIN_ONLY_MODULES = ["access"];

  const DEFAULT_SUITE_USERS = [
    {
      // El nombre con el que sale en el tablero, en los filtros y en el correo diario, que lo
      // arma igual (resumen-persona-correo.sql). Se cambia en «Usuarios y Claves», y desde ahí
      // manda en toda la Suite; si se pone uno más largo, es el que se verá en el filtro.
      name: "Jorge Luis",
      key: "jorgeluis@limaretail.com",
      role: SUITE_SUPERADMIN_ROLE,
      order: 2
    },
    {
      name: "Diego",
      key: "diegomachuca@limaretail.com",
      role: SUITE_MEMBER_ROLE,
      order: 1
    }
  ];

  const panelSuite = {
    // El estado de la sesión de la Suite: quién ha entrado, qué token hay, qué falló al
    // renovarlo y quién sabe cerrarla. Antes eran once «let» sueltos repartidos por cinco mil
    // líneas del index, y tres de ellos los tocan funciones que se quedan aquí —signOutSuite,
    // recoverSharedSession y registrarCierreDeSesion—, así que no podían salir a un módulo: el
    // index los recuperaría por desestructuración, que es una foto, y seguiría viendo el token
    // de antes sin que nada fallara. En un objeto se mutan, y mutar se ve desde los dos lados.
    //
    // «cerrarSesion» es una función y aun así vive aquí, que es lo que más chirría de este
    // objeto. Entra por el mismo motivo que las otras diez: es un «let» que empieza vacío y que
    // registrarCierreDeSesion rellena en marcha. Lo que decide quién entra no es si el valor es
    // un número o una función, es si reasignarlo deja a alguien mirando el valor viejo.
    users: DEFAULT_SUITE_USERS.map((user) => ({ ...user })),
    accessSession: "",
    authStorageError: "",
    // Lo que Supabase renueva vive en memoria; en el navegador de Jorge Luis lo que se escribía en
    // ese momento (localStorage y cookie) no se quedaba, y la copia guardada se atrasaba días: al
    // recargar se usaba un token de renovación ya gastado («refresh_token_already_used») y la suite
    // volvía al login. Aquí se vuelve a escribir la sesión vigente, con el mismo almacenamiento,
    // poco después de guardarla y al ocultar o cerrar la página. No pisa una copia más reciente
    // (otra pestaña pudo renovarla) ni reescribe lo que ya está igual.
    authVolcadoPendiente: 0,
    authVolcando: false,
    // Diferencia entre el reloj de este equipo y el de Supabase (segundos), medida con el "iat" del token
    // recien emitido. Si el reloj va adelantado mas de lo que dura el token, supabase-js lo da por
    // vencido al instante, intenta renovarlo en cada consulta y termina consultando sin sesion.
    clockSkewSeconds: null,
    // Diagnostico: si la sesion se pudo leer justo despues de entrar y por que fallo la renovacion.
    sessionSavedAtLogin: null,
    sessionAtFailure: null,
    lastRefreshError: "",
    // Quién cierra la sesión de toda la Suite cuando el token de Supabase ya no vale.
    //
    // Lo decidía recoverSharedSession, que es código de sincronización de Pendientes y llamaba a
    // signOutSuite por su nombre. Ahí solo se sabe que el token caducó; echar a la persona de la
    // aplicación entera es cosa del marco, no de un módulo. Con el registro, la sincronización
    // avisa y la Suite decide, y cuando Pendientes salga del index.html no se lleva consigo la
    // capacidad de cerrarle la sesión a nadie.
    cerrarSesion: async () => {},
    // Zona de notificaciones de la barra superior: la campana cuenta cómo va el gasto del mes,
    // marca por marca, y qué está empujando el gasto diario hacia arriba. El panel NO se abre
    // solo al entrar a la plataforma: el contador avisa y se abre cuando se hace clic.
    notificationsOutsideReady: false,
  };

  const SUITE_USERS_STORAGE_KEY = "lr-suite-users-v1";

  const SUITE_AUTH_COOKIE = "lr_suite_access";

  const SUITE_AUTH_SESSION_KEY = "lr-suite-access-session-tab";

  const SUITE_AUTH_PASSWORD_SESSION_KEY = "lr-suite-access-password-tab";

  const SUITE_AUTH_FALLBACK_KEY = "lr-suite-access-session";

  const SUITE_CREDENTIALS_MIGRATION_KEY = "lr-suite-credentials-diegomachuca-1234-v2";

  const SUITE_NAMES_MIGRATION_KEY = "lr-suite-nombres-de-usuarios-claves-v1";

  // Si una completada es de alguien del equipo. Preguntaba por SUITE_SUPERADMIN_KEYS, que hasta
  // hoy eran los dos correos de la casa y hoy es solo el del superadmin: con esa lista, el
  // historial habría dejado de mostrar lo que completó Diego. La lista de la casa es panelSuite.users.
  function isCompletedTaskForActiveSuiteUser(task) {
    const ownerKey = suitePersonKey(task?.owner || task?.responsable || "");
    if (!ownerKey) return false;
    return panelSuite.users.some((user) => suitePersonKey(user.key) === ownerKey);
  }

  // Almacenamiento de la sesion de Supabase. Si el navegador esta lleno, libera los respaldos locales
  // y reintenta. Si aun asi el navegador no deja guardarla (se vio en el equipo de Jorge Luis: la
  // sesion no quedaba guardada ni un instante despues de entrar y todas las consultas salian como
  // anonimas), la sesion se mantiene en memoria mientras la pestaña este abierta.
  const suiteAuthMemory = new Map();

  // Segundo canal de guardado. localStorage y las cookies son almacenamientos
  // distintos del navegador: cuando uno no conserva nada (politica de datos de
  // sitio, extensiones, cuota llena), el otro suele seguir funcionando. Antes la
  // alternativa era solo la memoria, que se pierde al refrescar la pagina.
  const SUITE_AUTH_COOKIE_CHUNK = 3000;

  const SUITE_AUTH_COOKIE_MAX_CHUNKS = 10;

  const SUITE_AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

  function suiteAuthCookieName(key, part) {
    return `lrs_${String(key).replace(/[^A-Za-z0-9_-]/g, "_")}_${part}`;
  }

  function readRawCookie(name) {
    const prefix = `${name}=`;
    const found = document.cookie.split("; ").find((entry) => entry.startsWith(prefix));
    return found ? decodeURIComponent(found.slice(prefix.length)) : null;
  }

  function writeRawCookie(name, value, maxAge) {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${name}=${encodeURIComponent(value)}; max-age=${maxAge}; path=/; SameSite=Lax${secure}`;
  }

  function writeSuiteAuthCookie(key, value) {
    const chunks = [];
    for (let at = 0; at < value.length; at += SUITE_AUTH_COOKIE_CHUNK) {
      chunks.push(value.slice(at, at + SUITE_AUTH_COOKIE_CHUNK));
    }
    if (chunks.length > SUITE_AUTH_COOKIE_MAX_CHUNKS) return false;
    try {
      chunks.forEach((chunk, index) => writeRawCookie(suiteAuthCookieName(key, index), chunk, SUITE_AUTH_COOKIE_MAX_AGE));
      // Limpia restos de una sesion anterior mas larga.
      for (let index = chunks.length; index < SUITE_AUTH_COOKIE_MAX_CHUNKS; index += 1) {
        if (readRawCookie(suiteAuthCookieName(key, index)) === null) break;
        writeRawCookie(suiteAuthCookieName(key, index), "", 0);
      }
      return readSuiteAuthCookie(key) === value;
    } catch {
      return false;
    }
  }

  function readSuiteAuthCookie(key) {
    try {
      let value = "";
      for (let index = 0; index < SUITE_AUTH_COOKIE_MAX_CHUNKS; index += 1) {
        const chunk = readRawCookie(suiteAuthCookieName(key, index));
        if (chunk === null) break;
        value += chunk;
      }
      return value || null;
    } catch {
      return null;
    }
  }

  function clearSuiteAuthCookie(key) {
    try {
      for (let index = 0; index < SUITE_AUTH_COOKIE_MAX_CHUNKS; index += 1) {
        writeRawCookie(suiteAuthCookieName(key, index), "", 0);
      }
    } catch {
      // Sin cookies no hay nada que borrar.
    }
  }

  // De varias copias de la sesion gana la que vence mas tarde: otra pestaña pudo
  // renovarla, o uno de los almacenamientos puede haberse quedado atras.
  function suiteSessionExpiresAt(value) {
    try {
      return Number(JSON.parse(value)?.expires_at || 0);
    } catch {
      return 0;
    }
  }

  function freshestSuiteSession(candidates) {
    return candidates
      .filter((value) => typeof value === "string" && value)
      .reduce((best, value) => (best === null || suiteSessionExpiresAt(value) > suiteSessionExpiresAt(best) ? value : best), null);
  }

  const suiteAuthStorage = {
    getItem(key) {
      let stored = null;
      try {
        stored = localStorage.getItem(key);
      } catch (error) {
        panelSuite.authStorageError = `lectura: ${error?.name || ""} ${error?.message || error}`.trim();
      }
      const remembered = suiteAuthMemory.has(key) ? suiteAuthMemory.get(key) : null;
      return freshestSuiteSession([stored, remembered, readSuiteAuthCookie(key)]);
    },
    setItem(key, value) {
      suiteAuthMemory.set(key, value);
      const savedInCookie = writeSuiteAuthCookie(key, value);
      try {
        localStorage.setItem(key, value);
      } catch (error) {
        freeLocalStorageSpace();
        try {
          localStorage.setItem(key, value);
        } catch (retryError) {
          panelSuite.authStorageError = `escritura: ${retryError?.name || ""} ${retryError?.message || retryError}`.trim();
          console.warn("No se pudo guardar la sesion de Supabase en este navegador; se usa la memoria.", retryError);
        }
      }
      // Comprobacion: hay navegadores/extensiones que aceptan setItem sin guardar nada.
      try {
        if (localStorage.getItem(key) !== value && !panelSuite.authStorageError) {
          panelSuite.authStorageError = "el navegador no conserva lo guardado";
        }
      } catch {
        // Ya registrado arriba.
      }
      // Mientras quede una copia en cookie la sesion sobrevive al refresco, asi que
      // deja de ser un fallo que reportar.
      if (savedInCookie) panelSuite.authStorageError = "";
      agendarVolcadoDeSesion();
    },
    removeItem(key) {
      suiteAuthMemory.delete(key);
      clearSuiteAuthCookie(key);
      try {
        localStorage.removeItem(key);
      } catch {
        // Nada que quitar.
      }
    }
  };

  function normalizeSuiteUser(user) {
    const key = String(user?.key || user?.email || "").trim().toLowerCase();
    const savedOrder = Number(user?.order || user?.orden);
    const savedModules = Array.isArray(user?.modules)
      ? user.modules
      : Array.isArray(user?.moduleAccess)
        ? user.moduleAccess
        : Array.isArray(user?.modulos)
          ? user.modulos
          : null;
    return {
      name: String(user?.name || user?.nombre || "").trim(),
      key,
      // El rol no se lee de lo guardado: lo decide el correo. Con el rol guardado, un
      // localStorage editado a mano decía «superadmin» y la pantalla se lo creía; lo que hay
      // detrás son las políticas RLS, que no se creen nada de eso, pero la barra sí se abría.
      role: SUITE_SUPERADMIN_KEYS.includes(key) ? SUITE_SUPERADMIN_ROLE : SUITE_MEMBER_ROLE,
      order: Number.isFinite(savedOrder) && savedOrder > 0 ? savedOrder : defaultSuiteUserOrder(key),
      // null no es lo mismo que []: null es «todavía no se sabe» —una entrada vieja del
      // navegador, o Supabase sin contestar— y cae en los módulos de fábrica; [] es el
      // superadmin diciendo que esta persona no ve ningún módulo.
      modules: savedModules === null ? null : normalizeSuiteModuleIds(savedModules)
    };
  }

  function normalizeSuiteModuleIds(moduleIds) {
    const availableIds = modules.map((module) => module.id);
    if (!Array.isArray(moduleIds)) return [];
    return [...new Set(moduleIds.map((moduleId) => String(moduleId || "").trim()).filter((moduleId) => availableIds.includes(moduleId)))];
  }

  // Lo que ve alguien de quien no se sabe qué tiene marcado: todo menos el módulo de accesos.
  function defaultSuiteUserModules(key) {
    const esSuperadmin = SUITE_SUPERADMIN_KEYS.includes(String(key || "").trim().toLowerCase());
    return modules
      .map((module) => module.id)
      .filter((id) => esSuperadmin || !SUITE_ADMIN_ONLY_MODULES.includes(id));
  }

  // Los módulos de una persona: el superadmin los tiene todos por el rol, no por una lista que
  // alguien pudiera dejar a medias.
  function suiteUserModuleIds(user) {
    if (!user) return [];
    if (user.role === SUITE_SUPERADMIN_ROLE) return modules.map((module) => module.id);
    return Array.isArray(user.modules) ? user.modules : defaultSuiteUserModules(user.key);
  }

  function orderedSuiteModules() {
    const saved = getStoredModuleOrder();
    const posicion = new Map(saved.map((id, index) => [id, index]));
    // Un módulo que no está en el orden guardado (recién creado, o nunca movido) conserva su
    // sitio de fábrica: se ordena por donde lo dejó quien movió el de más arriba que tenga.
    const deFabrica = new Map(modules.map((module, index) => [module.id, index]));
    return [...modules].sort((left, right) => {
      if (left.id === "access") return 1;
      if (right.id === "access") return -1;
      const izq = posicion.has(left.id) ? posicion.get(left.id) : saved.length + deFabrica.get(left.id);
      const der = posicion.has(right.id) ? posicion.get(right.id) : saved.length + deFabrica.get(right.id);
      return izq - der;
    });
  }

  // Mueve un módulo delante de otro y guarda la lista entera, no solo los dos que cambiaron: así
  // el orden guardado siempre es una lista completa y no depende de lo que hubiera antes.
  function moveSuiteModule(dragId, targetId, after = false) {
    if (!dragId || dragId === targetId) return false;
    const ids = orderedSuiteModules().map((module) => module.id).filter((id) => id !== "access");
    const desde = ids.indexOf(dragId);
    if (desde < 0) return false;
    ids.splice(desde, 1);
    const hasta = targetId ? ids.indexOf(targetId) : ids.length;
    if (hasta < 0) ids.push(dragId);
    else ids.splice(after ? hasta + 1 : hasta, 0, dragId);
    saveModuleOrder(ids);
    return true;
  }

  function defaultSuiteUserOrder(value) {
    const normalized = normalizeText(value);
    if (normalized.includes("diego")) return 1;
    if (normalized.includes("jorgeluis") || normalized.includes("jorge")) return 2;
    return 99;
  }

  function defaultSuiteUsers() {
    return mergeSuiteUsers(DEFAULT_SUITE_USERS);
  }

  // Fusiona listas de usuarios: la última manda, campo por campo. El rol no se fusiona —lo
  // decide el correo en normalizeSuiteUser—, y una lista de módulos desconocida (null) no pisa
  // la que ya se sabía: el directorio de Supabase trae nombres y orden de todos, y solo la
  // consulta a la tabla trae los módulos.
  function mergeSuiteUsers(...groups) {
    const byKey = new Map();
    groups.flat().forEach((user) => {
      const normalizedUser = normalizeSuiteUser(user);
      if (!normalizedUser.key) return;
      const existingUser = byKey.get(normalizedUser.key);
      byKey.set(normalizedUser.key, {
        ...existingUser,
        ...normalizedUser,
        name: normalizedUser.name || existingUser?.name || "",
        modules: normalizedUser.modules === null ? existingUser?.modules ?? null : normalizedUser.modules
      });
    });
    return Array.from(byKey.values());
  }

  function saveSuiteUsers() {
    writeStoredJson(SUITE_USERS_STORAGE_KEY, panelSuite.users);
  }

  // Quién entra, con qué rol y qué módulos ve lo manda Supabase
  // (src/modules/usuarios-claves/BBDD/perfiles.sql). Esta copia en el navegador existe solo
  // para que un corte de red no deje a nadie fuera de la Suite: en cuanto la BBDD contesta, su
  // respuesta la reemplaza entera, incluidos los permisos y la gente que ya no está.
  //
  // Son dos consultas porque son dos preguntas distintas. El directorio son los nombres y el
  // orden de todo el equipo, que hacen falta en todas las pantallas (el responsable de un
  // pendiente, los filtros del tablero): va por función y no devuelve roles ni módulos. La
  // tabla trae la fila propia —y todas, si quien pregunta es el superadmin—, que es donde
  // están los permisos.
  function aplicarPerfilesSuite(filasPropias, filasDirectorio) {
    const directorio = (filasDirectorio || []).map((fila) => ({
      key: fila?.email,
      name: fila?.nombre,
      order: fila?.orden
    }));
    // Sin directorio no hay Suite: la función exige is_lr_suite_pending_user(), así que una
    // lista vacía significa que esta cuenta no está dada de alta, no que no haya nadie.
    if (!directorio.some((user) => String(user.key || "").trim())) return null;
    const propias = (filasPropias || []).map((fila) => ({
      key: fila?.email,
      name: fila?.nombre,
      order: fila?.orden,
      modules: Array.isArray(fila?.modulos) ? fila.modulos : []
    }));
    return mergeSuiteUsers(directorio, propias);
  }

  // Contesta tres cosas distintas, y confundirlas era el problema: "ok" es que la BBDD habló;
  // "baja" es que habló para decir que esta cuenta ya no está dada de alta (el directorio exige
  // is_lr_suite_pending_user(), así que una lista vacía es una respuesta y no un silencio); y
  // "sin-respuesta" es un corte de red o un permiso denegado, donde se sigue con la copia del
  // navegador. Tratar una baja como un silencio dejaba entrar con los módulos de la última vez
  // a quien el superadmin acababa de dar de baja.
  async function cargarPerfilesSuite(email) {
    const client = ensureSharedPendingClient();
    if (!client) return "sin-respuesta";
    try {
      const [perfiles, directorio] = await Promise.all([
        client.from("lr_suite_perfiles").select("email,nombre,rol,modulos,orden"),
        client.rpc("lr_suite_directorio")
      ]);
      if (directorio.error) throw directorio.error;
      // Y si falla solo la tabla, tampoco se rehace la lista: el directorio no trae módulos,
      // así que «no se sabe» acabaría valiendo «todos menos accesos» y un fallo a medias
      // ampliaría los permisos de quien tuviera unos pocos.
      if (perfiles.error) throw perfiles.error;
      const lista = aplicarPerfilesSuite(perfiles.data, directorio.data);
      if (!lista) {
        // Se la quita de la copia del navegador, que es lo que la dejaba pasar. El resto de la
        // lista se queda: sin directorio no hay con qué rehacerla.
        const baja = String(email || "").trim().toLowerCase();
        if (baja) {
          panelSuite.users = panelSuite.users.filter((user) => String(user.key || "").toLowerCase() !== baja);
          saveSuiteUsers();
        }
        return "baja";
      }
      panelSuite.users = lista;
      saveSuiteUsers();
      return "ok";
    } catch (error) {
      // Se sigue con la copia del navegador: quedarse fuera de la Suite por un corte de red
      // sería peor que trabajar un rato con los permisos de la última vez.
      console.warn("No se pudieron leer los perfiles de LR Suite:", error);
      return "sin-respuesta";
    }
  }

  function loadSuiteUsers() {
    const savedUsers = readStoredJson(SUITE_USERS_STORAGE_KEY, null);
    const normalizedUsers = Array.isArray(savedUsers)
      ? savedUsers.map(normalizeSuiteUser).filter((user) => user.key)
      : [];
    panelSuite.users = mergeSuiteUsers(defaultSuiteUsers(), normalizedUsers);
    migrateDiegoCredentialsOnce();
    migrateSuiteUserNamesOnce();
    if (panelSuite.users.length) saveSuiteUsers();
  }

  // Hasta hoy el tablero reescribía los nombres y daba igual lo que dijera «Usuarios y Claves»:
  // el nombre de fábrica de esa cuenta era el completo y nadie lo veía. Ahora el módulo manda,
  // así que ese nombre de fábrica saldría en el filtro y en la columna de cada fila, donde no
  // cabe. Se cambia una sola vez y solo si sigue siendo el de fábrica: un nombre escrito a mano
  // es de quien lo escribió y no se toca.
  const SUITE_LEGACY_DEFAULT_NAMES = { "jorgeluis@limaretail.com": "Jorge Luis Santibanez Miyahira" };

  function migrateSuiteUserNamesOnce() {
    try {
      if (localStorage.getItem(SUITE_NAMES_MIGRATION_KEY) === "done") return;
      panelSuite.users.forEach((user) => {
        const legacy = SUITE_LEGACY_DEFAULT_NAMES[user.key];
        if (!legacy || user.name !== legacy) return;
        user.name = DEFAULT_SUITE_USERS.find((item) => item.key === user.key)?.name || user.name;
      });
      localStorage.setItem(SUITE_NAMES_MIGRATION_KEY, "done");
    } catch {
      // Sin almacenamiento no hay nombre guardado que corregir: manda el de fábrica.
    }
  }

  function clearLegacySuiteSession() {
    try {
      LEGACY_AUTH_KEYS.forEach((key) => {
        sessionStorage.removeItem(key);
        localStorage.removeItem(key);
      });
      document.cookie = `${encodeURIComponent(SUITE_AUTH_COOKIE)}=; max-age=0; path=/`;
    } catch {
      // Sin almacenamiento disponible no hay nada que limpiar.
    }
  }

  function suiteUserForEmail(email) {
    const normalized = String(email || "").trim().toLowerCase();
    return panelSuite.users.find((user) => user.key === normalized) || null;
  }

  // Antes todo error se mostraba como "clave incorrecta" y no habia forma de saber si era la clave,
  // el email sin confirmar, demasiados intentos o una falla de Supabase.
  function suiteSignInErrorMessage(error) {
    const code = String(error?.code || "");
    const status = Number(error?.status || 0);
    if (code === "invalid_credentials") return "Usuario o contraseña incorrectos.";
    if (code === "email_not_confirmed") return "El email de esta cuenta no esta confirmado en Supabase.";
    if (status === 429 || code.includes("rate_limit")) {
      return "Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.";
    }
    if (!error) return "No se pudo iniciar sesión.";
    const detail = [error.message, code || status || ""].filter(Boolean).join(" · ");
    return `No se pudo iniciar sesión: ${detail}`;
  }

  function rememberSuiteClockSkew(session) {
    try {
      const payload = JSON.parse(atob(String(session?.access_token || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (Number.isFinite(payload?.iat)) panelSuite.clockSkewSeconds = Math.round(Date.now() / 1000 - payload.iat);
    } catch {
      // Sin token legible no se mide.
    }
  }

  function suiteClockSkewWarning() {
    if (!Number.isFinite(panelSuite.clockSkewSeconds) || Math.abs(panelSuite.clockSkewSeconds) < 300) return "";
    const minutes = Math.round(Math.abs(panelSuite.clockSkewSeconds) / 60);
    const amount = minutes >= 90 ? `${Math.round(minutes / 60)} horas` : `${minutes} minutos`;
    return `La hora de este equipo está ${panelSuite.clockSkewSeconds > 0 ? "adelantada" : "atrasada"} ${amount}. Activa "Establecer la hora automáticamente" y la zona horaria correcta en Windows, y vuelve a entrar.`;
  }

  // Datos para diagnosticar por que se perdio la sesion, visibles en el aviso del login.
  function suiteSessionDiagnostics(hasSession) {
    let storageKb = "?";
    try {
      let chars = 0;
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index) || "";
        chars += key.length + String(localStorage.getItem(key) || "").length;
      }
      storageKb = String(Math.round((chars * 2) / 1024));
    } catch {
      // Sin acceso al almacenamiento.
    }
    const skew = Number.isFinite(panelSuite.clockSkewSeconds) ? `${panelSuite.clockSkewSeconds}s` : "?";
    const savedAtLogin = panelSuite.sessionSavedAtLogin === null ? "?" : panelSuite.sessionSavedAtLogin ? "si" : "no";
    const refresh =
      (panelSuite.lastRefreshError ? ` · renovacion: ${panelSuite.lastRefreshError}` : "") +
      (panelSuite.authStorageError ? ` · navegador: ${panelSuite.authStorageError}` : "");
    const atFailure = panelSuite.sessionAtFailure === null ? "?" : panelSuite.sessionAtFailure ? "si" : "no";
    return `version ${window.LR_SUITE_BUILD || "?"} · sesion al entrar ${savedAtLogin} · sesion al fallar ${atFailure} · sesion ahora ${hasSession ? "si" : "no"} · reloj ${skew} · almacenamiento ${storageKb} KB${refresh}`;
  }

  async function authenticateSuiteUser(key, password) {
    const motivo = motivoSinLibreria();
    if (motivo) return { error: motivo };
    const client = ensureSharedPendingClient();
    if (!client) return { error: "No se pudo conectar con Supabase. Revisa tu conexión y recarga." };
    const normalizedKey = String(key || "").trim().toLowerCase();
    const email = normalizedKey.includes("@") ? normalizedKey : `${normalizedKey}@limaretail.com`;
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password: String(password || "")
    });
    if (error || !data?.user) return { error: suiteSignInErrorMessage(error) };
    rememberSuiteClockSkew(data.session);
    try {
      const { data: stored } = await client.auth.getSession();
      panelSuite.sessionSavedAtLogin = Boolean(stored?.session?.access_token);
    } catch (sessionError) {
      panelSuite.sessionSavedAtLogin = false;
      panelSuite.lastRefreshError = `getSession: ${sessionError?.message || sessionError}`;
    }
    // Con la sesión ya abierta se puede preguntar quién es: antes la lista de usuarios era la
    // de fábrica más lo que hubiera en este navegador, así que una cuenta recién dada de alta
    // por el superadmin no podía entrar desde ninguna máquina nueva.
    await cargarPerfilesSuite(data.user.email);
    const user = suiteUserForEmail(data.user.email);
    if (!user) {
      await client.auth.signOut({ scope: "local" });
      return { error: "Tu cuenta no tiene acceso a LR Suite." };
    }
    return { user };
  }

  function saveSuiteAccessSession(userKey) {
    panelSuite.accessSession = userKey;
  }

  // El cliente compartido, la identidad de quien mira y normalizeText se fueron a src/core/.
  // Aqui queda solo lo que esta aplicacion les presta: la lista de usuarios y la sesion, que
  // siguen siendo suyas porque las reescribe el arranque, y la variable del cliente, que leen
  // veinte sitios del codigo de sincronizacion. Ver MODULARIDAD.md.
  function getSuiteAccessSession() {
    return panelSuite.accessSession;
  }

  function currentSuiteUser() {
    const sessionKey = currentSuiteUserKey();
    return panelSuite.users.find((user) => user.key === sessionKey) || null;
  }

  // Qué módulos ve cada quien lo decide su perfil en Supabase. Los permisos de antes eran
  // decorativos: vivían solo en el localStorage del navegador donde se marcaban y se deshacían
  // al recargar, así que se quitaron y las dos cuentas veían todo. Ahora vienen de la BBDD, y
  // lo que de verdad protege los datos de un módulo que alguien no tenga marcado son sus
  // políticas RLS: esto es la barra lateral, no la cerradura.
  function suiteUserCanAccessModule(user, moduleId) {
    if (!user) return false;
    if (!modules.some((module) => module.id === moduleId)) return false;
    return suiteUserModuleIds(user).includes(moduleId);
  }

  function currentSuiteUserCanAccessModule(moduleId) {
    return suiteUserCanAccessModule(currentSuiteUser(), moduleId);
  }

  function currentSuiteUserModules() {
    return orderedSuiteModules().filter(
      (module) => !module.oculto && currentSuiteUserCanAccessModule(module.id)
    );
  }

  // Portada de acceso: el mismo formato que la pantalla de acceso de los dashboards de clientes.
  // login-bg.jpg era en realidad un PNG de 1920x1080 y 1,45 MB —el archivo más pesado del
  // repo— y se bajaba entero en cada entrada. Esta es la misma foto en JPEG de verdad,
  // 1600 px y calidad 78: 58 KB, el 4 % de lo que pesaba.
  const SUITE_GATE_BACKGROUND = "./assets/login-bg-1600.jpg";

  function suiteGate(content) {
    document.getElementById("app").innerHTML = `
      <main class="suite-gate">
        <div class="suite-gate-panel">
          <div class="suite-gate-inner">
            <img class="suite-gate-logo" src="./assets/lima-retail-logo-96.png" alt="" width="44" height="44" />
            <p class="suite-gate-brand">Lima Retail</p>
            <h1 class="suite-gate-title">LR Suite</h1>
            <div class="suite-gate-divider"></div>
            ${content}
          </div>
        </div>
        <div class="suite-gate-bg" id="suiteGateBg"></div>
      </main>
    `;
    // En el celular el CSS esconde el fondo (.suite-gate-bg, max-width: 768px), pero la foto
    // se bajaba igual: datos gastados en algo que nadie ve.
    if (window.matchMedia("(max-width: 768px)").matches) return;
    // La foto se aplica solo cuando terminó de cargar; si falla queda el degradado.
    const background = new Image();
    background.onload = () => {
      const element = document.getElementById("suiteGateBg");
      if (element) element.style.backgroundImage = `url('${SUITE_GATE_BACKGROUND}')`;
    };
    background.src = SUITE_GATE_BACKGROUND;
  }

  const SUITE_EMAIL_PATTERN = /^[^\s@]+@limaretail\.com$/;

  function updateSuiteNotificationsDom() {
    const zone = document.getElementById("suiteNotifications");
    if (!zone) return false;
    zone.innerHTML = suiteNotificationsHtml();
    wireSuiteNotificationControls();
    return true;
  }

  // Las casillas de módulos de una fila. Los ids son los del array `modules`, que es lo que se
  // guarda en lr_suite_perfiles.modulos y lo que pregunta la barra lateral.
  function suiteModuleChoicesHtml(userKey, marcados) {
    return `
      <div class="module-access-list">
        ${modules
          .map((module) => {
            const marcado = marcados.includes(module.id);
            return `
              <label class="module-access-option">
                <input
                  type="checkbox"
                  value="${escapeHtml(module.id)}"
                  ${marcado ? "checked" : ""}
                  data-suite-module-choice="${escapeHtml(userKey)}"
                  aria-label="${escapeHtml(module.title)}"
                />
                <span>${escapeHtml(module.title)}</span>
              </label>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function suiteModuleChoiceValues(userKey) {
    return [...document.querySelectorAll(`[data-suite-module-choice="${userKey}"]`)]
      .filter((input) => input.checked)
      .map((input) => input.value);
  }

  // ── La pantalla de «Usuarios y Claves» ──────────────────────────────────────────────────────
  //
  // Entró en la tanda 48, con las seis funciones que solo ella llamaba. Lo que escribe en
  // lr_suite_perfiles vive aquí porque nadie más lo invoca: dejarlo en el index habría costado
  // seis inyecciones para nada.

  // Dar de alta es dar lo mínimo: el formulario abre sin ninguna casilla marcada y el
  // superadmin concede lo que quiera conceder. Antes abría con los once módulos marcados, así
  // que crear a alguien sin tocar nada le daba la Suite entera: lo contrario de repartir
  // permisos. No se usa defaultSuiteUserModules() a propósito —esa sigue siendo la reserva
  // permisiva de suiteUserModuleIds() para cuando no se sabe qué tiene alguien, y vaciarla
  // dejaría a todo el mundo sin pantallas cada vez que Supabase no contestara.
  const MODULOS_DEL_ALTA = [];

  function accessModule() {
    // Sin fila de métricas: cuántos entran se ve contando la lista de abajo, y el rol y la
    // sesión los dice cada fila. Eran tres tarjetas repitiendo lo que ya está a la vista.
    // El módulo entero es del superadmin. Un usuario normal no lo tiene en la barra y render()
    // no lo deja abrir, pero si el superadmin se lo marca, ve su propia fila y su contraseña:
    // nunca el rol ni los permisos de nadie más.
    const soyAdmin = currentSuiteUserIsSuperadmin();
    const visibles = soyAdmin
      ? [...panelSuite.users].sort((izq, der) => (izq.order || 99) - (der.order || 99))
      : panelSuite.users.filter((user) => user.key === currentSuiteUserKey());
    const editando = soyAdmin ? String(state.accessEditingUser || "") : "";

    shell(`
      <section class="module">
        ${header(
          "Usuarios y Claves",
          "Gestión de claves de ingreso y restablecimiento de contraseñas de LR Suite.",
          `<span aria-hidden="true"></span>`
        )}

        <div class="panel">
          <div class="panel-head access-panel-head">
            <div>
              <strong>Credenciales de acceso</strong>
              <p class="small">Clave de usuario, cambio de contraseña y restablecimiento operativo.</p>
            </div>
            ${soyAdmin ? `<button class="btn primary" type="button" data-suite-new-user aria-expanded="${state.accessNewUserOpen ? "true" : "false"}">${state.accessNewUserOpen ? "Cancelar alta" : "Nuevo usuario"}</button>` : ""}
          </div>
          ${soyAdmin && state.accessNewUserOpen ? `
          <div class="access-new-user">
            <p class="small">Empieza sin ningún módulo: ve lo que marques aquí y nada más. Para que pueda entrar, su cuenta tiene que existir en <strong>Supabase &gt; Authentication &gt; Users</strong> con el mismo correo: desde aquí no se crean cuentas ni contraseñas.</p>
            <div class="access-new-user-fields">
              <label class="auth-input">Usuario o correo
                <input type="text" data-new-user-key placeholder="nombre o nombre@limaretail.com" autocomplete="off" />
              </label>
              <label class="auth-input">Nombre en el tablero
                <input type="text" data-new-user-name placeholder="Nombre visible" autocomplete="off" />
              </label>
              <label class="auth-input">Orden
                <input type="number" min="1" value="${escapeHtml(panelSuite.users.length + 1)}" data-new-user-order />
              </label>
            </div>
            <p class="small"><strong>Rol:</strong> Usuario. El de superadmin es de ${escapeHtml(SUITE_SUPERADMIN_KEYS[0])} y la base de datos no acepta otro.</p>
            ${suiteModuleChoicesHtml("nuevo", MODULOS_DEL_ALTA)}
            <div class="access-new-user-actions">
              <button class="btn primary" type="button" data-create-suite-user>Crear usuario</button>
            </div>
          </div>
          ` : ""}
          <div class="access-recovery">
            <div>
              <strong>Recuperación automática</strong>
              <p class="small">Solicita un enlace en tu correo @limaretail.com y define una nueva contraseña. También puedes hacerlo desde «Olvidé mi contraseña» en la pantalla de ingreso. El enlace es temporal y de un solo uso.</p>
            </div>
            <a class="btn primary" href="./recuperar.html">Recuperar mi contraseña</a>
          </div>
          ${state.suiteUserMessage ? `<p class="auth-message" style="margin:0 18px 14px">${escapeHtml(state.suiteUserMessage)}</p>` : ""}
          <div class="access-users">
            ${visibles
              .map((user) => {
                const isMe = user.key === currentSuiteUserKey();
                const isAdmin = user.role === SUITE_SUPERADMIN_ROLE;
                const permitidos = suiteUserModuleIds(user);
                const abierto = editando === user.key;
                const marcados = abierto && Array.isArray(state.accessDraftModules)
                  ? state.accessDraftModules
                  : permitidos;
                return `
                  <div class="access-row">
                    <div class="access-row-id">
                      <strong>${escapeHtml(user.name)}</strong>
                      <span class="user-key">${escapeHtml(user.key)}</span>
                    </div>
                    <span class="access-role${isAdmin ? " is-admin" : ""}">${isAdmin ? "Superadmin" : "Usuario"}</span>
                    ${soyAdmin ? `
                    <label class="access-order">Orden
                      <input type="number" min="1" value="${escapeHtml(user.order || defaultSuiteUserOrder(user.key))}" data-suite-user-order="${escapeHtml(user.key)}" aria-label="Orden de ${escapeHtml(user.name || user.key)}" />
                    </label>
                    <div class="access-row-actions">
                      <button class="access-link" type="button" data-edit-suite-user="${escapeHtml(user.key)}" aria-expanded="${abierto ? "true" : "false"}" aria-label="Editar permisos de ${escapeHtml(user.name || user.key)}">${abierto ? "Cerrar" : "Editar"}</button>
                      ${isMe ? `
                      <button class="access-link" type="button" data-toggle-own-password aria-expanded="${state.accessPasswordOpen ? "true" : "false"}">${state.accessPasswordOpen ? "Cancelar" : "Cambiar contraseña"}</button>
                      <button class="access-link is-quiet" type="button" data-suite-sign-out>Cerrar sesión</button>
                      ` : ""}
                    </div>
                    ` : `
                    <span class="access-role">${escapeHtml(String(permitidos.length))} ${permitidos.length === 1 ? "módulo" : "módulos"}</span>
                    <div class="access-row-actions">
                      <button class="access-link" type="button" data-toggle-own-password aria-expanded="${state.accessPasswordOpen ? "true" : "false"}">${state.accessPasswordOpen ? "Cancelar" : "Cambiar contraseña"}</button>
                      <button class="access-link is-quiet" type="button" data-suite-sign-out>Cerrar sesión</button>
                    </div>
                    `}
                  </div>
                  ${abierto ? `
                  <div class="access-row-panel">
                    <div class="access-row-panel-head">
                      <label class="auth-input">Nombre en el tablero
                        <input type="text" value="${escapeHtml(user.name)}" data-suite-user-name="${escapeHtml(user.key)}" autocomplete="off" />
                      </label>
                      <label class="auth-input">Rol
                        <select data-suite-user-role disabled aria-describedby="rol-fijo-${escapeHtml(user.key)}">
                          <option${isAdmin ? " selected" : ""} value="superadmin">Superadmin</option>
                          <option${isAdmin ? "" : " selected"} value="usuario">Usuario</option>
                        </select>
                      </label>
                    </div>
                    <p class="small" id="rol-fijo-${escapeHtml(user.key)}">El rol no se edita: el de superadmin es de ${escapeHtml(SUITE_SUPERADMIN_KEYS[0])} y la base de datos rechaza cualquier otra fila con ese rol.</p>
                    <p class="small"><strong>Panel modular.</strong> Lo que quede marcado es lo que ve esta persona en la barra lateral${isAdmin ? ". El superadmin ve todo por su rol, así que aquí no hay nada que quitarle" : ""}.</p>
                    ${isAdmin ? "" : suiteModuleChoicesHtml(user.key, marcados)}
                    <div class="access-row-panel-actions">
                      <button class="btn primary" type="button" data-save-suite-user="${escapeHtml(user.key)}">Guardar permisos</button>
                    </div>
                  </div>
                  ` : ""}
                  ${isMe && state.accessPasswordOpen ? `
                  <div class="access-row-form">
                    <label class="auth-input">Nueva contraseña
                      <input type="password" data-own-password autocomplete="new-password" />
                    </label>
                    <label class="auth-input">Confirmar
                      <input type="password" data-own-password-confirm autocomplete="new-password" />
                    </label>
                    <button class="btn primary" type="button" data-save-own-password>Guardar</button>
                  </div>
                  ` : ""}
                `;
              })
              .join("")}
          </div>
          <p class="small" style="padding:0 18px 18px">${soyAdmin
            ? "Los permisos se guardan en Supabase y se aplican a esa persona en su siguiente entrada o recarga. Las cuentas y las contraseñas se crean en Supabase > Authentication > Users."
            : "Aquí puedes cambiar tu propia contraseña. Para agregar miembros o cambiar permisos, escríbele al superadmin."}</p>
        </div>
      </section>
    `);

    document.querySelectorAll("[data-edit-suite-user]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.editSuiteUser;
        // Abrir otra fila descarta lo que estuviera marcado sin guardar en la anterior: el
        // borrador es uno, el de la fila abierta.
        state.accessEditingUser = state.accessEditingUser === key ? "" : key;
        state.accessDraftModules = null;
        state.suiteUserMessage = "";
        accessModule();
      });
    });

    document.querySelectorAll("[data-save-suite-user]").forEach((button) => {
      button.addEventListener("click", async () => {
        const key = button.dataset.saveSuiteUser;
        const user = panelSuite.users.find((item) => item.key === key);
        const nombre = document.querySelector(`[data-suite-user-name="${key}"]`)?.value ?? user?.name ?? "";
        button.disabled = true;
        // El nombre primero: si falla, no se tocan los permisos y el aviso explica por qué.
        let ok = String(nombre).trim() === String(user?.name || "").trim()
          ? true
          : await updateSuiteUserName(key, nombre);
        // Al superadmin no se le listan módulos —los tiene todos por el rol—, así que no hay
        // casillas que leer y guardarlas vacías lo dejaría sin barra lateral.
        if (ok && user?.role !== SUITE_SUPERADMIN_ROLE) {
          ok = await updateSuiteUserModules(key, suiteModuleChoiceValues(key));
        }
        if (ok) {
          state.accessEditingUser = "";
          state.accessDraftModules = null;
        } else {
          // Se conserva lo marcado para no perder el trabajo al repintar con el aviso.
          state.accessDraftModules = suiteModuleChoiceValues(key);
        }
        accessModule();
      });
    });

    document.querySelector("[data-suite-new-user]")?.addEventListener("click", () => {
      state.accessNewUserOpen = !state.accessNewUserOpen;
      state.suiteUserMessage = "";
      accessModule();
    });

    document.querySelector("[data-create-suite-user]")?.addEventListener("click", async (evento) => {
      evento.currentTarget.disabled = true;
      const creado = await createSuiteUser({
        key: document.querySelector("[data-new-user-key]")?.value || "",
        name: document.querySelector("[data-new-user-name]")?.value || "",
        order: document.querySelector("[data-new-user-order]")?.value || "",
        moduleIds: suiteModuleChoiceValues("nuevo")
      });
      if (creado) state.accessNewUserOpen = false;
      accessModule();
    });

    document.querySelector("[data-toggle-own-password]")?.addEventListener("click", () => {
      state.accessPasswordOpen = !state.accessPasswordOpen;
      state.suiteUserMessage = "";
      accessModule();
    });

    document.querySelector("[data-save-own-password]")?.addEventListener("click", async () => {
      const changed = await updateOwnSuitePassword(
        document.querySelector("[data-own-password]")?.value || "",
        document.querySelector("[data-own-password-confirm]")?.value || ""
      );
      // El formulario solo se cierra cuando la contraseña quedó guardada: si el aviso
      // dice que es corta o que no coinciden, hay que verlo con los campos delante.
      if (changed) state.accessPasswordOpen = false;
      accessModule();
    });

    document.querySelector("[data-suite-sign-out]")?.addEventListener("click", () => signOutSuite());

    document.querySelectorAll("[data-suite-user-order]").forEach((input) => {
      input.addEventListener("change", async () => {
        await updateSuiteUserOrder(input.dataset.suiteUserOrder, input.value);
        accessModule();
      });
    });

  }

  // Solo registra el usuario en la suite (nombre, orden, módulos). La cuenta y su contraseña se
  // crean en Supabase > Authentication > Users: la clave anónima no puede crear cuentas, así
  // que sin ese paso la persona aparece en la lista pero todavía no puede entrar.
  //
  // Todo lo que se guarda aquí va a lr_suite_perfiles. Antes vivía solo en el localStorage del
  // navegador donde se escribía: renombrar a alguien no se notaba en el equipo de al lado. Si
  // Supabase rechaza el cambio —la política solo deja escribir al superadmin— no se toca la
  // lista en memoria, para que la pantalla no diga que se guardó algo que no se guardó.
  async function guardarPerfilSuite(userKey, cambios) {
    const email = String(userKey || "").trim().toLowerCase();
    if (!email) {
      state.suiteUserMessage = "Usuario no encontrado.";
      return false;
    }
    const client = ensureSharedPendingClient();
    if (!client) {
      state.suiteUserMessage = "No se pudo conectar con Supabase. Revisa tu conexión.";
      return false;
    }
    const { error } = await client
      .from("lr_suite_perfiles")
      .upsert({ email, ...cambios }, { onConflict: "email" });
    if (error) {
      state.suiteUserMessage = `No se pudo guardar en Supabase: ${error.message || error}`;
      return false;
    }
    return true;
  }

  async function updateSuiteUserName(userKey, name) {
    const normalizedKey = String(userKey || "").trim().toLowerCase();
    const nextName = String(name || "").trim();

    if (!nextName) {
      state.suiteUserMessage = "Ingresa un nombre de usuario.";
      return false;
    }

    const index = panelSuite.users.findIndex((user) => user.key === normalizedKey);
    if (index < 0) {
      state.suiteUserMessage = "Usuario no encontrado.";
      return false;
    }

    if (!(await guardarPerfilSuite(normalizedKey, { nombre: nextName }))) return false;
    panelSuite.users[index].name = nextName;
    state.suiteUserMessage = `Nombre actualizado para ${panelSuite.users[index].key}.`;
    saveSuiteUsers();
    return true;
  }

  async function updateSuiteUserOrder(userKey, order) {
    const normalizedKey = String(userKey || "").trim().toLowerCase();
    const nextOrder = Math.max(1, Math.trunc(Number(order) || 1));
    const index = panelSuite.users.findIndex((user) => user.key === normalizedKey);
    if (index < 0) {
      state.suiteUserMessage = "Usuario no encontrado.";
      return false;
    }

    if (!(await guardarPerfilSuite(normalizedKey, { orden: nextOrder }))) return false;
    panelSuite.users[index].order = nextOrder;
    state.suiteUserMessage = `Orden actualizado para ${panelSuite.users[index].key}.`;
    saveSuiteUsers();
    return true;
  }

  // Los módulos que ve una persona. El rol no es parte de esto: lo decide el correo y la BBDD lo
  // sostiene con una restricción, así que no hay nada que elegir ni que mandar.
  async function updateSuiteUserModules(userKey, moduleIds) {
    const normalizedKey = String(userKey || "").trim().toLowerCase();
    const index = panelSuite.users.findIndex((user) => user.key === normalizedKey);
    if (index < 0) {
      state.suiteUserMessage = "Usuario no encontrado.";
      return false;
    }
    const permitidos = normalizeSuiteModuleIds(moduleIds);
    if (!(await guardarPerfilSuite(normalizedKey, { modulos: permitidos }))) return false;
    panelSuite.users[index].modules = permitidos;
    const persona = panelSuite.users[index].name || panelSuite.users[index].key;
    state.suiteUserMessage = permitidos.length
      ? `Permisos guardados para ${persona}: ${permitidos.length} ${permitidos.length === 1 ? "módulo" : "módulos"}.`
      : `${persona} se queda sin módulos: al entrar no verá ninguna pantalla.`;
    saveSuiteUsers();
    return true;
  }

  // Da de alta a alguien en la Suite con sus módulos ya marcados. La cuenta de Supabase Auth es
  // un paso aparte y manual; mientras no exista, esta fila no deja entrar a nadie.
  async function createSuiteUser({ key, name, order, moduleIds }) {
    const bruto = String(key || "").trim().toLowerCase();
    const email = bruto && !bruto.includes("@") ? `${bruto}@limaretail.com` : bruto;
    if (!SUITE_EMAIL_PATTERN.test(email)) {
      state.suiteUserMessage = "Usa un usuario o un correo @limaretail.com.";
      return false;
    }
    if (panelSuite.users.some((user) => user.key === email)) {
      state.suiteUserMessage = `${email} ya está en la lista.`;
      return false;
    }
    const nombre = String(name || "").trim();
    if (!nombre) {
      state.suiteUserMessage = "Ingresa el nombre con el que saldrá en el tablero.";
      return false;
    }
    const orden = Math.max(1, Math.trunc(Number(order) || 99));
    const permitidos = normalizeSuiteModuleIds(moduleIds);
    const guardado = await guardarPerfilSuite(email, {
      nombre,
      rol: SUITE_MEMBER_ROLE,
      modulos: permitidos,
      orden
    });
    if (!guardado) return false;
    panelSuite.users = mergeSuiteUsers(panelSuite.users, [
      { key: email, name: nombre, order: orden, modules: permitidos }
    ]);
    saveSuiteUsers();
    state.suiteUserMessage =
      `${nombre} queda en la lista con ${permitidos.length} ${permitidos.length === 1 ? "módulo" : "módulos"}. ` +
      "Para que pueda entrar, crea su cuenta en Supabase > Authentication > Users con ese mismo correo.";
    return true;
  }

  // Cada usuario cambia solo su propia contraseña, en Supabase Auth. Las de otros usuarios se
  // restablecen desde Supabase > Authentication (antes se podian resetear a "1234" desde aqui).
  async function updateOwnSuitePassword(password, confirmPassword) {
    const nextPassword = String(password || "");
    if (nextPassword.length < 12) {
      state.suiteUserMessage = "La contraseña debe tener al menos 12 caracteres.";
      return false;
    }
    if (nextPassword !== String(confirmPassword || "")) {
      state.suiteUserMessage = "Las contraseñas no coinciden.";
      return false;
    }
    const client = ensureSharedPendingClient();
    const { error } = client ? await client.auth.updateUser({ password: nextPassword }) : { error: true };
    state.suiteUserMessage = error
      ? "No se pudo cambiar la contraseña en Supabase."
      : "Contraseña actualizada.";
    return !error;
  }
  const arrancarSuite = () => bootSuite().catch((error) => {
    console.error("LR Suite no pudo arrancar.", error);
  });

  const api = {configurar, SUITE_SUPERADMIN_ROLE, SUITE_MEMBER_ROLE, SUITE_SUPERADMIN_KEYS, SUITE_ADMIN_ONLY_MODULES, DEFAULT_SUITE_USERS, panelSuite, SUITE_USERS_STORAGE_KEY, SUITE_AUTH_COOKIE, SUITE_AUTH_SESSION_KEY, SUITE_AUTH_PASSWORD_SESSION_KEY, SUITE_AUTH_FALLBACK_KEY, SUITE_CREDENTIALS_MIGRATION_KEY, SUITE_NAMES_MIGRATION_KEY, isCompletedTaskForActiveSuiteUser, suiteAuthMemory, SUITE_AUTH_COOKIE_CHUNK, SUITE_AUTH_COOKIE_MAX_CHUNKS, SUITE_AUTH_COOKIE_MAX_AGE, suiteAuthCookieName, readRawCookie, writeRawCookie, writeSuiteAuthCookie, readSuiteAuthCookie, clearSuiteAuthCookie, suiteSessionExpiresAt, freshestSuiteSession, suiteAuthStorage, normalizeSuiteUser, normalizeSuiteModuleIds, defaultSuiteUserModules, suiteUserModuleIds, orderedSuiteModules, moveSuiteModule, defaultSuiteUserOrder, defaultSuiteUsers, mergeSuiteUsers, saveSuiteUsers, aplicarPerfilesSuite, cargarPerfilesSuite, loadSuiteUsers, SUITE_LEGACY_DEFAULT_NAMES, migrateSuiteUserNamesOnce, clearLegacySuiteSession, suiteUserForEmail, suiteSignInErrorMessage, rememberSuiteClockSkew, suiteClockSkewWarning, suiteSessionDiagnostics, authenticateSuiteUser, saveSuiteAccessSession, getSuiteAccessSession, currentSuiteUser, suiteUserCanAccessModule, currentSuiteUserCanAccessModule, currentSuiteUserModules, SUITE_GATE_BACKGROUND, suiteGate, SUITE_EMAIL_PATTERN, updateSuiteNotificationsDom, suiteModuleChoicesHtml, suiteModuleChoiceValues, MODULOS_DEL_ALTA, guardarPerfilSuite, updateSuiteUserName, updateSuiteUserOrder, updateSuiteUserModules, createSuiteUser, updateOwnSuitePassword, accessModule, arrancarSuite};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRAcceso = api;
})(typeof window === 'undefined' ? globalThis : window);
