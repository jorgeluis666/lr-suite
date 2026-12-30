(function (root) {
  'use strict';

  // La pantalla del Análisis de Palabras Clave: las marcas, la sincronización con Drive, los filtros,
  // las métricas, la tabla de detalle y la de evolución. 64 declaraciones y 1.046 líneas.
  //
  // Se lleva el estado entero, panelKeywords incluido, que la tanda anterior agrupó en un objeto. Seis
  // «let» sueltos no habrían podido salir —el index los recupera por desestructuración, que es una foto,
  // y los seis se habrían congelado—, pero un objeto que solo se muta se ve igual desde los dos lados.
  // Esa agrupación es justo lo que desbloqueó esta extracción.
  //
  // Las tres del arranque van juntas y EN ESTE ORDEN, que no es casualidad: KEYWORDS_PREFS_KEY (un
  // «const», que NO se iza) por encima del objeto, y readKeywordsPrefs() por debajo, que sí se iza por
  // ser «function» declarada. El valor inicial «prefs: readKeywordsPrefs()» necesita las dos cosas a la
  // vez: si alguien sube el objeto por encima de la constante, revienta al cargar con un ReferenceError
  // y la pantalla sale en blanco. Lo atan dos aserciones separadas de tests/estado-keywords.cjs.
  //
  // Queda FUERA una, por el primer corte de la casa —lo que está atado al marco se queda—:
  //   · rerenderKeywords, que lee state.active para saber si la pestaña visible es la suya.
  //
  // keywordsModule estaba también fuera, y por el mismo criterio: componía la pantalla con header()
  // del marco. Entró aquí en la tanda 46, cuando ese criterio dejó de valer. El motivo no es de
  // orden sino de producto: si LR Suite se instala en la empresa de un cliente, el index.html es
  // SUYO —lleva su CSP, su configuración, su marca— y por eso no se actualiza nunca. Una pantalla
  // que vive en el index es una pantalla que el cliente no puede recibir arreglada. Así que lo que
  // está atado al marco ya no se queda dentro: recibe el marco por configurar(), que son las dos
  // líneas de shell y header de aquí abajo.
  //
  // Y una advertencia sobre las inyecciones: cerrar-grupo.cjs contó «badge» como quinta, y no lo es. En
  // keywordMetricCard hay un «const badge» local, una cadena con el <span class="trend">, que no tiene
  // nada que ver con la función badge() del index; la herramienta cuenta el nombre sin mirar si una
  // declaración local lo tapa. Es el punto ciego de alAbrirBaseCompartida al revés: allí calla un uso
  // que existe, aquí inventa uno que no. Se comprobó a mano que en este archivo no hay ninguna llamada
  // badge( antes de quitar el muñón.

  // DEPENDENCIAS IMPLÍCITAS — 7 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 3 módulos:
  //   LRFormato   escapeHtml (44 veces), fmtNumber (17 veces), normalizeText, fmtDate, fmtDateTime
  //   LRIconos    icons (5 veces)
  //   LRSupabase  ensureSharedPendingClient (3 veces)

  let PRIVATE_DATA_TABLE = "";
  let getSuiteAccessSession = () => {};
  let rerenderKeywords = () => {};
  // Las dos piezas del marco que keywordsModule necesita para componer su pantalla. Llegan por
  // configurar() y no por el ámbito global léxico a propósito: son lo único que este archivo pide
  // del index, y así quien se lo lleve a otro proyecto lo ve en la firma y no en un comentario.
  let shell = () => {};
  let header = () => "";

  function configurar(deps) {
    if (deps.PRIVATE_DATA_TABLE !== undefined) PRIVATE_DATA_TABLE = deps.PRIVATE_DATA_TABLE;
    if (deps.getSuiteAccessSession !== undefined) getSuiteAccessSession = deps.getSuiteAccessSession;
    if (deps.rerenderKeywords !== undefined) rerenderKeywords = deps.rerenderKeywords;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.header !== undefined) header = deps.header;
  }

  // ── Análisis de Palabras Clave ────────────────────────────────────────────
  // Informes mensuales de palabras clave de Google Ads en una carpeta de Drive. Supabase los descarga
  // cada día a las 06:20 de Lima (src/modules/analisis-palabras-clave/BBDD/sincronizacion-drive.sql)
  // y el botón "Actualizar" los vuelve a leer directo de Google desde el navegador. Los CSV se
  // interpretan con keyword-report.js, el mismo lector del script de Node. El modelo ya interpretado
  // se guarda en IndexedDB y no en localStorage, que esta app usa para la sesión y las tareas.
  const KEYWORDS_PREFS_KEY = "lr-suite-keywords-prefs-v1";

  const KEYWORDS_CACHE_DB = "lr-suite-keywords";

  const KEYWORDS_STALE_HOURS = 30;

  const KEYWORDS_MESSAGE_MS = 120000;

  const KEYWORD_INDICATORS = {
    clicks: { label: "Clics", better: "up" },
    impressions: { label: "Impresiones", better: "up" },
    cost: { label: "Costo", better: "neutral" },
    conversions: { label: "Conversiones", better: "up" },
    ctr: { label: "CTR", better: "up" },
    cpa: { label: "Costo por conversión", better: "down" }
  };

  // Una marca es una cuenta de Google Ads con su propia carpeta de informes en Drive, que Nexus
  // alimenta. La sincronización publica una fila por marca —"keywords" la de la agencia,
  // "keywords:<marca>" las demás— y una fila pequeña "keywords-status" con la lista de todas.
  // El navegador descarga solo la marca que se está mirando: con doce cuentas, traerlas todas en
  // cada visita sería más de diez megas para ver una.
  const KEYWORDS_AGENCY_ID = "lima-retail";

  const panelKeywords = {
    model: null, // modelo de la cuenta de la agencia: de ahí sale la inversión de P&G
    status: null, // fila "keywords-status" de Supabase
    statusError: "", // lo que falló al leer esa fila, para avisarlo en pantalla
    statusPromise: null, // se lee una sola vez por visita
    marcas: [], // [{ id, nombre, folderId, dataKey, contentHash, lastSync, … }]
    prefs: readKeywordsPrefs(),
  };

  const keywordsBrands = new Map(); // id -> { model, meta, dataset, load }

  function keywordsBrandState(id) {
    let brand = keywordsBrands.get(id);
    if (!brand) {
      brand = {
        id,
        model: null,
        meta: null, // { lastSync, contentHash, origin: "publicado" | "navegador" }
        dataset: null,
        load: { started: false, loading: false, syncing: false, message: "", messageAt: 0, error: "" }
      };
      keywordsBrands.set(id, brand);
    }
    return brand;
  }

  // Mientras no llega el estado —y con la sincronización anterior, que no sabe de marcas— hay una
  // sola: la cuenta de la agencia, con la fila "keywords" de siempre.
  function keywordsMarcasDisponibles() {
    if (panelKeywords.marcas.length) return panelKeywords.marcas;
    return [{ id: KEYWORDS_AGENCY_ID, nombre: "Lima Retail", folderId: panelKeywords.status?.folderId || "", dataKey: "keywords", agencia: true, files: [] }];
  }

  function keywordsMarcaAgencia() {
    const marcas = keywordsMarcasDisponibles();
    return marcas.find((marca) => marca.agencia) || marcas.find((marca) => marca.id === KEYWORDS_AGENCY_ID) || marcas[0];
  }

  function keywordsMarcaActiva() {
    return keywordsMarcasDisponibles().find((marca) => marca.id === panelKeywords.prefs.marca) || keywordsMarcaAgencia();
  }

  function keywordsMarcaEstado(id) {
    return keywordsMarcasDisponibles().find((marca) => marca.id === id) || null;
  }

  function keywordsMarcaBrand() {
    return keywordsBrandState(keywordsMarcaActiva().id);
  }

  // Pérdidas y Ganancias solo mira la cuenta de la agencia: su estado de carga es el de esa marca.
  function keywordsAgencyLoad() {
    return keywordsBrandState(KEYWORDS_AGENCY_ID).load;
  }

  // La fila de estado trae una marca por cuenta. Si viene de la sincronización anterior, se la
  // trata como la única marca para que la pantalla siga funcionando sin tocar Supabase.
  function keywordsStatusMarcas(status) {
    if (Array.isArray(status?.marcas) && status.marcas.length) {
      return status.marcas.map((marca) => ({
        id: marca.id,
        nombre: marca.nombre || marca.id,
        folderId: marca.folderId || "",
        dataKey: marca.dataKey || (marca.id === KEYWORDS_AGENCY_ID ? "keywords" : `keywords:${marca.id}`),
        agencia: Boolean(marca.agencia),
        discovery: marca.discovery || "",
        lastSync: marca.lastSync || status.lastSync || "",
        lastChange: marca.lastChange || "",
        contentHash: marca.contentHash || "",
        files: marca.files || [],
        errors: marca.errors || []
      }));
    }
    if (!status) return [];
    return [
      {
        id: KEYWORDS_AGENCY_ID,
        nombre: "Lima Retail",
        folderId: status.folderId || "",
        dataKey: "keywords",
        agencia: true,
        discovery: status.discovery || "",
        lastSync: status.lastSync || "",
        lastChange: status.lastChange || "",
        contentHash: status.contentHash || "",
        files: status.files || [],
        errors: status.errors || []
      }
    ];
  }

  const keywordReport = () => window.LRKeywordReport || null;

  const keywordRound = (value) => Math.round(value * 100) / 100;

  function readKeywordsPrefs() {
    // monthDefaultAtSave: cuál era el último mes disponible cuando se eligió otro a mano. Sirve
    // para caducar esa elección en cuanto entra un informe más nuevo.
    const defaults = { marca: "", month: "", monthDefaultAtSave: "", campaign: "all", indicator: "clicks", views: {}, showIdle: {}, showInactive: false };
    try {
      const saved = JSON.parse(localStorage.getItem(KEYWORDS_PREFS_KEY) || "{}");
      return {
        ...defaults,
        ...saved,
        views: saved.views && typeof saved.views === "object" ? saved.views : {},
        showIdle: saved.showIdle && typeof saved.showIdle === "object" ? saved.showIdle : {}
      };
    } catch {
      return defaults;
    }
  }

  function saveKeywordsPrefs() {
    try {
      localStorage.setItem(KEYWORDS_PREFS_KEY, JSON.stringify(panelKeywords.prefs));
    } catch {
      // Los filtros siguen activos durante la sesión aunque el navegador no los guarde.
    }
  }

  // Caché del modelo en IndexedDB. Cualquier fallo se trata como "sin caché".
  function keywordsCacheRequest(mode, action) {
    return new Promise((resolve) => {
      try {
        const request = indexedDB.open(KEYWORDS_CACHE_DB, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("cache");
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const db = request.result;
          try {
            const transaction = db.transaction("cache", mode);
            const operation = action(transaction.objectStore("cache"));
            transaction.oncomplete = () => {
              db.close();
              resolve(operation?.result ?? null);
            };
            transaction.onerror = transaction.onabort = () => {
              db.close();
              resolve(null);
            };
          } catch {
            db.close();
            resolve(null);
          }
        };
      } catch {
        resolve(null);
      }
    });
  }

  // La marca de la agencia conserva la clave "model" de antes: así la caché que ya tiene el
  // navegador sigue valiendo y no se vuelve a descargar nada el día del cambio.
  const keywordsCacheKey = (id) => (id === KEYWORDS_AGENCY_ID ? "model" : `model:${id}`);

  async function readKeywordsCache(id) {
    const entry = await keywordsCacheRequest("readonly", (store) => store.get(keywordsCacheKey(id)));
    const report = keywordReport();
    return entry && report && entry.schemaVersion === report.SCHEMA_VERSION && entry.model?.months ? entry : null;
  }

  function setKeywordsModel(id, model, meta) {
    const brand = keywordsBrandState(id);
    brand.model = model;
    brand.meta = meta;
    brand.dataset = null;
    // Pérdidas y Ganancias toma la inversión en Google Ads de la cuenta de la agencia, no de la
    // marca que se esté mirando aquí.
    if (id === KEYWORDS_AGENCY_ID) panelKeywords.model = model;
    keywordsCacheRequest("readwrite", (store) => store.put({ schemaVersion: model.schemaVersion, model, meta }, keywordsCacheKey(id)));
  }

  function keywordsPublishedDrive(marca) {
    return {
      folderId: marca?.folderId || "",
      discovery: marca?.discovery || "",
      lastSync: marca?.lastSync || "",
      files: (marca?.files || []).map(({ status: _status, ...file }) => file)
    };
  }

  // Interpreta los CSV guardados por Supabase. Un archivo que no es un informe se informa y se omite.
  function parseKeywordFiles(files) {
    const report = keywordReport();
    const months = [];
    (files || []).forEach((file) => {
      try {
        months.push(report.parseReport(file.csv, file).month);
      } catch (error) {
        console.warn(`Informe de palabras clave omitido («${file.name}»): ${error.message}`);
      }
    });
    return months;
  }

  async function loadPublishedKeywords(client, marca) {
    const { data, error } = await client.from(PRIVATE_DATA_TABLE).select("payload").eq("key", marca.dataKey).maybeSingle();
    if (error || !Array.isArray(data?.payload?.files)) {
      if (error) console.warn(`No se pudieron cargar los informes de palabras clave de ${marca.nombre}:`, error.message);
      return false;
    }
    const model = keywordReport().buildModel(parseKeywordFiles(data.payload.files), keywordsPublishedDrive(marca));
    setKeywordsModel(marca.id, model, { lastSync: marca.lastSync, contentHash: data.payload.contentHash || marca.contentHash, origin: "publicado" });
    return true;
  }

  // La fila pequeña "keywords-status" trae la lista de marcas con su hash y su última
  // sincronización. Se lee una sola vez por visita y se guarda en la caché —sin los manifiestos,
  // que son lo pesado— para poder pintar el selector de marca antes de que conteste Supabase.
  async function ensureKeywordsStatus() {
    if (panelKeywords.statusPromise) return panelKeywords.statusPromise;
    panelKeywords.statusPromise = (async () => {
      const guardadas = await keywordsCacheRequest("readonly", (store) => store.get("marcas"));
      if (Array.isArray(guardadas) && guardadas.length && !panelKeywords.marcas.length) panelKeywords.marcas = guardadas;
      const client = ensureSharedPendingClient();
      if (!client || !getSuiteAccessSession()) {
        // Todavía no hay sesión: no se da por leído, o al entrar nadie volvería a pedirlo.
        panelKeywords.statusPromise = null;
        return;
      }
      const { data, error } = await client.from(PRIVATE_DATA_TABLE).select("payload").eq("key", "keywords-status").maybeSingle();
      if (error) {
        console.warn("No se pudo leer el estado de la sincronización de palabras clave:", error.message);
        panelKeywords.statusError = "No se pudieron leer los datos desde Supabase. Recarga la página o pulsa «Actualizar».";
        return;
      }
      panelKeywords.status = data?.payload || null;
      const marcas = keywordsStatusMarcas(panelKeywords.status);
      if (marcas.length) {
        panelKeywords.marcas = marcas;
        keywordsCacheRequest("readwrite", (store) =>
          store.put(
            marcas.map(({ files: _files, errors: _errors, ...marca }) => marca),
            "marcas"
          )
        );
      }
    })();
    return panelKeywords.statusPromise;
  }

  // Al abrir el módulo: primero la caché local de esa marca; luego la fila pequeña
  // "keywords-status" y, solo si el contenido publicado cambió y es más reciente que la caché, la
  // fila grande de la marca. Sin marca (lo llama Pérdidas y Ganancias) se carga la de la agencia.
  async function ensureKeywordsLoaded(marcaId) {
    if (!keywordReport()) return;
    await ensureKeywordsStatus();
    await loadKeywordsMarca(keywordsMarcaEstado(marcaId || "") || keywordsMarcaAgencia());
  }

  async function loadKeywordsMarca(marca) {
    const brand = keywordsBrandState(marca.id);
    if (brand.load.started) return;
    brand.load.started = true;
    brand.load.loading = true;
    rerenderKeywords();
    try {
      const cache = await readKeywordsCache(marca.id);
      if (cache && !brand.model) {
        brand.model = cache.model;
        brand.meta = cache.meta || null;
        brand.dataset = null;
        if (marca.id === KEYWORDS_AGENCY_ID) panelKeywords.model = cache.model;
        rerenderKeywords();
      }
      const client = ensureSharedPendingClient();
      if (!client || !getSuiteAccessSession()) return;
      if (panelKeywords.statusError) {
        if (!brand.model) brand.load.error = panelKeywords.statusError;
        return;
      }
      if (!panelKeywords.status) return;
      const publishedAt = Date.parse(marca.lastSync) || 0;
      const cachedAt = Date.parse(brand.meta?.lastSync) || 0;
      if (brand.model && brand.meta?.contentHash && brand.meta.contentHash === marca.contentHash) {
        // Mismo contenido: solo se actualiza la fecha de la sincronización, sin descargar los informes.
        if (publishedAt > cachedAt) {
          setKeywordsModel(marca.id, { ...brand.model, drive: keywordsPublishedDrive(marca) }, { ...brand.meta, lastSync: marca.lastSync });
        }
      } else if (
        brand.model &&
        brand.meta?.origin === "navegador" &&
        !brand.meta.partial &&
        Date.parse(marca.lastChange || "") &&
        Date.parse(marca.lastChange) + 300000 <= cachedAt
      ) {
        // El botón «Actualizar» baja las hojas de Drive y arma el modelo aquí, sin hash. Como
        // ese modelo no coincidía con el publicado, al día siguiente se volvían a bajar ~1,3 MB
        // aunque nada hubiera cambiado. Si el navegador leyó Drive más de cinco minutos después
        // del último cambio en la carpeta, su copia es la misma que la publicada: se adopta el
        // hash y se evita la descarga.
        setKeywordsModel(
          marca.id,
          { ...brand.model, drive: keywordsPublishedDrive(marca) },
          { ...brand.meta, lastSync: marca.lastSync, contentHash: marca.contentHash }
        );
      } else if (!brand.model || publishedAt >= cachedAt) {
        // La caché gana solo si es más reciente que lo publicado (un "Actualizar" posterior al cron).
        const loaded = await loadPublishedKeywords(client, marca);
        if (!loaded && !brand.model) brand.load.error = "No se pudieron leer los informes desde Supabase. Pulsa «Actualizar».";
      }
    } catch (error) {
      console.warn("No se pudo cargar el análisis de palabras clave:", error);
      if (!brand.model) brand.load.error = "No se pudieron cargar los datos. Recarga la página.";
    } finally {
      brand.load.loading = false;
      rerenderKeywords();
    }
  }

  function keywordsSyncErrorMessage(error) {
    const code = String(error?.code || "");
    const message = String(error?.message || "");
    if (code === "PGRST202" || /could not find the function/i.test(message)) {
      return "Falta instalar la sincronización en Supabase: ejecuta src/modules/analisis-palabras-clave/BBDD/sincronizacion-drive.sql.";
    }
    if (code === "42501") return "Tu usuario no tiene permiso para leer la carpeta de palabras clave.";
    return message || "error desconocido";
  }

  // Botón "Actualizar": descarga cada hoja directo de Google (la exportación CSV responde con CORS
  // abierto, sin API key). Supabase solo lista la carpeta, para encontrar meses nuevos al instante.
  async function refreshKeywordsFromDrive(marcaId) {
    const report = keywordReport();
    const marca = typeof marcaId === "string" ? keywordsMarcaEstado(marcaId) || keywordsMarcaAgencia() : keywordsMarcaActiva();
    const brand = keywordsBrandState(marca.id);
    if (brand.load.syncing || !report) return;
    brand.load.syncing = true;
    brand.load.error = "";
    brand.load.message = "";
    rerenderKeywords();
    try {
      const known = brand.model?.drive?.files?.length ? brand.model.drive : keywordsPublishedDrive(marca);
      let files = known.files || [];
      let folderId = known.folderId || "";
      let discovery = known.discovery || "manifest";
      let listingError = "";
      const client = ensureSharedPendingClient();
      if (client && getSuiteAccessSession()) {
        try {
          // La sincronización anterior no sabe de marcas y su RPC no acepta parámetro: con la
          // cuenta de la agencia se vuelve a preguntar sin él, así el botón sigue sirviendo
          // aunque el SQL nuevo no esté instalado todavía.
          let { data, error } = await client.rpc("list_lr_suite_keyword_files", { p_marca: marca.id });
          if (error && String(error.code || "") === "PGRST202" && marca.id === KEYWORDS_AGENCY_ID) {
            ({ data, error } = await client.rpc("list_lr_suite_keyword_files"));
          }
          if (error) listingError = keywordsSyncErrorMessage(error);
          else if (Array.isArray(data?.files) && data.files.length) {
            files = data.files.map(({ status: _status, ...file }) => file);
            folderId = data.folderId || folderId;
            discovery = data.discovery || discovery;
          }
        } catch (error) {
          listingError = keywordsSyncErrorMessage(error);
        }
        if (listingError) console.warn("No se pudo listar la carpeta de Drive desde Supabase:", listingError);
      }
      files = files.filter(report.isReportFile);

      if (!files.length) {
        // Sin hojas conocidas: se recarga la última versión publicada.
        const reloaded = client && panelKeywords.status ? await loadPublishedKeywords(client, marca) : false;
        if (reloaded) {
          brand.load.message = "Se recargó la última versión publicada";
          brand.load.messageAt = Date.now();
        } else {
          brand.load.error = listingError || "No hay hojas de Drive conocidas todavía. Instala la sincronización en Supabase.";
        }
        return;
      }

      const results = await Promise.allSettled(
        files.map((file) =>
          fetch(report.exportUrl(file), { cache: "no-store" })
            .then((response) => {
              if (!response.ok) throw new Error(`Google respondió ${response.status}`);
              return response.text();
            })
            .then((text) => report.parseReport(text, file).month)
        )
      );
      const months = [];
      const failed = [];
      results.forEach((result, index) => {
        if (result.status === "fulfilled") months.push(result.value);
        else {
          failed.push(files[index]);
          console.warn(`No se pudo leer «${files[index].name}»:`, result.reason?.message || result.reason);
        }
      });
      if (!months.length) {
        brand.load.error = "No se pudo leer ninguna hoja de Drive. Se conservan los datos anteriores.";
        return;
      }
      // Una hoja que falla conserva su mes anterior.
      const kept = (brand.model?.months || []).filter((month) => failed.some((file) => file.id === month.driveFileId));
      const now = new Date().toISOString();
      setKeywordsModel(marca.id, report.buildModel([...months, ...kept], { folderId, discovery, lastSync: now, files }), {
        lastSync: now,
        contentHash: null,
        origin: "navegador",
        // Si alguna hoja no se pudo leer, esta copia no equivale a la publicada y no se puede
        // adoptar su hash para ahorrarse la descarga.
        partial: failed.length > 0
      });
      brand.load.message = `${months.length} ${months.length === 1 ? "mes actualizado" : "meses actualizados"} desde Drive ahora${
        failed.length ? ` · ${failed.length} ${failed.length === 1 ? "hoja no se pudo leer" : "hojas no se pudieron leer"}` : ""
      }`;
      brand.load.messageAt = Date.now();
    } catch (error) {
      brand.load.error = `No se pudo actualizar desde Drive: ${error.message || error}`;
    } finally {
      brand.load.syncing = false;
      rerenderKeywords();
    }
  }

  function sumKeywordMetrics(items) {
    const totals = { count: items.length, active: 0, converting: 0, impressions: 0, clicks: 0, cost: 0, conversions: 0, wasted: 0, wastedCount: 0 };
    items.forEach((item) => {
      totals.impressions += item.impressions;
      totals.clicks += item.clicks;
      totals.cost += item.cost;
      totals.conversions += item.conversions;
      if (item.impressions > 0) totals.active += 1;
      if (item.conversions > 0) totals.converting += 1;
      if (item.cost > 0 && !item.conversions) {
        totals.wasted += item.cost;
        totals.wastedCount += 1;
      }
    });
    totals.cost = keywordRound(totals.cost);
    totals.conversions = keywordRound(totals.conversions);
    totals.wasted = keywordRound(totals.wasted);
    return totals;
  }

  // Una palabra clave en varios grupos de anuncios se suma en una fila. Estado, motivos, cuota y nivel
  // de calidad salen de la fila con más impresiones.
  function groupKeywordRows(rows) {
    const report = keywordReport();
    const groups = new Map();
    rows.forEach((row) => {
      const key = report.keywordKey(row);
      let item = groups.get(key);
      if (!item) {
        item = { key, keyword: row.keyword, matchType: row.matchType, campaign: row.campaign, adGroups: [], impressions: 0, clicks: 0, cost: 0, conversions: 0, lead: row };
        groups.set(key, item);
      }
      item.impressions += row.impressions;
      item.clicks += row.clicks;
      item.cost += row.cost;
      item.conversions += row.conversions;
      if (row.adGroup && !item.adGroups.includes(row.adGroup)) item.adGroups.push(row.adGroup);
      if (row.impressions > item.lead.impressions) item.lead = row;
    });
    return [...groups.values()].map((item) => ({ ...item, cost: keywordRound(item.cost), conversions: keywordRound(item.conversions) }));
  }

  function keywordCampaignStatus(rows) {
    const all = (pattern) => rows.length > 0 && rows.every((row) => pattern.test(normalizeText(row.reasons)));
    if (all(/campana detenida/)) return "Campaña detenida";
    if (all(/campana quitada/)) return "Campaña quitada";
    return "Activa";
  }

  // Datos listos para pintar, recalculados solo cuando cambia el modelo. Las campañas excluidas se
  // quitan aquí también, por si el modelo viene de una caché anterior a la exclusión.
  function keywordsDataset(brand) {
    const report = keywordReport();
    if (!report || !brand?.model) return null;
    if (brand.dataset?.model === brand.model) return brand.dataset.data;
    const model = report.applyExclusions(brand.model);
    const months = model.months.map((month) => {
      const campaigns = new Map();
      month.keywords.forEach((row) => {
        if (!campaigns.has(row.campaign)) campaigns.set(row.campaign, { name: row.campaign, rows: [] });
        campaigns.get(row.campaign).rows.push(row);
      });
      campaigns.forEach((campaign) => {
        campaign.keywords = groupKeywordRows(campaign.rows);
        campaign.totals = sumKeywordMetrics(campaign.keywords);
        campaign.status = keywordCampaignStatus(campaign.rows);
      });
      const keywords = [...campaigns.values()].flatMap((campaign) => campaign.keywords);
      return { ...month, campaigns, byKey: new Map(keywords.map((item) => [item.key, item])), totals: sumKeywordMetrics(keywords) };
    });
    const campaignTotals = new Map();
    months.forEach((month) => {
      month.campaigns.forEach((campaign) => {
        const total = campaignTotals.get(campaign.name) || { name: campaign.name, cost: 0, impressions: 0 };
        total.cost += campaign.totals.cost;
        total.impressions += campaign.totals.impressions;
        campaignTotals.set(campaign.name, total);
      });
    });
    const data = {
      model,
      months,
      campaigns: [...campaignTotals.values()].sort(
        (a, b) => b.cost - a.cost || b.impressions - a.impressions || a.name.localeCompare(b.name, "es")
      ),
      multiYear: new Set(months.map((month) => month.id.slice(0, 4))).size > 1
    };
    brand.dataset = { model: brand.model, data };
    return data;
  }

  function keywordMetricValue(totals, indicator) {
    if (!totals) return null;
    if (indicator === "ctr") return totals.impressions ? totals.clicks / totals.impressions : null;
    if (indicator === "cpa") return totals.conversions ? totals.cost / totals.conversions : null;
    return totals[indicator];
  }

  const keywordMoneyFormats = new Map();

  function fmtKeywordMoney(value, currency = "USD") {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";
    let format = keywordMoneyFormats.get(currency);
    if (!format) {
      try {
        format = new Intl.NumberFormat("es-PE", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
      } catch {
        format = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
      keywordMoneyFormats.set(currency, format);
    }
    return format.format(value).replace(/\s/g, " ");
  }

  const keywordPercentFormat = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const keywordCountFormat = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });

  const fmtKeywordPercent = (value) => (value === null || value === undefined ? "—" : `${keywordPercentFormat.format(value * 100)}%`);

  const fmtKeywordCount = (value) => keywordCountFormat.format(value);

  function fmtKeywordIndicator(value, indicator, currency) {
    if (value === null || value === undefined) return "—";
    if (indicator === "cost" || indicator === "cpa") return fmtKeywordMoney(value, currency);
    if (indicator === "ctr") return fmtKeywordPercent(value);
    return fmtKeywordCount(value);
  }

  // Nombre amigable: sin prefijos técnicos ("Search 2026 |", "LR", "SKAG") y sin mayúsculas sostenidas.
  function keywordCampaignName(name) {
    let friendly = String(name || "")
      .replace(/^(?:(?:search|b[uú]squeda|pmax|performance max|display|skag|lr)\b[\s\-_:|·]*|20\d{2}\b[\s\-_:|·]*)+/i, "")
      .trim();
    if (!friendly) friendly = String(name || "");
    if (friendly === friendly.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(friendly)) friendly = friendly.toLowerCase();
    return friendly.charAt(0).toUpperCase() + friendly.slice(1);
  }

  function keywordStatusTone(status) {
    const value = normalizeText(status);
    if (/no apta|rechaz/.test(value)) return "rose";
    if (/limitad/.test(value)) return "amber";
    if (/apta|aprobad|habilitad/.test(value)) return "green";
    return "";
  }

  function keywordReading(item, campaignTotals) {
    if (!item.impressions) return ["Sin impresiones", ""];
    if (!item.clicks) return ["Sin clics", ""];
    if (!item.conversions) return item.cost > 0 ? ["Gasta sin convertir", "rose"] : ["Sin conversiones", ""];
    const campaignCpa = keywordMetricValue(campaignTotals, "cpa");
    return campaignCpa === null || item.cost / item.conversions <= campaignCpa + 1e-9 ? ["Eficiente", "green"] : ["CPA alto", "amber"];
  }

  function keywordMonthShort(month, multiYear) {
    const short = month.label.slice(0, 3);
    return multiYear ? `${short} ${month.id.slice(2, 4)}` : short;
  }

  function keywordChangeText(current, previous, better) {
    if (current === null || current === undefined || previous === null || previous === undefined) {
      return `<span class="keywords-change">—</span>`;
    }
    if (!previous) {
      // Sin base para un porcentaje: el mes anterior fue 0.
      const tone = !current || better === "neutral" ? "" : better === "down" ? "down" : "up";
      return `<span class="keywords-change ${tone}" title="El mes anterior fue 0">${current ? "desde 0" : "—"}</span>`;
    }
    const change = ((current - previous) / Math.abs(previous)) * 100;
    const tone = better === "neutral" || Math.abs(change) < 0.05 ? "" : (better === "down" ? change < 0 : change > 0) ? "up" : "down";
    return `<span class="keywords-change ${tone}">${change > 0 ? "+" : ""}${change.toFixed(1)}%</span>`;
  }

  // Mini gráfica del indicador en todos los meses; marca el mes elegido. Un mes sin dato corta la línea.
  function keywordSparkline(data, values, selectedIndex, indicator, label) {
    const width = 92;
    const height = 28;
    const pad = 3;
    const valid = values.filter((value) => typeof value === "number");
    if (!valid.length) return `<svg class="keywords-spark" width="${width}" height="${height}" aria-hidden="true"></svg>`;
    const max = Math.max(...valid);
    const x = (index) => (values.length === 1 ? width / 2 : pad + (index * (width - pad * 2)) / (values.length - 1));
    const y = (value) => (max > 0 ? height - pad - (value / max) * (height - pad * 2) : height - pad);
    let path = "";
    let drawing = false;
    values.forEach((value, index) => {
      if (typeof value !== "number") {
        drawing = false;
        return;
      }
      path += `${drawing ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
      drawing = true;
    });
    const dots = values
      .map((value, index) =>
        typeof value !== "number"
          ? ""
          : index === selectedIndex
            ? `<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="3.2" fill="#1d4ed8" stroke="#fff" stroke-width="1.5"></circle>`
            : `<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="1.4" fill="#93c5fd"></circle>`
      )
      .join("");
    const summary = data.months
      .map((month, index) => `${keywordMonthShort(month, data.multiYear)} ${fmtKeywordIndicator(values[index] ?? null, indicator, month.currency)}`)
      .join(" · ");
    const description = `${KEYWORD_INDICATORS[indicator].label} de ${label} por mes: ${summary}`;
    return `
      <svg class="keywords-spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(description)}">
        <title>${escapeHtml(description)}</title>
        <line x1="0" x2="${width}" y1="${height - pad}" y2="${height - pad}" stroke="#e2e8f0"></line>
        <path d="${path}" fill="none" stroke="#2563eb" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"></path>
        ${dots}
      </svg>`;
  }

  function keywordTrendCell(data, monthIndex, indicator, series, existedBefore, label) {
    const previousMonth = data.months[monthIndex - 1];
    const change = !previousMonth
      ? `<span class="keywords-change">—</span>`
      : !existedBefore
        ? `<span class="keywords-change new" title="No estaba en el informe de ${escapeHtml(previousMonth.label)}">Nueva</span>`
        : keywordChangeText(series[monthIndex], series[monthIndex - 1], KEYWORD_INDICATORS[indicator].better);
    return `<div class="keywords-trend">${keywordSparkline(data, series, monthIndex, indicator, label)}${change}</div>`;
  }

  function keywordsSyncPanel() {
    const brand = keywordsMarcaBrand();
    const carga = brand.load;
    const busy = carga.syncing;
    let text = "";
    let tone = "";
    if (busy) text = "Leyendo las hojas de Drive…";
    else if (carga.error) {
      text = carga.error;
      tone = "error";
    } else if (carga.message && Date.now() - carga.messageAt < KEYWORDS_MESSAGE_MS) text = carga.message;
    else if (brand.meta?.lastSync) {
      text = `Datos actualizados: ${fmtDateTime(brand.meta.lastSync)}${brand.meta.origin === "navegador" ? " · desde este navegador" : ""}`;
    } else text = carga.loading ? "Cargando datos…" : "Sin datos sincronizados";
    return `
      <div class="keywords-sync">
        <button class="btn primary" type="button" data-keywords-sync ${busy || !keywordReport() ? "disabled" : ""}>
          <span class="financial-sync-icon ${busy ? "spinning" : ""}">${icons.refresh}</span>
          ${busy ? "Actualizando…" : "Actualizar"}
        </button>
        <p class="small keywords-sync-status ${tone}" role="status" aria-live="polite">${escapeHtml(text)}</p>
        <p class="small">Google Drive · diario a las 6:20 a. m.</p>
      </div>
    `;
  }

  function keywordsNotices(data) {
    const brand = keywordsMarcaBrand();
    const notices = [];
    const lastSync = Date.parse(brand.meta?.lastSync || "") || 0;
    if (lastSync && Date.now() - lastSync > KEYWORDS_STALE_HOURS * 3600000) {
      notices.push(
        `<div class="financial-notice">La última actualización tiene más de un día. Pulsa «Actualizar» o revisa el cron <code>lr-suite-keywords-daily</code> en Supabase.</div>`
      );
    }
    (data?.months || [])
      .filter((month) => month.check?.ok === false)
      .forEach((month) => {
        const diff = month.check.diff || {};
        const parts = [
          diff.impressions ? `impresiones ${diff.impressions > 0 ? "+" : ""}${fmtNumber(diff.impressions)}` : "",
          diff.clicks ? `clics ${diff.clicks > 0 ? "+" : ""}${fmtNumber(diff.clicks)}` : "",
          diff.conversions ? `conversiones ${diff.conversions > 0 ? "+" : ""}${fmtKeywordCount(diff.conversions)}` : "",
          Math.abs(diff.cost || 0) > 0.05 ? `costo ${fmtKeywordMoney(diff.cost, month.currency)}` : ""
        ].filter(Boolean);
        notices.push(
          `<div class="financial-notice error" role="alert">Las sumas de ${escapeHtml(month.label)} no cuadran con la fila «${escapeHtml(month.check.label || "Total")}» del informe (${escapeHtml(parts.join(", "))}). Revisa la hoja en Drive.</div>`
        );
      });
    const serverErrors = keywordsMarcaActiva().errors || panelKeywords.status?.errors || [];
    if (serverErrors.length && brand.meta?.origin === "publicado") {
      notices.push(
        `<div class="financial-notice">Aviso de la sincronización diaria: ${escapeHtml(serverErrors.slice(0, 2).join(" · "))}</div>`
      );
    }
    // Se nombra la hoja que se está usando y la que sobra: el aviso viejo decía «se usa la
    // modificada más recientemente» aunque muchas veces no fuera así, y no servía para saber
    // cuál borrar.
    (data?.model?.duplicates || []).forEach((dup) => {
      // Compatibilidad con el modelo guardado antes de este cambio, que era solo el id del mes.
      if (typeof dup === "string") {
        notices.push(
          `<div class="financial-notice">Hay más de una hoja para ${escapeHtml(dup)} en la carpeta.</div>`
        );
        return;
      }
      notices.push(
        `<div class="financial-notice">Hay dos hojas para ${escapeHtml(dup.id)} en la carpeta: se está usando <strong>${escapeHtml(dup.usado)}</strong> (${escapeHtml(dup.criterio)}) y se ignora <strong>${escapeHtml(dup.descartado)}</strong>. Borra la que sobre en Drive para que no quede al azar.</div>`
      );
    });
    return notices.join("");
  }

  // Una marca por cuenta de Google Ads. También se muestra cuando la marca elegida todavía no
  // tiene informes: sin el selector, esa pantalla sería un callejón sin salida.
  function keywordsMarcaField() {
    const activa = keywordsMarcaActiva();
    const options = keywordsMarcasDisponibles()
      .map((marca) => `<option value="${escapeHtml(marca.id)}" ${marca.id === activa.id ? "selected" : ""}>${escapeHtml(marca.nombre)}</option>`)
      .join("");
    return `
      <label class="keywords-field">
        <span>Marca</span>
        <span class="control">${icons.users}<select data-keywords-filter="marca" aria-label="Marca">${options}</select></span>
      </label>
    `;
  }

  function keywordsFilters(data, month, campaign, indicator) {
    const monthOptions = [...data.months]
      .reverse()
      .map(
        (item) =>
          `<option value="${item.id}" ${item.id === month.id ? "selected" : ""}>${escapeHtml(item.label)}${item.totals.impressions ? "" : " · sin actividad"}</option>`
      )
      .join("");
    const campaignOptions = data.campaigns
      .map(
        (item) =>
          `<option value="${escapeHtml(item.name)}" ${item.name === campaign ? "selected" : ""}>${escapeHtml(keywordCampaignName(item.name))}${item.impressions ? "" : " · sin actividad"}</option>`
      )
      .join("");
    const indicatorOptions = Object.entries(KEYWORD_INDICATORS)
      .map(([key, item]) => `<option value="${key}" ${key === indicator ? "selected" : ""}>${item.label}</option>`)
      .join("");
    const check = month.check || {};
    const checkText =
      check.ok === true
        ? `las sumas cuadran con la fila «${check.label}»`
        : check.ok === false
          ? `las sumas no cuadran con la fila «${check.label}»`
          : "el informe no trae fila de totales";
    return `
      <div class="panel keywords-filters">
        ${keywordsMarcaField()}
        <label class="keywords-field">
          <span>Mes</span>
          <span class="control">${icons.calendar}<select data-keywords-filter="month" aria-label="Mes">${monthOptions}</select></span>
        </label>
        <label class="keywords-field">
          <span>Campaña</span>
          <span class="control">${icons.megaphone}<select data-keywords-filter="campaign" aria-label="Campaña"><option value="all" ${campaign === "all" ? "selected" : ""}>Todas las campañas</option>${campaignOptions}</select></span>
        </label>
        <label class="keywords-field">
          <span>Indicador de tendencia</span>
          <span class="control">${icons.trend}<select data-keywords-filter="indicator" aria-label="Indicador de tendencia">${indicatorOptions}</select></span>
        </label>
        <p class="small keywords-period">${escapeHtml(
          `${month.period?.start ? `${fmtDate(month.period.start)} – ${fmtDate(month.period.end)}` : month.label} · Informe «${month.sourceFile || "sin nombre"}» · ${checkText} · montos en ${month.currency}`
        )}</p>
      </div>
    `;
  }

  function keywordMetricCard(label, value, detail, change, better, extraClass = "") {
    const badge =
      typeof change === "number" && Number.isFinite(change)
        ? `<span class="trend ${better === "neutral" ? "neutral" : (better === "down" ? change > 0 : change < 0) ? "bad" : ""}" title="Variación contra el mes anterior">${change >= 0 ? "↗" : "↘"} ${Math.abs(change).toFixed(1)}%</span>`
        : "";
    return `
      <article class="metric-card ${extraClass}">
        <div class="metric-head">
          <p class="metric-label">${label}</p>
          ${badge}
        </div>
        <p class="metric-value">${value}</p>
        <p class="metric-detail">${detail}</p>
      </article>
    `;
  }

  function keywordsMetrics(current, previous, month, previousMonth) {
    const totals = current.totals;
    const before = previous?.totals || null;
    const currency = month.currency;
    const change = (now, then) => (before && typeof now === "number" && typeof then === "number" && then !== 0 ? ((now - then) / Math.abs(then)) * 100 : null);
    const cpa = keywordMetricValue(totals, "cpa");
    const cpc = totals.clicks ? totals.cost / totals.clicks : null;
    return `
      <div class="metrics keywords-metrics">
        ${keywordMetricCard("Palabras clave activas", fmtNumber(totals.active), `${fmtNumber(totals.converting)} convierten · ${fmtNumber(totals.count)} en el informe`, change(totals.active, before?.active), "up")}
        ${keywordMetricCard("Impresiones", fmtNumber(totals.impressions), before ? `${fmtNumber(before.impressions)} en ${escapeHtml(previousMonth.label)}` : "Sin mes anterior para comparar", change(totals.impressions, before?.impressions), "up")}
        ${keywordMetricCard("Clics", fmtNumber(totals.clicks), `CTR ${fmtKeywordPercent(keywordMetricValue(totals, "ctr"))}`, change(totals.clicks, before?.clicks), "up")}
        ${keywordMetricCard("Costo", fmtKeywordMoney(totals.cost, currency), `CPC ${fmtKeywordMoney(cpc, currency)}`, change(totals.cost, before?.cost), "neutral")}
        ${keywordMetricCard("Conversiones", fmtKeywordCount(totals.conversions), `Tasa de conv. ${fmtKeywordPercent(totals.clicks ? totals.conversions / totals.clicks : null)}`, change(totals.conversions, before?.conversions), "up")}
        ${keywordMetricCard("Costo por conversión", fmtKeywordMoney(cpa, currency), cpa === null ? "Sin conversiones en el mes" : "Costo ÷ conversiones", change(cpa, before ? keywordMetricValue(before, "cpa") : null), "down")}
      </div>
    `;
  }

  function keywordScope(month, campaign) {
    if (!month) return null;
    if (campaign === "all") return { totals: month.totals };
    const found = month.campaigns.get(campaign);
    return { totals: found ? found.totals : sumKeywordMetrics([]) };
  }

  function keywordsDetailTable(data, month, monthIndex, campaign, indicator) {
    const currency = month.currency;
    const id = encodeURIComponent(campaign.name);
    const showIdle = Boolean(panelKeywords.prefs.showIdle[campaign.name]);
    const sorted = [...campaign.keywords].sort(
      (a, b) => b.cost - a.cost || b.impressions - a.impressions || b.clicks - a.clicks || a.keyword.localeCompare(b.keyword, "es")
    );
    const active = sorted.filter((item) => item.impressions > 0);
    const idle = sorted.filter((item) => !item.impressions);
    const previousMonth = data.months[monthIndex - 1];
    // Algunas exportaciones traen "% perdidas por ranking" y "% parte superior"; esta cuenta trae la
    // cuota de impresiones de búsqueda y el nivel de calidad.
    const rankFormat = month.keywords.some((row) => "lostRank" in row);
    const shareCell = (lead) => {
      const main = rankFormat ? lead.lostRank : lead.impressionShare;
      const second = rankFormat ? (lead.topShare ? `${lead.topShare} parte sup.` : "") : lead.qualityScore ? `NC ${lead.qualityScore}/10` : "";
      const title = rankFormat
        ? ""
        : [
            lead.expectedCtr ? `CTR previsto: ${lead.expectedCtr}` : "",
            lead.landingPage ? `Experiencia en la página de destino: ${lead.landingPage}` : "",
            lead.adRelevance ? `Relevancia del anuncio: ${lead.adRelevance}` : ""
          ]
            .filter(Boolean)
            .join(" · ");
      return `${main ? escapeHtml(main) : "—"}${second ? `<span class="keywords-sub" ${title ? `title="${escapeHtml(title)}"` : ""}>${escapeHtml(second)}</span>` : ""}`;
    };
    const row = (item) => {
      const lead = item.lead;
      const [reading, tone] = keywordReading(item, campaign.totals);
      const series = data.months.map((other) => keywordMetricValue(other.byKey.get(item.key), indicator));
      const groups =
        item.adGroups.length > 1
          ? `<span title="${escapeHtml(item.adGroups.join(", "))}">${item.adGroups.length} grupos de anuncios</span>`
          : escapeHtml(item.adGroups[0] || "Sin grupo");
      return `
        <tr>
          <td class="keywords-word"><strong>${escapeHtml(item.keyword)}</strong><span class="keywords-sub">${escapeHtml(item.matchType || "—")} · ${groups}</span></td>
          <td><span class="badge ${keywordStatusTone(lead.status)}">${escapeHtml(lead.status || "—")}</span>${lead.reasons ? `<span class="keywords-reasons">${escapeHtml(lead.reasons)}</span>` : ""}</td>
          <td class="right">${fmtNumber(item.impressions)}</td>
          <td class="right">${fmtNumber(item.clicks)}</td>
          <td class="right">${fmtKeywordPercent(keywordMetricValue(item, "ctr"))}</td>
          <td class="right">${fmtKeywordMoney(item.clicks ? item.cost / item.clicks : null, currency)}</td>
          <td class="right">${fmtKeywordMoney(item.cost, currency)}</td>
          <td class="right">${fmtKeywordCount(item.conversions)}</td>
          <td class="right">${fmtKeywordMoney(keywordMetricValue(item, "cpa"), currency)}</td>
          <td class="right">${shareCell(lead)}</td>
          <td>${keywordTrendCell(data, monthIndex, indicator, series, Boolean(previousMonth?.byKey.has(item.key)), `«${item.keyword}»`)}</td>
          <td><span class="badge ${tone}">${reading}</span></td>
        </tr>
      `;
    };
    const totals = campaign.totals;
    const campaignSeries = data.months.map((other) => keywordMetricValue(other.campaigns.get(campaign.name)?.totals, indicator));
    const rows = [
      active.length
        ? active.map(row).join("")
        : `<tr class="keywords-note-row"><td colspan="12">Ninguna palabra clave de esta campaña tuvo impresiones en ${escapeHtml(month.label)}.</td></tr>`,
      idle.length
        ? `<tr class="keywords-note-row"><td colspan="12"><button class="keywords-link" type="button" data-keywords-idle data-campaign="${id}" aria-expanded="${showIdle}">${showIdle ? "Ocultar" : "Mostrar"} ${fmtNumber(idle.length)} ${idle.length === 1 ? "palabra clave" : "palabras clave"} sin impresiones</button></td></tr>`
        : "",
      showIdle ? idle.map(row).join("") : ""
    ].join("");
    return `
      <div class="table-wrap">
        <table class="keywords-table">
          <thead>
            <tr>
              <th scope="col">Palabra clave</th>
              <th scope="col">Estado</th>
              <th scope="col" class="right">Impr.</th>
              <th scope="col" class="right">Clics</th>
              <th scope="col" class="right">CTR</th>
              <th scope="col" class="right">CPC</th>
              <th scope="col" class="right">Costo</th>
              <th scope="col" class="right">Conv.</th>
              <th scope="col" class="right">Costo/conv.</th>
              <th scope="col" class="right" title="${rankFormat ? "% de impresiones perdidas por ranking; debajo, % en la parte superior" : "Porcentaje de impresiones de búsqueda; debajo, nivel de calidad"}">${rankFormat ? "% perdidas ranking" : "Cuota impr."}</th>
              <th scope="col">Tendencia · ${escapeHtml(KEYWORD_INDICATORS[indicator].label)}</th>
              <th scope="col">Lectura</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">Total de la campaña</td>
              <td class="right">${fmtNumber(totals.impressions)}</td>
              <td class="right">${fmtNumber(totals.clicks)}</td>
              <td class="right">${fmtKeywordPercent(keywordMetricValue(totals, "ctr"))}</td>
              <td class="right">${fmtKeywordMoney(totals.clicks ? totals.cost / totals.clicks : null, currency)}</td>
              <td class="right">${fmtKeywordMoney(totals.cost, currency)}</td>
              <td class="right">${fmtKeywordCount(totals.conversions)}</td>
              <td class="right">${fmtKeywordMoney(keywordMetricValue(totals, "cpa"), currency)}</td>
              <td class="right">—</td>
              <td>${keywordTrendCell(data, monthIndex, indicator, campaignSeries, Boolean(previousMonth?.campaigns.has(campaign.name)), "la campaña")}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function keywordsEvolutionTable(data, month, campaign, indicator) {
    const id = encodeURIComponent(campaign.name);
    const showIdle = Boolean(panelKeywords.prefs.showIdle[campaign.name]);
    const entries = new Map();
    data.months.forEach((other) => {
      other.campaigns.get(campaign.name)?.keywords.forEach((item) => {
        const entry = entries.get(item.key) || { key: item.key, keyword: item.keyword, matchType: item.matchType, byMonth: new Map(), items: [] };
        entry.byMonth.set(other.id, item);
        entry.items.push(item);
        entries.set(item.key, entry);
      });
    });
    const list = [...entries.values()]
      .map((entry) => ({ ...entry, totals: sumKeywordMetrics(entry.items) }))
      .sort((a, b) => b.totals.cost - a.totals.cost || b.totals.impressions - a.totals.impressions || a.keyword.localeCompare(b.keyword, "es"));
    const active = list.filter((entry) => entry.totals.impressions > 0);
    const idle = list.filter((entry) => !entry.totals.impressions);
    const columns = data.months.length + 2;
    // Intensidad relativa al máximo de la fila; "-" si la palabra clave no está en el informe del mes.
    const cells = (valueFor) => {
      const values = data.months.map(valueFor);
      const max = Math.max(0, ...values.filter((value) => typeof value === "number"));
      return values
        .map((value, index) => {
          const other = data.months[index];
          const selected = other.id === month.id ? "selected" : "";
          if (value === undefined) return `<td class="right muted ${selected}">-</td>`;
          if (value === null) return `<td class="right muted ${selected}">—</td>`;
          const alpha = max > 0 ? 0.04 + 0.3 * (value / max) : 0;
          return `<td class="right ${selected}" style="background: rgba(37, 99, 235, ${alpha.toFixed(3)})">${fmtKeywordIndicator(value, indicator, other.currency)}</td>`;
        })
        .join("");
    };
    const row = (entry) => `
      <tr>
        <th scope="row" class="keywords-word sticky"><strong>${escapeHtml(entry.keyword)}</strong><span class="keywords-sub">${escapeHtml(entry.matchType || "—")}</span></th>
        ${cells((other) => (entry.byMonth.has(other.id) ? keywordMetricValue(entry.byMonth.get(other.id), indicator) : undefined))}
        <td class="right accumulated">${fmtKeywordIndicator(keywordMetricValue(entry.totals, indicator), indicator, month.currency)}</td>
      </tr>
    `;
    const campaignMonths = data.months.map((other) => other.campaigns.get(campaign.name)).filter(Boolean);
    const campaignTotals = sumKeywordMetrics(campaignMonths.flatMap((item) => item.keywords));
    const rows = [
      active.length
        ? active.map(row).join("")
        : `<tr class="keywords-note-row"><td colspan="${columns}">Ninguna palabra clave de esta campaña tuvo impresiones en los meses cargados.</td></tr>`,
      idle.length
        ? `<tr class="keywords-note-row"><td colspan="${columns}"><button class="keywords-link" type="button" data-keywords-idle data-campaign="${id}" aria-expanded="${showIdle}">${showIdle ? "Ocultar" : "Mostrar"} ${fmtNumber(idle.length)} ${idle.length === 1 ? "palabra clave" : "palabras clave"} sin impresiones en ningún mes</button></td></tr>`
        : "",
      showIdle ? idle.map(row).join("") : ""
    ].join("");
    return `
      <div class="table-wrap">
        <table class="keywords-table keywords-evolution">
          <thead>
            <tr>
              <th scope="col" class="sticky">Palabra clave · ${escapeHtml(KEYWORD_INDICATORS[indicator].label)}</th>
              ${data.months.map((other) => `<th scope="col" class="right ${other.id === month.id ? "selected" : ""}" title="${escapeHtml(other.label)}">${keywordMonthShort(other, data.multiYear)}</th>`).join("")}
              <th scope="col" class="right accumulated">Acumulado</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <th scope="row" class="sticky">Total de la campaña</th>
              ${cells((other) => (other.campaigns.has(campaign.name) ? keywordMetricValue(other.campaigns.get(campaign.name).totals, indicator) : undefined))}
              <td class="right accumulated">${fmtKeywordIndicator(keywordMetricValue(campaignTotals, indicator), indicator, month.currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function keywordsCampaignCard(data, month, monthIndex, campaign, indicator) {
    const view = panelKeywords.prefs.views[campaign.name] === "evolution" ? "evolution" : "detail";
    const friendly = keywordCampaignName(campaign.name);
    const id = encodeURIComponent(campaign.name);
    const statusTone = campaign.status === "Activa" ? "green" : campaign.status === "Campaña detenida" ? "amber" : "";
    const totals = campaign.totals;
    return `
      <article class="panel keywords-campaign">
        <div class="keywords-campaign-head">
          <div>
            <div class="keywords-campaign-title">
              <strong>${escapeHtml(friendly)}</strong>
              <span class="badge ${statusTone}">${campaign.status}</span>
            </div>
            ${friendly !== campaign.name ? `<p class="small">${escapeHtml(campaign.name)}</p>` : ""}
            <p class="small">${fmtNumber(totals.active)} ${totals.active === 1 ? "palabra clave" : "palabras clave"} con impresiones de ${fmtNumber(totals.count)} · ${fmtKeywordMoney(totals.cost, month.currency)} de costo en ${escapeHtml(month.label)}</p>
          </div>
          <div class="keywords-views" role="group" aria-label="Vista de ${escapeHtml(friendly)}">
            <button type="button" class="${view === "detail" ? "active" : ""}" aria-pressed="${view === "detail"}" data-keywords-view="detail" data-campaign="${id}">Detalle del mes</button>
            <button type="button" class="${view === "evolution" ? "active" : ""}" aria-pressed="${view === "evolution"}" data-keywords-view="evolution" data-campaign="${id}">Evolución mensual</button>
          </div>
        </div>
        ${view === "evolution" ? keywordsEvolutionTable(data, month, campaign, indicator) : keywordsDetailTable(data, month, monthIndex, campaign, indicator)}
      </article>
    `;
  }

  function keywordsCampaignCards(data, month, monthIndex, campaignFilter, indicator) {
    const all = [...month.campaigns.values()];
    const hasActivity = (campaign) => campaign.totals.impressions > 0 || campaign.totals.cost > 0;
    if (campaignFilter !== "all") {
      const campaign = month.campaigns.get(campaignFilter);
      return campaign
        ? keywordsCampaignCard(data, month, monthIndex, campaign, indicator)
        : `<div class="panel financial-empty"><p>La campaña «${escapeHtml(keywordCampaignName(campaignFilter))}» no aparece en el informe de ${escapeHtml(month.label)}.</p></div>`;
    }
    // Ordenadas por costo. Las campañas sin impresiones ni costo en el mes se pliegan al final.
    const visible = all.filter(hasActivity).sort((a, b) => b.totals.cost - a.totals.cost || b.totals.impressions - a.totals.impressions);
    const inactive = all.filter((campaign) => !hasActivity(campaign)).sort((a, b) => a.name.localeCompare(b.name, "es"));
    const cards = [...visible, ...(panelKeywords.prefs.showInactive ? inactive : [])]
      .map((campaign) => keywordsCampaignCard(data, month, monthIndex, campaign, indicator))
      .join("");
    return `
      ${visible.length ? "" : `<div class="panel financial-empty"><p>Ninguna campaña tuvo impresiones ni costo en ${escapeHtml(month.label)}.</p></div>`}
      ${cards}
      ${
        inactive.length
          ? `<div class="keywords-inactive"><button class="btn" type="button" data-keywords-inactive aria-expanded="${panelKeywords.prefs.showInactive}">${panelKeywords.prefs.showInactive ? "Ocultar" : "Mostrar"} ${fmtNumber(inactive.length)} ${inactive.length === 1 ? "campaña" : "campañas"} sin actividad en ${escapeHtml(month.label)}</button></div>`
          : ""
      }
    `;
  }

  function keywordsFootnote(data) {
    const excluded = keywordReport()?.CONFIG.excludeCampaigns || [];
    return `
      <div class="panel keywords-notes">
        <strong>Cómo se lee</strong>
        <ul>
          <li>CTR = clics ÷ impresiones · CPC = costo ÷ clics · Costo/conv. = costo ÷ conversiones · Tasa de conv. = conversiones ÷ clics. Se calculan siempre sobre las sumas (de la palabra clave, la campaña, el mes o el acumulado), como Google Ads; nunca se promedian porcentajes.</li>
          <li>Una palabra clave es la combinación de campaña, texto y tipo de concordancia: si está en varios grupos de anuncios se suma en una sola fila y se sigue así mes a mes. «Nueva» indica que no estaba en el informe del mes anterior.</li>
          <li>Lectura: <strong>Eficiente</strong>, costo por conversión menor o igual al de su campaña; <strong>CPA alto</strong>, mayor al de su campaña; <strong>Gasta sin convertir</strong>, tuvo costo y ninguna conversión; <strong>Sin clics</strong>, tuvo impresiones pero ningún clic; <strong>Sin impresiones</strong>, no se mostró en el mes.</li>
          <li>Cuota impr.: porcentaje de impresiones de búsqueda que informa Google Ads, acotado (por ejemplo «&lt; 10%»). NC: nivel de calidad de 1 a 10 (pasa el cursor para ver sus componentes).</li>
          <li>Fuente: el «Informe de palabras clave de búsqueda» de cada mes en la carpeta de Drive. Las sumas de cada mes se comparan con la fila de totales del informe.${excluded.length ? ` Campañas excluidas: ${escapeHtml(excluded.join(", "))}.` : ""}</li>
        </ul>
      </div>
    `;
  }

  function keywordsModule() {
    const marca = keywordsMarcaActiva();
    ensureKeywordsLoaded(marca.id);
    const report = keywordReport();
    const brand = keywordsBrandState(marca.id);
    const data = keywordsDataset(brand);
    const head = header(
      "Análisis de Palabras Clave",
      "Comportamiento de las palabras clave de Google Ads por campaña y por marca, leído de los informes mensuales que Nexus deja en Drive.",
      keywordsSyncPanel()
    );
    if (!report || !data || !data.months.length) {
      const message = !report
        ? "No se pudo cargar el lector de informes (keyword-report.js). Recarga la página."
        : brand.load.loading || brand.load.syncing
          ? "Cargando los informes de palabras clave…"
          : brand.load.error
            ? "No hay datos para mostrar todavía."
            : panelKeywords.status
              ? `La sincronización no encontró informes de palabras clave de ${marca.nombre} en su carpeta de Drive.`
              : "Todavía no hay datos sincronizados. Instala la sincronización en Supabase (src/modules/analisis-palabras-clave/BBDD/sincronizacion-drive.sql) y pulsa «Actualizar».";
      shell(`
        <section class="module keywords-module">
          ${head}
          ${keywordsNotices(null)}
          ${keywordsMarcasDisponibles().length > 1 ? `<div class="panel keywords-filters">${keywordsMarcaField()}</div>` : ""}
          <div class="panel financial-empty"><p>${escapeHtml(message)}</p></div>
        </section>
      `);
      wireKeywordsModule();
      return;
    }

    const fallbackIndex = Math.max(0, data.months.findIndex((month) => month.id === data.model.defaultMonth));
    // El mes elegido a mano se guardaba para siempre, así que cuando entraba un informe nuevo
    // la pantalla seguía abriendo en el viejo y parecía que Drive no se había actualizado. Se
    // recuerda junto al mes que era el último en ese momento: en cuanto aparece otro más
    // reciente, la elección caduca sola y vuelve a abrir en el último.
    const mesPorDefectoCambio =
      panelKeywords.prefs.monthDefaultAtSave && panelKeywords.prefs.monthDefaultAtSave !== data.model.defaultMonth;
    const savedIndex = mesPorDefectoCambio
      ? -1
      : data.months.findIndex((month) => month.id === panelKeywords.prefs.month);
    const monthIndex = savedIndex >= 0 ? savedIndex : fallbackIndex;
    const month = data.months[monthIndex];
    const previousMonth = data.months[monthIndex - 1] || null;
    const campaign = panelKeywords.prefs.campaign !== "all" && data.campaigns.some((item) => item.name === panelKeywords.prefs.campaign) ? panelKeywords.prefs.campaign : "all";
    const indicator = KEYWORD_INDICATORS[panelKeywords.prefs.indicator] ? panelKeywords.prefs.indicator : "clicks";

    shell(`
      <section class="module keywords-module">
        ${head}
        ${keywordsNotices(data)}
        ${keywordsFilters(data, month, campaign, indicator)}
        ${keywordsMetrics(keywordScope(month, campaign), keywordScope(previousMonth, campaign), month, previousMonth)}
        ${keywordsCampaignCards(data, month, monthIndex, campaign, indicator)}
        ${keywordsFootnote(data)}
      </section>
    `);
    wireKeywordsModule();
  }

  function wireKeywordsModule() {
    document.querySelector("[data-keywords-sync]")?.addEventListener("click", refreshKeywordsFromDrive);
    document.querySelectorAll("[data-keywords-filter]").forEach((select) => {
      select.addEventListener("change", () => {
        panelKeywords.prefs[select.dataset.keywordsFilter] = select.value;
        if (select.dataset.keywordsFilter === "marca") {
          // El mes y la campaña guardados son de la otra cuenta: cada marca abre en su último
          // mes y con todas sus campañas.
          panelKeywords.prefs.month = "";
          panelKeywords.prefs.monthDefaultAtSave = "";
          panelKeywords.prefs.campaign = "all";
        }
        if (select.dataset.keywordsFilter === "month") {
          // Elegir el último mes no es una elección que haya que recordar: es lo que la
          // pantalla hace sola. Guardarlo era lo que congelaba la vista.
          const porDefecto = keywordsMarcaBrand().model?.defaultMonth || "";
          if (select.value === porDefecto) {
            panelKeywords.prefs.month = "";
            panelKeywords.prefs.monthDefaultAtSave = "";
          } else {
            panelKeywords.prefs.monthDefaultAtSave = porDefecto;
          }
        }
        saveKeywordsPrefs();
        keywordsModule();
      });
    });
    document.querySelectorAll("[data-keywords-view]").forEach((button) => {
      button.addEventListener("click", () => {
        panelKeywords.prefs.views[decodeURIComponent(button.dataset.campaign)] = button.dataset.keywordsView;
        saveKeywordsPrefs();
        keywordsModule();
      });
    });
    document.querySelectorAll("[data-keywords-idle]").forEach((button) => {
      button.addEventListener("click", () => {
        const name = decodeURIComponent(button.dataset.campaign);
        panelKeywords.prefs.showIdle[name] = !panelKeywords.prefs.showIdle[name];
        saveKeywordsPrefs();
        keywordsModule();
      });
    });
    document.querySelector("[data-keywords-inactive]")?.addEventListener("click", () => {
      panelKeywords.prefs.showInactive = !panelKeywords.prefs.showInactive;
      saveKeywordsPrefs();
      keywordsModule();
    });
  }

  const api = {configurar, KEYWORDS_PREFS_KEY, KEYWORDS_CACHE_DB, KEYWORDS_STALE_HOURS, KEYWORDS_MESSAGE_MS, KEYWORD_INDICATORS, KEYWORDS_AGENCY_ID, panelKeywords, keywordsBrands, keywordsBrandState, keywordsMarcasDisponibles, keywordsMarcaAgencia, keywordsMarcaActiva, keywordsMarcaEstado, keywordsMarcaBrand, keywordsAgencyLoad, keywordsStatusMarcas, keywordReport, keywordRound, readKeywordsPrefs, saveKeywordsPrefs, keywordsCacheRequest, keywordsCacheKey, readKeywordsCache, setKeywordsModel, keywordsPublishedDrive, parseKeywordFiles, loadPublishedKeywords, ensureKeywordsStatus, ensureKeywordsLoaded, loadKeywordsMarca, keywordsSyncErrorMessage, refreshKeywordsFromDrive, sumKeywordMetrics, groupKeywordRows, keywordCampaignStatus, keywordsDataset, keywordMetricValue, keywordMoneyFormats, fmtKeywordMoney, keywordPercentFormat, keywordCountFormat, fmtKeywordPercent, fmtKeywordCount, fmtKeywordIndicator, keywordCampaignName, keywordStatusTone, keywordReading, keywordMonthShort, keywordChangeText, keywordSparkline, keywordTrendCell, keywordsSyncPanel, keywordsNotices, keywordsMarcaField, keywordsFilters, keywordMetricCard, keywordsMetrics, keywordScope, keywordsDetailTable, keywordsEvolutionTable, keywordsCampaignCard, keywordsCampaignCards, keywordsFootnote, wireKeywordsModule, keywordsModule};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRKeywordsPantalla = api;
})(typeof window === 'undefined' ? globalThis : window);
