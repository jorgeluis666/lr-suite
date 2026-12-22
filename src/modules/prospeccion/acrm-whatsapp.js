(function (root) {
  'use strict';

  // La bandeja de WhatsApp del CRM: la lista de conversaciones, el chat, los adjuntos, las notas,
  // los vistos y los envíos masivos. Salió del index.html sin tocar una sola línea de su cuerpo.
  //
  // Es la undécima tanda, y la hizo posible la décima. Hasta que los ocho «let acrm*» pasaron a ser
  // el objeto «panelAcrm», esto no podía salir: «acrmWaVigia» —el vigía que pregunta cada 30 s si
  // cambió algo— es de los que se reasignan, y el index lo recupera por desestructuración. Su copia
  // se habría quedado congelada: la bandeja creería que no está mirando nadie.
  //
  // Por qué solo WhatsApp y no el ACRM entero. Medido con herramientas/cerrar-grupo.cjs, el ACRM
  // completo son 2.879 líneas por 56 inyecciones, y lo que arrastra esa cifra es la parte de leads:
  // 524 líneas por 41 inyecciones, la peor proporción del proyecto. Está genuinamente enredada con
  // el marco y no debe salir. Esto, en cambio, son 918 líneas por 16 inyecciones —mejor proporción
  // que el ACRM entero— y con CERO declaraciones expulsadas: un bloque que no toca el marco por
  // ningún lado. Partir por la mitad habría sido peor que partir por donde el código ya estaba
  // partido. Ver MODULARIDAD.md.
  //
  // Solo 8 de los 42 nombres cruzan la frontera; los otros 34 se llaman entre ellos aquí dentro.
  // Recibe 11: el objeto de estado y diez ayudantes. Eran dieciocho hasta la cuadragésima primera
  // tanda, cuando las siete «ACRM_WA_*» dejaron de dar el rodeo por el index y pasaron a declararse
  // aquí abajo. No es una idea nueva: la tanda que sacó la pantalla del ACRM ya lo dejó escrito,
  // «su casa es ese módulo, y ahí deberían acabar», y ahí se quedó hasta que alguien volvió a mirar.

  // DEPENDENCIAS IMPLÍCITAS — 3 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 2 módulos:
  //   LRFormato   escapeHtml (52 veces), fmtNumber (5 veces)
  //   LRSupabase  ensureSharedPendingClient (7 veces)

  // ── Los valores de arranque de la bandeja ───────────────────────────────
  // Las siete «ACRM_WA_*». Vivían en el index.html y entraban por configurar(), que era el rodeo
  // que MODULARIDAD señaló el día de la extracción. No las lee nadie más —ni el index ni otro
  // módulo—, así que no hacía falta cable ninguno: son valores fijos, no estado. Los huecos que
  // dejaron eran además «[]» para un número, un objeto y tres cadenas; aquí tienen su forma.

  // Los emoji de la caja de respuesta. No es un selector completo a propósito: un teclado de
  // tres mil caracteres con buscador es una librería entera y aquí se escribe a clientes, no
  // se decora. Son los que de verdad se usan contestando, en el orden en que se usan.
  const ACRM_WA_EMOJIS = [
    "🙂", "😀", "😄", "😅", "😉", "😊", "🥰", "😍", "🤗", "🤝", "👍", "👌",
    "🙌", "👏", "🙏", "💪", "✌️", "👋", "❤️", "🧡", "💙", "✨", "🎉", "🥳",
    "🔥", "⭐", "💯", "✅", "☑️", "❌", "⚠️", "❗", "❓", "💡", "📌", "📝",
    "📅", "⏰", "⌛", "📞", "📲", "💬", "📧", "📎", "📄", "📊", "📈", "💰",
    "💳", "🛒", "🎯", "🚀", "🏆", "🤔", "😂", "😢"
  ];

  // Los dos botones de la caja van dibujados, no con un emoji. El clip de Windows (📎) es
  // plateado pálido: sobre el botón blanco casi no se ve, y al lado de una carita de color
  // parecía que algo no había cargado. Dos iconos de línea del mismo trazo se leen siempre.
  const ACRM_WA_ICONO_EMOJI = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.6"/><path d="M8.6 14.3a4.3 4.3 0 0 0 6.8 0"/><path d="M9.3 9.8v.6M14.7 9.8v.6"/></svg>`;
  const ACRM_WA_ICONO_CLIP = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18.4 11.3 12 17.7a4.2 4.2 0 0 1-5.9-5.9l6.9-6.9a2.8 2.8 0 0 1 3.9 3.9l-6.9 6.9a1.4 1.4 0 0 1-2-2l6.4-6.4"/></svg>`;

  // ── La ventana de 24 horas ───────────────────────────────────────────────
  // WhatsApp solo deja escribir texto libre durante las 24 horas siguientes al último mensaje
  // del cliente. Pasadas, únicamente una plantilla aprobada vuelve a abrir la conversación.
  //
  // Hasta ahora la Suite no lo sabía: el equipo escribía, Meta lo rechazaba y el aviso que
  // salía era el error crudo de Graph, que no explica nada. Ahora se mira antes de ofrecer la
  // caja de texto, y lo que se ofrece es lo que de verdad se puede enviar.
  const ACRM_WA_VENTANA = 24 * 60 * 60 * 1000;

  // Lo nuevo: una conversación cuyo último movimiento es posterior a la última vez que ESTE
  // navegador la abrió. Se guarda aquí y no en la base porque el «visto» es por persona y la
  // tabla no lo tiene; cuesta cero lecturas. La primera vez no hay nada visto, así que se toma
  // como línea de partida el día anterior: lo de hoy se ve como nuevo y el historial viejo no.
  const ACRM_WA_VISTOS = "lr-suite-acrm-wa-vistos";

  const ACRM_WA_CLASE_TEXTO = {
    imagen: "una imagen",
    sticker: "un sticker",
    audio: "una nota de voz",
    video: "un video",
    documento: "un documento",
    otro: "un archivo"
  };

  // ── Elegir un archivo para enviar ────────────────────────────────────────
  // El tope de 4 MB es el del bucket y el de esta ida: el archivo viaja en base64 dentro del
  // JSON de la función, y lo que pase de ahí no llega. Se avisa aquí, antes de subir nada.
  const ACRM_WA_ADJUNTO_MAX = 4 * 1024 * 1024;

  let agendaLlamar = () => {};
  let acrmLeads = () => {};
  let motivoSinLibreria = () => {};
  let agendaDesdeAhora = () => {};
  let agendaHora = () => {};
  let acrmAvisosEncendidos = () => {};
  let preguntar = () => {};
  let acrmAvisosCambiar = () => {};
  let panelAcrm = () => {};
  let acrmLeadNivelHtml = () => "";
  let acrmLeadAbrirDesdeFuera = () => {};

  function configurar(deps) {
    if (deps.agendaLlamar !== undefined) agendaLlamar = deps.agendaLlamar;
    if (deps.acrmLeads !== undefined) acrmLeads = deps.acrmLeads;
    if (deps.motivoSinLibreria !== undefined) motivoSinLibreria = deps.motivoSinLibreria;
    if (deps.agendaDesdeAhora !== undefined) agendaDesdeAhora = deps.agendaDesdeAhora;
    if (deps.agendaHora !== undefined) agendaHora = deps.agendaHora;
    if (deps.acrmAvisosEncendidos !== undefined) acrmAvisosEncendidos = deps.acrmAvisosEncendidos;
    if (deps.preguntar !== undefined) preguntar = deps.preguntar;
    if (deps.acrmAvisosCambiar !== undefined) acrmAvisosCambiar = deps.acrmAvisosCambiar;
    if (deps.panelAcrm !== undefined) panelAcrm = deps.panelAcrm;
    if (deps.acrmLeadNivelHtml !== undefined) acrmLeadNivelHtml = deps.acrmLeadNivelHtml;
    if (deps.acrmLeadAbrirDesdeFuera !== undefined) acrmLeadAbrirDesdeFuera = deps.acrmLeadAbrirDesdeFuera;
  }

  // ── Agente Lima Retail: lo que entró por WhatsApp ────────────────────────
  // Los leads que llegaron hablando con el asistente, con su conversación al lado. Es la
  // misma información que la Agenda enseña en Conversaciones, pero entrando por el lead: aquí
  // se mira cuando se está trabajando la cartera, no la agenda del día.
  //
  // No hay tablas nuevas: los leads salen del embudo filtrando por canal, y el hilo, el tomar
  // la conversación y el responder a mano son las piezas que ya usa la Agenda.
  const acrmWa = {
    abierto: false,
    cargando: false,
    error: "",
    chats: [],         // las conversaciones, de lr_suite_agenda_conversaciones
    config: null,      // para saber si el asistente está contestando
    wa: "",            // la conversación abierta
    mensajes: null,
    ocupado: "",
    carpeta: "todas",  // todas | sin_asignar | mias | <usuario_id>
    cerradas: false,   // abiertas (por defecto) o cerradas
    sinResponder: false,
    semaforo: "",      // "" (sin filtrar), verde o amarillo
    antiguas: false,   // orden
    busqueda: "",
    seleccion: new Set(), // wa_id marcados con la casilla, para asignar o borrar en masa
    // Las plantillas aprobadas, para cuando la ventana de 24 horas se cerró. Se piden a Meta
    // una vez por sesión, no por conversación: son las mismas para todas.
    plantillas: null,
    plantillasError: "",
    plantillasPedido: false,
    plantilla: "",     // la elegida
    vars: [],          // lo escrito en sus variables, para que un repintado no lo borre
    // Los adjuntos. media guarda ruta del bucket → URL firmada, que se piden todas de una vez
    // al abrir la conversación y caducan en una hora; adjunto es lo que está elegido para
    // enviar, antes de mandarlo; emoji, si el selector está desplegado.
    media: {},
    adjunto: null,
    emoji: false,
    // Lo que está escrito en la caja. Hace falta guardarlo porque la bandeja se repinta
    // entera: abrir el selector de emoji o elegir un archivo borraría el texto a medias.
    borrador: "",
    // La ficha del lead de la conversación abierta: su etapa, su contactabilidad y quién lo tiene.
    // Se busca por el número cada vez que se abre la conversación; lead null es que ese número no
    // tiene lead en el CRM.
    ficha: { wa: "", lead: null, cargando: false, error: "" }
  };

  function acrmWaVentana() {
    let ultimo = 0;
    for (const mensaje of acrmWa.mensajes || []) {
      if (mensaje.rol !== "cliente") continue;
      const cuando = Date.parse(mensaje.creado_at || "") || 0;
      if (cuando > ultimo) ultimo = cuando;
    }
    const restan = ultimo ? ACRM_WA_VENTANA - (Date.now() - ultimo) : 0;
    return { abierta: restan > 0, nunca: !ultimo, restan };
  }

  function acrmWaRestan(ms) {
    const minutos = Math.max(0, Math.round(ms / 60000));
    if (minutos < 60) return `${fmtNumber(minutos)} min`;
    const horas = Math.floor(minutos / 60);
    return horas === 1 ? "1 hora" : `${fmtNumber(horas)} horas`;
  }

  async function acrmWaPlantillasCargar(forzar = false) {
    if (acrmWa.plantillasPedido && !forzar) return;
    acrmWa.plantillasPedido = true;
    acrmWa.plantillasError = "";
    try {
      const salida = await agendaLlamar("plantillas", {});
      acrmWa.plantillas = salida.plantillas || [];
    } catch (error) {
      acrmWa.plantillas = [];
      acrmWa.plantillasError = String(error?.message || error);
    }
    acrmWaPintar();
  }

  // La caja de abajo del chat: texto libre mientras la ventana siga abierta, y la plantilla
  // cuando se cerró. Nunca las dos: ofrecer una caja de texto que Meta va a rechazar es peor
  // que no ofrecer nada.
  function acrmWaEnviarHtml(humano) {
    const ventana = acrmWaVentana();
    if (ventana.abierta) {
      const adjunto = acrmWa.adjunto;
      const enviando = acrmWa.ocupado === "enviar";
      return `
        <div class="agenda-form" style="grid-template-columns:minmax(0,1fr)">
          <label class="agenda-field">
            <span>Responder a mano (sale del número de la agencia)</span>
            <textarea class="agenda-area" id="acrmWaRespuesta" placeholder="${adjunto ? "Escribe un pie para el archivo (opcional)…" : "Escribe la respuesta… (Enter envía)"}" title="Enter envía el mensaje; Mayús+Enter salta de línea.">${escapeHtml(acrmWa.borrador)}</textarea>
          </label>
          ${acrmWa.emoji
            ? `<div class="acrm-wa-emojis" role="group" aria-label="Emoji">
                 ${ACRM_WA_EMOJIS.map((e) => `<button type="button" data-acrm-wa-emoji-poner="${escapeHtml(e)}" title="${escapeHtml(e)}">${e}</button>`).join("")}
               </div>`
            : ""}
          ${adjunto
            ? `<div class="acrm-wa-adjunto">
                 ${adjunto.previo ? `<img src="${escapeHtml(adjunto.previo)}" alt="" />` : `<span class="acrm-wa-adjunto-icono">${escapeHtml(adjunto.clase === "audio" ? "♪" : adjunto.clase === "video" ? "▶" : (adjunto.nombre.match(/\.([a-z0-9]{1,4})$/i)?.[1] || "doc").toUpperCase())}</span>`}
                 <span class="acrm-wa-adjunto-datos">
                   <strong>${escapeHtml(adjunto.nombre)}</strong>
                   <span class="small muted">${escapeHtml(ACRM_WA_CLASE_TEXTO[adjunto.clase] || "un archivo")}${adjunto.peso ? ` · ${escapeHtml(adjunto.peso)}` : ""}</span>
                 </span>
                 <button class="btn compacto" type="button" data-acrm-wa-adjunto-quitar ${enviando ? "disabled" : ""}>Quitar</button>
               </div>`
            : ""}
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary compacto" type="button" data-acrm-wa-enviar ${enviando ? "disabled" : ""}>
              ${enviando ? "Enviando…" : adjunto ? "Enviar el archivo" : "Enviar por WhatsApp"}
            </button>
            <button class="btn compacto acrm-wa-icono" type="button" data-acrm-wa-emoji title="Emoji" aria-label="Emoji" aria-pressed="${acrmWa.emoji ? "true" : "false"}">${ACRM_WA_ICONO_EMOJI}</button>
            <button class="btn compacto acrm-wa-icono" type="button" data-acrm-wa-adjuntar title="Adjuntar una imagen, un audio o un documento (hasta 4 MB)" aria-label="Adjuntar un archivo" ${enviando ? "disabled" : ""}>${ACRM_WA_ICONO_CLIP}</button>
            <input type="file" id="acrmWaArchivo" accept="image/*,audio/*,video/mp4,.pdf,.doc,.docx,.xls,.xlsx,.csv" hidden />
            <span class="small muted">Quedan ${acrmWaRestan(ventana.restan)} para responder con texto libre.</span>
            ${humano ? "" : `<span class="small muted">El asistente sigue respondiendo solo; tómala si quieres que deje de hacerlo.</span>`}
          </div>
        </div>
      `;
    }

    const elegida = (acrmWa.plantillas || []).find((p) => p.nombre === acrmWa.plantilla) || null;
    const motivo = ventana.nunca
      ? "Este contacto nunca ha escrito, así que no hay ventana abierta."
      : "Pasaron más de 24 horas desde su último mensaje.";
    return `
      <div class="agenda-form acrm-wa-plantillas" style="grid-template-columns:minmax(0,1fr)">
        <p class="small muted" style="margin:0">
          ${escapeHtml(motivo)} WhatsApp solo deja reabrir la conversación con una plantilla aprobada;
          en cuanto conteste, vuelve el texto libre.
        </p>
        ${acrmWa.plantillas === null
          ? `<p class="empty">Leyendo las plantillas aprobadas…</p>`
          : acrmWa.plantillasError
            ? `<div class="empty"><p>${escapeHtml(acrmWa.plantillasError)}</p>
                 <button class="btn compacto" type="button" data-acrm-wa-plantillas-reintentar>Reintentar</button></div>`
            : !acrmWa.plantillas.length
              ? `<div class="empty"><p>La cuenta de WhatsApp de este número no tiene ninguna plantilla aprobada.</p>
                   <p class="small">Las plantillas son de la cuenta, no del número: las que estén aprobadas en otra cuenta del negocio no sirven aquí.</p></div>`
              : `
                <label class="agenda-field">
                  <span>Plantilla</span>
                  <select class="agenda-select" data-acrm-wa-plantilla>
                    <option value="">Elige una…</option>
                    ${acrmWa.plantillas
                      .map((p) => `<option value="${escapeHtml(p.nombre)}" ${p.nombre === acrmWa.plantilla ? "selected" : ""}>${escapeHtml(p.nombre)} · ${escapeHtml(p.idioma)}</option>`)
                      .join("")}
                  </select>
                </label>
                ${elegida
                  ? `
                    ${Array.from({ length: elegida.variables }, (_, i) => `
                      <label class="agenda-field">
                        <span>Dato ${fmtNumber(i + 1)} de la plantilla</span>
                        <input class="agenda-input" type="text" data-acrm-wa-var="${i}" value="${escapeHtml(acrmWa.vars[i] || "")}" />
                      </label>`).join("")}
                    <div class="acrm-wa-previo">
                      <span class="small muted">Lo que va a recibir</span>
                      <p>${escapeHtml(acrmWaPrevio(elegida))}</p>
                    </div>
                    <div class="agenda-acciones" style="padding:0">
                      <button class="btn primary compacto" type="button" data-acrm-wa-enviar-plantilla ${acrmWa.ocupado === "plantilla" ? "disabled" : ""}>
                        ${acrmWa.ocupado === "plantilla" ? "Enviando…" : "Enviar la plantilla"}
                      </button>
                    </div>`
                  : ""}
              `}
      </div>
    `;
  }

  // El mismo relleno que hace la Edge Function, para enseñarlo antes de enviar. Lo que queda
  // sin escribir se deja marcado: así se ve de un vistazo que falta un dato.
  function acrmWaPrevio(plantilla) {
    const partes = [plantilla.encabezado, plantilla.cuerpo, plantilla.pie].filter(Boolean);
    return partes
      .join("\n\n")
      .replace(/\{\{\s*(\d+)\s*\}\}/g, (marca, n) => acrmWa.vars[Number(n) - 1] || marca);
  }

  // Sin responder: la conversación está marcada para que alguien la mire. Lo pone el servidor
  // cuando el filtro frenó una respuesta, cuando el asistente derivó o cuando algo falló. No
  // es el «no leído» de ManyChat, que es por persona y nosotros no guardamos; esto es mejor
  // señal y no hay que inventarla.
  const acrmWaSinResponder = (chat) => Boolean(chat.atencion);

  // ── El semáforo de ventas ───────────────────────────────────────────────
  // Lo pone el asistente al responder, leyendo toda la conversación; aquí solo se dibuja. Gris no
  // pinta punto ninguno y es deliberado: «todavía no se sabe» no es una etiqueta que haya que leer
  // en cada fila, y si las pintara todas el color dejaría de saltar a la vista, que es para lo
  // único que sirve. Una conversación sin la columna —base sin la migración— cuenta como gris.
  const ACRM_WA_SEMAFOROS = {
    verde: "Listo para cerrar",
    amarillo: "Interesado",
  };
  const acrmWaSemaforo = (chat) => (ACRM_WA_SEMAFOROS[chat.semaforo] ? chat.semaforo : "");

  function acrmWaVistosLeer() {
    try {
      return JSON.parse(window.localStorage.getItem(ACRM_WA_VISTOS) || "null") || null;
    } catch {
      return null;
    }
  }

  function acrmWaVistosGuardar(vistos) {
    try {
      window.localStorage.setItem(ACRM_WA_VISTOS, JSON.stringify(vistos));
    } catch {
      // Sin almacenamiento todo se ve como nuevo, que es lo prudente.
    }
  }

  function acrmWaMarcarVisto(wa, cuando) {
    if (!wa || !cuando) return;
    const vistos = acrmWaVistosLeer() || { base: new Date(Date.now() - 864e5).toISOString(), chats: {} };
    vistos.chats = vistos.chats || {};
    if ((vistos.chats[wa] || "") >= cuando) return;
    vistos.chats[wa] = cuando;
    acrmWaVistosGuardar(vistos);
  }

  function acrmWaNueva(chat) {
    if (!chat.ultimo_mensaje_at) return false;
    const vistos = acrmWaVistosLeer();
    const base = vistos?.base || new Date(Date.now() - 864e5).toISOString();
    const visto = vistos?.chats?.[chat.wa_id] || base;
    return Date.parse(chat.ultimo_mensaje_at) > Date.parse(visto);
  }

  const acrmWaCerrada = (chat) => chat.etapa === "cerrado";

  const acrmWaNombre = (chat) => chat.nombre || `+${chat.wa_id}`;

  const acrmWaQuien = (id) =>
    !id ? "" : id === acrmLeads.yo ? "Tú" : acrmLeads.equipo.find((m) => m.usuario_id === id)?.nombre || "Alguien del equipo";

  async function acrmWaCargar() {
    const client = ensureSharedPendingClient();
    if (!client) {
      acrmWa.error = motivoSinLibreria() || "Sin conexión con Supabase.";
      acrmWaPintar();
      return;
    }
    acrmWa.cargando = true;
    acrmWa.error = "";
    acrmWaPintar();
    try {
      const [chats, config] = await Promise.all([
        client
          .from("lr_suite_agenda_conversaciones")
          .select("wa_id, nombre, estado, etapa, resumen, atencion, semaforo, asignado_a, mensajes_count, ultimo_mensaje_at")
          .order("ultimo_mensaje_at", { ascending: false })
          .limit(200),
        client
          .from("lr_suite_agenda_config")
          .select("bot_activo")
          .eq("app_id", "lr-suite-agenda")
          .maybeSingle()
      ]);
      if (chats.error) throw chats.error;
      acrmWa.chats = chats.data || [];
      acrmWa.config = config.data || {};
      if (!acrmWaVistosLeer()) acrmWaVistosGuardar({ base: new Date(Date.now() - 864e5).toISOString(), chats: {} });
      // La que se está mirando no cuenta como nueva aunque entre un mensaje mientras tanto.
      const abierta = acrmWa.abierto && document.visibilityState === "visible"
        ? acrmWa.chats.find((c) => c.wa_id === acrmWa.wa)
        : null;
      if (abierta) acrmWaMarcarVisto(abierta.wa_id, abierta.ultimo_mensaje_at);
    } catch (error) {
      acrmWa.error = `No se pudieron leer las conversaciones: ${error?.message || error}`;
    }
    acrmWa.cargando = false;
    acrmWaPintar();
    // Al entrar se abre una conversación, y cuál depende de si alguien la dejó marcada. Un aviso
    // del sistema fija «acrmWa.wa» ANTES de entrar al módulo, precisamente para esto: sin esa
    // distinción se abriría la primera de la lista y el aviso llevaría a la conversación que no
    // es. «mensajes === null» es «aquí todavía no se ha abierto ninguna»: al volver al módulo sin
    // avisos de por medio, los mensajes siguen cargados y no se reabre nada.
    const visibles = acrmWaVisibles();
    if (acrmWa.mensajes === null && visibles.length) {
      const marcada = acrmWa.wa && visibles.some((c) => c.wa_id === acrmWa.wa);
      // La que vino de un aviso se marca vista; la primera de la lista, que nadie pidió, no.
      await acrmWaAbrirChat(marcada ? acrmWa.wa : visibles[0].wa_id, !marcada);
    }
  }

  async function acrmWaAbrirChat(wa, sinMarcar) {
    const client = ensureSharedPendingClient();
    if (!client) return;
    acrmWa.wa = wa;
    if (!sinMarcar) acrmWaMarcarVisto(wa, acrmWa.chats.find((c) => c.wa_id === wa)?.ultimo_mensaje_at);
    acrmWa.mensajes = null;
    acrmWa.adjunto = null;
    acrmWa.emoji = false;
    acrmWaPintar();
    void acrmWaFichaCargar(wa);
    acrmWa.mensajes = (await window.LRACRMLeads.chatWhatsapp(client, wa)) || [];
    acrmWaPintar();
    await acrmWaMediaFirmar();
  }

  // ── La ficha del lead dentro de la bandeja ──────────────────────────────
  // Desde la bandeja no se llegaba a la ficha: el panel lateral solo se abría desde la tabla de
  // leads, que la bandeja tapa. Aquí va lo que hace falta para decidir sin salir del chat —etapa,
  // contactabilidad, quién lo tiene y su próxima acción— y un botón que abre la ficha completa, la
  // misma de la tabla, encima de la conversación.
  async function acrmWaFichaCargar(wa) {
    const client = ensureSharedPendingClient();
    if (!client || !wa || !window.LRACRMLeads?.porWhatsapp) return;
    // Releer la misma conversación no borra lo que ya se ve mientras llega la respuesta.
    if (acrmWa.ficha.wa !== wa) acrmWa.ficha = { wa, lead: null, cargando: true, error: "" };
    else acrmWa.ficha.cargando = true;
    acrmWaFichaRepintar();
    let lead = null;
    let error = "";
    try {
      lead = await window.LRACRMLeads.porWhatsapp(client, wa);
    } catch (e) {
      error = String(e?.message || e);
    }
    // Si mientras tanto se abrió otra conversación, esta respuesta ya no es de nadie.
    if (acrmWa.ficha.wa !== wa) return;
    acrmWa.ficha = { wa, lead, cargando: false, error };
    acrmWaFichaRepintar();
  }

  // El lead de la tabla manda sobre el leído al abrir el chat: si la ficha completa cambió algo
  // (la etapa, quién lo tiene), la tabla se relee y la franja lo enseña sin volver a pedirlo.
  function acrmWaFichaLead() {
    const leido = acrmWa.ficha.wa === acrmWa.wa ? acrmWa.ficha.lead : null;
    if (!leido) return null;
    return acrmLeads.lista?.find((l) => l.captura === leido.captura) || leido;
  }

  function acrmWaFichaFecha(valor) {
    const fecha = new Date(valor || "");
    if (Number.isNaN(fecha.getTime())) return "";
    return fecha.toLocaleString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  function acrmWaFichaHtml() {
    const ficha = acrmWa.ficha;
    if (ficha.wa !== acrmWa.wa) return "";
    const lead = acrmWaFichaLead();
    if (!lead) {
      const texto = ficha.cargando
        ? "Buscando la ficha del lead…"
        : ficha.error
          ? `No se pudo leer la ficha del lead: ${ficha.error}`
          : "Este número todavía no tiene ficha en el CRM.";
      return `<span class="small ${ficha.error ? "err" : "muted"}">${escapeHtml(texto)}</span>`;
    }
    const etapas = window.LRACRMLeads?.ETAPA_TEXTO || {};
    const canales = window.LRACRMLeads?.CANALES || {};
    const vencida = lead.proxima && new Date(lead.proxima.vence_en) < new Date();
    const dato = (rotulo, valor, clase = "") => `<span class="acrm-wa-ficha-dato ${clase}"><span>${escapeHtml(rotulo)}</span><strong>${escapeHtml(valor)}</strong></span>`;
    return `
      <div class="acrm-wa-ficha-datos">
        ${dato("Origen", canales[lead.canal] || lead.canal || "—")}
        ${dato("Etapa", etapas[lead.etapa] || lead.etapa || "—")}
        ${dato("Contactado por", lead.contactadoPor ? acrmWaQuien(lead.contactadoPor) : "Nadie todavía")}
        ${dato(vencida ? "Acción vencida" : "Próxima acción", lead.proxima ? `${lead.proxima.accion} · ${acrmWaFichaFecha(lead.proxima.vence_en)}` : "Ninguna", vencida ? "vencida" : "")}
      </div>
      <div class="acrm-wa-ficha-nivel" title="Nivel actual de contactabilidad">${acrmLeadNivelHtml(lead)}</div>
      <button class="btn compacto" type="button" data-acrm-wa-ficha-abrir="${escapeHtml(lead.captura)}" title="Abrir la ficha completa del lead: datos, hitos, agente y cotización">Ver ficha</button>
    `;
  }

  function acrmWaFichaEnlazar(raiz) {
    raiz?.querySelector("[data-acrm-wa-ficha-abrir]")?.addEventListener("click", (evento) => {
      void acrmLeadAbrirDesdeFuera(evento.currentTarget.dataset.acrmWaFichaAbrir);
    });
  }

  // Solo la franja: repintar la bandeja entera movería el hilo y se llevaría lo que está escrito.
  function acrmWaFichaRepintar() {
    if (!acrmWa.abierto) return;
    const caja = document.querySelector("#acrmWaPanel [data-acrm-wa-ficha]");
    if (!caja) return;
    caja.innerHTML = acrmWaFichaHtml();
    acrmWaFichaEnlazar(caja);
  }

  // ── Los adjuntos del hilo ────────────────────────────────────────────────
  // En la tabla solo está la ruta dentro del bucket privado: el archivo no se puede pedir sin
  // una URL firmada, y esas caducan, así que no se guardan en ninguna parte. Se piden todas
  // juntas al abrir la conversación —una llamada, no una por imagen— y se recuerdan mientras
  // la pestaña siga abierta.
  const acrmWaMediaFirmar = () => acrmWaMediaFirmarDe(acrmWa.mensajes);

  async function acrmWaMediaFirmarDe(mensajes) {
    const rutas = (mensajes || [])
      .map((m) => m.media_ruta)
      .filter((ruta) => ruta && !acrmWa.media[ruta]);
    if (!rutas.length) return;
    try {
      const salida = await agendaLlamar("media_urls", { rutas: [...new Set(rutas)] });
      Object.assign(acrmWa.media, salida.urls || {});
    } catch (error) {
      console.warn("No se pudieron firmar los adjuntos de la conversación.", error);
    }
    acrmWaPintar();
  }

  function acrmWaPeso(bytes) {
    const n = Number(bytes) || 0;
    if (!n) return "";
    return n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  // Lo que se dibuja dentro de la burbuja además del texto. El video y la nota de voz van con
  // preload="none" a propósito: el plan de Supabase cobra el tráfico de salida y abrir una
  // conversación no tiene por qué descargar todos sus audios.
  function acrmWaMediaHtml(m) {
    if (!m.media_clase) return "";
    const que = ACRM_WA_CLASE_TEXTO[m.media_clase] || "un archivo";
    if (!m.media_ruta) return `<span class="agenda-msg-nota">Llegó ${escapeHtml(que)}, pero no se pudo guardar.</span>`;
    const url = acrmWa.media[m.media_ruta];
    if (!url) return `<span class="agenda-msg-nota">Cargando ${escapeHtml(que)}…</span>`;
    // Todo en una sola línea y sin espacios sueltos: la burbuja es pre-wrap, así que un salto
    // de línea y la sangría del código se dibujarían dentro del mensaje.
    const nombre = m.media_archivo || "";
    if (m.media_clase === "imagen" || m.media_clase === "sticker") {
      return `<a class="agenda-msg-foto" href="${escapeHtml(url)}" target="_blank" rel="noopener" title="Abrir en grande"><img src="${escapeHtml(url)}" alt="${escapeHtml(nombre || que)}" loading="lazy" /></a>`;
    }
    if (m.media_clase === "audio") {
      return `<audio class="agenda-msg-audio" controls preload="none" src="${escapeHtml(url)}"></audio>`;
    }
    if (m.media_clase === "video") {
      return `<video class="agenda-msg-video" controls preload="none" src="${escapeHtml(url)}"></video>`;
    }
    const peso = acrmWaPeso(m.media_bytes);
    return `<a class="agenda-msg-doc" href="${escapeHtml(url)}" target="_blank" rel="noopener" download="${escapeHtml(nombre || "archivo")}"><span>${escapeHtml(nombre || que)}</span>${peso ? `<b>${escapeHtml(peso)}</b>` : ""}</a>`;
  }

  // El texto de la burbuja. Cuando el mensaje era solo un adjunto, el hilo guarda una marca
  // como «(imagen)»: con la imagen ya dibujada al lado, repetirla es ruido.
  function acrmWaTextoMsg(m) {
    const texto = m.texto || "";
    if (m.media_clase && /^\((imagen|sticker|audio|video|documento|otro)\)$/.test(texto)) return "";
    return texto;
  }

  // El filtrado vive aquí y no en la consulta: son como mucho doscientas conversaciones, y
  // cambiar de carpeta sin volver a la base hace que la bandeja se sienta instantánea.
  function acrmWaVisibles() {
    const texto = acrmWa.busqueda.trim().toLowerCase();
    return acrmWa.chats
      .filter((chat) => {
        if (acrmWa.carpeta === "sin_asignar" && chat.asignado_a) return false;
        if (acrmWa.carpeta === "mias" && chat.asignado_a !== acrmLeads.yo) return false;
        if (!["todas", "sin_asignar", "mias"].includes(acrmWa.carpeta) && chat.asignado_a !== acrmWa.carpeta) return false;
        if (acrmWaCerrada(chat) !== acrmWa.cerradas) return false;
        if (acrmWa.sinResponder && !acrmWaSinResponder(chat)) return false;
        if (acrmWa.semaforo && chat.semaforo !== acrmWa.semaforo) return false;
        if (texto && !`${acrmWaNombre(chat)} ${chat.wa_id}`.toLowerCase().includes(texto)) return false;
        return true;
      })
      .sort((a, b) => {
        const ta = Date.parse(a.ultimo_mensaje_at || 0) || 0;
        const tb = Date.parse(b.ultimo_mensaje_at || 0) || 0;
        return acrmWa.antiguas ? ta - tb : tb - ta;
      });
  }

  function acrmWaCarpetasHtml() {
    const abiertas = acrmWa.chats.filter((c) => !acrmWaCerrada(c));
    const cuenta = (fn) => abiertas.filter(fn).length;
    const carpeta = (id, texto, n, icono) => `
      <button class="acrm-wa-carpeta ${acrmWa.carpeta === id ? "active" : ""}" type="button" data-acrm-wa-carpeta="${escapeHtml(id)}">
        <span>${icono || ""}${escapeHtml(texto)}</span>
        ${n ? `<b>${fmtNumber(n)}</b>` : ""}
      </button>`;
    const equipo = acrmLeads.equipo
      .map((m) => carpeta(m.usuario_id, m.usuario_id === acrmLeads.yo ? "Tú" : m.nombre, cuenta((c) => c.asignado_a === m.usuario_id)))
      .join("");
    return `
      ${carpeta("todas", "Todas las conversaciones", abiertas.length)}
      ${carpeta("sin_asignar", "Sin asignar", cuenta((c) => !c.asignado_a))}
      ${carpeta("mias", "Asignadas a mí", cuenta((c) => c.asignado_a === acrmLeads.yo))}
      ${equipo ? `<span class="acrm-wa-grupo">Equipo</span>${equipo}` : ""}
    `;
  }

  function acrmWaListaHtml() {
    if (acrmWa.cargando && !acrmWa.chats.length) return `<p class="small muted" style="padding:12px">Leyendo las conversaciones…</p>`;
    const visibles = acrmWaVisibles();
    if (!visibles.length) {
      return `<p class="empty">${acrmWa.chats.length ? "Nada en esta carpeta." : "Todavía no escribió nadie por WhatsApp."}</p>`;
    }
    return visibles
      .map((chat) => `
        <div class="acrm-wa-fila ${acrmWa.seleccion.has(chat.wa_id) ? "marcada" : ""}">
        <label class="acrm-wa-sel" title="Seleccionar para asignar o borrar en masa">
          <input type="checkbox" data-acrm-wa-sel="${escapeHtml(chat.wa_id)}" ${acrmWa.seleccion.has(chat.wa_id) ? "checked" : ""} ${acrmWa.ocupado ? "disabled" : ""} aria-label="Seleccionar ${escapeHtml(acrmWaNombre(chat))}" />
        </label>
        <button class="acrm-wa-item ${chat.wa_id === acrmWa.wa ? "active" : ""} ${acrmWaNueva(chat) && chat.wa_id !== acrmWa.wa ? "nueva" : ""}" type="button" data-acrm-wa-chat="${escapeHtml(chat.wa_id)}">
          <span class="acrm-wa-item-fila">
            <strong>${acrmWaSemaforo(chat) ? `<span class="acrm-wa-semaforo ${acrmWaSemaforo(chat)}" title="${escapeHtml(ACRM_WA_SEMAFOROS[chat.semaforo])}"></span>` : ""}${escapeHtml(acrmWaNombre(chat))}</strong>
            <span class="acrm-wa-cuando">${acrmWaNueva(chat) && chat.wa_id !== acrmWa.wa ? `<span class="acrm-wa-nuevo">Nuevo</span>` : ""}${escapeHtml(chat.ultimo_mensaje_at ? agendaDesdeAhora(chat.ultimo_mensaje_at) : "")}</span>
          </span>
          <span class="acrm-wa-item-pie">
            ${acrmWaSinResponder(chat) ? `<span class="acrm-wa-punto" title="Esperando respuesta"></span>` : ""}
            ${escapeHtml([chat.asignado_a ? acrmWaQuien(chat.asignado_a) : "Sin asignar", chat.estado === "humano" ? "La atiende una persona" : ""].filter(Boolean).join(" · "))}
          </span>
        </button>
        </div>`)
      .join("");
  }

  // Lo marcado que además se ve: si cambia la carpeta, el filtro o la búsqueda, lo que queda
  // fuera de la lista no cuenta, para no borrar ni asignar algo que ya no se está mirando.
  function acrmWaSeleccionados() {
    if (!acrmWa.seleccion.size) return [];
    return acrmWaVisibles().map((c) => c.wa_id).filter((id) => acrmWa.seleccion.has(id));
  }

  function acrmWaMasivaHtml() {
    const visibles = acrmWaVisibles();
    if (!visibles.length) return "";
    const marcados = acrmWaSeleccionados();
    const todas = marcados.length === visibles.length;
    const ocupado = acrmWa.ocupado ? "disabled" : "";
    return `
      <label title="Marcar o desmarcar todas las que se ven">
        <input type="checkbox" data-acrm-wa-sel-todas ${todas ? "checked" : ""} ${ocupado} />
        ${marcados.length ? `${fmtNumber(marcados.length)} seleccionada${marcados.length === 1 ? "" : "s"}` : "Seleccionar todas"}
      </label>
    `;
  }

  function acrmWaAccionesHtml() {
    if (!acrmWaSeleccionados().length) return "";
    const ocupado = acrmWa.ocupado ? "disabled" : "";
    return `
        <select data-acrm-wa-masiva-asignar ${ocupado} aria-label="Asignar las seleccionadas">
          <option value="">Asignar a…</option>
          <option value="__nadie__">Sin asignar</option>
          ${acrmLeads.equipo.map((m) => `<option value="${escapeHtml(m.usuario_id)}">${escapeHtml(m.usuario_id === acrmLeads.yo ? "Tú" : m.nombre)}</option>`).join("")}
        </select>
        <button class="btn compacto peligro" type="button" data-acrm-wa-masiva-borrar ${ocupado}>Borrar</button>
        <button class="btn compacto" type="button" data-acrm-wa-masiva-limpiar ${ocupado}>Cancelar</button>
    `;
  }

  // Nota del equipo para el asistente, por conversación: lo que pasó fuera de este chat (por
  // ejemplo, que ya se contactó al lead desde otro número). El asistente la lee en cada respuesta.
  function acrmWaNotaHtml(chat) {
    const borrador = acrmWa.notaBorrador?.wa === acrmWa.wa ? acrmWa.notaBorrador.texto : null;
    const guardada = chat?.resumen || "";
    const texto = borrador ?? guardada;
    return `
      <details class="acrm-wa-nota" ${texto || acrmWa.notaAbierta === acrmWa.wa ? "open" : ""}>
        <summary>Nota para el asistente${guardada ? " · guardada" : ""}</summary>
        <textarea data-acrm-wa-nota rows="2" maxlength="600" placeholder="Ej.: Ya la contactó el equipo por otro número; no vuelvas a ofrecer reunión." ${acrmWa.ocupado ? "disabled" : ""}>${escapeHtml(texto)}</textarea>
        <div class="acrm-wa-nota-pie">
          <span class="small muted">El asistente la lee en cada respuesta de este chat.</span>
          <button class="btn compacto" type="button" data-acrm-wa-nota-guardar ${acrmWa.ocupado || texto.trim() === guardada.trim() ? "disabled" : ""}>Guardar nota</button>
        </div>
      </details>`;
  }

  function acrmWaChatHtml() {
    if (!acrmWa.wa) {
      return `<div class="acrm-wa-vacio"><p>Selecciona una conversación para empezar a enviar mensajes.</p></div>`;
    }
    const chat = acrmWa.chats.find((c) => c.wa_id === acrmWa.wa);
    const humano = chat?.estado === "humano";
    return `
      <div class="acrm-wa-cabeza">
        <div>
          <strong>${escapeHtml(acrmWaNombre(chat || {}))}</strong>
          <span class="small muted">+${escapeHtml(acrmWa.wa)}${chat?.etapa ? ` · ${escapeHtml(chat.etapa)}` : ""}</span>
        </div>
        <div class="acrm-wa-cabeza-acciones">
          <label class="control">Responde
            <select data-acrm-wa-asignar ${acrmWa.ocupado ? "disabled" : ""}>
              <option value="">Sin asignar</option>
              ${acrmLeads.equipo.map((m) => `<option value="${escapeHtml(m.usuario_id)}" ${chat?.asignado_a === m.usuario_id ? "selected" : ""}>${escapeHtml(m.usuario_id === acrmLeads.yo ? "Tú" : m.nombre)}</option>`).join("")}
            </select>
          </label>
          <button class="btn compacto ${humano ? "acrm-wa-devolver" : ""}" type="button" data-acrm-wa-tomar="${humano ? "bot" : "humano"}" ${acrmWa.ocupado ? "disabled" : ""}>
            ${humano ? "Devolver al asistente" : "Tomar la conversación"}
          </button>
        </div>
      </div>
      <div class="acrm-wa-ficha" data-acrm-wa-ficha>${acrmWaFichaHtml()}</div>
      ${acrmWaNotaHtml(chat)}
      <div class="agenda-mensajes">
        ${acrmWa.mensajes === null
          ? `<p class="empty">Cargando…</p>`
          : acrmWa.mensajes.length
            ? acrmWa.mensajes
              // En una sola línea y sin espacios sueltos: la burbuja es pre-wrap, así que un
              // salto de línea y la sangría del código se dibujarían dentro del mensaje.
              .map((m) => `<div class="agenda-msg ${escapeHtml(m.rol)}"><span class="agenda-msg-quien">${m.rol === "cliente" ? "Cliente" : m.rol === "equipo" ? escapeHtml(m.enviado_por || "Equipo") : "Asistente"} · ${escapeHtml(agendaHora(m.creado_at))}</span>${acrmWaMediaHtml(m)}${escapeHtml(acrmWaTextoMsg(m))}</div>`)
              .join("")
            : `<p class="empty">Sin mensajes.</p>`}
      </div>
      ${acrmWaEnviarHtml(humano)}
    `;
  }

  function acrmWaPanelHtml() {
    const contesta = acrmWa.config ? acrmWa.config.bot_activo !== false : true;
    // Todo en una sola fila con el botón: cuando iba en su propia barra, encima de la
    // bandeja quedaba una franja en blanco con un botón solo en la esquina.
    return `
      <div class="panel acrm-wa">
        <div class="acrm-wa-top">
          <strong>Bandeja de entrada</strong>
          <input class="clients-search" type="search" id="acrmWaBuscar" value="${escapeHtml(acrmWa.busqueda)}" placeholder="Buscar en las conversaciones" autocomplete="off" aria-label="Buscar en las conversaciones" />
          <label class="acrm-ficha-auto" title="Cuando está apagado, el asistente guarda los mensajes pero no responde">
            <input type="checkbox" data-acrm-wa-bot ${contesta ? "checked" : ""} ${acrmWa.ocupado ? "disabled" : ""} />
            El asistente contesta
          </label>
          <label class="acrm-ficha-auto" title="Aviso del sistema cuando un lead escribe. Suena aunque LR Suite esté cerrada, con que el navegador siga abierto.">
            <input type="checkbox" data-acrm-wa-avisos ${acrmAvisosEncendidos() ? "checked" : ""} />
            Avisarme
          </label>
          <button class="btn compacto" type="button" data-acrm-wa-recargar ${acrmWa.cargando ? "disabled" : ""}>
            ${acrmWa.cargando ? "Leyendo…" : "Actualizar"}
          </button>
        </div>
        ${acrmWa.error ? `<p class="small err" style="padding:0 16px 10px">${escapeHtml(acrmWa.error)}</p>` : ""}
        <div class="acrm-wa-cuerpo">
          <nav class="acrm-wa-carpetas" aria-label="Carpetas de la bandeja">${acrmWaCarpetasHtml()}</nav>
          <div class="acrm-wa-lista-caja">
            <div class="acrm-wa-filtros">
              <button class="${acrmWa.cerradas ? "" : "active"}" type="button" data-acrm-wa-estado="abiertas">Abiertas</button>
              <button class="${acrmWa.cerradas ? "active" : ""}" type="button" data-acrm-wa-estado="cerradas">Cerradas</button>
              <button class="${acrmWa.sinResponder ? "active" : ""}" type="button" data-acrm-wa-sinresponder>Sin responder</button>
              ${Object.entries(ACRM_WA_SEMAFOROS).map(([color, texto]) => `<button class="${acrmWa.semaforo === color ? "active" : ""}" type="button" data-acrm-wa-semaforo="${color}"><span class="acrm-wa-semaforo ${color}"></span>${escapeHtml(texto)}</button>`).join("")}
              <button type="button" data-acrm-wa-orden>${acrmWa.antiguas ? "Más antiguas" : "Más recientes"}</button>
            </div>
            <div class="acrm-wa-masiva ${acrmWaSeleccionados().length ? "activa" : ""}">${acrmWaMasivaHtml()}</div>
            <div class="acrm-wa-lista">${acrmWaListaHtml()}</div>
            <div class="acrm-wa-acciones">${acrmWaAccionesHtml()}</div>
          </div>
          <div class="acrm-wa-chat">${acrmWaChatHtml()}</div>
        </div>
      </div>
    `;
  }

  // Repinta solo la lista y la barra de acciones en masa, sin tocar el chat ni el buscador.
  function acrmWaListaRepintar(caja) {
    const lista = caja.querySelector(".acrm-wa-lista");
    const barra = caja.querySelector(".acrm-wa-masiva");
    if (lista) lista.innerHTML = acrmWaListaHtml();
    const pie = caja.querySelector(".acrm-wa-acciones");
    if (pie) pie.innerHTML = acrmWaAccionesHtml();
    if (barra) {
      barra.innerHTML = acrmWaMasivaHtml();
      barra.classList.toggle("activa", acrmWaSeleccionados().length > 0);
    }
    acrmWaListaEnlazar(caja);
  }

  async function acrmWaMasiva(rpc, args, exito) {
    const client = ensureSharedPendingClient();
    if (!client || acrmWa.ocupado) return false;
    acrmWa.ocupado = "masiva";
    acrmWa.error = "";
    acrmWaPintar();
    try {
      const { data, error } = await client.rpc(rpc, args);
      if (error) throw error;
      acrmWa.ocupado = "";
      exito(data);
      return true;
    } catch (error) {
      acrmWa.error = `No se pudo completar: ${error?.message || error}`;
      acrmWa.ocupado = "";
      acrmWaPintar();
      return false;
    }
  }

  function acrmWaListaEnlazar(caja) {
    caja.querySelectorAll("[data-acrm-wa-chat]").forEach((boton) => {
      boton.onclick = () => { void acrmWaAbrirChat(boton.dataset.acrmWaChat); };
    });
    caja.querySelectorAll("[data-acrm-wa-sel]").forEach((casilla) => {
      casilla.onchange = () => {
        if (casilla.checked) acrmWa.seleccion.add(casilla.dataset.acrmWaSel);
        else acrmWa.seleccion.delete(casilla.dataset.acrmWaSel);
        acrmWaListaRepintar(caja);
      };
    });
    const todas = caja.querySelector("[data-acrm-wa-sel-todas]");
    if (todas) {
      todas.onchange = () => {
        const ids = acrmWaVisibles().map((c) => c.wa_id);
        ids.forEach((id) => (todas.checked ? acrmWa.seleccion.add(id) : acrmWa.seleccion.delete(id)));
        acrmWaListaRepintar(caja);
      };
    }
    caja.querySelector("[data-acrm-wa-masiva-limpiar]")?.addEventListener("click", () => {
      acrmWa.seleccion.clear();
      acrmWaListaRepintar(caja);
    });
    caja.querySelector("[data-acrm-wa-masiva-asignar]")?.addEventListener("change", async (evento) => {
      const valor = evento.currentTarget.value;
      if (!valor) return;
      const ids = acrmWaSeleccionados();
      if (!ids.length) return;
      const usuario = valor === "__nadie__" ? null : valor;
      await acrmWaMasiva("lr_suite_agenda_asignar_masivo", { p_wa_ids: ids, p_usuario: usuario }, () => {
        acrmWa.chats.forEach((c) => { if (ids.includes(c.wa_id)) c.asignado_a = usuario; });
        acrmWa.seleccion.clear();
        acrmWaPintar();
      });
    });
    caja.querySelector("[data-acrm-wa-masiva-borrar]")?.addEventListener("click", async () => {
      const ids = acrmWaSeleccionados();
      if (!ids.length) return;
      const respuesta = await preguntar({
        titulo: `¿Borrar ${ids.length} conversaci${ids.length === 1 ? "ón" : "ones"}?`,
        detalle: [
          "Se van sus leads del CRM, sus mensajes y lo que el asistente recuerda de cada persona. No se puede deshacer.",
          "Las citas ya agendadas no se tocan: siguen en Google Calendar."
        ].join("\n")
      });
      if (!respuesta) return;
      await acrmWaMasiva("lr_suite_agenda_borrar_masivo", { p_wa_ids: ids }, () => {
        acrmWa.chats = acrmWa.chats.filter((c) => !ids.includes(c.wa_id));
        ids.forEach((id) => acrmWa.seleccion.delete(id));
        if (ids.includes(acrmWa.wa)) { acrmWa.wa = ""; acrmWa.mensajes = null; }
        acrmWaPintar();
      });
    });
  }

  // La bandeja reemplaza el centro del CRM en vez de aparecer debajo: con la tabla de leads
  // encima no cabía, y las dos cosas compiten por la misma atención.
  function acrmWaPintar() {
    const caja = document.getElementById("acrmWaPanel");
    if (!caja) return;
    const centro = document.getElementById("acrmCrmPanel");
    if (centro) centro.hidden = acrmWa.abierto;
    caja.hidden = !acrmWa.abierto;
    if (!acrmWa.abierto) {
      caja.innerHTML = "";
      return;
    }
    // Como en WhatsApp: una conversación se abre en su último mensaje y lo anterior se ve
    // subiendo. Al repintar la misma conversación se respeta dónde estaba quien lee —salvo que
    // estuviera al final, que entonces sigue ahí y baja con los mensajes nuevos—.
    const hilo = caja.querySelector(".agenda-mensajes");
    const previo = hilo && caja.dataset.waHilo === acrmWa.wa
      ? { top: hilo.scrollTop, alFinal: hilo.scrollHeight - hilo.scrollTop - hilo.clientHeight < 40 }
      : null;
    caja.innerHTML = acrmWaPanelHtml();
    caja.dataset.waHilo = acrmWa.wa;
    const hiloNuevo = caja.querySelector(".agenda-mensajes");
    if (hiloNuevo && acrmWa.mensajes !== null) {
      hiloNuevo.scrollTop = !previo || previo.alFinal ? hiloNuevo.scrollHeight : previo.top;
    }

    const repinta = (cambio) => { cambio(); acrmWaPintar(); };
    acrmWaListaEnlazar(caja);
    acrmWaFichaEnlazar(caja.querySelector("[data-acrm-wa-ficha]"));
    caja.querySelectorAll("[data-acrm-wa-carpeta]").forEach((boton) => {
      boton.addEventListener("click", () => repinta(() => { acrmWa.carpeta = boton.dataset.acrmWaCarpeta; }));
    });
    caja.querySelectorAll("[data-acrm-wa-estado]").forEach((boton) => {
      boton.addEventListener("click", () => repinta(() => { acrmWa.cerradas = boton.dataset.acrmWaEstado === "cerradas"; }));
    });
    caja.querySelector("[data-acrm-wa-sinresponder]")?.addEventListener("click", () => repinta(() => { acrmWa.sinResponder = !acrmWa.sinResponder; }));
    // Pulsar el color que ya está puesto lo quita: son dos botones sueltos y no un grupo con un
    // «todas», así que apagar el filtro tiene que poder hacerse desde el propio botón.
    caja.querySelectorAll("[data-acrm-wa-semaforo]").forEach((boton) => {
      boton.addEventListener("click", () => repinta(() => {
        const color = boton.dataset.acrmWaSemaforo;
        acrmWa.semaforo = acrmWa.semaforo === color ? "" : color;
      }));
    });
    caja.querySelector("[data-acrm-wa-orden]")?.addEventListener("click", () => repinta(() => { acrmWa.antiguas = !acrmWa.antiguas; }));
    caja.querySelector("[data-acrm-wa-recargar]")?.addEventListener("click", () => { void acrmWaCargar(); });
    caja.querySelector("[data-acrm-wa-avisos]")?.addEventListener("change", (evento) => {
      void acrmAvisosCambiar(evento.target.checked);
    });

    const buscar = caja.querySelector("#acrmWaBuscar");
    buscar?.addEventListener("input", () => {
      acrmWa.busqueda = buscar.value;
      // Solo se repinta la lista: repintar entero quitaría el foco del buscador a cada tecla.
      acrmWaListaRepintar(caja);
    });

    caja.querySelector("[data-acrm-wa-bot]")?.addEventListener("change", async (evento) => {
      const activo = evento.currentTarget.checked;
      const client = ensureSharedPendingClient();
      if (!client) return;
      acrmWa.ocupado = "bot";
      acrmWaPintar();
      try {
        const { error } = await client
          .from("lr_suite_agenda_config")
          .update({ bot_activo: activo, updated_at: new Date().toISOString() })
          .eq("app_id", "lr-suite-agenda");
        if (error) throw error;
        acrmWa.config = { ...(acrmWa.config || {}), bot_activo: activo };
      } catch (error) {
        acrmWa.error = `No se pudo cambiar el asistente: ${error?.message || error}`;
      }
      acrmWa.ocupado = "";
      acrmWaPintar();
    });

    caja.querySelector("[data-acrm-wa-asignar]")?.addEventListener("change", async (evento) => {
      const usuario = evento.currentTarget.value || null;
      const client = ensureSharedPendingClient();
      if (!client || acrmWa.ocupado) return;
      acrmWa.ocupado = "asignar";
      acrmWaPintar();
      try {
        const { error } = await client.rpc("lr_suite_agenda_asignar", { p_wa_id: acrmWa.wa, p_usuario: usuario });
        if (error) throw error;
        const chat = acrmWa.chats.find((c) => c.wa_id === acrmWa.wa);
        if (chat) chat.asignado_a = usuario;
      } catch (error) {
        acrmWa.error = `No se pudo asignar: ${error?.message || error}`;
      }
      acrmWa.ocupado = "";
      acrmWaPintar();
    });

    const notaCampo = caja.querySelector("[data-acrm-wa-nota]");
    caja.querySelector(".acrm-wa-nota")?.addEventListener("toggle", (e) => {
      if (e.currentTarget.open) acrmWa.notaAbierta = acrmWa.wa;
    });
    notaCampo?.addEventListener("input", () => {
      acrmWa.notaBorrador = { wa: acrmWa.wa, texto: notaCampo.value };
      const guardar = caja.querySelector("[data-acrm-wa-nota-guardar]");
      const chat = acrmWa.chats.find((c) => c.wa_id === acrmWa.wa);
      if (guardar) guardar.disabled = notaCampo.value.trim() === (chat?.resumen || "").trim();
    });
    caja.querySelector("[data-acrm-wa-nota-guardar]")?.addEventListener("click", async () => {
      if (acrmWa.ocupado || !notaCampo) return;
      const wa = acrmWa.wa;
      const texto = notaCampo.value.trim();
      acrmWa.ocupado = "nota";
      acrmWaPintar();
      try {
        const salida = await agendaLlamar("nota", { wa_id: wa, texto });
        const chat = acrmWa.chats.find((c) => c.wa_id === wa);
        if (chat) chat.resumen = salida?.texto ?? texto;
        acrmWa.notaBorrador = null;
      } catch (error) {
        acrmWa.error = `No se pudo guardar la nota: ${error?.message || error}`;
      }
      acrmWa.ocupado = "";
      acrmWaPintar();
    });

    caja.querySelector("[data-acrm-wa-tomar]")?.addEventListener("click", async (evento) => {
      const humano = evento.currentTarget.dataset.acrmWaTomar === "humano";
      if (acrmWa.ocupado) return;
      acrmWa.ocupado = "tomar";
      acrmWaPintar();
      try {
        await agendaLlamar("tomar", { wa_id: acrmWa.wa, estado: humano ? "humano" : "bot" });
        const chat = acrmWa.chats.find((c) => c.wa_id === acrmWa.wa);
        if (chat) chat.estado = humano ? "humano" : "bot";
        acrmWa.ocupado = "";
        await acrmWaAbrirChat(acrmWa.wa);
      } catch (error) {
        acrmWa.ocupado = "";
        acrmWa.error = `No se pudo cambiar quién atiende: ${error?.message || error}`;
        acrmWaPintar();
      }
    });

    // Las plantillas se piden solo cuando hacen falta: mientras la ventana esté abierta, la
    // bandeja no gasta una llamada a Meta en algo que nadie va a usar.
    if (acrmWa.wa && acrmWa.mensajes !== null && !acrmWaVentana().abierta && !acrmWa.plantillasPedido) {
      void acrmWaPlantillasCargar();
    }

    caja.querySelector("[data-acrm-wa-plantillas-reintentar]")?.addEventListener("click", () => {
      acrmWa.plantillas = null;
      acrmWaPintar();
      void acrmWaPlantillasCargar(true);
    });

    caja.querySelector("[data-acrm-wa-plantilla]")?.addEventListener("change", (evento) => {
      acrmWa.plantilla = evento.currentTarget.value;
      acrmWa.vars = [];
      acrmWaPintar();
    });

    // Lo escrito se guarda en el estado a cada tecla, no al enviar: cualquier repintado
    // —asignar, tomar la conversación— rehace la caja y si no se perdería.
    caja.querySelectorAll("[data-acrm-wa-var]").forEach((campo) => {
      campo.addEventListener("input", () => {
        acrmWa.vars[Number(campo.dataset.acrmWaVar)] = campo.value;
        const previo = caja.querySelector(".acrm-wa-previo p");
        const elegida = (acrmWa.plantillas || []).find((p) => p.nombre === acrmWa.plantilla);
        if (previo && elegida) previo.textContent = acrmWaPrevio(elegida);
      });
    });

    caja.querySelector("[data-acrm-wa-enviar-plantilla]")?.addEventListener("click", async () => {
      const elegida = (acrmWa.plantillas || []).find((p) => p.nombre === acrmWa.plantilla);
      if (!elegida || acrmWa.ocupado) return;
      const variables = Array.from({ length: elegida.variables }, (_, i) => (acrmWa.vars[i] || "").trim());
      if (variables.some((v) => !v)) {
        acrmWa.error = "Faltan datos de la plantilla: WhatsApp no acepta una variable vacía.";
        acrmWaPintar();
        return;
      }
      acrmWa.ocupado = "plantilla";
      acrmWa.error = "";
      acrmWaPintar();
      try {
        await agendaLlamar("enviar_plantilla", { wa_id: acrmWa.wa, plantilla: elegida.nombre, variables });
        acrmWa.ocupado = "";
        acrmWa.plantilla = "";
        acrmWa.vars = [];
        await acrmWaAbrirChat(acrmWa.wa);
      } catch (error) {
        acrmWa.ocupado = "";
        acrmWa.error = `No se pudo enviar la plantilla: ${error?.message || error}`;
        acrmWaPintar();
      }
    });

    const enviarRespuesta = async () => {
      const texto = (document.getElementById("acrmWaRespuesta")?.value || "").trim();
      const adjunto = acrmWa.adjunto;
      // Con un archivo elegido, el texto es su pie y puede ir vacío. Sin archivo, un mensaje
      // vacío no se envía.
      if ((!texto && !adjunto) || acrmWa.ocupado) return;
      acrmWa.borrador = texto;
      acrmWa.ocupado = "enviar";
      acrmWa.error = "";
      acrmWaPintar();
      try {
        if (adjunto) {
          await agendaLlamar("enviar_media", {
            wa_id: acrmWa.wa,
            nombre: adjunto.nombre,
            mime: adjunto.mime,
            base64: await acrmWaBase64(adjunto.file),
            pie: texto
          });
          acrmWaAdjuntoQuitar();
        } else {
          await agendaLlamar("enviar", { wa_id: acrmWa.wa, texto });
        }
        acrmWa.ocupado = "";
        acrmWa.borrador = "";
        acrmWa.emoji = false;
        await acrmWaAbrirChat(acrmWa.wa);
      } catch (error) {
        acrmWa.ocupado = "";
        acrmWa.error = `No se pudo enviar: ${error?.message || error}`;
        acrmWaPintar();
      }
    };

    caja.querySelector("[data-acrm-wa-enviar]")?.addEventListener("click", () => { void enviarRespuesta(); });
    // Enter envía y Mayús+Enter salta de línea, como en WhatsApp: quien contesta viene de ahí
    // y escribe sin soltar el teclado. isComposing queda fuera a propósito: con los teclados
    // que componen caracteres, ese Enter cierra la palabra y no es un envío.
    caja.querySelector("#acrmWaRespuesta")?.addEventListener("keydown", (evento) => {
      if (evento.key !== "Enter" || evento.shiftKey || evento.isComposing) return;
      evento.preventDefault();
      void enviarRespuesta();
    });
    // Lo escrito se guarda en el estado porque la bandeja se repinta entera: sin esto, abrir
    // el selector de emoji o elegir un archivo borraría el mensaje a medio escribir.
    caja.querySelector("#acrmWaRespuesta")?.addEventListener("input", (evento) => {
      acrmWa.borrador = evento.target.value;
    });

    caja.querySelector("[data-acrm-wa-emoji]")?.addEventListener("click", () => {
      acrmWa.borrador = document.getElementById("acrmWaRespuesta")?.value ?? acrmWa.borrador;
      acrmWa.emoji = !acrmWa.emoji;
      acrmWaPintar();
      document.getElementById("acrmWaRespuesta")?.focus();
    });

    // El emoji entra donde está el cursor, no al final: se escribe «listo 👍 lo vemos» sin
    // tener que recolocar nada a mano.
    caja.querySelectorAll("[data-acrm-wa-emoji-poner]").forEach((boton) =>
      boton.addEventListener("click", () => {
        const area = document.getElementById("acrmWaRespuesta");
        if (!area) return;
        const emoji = boton.dataset.acrmWaEmojiPoner;
        const desde = area.selectionStart ?? area.value.length;
        const hasta = area.selectionEnd ?? area.value.length;
        area.value = `${area.value.slice(0, desde)}${emoji}${area.value.slice(hasta)}`;
        acrmWa.borrador = area.value;
        const cursor = desde + emoji.length;
        area.focus();
        area.setSelectionRange(cursor, cursor);
      })
    );

    caja.querySelector("[data-acrm-wa-adjuntar]")?.addEventListener("click", () => {
      acrmWa.borrador = document.getElementById("acrmWaRespuesta")?.value ?? acrmWa.borrador;
      caja.querySelector("#acrmWaArchivo")?.click();
    });
    caja.querySelector("[data-acrm-wa-adjunto-quitar]")?.addEventListener("click", () => {
      acrmWaAdjuntoQuitar();
      acrmWaPintar();
    });
    caja.querySelector("#acrmWaArchivo")?.addEventListener("change", (evento) => {
      const archivo = evento.target.files?.[0];
      if (!archivo) return;
      acrmWaAdjuntoElegir(archivo);
    });
  }

  function acrmWaAdjuntoQuitar() {
    if (acrmWa.adjunto?.previo) URL.revokeObjectURL(acrmWa.adjunto.previo);
    acrmWa.adjunto = null;
  }

  function acrmWaClaseDeArchivo(mime, nombre) {
    const limpio = (mime || "").toLowerCase().split(";")[0].trim();
    if (limpio === "image/webp") return "sticker";
    if (limpio.startsWith("image/")) return "imagen";
    if (limpio.startsWith("audio/")) return "audio";
    if (limpio.startsWith("video/")) return "video";
    if (limpio) return "documento";
    return /\.(jpe?g|png|gif)$/i.test(nombre || "") ? "imagen" : "documento";
  }

  function acrmWaAdjuntoElegir(archivo) {
    acrmWaAdjuntoQuitar();
    if (archivo.size > ACRM_WA_ADJUNTO_MAX) {
      acrmWa.error = `«${archivo.name}» pesa ${acrmWaPeso(archivo.size)} y el tope son 4 MB. Comprímelo o manda un enlace.`;
      acrmWaPintar();
      return;
    }
    const clase = acrmWaClaseDeArchivo(archivo.type, archivo.name);
    acrmWa.adjunto = {
      file: archivo,
      nombre: archivo.name,
      mime: archivo.type || "application/octet-stream",
      clase,
      peso: acrmWaPeso(archivo.size),
      // La vista previa de la imagen sale de un blob local: no se sube nada hasta que se envía.
      previo: clase === "imagen" || clase === "sticker" ? URL.createObjectURL(archivo) : ""
    };
    acrmWa.error = "";
    acrmWaPintar();
    document.getElementById("acrmWaRespuesta")?.focus();
  }

  // El archivo en base64, que es como lo recibe la Edge Function. Se usa FileReader en vez de
  // recorrer los bytes a mano: con 4 MB, un btoa() por trozos en el hilo principal se nota.
  function acrmWaBase64(archivo) {
    return new Promise((listo, falla) => {
      const lector = new FileReader();
      lector.onerror = () => falla(new Error("No se pudo leer el archivo."));
      lector.onload = () => listo(String(lector.result || "").split(",")[1] || "");
      lector.readAsDataURL(archivo);
    });
  }

  // Entrar en la bandeja. Hasta la cuadragésima segunda tanda esto ALTERNABA, porque la bandeja
  // y la tabla de leads eran dos «div» hermanos dentro del CRM y un botón decidía cuál se veía.
  // Ahora el Agente WhatsApp es un módulo de la barra lateral: quien decide si se entra es ella,
  // y esto solo enciende. Apagar es cosa de shell(), al pintar otro módulo.
  function acrmWaAbrir() {
    acrmWa.abierto = true;
    acrmWaPintar();
    // Siempre se recarga al abrir: la lista se quedaba con lo que había al primer vistazo y un
    // mensaje que llegaba después no subía hasta pulsar Actualizar.
    void acrmWaCargar();
    acrmWaVigilar();
  }

  function acrmWaVigilar() {
    if (panelAcrm.waVigia) return;
    panelAcrm.waVigia = window.setInterval(async () => {
      if (!acrmWa.abierto || document.hidden || acrmWa.cargando) return;
      const client = ensureSharedPendingClient();
      if (!client) return;
      try {
        const { data } = await client
          .from("lr_suite_agenda_conversaciones")
          .select("ultimo_mensaje_at")
          .order("ultimo_mensaje_at", { ascending: false })
          .limit(1);
        const ultimo = data?.[0]?.ultimo_mensaje_at || "";
        const conocido = acrmWa.chats.reduce((m, c) => (c.ultimo_mensaje_at > m ? c.ultimo_mensaje_at : m), "");
        if (ultimo && ultimo > conocido) {
          await acrmWaCargar();
          if (acrmWa.wa) await acrmWaAbrirChat(acrmWa.wa);
        }
      } catch {
        // El siguiente turno lo vuelve a intentar.
      }
    }, 30000);
  }


  const api = {configurar, acrmWa, acrmWaVentana, acrmWaRestan, acrmWaPlantillasCargar, acrmWaEnviarHtml, acrmWaPrevio, acrmWaSinResponder, acrmWaVistosLeer, acrmWaVistosGuardar, acrmWaMarcarVisto, acrmWaNueva, acrmWaCerrada, acrmWaNombre, acrmWaQuien, acrmWaCargar, acrmWaAbrirChat, acrmWaMediaFirmar, acrmWaMediaFirmarDe, acrmWaPeso, acrmWaMediaHtml, acrmWaTextoMsg, acrmWaVisibles, acrmWaCarpetasHtml, acrmWaListaHtml, acrmWaSeleccionados, acrmWaMasivaHtml, acrmWaAccionesHtml, acrmWaNotaHtml, acrmWaFichaCargar, acrmWaFichaLead, acrmWaFichaHtml, acrmWaFichaRepintar, acrmWaChatHtml, acrmWaPanelHtml, acrmWaListaRepintar, acrmWaMasiva, acrmWaListaEnlazar, acrmWaPintar, acrmWaAdjuntoQuitar, acrmWaClaseDeArchivo, acrmWaAdjuntoElegir, acrmWaBase64, acrmWaAbrir, acrmWaVigilar};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRACRMWhatsApp = api;
})(typeof window === 'undefined' ? globalThis : window);
