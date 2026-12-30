(function (root) {
  'use strict';

  // La pantalla de la agenda, entera: el calendario, los chats del asistente de WhatsApp, el panel
  // de estándares y el alta de una cuenta nueva, con lo que la pinta y lo que la carga.
  //
  // DONDE CAÍA EL CORTE ANTES, Y POR QUÉ CAMBIÓ. Hasta la tanda 51 este archivo decía que
  // agendaModule y agendaRerender se quedaban en el index, con este motivo escrito:
  //
  //     agendaModule   — es el marco de la pantalla; llama a render y lo llaman desde fuera
  //     agendaRerender — repinta: lee state.active, que es del marco
  //
  // Era el criterio correcto mientras el objetivo fuese ordenar el index.html. Dejó de serlo en la
  // tanda 45, cuando pasó a ser vender la Suite: el index es del cliente, lleva su marca y su
  // configuración, y por eso no se actualiza nunca. Una pantalla que vive allí es una pantalla que
  // el cliente no puede recibir arreglada. Lo que está atado al marco ya no se queda: recibe el
  // marco por configurar(), que es lo que hacen ahora shell, header y state.
  //
  // Lo único que sigue fuera, y que de verdad no es de aquí:
  //
  //   · agendarVolcadoDeSesion — no es la agenda. Es «agendar» un volcado de la sesión, otra
  //     palabra. Falso positivo del prefijo; la herramienta lo expulsó sola al ver que nada del
  //     grupo lo nombra.
  //   · el window.setInterval que refresca la vista cada cinco minutos — arranca al cargar la
  //     página, como el resto del arranque. El index lo conserva y recupera del api las dos
  //     funciones que necesita.
  //
  // CUATRO INYECCIONES DESAPARECIERON con esta tanda. El index pasaba agendaModule,
  // cargarAgendaResumen, cargarAgendaChat y cargarAgendaConfig para que el resto del archivo
  // pudiera llamarlas; ahora viven aquí y esas llamadas son locales. Es el mismo efecto que tuvo
  // panelFinancial en la tanda 49: el cable que existía para rodear la frontera sobra en cuanto la
  // frontera se mueve.
  //
  // Las nueve cosas de abajo llegan por configurar(). panelAgenda es el objeto de estado que se
  // agrupó antes de la primera extracción (ver MODULARIDAD.md): catorce de sus campos se reasignan,
  // y mientras fueron variables sueltas la copia que el index recupera se habría quedado congelada.
  // Sigue declarado en el index porque allí quedan cinco usos suyos, el setInterval entre ellos.

  // DEPENDENCIAS IMPLÍCITAS — 9 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 6 módulos:
  //   LRSupabase      ensureSharedPendingClient (3 veces), sharedPendingConfig
  //   LRACRMWhatsApp  acrmWaMediaHtml, acrmWaTextoMsg, acrmWaMediaFirmarDe
  //   LRIdentidad     hasSuiteAccess
  //   LRFormato       escapeHtml (78 veces)
  //   LRIconos        icons
  //   LRFechas        localDayKey

  // La pantalla de la agenda entró en la tanda 51 y con ella sus tres cargas. Estas tres piezas
  // del marco son lo que necesitaron; a cambio, cuatro inyecciones desaparecieron, porque lo que
  // el index le pasaba ahora vive aquí. Ver MODULARIDAD.md.
  let shell = () => {};
  let header = () => "";
  let state = null;

  let panelAgenda = {};
  let getSuiteAccessSession = () => {};
  let AGENDA_VENTANA_MS = 0;
  let AGENDA_DIAS_SEMANA = [];
  let AGENDA_ALTA_CAMPOS = [];
  let AGENDA_ALTA_IDENTIDAD = [];

  function configurar(deps) {
    if (deps.panelAgenda !== undefined) panelAgenda = deps.panelAgenda;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.header !== undefined) header = deps.header;
    if (deps.state !== undefined) state = deps.state;
    if (deps.getSuiteAccessSession !== undefined) getSuiteAccessSession = deps.getSuiteAccessSession;
    if (deps.AGENDA_VENTANA_MS !== undefined) AGENDA_VENTANA_MS = deps.AGENDA_VENTANA_MS;
    if (deps.AGENDA_DIAS_SEMANA !== undefined) AGENDA_DIAS_SEMANA = deps.AGENDA_DIAS_SEMANA;
    if (deps.AGENDA_ALTA_CAMPOS !== undefined) AGENDA_ALTA_CAMPOS = deps.AGENDA_ALTA_CAMPOS;
    if (deps.AGENDA_ALTA_IDENTIDAD !== undefined) AGENDA_ALTA_IDENTIDAD = deps.AGENDA_ALTA_IDENTIDAD;
  }

  function agendaZona() {
    return panelAgenda.resumen?.zona_horaria || panelAgenda.config?.zona_horaria || "America/Lima";
  }

  function agendaHora(iso) {
    return new Intl.DateTimeFormat("es-PE", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: agendaZona()
    }).format(new Date(iso));
  }

  function agendaDiaLargo(iso) {
    return new Intl.DateTimeFormat("es-PE", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      timeZone: agendaZona()
    }).format(new Date(iso));
  }

  function agendaClaveDia(iso) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: agendaZona(), dateStyle: "short" })
      .format(new Date(iso));
  }

  function agendaDesdeAhora(iso) {
    if (!iso) return "sin registro";
    const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutos < 1) return "ahora mismo";
    if (minutos < 60) return `hace ${minutos} min`;
    const horas = Math.round(minutos / 60);
    if (horas < 24) return `hace ${horas} h`;
    return `hace ${Math.round(horas / 24)} d`;
  }

  // Las fechas de los formularios se escriben en hora local del navegador (Lima).
  function agendaLocalInput(iso) {
    const fecha = new Date(iso);
    const desfase = fecha.getTimezoneOffset() * 60000;
    return new Date(fecha.getTime() - desfase).toISOString().slice(0, 16);
  }

  async function agendaLlamar(accion, cuerpo = {}) {
    const client = ensureSharedPendingClient();
    if (!client) throw new Error("Sin conexión con Supabase.");
    const { data: sesion } = await client.auth.getSession();
    const token = sesion?.session?.access_token;
    if (!token) throw new Error("La sesión caducó: vuelve a iniciar sesión.");
    const config = sharedPendingConfig();
    const respuesta = await fetch(`${config.url}/functions/v1/agenda-panel`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        apikey: config.anonKey
      },
      body: JSON.stringify({ accion, ...cuerpo })
    });
    const salida = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(salida?.error || `La función respondió ${respuesta.status}`);
    return salida;
  }

  async function agendaConCliente(trabajo, etiqueta) {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession()) {
      panelAgenda.error = "Inicia sesión para ver la agenda.";
      return null;
    }
    try {
      const salida = await trabajo(client);
      panelAgenda.error = "";
      return salida;
    } catch (error) {
      panelAgenda.error = `${etiqueta}: ${error?.message || error}`;
      return null;
    }
  }

  function agendaLineas(valor) {
    return String(valor || "")
      .split("\n")
      .map((linea) => linea.trim())
      .filter(Boolean);
  }

  function agendaTexto(lista) {
    return (Array.isArray(lista) ? lista : []).join("\n");
  }

  // Horario: "09:00-13:00, 15:00-18:00" por día. Lo que no cuadre se descarta al guardar y la
  // RPC de huecos también lo ignora, así que un día mal escrito no ofrece horas raras.
  function agendaHorarioTexto(bloques) {
    return (Array.isArray(bloques) ? bloques : [])
      .map((bloque) => `${bloque?.[0] || ""}-${bloque?.[1] || ""}`)
      .filter((texto) => texto.length > 1)
      .join(", ");
  }

  function agendaHorarioParse(texto) {
    return String(texto || "")
      .split(",")
      .map((parte) => parte.trim())
      .filter(Boolean)
      .map((parte) => parte.split("-").map((hora) => hora.trim()))
      .filter(([abre, cierra]) => /^\d{1,2}:\d{2}$/.test(abre || "") && /^\d{1,2}:\d{2}$/.test(cierra || ""))
      .map(([abre, cierra]) => [abre, cierra]);
  }

  // Tipos de reunión, una por línea: id | nombre | minutos | modalidad | descripción
  function agendaTiposTexto(tipos) {
    return (Array.isArray(tipos) ? tipos : [])
      .map((tipo) => [tipo.id, tipo.nombre, tipo.duracion_min, tipo.modalidad || "", tipo.descripcion || ""].join(" | "))
      .join("\n");
  }

  function agendaTiposParse(texto) {
    return agendaLineas(texto)
      .map((linea) => linea.split("|").map((parte) => parte.trim()))
      .filter((partes) => partes[0] && partes[1])
      .map((partes) => ({
        id: partes[0],
        nombre: partes[1],
        duracion_min: Number(partes[2]) || 30,
        modalidad: partes[3] || "",
        descripcion: partes[4] || ""
      }));
  }

  function agendaBadgeEstado(estado) {
    const mapa = {
      confirmada: ["green", "Confirmada"],
      atendida: ["sky", "Atendida"],
      cancelada: ["rose", "Cancelada"],
      no_asistio: ["amber", "No asistió"]
    };
    const [color, texto] = mapa[estado] || ["", estado];
    return `<span class="badge ${color}">${escapeHtml(texto)}</span>`;
  }

  function agendaBadgeVeredicto(veredicto) {
    const mapa = {
      aprobado: ["green", "Aprobada"],
      corregido: ["amber", "Corregida"],
      frenado: ["rose", "Frenada"]
    };
    const [color, texto] = mapa[veredicto] || ["", veredicto];
    return `<span class="badge ${color}">${escapeHtml(texto)}</span>`;
  }

  function agendaEstadoHtml() {
    const salud = panelAgenda.resumen?.salud || {};
    const activo = panelAgenda.resumen?.bot_activo !== false;
    const errores = Number(salud.errores_7d || 0);
    return `
      <div class="panel">
        <div class="agenda-estado">
          <span class="badge ${activo ? "green" : "amber"}">${activo ? "Asistente activo" : "Asistente apagado"}</span>
          <span class="badge">Último mensaje: ${escapeHtml(agendaDesdeAhora(salud.ultimo_entrante))}</span>
          <span class="badge">Última respuesta: ${escapeHtml(agendaDesdeAhora(salud.ultima_respuesta))}</span>
          <span class="badge ${errores ? "rose" : "green"}">${errores} ${errores === 1 ? "error" : "errores"} en 7 días</span>
          <span class="badge ${salud.calendario === "configurado" ? "green" : "amber"}">
            ${salud.calendario === "configurado" ? "Calendario del agente configurado" : "Falta configurar el calendario del agente"}
          </span>
          <button class="btn" type="button" data-agenda-accion="bot" data-valor="${activo ? "off" : "on"}">
            ${activo ? "Apagar asistente" : "Encender asistente"}
          </button>
          <button class="btn" type="button" data-agenda-accion="recargar">${icons.refresh} Actualizar</button>
        </div>
        <div class="agenda-obs">${(panelAgenda.resumen?.calendarios || []).map(c => `<p><strong>${escapeHtml(c.nombre)}</strong> · ${c.estado === "sincronizado" ? `Sincronizado · ${c.cantidad} reuniones` : `Pendiente de conexión${c.cache ? " · mostrando última copia guardada" : ""}: ${escapeHtml(c.error || "Revisa el acceso al calendario")}`}</p>`).join("")}</div>
        ${salud.ultimo_error
          ? `<p class="agenda-obs">Último error (${escapeHtml(salud.ultimo_error.origen || "")}): ${escapeHtml(salud.ultimo_error.evento || "")} · ${escapeHtml(agendaDesdeAhora(salud.ultimo_error.creado_at))}</p>`
          : ""}
      </div>`;
  }

  function agendaMetricasHtml() {
    const contadores = panelAgenda.resumen?.contadores || {};
    const citas = (panelAgenda.resumen?.citas || []).filter((cita) => cita.estado === "confirmada");
    const tarjetas = [
      ["Citas hoy", contadores.citas_hoy ?? 0, "Confirmadas para hoy"],
      ["Próximas", citas.length, `Confirmadas en ${panelAgenda.rango} días`],
      ["Chats por ver", contadores.chats_atencion ?? 0, `${contadores.chats_humano ?? 0} atendidos por una persona`],
      ["Frenadas", contadores.revisiones_frenadas_7d ?? 0, "Respuestas detenidas en 7 días"]
    ];
    return `
      <div class="metrics">
        ${tarjetas
          .map(
            ([etiqueta, valor, detalle]) => `
              <article class="metric-card">
                <div class="metric-head"><p class="metric-label">${escapeHtml(etiqueta)}</p></div>
                <p class="metric-value">${escapeHtml(String(valor))}</p>
                <p class="metric-detail">${escapeHtml(detalle)}</p>
              </article>`
          )
          .join("")}
      </div>`;
  }

  // Indicadores consolidados: se muestran en el encabezado sin ocupar dos paneles extra.
  function agendaCabeceraResumenHtml() {
    const salud = panelAgenda.resumen?.salud || {};
    const contadores = panelAgenda.resumen?.contadores || {};
    const citas = (panelAgenda.resumen?.citas || []).filter(c => c.estado === "confirmada");
    const activo = panelAgenda.resumen?.bot_activo !== false;
    const calendarios = panelAgenda.resumen?.calendarios || [];
    const conectados = calendarios.filter(c => c.estado === "sincronizado").length;
    const errores = Number(salud.errores_7d || 0);
    const indicadores = [
      ["Hoy", contadores.citas_hoy ?? 0],
      ["Próximas", citas.length],
      ["Chats por ver", contadores.chats_atencion ?? 0],
      ["Frenadas", contadores.revisiones_frenadas_7d ?? 0]
    ];
    return '<div class="agenda-header-resumen">'+
      '<div class="agenda-header-indicadores">'+indicadores.map(([titulo,valor]) =>
        '<span class="agenda-header-indicador"><strong>'+escapeHtml(String(valor))+'</strong> '+escapeHtml(titulo)+'</span>'
      ).join("")+'</div>'+
      '<details class="agenda-header-estado"><summary title="Ver estado, sincronización y controles del asistente">'+
        '<span class="agenda-header-punto '+(activo?'ok':'alerta')+'"></span>'+
        (activo?'Asistente activo':'Asistente apagado')+
        ' · Google '+conectados+'/'+calendarios.length+
        (errores?' · '+errores+' errores':'')+' <span aria-hidden="true">⌄</span></summary>'+
        '<div class="agenda-header-desplegable">'+
          '<p>Último mensaje: '+escapeHtml(agendaDesdeAhora(salud.ultimo_entrante))+
          ' · Última respuesta: '+escapeHtml(agendaDesdeAhora(salud.ultima_respuesta))+'</p>'+
          '<p>'+errores+' errores en 7 días · '+(salud.calendario==='configurado'?'Calendario del agente configurado':'Falta configurar el calendario del agente')+'</p>'+
          calendarios.map(c=>'<p><strong>'+escapeHtml(c.nombre)+'</strong>: '+
            (c.estado==='sincronizado'?'Sincronizado · '+escapeHtml(String(c.cantidad??0))+' reuniones':
            'Pendiente · '+escapeHtml(c.error||'Revisar acceso'))+'</p>').join("")+
          (salud.ultimo_error?'<p>Último error: '+escapeHtml(salud.ultimo_error.evento||'')+
            ' · '+escapeHtml(agendaDesdeAhora(salud.ultimo_error.creado_at))+'</p>':'')+
          '<div class="agenda-header-acciones">'+
            '<button class="btn" type="button" data-agenda-accion="bot" data-valor="'+(activo?'off':'on')+'">'+
              (activo?'Apagar asistente':'Encender asistente')+'</button>'+
            '<button class="btn" type="button" data-agenda-accion="recargar">'+icons.refresh+' Actualizar</button>'+
          '</div>'+
        '</div></details></div>';
  }

  function agendaCitaHtml(cita) {
    const moviendo = panelAgenda.moviendo === cita.id;
    const diagnostico = cita.diagnostico && Object.keys(cita.diagnostico).length
      ? Object.entries(cita.diagnostico).map(([clave, valor]) => `${clave}: ${valor}`).join(" · ")
      : "";
    return `
      <div class="agenda-cita">
        <span class="agenda-cita-hora">${cita.dia_completo ? "Todo el día" : escapeHtml(agendaHora(cita.inicio))}</span>
        <span class="agenda-cita-quien">
          <strong>${escapeHtml(cita.nombre || "Sin nombre")}${cita.marca ? ` · ${escapeHtml(cita.marca)}` : ""}</strong>
          <span class="small">${escapeHtml(cita.motivo || cita.tipo || "Reunión")}${cita.wa_id ? ` · +${escapeHtml(cita.wa_id)}` : ""}</span>
          <span class="small muted">${escapeHtml(cita.origen === "asistente" ? "Agente LR WhatsApp" : (cita.responsables || []).join(" · ") || cita.diagnostico?.responsable || "Equipo LR")}${cita.cache ? " · copia guardada" : ""}</span>
          ${diagnostico ? `<span class="small muted">${escapeHtml(diagnostico)}</span>` : ""}
        </span>
        ${agendaBadgeEstado(cita.estado)}
        ${cita.meet_url && /^https:\/\//i.test(cita.meet_url) ? `<a class="badge sky" href="${escapeHtml(cita.meet_url)}" target="_blank" rel="noopener">Meet</a>` : ""}
        ${cita.externo ? (cita.google_url && /^https:\/\//i.test(cita.google_url) ? `<a class="btn" href="${escapeHtml(cita.google_url)}" target="_blank" rel="noopener noreferrer">Ver en Google Calendar</a>` : "") : cita.estado === "confirmada"
          ? moviendo
            ? `
              <input class="agenda-input" style="max-width:220px" type="datetime-local" data-agenda-mover-valor="${cita.id}" value="${agendaLocalInput(cita.inicio)}" />
              <button class="btn primary" type="button" data-agenda-accion="mover-guardar" data-cita="${cita.id}">Guardar</button>
              <button class="btn" type="button" data-agenda-accion="mover-cancelar">Dejar</button>`
            : `
              <button class="btn" type="button" data-agenda-accion="mover" data-cita="${cita.id}">Mover</button>
              <button class="btn" type="button" data-agenda-accion="cancelar-cita" data-cita="${cita.id}">Cancelar</button>`
          : ""}
      </div>`;
  }

  // Vista de calendario local; no cambia la API ni los datos de la agenda.
  function agendaCalendarioFechaLima(iso) {
    const partes = new Intl.DateTimeFormat("en-US", {
      timeZone: agendaZona(), year:"numeric", month:"2-digit", day:"2-digit"
    }).formatToParts(new Date(iso));
    const dato = (tipo) => partes.find(p => p.type === tipo)?.value || "";
    return dato("year")+"-"+dato("month")+"-"+dato("day");
  }

  function agendaCalendarioDesplazar(fecha, dias) {
    const d = new Date(fecha+"T12:00:00Z");
    d.setUTCDate(d.getUTCDate()+dias);
    return d.toISOString().slice(0,10);
  }

  function agendaCalendarioInicio(fecha, vista) {
    if (vista === "dia") return fecha;
    const base = vista === "mes" ? fecha.slice(0,7)+"-01" : fecha;
    const d = new Date(base+"T12:00:00Z");
    const desplazamiento = (d.getUTCDay()+6)%7;
    return agendaCalendarioDesplazar(base,-desplazamiento);
  }

  function agendaCalendarioConfigurar() {
    panelAgenda.desde = agendaCalendarioInicio(panelAgenda.calendarioFecha,panelAgenda.calendarioVista);
    panelAgenda.rango = panelAgenda.calendarioVista === "dia" ? 1 : panelAgenda.calendarioVista === "mes" ? 42 : 7;
  }

  function agendaCalendarioEtiqueta(fecha, opciones) {
    return new Intl.DateTimeFormat("es-PE",{timeZone:"UTC",...opciones}).format(new Date(fecha+"T12:00:00Z"));
  }

  function agendaCalendarioMinutos(iso) {
    const partes = new Intl.DateTimeFormat("en-US",{
      timeZone:agendaZona(),hour:"2-digit",minute:"2-digit",hourCycle:"h23"
    }).formatToParts(new Date(iso));
    return Number(partes.find(p=>p.type==="hour")?.value||0)*60+
      Number(partes.find(p=>p.type==="minute")?.value||0);
  }

  function agendaCalendarioColor(cita) {
    if (cita.origen === "asistente" || cita.responsables?.includes("Agente LR WhatsApp")) return "agente";
    if (cita.responsables?.includes("Diego") && cita.responsables?.includes("Jorge Luis")) return "equipo";
    return cita.responsables?.includes("Jorge Luis") ? "jorge" : "diego";
  }

  function agendaCalendarioEvento(cita, indice, compacto) {
    const hora = cita.dia_completo ? "Todo el día" : agendaHora(cita.inicio);
    const nombre = escapeHtml(cita.nombre || "Sin título");
    const responsables = escapeHtml((cita.responsables||[]).join(" · ") || (cita.origen==="asistente" ? "Agente LR WhatsApp" : "Equipo LR"));
    return '<button type="button" class="agenda-cal-evento '+agendaCalendarioColor(cita)+
      '" data-agenda-accion="ver-evento" data-indice="'+indice+
      '" title="'+escapeHtml(hora+" · "+(cita.nombre||"Reunión")+" · "+(cita.responsables||[]).join(", "))+'">'+
      '<span class="agenda-cal-evento-hora">'+escapeHtml(hora)+'</span> '+
      '<span class="agenda-cal-evento-nombre">'+nombre+'</span>'+
      (compacto?'':'<small>'+responsables+'</small>')+'</button>';
  }

  function agendaCalendarioMes(citas) {
    const inicio = agendaCalendarioInicio(panelAgenda.calendarioFecha,"mes");
    const hoy = agendaCalendarioFechaLima(new Date().toISOString());
    let html = '<div class="agenda-cal-mes">';
    ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].forEach(d => html+='<div class="agenda-cal-mes-dia-semana">'+d+'</div>');
    for(let n=0;n<42;n++){
      const dia=agendaCalendarioDesplazar(inicio,n);
      const eventos=citas.map((c,i)=>({c,i})).filter(x=>agendaCalendarioFechaLima(x.c.inicio)===dia);
      const fuera=dia.slice(0,7)!==panelAgenda.calendarioFecha.slice(0,7);
      html+='<div class="agenda-cal-celda'+(fuera?' fuera':'')+(dia===hoy?' hoy':'')+'">'+
        '<button class="agenda-cal-fecha" type="button" data-agenda-accion="ir-dia" data-fecha="'+dia+'">'+Number(dia.slice(8))+'</button>'+
        eventos.slice(0,6).map(x=>agendaCalendarioEvento(x.c,x.i,true)).join("")+
        (eventos.length>6?'<button class="agenda-cal-mas" type="button" data-agenda-accion="ir-dia" data-fecha="'+dia+'">+'+(eventos.length-6)+' reuniones</button>':'')+'</div>';
    }
    return html+'</div>';
  }

  function agendaCalendarioHoras(citas, dias) {
    const inicio=agendaCalendarioInicio(panelAgenda.calendarioFecha,panelAgenda.calendarioVista);
    const primero=6, ultimo=23, alto=55, altoEvento=18, separacion=4;
    const columnas=Array.from({length:dias},(_,d)=>{
      const fecha=agendaCalendarioDesplazar(inicio,d);
      const delDia=citas.map((c,i)=>({c,i})).filter(x=>agendaCalendarioFechaLima(x.c.inicio)===fecha);
      const todoElDia=delDia.filter(x=>x.c.dia_completo);
      const eventosHora=delDia.filter(x=>!x.c.dia_completo).map(x=>{
        const desde=agendaCalendarioMinutos(x.c.inicio);
        const duracion=x.c.fin?Math.max(15,(Date.parse(x.c.fin)-Date.parse(x.c.inicio))/60000):30;
        return {...x,desde,fin:desde+(Number.isFinite(duracion)?duracion:30)};
      }).filter(x=>x.fin>primero*60&&x.desde<ultimo*60).sort((a,b)=>a.desde-b.desde||a.fin-b.fin);
      // Todas las tarjetas ocupan el mismo ancho y alto. Si no caben en su hora,
      // se apilan debajo de la anterior; la etiqueta conserva la hora real.
      let siguiente=0;
      const eventos=[...todoElDia,...eventosHora].map(x=>{
        const top=Math.max(siguiente,x.c.dia_completo?0:(x.desde-primero*60)*alto/60);
        siguiente=top+altoEvento+separacion;
        return {...x,top};
      });
      return {eventos,alto:siguiente};
    });
    const total=Math.max((ultimo-primero)*alto,...columnas.map(c=>c.alto));
    let html='<div class="agenda-cal-scroll"><div class="agenda-cal-semana" style="--agenda-columnas:'+dias+';--agenda-alto:'+total+'px;min-width:'+(dias===1?360:840)+'px">';
    html+='<div class="agenda-cal-cabecera agenda-cal-esquina">GMT-5</div>';
    for(let d=0;d<dias;d++){
      const fecha=agendaCalendarioDesplazar(inicio,d);
      html+='<div class="agenda-cal-cabecera">'+escapeHtml(agendaCalendarioEtiqueta(fecha,{weekday:"short",day:"numeric",month:"short"}))+'</div>';
    }
    html+='<div class="agenda-cal-horas">';
    for(let h=primero;h<ultimo;h++) html+='<div class="agenda-cal-marca">'+String(h).padStart(2,"0")+':00</div>';
    html+='</div>';
    for(let d=0;d<dias;d++){
      html+='<div class="agenda-cal-columna" style="height:'+total+'px">';
      for(let h=primero;h<ultimo;h++) html+='<div class="agenda-cal-linea" style="top:'+((h-primero)*alto)+'px"></div>';
      columnas[d].eventos.forEach(x=>{
        html+='<div class="agenda-cal-posicion" style="top:'+x.top+'px;height:'+altoEvento+'px">'+
          agendaCalendarioEvento(x.c,x.i,true)+'</div>';
      });
      html+='</div>';
    }
    return html+'</div></div>';
  }

  function agendaVistaAgendaHtml() {
    // Una cita cancelada ya no ocupa el calendario: sigue en la ficha de la conversación.
    const citas = [...(panelAgenda.resumen?.citas || [])].filter(c => c.estado !== "cancelada").filter(c =>
      panelAgenda.fuente === "todos" ||
      (panelAgenda.fuente === "asistente"
        ? c.origen === "asistente" || c.responsables?.includes("Agente LR WhatsApp")
        : c.responsables?.includes(panelAgenda.fuente) || c.diagnostico?.responsable === panelAgenda.fuente)
    ).sort((a,b)=>a.inicio.localeCompare(b.inicio));
    const etiqueta = panelAgenda.calendarioVista === "mes"
      ? agendaCalendarioEtiqueta(panelAgenda.calendarioFecha,{month:"long",year:"numeric"})
      : panelAgenda.calendarioVista === "dia"
        ? agendaCalendarioEtiqueta(panelAgenda.calendarioFecha,{weekday:"long",day:"numeric",month:"long"})
        : agendaCalendarioEtiqueta(agendaCalendarioInicio(panelAgenda.calendarioFecha,"semana"),{day:"numeric",month:"long",year:"numeric"});
    const seleccion=Number.isInteger(panelAgenda.eventoAbierto) ? citas[panelAgenda.eventoAbierto] : null;
    return '<div class="panel agenda-cal-panel">'+
        '<div class="agenda-cal-toolbar">'+
          '<div class="agenda-cal-navegacion">'+
            '<button class="btn" type="button" data-agenda-accion="cal-hoy">Hoy</button>'+
            '<button class="btn" type="button" aria-label="Anterior" data-agenda-accion="cal-nav" data-valor="-1">‹</button>'+
            '<button class="btn" type="button" aria-label="Siguiente" data-agenda-accion="cal-nav" data-valor="1">›</button>'+
            '<strong class="agenda-cal-titulo">'+escapeHtml(etiqueta)+'</strong>'+
          '</div>'+
          '<div class="agenda-cal-controles">'+
            '<select class="agenda-input" id="agendaFuente" aria-label="Filtrar reuniones por responsable">'+
              [["todos","Todos"],["Diego","Diego"],["Jorge Luis","Jorge Luis"],["asistente","Agente LR WhatsApp"]].map(x=>
                '<option value="'+x[0]+'" '+(panelAgenda.fuente===x[0]?'selected':'')+'>'+x[1]+'</option>').join("")+
            '</select>'+
            '<input class="agenda-input" type="date" id="agendaDesdeFecha" aria-label="Elegir fecha" value="'+escapeHtml(panelAgenda.calendarioFecha)+'"/>'+
            '<span class="agenda-cal-vistas">'+
            ["dia","semana","mes"].map(v=>
              '<button class="clients-filter '+(panelAgenda.calendarioVista===v?'active':'')+
              '" type="button" data-agenda-accion="cal-vista" data-valor="'+v+'">'+
              ({dia:"Día",semana:"Semana",mes:"Mes"}[v])+'</button>').join("")+
            '</span>'+
            '<button class="btn" type="button" data-agenda-accion="nueva-cita">'+(panelAgenda.nuevaCita?"Cerrar":"Nueva cita")+'</button>'+
          '</div>'+
        '</div>'+
        (panelAgenda.nuevaCita?agendaFormularioCitaHtml():"")+
        '<div class="agenda-cal-leyenda"><span class="diego">Diego</span><span class="jorge">Jorge Luis</span><span class="equipo">Compartidas</span><span class="agente">Agente LR WhatsApp</span></div>'+
        (panelAgenda.calendarioVista==="mes"?agendaCalendarioMes(citas):agendaCalendarioHoras(citas,panelAgenda.calendarioVista==="dia"?1:7))+
        (seleccion?'<div class="agenda-cal-detalle" role="presentation" data-agenda-accion="cerrar-evento">'+
          '<section class="agenda-cal-dialogo" role="dialog" aria-modal="true" aria-label="Detalles de la reunión">'+
            '<div class="agenda-cal-detalle-titulo"><strong class="agenda-cal-detalle-nombre">'+escapeHtml(seleccion.nombre || "Sin título")+'</strong>'+
              '<button class="btn" data-agenda-accion="cerrar-evento" type="button" aria-label="Cerrar detalles">Cerrar ✕</button></div>'+
            '<p class="agenda-cal-detalle-dato"><strong>Fecha y hora:</strong> '+escapeHtml(agendaDiaLargo(seleccion.inicio))+
              (seleccion.dia_completo?' · Todo el día':' · '+escapeHtml(agendaHora(seleccion.inicio))+
                (seleccion.fin?' – '+escapeHtml(agendaHora(seleccion.fin)):'') )+'</p>'+
            '<p class="agenda-cal-detalle-dato"><strong>Responsables:</strong> '+
              escapeHtml((seleccion.responsables||[]).join(" · ") || (seleccion.origen==="asistente"?"Agente LR WhatsApp":"Equipo LR"))+'</p>'+
            (seleccion.motivo?'<p class="agenda-cal-detalle-dato"><strong>Detalle:</strong> '+escapeHtml(seleccion.motivo)+'</p>':'')+
            (seleccion.marca?'<p class="agenda-cal-detalle-dato"><strong>Marca:</strong> '+escapeHtml(seleccion.marca)+'</p>':'')+
            '<div class="agenda-cal-detalle-acciones">'+
              (seleccion.meet_url && /^https:\/\//i.test(seleccion.meet_url)?'<a class="btn" href="'+escapeHtml(seleccion.meet_url)+'" target="_blank" rel="noopener noreferrer">Entrar a Meet</a>':'')+
              (seleccion.google_url && /^https:\/\//i.test(seleccion.google_url)?'<a class="btn" href="'+escapeHtml(seleccion.google_url)+'" target="_blank" rel="noopener noreferrer">Ver en Google Calendar</a>':'')+
            '</div>'+
            (!seleccion.externo?agendaCitaHtml(seleccion):'')+
          '</section></div>':'')+
        (!citas.length?'<p class="empty">No hay reuniones en el rango seleccionado.</p>':'')+
      '</div>';
  }

  function agendaFormularioCitaHtml() {
    const tipos = panelAgenda.resumen?.tipos || panelAgenda.config?.tipos || [];
    return `
      <div class="agenda-form">
        <label class="agenda-field">
          <span>Cuándo</span>
          <input class="agenda-input" type="datetime-local" id="agendaNuevaInicio" />
        </label>
        <label class="agenda-field">
          <span>Duración (min)</span>
          <input class="agenda-input" type="number" min="10" step="5" value="30" id="agendaNuevaDuracion" />
        </label>
        <label class="agenda-field">
          <span>Tipo</span>
          <input class="agenda-input" list="agendaTiposLista" id="agendaNuevoTipo" placeholder="reunion" />
          <datalist id="agendaTiposLista">
            ${(Array.isArray(tipos) ? tipos : []).map((tipo) => `<option value="${escapeHtml(tipo.id || "")}">${escapeHtml(tipo.nombre || "")}</option>`).join("")}
          </datalist>
        </label>
        <label class="agenda-field">
          <span>Nombre</span>
          <input class="agenda-input" type="text" id="agendaNuevoNombre" placeholder="Nombre de la persona" />
        </label>
        <label class="agenda-field">
          <span>Marca</span>
          <input class="agenda-input" type="text" id="agendaNuevaMarca" />
        </label>
        <label class="agenda-field"><span>Responsable</span><select class="agenda-input" id="agendaNuevoResponsable"><option value="jorgeluis@limaretail.com">Jorge Luis</option><option value="diegomachuca@limaretail.com">Diego</option></select></label>
        <label class="agenda-field">
          <span>Correo (invitación)</span>
          <input class="agenda-input" type="email" id="agendaNuevoCorreo" />
        </label>
        <label class="agenda-field ancho">
          <span>Motivo</span>
          <input class="agenda-input" type="text" id="agendaNuevoMotivo" />
        </label>
        <div class="agenda-acciones" style="padding:0">
          <button class="btn primary" type="button" data-agenda-accion="crear-cita" ${panelAgenda.ocupado === "crear-cita" ? "disabled" : ""}>
            ${panelAgenda.ocupado === "crear-cita" ? "Creando…" : "Crear y poner en Google Calendar"}
          </button>
        </div>
      </div>`;
  }

  function agendaVistaChatsHtml() {
    const chats = panelAgenda.resumen?.conversaciones || [];
    const solicitudes = panelAgenda.resumen?.solicitudes || [];
    const activo = panelAgenda.chatActivo
      ? chats.find((chat) => chat.wa_id === panelAgenda.chatActivo) || panelAgenda.chat?.conversacion
      : null;

    return `
      ${solicitudes.length
        ? `
          <div class="panel">
            <div class="panel-head"><strong>Pendiente de una persona · ${solicitudes.length}</strong></div>
            ${solicitudes
              .map((solicitud) => `
                <div class="agenda-cita">
                  <span class="badge amber">${escapeHtml(solicitud.tipo)}</span>
                  <span class="agenda-cita-quien">
                    <strong>+${escapeHtml(solicitud.wa_id || "")}</strong>
                    <span class="small">${escapeHtml(solicitud.detalle || "")}</span>
                  </span>
                  <span class="small muted">${escapeHtml(agendaDesdeAhora(solicitud.creado_at))}</span>
                  <button class="btn" type="button" data-agenda-accion="abrir-chat" data-wa="${escapeHtml(solicitud.wa_id || "")}">Ver chat</button>
                  <button class="btn" type="button" data-agenda-accion="resolver" data-id="${solicitud.id}">Resuelta</button>
                </div>`)
              .join("")}
          </div>`
        : ""}
      <div class="panel agenda-chats">
        <div class="agenda-chat-lista">
          ${chats.length
            ? chats
              .map((chat) => `
                <button class="agenda-chat-item ${chat.wa_id === panelAgenda.chatActivo ? "active" : ""}" type="button" data-agenda-accion="abrir-chat" data-wa="${escapeHtml(chat.wa_id)}">
                  <strong>${escapeHtml(chat.nombre || `+${chat.wa_id}`)}</strong>
                  <span class="small muted">${escapeHtml(agendaDesdeAhora(chat.ultimo_mensaje_at))} · ${escapeHtml(chat.etapa)}</span>
                  <span style="display:flex;gap:6px;flex-wrap:wrap">
                    ${chat.estado === "humano" ? `<span class="badge sky">La atiende una persona</span>` : ""}
                    ${chat.atencion ? `<span class="badge amber">${escapeHtml(chat.atencion)}</span>` : ""}
                  </span>
                </button>`)
              .join("")
            : `<p class="empty">Todavía no hay conversaciones.</p>`}
        </div>
        <div class="agenda-chat-panel">
          ${activo
            ? `
              <div class="panel-head" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                <strong>${escapeHtml(activo.nombre || `+${activo.wa_id}`)} · +${escapeHtml(activo.wa_id)}</strong>
                <button class="btn" type="button" data-agenda-accion="tomar" data-wa="${escapeHtml(activo.wa_id)}" data-valor="${activo.estado === "humano" ? "bot" : "humano"}">
                  ${activo.estado === "humano" ? "Devolver al asistente" : "Tomar la conversación"}
                </button>
              </div>
              <div class="agenda-mensajes">
                ${(panelAgenda.chat?.mensajes || [])
                  // Sin saltos ni sangría dentro de la burbuja: es pre-wrap y los dibujaría.
                  .map((mensaje) => `<div class="agenda-msg ${escapeHtml(mensaje.rol)}"><span class="agenda-msg-quien">${mensaje.rol === "cliente" ? "Cliente" : mensaje.rol === "equipo" ? escapeHtml(mensaje.enviado_por || "Equipo") : "Asistente"} · ${escapeHtml(agendaHora(mensaje.creado_at))}</span>${acrmWaMediaHtml(mensaje)}${escapeHtml(acrmWaTextoMsg(mensaje))}</div>`)
                  .join("") || `<p class="empty">${panelAgenda.chat ? "Sin mensajes." : "Cargando…"}</p>`}
              </div>
              ${agendaVentanaHtml()}
              <div class="agenda-form" style="grid-template-columns:minmax(0,1fr)">
                <label class="agenda-field">
                  <span>Responder a mano (sale del número de la agencia)</span>
                  <textarea class="agenda-area" id="agendaRespuesta" placeholder="Escribe la respuesta…"></textarea>
                </label>
                <div class="agenda-acciones" style="padding:0">
                  <button class="btn primary" type="button" data-agenda-accion="enviar" data-wa="${escapeHtml(activo.wa_id)}" ${panelAgenda.ocupado === "enviar" || agendaVentanaCerrada() ? "disabled" : ""}>
                    ${panelAgenda.ocupado === "enviar" ? "Enviando…" : "Enviar por WhatsApp"}
                  </button>
                  ${agendaVentanaCerrada()
                    ? ""
                    : activo.estado === "humano" ? "" : `<span class="small muted">El asistente sigue respondiendo solo; tómala si quieres que deje de hacerlo.</span>`}
                </div>
              </div>
              ${(panelAgenda.chat?.citas || []).length
                ? `
                  <div class="panel-head"><strong>Citas de este número</strong></div>
                  ${panelAgenda.chat.citas.map(agendaCitaHtml).join("")}`
                : ""}`
            : `<p class="empty">Elige una conversación.</p>`}
        </div>
      </div>`;
  }

  function agendaUltimoDelCliente() {
    const suyos = (panelAgenda.chat?.mensajes || [])
      .filter((mensaje) => mensaje.rol === "cliente" && mensaje.creado_at)
      .map((mensaje) => Date.parse(mensaje.creado_at))
      .filter((fecha) => Number.isFinite(fecha));
    // Por el máximo y no por el último de la lista: así da igual en qué orden vengan.
    return suyos.length ? Math.max(...suyos) : null;
  }

  function agendaVentanaCerrada() {
    const ultimo = agendaUltimoDelCliente();
    // Sin ningún mensaje suyo no hay forma de saberlo, y bloquear a ciegas estorbaría más.
    if (!ultimo) return false;
    return Date.now() - ultimo > AGENDA_VENTANA_MS;
  }

  function agendaVentanaHtml() {
    const ultimo = agendaUltimoDelCliente();
    if (!ultimo) return "";
    const restan = AGENDA_VENTANA_MS - (Date.now() - ultimo);
    if (restan <= 0) {
      return `<p class="agenda-estado">WhatsApp ya no deja escribirle: pasaron más de 24 horas desde su último mensaje, y fuera de esa ventana Meta solo acepta plantillas aprobadas, que todavía no tenemos. Hay que esperar a que escriba de nuevo o buscarlo por otro medio.</p>`;
    }
    if (restan < 4 * 60 * 60 * 1000) {
      const horas = Math.max(1, Math.round(restan / (60 * 60 * 1000)));
      return `<p class="agenda-estado">Quedan unas ${horas} ${horas === 1 ? "hora" : "horas"} para responderle: a las 24 horas de su último mensaje, WhatsApp cierra la ventana y ya no se le puede escribir.</p>`;
    }
    return "";
  }

  function agendaVistaReglasHtml() {
    if (!panelAgenda.config) return `<div class="panel"><p class="empty">Cargando las reglas…</p></div>`;
    const c = panelAgenda.config;
    return `
      <div class="panel">
        <div class="panel-head"><strong>Horario de atención</strong></div>
        <div class="agenda-form">
          ${AGENDA_DIAS_SEMANA.map(([dia, nombre]) => `
            <label class="agenda-field">
              <span>${nombre}</span>
              <input class="agenda-input" type="text" data-agenda-horario="${dia}" value="${escapeHtml(agendaHorarioTexto(c.horario?.[dia]))}" placeholder="09:00-13:00, 15:00-18:00" />
            </label>`).join("")}
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><strong>Reglas de reserva</strong></div>
        <div class="agenda-form">
          <label class="agenda-field">
            <span>Duración por defecto (min)</span>
            <input class="agenda-input" type="number" min="10" max="480" id="agendaDuracionDefecto" value="${Number(c.duracion_default_min ?? 30)}" />
          </label>
          <label class="agenda-field">
            <span>Huecos cada (min)</span>
            <input class="agenda-input" type="number" min="5" max="120" id="agendaGranularidad" value="${Number(c.granularidad_min ?? 30)}" />
          </label>
          <label class="agenda-field">
            <span>Anticipación mínima (min)</span>
            <input class="agenda-input" type="number" min="0" id="agendaAnticipacion" value="${Number(c.anticipacion_min ?? 120)}" />
          </label>
          <label class="agenda-field">
            <span>Máximo de citas por día</span>
            <input class="agenda-input" type="number" min="1" id="agendaTopeDia" value="${Number(c.tope_dia ?? 4)}" />
          </label>
          <label class="agenda-field ancho">
            <span>Tipos de reunión · id | nombre | minutos | modalidad | descripción</span>
            <textarea class="agenda-area" id="agendaTipos" placeholder="diagnostico | Diagnóstico inicial | 30 | Meet | Revisamos cuentas y objetivos">${escapeHtml(agendaTiposTexto(c.tipos))}</textarea>
          </label>
          <label class="agenda-field ancho">
            <span>Feriados y días cerrados (AAAA-MM-DD, uno por línea)</span>
            <textarea class="agenda-area" id="agendaFeriados">${escapeHtml(agendaTexto(c.feriados))}</textarea>
          </label>
          <label class="agenda-field ancho">
            <span>Calendario de Google (id del calendario «Agenda Lima Retail»)</span>
            <input class="agenda-input" type="text" id="agendaCalendario" value="${escapeHtml(c.calendar_id || "")}" placeholder="xxxxx@group.calendar.google.com" />
          </label>
          <label class="agenda-field">
            <span>Zona horaria</span>
            <input class="agenda-input" type="text" id="agendaZonaHoraria" value="${escapeHtml(c.zona_horaria || "America/Lima")}" />
          </label>
          <div class="agenda-acciones" style="padding:0">
            <button class="btn primary" type="button" data-agenda-accion="guardar-reglas" ${panelAgenda.ocupado === "guardar-reglas" ? "disabled" : ""}>
              ${panelAgenda.ocupado === "guardar-reglas" ? "Guardando…" : "Guardar reglas"}
            </button>
          </div>
        </div>
        <p class="agentes-nota">
          Cómo responde el asistente —tono, qué puede decir y qué no, con qué modelo, lo que
          sabe del negocio— se escribe en el módulo Agentes IA, en la ficha del Asistente de
          WhatsApp. Aquí están solo el horario y las reglas de reserva de la agencia.
        </p>
      </div>`;
  }

  function agendaAltaCampoHtml([id, etiqueta, ejemplo, ayuda]) {
    const valor = panelAgenda.alta?.[id] ?? "";
    return `
      <label class="agenda-field">
        <span>${escapeHtml(etiqueta)}</span>
        <input class="agenda-input" type="text" data-agenda-alta="${id}" value="${escapeHtml(valor)}" placeholder="${escapeHtml(ejemplo)}" />
        <small class="clients-sub">${escapeHtml(ayuda)}</small>
      </label>`;
  }

  function agendaVistaAltaHtml() {
    if (panelAgenda.altaHecha) {
      return `
        <div class="panel">
          <div class="panel-head"><strong>Cliente dado de alta</strong></div>
          <p class="agenda-estado">
            ${escapeHtml(panelAgenda.altaHecha.clave)} quedó dado de alta y su número ya contesta.
            ${panelAgenda.altaHecha.numero ? "Meta lo reconoce como " + escapeHtml(panelAgenda.altaHecha.numero) + "." : ""}
            ${panelAgenda.altaHecha.nombre_en_meta ? "Nombre verificado: " + escapeHtml(panelAgenda.altaHecha.nombre_en_meta) + "." : ""}
          </p>
          <p class="clients-sub">
            Nadie del cliente puede entrar todavía: el alta no crea usuarios, y el panel del
            cliente es una fase posterior. Mientras tanto sus conversaciones se atienden desde
            aquí, en Conversaciones.
          </p>
          <button class="btn" type="button" data-agenda-accion="alta-otro">Dar de alta a otro</button>
        </div>`;
    }
    return `
      <div class="panel">
        <div class="panel-head"><strong>Quién es el cliente</strong></div>
        <div class="agenda-form">
          ${AGENDA_ALTA_CAMPOS.map(agendaAltaCampoHtml).join("")}
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><strong>Cómo habla su bot</strong></div>
        <p class="clients-sub">
          Las cuatro son obligatorias. Sin ellas el bot de este cliente se presentaría como
          Lima Retail ante los consumidores de otro negocio.
        </p>
        <div class="agenda-form">
          ${AGENDA_ALTA_IDENTIDAD.map(agendaAltaCampoHtml).join("")}
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><strong>Su token de WhatsApp</strong></div>
        <p class="clients-sub">
          Antes de guardar se le pregunta a Meta si este token sirve para ese número. Si no
          sirve, no se guarda nada: un token mal copiado dejaría al cliente sin bot y nadie se
          enteraría hasta que alguien le escribiera.
        </p>
        <p class="clients-sub">
          <strong>No se puede volver a ver.</strong> Queda guardado donde ni el navegador ni
          esta pantalla pueden leerlo. Para cambiarlo se escribe otro, no se consulta el que hay.
        </p>
        <div class="agenda-form">
          <label class="agenda-field">
            <span>Token</span>
            <input class="agenda-input" type="password" id="agendaAltaToken" autocomplete="off" spellcheck="false" placeholder="EAAG…" />
          </label>
        </div>
        <button class="btn" type="button" data-agenda-accion="alta-guardar">Comprobar con Meta y dar de alta</button>
      </div>`;
  }

  function agendaValor(id) {
    return document.getElementById(id)?.value?.trim() ?? "";
  }

  async function agendaAccion(boton) {
    const accion = boton.dataset.agendaAccion;
    const client = ensureSharedPendingClient();
    panelAgenda.aviso = "";

    try {
      if (accion === "alta-otro") { panelAgenda.altaHecha = null; panelAgenda.alta = null; agendaModule(); return; }

      if (accion === "alta-guardar") {
        // Se recoge del DOM, no de un estado que se fuera arrastrando: lo que vale es lo que
        // está escrito en la pantalla ahora.
        const campos = {};
        document.querySelectorAll("[data-agenda-alta]").forEach((campo) => {
          campos[campo.dataset.agendaAlta] = campo.value.trim();
        });
        panelAgenda.alta = campos;

        const faltan = [...AGENDA_ALTA_IDENTIDAD, ["clave","Clave del cliente"], ["phone_number_id","phone_number_id de Meta"]]
          .filter(([id]) => !campos[id])
          .map(([, etiqueta]) => etiqueta);
        const campoToken = document.getElementById("agendaAltaToken");
        const token = campoToken?.value.trim() || "";
        if (!token) faltan.push("Token");
        if (faltan.length) {
          panelAgenda.aviso = "Falta rellenar: " + faltan.join(", ") + ".";
          agendaModule();
          return;
        }

        boton.disabled = true;
        boton.textContent = "Preguntando a Meta…";
        try {
          const salida = await agendaLlamar("alta_cliente", { ...campos, token });
          // El token se va de la pantalla y de la memoria en cuanto se usa. No se guarda en
          // agendaAlta ni en ninguna otra parte: la tabla donde quedó no se puede leer, y
          // dejarlo aquí sería la copia que sí se puede.
          if (campoToken) campoToken.value = "";
          panelAgenda.altaHecha = { clave: campos.clave, numero: salida?.numero, nombre_en_meta: salida?.nombre_en_meta };
          panelAgenda.alta = null;
        } finally {
          boton.disabled = false;
        }
        agendaModule();
        return;
      }

      if (accion === "cal-vista" || accion === "cal-nav" || accion === "cal-hoy" || accion === "ir-dia") {
        if (accion === "cal-vista") panelAgenda.calendarioVista = boton.dataset.valor;
        if (accion === "ir-dia") { panelAgenda.calendarioVista = "dia"; panelAgenda.calendarioFecha = boton.dataset.fecha; }
        if (accion === "cal-hoy") panelAgenda.calendarioFecha = localDayKey();
        if (accion === "cal-nav") {
          const paso = Number(boton.dataset.valor) || 1;
          if (panelAgenda.calendarioVista === "mes") {
            const fecha = new Date(panelAgenda.calendarioFecha+"T12:00:00Z");
            fecha.setUTCDate(1);
            fecha.setUTCMonth(fecha.getUTCMonth()+paso);
            panelAgenda.calendarioFecha = fecha.toISOString().slice(0,10);
          } else {
            panelAgenda.calendarioFecha = agendaCalendarioDesplazar(panelAgenda.calendarioFecha,paso*(panelAgenda.calendarioVista==="semana"?7:1));
          }
        }
        panelAgenda.eventoAbierto = null;
        agendaCalendarioConfigurar();
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        return;
      }
      if (accion === "ver-evento") { panelAgenda.eventoAbierto = Number(boton.dataset.indice); agendaModule(); return; }
      if (accion === "cerrar-evento") { panelAgenda.eventoAbierto = null; agendaModule(); return; }

      if (accion === "recargar") {
        panelAgenda.cargado = false;
        panelAgenda.chat = panelAgenda.chatActivo ? panelAgenda.chat : null;
        await cargarAgendaResumen();
        if (panelAgenda.chatActivo) await cargarAgendaChat(panelAgenda.chatActivo);
        return;
      }

      if (accion === "rango") {
        panelAgenda.rango = Number(boton.dataset.valor) || 7;
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        return;
      }

      if (accion === "bot") {
        const activo = boton.dataset.valor === "on";
        const { error } = await client
          .from("lr_suite_agenda_config")
          .update({ bot_activo: activo, updated_at: new Date().toISOString() })
          .eq("app_id", "lr-suite-agenda");
        if (error) throw error;
        panelAgenda.config = null;
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        return;
      }

      if (accion === "nueva-cita") {
        panelAgenda.nuevaCita = !panelAgenda.nuevaCita;
        agendaModule();
        return;
      }

      if (accion === "crear-cita") {
        const inicio = agendaValor("agendaNuevaInicio");
        const nombre = agendaValor("agendaNuevoNombre");
        if (!inicio || !nombre) {
          panelAgenda.aviso = "Para crear una cita hacen falta el horario y el nombre.";
          agendaModule();
          return;
        }
        const datosCita = {
          inicio: new Date(inicio).toISOString(),
          duracion_min: Number(agendaValor("agendaNuevaDuracion")) || 30,
          tipo: agendaValor("agendaNuevoTipo") || "reunion",
          nombre,
          marca: agendaValor("agendaNuevaMarca") || null,
          correo: agendaValor("agendaNuevoCorreo") || null,
          motivo: agendaValor("agendaNuevoMotivo") || null,
          responsable: agendaValor("agendaNuevoResponsable")
        };
        panelAgenda.ocupado = "crear-cita";
        agendaModule();
        const salida = await agendaLlamar("crear_cita", datosCita);
        panelAgenda.ocupado = "";
        panelAgenda.aviso = salida.ok
          ? (salida.google_sync === false ? "Cita guardada en Agenda. Pendiente de sincronizar con Google Calendar." : "Cita creada y puesta en Google Calendar.")
          : `No se pudo crear: ${salida.motivo === "ocupado" ? "ese horario ya está ocupado" : salida.motivo}`;
        if (salida.ok) panelAgenda.nuevaCita = false;
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        return;
      }

      if (accion === "mover") {
        panelAgenda.moviendo = boton.dataset.cita;
        agendaModule();
        return;
      }

      if (accion === "mover-cancelar") {
        panelAgenda.moviendo = "";
        agendaModule();
        return;
      }

      if (accion === "mover-guardar") {
        const citaId = boton.dataset.cita;
        const valor = document.querySelector(`[data-agenda-mover-valor="${citaId}"]`)?.value;
        if (!valor) return;
        const salida = await agendaLlamar("mover_cita", {
          cita_id: citaId,
          inicio: new Date(valor).toISOString()
        });
        panelAgenda.moviendo = "";
        panelAgenda.aviso = salida.ok
          ? "Cita movida, también en Google Calendar."
          : `No se pudo mover: ${salida.motivo === "ocupado" ? "hay otra cita a esa hora" : salida.motivo}`;
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        if (panelAgenda.chatActivo) await cargarAgendaChat(panelAgenda.chatActivo);
        return;
      }

      if (accion === "cancelar-cita") {
        if (!window.confirm("¿Cancelar esta cita? Se borra el evento del calendario y se avisa al invitado.")) return;
        const salida = await agendaLlamar("cancelar_cita", { cita_id: boton.dataset.cita });
        panelAgenda.aviso = salida.ok ? "Cita cancelada." : `No se pudo cancelar: ${salida.motivo}`;
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        if (panelAgenda.chatActivo) await cargarAgendaChat(panelAgenda.chatActivo);
        return;
      }

      if (accion === "abrir-chat") {
        panelAgenda.vista = "chats";
        await cargarAgendaChat(boton.dataset.wa);
        return;
      }

      if (accion === "tomar") {
        await agendaLlamar("tomar", { wa_id: boton.dataset.wa, estado: boton.dataset.valor });
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        await cargarAgendaChat(boton.dataset.wa);
        return;
      }

      if (accion === "enviar") {
        const texto = document.getElementById("agendaRespuesta")?.value?.trim();
        if (!texto) return;
        panelAgenda.ocupado = "enviar";
        agendaModule();
        await agendaLlamar("enviar", { wa_id: boton.dataset.wa, texto });
        panelAgenda.ocupado = "";
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        await cargarAgendaChat(boton.dataset.wa);
        return;
      }

      if (accion === "resolver") {
        await agendaLlamar("resolver_solicitud", { id: Number(boton.dataset.id) });
        panelAgenda.cargado = false;
        await cargarAgendaResumen();
        return;
      }

      if (accion === "guardar-reglas") {
        // Lo tecleado se recoge ANTES de repintar. agendaModule() reconstruye los campos desde
        // la configuración ya guardada, así que leerlos después devuelve lo viejo: el horario y
        // los tipos de reunión se guardaban siempre vacíos y no había forma de cargarlos.
        const horario = {};
        document.querySelectorAll("[data-agenda-horario]").forEach((campo) => {
          const bloques = agendaHorarioParse(campo.value);
          if (bloques.length) horario[campo.dataset.agendaHorario] = bloques;
        });
        const reglas = {
          app_id: "lr-suite-agenda",
          zona_horaria: agendaValor("agendaZonaHoraria") || "America/Lima",
          horario,
          tipos: agendaTiposParse(document.getElementById("agendaTipos")?.value),
          duracion_default_min: Number(agendaValor("agendaDuracionDefecto")) || 30,
          granularidad_min: Number(agendaValor("agendaGranularidad")) || 30,
          anticipacion_min: Number(agendaValor("agendaAnticipacion")) || 0,
          tope_dia: Number(agendaValor("agendaTopeDia")) || 4,
          feriados: agendaLineas(document.getElementById("agendaFeriados")?.value),
          calendar_id: agendaValor("agendaCalendario") || null,
          updated_at: new Date().toISOString()
        };
        // Los dos modelos están en esta misma fila pero se editan en Agentes IA, así que no
        // viajan en este upsert: PostgREST solo actualiza las columnas que llegan, y mandarlos
        // vacíos desde aquí los devolvería a Haiku cada vez que se guarda un horario.
        panelAgenda.ocupado = "guardar-reglas";
        agendaModule();
        const { error } = await client.from("lr_suite_agenda_config").upsert(reglas);
        panelAgenda.ocupado = "";
        if (error) throw error;
        panelAgenda.aviso = "Reglas guardadas.";
        panelAgenda.config = null;
        panelAgenda.cargado = false;
        await cargarAgendaConfig();
        await cargarAgendaResumen();
        return;
      }
    } catch (error) {
      panelAgenda.ocupado = "";
      panelAgenda.error = `${accion}: ${error?.message || error}`;
      agendaModule();
    }
  }

  const AGENDA_VISTAS = [
    ["agenda", "Agenda"],
    ["chats", "Conversaciones"],
    ["reglas", "Horario y reserva"],
    ["alta", "Alta de cliente"]
  ];

  function agendaRerender() {
    if (hasSuiteAccess() && state.active === "agenda") agendaModule();
  }

  async function cargarAgendaResumen() {
    const generacion = ++panelAgenda.generacion;
    panelAgenda.cargando = true;
    const datos = await agendaConCliente(async (client) => {
      try {
        const sincronizacion = await agendaLlamar("sincronizar_agenda", {desde:panelAgenda.desde || null,dias:panelAgenda.rango});
        if (sincronizacion.ok && sincronizacion.resumen) return sincronizacion.resumen;
        throw new Error("No se recibió la agenda sincronizada.");
      } catch (errorSincronizacion) {
      const { data, error } = await client.rpc("lr_suite_agenda_resumen", {
        p_desde: panelAgenda.desde || null,
        p_dias: panelAgenda.rango,
        p_chats: 40
      });
      if (error) throw error;
      return {...data,calendarios:[{nombre:"Google Calendar",estado:"pendiente",error:errorSincronizacion.message || "No se pudo sincronizar"}]};
      }
    }, "No se pudo leer la agenda");
    if (generacion !== panelAgenda.generacion) return;
    panelAgenda.cargando = false;
    panelAgenda.cargado = true;
    if (datos) panelAgenda.resumen = datos;
    agendaRerender();
  }

  async function cargarAgendaChat(waId) {
    panelAgenda.chatActivo = waId;
    panelAgenda.chat = null;
    agendaRerender();
    const datos = await agendaConCliente(async (client) => {
      const { data, error } = await client.rpc("lr_suite_agenda_chat", {
        p_wa_id: waId,
        p_limite: 60
      });
      if (error) throw error;
      return data;
    }, "No se pudo abrir la conversación");
    if (datos) panelAgenda.chat = datos;
    agendaRerender();
    // Los adjuntos del hilo, con el mismo caché que usa la bandeja del CRM: es la misma
    // conversación vista desde otro módulo y no tiene sentido firmar dos veces lo mismo.
    if (datos?.mensajes?.length) {
      await acrmWaMediaFirmarDe(datos.mensajes);
      agendaRerender();
    }
  }

  async function cargarAgendaConfig() {
    const datos = await agendaConCliente(async (client) => {
      const { data, error } = await client
        .from("lr_suite_agenda_config")
        .select("*")
        .eq("app_id", "lr-suite-agenda")
        .maybeSingle();
      if (error) throw error;
      return data || {};
    }, "No se pudo leer la configuración");
    panelAgenda.config = datos || {};
    agendaRerender();
  }

  function agendaModule() {
    if (!panelAgenda.cargado && !panelAgenda.cargando) { agendaCalendarioConfigurar(); cargarAgendaResumen(); }
    if (panelAgenda.vista === "reglas" && !panelAgenda.config) cargarAgendaConfig();

    // Como en WhatsApp: la conversación abre en el último mensaje y lo antiguo queda arriba.
    // Si quien la lee ya subió, un repintado (llega un adjunto, se envía algo) no lo devuelve abajo.
    const hiloAntes = document.querySelector(".agenda-chat-panel .agenda-mensajes");
    const hiloPrevio = hiloAntes && hiloAntes.dataset.waHilo === String(panelAgenda.chatActivo)
      ? { top: hiloAntes.scrollTop, alFinal: hiloAntes.scrollHeight - hiloAntes.scrollTop - hiloAntes.clientHeight < 40 }
      : null;

    const contadores = panelAgenda.resumen?.contadores || {};
    const resumen = [
      `${contadores.citas_hoy ?? 0} citas hoy`,
      contadores.chats_atencion ? `${contadores.chats_atencion} chats por ver` : "",
      panelAgenda.resumen?.bot_activo === false ? "asistente apagado" : ""
    ].filter(Boolean).join(" · ");

    shell(`
      <section class="module">
        <div class="panel clients-bar agenda-header">
          <div class="clients-bar-head">
            <h1 class="clients-title">Agenda</h1>
          </div>
          ${panelAgenda.vista === "agenda" ? agendaCabeceraResumenHtml() : '<p class="clients-sub">'+escapeHtml(resumen)+'</p>'}
          ${AGENDA_VISTAS.map(([id, nombre]) => `<button class="clients-filter ${panelAgenda.vista === id ? "active" : ""}" type="button" data-agenda-vista="${id}">${nombre}</button>`).join("")}
        </div>
        ${panelAgenda.error ? `<div class="panel"><p class="empty">${escapeHtml(panelAgenda.error)}</p></div>` : ""}
        ${panelAgenda.aviso ? `<div class="panel"><p class="agenda-estado">${escapeHtml(panelAgenda.aviso)}</p></div>` : ""}
        ${panelAgenda.vista === "chats"
          ? agendaVistaChatsHtml()
          : panelAgenda.vista === "reglas"
            ? agendaVistaReglasHtml()
            : panelAgenda.vista === "alta"
              ? agendaVistaAltaHtml()
              : agendaVistaAgendaHtml()}
      </section>
    `);

    const hiloNuevo = document.querySelector(".agenda-chat-panel .agenda-mensajes");
    if (hiloNuevo) {
      hiloNuevo.dataset.waHilo = String(panelAgenda.chatActivo);
      hiloNuevo.scrollTop = !hiloPrevio || hiloPrevio.alFinal ? hiloNuevo.scrollHeight : hiloPrevio.top;
    }

    document.querySelectorAll("[data-agenda-vista]").forEach((boton) => {
      boton.addEventListener("click", () => {
        panelAgenda.vista = boton.dataset.agendaVista;
        panelAgenda.aviso = "";
        agendaModule();
      });
    });

    document.querySelectorAll("[data-agenda-accion]").forEach((boton) => {
      boton.addEventListener("click", (event) => { if (boton.classList.contains("agenda-cal-detalle") && event.target !== boton) return; void agendaAccion(boton); });
    });
    document.getElementById("agendaDesdeFecha")?.addEventListener("change", (event) => { if(event.target.value) { panelAgenda.calendarioFecha=event.target.value; panelAgenda.eventoAbierto=null; agendaCalendarioConfigurar(); void cargarAgendaResumen(); } });
    document.getElementById("agendaFuente")?.addEventListener("change", (event) => {panelAgenda.fuente=event.target.value; agendaRerender();});

  }

  const api = {configurar, agendaModule, agendaRerender, cargarAgendaResumen, cargarAgendaChat, cargarAgendaConfig, agendaZona, agendaHora, agendaDiaLargo, agendaClaveDia, agendaDesdeAhora, agendaLocalInput, agendaLlamar, agendaConCliente, agendaLineas, agendaTexto, agendaHorarioTexto, agendaHorarioParse, agendaTiposTexto, agendaTiposParse, agendaBadgeEstado, agendaBadgeVeredicto, agendaEstadoHtml, agendaMetricasHtml, agendaCabeceraResumenHtml, agendaCitaHtml, agendaCalendarioFechaLima, agendaCalendarioDesplazar, agendaCalendarioInicio, agendaCalendarioConfigurar, agendaCalendarioEtiqueta, agendaCalendarioMinutos, agendaCalendarioColor, agendaCalendarioEvento, agendaCalendarioMes, agendaCalendarioHoras, agendaVistaAgendaHtml, agendaFormularioCitaHtml, agendaVistaChatsHtml, agendaUltimoDelCliente, agendaVentanaCerrada, agendaVentanaHtml, agendaVistaReglasHtml, agendaAltaCampoHtml, agendaVistaAltaHtml, agendaValor, agendaAccion};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRAgenda = api;
})(typeof window === 'undefined' ? globalThis : window);
