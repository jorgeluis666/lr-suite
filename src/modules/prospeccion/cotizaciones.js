(function (root) {
  'use strict';

  // Las cotizaciones: el estado, las reglas de negocio y la hoja de cálculo que entra y sale.
  //
  // 45 declaraciones y 477 líneas que salieron del index.html en la vigesimoquinta tanda, por nueve
  // inyecciones: 53 líneas por inyección. Lo que hace a este módulo barato de sacar no es el tamaño,
  // es que las cotizaciones NO PINTAN PANTALLA PROPIA. La pestaña «quotes» se dibuja en la del ACRM
  // —repintarCotizaciones() no hace más que llamar a acrmLeadsPintar()— así que aquí dentro no hay
  // nada atado al marco: son datos, reglas y formatos.
  //
  // ── Lo que se quedó fuera a propósito ───────────────────────────────────────────────────────────
  //
  // Hay una semilla que saca 497 líneas por siete inyecciones —proporción 71 en vez de 53, la segunda
  // mejor de las veinticinco tandas— y está mal. Se lleva spreadsheetRowsFromText y normalizeXlsHeader,
  // que no son de cotizaciones: las usan también uploadMetaSpend() y uploadCommercialTemplate(), del
  // panel financiero. Con esa semilla, Finanzas tendría que pedirle a LRCotizaciones cómo se lee una
  // hoja de cálculo. La proporción es una medida, no el objetivo: manda que la pieza sea de la casa.
  //
  // parseMoneyCell y parseImportedContacts sí entran, porque solo los llama importQuotesText().
  //
  // ── Lo que este módulo necesita y NO está en configurar() ───────────────────────────────────────
  //
  // La lista va más abajo, bajo DEPENDENCIAS IMPLÍCITAS, y la mantiene al día una guarda
  // (tests/dependencias/cabeceras.cjs). Aquí queda el porqué, que la lista no cuenta:
  //
  // No están en configurar() porque ninguna de las veinticuatro tandas anteriores las puso: la
  // herramienta que calcula las inyecciones no las ve —grafo-modulos.cjs solo registra declaraciones
  // cuyo nombre es un identificador, y «const {a, b} = window.LRModulo» es un patrón—. El index
  // desestructura 471 nombres así. Cambiar el criterio en este módulo y no en los otros treinta y
  // siete haría el conjunto menos parejo, no más; queda apuntado aquí y en MODULARIDAD.md.
  //
  // ── El index recupera 32 ────────────────────────────────────────────────────────────────────────
  //
  // Veinte de ellos no son para el index: se los pasa al configurar() de LRACRMPantalla, que es quien
  // pinta las cotizaciones. cerrar-grupo.cjs tampoco mira ahí, y por eso decía 24 y no 32. Ver
  // MODULARIDAD.md.

  // DEPENDENCIAS IMPLÍCITAS — 8 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 5 módulos:
  //   LRFormato       normalizeText, fmtDate, escapeHtml
  //   LRACRMPantalla  acrmLeadsAviso, acrmLeadsCargar
  //   LRSupabase      ensureSharedPendingClient (6 veces)
  //   LRFechas        localDayKey
  //   LRIdentidad     currentSuiteUserName

  let getSuiteAccessSession = () => {};
  let PRIVATE_DATA_TABLE = "";          // la herramienta lo tipa como [] y es "lr_suite_private_data"
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const writeStoredJson = almacen.writeStoredJson || (() => false);
  let leadsVisibles = () => {};
  let acrmLeadsPintar = () => {};
  let cargaDiferida = {};               // es un objeto que se muta, no una función
  let spreadsheetRowsFromText = () => {};
  let normalizeXlsHeader = () => {};
  let cargarUnaVez = () => {};

  function configurar(deps) {
    if (deps.getSuiteAccessSession !== undefined) getSuiteAccessSession = deps.getSuiteAccessSession;
    if (deps.PRIVATE_DATA_TABLE !== undefined) PRIVATE_DATA_TABLE = deps.PRIVATE_DATA_TABLE;
    if (deps.leadsVisibles !== undefined) leadsVisibles = deps.leadsVisibles;
    if (deps.acrmLeadsPintar !== undefined) acrmLeadsPintar = deps.acrmLeadsPintar;
    if (deps.cargaDiferida !== undefined) cargaDiferida = deps.cargaDiferida;
    if (deps.spreadsheetRowsFromText !== undefined) spreadsheetRowsFromText = deps.spreadsheetRowsFromText;
    if (deps.normalizeXlsHeader !== undefined) normalizeXlsHeader = deps.normalizeXlsHeader;
    if (deps.cargarUnaVez !== undefined) cargarUnaVez = deps.cargarUnaVez;
  }

  const panelQuotes = {
    // Las cotizaciones (clientes, contactos, telefonos y montos) no viven en este archivo, que es
    // publico: se leen de lr_acrm_cotizaciones despues del login (src/modules/prospeccion/
    // acrm-cotizaciones.js traduce la tabla al formato de siempre).
    lista: [],
    investments: {},
  };

  const QUOTE_INVESTMENT_STORAGE_KEY = "lr-suite-quote-investments-v1";
  // Esta línea estaba suelta en el index, debajo de la declaración, y sacar-modulo.cjs no la movió
  // porque solo mueve declaraciones. Se queda aquí, que es su sitio: un módulo que no arranca su
  // propio estado no se puede copiar a ninguna parte.
  try { panelQuotes.investments = JSON.parse(localStorage.getItem(QUOTE_INVESTMENT_STORAGE_KEY) || "{}"); } catch { panelQuotes.investments = {}; }

  function quoteInvestmentFor(monthKey) {
    const value = panelQuotes.investments[monthKey] || {};
    return {
      googleAds: Math.max(0, Number(value.googleAds) || 0),
      metaAds: Math.max(0, Number(value.metaAds) || 0),
      plataformas: Math.max(0, Number(value.plataformas) || 0)
    };
  }

  // La inversión del mes vive en Supabase (lr_suite_private_data, clave "quote-investments") para
  // que lo que escribe una persona lo vea la otra: antes solo estaba en el navegador de quien la
  // escribía. La copia local queda como caché. Cada mes lleva su marca de edición y al guardar se
  // relee la fila y se fusiona mes por mes, así dos personas que editan meses distintos no se pisan.
  const QUOTE_INVESTMENT_KEY = "quote-investments";

  function fusionarInversiones(...fuentes) {
    const salida = {};
    fuentes.forEach((fuente) => {
      Object.entries(fuente && typeof fuente === "object" ? fuente : {}).forEach(([mes, valor]) => {
        if (!/^\d{4}-\d{2}$/.test(mes) || !valor || typeof valor !== "object") return;
        const actual = salida[mes];
        if (!actual || (Number(valor.editadoEn) || 0) > (Number(actual.editadoEn) || 0)) salida[mes] = valor;
      });
    });
    return salida;
  }

  async function sincronizarInversiones({ subir = false } = {}) {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession()) return false;
    const { data, error } = await client.from(PRIVATE_DATA_TABLE).select("payload").eq("key", QUOTE_INVESTMENT_KEY).maybeSingle();
    if (error) {
      console.warn("No se pudo leer la inversión mensual:", error.message);
      return false;
    }
    const remota = data?.payload?.meses || {};
    const fusion = fusionarInversiones(remota, panelQuotes.investments);
    // Se sube si se pidió (una edición) o si este navegador tenía meses que la base no: la primera
    // vez, lo que cada uno guardó en su navegador entra a la base en vez de perderse.
    const faltan = JSON.stringify(fusion) !== JSON.stringify(fusionarInversiones(remota));
    panelQuotes.investments = fusion;
    writeStoredJson(QUOTE_INVESTMENT_STORAGE_KEY, panelQuotes.investments);
    if (!subir && !faltan) return true;
    const { error: errorGuardar } = await client.from(PRIVATE_DATA_TABLE).upsert(
      { key: QUOTE_INVESTMENT_KEY, payload: { meses: fusion, actualizadoPor: currentSuiteUserName() }, updated_at: new Date().toISOString() },
      { onConflict: "key" }
    );
    if (errorGuardar) {
      console.warn("No se pudo guardar la inversión mensual:", errorGuardar.message);
      return false;
    }
    return true;
  }

  function saveQuoteInvestment(monthKey, field, value) {
    panelQuotes.investments[monthKey] = { ...quoteInvestmentFor(monthKey), [field]: Math.max(0, Number(value) || 0), editadoEn: Date.now() };
    writeStoredJson(QUOTE_INVESTMENT_STORAGE_KEY, panelQuotes.investments);
    sincronizarInversiones({ subir: true }).then((ok) => {
      if (!ok) avisoCotizaciones("La inversión quedó en este navegador, pero no se pudo guardar en la base.", true);
    });
  }

  const quoteXlsColumns = [
    "ID",
    "Mes",
    "Servicio",
    "Cliente",
    "Contacto",
    "Teléfono",
    "Mail contacto",
    "Monto cotizado",
    "Estado",
    "Cantidad contactos",
    "Monto facturado",
    "Fecha envío",
    "Archivo tipo",
    "Archivo URL",
    "Contactos JSON",
    "Servicio estándar",
    "Gastos",
    "Contactos realizados",
    "Desglose JSON",
    "Origen"
  ];

  function quoteMonthKey(quote) {
    return quote.fechaEnvio ? quote.fechaEnvio.slice(0, 7) : "sin-fecha";
  }

  function quoteContactCount(quote) {
    return Number.isFinite(Number(quote.cantidadContactos))
      ? Math.max(0, Number(quote.cantidadContactos))
      : quote.contactos.length;
  }

  // Estados del listado. Los valores antiguos (Enviada, Aprobada, En negociación...) se leen
  // como su equivalente para no tener que migrar la base.
  // «Perdido» cierra la cotización igual que «Aprobado»: el seguimiento se detiene y el
  // prospecto pasa a «perdido» en el embudo.
  const QUOTE_ESTADOS = ["Enviado", "En revisión", "Aprobado", "Perdido"];

  function quoteEstado(quote) {
    const value = normalizeText(quote?.estado || "");
    if (/aprob|ganad|cerrad|acept/.test(value)) return "Aprobado";
    if (/revision|negocia|evalua/.test(value)) return "En revisión";
    if (/perdid|anulad|cancelad|rechaz/.test(value)) return "Perdido";
    return "Enviado";
  }

  const quoteCerrada = (quote) => ["Aprobado", "Perdido"].includes(quoteEstado(quote));

  // Catálogo de servicios estándar, en el orden en que se muestran. Los de diseño se cotizan a
  // medida después de una reunión: llevan un desglose cuyo total es el monto cotizado.
  const QUOTE_SERVICES = [
    "Google Ads",
    "Meta Ads",
    "Google Ads + Meta Ads",
    "Diseño de Landing Page",
    "Diseño de Página Web",
    "Diseño de E-Commerce"
  ];

  const QUOTE_SERVICES_WITH_BREAKDOWN = new Set(["Diseño de Landing Page", "Diseño de Página Web", "Diseño de E-Commerce"]);

  const QUOTE_SERVICE_OTHER = "Otro servicio";

  // Para leer los nombres antiguos. El orden importa: gana la primera regla que coincide, así
  // "Google y Meta" es el combo y una tienda con landing es e-commerce.
  const QUOTE_SERVICE_RULES = [
    ["Google Ads + Meta Ads", (value) => /google/.test(value) && /meta|facebook|instagram/.test(value)],
    ["Google Ads", (value) => /google|\bsem\b|search|ppc|youtube/.test(value)],
    ["Meta Ads", (value) => /meta|facebook|instagram|fb ads|ig ads/.test(value)],
    ["Diseño de E-Commerce", (value) => /e-?commerce|tienda|shopify|woocommerce|vtex|marketplace/.test(value)],
    ["Diseño de Landing Page", (value) => /landing/.test(value)],
    ["Diseño de Página Web", (value) => /web|pagina|sitio|wordpress/.test(value)]
  ];

  function quoteServiceName(quote) {
    if (QUOTE_SERVICES.includes(quote?.servicioEstandar) || quote?.servicioEstandar === QUOTE_SERVICE_OTHER) return quote.servicioEstandar;
    const value = normalizeText(quote?.servicio || "");
    return QUOTE_SERVICE_RULES.find(([, matches]) => matches(value))?.[0] || QUOTE_SERVICE_OTHER;
  }

  function quoteBreakdown(quote) {
    return (Array.isArray(quote?.desglose) ? quote.desglose : []).map((item) => ({
      concepto: String(item?.concepto || ""),
      monto: Math.max(0, Number(item?.monto) || 0)
    }));
  }

  function quoteHasBreakdown(quote) {
    return QUOTE_SERVICES_WITH_BREAKDOWN.has(quoteServiceName(quote));
  }

  // Con desglose, el monto cotizado es la suma de sus partidas.
  function setQuoteBreakdown(quote, items) {
    quote.desglose = items;
    if (items.length) quote.montoCotizado = Math.round(items.reduce((sum, item) => sum + item.monto, 0) * 100) / 100;
  }

  // Origen del lead que pidió la cotización. Los de Ads entran por ManyChat (Google Ads y
  // Meta Ads); los referidos no pasan por ManyChat, así que solo quedan registrados aquí.
  const QUOTE_ORIGENES = ["Ads", "Referido"];

  function quoteOrigen(quote) {
    return QUOTE_ORIGENES.includes(quote?.origen) ? quote.origen : "";
  }

  function quoteGastos(quote) {
    return Math.max(0, Number(quote?.gastos) || 0);
  }

  function quoteMargin(quote) {
    return (Number(quote?.montoCotizado) || 0) - quoteGastos(quote);
  }

  // Contactabilidad: días desde el envío. Semana 1: tres contactos (días 1, 3 y 5); luego uno
  // por semana durante tres semanas (12, 19, 26); y en el segundo mes uno cada 15 días (41, 56).
  const QUOTE_CONTACT_OFFSETS = [1, 3, 5, 12, 19, 26, 41, 56];

  function quoteContactSchedule(quote) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(quote?.fechaEnvio || "");
    if (!match) return [];
    const [, year, month, day] = match.map(Number);
    const fechas = QUOTE_CONTACT_OFFSETS.map((offset) => localDayKey(new Date(year, month - 1, day + offset)));
    // La fecha que una persona puso a mano para el toque que toca manda sobre la cadencia.
    const hechos = Math.min(QUOTE_CONTACT_OFFSETS.length, Math.max(0, Math.round(Number(quote?.contactosRealizados) || 0)));
    if (/^\d{4}-\d{2}-\d{2}$/.test(quote?.proximoSeguimiento || "") && hechos < fechas.length) fechas[hechos] = quote.proximoSeguimiento;
    return fechas;
  }

  function quoteContactsDone(quote) {
    const saved = Number(quote?.contactosRealizados);
    const value = Number.isFinite(saved) ? saved : quoteContactCount(quote);
    return Math.min(QUOTE_CONTACT_OFFSETS.length, Math.max(0, Math.round(value)));
  }

  function quoteContactabilityCell(quote) {
    const schedule = quoteContactSchedule(quote);
    if (!schedule.length) return `<span class="small">Sin fecha de envío</span>`;
    const done = quoteContactsDone(quote);
    const today = localDayKey();
    const approved = quoteCerrada(quote);
    const dots = schedule
      .map((date, index) => {
        const status = index < done ? "done" : index === done && !approved ? (date < today ? "late" : "next") : "";
        const label = `Contacto ${index + 1}: ${fmtDate(date)}${index < done ? " · hecho" : ""}`;
        return `<button class="quote-contact-dot ${status}" type="button" data-quote-contact-dot="${escapeHtml(quote.id)}" data-index="${index}" title="${label}" aria-label="${label}"></button>`;
      })
      .join("");
    let note = "Seguimiento completo";
    if (approved) note = quoteEstado(quote);
    else if (done < schedule.length) {
      const next = schedule[done];
      note = `${next < today ? "Vencido" : "Próximo"}: ${fmtDate(next)}`;
    }
    const late = !approved && done < schedule.length && schedule[done] < today;
    return `<div class="quote-contacts"><div class="quote-contact-dots">${dots}</div><span class="small ${late ? "quote-contact-late" : ""}">${done}/${schedule.length} · ${note}</span></div>`;
  }

  // Lo que cambió en las cotizaciones se vuelve a pintar en la tabla y en la ficha abierta.
  function repintarCotizaciones() {
    if (leadsVisibles()) acrmLeadsPintar();
  }

  function avisoCotizaciones(texto, esError = false) {
    acrmLeadsAviso(texto, esError);
  }

  async function refrescarCotizaciones() {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession() || !window.LRACRMCotizaciones) return;
    try {
      panelQuotes.lista = await window.LRACRMCotizaciones.cargar(client);
      cargaDiferida.quotes = true;
    } catch (error) {
      avisoCotizaciones(`No se pudieron leer las cotizaciones: ${error.message || error}`, true);
      return false;
    }
    repintarCotizaciones();
    return true;
  }

  async function guardarCotizacion(quote, mensaje = "Guardado.") {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession() || !window.LRACRMCotizaciones) {
      avisoCotizaciones("Sin sesión con Supabase: el cambio no se guardó.", true);
      return false;
    }
    try {
      await window.LRACRMCotizaciones.guardar(client, quote);
      avisoCotizaciones(mensaje);
      return true;
    } catch (error) {
      avisoCotizaciones(`No se guardó «${quote.cliente || quote.id}»: ${error.message || error}`, true);
      return false;
    } finally {
      // Con error, vuelve lo que de verdad quedó en la base; sin error, llega la versión nueva.
      refrescarCotizaciones();
    }
  }

  async function marcarToquesCotizacion(quote, hechos) {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession() || !window.LRACRMCotizaciones) return;
    try {
      await window.LRACRMCotizaciones.toque(client, quote.id, hechos);
      avisoCotizaciones(`${hechos} de 8 contactos hechos con ${quote.cliente || "el cliente"}. La cola del CRM ya tiene el siguiente.`);
    } catch (error) {
      avisoCotizaciones(`No se marcó el contacto: ${error.message || error}`, true);
    } finally {
      refrescarCotizaciones();
    }
  }

  function serializeQuoteContacts(quote) {
    return JSON.stringify(
      [...quote.contactos]
        .sort((left, right) => left[2] - right[2])
        .map((contact) => ({
          tipo: contact[0],
          fecha: contact[1],
          orden: contact[2],
          nota: contact[3] || ""
        }))
    );
  }

  function exportQuotesXls() {
    const rows = panelQuotes.lista
      .map((quote) => {
        const values = [
          quote.id,
          quoteMonthKey(quote),
          quote.servicio,
          quote.cliente || "",
          quote.contacto || "",
          quote.telefono || "",
          quote.emailContacto || "",
          quote.montoCotizado,
          quote.estado || "Enviada",
          quoteContactCount(quote),
          Number(quote.montoFacturado) || 0,
          quote.fechaEnvio,
          quote.archivoTipo || "",
          quote.archivoUrl || "",
          serializeQuoteContacts(quote),
          quoteServiceName(quote),
          quoteGastos(quote),
          quoteContactsDone(quote),
          JSON.stringify(quoteBreakdown(quote)),
          quoteOrigen(quote)
        ];
        return `<tr>${values.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`;
      })
      .join("");
    const html = `
      <html>
        <head><meta charset="utf-8" /></head>
        <body>
          <table>
            <thead><tr>${quoteXlsColumns.map((column) => `<th>${column}</th>`).join("")}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </body>
      </html>
    `;
    const blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cotizaciones-lr-suite.xls";
    link.click();
    URL.revokeObjectURL(url);
  }

  function parseMoneyCell(value) {
    const parsed = Number(String(value || "").replace(/[^\d.,-]/g, "").replaceAll(",", ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function parseImportedContacts(value) {
    if (!String(value || "").trim()) return [];
    try {
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((contact, index) => [
        contact.tipo || "otro",
        contact.fecha || new Date().toISOString(),
        contact.orden || index + 1,
        contact.nota || ""
      ]);
    } catch {
      return [];
    }
  }

  function importQuotesText(text) {
    // Un archivo con bytes nulos no es una exportación de la hoja: suele ser un binario mal
    // guardado, y leerlo como texto produce filas inventadas.
    if (String(text).includes("\u0000")) {
      window.alert("El archivo no parece texto: contiene bytes nulos. Vuelve a exportarlo como XLS o CSV.");
      return [];
    }
    const rows = spreadsheetRowsFromText(text);
    const [headers, ...body] = rows;
    if (!headers) return [];
    const normalized = headers.map(normalizeXlsHeader);
    const at = (name) => normalized.indexOf(name);
    const has = (name) => at(name) >= 0;
    // Se exige «servicio» y, además, «id» o «cliente». Pedir id a secas rompería las listas
    // hechas a mano, que no lo traen; no pedir nada dejaba pasar cualquier tabla.
    if (!has("servicio") || (!has("id") && !has("cliente"))) {
      window.alert(
        "El archivo no tiene las columnas que hacen falta. Se necesita «Servicio» y, además, «ID» o «Cliente».\n\n" +
          `Columnas encontradas: ${normalized.filter(Boolean).join(", ") || "ninguna"}`
      );
      return [];
    }
    // Un ID con caracteres raros se reescribía en silencio y la fila terminaba duplicada en la
    // base. Mejor decir en qué fila está y no importar nada.
    const idsRaros = [];
    body.forEach((row, index) => {
      const id = String(row[at("id")] || "").trim();
      if (id && !/^[A-Za-z0-9_.:-]+$/.test(id)) idsRaros.push(index + 2);
    });
    if (idsRaros.length) {
      window.alert(
        `Hay ${idsRaros.length} ${idsRaros.length === 1 ? "fila con un ID" : "filas con IDs"} que tienen caracteres no permitidos ` +
          `(se admiten letras, números, punto, guion, guion bajo y dos puntos).\n\nFilas: ${idsRaros.slice(0, 12).join(", ")}` +
          `${idsRaros.length > 12 ? "…" : ""}\n\nCorrígelas en la hoja y vuelve a exportar.`
      );
      return [];
    }
    const validDate = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || "").trim()) ? String(value).trim() : "");

    // Solo se devuelven los campos cuyas columnas existen en el archivo: al fusionar con la base, un
    // archivo sin "Contacto" o "Teléfono" (exportado antes) no borra esos datos.
    return body
      .map((row, index) => {
        const quote = {
          id: String(row[at("id")] || "").trim() || `import-${Date.now()}-${index + 1}`,
          servicio: row[at("servicio")] || "Servicio sin nombre",
          cliente: row[at("cliente")] || "Cliente sin nombre"
        };
        if (has("contacto")) quote.contacto = row[at("contacto")] || "";
        if (has("telefono")) quote.telefono = row[at("telefono")] || "";
        if (has("mail contacto")) quote.emailContacto = row[at("mail contacto")] || "";
        if (has("monto cotizado")) quote.montoCotizado = parseMoneyCell(row[at("monto cotizado")]);
        if (has("estado")) quote.estado = row[at("estado")] || "Enviada";
        if (has("cantidad contactos")) quote.cantidadContactos = Number(row[at("cantidad contactos")]) || 0;
        if (has("monto facturado")) quote.montoFacturado = parseMoneyCell(row[at("monto facturado")]);
        if (has("fecha envio")) quote.fechaEnvio = validDate(row[at("fecha envio")]);
        if (has("archivo tipo")) {
          const archivoTipo = String(row[at("archivo tipo")] || "").trim().toLowerCase();
          quote.archivoTipo = ["link", "file"].includes(archivoTipo) ? archivoTipo : null;
        }
        if (has("archivo url")) quote.archivoUrl = row[at("archivo url")] || null;
        if (has("contactos json")) quote.contactos = parseImportedContacts(row[at("contactos json")]);
        if (has("servicio estandar")) quote.servicioEstandar = String(row[at("servicio estandar")] || "").trim();
        if (has("gastos")) quote.gastos = parseMoneyCell(row[at("gastos")]);
        if (has("contactos realizados")) quote.contactosRealizados = Number(row[at("contactos realizados")]) || 0;
        if (has("origen")) quote.origen = String(row[at("origen")] || "").trim();
        if (has("desglose json")) {
          try {
            const desglose = JSON.parse(row[at("desglose json")] || "[]");
            if (Array.isArray(desglose)) quote.desglose = desglose;
          } catch {
            // Un desglose ilegible no borra el que ya tenía la cotización.
          }
        }
        return quote;
      })
      .filter((quote) => String(quote.servicio).trim());
  }

  // Valores por defecto de una cotizacion nueva (las existentes conservan lo que el archivo no trae).
  function newQuoteDefaults() {
    return {
      contacto: "",
      telefono: "",
      emailContacto: "",
      montoCotizado: 0,
      estado: "Enviada",
      cantidadContactos: 0,
      montoFacturado: 0,
      fechaEnvio: "",
      archivoTipo: null,
      archivoUrl: null,
      contactos: []
    };
  }

  function handleQuoteImport(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      const imported = importQuotesText(String(reader.result || ""));
      if (!imported.length) {
        window.alert("No se encontraron filas válidas en el archivo.");
        return;
      }
      // Se fusiona contra lo que hay en la base ahora, no contra la copia en memoria: si la carga
      // había fallado, la lista estaría vacía y todas parecerían nuevas.
      const client = ensureSharedPendingClient();
      const api = window.LRACRMCotizaciones;
      if (!client || !getSuiteAccessSession() || !api) {
        window.alert("Sin sesión con Supabase: no se puede importar sin leer antes la base compartida.");
        return;
      }
      let enBase;
      try {
        enBase = await api.cargar(client);
      } catch (error) {
        window.alert(`No se pudieron leer las cotizaciones de la base, así que la importación se canceló.\n\n${error.message || error}`);
        return;
      }
      const { cambios, nuevas, actualizadas, intactas } = api.fusionar(enBase, imported, newQuoteDefaults());
      if (
        !window.confirm(
          `Se actualizarán ${actualizadas} cotizaciones y se agregarán ${nuevas}. Las otras ${intactas} no cambian.\n\n` +
            "Cada una se guarda por separado en el CRM; las nuevas entran al embudo como «cotizado» y a la cola de seguimiento. ¿Continuar?"
        )
      ) {
        return;
      }
      avisoCotizaciones(`Importando 0 de ${cambios.length}…`);
      const { hechas, fallidas } = await api.importar(client, cambios, (n, total) => avisoCotizaciones(`Importando ${n} de ${total}…`));
      await refrescarCotizaciones();
      if (fallidas.length) {
        avisoCotizaciones(`Se importaron ${hechas}; ${fallidas.length} no entraron.`, true);
        window.alert(
          `Se importaron ${hechas} cotizaciones. Estas ${fallidas.length} no entraron:\n\n` +
            fallidas.slice(0, 12).map((f) => `· ${f.cliente || f.id}: ${f.motivo}`).join("\n") +
            (fallidas.length > 12 ? "\n…" : "")
        );
      } else {
        avisoCotizaciones(`${hechas} cotizaciones importadas.`);
      }
      if (leadsVisibles()) acrmLeadsCargar({ conResumen: true });
    };
    reader.readAsText(file, "utf-8");
  }

  function editQuoteEmail(quoteId) {
    const quote = panelQuotes.lista.find((item) => item.id === quoteId);
    if (!quote) return;
    const nextEmail = window.prompt("Editar mail de contacto", quote.emailContacto || "");
    if (nextEmail === null) return;
    quote.emailContacto = nextEmail.trim();
    if (leadsVisibles()) acrmLeadsPintar();
    guardarCotizacion(quote, "Mail guardado.");
  }

  // También desde la cola del ACRM: el agente empareja cotizaciones con leads aunque no se abra
  // la sección. Son unas decenas de filas.
  const ensureQuotesLoaded = () =>
    cargarUnaVez("quotes", loadPrivateQuotes, () => {
      if (leadsVisibles()) acrmLeadsPintar();
    });

  // Las cotizaciones viven en lr_acrm_cotizaciones desde que el ACRM las absorbió. El bloque JSON
  // que usaba antes (lr_suite_private_data, clave "quotes") se borró el 10/11/2026, después de
  // comprobar que sus 22 cotizaciones estaban todas en la tabla.
  async function loadPrivateQuotes() {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession() || !window.LRACRMCotizaciones) return;
    // Si falla, cargarUnaVez lo vuelve a intentar la próxima vez que se abra.
    const [lista] = await Promise.all([window.LRACRMCotizaciones.cargar(client), sincronizarInversiones()]);
    panelQuotes.lista = lista;
  }

  function acrmLeadCotizacion(lead) {
    if (!lead) return null;
    return panelQuotes.lista.find((quote) => quote.captura === lead.captura) || (lead.cotizacion ? panelQuotes.lista.find((quote) => quote.id === lead.cotizacion) : null) || null;
  }

  const api = {configurar, panelQuotes, QUOTE_INVESTMENT_STORAGE_KEY, quoteInvestmentFor, QUOTE_INVESTMENT_KEY, fusionarInversiones, sincronizarInversiones, saveQuoteInvestment, quoteXlsColumns, quoteMonthKey, quoteContactCount, QUOTE_ESTADOS, quoteEstado, quoteCerrada, QUOTE_SERVICES, QUOTE_SERVICES_WITH_BREAKDOWN, QUOTE_SERVICE_OTHER, QUOTE_SERVICE_RULES, quoteServiceName, quoteBreakdown, quoteHasBreakdown, setQuoteBreakdown, QUOTE_ORIGENES, quoteOrigen, quoteGastos, quoteMargin, QUOTE_CONTACT_OFFSETS, quoteContactSchedule, quoteContactsDone, quoteContactabilityCell, repintarCotizaciones, avisoCotizaciones, refrescarCotizaciones, guardarCotizacion, marcarToquesCotizacion, serializeQuoteContacts, exportQuotesXls, parseMoneyCell, parseImportedContacts, importQuotesText, newQuoteDefaults, handleQuoteImport, editQuoteEmail, ensureQuotesLoaded, loadPrivateQuotes, acrmLeadCotizacion};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRCotizaciones = api;
})(typeof window === 'undefined' ? globalThis : window);
