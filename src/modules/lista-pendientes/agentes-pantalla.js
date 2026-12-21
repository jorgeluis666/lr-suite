(function (root) {
  'use strict';

  // La pantalla de agentes: todo lo que dibuja. La lista, la ficha, los permisos, los recursos, el
  // gasto, y la sección entera de WhatsApp —cola de revisión, criterio, conocimiento, estándares,
  // módulos, medidas, registro—. Salió del index.html sin tocar una sola línea de su cuerpo.
  //
  // Es la octava tanda, y la hizo posible la séptima. Hasta que los 41 «let agentes*» pasaron a ser
  // el objeto «panelAgentes», esto no podía salir: son «let» que se reasignan, y el index los
  // recupera por desestructuración, así que su copia se habría quedado congelada. La pantalla
  // enseñaría datos viejos sin que fallara nada. Ahora el objeto viaja por referencia.
  //
  // 1.777 líneas por trece inyecciones: la mejor proporción del proyecto. Se cerró con los tres
  // cortes de herramientas/cerrar-grupo.cjs, y lo que quedó fuera es lo que carga y guarda
  // (agentesCargar, agentesCargarFicha, agentesEscribir, agentesPanelHtml…), que llama a render.
  // Esto es solo el dibujo. Ver MODULARIDAD.md.
  //
  // Recibe 13 nombres: el objeto de estado, tres ayudantes del marco y nueve constantes de
  // arranque. Ningún «let» vivo, a propósito.

  // DEPENDENCIAS IMPLÍCITAS — 5 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 3 módulos:
  //   LRFormato  escapeHtml (122 veces), fmtNumber (44 veces), fmtDateTime (7 veces)
  //   LRIconos   icons
  //   LRFechas   monthLabelFor

  let panelAgentes = {};
  let AGENTES_NOMBRES = [];
  let AGENTES_FOTOS = [];
  let badge = () => "";
  let AGENTES_TIPOS = [];
  let AGENTES_WA = [];
  let agendaTexto = () => {};
  let AGENTES_WA_MODULOS = [];
  let AGENTES_WA_REGLAS_TOPE = [];
  let AGENTES_WA_TRASPASO = [];
  let AGENTES_WA_TIPOS = [];
  let agendaBadgeVeredicto = () => {};
  let AGENTES_HERRAMIENTAS = [];

  function configurar(deps) {
    if (deps.panelAgentes !== undefined) panelAgentes = deps.panelAgentes;
    if (deps.AGENTES_NOMBRES !== undefined) AGENTES_NOMBRES = deps.AGENTES_NOMBRES;
    if (deps.AGENTES_FOTOS !== undefined) AGENTES_FOTOS = deps.AGENTES_FOTOS;
    if (deps.badge !== undefined) badge = deps.badge;
    if (deps.AGENTES_TIPOS !== undefined) AGENTES_TIPOS = deps.AGENTES_TIPOS;
    if (deps.AGENTES_WA !== undefined) AGENTES_WA = deps.AGENTES_WA;
    if (deps.agendaTexto !== undefined) agendaTexto = deps.agendaTexto;
    if (deps.AGENTES_WA_MODULOS !== undefined) AGENTES_WA_MODULOS = deps.AGENTES_WA_MODULOS;
    if (deps.AGENTES_WA_REGLAS_TOPE !== undefined) AGENTES_WA_REGLAS_TOPE = deps.AGENTES_WA_REGLAS_TOPE;
    if (deps.AGENTES_WA_TRASPASO !== undefined) AGENTES_WA_TRASPASO = deps.AGENTES_WA_TRASPASO;
    if (deps.AGENTES_WA_TIPOS !== undefined) AGENTES_WA_TIPOS = deps.AGENTES_WA_TIPOS;
    if (deps.agendaBadgeVeredicto !== undefined) agendaBadgeVeredicto = deps.agendaBadgeVeredicto;
    if (deps.AGENTES_HERRAMIENTAS !== undefined) AGENTES_HERRAMIENTAS = deps.AGENTES_HERRAMIENTAS;
  }

  // Dólares, que es la moneda en la que cobra Anthropic. Con cuatro decimales mientras sea
  // calderilla: a dos, media semana del agente de Pendientes se leería como «$0.00».
  function agentesUsd(valor) {
    const numero = Number(valor) || 0;
    const decimales = Math.abs(numero) >= 10 ? 2 : 4;
    return `$${numero.toFixed(decimales)}`;
  }

  // En pantalla todos se llaman «Agente algo»: en el catálogo el nombre es solo el oficio
  // —«Pendientes», «CRM · Supervisor»— y suelto se confunde con el módulo que lleva ese nombre.
  function agentesRotulo(nombre) {
    const limpio = String(nombre || "").trim();
    if (!limpio) return "Agente";
    return /^agente\b/i.test(limpio) ? limpio : `Agente ${limpio}`;
  }

  function agentesNombre(clave) {
    const ficha = (panelAgentes.panel?.agentes || []).find((fila) => fila.clave === clave);
    return agentesRotulo(ficha?.nombre || AGENTES_NOMBRES[clave] || String(clave || ""));
  }

  function agentesFila(clave) {
    return (panelAgentes.panel?.agentes || []).find((fila) => fila.clave === clave) || null;
  }

  // PGRST202 es «esa función no existe»: casi siempre significa que la migración todavía no se
  // pegó en el editor SQL. Decirlo con nombre ahorra ir a buscar el fallo a la consola.
  function agentesMotivo(error, encabezado) {
    if (error?.code === "PGRST202") {
      return "Falta aplicar la migración del catálogo de agentes (supabase/migrations/20261112093000_agentes_catalogo.sql) en el editor SQL de Supabase.";
    }
    return `${encabezado}: ${error?.message || error}`;
  }

  // ── El registro de una conversación ──────────────────────────────────
  // Lo que pasó, en orden: lo que escribió el cliente, lo que el filtro aprobó o frenó, lo
  // que salió, la cita si la hubo y los errores. Sale de cinco tablas que ya se escriben
  // solas; aquí no se guarda nada nuevo.
  //
  // Dos cosas que no se pueden mostrar porque hoy nadie las anota: qué herramienta usó el
  // asistente en cada turno y con qué parámetros —solo quedan las que fallan— y la intención
  // que le leyó al mensaje. Para tenerlas hay que anotarlas en la Edge Function.
  //
  // Los errores del modelo, del filtro y del calendario se anotan sin número de teléfono, así
  // que no se pueden atar a una conversación: van aparte, al final, para que no se escondan.
  // ── Cómo le va ───────────────────────────────────────────────────────
  // Las cuentas que el documento de referencia pide y el panel no tenía: cuántas
  // conversaciones hubo, cuántas acabaron en cita, cuántas se derivaron, cuántas se quedaron
  // sin respuesta, y cuánto tarda en contestar.
  //
  // No se calcula una «tasa de resolución» de una cifra porque no está definido qué cuenta
  // como resuelto: se enseña el desenlace de cada conversación y que cada quien saque la
  // cuenta que le importe. Y se mide con nuestras propias tablas, sin pedirle nada a Meta.
  async function agentesWaMedir(client) {
    const desde = new Date(Date.now() - panelAgentes.dias * 86400000).toISOString();
    const mes = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    try {
      const [mensajes, citas, derivaciones, enviadosMes] = await Promise.all([
        client
          .from("lr_suite_agenda_mensajes")
          .select("wa_id, rol, creado_at")
          .gte("creado_at", desde)
          .order("creado_at", { ascending: true })
          .limit(2000),
        client
          // Esta tabla es la única de la Agenda cuya columna se llama created_at, en inglés.
          // Pedirla como «creado_at», igual que las demás, devolvía un error y dejaba «Cómo le
          // va» sin ninguna cuenta.
          .from("lr_suite_agenda_citas")
          .select("wa_id, created_at")
          .eq("origen", "asistente")
          .gte("created_at", desde),
        client
          .from("lr_suite_agenda_solicitudes")
          .select("wa_id, detalle, creado_at")
          .gte("creado_at", desde),
        // Lo que Meta cuenta para cobrar es lo que sale, no lo que entra.
        client
          .from("lr_suite_agenda_mensajes")
          .select("id", { count: "exact", head: true })
          .neq("rol", "cliente")
          .gte("creado_at", mes)
      ]);
      for (const lectura of [mensajes, citas, derivaciones, enviadosMes]) {
        if (lectura.error) throw lectura.error;
      }

      return agentesWaCuentas(
        mensajes.data || [],
        citas.data || [],
        derivaciones.data || [],
        Number(enviadosMes.count || 0)
      );
    } catch (error) {
      return { error: error?.message || String(error) };
    }
  }

  // Aparte de la lectura para poder comprobarla sin base de datos: entran filas, salen
  // cuentas. Los mensajes tienen que venir ordenados por fecha.
  function agentesWaCuentas(mensajes, citas, derivaciones, enviadosMes) {
    const porChat = new Map();
    for (const m of mensajes) {
      if (!porChat.has(m.wa_id)) porChat.set(m.wa_id, []);
      porChat.get(m.wa_id).push(m);
    }

    // Primera respuesta: por cada tanda de mensajes del cliente, cuánto tardó en salir la
    // respuesta. Si una tanda se queda sin contestar al final del hilo, esa conversación
    // cuenta como colgada.
    const esperas = [];
    let sinRespuesta = 0;
    for (const hilo of porChat.values()) {
      let pendienteDesde = null;
      for (const m of hilo) {
        if (m.rol === "cliente") {
          if (pendienteDesde === null) pendienteDesde = Date.parse(m.creado_at);
        } else if (pendienteDesde !== null) {
          esperas.push(Date.parse(m.creado_at) - pendienteDesde);
          pendienteDesde = null;
        }
      }
      if (pendienteDesde !== null) sinRespuesta += 1;
    }
    esperas.sort((a, b) => a - b);

    const transferidas = new Set(
      derivaciones
        .filter((s) => /transferid/i.test(String(s.detalle || "")))
        .map((s) => s.wa_id)
    );

    return {
      dias: panelAgentes.dias,
      conversaciones: porChat.size,
      conCita: new Set(citas.map((c) => c.wa_id)).size,
      derivadas: transferidas.size,
      sinRespuesta,
      solicitudes: derivaciones.length,
      medianaMs: esperas.length ? esperas[Math.floor(esperas.length / 2)] : null,
      enviadosMes
    };
  }

  function agentesWaMedidasHtml() {
    const m = panelAgentes.waMedidas;
    if (!m) return "";
    if (m.error) {
      return `<div class="panel"><p class="empty">No se pudieron calcular las cuentas: ${escapeHtml(m.error)}</p></div>`;
    }
    const espera = m.medianaMs === null
      ? "—"
      : m.medianaMs < 60000
        ? `${Math.max(1, Math.round(m.medianaMs / 1000))} s`
        : `${Math.round(m.medianaMs / 60000)} min`;
    const cifras = [
      [fmtNumber(m.conversaciones), "Conversaciones"],
      [fmtNumber(m.conCita), "Acabaron en cita"],
      [fmtNumber(m.derivadas), "Pasaron al equipo"],
      [fmtNumber(m.sinRespuesta), "Sin contestar"],
      [espera, "Tarda en responder"]
    ];
    const gratis = 1000;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Cómo le va</strong>
          <p class="small">
            Últimos ${escapeHtml(String(m.dias))} días. «Sin contestar» son las conversaciones
            cuyo último mensaje es del cliente: o se derivaron y nadie respondió todavía, o el
            envío falló. No se calcula una tasa de resolución porque no está definido qué
            cuenta como resuelta; esto es el desenlace, en crudo.
          </p>
        </div>
        <div class="agentes-grafico-ficha">
          <span class="agentes-fila-kpis">
            ${cifras.map(([valor, rotulo]) => `
              <span class="agentes-cifra"><strong>${escapeHtml(String(valor))}</strong><span>${escapeHtml(rotulo)}</span></span>
            `).join("")}
          </span>
        </div>
        <p class="agentes-nota">
          Este mes salieron ${fmtNumber(m.enviadosMes)} mensajes del número de la agencia.
          Desde octubre de 2026 Meta cobra los mensajes de servicio pasados los primeros
          ${fmtNumber(gratis)} de cada mes por número, a la tarifa de utilidad del país, así
          que ${m.enviadosMes >= gratis
            ? "este mes ya se pasó del tramo gratis: lo que cueste hay que confirmarlo en la facturación de Meta."
            : `quedan ${fmtNumber(gratis - m.enviadosMes)} antes de que empiece a costar.`}
          Esta cuenta es nuestra, no la de Meta: sirve para saber por dónde va, no para cuadrar la factura.
        </p>
      </div>
    `;
  }

  // Las cinco tablas en una sola línea de tiempo, de lo más viejo a lo más nuevo.
  function agentesWaEventos({ mensajes, revisiones, bitacora, citas, solicitudes }) {
    const eventos = [];
    for (const m of mensajes) {
      eventos.push({
        cuando: m.creado_at,
        quien: m.rol === "cliente" ? "Cliente" : m.rol === "equipo" ? (m.enviado_por || "Equipo") : "Asistente",
        tono: m.rol === "cliente" ? "sky" : m.rol === "equipo" ? "amber" : "",
        que: m.texto || ""
      });
    }
    for (const r of revisiones) {
      const observaciones = Array.isArray(r.observaciones) ? r.observaciones : [];
      const reescrito = r.borrador && r.enviado && r.borrador !== r.enviado;
      eventos.push({
        cuando: r.creado_at,
        quien: "Filtro",
        tono: r.veredicto === "frenado" ? "rose" : observaciones.length || reescrito ? "amber" : "green",
        que: [
          `${r.veredicto === "frenado" ? "Frenado" : "Aprobado"} en ${fmtNumber(Number(r.intentos || 1))} ${Number(r.intentos) === 1 ? "intento" : "intentos"}${reescrito ? ", con el borrador reescrito" : ""}.`,
          observaciones.length ? observaciones.join(" · ") : ""
        ].filter(Boolean).join(" ")
      });
    }
    for (const c of citas) {
      eventos.push({
        cuando: c.created_at || c.inicio,
        quien: "Cita",
        tono: c.estado === "confirmada" ? "green" : "amber",
        que: `${String(c.tipo || "reunión")} · ${fmtDateTime(c.inicio)} · ${c.estado}${c.google_event_id ? " · en el calendario de Google" : " · sin evento en Google"}`
      });
    }
    for (const s of solicitudes) {
      eventos.push({
        cuando: s.creado_at,
        quien: "Solicitud",
        tono: s.estado === "abierta" ? "amber" : "",
        que: `${s.tipo}: ${s.detalle || ""}`
      });
    }
    for (const l of bitacora) {
      // «respondido» ya se ve en el mensaje y en el filtro: repetirlo solo alarga la lista.
      if (l.nivel === "info" && l.evento === "respondido") continue;
      const detalle = l.detalle && typeof l.detalle === "object"
        ? Object.entries(l.detalle).map(([k, v]) => `${k}: ${String(v)}`).join(" · ")
        : "";
      // Las llamadas a herramientas se anotan como «herramienta ver_huecos»: se sacan del
      // montón para que la línea de tiempo enseñe lo que el asistente hizo, no solo lo que dijo.
      const esHerramienta = l.nivel === "info" && String(l.evento || "").startsWith("herramienta ");
      eventos.push({
        cuando: l.creado_at,
        quien: l.nivel === "error" ? `Error · ${l.origen}` : esHerramienta ? "Herramienta" : l.origen,
        tono: l.nivel === "error" ? "rose" : esHerramienta ? "sky" : "",
        que: [esHerramienta ? String(l.evento).replace(/^herramienta /, "") : l.evento, detalle].filter(Boolean).join(" — ")
      });
    }
    return eventos
      .filter((evento) => evento.cuando)
      .sort((a, b) => Date.parse(a.cuando) - Date.parse(b.cuando));
  }

  // ── La lista ─────────────────────────────────────────────────────────
  function agentesDelMes(datos) {
    const hoy = String(datos?.hoy || "");
    const mes = hoy.slice(0, 7);
    const dias = Array.isArray(datos?.por_dia) ? datos.por_dia : [];
    const delMes = mes ? dias.filter((fila) => String(fila.dia || "").startsWith(mes)) : [];
    return {
      mes,
      completo: dias.length > 0 && String(dias[0].dia || "") <= `${mes}-01`,
      costo: delMes.reduce((suma, fila) => suma + Number(fila.costo || 0), 0),
      llamadas: delMes.reduce((suma, fila) => suma + Number(fila.llamadas || 0), 0),
      hoy: dias.find((fila) => String(fila.dia) === hoy) || null
    };
  }

  // 227.571 ocupa el doble que 228k y dice lo mismo cuando lo que se mira es el orden de
  // magnitud. Las cifras exactas siguen estando en la ficha de cada agente.
  function agentesCorto(valor) {
    const numero = Number(valor) || 0;
    if (numero >= 1000000) return `${(numero / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
    if (numero >= 1000) return `${(numero / 1000).toFixed(numero >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
    return fmtNumber(numero);
  }

  // La tira de arriba: cuatro cifras en una línea. Antes eran cuatro tarjetas del alto de una
  // tarjeta de KPI y empujaban a los agentes —que son lo que se viene a ver— fuera de la
  // primera pantalla.
  function agentesResumenHtml(datos) {
    const total = datos?.total || {};
    const mes = agentesDelMes(datos);
    const llamadas = Number(total.llamadas || 0);
    const medio = llamadas ? Number(total.costo || 0) / llamadas : 0;
    const tokens = Number(total.entrada || 0) + Number(total.salida || 0) + Number(total.cache_lee || 0);
    const agentes = Array.isArray(datos?.agentes) ? datos.agentes : [];
    const cifras = [
      ["Gasto del mes", agentesUsd(mes.costo), mes.completo ? monthLabelFor(mes.mes) : `últimos ${datos?.dias || panelAgentes.dias} días`],
      ["Hoy", agentesUsd(mes.hoy?.costo || 0), `${fmtNumber(Number(mes.hoy?.llamadas || 0))} llamadas`],
      ["Costo medio", llamadas ? agentesUsd(medio) : "—", `${fmtNumber(llamadas)} llamadas`],
      ["Tokens", agentesCorto(tokens), `${agentesCorto(Number(total.entrada || 0))} entrada`],
      ["Agentes", `${fmtNumber(agentes.filter((fila) => fila.activo).length)}`, `${fmtNumber(agentes.filter((fila) => Number(fila.llamadas) > 0).length)} con actividad`]
    ];
    return `
      <div class="panel agentes-resumen">
        ${cifras
          .map(
            ([rotulo, valor, pie]) => `
              <div class="agentes-resumen-dato">
                <span class="agentes-resumen-rotulo">${escapeHtml(rotulo)}</span>
                <strong>${escapeHtml(valor)}</strong>
                <span class="agentes-resumen-pie">${escapeHtml(pie)}</span>
              </div>
            `
          )
          .join("")}
      </div>
    `;
  }

  // Lo que hay que mirar de un agente sin abrirlo. El orden importa: primero lo que está mal.
  function agentesAlertas(fila) {
    const alertas = [];
    if (fila.sin_ficha) alertas.push(["Sin ficha", "amber"]);
    if (!fila.sin_ficha && !fila.activo) alertas.push(["Apagado", ""]);
    if (fila.modelo && fila.modelo_real && fila.modelo !== fila.modelo_real) {
      alertas.push(["Modelo cambiado", "amber"]);
    }
    const reciente = Number(fila.costo_reciente || 0);
    const previo = Number(fila.costo_previo || 0);
    if (previo > 0 && reciente > previo * 1.5) alertas.push(["Gasto al alza", "amber"]);
    if (previo > 0 && reciente === 0) alertas.push(["Se quedó callado", "amber"]);
    // 8.000 caracteres son unos 2.000 tokens pegados a cada mensaje de cada conversación.
    if (Number(fila.caracteres || 0) > 8000) alertas.push(["Material pesado", "amber"]);
    if (!Number(fila.llamadas || 0) && fila.activo && !fila.sin_ficha) alertas.push(["Sin uso", ""]);
    if (!alertas.length) alertas.push(["Al día", "green"]);
    // Va después de «Al día» a propósito: no es que algo ande mal en el agente, es que esa cifra
    // no se puede leer como las demás.
    //
    // Antes esto decía «Costo sin tarifa» y solo miraba la clave «voz», porque Gemini no estaba
    // en la tabla de precios y su costo se anotaba en cero adrede. Desde que la tarifa está
    // puesta, ese aviso sería falso: avisar de un problema resuelto gasta la credibilidad de
    // todos los avisos del panel, no solo de este.
    //
    // Lo que queda por avisar es el caso que el cálculo hace posible: **hubo llamadas y el costo
    // salió cero**. Con tarifa, eso solo pasa si el proveedor no devolvió el consumo, y entonces
    // el cero de la fila es indistinguible de una llamada baratísima. Y ya no es cosa de un
    // agente ni de una clave: le puede pasar a cualquiera que llame a cualquier proveedor, así
    // que se mira la cifra y no el nombre. Es lo que el comentario viejo dejaba dicho que había
    // que hacer el día que hubiera más de un proveedor.
    if (Number(fila.llamadas || 0) && reciente + previo === 0) alertas.push(["Costo incompleto", ""]);
    return alertas;
  }

  // La rayita de gasto de un agente: una barra por día del periodo, con los días sin gasto en
  // gris. Sin los huecos, tres días callado se verían como tres días de trabajo seguidos.
  function agentesRayitaHtml(serie, datos, clase = "agentes-rayita") {
    const dias = Number(datos?.dias || panelAgentes.dias);
    const porDia = new Map((Array.isArray(serie) ? serie : []).map((fila) => [String(fila.dia), fila]));
    const hoy = new Date(`${String(datos?.hoy || "")}T12:00:00`);
    if (Number.isNaN(hoy.getTime())) return "";

    const columnas = [];
    for (let atras = dias - 1; atras >= 0; atras -= 1) {
      const fecha = new Date(hoy.getTime());
      fecha.setDate(fecha.getDate() - atras);
      const clave = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;
      const dato = porDia.get(clave);
      columnas.push({ clave, costo: Number(dato?.costo || 0), llamadas: Number(dato?.llamadas || 0) });
    }
    const techo = Math.max(...columnas.map((columna) => columna.costo), 0);
    // Un agente que no gastó nada en el periodo no dibuja nada: treinta barras vacías eran la
    // raya ploma que cruzaba su fila y no decían más que el «0» que ya está al lado.
    if (!techo) return "";
    return `
      <span class="${clase}">
        ${columnas
          .map(
            (columna) => `
              <span class="agentes-rayita-barra ${columna.costo ? "" : "vacio"}"
                    style="height:${techo && columna.costo ? Math.max(8, Math.round((columna.costo / techo) * 100)) : 6}%"
                    title="${escapeHtml(`${columna.clave}: ${agentesUsd(columna.costo)} · ${columna.llamadas} ${columna.llamadas === 1 ? "llamada" : "llamadas"}`)}"></span>
            `
          )
          .join("")}
      </span>
    `;
  }

  // Una fila por agente, de lado a lado: quién es y cómo está configurado, su gasto dibujado,
  // sus cifras y sus alertas. Es un <button> para abrirlo con el teclado, así que por dentro
  // solo van spans: un <div> dentro de un botón no es HTML válido.
  function agentesFilaHtml(fila, datos) {
    const config = [
      fila.donde,
      fila.funcion,
      fila.modelo_real || fila.modelo,
      fila.esfuerzo ? `esfuerzo ${fila.esfuerzo}` : "",
      fila.tiene_marco ? "con marco" : "sin marco",
      // «sin material» decía que el agente no sabe nada, y no es lo mismo: esto cuenta los
      // documentos pegados a su ficha. El asistente de WhatsApp tiene su conocimiento en otra
      // tabla y aparecía aquí como vacío teniendo decenas de piezas cargadas.
      Number(fila.recursos_activos || 0)
        ? `${fmtNumber(Number(fila.recursos_activos))} ${Number(fila.recursos_activos) === 1 ? "documento" : "documentos"} · ${agentesCorto(Number(fila.caracteres || 0))} caracteres`
        : "sin documentos propios"
    ].filter(Boolean);

    const foto = AGENTES_FOTOS[fila.clave] || "";
    const rayita = agentesRayitaHtml(fila.por_dia, datos);
    const llamadas = Number(fila.llamadas || 0);
    const medio = llamadas ? Number(fila.costo || 0) / llamadas : 0;
    const indicadores = [
      [agentesUsd(fila.costo), "Gasto"],
      [fmtNumber(llamadas), "Llamadas"],
      [llamadas ? agentesUsd(medio) : "—", "Medio"],
      [agentesCorto(Number(fila.entrada || 0) + Number(fila.salida || 0) + Number(fila.cache_lee || 0)), "Tokens"]
    ];

    // La fila era un <button> entero y por eso no podía llevar el de Configuración dentro:
    // un botón no admite otro botón. Ahora es un <div> que sigue abriendo al tocarlo, con el
    // botón de verdad —el que alcanza el teclado— al final de la fila.
    return `
      <div class="agentes-fila ${fila.activo ? "" : "apagado"}" data-agentes-abrir="${escapeHtml(fila.clave)}">
        <span class="agentes-fila-foto">${foto ? `<img src="assets/agentes/${escapeHtml(foto)}" alt="" loading="lazy" />` : ""}</span>
        <span class="agentes-fila-quien">
          <span class="agentes-fila-nombre">${escapeHtml(agentesRotulo(fila.nombre || fila.clave))}</span>
          ${fila.rol ? `<span class="agentes-fila-rol">${escapeHtml(fila.rol)}</span>` : ""}
          <span class="agentes-fila-config">${escapeHtml(config.join(" · "))}</span>
        </span>
        <span class="agentes-fila-grafico">
          ${rayita}
          ${rayita ? `<span class="agentes-fila-pie">Gasto · ${escapeHtml(String(datos?.dias || panelAgentes.dias))} días</span>` : ""}
        </span>
        <span class="agentes-fila-kpis">
          ${indicadores
            .map(
              ([valor, rotulo]) => `
                <span class="agentes-cifra"><strong>${escapeHtml(valor)}</strong><span>${escapeHtml(rotulo)}</span></span>
              `
            )
            .join("")}
        </span>
        <span class="agentes-fila-alertas">
          ${fila.sin_ficha
            ? ""
            : `<button class="agentes-switch" type="button" role="switch"
                 aria-checked="${fila.activo ? "true" : "false"}"
                 aria-label="${fila.activo ? "Apagar" : "Encender"} ${escapeHtml(fila.nombre || fila.clave)}"
                 title="${fila.activo ? "Encendido. Tócalo para apagarlo." : "Apagado: no corre aunque lo llamen."}"
                 data-agentes-encender="${escapeHtml(fila.clave)}"
                 data-valor="${fila.activo ? "off" : "on"}"
                 ${panelAgentes.ocupado === `encender:${fila.clave}` ? "disabled" : ""}></button>`}
          <button class="btn compacto" type="button" data-agentes-abrir="${escapeHtml(fila.clave)}">Configuración</button>
          ${agentesAlertas(fila)
            .map(([texto, tono]) => badge(texto, tono))
            .join("")}
          <span class="agentes-fila-cuando">${escapeHtml(fila.ultimo ? fmtDateTime(fila.ultimo) : "nunca")}</span>
        </span>
      </div>
    `;
  }

  function agentesListaHtml(datos) {
    const filas = Array.isArray(datos?.agentes) ? datos.agentes : [];
    if (!filas.length) {
      return `
        <div class="panel">
          <div class="panel-head"><strong>Agentes</strong></div>
          <div class="empty"><p>El catálogo está vacío. Aplica la migración o añade el primero con el botón de arriba.</p></div>
        </div>
      `;
    }
    return `
      <div class="panel agentes-panel-lista">
        <div class="panel-head">
          <strong>Agentes</strong>
          <p class="small">Toca Configuración —o la fila entera— para abrir sus reglas, su conocimiento y lo que puede hacer. El modelo es el de su última llamada: lo que está corriendo de verdad, no lo que diga un secreto.</p>
        </div>
        <div class="agentes-filas">
          ${filas.map((fila) => agentesFilaHtml(fila, datos)).join("")}
        </div>
        <p class="agentes-nota">
          El costo lleva dentro los tokens y las búsquedas web ($10 por cada 1.000), y también
          las notas de voz, que las oye Gemini y no Anthropic. No lleva la ejecución de código:
          esa se cobra por tiempo de contenedor, con 1.550 horas gratis al mes, así que se cuenta
          pero no se suma para no inflar la cifra. Todas estas cifras salen de las listas de
          precios que publican los proveedores, no de la factura: sirven para comparar agentes y
          ver tendencias, no para cuadrar lo que llega a cobro. Si una fila tiene llamadas y el
          costo sale cero, va marcada «Costo incompleto»: significa que el proveedor no devolvió
          el consumo de esa llamada, no que fuera gratis. «Gasto al alza» compara la segunda
          mitad del periodo con la primera.
        </p>
      </div>
    `;
  }

  function agentesPorPersonaHtml(datos) {
    const filas = Array.isArray(datos?.por_persona) ? datos.por_persona : [];
    if (!filas.length) return "";
    return `
      <div class="panel">
        <div class="panel-head"><strong>Por persona</strong></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Quién</th>
                <th class="right">Llamadas</th>
                <th class="right">Costo</th>
              </tr>
            </thead>
            <tbody>
              ${filas
                .map(
                  (fila) => `
                    <tr>
                      <td>${escapeHtml(String(fila.usuario || "sin usuario"))}</td>
                      <td class="right">${fmtNumber(Number(fila.llamadas || 0))}</td>
                      <td class="right">${escapeHtml(agentesUsd(fila.costo))}</td>
                    </tr>
                  `
                )
                .join("")}
            </tbody>
          </table>
        </div>
        <p class="agentes-nota">
          «Sin usuario» es el asistente de WhatsApp: del otro lado escribe un prospecto, no
          alguien de la agencia.
        </p>
      </div>
    `;
  }

  // La serie del conjunto, debajo de los agentes.
  function agentesPorDiaHtml(datos) {
    const dias = Number(datos?.dias || panelAgentes.dias);
    const porDia = new Map((Array.isArray(datos?.por_dia) ? datos.por_dia : []).map((fila) => [String(fila.dia), fila]));
    const hoy = new Date(`${String(datos?.hoy || "")}T12:00:00`);
    if (Number.isNaN(hoy.getTime())) return "";

    const columnas = [];
    for (let atras = dias - 1; atras >= 0; atras -= 1) {
      const fecha = new Date(hoy.getTime());
      fecha.setDate(fecha.getDate() - atras);
      const clave = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;
      const fila = porDia.get(clave);
      columnas.push({ clave, dia: fecha.getDate(), costo: Number(fila?.costo || 0), llamadas: Number(fila?.llamadas || 0) });
    }

    const techo = Math.max(...columnas.map((columna) => columna.costo), 0);
    if (!techo) return "";

    const cada = dias <= 7 ? 1 : dias <= 31 ? 5 : 15;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Día a día, todos juntos</strong>
          <p class="small">Costo por día, en dólares. El día más alto del periodo fue ${escapeHtml(agentesUsd(techo))}.</p>
        </div>
        <div class="agentes-dias">
          ${columnas
            .map(
              (columna, indice) => `
                <div class="agentes-dia ${columna.costo ? "" : "vacio"}" title="${escapeHtml(`${columna.clave}: ${agentesUsd(columna.costo)} · ${columna.llamadas} ${columna.llamadas === 1 ? "llamada" : "llamadas"}`)}">
                  <div class="agentes-dia-barra" style="height:${columna.costo ? Math.max(2, Math.round((columna.costo / techo) * 100)) : 2}%"></div>
                  <div class="agentes-dia-pie">${indice % cada === 0 || indice === columnas.length - 1 ? columna.dia : "&nbsp;"}</div>
                </div>
              `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  // Alta de un agente en el catálogo. Hace falta cuando se crea una Edge Function nueva: la
  // clave tiene que ser la misma que esa función escriba en el registro de uso, o el gasto
  // aparecerá suelto, marcado como «sin ficha».
  function agentesAltaHtml() {
    if (!panelAgentes.nuevoAgente) return "";
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Registrar un agente que ya existe</strong>
          <p class="small">
            Esto no crea ningún agente: anota en el catálogo uno que ya corre, para poder verle
            el gasto y cargarle material. La clave tiene que ser exactamente la que su Edge
            Function pasa a registrarUso(); si no coincide, el gasto no se le atribuye y la
            ficha se queda vacía.
          </p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field">
            <span>Clave</span>
            <input class="agenda-input" type="text" data-agentes-alta="clave" placeholder="cotizaciones" value="${escapeHtml(panelAgentes.altaSugerida.clave || '')}" />
          </label>
          <label class="agenda-field">
            <span>Nombre</span>
            <input class="agenda-input" type="text" data-agentes-alta="nombre" placeholder="Agente de cotizaciones" value="${escapeHtml(panelAgentes.altaSugerida.nombre || '')}" />
          </label>
          <label class="agenda-field">
            <span>Dónde vive</span>
            <input class="agenda-input" type="text" data-agentes-alta="donde" placeholder="Módulo Cotizaciones" value="${escapeHtml(panelAgentes.altaSugerida.donde || '')}" />
          </label>
          <label class="agenda-field">
            <span>Edge Function</span>
            <input class="agenda-input" type="text" data-agentes-alta="funcion" placeholder="cotizaciones-agente" value="${escapeHtml(panelAgentes.altaSugerida.funcion || '')}" />
          </label>
          <label class="agenda-field">
            <span>Modelo declarado</span>
            <input class="agenda-input" type="text" data-agentes-alta="modelo" placeholder="claude-sonnet-5-5" />
          </label>
          <label class="agenda-field ancho">
            <span>Qué hace</span>
            <textarea class="agenda-area" data-agentes-alta="rol" placeholder="Una línea: qué resuelve este agente.">${escapeHtml(panelAgentes.altaSugerida.rol || '')}</textarea>
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-crear ${panelAgentes.ocupado === "alta" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "alta" ? "Guardando…" : "Añadir al catálogo"}
            </button>
            <button class="btn" type="button" data-agentes-cancelar-alta>Cancelar</button>
          </div>
        </div>
      </div>
    `;
  }

  function agentesRecursoHtml(recurso) {
    const tipo = AGENTES_TIPOS.find(([clave]) => clave === recurso.tipo);
    const ocupado = panelAgentes.ocupado === `recurso:${recurso.id}`;
    return `
      <article class="agentes-recurso ${recurso.activo ? "" : "apagado"}" data-agentes-recurso="${recurso.id}">
        <div class="agentes-recurso-cabecera">
          <span class="agentes-chips">
            ${badge(tipo ? tipo[1] : recurso.tipo, recurso.tipo === "prompt" ? "sky" : "")}
            ${recurso.activo ? "" : badge("Apagado")}
            ${Number(recurso.contenido?.length || 0) ? `<span class="small muted">${fmtNumber(recurso.contenido.length)} caracteres</span>` : ""}
          </span>
          <div class="agentes-acciones">
            <button class="btn" type="button" data-agentes-recurso-accion="alternar" data-id="${recurso.id}" ${ocupado ? "disabled" : ""}>
              ${recurso.activo ? "Apagar" : "Encender"}
            </button>
            <button class="btn" type="button" data-agentes-recurso-accion="borrar" data-id="${recurso.id}" ${ocupado ? "disabled" : ""}>Borrar</button>
          </div>
        </div>
        <label class="agenda-field">
          <span>Título</span>
          <input class="agenda-input" type="text" data-agentes-recurso-campo="titulo" value="${escapeHtml(recurso.titulo || "")}" />
        </label>
        ${recurso.tipo === "prompt"
          ? ""
          : `<label class="agenda-field">
               <span>URL</span>
               <input class="agenda-input" type="url" data-agentes-recurso-campo="url" value="${escapeHtml(recurso.url || "")}" placeholder="https://" />
             </label>`}
        ${recurso.tipo === "enlace"
          ? `<label class="agenda-field">
               <span>Para qué sirve</span>
               <input class="agenda-input" type="text" data-agentes-recurso-campo="contenido" value="${escapeHtml(recurso.contenido || "")}" />
             </label>`
          : `<label class="agenda-field">
               <span>${recurso.tipo === "prompt" ? "Instrucciones" : "Texto del documento"}</span>
               <textarea class="agenda-area agentes-area-larga" data-agentes-recurso-campo="contenido">${escapeHtml(recurso.contenido || "")}</textarea>
             </label>`}
        <div class="agentes-acciones">
          <button class="btn primary" type="button" data-agentes-recurso-accion="editar" data-id="${recurso.id}" ${ocupado ? "disabled" : ""}>
            ${ocupado ? "Guardando…" : "Guardar"}
          </button>
          ${recurso.actualizado_por ? `<span class="small muted">${escapeHtml(recurso.actualizado_por)} · ${escapeHtml(fmtDateTime(recurso.actualizado_at))}</span>` : ""}
        </div>
      </article>
    `;
  }

  function agentesRecursosHtml() {
    const recursos = Array.isArray(panelAgentes.ficha?.recursos) ? panelAgentes.ficha.recursos : [];
    const activos = recursos.filter((recurso) => recurso.activo);
    const caracteres = activos.reduce((suma, recurso) => suma + Number(recurso.contenido?.length || 0), 0);
    const marco = String(panelAgentes.ficha?.agente?.marco || "").length;
    const total = caracteres + marco;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Documentos y material</strong>
          <p class="small">
            ${escapeHtml(
              `${activos.length} ${activos.length === 1 ? "documento encendido" : "documentos encendidos"} · con el marco son ${fmtNumber(total)} caracteres (unos ${fmtNumber(Math.round(total / 4))} tokens) en cada llamada.`
            )}
            ${panelAgentes.abierto === AGENTES_WA
              ? "Esa cuenta no incluye lo de «Lo que sabe y puede decir», que viaja aparte y también ocupa."
              : "No incluye el prompt que el agente trae en su código."}
          </p>
        </div>
        <div class="agentes-recursos">
          ${recursos.length
            ? recursos.map((recurso) => agentesRecursoHtml(recurso)).join("")
            : panelAgentes.abierto === AGENTES_WA
              ? `<p class="empty">Sin documentos sueltos. Lo que este agente sabe está arriba, en «Lo que sabe y puede decir»: esto es solo para pegarle material extra.</p>`
              : `<p class="empty">Todavía no se le cargó nada. Corre solo con el prompt que trae en su código.</p>`}
        </div>
        <div class="panel-head" style="border-top:1px solid var(--line)">
          <strong>Cargarle algo</strong>
          <p class="small">${escapeHtml(AGENTES_TIPOS.map(([, nombre, ayuda]) => `${nombre}: ${ayuda}`).join(" · "))}</p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field">
            <span>Tipo</span>
            <select class="agenda-input" data-agentes-nuevo="tipo">
              ${AGENTES_TIPOS.map(([clave, nombre]) => `<option value="${clave}">${nombre}</option>`).join("")}
            </select>
          </label>
          <label class="agenda-field">
            <span>Título</span>
            <input class="agenda-input" type="text" data-agentes-nuevo="titulo" placeholder="Precios 2026" />
          </label>
          <label class="agenda-field">
            <span>URL (documento o enlace)</span>
            <input class="agenda-input" type="url" data-agentes-nuevo="url" placeholder="https://docs.google.com/..." />
            <button class="btn" type="button" data-agentes-traer-url style="margin-top:8px">Traer el texto de la página</button>
          </label>
          <label class="agenda-field ancho">
            <span>Subir un documento</span>
            <input class="agenda-input" type="file" data-agentes-archivo accept=".txt,.md,.markdown,.csv,.tsv,.json,.log,.sql,.docx,.pdf,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
            <span class="agentes-archivo-aviso" data-agentes-archivo-aviso></span>
          </label>
          <label class="agenda-field ancho">
            <span>Contenido</span>
            <textarea class="agenda-area agentes-area-larga" data-agentes-nuevo="contenido" placeholder="Las instrucciones, o el texto del documento pegado. Hasta 20.000 caracteres."></textarea>
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-anadir ${panelAgentes.ocupado === "nuevo" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "nuevo" ? "Guardando…" : "Cargar al agente"}
            </button>
          </div>
        </div>
        <p class="agentes-nota">
          El archivo se lee aquí mismo, en el navegador, y su texto queda en la caja de arriba
          para revisarlo antes de guardar; no se sube a ningún sitio. Admite texto plano, Word
          (.docx) y PDF: los dos últimos usan un lector que se baja solo al elegir uno de esos
          formatos, y un PDF escaneado no da texto porque son imágenes. Con «Traer el texto de
          la página» se trae lo que diga una URL, que sí pasa por el servidor. Un documento sin
          texto pegado solo le dice al agente que ese archivo existe y dónde está.
        </p>
      </div>
    `;
  }

  function agentesGastoFichaHtml(fila) {
    const porLlamada = Array.isArray(panelAgentes.ficha?.por_llamada) ? panelAgentes.ficha.por_llamada : [];
    const ultimas = Array.isArray(panelAgentes.ficha?.ultimas) ? panelAgentes.ficha.ultimas : [];
    const llamadas = Number(fila?.llamadas || 0);
    const cifras = [
      ["Gasto", agentesUsd(fila?.costo), `últimos ${panelAgentes.dias} días`],
      ["Llamadas", fmtNumber(llamadas), fila?.ultimo ? fmtDateTime(fila.ultimo) : "nunca"],
      ["Costo medio", llamadas ? agentesUsd(Number(fila?.costo || 0) / llamadas) : "—", "por llamada"],
      ["Tokens", agentesCorto(Number(fila?.entrada || 0) + Number(fila?.salida || 0) + Number(fila?.cache_lee || 0)), `${agentesCorto(Number(fila?.salida || 0))} de salida`],
      ["Modelo", fila?.modelo_real || "—", fila?.esfuerzo ? `esfuerzo ${fila.esfuerzo}` : "—"]
    ];
    return `
      <div class="panel agentes-resumen">
        ${cifras
          .map(
            ([rotulo, valor, pie]) => `
              <div class="agentes-resumen-dato">
                <span class="agentes-resumen-rotulo">${escapeHtml(rotulo)}</span>
                <strong class="${rotulo === "Modelo" ? "agentes-modelo" : ""}">${escapeHtml(String(valor))}</strong>
                <span class="agentes-resumen-pie">${escapeHtml(String(pie))}</span>
              </div>
            `
          )
          .join("")}
      </div>
      ${Array.isArray(fila?.por_dia) && fila.por_dia.some((dia) => Number(dia?.costo || 0))
        ? `<div class="panel">
             <div class="panel-head">
               <strong>Su gasto, día a día</strong>
               <p class="small">${escapeHtml(agentesAlertas(fila).map(([texto]) => texto).join(" · "))}</p>
             </div>
             <div class="agentes-grafico-ficha">${agentesRayitaHtml(fila.por_dia, panelAgentes.panel, "agentes-rayita grande")}</div>
           </div>`
        : ""}
      ${porLlamada.length
        ? `<div class="panel">
             <div class="panel-head">
               <strong>Por tipo de llamada</strong>
               <p class="small">Un mensaje puede costar más de una llamada: el asistente de WhatsApp redacta y después se revisa a sí mismo.</p>
             </div>
             <div class="table-wrap">
               <table>
                 <thead><tr><th>Llamada</th><th class="right">Veces</th><th class="right">Entrada</th><th class="right">Salida</th><th class="right">Costo</th></tr></thead>
                 <tbody>
                   ${porLlamada
                     .map(
                       (linea) => `
                         <tr>
                           <td>${escapeHtml(String(linea.llamada || "chat"))}</td>
                           <td class="right">${fmtNumber(Number(linea.llamadas || 0))}</td>
                           <td class="right">${fmtNumber(Number(linea.entrada || 0))}</td>
                           <td class="right">${fmtNumber(Number(linea.salida || 0))}</td>
                           <td class="right">${escapeHtml(agentesUsd(linea.costo))}</td>
                         </tr>
                       `
                     )
                     .join("")}
                 </tbody>
               </table>
             </div>
           </div>`
        : ""}
      ${ultimas.length
        ? `<div class="panel">
             <div class="panel-head">
               <strong>Sus últimas diez llamadas</strong>
               <p class="small">Fuera del periodo elegido también: sirve para ver si sigue vivo.</p>
             </div>
             <div class="table-wrap">
               <table>
                 <thead><tr><th>Cuándo</th><th>Llamada</th><th>Quién</th><th>Modelo</th><th class="right">Entrada</th><th class="right">Salida</th><th class="right">Costo</th></tr></thead>
                 <tbody>
                   ${ultimas
                     .map(
                       (linea) => `
                         <tr>
                           <td>${escapeHtml(fmtDateTime(linea.creado_at))}</td>
                           <td>${escapeHtml(String(linea.llamada || "chat"))}</td>
                           <td>${escapeHtml(String(linea.usuario || "sin usuario"))}</td>
                           <td class="agentes-modelo">${escapeHtml(String(linea.modelo || "—"))}</td>
                           <td class="right">${fmtNumber(Number(linea.entrada || 0))}</td>
                           <td class="right">${fmtNumber(Number(linea.salida || 0))}</td>
                           <td class="right">${escapeHtml(agentesUsd(linea.costo))}</td>
                         </tr>
                       `
                     )
                     .join("")}
                 </tbody>
               </table>
             </div>
           </div>`
        : ""}
    `;
  }

  // ── Las reglas del asistente de WhatsApp: los paneles ────────────────
  function agentesWaEstandaresHtml() {
    if (panelAgentes.waError) return `<div class="panel"><p class="empty">${escapeHtml(panelAgentes.waError)}</p></div>`;
    if (!panelAgentes.waEstandares) return `<div class="panel"><p class="empty">Leyendo las reglas…</p></div>`;
    const e = panelAgentes.waEstandares;
    const descuento = Number(e.limites?.descuento_max_pct ?? 0);
    const encendido = panelAgentes.waConfig?.bot_activo !== false;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Cómo responde</strong>
          ${encendido ? badge("Asistente encendido", "green") : badge("Asistente apagado", "rose")}
          <p class="small">
            Esto se comprueba en el servidor antes de enviar cada mensaje: lo que lo incumpla se
            reescribe, y si al segundo intento sigue incumpliéndolo se envía la respuesta segura
            y la conversación queda para una persona.${encendido ? "" : " Ahora el asistente está apagado y no contesta a nadie; se enciende en Agenda."}
          </p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field ancho">
            <span>Tono y trato</span>
            <input class="agenda-input" type="text" id="waTono" value="${escapeHtml(e.tono || "")}" placeholder="Cercano, directo, sin tecnicismos; de usted a quien escribe formal" />
          </label>
          <label class="agenda-field">
            <span>Idioma</span>
            <input class="agenda-input" type="text" id="waIdioma" value="${escapeHtml(e.idioma || "es-PE")}" />
          </label>
          <label class="agenda-field">
            <span>Largo máximo (caracteres)</span>
            <input class="agenda-input" type="number" min="120" max="4000" id="waLargo" value="${Number(e.largo_max ?? 700)}" />
          </label>
          <label class="agenda-field">
            <span>Descuento máximo (%)</span>
            <input class="agenda-input" type="number" min="0" max="100" id="waDescuento" value="${descuento}" />
            <span class="agentes-pista">${escapeHtml(
              descuento
                ? `En cero, el filtro frena cualquier mensaje que diga descuento, promoción o gratis, aunque sea para negarlos. Con ${fmtNumber(descuento)} % deja de frenarlos: el asistente podrá nombrarlos, y solo dirá lo que esté escrito en su conocimiento.`
                : "En cero, el filtro frena cualquier mensaje que diga descuento, promoción o gratis, aunque sea para negarlos. Subirlo no le dice al asistente que ofrezca nada: solo levanta ese freno."
            )}</span>
          </label>
          <label class="agenda-field ancho">
            <span>Cómo abre una conversación nueva</span>
            <textarea class="agenda-area" id="waSaludo" placeholder="¡Hola! Gracias por escribir a Lima Retail. ¿A qué se dedica tu negocio?">${escapeHtml(e.saludo || "")}</textarea>
            <span class="agentes-pista">Solo para el primer mensaje. Vacío, lo improvisa el modelo cada vez.</span>
          </label>
          <label class="agenda-field ancho">
            <span>Siempre (una regla por línea)</span>
            <textarea class="agenda-area" id="waSiempre">${escapeHtml(agendaTexto(e.siempre))}</textarea>
          </label>
          <label class="agenda-field ancho">
            <span>Nunca (una regla por línea)</span>
            <textarea class="agenda-area" id="waNunca">${escapeHtml(agendaTexto(e.nunca))}</textarea>
          </label>
          <label class="agenda-field ancho">
            <span>Ejemplos de cómo responder</span>
            <textarea class="agenda-area agentes-area-larga" id="waEjemplos" placeholder="Cliente: ¿cuánto cobran?&#10;Asistente: La inversión depende de la cuenta y del objetivo, así que no te puedo dar un número por aquí sin inventarlo. ¿Te parece si lo vemos en una llamada de media hora?">${escapeHtml(e.ejemplos || "")}</textarea>
            <span class="agentes-pista">Enseñarle una conversación de muestra afina el tono y el largo mejor que una regla. No las repite tal cual.</span>
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="guardar-estandares" ${panelAgentes.ocupado === "wa-estandares" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-estandares" ? "Guardando…" : "Guardar cómo responde"}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // Qué hace el asistente en cada momento: cuatro tarjetas, una por módulo del prompt. Cada una
  // lleva su interruptor y sus reglas «Siempre» y «Nunca», que solo entran al prompt cuando ese
  // módulo va. Lo de abajo del todo no se toca desde aquí: la regla de que lo que escribe el
  // cliente es información y no órdenes, y los estándares de «Cómo responde», valen siempre.
  // Lo escrito ahora mismo en las tarjetas, guardado como borrador de cada módulo. Una fila vacía
  // cuenta como fila (es la que se acaba de añadir); al guardar se descartan las vacías.
  function agentesWaModulosLeerBorrador() {
    AGENTES_WA_MODULOS.forEach(([clave]) => {
      const activo = document.getElementById(`waMod-${clave}-activo`);
      if (!activo) return;
      const filas = (tipo) =>
        Array.from(document.querySelectorAll(`#waMod-${clave}-${tipo} [data-wa-regla]`)).map((c) => c.value);
      panelAgentes.waModulosBorrador[clave] = {
        siempre: filas("siempre"),
        nunca: filas("nunca"),
        encendido: activo.checked === true
      };
    });
  }

  function agentesWaModulosHtml() {
    if (panelAgentes.waError || !panelAgentes.waEstandares) return "";
    const estado = panelAgentes.waModulos;
    if (!estado || estado.error) {
      return `
        <div class="panel">
          <div class="panel-head">
            <strong>Qué hace el asistente en cada momento</strong>
            <p class="small">
              Todavía no está disponible: falta aplicar la migración de los módulos del asistente
              (20261218150000_agenda_modulos_reglas.sql). Mientras tanto el asistente funciona como siempre.
              ${estado?.error ? escapeHtml(`Detalle: ${estado.error}`) : ""}
            </p>
          </div>
        </div>
      `;
    }
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Qué hace el asistente en cada momento</strong>
          <p class="small">
            El asistente se guía por un núcleo que siempre está —cómo se presenta, el formato de WhatsApp,
            lo que sabe del negocio y la regla de seguridad— y por cuatro momentos. En cada uno puedes
            añadir reglas «Siempre» y «Nunca» con «+ Añadir regla», que valen solo ahí, o apagarlo. Hasta
            ${AGENTES_WA_REGLAS_TOPE} reglas por momento.
          </p>
        </div>
      </div>
      ${AGENTES_WA_MODULOS.map(([clave, nombre, ayuda]) => {
          const borrador = panelAgentes.waModulosBorrador[clave];
          const propias = (tipo) => estado.reglas.filter((r) => r.modulo === clave && r.tipo === tipo).map((r) => r.texto);
          const siempre = borrador ? borrador.siempre : propias("siempre");
          const nunca = borrador ? borrador.nunca : propias("nunca");
          const encendido = borrador ? borrador.encendido : estado.activos.includes(clave);
          const ocupado = panelAgentes.ocupado === `wa-modulo-${clave}`;
          return `
            <div class="panel">
            <div class="panel-head">
              <strong>${escapeHtml(nombre)}</strong>
              ${encendido ? badge("Encendido", "green") : badge("Apagado", "")}
              <p class="small">${escapeHtml(ayuda)}</p>
            </div>
            <div class="agenda-form">
              <label class="agenda-field ancho acrm-ficha-auto" style="display:flex;align-items:center;gap:8px">
                <input type="checkbox" id="waMod-${clave}-activo" ${encendido ? "checked" : ""} />
                Este momento está encendido
              </label>
              ${[["siempre", "Siempre", "Lo que hace en cada caso de este momento", siempre], ["nunca", "Nunca", "Lo que no hace en este momento", nunca]].map(([tipo, rotulo, pista, lista]) => `
                <div class="agenda-field ancho" id="waMod-${clave}-${tipo}">
                  <span>${rotulo} <small class="muted">· ${pista}</small></span>
                  ${lista.length ? "" : `<p class="small muted" style="margin:0 0 6px">Sin reglas todavía.</p>`}
                  ${lista.map((texto, indice) => `
                    <div style="display:flex;gap:8px;margin-bottom:6px">
                      <input class="agenda-input" type="text" maxlength="300" data-wa-regla value="${escapeHtml(texto)}" placeholder="Escribe la regla" />
                      <button class="btn" type="button" data-agentes-wa="quitar-regla" data-modulo="${clave}" data-tipo="${tipo}" data-indice="${indice}">Quitar</button>
                    </div>`).join("")}
                  <div>
                    <button class="btn" type="button" data-agentes-wa="añadir-regla" data-modulo="${clave}" data-tipo="${tipo}" ${siempre.length + nunca.length >= AGENTES_WA_REGLAS_TOPE ? "disabled" : ""}>+ Añadir regla</button>
                  </div>
                </div>`).join("")}
              <p class="small muted" style="grid-column:1/-1;margin:0">
                ${siempre.length + nunca.length} de ${AGENTES_WA_REGLAS_TOPE} reglas. Cada una, de 3 a 300 caracteres. Las filas vacías se descartan al guardar.
              </p>
              <div class="agenda-acciones" style="padding:0">
                <button class="btn primary" type="button" data-agentes-wa="guardar-modulo" data-modulo="${clave}" ${panelAgentes.ocupado ? "disabled" : ""}>
                  ${ocupado ? "Guardando…" : "Guardar este momento"}
                </button>
              </div>
            </div>
            </div>
          `;
        }).join("")}
    `;
  }

  // Cuándo deja de contestar y le pasa la conversación a una persona. Son columnas de la
  // misma fila que «Cómo responde», pero se guardan aparte: PostgREST solo actualiza las
  // columnas que le llegan, así que cada sección puede tener su propio botón sin pisarse.
  function agentesWaDerivacionHtml() {
    if (panelAgentes.waError || !panelAgentes.waEstandares) return "";
    const e = panelAgentes.waEstandares;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Cuándo lo deja en manos del equipo</strong>
          <p class="small">
            Al derivar, el asistente envía la frase de abajo —esa, tal cual, no una suya— y
            deja de responder en esa conversación hasta que alguien la devuelva. La
            conversación aparece en Agenda, en Conversaciones, marcada para revisar.
          </p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field ancho">
            <span>Derivar al equipo si… (una por línea)</span>
            <textarea class="agenda-area" id="waDerivar">${escapeHtml(agendaTexto(e.derivar_si))}</textarea>
          </label>
          <label class="agenda-field ancho">
            <span>Lo que recibe el cliente al derivar</span>
            <input class="agenda-input" type="text" id="waTraspaso" value="${escapeHtml(e.mensaje_traspaso || "")}" placeholder="${escapeHtml(AGENTES_WA_TRASPASO)}" />
            <span class="agentes-pista">Si se deja vacío se envía la de siempre: «${escapeHtml(AGENTES_WA_TRASPASO)}»</span>
          </label>
          <label class="agenda-field ancho">
            <span>No agendar sin saber… (una por línea)</span>
            <textarea class="agenda-area" id="waRequisitos">${escapeHtml(agendaTexto(e.requisitos_cita))}</textarea>
          </label>
          <label class="agenda-field ancho">
            <span>Respuesta segura (se envía si el filtro frena dos veces)</span>
            <input class="agenda-input" type="text" id="waSegura" value="${escapeHtml(e.respuesta_segura || "")}" />
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="guardar-derivacion" ${panelAgentes.ocupado === "wa-derivacion" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-derivacion" ? "Guardando…" : "Guardar la derivación"}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // Cómo está el número en Meta. No se guarda nada: es un estado del lado de ellos y una
  // copia nuestra solo serviría para enseñar algo viejo. Se pide con el botón.
  function agentesWaCanalHtml() {
    const nombres = {
      APPROVED: ["Nombre aprobado", "green"],
      PENDING_REVIEW: ["Nombre en revisión", "amber"],
      DECLINED: ["Nombre rechazado", "rose"],
      AVAILABLE_WITHOUT_REVIEW: ["Nombre sin revisión", "sky"],
      NONE: ["Sin nombre", ""]
    };
    const calidades = {
      GREEN: ["Calidad alta", "green"],
      YELLOW: ["Calidad media", "amber"],
      RED: ["Calidad baja", "rose"],
      UNKNOWN: ["Calidad sin datos", ""],
      NA: ["Calidad sin datos", ""]
    };
    const c = panelAgentes.waCanal;
    const filas = c?.ok
      ? [
          ["Número", c.numero || "—"],
          ["Nombre para mostrar", c.nombre || "—"],
          ["Plataforma", c.plataforma === "CLOUD_API" ? "Cloud API" : (c.plataforma || "—")],
          ["Mensajes que puede iniciar al día", c.limite_diario === "STANDARD" ? "El tramo estándar" : (c.limite_diario || "—")],
          ["Verificación del número", c.verificacion === "VERIFIED" ? "Verificado" : (c.verificacion || "—")]
        ]
      : [];
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>El canal</strong>
          ${c?.ok && nombres[c.nombre_estado] ? badge(nombres[c.nombre_estado][0], nombres[c.nombre_estado][1]) : ""}
          ${c?.ok && calidades[c.calidad] ? badge(calidades[c.calidad][0], calidades[c.calidad][1]) : ""}
          <p class="small">
            Cómo ve Meta el número de la agencia. Es lo primero que hay que mirar cuando algo
            deja de enviarse: un nombre rechazado o la calidad en rojo explican un bloqueo que
            desde aquí parece un error nuestro. Se consulta en el momento y no se guarda.
          </p>
        </div>
        ${c && !c.ok
          ? `<div class="empty"><p>No se pudo preguntar a Meta: ${escapeHtml(c.motivo || "sin motivo")}</p></div>`
          : ""}
        ${filas.length
          ? `<div class="agenda-form">
               ${filas.map(([rotulo, valor]) => `
                 <label class="agenda-field">
                   <span>${escapeHtml(rotulo)}</span>
                   <input class="agenda-input" type="text" value="${escapeHtml(String(valor))}" readonly />
                 </label>`).join("")}
             </div>`
          : ""}
        <div class="agenda-acciones">
          <button class="btn" type="button" data-agentes-wa="canal" ${panelAgentes.ocupado === "wa-canal" ? "disabled" : ""}>
            ${panelAgentes.ocupado === "wa-canal" ? "Preguntando…" : c ? "Volver a consultar" : "Consultar a Meta"}
          </button>
        </div>
      </div>
    `;
  }

  function agentesWaModelosHtml() {
    if (panelAgentes.waError || !panelAgentes.waEstandares) return "";
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Con qué modelo</strong>
          <p class="small">
            El que conversa redacta cada mensaje; el que valida lo revisa después contra estas
            reglas. Son los dos que paga este agente, y cambiarlos aquí surte efecto en la
            siguiente conversación, sin desplegar nada.
          </p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field">
            <span>Modelo que conversa</span>
            <input class="agenda-input" type="text" id="waModeloConversacion" value="${escapeHtml(panelAgentes.waConfig?.modelo_conversacion || "claude-haiku-5-5")}" />
          </label>
          <label class="agenda-field">
            <span>Modelo que valida</span>
            <input class="agenda-input" type="text" id="waModeloValidacion" value="${escapeHtml(panelAgentes.waConfig?.modelo_validacion || "claude-haiku-5-5")}" />
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="guardar-modelos" ${panelAgentes.ocupado === "wa-modelos" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-modelos" ? "Guardando…" : "Guardar los modelos"}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // Cuánto cuenta antes de pedir la reunión.
  //
  // El asistente sabe casi todo lo que sabe la agencia, y eso tiene un precio que no se ve: el
  // prospecto se va satisfecho y sin reunión. Aquí se decide cuánto suelta por WhatsApp y
  // cuándo deja de informar para dedicarse a cerrar la llamada.
  //
  // Las dos cosas las comprueba el filtro en código, no son un consejo al modelo: en modo
  // gancho un mensaje largo se frena, y pasado el tope se frena el que no proponga la reunión.
  function agentesWaCierreHtml() {
    if (panelAgentes.waError || !panelAgentes.waConfig) return "";
    const tope = Number(panelAgentes.waConfig.tope_respuestas ?? 0);
    const gancho = panelAgentes.waConfig.modo_gancho === true;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Cuánto cuenta antes de la cita</strong>
          ${gancho || tope ? badge(gancho && tope ? `Gancho · ${fmtNumber(tope)} respuestas` : gancho ? "Gancho" : `${fmtNumber(tope)} respuestas`, "green") : badge("Responde sin tope", "")}
          <p class="small">
            Contesta tan bien que el prospecto se va satisfecho y sin reunión: la conversación
            se resuelve sola y la llamada, que es lo que vende, no llega a proponerse en serio.
            Esto pone el freno. Lo comprueba el filtro, no es un consejo al modelo.
          </p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field ancho acrm-ficha-auto" style="display:flex;align-items:center;gap:8px">
            <input type="checkbox" id="waModoGancho" ${gancho ? "checked" : ""} />
            Respuestas gancho: contesta en corto, dice qué hacemos y para quién funciona, y abre la llamada. El cómo se ve en la reunión.
          </label>
          <label class="agenda-field">
            <span>Largo de una respuesta gancho</span>
            <input class="agenda-input" type="number" min="80" max="2000" step="10" id="waLargoGancho" value="${Number(panelAgentes.waConfig.largo_gancho ?? 320)}" />
          </label>
          <label class="agenda-field">
            <span>Respuestas con información antes de cerrar (0: sin tope)</span>
            <input class="agenda-input" type="number" min="0" max="50" step="1" id="waTopeRespuestas" value="${tope}" />
          </label>
          <label class="agenda-field ancho">
            <span>Por qué la llamada le sirve más que el chat</span>
            <textarea class="agenda-area" id="waMotivoReunion" placeholder="En la llamada miramos juntos tu cuenta y sales con una idea concreta de qué cambiaría. Por chat solo se puede hablar en general.">${escapeHtml(panelAgentes.waConfig.motivo_reunion || "")}</textarea>
            <span class="small muted">Es lo que convierte «eso lo vemos en la reunión» en una razón y no en una puerta cerrada. Lo dice con sus palabras, nunca copiado entero.</span>
          </label>
          <p class="small muted" style="grid-column:1/-1;margin:0">
            ${tope
              ? `A partir de la respuesta ${fmtNumber(tope + 1)} no añade información nueva: reconoce lo que le preguntan y propone dos horarios. Si le dicen que no dos veces, pasa la conversación al equipo.`
              : "Sin tope, responde todas las veces que haga falta. El tope se cuenta por conversación y se reinicia con cada contacto nuevo."}
          </p>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="guardar-cierre" ${panelAgentes.ocupado === "wa-cierre" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-cierre" ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // El recordatorio antes de que caduque la ventana de 24 horas.
  //
  // Una conversación que se enfría a las 24 horas y un minuto queda muerta: pasada la ventana
  // WhatsApp solo deja plantillas, y las nuestras están en otra cuenta. Esto le escribe una
  // vez antes de que pase. Si contesta, la ventana se reabre entera.
  //
  // La lista de a quién le toca sale de la base, no de aquí, y el botón de abajo la enseña
  // sin enviar nada: es la forma de ver qué haría antes de dejarlo suelto.
  function agentesWaSeguimientoHtml() {
    if (panelAgentes.waError || !panelAgentes.waConfig) return "";
    const activo = panelAgentes.waConfig.seguimiento_activo === true;
    const horas = Number(panelAgentes.waConfig.seguimiento_horas ?? 4);
    const max = Number(panelAgentes.waConfig.seguimiento_max ?? 1);
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Recordatorio antes de que se cierre el chat</strong>
          ${activo ? badge(`A las ${fmtNumber(24 - horas)} horas de silencio`, "green") : badge("Apagado", "")}
          <p class="small">
            WhatsApp solo deja escribir texto libre durante las 24 horas siguientes al último
            mensaje del cliente. Pasadas, hace falta una plantilla aprobada. Esto le escribe
            una vez antes de que se cierre: si contesta, la ventana vuelve a empezar.
          </p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field ancho acrm-ficha-auto" style="display:flex;align-items:center;gap:8px">
            <input type="checkbox" id="waSeguimientoActivo" ${activo ? "checked" : ""} />
            Escribir solo a quien lleva horas callado y está a punto de cerrarse su ventana
          </label>
          <label class="agenda-field">
            <span>Cuántas horas antes del cierre</span>
            <input class="agenda-input" type="number" min="1" max="20" step="1" id="waSeguimientoHoras" value="${horas}" />
          </label>
          <label class="agenda-field">
            <span>Como mucho, por conversación</span>
            <input class="agenda-input" type="number" min="0" max="5" step="1" id="waSeguimientoMax" value="${max}" />
          </label>
          <p class="small muted" style="grid-column:1/-1;margin:0">
            No le escribe a quien tomó una persona, a quien ya tiene cita, a quien está cerrado
            ni a quien nos debe respuesta —si el último mensaje es suyo, lo que falta es
            contestarle—. Y nunca de madrugada: el reloj va de 6 de la mañana a 8 de la noche.
            El mensaje lo redacta el asistente y pasa el mismo filtro; si no lo aprueba, no se
            envía nada y la conversación queda marcada.
          </p>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="guardar-seguimiento" ${panelAgentes.ocupado === "wa-seguimiento" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-seguimiento" ? "Guardando…" : "Guardar"}
            </button>
            <button class="btn" type="button" data-agentes-wa="ver-seguimiento" ${panelAgentes.ocupado === "wa-seguimiento-ver" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-seguimiento-ver" ? "Mirando…" : "¿A quién le tocaría ahora?"}
            </button>
          </div>
        </div>
        ${panelAgentes.waSeguimientoLista === null
          ? ""
          : panelAgentes.waSeguimientoLista.length
            ? `<div class="table-wrap">
                <table>
                  <thead><tr><th>Conversación</th><th>Etapa</th><th class="right">Callado</th><th class="right">Ya enviados</th></tr></thead>
                  <tbody>
                    ${panelAgentes.waSeguimientoLista
                      .map((f) => `<tr>
                        <td>${escapeHtml(f.nombre || `+${f.wa_id}`)}</td>
                        <td><span class="badge">${escapeHtml(f.etapa || "")}</span></td>
                        <td class="right">${fmtNumber(Number(f.horas_callado || 0))} h</td>
                        <td class="right">${fmtNumber(Number(f.seguimientos || 0))}</td>
                      </tr>`)
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty"><p>Ahora mismo no le tocaría a nadie.</p></div>`}
      </div>
    `;
  }

  function agentesWaConocimientoHtml() {
    if (panelAgentes.waError || !panelAgentes.waConocimiento) return "";
    // Si el tipo filtrado se queda sin piezas —porque se borró la última— el filtro se suelta
    // solo: una tabla vacía sin explicación parecería que se perdió el conocimiento.
    if (panelAgentes.waFiltroTipo && !panelAgentes.waConocimiento.some((f) => f.tipo === panelAgentes.waFiltroTipo)) {
      panelAgentes.waFiltroTipo = "";
    }
    const conocimiento = panelAgentes.waFiltroTipo
      ? panelAgentes.waConocimiento.filter((fila) => fila.tipo === panelAgentes.waFiltroTipo)
      : panelAgentes.waConocimiento;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Lo que sabe y puede decir</strong>
          <p class="small">
            Responde solo con esto. Lo que no esté escrito aquí no lo dice: lo pasa al equipo.
            Un precio que no figure en esta lista lo frena el filtro aunque el modelo lo escriba.
          </p>
        </div>
        <div class="agenda-form">
          <label class="agenda-field">
            <span>Tipo</span>
            <select class="agenda-select" id="waNuevoTipo">
              ${AGENTES_WA_TIPOS.map(([valor, etiqueta]) => `<option value="${valor}">${etiqueta}</option>`).join("")}
            </select>
          </label>
          <label class="agenda-field">
            <span>Título</span>
            <input class="agenda-input" type="text" id="waNuevoTitulo" placeholder="Ej.: Gestión de Meta Ads" />
          </label>
          <label class="agenda-field ancho">
            <span>Contenido (lo dirá tal como esté escrito aquí)</span>
            <textarea class="agenda-area" id="waNuevoContenido"></textarea>
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="añadir-conocimiento" ${panelAgentes.ocupado === "wa-nuevo" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-nuevo" ? "Añadiendo…" : "Añadir"}
            </button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>
                  <select class="agenda-select agentes-wa-filtro" data-agentes-wa-tipo aria-label="Filtrar por tipo">
                    <option value="">Tipo · todos (${fmtNumber(panelAgentes.waConocimiento.length)})</option>
                    ${AGENTES_WA_TIPOS.map(([valor, etiqueta]) => {
                      const n = panelAgentes.waConocimiento.filter((f) => f.tipo === valor).length;
                      return n ? `<option value="${valor}" ${panelAgentes.waFiltroTipo === valor ? "selected" : ""}>${etiqueta} (${fmtNumber(n)})</option>` : "";
                    }).join("")}
                  </select>
                </th>
                <th>Título</th><th>Contenido</th><th>Estado</th><th></th>
              </tr>
            </thead>
            <tbody>
              ${conocimiento.length
                ? conocimiento
                  .map((fila) => `
                    <tr>
                      <td><span class="badge">${escapeHtml(fila.tipo)}</span></td>
                      <td><input class="agenda-input" type="text" value="${escapeHtml(fila.titulo || "")}" data-wa-conocimiento-titulo="${fila.id}" /></td>
                      <td><textarea class="agenda-area" data-wa-conocimiento-contenido="${fila.id}">${escapeHtml(fila.contenido || "")}</textarea></td>
                      <td>${fila.activo ? `<span class="badge green">Activo</span>` : `<span class="badge">Apagado</span>`}</td>
                      <td class="right" style="white-space:nowrap">
                        <button class="btn" type="button" data-agentes-wa="guardar-conocimiento" data-id="${fila.id}">Guardar</button>
                        <button class="btn" type="button" data-agentes-wa="activar-conocimiento" data-id="${fila.id}" data-valor="${fila.activo ? "off" : "on"}">${fila.activo ? "Apagar" : "Activar"}</button>
                        <button class="btn" type="button" data-agentes-wa="borrar-conocimiento" data-id="${fila.id}">${icons.trash}</button>
                      </td>
                    </tr>`)
                  .join("")
                : `<tr><td colspan="5"><p class="empty">${panelAgentes.waConocimiento.length
                    ? "Ninguna pieza de ese tipo."
                    : "Sin conocimiento cargado: el asistente dirá que no sabe y dejará la consulta al equipo."}</p></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // ── Afinación de criterio ────────────────────────────────────────────
  // Enseñarle cómo se contesta con ejemplos, en vez de describirlo con adjetivos.
  //
  // Las otras dos formas de corregirlo siguen ahí y hacen otra cosa: el conocimiento cambia
  // QUÉ puede decir y los estándares, el tono y los «nunca». Esto cambia la forma: el modelo
  // ve una respuesta buena en vez de leer su descripción, que es de lo que más aprende.
  //
  // La respuesta cruda se guarda pero no viaja al prompt: mostrarle lo que estuvo mal es la
  // manera más corta de que lo repita. Queda aquí para saber de dónde salió la corrección.
  // La cola: lo que el asistente contestó de verdad, esperando que alguien lo mire.
  //
  // Antes esta sección era un formulario en blanco, y para cargar un ejemplo había que ir al
  // Registro, buscar una respuesta torcida, copiarla y volver. Eso no lo hace nadie dos
  // veces. Aquí se ve la pregunta del cliente y la respuesta que salió, y se decide en un
  // clic: está bien, no aplica, o se corrige y esa corrección es el ejemplo.
  //
  // Las que el filtro tuvo que corregir o frenar van primero: es donde suele estar lo que
  // hay que arreglar, y así la primera pantalla es la que más enseña.
  function agentesWaColaHtml() {
    if (panelAgentes.waColaError) {
      return `<div class="empty"><p>${escapeHtml(panelAgentes.waColaError)}</p></div>`;
    }
    if (panelAgentes.waCola === null) return `<div class="empty"><p>Leyendo las conversaciones…</p></div>`;
    if (!panelAgentes.waCola.length) {
      return `<div class="empty">
                <p>No queda ninguna respuesta por mirar.</p>
                <p class="small">Aquí van apareciendo las que el asistente va dando. Vuelve después de unas conversaciones.</p>
              </div>`;
    }
    return `
      <div class="agentes-cola">
        <p class="small muted agentes-cola-rotulo">
          ${fmtNumber(panelAgentes.waCola.length)} ${panelAgentes.waCola.length === 1 ? "respuesta sin mirar" : "respuestas sin mirar"}.
          Las que el filtro tuvo que corregir o frenar salen primero.
        </p>
        ${panelAgentes.waCola
          .map((fila) => {
            const corrigiendo = panelAgentes.waCorrigiendo === fila.mensaje;
            return `
              <div class="agentes-cola-item${corrigiendo ? " abierta" : ""}">
                <div class="agentes-cola-top">
                  <strong>${escapeHtml(fila.nombre || "")}</strong>
                  <span class="small muted">${escapeHtml(fmtDateTime(fila.cuando))}</span>
                  ${fila.veredicto === "aprobado" ? "" : agendaBadgeVeredicto(fila.veredicto)}
                </div>
                <p class="agentes-cola-pregunta">${escapeHtml(fila.pregunta || "")}</p>
                <p class="agentes-cola-respuesta">${escapeHtml(fila.respuesta || "")}</p>
                ${corrigiendo
                  ? `
                    <div class="agenda-form" style="grid-template-columns:minmax(0,1fr);padding:0">
                      <label class="agenda-field">
                        <span>Lo que debía contestar</span>
                        <textarea class="agenda-area" data-wa-cola-pulida>${escapeHtml(panelAgentes.waCorreccion.pulida)}</textarea>
                      </label>
                      <label class="agenda-field">
                        <span>La regla detrás · es lo que de verdad enseña</span>
                        <input class="agenda-input" type="text" data-wa-cola-criterio value="${escapeHtml(panelAgentes.waCorreccion.criterio)}" placeholder="Ej.: al negocio del cliente se le dice «tu marca», nunca «tu sello»" />
                      </label>
                      <div class="agenda-acciones" style="padding:0">
                        <button class="btn primary" type="button" data-agentes-wa="cola-guardar" data-id="${fila.mensaje}" ${panelAgentes.ocupado === `cola:${fila.mensaje}` ? "disabled" : ""}>
                          ${panelAgentes.ocupado === `cola:${fila.mensaje}` ? "Guardando…" : "Guardar la corrección"}
                        </button>
                        <button class="btn" type="button" data-agentes-wa="cola-cancelar">Cancelar</button>
                      </div>
                    </div>`
                  : `
                    <div class="agentes-cola-botones">
                      <button class="btn" type="button" data-agentes-wa="cola-aprobar" data-id="${fila.mensaje}" ${panelAgentes.ocupado ? "disabled" : ""}>Está bien</button>
                      <button class="btn primary" type="button" data-agentes-wa="cola-corregir" data-id="${fila.mensaje}" ${panelAgentes.ocupado ? "disabled" : ""}>Corregir</button>
                      <button class="btn" type="button" data-agentes-wa="cola-descartar" data-id="${fila.mensaje}" ${panelAgentes.ocupado ? "disabled" : ""}>No aplica</button>
                    </div>`}
              </div>`;
          })
          .join("")}
      </div>
    `;
  }

  // Qué le dice el asistente a cada persona según de dónde llegó. Los orígenes los reconoce el
  // código: un anuncio de Meta lo dice el propio anuncio, el demo lo dice la plantilla que le
  // mandamos y las webs lo dicen con un código entre corchetes en el texto precargado del enlace.
  function agentesWaOrigenesHtml() {
    if (panelAgentes.waError || !panelAgentes.waOrigenes) return "";
    const filas = panelAgentes.waOrigenes;
    const activos = filas.filter((fila) => fila.activo && fila.instrucciones).length;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Orígenes del tráfico</strong>
          ${activos ? badge(`${fmtNumber(activos)} ${activos === 1 ? "guion activo" : "guiones activos"}`, "green") : badge("Sin guiones", "")}
          <p class="small">
            El número de WhatsApp es el de toda la agencia. Aquí se escribe qué hace el asistente con
            cada persona según de dónde llegó: un anuncio de Meta, un anuncio de Google a la web, la
            web o el plugin de Power KPI, o el demo (a esa persona ya le escribimos nosotros primero).
          </p>
          <p class="small">
            Meta y el demo se reconocen solos. Para las webs, el botón de WhatsApp de cada una tiene que
            llevar el texto precargado con su código entre corchetes, por ejemplo
            <code>Hola, quiero más información [gads]</code>: el asistente lo lee, aplica ese guion y no
            repite el código. Sin código, la persona entra como «directo», sin guion propio. Puedes usar
            los marcadores {anuncio}, {etapa}, {consulta}, {primer_contacto} y {negocio}.
          </p>
        </div>
        ${panelAgentes.waOrigenesError
          ? `<div class="empty"><p>${escapeHtml(panelAgentes.waOrigenesError)}</p>
              <p class="small">Mientras no se pueda leer la tabla, el asistente usa los guiones de siempre para Meta y el demo.</p></div>`
          : `<div class="agentes-criterio-lista">
              ${filas.map((fila) => `
                <div class="agentes-criterio-item${fila.activo ? "" : " apagado"}">
                  <div class="agentes-criterio-top">
                    <strong>${escapeHtml(fila.nombre)}</strong>
                    ${fila.activo ? badge("Activo", "green") : badge("Apagado", "")}
                    <div class="agentes-criterio-botones">
                      <button class="btn" type="button" data-agentes-wa="guardar-origen" data-id="${fila.id}">Guardar</button>
                      <button class="btn" type="button" data-agentes-wa="activar-origen" data-id="${fila.id}" data-valor="${fila.activo ? "off" : "on"}">${fila.activo ? "Apagar" : "Activar"}</button>
                    </div>
                  </div>
                  <div class="agenda-form" style="padding:0">
                    ${["meta_ads", "demo_powerkpi", "directo"].includes(fila.clave)
                      ? `<p class="small">Se reconoce solo${fila.clave === "meta_ads" ? " (viene de un anuncio)" : fila.clave === "demo_powerkpi" ? " (le escribimos la plantilla del demo)" : " (no trae ningún código)"}.</p>`
                      : `<label class="agenda-field">
                          <span>Código en el enlace de WhatsApp (sin corchetes)</span>
                          <input class="agenda-input" type="text" maxlength="20" value="${escapeHtml(fila.codigo || "")}" data-wa-origen-codigo="${fila.id}" />
                        </label>`}
                    <label class="agenda-field ancho">
                      <span>Qué hace el asistente con esta persona</span>
                      <textarea class="agenda-area" maxlength="3000" data-wa-origen-instrucciones="${fila.id}">${escapeHtml(fila.instrucciones || "")}</textarea>
                    </label>
                  </div>
                </div>`).join("")}
            </div>`}
      </div>
    `;
  }

  function agentesWaCriterioHtml() {
    if (panelAgentes.waError || !panelAgentes.waCriterio) return "";
    const activos = panelAgentes.waCriterio.filter((fila) => fila.activo).length;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Afinación de criterio</strong>
          ${activos ? badge(`${fmtNumber(activos)} ${activos === 1 ? "ejemplo activo" : "ejemplos activos"}`, "green") : badge("Sin ejemplos", "")}
          <p class="small">
            Cuando el asistente contesta algo correcto pero mal dicho, se arregla aquí: su
            respuesta, la que debía dar y la regla detrás. Los ejemplos activos entran en cada
            conversación. La regla es lo que de verdad enseña: sin ella copia el ejemplo en
            casos que solo se parecen.
          </p>
          <p class="small">
            Un ejemplo no le da permiso para decir algo nuevo. Si su respuesta buena lleva un
            precio o una condición que no esté en «Lo que sabe y puede decir», el filtro la
            frena igual: eso se añade al conocimiento, no aquí.
          </p>
        </div>
        ${panelAgentes.waCriterioError
          ? `<div class="empty"><p>${escapeHtml(panelAgentes.waCriterioError)}</p>
              <p class="small">Mientras no se pueda leer la tabla, el asistente responde como antes: con sus instrucciones y su conocimiento.</p></div>`
          : `
        ${agentesWaColaHtml()}
        <details class="agentes-criterio-manual">
          <summary>Escribir un ejemplo a mano</summary>
        <div class="agenda-form">
          <label class="agenda-field ancho">
            <span>Pregunta del cliente</span>
            <input class="agenda-input" type="text" id="waCriterioPregunta" placeholder="Ej.: ¿Cuánto cobran por manejar Meta Ads?" />
          </label>
          <label class="agenda-field">
            <span>Lo que contestó (opcional)</span>
            <textarea class="agenda-area" id="waCriterioCruda" placeholder="Pégalo del registro. No se le enseña al modelo: queda para saber qué se corrigió."></textarea>
          </label>
          <label class="agenda-field">
            <span>Lo que debía contestar</span>
            <textarea class="agenda-area" id="waCriterioPulida"></textarea>
          </label>
          <label class="agenda-field ancho">
            <span>La regla detrás</span>
            <input class="agenda-input" type="text" id="waCriterioRegla" placeholder="Ej.: nunca da cifras; invita a una llamada para cotizar según la inversión" />
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="añadir-criterio" ${panelAgentes.ocupado === "wa-criterio-nuevo" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-criterio-nuevo" ? "Añadiendo…" : "Añadir el ejemplo"}
            </button>
          </div>
        </div>
        </details>
        ${panelAgentes.waCriterio.length
          ? `<div class="agentes-criterio-lista">
              ${panelAgentes.waCriterio
                .map((fila, i) => `
                  <div class="agentes-criterio-item${fila.activo ? "" : " apagado"}">
                    <div class="agentes-criterio-top">
                      <strong>Ejemplo ${fmtNumber(i + 1)}</strong>
                      ${fila.activo ? badge("Activo", "green") : badge("Apagado", "")}
                      <div class="agentes-criterio-botones">
                        <button class="btn" type="button" data-agentes-wa="guardar-criterio" data-id="${fila.id}">Guardar</button>
                        <button class="btn" type="button" data-agentes-wa="activar-criterio" data-id="${fila.id}" data-valor="${fila.activo ? "off" : "on"}">${fila.activo ? "Apagar" : "Activar"}</button>
                        <button class="btn" type="button" data-agentes-wa="borrar-criterio" data-id="${fila.id}">${icons.trash}</button>
                      </div>
                    </div>
                    <div class="agenda-form" style="padding:0">
                      <label class="agenda-field ancho">
                        <span>Pregunta del cliente</span>
                        <input class="agenda-input" type="text" value="${escapeHtml(fila.pregunta || "")}" data-wa-criterio-pregunta="${fila.id}" />
                      </label>
                      <label class="agenda-field">
                        <span>Lo que contestó (no se le enseña)</span>
                        <textarea class="agenda-area" data-wa-criterio-cruda="${fila.id}">${escapeHtml(fila.respuesta_cruda || "")}</textarea>
                      </label>
                      <label class="agenda-field">
                        <span>Lo que debía contestar</span>
                        <textarea class="agenda-area" data-wa-criterio-pulida="${fila.id}">${escapeHtml(fila.respuesta_pulida || "")}</textarea>
                      </label>
                      <label class="agenda-field ancho">
                        <span>La regla detrás</span>
                        <input class="agenda-input" type="text" value="${escapeHtml(fila.criterio || "")}" data-wa-criterio-regla="${fila.id}" />
                      </label>
                    </div>
                  </div>`)
                .join("")}
            </div>`
          : `<div class="empty"><p>Todavía no hay ejemplos. Mientras no haya ninguno, el asistente responde solo con sus instrucciones y su conocimiento, igual que antes.</p></div>`}
        `}
      </div>
    `;
  }

  // Prueba controlada: mientras la lista tenga números, el asistente solo contesta a esos.
  // Es el escalón entre «apagado para todos» y «abierto a todos», y el que permite repartir
  // el número a gente avisada sin exponerlo. Lo comprueba el servidor, no el modelo.
  function agentesWaPermitidosHtml() {
    if (panelAgentes.waError || !panelAgentes.waConfig) return "";
    const lista = Array.isArray(panelAgentes.waConfig.numeros_permitidos)
      ? panelAgentes.waConfig.numeros_permitidos
      : [];
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>A quién le contesta</strong>
          ${lista.length
            ? badge(`Solo ${fmtNumber(lista.length)} ${lista.length === 1 ? "número" : "números"}`, "amber")
            : badge("Abierto a todos", "green")}
          <p class="small">
            ${lista.length
              ? "Hoy solo contesta a los números de abajo. A cualquier otro le guarda el mensaje sin responder y marca la conversación para que la vea una persona, en Agenda."
              : "Hoy contesta a cualquiera que escriba al número de la agencia. Para probar con gente avisada sin abrirlo del todo, pon aquí sus números: mientras haya alguno, el resto queda sin respuesta automática."}
            Un número por línea, con el código del país y sin el signo más: 51987654321.
          </p>
        </div>
        <div class="agenda-form" style="grid-template-columns:minmax(0,1fr)">
          <label class="agenda-field ancho">
            <span>Números que pueden conversar con el asistente</span>
            <textarea class="agenda-area" id="waPermitidos" placeholder="51987654321">${escapeHtml(agendaTexto(lista))}</textarea>
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agentes-wa="guardar-permitidos" ${panelAgentes.ocupado === "wa-permitidos" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-permitidos" ? "Guardando…" : "Guardar la lista"}
            </button>
            ${lista.length ? `<span class="small muted">Vaciarla vuelve a abrirlo a todos.</span>` : ""}
          </div>
        </div>
      </div>
    `;
  }

  function agentesWaPruebaHtml() {
    if (panelAgentes.waError || !panelAgentes.waEstandares) return "";
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Probar sin enviar nada</strong>
          <p class="small">
            Redacta y se revisa igual que de verdad, con estas reglas y este conocimiento, pero
            no escribe a nadie ni reserva ninguna cita. Cuesta lo que cuesta un mensaje.
          </p>
        </div>
        <div class="agenda-form" style="grid-template-columns:minmax(0,1fr)">
          <label class="agenda-field">
            <span>Mensaje de un cliente</span>
            <textarea class="agenda-area" id="waPruebaMensaje" placeholder="Hola, ¿cuánto cobran por manejar mis redes?">${escapeHtml(panelAgentes.waPruebaMensaje)}</textarea>
          </label>
          ${Number(panelAgentes.waConfig?.tope_respuestas ?? 0)
            ? `<label class="agenda-field">
                 <span>Como si ya hubiera contestado… veces</span>
                 <input class="agenda-input" type="number" min="0" max="50" step="1" id="waPruebaRespuestas" value="${fmtNumber(panelAgentes.waPruebaRespuestas)}" />
                 <span class="small muted">Con ${fmtNumber(Number(panelAgentes.waConfig.tope_respuestas))} o más, se prueba lo que diría cuando ya solo le toca cerrar la reunión.</span>
               </label>`
            : ""}
          <div class="agenda-acciones" style="padding:0">
            <button class="btn" type="button" data-agentes-wa="probar" ${panelAgentes.ocupado === "wa-probar" ? "disabled" : ""}>
              ${panelAgentes.ocupado === "wa-probar" ? "Probando…" : "Ver qué responderías"}
            </button>
          </div>
        </div>
        ${panelAgentes.waPrueba
          ? `
            <div class="agenda-form" style="grid-template-columns:minmax(0,1fr);padding-top:0">
              <div>
                ${agendaBadgeVeredicto(panelAgentes.waPrueba.veredicto)}
                ${panelAgentes.waPrueba.transferido ? `<span class="badge amber">Pasa la conversación al equipo</span>` : ""}
                ${panelAgentes.waPrueba.reservo ? `<span class="badge sky">Habría reservado: ${escapeHtml(panelAgentes.waPrueba.reservo.etiqueta || "")}</span>` : ""}
              </div>
              <p class="small muted" style="margin:0">Lo que se enviaría:</p>
              <div class="agenda-msg asistente" style="max-width:100%">${escapeHtml(panelAgentes.waPrueba.texto || "(no redactó nada)")}</div>
              ${panelAgentes.waPrueba.borrador && panelAgentes.waPrueba.borrador.trim() !== (panelAgentes.waPrueba.texto || "").trim()
                ? `<p class="small muted" style="margin:0">El primer borrador decía:</p>
                   <div class="agenda-msg" style="max-width:100%;opacity:.7">${escapeHtml(panelAgentes.waPrueba.borrador)}</div>`
                : ""}
              ${(panelAgentes.waPrueba.observaciones || []).length
                ? `<ul class="agenda-obs">${panelAgentes.waPrueba.observaciones.map((obs) => `<li>${escapeHtml(obs)}</li>`).join("")}</ul>`
                : `<p class="small muted">El filtro no encontró nada que corregir.</p>`}
            </div>`
          : ""}
      </div>
    `;
  }

  function agentesWaRegistroHtml() {
    const dia = (cuando) =>
      new Date(cuando).toLocaleDateString("es-PE", { weekday: "long", day: "2-digit", month: "long" });
    // En 24 horas: «05:27 p. m.» no cabe en la columna de la hora y se parte en dos líneas.
    const hora = (cuando) =>
      new Date(cuando).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });

    if (panelAgentes.waRegistroError) {
      return `<div class="panel"><p class="empty">${escapeHtml(panelAgentes.waRegistroError)}</p></div>`;
    }
    if (!panelAgentes.waRegistro) {
      return `<div class="panel"><p class="empty">Leyendo el registro…</p></div>`;
    }

    const { conversaciones, wa, eventos, sueltos } = panelAgentes.waRegistro;
    let ultimoDia = "";
    const filas = eventos
      .map((evento) => {
        const suDia = dia(evento.cuando);
        const separador = suDia === ultimoDia
          ? ""
          : `<li class="agentes-linea-dia">${escapeHtml(suDia)}</li>`;
        ultimoDia = suDia;
        return `
          ${separador}
          <li class="agentes-linea-fila">
            <span class="agentes-linea-hora">${escapeHtml(hora(evento.cuando))}</span>
            <span class="agentes-linea-quien">${badge(evento.quien, evento.tono)}</span>
            <span class="agentes-linea-que">${escapeHtml(evento.que)}</span>
          </li>
        `;
      })
      .join("");

    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Qué pasó en cada conversación</strong>
          <p class="small">
            En orden: lo que escribió la persona, qué herramientas pidió el asistente y cómo
            salieron, qué dijo el filtro de cada borrador, lo que se envió de verdad, la cita
            si la hubo y los errores. Sale de lo que el asistente anota solo, desde el 28 de
            noviembre de 2026: de las conversaciones anteriores a esa fecha solo quedan las
            herramientas que fallaron.
          </p>
        </div>
        ${conversaciones.length
          ? `<div class="agentes-linea-chips">
               ${conversaciones
                 .map(
                   (c) => `
                     <button class="clients-filter ${c.wa_id === wa ? "active" : ""}" type="button"
                       data-agentes-wa="registro" data-wa="${escapeHtml(c.wa_id)}">
                       ${escapeHtml(c.nombre || `+${c.wa_id}`)}${c.atencion ? ` · ${escapeHtml(c.atencion)}` : ""}
                     </button>`
                 )
                 .join("")}
             </div>`
          : ""}
        ${wa
          ? filas
            ? `<ol class="agentes-linea">${filas}</ol>`
            : `<p class="empty">Esta conversación no tiene nada anotado todavía.</p>`
          : `<p class="empty">Todavía no hay conversaciones.</p>`}
        ${sueltos.length
          ? `<div class="panel-head" style="border-top:1px solid var(--line)">
               <strong>Errores sin conversación</strong>
               <p class="small">
                 Los fallos del modelo, del filtro y del calendario se anotan sin número de
                 teléfono, así que no se pueden atar a un chat. Van aquí para que no se
                 escondan: si uno coincide en la hora con un turno de arriba, es de ese turno.
               </p>
             </div>
             <ol class="agentes-linea">
               ${sueltos
                 .map(
                   (l) => `
                     <li class="agentes-linea-fila">
                       <span class="agentes-linea-hora">${escapeHtml(hora(l.creado_at))}</span>
                       <span class="agentes-linea-quien">${badge(`Error · ${l.origen}`, "rose")}</span>
                       <span class="agentes-linea-que">${escapeHtml(
                         [l.evento, l.detalle && typeof l.detalle === "object"
                           ? Object.entries(l.detalle).map(([k, v]) => `${k}: ${String(v)}`).join(" · ")
                           : ""].filter(Boolean).join(" — ")
                       )}</span>
                     </li>`
                 )
                 .join("")}
             </ol>`
          : ""}
      </div>
    `;
  }

  function agentesWaRevisionesHtml() {
    if (panelAgentes.waError || !panelAgentes.waRevisiones) return "";
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Qué corrigió o frenó el filtro</strong>
          <p class="small">Las últimas veinte respuestas revisadas. Es con lo que se afinan las reglas de arriba.</p>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Cuándo</th><th>Número</th><th>Veredicto</th><th>Observaciones</th><th>Enviado</th></tr></thead>
            <tbody>
              ${panelAgentes.waRevisiones.length
                ? panelAgentes.waRevisiones
                  .map((fila) => `
                    <tr>
                      <td>${escapeHtml(fmtDateTime(fila.creado_at))}</td>
                      <td>+${escapeHtml(fila.wa_id || "")}</td>
                      <td>${agendaBadgeVeredicto(fila.veredicto)}</td>
                      <td>
                        ${(fila.observaciones || []).length
                          ? `<ul class="agenda-obs" style="margin:0">${fila.observaciones.map((obs) => `<li>${escapeHtml(String(obs))}</li>`).join("")}</ul>`
                          : `<span class="small muted">—</span>`}
                        ${fila.borrador && fila.borrador !== fila.enviado
                          ? `<p class="small muted" style="margin:6px 0 0">Borrador: ${escapeHtml(fila.borrador.slice(0, 220))}${fila.borrador.length > 220 ? "…" : ""}</p>`
                          : ""}
                      </td>
                      <td>${escapeHtml((fila.enviado || "").slice(0, 220))}${(fila.enviado || "").length > 220 ? "…" : ""}</td>
                    </tr>`)
                  .join("")
                : `<tr><td colspan="5"><p class="empty">Todavía no hay respuestas revisadas.</p></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function agentesHerramientasDe(clave) {
    const catalogo = globalThis.LRPendientesCatalogo?.herramientas;
    if (clave === "pendientes" && Array.isArray(catalogo)) {
      return {
        donde: "src/modules/lista-pendientes/agente-catalogo.js",
        vivo: true,
        lista: catalogo.map((h) => {
          const propiedades = Object.keys(h.input_schema?.properties || {});
          const obligatorios = h.input_schema?.required || [];
          return {
            nombre: h.name,
            // El catálogo no dice si escribe, así que no se inventa: se muestra sin etiqueta.
            escribe: null,
            que: String(h.description || ""),
            campos: propiedades.length
              ? propiedades.map((campo) => (obligatorios.includes(campo) ? `${campo} (obligatorio)` : campo)).join(", ")
              : "sin parámetros"
          };
        })
      };
    }
    return AGENTES_HERRAMIENTAS[clave] || null;
  }

  function agentesHerramientasHtml() {
    const datos = agentesHerramientasDe(panelAgentes.abierto);
    if (!datos) {
      return `
        <div class="panel">
          <div class="panel-head"><strong>Herramientas</strong></div>
          <div class="empty">
            <p>Este agente no tiene herramientas transcritas aquí.</p>
            <p class="small">O solo conversa, o las declara en su Edge Function y todavía no se anotaron en este panel.</p>
          </div>
        </div>
      `;
    }
    const lista = datos.lista || (datos.soloNombres || []).map((nombre) => ({ nombre, escribe: null, que: "", campos: "" }));
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Herramientas</strong>
          <p class="small">
            ${lista.length === 1 ? "La única cosa" : `Las ${fmtNumber(lista.length)} cosas`} que este agente puede pedir
            que se hagan, además de escribir. El modelo solo las solicita: quien comprueba los permisos y las ejecuta
            es el servidor. ${datos.vivo
              ? "Esta lista se lee en vivo del catálogo del agente, así que no se puede desincronizar."
              : `Están declaradas en <code>${escapeHtml(datos.donde)}</code> y transcritas aquí a mano.`}
          </p>
        </div>
        <div class="agentes-herramientas">
          ${lista
            .map(
              (h) => `
                <div class="agentes-herramienta">
                  <div class="agentes-herramienta-cabecera">
                    <code>${escapeHtml(h.nombre)}</code>
                    ${h.escribe === true ? badge("Cambia datos", "amber") : h.escribe === false ? badge("Solo consulta", "sky") : ""}
                  </div>
                  ${h.que ? `<p class="agentes-herramienta-que">${escapeHtml(h.que)}</p>` : ""}
                  ${h.campos ? `<p class="agentes-herramienta-campos">Parámetros: <code>${escapeHtml(h.campos)}</code></p>` : ""}
                </div>
              `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  // Hasta dónde llega solo. Para el asistente de WhatsApp los límites son los que están
  // guardados ahora mismo, no un texto fijo: si se cambia el tope del día en la Agenda, aquí
  // cambia también.
  function agentesPermisosHtml() {
    if (panelAgentes.abierto !== AGENTES_WA) {
      return `
        <div class="panel">
          <div class="panel-head"><strong>Permisos</strong></div>
          <div class="empty">
            <p>Este agente actúa con los permisos de su Edge Function, que son los mismos para todo lo que hace.</p>
            <p class="small">No hay nada que ajustar por agente desde aquí: se cambia en el código de la función y en las políticas de la base.</p>
          </div>
        </div>
      `;
    }
    if (panelAgentes.waError || !panelAgentes.waEstandares) return "";
    const e = panelAgentes.waEstandares;
    const descuento = Number(e.limites?.descuento_max_pct ?? 0);
    const encendido = panelAgentes.waConfig?.bot_activo !== false;
    const puede = [
      "Leer y escribir en las conversaciones y los mensajes de su propio WhatsApp.",
      "Crear una cita y su evento en el calendario de Google, con enlace de Meet, después de que la persona confirme.",
      "Abrir una solicitud para el equipo y transferir la conversación a una persona."
    ];
    const noPuede = [
      "Reprogramar o cancelar una cita: solo puede dejarlo anotado.",
      "Cobrar, pedir datos de pago o enviar números de cuenta.",
      descuento ? `Pasar del ${fmtNumber(descuento)} % de descuento.` : "Ofrecer descuentos, promociones ni nada gratis.",
      "Decir un precio que no esté en su conocimiento, ni prometer resultados."
    ];
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Permisos</strong>
          ${encendido ? badge("Actúa solo", "amber") : badge("Apagado", "rose")}
          <p class="small">
            Nada de esto se lo cree el modelo: lo comprueba el servidor antes de enviar cada
            mensaje y antes de ejecutar cada herramienta. ${encendido
              ? "Para reservar necesita un sí: la primera vez que lo intenta solo enseña el resumen, y la cita se crea en el mensaje siguiente."
              : "Ahora está apagado y no contesta; se enciende en Agenda."}
          </p>
        </div>
        <div class="agentes-herramientas">
          <div class="agentes-herramienta">
            <div class="agentes-herramienta-cabecera"><code>Puede</code></div>
            <p class="agentes-herramienta-que">${puede.map(escapeHtml).join("<br />")}</p>
          </div>
          <div class="agentes-herramienta">
            <div class="agentes-herramienta-cabecera"><code>No puede</code></div>
            <p class="agentes-herramienta-que">${noPuede.map(escapeHtml).join("<br />")}</p>
          </div>
          <div class="agentes-herramienta">
            <div class="agentes-herramienta-cabecera"><code>Límites</code></div>
            <p class="agentes-herramienta-que">${[
              `Como máximo ${fmtNumber(Number(e.largo_max ?? 700))} caracteres por mensaje.`,
              "Como máximo dos horarios concretos por mensaje.",
              "Dos intentos: si el filtro lo frena las dos veces, se envía la respuesta segura y la conversación queda para una persona.",
              "El tope de citas por día y la anticipación mínima los pone la Agenda, en Horario y reserva."
            ].map(escapeHtml).join("<br />")}</p>
          </div>
        </div>
      </div>
    `;
  }

  // ── La ficha, por secciones ──────────────────────────────────────────
  // La etiqueta dice de entrada si lo de esa sección se puede cambiar desde aquí, si solo
  // informa o si lo manda el código. Sin eso, un campo editable y una ficha de solo lectura
  // se ven igual y se pierde el rato intentando cambiar algo que no se cambia desde el panel.
  function agentesSeccionHtml(id, titulo, explicacion, cuerpo, etiqueta) {
    if (!cuerpo || !String(cuerpo).trim()) return "";
    return `
      <section class="agentes-seccion" id="${id}">
        <h2 class="agentes-seccion-titulo">
          ${escapeHtml(titulo)}${etiqueta ? ` ${badge(etiqueta, etiqueta === "Configurable" ? "green" : "")}` : ""}
          <span>${escapeHtml(explicacion)}</span>
        </h2>
        ${cuerpo}
      </section>
    `;
  }

  // Las tandas: escribirle a un segmento entero con una plantilla aprobada por Meta, leyendo
  // antes lo que le llega a cada uno. Va en la ficha del asistente porque sale por su número
  // y con su token, y porque mientras una tanda está viva es a él a quien le contestan.
  //
  // Acá solo está el hueco y la explicación; lo que se dibuja dentro lo pone acrm-tandas.js.
  function agentesWaTandasHtml() {
    return `
      <div class="panel">
        <p class="small">
          Lo que se aprueba es la frase de cada contacto, no el mensaje entero: el cuerpo de la
          plantilla ya pasó por Meta y es el mismo para todo el segmento. Aprobar deja huella,
          y corregir el texto después devuelve la fila a «sin revisar».
        </p>
        <p class="small">
          A quien escriba después de que aprueben su mensaje no le sale nada: esa conversación
          la atiende una persona. Un lead recibe un reenganche por tramo —caliente, tibio y
          frío—, con tres días de espera entre uno y otro, y no se le vuelve a escribir si el
          segmento ya no es el suyo.
        </p>
        <div id="agentesTandas"></div>
      </div>
    `;
  }

  // El botón que reubica a cada lead en la etiqueta que le toca hoy. Vive en la ficha de este
  // agente porque es su trabajo: las reglas le quitan de encima lo que se puede contar, y él
  // lee las conversaciones que quedan.
  function agentesCrmEtiquetasHtml() {
    return `
      <div class="panel">
        <div id="agentesEtiquetas"></div>
      </div>
    `;
  }

  const api = {configurar, agentesUsd, agentesRotulo, agentesNombre, agentesFila, agentesMotivo, agentesWaMedir, agentesWaCuentas, agentesWaMedidasHtml, agentesWaEventos, agentesDelMes, agentesCorto, agentesResumenHtml, agentesAlertas, agentesRayitaHtml, agentesFilaHtml, agentesListaHtml, agentesPorPersonaHtml, agentesPorDiaHtml, agentesAltaHtml, agentesRecursoHtml, agentesRecursosHtml, agentesGastoFichaHtml, agentesWaEstandaresHtml, agentesWaModulosLeerBorrador, agentesWaModulosHtml, agentesWaDerivacionHtml, agentesWaCanalHtml, agentesWaModelosHtml, agentesWaCierreHtml, agentesWaSeguimientoHtml, agentesWaConocimientoHtml, agentesWaColaHtml, agentesWaCriterioHtml, agentesWaOrigenesHtml, agentesWaPermitidosHtml, agentesWaPruebaHtml, agentesWaRegistroHtml, agentesWaRevisionesHtml, agentesHerramientasDe, agentesHerramientasHtml, agentesPermisosHtml, agentesSeccionHtml, agentesWaTandasHtml, agentesCrmEtiquetasHtml};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRAgentesPantalla = api;
})(typeof window === 'undefined' ? globalThis : window);
