(function (root) {
  'use strict';

  // LA PANTALLA ENTRÓ EN LA TANDA 51. Hasta entonces este archivo tenía las piezas del gasto pero
  // no la pantalla que las usa: gastoModule la componía desde el index.html y wireGastoModule
  // enganchaba sus botones desde allí. Las dos están ahora aquí, y solo pidieron shell y state.
  //
  // wireGastoModule vino con ella sin discusión: no la llama nadie más que gastoModule, así que
  // dejarla fuera habría obligado a inyectarla —un cable nuevo para unir dos mitades de la misma
  // pantalla—. Ver MODULARIDAD.md.
  //
  // El panel del gasto: el pacing por marca y por canal, los presupuestos, el informe del agente, las
  // notificaciones de salto y el detalle de cada cuenta. 65 declaraciones y 1.529 líneas que el
  // index.html ya no tiene que cargar: la extracción más grande del proyecto.
  //
  // Un «gasto*» se quedo en el index: gastoModule, que es el marco de la pantalla y llama a render.
  //
  // GASTOMARCAARCHIVADA SI PUDO SALIR, Y LA RAZON POR LA QUE NO SALIA HABIA CADUCADO
  // Cuando este archivo se extrajo, esa funcion leia «clientesArchivadas», un «let» suelto que el
  // index reasignaba. Por eso se quedo fuera y llegaba inyectada: una copia de un «let» reasignado se
  // congela, y el panel habria creido que no hay ninguna marca archivada. No habria fallado nada:
  // habria ensenado datos viejos, que es la peor forma de fallar.
  //
  // Pero «clientesArchivadas» dejo de existir: hoy es «panelClientes.archivadas», un campo de un
  // objeto que el index declara con «const» y no reasigna nadie. Los tres sitios que el comentario
  // viejo contaba siguen siendo tres, pero escriben el CAMPO, no el objeto, asi que compartir el
  // objeto basta. El recuento era exacto; lo que contaba, no.
  //
  // Asi que la funcion vive ya aqui, junto a gastoMarcaDe, que es lo unico que usa aparte de la
  // lista. Lo que llega por configurar() es «panelClientes», por referencia. Ver MODULARIDAD.md.
  //
  // panelGasto es el objeto de estado que se agrupó en su propia tanda (ver MODULARIDAD.md). Mientras
  // los doce «let gasto*» fueron variables sueltas, esta extracción no se podía hacer.

  // DEPENDENCIAS IMPLÍCITAS — 14 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 6 módulos:
  //   LRPendientesAgente     agenteLimpio (15 veces), agenteDominio, AGENTE_PRIORIDADES,
  //                          agenteResponsable, agenteEntregarTarea
  //   LRFormato              escapeHtml (62 veces), fmtMetricPercent (7 veces), fmtDate,
  //                          normalizeText
  //   LRFechas               SHEET_MONTH_NAMES, localDayKey
  //   LRSupabase             ensureSharedPendingClient
  //   LRIdentidad            currentSuiteUserName
  //   LRPendientesSubtareas  taskDateInputValue

  // La pantalla del gasto y su enganchador de eventos entraron en la tanda 51; estas dos piezas
  // del marco son lo único que necesitaron. Ver MODULARIDAD.md.
  let shell = () => {};
  let state = null;

  let panelGasto = {};
  let GASTO_NOTIF_SALTO = 0;
  let GASTO_NOTIF_SALTO_MINIMO = 0;
  let GASTO_NOTIF_SALTO_ALTO = 0;
  let GASTO_DIARIO_TECHO = 0;
  let currentSuiteUserCanAccessModule = () => {};
  let GASTO_NOTIF_ORDEN = [];
  let rerenderGasto = () => {};
  let getSuiteAccessSession = () => {};
  let GASTO_INFORME_HORAS = 0;
  let clientesProyectos = () => {};
  let GASTO_TOLERANCIA = 0;
  let GASTO_SUBUSO = 0;
  let GASTO_PLATAFORMAS = [];
  // El hueco va vacio, como el de todos los que reciben por referencia. La tolerancia a que nadie
  // configure la da el «|| []» de gastoMarcaArchivada.
  let panelClientes = {};
  let GASTO_ORDEN_ESTADO = [];
  let ensureGastoCargado = () => {};
  let GASTO_MARCA_NUEVA = [];
  let GASTO_AGENTE_MAX_CUENTAS = 0;
  let focusGastoMarca = () => {};
  let createPendingTask = () => {};

  function configurar(deps) {
    if (deps.panelGasto !== undefined) panelGasto = deps.panelGasto;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.state !== undefined) state = deps.state;
    if (deps.GASTO_NOTIF_SALTO !== undefined) GASTO_NOTIF_SALTO = deps.GASTO_NOTIF_SALTO;
    if (deps.GASTO_NOTIF_SALTO_MINIMO !== undefined) GASTO_NOTIF_SALTO_MINIMO = deps.GASTO_NOTIF_SALTO_MINIMO;
    if (deps.GASTO_NOTIF_SALTO_ALTO !== undefined) GASTO_NOTIF_SALTO_ALTO = deps.GASTO_NOTIF_SALTO_ALTO;
    if (deps.GASTO_DIARIO_TECHO !== undefined) GASTO_DIARIO_TECHO = deps.GASTO_DIARIO_TECHO;
    if (deps.currentSuiteUserCanAccessModule !== undefined) currentSuiteUserCanAccessModule = deps.currentSuiteUserCanAccessModule;
    if (deps.GASTO_NOTIF_ORDEN !== undefined) GASTO_NOTIF_ORDEN = deps.GASTO_NOTIF_ORDEN;
    if (deps.rerenderGasto !== undefined) rerenderGasto = deps.rerenderGasto;
    if (deps.getSuiteAccessSession !== undefined) getSuiteAccessSession = deps.getSuiteAccessSession;
    if (deps.GASTO_INFORME_HORAS !== undefined) GASTO_INFORME_HORAS = deps.GASTO_INFORME_HORAS;
    if (deps.clientesProyectos !== undefined) clientesProyectos = deps.clientesProyectos;
    if (deps.GASTO_TOLERANCIA !== undefined) GASTO_TOLERANCIA = deps.GASTO_TOLERANCIA;
    if (deps.GASTO_SUBUSO !== undefined) GASTO_SUBUSO = deps.GASTO_SUBUSO;
    if (deps.GASTO_PLATAFORMAS !== undefined) GASTO_PLATAFORMAS = deps.GASTO_PLATAFORMAS;
    if (deps.panelClientes !== undefined) panelClientes = deps.panelClientes;
    if (deps.GASTO_ORDEN_ESTADO !== undefined) GASTO_ORDEN_ESTADO = deps.GASTO_ORDEN_ESTADO;
    if (deps.ensureGastoCargado !== undefined) ensureGastoCargado = deps.ensureGastoCargado;
    if (deps.GASTO_MARCA_NUEVA !== undefined) GASTO_MARCA_NUEVA = deps.GASTO_MARCA_NUEVA;
    if (deps.GASTO_AGENTE_MAX_CUENTAS !== undefined) GASTO_AGENTE_MAX_CUENTAS = deps.GASTO_AGENTE_MAX_CUENTAS;
    if (deps.focusGastoMarca !== undefined) focusGastoMarca = deps.focusGastoMarca;
    if (deps.createPendingTask !== undefined) createPendingTask = deps.createPendingTask;
  }

  // El ritmo diario de cada cuenta en el mes anterior, para poder decir si el de ahora subió.
  function gastoRitmoPrevio(modelo) {
    const previo = modelo.meses.find((mes) => mes < modelo.mes);
    const informe = previo ? panelGasto.datos?.informes?.[previo] : null;
    if (!informe) return null;
    const dias = gastoDiasCubiertos(informe);
    const ritmos = new Map();
    (informe.cuentas || []).forEach((cuenta) => {
      ritmos.set(cuenta.id, dias ? cuenta.coste / dias : 0);
    });
    return { mes: previo, ritmos };
  }

  function gastoNotifPacingItems(modelo) {
    return gastoPorMarca(modelo)
      .filter((marca) => marca.presupuesto && marca.estado.id !== "en-ritmo")
      .map((marca) => {
        const moneda = marca.moneda;
        const avance = `${modelo.totales.dias} de ${modelo.totales.diasMes} días del mes`;
        const textos = {
          sobregirado: {
            tono: "late",
            texto: `Ya gastó ${gastoMonto(marca.gastado, moneda)} de los ${gastoMonto(marca.presupuesto, moneda)} asignados, con ${avance}.`
          },
          "se-pasa": {
            tono: "late",
            texto: `Al ritmo de ${gastoMonto(marca.ritmo, moneda)} por día cerraría en ${gastoMonto(marca.proyeccion, moneda)}: ${gastoMonto(marca.desvio, moneda)} por encima de lo asignado.`
          },
          "al-limite": {
            tono: "warn",
            texto: `Va justo: proyecta ${gastoMonto(marca.proyeccion, moneda)} contra ${gastoMonto(marca.presupuesto, moneda)} asignados, con ${avance}.`
          },
          "sin-gasto": {
            tono: "warn",
            texto: `Tiene ${gastoMonto(marca.presupuesto, moneda)} asignados y no gastó nada en ${avance}.`
          },
          corto: {
            tono: "",
            texto: `Proyecta ${gastoMonto(marca.proyeccion, moneda)}: quedarían ${gastoMonto(Math.max(0, marca.presupuesto - marca.proyeccion), moneda)} sin usar de lo asignado.`
          }
        }[marca.estado.id];
        if (!textos) return null;
        return {
          id: `pacing-${marca.marca}`,
          familia: "pacing",
          marca: marca.marca,
          titulo: marca.marca,
          etiqueta: marca.estado.texto,
          texto: textos.texto,
          apoyo: marca.porDia
            ? `Ideal ${gastoMonto(marca.porDia, moneda)}/día en los ${modelo.totales.restan} ${modelo.totales.restan === 1 ? "día" : "días"} que quedan`
            : "",
          cifra: fmtMetricPercent(marca.consumido * 100),
          unidad: "consumido",
          peso: marca.gastado,
          tono: textos.tono
        };
      })
      .filter(Boolean);
  }

  // Lo que puede disparar el gasto de un día para otro: que el ritmo haya saltado frente al mes
  // pasado, que el tope diario cargado en Google dé para mucho más de lo asignado, o que una
  // cuenta esté gastando sin presupuesto, que es gastar sin techo.
  function gastoNotifDiarioItems(modelo) {
    const previo = gastoRitmoPrevio(modelo);
    const items = [];
    modelo.filas.forEach((fila) => {
      const { cuenta } = fila;
      const moneda = cuenta.moneda || "PEN";
      const nombre = fila.marca || cuenta.nombre;
      // La cuenta solo se nombra cuando aporta algo: en una marca de una sola cuenta que se
      // llama igual, repetirla es ruido.
      const cuentaDicha = cuenta.nombre === nombre ? "" : `${escapeHtml(cuenta.nombre)} · `;
      const antes = previo?.ritmos.get(cuenta.id) || 0;
      const salto = antes ? fila.ritmo / antes - 1 : 0;
      if (antes && salto >= GASTO_NOTIF_SALTO && fila.ritmo - antes >= GASTO_NOTIF_SALTO_MINIMO) {
        items.push({
          id: `salto-${cuenta.id}`,
          familia: "diario",
          marca: fila.marca,
          titulo: nombre,
          etiqueta: "Gasto diario al alza",
          texto: `Pasó de ${gastoMonto(antes, moneda)} a ${gastoMonto(fila.ritmo, moneda)} por día frente a ${gastoMesEtiqueta(previo.mes)}.`,
          apoyo: `${cuentaDicha}a este ritmo cierra en ${gastoMonto(fila.proyeccion, moneda)}`,
          cifra: `+${fmtMetricPercent(salto * 100)}`,
          unidad: "al día",
          peso: (fila.ritmo - antes) * fila.diasMes,
          tono: salto >= GASTO_NOTIF_SALTO_ALTO ? "late" : "warn"
        });
      }
      if (fila.presupuesto && cuenta.diario && fila.diarioProyectado > fila.presupuesto * GASTO_DIARIO_TECHO) {
        items.push({
          id: `tope-${cuenta.id}`,
          familia: "diario",
          marca: fila.marca,
          titulo: nombre,
          etiqueta: "Tope diario holgado",
          texto: `El tope cargado en Google (${gastoMonto(cuenta.diario, moneda)} al día) da para ${gastoMonto(fila.diarioProyectado, moneda)} en el mes, muy por encima de los ${gastoMonto(fila.presupuesto, moneda)} asignados.`,
          apoyo: `${cuentaDicha}nada le impide dispararse un día`,
          cifra: `${(fila.diarioProyectado / fila.presupuesto).toFixed(1)}×`,
          unidad: "de lo asignado",
          peso: fila.diarioProyectado - fila.presupuesto,
          tono: "warn"
        });
      }
      if (!fila.presupuesto && cuenta.coste) {
        items.push({
          id: `sin-ppto-${cuenta.id}`,
          familia: "diario",
          marca: fila.marca,
          titulo: nombre,
          etiqueta: "Gasta sin presupuesto",
          texto: `Lleva ${gastoMonto(cuenta.coste, moneda)} en ${gastoMesEtiqueta(modelo.mes)} y no tiene presupuesto asignado: no hay con qué frenarla.`,
          apoyo: `${cuentaDicha}${gastoMonto(fila.ritmo, moneda)} por día`,
          cifra: gastoMonto(fila.ritmo, moneda),
          unidad: "al día",
          peso: cuenta.coste,
          tono: "warn"
        });
      }
    });
    return items;
  }

  function gastoNotificationItems(familia = "todas") {
    if (!currentSuiteUserCanAccessModule("gasto")) return [];
    const modelo = gastoModeloVigente();
    if (!modelo.informe) return [];
    const items = [...gastoNotifPacingItems(modelo), ...gastoNotifDiarioItems(modelo)];
    return items
      .filter((item) => familia === "todas" || item.familia === familia)
      // Primero lo urgente; dentro de cada color, el pacing antes que las anomalías, porque el
      // pacing es dinero que ya se movió y la anomalía es lo que podría moverse mañana. El peso
      // solo ordena entre avisos de la misma clase, donde sí son comparables.
      .sort(
        (left, right) =>
          GASTO_NOTIF_ORDEN[left.tono] - GASTO_NOTIF_ORDEN[right.tono] ||
          (left.familia === right.familia ? 0 : left.familia === "pacing" ? -1 : 1) ||
          right.peso - left.peso
      );
  }

  function gastoNotificationSummary(items) {
    return {
      total: items.length,
      late: items.filter((item) => item.tono === "late").length,
      warn: items.filter((item) => item.tono === "warn").length,
      pacing: items.filter((item) => item.familia === "pacing").length,
      diario: items.filter((item) => item.familia === "diario").length
    };
  }

  function gastoNotificationItemHtml(item) {
    return `
      <button class="notif-item ${item.tono}" type="button" data-notification-gasto="${escapeHtml(item.marca || "")}" title="Abrir Alertas de Gasto">
        <span>
          <strong>${escapeHtml(item.titulo)}</strong>
          <span class="notif-meta">${escapeHtml(item.etiqueta)} · ${escapeHtml(item.texto)}</span>
          ${item.apoyo ? `<span class="notif-meta">${item.apoyo}</span>` : ""}
        </span>
        <span class="notif-days"><strong>${escapeHtml(item.cifra)}</strong><span>${escapeHtml(item.unidad)}</span></span>
      </button>
    `;
  }

  function gastoNormalizar(payload) {
    const fuente = payload && typeof payload === "object" ? payload : {};
    const informes = fuente.informes && typeof fuente.informes === "object" ? fuente.informes : {};
    const cuentas = fuente.cuentas && typeof fuente.cuentas === "object" ? fuente.cuentas : {};
    return { informes, cuentas };
  }

  // Alguien está escribiendo un presupuesto o eligiendo una marca: releer ahora redibujaría la
  // tabla y le quitaría lo que está tecleando.
  function gastoEditando() {
    const foco = document.activeElement;
    return Boolean(foco?.closest?.("[data-gasto-presupuesto], [data-gasto-marca]"));
  }

  // Lo que cambia se parchea dentro de la base: una función de Supabase escribe solo la ruta del
  // cambio (`cuentas.<id>.presupuestos.<mes>` o `cuentas.<id>.marca`) y devuelve el payload ya
  // guardado. El navegador NO sube el payload entero, que era un borrado silencioso: con dos
  // personas presupuestando el mismo mes, quien guardaba segundo reescribía `cuentas` con la copia
  // que había leído al abrir la vista y los presupuestos del otro desaparecían sin aviso.
  // `siguiente` es solo para que la cifra aparezca ya escrita mientras la base responde; lo que
  // queda es lo que devuelve la función, con lo que el otro haya cargado mientras tanto.
  async function gastoPatch(funcion, args, siguiente, mensaje = "") {
    const anterior = panelGasto.datos;
    panelGasto.datos = siguiente;
    panelGasto.error = "";
    panelGasto.mensaje = mensaje;
    panelGasto.guardando = true;
    rerenderGasto();

    const client = ensureSharedPendingClient();
    let fallo = "no hay sesión de Supabase";
    let codigo = "";
    let guardado = null;
    if (client && getSuiteAccessSession()) {
      const { data, error } = await client.rpc(funcion, args);
      fallo = error ? error.message : "";
      codigo = error?.code || "";
      guardado = data;
    }
    panelGasto.guardando = false;
    if (fallo) {
      console.warn("No se pudo guardar el gasto:", fallo);
      panelGasto.datos = anterior;
      panelGasto.mensaje = "";
      panelGasto.error =
        codigo === "PGRST202"
          ? "Falta instalar src/modules/alertas-gasto/BBDD/presupuestos-concurrentes.sql en Supabase: el cambio no se guardó."
          : "No se pudo guardar el cambio en Supabase. Quedó como estaba.";
      rerenderGasto();
      return false;
    }
    panelGasto.datos = gastoNormalizar(guardado);
    panelGasto.cargadoAt = Date.now();
    rerenderGasto();
    return true;
  }

  const gastoFormatos = new Map();

  // Cada cuenta tiene su moneda. Los montos del mes van sin céntimos, que a esa escala no dicen
  // nada; el ritmo diario y el presupuesto diario sí los necesitan.
  function gastoMonto(value, moneda = "PEN") {
    const monto = Number(value) || 0;
    const codigo = /^[A-Z]{3}$/.test(String(moneda)) ? String(moneda) : "PEN";
    const decimales = Math.abs(monto) < 100 ? 2 : 0;
    const clave = `${codigo}|${decimales}`;
    if (!gastoFormatos.has(clave)) {
      gastoFormatos.set(
        clave,
        new Intl.NumberFormat("es-PE", {
          style: "currency",
          currency: codigo,
          maximumFractionDigits: decimales,
          minimumFractionDigits: decimales
        })
      );
    }
    return gastoFormatos.get(clave).format(monto).replace(/\s/g, " ");
  }

  function gastoMesEtiqueta(mes) {
    const [anio, numero] = String(mes || "").split("-");
    const nombre = SHEET_MONTH_NAMES[Number(numero) - 1] || "";
    return nombre ? `${nombre[0].toUpperCase()}${nombre.slice(1)} ${anio}` : String(mes || "");
  }

  const gastoMesEnCurso = () => {
    const hoy = new Date();
    return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
  };

  function gastoInformeVejez(modelo) {
    const informe = modelo?.informe;
    if (!informe || !modelo.mes) return null;
    const enCurso = gastoMesEnCurso();
    if (modelo.mes < enCurso) {
      return {
        tono: "late",
        titulo: `El último informe es de ${gastoMesEtiqueta(modelo.mes)}`,
        texto: `No hay informe de ${gastoMesEtiqueta(enCurso)}: lo que se ve acá es el gasto de ${gastoMesEtiqueta(modelo.mes)}${informe.hasta ? `, hasta el ${fmtDate(informe.hasta)}` : ""}. No es el gasto de este mes.`
      };
    }
    if (!informe.hasta) return null;
    const horas = (Date.now() - new Date(`${informe.hasta}T23:59:59`).getTime()) / 3600000;
    if (horas <= GASTO_INFORME_HORAS) return null;
    const dias = Math.floor(horas / 24);
    return {
      tono: "warn",
      titulo: `El informe no se actualiza hace ${dias} ${dias === 1 ? "día" : "días"}`,
      texto: `Llega hasta el ${fmtDate(informe.hasta)} y hoy es ${new Date().getDate()}: el gastado, los semáforos y las proyecciones son de esa fecha.`
    };
  }

  function gastoDiasDelMes(mes) {
    const [anio, numero] = String(mes || "").split("-").map(Number);
    if (!anio || !numero) return 30;
    return new Date(anio, numero, 0).getDate();
  }

  function gastoDiasCubiertos(informe) {
    const desde = new Date(`${informe.desde}T12:00:00`);
    const hasta = new Date(`${informe.hasta}T12:00:00`);
    const dias = Math.round((hasta - desde) / 86400000) + 1;
    return Number.isFinite(dias) && dias > 0 ? dias : 1;
  }

  // El informe trae el coste en la moneda de la cuenta y convertido a la del administrador: de esas
  // dos cifras sale el tipo de cambio, sin pedírselo a nadie. Una cuenta en otra moneda y sin gasto
  // no tiene tipo de cambio, así que no puede sumar al total.
  function gastoTipoCambio(cuenta) {
    if (!cuenta.monedaConvertida || cuenta.moneda === cuenta.monedaConvertida) return 1;
    return cuenta.coste && cuenta.costeConvertido ? cuenta.costeConvertido / cuenta.coste : 0;
  }

  // `clientesProyectos` no es un registro de marcas: es el catálogo de tableros, y una marca
  // entra ahí porque tiene uno. Hay marcas a las que solo se les mide el gasto —Global
  // Beverages, Mex Cream, Sol y Tierra— y antes no había forma de elegirlas: el desplegable solo
  // ofrecía las que tenían tablero. Así que el módulo lleva su propia lista: los clientes con
  // tablero más las marcas que ya se escribieron aquí, que viven en el mismo informe de gasto.
  // Inventarles una ficha de tablero para que aparecieran habría sacado tarjetas falsas, con un
  // repositorio que no existe, en el módulo de Clientes.
  function gastoMarcasDisponibles() {
    const propias = Object.values(panelGasto.datos?.cuentas || {})
      .map((cuenta) => (typeof cuenta?.marca === "string" ? cuenta.marca.trim() : ""))
      .filter(Boolean);
    return [...new Set([...clientesProyectos.map((project) => project.cliente), ...propias])].sort(
      (left, right) => left.localeCompare(right)
    );
  }

  function gastoClave(texto) {
    return normalizeText(texto).replace(/[^a-z0-9]/g, "");
  }

  // El nombre de la cuenta en Google casi nunca es el de la marca ("IDG_AQUARIUSCONSULTING_PEN_
  // DIRECTA"), pero la contiene. Lo que se elija a mano manda sobre esta sugerencia.
  //
  // Desde que la lista admite marcas escritas a mano, un nombre de dos o tres letras podría
  // aparecer dentro de medio catálogo («tp» está en «TP // BUSINESS» y en cualquier cuenta con
  // esas letras seguidas). Por eso solo sugieren las de cuatro en adelante: la más corta de las
  // que hay hoy, «Hers», tiene cuatro, así que esto no cambia ninguna sugerencia existente.
  function gastoMarcaSugerida(nombre) {
    const clave = gastoClave(nombre);
    return (
      gastoMarcasDisponibles().find((marca) => {
        const suya = gastoClave(marca);
        return suya.length >= 4 && clave.includes(suya);
      }) || ""
    );
  }

  function gastoMarcaDe(cuenta) {
    const guardada = panelGasto.datos?.cuentas?.[cuenta.id];
    if (guardada && typeof guardada.marca === "string") return guardada.marca;
    return gastoMarcaSugerida(cuenta.nombre);
  }

  // Salio del index.html sin tocar una sola linea de su cuerpo: lee la lista del mismo objeto que
  // antes, solo que ahora el objeto llega por referencia en vez de venir la funcion entera inyectada.
  // El «|| []» es la tolerancia a que el index no haya configurado todavia, o a que falte el archivo
  // que declara panelClientes: entonces no hay ninguna marca archivada, que es la respuesta segura.
  function gastoMarcaArchivada(cuenta) {
    const marca = gastoMarcaDe(cuenta);
    return !!marca && (panelClientes.archivadas || []).includes(marca);
  }

  function gastoPresupuesto(cuenta, mes) {
    return Number(panelGasto.datos?.cuentas?.[cuenta.id]?.presupuestos?.[mes]) || 0;
  }

  // El semáforo, en un solo sitio: lo usan la fila de cada cuenta y el pacing por marca, y así
  // los umbrales no se escriben dos veces.
  function gastoEstadoDe(presupuesto, gastado, proyeccion) {
    if (!presupuesto) return { id: "sin-presupuesto", texto: "Sin presupuesto", tono: "" };
    if (gastado > presupuesto) return { id: "sobregirado", texto: "Sobregirado", tono: "rose" };
    if (!gastado) return { id: "sin-gasto", texto: "Sin gasto", tono: "amber" };
    if (proyeccion > presupuesto * (1 + GASTO_TOLERANCIA)) return { id: "se-pasa", texto: "Se pasará", tono: "rose" };
    if (proyeccion > presupuesto) return { id: "al-limite", texto: "Al límite", tono: "amber" };
    if (proyeccion < presupuesto * GASTO_SUBUSO) return { id: "corto", texto: "Quedará corto", tono: "amber" };
    return { id: "en-ritmo", texto: "En ritmo", tono: "green" };
  }

  function gastoFila(cuenta, informe, mes) {
    const presupuesto = gastoPresupuesto(cuenta, mes);
    const diasMes = gastoDiasDelMes(mes);
    const dias = Math.min(diasMes, gastoDiasCubiertos(informe));
    const ritmo = cuenta.coste / dias;
    const proyeccion = ritmo * diasMes;
    const consumido = presupuesto ? cuenta.coste / presupuesto : 0;
    const desvio = presupuesto ? proyeccion - presupuesto : 0;
    // Lo que daría el presupuesto diario que está cargado en Google si corriera todo el mes.
    const diarioProyectado = cuenta.diario * diasMes;
    const estado = gastoEstadoDe(presupuesto, cuenta.coste, proyeccion);
    return {
      cuenta,
      marca: gastoMarcaDe(cuenta),
      presupuesto,
      dias,
      diasMes,
      avanceMes: Math.min(1, dias / diasMes),
      ritmo,
      proyeccion,
      consumido,
      desvio,
      diarioProyectado,
      cambio: gastoTipoCambio(cuenta),
      estado
    };
  }

  // Una cuenta sin plataforma es de Google: así vino el módulo cuando solo existía esa, y los
  // informes ya cargados no la traen.
  const gastoPlataforma = (cuenta) => (cuenta?.plataforma === "meta" ? "meta" : "google");

  // Corre un mes hacia adelante o hacia atrás sobre la clave "YYYY-MM".
  function gastoMesVecino(mes, salto) {
    const [anio, numero] = String(mes || "").split("-").map(Number);
    if (!anio || !numero) return "";
    const fecha = new Date(Date.UTC(anio, numero - 1 + salto, 1));
    return `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  // Los meses que ofrece el selector: los que tienen informe, los que ya tienen algún presupuesto
  // escrito, el mes en curso y el siguiente. Los dos últimos están para poder dejar cargado el
  // presupuesto antes de que llegue el gasto: un mes sin informe no existía en esta pantalla, así
  // que no había dónde escribirlo hasta que el informe entraba, ya empezado el mes.
  function gastoMesesDisponibles() {
    const datos = gastoNormalizar(panelGasto.datos);
    const meses = new Set(Object.keys(datos.informes));
    Object.values(datos.cuentas).forEach((cuenta) => {
      Object.keys(cuenta?.presupuestos || {}).forEach((mes) => meses.add(mes));
    });
    const hoy = new Date();
    const enCurso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
    meses.add(enCurso);
    meses.add(gastoMesVecino(enCurso, 1));
    return [...meses].filter((mes) => /^\d{4}-\d{2}$/.test(mes)).sort().reverse();
  }

  // El modelo del informe más reciente, sin mirar el selector: la campana y Conexiones hablan
  // siempre del último gasto conocido, no del mes que alguien esté revisando en la pantalla.
  function gastoModeloVigente() {
    return gastoModelo(Object.keys(panelGasto.datos?.informes || {}).sort().reverse()[0] || "");
  }

  function gastoModelo(mesPedido) {
    const informes = panelGasto.datos?.informes || {};
    const meses = gastoMesesDisponibles();
    // Manda el selector. Sin elección, el último mes con informe y no el último de la lista: la
    // lista lleva el mes en curso y el siguiente, que casi siempre están vacíos, y abrir ahí
    // escondería el pacing, que es a lo que se entra.
    const conInforme = Object.keys(informes).sort().reverse()[0] || "";
    const mes = mesPedido || (meses.includes(panelGasto.mes) ? panelGasto.mes : conInforme || meses[0] || "");
    const informe = mes ? informes[mes] : null;
    // Un mes sin informe todavía se puede presupuestar: las cuentas son las del informe más
    // reciente, que es la lista de cuentas que hay, y las columnas de gasto no se dibujan.
    if (!informe) return { meses, mes, informe: null, ...gastoSoloPresupuesto(informes, mes) };
    const filas = (informe.cuentas || [])
      .map((cuenta) => gastoFila(cuenta, informe, mes))
      .sort((left, right) => right.cuenta.coste - left.cuenta.coste);
    const moneda =
      filas.find((fila) => fila.cuenta.monedaConvertida)?.cuenta.monedaConvertida || filas[0]?.cuenta.moneda || "PEN";
    const dias = filas[0]?.dias || gastoDiasCubiertos(informe);
    const diasMes = gastoDiasDelMes(mes);
    const totales = { moneda, dias, diasMes, ...gastoResumen(filas, dias, diasMes) };
    // Las cuentas que esta pantalla conoce y que este informe no trae. No entran en `filas` ni
    // en ningún total: no se sabe si no gastaron o si su plataforma no las reportó, y escribir
    // un cero por ellas sería afirmar lo primero. Van aparte, solo para poder presupuestarlas.
    const ausentes = gastoAusentes(informes, filas, mes);
    // Las dos plataformas se calculan con la misma cuenta que el total, para que la vista
    // unificada pueda decir lo de cada una sin que las cifras se contradigan entre paneles.
    const porPlataforma = GASTO_PLATAFORMAS.map((plataforma) => {
      const suyas = filas.filter((fila) => gastoPlataforma(fila.cuenta) === plataforma.id);
      return {
        ...plataforma,
        filas: suyas,
        ausentes: ausentes.filter((fila) => gastoPlataforma(fila.cuenta) === plataforma.id),
        resumen: gastoResumen(suyas, dias, diasMes)
      };
    });
    return { meses, mes, informe, filas, ausentes, totales, porPlataforma };
  }

  // Todas las cuentas que han aparecido en algún informe, cada una con la versión más reciente
  // de sus datos: nombre, moneda y plataforma salen del último informe que la trajo.
  function gastoCatalogoCuentas(informes) {
    const catalogo = new Map();
    Object.keys(informes || {})
      .sort()
      .forEach((mes) => {
        (informes[mes]?.cuentas || []).forEach((cuenta) => {
          if (cuenta?.id !== undefined) catalogo.set(String(cuenta.id), cuenta);
        });
      });
    return catalogo;
  }

  // Hasta el 5 de noviembre de 2026 una cuenta que no gastaba desaparecía de la pantalla, y con
  // ella el único sitio donde escribir su presupuesto: los colectores no mandan las cuentas sin
  // gasto, a propósito, porque una fila en cero afirmaría que la marca paró la inversión. Pero
  // sin fila tampoco se podía dejar cargado lo asignado, que es justo lo que hay que hacer con
  // una cuenta que todavía no arrancó el mes.
  function gastoAusentes(informes, filas, mes) {
    const presentes = new Set(filas.map((fila) => String(fila.cuenta.id)));
    const anterior = gastoMesVecino(mes, -1);
    // Solo las cuentas vivas: las que gastaron este mes o el anterior, más las que ya tienen
    // presupuesto escrito para este mes. Sin ese corte, un cliente que se fue en marzo seguiría
    // pidiendo presupuesto en diciembre y la lista se volvería un cementerio.
    const recientes = new Set(
      [mes, anterior].flatMap((clave) =>
        (informes?.[clave]?.cuentas || []).map((cuenta) => String(cuenta.id))
      )
    );
    return [...gastoCatalogoCuentas(informes).values()]
      .filter((cuenta) => !presentes.has(String(cuenta.id)))
      .filter((cuenta) => recientes.has(String(cuenta.id)) || gastoPresupuesto(cuenta, mes))
      // Un cliente archivado no necesita presupuesto: dejó de serlo. La lista de archivadas es la
      // de Clientes, que viaja en Supabase, así que archivar ahí es lo que lo saca de aquí, y
      // restaurarlo lo devuelve. Solo afecta a este bloque: una marca archivada que todavía gasta
      // sigue saliendo en su tabla, porque ese dinero se está yendo de verdad.
      .filter((cuenta) => !gastoMarcaArchivada(cuenta))
      .map((cuenta) => ({
        cuenta,
        marca: gastoMarcaDe(cuenta),
        presupuesto: gastoPresupuesto(cuenta, mes),
        anterior: anterior ? gastoPresupuesto(cuenta, anterior) : 0
      }))
      .sort((left, right) => right.presupuesto - left.presupuesto || right.anterior - left.anterior);
  }

  // Las filas de un mes sin informe: cuenta, marca y presupuesto, más lo que se le asignó el mes
  // anterior, que es contra lo que se decide el del mes nuevo. Sin totales, porque sin gasto no
  // hay ritmo, proyección ni consumido que calcular.
  function gastoSoloPresupuesto(informes, mes) {
    // Todas las cuentas conocidas, no solo las del último informe: una que dejó de gastar hace
    // dos meses sigue siendo una cuenta a la que hay que asignarle presupuesto.
    const filas = gastoAusentes(informes, [], mes);
    const porPlataforma = GASTO_PLATAFORMAS.map((plataforma) => ({
      ...plataforma,
      filas: filas.filter((fila) => gastoPlataforma(fila.cuenta) === plataforma.id),
      ausentes: [],
      resumen: null
    }));
    return { filas, ausentes: [], totales: null, porPlataforma };
  }

  // El resumen de un grupo de cuentas, escrito una sola vez: lo usan el total del mes y cada
  // plataforma, así que no hay dos aritméticas que puedan separarse.
  //
  // Al total solo entran las cuentas con tipo de cambio: las demás se cuentan aparte y se dicen.
  // El consumido y el desvío se miden solo sobre las cuentas que tienen presupuesto: con el
  // gasto de todas contra el presupuesto de unas pocas saldría un porcentaje que no dice nada.
  function gastoResumen(filas, dias, diasMes) {
    const convertibles = filas.filter((fila) => fila.cambio);
    const asignadas = convertibles.filter((fila) => fila.presupuesto);
    const presupuesto = asignadas.reduce((suma, fila) => suma + fila.presupuesto * fila.cambio, 0);
    const gastado = convertibles.reduce((suma, fila) => suma + fila.cuenta.coste * fila.cambio, 0);
    const gastadoAsignado = asignadas.reduce((suma, fila) => suma + fila.cuenta.coste * fila.cambio, 0);
    const restan = Math.max(0, diasMes - dias);
    return {
      presupuesto,
      gastado,
      gastadoAsignado,
      proyeccion: convertibles.reduce((suma, fila) => suma + fila.proyeccion * fila.cambio, 0),
      proyeccionAsignada: asignadas.reduce((suma, fila) => suma + fila.proyeccion * fila.cambio, 0),
      consumido: presupuesto ? gastadoAsignado / presupuesto : 0,
      // El ritmo es el gasto del informe repartido entre los días que cubre.
      ritmo: dias ? gastado / dias : 0,
      // Lo que habría que gastar cada día de los que quedan para cerrar justo en lo asignado.
      // Un mes ya cerrado no tiene días por delante, así que tampoco tiene ritmo que exigir.
      idealDiario: presupuesto && restan ? Math.max(0, presupuesto - gastadoAsignado) / restan : 0,
      restan,
      cuentas: filas.length,
      conPresupuesto: asignadas.length,
      sinCambio: filas.length - convertibles.length,
      enAlerta: filas.filter((fila) => fila.estado.tono === "rose" || fila.estado.tono === "amber").length
    };
  }

  // El pacing por marca: cómo va cada una contra lo suyo, que es como se contrata y como se
  // conversa con el cliente. El presupuesto de la marca es la suma del de sus cuentas, así que
  // sale de lo que ya se captura y no hay nada nuevo que escribir cada mes.
  //
  // Solo entran las cuentas con tipo de cambio, igual que en los totales: sumar soles con
  // dólares daría una cifra que no dice nada. Las que quedan fuera se cuentan y se dicen.
  function gastoPorMarca(modelo) {
    if (!modelo.totales) return [];
    const { dias, diasMes, moneda } = modelo.totales;
    const grupos = new Map();

    modelo.filas.forEach((fila) => {
      const marca = fila.marca || "Sin marca";
      const grupo = grupos.get(marca) || {
        marca,
        cuentas: 0,
        sinCambio: 0,
        conPresupuesto: 0,
        presupuesto: 0,
        gastado: 0,
        proyeccion: 0,
        // Lo mismo partido por plataforma, para que la fila diga cuánto de la marca es de
        // Google y cuánto de Meta sin tener que bajar a las tablas de cuentas.
        plataformas: {}
      };
      grupo.cuentas += 1;
      if (!fila.cambio) {
        grupo.sinCambio += 1;
      } else {
        if (fila.presupuesto) grupo.conPresupuesto += 1;
        grupo.presupuesto += fila.presupuesto * fila.cambio;
        grupo.gastado += fila.cuenta.coste * fila.cambio;
        grupo.proyeccion += fila.proyeccion * fila.cambio;
        const idPlataforma = gastoPlataforma(fila.cuenta);
        // La proyección y el conteo de cuentas se guardan además del presupuesto y el gasto
        // porque el desplegable de la marca dibuja una curva por plataforma, y para eso hace
        // falta lo mismo que para la fila: lo asignado, lo gastado y dónde cierra.
        const suma = grupo.plataformas[idPlataforma] || { presupuesto: 0, gastado: 0, proyeccion: 0, cuentas: 0, conPresupuesto: 0 };
        suma.presupuesto += fila.presupuesto * fila.cambio;
        suma.gastado += fila.cuenta.coste * fila.cambio;
        suma.proyeccion += fila.proyeccion * fila.cambio;
        suma.cuentas += 1;
        if (fila.presupuesto) suma.conPresupuesto += 1;
        grupo.plataformas[idPlataforma] = suma;
      }
      grupos.set(marca, grupo);
    });

    return [...grupos.values()]
      .map((grupo) =>
        Object.assign(grupo, {
          moneda,
          // Los días del informe y los del mes viajan con la marca: su desplegable dibuja el
          // mes día a día y los necesita sin volver a mirar el modelo.
          dias,
          diasMes,
          ritmo: dias ? grupo.gastado / dias : 0,
          consumido: grupo.presupuesto ? grupo.gastado / grupo.presupuesto : 0,
          desvio: grupo.presupuesto ? grupo.proyeccion - grupo.presupuesto : 0,
          avanceMes: Math.min(1, dias / diasMes),
          // Lo que habría que gastar por día en lo que queda para cerrar justo en lo asignado.
          porDia:
            grupo.presupuesto && diasMes > dias
              ? Math.max(0, grupo.presupuesto - grupo.gastado) / (diasMes - dias)
              : 0,
          estado: gastoEstadoDe(grupo.presupuesto, grupo.gastado, grupo.proyeccion)
        })
      )
      .sort(
        (left, right) =>
          GASTO_ORDEN_ESTADO.indexOf(left.estado.id) - GASTO_ORDEN_ESTADO.indexOf(right.estado.id) ||
          right.gastado - left.gastado
      );
  }

  // Semáforo: el color dice la gravedad y el texto queda en el tooltip y para lectores de pantalla.
  function gastoBadge(estado) {
    const texto = escapeHtml(estado.texto);
    return `<span class="gasto-semaforo ${estado.tono || "gris"}" role="img" aria-label="${texto}" title="${texto}"></span>`;
  }

  // El selector de mes: con él se revisa un mes cerrado y se deja cargado el presupuesto del que
  // viene. Un mes sin informe lo dice en su propia opción, para que el blanco de las columnas de
  // gasto no se lea como "esta cuenta no gastó nada".
  function gastoMesSelectHtml(modelo) {
    if (!panelGasto.cargado || modelo.meses.length < 2) return "";
    const informes = panelGasto.datos?.informes || {};
    return `
      <label class="gasto-mes">
        <span class="small">Mes</span>
        <select data-gasto-mes aria-label="Mes del presupuesto">
          ${modelo.meses
            .map(
              (mes) =>
                `<option value="${escapeHtml(mes)}" ${mes === modelo.mes ? "selected" : ""}>${escapeHtml(gastoMesEtiqueta(mes))}${informes[mes] ? "" : " · sin informe"}</option>`
            )
            .join("")}
        </select>
      </label>
    `;
  }

  function gastoSectionHtml() {
    ensureGastoCargado();
    const modelo = gastoModelo();
    // El aviso de informe atrasado habla del último informe que hay, no del mes que se esté
    // mirando: el problema es que no haya uno al día, y eso no cambia porque alguien se vaya a
    // revisar octubre.
    const vejez = gastoInformeVejez(gastoModeloVigente());
    return `
      <div class="gasto-module">
        ${panelGasto.error ? `<div class="financial-notice error" role="alert">${escapeHtml(panelGasto.error)}</div>` : ""}
        ${
          vejez
            ? `<div class="gasto-vejez ${vejez.tono}" role="status"><strong>${escapeHtml(vejez.titulo)}</strong><span>${escapeHtml(vejez.texto)}</span></div>`
            : ""
        }
        ${
          modelo.informe
            ? `<section class="panel gd-panel" data-gasto-diario></section>${gastoMarcasHtml(modelo)}${gastoCanalHtml(modelo)}${gastoCuentasHtml(modelo)}`
            : modelo.filas.length
              ? `${gastoSinInformeHtml(modelo)}${gastoCuentasHtml(modelo)}`
              : gastoVacioHtml()
        }
      </div>
    `;
  }

  // El mes elegido no tiene informe: se puede presupuestar, pero no hay pacing que mostrar.
  function gastoSinInformeHtml(modelo) {
    return `
      <div class="panel">
        <div class="gasto-ayuda">
          <span class="gasto-ayuda-titulo">${escapeHtml(gastoMesEtiqueta(modelo.mes))} todavía no tiene informe</span>
          Acá se deja cargado el presupuesto de cada cuenta, con el del mes anterior al lado para comparar. El
          pacing, la proyección y los avisos de la campana aparecen cuando el informe del mes entre a Supabase:
          hasta entonces esta pantalla no sabe cuánto se gastó.
        </div>
      </div>
    `;
  }

  function gastoVacioHtml() {
    if (panelGasto.cargando || (!panelGasto.cargado && !panelGasto.error)) {
      return `<div class="panel"><div class="empty">Leyendo los presupuestos…</div></div>`;
    }
    // La lectura falló: el aviso de arriba ya lo dice y el instructivo no ayudaría.
    if (!panelGasto.cargado) return "";
    return `
      <div class="panel">
        <div class="gasto-ayuda">
          <span class="gasto-ayuda-titulo">Todavía no hay informe de este mes</span>
          El pacing compara el presupuesto asignado a cada cuenta con lo que ya gastó, y el gasto sale del
          informe de rendimiento de Google Ads y de la conexión de Meta. Esta pantalla ya no sube informes:
          el del mes tiene que entrar a Supabase (<code>lr_suite_private_data</code>, clave
          <code>gasto-alertas</code>) por el proceso que los carga. Apenas esté ahí, el pacing y los avisos
          de la campana aparecen solos.
        </div>
      </div>
    `;
  }

  // Pacing por marca: la lectura con la que se conversa con el cliente. La tabla de cuentas que
  // viene después es el detalle de dónde sale cada cifra.
  function gastoMarcasHtml(modelo) {
    const marcas = gastoPorMarca(modelo);
    if (!marcas.length) return "";
    const total = modelo.totales;
    const conPresupuesto = marcas.filter((marca) => marca.presupuesto).length;
    return `
      <div class="panel">
        <div class="toolbar">
          <div>
            <strong>Pacing por marca</strong>
            <p class="small">
              ${marcas.length} ${marcas.length === 1 ? "marca" : "marcas"} en el informe ·
              ${conPresupuesto} con presupuesto asignado ·
              ${total.dias} de ${total.diasMes} días del mes
            </p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Marca</th>
                <th>Estado</th>
                <th class="right">Presupuesto</th>
                <th class="right">Gastado</th>
                <th>Consumido</th>
                <th class="right">Ritmo diario</th>
                <th class="right">Proyección</th>
              </tr>
            </thead>
            <tbody>
              ${marcas.map((marca) => gastoMarcaFilaHtml(marca)).join("")}
              ${gastoMarcaFilaHtml(gastoTotalDelMes(modelo), true)}
            </tbody>
          </table>
        </div>
        <p class="gasto-nota">
          El presupuesto de cada marca es la suma del asignado a sus cuentas, de las dos
          plataformas, y debajo sale cuánto es de cada una cuando invierte en las dos. La marca
          del semáforo gris en la barra es por dónde va el mes: si la barra azul va por detrás,
          la marca gasta más lento de lo que le toca. El ritmo diario es lo que gasta por día y
          el ideal es lo que tendría que gastar en los ${total.restan} ${total.restan === 1 ? "día" : "días"}
          que quedan para cerrar justo en lo asignado.
        </p>
      </div>
    `;
  }

  // La fila del total: el mes entero con las mismas columnas que una marca, para que las cifras
  // del informe —lo asignado a cada plataforma, el gasto, el ritmo, la proyección y el gasto
  // diario ideal— se lean sin salir de esta tabla.
  function gastoTotalDelMes(modelo) {
    const total = modelo.totales;
    const plataformas = {};
    modelo.porPlataforma.forEach((plataforma) => {
      if (!plataforma.resumen.cuentas) return;
      plataformas[plataforma.id] = {
        presupuesto: plataforma.resumen.presupuesto,
        gastado: plataforma.resumen.gastado
      };
    });
    return {
      marca: "Total del mes",
      cuentas: total.cuentas,
      sinCambio: total.sinCambio,
      conPresupuesto: total.conPresupuesto,
      presupuesto: total.presupuesto,
      gastado: total.gastado,
      proyeccion: total.proyeccion,
      plataformas,
      moneda: total.moneda,
      ritmo: total.ritmo,
      consumido: total.consumido,
      desvio: total.proyeccionAsignada - total.presupuesto,
      avanceMes: total.diasMes ? Math.min(1, total.dias / total.diasMes) : 0,
      porDia: total.idealDiario,
      estado: gastoEstadoDe(total.presupuesto, total.gastadoAsignado, total.proyeccionAsignada)
    };
  }

  // Qué marcas tienen abierto su gráfico. Vive fuera del dibujado porque la tabla se repinta
  // sola —al guardar un presupuesto, al releer el payload— y quien abrió una marca para mirarla
  // no quiere que se le cierre en la cara.
  const gastoMarcasAbiertas = new Set();

  // El desplegable de una marca: la misma curva del panel por canal, pero con lo suyo. Las
  // cifras son las de su fila, no las del panel de arriba: ahí entran solo las cuentas con
  // presupuesto y acá entra todo lo que la fila suma, para que la tarjeta y la fila que la abre
  // no se contradigan nunca.
  function gastoMarcaCanales(marca) {
    const canal = (label, datos) => ({
      label,
      moneda: marca.moneda,
      dias: marca.dias,
      diasMes: marca.diasMes,
      presupuesto: datos.presupuesto,
      gastado: datos.gastado,
      proyeccion: datos.proyeccion,
      ritmo: marca.dias ? datos.gastado / marca.dias : 0,
      idealDiario: datos.presupuesto ? datos.presupuesto / marca.diasMes : 0,
      consumido: datos.presupuesto ? datos.gastado / datos.presupuesto : 0,
      desvio: datos.presupuesto ? datos.proyeccion - datos.presupuesto : 0,
      cuentas: datos.cuentas,
      conPresupuesto: datos.conPresupuesto,
      estado: gastoEstadoDe(datos.presupuesto, datos.gastado, datos.proyeccion)
    });
    const canales = GASTO_PLATAFORMAS
      .filter((plataforma) => marca.plataformas?.[plataforma.id]?.cuentas)
      .map((plataforma) => canal(plataforma.label, marca.plataformas[plataforma.id]));
    // Con una sola plataforma, el total de la marca es esa misma curva: repetirla sobraría.
    if (canales.length > 1) {
      canales.push(
        canal("Las dos plataformas", {
          presupuesto: marca.presupuesto,
          gastado: marca.gastado,
          proyeccion: marca.proyeccion,
          cuentas: marca.cuentas,
          conPresupuesto: marca.conPresupuesto
        })
      );
    }
    return canales.filter((uno) => uno.presupuesto || uno.gastado);
  }

  function gastoMarcaDetalleHtml(marca) {
    const canales = gastoMarcaCanales(marca);
    if (!canales.length) {
      return `<p class="gasto-canal-vacio gasto-marca-vacia">${escapeHtml(marca.marca)} no tiene presupuesto asignado ni gasto este mes: no hay nada que dibujar.</p>`;
    }
    return `
      <div class="gasto-canal-grid">${canales.map((canal) => gastoCanalCardHtml(canal)).join("")}</div>
      <p class="gasto-nota gasto-marca-nota">
        La línea gris es el presupuesto de ${escapeHtml(marca.marca)} repartido por igual entre los
        ${marca.diasMes} días del mes; la azul, lo que lleva gastado hasta el día ${marca.dias}, que es hasta
        donde llega el informe; la punteada, dónde cierra si sigue a este ritmo. El informe trae el acumulado
        del mes y no el gasto de cada día, así que la curva sube al ritmo medio: la cifra del corte es real y
        la forma del camino no.
      </p>
    `;
  }

  function gastoMarcaFilaHtml(marca, esTotal = false) {
    const tono = marca.estado.tono === "rose" ? "rojo" : marca.estado.tono === "amber" ? "ambar" : "";
    const ancho = marca.presupuesto ? Math.min(100, marca.consumido * 100) : 0;
    const moneda = marca.moneda;
    // El desglose solo sale cuando la marca invierte en las dos plataformas: con una sola,
    // repetiría la cifra de arriba.
    const desglose = (campo) => {
      const partes = GASTO_PLATAFORMAS.map((plataforma) => ({
        plataforma,
        valor: marca.plataformas?.[plataforma.id]?.[campo] || 0
      })).filter((parte) => parte.valor);
      if (partes.length < 2) return "";
      return `<div class="small">${partes
        .map(
          (parte) =>
            `${escapeHtml(parte.plataforma.label.replace(/ Ads$/, ""))} ${gastoMonto(parte.valor, moneda)}`
        )
        .join(" · ")}</div>`;
    };
    // La fila del total no se despliega: el panel de «Pacing de gasto por canal y día» de abajo
    // es justo eso, el mes entero por canal.
    const abierta = !esTotal && gastoMarcasAbiertas.has(marca.marca);
    return `
      <tr class="${esTotal ? "gasto-fila-total" : ""}" ${esTotal ? "" : `data-gasto-marca-row="${escapeHtml(marca.marca)}"`}>
        <td>
          <div class="gasto-marca-nombre">
            ${
              esTotal
                ? ""
                : `<button type="button" class="gasto-marca-ver" data-gasto-marca-ver="${escapeHtml(marca.marca)}" aria-expanded="${abierta}" title="Ver el gasto de ${escapeHtml(marca.marca)} día a día" aria-label="Ver el gasto de ${escapeHtml(marca.marca)} día a día">${abierta ? "▴" : "▾"}</button>`
            }
            <strong>${escapeHtml(marca.marca)}</strong>
          </div>
          <div class="small">
            ${marca.cuentas} ${marca.cuentas === 1 ? "cuenta" : "cuentas"}${
              marca.sinCambio ? ` · ${marca.sinCambio} en otra moneda, fuera del total` : ""
            }
          </div>
        </td>
        <td>${gastoBadge(marca.estado)}</td>
        <td class="right">${marca.presupuesto ? gastoMonto(marca.presupuesto, moneda) : "—"}${desglose("presupuesto")}</td>
        <td class="right">${gastoMonto(marca.gastado, moneda)}${desglose("gastado")}</td>
        <td>
          <div class="gasto-consumo">
            <span class="small">${marca.presupuesto ? fmtMetricPercent(marca.consumido * 100) : "—"}</span>
            <div class="gasto-bar" title="El mes va al ${fmtMetricPercent(marca.avanceMes * 100)}">
              <div class="gasto-bar-fill ${tono}" style="width:${ancho}%"></div>
              <div class="gasto-bar-mark" style="left:${marca.avanceMes * 100}%"></div>
            </div>
          </div>
        </td>
        <td class="right">
          ${gastoMonto(marca.ritmo, moneda)}
          <div class="small">${
            marca.porDia ? `Ideal ${gastoMonto(marca.porDia, moneda)}/día` : "Sin ritmo que exigir"
          }</div>
        </td>
        <td class="right">
          <strong>${gastoMonto(marca.proyeccion, moneda)}</strong>
          <div class="small gasto-desvio ${marca.presupuesto && marca.desvio > marca.presupuesto * GASTO_TOLERANCIA ? "alto" : ""}">
            ${
              marca.presupuesto
                ? `${marca.desvio >= 0 ? "+" : "−"}${gastoMonto(Math.abs(marca.desvio), moneda)}`
                : "Sin presupuesto"
            }
          </div>
        </td>
      </tr>
      ${
        esTotal
          ? ""
          : `<tr class="gasto-marca-detalle" data-gasto-marca-detalle="${escapeHtml(marca.marca)}" ${abierta ? "" : "hidden"}>
              <td colspan="7">${abierta ? gastoMarcaDetalleHtml(marca) : ""}</td>
            </tr>`
      }
    `;
  }

  function gastoPacingCanal(label, resumen, dias, diasMes, moneda) {
    const presupuesto = resumen.presupuesto;
    const gastado = resumen.gastadoAsignado;
    const proyeccion = resumen.proyeccionAsignada;
    return {
      label,
      moneda,
      dias: Math.min(Math.max(dias, 1), diasMes),
      diasMes,
      presupuesto,
      gastado,
      proyeccion,
      // El ritmo de estas curvas es el de las cuentas con presupuesto, no el de todas: si no, la
      // recta no terminaría en el punto que dibuja el gráfico.
      ritmo: dias ? gastado / dias : 0,
      idealDiario: presupuesto ? presupuesto / diasMes : 0,
      porDia: resumen.idealDiario,
      consumido: presupuesto ? gastado / presupuesto : 0,
      desvio: presupuesto ? proyeccion - presupuesto : 0,
      cuentas: resumen.cuentas,
      conPresupuesto: resumen.conPresupuesto,
      estado: gastoEstadoDe(presupuesto, gastado, proyeccion)
    };
  }

  function gastoPacingCanales(modelo) {
    if (!modelo.totales || !modelo.porPlataforma) return [];
    const { dias, diasMes, moneda } = modelo.totales;
    const canales = modelo.porPlataforma
      .filter((plataforma) => plataforma.resumen.cuentas)
      .map((plataforma) => gastoPacingCanal(plataforma.label, plataforma.resumen, dias, diasMes, moneda))
      .filter((canal) => canal.presupuesto || canal.gastado);
    // El total solo cuando hay dos canales: con uno repetiría la misma curva al lado.
    if (canales.length > 1) {
      canales.push(gastoPacingCanal("Las dos plataformas", modelo.totales, dias, diasMes, moneda));
    }
    return canales;
  }

  function gastoCanalHtml(modelo) {
    const canales = gastoPacingCanales(modelo);
    if (!canales.length) return "";
    const total = modelo.totales;
    return `
      <details class="panel gasto-canal" data-gasto-canal ${panelGasto.canalAbierto ? "open" : ""}>
        <summary>
          <span><strong>Pacing de gasto por canal y día</strong></span>
          <span class="small">
            ${canales.length === 1 ? "Una plataforma" : `${canales.length - 1} plataformas y el total`} ·
            ${total.dias} de ${total.diasMes} días del mes
          </span>
        </summary>
        <div class="gasto-canal-grid">
          ${canales.map((canal) => gastoCanalCardHtml(canal)).join("")}
        </div>
        <p class="gasto-canal-leyenda">
          <span class="ideal">Línea ideal del presupuesto</span>
          <span class="real">Gastado hasta el informe</span>
          <span class="proy">Proyección al cierre</span>
        </p>
        <p class="gasto-nota">
          La línea gris es el presupuesto asignado repartido por igual entre los
          ${total.diasMes} días del mes: por encima de ella el canal va adelantado y por debajo,
          atrasado. El informe trae el acumulado del mes, no el gasto de cada día, así que la
          línea azul llega al día ${total.dias} —que es hasta donde llega el informe— como una
          recta al ritmo medio: la cifra del corte es real y la forma del camino no. Solo entran
          las cuentas con presupuesto asignado, porque contra las demás no hay línea ideal que
          comparar.
        </p>
      </details>
    `;
  }

  function gastoCanalCardHtml(canal) {
    const moneda = canal.moneda;
    const sinPresupuesto = canal.cuentas - canal.conPresupuesto;
    return `
      <article class="gasto-canal-card">
        <header>
          <h3>${escapeHtml(canal.label)}</h3>
          ${gastoBadge(canal.estado)}
        </header>
        <p class="small">
          ${canal.conPresupuesto} ${canal.conPresupuesto === 1 ? "cuenta" : "cuentas"} con presupuesto${
            sinPresupuesto ? ` · ${sinPresupuesto} sin asignar, fuera del gráfico` : ""
          }
        </p>
        ${gastoCanalChartHtml(canal)}
        <dl class="gasto-canal-datos">
          <div>
            <dt>Día ${canal.dias}</dt>
            <dd><strong>${gastoMonto(canal.gastado, moneda)}</strong> de ${
              canal.presupuesto ? gastoMonto(canal.presupuesto, moneda) : "—"
            }${canal.presupuesto ? ` · ${fmtMetricPercent(canal.consumido * 100)}` : ""}</dd>
          </div>
          <div>
            <dt>Ritmo</dt>
            <dd>${gastoMonto(canal.ritmo, moneda)}/día${
              // Este ideal es la pendiente de la línea gris —el presupuesto repartido entre
              // todos los días del mes—, no el de la tabla, que es lo que habría que gastar en
              // los días que quedan para cerrar justo. Se dice «línea ideal» para que no se
              // lean como la misma cifra, porque no lo son.
              canal.idealDiario ? ` · línea ideal ${gastoMonto(canal.idealDiario, moneda)}/día` : ""
            }</dd>
          </div>
          <div>
            <dt>Cierre</dt>
            <dd><strong>${gastoMonto(canal.proyeccion, moneda)}</strong>${
              canal.presupuesto
                ? ` <span class="gasto-desvio ${canal.desvio > canal.presupuesto * GASTO_TOLERANCIA ? "alto" : ""}">${
                    canal.desvio >= 0 ? "+" : "−"
                  }${gastoMonto(Math.abs(canal.desvio), moneda)}</span>`
                : ""
            }</dd>
          </div>
        </dl>
      </article>
    `;
  }

  // El gráfico de un canal: días del mes en el eje horizontal y dinero acumulado en el vertical.
  function gastoCanalChartHtml(canal) {
    const { dias, diasMes, presupuesto, gastado, proyeccion, moneda } = canal;
    const techo = Math.max(presupuesto, proyeccion, gastado);
    if (!techo) {
      return `<p class="gasto-canal-vacio">Sin presupuesto asignado ni gasto: no hay nada que dibujar.</p>`;
    }
    const ancho = 320;
    const alto = 128;
    const izq = 54;
    const der = 10;
    const arriba = 12;
    const abajo = 22;
    // Un poco de aire encima de la cifra más alta para que la línea no toque el borde.
    const tope = techo * 1.08;
    const x = (dia) =>
      izq + (diasMes > 1 ? (Math.min(Math.max(dia, 1), diasMes) - 1) / (diasMes - 1) : 0.5) * (ancho - izq - der);
    const y = (valor) => alto - abajo - (valor / tope) * (alto - arriba - abajo);
    const tono = canal.estado.tono === "rose" ? "rojo" : canal.estado.tono === "amber" ? "ambar" : "";
    const base = `<line class="eje" x1="${izq}" x2="${ancho - der}" y1="${y(0)}" y2="${y(0)}"/><text class="eje-y" x="${izq - 6}" y="${y(0) + 3}" text-anchor="end">0</text>`;
    // La referencia del presupuesto: el techo al que tiene que llegar el mes, ni antes ni después.
    const meta = presupuesto
      ? `<line class="meta" x1="${izq}" x2="${ancho - der}" y1="${y(presupuesto)}" y2="${y(presupuesto)}"/><text class="eje-y" x="${izq - 6}" y="${y(presupuesto) + 3}" text-anchor="end">${escapeHtml(gastoMonto(presupuesto, moneda))}</text>`
      : "";
    const ideal = presupuesto
      ? `<line class="ideal" x1="${x(1)}" y1="${y(presupuesto / diasMes)}" x2="${x(diasMes)}" y2="${y(presupuesto)}"><title>Línea ideal: ${escapeHtml(gastoMonto(presupuesto / diasMes, moneda))} por día</title></line>`
      : "";
    const real = `<line class="real" x1="${x(1)}" y1="${y(canal.ritmo)}" x2="${x(dias)}" y2="${y(gastado)}"/>`;
    const proy =
      dias < diasMes
        ? `<line class="proy ${tono}" x1="${x(dias)}" y1="${y(gastado)}" x2="${x(diasMes)}" y2="${y(proyeccion)}"/>`
        : "";
    const corte = `<line class="corte" x1="${x(dias)}" x2="${x(dias)}" y1="${y(0)}" y2="${arriba}"/>`;
    const puntos =
      `<circle class="real" cx="${x(dias)}" cy="${y(gastado)}" r="3" tabindex="0"><title>Día ${dias}: ${escapeHtml(gastoMonto(gastado, moneda))} gastados</title></circle>` +
      (dias < diasMes
        ? `<circle class="proy ${tono}" cx="${x(diasMes)}" cy="${y(proyeccion)}" r="3" tabindex="0"><title>Cierre proyectado del día ${diasMes}: ${escapeHtml(gastoMonto(proyeccion, moneda))}</title></circle>`
        : "");
    // El día del corte solo se rotula cuando no se pisa con el 1 o con el último día.
    const dentro = dias > 2 && dias < diasMes - 1;
    const fechas =
      `<text x="${x(1)}" y="${alto - 6}" text-anchor="start">1</text>` +
      (dentro ? `<text x="${x(dias)}" y="${alto - 6}" text-anchor="middle">${dias}</text>` : "") +
      `<text x="${x(diasMes)}" y="${alto - 6}" text-anchor="end">${diasMes}</text>`;
    const resumen = `${canal.label}: al día ${dias} de ${diasMes} lleva ${gastoMonto(gastado, moneda)}${
      presupuesto ? ` de ${gastoMonto(presupuesto, moneda)} asignados` : " sin presupuesto asignado"
    } y proyecta ${gastoMonto(proyeccion, moneda)} al cierre.`;
    return `<svg class="gasto-canal-chart" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${escapeHtml(resumen)}">${base}${meta}${corte}${ideal}${real}${proy}${puntos}${fechas}</svg>`;
  }

  function gastoCuentasHtml(modelo) {
    const cuentas = modelo.filas.length;
    // Lo que falta por escribir se cuenta sobre todo lo que este panel deja editar, que incluye
    // las cuentas que el informe no trajo: si no, el resumen diría «todas asignadas» con filas
    // vacías debajo.
    const ausentes = modelo.ausentes || [];
    const editables = [...modelo.filas, ...ausentes];
    const sinMarca = editables.filter((fila) => !fila.marca).length;
    const sinPresupuesto = editables.filter((fila) => !fila.presupuesto).length;
    const pendiente = [
      ausentes.length ? `${ausentes.length} sin gasto este mes` : "",
      sinPresupuesto ? `${sinPresupuesto} sin presupuesto` : "",
      sinMarca ? `${sinMarca} sin marca` : ""
    ]
      .filter(Boolean)
      .join(" · ");
    // El «Guardado» de cada presupuesto vive acá, que es donde se escribe: la barra de arriba
    // ya no existe y sin esto nadie sabría si el cambio llegó a Supabase.
    const estado = panelGasto.cargando
      ? "Leyendo los presupuestos…"
      : panelGasto.guardando
        ? "Guardando…"
        : panelGasto.mensaje || "";
    return `
      <details class="panel gasto-cuentas" data-gasto-cuentas ${panelGasto.cuentasAbierto || !modelo.informe ? "open" : ""}>
        <summary>
          <span><strong>Asignar presupuestos por cuenta</strong></span>
          <span class="small">${cuentas} ${cuentas === 1 ? "cuenta" : "cuentas"}${pendiente ? ` · ${pendiente}` : " · todas asignadas"}</span>
        </summary>
        ${estado ? `<p class="small gasto-cuentas-estado" role="status" aria-live="polite">${escapeHtml(estado)}</p>` : ""}
        ${gastoTablasHtml(modelo)}
      </details>
    `;
  }

  // Una tabla por plataforma: las cuentas de Google salen del informe que se sube y las de Meta,
  // de la conexión; las dos se leen igual y comparten presupuesto, marca y semáforo.
  //
  // Una plataforma sin cuentas no se calla: hasta el 5 de noviembre de 2026 se filtraba, así que
  // un mes sin Meta se veía igual que un mes en el que Meta no existe, y no había dónde escribir
  // sus presupuestos ni manera de notar que faltaban. Es el mismo descuido que los presupuestos
  // que se pisaban en silencio: lo que no llegó tiene que decirse.
  function gastoTablasHtml(modelo) {
    if (!modelo.filas.length && !modelo.ausentes?.length) return "";
    return modelo.porPlataforma
      .map((plataforma) => {
        const ausentes = gastoAusentesHtml(modelo, plataforma);
        if (plataforma.filas.length) return `${gastoTablaHtml(modelo, plataforma)}${ausentes}`;
        // Sin cuentas en el informe, el panel de las ausentes ya dice que no vino ninguna y
        // además deja escribir sus presupuestos: el aviso suelto sobraría y, peor, diría que no
        // hay dónde asignarlos.
        return ausentes || gastoPlataformaVaciaHtml(modelo, plataforma);
      })
      .join("");
  }

  // Las cuentas conocidas que este informe no trajo: tabla de solo presupuesto, fuera de todos
  // los totales. Lo que se escriba acá queda guardado contra el id de la cuenta y lo recoge el
  // pacing en cuanto la cuenta vuelva a aparecer en un informe.
  function gastoAusentesHtml(modelo, plataforma) {
    const filas = plataforma.ausentes || [];
    if (!filas.length) return "";
    const marcas = gastoMarcasDisponibles();
    const vacia = !plataforma.filas.length;
    return `
      <div class="panel">
        <div class="toolbar">
          <div>
            <strong>${escapeHtml(plataforma.label)} · ${escapeHtml(gastoMesEtiqueta(modelo.mes))}${vacia ? "" : " · sin gasto"}</strong>
            <p class="small">
              ${
                vacia
                  ? `El informe no trae ninguna cuenta de esta plataforma. Las ${filas.length} que se conocen están acá para dejarles el presupuesto cargado.`
                  : `${filas.length} ${filas.length === 1 ? "cuenta conocida que no vino" : "cuentas conocidas que no vinieron"} en el informe de este mes`
              }
            </p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cuenta</th>
                <th class="right">Presupuesto</th>
                <th class="right">${escapeHtml(gastoMesEtiqueta(gastoMesVecino(modelo.mes, -1)))}</th>
              </tr>
            </thead>
            <tbody>${filas.map((fila) => gastoFilaPresupuestoHtml(fila, marcas)).join("")}</tbody>
          </table>
        </div>
        <p class="gasto-nota">
          Desde esta pantalla no se distingue si no gastaron o si la plataforma no las reportó,
          así que no entran en ningún total: el pacing por marca de arriba no las incluye. El
          presupuesto que se les asigne queda guardado y empieza a contar en cuanto la cuenta
          vuelva a aparecer en un informe.
        </p>
      </div>
    `;
  }

  function gastoPlataformaVaciaHtml(modelo, plataforma) {
    const otras = modelo.porPlataforma
      .filter((otra) => otra.id !== plataforma.id && otra.filas.length)
      .map((otra) => otra.label);
    return `
      <div class="panel">
        <div class="gasto-ayuda">
          <span class="gasto-ayuda-titulo">${escapeHtml(plataforma.label)} · ${escapeHtml(gastoMesEtiqueta(modelo.mes))} no trae ninguna cuenta</span>
          ${
            otras.length
              ? `El informe de este mes es solo de ${escapeHtml(otras.join(" y "))}.`
              : "El informe de este mes no trae cuentas de ninguna plataforma."
          }
          No hay dónde asignarle presupuesto a ${escapeHtml(plataforma.label)}, y lo que se ve
          por marca —asignado, gastado, ritmo y proyección— no incluye nada de esa plataforma.
          Sus cuentas aparecen acá en cuanto su gasto entre a Supabase, por la misma carga que
          trae las demás.
        </div>
      </div>
    `;
  }

  function gastoTablaHtml(modelo, plataforma) {
    const marcas = gastoMarcasDisponibles();
    const total = modelo.totales;
    const filas = plataforma.filas;
    // Sin informe del mes no hay gasto, ritmo ni proyección: la tabla se queda en lo que sí se
    // puede escribir. Dibujar esas columnas vacías diría que la cuenta no gastó, que es otra cosa.
    if (!total) {
      return `
        <div class="panel">
          <div class="toolbar">
            <div>
              <strong>${escapeHtml(plataforma.label)} · ${escapeHtml(gastoMesEtiqueta(modelo.mes))}</strong>
              <p class="small">${filas.length} ${filas.length === 1 ? "cuenta" : "cuentas"} · solo presupuesto, el mes todavía no tiene informe</p>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cuenta</th>
                  <th class="right">Presupuesto</th>
                  <th class="right">${escapeHtml(gastoMesEtiqueta(gastoMesVecino(modelo.mes, -1)))}</th>
                </tr>
              </thead>
              <tbody>${filas.map((fila) => gastoFilaPresupuestoHtml(fila, marcas)).join("")}</tbody>
            </table>
          </div>
        </div>
      `;
    }
    return `
      <div class="panel">
        <div class="toolbar">
          <div>
            <strong>${escapeHtml(plataforma.label)} · ${escapeHtml(gastoMesEtiqueta(modelo.mes))}</strong>
            <p class="small">${filas.length} ${filas.length === 1 ? "cuenta" : "cuentas"} · ${escapeHtml(plataforma.nota)}</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cuenta</th>
                <th>Estado</th>
                <th class="right">Presupuesto</th>
                <th class="right">Gastado</th>
                <th>Consumido</th>
                <th class="right">Ritmo diario</th>
                <th class="right">Proyección del mes</th>
              </tr>
            </thead>
            <tbody>
              ${filas.map((fila) => gastoFilaHtml(fila, marcas)).join("")}
            </tbody>
          </table>
        </div>
        <p class="gasto-nota">
          El ritmo diario es el gasto del informe repartido entre los ${total.dias} días que cubre, y la proyección es
          ese ritmo por los ${total.diasMes} días del mes. El «tope» es el presupuesto diario que está cargado en
          Google Ads. Los totales de arriba están en ${escapeHtml(total.moneda)},
          convertidos con el tipo de cambio que trae el propio informe.${
            total.sinCambio
              ? ` ${total.sinCambio} ${total.sinCambio === 1 ? "cuenta está" : "cuentas están"} en otra moneda y sin gasto, así que no ${total.sinCambio === 1 ? "suma" : "suman"} al total.`
              : ""
          }
        </p>
      </div>
    `;
  }

  function gastoMarcaSelectHtml(cuenta, marcaActual, marcas) {
    return `
      <select class="gasto-marca-select" data-gasto-marca="${escapeHtml(cuenta.id)}" data-gasto-marca-actual="${escapeHtml(marcaActual || "")}" aria-label="Marca de ${escapeHtml(cuenta.nombre)}">
        <option value="" ${marcaActual ? "" : "selected"}>Sin marca</option>
        ${marcas
          .map(
            (marca) =>
              `<option value="${escapeHtml(marca)}" ${marca === marcaActual ? "selected" : ""}>${escapeHtml(marca)}</option>`
          )
          .join("")}
        <option value="${GASTO_MARCA_NUEVA}">Otra marca…</option>
      </select>
    `;
  }

  // La misma celda de cuenta y el mismo input de presupuesto que la tabla completa, sin las
  // columnas que necesitan gasto. Al lado, lo asignado el mes anterior: es contra eso que se
  // decide el del mes nuevo.
  function gastoFilaPresupuestoHtml(fila, marcas) {
    const { cuenta } = fila;
    const moneda = cuenta.moneda || "PEN";
    return `
      <tr>
        <td>
          <strong>${escapeHtml(cuenta.nombre)}</strong>
          <div class="small">${escapeHtml(cuenta.id)}</div>
          ${gastoMarcaSelectHtml(cuenta, fila.marca, marcas)}
        </td>
        <td class="right">
          <input
            class="gasto-presupuesto-input"
            type="number"
            min="0"
            step="10"
            value="${fila.presupuesto || ""}"
            placeholder="0"
            data-gasto-presupuesto="${escapeHtml(cuenta.id)}"
            aria-label="Presupuesto de ${escapeHtml(cuenta.nombre)} en ${escapeHtml(moneda)}"
          />
          <div class="small">${escapeHtml(moneda)}</div>
        </td>
        <td class="right">${fila.anterior ? gastoMonto(fila.anterior, moneda) : "<span class='small'>—</span>"}</td>
      </tr>
    `;
  }

  function gastoFilaHtml(fila, marcas) {
    const { cuenta } = fila;
    const moneda = cuenta.moneda || "PEN";
    const tono = fila.estado.tono === "rose" ? "rojo" : fila.estado.tono === "amber" ? "ambar" : "";
    const ancho = fila.presupuesto ? Math.min(100, fila.consumido * 100) : 0;
    return `
      <tr>
        <td>
          <strong>${escapeHtml(cuenta.nombre)}</strong>
          <div class="small">${escapeHtml(cuenta.id)}${cuenta.estado ? ` · ${escapeHtml(cuenta.estado)}` : ""}</div>
          ${gastoMarcaSelectHtml(cuenta, fila.marca, marcas)}
        </td>
        <td>${gastoBadge(fila.estado)}</td>
        <td class="right">
          <input
            class="gasto-presupuesto-input"
            type="number"
            min="0"
            step="10"
            value="${fila.presupuesto || ""}"
            placeholder="0"
            data-gasto-presupuesto="${escapeHtml(cuenta.id)}"
            aria-label="Presupuesto de ${escapeHtml(cuenta.nombre)} en ${escapeHtml(moneda)}"
          />
          <div class="small">${escapeHtml(moneda)}</div>
        </td>
        <td class="right"><strong>${gastoMonto(cuenta.coste, moneda)}</strong></td>
        <td>
          <div class="gasto-cell-consumo">
            <span class="small">${fila.presupuesto ? fmtMetricPercent(fila.consumido * 100) : "—"}</span>
            <div class="gasto-bar" title="El mes va al ${fmtMetricPercent(fila.avanceMes * 100)}">
              <div class="gasto-bar-fill ${tono}" style="width:${ancho}%"></div>
              <div class="gasto-bar-mark" style="left:${fila.avanceMes * 100}%"></div>
            </div>
          </div>
        </td>
        <td class="right">
          ${gastoMonto(fila.ritmo, moneda)}
          <div class="small">${cuenta.diario ? `Tope ${gastoMonto(cuenta.diario, moneda)}` : "Sin tope diario"}</div>
        </td>
        <td class="right">
          <strong>${gastoMonto(fila.proyeccion, moneda)}</strong>
          <div class="small gasto-desvio ${fila.presupuesto && fila.desvio > fila.presupuesto * GASTO_TOLERANCIA ? "alto" : ""}">
            ${
              fila.presupuesto
                ? `${fila.desvio >= 0 ? "+" : "−"}${gastoMonto(Math.abs(fila.desvio), moneda)} vs. asignado`
                : "Sin presupuesto"
            }
          </div>
        </td>
      </tr>
    `;
  }

  function gastoGuardarPresupuesto(id, valor) {
    const modelo = gastoModelo();
    if (!modelo.mes || !id) return;
    const numero = Number(String(valor).replace(",", "."));
    const monto = Number.isFinite(numero) && numero > 0 ? Math.round(numero * 100) / 100 : 0;
    const base = gastoNormalizar(panelGasto.datos);
    const cuenta = base.cuentas[id] || {};
    const presupuestos = { ...(cuenta.presupuestos || {}) };
    if (monto) presupuestos[modelo.mes] = monto;
    else delete presupuestos[modelo.mes];
    gastoPatch(
      "lr_suite_gasto_set_presupuesto",
      { p_cuenta: String(id), p_mes: modelo.mes, p_monto: monto },
      { ...base, cuentas: { ...base.cuentas, [id]: { ...cuenta, presupuestos } } },
      monto ? "Presupuesto guardado." : "Presupuesto borrado."
    );
  }

  function gastoGuardarMarca(id, valor) {
    if (!id) return;
    const base = gastoNormalizar(panelGasto.datos);
    const cuenta = base.cuentas[id] || {};
    const marca = String(valor || "");
    gastoPatch(
      "lr_suite_gasto_set_marca",
      { p_cuenta: String(id), p_marca: marca },
      { ...base, cuentas: { ...base.cuentas, [id]: { ...cuenta, marca } } },
      "Marca guardada."
    );
  }

  function gastoAgenteMoneda(valor, moneda) {
    const numero = Number(valor || 0);
    return `${moneda || ""} ${Math.round(numero * 100) / 100}`.trim();
  }

  // Lo que el agente ve: las mismas cifras de la tabla, primero por marca —que es como se
  // decide— y después cuenta por cuenta, con el id que piden las herramientas.
  function gastoAgenteInforme() {
    const modelo = gastoModelo();
    if (!modelo?.mes) return "(Todavía no hay ningún informe de gasto cargado.)";
    const totales = modelo.totales;
    const lineas = [
      `Quien te escribe: ${agenteLimpio(currentSuiteUserName(), 80)}`,
      `Mes abierto: ${modelo.mes}`
    ];

    if (!totales) {
      lineas.push(
        "Este mes todavía no tiene informe: solo hay presupuestos asignados, no hay gasto que medir."
      );
    } else {
      lineas.push(
        `Días cubiertos por el informe: ${totales.dias} de ${totales.diasMes} del mes`,
        `Presupuesto asignado (solo cuentas con tipo de cambio): ${gastoAgenteMoneda(totales.presupuesto, totales.moneda)}`,
        `Gastado: ${gastoAgenteMoneda(totales.gastado, totales.moneda)}`,
        ""
      );
      const marcas = gastoPorMarca(modelo);
      lineas.push(`Por marca (${marcas.length}), en ${totales.moneda}:`);
      marcas.forEach((grupo) => {
        lineas.push(
          `- ${agenteLimpio(grupo.marca, 60)}: presupuesto ${gastoAgenteMoneda(grupo.presupuesto, "")}` +
            ` · gastado ${gastoAgenteMoneda(grupo.gastado, "")}` +
            ` · proyección a fin de mes ${gastoAgenteMoneda(grupo.proyeccion, "")}` +
            (grupo.presupuesto
              ? ` · desvío ${gastoAgenteMoneda(grupo.proyeccion - grupo.presupuesto, "")}`
              : " · sin presupuesto asignado") +
            (grupo.porDia ? ` · le quedan ${gastoAgenteMoneda(grupo.porDia, "")} por día` : "") +
            ` · ${agenteLimpio(grupo.estado?.texto || "", 40)}`
        );
      });
      lineas.push("");
    }

    const filas = Array.isArray(modelo.filas) ? modelo.filas : [];
    lineas.push(
      `Cuentas (${filas.length}${filas.length > GASTO_AGENTE_MAX_CUENTAS ? `, se listan las ${GASTO_AGENTE_MAX_CUENTAS} de mayor gasto` : ""}):`
    );
    filas.slice(0, GASTO_AGENTE_MAX_CUENTAS).forEach((fila) => {
      const cuenta = fila.cuenta || {};
      const moneda = cuenta.moneda || "";
      lineas.push(
        `- [${cuenta.id}] ${agenteLimpio(cuenta.nombre || cuenta.id, 60)}` +
          ` · marca ${agenteLimpio(fila.marca || "sin marca", 50)}` +
          ` · ${gastoPlataforma(cuenta) === "meta" ? "Meta Ads" : "Google Ads"}` +
          ` · presupuesto ${fila.presupuesto ? gastoAgenteMoneda(fila.presupuesto, moneda) : "sin asignar"}` +
          ` · gastado ${gastoAgenteMoneda(cuenta.coste, moneda)}` +
          ` · ritmo ${gastoAgenteMoneda(fila.ritmo, moneda)}/día` +
          ` · proyección ${gastoAgenteMoneda(fila.proyeccion, moneda)}` +
          (fila.presupuesto ? ` · desvío ${gastoAgenteMoneda(fila.desvio, moneda)}` : "") +
          (fila.cambio ? "" : " · sin tipo de cambio: no entra en los totales")
      );
    });

    const ausentes = Array.isArray(modelo.ausentes) ? modelo.ausentes : [];
    if (ausentes.length) {
      lineas.push(
        "",
        `Cuentas sin gasto este mes (${ausentes.length}): ` +
          ausentes
            .slice(0, 12)
            .map((fila) => `[${fila.cuenta?.id}] ${agenteLimpio(fila.marca || fila.cuenta?.nombre || "", 40)}`)
            .join(", ")
      );
    }

    return lineas.join("\n");
  }

  function gastoAgenteEtiqueta(uso) {
    const entrada = uso?.input || {};
    if (uso.name === "ver_marca") return `Mostrar «${agenteLimpio(entrada.marca, 60)}» en la tabla`;
    if (uso.name === "cambiar_presupuesto") {
      const cuenta = gastoAgenteCuenta(String(entrada.cuenta_id || "").trim());
      const nombre = cuenta ? agenteLimpio(cuenta.cuenta.nombre || cuenta.cuenta.id, 50) : "una cuenta";
      const monto = Number(entrada.monto || 0);
      return monto
        ? `Poner el presupuesto de ${nombre} en ${gastoAgenteMoneda(monto, cuenta?.cuenta.moneda || "")}`
        : `Borrar el presupuesto de ${nombre}`;
    }
    if (uso.name === "crear_pendiente") {
      return `Crear el pendiente «${agenteLimpio(entrada.titulo)}»` +
        (entrada.responsable ? ` para ${agenteLimpio(entrada.responsable, 60)}` : "");
    }
    if (uso.name === "entregar_tarea") {
      return `Abrir ${agenteDominio(entrada.url) || "la plataforma"} con el encargo`;
    }
    return `Acción desconocida (${agenteLimpio(uso.name, 40)})`;
  }

  function gastoAgenteCuenta(id) {
    if (!id) return null;
    const modelo = gastoModelo();
    return (modelo?.filas || []).find((fila) => String(fila.cuenta?.id) === id) || null;
  }

  async function gastoAgenteEjecutar(nombre, entrada = {}) {
    const texto = (clave) => String(entrada?.[clave] ?? "").trim();

    if (nombre === "ver_marca") {
      const marca = texto("marca");
      if (!marca) return { ok: false, motivo: "Falta la marca." };
      focusGastoMarca(marca);
      return { ok: true, nota: `«${agenteLimpio(marca, 60)}» quedó marcada en la tabla.` };
    }

    if (nombre === "cambiar_presupuesto") {
      const id = texto("cuenta_id");
      const fila = gastoAgenteCuenta(id);
      if (!fila) return { ok: false, motivo: "Esa cuenta no está en el informe del mes abierto." };
      const monto = Number(entrada.monto);
      if (!Number.isFinite(monto) || monto < 0) {
        return { ok: false, motivo: "El monto tiene que ser un número de cero para arriba." };
      }
      const moneda = fila.cuenta.moneda || "";
      const antes = fila.presupuesto;
      gastoGuardarPresupuesto(id, monto);
      return {
        ok: true,
        nota: monto
          ? `Presupuesto de ${agenteLimpio(fila.cuenta.nombre || id, 50)}: ${gastoAgenteMoneda(antes, moneda)} → ${gastoAgenteMoneda(monto, moneda)}.`
          : `Presupuesto de ${agenteLimpio(fila.cuenta.nombre || id, 50)} borrado.`
      };
    }

    // Lo que no se arregla con un número se abre como pendiente, en el otro módulo. Es el
    // único puente entre los dos agentes, y va en una sola dirección.
    if (nombre === "crear_pendiente") {
      const titulo = agenteLimpio(texto("titulo"), 240);
      if (!titulo) return { ok: false, motivo: "Falta el nombre del pendiente." };
      const fin = taskDateInputValue(texto("fin"));
      const prioridad = AGENTE_PRIORIDADES.includes(texto("prioridad")) ? texto("prioridad") : "Media";
      const responsable = agenteResponsable(texto("responsable"));
      const creado = createPendingTask({
        title: titulo,
        owner: responsable,
        startDate: localDayKey(),
        dueDate: fin,
        priority: prioridad
      });
      return {
        ok: true,
        tarea_id: creado?.id,
        nota: `Pendiente creado en Pendientes: «${titulo}» · ${responsable}${fin ? ` · fin ${fin}` : ""}.`
      };
    }

    if (nombre === "entregar_tarea") return await agenteEntregarTarea(entrada);

    return { ok: false, motivo: "Esa herramienta no existe." };
  }

  // Pantalla propia desde que dejó de ser una pestaña de Clientes: misma barra que los demás
  // módulos, con el resumen del informe a la izquierda y el selector de mes y la subida a la
  // derecha. El contenido es el mismo gastoSectionHtml() de siempre.
  function gastoModule() {
    const modelo = gastoModelo();
    const informe = modelo.informe;
    const cuentas = informe?.cuentas?.length || 0;
    // La marca no viene en la cuenta del informe: la pone el emparejado de gastoPorMarca(), que
    // es el mismo que cuenta el panel de pacing. Se reusa para que los dos digan lo mismo.
    const marcas = informe ? gastoPorMarca(modelo).length : 0;
    const resumen = informe
      ? [
          `${cuentas} ${cuentas === 1 ? "cuenta" : "cuentas"}`,
          marcas ? `${marcas} ${marcas === 1 ? "marca" : "marcas"}` : "",
          // Las cuentas en alerta ya no tienen tarjeta propia: el resumen las sigue diciendo,
          // y el detalle de cada una está en «Qué revisar».
          modelo.totales?.enAlerta ? `${modelo.totales.enAlerta} en alerta` : "",
          gastoMesEtiqueta(modelo.mes),
          // Sin barra de subida, esto es lo único que dice hasta qué día llegan las cifras que
          // se están mirando. Sin eso, un informe viejo pasaría por el gasto de hoy.
          informe.hasta ? `informe al ${fmtDate(informe.hasta)}` : ""
        ]
          .filter(Boolean)
          .join(" · ")
      : modelo.filas.length
        ? `${gastoMesEtiqueta(modelo.mes)} · sin informe · solo presupuestos`
        : "Sin informe cargado todavía";

    shell(`
      <section class="module clients-module">
        <div class="panel clients-bar">
          <div class="clients-bar-head">
            <h1 class="clients-title">Alertas de Gasto</h1>
            <p class="clients-sub">${escapeHtml(resumen)}</p>
          </div>
          ${gastoMesSelectHtml(modelo)}
        </div>
        ${gastoSectionHtml()}
      </section>
    `);

    wireGastoModule(gastoModule);
  }

  // `redraw` es cómo se vuelve a dibujar la pantalla que contiene las alertas.
  function wireGastoModule(redraw) {
    const diarioRoot = document.querySelector("[data-gasto-diario]");
    if (diarioRoot) {
      const modelo = gastoModelo();
      window.LRGastoDiario?.mount(diarioRoot, {
        mes: modelo.mes,
        hasta: modelo.informe?.hasta,
        marcas: gastoPorMarca(modelo)
      });
    }
    document.querySelectorAll("[data-gasto-presupuesto]").forEach((input) => {
      input.addEventListener("change", () => gastoGuardarPresupuesto(input.dataset.gastoPresupuesto, input.value));
    });
    document.querySelectorAll("[data-gasto-marca]").forEach((select) => {
      select.addEventListener("change", () => {
        if (select.value !== GASTO_MARCA_NUEVA) {
          gastoGuardarMarca(select.dataset.gastoMarca, select.value);
          return;
        }
        // «Otra marca…» no es una marca: es el paso para escribir una. Si se cancela o se deja
        // en blanco, el desplegable vuelve a lo que tenía en vez de quedarse en esa opción.
        const anterior = select.dataset.gastoMarcaActual || "";
        const escrito = window.prompt("Nombre de la marca", anterior);
        const marca = String(escrito ?? "").trim().slice(0, 60);
        if (!marca || marca === GASTO_MARCA_NUEVA) {
          select.value = anterior;
          return;
        }
        gastoGuardarMarca(select.dataset.gastoMarca, marca);
      });
    });
    document.querySelector("[data-gasto-mes]")?.addEventListener("change", (event) => {
      panelGasto.mes = event.target.value;
      // Un mes recién elegido no arrastra el «Guardado» del anterior, que ya no viene a cuento.
      panelGasto.mensaje = "";
      redraw();
    });
    // El bloque de cuentas se recuerda abierto o cerrado mientras dure la pantalla: quien está
    // escribiendo los presupuestos del mes no quiere volver a abrirlo en cada guardado.
    document.querySelector("[data-gasto-cuentas]")?.addEventListener("toggle", (event) => {
      panelGasto.cuentasAbierto = event.target.open;
    });
    // Lo mismo con el pacing por canal: quien lo abre para mirar las curvas no quiere volver a
    // abrirlo cada vez que guarda un presupuesto o cambia de mes.
    document.querySelector("[data-gasto-canal]")?.addEventListener("toggle", (event) => {
      panelGasto.canalAbierto = event.target.open;
    });
    // El gráfico de cada marca se dibuja la primera vez que se abre y no antes: con catorce
    // marcas, dibujar de entrada todas las curvas de todas sería llenar la pantalla de SVG que
    // nadie pidió. Abrir y cerrar no redibuja la tabla, así que no se pierde el sitio donde se
    // estaba mirando.
    document.querySelectorAll("[data-gasto-marca-ver]").forEach((boton) => {
      boton.addEventListener("click", () => {
        const marca = boton.dataset.gastoMarcaVer || "";
        const fila = document.querySelector(`[data-gasto-marca-detalle="${CSS.escape(marca)}"]`);
        if (!fila) return;
        const abrir = !gastoMarcasAbiertas.has(marca);
        const celda = fila.firstElementChild;
        if (abrir) {
          gastoMarcasAbiertas.add(marca);
          if (celda && !celda.innerHTML.trim()) {
            const datos = gastoPorMarca(gastoModelo()).find((item) => item.marca === marca);
            celda.innerHTML = datos ? gastoMarcaDetalleHtml(datos) : "";
          }
        } else {
          gastoMarcasAbiertas.delete(marca);
        }
        fila.hidden = !abrir;
        boton.setAttribute("aria-expanded", String(abrir));
        boton.textContent = abrir ? "▴" : "▾";
      });
    });
    // Volver a la pestaña después de un rato es justo cuando la copia de este navegador puede
    // estar vieja: se relee antes de que nadie escriba sobre cifras muertas. Se registra una sola
    // vez, y `ensureGastoCargado` decide si de verdad toca releer.
    if (!panelGasto.visibilidadLista) {
      panelGasto.visibilidadLista = true;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible") return;
        if (state.active !== "gasto") return;
        ensureGastoCargado();
      });
    }
  }

  const api = {configurar, gastoModule, gastoRitmoPrevio, gastoNotifPacingItems, gastoNotifDiarioItems, gastoNotificationItems, gastoNotificationSummary, gastoNotificationItemHtml, gastoNormalizar, gastoEditando, gastoPatch, gastoFormatos, gastoMonto, gastoMesEtiqueta, gastoMesEnCurso, gastoInformeVejez, gastoDiasDelMes, gastoDiasCubiertos, gastoTipoCambio, gastoMarcasDisponibles, gastoClave, gastoMarcaSugerida, gastoMarcaDe, gastoPresupuesto, gastoEstadoDe, gastoFila, gastoPlataforma, gastoMesVecino, gastoMesesDisponibles, gastoModeloVigente, gastoModelo, gastoCatalogoCuentas, gastoAusentes, gastoSoloPresupuesto, gastoResumen, gastoPorMarca, gastoBadge, gastoMesSelectHtml, gastoSectionHtml, gastoSinInformeHtml, gastoVacioHtml, gastoMarcasHtml, gastoTotalDelMes, gastoMarcasAbiertas, gastoMarcaCanales, gastoMarcaDetalleHtml, gastoMarcaFilaHtml, gastoPacingCanal, gastoPacingCanales, gastoCanalHtml, gastoCanalCardHtml, gastoCanalChartHtml, gastoCuentasHtml, gastoTablasHtml, gastoAusentesHtml, gastoPlataformaVaciaHtml, gastoTablaHtml, gastoMarcaSelectHtml, gastoFilaPresupuestoHtml, gastoFilaHtml, gastoGuardarPresupuesto, gastoGuardarMarca, gastoAgenteMoneda, gastoAgenteInforme, gastoAgenteEtiqueta, gastoAgenteCuenta, gastoAgenteEjecutar};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRGasto = api;
})(typeof window === 'undefined' ? globalThis : window);
