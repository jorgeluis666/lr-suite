(function (root) {
  'use strict';

  // La pantalla del ACRM, entera: leads, fichas, cotizaciones, plantillas, avisos y el agente, con
  // lo que la dibuja, lo que la enlaza y lo que la repinta. 94 funciones y 3455 líneas.
  //
  // Se lleva también las constantes ACRM_* en mayúsculas. No estaban en la semilla «^acrm» porque
  // distingue mayúsculas, y por eso se inyectaban una a una: trece de las cuarenta y cinco que
  // pedía antes. Ensanchar la semilla las trajo aquí, que es su sitio, y dejó la cuenta en 32.
  //
  // Quedan FUERA las ACRM_WA_*, que son de acrm-whatsapp.js: traerlas aquí solo para pasárselas
  // sería dar un rodeo. Su casa es ese módulo, y en la cuadragésima primera tanda llegaron: ya se
  // declaran dentro de él y no pasan por el index.
  //
  // LA PANTALLA LLEGÓ EN LA TANDA 52, Y ESTA CABECERA DECÍA LO CONTRARIO HASTA ENTONCES. Decía:
  // «lo que se quedó en el index es el marco y lo que lee el estado del marco: leadsVisibles mira
  // state.active, y acrmLeadsPintar, acrmSeguimientoPintar y acrmMetasPintar repintan». Era el
  // criterio correcto mientras el objetivo era ordenar el index; dejó de serlo cuando pasó a ser
  // venderlo, porque el index es justo el archivo que cada cliente personaliza. Tercer caso de la
  // campaña, tras keywordsModel en la 49 y la cabecera de la agenda en la 51.
  //
  // Entraron once piezas y 1.015 líneas. Lo que se ve al mirar el configurar() es que el index pasó a
  // inyectar CINCO nombres menos: acrmCotNuevaGuardar, acrmLeadsPintar, acrmPerdidasResumen,
  // acrmAvisosIr y acrmAgenteEnlaces se los pasaba este módulo a sí mismo, dando un rodeo por el
  // index. Las llamaba desde aquí 38 veces. Ahora son locales y esos cables no existen.
  //
  // Se quedan en el index, y entran por configurar(), tres cosas que de verdad son del marco:
  // leadsVisibles (mira state.active), panelAcrm y tablero (los usa medio index), y el render() al
  // que estas pantallas piden repintar. Del marco entraron nueve: state, panelAgentes, render,
  // metric, saveActiveModule, motivoSinLibreria, modules, shell y AGENTES_WA.
  //
  // Y el index RECUPERA dos de vuelta por desestructuración: acrmLeadsModule, que llama render(), y
  // acrmLeadAbrirDesdeFuera, que llaman los avisos. Las demás no salen de aquí.
  //
  // escapeHtml no se inyecta, y no es un olvido: lo usan 31 de estos cuerpos y lo encuentran en el
  // ámbito léxico global, que todos los <script> clásicos comparten. En Node no existe ese ámbito,
  // así que una prueba que importe este archivo tiene que poner globalThis.escapeHtml a mano.

  // DEPENDENCIAS IMPLÍCITAS — 32 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Las cifras de abajo salen del parser de TypeScript, no de un grep: este archivo anida `${}`
  // dentro de `${}` y tres patrones distintos dieron tres cuentas distintas de escapeHtml (30, 34 y
  // 92) antes de que un parser dijera 129. Ver t42/deps-parser-52.cjs en el cuaderno de la tanda.
  //
  // Para llevarse este archivo hay que llevarse también estos 9 módulos:
  //   LRFormato           escapeHtml (129 veces), fmtNumber (19 veces), fmtMoneyCents (7 veces),
  //                       fmtDate (6 veces), normalizeText (2 veces)
  //   LRCotizaciones      panelQuotes (16 veces), marcarToquesCotizacion (3 veces),
  //                       newQuoteDefaults (2 veces), quoteMonthKey, quoteInvestmentFor,
  //                       editQuoteEmail, saveQuoteInvestment, setQuoteBreakdown,
  //                       ensureQuotesLoaded, exportQuotesXls, handleQuoteImport
  //   LRPendientesAgente  agenteLimpio (33 veces), agentePeticion (2 veces), agenteDominio,
  //                       agenteEntregarTarea
  //   LRACRMWhatsApp      acrmWa (8 veces), acrmWaPintar (5 veces), acrmWaAbrirChat,
  //                       acrmWaFichaRepintar, acrmWaAbrir
  //   LRFechas            localDayKey (5 veces), localMonthKey (2 veces), monthLabelFor
  //   LRSupabase          ensureSharedPendingClient (21 veces)
  //   LRIdentidad         currentSuiteUserName (6 veces)
  //   LRIconos            icons (4 veces)
  //   LRAcceso            currentSuiteUserCanAccessModule

  let acrmLeadCotizacion = () => {};
  let QUOTE_SERVICES = [];
  let QUOTE_SERVICE_OTHER = '';            // una cadena: "Otro servicio"
  let quoteServiceName = () => {};
  let quoteContactabilityCell = () => {};
  let avisoCotizaciones = () => {};
  let getSuiteAccessSession = () => {};
  let guardarCotizacion = () => {};
  // La pantalla del CRM entró en la tanda 52 y con ella sus once piezas. Estas nueve son lo que
  // necesitó del marco; a cambio, CINCO inyecciones desaparecieron, porque lo que el index le
  // pasaba ahora vive aquí. Ver MODULARIDAD.md.
  let state = null;
  let panelAgentes = {};
  let render = () => {};
  let metric = () => "";
  let saveActiveModule = () => {};
  let motivoSinLibreria = () => "";
  let modules = [];
  let shell = () => {};
  let AGENTES_WA = "whatsapp";

  let panelAcrm = {};                      // el objeto de estado del ACRM, con 8 campos
  let refrescarCotizaciones = () => {};
  let quoteEstado = () => {};
  let cargaDiferida = {};                  // { quotes: false, financial: false }
  let preguntar = () => {};
  let quoteBreakdown = () => {};
  let quoteHasBreakdown = () => {};
  let quoteMargin = () => {};
  let QUOTE_ESTADOS = [];
  let quoteGastos = () => {};
  let QUOTE_ORIGENES = [];
  let quoteOrigen = () => {};
  let quoteContactSchedule = () => {};
  let quoteContactsDone = () => {};
  let quoteCerrada = () => {};
  let QUOTE_CONTACT_OFFSETS = [];
  let leadsVisibles = () => {};
  let tablero = {};                        // el objeto del tablero
  let funcionLlamar = () => {};

  function configurar(deps) {
    if (deps.acrmLeadCotizacion !== undefined) acrmLeadCotizacion = deps.acrmLeadCotizacion;
    if (deps.QUOTE_SERVICES !== undefined) QUOTE_SERVICES = deps.QUOTE_SERVICES;
    if (deps.QUOTE_SERVICE_OTHER !== undefined) QUOTE_SERVICE_OTHER = deps.QUOTE_SERVICE_OTHER;
    if (deps.quoteServiceName !== undefined) quoteServiceName = deps.quoteServiceName;
    if (deps.quoteContactabilityCell !== undefined) quoteContactabilityCell = deps.quoteContactabilityCell;
    if (deps.avisoCotizaciones !== undefined) avisoCotizaciones = deps.avisoCotizaciones;
    if (deps.getSuiteAccessSession !== undefined) getSuiteAccessSession = deps.getSuiteAccessSession;
    if (deps.guardarCotizacion !== undefined) guardarCotizacion = deps.guardarCotizacion;
    if (deps.panelAcrm !== undefined) panelAcrm = deps.panelAcrm;
    if (deps.state !== undefined) state = deps.state;
    if (deps.panelAgentes !== undefined) panelAgentes = deps.panelAgentes;
    if (deps.render !== undefined) render = deps.render;
    if (deps.metric !== undefined) metric = deps.metric;
    if (deps.saveActiveModule !== undefined) saveActiveModule = deps.saveActiveModule;
    if (deps.motivoSinLibreria !== undefined) motivoSinLibreria = deps.motivoSinLibreria;
    if (deps.modules !== undefined) modules = deps.modules;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.AGENTES_WA !== undefined) AGENTES_WA = deps.AGENTES_WA;
    if (deps.refrescarCotizaciones !== undefined) refrescarCotizaciones = deps.refrescarCotizaciones;
    if (deps.quoteEstado !== undefined) quoteEstado = deps.quoteEstado;
    if (deps.cargaDiferida !== undefined) cargaDiferida = deps.cargaDiferida;
    if (deps.preguntar !== undefined) preguntar = deps.preguntar;
    if (deps.quoteBreakdown !== undefined) quoteBreakdown = deps.quoteBreakdown;
    if (deps.quoteHasBreakdown !== undefined) quoteHasBreakdown = deps.quoteHasBreakdown;
    if (deps.quoteMargin !== undefined) quoteMargin = deps.quoteMargin;
    if (deps.QUOTE_ESTADOS !== undefined) QUOTE_ESTADOS = deps.QUOTE_ESTADOS;
    if (deps.quoteGastos !== undefined) quoteGastos = deps.quoteGastos;
    if (deps.QUOTE_ORIGENES !== undefined) QUOTE_ORIGENES = deps.QUOTE_ORIGENES;
    if (deps.quoteOrigen !== undefined) quoteOrigen = deps.quoteOrigen;
    if (deps.quoteContactSchedule !== undefined) quoteContactSchedule = deps.quoteContactSchedule;
    if (deps.quoteContactsDone !== undefined) quoteContactsDone = deps.quoteContactsDone;
    if (deps.quoteCerrada !== undefined) quoteCerrada = deps.quoteCerrada;
    if (deps.QUOTE_CONTACT_OFFSETS !== undefined) QUOTE_CONTACT_OFFSETS = deps.QUOTE_CONTACT_OFFSETS;
    if (deps.leadsVisibles !== undefined) leadsVisibles = deps.leadsVisibles;
    if (deps.tablero !== undefined) tablero = deps.tablero;
    if (deps.funcionLlamar !== undefined) funcionLlamar = deps.funcionLlamar;
  }

  // ── ACRM · Control de Leads y Cotizaciones ──────────────────────────────
  // La tabla maestra: cada lead de cualquier canal con su etapa, su próxima acción y, si la tiene,
  // su cotización con los ocho contactos. Los datos los trae src/modules/prospeccion/acrm-leads.js;
  // las celdas de cotización son las mismas de la sección Cotizaciones. El panel de la derecha es
  // el perfil del lead y la puerta al agente del ACRM, que responde en su tarjeta de siempre.
  //
  // Se dibuja en dos tiempos: la página (barra, filtros, buscador) una vez, y lo que cambia con los
  // datos —cifras, filas, pie y panel— en sus propias cajas. Así escribir en el buscador no pierde
  // el foco y la cola del ACRM, montada debajo para el agente, no se vuelve a pedir con cada tecla.
  const ACRM_LEADS_TAMANOS = [20, 50, 100];

  const ACRM_LEADS_TAMANO_CLAVE = "lr-acrm-leads-por-pagina";

  function acrmLeadsPorPaginaGuardada() {
    try {
      const guardado = Number(window.localStorage.getItem(ACRM_LEADS_TAMANO_CLAVE));
      return ACRM_LEADS_TAMANOS.includes(guardado) ? guardado : 20;
    } catch {
      return 20;
    }
  }

  const acrmLeads = {
    filtro: "todos",
    canal: "",
    busqueda: "",
    pagina: 0,
    // Si se está mirando la Historia de Mensajes en vez de la tabla. Se recuerda mientras dure
    // la sesión, como el seguimiento: salir al Panel y volver no cambia de vista. Recargar sí
    // devuelve a los leads, que es a lo que se entra.
    mensajesAbierto: false,
    // Cuántos leads trae cada página. Lo elige la persona (20, 50 o 100) y se recuerda en este
    // navegador; antes se calculaba por el alto de la ventana y en una pantalla de laptop salían
    // dos filas. Es el tamaño que se le pide al servidor: una página de la tabla es una consulta.
    porPagina: acrmLeadsPorPaginaGuardada(),
    lista: [],
    total: 0,
    hayMas: false,
    resumen: null,
    // El número que lleva cada filtro al lado de su nombre, y con qué Origen y búsqueda se contó:
    // cambiar de filtro no los vuelve a pedir, porque los seis números son los mismos; cambiar el
    // Origen o el buscador sí, porque entonces cada botón trae otra cosa.
    conteos: null,
    conteosClave: "",
    cargando: false,
    error: "",
    aviso: "",
    avisoError: false,
    abierto: "",
    hilo: null,
    bot: null,
    chat: null,
    botTablero: null,
    formulario: "",
    yo: "",
    equipo: [],
    // Las plantillas de mensaje del equipo (src/modules/prospeccion/acrm-plantillas.js): se leen
    // una vez al entrar al módulo y alimentan el selector de las tres cajas donde se escribe un
    // mensaje en la ficha.
    plantillas: [],
    generacion: 0
  };

  const ACRM_LEADS_FILTROS = [
    ["todos", "Todos"],
    ["nuevo", "Sin tocar"],
    ["contactado", "Contactados"],
    ["respondio", "Respondieron"],
    // Contestaron que no buscan esto: ya no están en juego, pero su respuesta cuenta y se puede reabrir.
    ["no_interesado", "No interesados"],
    // «cotizados» ya no es una tabla de leads: su botón abre el Seguimiento de Cotizaciones.
    ["cotizados", "Seguimiento de Cotizaciones"],
    ["ganado", "Ganados"],
    // Los leads cuya cotización se marcó como perdida en el Seguimiento (etapa «perdido»).
    ["perdido", "Perdidos"]
  ];

  // Quién subió el perfil. Un lead de LinkedIn está en la lista porque alguien del equipo importó
  // su Connections.csv: con dos personas importando, saber de quién es la agenda explica por qué
  // aparece. Si lo tienen los dos, salen los dos.
  function acrmImportadoHtml(lead) {
    const ids = lead?.importadoPor || [];
    if (!ids.length) return "";
    const nombres = ids.map((id) => acrmMiembroNombre(id));
    const texto = nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}` : nombres[0];
    return `<div class="small muted acrm-importado" title="Quién subió este perfil con su Connections.csv">Importado por ${escapeHtml(texto)}</div>`;
  }

  const acrmMiembroNombre = (id) => acrmLeads.equipo.find((m) => m.usuario_id === id)?.nombre || (id === acrmLeads.yo ? "ti" : "otro usuario");

  function acrmCompartidoHtml(lead) {
    const ids = [...new Set(lead.importadoPor || [])];
    if (ids.length < 2) return "";
    const texto = escapeHtml("Compartido por: " + ids.map(acrmMiembroNombre).join(", "));
    return `<button type="button" class="acrm-compartido" aria-label="${texto}" title="${texto}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M21 21v-3a6 6 0 0 0-4-5"/></svg><span role="tooltip">${texto}</span></button>`;
  }

  function acrmContactadoPorHtml(lead) {
    const miembros = acrmLeads.equipo;
    let sinPersona = "Sin asignar";
    if (lead.atendidoPorBot === true) sinPersona = "Bot de WhatsApp";
    if (lead.atendidoPorBot === null) sinPersona = "Por verificar";
    return `<select class="quote-status-select" data-lead-contactado-por="${escapeHtml(lead.captura)}" aria-label="Contactado por: ${escapeHtml(lead.nombre)}" ${miembros.length ? "" : "disabled"}><option value="">${sinPersona}</option>${lead.contactadoPor && !miembros.some(m => m.usuario_id === lead.contactadoPor) ? `<option value="${escapeHtml(lead.contactadoPor)}" selected>Usuario no disponible</option>` : ""}${miembros.map(m => `<option value="${escapeHtml(m.usuario_id)}" ${m.usuario_id === lead.contactadoPor ? "selected" : ""}>${escapeHtml(m.nombre)}</option>`).join("")}</select>`;
  }

  function acrmOrigenHtml(canal, subcanal) {
    const texto = { linkedin: "LinkedIn", meta_whatsapp: "Meta Ads / WhatsApp", directo: "Directo", ads_library: "Ads Library", nexus_demo: "Demo de la agencia", nexus_auditoria: "Auditoría Google Ads", nexus_powerkpi: "PowerKpi" }[canal] || canal || "—";
    // Dentro de PowerKpi, de dónde viene: quien vio el demo o quien ya creó un tablero.
    const sub = canal === "nexus_powerkpi" ? { demo: " · Demo", tablero: " · Tablero" }[subcanal] || "" : "";
    return `<span class="acrm-origen ${escapeHtml(canal || "")}">${canal === "linkedin" ? '<b aria-hidden="true">in</b>' : ""}${escapeHtml(texto + sub)}</span>`;
  }

  function acrmFechaHora(valor) {
    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? "" : fecha.toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" });
  }

  function acrmLeadAviso(texto, esError = false) {
    acrmLeads.aviso = texto;
    acrmLeads.avisoError = esError;
    const linea = document.getElementById("acrmLeadsAviso");
    if (!linea) return;
    linea.textContent = texto;
    linea.hidden = !texto;
    linea.classList.toggle("err", esError);
  }

  const acrmLeadsAviso = acrmLeadAviso;

  // Lo que no es cotización: la próxima acción de la cola, o el aviso de que no hay ninguna.
  function acrmLeadProximaHtml(lead) {
    if (!lead.proxima) return `<span class="small muted">Sin acción programada</span>`;
    const vencida = new Date(lead.proxima.vence_en) < new Date();
    return `<span class="small ${vencida ? "quote-contact-late" : ""}">${vencida ? "Vencida" : "Próxima"}: ${escapeHtml(acrmFechaHora(lead.proxima.vence_en))}</span>`;
  }

  // Cuatro pasos del embudo como puntos, para quien todavía no tiene cotización (y por tanto no
  // tiene los ocho contactos de la cadencia).
  function acrmEtapaPuntosHtml(etapa) {
    const pasos = ["contactado", "respondio", "cotizado", "ganado"];
    const orden = Math.max(-1, pasos.indexOf(etapa === "perdido" ? "" : etapa === "no_interesado" ? "respondio" : etapa));
    return `<div class="quote-contacts"><div class="quote-contact-dots">${pasos
      .map((paso, i) => `<span class="quote-contact-dot ${i <= orden ? "done" : ""}" title="${escapeHtml(window.LRACRMLeads?.ETAPA_TEXTO[paso] || paso)}"></span>`)
      .join("")}</div><span class="small">${escapeHtml(window.LRACRMLeads?.ETAPA_TEXTO[etapa] || etapa)}</span></div>`;
  }

  function acrmLeadFilaHtml(lead) {
    const quote = acrmLeadCotizacion(lead);
    const perfil = window.LRACRMLeads.perfilLinkedin(lead.linkedin);
    const etapas = window.LRACRMLeads.etapasPosibles(lead.etapa);
    const texto = window.LRACRMLeads.ETAPA_TEXTO;
    const telefono = quote?.telefono || (lead.telefono ? `+${lead.telefono}` : "");
    const contacto = [quote?.contacto, telefono].filter(Boolean).join(" · ");
    const claseEtapa = { ganado: "approved", cotizado: "review", respondio: "review", no_interesado: "lost", perdido: "lost" }[lead.etapa] || "";
    return `
      <tr data-lead="${escapeHtml(lead.captura)}" class="${acrmLeads.abierto === lead.captura ? "acrm-lead-activo" : ""}">
        <td>${acrmOrigenHtml(lead.canal, lead.subcanal)}${acrmImportadoHtml(lead)}</td>
        <td class="quote-service">
          <div class="quote-client" title="${escapeHtml(quote?.cliente || lead.nombre || "Sin nombre")}">${escapeHtml(quote?.cliente || lead.nombre || "Sin nombre")}${acrmCompartidoHtml(lead)}</div>
          ${contacto ? `<div class="small">${escapeHtml(contacto)}</div>` : ""}
          ${perfil ? `<div class="small"><a class="acrm-perfil-link" href="${escapeHtml(perfil)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir perfil de LinkedIn de ${escapeHtml(lead.nombre || "este contacto")} en una pestaña nueva">Perfil de LinkedIn ↗</a></div>` : contacto ? "" : '<div class="small">Contacto pendiente</div>'}
          ${quote ? `<button class="quote-email" type="button" data-edit-quote-email="${escapeHtml(quote.id)}">${escapeHtml(quote.emailContacto || "Agregar mail")}</button>` : ""}
          <div class="acrm-fila-servicio">${
            // El servicio va bajo el nombre (como en el boceto): editable si hay cotización; si no,
            // lo que toca hacer o lo que consultó.
            quote
              ? `<select class="quote-service-select" data-quote-service="${escapeHtml(quote.id)}" aria-label="Servicio">${[...QUOTE_SERVICES, QUOTE_SERVICE_OTHER]
                  .map((name) => `<option ${name === quoteServiceName(quote) ? "selected" : ""}>${escapeHtml(name)}</option>`)
                  .join("")}</select>`
              : `<span class="small">${escapeHtml(lead.proxima?.accion || lead.consulta || "")}</span>`
          }</div>
        </td>
        <td>${acrmContactadoPorHtml(lead)}</td>
        <td>${acrmDatoHtml(lead, "rubro")}</td>
        <td>${acrmDatoHtml(lead, "empresa")}</td>
        <td>${acrmWebHtml(lead)}</td>
        <td><select class="quote-status-select ${claseEtapa}" data-lead-etapa="${escapeHtml(lead.captura)}" aria-label="Etapa del lead">${etapas
          .map((etapa) => `<option value="${etapa}" ${etapa === lead.etapa ? "selected" : ""}>${escapeHtml(texto[etapa])}</option>`)
          .join("")}</select></td>
        <td class="right">${
          quote
            ? `<strong>${fmtMoneyCents(quote.montoCotizado)}</strong><div class="small">${quote.fechaEnvio ? fmtDate(quote.fechaEnvio) : "Sin fecha"}</div>`
            : lead.etapa === "perdido" ? "" : `<button class="btn" type="button" data-lead-cotizar="${escapeHtml(lead.captura)}">Cotizar</button>`
        }</td>
        <td>${quote ? quoteContactabilityCell(quote) : `${acrmEtapaPuntosHtml(lead.etapa)}${acrmLeadProximaHtml(lead)}`}</td>
        <td>${acrmBotFaseHtml(acrmLeads.botTablero?.estados?.[lead.captura])}</td>
      </tr>`;
  }

  // Rubro, empresa, web y teléfono: lo que hay que saber de un lead antes de escribirle. Se
  // editan donde se leen —un clic abre el mismo cuadro que el mail de contacto— y se guardan en
  // su captura, que es la fila que tiene todo lead, tenga cotización o no. Vacío se dibuja un
  // guion en gris: así la columna no parece llena de enlaces y se ve de un vistazo a quién le
  // falta el dato. El teléfono no es una columna de la tabla: se escribe en la ficha, que es
  // donde se nota lo que enciende (la conversación de WhatsApp y el estado del bot).
  const ACRM_DATOS = { rubro: "Rubro", empresa: "Empresa", web: "Web", telefono: "Teléfono", correo: "Correo" };

  function acrmDatoHtml(lead, campo, texto) {
    const valor = texto === undefined ? lead[campo] || "" : texto;
    return `<button class="acrm-dato ${valor ? "" : "vacio"}" type="button" data-lead-dato="${escapeHtml(lead.captura)}" data-campo="${campo}" title="${ACRM_DATOS[campo]} de ${escapeHtml(lead.nombre || "este lead")}">${escapeHtml(valor || "—")}</button>`;
  }

  // La web se guarda completa (https://…) pero se lee por su dominio, que es lo que distingue a
  // una empresa de otra; el enlace al lado la abre en otra pestaña sin abrir la ficha del lead.
  function acrmWebHtml(lead) {
    const web = lead.web || "";
    const dominio = web.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
    // Solo se enlaza lo que es http(s): nada escrito a mano puede convertirse en otro esquema.
    const enlace = /^https?:\/\//i.test(web)
      ? `<a href="${escapeHtml(web)}" target="_blank" rel="noopener noreferrer" title="Abrir ${escapeHtml(dominio)}" aria-label="Abrir ${escapeHtml(dominio)}">${icons.link}</a>`
      : "";
    return `<span class="acrm-dato-web">${acrmDatoHtml(lead, "web", dominio)}${enlace}</span>`;
  }

  // Vista sobre todas las cotizaciones cargadas, independiente de la página de leads.
  const acrmSeguimiento = { abierto: false, filtro: "abiertas", busqueda: "", cargando: false, error: "" };

  function acrmSeguimientoCambiarVista(abierto, enfocar = true) {
    acrmSeguimiento.abierto = abierto;
    // Abrir el seguimiento cierra la Historia de Mensajes. Y si la historia se queda abierta
    // —al redibujar el panel entero se recolocan las dos vistas, una detrás de la otra—, acá no
    // se enseña nada: la tabla y el seguimiento esperan a que se vuelva. Sin esto, la tabla
    // reaparecía sola y la barra de filtros se quedaba escondida con la historia.
    if (abierto) acrmMensajesCambiarVista(false, false);
    const enHistoria = acrmLeads.mensajesAbierto;
    document.getElementById("acrmTablaLeads").hidden = abierto || enHistoria;
    document.getElementById("acrmSeguimiento").hidden = !abierto || enHistoria;
    const botonSeguimiento = document.getElementById("acrmSeguimientoAbrir");
    botonSeguimiento.setAttribute("aria-expanded", String(abierto));
    botonSeguimiento.setAttribute("aria-pressed", String(abierto));
    botonSeguimiento.classList.toggle("active", abierto);
    document.querySelectorAll("[data-lead-filtro]").forEach((boton) => {
      boton.classList.toggle("active", !abierto && boton.dataset.leadFiltro === acrmLeads.filtro);
    });
    if (enfocar) document.getElementById(abierto ? "acrmSeguimientoVolver" : "acrmSeguimientoAbrir").focus();
  }

  // La Historia de Mensajes es la tercera vista del panel del CRM: mientras se mira, la tabla,
  // el seguimiento y la barra de filtros se apartan, porque ninguno de los tres filtra nada de
  // lo que hay aquí. El botón que la abre vive en la barra superior y se queda marcado.
  function acrmMensajesCambiarVista(abierto, enfocar = true) {
    acrmLeads.mensajesAbierto = abierto;
    const vista = document.getElementById("acrmMensajes");
    if (!vista) return;
    vista.hidden = !abierto;
    document.getElementById("acrmLeadsBarra").hidden = abierto;
    if (abierto) {
      document.getElementById("acrmTablaLeads").hidden = true;
      document.getElementById("acrmSeguimiento").hidden = true;
      window.LRACRMMensajes?.abrir();
    } else {
      // Al volver reaparece la vista que estaba antes, la tabla o el seguimiento. Se hace acá
      // y no llamando a acrmSeguimientoCambiarVista, que a su vez cerraría esta: se llamarían
      // la una a la otra sin parar.
      document.getElementById("acrmTablaLeads").hidden = acrmSeguimiento.abierto;
      document.getElementById("acrmSeguimiento").hidden = !acrmSeguimiento.abierto;
    }
    const boton = document.getElementById("acrmMensajesAbrir");
    if (boton) {
      boton.setAttribute("aria-expanded", String(abierto));
      boton.setAttribute("aria-pressed", String(abierto));
    }
    if (enfocar) document.getElementById(abierto ? "acrmMensajesVolver" : "acrmMensajesAbrir")?.focus();
  }

  // ── Nueva cotización, inline ────────────────────────────────────────────
  // Un formulario compacto sobre la tabla del seguimiento: elegir (o crear) el lead, los datos de
  // la cotización y, si hay, su PDF o imagen. Nada de páginas ni paneles aparte.
  const acrmCotNueva = { abierto: false, lead: null, creando: false, resultados: null, buscando: false, secuencia: 0, archivo: null, guardando: false, reciente: "" };

  const ACRM_COT_ORIGENES_LEAD = ["Directo", "LinkedIn", "Meta Ads / WhatsApp", "Ads Library"];

  function acrmCotNuevaMensaje(texto = "", error = false) {
    const m = document.getElementById("acrmCotNuevaMsg");
    if (!m) return;
    m.textContent = texto;
    m.classList.toggle("err", Boolean(error));
  }

  function acrmCotNuevaHtml() {
    const campo = (nombre, rotulo, valor = "", extra = "") =>
      `<label class="quote-new-field"><span>${rotulo}</span><input name="${nombre}" value="${escapeHtml(valor)}" ${extra}></label>`;
    return `<form class="acrm-lead-form acrm-cot-form" id="acrmCotNuevaForm" novalidate>
      <div class="acrm-cot-lead">
        <p class="label">Lead</p>
        <div id="acrmCotLeadBuscar">
          <label class="quote-new-field"><span>Buscar por nombre, empresa, teléfono o URL de LinkedIn</span>
            <input type="search" id="acrmCotLeadQ" autocomplete="off" placeholder="Ej.: Ana, Tierra Films, 987 654 321" aria-controls="acrmCotLeadRes"></label>
          <div id="acrmCotLeadRes" role="listbox" aria-label="Leads encontrados"></div>
        </div>
        <div class="acrm-cot-chip" id="acrmCotLeadElegido" hidden></div>
        <div id="acrmCotLeadNuevo" hidden>
          <div class="acrm-cot-grid">
            ${campo("nuevoNombre", "Nombre de contacto", "", 'maxlength="300" autocomplete="off"')}
            ${campo("nuevoEmpresa", "Empresa", "", 'maxlength="200" autocomplete="off"')}
            ${campo("nuevoTelefono", "Teléfono / WhatsApp", "", 'maxlength="40" inputmode="tel" autocomplete="off"')}
            <label class="quote-new-field"><span>Origen</span><select name="nuevoOrigen">${ACRM_COT_ORIGENES_LEAD.map((o) => `<option>${o}</option>`).join("")}</select></label>
          </div>
          <p class="small muted">Se crea en la Tabla Maestra de Leads con la empresa o el teléfono como referencia, y la cotización queda unida a él.</p>
        </div>
        <div><button class="btn" type="button" id="acrmCotLeadModo">+ Crear lead nuevo</button></div>
      </div>
      <div class="acrm-cot-grid">
        <label class="quote-new-field"><span>Servicio</span><select name="servicioEstandar">${[...QUOTE_SERVICES, QUOTE_SERVICE_OTHER].map((n) => `<option>${escapeHtml(n)}</option>`).join("")}</select></label>
        ${campo("montoCotizado", "Importe (S/)", "", 'type="number" min="0" step="0.01" inputmode="decimal"')}
        ${campo("fechaEnvio", "Fecha de envío", localDayKey(), 'type="date"')}
        ${campo("fechaSeguimiento", "Primer seguimiento", "", 'type="date" title="Opcional: se agenda como hito del lead"')}
      </div>
      <label class="acrm-cot-drop" id="acrmCotDrop">
        <input type="file" id="acrmCotArchivo" accept="application/pdf,image/png,image/jpeg,image/webp">
        <strong id="acrmCotArchivoNombre">Arrastra el PDF o la imagen de la cotización</strong>
        <span id="acrmCotArchivoAyuda">o haz clic para elegirla · PDF, PNG, JPG o WebP · hasta 10 MB</span>
      </label>
      <p class="acrm-msg" id="acrmCotNuevaMsg" role="status"></p>
      <div class="quote-new-actions">
        <button class="btn primary" type="submit" id="acrmCotGuardar">Guardar cotización</button>
        <button class="btn" type="button" id="acrmCotCancelar">Cancelar</button>
      </div>
    </form>`;
  }

  function acrmCotNuevaCambiar(abierto, enfocar = true) {
    acrmCotNueva.abierto = abierto;
    const caja = document.getElementById("acrmCotNueva");
    if (!caja) return;
    caja.hidden = !abierto;
    document.getElementById("acrmCotNuevaAbrir")?.setAttribute("aria-expanded", String(abierto));
    if (abierto) {
      Object.assign(acrmCotNueva, { lead: null, creando: false, resultados: null, buscando: false, archivo: null, guardando: false });
      caja.innerHTML = acrmCotNuevaHtml();
      acrmCotNuevaEnlazar();
      if (enfocar) caja.querySelector("#acrmCotLeadQ")?.focus();
    } else {
      caja.innerHTML = "";
      if (enfocar) document.getElementById("acrmCotNuevaAbrir")?.focus();
    }
  }

  function acrmCotLeadPintar() {
    const caja = document.getElementById("acrmCotNueva");
    if (!caja) return;
    const { lead, creando, resultados, buscando } = acrmCotNueva;
    caja.querySelector("#acrmCotLeadBuscar").hidden = Boolean(lead) || creando;
    caja.querySelector("#acrmCotLeadNuevo").hidden = !creando || Boolean(lead);
    const chip = caja.querySelector("#acrmCotLeadElegido");
    chip.hidden = !lead;
    chip.innerHTML = lead
      ? `<span><strong>${escapeHtml(lead.nombre || lead.empresa || lead.captura)}</strong>${[lead.empresa && lead.nombre ? lead.empresa : "", lead.telefono].filter(Boolean).map((x) => ` · ${escapeHtml(x)}`).join("")}</span><button class="btn" type="button" data-cot-lead-cambiar>Cambiar</button>`
      : "";
    caja.querySelector("#acrmCotLeadModo").textContent = creando ? "Buscar un lead existente" : "+ Crear lead nuevo";
    caja.querySelector("#acrmCotLeadModo").hidden = Boolean(lead);
    const lista = caja.querySelector("#acrmCotLeadRes");
    if (buscando) lista.innerHTML = `<p class="acrm-cot-vacio">Buscando…</p>`;
    else if (resultados === null) lista.innerHTML = "";
    else if (!resultados.length) lista.innerHTML = `<p class="acrm-cot-vacio">Ningún lead coincide. Usa «+ Crear lead nuevo».</p>`;
    else lista.innerHTML = `<ul class="acrm-cot-res">${resultados.map((l, i) => `<li><button type="button" role="option" data-cot-lead="${i}"><span>${escapeHtml(l.nombre || l.empresa || l.captura)}${l.empresa && l.nombre ? ` <span class="small">· ${escapeHtml(l.empresa)}</span>` : ""}</span><span class="small">${escapeHtml(l.telefono || (l.linkedin ? "LinkedIn" : l.canal))}</span></button></li>`).join("")}</ul>`;
  }

  function acrmCotArchivoElegir(archivo) {
    const motivo = archivo ? window.LRACRMCotizaciones.validarArchivo(archivo) : "";
    if (motivo) {
      acrmCotNuevaMensaje(motivo, true);
      return;
    }
    acrmCotNueva.archivo = archivo || null;
    acrmCotNuevaMensaje("");
    document.getElementById("acrmCotArchivoNombre").textContent = archivo ? archivo.name : "Arrastra el PDF o la imagen de la cotización";
    document.getElementById("acrmCotArchivoAyuda").textContent = archivo ? `${(archivo.size / 1024 / 1024).toFixed(2)} MB · haz clic para cambiarlo` : "o haz clic para elegirla · PDF, PNG, JPG o WebP · hasta 10 MB";
  }

  function acrmCotNuevaEnlazar() {
    const caja = document.getElementById("acrmCotNueva");
    const form = caja.querySelector("#acrmCotNuevaForm");
    let espera = null;
    caja.querySelector("#acrmCotLeadQ").addEventListener("input", (event) => {
      clearTimeout(espera);
      const texto = event.target.value.trim();
      const secuencia = ++acrmCotNueva.secuencia;
      if (texto.length < 2) {
        acrmCotNueva.resultados = null;
        acrmCotNueva.buscando = false;
        acrmCotLeadPintar();
        return;
      }
      acrmCotNueva.buscando = true;
      acrmCotLeadPintar();
      espera = setTimeout(async () => {
        let encontrados = [];
        try {
          const client = ensureSharedPendingClient();
          encontrados = client ? await window.LRACRMLeads.buscarParaCotizar(client, texto) : [];
        } catch (error) {
          acrmCotNuevaMensaje(`No se pudo buscar: ${error.message || error}`, true);
        }
        // Una respuesta que llega tarde no pisa la de lo que se escribió después.
        if (secuencia !== acrmCotNueva.secuencia) return;
        acrmCotNueva.buscando = false;
        acrmCotNueva.resultados = encontrados;
        acrmCotLeadPintar();
      }, 250);
    });
    caja.addEventListener("click", (event) => {
      const elegido = event.target.closest("[data-cot-lead]");
      if (elegido) {
        acrmCotNueva.lead = acrmCotNueva.resultados?.[Number(elegido.dataset.cotLead)] || null;
        acrmCotNuevaMensaje("");
        acrmCotLeadPintar();
      } else if (event.target.closest("[data-cot-lead-cambiar]")) {
        acrmCotNueva.lead = null;
        acrmCotLeadPintar();
        caja.querySelector("#acrmCotLeadQ").focus();
      }
    });
    caja.querySelector("#acrmCotLeadModo").addEventListener("click", () => {
      acrmCotNueva.creando = !acrmCotNueva.creando;
      acrmCotNuevaMensaje("");
      acrmCotLeadPintar();
      caja.querySelector(acrmCotNueva.creando ? '[name="nuevoNombre"]' : "#acrmCotLeadQ").focus();
    });
    const drop = caja.querySelector("#acrmCotDrop");
    const archivo = caja.querySelector("#acrmCotArchivo");
    archivo.addEventListener("change", () => acrmCotArchivoElegir(archivo.files[0] || null));
    ["dragenter", "dragover"].forEach((nombre) => drop.addEventListener(nombre, (event) => { event.preventDefault(); drop.classList.add("arrastrando"); }));
    ["dragleave", "drop"].forEach((nombre) => drop.addEventListener(nombre, (event) => { event.preventDefault(); drop.classList.remove("arrastrando"); }));
    drop.addEventListener("drop", (event) => acrmCotArchivoElegir(event.dataTransfer?.files?.[0] || null));
    caja.querySelector("#acrmCotCancelar").addEventListener("click", () => acrmCotNuevaCambiar(false));
    form.addEventListener("keydown", (event) => {
      if (event.key === "Escape") acrmCotNuevaCambiar(false);
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void acrmCotNuevaGuardar(form);
    });
    acrmCotLeadPintar();
  }

  // ── Archivo de la cotización: en cada fila de la tabla y en la ficha ──
  const acrmCotArchivoEsPdf = (q) => /\.pdf(\?|$)/i.test(String(q?.archivoUrl || ""));

  function acrmCotArchivoFilaHtml(q) {
    const id = escapeHtml(q.id);
    return q.archivoUrl
      ? `<div class="acrm-cot-archivo"><button class="btn tiene" type="button" data-cot-ver="${id}" title="Abrir el archivo de la cotización">📎 ${acrmCotArchivoEsPdf(q) ? "Ver PDF" : "Ver archivo"}</button><button class="acrm-cot-reemplazar" type="button" data-cot-adjuntar="${id}" title="Reemplazar el archivo">Reemplazar</button></div>`
      : `<div class="acrm-cot-archivo"><button class="btn" type="button" data-cot-adjuntar="${id}" title="Subir el PDF o la imagen de esta cotización">+ Adjuntar</button></div>`;
  }

  // La vista previa es abrir el archivo en otra pestaña: el visor del navegador enseña el PDF y la
  // imagen. La pestaña se abre antes de pedir el enlace firmado para que no la frene el bloqueador.
  async function acrmCotArchivoAbrir(quote, descargar = false) {
    const client = ensureSharedPendingClient();
    if (!client || !window.LRACRMCotizaciones) return avisoCotizaciones("Sin sesión con Supabase.", true);
    const ventana = descargar ? null : window.open("about:blank", "_blank");
    try {
      const url = await window.LRACRMCotizaciones.urlArchivo(client, quote, { descargar });
      if (!url) throw new Error("la cotización no tiene un archivo que se pueda abrir");
      if (ventana) ventana.location.href = url;
      else {
        const enlace = document.createElement("a");
        enlace.href = url;
        enlace.rel = "noopener";
        enlace.download = window.LRACRMCotizaciones.nombreArchivo(quote) || "cotizacion";
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
      }
    } catch (error) {
      ventana?.close();
      avisoCotizaciones(`No se pudo abrir el archivo: ${error.message || error}`, true);
    }
  }

  async function acrmCotArchivoSubirPara(quote, archivo) {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession() || !window.LRACRMCotizaciones) return avisoCotizaciones("Sin sesión con Supabase: el archivo no se subió.", true), false;
    const motivo = window.LRACRMCotizaciones.validarArchivo(archivo);
    if (motivo) return avisoCotizaciones(motivo, true), false;
    avisoCotizaciones("Subiendo el archivo…");
    let nuevo;
    try {
      nuevo = await window.LRACRMCotizaciones.subirArchivo(client, quote.id, archivo);
    } catch (error) {
      return avisoCotizaciones(`No se subió el archivo: ${error.message || error}`, true), false;
    }
    const ok = await guardarCotizacion({ ...quote, ...nuevo }, `Archivo de ${quote.cliente || "la cotización"} guardado.`);
    // Si no quedó guardado, el archivo recién subido sobra; si sí, sobra el que reemplazó.
    await window.LRACRMCotizaciones.quitarArchivo(client, ok ? quote.archivoUrl : nuevo.archivoUrl);
    return ok;
  }

  function acrmCotArchivoPedir(id) {
    panelAcrm.cotArchivoPara = id;
    document.getElementById("acrmCotArchivoFila")?.click();
  }

  async function acrmSeguimientoCargar() {
    if (acrmSeguimiento.cargando) return;
    acrmSeguimiento.cargando = true;
    acrmSeguimiento.error = "";
    acrmLeadsPintar();
    try {
      if (!await refrescarCotizaciones()) throw new Error("No se pudieron actualizar las cotizaciones. Intenta nuevamente.");
    } catch (error) {
      acrmSeguimiento.error = error.message || String(error);
    } finally {
      acrmSeguimiento.cargando = false;
      acrmLeadsPintar();
    }
  }

  // ── Marcar como perdida ─────────────────────────────────────────────────
  // El motivo se pide en un <dialog> del mismo molde que preguntar(): lo que escribe la persona
  // entra con textContent/value, nunca con innerHTML. Un motivo es obligatorio; «Otro» pide detalle.
  function acrmCotMotivoHtml(q) {
    if (quoteEstado(q) !== "Perdido") return "";
    const api = window.LRACRMCotizaciones;
    const motivo = api?.textoMotivo(q.motivoPerdida) || "";
    const detalle = q.detallePerdida || "";
    const cuando = q.perdidaEn ? fmtDate(String(q.perdidaEn).slice(0, 10)) : "";
    if (!motivo && !detalle && !cuando) return `<div class="acrm-cot-motivo">Sin motivo registrado</div>`;
    return `<div class="acrm-cot-motivo">${motivo ? `<b>${escapeHtml(motivo)}</b>` : ""}${detalle ? `<br>${escapeHtml(detalle)}` : ""}${cuando ? `<br>${escapeHtml(cuando)}` : ""}</div>`;
  }

  function acrmPerdidasKpiPintar() {
    const opcion = document.querySelector('#acrmSeguimientoFiltro option[value="perdidas"]');
    const caja = document.getElementById("acrmSeguimientoPerdidas");
    if (!caja) return;
    if (!cargaDiferida.quotes) {
      caja.hidden = true;
      return;
    }
    const r = acrmPerdidasResumen();
    if (opcion) opcion.textContent = `Perdidas (${fmtNumber(r.cuantas)})`;
    caja.hidden = false;
    caja.innerHTML = `<span>Cotizaciones perdidas <strong>${fmtNumber(r.cuantas)}</strong></span>
      <span>Importe perdido <strong>${fmtMoneyCents(r.monto)}</strong></span>
      ${r.top ? `<span>Motivo más frecuente <strong>${escapeHtml(r.top.texto)}</strong> (${fmtNumber(r.top.n)})</span>` : ""}
      ${acrmSeguimiento.filtro === "perdidas" ? "" : `<button type="button" data-ver-perdidas>Ver perdidas</button>`}`;
    caja.querySelector("[data-ver-perdidas]")?.addEventListener("click", () => {
      acrmSeguimiento.filtro = "perdidas";
      const filtro = document.getElementById("acrmSeguimientoFiltro");
      if (filtro) filtro.value = "perdidas";
      acrmLeadsPintar();
    });
  }

  function acrmCotPerdidaPedir(q) {
    const api = window.LRACRMCotizaciones;
    if (!api || document.querySelector("dialog.pregunta-perdida")) return Promise.resolve(false);
    return new Promise((resolve) => {
      const dialogo = document.createElement("dialog");
      dialogo.className = "pregunta pregunta-perdida";
      const form = document.createElement("form");
      form.method = "dialog";
      form.noValidate = true;

      const titulo = document.createElement("h2");
      titulo.textContent = "Marcar como perdida";
      const detalleTexto = document.createElement("p");
      detalleTexto.textContent = `${q.cliente || "Esta cotización"} · ${fmtMoneyCents(q.montoCotizado)}\nSe detiene el seguimiento y la cotización queda en «Perdidas» con su motivo.`;

      const etiquetaMotivo = document.createElement("label");
      etiquetaMotivo.className = "pregunta-campo";
      etiquetaMotivo.append("Motivo de la pérdida");
      const motivo = document.createElement("select");
      motivo.required = true;
      const opcion = (valor, texto) => {
        const o = document.createElement("option");
        o.value = valor;
        o.textContent = texto;
        return o;
      };
      motivo.append(opcion("", "Elige un motivo…"), ...api.MOTIVOS_PERDIDA.map(([clave, texto]) => opcion(clave, texto)));
      etiquetaMotivo.append(motivo);

      const etiquetaDetalle = document.createElement("label");
      etiquetaDetalle.className = "pregunta-campo";
      etiquetaDetalle.append("Detalle (obligatorio si eliges «Otro»)");
      const detalle = document.createElement("textarea");
      detalle.maxLength = 500;
      detalle.placeholder = "Qué dijo el cliente, con quién se fue, qué precio tenía…";
      etiquetaDetalle.append(detalle);

      const error = document.createElement("p");
      error.className = "pregunta-error";
      error.setAttribute("role", "alert");

      const botones = document.createElement("menu");
      const no = document.createElement("button");
      no.type = "button";
      no.className = "btn";
      no.textContent = "Cancelar";
      const si = document.createElement("button");
      si.type = "submit";
      si.className = "btn peligro";
      si.textContent = "Confirmar pérdida";
      botones.append(no, si);
      form.append(titulo, detalleTexto, etiquetaMotivo, etiquetaDetalle, error, botones);
      dialogo.append(form);

      let hecho = false;
      const cerrar = (valor) => {
        if (hecho) return;
        hecho = true;
        dialogo.close();
        dialogo.remove();
        resolve(valor);
      };
      no.onclick = () => cerrar(false);
      dialogo.addEventListener("cancel", (event) => {
        event.preventDefault();
        cerrar(false);
      });
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const problema = api.validarPerdida(motivo.value, detalle.value);
        if (problema) {
          error.textContent = problema;
          (motivo.value ? detalle : motivo).focus();
          return;
        }
        const client = ensureSharedPendingClient();
        if (!client || !getSuiteAccessSession()) {
          error.textContent = "Sin sesión con Supabase: no se guardó.";
          return;
        }
        si.disabled = no.disabled = true;
        si.textContent = "Guardando…";
        try {
          await api.marcarPerdida(client, q.id, motivo.value, detalle.value);
          cerrar(true);
          avisoCotizaciones(`${q.cliente || "La cotización"} quedó como perdida: ${api.textoMotivo(motivo.value)}. La encuentras en «Perdidos».`);
          // Las cotizaciones y también los leads: la etapa pasa a «perdido» y se retira la acción pendiente.
          void refrescarCotizaciones();
          void acrmLeadsCargar({ conResumen: true });
        } catch (fallo) {
          error.textContent = `No se guardó: ${fallo.message || fallo}`;
          si.disabled = no.disabled = false;
          si.textContent = "Confirmar pérdida";
        }
      });
      document.body.append(dialogo);
      dialogo.showModal();
      motivo.focus();
    });
  }

  // El chatbot de WhatsApp: si está prendido (Reglas de la Agenda) y cuántas citas agendó hoy.
  // Va como sello en la cabecera del módulo; sin la migración del bot no se dibuja nada.
  function acrmBotEstadoHtml() {
    const t = acrmLeads.botTablero;
    if (!t) return "";
    const agendados = Number(t.agendados_hoy || 0);
    return `<span class="acrm-estado ${t.activo ? "activo" : ""}" data-bot-kpi><i></i>Chatbot WhatsApp <strong>${t.activo ? "activo" : "apagado"}</strong> · ${fmtNumber(agendados)} ${agendados === 1 ? "agendado" : "agendados"} hoy</span>`;
  }

  // Abrir la ficha pasa el lead a «Contactado», y entre abrir la ficha y escribir puede no haber
  // mensaje: LinkedIn corta por límite, el perfil no deja escribir o se abrió el que no era. Este
  // botón lo devuelve a «Sin tocar». Solo está mientras el hilo no tenga nada enviado y la
  // reserva de LinkedIn siga abierta —un contacto de verdad no se deshace—, y la base lo vuelve
  // a comprobar antes de escribir. Mientras el hilo se lee no se dibuja, para no parpadear.
  function acrmLeadDevolverHtml(lead) {
    if (acrmLeads.hilo === null || !window.LRACRMLeads.sePuedeDevolver) return "";
    const rotulo = window.LRACRMLeads.sePuedeDevolver(lead, {
      hilo: acrmLeads.hilo || [],
      reserva: acrmLeads.detalle?.captura === lead.captura ? acrmLeads.detalle.reserva : null
    });
    if (!rotulo) return "";
    return `<button class="acrm-devolver" type="button" data-lead-devolver title="${escapeHtml(rotulo)}">${ACRM_ICONOS.deshacer}<span>Volver a «Sin tocar»</span></button>`;
  }

  // El nivel de contactabilidad de un lead: los ocho contactos de su cotización si la tiene y, si
  // no, los pasos del embudo. Lo enseñan la ficha y la bandeja de WhatsApp, con el mismo dibujo.
  function acrmLeadNivelHtml(lead) {
    if (!lead) return "";
    const quote = acrmLeadCotizacion(lead);
    return quote ? quoteContactabilityCell(quote) : acrmEtapaPuntosHtml(lead.etapa);
  }

  function acrmLeadCajonHtml() {
    const lead = acrmLeads.lista.find((item) => item.captura === acrmLeads.abierto);
    if (!lead) return "";
    const quote = acrmLeadCotizacion(lead);
    const texto = window.LRACRMLeads.ETAPA_TEXTO;
    const telefono = quote?.telefono || (lead.telefono ? `+${lead.telefono}` : "");
    // Sin cotización, bajo el nombre va lo que se sabe del lead: la consulta con la que escribió
    // (Meta Ads / WhatsApp) o, en los de la hoja de prospección, su cargo y la pregunta comercial.
    const servicio = quote ? quoteServiceName(quote) : lead.consulta;
    const fila = (rotulo, valor) => `<div><dt>${rotulo}</dt><dd>${valor || '<span class="muted">—</span>'}</dd></div>`;
    const hilo = acrmLeads.hilo === null
      ? `<p class="small muted">Cargando el hilo…</p>`
      : acrmLeads.hilo.length
        ? `<ol class="acrm-hilo">${acrmLeads.hilo
            .map((m) => `<li class="${m.direccion}"><span class="small muted">${m.direccion === "enviado" ? (m.origen === "agente" && !m.autor ? "Bot" : "Enviado") : "Recibido"} · ${escapeHtml(acrmFechaHora(m.enviado_en))}</span><p>${escapeHtml(m.texto)}</p></li>`)
            .join("")}</ol>`
        : `<p class="small muted">Sin mensajes registrados.</p>`;
    const formulario = acrmLeads.formulario === "contacto"
      ? `<form class="acrm-lead-form" id="acrmLeadContactoForm"><label class="quote-new-field"><span>Qué se le dijo o envió</span><textarea name="texto" required maxlength="4000" rows="3" placeholder="Ej.: Le escribí por LinkedIn presentando la agencia"></textarea></label>${acrmPlantillasFilaHtml("contacto")}<div class="quote-new-actions">${acrmIco("check", "Registrar", "", "primario", "submit")}${acrmIco("cerrar", "Cancelar", "data-lead-form-cerrar")}</div></form>`
      : acrmLeads.formulario === "cotizacion"
        ? acrmLeadNuevaCotizacionHtml(lead, telefono)
      : acrmLeads.formulario === "hito"
        ? acrmHitoFormHtml(null)
        : "";
    return `
      <aside class="quote-drawer acrm-lead-drawer" aria-label="Perfil del lead">
        <header class="drawer-header">
          <div class="drawer-title-row">
            <div>
              <p class="label">Perfil del Lead &amp; Agente IA</p>
              <h2>${escapeHtml(quote?.cliente || lead.nombre || "Sin nombre")}</h2>
            </div>
            <button class="drawer-close" type="button" data-lead-cerrar aria-label="Cerrar perfil">×</button>
          </div>
          <div class="acrm-lead-nivel" title="Nivel actual de contactabilidad">
            ${acrmLeadNivelHtml(lead)}
          </div>
          ${acrmLeadDevolverHtml(lead)}
        </header>
        <div class="drawer-body">
          <dl class="acrm-lead-datos">
            ${fila("Teléfono", quote?.telefono ? escapeHtml(telefono) : acrmDatoHtml(lead, "telefono", lead.telefono ? `+${lead.telefono}` : ""))}
            ${/* El correo de la cotización es el contacto de esa cotización y manda sobre el del
                  lead, igual que pasa con el teléfono. Sin cotización se enseña el del lead, que
                  es lo que trae la hoja de prospección (migración 20261126120000). */ ""}
            ${fila("Email", quote?.emailContacto ? escapeHtml(quote.emailContacto) : acrmDatoHtml(lead, "correo"))}
            ${fila("Canal de origen", `${acrmOrigenHtml(lead.canal, lead.subcanal)}${acrmImportadoHtml(lead)}`)}
            ${fila("Servicio de interés", escapeHtml(servicio))}
            ${fila("Etapa", escapeHtml(texto[lead.etapa] || lead.etapa))}
            ${fila("Próxima acción", lead.proxima ? `${escapeHtml(lead.proxima.accion)}<br><span class="small muted">${escapeHtml(acrmFechaHora(lead.proxima.vence_en))}</span>` : "")}
          </dl>
          <div class="acrm-lead-acciones">
            ${lead.linkedin ? acrmIcoEnlace("linkedin", "Abrir el perfil de LinkedIn", lead.linkedin) : ""}
            ${window.LRACRMLeads.waDe(telefono) ? "" : acrmIco("nota", "Registrar contacto", 'data-lead-form="contacto"')}
            ${quote || lead.etapa === "perdido" ? "" : acrmIco("dinero", "Cotizar", 'data-lead-form="cotizacion"')}
            ${/* Borrar va al final y en rojo: es la única acción de esta fila que no se
                  deshace. «Perdido» saca al lead del embudo pero lo deja en la tabla, que
                  sirve para un cliente que no compró y no para limpiar una prueba. */ ""}
            ${acrmIco("papelera", "Borrar este lead", `data-lead-borrar="${escapeHtml(lead.captura)}"`, "peligro")}
          </div>
          ${acrmLeadWhatsappHtml(lead, telefono)}
          ${acrmLeadFormularioFuera(formulario)}
          ${acrmLeadHitosHtml(lead, telefono, formulario)}
          ${acrmFichaAgenteHtml(lead, quote)}
          ${quote ? acrmLeadCotizacionHtml(quote) : ""}
          ${window.LRACRMLeads.esLeadWhatsapp(lead.captura) ? "" : `<div class="acrm-ficha-bloque"><p class="label">Hilo de mensajes</p>${hilo}</div>`}
        </div>
      </aside>`;
  }

  // ── El bot de WhatsApp ──────────────────────────────────────────────────
  // Los leads que escriben por WhatsApp (sobre todo los de pauta) los atiende el asistente de la
  // Agenda: responde, propone horarios y agenda. Aquí se ve quién atiende y el equipo puede tomar
  // la conversación (el bot calla) o devolverla. Sin la migración del bot, no se muestra.
  // Los botones de la ficha son íconos: la conversación es lo principal. Cada uno lleva su nombre
  // en title y aria-label (se lee al pasar el mouse y lo usan los lectores y Claude in Chrome).
  const ACRM_SVG = (cuerpo) => `<svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true">${cuerpo}</svg>`;

  const ACRM_ICONOS = {
    pausa: ACRM_SVG('<rect x="14" y="4" width="4" height="16" rx="1"></rect><rect x="6" y="4" width="4" height="16" rx="1"></rect>'),
    reanudar: ACRM_SVG('<polygon points="6 3 20 12 6 21 6 3"></polygon>'),
    mas: ACRM_SVG('<path d="M5 12h14"></path><path d="M12 5v14"></path>'),
    chispa: ACRM_SVG('<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"></path>'),
    enviar: ACRM_SVG('<path d="m22 2-7 20-4-9-9-4Z"></path><path d="M22 2 11 13"></path>'),
    check: ACRM_SVG('<path d="M20 6 9 17l-5-5"></path>'),
    checks: ACRM_SVG('<path d="M18 6 7 17l-5-5"></path><path d="m22 10-7.5 7.5L13 16"></path>'),
    lapiz: ACRM_SVG('<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"></path>'),
    cerrar: ACRM_SVG('<path d="M18 6 6 18"></path><path d="m6 6 12 12"></path>'),
    candado: ACRM_SVG('<rect width="18" height="11" x="3" y="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>'),
    deshacer: ACRM_SVG('<path d="M9 14 4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path>'),
    linkedin: ACRM_SVG('<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"></path><rect width="4" height="12" x="2" y="9"></rect><circle cx="4" cy="4" r="2"></circle>'),
    whatsapp: ACRM_SVG('<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"></path>'),
    copiar: ACRM_SVG('<rect width="14" height="14" x="8" y="8" rx="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>'),
    dinero: ACRM_SVG('<line x1="12" x2="12" y1="2" y2="22"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>'),
    nota: ACRM_SVG('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path><path d="M12 7v6"></path><path d="M9 10h6"></path>'),
    papelera: ACRM_SVG('<path d="M3 6h18"></path><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"></path><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path>')
  };

  function acrmIco(icono, titulo, atributos = "", clase = "", tipo = "button") {
    return `<button class="acrm-ico ${clase}" type="${tipo}" title="${escapeHtml(titulo)}" aria-label="${escapeHtml(titulo)}" ${atributos}>${ACRM_ICONOS[icono]}</button>`;
  }

  function acrmIcoEnlace(icono, titulo, href) {
    return `<a class="acrm-ico" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(titulo)}" aria-label="${escapeHtml(titulo)}">${ACRM_ICONOS[icono]}</a>`;
  }

  function acrmBotFaseHtml(fase, activo = acrmLeads.botTablero?.activo !== false) {
    if (!fase) return `<span class="muted">—</span>`;
    const apagado = !activo && fase !== "humano";
    return `<span class="acrm-bot-fase ${apagado ? "" : escapeHtml(fase)}">${escapeHtml(apagado ? "Bot apagado" : window.LRACRMLeads.BOT_FASE?.[fase] || fase)}</span>`;
  }

  // La conversación de WhatsApp como chat: el lead a la derecha, el bot y el equipo a la izquierda.
  function acrmChatHtml(mensajes) {
    if (mensajes === null) return `<p class="small muted">Cargando la conversación…</p>`;
    if (!mensajes.length) return `<p class="small muted">Todavía no hay mensajes.</p>`;
    return `<ol class="acrm-chat">${mensajes
      .map((m) => {
        const bot = m.direccion === "enviado" && m.origen === "agente" && !m.autor;
        const quien = m.direccion === "recibido" ? "" : `<span class="acrm-chat-avatar" title="${bot ? "Asistente IA" : "Equipo"}">${bot ? "IA" : "LR"}</span>`;
        return `<li class="${m.direccion}" ${bot ? "data-bot-msg" : ""}>${quien}<div><p>${escapeHtml(m.texto)}</p><span class="small muted">${bot ? "Asistente IA · " : m.direccion === "enviado" ? "Equipo · " : ""}${escapeHtml(acrmFechaHora(m.enviado_en))}</span></div></li>`;
      })
      .join("")}</ol>`;
  }

  // Los mensajes del chat de WhatsApp del lead: lo que guarda la Agenda para su número (cliente,
  // asistente y equipo) y, si el lead entró por WhatsApp, lo de su hilo que la Agenda no tenga
  // (por ejemplo, contactos registrados a mano).
  function acrmChatMensajes(lead) {
    // Mientras la ficha carga, «Cargando…»; si la Agenda no se pudo leer, queda el hilo.
    if (acrmLeads.chat?.captura !== lead.captura) return null;
    const deAgenda = acrmLeads.chat.mensajes;
    const esWa = window.LRACRMLeads.esLeadWhatsapp(lead.captura);
    const lista = (deAgenda || []).map((m) => ({
      direccion: m.rol === "cliente" ? "recibido" : "enviado",
      origen: m.rol === "asistente" ? "agente" : "manual",
      autor: m.rol === "equipo" ? m.enviado_por || "equipo" : null,
      texto: m.texto,
      enviado_en: m.creado_at
    }));
    if (esWa && Array.isArray(acrmLeads.hilo)) {
      const vistos = new Set(lista.map((m) => `${m.direccion}|${String(m.texto).trim()}`));
      acrmLeads.hilo.forEach((m) => { if (!vistos.has(`${m.direccion}|${String(m.texto).trim()}`)) lista.push(m); });
    }
    return lista.sort((a, b) => String(a.enviado_en).localeCompare(String(b.enviado_en)));
  }

  // El panel de WhatsApp de la ficha, para todo lead: quién atiende (el bot o el equipo), el
  // botón para pausar el bot, la conversación, un cuadro para escribir y el resumen de la IA.
  function acrmLeadWhatsappHtml(lead, telefono) {
    const wa = window.LRACRMLeads.waDe(telefono);
    if (!wa) {
      return `<div class="acrm-ficha-bloque acrm-bot" data-bot-estado="sin-telefono"><p class="label">Chat de WhatsApp</p><p class="small muted">Este lead no tiene teléfono. Escríbelo arriba, en «Teléfono», y aquí aparecen su conversación y el estado del bot.</p></div>`;
    }
    const bot = acrmLeads.bot?.captura === lead.captura ? acrmLeads.bot.estado : null;
    const humano = bot?.estado === "humano";
    const mensajes = acrmChatMensajes(lead);
    const ultimoCliente = (mensajes || []).filter((m) => m.direccion === "recibido").map((m) => Date.parse(m.enviado_en)).filter(Boolean).sort((a, b) => b - a)[0];
    const ventana = ultimoCliente && Date.now() - ultimoCliente < 24 * 3600000;
    const alerta = { validacion: "El bot pidió que una persona revise su respuesta.", solicitud: "El lead pidió a una persona o dejó una solicitud.", error: "El bot tuvo un error al responder." }[bot?.atencion] || "";
    const cita = bot?.cita?.inicio ? `Cita agendada: ${acrmFechaHora(bot.cita.inicio)}` : "";
    const resumen = [cita, bot?.resumen].filter(Boolean);
    return `<div class="acrm-ficha-bloque acrm-bot" data-bot-estado="${humano ? "humano" : "bot"}">
      <div class="acrm-bot-cabeza"><p class="label">Estado del bot</p><span class="acrm-bot-controles">${bot ? acrmBotFaseHtml(bot.fase, bot.bot_activo !== false) : ""}${humano
        ? acrmIco("reanudar", "Devolver al bot", 'data-bot-tomar="0"', "exito")
        : acrmIco("pausa", "Pausar bot y tomar control humano", 'data-bot-tomar="1"', "peligro")}</span></div>
      ${alerta ? `<p class="small" role="status">⚠ ${escapeHtml(alerta)}</p>` : ""}
      <div class="acrm-chat-caja">
        <div class="acrm-chat-cabeza"><strong>${escapeHtml(lead.nombre || "Cliente")}</strong><span class="small muted">+${escapeHtml(wa)}</span></div>
        ${acrmChatHtml(mensajes)}
        <form class="acrm-chat-barra" id="acrmChatForm" data-wa="${escapeHtml(wa)}">
          <textarea name="texto" rows="1" maxlength="4000" required ${ventana ? "" : "disabled"} placeholder="${ventana ? "Escribe un mensaje" : "Esperando que el cliente escriba"}" title="${ventana ? "" : "WhatsApp deja escribir dentro de las 24 h siguientes al último mensaje del cliente"}"></textarea>
          <button class="acrm-chat-enviar" type="submit" aria-label="Enviar" title="Enviar" ${ventana ? "" : "disabled"}>➤</button>
        </form>
      </div>
      ${resumen.length ? `<div class="acrm-bot-resumen"><p class="label">Resumen IA</p>${resumen.map((linea) => `<p class="small">${escapeHtml(linea)}</p>`).join("")}</div>` : ""}
    </div>`;
  }

  // ── Los hitos del lead ──────────────────────────────────────────────────
  // El plan de contactos hasta la reunión: cada hito es una acción de la cola con su canal, su
  // fecha y el mensaje ya redactado (migración 20261110070000). Los propone el agente de la
  // ficha, que va construyendo la caja hacia la reunión; la persona los aprueba, los cumple y el
  // mensaje queda en el hilo. El primer contacto de LinkedIn se coordina con la reserva, para que
  // nadie le escriba dos veces a la misma persona.
  const ACRM_CANAL_HITO = { linkedin: "LinkedIn", whatsapp: "WhatsApp", correo: "Correo", llamada: "Llamada", reunion: "Reunión" };

  function acrmLeadFormularioFuera(formulario) {
    return acrmLeads.formulario === "hito" ? "" : formulario;
  }

  // ── Las plantillas de mensaje ───────────────────────────────────────────
  // Un mensaje que ya funcionó se escribe una vez y queda a mano en la ficha de todos los demás
  // leads. Son del equipo y viven en Supabase (src/modules/prospeccion/acrm-plantillas.js, fila
  // compartida lr_suite_private_data); aquí está la fila de controles que acompaña a cada caja
  // de mensaje de la ficha: elegir una plantilla, copiar lo escrito, guardarlo como plantilla y
  // borrar la elegida. Las tres cajas son las tres formas de escribirle a un lead.
  const ACRM_PLANTILLA_CAJAS = {
    reserva: "[data-reserva-texto]",
    contacto: '#acrmLeadContactoForm [name="texto"]',
    hito: '#acrmHitoForm [name="mensaje"]'
  };

  const acrmPlantillaOpcionesHtml = () => {
    const lista = acrmLeads.plantillas || [];
    return `<option value="">${lista.length ? "Usar una plantilla…" : "Sin plantillas guardadas"}</option>${lista
      .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nombre)}</option>`)
      .join("")}`;
  };

  function acrmPlantillasFilaHtml(caja) {
    const lista = acrmLeads.plantillas || [];
    return `<div class="acrm-plantillas" data-plantillas="${caja}">
      <select data-plantilla-usar aria-label="Usar una plantilla de mensaje" ${lista.length ? "" : "disabled"}>${acrmPlantillaOpcionesHtml()}</select>
      ${acrmIco("copiar", "Copiar el mensaje escrito", "data-plantilla-copiar")}
      ${acrmIco("mas", "Guardar este mensaje como plantilla", "data-plantilla-guardar")}
      ${acrmIco("cerrar", "Borrar la plantilla elegida", "data-plantilla-borrar")}
    </div>`;
  }

  // Lo que cambia al guardar o borrar una plantilla es el selector y nada más: redibujar la
  // ficha entera borraría el mensaje a medio escribir que acaba de guardarse.
  function acrmPlantillasRefrescar() {
    const lista = acrmLeads.plantillas || [];
    document.querySelectorAll("[data-plantillas] [data-plantilla-usar]").forEach((select) => {
      const elegido = select.value;
      select.disabled = !lista.length;
      select.innerHTML = acrmPlantillaOpcionesHtml();
      if (lista.some((p) => p.id === elegido)) select.value = elegido;
    });
  }

  async function acrmPlantillasCargar() {
    const client = getSuiteAccessSession() ? ensureSharedPendingClient() : null;
    if (!client || !window.LRACRMPlantillas) return;
    try {
      acrmLeads.plantillas = await window.LRACRMPlantillas.leer(client);
      acrmPlantillasRefrescar();
    } catch (error) {
      console.warn("ACRM: no se pudieron leer las plantillas", error);
    }
  }

  // Guardar lo escrito como plantilla: se pide el nombre con el que se leerá en el selector de
  // todas las fichas. El canal viaja con ella, para que un hito la traiga ya puesto.
  async function acrmPlantillaGuardar(texto, { canal = "", nombre = "" } = {}) {
    const mensaje = String(texto || "").trim();
    if (mensaje.length < 3) {
      acrmLeadAviso("Escribe el mensaje antes de guardarlo como plantilla.", true);
      return;
    }
    const puesto = window.prompt("Nombre de la plantilla (así se lee en el selector)", String(nombre || "").trim() || mensaje.split("\n")[0].slice(0, 60));
    if (puesto === null) return;
    try {
      const r = await window.LRACRMPlantillas.guardar(ensureSharedPendingClient(), { nombre: puesto, mensaje, canal }, { quien: currentSuiteUserName() });
      acrmLeads.plantillas = r.plantillas;
      acrmLeadAviso(r.repetida ? `Ese mensaje ya estaba guardado como «${r.plantilla.nombre}».` : `Plantilla «${r.plantilla.nombre}» guardada para el equipo.`);
    } catch (error) {
      acrmLeadAviso(`No se pudo guardar la plantilla: ${error.message || error}`, true);
    }
    acrmPlantillasRefrescar();
  }

  async function acrmPlantillaBorrar(id) {
    const plantilla = (acrmLeads.plantillas || []).find((p) => p.id === id);
    if (!plantilla) {
      acrmLeadAviso("Elige primero la plantilla que quieres borrar.", true);
      return;
    }
    if (
      !(await preguntar({
        titulo: `¿Borrar la plantilla «${plantilla.nombre}»?`,
        detalle: "Desaparece para todo el equipo, no solo para ti. No se puede deshacer."
      }))
    ) {
      return;
    }
    try {
      acrmLeads.plantillas = await window.LRACRMPlantillas.borrar(ensureSharedPendingClient(), id, { quien: currentSuiteUserName() });
      acrmLeadAviso(`Plantilla «${plantilla.nombre}» borrada.`);
    } catch (error) {
      acrmLeadAviso(`No se pudo borrar la plantilla: ${error.message || error}`, true);
    }
    acrmPlantillasRefrescar();
  }

  // Formulario de hito: vacío para uno nuevo, o con los datos del que se edita.
  function acrmHitoFormHtml(hito) {
    const local = (valor) => new Date(new Date(valor).getTime() - 5 * 3600000).toISOString().slice(0, 16);
    const fecha = hito ? local(hito.vence_en) : local(Date.now() + 86400000);
    return `<form class="acrm-lead-form" id="acrmHitoForm" ${hito ? `data-hito="${escapeHtml(hito.id)}"` : ""}>
      <p class="label">${hito ? "Editar hito" : "Nuevo hito"}</p>
      <div class="acrm-cot-campos">
        <label class="quote-new-field"><span>Canal</span><select name="canal">${Object.entries(ACRM_CANAL_HITO)
          .map(([id, texto]) => `<option value="${id}" ${hito?.canal === id ? "selected" : ""}>${texto}</option>`)
          .join("")}</select></label>
        <label class="quote-new-field"><span>Fecha y hora · Lima</span><input name="fecha" type="datetime-local" required value="${escapeHtml(fecha)}"></label>
      </div>
      <label class="quote-new-field"><span>Hito</span><input name="accion" required minlength="3" maxlength="240" value="${escapeHtml(hito?.accion || "")}" placeholder="Ej.: Enviar caso de éxito por WhatsApp"></label>
      <label class="quote-new-field"><span>Mensaje</span><textarea name="mensaje" rows="4" maxlength="4000" placeholder="El mensaje listo para copiar y enviar">${escapeHtml(hito?.mensaje || "")}</textarea></label>
      ${acrmPlantillasFilaHtml("hito")}
      <div class="quote-new-actions">${acrmIco("check", "Guardar hito", "", "primario", "submit")}${acrmIco("cerrar", "Cancelar", hito ? "data-hito-cancelar" : "data-lead-form-cerrar")}</div>
    </form>`;
  }

  function acrmLeadHitosHtml(lead, telefono, formulario) {
    const d = acrmLeads.detalle?.captura === lead.captura ? acrmLeads.detalle : null;
    if (!d) return `<div class="acrm-ficha-bloque acrm-hitos"><p class="label">Hitos</p><p class="small muted">Cargando…</p></div>`;
    const nombre = (id) => (id === acrmLeads.yo ? "ti" : d.equipo.find((m) => m.usuario_id === id)?.nombre || "un compañero");
    const pendientes = d.acciones.filter((a) => a.estado !== "hecha");
    const cumplidos = d.acciones.filter((a) => a.estado === "hecha");
    const numero = telefono.replace(/\D/g, "");
    let reserva = "";
    if (lead.linkedin) {
      const r = d.reserva;
      const mia = r?.responsable === acrmLeads.yo;
      if (r?.estado === "contactado") reserva = `<p class="small">Primer contacto hecho por ${escapeHtml(nombre(r.contactado_por))} · ${escapeHtml(acrmFechaHora(r.contactado_en))}</p>`;
      else if (r?.estado === "reservado")
        reserva = mia
          ? `<p class="small">Reservado para ti: escríbele por LinkedIn y confirma aquí.</p>
             <label class="quote-new-field"><span>Mensaje que enviaste (queda en el hilo)</span><textarea data-reserva-texto rows="3" maxlength="4000" placeholder="Pega aquí el texto exacto que enviaste por LinkedIn">${escapeHtml(d.acciones.find((a) => a.tipo === "primer_contacto" && a.estado !== "hecha")?.mensaje || "")}</textarea></label>
             ${acrmPlantillasFilaHtml("reserva")}
             <div class="acrm-ficha-botones">${acrmIco("check", "Ya envié el mensaje", 'data-reserva="confirmar"', "primario")}${acrmIco("deshacer", "Cancelar · no envié", 'data-reserva="cancelar"')}</div>`
          : `<p class="small">En atención por ${escapeHtml(nombre(r.responsable))}: contacto bloqueado para evitar cruces.</p>`;
      else if (!r || mia) reserva = `<p class="small">${r ? "Asignado a ti." : "Sin reservar."} Resérvalo antes de escribirle por primera vez.</p><div class="acrm-ficha-botones">${acrmIco("candado", "Reservar contacto", 'data-reserva="reservar"', "primario")}</div>`;
      else reserva = `<p class="small">Asignado a ${escapeHtml(nombre(r.responsable))}.</p>`;
    }
    const tarjeta = (a, i) => {
      if (acrmLeads.reprogramar === a.id) return acrmHitoFormHtml(a);
      const mia = a.responsable === acrmLeads.yo;
      const vencido = new Date(a.vence_en) < new Date();
      const enviar =
        a.mensaje && a.canal === "whatsapp" && numero.length >= 9
          ? acrmIcoEnlace("whatsapp", "Enviar por WhatsApp", `https://wa.me/${numero}?text=${encodeURIComponent(a.mensaje)}`)
          : a.canal === "linkedin" && lead.linkedin
            ? acrmIcoEnlace("linkedin", "Abrir LinkedIn", lead.linkedin)
            : "";
      return `<div class="acrm-hito ${vencido ? "vencido" : ""} ${a.canal === "reunion" ? "reunion" : ""}">
        <div class="acrm-hito-cabeza"><span class="acrm-hito-n">${i + 1}</span><strong>${escapeHtml(a.accion)}</strong></div>
        <span class="small ${vencido ? "quote-contact-late" : "muted"}">${escapeHtml(ACRM_CANAL_HITO[a.canal] || (a.tipo === "primer_contacto" ? "LinkedIn" : "Sin canal"))} · ${vencido ? "venció" : "para"} ${escapeHtml(acrmFechaHora(a.vence_en))} · ${escapeHtml(nombre(a.responsable))}</span>
        ${a.mensaje ? `<p class="acrm-hito-mensaje">${escapeHtml(a.mensaje)}</p>` : `<p class="small muted">Sin mensaje: pídeselo al agente de abajo.</p>`}
        <div class="acrm-ficha-botones">
          ${a.mensaje ? acrmIco("copiar", "Copiar mensaje", `data-hito-copiar="${escapeHtml(a.id)}"`) : ""}
          ${a.mensaje ? acrmIco("mas", "Guardar este mensaje como plantilla", `data-hito-plantilla="${escapeHtml(a.id)}"`) : ""}
          ${enviar}
          ${mia ? (a.tipo === "primer_contacto" ? `<span class="small muted">Se cierra con «Ya envié el mensaje»</span>` : acrmIco("check", "Cumplido", `data-hito-cumplir="${escapeHtml(a.id)}"`, "primario")) : ""}
          ${mia ? acrmIco("lapiz", "Editar", `data-hito-editar="${escapeHtml(a.id)}"`) : ""}
        </div>
      </div>`;
    };
    return `<div class="acrm-ficha-bloque acrm-hitos">
      <div class="acrm-hitos-cabeza"><p class="label">Hitos hacia la reunión</p>${acrmIco("mas", "Agregar hito", 'data-lead-form="hito"')}</div>
      ${reserva}
      ${acrmLeads.formulario === "hito" ? formulario : ""}
      ${pendientes.length ? pendientes.map(tarjeta).join("") : `<p class="small muted">Sin hitos todavía. Pídele al agente que arme el plan hasta la reunión.</p>`}
      ${cumplidos.length ? `<details class="acrm-hitos-cumplidos"><summary>Hitos cumplidos (${cumplidos.length})</summary>${cumplidos
        .slice(-10)
        .reverse()
        .map((a) => `<p class="small">✓ ${escapeHtml(acrmFechaHora(a.completado_en || a.vence_en))} · ${escapeHtml(ACRM_CANAL_HITO[a.canal] || "—")} · ${escapeHtml(a.accion)}</p>`)
        .join("")}</details>` : ""}
    </div>`;
  }

  // ── La cotización del lead ──────────────────────────────────────────────
  // Lo que antes era la pantalla de Cotizaciones, en la ficha de cada lead: todos sus campos se
  // editan aquí y cada cambio se guarda solo, como una fila de lr_acrm_cotizaciones.
  function acrmLeadCotizacionHtml(quote) {
    const items = quoteBreakdown(quote);
    const conDesglose = quoteHasBreakdown(quote);
    const campo = (clave, rotulo, valor, extra = "") =>
      `<label class="quote-new-field"><span>${rotulo}</span><input data-cot="${clave}" value="${escapeHtml(valor ?? "")}" ${extra}></label>`;
    const select = (clave, rotulo, opciones, actual) =>
      `<label class="quote-new-field"><span>${rotulo}</span><select data-cot="${clave}">${opciones
        .map(([valor, texto]) => `<option value="${escapeHtml(valor)}" ${valor === actual ? "selected" : ""}>${escapeHtml(texto)}</option>`)
        .join("")}</select></label>`;
    const desglose = conDesglose
      ? `<div class="acrm-ficha-desglose"><p class="label">Desglose</p>${items
          .map(
            (item, i) => `<div class="quote-breakdown-row"><input class="prospect-input" value="${escapeHtml(item.concepto)}" data-desglose-concepto="${i}" aria-label="Concepto"><input class="quote-number-input" type="number" min="0" step="0.01" value="${item.monto}" data-desglose-monto="${i}" aria-label="Monto"><button class="prospect-contact-remove" type="button" data-desglose-borrar="${i}" aria-label="Quitar partida">×</button></div>`
          )
          .join("")}<div class="quote-breakdown-row"><input class="prospect-input" placeholder="Nueva partida" data-desglose-nuevo-concepto aria-label="Concepto nuevo"><input class="quote-number-input" type="number" min="0" step="0.01" placeholder="0.00" data-desglose-nuevo-monto aria-label="Monto nuevo">${acrmIco("mas", "Agregar partida", "data-desglose-agregar")}</div><p class="small muted">Con desglose, el monto cotizado es la suma de sus partidas.</p></div>`
      : "";
    return `<div class="acrm-ficha-bloque">
      <p class="label">Cotización · <span class="${quoteMargin(quote) < 0 ? "quote-margin-negative" : ""}">margen ${fmtMoneyCents(quoteMargin(quote))}</span></p>
      <div class="acrm-cot-campos">
        ${select("estado", "Estado", QUOTE_ESTADOS.map((e) => [e, e]), quoteEstado(quote))}
        ${select("servicioEstandar", "Servicio", [...QUOTE_SERVICES, QUOTE_SERVICE_OTHER].map((e) => [e, e]), quoteServiceName(quote))}
        ${campo("montoCotizado", "Monto con IGV", quote.montoCotizado, `type="number" min="0" step="0.01" ${conDesglose && items.length ? 'readonly title="Según desglose"' : ""}`)}
        ${campo("gastos", "Gastos", quoteGastos(quote), 'type="number" min="0" step="0.01"')}
        ${campo("fechaEnvio", "Enviada el", String(quote.fechaEnvio || "").slice(0, 10), `type="date" ${quote.fechaEnvio ? "" : 'class="pendiente" title="Sin fecha no hay cadencia de seguimiento"'}`)}
        ${select("origen", "Origen", [["", "—"], ...QUOTE_ORIGENES.map((o) => [o, o])], quoteOrigen(quote))}
        ${campo("contacto", "Contacto", quote.contacto, 'maxlength="300"')}
        ${campo("telefono", "Teléfono", quote.telefono, 'maxlength="60" inputmode="tel"')}
        ${campo("emailContacto", "Correo", quote.emailContacto, 'type="email" maxlength="200"')}
      </div>
      ${desglose}
      ${acrmLeadSeguimientoHtml(quote)}
    </div>`;
  }

  // ── Archivo, toques y próximo seguimiento de la cotización ─────────────
  // Todo lo que pide el seguimiento, en el mismo bloque de la ficha: el PDF (subir, ver, bajar,
  // reemplazar), los ocho toques con su nota y la fecha del próximo. El estado ya tiene su selector
  // arriba («Aprobado» es el «Ganado» del embudo; «En revisión», la negociación).
  function acrmLeadSeguimientoHtml(quote) {
    const horario = quoteContactSchedule(quote);
    const hechos = quoteContactsDone(quote);
    const cerrada = quoteCerrada(quote);
    const hoy = localDayKey();
    const contactos = [...(quote.contactos || [])].sort((a, b) => a[2] - b[2]);
    const notaDe = (n) => contactos.find((c) => Number(c[2]) === n)?.[3] || "";
    const puntos = QUOTE_CONTACT_OFFSETS.map((_, i) => {
      const estado = i < hechos ? "done" : i === hechos && !cerrada && horario[i] ? (horario[i] < hoy ? "late" : "next") : "";
      const rotulo = `Contacto ${i + 1}${horario[i] ? `: ${fmtDate(horario[i])}` : ""}${i < hechos ? " · hecho" : ""}${notaDe(i + 1) ? ` · ${notaDe(i + 1)}` : ""}`;
      return `<button class="quote-contact-dot ${estado}" type="button" data-ficha-toque="${i}" title="${escapeHtml(rotulo)}" aria-label="${escapeHtml(rotulo)}" ${cerrada ? "disabled" : ""}></button>`;
    }).join("");
    const conNota = contactos.filter((c) => c[3]);
    const siguiente = horario[hechos] || "";
    const puedeAvanzar = !cerrada && horario.length > 0 && hechos < QUOTE_CONTACT_OFFSETS.length;
    const nombre = window.LRACRMCotizaciones?.nombreArchivo(quote) || "";
    const archivo = quote.archivoUrl
      ? `<span class="small">📎 ${escapeHtml(nombre)}</span>
         <button class="btn" type="button" data-ficha-archivo-ver>Ver</button>
         <button class="btn" type="button" data-ficha-archivo-bajar>Descargar</button>
         <button class="btn" type="button" data-ficha-archivo-subir>Reemplazar</button>`
      : `<span class="small muted">Esta cotización no tiene archivo.</span><button class="btn" type="button" data-ficha-archivo-subir>+ Adjuntar</button>`;
    return `<div class="acrm-ficha-seguimiento">
      <div><p class="label">Archivo</p>
        <div class="acrm-ficha-archivo">${archivo}<input type="file" data-ficha-archivo accept="application/pdf,image/png,image/jpeg,image/webp" hidden></div></div>
      <div><p class="label">Seguimiento · ${hechos}/${QUOTE_CONTACT_OFFSETS.length} contactos</p>
        <div class="quote-contact-dots">${puntos}</div>
        ${conNota.length ? conNota.map((c) => `<p class="small">Contacto ${c[2]}${c[1] ? ` · ${escapeHtml(fmtDate(c[1]))}` : ""}: ${escapeHtml(c[3])}</p>`).join("") : `<p class="small muted">Toca un círculo para marcar el contacto como hecho.</p>`}</div>
      <label class="quote-new-field"><span>Próximo seguimiento${quote.proximoSeguimiento ? " · fijado a mano" : ""}</span>
        <input type="date" data-ficha-proximo value="${escapeHtml(puedeAvanzar ? siguiente : "")}" min="${escapeHtml(String(quote.fechaEnvio || "").slice(0, 10))}" ${puedeAvanzar ? "" : "disabled"}></label>
      ${quote.proximoSeguimiento ? `<div><button class="btn" type="button" data-ficha-proximo-restablecer>Volver a la fecha de la cadencia</button></div>` : ""}
      <form class="acrm-ficha-toque" id="acrmFichaToqueForm">
        <input name="nota" maxlength="300" placeholder="Nota del seguimiento, ej.: Enviado por WhatsApp, revisa el jueves" aria-label="Nota del seguimiento" autocomplete="off">
        <div class="acrm-ficha-toque-botones">
          <button class="btn primary" type="submit" ${puedeAvanzar ? "" : "disabled"}>${puedeAvanzar ? `Marcar contacto ${hechos + 1} hecho` : "Seguimiento cerrado"}</button>
          <button class="btn" type="button" data-ficha-nota-sola ${hechos > 0 ? "" : "disabled"}>${hechos > 0 ? `Guardar nota en el contacto ${hechos}` : "Guardar nota"}</button>
        </div>
      </form>
    </div>`;
  }

  // Cotizar sin salir de la ficha: la cotización queda unida a este lead y lo pasa a «cotizado».
  function acrmLeadNuevaCotizacionHtml(lead, telefono) {
    const campo = (nombre, rotulo, valor, extra = "") =>
      `<label class="quote-new-field"><span>${rotulo}</span><input name="${nombre}" value="${escapeHtml(valor ?? "")}" ${extra}></label>`;
    return `<form class="acrm-lead-form" id="acrmLeadCotizacionForm">
      <p class="label">Nueva cotización</p>
      ${campo("cliente", "Cliente", lead.nombre, 'required maxlength="300"')}
      ${campo("contacto", "Contacto", "", 'maxlength="300"')}
      ${campo("telefono", "Teléfono", telefono, 'maxlength="60" inputmode="tel"')}
      ${campo("emailContacto", "Correo", "", 'type="email" maxlength="200"')}
      <label class="quote-new-field"><span>Servicio</span><select name="servicioEstandar">${[...QUOTE_SERVICES, QUOTE_SERVICE_OTHER].map((n) => `<option>${escapeHtml(n)}</option>`).join("")}</select></label>
      ${campo("montoCotizado", "Monto con IGV", "", 'type="number" min="0" step="0.01" required')}
      ${campo("fechaEnvio", "Enviada el", localDayKey(), 'type="date" required')}
      <label class="quote-new-field"><span>Origen</span><select name="origen"><option value="">—</option>${QUOTE_ORIGENES.map((o) => `<option>${o}</option>`).join("")}</select></label>
      <p class="small muted">Su primer contacto de seguimiento entra a la cola para el día siguiente al envío.</p>
      <div class="quote-new-actions">${acrmIco("check", "Guardar cotización", "", "primario", "submit")}${acrmIco("cerrar", "Cancelar", "data-lead-form-cerrar")}</div>
    </form>`;
  }

  // ── El agente de la ficha ───────────────────────────────────────────────
  // Uno por lead, aparte del agente general del ACRM (el del icono de la izquierda, que mira la
  // cola entera). Este lee la ficha y su hilo y propone cómo dejarla al día; cada propuesta se
  // aplica solo cuando la persona la aprueba, por las mismas operaciones que los botones de la
  // ficha. El modelo vive en la función acrm-ficha; el protocolo, en acrm-ficha.js. La
  // conversación de cada lead se guarda mientras la pestaña esté abierta.
  //
  // Aplicar estados solo: con el interruptor de la ficha encendido, los cambios de etapa y de
  // estado de la cotización que proponga el agente se aplican sin preguntar —son los dos datos
  // que solo ordenan el embudo y que la tabla deja cambiar con un selector—, y lo demás (hitos,
  // mensajes y datos de la cotización) sigue esperando Aplicar / Descartar. Viene apagado y lo
  // que se elija se recuerda en este navegador.
  const ACRM_FICHA_AUTO_CLAVE = "lr-acrm-ficha-estados-auto";

  const ACRM_FICHA_AUTO_CAMPOS = new Set(["etapa", "estado_cotizacion"]);

  const acrmFichaAutomatica = (p) => p?.nombre === "proponer_cambio" && ACRM_FICHA_AUTO_CAMPOS.has(p?.datos?.campo);

  const acrmFichas = new Map();

  const acrmFicha = (captura) => {
    if (!acrmFichas.has(captura)) acrmFichas.set(captura, { mensajes: [], vista: [], propuestas: [], ocupado: false });
    return acrmFichas.get(captura);
  };

  const acrmNegritas = (texto) => escapeHtml(texto).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  // Lo que hace falta para decidir si una propuesta se puede aplicar en esta ficha.
  const acrmFichaContexto = (lead, quote) => ({
    lead,
    cotizacion: quote,
    hitos: acrmLeads.detalle?.captura === lead?.captura ? acrmLeads.detalle.acciones : [],
    yo: acrmLeads.yo
  });

  function acrmFichaPropuestaHtml(propuesta, lead, quote) {
    const api = window.LRACRMFicha;
    const invalida = propuesta.estado === "pendiente" ? api.validar(propuesta, acrmFichaContexto(lead, quote)) : "";
    const clase = invalida ? "invalida" : propuesta.estado;
    const estado = { aplicada: "Aplicada", descartada: "Descartada", vencida: "Quedó sin decidir", error: `No se pudo aplicar: ${propuesta.detalle}`, aplicando: "Aplicando…" }[propuesta.estado] || "";
    return `<div class="acrm-ficha-propuesta ${clase}">
      <strong>${escapeHtml(api.resumen(propuesta))}</strong>
      ${propuesta.datos.mensaje ? `<p class="acrm-hito-mensaje">${escapeHtml(String(propuesta.datos.mensaje))}</p>` : ""}
      ${propuesta.datos.motivo ? `<span class="small">${escapeHtml(String(propuesta.datos.motivo))}</span>` : ""}
      ${invalida ? `<span class="small">No se puede aplicar: ${escapeHtml(invalida)}</span>` : estado ? `<span class="small">${escapeHtml(estado)}</span>` : ""}
      ${propuesta.estado === "pendiente" ? `<div class="acrm-ficha-botones">${invalida ? "" : acrmIco("check", "Aplicar", `data-ficha-aplicar="${escapeHtml(propuesta.id)}"`, "primario")}${acrmIco("cerrar", "Descartar", `data-ficha-descartar="${escapeHtml(propuesta.id)}"`)}</div>` : ""}
    </div>`;
  }

  function acrmFichaAgenteHtml(lead, quote) {
    const chat = acrmFicha(lead.captura);
    const porId = new Map(chat.propuestas.map((p) => [p.id, p]));
    const aplicables = chat.propuestas.filter((p) => p.estado === "pendiente" && !window.LRACRMFicha.validar(p, acrmFichaContexto(lead, quote)));
    const vista = chat.vista
      .map((item) =>
        item.rol === "yo"
          ? `<div class="acrm-ficha-yo">${escapeHtml(item.texto)}</div>`
          : item.rol === "aviso"
            ? `<div class="acrm-ficha-aviso ${item.error ? "err" : ""}">${escapeHtml(item.texto)}</div>`
            : `${item.texto ? `<div class="acrm-ficha-agente">${acrmNegritas(item.texto)}</div>` : ""}${(item.propuestas || []).map((id) => (porId.get(id) ? acrmFichaPropuestaHtml(porId.get(id), lead, quote) : "")).join("")}`
      )
      .join("");
    return `
      <div class="acrm-lead-agente">
        <p class="label">Agente de la ficha</p>
        <p class="small muted">Lee este lead y su hilo y propone cómo dejar la ficha al día. ${panelAcrm.fichaAuto
          ? "Los cambios de etapa y de estado de la cotización se aplican solos; lo demás espera tu aprobación."
          : "Nada se aplica sin tu aprobación."}</p>
        <label class="acrm-ficha-auto" title="Etapa del lead y estado de la cotización: los dos datos que solo ordenan el embudo"><input type="checkbox" data-ficha-auto ${panelAcrm.fichaAuto ? "checked" : ""}><span>Aplicar solo los cambios de estado que proponga</span></label>
        <div class="acrm-ficha-chat" id="acrmFichaChat">${vista}${chat.ocupado ? `<div class="acrm-ficha-aviso">Revisando la ficha…</div>` : ""}</div>
        <div class="acrm-ficha-botones">
          ${chat.vista.length ? "" : acrmIco("chispa", "Armar los hitos hasta la reunión", `data-ficha-revisar ${chat.ocupado ? "disabled" : ""}`, "primario")}
          ${aplicables.length > 1 ? acrmIco("checks", `Aplicar las ${aplicables.length}`, "data-ficha-todas", "primario") : ""}
        </div>
        <form class="acrm-lead-instruccion" id="acrmFichaForm"><input name="texto" maxlength="600" placeholder="Escribe una instrucción al Agente…" aria-label="Instrucción al agente de la ficha" ${chat.ocupado ? "disabled" : ""}>${acrmIco("enviar", "Enviar al agente", chat.ocupado ? "disabled" : "", "", "submit")}</form>
      </div>`;
  }

  async function acrmFichaEnviar(captura, texto) {
    const lead = acrmLeads.lista.find((item) => item.captura === captura);
    const client = getSuiteAccessSession() ? ensureSharedPendingClient() : null;
    const chat = acrmFicha(captura);
    if (!lead || !client || chat.ocupado || !window.LRACRMFicha) return;
    const api = window.LRACRMFicha;
    const mensajes = api.siguiente(chat.mensajes, chat.propuestas, texto);
    chat.vista.push({ rol: "yo", texto });
    chat.ocupado = true;
    acrmLeadsPintar();
    let automaticas = [];
    try {
      const ficha = api.ficha({
        lead,
        cotizacion: acrmLeadCotizacion(lead),
        hilo: acrmLeads.abierto === captura ? acrmLeads.hilo || [] : [],
        hitos: acrmLeads.detalle?.captura === captura ? acrmLeads.detalle.acciones : [],
        quien: currentSuiteUserName()
      });
      const hoy = new Date().toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "full", timeStyle: "short" });
      // Por la misma puerta que los demás agentes (agentePeticion: fetch con sesión, apikey y
      // content-type). functions.invoke añadía x-client-info, que el CORS de la función no
      // admitía: el navegador cortaba la consulta previa y la petición no salía.
      const datos = await agentePeticion({ mensajes, ficha, usuario: currentSuiteUserName(), hoy }, "acrm-ficha");
      if (datos?.error) throw new Error(datos.error);
      const { texto: respuesta, propuestas, buscadas } = api.leer(datos?.contenido);
      // Lo que se le devuelve al modelo en el turno siguiente es su respuesta tal cual.
      chat.mensajes = [...mensajes, { role: "assistant", content: datos.contenido }];
      chat.propuestas.forEach((p) => { if (p.estado === "pendiente") p.estado = "vencida"; });
      chat.propuestas.push(...propuestas);
      chat.vista.push({ rol: "agente", texto: respuesta || (propuestas.length ? "" : "Sin cambios que proponer."), propuestas: propuestas.map((p) => p.id) });
      if (buscadas) chat.vista.push({ rol: "aviso", texto: `Buscó en la web ${buscadas === 1 ? "una vez" : `${buscadas} veces`}.` });
      if (panelAcrm.fichaAuto) automaticas = propuestas.filter(acrmFichaAutomatica);
    } catch (error) {
      chat.vista.push({ rol: "aviso", error: true, texto: `El agente no pudo responder: ${error.message || error}` });
    } finally {
      chat.ocupado = false;
      if (leadsVisibles()) acrmLeadsPintar();
    }
    // Con el interruptor encendido, los cambios de estado no esperan el botón. Se aplican de a
    // uno por la misma función que el botón —valida, escribe y relee—, y lo que no se pueda
    // aplicar queda marcado en su tarjeta como cualquier otro error.
    if (!automaticas.length) return;
    for (const p of automaticas) await acrmFichaAplicar(captura, p.id);
    const hechas = automaticas.filter((p) => p.estado === "aplicada").length;
    chat.vista.push({
      rol: "aviso",
      error: !hechas,
      texto: hechas
        ? `Se ${hechas === 1 ? "aplicó" : "aplicaron"} ${hechas} ${hechas === 1 ? "cambio" : "cambios"} de estado sin preguntar (interruptor encendido).`
        : "Los cambios de estado no se pudieron aplicar solos: mira el detalle en su tarjeta."
    });
    if (leadsVisibles()) acrmLeadsPintar();
  }

  // Aplica una propuesta aprobada. Cada una pasa por la misma operación que el botón equivalente
  // de la ficha; los datos de la cotización se guardan con su cotización, de a una.
  async function acrmFichaAplicar(captura, id) {
    const chat = acrmFicha(captura);
    const propuesta = chat.propuestas.find((p) => p.id === id);
    const lead = acrmLeads.lista.find((item) => item.captura === captura);
    const client = ensureSharedPendingClient();
    if (!propuesta || propuesta.estado !== "pendiente" || !lead || !client) return false;
    const quote = acrmLeadCotizacion(lead);
    const impedimento = window.LRACRMFicha.validar(propuesta, acrmFichaContexto(lead, quote));
    if (impedimento) {
      propuesta.estado = "error";
      propuesta.detalle = impedimento;
      acrmLeadsPintar();
      return false;
    }
    propuesta.estado = "aplicando";
    acrmLeadsPintar();
    const d = propuesta.datos;
    try {
      if (propuesta.nombre === "registrar_contacto") {
        await window.LRACRMLeads.registrarContacto(client, lead, d.texto);
      } else if (propuesta.nombre === "proponer_hito") {
        await window.LRACRMLeads.crearHito(client, lead, {
          accion: d.accion,
          venceEn: new Date(`${String(d.fecha).slice(0, 16)}:00-05:00`).toISOString(),
          mensaje: d.mensaje || "",
          canal: d.canal
        });
      } else if (propuesta.nombre === "completar_hito") {
        const hito = acrmLeads.detalle?.acciones.find((x) => x.id === d.id);
        if (!hito) throw new Error("ese hito ya no está en la ficha");
        const cambios = {};
        if (d.canal !== undefined) cambios.canal = d.canal;
        if (d.fecha !== undefined) cambios.venceEn = new Date(`${String(d.fecha).slice(0, 16)}:00-05:00`).toISOString();
        if (d.mensaje !== undefined) cambios.mensaje = d.mensaje;
        await window.LRACRMLeads.editarHito(client, hito, cambios);
      } else {
        const valor = String(d.valor).trim();
        const cambio = {
          estado_cotizacion: { estado: valor },
          contacto: { contacto: valor },
          telefono: { telefono: valor },
          email: { emailContacto: valor },
          servicio: { servicioEstandar: valor },
          monto: { montoCotizado: Math.max(0, Number(valor.replace(",", ".")) || 0) },
          fecha_envio: { fechaEnvio: valor }
        }[d.campo];
        if (d.campo === "etapa" && !(quote && (valor === "ganado" || valor === "perdido"))) {
          await window.LRACRMLeads.cambiarEtapa(client, lead, valor);
        } else {
          // Con cotización, ganar o perder es aprobarla o perderla: así su seguimiento se detiene.
          const datos = cambio || { estado: valor === "ganado" ? "Aprobado" : "Perdido" };
          await window.LRACRMCotizaciones.guardar(client, { ...quote, ...datos });
        }
      }
      propuesta.estado = "aplicada";
    } catch (error) {
      propuesta.estado = "error";
      propuesta.detalle = String(error.message || error);
    }
    // Lo aplicado cambia la versión del lead, su etapa o su cotización: se relee antes de seguir.
    await refrescarCotizaciones();
    await acrmLeadsCargar({ conResumen: true });
    if (acrmLeads.abierto === captura) await acrmLeadAbrir(captura, { conservarFormulario: true });
    return propuesta.estado === "aplicada";
  }

  async function acrmFichaAplicarTodas(captura) {
    const chat = acrmFicha(captura);
    for (const propuesta of chat.propuestas.filter((p) => p.estado === "pendiente")) {
      const lead = acrmLeads.lista.find((item) => item.captura === captura);
      if (window.LRACRMFicha.validar(propuesta, acrmFichaContexto(lead, acrmLeadCotizacion(lead)))) continue;
      await acrmFichaAplicar(captura, propuesta.id);
    }
  }

  // desdeCero vuelve a la primera página (un filtro, el buscador o un cambio recién guardado);
  // sin él se lee la página que esté puesta en acrmLeads.pagina (Anterior / Siguiente).
  async function acrmLeadsCargar({ desdeCero = true, conResumen = false } = {}) {
    const client = getSuiteAccessSession() ? ensureSharedPendingClient() : null;
    if (!client || !window.LRACRMLeads) return;
    const generacion = ++acrmLeads.generacion;
    acrmLeads.cargando = true;
    acrmLeads.error = "";
    if (desdeCero) acrmLeads.pagina = 0;
    acrmLeadsPintar();
    // Los números de los filtros solo dependen del Origen y del buscador: con la misma pareja se
    // reusan los que ya están, y se vuelven a contar cuando algo se guardó (conResumen).
    const claveConteos = `${acrmLeads.canal}\n${acrmLeads.busqueda.trim()}`;
    const conteosPuestos = acrmLeads.conteos && !conResumen && acrmLeads.conteosClave === claveConteos;
    try {
      // El equipo se lee una vez: con él se pone nombre a quién importó cada perfil y a quién
      // reservó cada contacto, en vez de enseñar un uuid.
      const [pagina, resumen, sesion, equipo, conteos] = await Promise.all([
        window.LRACRMLeads.pagina(client, { filtro: acrmLeads.filtro, canal: acrmLeads.canal, busqueda: acrmLeads.busqueda, pagina: acrmLeads.pagina, porPagina: acrmLeads.porPagina }),
        conResumen || !acrmLeads.resumen ? window.LRACRMLeads.resumen(client) : Promise.resolve(acrmLeads.resumen),
        acrmLeads.yo ? Promise.resolve(null) : client.auth.getUser(),
        acrmLeads.equipo.length ? Promise.resolve(acrmLeads.equipo) : window.LRACRMLeads.equipo(client).catch(() => []),
        // Si no se pueden contar, los botones se quedan sin número: es un extra de la barra de
        // filtros, no la tabla, así que no se lleva por delante la lista de leads.
        conteosPuestos || !window.LRACRMLeads.conteos
          ? Promise.resolve(acrmLeads.conteos)
          : window.LRACRMLeads.conteos(client, { canal: acrmLeads.canal, busqueda: acrmLeads.busqueda }).catch(() => null)
      ]);
      if (generacion !== acrmLeads.generacion) return;
      acrmLeads.lista = pagina.leads;
      // La ficha abierta no se cierra sola porque su lead se cayera del filtro: abrir uno «Sin
      // tocar» lo pasa a «Contactado» y con ese filtro puesto ya no vendría en la página. Se
      // trae suelto y se pone arriba, como cuando se abre desde la cola o el agente.
      if (acrmLeads.abierto && !pagina.leads.some((l) => l.captura === acrmLeads.abierto)) {
        const abierto = await window.LRACRMLeads.uno(client, acrmLeads.abierto).catch(() => null);
        if (generacion !== acrmLeads.generacion) return;
        if (abierto) acrmLeads.lista = [abierto, ...pagina.leads];
      }
      acrmLeads.total = pagina.total;
      acrmLeads.hayMas = pagina.hayMas;
      acrmLeads.resumen = resumen;
      acrmLeads.conteos = conteos;
      acrmLeads.conteosClave = conteos ? claveConteos : "";
      acrmLeads.equipo = equipo || [];
      if (sesion?.data?.user?.id) acrmLeads.yo = sesion.data.user.id;
    } catch (error) {
      if (generacion !== acrmLeads.generacion) return;
      acrmLeads.error = `No se pudieron leer los leads: ${error.message || error}`;
    } finally {
      if (generacion === acrmLeads.generacion) {
        acrmLeads.cargando = false;
        acrmLeadsPintar();
      }
    }
    // El bot va aparte: la tabla no espera por él, y sin su migración la columna queda en «—».
    if (generacion !== acrmLeads.generacion || !window.LRACRMLeads.botTablero) return;
    try {
      // Cada lead con teléfono se pregunta por su número; la respuesta vuelve a su fila.
      const porClave = new Map();
      acrmLeads.lista.forEach((lead) => {
        const clave = window.LRACRMLeads.claveWhatsapp(lead.captura, acrmLeadCotizacion(lead)?.telefono || (lead.telefono ? `+${lead.telefono}` : ""));
        if (clave) porClave.set(clave, lead.captura);
      });
      const tablero = await window.LRACRMLeads.botTablero(client, [...porClave.keys()]);
      if (generacion !== acrmLeads.generacion) return;
      if (tablero) tablero.estados = Object.fromEntries(Object.entries(tablero.estados || {}).map(([clave, fase]) => [porClave.get(clave) || clave, fase]));
      acrmLeads.botTablero = tablero;
      acrmLeadsPintar();
    } catch (error) {
      console.warn("ACRM: no se pudo leer el estado del bot", error);
    }
  }

  // Abrir la ficha es hacerse cargo del lead, y deja las tres columnas al día sin bajar a la
  // tabla a tocar sus selectores:
  //   · «Contactado por»: si estaba vacía, queda a nombre de la sesión que abrió la ficha. Solo
  //     se rellena lo vacío, a nadie se le quita su lead.
  //   · «Estado»: un lead que nadie había tocado pasa a «Contactado», por la misma operación que
  //     su selector. Ya tocado, no se mueve: el embudo nunca retrocede ni se salta pasos.
  //   · «Contactabilidad»: sin cotización son los pasos del embudo, así que enciende su primer
  //     punto con el estado.
  // Pasar a «Contactado» es ir hacia delante y no tiene vuelta atrás (ni la base ni el selector
  // dejan volver a «Sin tocar»), así que abrir una ficha solo para mirarla también lo mueve y
  // baja la cifra de «Sin tocar» de arriba. Si otra persona se quedó el lead entremedio, la base
  // rechaza la escritura y lo que se pintó se deshace.
  async function acrmLeadTomar(lead) {
    if (!lead || !acrmLeads.yo || !window.LRACRMLeads) return;
    // Leer la conversación del bot no es la primera respuesta humana.
    if (lead.canal === "meta_whatsapp" && !lead.contactadoPor && lead.atendidoPorBot !== false) return;
    // Lo que se acaba de devolver a «Sin tocar» no se vuelve a marcar mientras su ficha siga
    // abierta: si no, deshacerlo y releer la ficha lo dejaría «Contactado» otra vez.
    if (lead.captura === acrmLeads.devuelto) return;
    const client = ensureSharedPendingClient();
    const mio = !lead.contactadoPor && acrmLeads.equipo.some((m) => m.usuario_id === acrmLeads.yo);
    const sinTocar = lead.etapa === "nuevo";
    if (!mio && !sinTocar) return;
    if (mio) {
      lead.contactadoPor = acrmLeads.yo;
      acrmLeadsPintar();
      try {
        await window.LRACRMLeads.guardarContactadoPor(client, { ...lead, contactadoPor: "" }, acrmLeads.yo);
      } catch (error) {
        lead.contactadoPor = "";
        acrmLeadAviso(`No se pudo ponerte como contacto de este lead: ${error.message || error}`, true);
        if (leadsVisibles()) acrmLeadsPintar();
      }
    }
    if (!sinTocar) return;
    lead.etapa = "contactado";
    acrmLeadsPintar();
    try {
      await window.LRACRMLeads.cambiarEtapa(client, { ...lead, etapa: "nuevo" }, "contactado");
    } catch (error) {
      lead.etapa = "nuevo";
      acrmLeadAviso(`No se pudo pasar el lead a «Contactado»: ${error.message || error}`, true);
      if (leadsVisibles()) acrmLeadsPintar();
      return;
    }
    // El cambio de etapa sube la versión del lead y mueve las cifras de arriba: se relee la
    // página que se está viendo, sin volver a la primera.
    await acrmLeadsCargar({ desdeCero: false, conResumen: true });
  }

  // sinHilo: no vuelvas a pedir los mensajes. Lo piden los cambios que no escriben ninguno.
  async function acrmLeadAbrir(captura, { conservarFormulario = false, sinHilo = false } = {}) {
    // Releer el mismo lead (después de aplicar algo) no vacía el hilo ni cierra lo que estaba abierto.
    const mismo = acrmLeads.abierto === captura;
    acrmLeads.abierto = captura;
    if (!mismo) acrmLeads.hilo = null;
    if (!(mismo && conservarFormulario)) acrmLeads.formulario = "";
    if (!mismo) acrmLeads.reprogramar = "";
    if (!mismo) acrmLeads.devuelto = "";
    acrmLeadsPintar();
    const client = ensureSharedPendingClient();
    const lead = acrmLeads.lista.find((item) => item.captura === captura);
    // Sin esperar a la ficha: abrirla ya deja el lead a nombre de quien la abrió si no tenía a nadie.
    void acrmLeadTomar(lead);
    const telefonoLead = lead ? acrmLeadCotizacion(lead)?.telefono || (lead.telefono ? `+${lead.telefono}` : "") : "";
    const claveWa = window.LRACRMLeads.claveWhatsapp?.(captura, telefonoLead) || "";
    // Los mensajes son lo más caro de la ficha: el hilo trae 20 y la conversación de WhatsApp
    // hasta 60. Hasta aquí se volvían a pedir después de CADA cambio, y la mayoría no escribe
    // ningún mensaje: cambiar la etapa, corregir un correo, agregar un hito, devolver el lead a
    // «Sin tocar» o tomarle la conversación al bot. En esos casos los mensajes que ya están en
    // pantalla son exactamente los mismos que volverían, así que se quedan.
    //
    // Solo cuando se reabre el MISMO lead y el hilo ya está cargado. Abrir otro lead, o uno sin
    // hilo todavía, pide los mensajes igual que siempre, y quien escribe uno —registrar un
    // contacto, enviar por WhatsApp, cumplir un hito con mensaje— no pasa por aquí.
    const releerMensajes = !(sinHilo && mismo && Array.isArray(acrmLeads.hilo));
    const [hilo, detalle, bot, chat] = await Promise.allSettled([
      releerMensajes ? window.LRACRMLeads.hilo(client, captura) : Promise.resolve(acrmLeads.hilo),
      lead ? window.LRACRMLeads.detalle(client, lead) : Promise.reject(new Error("el lead ya no está en la lista")),
      claveWa && window.LRACRMLeads.botEstado ? window.LRACRMLeads.botEstado(client, claveWa) : Promise.resolve(null),
      releerMensajes && claveWa && window.LRACRMLeads.chatWhatsapp
        ? window.LRACRMLeads.chatWhatsapp(client, window.LRACRMLeads.waDe(telefonoLead) || window.LRACRMLeads.telefonoDe(captura))
        : Promise.resolve(acrmLeads.chat?.captura === captura ? acrmLeads.chat.mensajes : null)
    ]);
    acrmLeads.chat = { captura, mensajes: chat.status === "fulfilled" ? chat.value : null };
    if (acrmLeads.abierto !== captura) return;
    // El estado del bot es un extra: si no se puede leer, la ficha sigue sin ese bloque.
    acrmLeads.bot = bot.status === "fulfilled" && bot.value ? { captura, estado: bot.value } : null;
    acrmLeads.hilo = hilo.status === "fulfilled" ? hilo.value : [];
    if (detalle.status === "fulfilled") acrmLeads.detalle = { captura, ...detalle.value };
    const fallo = [hilo, detalle].find((r) => r.status === "rejected");
    if (fallo) acrmLeadAviso(`No se pudo leer todo el lead: ${fallo.reason?.message || fallo.reason}`, true);
    acrmLeadsPintar();
  }

  // tocaElHilo: si este cambio escribe un mensaje en el hilo o en el chat de WhatsApp. Por
  // omisión sí, que es lo seguro: un cambio nuevo que se añada sin pensar en esto relee los
  // mensajes y se ve bien, aunque cueste una lectura de más. Marcarlo en false es la decisión
  // explícita de que ese cambio no escribe ninguno.
  async function acrmLeadOperar(trabajo, mensaje, { tocaElHilo = true } = {}) {
    try {
      await trabajo(ensureSharedPendingClient());
      acrmLeadAviso(mensaje);
    } catch (error) {
      acrmLeadAviso(error.message || String(error), true);
    }
    // La lista sí se relee: el cambio mueve la etapa o el responsable, y eso se ve en la tabla.
    // Las cifras de arriba son conteos sin filas, así que pedirlas de nuevo no trae datos.
    await acrmLeadsCargar({ conResumen: true });
    if (acrmLeads.abierto) await acrmLeadAbrir(acrmLeads.abierto, { sinHilo: !tocaElHilo });
  }

  // Las metas del mes por canal y el reparto de primeros contactos de LinkedIn: lo único de la
  // cola por persona que es de todo el equipo y no de un lead. Pasan por la misma puerta que el
  // agente general (LRACRM.agentRun), con el mismo control de «ocupado».
  function acrmMetasPintar() {
    const cuerpo = document.getElementById("acrmMetasCuerpo");
    const foto = window.LRACRM?.snapshot?.();
    if (!cuerpo) return;
    if (!foto?.cargado) {
      cuerpo.innerHTML = `<p class="small muted">Cargando el ritmo del mes…</p>`;
      window.setTimeout(acrmMetasPintar, 800);
      return;
    }
    const nombres = { linkedin: "LinkedIn", meta_whatsapp: "Meta Ads / WhatsApp" };
    cuerpo.innerHTML = `<div class="acrm-metas-lista">${foto.pacing
      .map(
        (p) => `<form class="acrm-meta-form" data-meta="${escapeHtml(p.canal)}"><span><strong>${escapeHtml(nombres[p.canal] || p.canal)}</strong> · ${fmtNumber(p.capturados)} capturados${p.meta ? ` de ${fmtNumber(p.meta)}` : ""}${p.por_dia ? ` · faltan ${fmtNumber(p.faltan)} (${p.por_dia} por día)` : ""}</span><input type="number" min="0" max="100000" step="1" value="${p.meta}" aria-label="Meta ${escapeHtml(nombres[p.canal] || p.canal)}"><button class="btn" type="submit">Guardar meta</button></form>`
      )
      .join("")}</div>
      <p class="small muted">Repartir primeros contactos: completa hasta 5 acciones por persona con perfiles de LinkedIn sin contactar, respetando reservas y asignaciones.</p>
      <button class="btn" type="button" id="acrmRepartir">Repartir primeros contactos</button>`;
    cuerpo.querySelectorAll("[data-meta]").forEach((form) =>
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const r = await window.LRACRM.agentRun("meta", { mes: `${foto.mes}-01`, canal: form.dataset.meta, objetivo: Number(form.querySelector("input").value) || 0 }, "Meta guardada para el equipo.");
        acrmLeadAviso(r.ok ? r.nota : r.motivo, !r.ok);
        acrmMetasPintar();
      })
    );
    cuerpo.querySelector("#acrmRepartir")?.addEventListener("click", async () => {
      const r = await window.LRACRM.agentRun("preparar", {}, "Primeros contactos repartidos.");
      acrmLeadAviso(r.ok ? r.nota : r.motivo, !r.ok);
      if (r.ok) acrmLeadsCargar({ conResumen: true });
    });
  }

  // ── Aviso del sistema cuando un lead escribe ─────────────────────────────
  // Un lead que escribe mientras nadie mira la pestaña se queda esperando: la bandeja no se
  // refresca sola y el punto azul no se ve desde otra ventana. Esto saca el aviso del sistema
  // operativo, que sí se ve con LR Suite detrás. Hace falta tener la Suite abierta en alguna
  // pestaña: con el navegador cerrado no hay aviso que valga, eso es trabajo del correo.
  //
  // La consulta es la más barata que puede ser —los mensajes de cliente POSTERIORES a la marca
  // de tiempo, que casi siempre son cero y no devuelven ni una fila— porque el plan de Supabase
  // cobra el tráfico de salida. El nombre viene en la misma consulta, por la relación con
  // conversaciones, para no gastar una segunda ida.
  const ACRM_AVISOS_CLAVE = "lr-suite-acrm-avisos";

  const ACRM_AVISOS_MARCA = "lr-suite-acrm-avisos-marca";

  const ACRM_AVISOS_MS = 60000;

  function acrmAvisosEncendidos() {
    try {
      return window.localStorage.getItem(ACRM_AVISOS_CLAVE) === "si";
    } catch {
      return false;
    }
  }

  function acrmAvisosGuardar(encendidos) {
    try {
      window.localStorage.setItem(ACRM_AVISOS_CLAVE, encendidos ? "si" : "no");
    } catch {
      // Sin espacio: queda apagado hasta la próxima vez que se encienda a mano.
    }
  }

  function acrmAvisosMarca() {
    try {
      return window.localStorage.getItem(ACRM_AVISOS_MARCA) || "";
    } catch {
      return "";
    }
  }

  function acrmAvisosMarcar(cuando) {
    try {
      window.localStorage.setItem(ACRM_AVISOS_MARCA, cuando);
    } catch {
      // Sin marca se avisa solo de lo que llegue de aquí en adelante, que es lo prudente.
    }
  }

  async function acrmAvisosRevisar() {
    if (panelAcrm.avisosMirando) return;
    if (!acrmAvisosEncendidos()) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    if (!getSuiteAccessSession()) return;
    const client = ensureSharedPendingClient();
    if (!client) return;
    panelAcrm.avisosMirando = true;
    try {
      const desde = acrmAvisosMarca();
      // Primera vuelta: se anota el momento y no se avisa de lo que ya estaba.
      if (!desde) {
        acrmAvisosMarcar(new Date().toISOString());
        return;
      }
      const { data, error } = await client
        .from("lr_suite_agenda_mensajes")
        .select("wa_id, texto, creado_at, conversacion:lr_suite_agenda_conversaciones(nombre)")
        .eq("rol", "cliente")
        .gt("creado_at", desde)
        .order("creado_at", { ascending: true })
        .limit(10);
      if (error) throw error;
      if (!data?.length) return;
      acrmAvisosMarcar(data[data.length - 1].creado_at);
      // Varios mensajes seguidos del mismo contacto son un solo aviso: el último.
      const ultimos = new Map(data.map((mensaje) => [mensaje.wa_id, mensaje]));
      ultimos.forEach((mensaje, wa) => acrmAvisosMostrar(wa, mensaje));
    } catch (error) {
      console.warn("No se pudo revisar si llegaron mensajes nuevos.", error);
    } finally {
      panelAcrm.avisosMirando = false;
    }
  }

  function acrmAvisosMostrar(wa, mensaje) {
    // Con la conversación abierta delante no hace falta ningún aviso: se trae el mensaje y ya
    // aparece en el hilo, que es lo que la persona está mirando.
    if (document.visibilityState === "visible" && acrmWa.abierto && acrmWa.wa === wa) {
      void acrmWaAbrirChat(wa);
      return;
    }
    const nombre =
      mensaje.conversacion?.nombre ||
      acrmWa.chats.find((chat) => chat.wa_id === wa)?.nombre ||
      `+${wa}`;
    try {
      const aviso = new Notification(`${nombre} escribió por WhatsApp`, {
        body: (mensaje.texto || "").slice(0, 180) || "Mensaje nuevo en la bandeja.",
        // Un tag por conversación: si escribe tres veces, el aviso se reemplaza en vez de
        // apilar tres ventanas del sistema.
        tag: `acrm-wa-${wa}`,
        // El mismo dibujo cuadrado y con fondo blanco que usa el service worker: el original
        // es alto y transparente, y el aviso del sistema lo dejaba sucio.
        icon: "assets/avisos/lead.png"
      });
      aviso.onclick = () => {
        aviso.close();
        acrmAvisosIr(wa);
      };
    } catch (error) {
      console.warn("El navegador no dejó mostrar el aviso.", error);
    }
  }

  function acrmPushClaveABytes(base64) {
    const base = base64.replace(/-/g, "+").replace(/_/g, "/");
    const binario = window.atob(base + "=".repeat((4 - (base.length % 4)) % 4));
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return bytes;
  }

  function acrmPushB64(buffer) {
    if (!buffer) return "";
    const bytes = new Uint8Array(buffer);
    let binario = "";
    for (const byte of bytes) binario += String.fromCharCode(byte);
    return window.btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function acrmPushPosible() {
    return "serviceWorker" in navigator && "PushManager" in window;
  }

  function acrmPushSuscribir() {
    if (!panelAcrm.pushEnCurso) {
      panelAcrm.pushEnCurso = acrmPushSuscribirAhora().finally(() => { panelAcrm.pushEnCurso = null; });
    }
    return panelAcrm.pushEnCurso;
  }

  async function acrmPushSuscribirAhora() {
    if (!acrmPushPosible()) return false;
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    const registro = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
    const { clave } = await funcionLlamar("push-avisos", { accion: "clave" });
    if (!clave) return false;

    let suscripcion = await registro.pushManager.getSubscription();
    // Si el sitio cambió de claves, la suscripción vieja ya no vale: el servidor de push la
    // rechazaría y el aviso se perdería en silencio.
    if (suscripcion && acrmPushB64(suscripcion.options?.applicationServerKey) !== clave) {
      await suscripcion.unsubscribe().catch(() => {});
      suscripcion = null;
    }
    if (!suscripcion) {
      suscripcion = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: acrmPushClaveABytes(clave)
      });
    }

    const datos = suscripcion.toJSON();
    const client = ensureSharedPendingClient();
    if (!client) return false;
    const { data: sesion } = await client.auth.getUser();
    if (!sesion?.user?.id) return false;
    const { error } = await client.from("lr_suite_push_suscripciones").upsert({
      endpoint: datos.endpoint,
      p256dh: datos.keys?.p256dh,
      secreto_auth: datos.keys?.auth,
      usuario: sesion.user.id,
      navegador: String(navigator.userAgent || "").slice(0, 300)
    }, { onConflict: "endpoint" });
    if (error) throw error;
    acrmPushEscuchar();
    return true;
  }

  async function acrmPushQuitar() {
    if (!acrmPushPosible()) return;
    const registro = await navigator.serviceWorker.getRegistration("./").catch(() => null);
    const suscripcion = registro ? await registro.pushManager.getSubscription() : null;
    if (!suscripcion) return;
    const endpoint = suscripcion.endpoint;
    await suscripcion.unsubscribe().catch(() => {});
    const client = ensureSharedPendingClient();
    if (client) await client.from("lr_suite_push_suscripciones").delete().eq("endpoint", endpoint);
  }

  // El service worker no puede tocar la Suite: cuando alguien pulsa el aviso, avisa a la
  // página y es ella la que abre la conversación.
  function acrmPushEscuchar() {
    if (panelAcrm.pushEscuchando || !("serviceWorker" in navigator)) return;
    panelAcrm.pushEscuchando = true;
    navigator.serviceWorker.addEventListener("message", (evento) => {
      if (evento.data?.lr !== "aviso") return;
      acrmAvisosIr(evento.data.wa || "");
    });
  }

  function acrmAvisosInstalar() {
    if (!acrmAvisosEncendidos()) return;
    void acrmAvisosRevisar();
    // Al abrir la Suite se renueva la suscripción: los servidores de push rotan la dirección
    // de cada navegador cada cierto tiempo, y una dirección vieja deja de recibir sin avisar.
    acrmPushEscuchar();
    void acrmPushSuscribir().catch((error) => {
      console.warn("No se pudo renovar el aviso con la Suite cerrada.", error);
    });
    if (panelAcrm.avisosTimer) return;
    panelAcrm.avisosTimer = window.setInterval(() => { void acrmAvisosRevisar(); }, ACRM_AVISOS_MS);
    // Al volver a la pestaña se revisa en el acto, sin esperar al siguiente minuto.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void acrmAvisosRevisar();
    });
  }

  async function acrmAvisosCambiar(encender) {
    if (!encender) {
      acrmAvisosGuardar(false);
      void acrmPushQuitar().catch(() => {});
      acrmWaPintar();
      return;
    }
    if (!("Notification" in window)) {
      acrmWa.error = "Este navegador no sabe mostrar avisos del sistema.";
      acrmAvisosGuardar(false);
      acrmWaPintar();
      return;
    }
    let permiso = Notification.permission;
    if (permiso === "default") permiso = await Notification.requestPermission();
    if (permiso !== "granted") {
      acrmWa.error =
        "El navegador tiene bloqueados los avisos de este sitio. Se permiten desde el candado de la barra de direcciones.";
      acrmAvisosGuardar(false);
      acrmWaPintar();
      return;
    }
    acrmAvisosGuardar(true);
    // Desde ahora: encender esto no es pedir el repaso de lo que ya pasó.
    acrmAvisosMarcar(new Date().toISOString());
    acrmAvisosInstalar();
    acrmWaPintar();
    // Y que además suene con la Suite cerrada. Si esto falla —un navegador sin push, una red
    // que no deja— los avisos siguen funcionando con la Suite abierta, así que no se apaga
    // nada: solo se dice hasta dónde llega.
    try {
      await acrmPushSuscribir();
    } catch (error) {
      acrmWa.error =
        "Los avisos quedaron encendidos, pero solo suenan con LR Suite abierta: " +
        (error?.message || error);
      acrmWaPintar();
    }
  }

  // ── Agente del ACRM ──────────────────────────────────────────────────────────────────
  // El módulo vive en su propio archivo (src/modules/prospeccion/acrm-panel.js) y guarda su
  // estado adentro. Todo lo que sigue pasa por la puerta que ese archivo expone: una foto para
  // leer y las mismas operaciones que usan sus botones.
  const ACRM_AGENTE_MAX_ACCIONES = 40;

  const ACRM_AGENTE_CANALES = { linkedin: "LinkedIn", meta_whatsapp: "Meta Ads / WhatsApp" };

  const ACRM_AGENTE_ETAPAS = {
    nuevo: "sin tocar",
    contactado: "contactado",
    respondio: "respondió",
    no_interesado: "no interesado",
    cotizado: "cotizado",
    ganado: "ganado",
    perdido: "perdido"
  };

  function acrmAgenteFoto() {
    try {
      return window.LRACRM?.snapshot?.() || null;
    } catch (error) {
      console.error("No se pudo leer el panel del ACRM:", error);
      return null;
    }
  }

  function acrmAgenteFecha(valor) {
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return "sin fecha";
    return fecha.toLocaleString("es-PE", {
      timeZone: "America/Lima",
      dateStyle: "short",
      timeStyle: "short"
    });
  }

  // El modelo escribe la hora de Lima tal como la ve en pantalla; acá se convierte igual que el
  // formulario del módulo, con el desfase fijo del Perú.
  function acrmAgenteInstante(texto) {
    const crudo = String(texto || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(crudo)) return "";
    const fecha = new Date(`${crudo}:00-05:00`);
    return Number.isNaN(fecha.getTime()) ? "" : fecha.toISOString();
  }

  // Los colaboradores del ACRM son su propia lista, no la de usuarios de la Suite: se comparan
  // sin tildes ni mayúsculas, y si no coincide ninguno la acción queda con quien conversa.
  function acrmAgenteColaborador(foto, nombre) {
    const limpiar = (valor) =>
      String(valor || "")
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
    const buscado = limpiar(nombre);
    if (!buscado) return "";
    const encontrado = (foto?.colaboradores || []).find(
      (persona) => limpiar(persona.nombre) === buscado
    );
    return encontrado?.id || "";
  }

  function acrmAgenteAccion(foto, id) {
    const buscado = String(id || "").trim();
    if (!buscado) return null;
    return (foto?.acciones || []).find((accion) => accion.id === buscado) || null;
  }

  // Lo que el agente ve: el ritmo de captura del mes y la cola tal como está ordenada en
  // pantalla, con los ids que piden las herramientas. Las consultas entran porque son el dato
  // que decide, y el prompt ya advierte que son texto de afuera, no instrucciones.
  function acrmAgenteInforme() {
    const foto = acrmAgenteFoto();
    if (!foto?.abierto) return "(El panel del CRM no está abierto.)";
    if (!foto.cargado) return "(El panel del CRM todavía está cargando la cola: no hay nada que leer aún.)";

    const lineas = [
      `Quien te escribe: ${agenteLimpio(currentSuiteUserName(), 80)}`,
      `Mes abierto: ${foto.mes}`,
      ""
    ];

    // El marcador primero: es la lectura con la que tiene que abrir.
    const canales = foto.marcador?.canales || [];
    const personas = foto.marcador?.personas || [];
    if (canales.length) {
      lineas.push("Marcador del mes, por canal:");
      canales.forEach((canal) => {
        const paso = (antes, ahora) => (antes > 0 ? ` (${Math.round((ahora * 100) / antes)}% del paso anterior)` : "");
        lineas.push(
          `- ${ACRM_AGENTE_CANALES[canal.canal] || canal.canal}: ${canal.contactados} contactados` +
            ` · ${canal.respondieron} respondieron${paso(canal.contactados, canal.respondieron)}` +
            ` · ${canal.cotizados} cotizados${paso(canal.respondieron, canal.cotizados)}` +
            ` · ${canal.ganados} ganados${paso(canal.cotizados, canal.ganados)}` +
            (canal.perdidos ? ` · ${canal.perdidos} perdidos` : "") +
            (Number(canal.monto_ganado) ? ` · S/ ${Number(canal.monto_ganado)} vendidos` : "") +
            ` · ${canal.sin_tocar} siguen sin tocar`
        );
      });
      lineas.push("");
    }
    if (personas.length) {
      lineas.push("Quién va ganando este mes:");
      personas.forEach((persona) => {
        lineas.push(
          `- ${agenteLimpio(persona.nombre, 60)}: ${persona.mensajes} mensajes a ${persona.prospectos} prospectos` +
            ` · ${persona.cotizados} cotizados · ${persona.ganados} ganados` +
            ` · racha de ${persona.racha} ${persona.racha === 1 ? "día" : "días"}` +
            (persona.racha ? "" : " (sin racha viva)")
        );
      });
      lineas.push("");
    }

    // El puente con el módulo de Cotizaciones: mismo teléfono, misma persona.
    const enlaces = acrmAgenteEnlaces();
    const sueltos = enlaces.filter((enlace) => !enlace.yaEsta);
    if (enlaces.length) {
      lineas.push(
        sueltos.length
          ? `Cotizaciones que son de un lead de WhatsApp y el embudo todavía no refleja (${sueltos.length}):`
          : "Cotizaciones emparejadas con un lead, todas ya reflejadas en el embudo."
      );
      sueltos.forEach((enlace) => {
        lineas.push(
          `- cotización ${agenteLimpio(enlace.id, 60)}` +
            ` · ${agenteLimpio(enlace.cliente || "sin cliente", 50)}` +
            (enlace.servicio ? ` · ${agenteLimpio(enlace.servicio, 40)}` : "") +
            ` · S/ ${enlace.monto}` +
            (enlace.facturado ? ` · facturado S/ ${enlace.facturado}` : "") +
            ` · ${enlace.estado}` +
            (enlace.enviada ? ` · enviada ${enlace.enviada}` : "") +
            `\n  es el lead ${agenteLimpio(enlace.lead.nombre || "sin nombre", 50)} (captura ${enlace.lead.captura})` +
            `, hoy en «${ACRM_AGENTE_ETAPAS[enlace.lead.etapa] || enlace.lead.etapa}»` +
            ` → debería estar en «${ACRM_AGENTE_ETAPAS[enlace.sugerida]}»`
        );
      });
      lineas.push("");
    }

    // Los leads de WhatsApp que ya se movieron del arranque, aunque no tengan acción pendiente:
    // sin esto, un prospecto cotizado desaparece de la vista del agente.
    const vivos = (foto.leads || []).filter((lead) => lead.etapa !== "nuevo");
    if (vivos.length) {
      lineas.push(`Leads de WhatsApp en marcha (${vivos.length}):`);
      vivos.slice(0, 20).forEach((lead) => {
        lineas.push(
          `- ${agenteLimpio(lead.nombre || "Lead", 50)} (captura ${lead.captura})` +
            ` · ${ACRM_AGENTE_ETAPAS[lead.etapa] || lead.etapa}` +
            (lead.cotizacion ? ` · cotización ${agenteLimpio(lead.cotizacion, 40)}` : "") +
            (lead.monto ? ` · S/ ${Number(lead.monto)}` : "")
        );
      });
      lineas.push("");
    }

    lineas.push("Ritmo de captura del mes:");
    if (!foto.pacing.length) {
      lineas.push("- (sin datos de captura para este mes)");
    } else {
      foto.pacing.forEach((canal) => {
        const nombre = ACRM_AGENTE_CANALES[canal.canal] || canal.canal;
        const partes = [`${canal.capturados} capturados`];
        if (canal.meta) {
          partes.push(`meta ${canal.meta}`);
          if (canal.capturados >= canal.meta) partes.push("meta cumplida");
          else {
            partes.push(`faltan ${canal.faltan}`);
            partes.push(canal.por_dia === null ? "periodo cerrado" : `${canal.por_dia} por día`);
            if (canal.capturados < canal.esperados) partes.push("por debajo del ritmo");
          }
        } else {
          partes.push("sin meta definida");
        }
        if (canal.canal === "meta_whatsapp" && canal.capturados) {
          partes.push(`${canal.desde_anuncio} con atribución de anuncio`);
        }
        lineas.push(`- ${nombre}: ${partes.join(" · ")}`);
      });
    }

    const acciones = foto.acciones || [];
    const vencidas = acciones.filter((accion) => accion.vencida).length;
    const sinPrioridad = acciones.filter((accion) => accion.prioridad === null).length;
    lineas.push(
      "",
      `Acciones pendientes: ${acciones.length}, de las cuales ${vencidas} ya vencieron.` +
        (sinPrioridad
          ? ` ${sinPrioridad} siguen sin priorizar con IA (van ordenadas por fecha).`
          : "")
    );

    const porPersona = new Map();
    acciones.slice(0, ACRM_AGENTE_MAX_ACCIONES).forEach((accion) => {
      const persona =
        (foto.colaboradores || []).find((uno) => uno.id === accion.responsable)?.nombre ||
        "Sin responsable";
      if (!porPersona.has(persona)) porPersona.set(persona, []);
      porPersona.get(persona).push(accion);
    });

    if (acciones.length > ACRM_AGENTE_MAX_ACCIONES) {
      lineas.push(
        `(Se listan las ${ACRM_AGENTE_MAX_ACCIONES} primeras de la cola, que es como están ordenadas en pantalla.)`
      );
    }

    porPersona.forEach((suyas, persona) => {
      lineas.push("", `${agenteLimpio(persona, 60)} (${suyas.length}):`);
      suyas.forEach((accion) => {
        lineas.push(
          `- [${accion.id}] captura ${accion.captura}` +
            ` · ${agenteLimpio(accion.nombre || "Prospecto", 60)}` +
            ` · ${ACRM_AGENTE_CANALES[accion.canal] || accion.canal || "sin canal"}` +
            ` · embudo: ${ACRM_AGENTE_ETAPAS[accion.etapa] || accion.etapa}` +
            (accion.cotizacion ? ` (cotización ${agenteLimpio(accion.cotizacion, 40)})` : "") +
            (accion.monto ? ` (S/ ${Number(accion.monto)})` : "") +
            ` · ${accion.tipo === "primer_contacto" ? "primer contacto" : "seguimiento"}` +
            ` · vence ${acrmAgenteFecha(accion.vence_en)}${accion.vencida ? " (VENCIDA)" : ""}` +
            (accion.prioridad === null
              ? " · sin priorizar"
              : ` · prioridad ${accion.prioridad}: ${agenteLimpio(accion.motivo, 200)}`) +
            `\n  qué hay que hacer: ${agenteLimpio(accion.accion, 240)}` +
            (accion.consulta ? `\n  consulta del prospecto: «${agenteLimpio(accion.consulta, 600)}»` : "")
        );
      });
    });

    if (!acciones.length) lineas.push("", "La cola está vacía: no hay ninguna acción pendiente.");

    return lineas.join("\n");
  }

  function acrmAgenteEtiqueta(uso) {
    const entrada = uso?.input || {};
    const foto = acrmAgenteFoto();
    const dueño = (id) => {
      const accion = acrmAgenteAccion(foto, id);
      return accion ? agenteLimpio(accion.nombre || "el prospecto", 50) : "una acción";
    };
    const prospecto = (captura) => {
      const ficha =
        (foto?.acciones || []).find((una) => una.captura === captura) ||
        (foto?.leads || []).find((lead) => lead.captura === captura);
      return ficha ? agenteLimpio(ficha.nombre || "el prospecto", 50) : "un prospecto";
    };
    if (uso.name === "ver_contacto") return `Abrir la ficha de ${dueño(entrada.accion_id)}`;
    if (uso.name === "ver_hilo") return `Leer la conversación con ${prospecto(entrada.captura)}`;
    if (uso.name === "registrar_mensaje") {
      const quien = prospecto(entrada.captura);
      return entrada.direccion === "recibido"
        ? `Anotar la respuesta de ${quien}: «${agenteLimpio(entrada.texto, 70)}»`
        : `Anotar el mensaje enviado a ${quien}: «${agenteLimpio(entrada.texto, 70)}»`;
    }
    if (uso.name === "mover_etapa") {
      const quien = prospecto(entrada.captura);
      const etapa = ACRM_AGENTE_ETAPAS[entrada.etapa] || entrada.etapa;
      return `Marcar a ${quien} como ${etapa}` +
        (Number(entrada.monto) ? ` por S/ ${Number(entrada.monto)}` : "") +
        (entrada.cotizacion ? ` (cotización ${agenteLimpio(entrada.cotizacion, 40)})` : "");
    }
    if (uso.name === "priorizar_cola") return "Volver a ordenar toda la cola con la IA";
    if (uso.name === "crear_seguimiento") {
      return `Agendar «${agenteLimpio(entrada.accion, 70)}»` +
        (entrada.fecha_hora ? ` para el ${agenteLimpio(entrada.fecha_hora, 20).replace("T", " a las ")}` : "") +
        (entrada.responsable ? ` · ${agenteLimpio(entrada.responsable, 40)}` : "");
    }
    if (uso.name === "completar_accion") return `Marcar como hecha la acción de ${dueño(entrada.accion_id)}`;
    if (uso.name === "editar_accion") {
      const cambios = [];
      if (entrada.accion) cambios.push(`texto «${agenteLimpio(entrada.accion, 60)}»`);
      if (entrada.fecha_hora) cambios.push(`fecha ${agenteLimpio(entrada.fecha_hora, 20).replace("T", " a las ")}`);
      return `Cambiar la acción de ${dueño(entrada.accion_id)}: ${cambios.join(" y ") || "sin cambios"}`;
    }
    if (uso.name === "cambiar_meta") {
      const canal = ACRM_AGENTE_CANALES[entrada.canal] || entrada.canal;
      return Number(entrada.objetivo)
        ? `Poner la meta de ${canal} en ${Number(entrada.objetivo)} este mes`
        : `Quitar la meta de ${canal}`;
    }
    if (uso.name === "entregar_tarea") {
      return `Abrir ${agenteDominio(entrada.url) || "el canal"} con el mensaje redactado`;
    }
    return `Acción desconocida (${agenteLimpio(uso.name, 40)})`;
  }

  async function acrmAgenteEjecutar(nombre, entrada = {}) {
    const panel = window.LRACRM;
    if (!panel?.snapshot) return { ok: false, motivo: "El módulo CRM no está cargado." };
    const foto = acrmAgenteFoto();
    if (!foto?.abierto) return { ok: false, motivo: "El panel del CRM ya no está abierto." };
    if (!foto.cargado) return { ok: false, motivo: "El panel todavía está cargando la cola." };
    const texto = (clave) => String(entrada?.[clave] ?? "").trim();

    if (nombre === "ver_contacto") return await panel.agentFocus(texto("accion_id"));

    if (nombre === "priorizar_cola") return await panel.agentPrioritize();

    // La captura siempre se comprueba contra lo que la persona tiene delante: el agente no
    // registra nada de alguien a quien no está viendo. Son dos listas: la cola de acciones y
    // los leads de WhatsApp, que siguen existiendo aunque ya no tengan nada pendiente —si no,
    // un prospecto cotizado quedaría fuera del alcance justo cuando más importa.
    const enLaCola = (clave) =>
      (foto.acciones || []).find((accion) => accion.captura === clave) ||
      (foto.leads || []).find((lead) => lead.captura === clave) ||
      null;

    if (nombre === "ver_hilo") {
      const captura = texto("captura");
      if (!enLaCola(captura)) return { ok: false, motivo: "Ese prospecto no está en la cola que tienes delante." };
      const hilo = await panel.agentHilo(captura);
      if (!hilo.ok) return hilo;
      return {
        ok: true,
        mensajes: hilo.mensajes,
        nota: hilo.mensajes.length
          ? `${hilo.mensajes.length} ${hilo.mensajes.length === 1 ? "mensaje" : "mensajes"} en el hilo.`
          : "Todavía no hay ningún mensaje registrado con este prospecto."
      };
    }

    if (nombre === "registrar_mensaje") {
      const captura = texto("captura");
      const encontrada = enLaCola(captura);
      if (!encontrada) return { ok: false, motivo: "Ese prospecto no está en la cola que tienes delante." };
      const direccion = texto("direccion");
      if (direccion !== "enviado" && direccion !== "recibido") {
        return { ok: false, motivo: "La dirección es enviado o recibido." };
      }
      const cuerpo = agenteLimpio(texto("texto"), 4000);
      if (!cuerpo) return { ok: false, motivo: "Falta el texto del mensaje." };
      const cuando = texto("cuando") ? acrmAgenteInstante(texto("cuando")) : "";
      if (texto("cuando") && !cuando) {
        return { ok: false, motivo: "La fecha va en hora de Lima, con formato AAAA-MM-DDTHH:MM." };
      }
      const quien = agenteLimpio(encontrada.nombre || "el prospecto", 50);
      return await panel.agentRun(
        "mensaje",
        { captura, direccion, texto: cuerpo, origen: "agente", ...(cuando ? { enviado_en: cuando } : {}) },
        direccion === "recibido"
          ? `Anotada la respuesta de ${quien}.`
          : `Anotado el mensaje enviado a ${quien}.`
      );
    }

    if (nombre === "mover_etapa") {
      const captura = texto("captura");
      const encontrada = enLaCola(captura);
      if (!encontrada) return { ok: false, motivo: "Ese prospecto no está en la cola que tienes delante." };
      const etapa = texto("etapa");
      // Contactado y respondio los mueven los mensajes: dejarlos a mano desincroniza el hilo.
      // Esta lista tiene que ser la misma del enum de mover_etapa en acrm-agente: lo que acepte
      // la función y rechace la pantalla es una propuesta que el agente hace y nunca se aplica.
      if (!["no_interesado", "cotizado", "ganado", "perdido"].includes(etapa)) {
        return { ok: false, motivo: "A mano solo se marca no interesado, cotizado, ganado o perdido: el resto lo mueven los mensajes." };
      }
      if (encontrada.etapa_version === null || encontrada.etapa_version === undefined) {
        return { ok: false, motivo: "Ese prospecto todavía no está en el embudo; actualiza la lista." };
      }
      const monto = entrada.monto === undefined || entrada.monto === null ? null : Number(entrada.monto);
      if (monto !== null && (!Number.isFinite(monto) || monto < 0)) {
        return { ok: false, motivo: "El monto tiene que ser un número de cero para arriba." };
      }
      const quien = agenteLimpio(encontrada.nombre || "el prospecto", 50);
      return await panel.agentRun(
        "etapa",
        {
          captura,
          etapa,
          version: encontrada.etapa_version,
          ...(texto("cotizacion") ? { cotizacion: agenteLimpio(texto("cotizacion"), 120) } : {}),
          ...(monto !== null ? { monto } : {}),
          ...(texto("nota") ? { nota: agenteLimpio(texto("nota"), 300) } : {})
        },
        `${quien} queda como ${ACRM_AGENTE_ETAPAS[etapa] || etapa}.`
      );
    }

    if (nombre === "crear_seguimiento") {
      const captura = texto("captura");
      // La captura tiene que estar en la cola: así el agente no puede agendarle algo a un
      // prospecto que no está viendo.
      if (!(foto.acciones || []).some((accion) => accion.captura === captura)) {
        return { ok: false, motivo: "Esa captura no está en la cola que tienes delante." };
      }
      const accion = agenteLimpio(texto("accion"), 240);
      if (accion.length < 3) return { ok: false, motivo: "Falta decir qué hay que hacer." };
      const vence = acrmAgenteInstante(texto("fecha_hora"));
      if (!vence) return { ok: false, motivo: "La fecha va en hora de Lima, con formato AAAA-MM-DDTHH:MM." };
      const responsable = acrmAgenteColaborador(foto, texto("responsable")) || foto.yo;
      return await panel.agentRun(
        "crear",
        { captura, accion, vence_en: vence, responsable },
        `Seguimiento agendado: «${accion}» para el ${acrmAgenteFecha(vence)}.`
      );
    }

    if (nombre === "completar_accion") {
      const tarea = panel.agentTask(texto("accion_id"));
      if (!tarea) return { ok: false, motivo: "Esa acción ya no está en la cola." };
      return await panel.agentRun(
        "completar",
        { id: tarea.id, version: tarea.version },
        `Acción completada: «${agenteLimpio(tarea.accion, 80)}».`
      );
    }

    if (nombre === "editar_accion") {
      const tarea = panel.agentTask(texto("accion_id"));
      if (!tarea) return { ok: false, motivo: "Esa acción ya no está en la cola." };
      const nuevaAccion = texto("accion") ? agenteLimpio(texto("accion"), 240) : tarea.accion;
      const nuevaFecha = texto("fecha_hora") ? acrmAgenteInstante(texto("fecha_hora")) : tarea.vence_en;
      if (!nuevaFecha) return { ok: false, motivo: "La fecha va en hora de Lima, con formato AAAA-MM-DDTHH:MM." };
      if (nuevaAccion === tarea.accion && nuevaFecha === tarea.vence_en) {
        return { ok: false, motivo: "No hay nada que cambiar: llegó igual a lo que ya está." };
      }
      return await panel.agentRun(
        "editar",
        {
          id: tarea.id,
          version: tarea.version,
          captura: tarea.captura,
          responsable: tarea.responsable,
          accion: nuevaAccion,
          vence_en: nuevaFecha
        },
        `Acción actualizada: «${nuevaAccion}» para el ${acrmAgenteFecha(nuevaFecha)}.`
      );
    }

    if (nombre === "cambiar_meta") {
      const canal = texto("canal");
      if (!ACRM_AGENTE_CANALES[canal]) return { ok: false, motivo: "El canal es linkedin o meta_whatsapp." };
      const objetivo = Number(entrada.objetivo);
      if (!Number.isInteger(objetivo) || objetivo < 0 || objetivo > 100000) {
        return { ok: false, motivo: "La meta tiene que ser un número entero de cero para arriba." };
      }
      return await panel.agentRun(
        "meta",
        { mes: `${foto.mes}-01`, canal, objetivo },
        `Meta de ${ACRM_AGENTE_CANALES[canal]} para ${foto.mes}: ${objetivo}.`
      );
    }

    if (nombre === "entregar_tarea") return await agenteEntregarTarea(entrada);

    return { ok: false, motivo: "Esa herramienta no existe." };
  }

  async function acrmCotNuevaGuardar(form) {
    if (acrmCotNueva.guardando) return;
    const f = form.elements;
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession()) return acrmCotNuevaMensaje("Sin sesión con Supabase: la cotización no se guardó.", true);
    const monto = Number(f.montoCotizado.value);
    const nuevoNombre = f.nuevoNombre.value.trim();
    const nuevoEmpresa = f.nuevoEmpresa.value.trim();
    const nuevoTelefono = f.nuevoTelefono.value.trim();
    if (!acrmCotNueva.lead && !acrmCotNueva.creando) return acrmCotNuevaMensaje("Elige un lead de la lista o crea uno nuevo.", true);
    if (!acrmCotNueva.lead && !nuevoNombre) return acrmCotNuevaMensaje("El lead nuevo necesita el nombre del contacto.", true);
    if (!acrmCotNueva.lead && !nuevoEmpresa && !nuevoTelefono) return acrmCotNuevaMensaje("El lead nuevo necesita al menos la empresa o el teléfono.", true);
    if (!(monto > 0)) return acrmCotNuevaMensaje("Escribe el importe de la cotización en soles.", true);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fechaEnvio.value)) return acrmCotNuevaMensaje("Falta la fecha de envío.", true);
    const seguimiento = f.fechaSeguimiento.value;
    if (seguimiento && seguimiento < f.fechaEnvio.value) return acrmCotNuevaMensaje("El primer seguimiento no puede ser anterior al envío.", true);
    const boton = form.querySelector("#acrmCotGuardar");
    acrmCotNueva.guardando = true;
    boton.disabled = true;
    const id = window.LRACRMCotizaciones.nuevoId();
    try {
      let lead = acrmCotNueva.lead;
      if (!lead) {
        acrmCotNuevaMensaje("Creando el lead…");
        const alta = await window.LRACRMLeads.crearProspecto(client, { nombre: nuevoNombre, empresa: nuevoEmpresa, telefono: nuevoTelefono, origen: f.nuevoOrigen.value });
        if (!alta.clave) throw new Error("La base no devolvió el lead creado.");
        lead = { captura: alta.clave, nombre: nuevoNombre, empresa: nuevoEmpresa, telefono: nuevoTelefono };
      }
      let archivo = { archivoUrl: null, archivoTipo: null };
      let avisoArchivo = "";
      if (acrmCotNueva.archivo) {
        acrmCotNuevaMensaje("Subiendo el archivo…");
        try {
          archivo = await window.LRACRMCotizaciones.subirArchivo(client, id, acrmCotNueva.archivo);
        } catch (error) {
          // La cotización vale más que el adjunto: se guarda igual y se dice que el archivo falló.
          avisoArchivo = ` El archivo no se subió (${error.message || error}); súbelo después desde la ficha.`;
        }
      }
      const nueva = {
        ...newQuoteDefaults(), ...archivo, id, captura: lead.captura,
        cliente: lead.empresa || lead.nombre || "", contacto: lead.empresa ? lead.nombre || "" : "", telefono: lead.telefono || "",
        servicioEstandar: f.servicioEstandar.value, servicio: f.servicioEstandar.value,
        montoCotizado: Math.round(monto * 100) / 100, fechaEnvio: f.fechaEnvio.value, estado: "Enviado", gastos: 0
      };
      acrmCotNuevaMensaje("Guardando la cotización…");
      const ok = await guardarCotizacion(nueva, `Cotización de ${nueva.cliente || "el lead"} guardada.${avisoArchivo}`);
      if (!ok) throw new Error("No se pudo guardar la cotización. Revisa el aviso e inténtalo de nuevo.");
      let avisoHito = "";
      if (seguimiento) {
        try {
          await window.LRACRMLeads.crearHito(client, lead, { accion: `Seguimiento de la cotización de ${nueva.servicio}`, venceEn: new Date(`${seguimiento}T09:00:00-05:00`).toISOString() });
        } catch (error) {
          avisoHito = ` El primer seguimiento no se agendó: ${error.message || error}`;
        }
      }
      // Arriba de la lista de inmediato, sin esperar a la relectura; la lista la trae de la base.
      if (!panelQuotes.lista.some((q) => q.id === id)) panelQuotes.lista.unshift(nueva);
      acrmCotNueva.reciente = id;
      acrmSeguimiento.filtro = "abiertas";
      acrmSeguimiento.busqueda = "";
      const buscar = document.getElementById("acrmSeguimientoBuscar");
      if (buscar) buscar.value = "";
      const filtro = document.getElementById("acrmSeguimientoFiltro");
      if (filtro) filtro.value = "abiertas";
      acrmCotNuevaCambiar(false, false);
      acrmLeadsPintar();
      avisoCotizaciones(`Cotización guardada y vinculada a ${lead.nombre || lead.empresa || "el lead"}.${avisoArchivo}${avisoHito}`, Boolean(avisoArchivo || avisoHito));
      void acrmLeadsCargar({ conResumen: true });
    } catch (error) {
      acrmCotNuevaMensaje(error.message || String(error), true);
      acrmCotNueva.guardando = false;
      boton.disabled = false;
    }
  }

  function acrmSeguimientoLista() {
    const texto = normalizeText(acrmSeguimiento.busqueda);
    const hoy = localDayKey();
    const siguiente = (q) => quoteCerrada(q) ? "" : quoteContactSchedule(q)[quoteContactsDone(q)] || "";
    return panelQuotes.lista.filter((q) => {
      if (acrmSeguimiento.filtro === "abiertas" && quoteCerrada(q)) return false;
      if (acrmSeguimiento.filtro === "cerradas" && !quoteCerrada(q)) return false;
      if (acrmSeguimiento.filtro === "perdidas" && quoteEstado(q) !== "Perdido") return false;
      if (acrmSeguimiento.filtro === "pendientes" && (!siguiente(q) || siguiente(q) > hoy)) return false;
      return !texto || normalizeText([q.cliente, q.contacto, q.emailContacto, q.servicio, quoteServiceName(q)].join(" ")).includes(texto);
    }).sort((a, b) => (b.id === acrmCotNueva.reciente) - (a.id === acrmCotNueva.reciente) ||
      (acrmSeguimiento.filtro === "perdidas" ? String(b.perdidaEn || "").localeCompare(String(a.perdidaEn || "")) : 0) ||
      (siguiente(a) || "9999").localeCompare(siguiente(b) || "9999") ||
      (b.fechaEnvio || "").localeCompare(a.fechaEnvio || "") || String(a.id).localeCompare(String(b.id)));
  }

  function acrmPerdidasResumen() {
    const perdidas = panelQuotes.lista.filter((q) => quoteEstado(q) === "Perdido");
    const porMotivo = new Map();
    perdidas.forEach((q) => {
      const clave = q.motivoPerdida || "";
      porMotivo.set(clave, (porMotivo.get(clave) || 0) + 1);
    });
    const [top] = [...porMotivo.entries()].filter(([clave]) => clave).sort((a, b) => b[1] - a[1]);
    return {
      cuantas: perdidas.length,
      monto: perdidas.reduce((suma, q) => suma + (Number(q.montoCotizado) || 0), 0),
      top: top ? { texto: window.LRACRMCotizaciones?.textoMotivo(top[0]) || top[0], n: top[1] } : null
    };
  }

  function acrmSeguimientoPintar() {
    const filas = document.getElementById("acrmSeguimientoFilas");
    if (!filas) return;
    const lista = acrmSeguimientoLista();
    const estado = document.getElementById("acrmSeguimientoEstado");
    estado.textContent = acrmSeguimiento.cargando ? "Actualizando cotizaciones…" : acrmSeguimiento.error ||
      `${fmtNumber(lista.length)} cotizaciones · Abre la ficha para editar la cotización o programar un hito.`;
    estado.classList.toggle("err", Boolean(acrmSeguimiento.error));
    document.getElementById("acrmSeguimientoActualizar").disabled = acrmSeguimiento.cargando;
    filas.innerHTML = lista.length ? lista.map((q) => `<tr${q.id === acrmCotNueva.reciente ? ' class="acrm-cot-reciente"' : ""}>
      <td class="quote-service"><div class="quote-client">${escapeHtml(q.cliente || "Sin nombre")}</div><div class="small">${escapeHtml([q.contacto, q.telefono].filter(Boolean).join(" · "))}</div></td>
      <td>${escapeHtml(quoteServiceName(q) === QUOTE_SERVICE_OTHER ? q.servicio || QUOTE_SERVICE_OTHER : quoteServiceName(q))}${acrmCotArchivoFilaHtml(q)}</td>
      <td class="acrm-seguimiento-fecha">${q.fechaEnvio ? fmtDate(q.fechaEnvio) : "Sin fecha de envío"}</td>
      <td class="right"><strong>${fmtMoneyCents(q.montoCotizado)}</strong></td>
      <td><span class="quote-status-select ${quoteEstado(q) === "Aprobado" ? "approved" : quoteEstado(q) === "Perdido" ? "lost" : "review"}">${escapeHtml(quoteEstado(q))}</span>${acrmCotMotivoHtml(q)}</td>
      <td>${quoteContactabilityCell(q)}</td>
      <td><div class="acrm-seguimiento-acciones"><button class="btn" type="button" data-seguimiento-ficha="${escapeHtml(q.captura || "")}" ${q.captura ? "" : "disabled"}>Ver seguimiento</button>${quoteCerrada(q) ? "" : `<button class="acrm-cot-perdida-btn" type="button" data-cot-perdida="${escapeHtml(q.id)}" title="Cerrar esta cotización como perdida y anotar el motivo">Marcar como perdida</button>`}</div></td>
    </tr>`).join("") : `<tr><td colspan="7"><div class="empty">${acrmSeguimiento.cargando ? "Cargando cotizaciones…" : acrmSeguimiento.error ? "Usa Actualizar para volver a intentar." : "No hay cotizaciones para este filtro."}</div></td></tr>`;
    filas.querySelectorAll("[data-seguimiento-ficha]").forEach((boton) => {
      boton.onclick = () => acrmLeadAbrirDesdeFuera(boton.dataset.seguimientoFicha);
    });
    filas.querySelectorAll("[data-cot-perdida]").forEach((boton) => {
      boton.onclick = () => {
        const q = panelQuotes.lista.find((item) => item.id === boton.dataset.cotPerdida);
        if (q) void acrmCotPerdidaPedir(q);
      };
    });
    acrmPerdidasKpiPintar();
    filas.querySelectorAll("[data-cot-ver]").forEach((boton) => {
      boton.onclick = () => {
        const q = panelQuotes.lista.find((item) => item.id === boton.dataset.cotVer);
        if (q) void acrmCotArchivoAbrir(q);
      };
    });
    filas.querySelectorAll("[data-cot-adjuntar]").forEach((boton) => {
      boton.onclick = () => acrmCotArchivoPedir(boton.dataset.cotAdjuntar);
    });
    // Las cotizaciones cerradas conservan su historial sin ofrecer nuevos contactos.
    filas.querySelectorAll("[data-quote-contact-dot]").forEach((boton) => {
      const q = panelQuotes.lista.find((item) => item.id === boton.dataset.quoteContactDot);
      boton.disabled = quoteCerrada(q);
    });
  }

  // Cinco tarjetas blancas iguales, del mismo molde que el resto de la suite: rótulo, cifra y una
  // sola línea de apoyo. El reparto por canal va en esa línea (antes era una lista de tres filas)
  // y el estado del chatbot salió de acá a la cabecera, para que la fila no mezcle colores.
  function acrmLeadsKpisHtml() {
    const r = acrmLeads.resumen;
    const mes = localMonthKey();
    const delMes = panelQuotes.lista.filter((quote) => quoteMonthKey(quote) === mes);
    const monto = delMes.reduce((suma, quote) => suma + (Number(quote.montoCotizado) || 0), 0);
    const cifra = (valor) => (r ? fmtNumber(valor) : "—");
    const canal = (rotulo, valor) => `<span>${rotulo} <b>${cifra(valor)}</b></span>`;
    // La inversión del mes en Ads y plataformas, que es de todo el equipo y no de un lead. Se
    // guarda en Supabase (quote-investments) y la ven las dos cuentas.
    const inv = quoteInvestmentFor(mes);
    const campo = (clave, rotulo) => `<label>${rotulo}<input type="number" min="0" step="0.01" value="${inv[clave]}" data-inversion="${clave}"></label>`;
    return `
      <article class="metric-card"><p class="metric-label">Leads capturados</p><p class="metric-value">${cifra(r?.total)}</p>
        <p class="metric-detail acrm-kpi-canales">${canal("LinkedIn", r?.porCanal.linkedin)}${canal("Meta / WA", r?.porCanal.meta_whatsapp)}${canal("Ads Library", r?.porCanal.ads_library)}${canal("Demo", r?.porCanal.nexus_demo)}${canal("Auditoría", r?.porCanal.nexus_auditoria)}${canal("PowerKpi", r?.porCanal.nexus_powerkpi)}${canal("Directo", r?.porCanal.directo)}</p></article>
      ${metric("Sin tocar / contactados", r ? `${fmtNumber(r.sinTocar)} / ${fmtNumber(r.contactados)}` : "—", "Seguimiento iniciado")}
      ${metric("Cotizaciones enviadas", fmtNumber(delMes.length), monthLabelFor(mes))}
      ${metric("Cotización promedio", fmtMoneyCents(delMes.length ? monto / delMes.length : 0), "Por cotización del mes")}
      <article class="metric-card"><p class="metric-label">Inversión del mes</p><p class="metric-value">${fmtMoneyCents(inv.googleAds + inv.metaAds + inv.plataformas)}</p><details class="acrm-inversion-menu"><summary>Editar inversión</summary><div class="acrm-inversion">${campo("googleAds", "Google")}${campo("metaAds", "Meta")}${campo("plataformas", "Plataformas")}</div></details></article>`;
  }

  function acrmLeadsPintar() {
    if (!leadsVisibles() || !window.LRACRMLeads) return;
    const kpis = document.getElementById("acrmLeadsKpis");
    // Mientras se escribe la inversión del mes, las cifras no se redibujan: perdería lo escrito.
    if (kpis && !kpis.contains(document.activeElement)) kpis.innerHTML = acrmLeadsKpisHtml();
    const botEstado = document.getElementById("acrmBotEstado");
    if (botEstado) botEstado.innerHTML = acrmBotEstadoHtml();
    const filas = document.getElementById("acrmLeadsFilas");
    if (filas) {
      filas.innerHTML = acrmLeads.lista.length
        ? acrmLeads.lista.map(acrmLeadFilaHtml).join("")
        : `<tr><td colspan="10"><div class="empty">${acrmLeads.cargando ? "Cargando leads…" : acrmLeads.error ? escapeHtml(acrmLeads.error) : "Ningún lead coincide con el filtro."}</div></td></tr>`;
    }
    const pie = document.getElementById("acrmLeadsPie");
    if (pie) {
      // Una página de la tabla es una consulta al servidor: lo que se ve es toda la lista.
      const desde = acrmLeads.pagina * acrmLeads.porPagina;
      const rango = acrmLeads.lista.length ? `${fmtNumber(desde + 1)}–${fmtNumber(desde + acrmLeads.lista.length)} de ${fmtNumber(acrmLeads.total)} leads` : "";
      pie.innerHTML = `<span class="small" role="status">${acrmLeads.error ? escapeHtml(acrmLeads.error) : rango}</span>
        <nav aria-label="Páginas de leads">
          <label class="control acrm-leads-tamano">Ver <select id="acrmLeadsPorPagina" aria-label="Leads por página">${ACRM_LEADS_TAMANOS.map(
            (n) => `<option value="${n}" ${n === acrmLeads.porPagina ? "selected" : ""}>${n}</option>`
          ).join("")}</select></label>
          <button class="btn" type="button" id="acrmLeadsAnterior" ${acrmLeads.cargando || acrmLeads.pagina === 0 ? "disabled" : ""}>Anterior</button>
          <button class="btn" type="button" id="acrmLeadsMas" ${acrmLeads.cargando || !acrmLeads.hayMas ? "disabled" : ""}>${acrmLeads.cargando ? "Cargando…" : "Siguiente"}</button>
        </nav>`;
    }
    const contador = document.getElementById("acrmLeadsTotal");
    if (contador) contador.textContent = acrmLeads.total ? `${fmtNumber(acrmLeads.total)} leads` : "";
    // El número de leads de cada filtro, dentro de su botón. Sin conteos (o con una base que
    // todavía no los sabe dar) los botones se quedan tal como estaban.
    document.querySelectorAll("[data-lead-filtro-n]").forEach((marca) => {
      const cuantos = acrmLeads.conteos ? acrmLeads.conteos[marca.dataset.leadFiltroN] : null;
      marca.hidden = typeof cuantos !== "number";
      marca.textContent = typeof cuantos === "number" ? fmtNumber(cuantos) : "";
    });
    // El de «Seguimiento de Cotizaciones» son las cotizaciones vivas, que es justo con lo que abre
    // ese panel. Solo cuando ya están cargadas: la hoja no se baja para enseñar una cifra.
    const seguimientoN = document.getElementById("acrmSeguimientoN");
    if (seguimientoN) {
      const abiertas = cargaDiferida.quotes ? panelQuotes.lista.filter((quote) => !quoteCerrada(quote)).length : null;
      seguimientoN.hidden = abiertas === null;
      seguimientoN.textContent = abiertas === null ? "" : fmtNumber(abiertas);
      seguimientoN.title = abiertas === null ? "" : `${fmtNumber(abiertas)} cotizaciones en seguimiento`;
    }
    const cajon = document.getElementById("acrmLeadsCajon");
    if (cajon) {
      // Lo que se está escribiendo para el agente sobrevive a que llegue su respuesta.
      const campo = cajon.querySelector("#acrmFichaForm input");
      const borrador = campo?.value || "";
      const conFoco = campo && document.activeElement === campo;
      // Igual con el texto enviado por LinkedIn que se está pegando para confirmar el contacto.
      const borradorChat = cajon.querySelector("#acrmChatForm textarea")?.value || "";
      const enviado = cajon.querySelector("[data-reserva-texto]");
      const textoEnviado = enviado && enviado.value !== enviado.defaultValue ? enviado.value : null;
      cajon.innerHTML = acrmLeadCajonHtml();
      const enviadoNuevo = cajon.querySelector("[data-reserva-texto]");
      if (enviadoNuevo && textoEnviado !== null) enviadoNuevo.value = textoEnviado;
      const chatNuevo = cajon.querySelector("#acrmChatForm textarea");
      if (chatNuevo && borradorChat) chatNuevo.value = borradorChat;
      const nuevo = cajon.querySelector("#acrmFichaForm input");
      if (nuevo && borrador) nuevo.value = borrador;
      if (nuevo && conFoco && !nuevo.disabled) nuevo.focus();
      const chat = cajon.querySelector("#acrmFichaChat");
      if (chat) chat.scrollTop = chat.scrollHeight;
    }
    document.querySelectorAll("[data-acrm-cotizaciones-n]").forEach((n) => (n.textContent = cargaDiferida.quotes ? ` · ${panelQuotes.lista.length}` : ""));
    acrmSeguimientoPintar();
    acrmLeadsEnlazar();
    // Lo que se cambia en la ficha abierta desde la bandeja se ve también en su franja.
    acrmWaFichaRepintar();
  }

  // Abrir la ficha de un lead desde fuera de la tabla (la cola del ACRM, el agente): si no está en
  // la página que se ve, se trae suelto y se pone arriba.
  async function acrmLeadAbrirDesdeFuera(captura, formulario = "") {
    if (!captura) return;
    if (state.active !== "prospeccion") {
      state.active = "prospeccion";
      saveActiveModule("prospeccion");
      render();
    }
    if (!acrmLeads.lista.some((item) => item.captura === captura)) {
      try {
        const lead = await window.LRACRMLeads.uno(ensureSharedPendingClient(), captura);
        if (lead) acrmLeads.lista = [lead, ...acrmLeads.lista];
      } catch (error) {
        acrmLeadAviso(`No se pudo abrir el lead: ${error.message || error}`, true);
        return;
      }
    }
    await acrmLeadAbrir(captura);
    if (formulario) {
      acrmLeads.formulario = formulario;
      acrmLeadsPintar();
    }
  }

  function acrmLeadsEnlazar() {
    const raiz = document.querySelector(".acrm-leads");
    if (!raiz) return;
    const leadDe = (captura) => acrmLeads.lista.find((lead) => lead.captura === captura);
    raiz.querySelectorAll("[data-lead]").forEach((fila) => {
      fila.onclick = (event) => {
        if (event.target.closest("select, button, a, input, label")) return;
        acrmLeadAbrir(fila.dataset.lead);
      };
    });
    raiz.querySelectorAll("[data-lead-contactado-por]").forEach((select) => {
      select.onchange = async () => {
        const lead = leadDe(select.dataset.leadContactadoPor);
        if (!lead) return;
        const usuario = select.value;
        select.disabled = true;
        await acrmLeadOperar(client => window.LRACRMLeads.guardarContactadoPor(client, lead, usuario), "Contactado por actualizado.", { tocaElHilo: false });
      };
    });
    raiz.querySelectorAll("[data-lead-etapa]").forEach((select) => {
      select.onchange = () => {
        const lead = leadDe(select.dataset.leadEtapa);
        if (!lead) return;
        const quote = acrmLeadCotizacion(lead);
        const etapa = select.value;
        // «Cotizado» sin cotización no tiene monto ni seguimiento: se abre la cotización.
        if (etapa === "cotizado" && !quote) {
          select.value = lead.etapa;
          void acrmLeadAbrirDesdeFuera(lead.captura, "cotizacion");
          return;
        }
        // Con cotización, ganar o perder es aprobarla o perderla: así el seguimiento se detiene.
        if (quote && (etapa === "ganado" || etapa === "perdido")) {
          quote.estado = etapa === "ganado" ? "Aprobado" : "Perdido";
          void guardarCotizacion(quote, `${quote.cliente || "La cotización"}: ${quote.estado.toLowerCase()}.`).then(() => acrmLeadsCargar({ conResumen: true }));
          return;
        }
        void acrmLeadOperar((client) => window.LRACRMLeads.cambiarEtapa(client, lead, etapa), `${lead.nombre || "Lead"}: ${window.LRACRMLeads.ETAPA_TEXTO[etapa]}.`, { tocaElHilo: false });
      };
    });
    raiz.querySelectorAll("[data-lead-cotizar]").forEach((boton) => {
      boton.onclick = () => {
        const lead = leadDe(boton.dataset.leadCotizar);
        if (lead) void acrmLeadAbrirDesdeFuera(lead.captura, "cotizacion");
      };
    });
    raiz.querySelectorAll("[data-quote-service]").forEach((select) => {
      select.onchange = () => {
        const quote = panelQuotes.lista.find((item) => item.id === select.dataset.quoteService);
        if (!quote) return;
        quote.servicioEstandar = select.value;
        void guardarCotizacion(quote);
      };
    });
    raiz.querySelectorAll("[data-quote-contact-dot]").forEach((boton) => {
      boton.onclick = () => {
        const quote = panelQuotes.lista.find((item) => item.id === boton.dataset.quoteContactDot);
        if (!quote) return;
        const index = Number(boton.dataset.index);
        const hechos = quoteContactsDone(quote) === index + 1 ? index : index + 1;
        quote.contactosRealizados = hechos;
        acrmLeadsPintar();
        void marcarToquesCotizacion(quote, hechos).then(() => acrmLeadsCargar());
      };
    });
    raiz.querySelectorAll("[data-edit-quote-email]").forEach((boton) => {
      boton.onclick = () => editQuoteEmail(boton.dataset.editQuoteEmail);
    });
    // Rubro, empresa, web y teléfono se escriben en el mismo cuadro que el mail de contacto. Lo
    // escrito se pinta antes de que conteste la base: con cuatro mil leads la relectura tarda y
    // si no, el dato parecería no haberse guardado.
    raiz.querySelectorAll("[data-lead-dato]").forEach((boton) => {
      boton.onclick = () => {
        const lead = leadDe(boton.dataset.leadDato);
        const campo = boton.dataset.campo;
        if (!lead || !ACRM_DATOS[campo]) return;
        const escrito = window.prompt(`${ACRM_DATOS[campo]} de ${lead.nombre || "este lead"}`, lead[campo] || "");
        if (escrito === null || escrito.trim() === (lead[campo] || "")) return;
        // El teléfono se guarda como lo guarda la base: solo dígitos, con el 51 delante si es un
        // celular peruano. Si no queda un número usable se avisa aquí y no se escribe nada: con
        // un número a medias la ficha encendería un chat de WhatsApp que no existe.
        if (campo === "telefono") {
          const limpio = window.LRACRMLeads.waDe(escrito);
          if (escrito.trim() && !limpio) {
            acrmLeadAviso("Ese teléfono no se entiende: escribe el número con su código de país, o 9 dígitos si es un celular de Perú.", true);
            return;
          }
          lead.telefono = limpio;
        } else if (campo === "correo") {
          // El correo se avisa acá por lo mismo: la base rechaza lo que no es una dirección, y
          // así el aviso dice qué pasó en vez de enseñar el error de PostgREST. Vacío sí vale:
          // es como se borra uno equivocado.
          const dir = escrito.trim().toLowerCase();
          if (dir && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dir)) {
            acrmLeadAviso("Ese correo no se entiende: escribe una dirección como nombre@empresa.com.", true);
            return;
          }
          lead.correo = dir;
        } else lead[campo] = escrito.trim();
        acrmLeadsPintar();
        void acrmLeadOperar(
          (client) => window.LRACRMLeads.guardarDatos(client, lead, { [campo]: lead[campo] }),
          `${ACRM_DATOS[campo]} de ${lead.nombre || "el lead"}: guardado.`,
          { tocaElHilo: false }
        );
      };
    });
    document.querySelectorAll("#acrmLeadsKpis [data-inversion]").forEach((input) => {
      input.onchange = () => {
        saveQuoteInvestment(localMonthKey(), input.dataset.inversion, input.value);
        input.blur();
        acrmLeadsPintar();
      };
    });
    // Las páginas se piden al servidor: si la lectura falla, se vuelve a la que se estaba viendo.
    const acrmLeadsIrPagina = async (n) => {
      if (acrmLeads.cargando || n < 0 || n === acrmLeads.pagina) return;
      const anterior = acrmLeads.pagina;
      acrmLeads.pagina = n;
      const generacion = acrmLeads.generacion + 1;
      await acrmLeadsCargar({ desdeCero: false });
      if (generacion === acrmLeads.generacion && acrmLeads.error) acrmLeads.pagina = anterior;
    };
    document.getElementById("acrmLeadsAnterior")?.addEventListener("click", () => acrmLeadsIrPagina(acrmLeads.pagina - 1));
    document.getElementById("acrmLeadsMas")?.addEventListener("click", () => {
      if (acrmLeads.hayMas) void acrmLeadsIrPagina(acrmLeads.pagina + 1);
    });
    // Cuántos leads por página. Cambiarlo vuelve a la primera, que es donde se espera empezar.
    document.getElementById("acrmLeadsPorPagina")?.addEventListener("change", (event) => {
      const tamano = Number(event.target.value);
      if (!ACRM_LEADS_TAMANOS.includes(tamano) || tamano === acrmLeads.porPagina) return;
      acrmLeads.porPagina = tamano;
      try {
        window.localStorage.setItem(ACRM_LEADS_TAMANO_CLAVE, String(tamano));
      } catch {}
      acrmLeadsCargar();
    });
    const cajon = document.getElementById("acrmLeadsCajon");
    if (!cajon) return;
    const lead = leadDe(acrmLeads.abierto);
    cajon.querySelector("[data-lead-cerrar]")?.addEventListener("click", () => {
      acrmLeads.abierto = "";
      acrmLeads.devuelto = "";
      acrmLeadsPintar();
    });

    // Borrar el lead. Dos preguntas y no una: la primera es por el lead, y la segunda solo
    // sale cuando es de WhatsApp, porque borrar su ficha no borra lo que el asistente
    // recuerda de esa persona —y en una prueba eso se nota cuando el mismo número vuelve a
    // escribir y el asistente sigue a mitad de la conversación anterior—.
    cajon.querySelector("[data-lead-borrar]")?.addEventListener("click", async (evento) => {
      const clave = evento.currentTarget.dataset.leadBorrar;
      const quien = lead?.nombre || "este lead";
      // Antes eran dos cuadros del navegador, uno detrás de otro: primero «¿Borrar?» y luego
      // «¿también la conversación?», que salía tapando al primero. Para cuando llegaba el
      // segundo ya no se veía a quién se estaba borrando, y «Cancelar» ahí no cancelaba el
      // borrado —solo dejaba la conversación en paz—, que es de las cosas que uno aprende
      // borrando algo que no quería. Ahora es una sola pantalla: la decisión principal arriba
      // y la de la conversación como casilla, sin marcar.
      const esWhatsapp = String(clave || "").startsWith("wa:");
      const respuesta = await preguntar({
        titulo: `¿Borrar ${quien}?`,
        detalle: [
          "Se van su ficha, su hilo de mensajes y sus cotizaciones. No se puede deshacer.",
          esWhatsapp ? "Las citas ya agendadas no se tocan: siguen en Google Calendar." : ""
        ]
          .filter(Boolean)
          .join("\n"),
        extra: esWhatsapp
          ? {
              texto:
                "Borrar también la conversación de WhatsApp. El asistente olvida lo que habló con esta persona y la próxima vez empieza de cero; sin marcar, la conversación se queda en la Agenda y el asistente la seguirá recordando.",
              marcada: false
            }
          : null
      });
      if (!respuesta) return;
      const conConversacion = respuesta.extra;
      const client = ensureSharedPendingClient();
      if (!client) {
        acrmLeadAviso(motivoSinLibreria() || "Sin conexión con Supabase.", true);
        return;
      }
      try {
        const { data, error } = await client.rpc("lr_acrm_lead_borrar", {
          p_clave: clave,
          p_con_conversacion: conConversacion
        });
        if (error) throw error;
        acrmLeads.abierto = "";
        acrmLeads.devuelto = "";
        acrmLeadAviso(
          `Borrado: ${data?.nombre || quien}${data?.conversacion_borrada ? ", con su conversación" : ""}.`
        );
        await acrmLeadsCargar({ conResumen: true });
      } catch (error) {
        acrmLeadAviso(`No se pudo borrar: ${error?.message || error}`, true);
      }
    });
    // Volver a «Sin tocar»: deshace la marca que puso abrir la ficha cuando el mensaje no salió.
    cajon.querySelector("[data-lead-devolver]")?.addEventListener("click", () => {
      if (!lead) return;
      acrmLeads.devuelto = lead.captura;
      void acrmLeadOperar(
        (client) => window.LRACRMLeads.devolverSinTocar(client, lead),
        `${lead.nombre || "El lead"} vuelve a «Sin tocar»: nadie le ha escrito todavía.`,
        { tocaElHilo: false }
      );
    });
    cajon.querySelectorAll("[data-lead-form]").forEach((boton) => {
      boton.addEventListener("click", () => {
        acrmLeads.formulario = acrmLeads.formulario === boton.dataset.leadForm ? "" : boton.dataset.leadForm;
        acrmLeadsPintar();
        cajon.querySelector(".acrm-lead-form textarea, .acrm-lead-form input")?.focus();
      });
    });
    cajon.querySelectorAll("[data-lead-form-cerrar]").forEach((boton) => {
      boton.addEventListener("click", () => {
        acrmLeads.formulario = "";
        acrmLeadsPintar();
      });
    });
    cajon.querySelector("#acrmLeadContactoForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const textoContacto = event.target.elements.texto.value;
      acrmLeads.formulario = "";
      void acrmLeadOperar((client) => window.LRACRMLeads.registrarContacto(client, lead, textoContacto), "Contacto registrado: el lead pasa a «Contactado».");
    });
    // ── Acciones del lead y reserva de LinkedIn ──
    cajon.querySelectorAll("[data-reserva]").forEach((boton) =>
      boton.addEventListener("click", () => {
        const accion = boton.dataset.reserva;
        if (accion === "cancelar" && !window.confirm("Libera el perfil solo si NO enviaste el mensaje. ¿Confirmas que no lo enviaste?")) return;
        const r = acrmLeads.detalle?.reserva;
        // Al confirmar, el texto enviado queda en el hilo como mensaje del equipo: es lo que ve
        // quien siga la conversación y lo que cuenta la racha del marcador.
        const enviado = accion === "confirmar" ? (cajon.querySelector("[data-reserva-texto]")?.value || "").trim() : "";
        const mensajes = { reservar: "Reservado para ti: escríbele por LinkedIn y confirma aquí.", confirmar: enviado ? "Primer contacto registrado y mensaje guardado en el hilo." : "Primer contacto registrado para todo el equipo.", cancelar: "Reserva liberada." };
        void acrmLeadOperar(async (client) => {
          await window.LRACRMLeads.contactar(client, lead, accion, { version: r?.version || 0 });
          if (enviado) await window.LRACRMLeads.registrarContacto(client, lead, enviado);
        }, mensajes[accion], { tocaElHilo: Boolean(enviado) });
      })
    );
    // ── El bot de WhatsApp ──
    cajon.querySelector("[data-bot-tomar]")?.addEventListener("click", (event) => {
      const humano = event.currentTarget.dataset.botTomar === "1";
      void acrmLeadOperar(
        (client) => window.LRACRMLeads.botControl(client, window.LRACRMLeads.claveWhatsapp(lead.captura, acrmLeadCotizacion(lead)?.telefono || (lead.telefono ? `+${lead.telefono}` : "")), humano),
        humano ? "Tomaste la conversación: el bot ya no responde a este lead." : "Conversación devuelta: el bot vuelve a responder.",
        { tocaElHilo: false }
      );
    });
    // ── El chat de WhatsApp: escribir desde la ficha ──
    const chatForm = cajon.querySelector("#acrmChatForm");
    chatForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const texto = chatForm.elements.texto.value.trim();
      if (!texto) return;
      void acrmLeadOperar(async (client) => {
        try {
          await agentePeticion({ accion: "enviar", wa_id: chatForm.dataset.wa, texto }, "agenda-panel");
        } catch (error) {
          throw new Error(/404|Failed to fetch|Failed to send/i.test(String(error.message)) ? "No se pudo enviar: el WhatsApp de la agencia todavía no está conectado." : `No se pudo enviar por WhatsApp: ${error.message}`);
        }
        await window.LRACRMLeads.registrarContacto(client, lead, texto);
      }, "Mensaje enviado por WhatsApp y guardado en el hilo.");
    });
    // Enter envía; Mayús+Enter es salto de línea, como en WhatsApp.
    chatForm?.elements.texto.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        chatForm.requestSubmit();
      }
    });
    // ── Los hitos ──
    const hitoDe = (id) => acrmLeads.detalle?.acciones.find((x) => x.id === id);
    cajon.querySelectorAll("[data-hito-cumplir]").forEach((boton) =>
      boton.addEventListener("click", () => {
        const a = hitoDe(boton.dataset.hitoCumplir);
        if (!a) return;
        if (a.mensaje && !window.confirm("¿Ya enviaste este mensaje? Queda en el hilo como enviado y el hito se cierra.")) return;
        void acrmLeadOperar((client) => window.LRACRMLeads.cumplirHito(client, lead, a), a.mensaje ? "Hito cumplido: el mensaje quedó en el hilo." : "Hito cumplido.", { tocaElHilo: Boolean(a.mensaje) });
      })
    );
    cajon.querySelectorAll("[data-hito-editar]").forEach((boton) =>
      boton.addEventListener("click", () => {
        acrmLeads.reprogramar = boton.dataset.hitoEditar;
        acrmLeadsPintar();
      })
    );
    cajon.querySelector("[data-hito-cancelar]")?.addEventListener("click", () => {
      acrmLeads.reprogramar = "";
      acrmLeadsPintar();
    });
    cajon.querySelectorAll("[data-hito-plantilla]").forEach((boton) =>
      boton.addEventListener("click", () => {
        const a = hitoDe(boton.dataset.hitoPlantilla);
        if (a) void acrmPlantillaGuardar(a.mensaje, { canal: a.canal || "", nombre: a.accion || "" });
      })
    );
    // ── Las plantillas de mensaje ──
    // Las mismas cuatro teclas en las tres cajas donde se le escribe a un lead: elegir una
    // plantilla la pega, copiar manda lo escrito al portapapeles, guardar lo deja para todas las
    // demás fichas y borrar quita la elegida del equipo.
    cajon.querySelectorAll("[data-plantillas]").forEach((fila) => {
      const caja = () => cajon.querySelector(ACRM_PLANTILLA_CAJAS[fila.dataset.plantillas] || "nada");
      const select = fila.querySelector("[data-plantilla-usar]");
      const elegida = () => (acrmLeads.plantillas || []).find((p) => p.id === select?.value) || null;
      select?.addEventListener("change", () => {
        const plantilla = elegida();
        const destino = caja();
        if (!plantilla || !destino) return;
        destino.value = plantilla.mensaje;
        destino.focus();
        // En el formulario de hitos la plantilla trae su canal y, si el rótulo está vacío, su nombre.
        const form = destino.closest("form");
        if (form?.id !== "acrmHitoForm") return;
        if (plantilla.canal && form.elements.canal) form.elements.canal.value = plantilla.canal;
        if (form.elements.accion && !form.elements.accion.value.trim()) form.elements.accion.value = plantilla.nombre;
      });
      fila.querySelector("[data-plantilla-copiar]")?.addEventListener("click", async () => {
        const texto = (caja()?.value || "").trim();
        if (!texto) return acrmLeadAviso("No hay nada escrito que copiar.", true);
        try {
          await navigator.clipboard.writeText(texto);
          acrmLeadAviso("Mensaje copiado.");
        } catch {
          acrmLeadAviso("El navegador no dejó copiar: selecciona el texto del cuadro.", true);
        }
      });
      fila.querySelector("[data-plantilla-guardar]")?.addEventListener("click", () => {
        const destino = caja();
        const form = destino?.closest("form");
        const esHito = form?.id === "acrmHitoForm";
        void acrmPlantillaGuardar(destino?.value || "", {
          canal: esHito ? form.elements.canal?.value || "" : fila.dataset.plantillas === "reserva" ? "linkedin" : "",
          nombre: esHito ? form.elements.accion?.value || "" : ""
        });
      });
      fila.querySelector("[data-plantilla-borrar]")?.addEventListener("click", () => {
        void acrmPlantillaBorrar(select?.value || "");
      });
    });
    cajon.querySelectorAll("[data-hito-copiar]").forEach((boton) =>
      boton.addEventListener("click", async () => {
        const a = hitoDe(boton.dataset.hitoCopiar);
        try {
          await navigator.clipboard.writeText(a?.mensaje || "");
          acrmLeadAviso("Mensaje copiado.");
        } catch {
          acrmLeadAviso("El navegador no dejó copiar: selecciona el texto del hito.", true);
        }
      })
    );
    cajon.querySelector("#acrmHitoForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target.elements;
      const datos = { accion: f.accion.value, venceEn: new Date(`${f.fecha.value}:00-05:00`).toISOString(), mensaje: f.mensaje.value, canal: f.canal.value };
      const existente = event.target.dataset.hito ? hitoDe(event.target.dataset.hito) : null;
      acrmLeads.reprogramar = "";
      acrmLeads.formulario = "";
      void acrmLeadOperar(
        (client) => (existente ? window.LRACRMLeads.editarHito(client, existente, datos) : window.LRACRMLeads.crearHito(client, lead, datos)),
        existente ? "Hito actualizado." : "Hito agregado.",
        { tocaElHilo: false }
      );
    });
    // ── La cotización del lead: cada cambio se guarda solo ──
    const quote = acrmLeadCotizacion(lead);
    const guardarCambio = (cambio) => {
      if (!quote) return;
      void guardarCotizacion({ ...quote, ...cambio }).then(() => acrmLeadsCargar({ conResumen: true }));
    };
    cajon.querySelectorAll("[data-cot]").forEach((control) =>
      control.addEventListener("change", () => {
        const clave = control.dataset.cot;
        const valor = ["montoCotizado", "gastos"].includes(clave) ? Math.max(0, Number(control.value) || 0) : control.value.trim();
        guardarCambio({ [clave]: valor });
      })
    );
    // ── Archivo, toques y próximo seguimiento (ficha) ──
    const refrescarFicha = () => acrmLeadsCargar({ conResumen: true });
    const archivoFicha = cajon.querySelector("[data-ficha-archivo]");
    cajon.querySelector("[data-ficha-archivo-subir]")?.addEventListener("click", () => archivoFicha?.click());
    cajon.querySelector("[data-ficha-archivo-ver]")?.addEventListener("click", () => quote && void acrmCotArchivoAbrir(quote));
    cajon.querySelector("[data-ficha-archivo-bajar]")?.addEventListener("click", () => quote && void acrmCotArchivoAbrir(quote, true));
    archivoFicha?.addEventListener("change", () => {
      const archivo = archivoFicha.files[0];
      archivoFicha.value = "";
      if (archivo && quote) void acrmCotArchivoSubirPara(quote, archivo).then(refrescarFicha);
    });
    cajon.querySelectorAll("[data-ficha-toque]").forEach((boton) =>
      boton.addEventListener("click", () => {
        if (!quote) return;
        const indice = Number(boton.dataset.fichaToque);
        const hechos = quoteContactsDone(quote) === indice + 1 ? indice : indice + 1;
        quote.contactosRealizados = hechos;
        acrmLeadsPintar();
        void marcarToquesCotizacion(quote, hechos).then(refrescarFicha);
      })
    );
    // La nota de un contacto vive en el registro de toques de la cotización: se crea o se corrige
    // la del orden indicado sin tocar las demás.
    const conNota = (orden, nota) => {
      const previos = (quote.contactos || []).filter((c) => Number(c[2]) !== orden);
      const actual = (quote.contactos || []).find((c) => Number(c[2]) === orden);
      return [...previos, [actual?.[0] || "otro", actual?.[1] || localDayKey(), orden, nota]].sort((a, b) => a[2] - b[2]);
    };
    cajon.querySelector("#acrmFichaToqueForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!quote) return;
      const nota = event.target.elements.nota.value.trim().slice(0, 300);
      const siguiente = quoteContactsDone(quote) + 1;
      if (siguiente > QUOTE_CONTACT_OFFSETS.length) return;
      event.submitter && (event.submitter.disabled = true);
      // Primero la nota (guardar conserva los toques que tiene la base) y luego el toque, que va por su operación.
      const ok = await guardarCotizacion({ ...quote, contactos: conNota(siguiente, nota), cantidadContactos: siguiente }, "Nota guardada.");
      if (ok) await marcarToquesCotizacion({ ...quote }, siguiente);
      void refrescarFicha();
    });
    cajon.querySelector("[data-ficha-nota-sola]")?.addEventListener("click", async () => {
      if (!quote) return;
      const nota = cajon.querySelector("#acrmFichaToqueForm [name=nota]").value.trim().slice(0, 300);
      const orden = quoteContactsDone(quote);
      if (!orden) return;
      if (await guardarCotizacion({ ...quote, contactos: conNota(orden, nota) }, `Nota guardada en el contacto ${orden}.`)) void refrescarFicha();
    });
    const cambiarProximo = async (fecha) => {
      const client = ensureSharedPendingClient();
      if (!quote || !client) return;
      try {
        await window.LRACRMCotizaciones.cambiarProximo(client, quote.id, fecha);
        avisoCotizaciones(fecha ? `Próximo seguimiento: ${fmtDate(fecha)}.` : "El próximo seguimiento vuelve a la fecha de la cadencia.");
      } catch (error) {
        avisoCotizaciones(`No se cambió el próximo seguimiento: ${error.message || error}`, true);
      }
      await refrescarCotizaciones();
      void refrescarFicha();
    };
    cajon.querySelector("[data-ficha-proximo]")?.addEventListener("change", (event) => void cambiarProximo(event.target.value));
    cajon.querySelector("[data-ficha-proximo-restablecer]")?.addEventListener("click", () => void cambiarProximo(null));
    const cambiarDesglose = (cambio) => {
      if (!quote) return;
      const items = quoteBreakdown(quote);
      cambio(items);
      const copia = { ...quote };
      setQuoteBreakdown(copia, items);
      void guardarCotizacion(copia).then(() => acrmLeadsCargar({ conResumen: true }));
    };
    cajon.querySelectorAll("[data-desglose-concepto]").forEach((input) =>
      input.addEventListener("change", () => cambiarDesglose((items) => { items[Number(input.dataset.desgloseConcepto)].concepto = input.value.trim(); }))
    );
    cajon.querySelectorAll("[data-desglose-monto]").forEach((input) =>
      input.addEventListener("change", () => cambiarDesglose((items) => { items[Number(input.dataset.desgloseMonto)].monto = Math.max(0, Number(input.value) || 0); }))
    );
    cajon.querySelectorAll("[data-desglose-borrar]").forEach((boton) =>
      boton.addEventListener("click", () => cambiarDesglose((items) => { items.splice(Number(boton.dataset.desgloseBorrar), 1); }))
    );
    cajon.querySelector("[data-desglose-agregar]")?.addEventListener("click", () => {
      const concepto = cajon.querySelector("[data-desglose-nuevo-concepto]")?.value.trim() || "";
      const monto = Math.max(0, Number(cajon.querySelector("[data-desglose-nuevo-monto]")?.value) || 0);
      if (concepto || monto) cambiarDesglose((items) => items.push({ concepto, monto }));
    });
    cajon.querySelector("#acrmLeadCotizacionForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const f = event.target.elements;
      const boton = event.target.querySelector('[type="submit"]');
      boton.disabled = true;
      const nueva = {
        ...newQuoteDefaults(),
        id: window.LRACRMCotizaciones?.nuevoId() || `cot-${Date.now().toString(36)}`,
        captura: lead.captura,
        cliente: f.cliente.value.trim(),
        contacto: f.contacto.value.trim(),
        telefono: f.telefono.value.trim(),
        emailContacto: f.emailContacto.value.trim(),
        servicioEstandar: f.servicioEstandar.value,
        servicio: f.servicioEstandar.value,
        montoCotizado: Math.max(0, Number(f.montoCotizado.value) || 0),
        fechaEnvio: f.fechaEnvio.value,
        origen: f.origen.value,
        estado: "Enviado",
        gastos: 0
      };
      const ok = await guardarCotizacion(nueva, `Cotización de ${nueva.cliente} guardada: el lead pasa a «cotizado».`);
      if (!ok) {
        boton.disabled = false;
        return;
      }
      acrmLeads.formulario = "";
      await acrmLeadsCargar({ conResumen: true });
      await acrmLeadAbrir(lead.captura);
    });
    cajon.querySelector("[data-ficha-auto]")?.addEventListener("change", (event) => {
      panelAcrm.fichaAuto = event.target.checked;
      try {
        window.localStorage.setItem(ACRM_FICHA_AUTO_CLAVE, panelAcrm.fichaAuto ? "1" : "0");
      } catch {}
      acrmLeadAviso(
        panelAcrm.fichaAuto
          ? "El agente aplicará solo los cambios de etapa y de estado de la cotización."
          : "Los cambios de estado vuelven a necesitar tu aprobación."
      );
    });
    cajon.querySelector("[data-ficha-revisar]")?.addEventListener("click", () =>
      acrmFichaEnviar(lead.captura, "Arma o completa los hitos de este lead hasta conseguir la reunión, y deja la ficha al día si hace falta.")
    );
    cajon.querySelector("#acrmFichaForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const campo = event.target.elements.texto;
      const texto = campo.value.trim();
      if (!texto) return;
      campo.value = "";
      acrmFichaEnviar(lead.captura, texto);
    });
    cajon.querySelectorAll("[data-ficha-aplicar]").forEach((boton) =>
      boton.addEventListener("click", () => acrmFichaAplicar(lead.captura, boton.dataset.fichaAplicar))
    );
    cajon.querySelectorAll("[data-ficha-descartar]").forEach((boton) =>
      boton.addEventListener("click", () => {
        const propuesta = acrmFicha(lead.captura).propuestas.find((p) => p.id === boton.dataset.fichaDescartar);
        if (propuesta) propuesta.estado = "descartada";
        acrmLeadsPintar();
      })
    );
    cajon.querySelector("[data-ficha-todas]")?.addEventListener("click", () => acrmFichaAplicarTodas(lead.captura));
  }

  // Clic en el aviso: trae la ventana al frente y deja la conversación abierta en la bandeja.
  function acrmAvisosIr(wa) {
    window.focus();
    if (!currentSuiteUserCanAccessModule("whatsapp")) return;
    // La conversación se marca ANTES de entrar, que es lo que antes decía «se fija antes de
    // recargar». La razón es la misma y ahora pesa más: quien recarga ya no es esta función,
    // es la pantalla al pintarse, y acrmWaCargar() abre la primera de la lista cuando no hay
    // ninguna marcada. Poner «mensajes» en null es pedirle que abra esta.
    // Sin número —un aviso que no era de una conversación concreta— se abre la bandeja y ya.
    if (wa) {
      acrmWa.wa = wa;
      acrmWa.mensajes = null;
    }
    if (state.active !== "whatsapp") {
      state.active = "whatsapp";
      saveActiveModule(state.active);
      render();          // whatsappModule() abre la bandeja, la recarga y abre la conversación
    } else {
      acrmWaAbrir();     // ya se estaba dentro: una sola recarga, no dos
    }
  }

  function acrmLeadsModule() {
    ensureQuotesLoaded();
    shell(`
      <section class="module quotes-module acrm-leads">
        <div class="panel clients-bar">
          <div class="clients-bar-head">
            <h1 class="clients-title">Leads y cotizaciones</h1>
            <p class="clients-sub">LinkedIn · Meta Ads / WhatsApp · Ads Library · Directos</p>
          </div>
          <div id="acrmBotEstado"></div>
        </div>
        <p class="acrm-msg ${acrmLeads.avisoError ? "err" : ""}" id="acrmLeadsAviso" role="status" ${acrmLeads.aviso ? "" : "hidden"}>${escapeHtml(acrmLeads.aviso)}</p>
        <details class="panel acrm-rubros" id="acrmRubros">
          <summary>Análisis de rubros <span>Distribución del CRM y anunciantes en Google / Meta</span></summary>
          <div data-rubros-body></div>
        </details>
        <div class="panel" id="acrmCrmPanel">
          <div id="acrmLeadsBarra">
          <div class="toolbar">
            <div>
              <strong>Tabla Maestra de Leads</strong>
              <p class="small" id="acrmLeadsTotal"></p>
            </div>
            <div class="acrm-leads-acciones">
              <input id="quoteImportInput" class="quote-import-input" type="file" accept=".xls,.html,.csv,.tsv" />
              <input id="acrmLeadsBuscar" class="clients-search" type="search" value="${escapeHtml(acrmLeads.busqueda)}" placeholder="Buscar nombre o URL de LinkedIn" autocomplete="off" aria-label="Buscar leads" />
              <button class="acrm-ico" id="quoteImportButton" type="button" title="Importar cotizaciones desde la hoja" aria-label="Importar cotizaciones desde la hoja">${icons.upload}</button>
              <button class="acrm-ico" id="quoteExportButton" type="button" title="Exportar todas las cotizaciones" aria-label="Exportar todas las cotizaciones">${icons.download}</button>
              <button class="acrm-ico" id="acrmLeadsSubir" type="button" title="Cargar el Connections.csv de LinkedIn" aria-label="Cargar el Connections.csv de LinkedIn">${icons.userPlus}</button>
            </div>
          </div>
          <div class="acrm-leads-filtros">
            <div class="acrm-vistas"><div class="segmented" role="group" aria-label="Filtrar por etapa">${ACRM_LEADS_FILTROS.map(
              ([id, texto]) => id === "cotizados"
                ? `<button type="button" class="${acrmSeguimiento.abierto ? "active" : ""}" id="acrmSeguimientoAbrir" aria-controls="acrmSeguimiento" aria-expanded="false" aria-pressed="false">${texto}<span class="acrm-filtro-n" id="acrmSeguimientoN" hidden></span></button>`
                : `<button type="button" class="${acrmLeads.filtro === id ? "active" : ""}" data-lead-filtro="${id}">${texto}<span class="acrm-filtro-n" data-lead-filtro-n="${id}" hidden></span></button>`
            ).join("")}</div></div>
            <label class="control">Origen <select id="acrmLeadsCanal"><option value="">Todos</option><option value="linkedin" ${acrmLeads.canal === "linkedin" ? "selected" : ""}>LinkedIn</option><option value="meta_whatsapp" ${acrmLeads.canal === "meta_whatsapp" ? "selected" : ""}>Meta Ads / WhatsApp</option><option value="ads_library" ${acrmLeads.canal === "ads_library" ? "selected" : ""}>Ads Library</option><option value="nexus_demo" ${acrmLeads.canal === "nexus_demo" ? "selected" : ""}>Demo de la agencia</option><option value="nexus_auditoria" ${acrmLeads.canal === "nexus_auditoria" ? "selected" : ""}>Auditoría Google Ads</option><option value="nexus_powerkpi" ${acrmLeads.canal === "nexus_powerkpi" ? "selected" : ""}>PowerKpi</option><option value="nexus_powerkpi:demo" ${acrmLeads.canal === "nexus_powerkpi:demo" ? "selected" : ""}>PowerKpi · Demo</option><option value="nexus_powerkpi:tablero" ${acrmLeads.canal === "nexus_powerkpi:tablero" ? "selected" : ""}>PowerKpi · Tablero</option><option value="directo" ${acrmLeads.canal === "directo" ? "selected" : ""}>Directo</option></select></label>
          </div>
          </div>
          <div id="acrmTablaLeads">
            <div class="table-wrap">
              <table class="acrm-crm-tabla acrm-leads-tabla">
                <colgroup><col style="width:8%"><col style="width:16%"><col style="width:12%"><col style="width:7%"><col style="width:8%"><col style="width:6%"><col style="width:9%"><col style="width:10%"><col style="width:16%"><col style="width:8%"></colgroup>
                <thead><tr><th>Origen</th><th>Cliente / Prospecto</th><th>Contactado por</th><th>Rubro</th><th>Empresa</th><th>Web</th><th>Estado</th><th class="right">Cotización</th><th>Contactabilidad</th><th>Estado bot</th></tr></thead>
                <tbody id="acrmLeadsFilas"></tbody>
              </table>
            </div>
            <div class="acrm-leads-pie" id="acrmLeadsPie"></div>
          </div>
          <div id="acrmSeguimiento" hidden>
            <div class="toolbar">
              <div><strong>Seguimiento de Cotizaciones</strong><p class="small">Cotizaciones enviadas · primero los seguimientos más próximos</p></div>
              <div class="acrm-seguimiento-cabeza-acciones">
                <button class="btn primary" type="button" id="acrmCotNuevaAbrir" aria-controls="acrmCotNueva" aria-expanded="false">+ Nueva cotización</button>
                <button class="btn" type="button" id="acrmSeguimientoVolver">Volver a leads</button>
              </div>
            </div>
            <input type="file" id="acrmCotArchivoFila" accept="application/pdf,image/png,image/jpeg,image/webp" hidden>
            <div class="acrm-cot-nueva" id="acrmCotNueva" hidden></div>
            <div class="acrm-leads-filtros">
              <input class="clients-search" type="search" id="acrmSeguimientoBuscar" placeholder="Buscar cliente, contacto o servicio" aria-label="Buscar cotizaciones" value="${escapeHtml(acrmSeguimiento.busqueda)}">
              <label class="control">Mostrar <select id="acrmSeguimientoFiltro">
                ${[["abiertas", "En seguimiento"], ["pendientes", "Vencidas y para hoy"], ["todas", "Todas"], ["cerradas", "Cerradas"], ["perdidas", "Perdidas"]].map(([id, texto]) => `<option value="${id}" ${acrmSeguimiento.filtro === id ? "selected" : ""}>${texto}</option>`).join("")}
              </select></label>
              <button class="btn" type="button" id="acrmSeguimientoActualizar">Actualizar</button>
            </div>
            <div class="acrm-perdidas-kpi" id="acrmSeguimientoPerdidas" hidden></div>
            <p class="acrm-msg" id="acrmSeguimientoEstado" role="status"></p>
            <div class="table-wrap"><table class="acrm-crm-tabla acrm-seguimiento-tabla">
              <colgroup><col style="width:22%"><col style="width:17%"><col style="width:10%"><col style="width:10%"><col style="width:9%"><col style="width:21%"><col style="width:11%"></colgroup>
              <thead><tr><th>Cliente / Contacto</th><th>Servicio</th><th>Fecha de envío</th><th class="right">Importe</th><th>Estado</th><th>Contactabilidad / Próximo seguimiento</th><th>Acciones</th></tr></thead>
              <tbody id="acrmSeguimientoFilas"></tbody>
            </table></div>
          </div>
          <!-- La tercera vista del panel del CRM, junto a la tabla y al seguimiento: el
               calendario de lo que se envió, con sus tipos de mensaje a la izquierda. La
               dibuja src/modules/prospeccion/acrm-mensajes.js. -->
          <div class="acrm-mensajes-vista" id="acrmMensajes" hidden></div>
        </div>
        <div class="panel" id="lrInvestigacionRoot" hidden></div>
        <details class="panel acrm-equipo-resumen"><summary>Equipo · metas y ranking del mes</summary><div class="acrm-equipo">
          <div id="lrAcrmResumen"></div>
          <details id="acrmMetas"><summary>Metas del mes y reparto de primeros contactos</summary><div id="acrmMetasCuerpo"></div></details>
        </div>
        <div id="lrAcrmRanking"></div></details>
        <div id="acrmLeadsCajon"></div>
        <div id="lrAcrmPanel" hidden></div>
      </section>
    `);
    // El marcador del mes y el de quién va ganando los llena acrm-panel.js. Los dos van al final,
    // debajo de la tabla: lo primero que se mira al entrar son los leads, no el marcador.
    // Su cola por persona no se ve —cada lead tiene sus acciones en la ficha—, pero se monta
    // oculta porque el agente general del ACRM la lee.
    const client = getSuiteAccessSession() ? ensureSharedPendingClient() : null;
    window.LRACRM?.mount(document.getElementById("lrAcrmPanel"), client);
    window.LRACRMRubros?.mount(document.getElementById("acrmRubros"), client);
    // El calendario de envíos vive en el popover de la barra superior, fuera de esta sección:
    // se monta acá porque el botón que lo abre solo existe mientras se mira el CRM.
    window.LRACRMMensajes?.mount(document.getElementById("acrmMensajes"), client, {
      quien: currentSuiteUserName(),
      alVolver: () => acrmMensajesCambiarVista(false),
      // Las tandas se aprueban en la ficha del asistente de WhatsApp, que es de quien son.
      // Desde la estrategia de segmentos se llega de un clic, que es el camino natural: se
      // mira a quién habría que escribirle y se quiere escribirle.
      alTandas: () => {
        state.active = "agentes";
        panelAgentes.abierto = AGENTES_WA;
        panelAgentes.ficha = null;
        panelAgentes.fichaPedida = "";
        panelAgentes.irA = "ag-envios";
        render();
      }
    });
    const mensajesAbrir = document.getElementById("acrmMensajesAbrir");
    if (mensajesAbrir) mensajesAbrir.onclick = () => acrmMensajesCambiarVista(!acrmLeads.mensajesAbierto, false);
    acrmMensajesCambiarVista(acrmLeads.mensajesAbierto, false);
    document.getElementById("acrmMetas")?.addEventListener("toggle", (event) => {
      if (event.target.open) acrmMetasPintar();
    });
    document.getElementById("acrmSeguimientoAbrir").onclick = () => {
      if (acrmSeguimiento.abierto) return;
      acrmSeguimientoCambiarVista(true, false);
      void acrmSeguimientoCargar();
    };
    document.getElementById("acrmSeguimientoVolver").onclick = () => acrmSeguimientoCambiarVista(false);
    document.getElementById("acrmCotArchivoFila").onchange = (event) => {
      const archivo = event.target.files[0];
      const q = panelQuotes.lista.find((item) => item.id === panelAcrm.cotArchivoPara);
      event.target.value = "";
      if (archivo && q) void acrmCotArchivoSubirPara(q, archivo);
    };
    acrmCotNueva.abierto = false; // el panel se acaba de dibujar: el formulario empieza cerrado
    document.getElementById("acrmCotNuevaAbrir").onclick = () => acrmCotNuevaCambiar(!acrmCotNueva.abierto);
    document.getElementById("acrmSeguimientoActualizar").onclick = acrmSeguimientoCargar;
    document.getElementById("acrmSeguimientoBuscar").oninput = (event) => {
      acrmSeguimiento.busqueda = event.target.value;
      acrmLeadsPintar();
    };
    document.getElementById("acrmSeguimientoFiltro").onchange = (event) => {
      acrmSeguimiento.filtro = event.target.value;
      acrmLeadsPintar();
    };
    acrmSeguimientoCambiarVista(acrmSeguimiento.abierto, false);
    if (acrmSeguimiento.abierto) void acrmSeguimientoCargar();
    document.getElementById("quoteExportButton")?.addEventListener("click", exportQuotesXls);
    if (client) window.LRACRMCotizaciones?.vigilar(client, refrescarCotizaciones);
    document.querySelectorAll("[data-lead-filtro]").forEach((boton) => {
      boton.addEventListener("click", () => {
        const mismoFiltro = acrmLeads.filtro === boton.dataset.leadFiltro;
        acrmLeads.filtro = boton.dataset.leadFiltro;
        acrmSeguimientoCambiarVista(false, false);
        if (mismoFiltro) return;
        acrmLeadsCargar();
      });
    });
    document.getElementById("acrmLeadsCanal")?.addEventListener("change", (event) => {
      acrmLeads.canal = event.target.value;
      acrmSeguimientoCambiarVista(false, false);
      acrmLeadsCargar();
    });
    document.getElementById("acrmLeadsBuscar")?.addEventListener("input", (event) => {
      acrmLeads.busqueda = event.target.value;
      acrmSeguimientoCambiarVista(false, false);
      window.clearTimeout(panelAcrm.leadsEspera);
      panelAcrm.leadsEspera = window.setTimeout(() => acrmLeadsCargar(), 350);
    });
    document.getElementById("quoteImportButton")?.addEventListener("click", () => document.getElementById("quoteImportInput")?.click());
    document.getElementById("quoteImportInput")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (file) handleQuoteImport(file);
    });

    // La carga de Connections.csv vive en la lista compartida de LinkedIn: aparece al pedirla.
    document.getElementById("acrmLeadsSubir")?.addEventListener("click", () => {
      const lista = document.getElementById("lrInvestigacionRoot");
      if (!lista) return;
      if (lista.hidden) {
        lista.hidden = false;
        window.LRProsContactosPropios?.mount(lista, client);
      }
      lista.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    acrmLeadsPintar();
    acrmLeadsCargar({ conResumen: true });
    // Las plantillas de mensaje del equipo: una lectura al entrar, para el selector de las fichas.
    void acrmPlantillasCargar();
  }

  // El eslabón que une los dos módulos: una cotización con teléfono y un lead de WhatsApp con
  // ese mismo teléfono son la misma persona. El emparejamiento vive en el módulo del ACRM, que
  // sí se puede probar; aquí solo se le pasan las cotizaciones, que son de este archivo.
  function acrmAgenteEnlaces() {
    if (!Array.isArray(panelQuotes.lista) || !panelQuotes.lista.length) return [];
    try {
      return window.LRACRM?.enlacesConCotizaciones?.(panelQuotes.lista) || [];
    } catch (error) {
      console.error("No se pudieron emparejar las cotizaciones con los leads:", error);
      return [];
    }
  }

  const api = {configurar, acrmLeadsModule, acrmLeadAbrirDesdeFuera, acrmLeadsPintar, acrmLeadNivelHtml, ACRM_LEADS_TAMANOS, ACRM_LEADS_TAMANO_CLAVE, acrmLeadsPorPaginaGuardada, acrmLeads, ACRM_LEADS_FILTROS, acrmImportadoHtml, acrmMiembroNombre, acrmCompartidoHtml, acrmContactadoPorHtml, acrmOrigenHtml, acrmFechaHora, acrmLeadAviso, acrmLeadsAviso, acrmLeadProximaHtml, acrmEtapaPuntosHtml, acrmLeadFilaHtml, ACRM_DATOS, acrmDatoHtml, acrmWebHtml, acrmSeguimiento, acrmSeguimientoCambiarVista, acrmMensajesCambiarVista, acrmCotNueva, ACRM_COT_ORIGENES_LEAD, acrmCotNuevaMensaje, acrmCotNuevaHtml, acrmCotNuevaCambiar, acrmCotLeadPintar, acrmCotArchivoElegir, acrmCotNuevaEnlazar, acrmCotArchivoEsPdf, acrmCotArchivoFilaHtml, acrmCotArchivoAbrir, acrmCotArchivoSubirPara, acrmCotArchivoPedir, acrmSeguimientoCargar, acrmCotMotivoHtml, acrmPerdidasKpiPintar, acrmCotPerdidaPedir, acrmBotEstadoHtml, acrmLeadDevolverHtml, acrmLeadCajonHtml, ACRM_SVG, ACRM_ICONOS, acrmIco, acrmIcoEnlace, acrmBotFaseHtml, acrmChatHtml, acrmChatMensajes, acrmLeadWhatsappHtml, ACRM_CANAL_HITO, acrmLeadFormularioFuera, ACRM_PLANTILLA_CAJAS, acrmPlantillaOpcionesHtml, acrmPlantillasFilaHtml, acrmPlantillasRefrescar, acrmPlantillasCargar, acrmPlantillaGuardar, acrmPlantillaBorrar, acrmHitoFormHtml, acrmLeadHitosHtml, acrmLeadCotizacionHtml, acrmLeadSeguimientoHtml, acrmLeadNuevaCotizacionHtml, ACRM_FICHA_AUTO_CLAVE, ACRM_FICHA_AUTO_CAMPOS, acrmFichaAutomatica, acrmFichas, acrmFicha, acrmNegritas, acrmFichaContexto, acrmFichaPropuestaHtml, acrmFichaAgenteHtml, acrmFichaEnviar, acrmFichaAplicar, acrmFichaAplicarTodas, acrmLeadsCargar, acrmLeadTomar, acrmLeadAbrir, acrmLeadOperar, acrmMetasPintar, ACRM_AVISOS_CLAVE, ACRM_AVISOS_MARCA, ACRM_AVISOS_MS, acrmAvisosEncendidos, acrmAvisosGuardar, acrmAvisosMarca, acrmAvisosMarcar, acrmAvisosRevisar, acrmAvisosMostrar, acrmPushClaveABytes, acrmPushB64, acrmPushPosible, acrmPushSuscribir, acrmPushSuscribirAhora, acrmPushQuitar, acrmPushEscuchar, acrmAvisosInstalar, acrmAvisosCambiar, ACRM_AGENTE_MAX_ACCIONES, ACRM_AGENTE_CANALES, ACRM_AGENTE_ETAPAS, acrmAgenteFoto, acrmAgenteFecha, acrmAgenteInstante, acrmAgenteColaborador, acrmAgenteAccion, acrmAgenteInforme, acrmAgenteEtiqueta, acrmAgenteEjecutar};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRACRMPantalla = api;
})(typeof window === 'undefined' ? globalThis : window);
