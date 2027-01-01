(function (root) {
  'use strict';

  // La pantalla de clientes: el árbol de marcas y proyectos, los enlaces a Drive y al tablero, las
  // marcas archivadas y las direcciones "en vivo". 20 declaraciones y 457 líneas que el index.html ya
  // no tiene que cargar.
  //
  // Ojo con la hermana: ingreso.js, en esta misma carpeta, exporta LRClientesIngreso y hace otra cosa
  // —la ficha de alta de un cliente—. Esta es LRClientesPantalla, la que dibuja la lista.
  //
  // Esto no se podía hacer hasta la tanda anterior. Nueve «let clientes*» sueltos bloqueaban la
  // salida: el index los recupera por desestructuración, y una desestructuración es una foto, así que
  // la copia se habría quedado congelada. Agrupados en panelClientes —un objeto, una referencia
  // estable—, el problema desaparece. Ver MODULARIDAD.md.
  //
  // Solo una declaración se quedó en el index: clientesModule, el marco de la pantalla, como
  // gastoModule, agendaModule y financialModule antes que él. Cero congelables.
  //
  // clientesAbiertas viaja aquí y el index la recupera. Es un Set, y eso importa: la foto copia la
  // REFERENCIA, no el contenido, así que añadir o quitar de este lado se ve del otro. Si alguien lo
  // cambiara por «clientesAbiertas = new Set()» —reasignarlo entero— se rompería en silencio, y por eso
  // tests/estado-clientes.cjs lo cuenta en los dos archivos a la vez.

  // DEPENDENCIAS IMPLÍCITAS — 13 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 6 módulos. Eran 2; la tanda 47 trajo la
  // pantalla y el archivado, y con ellos cuatro vecinos nuevos. Ese es el precio real de mover una
  // pantalla, y no se ve hasta que se mide: lo canta tests/dependencias/.
  //   LRFormato                escapeHtml (20 veces), normalizeText (7 veces), fmtDateTime, fmtDate
  //   LRGasto                  gastoModeloVigente, gastoPlataforma
  //   LRSupabase        ensureSharedPendingClient
  //   LRAutomation      automationToolbar, automationSectionHtml
  //   LRPendientesAgente agentePeticion
  //   LRAnuncios        adsSyncErrorMessage
  //   LRAgentesPantalla panelAgentes
  //
  // El último es el cable más incómodo de todos, y conviene saberlo antes de copiar el archivo:
  // panelAgentes no es una función sino el ESTADO de otro módulo. La pantalla de clientes pinta
  // cuántos agentes tiene cada marca leyéndolo. Quien se lleve este archivo sin aquel módulo no verá
  // un error: verá esa columna vacía, que es peor, porque parece un dato y es un hueco.
  //
  // Y usa el objeto global entero de otro módulo, no un nombre suelto suyo:
  //   LRClientesIngreso

  let CLIENTES_OWNER = "";
  let panelClientes = {};
  let CLIENTES_DOMINIO = "";
  // El almacén de la Suite, del núcleo: viaja con el módulo, así que ya no hace falta que el
  // index lo cablee. Con red a propósito —y no el «pedir» pelado de anuncios.js, que revienta
  // al cargar si el archivo no llegó—: perder la pantalla entera por no poder guardar sería
  // peor que no guardar. Los respaldos son los mismos valores inertes que había aquí antes.
  const almacen = root.LRAlmacen || (typeof require === 'function'
    ? require('../../core/almacen.js') : null) || {};
  const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
  let CLIENTES_ABIERTAS_KEY = "";
  let CLIENTES_MAP_STALE_HOURS = 0;
  let ensureGastoCargado = () => {};
  let panelGasto = {};

  // Lo que la pantalla y el archivado necesitan del marco. Son del índice y siguen siéndolo: lo que
  // cambió en la tanda 47 es la dirección. state llega por referencia, que es como ya lo reciben los
  // demás módulos de la casa; se lee, nunca se escribe desde aquí.
  // La ficha abierta en la pantalla de clientes. Vivía en el índice y la tanda 47 la trajo aquí, y no
  // por orden: este archivo la ESCRIBE (dos veces, al cerrar la ficha y al abrir otra). Una variable
  // primitiva que se escribe no se puede recibir por configurar(): llegaría una copia, el módulo
  // escribiría la suya y el índice se quedaría con la de antes, sin un solo error. Mientras estuvo
  // allí funcionaba solo porque un «let» de nivel superior del índice vive en el ámbito global léxico
  // que este IIFE alcanza —es decir, por el camino más frágil que tiene la casa—. Aquí dentro es una
  // variable normal del módulo y deja de ser un cable invisible.
  let clienteIngresoSeleccionado = '';
  let state = {};
  let render = () => {};
  let shell = () => {};
  let salirSuave = () => Promise.resolve();
  let wireAutomationModule = () => {};
  let ofrecerDeshacer = () => {};
  let getSuiteAccessSession = () => null;
  let PRIVATE_DATA_TABLE = "";

  function configurar(deps) {
    if (deps.CLIENTES_OWNER !== undefined) CLIENTES_OWNER = deps.CLIENTES_OWNER;
    if (deps.panelClientes !== undefined) panelClientes = deps.panelClientes;
    if (deps.CLIENTES_DOMINIO !== undefined) CLIENTES_DOMINIO = deps.CLIENTES_DOMINIO;
    if (deps.CLIENTES_ABIERTAS_KEY !== undefined) CLIENTES_ABIERTAS_KEY = deps.CLIENTES_ABIERTAS_KEY;
    if (deps.CLIENTES_MAP_STALE_HOURS !== undefined) CLIENTES_MAP_STALE_HOURS = deps.CLIENTES_MAP_STALE_HOURS;
    if (deps.ensureGastoCargado !== undefined) ensureGastoCargado = deps.ensureGastoCargado;
    if (deps.panelGasto !== undefined) panelGasto = deps.panelGasto;
    if (deps.state !== undefined) state = deps.state;
    if (deps.render !== undefined) render = deps.render;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.salirSuave !== undefined) salirSuave = deps.salirSuave;
    if (deps.wireAutomationModule !== undefined) wireAutomationModule = deps.wireAutomationModule;
    if (deps.ofrecerDeshacer !== undefined) ofrecerDeshacer = deps.ofrecerDeshacer;
    if (deps.getSuiteAccessSession !== undefined) getSuiteAccessSession = deps.getSuiteAccessSession;
    if (deps.PRIVATE_DATA_TABLE !== undefined) PRIVATE_DATA_TABLE = deps.PRIVATE_DATA_TABLE;
  }

  // La ficha de ingreso vive en ./src/modules/clientes/ingreso.js, un archivo aparte. Si ese
  // archivo no llega —un 404 al renombrarlo, una caché a medias, un bloqueador— el resto de
  // Clientes (catálogo, conexiones, carpetas, archivado, automatización) no tiene por que
  // caerse con el: sin fichas se sigue trabajando, sin Clientes no.
  function clientesIngresoApi() {
    return typeof LRClientesIngreso === "object" && LRClientesIngreso ? LRClientesIngreso : null;
  }

  // [repo, nombre, cliente, categoria, descripcion, publicado en GitHub Pages]
  // Una marca sin dashboard va sin `repo` y trae su `clave`: su tarjeta muestra solo Drive,
  // porque Repo, Pages y En vivo salen del repositorio.
  // Cada marca tiene cuatro accesos. La carpeta de Drive no se guarda aqui: este
  // repositorio es publico y el id de una carpeta deja ver que marcas atiende la
  // agencia y como esta armado su Drive. Vive en Supabase (lr_suite_private_data,
  // clave "clientes-drive") y se lee despues del login; ver clientesDriveUrl().
  // `envivo` es el subdominio <marca>.limaretail.com: en `true` se arma solo, en
  // `false` queda en gris hasta que el subdominio este publicado, y si lleva una
  // URL se usa esa en lugar del subdominio.
  const clientesProyectos = [
    {
      repo: "objetivos-Amador",
      nombre: "Amador · Gasto publicitario 2026",
      cliente: "Amador",
      categoria: "Objetivos",
      descripcion: "Seguimiento de objetivos y gasto publicitario del año, protegido con clave.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivos-Aquarius",
      nombre: "Aquarius · Dashboard 2026",
      cliente: "Aquarius",
      categoria: "Objetivos",
      descripcion: "Panel de objetivos e inversión publicitaria.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivos-ventas-casiopia",
      nombre: "Casiopia · Dashboard de ventas 2026",
      cliente: "Casiopia",
      categoria: "Ventas",
      descripcion: "Avance de ventas contra objetivo mensual.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivos-Excambiare",
      nombre: "Excambiare · Gasto publicitario 2026",
      cliente: "Excambiare",
      categoria: "Objetivos",
      descripcion: "Gasto publicitario en Meta Ads de Sol y Tierra, Mex Cream y Gold Fusion, protegido con clave.",
      publicado: true,
      // El subdominio es inversiones, no el que saldria del nombre del cliente.
      envivo: "https://inversiones.limaretail.com/"
    },
    {
      repo: "Hers",
      nombre: "Hers · Gasto publicitario 2026",
      cliente: "Hers",
      categoria: "Objetivos",
      descripcion: "Gasto publicitario y leads en Google Ads, protegido con clave.",
      publicado: true,
      envivo: true
    },
    {
      // Sin repo: la marca todavia no tiene dashboard, asi que la tarjeta muestra solo Drive.
      // Al no haber repo, `clave` es su id y con ella se busca la carpeta en Supabase.
      clave: "llanos-import",
      nombre: "Llanos Import · Carpeta de Drive",
      cliente: "Llanos Import",
      categoria: "Archivos",
      descripcion: "Carpeta de la marca en Drive. Todavia no tiene dashboard.",
      publicado: false,
      envivo: false
    },
    {
      repo: "objetivos-Mrpaleta",
      nombre: "Mr. Paleta · Gasto publicitario 2026",
      cliente: "Mr. Paleta",
      categoria: "Objetivos",
      descripcion: "Gasto publicitario y conversaciones en Meta Ads, protegido con clave.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivos-Mrsushi",
      nombre: "Mr. Sushi · Gasto publicitario 2026",
      cliente: "Mr. Sushi",
      categoria: "Objetivos",
      descripcion: "Gasto publicitario y conversaciones en Meta Ads, protegido con clave.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivos-Rekluta",
      nombre: "Rekluta · Gasto publicitario 2026",
      cliente: "Rekluta",
      categoria: "Objetivos",
      descripcion: "Seguimiento de objetivos y gasto publicitario del año.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivo-ventas-RB",
      nombre: "Royal Baby · Dashboard de ventas 2026",
      cliente: "Royal Baby",
      categoria: "Ventas",
      descripcion: "Avance de ventas contra objetivo mensual.",
      publicado: true,
      envivo: true
    },
    {
      repo: "SUMI",
      nombre: "SUMI · Tablero",
      cliente: "SUMI",
      categoria: "Objetivos",
      descripcion: "Tablero del cliente, protegido con clave.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivos-TP",
      nombre: "Terminal Pesquero · Gasto publicitario 2026",
      cliente: "Terminal Pesquero",
      categoria: "Objetivos",
      descripcion: "Seguimiento de objetivos y gasto publicitario del año.",
      publicado: true,
      envivo: true
    },
    {
      repo: "objetivos-TLM",
      nombre: "The Little Market · Gasto publicitario 2026",
      cliente: "The Little Market",
      categoria: "Objetivos",
      descripcion: "Gasto publicitario en Meta Ads, compras online y ROAS del año.",
      publicado: true,
      envivo: "https://tlm.limaretail.com/"
    },
    {
      repo: "objetivos-Tierra-Films",
      nombre: "Tierra Films · Dashboard 2026",
      cliente: "Tierra Films",
      categoria: "Objetivos",
      descripcion: "Panel de objetivos e inversión publicitaria.",
      publicado: true,
      envivo: true
    }
  ];

  function clientesRepoUrl(repo) {
    return `https://github.com/${CLIENTES_OWNER}/${repo}`;
  }

  function clientesDashboardUrl(repo) {
    return `https://${CLIENTES_OWNER}.github.io/${repo}/`;
  }

  function clientesClave(project) {
    // Id de la marca. Con repo es el nombre del repo; las marcas sin dashboard traen el suyo.
    return project.repo || project.clave || "";
  }

  function clientesDriveUrl(project) {
    // La carpeta llega de Supabase (loadClientesPrivados) y se busca por la clave de la marca.
    const url = panelClientes.driveLinks[clientesClave(project)];
    return typeof url === "string" ? url : "";
  }

  function clientesEnVivoUrl(project) {
    // Una URL propia manda sobre el subdominio derivado de la marca.
    if (typeof project.envivo === "string" && project.envivo) return project.envivo;
    if (!project.envivo) return "";
    return `https://${normalizeText(project.cliente).replace(/[^a-z0-9]/g, "")}.${CLIENTES_DOMINIO}/`;
  }

  const clientesAbiertas = new Set(
    (() => {
      const guardadas = readStoredJson(CLIENTES_ABIERTAS_KEY, []);
      return Array.isArray(guardadas) ? guardadas : [];
    })()
  );

  // La hoja nombra las carpetas anidadas con su camino entero ("Mex Cream / 06 Artes"), así que
  // para mirar el nombre hay que quedarse con el último tramo.
  const clientesCarpetaHoja = (nombre) => String(nombre || "").split("/").pop().trim();

  // La carpeta de piezas se reconoce por el nombre, no por el número: el estándar dice «06 Artes»
  // y Amador la tiene como «05 Artes», pero es la misma carpeta y su falta de piezas se tiene que
  // ver igual. El número mal puesto se avisa aparte, sin pintar la rama de rojo por eso.
  const clientesEsArtes = (nombre) => /^\d{2}\s+artes\b/.test(normalizeText(clientesCarpetaHoja(nombre)));

  // Una carpeta de la marca. Las que alimentan el dashboard dicen hasta dónde llegó la última
  // sincronización; las demás, si su nombre sigue el estándar. Una carpeta fuera del estándar es
  // lo que hay que arreglar: la automatización busca las carpetas por su nombre.
  function clientesMapCarpetaNodo(carpeta, datos) {
    const nombre = String(carpeta?.nombre || "").trim();
    const url = carpeta?.id ? `https://drive.google.com/drive/folders/${carpeta.id}` : "";
    if (!carpeta?.estandar) {
      return { estado: "rojo", titulo: nombre, detalle: "Nombre fuera del estándar", url };
    }
    const { mes, anuncios, sinPieza } = datos;
    if (/^0[12] /.test(nombre) && mes) {
      return { estado: "verde", titulo: nombre, detalle: `${mes.etiqueta} · ${anuncios.length} anuncios`, url };
    }
    if (clientesEsArtes(nombre) && mes) {
      const aviso = /^06 /.test(clientesCarpetaHoja(nombre)) ? "" : " · debería llamarse «06 Artes»";
      return sinPieza
        ? { estado: "rojo", titulo: nombre, detalle: `${sinPieza} de ${anuncios.length} anuncios sin pieza${aviso}`, url }
        : { estado: "verde", titulo: nombre, detalle: `Los ${anuncios.length} anuncios tienen pieza${aviso}`, url };
    }
    return { estado: "verde", titulo: nombre, detalle: "Al estándar", url };
  }

  // La hoja nombra las carpetas con su camino ("02 Google Ads / Keywords"), así que la rama se
  // arma partiendo por "/": cada tramo cuelga del anterior. Un tramo intermedio sin fila propia
  // existe igual, como rama sin estado.
  function clientesArbol(carpetas, datos) {
    const raiz = [];
    const porCamino = new Map();
    (carpetas || []).forEach((carpeta) => {
      const tramos = String(carpeta?.nombre || "").split("/").map((tramo) => tramo.trim()).filter(Boolean);
      let hermanos = raiz;
      let camino = "";
      tramos.forEach((tramo, indice) => {
        camino = camino ? `${camino} / ${tramo}` : tramo;
        let nodo = porCamino.get(camino);
        if (!nodo) {
          nodo = { nombre: tramo, hijos: [] };
          porCamino.set(camino, nodo);
          hermanos.push(nodo);
        }
        if (indice === tramos.length - 1) {
          const vista = clientesMapCarpetaNodo(carpeta, datos);
          nodo.estado = vista.estado;
          nodo.detalle = vista.detalle;
          nodo.url = vista.url;
        }
        hermanos = nodo.hijos;
      });
    });
    return raiz;
  }

  function clientesArbolRojos(nodos) {
    return nodos.reduce(
      (total, nodo) => total + (nodo.estado === "rojo" ? 1 : 0) + clientesArbolRojos(nodo.hijos),
      0
    );
  }

  function clientesArbolHtml(nodos) {
    if (!nodos.length) return "";
    return `<ul class="ctree">${nodos
      .map(
        (nodo) => `
          <li>
            <span class="ctree-dot ${nodo.estado || "gris"}"></span>
            ${nodo.url
              ? `<a class="ctree-name" href="${escapeHtml(nodo.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(nodo.nombre)}</a>`
              : `<span class="ctree-name">${escapeHtml(nodo.nombre)}</span>`}
            ${nodo.detalle ? `<span class="ctree-detail">${escapeHtml(nodo.detalle)}</span>` : ""}
            ${clientesArbolHtml(nodo.hijos)}
          </li>
        `
      )
      .join("")}</ul>`;
  }

  // Una sola vista: los accesos de cada marca y, colgando de ellos, la rama de sus carpetas.
  // Antes eran dos pantallas (tarjetas y mapa) que contaban lo mismo de la misma marca.
  function clientesArbolPanelHtml(groups) {
    const porMarca = new Map();
    // Lo unico que Clientes necesita de Anuncios: la fila sincronizada, para decir de cada
    // marca cuando se leyo por ultima vez. Antes miraba la variable; ahora se la pide.
    const anuncios = window.LRAnuncios.payload();
    (anuncios?.marcas || []).forEach((marca) => porMarca.set(normalizeText(marca.marca), marca));
    const inventario = panelClientes.carpetas?.marcas || {};
    const syncedAt = anuncios?.updatedAt ? new Date(anuncios.updatedAt).getTime() : 0;
    const vieja = Boolean(syncedAt) && Date.now() - syncedAt > CLIENTES_MAP_STALE_HOURS * 3600000;
    // La hora del último barrido de anuncios, a la vista en la rama: saber que está atrasado no
    // sirve de mucho sin saber desde cuándo.
    const sincronizado = syncedAt ? fmtDateTime(anuncios.updatedAt) : "";
    const leido = panelClientes.carpetas?.updatedAt ? `Carpetas leídas ${escapeHtml(fmtDateTime(panelClientes.carpetas.updatedAt))}` : "";

    const avisos = [
      panelClientes.archivadasError ? `<div class="financial-notice error" role="alert">${escapeHtml(panelClientes.archivadasError)}</div>` : "",
      panelClientes.carpetasError ? `<div class="financial-notice error" role="alert">${escapeHtml(panelClientes.carpetasError)}</div>` : "",
      Array.isArray(panelClientes.carpetas?.errors) && panelClientes.carpetas.errors.length
        ? `<div class="financial-notice">${panelClientes.carpetas.errors.map((item) => escapeHtml(String(item))).join(" · ")}</div>`
        : "",
      panelClientes.carpetasCargado && !panelClientes.carpetas
        ? `<div class="financial-notice">Falta instalar la lectura de carpetas: ejecuta <code>src/modules/clientes/BBDD/carpetas-clientes.sql</code> en Supabase y pulsa «Actualizar».</div>`
        : ""
    ].join("");

    // Flujo de Nexus por marca: 1 APIs (Google Ads y Meta Ads) → 2 Repos (dashboards) → 3 Estado →
    // 4 Copias en Drive. Todo sale de lo que el panel ya tiene cargado: las cuentas por marca de
    // Alertas de Gasto, la sincronización de Anuncios, el catálogo de repos y las carpetas.
    ensureGastoCargado();
    const gasto = panelGasto.cargado ? gastoModeloVigente() : null;
    const informeHasta = gasto?.informe?.hasta || "";
    const informeViejo = informeHasta && (Date.now() - new Date(`${informeHasta}T23:59:59`).getTime()) / 3600000 > 72;

    const bloques = groups.map(([cliente, projects]) => {
      const archivada = panelClientes.archivadas.includes(cliente);
      const project = projects[0];
      const carpetas = inventario[clientesClave(project)];
      const marca = porMarca.get(normalizeText(cliente));
      // El primer mes es el más nuevo: la sincronización los ordena así.
      const mes = marca?.meses?.[0] || null;
      const anuncios = Array.isArray(mes?.anuncios) ? mes.anuncios : [];
      const sinPieza = anuncios.filter((ad) => !ad.creativo).length;

      // 1 · APIs
      const cuentasDe = (plataforma) =>
        (gasto?.filas || []).filter((fila) => normalizeText(fila.marca || "") === normalizeText(cliente) && gastoPlataforma(fila.cuenta) === plataforma);
      const googleCuentas = cuentasDe("google");
      const metaCuentas = cuentasDe("meta");
      const apiNodo = (nombre, cuentas, extra, atrasado) => {
        if (!panelGasto.cargado) return { nombre, estado: "gris", hijos: [], detalle: "Leyendo…" };
        if (!cuentas.length && !extra) return { nombre, estado: "gris", hijos: [], detalle: "Sin cuenta asignada a la marca" };
        const detalle = [
          cuentas.length ? `${cuentas.length} ${cuentas.length === 1 ? "cuenta" : "cuentas"}` : "",
          cuentas.length && informeHasta ? `datos al ${fmtDate(informeHasta)}` : "",
          extra || ""
        ].filter(Boolean).join(" · ");
        return { nombre, estado: (informeViejo && cuentas.length) || atrasado ? "ambar" : "verde", hijos: [], detalle };
      };
      const apis = [
        apiNodo("API Google Ads", googleCuentas, ""),
        apiNodo(
          "API Meta Ads",
          metaCuentas,
          mes
            ? `Anuncios ${mes.etiqueta}${sincronizado ? ` · sincronizado ${sincronizado}` : ""}${vieja ? " · atrasado" : ""}`
            : "",
          vieja && Boolean(mes)
        )
      ];

      // 2 · Repos: el dashboard de cada proyecto de la marca.
      const repos = projects.map((item) => ({
        item,
        nodo: !item.repo
          ? { nombre: clientesShortName(item), estado: "gris", hijos: [], detalle: "Sin repositorio" }
          : item.publicado
            ? { nombre: clientesShortName(item), estado: "verde", hijos: [], detalle: clientesEnVivoUrl(item) ? "Publicado y en vivo" : "Publicado en Pages" }
            : { nombre: clientesShortName(item), estado: "gris", hijos: [], detalle: "Sin publicar en Pages" }
      }));

      // 4 · Copias en Drive: la rama de carpetas de la marca.
      const drive = clientesDriveUrl(project);
      const arbol = Array.isArray(carpetas)
        ? clientesArbol(carpetas, { mes, anuncios, sinPieza })
        : [{ nombre: "Sus carpetas", estado: "gris", hijos: [], detalle: panelClientes.carpetasCargado ? "Supabase todavía no las leyó" : "Leyendo…" }];
      if (Array.isArray(carpetas) && !carpetas.length) {
        arbol.push({ nombre: "Sus carpetas", estado: "rojo", hijos: [], detalle: "La hoja no lista ninguna" });
      }
      if (!drive) arbol.unshift({ nombre: "Carpeta de la marca", estado: "rojo", hijos: [], detalle: "Falta el enlace de Drive" });

      // 3 · Estado: lo peor de los otros tres pasos manda.
      const todos = [...apis, ...repos.map((repo) => repo.nodo), ...arbol];
      const contar = (nodos, estado) => nodos.reduce((total, nodo) => total + (nodo.estado === estado ? 1 : 0) + contar(nodo.hijos || [], estado), 0);
      const rojos = contar(todos, "rojo");
      const ambar = contar(todos, "ambar");
      const sinComprobar = contar(todos, "gris");
      const estado = archivada ? "" : rojos ? "rojo" : ambar ? "ambar" : sinComprobar ? "gris" : "verde";
      const estadoTexto = archivada ? "Archivada" : rojos ? `${rojos} por arreglar` : ambar ? `${ambar} atrasado${ambar === 1 ? "" : "s"}` : sinComprobar ? `${sinComprobar} sin comprobar` : "Sin pendientes";
      const abierta = clientesAbiertas.has(cliente);

      const search = normalizeText(
        projects.map((p) => [p.nombre, p.cliente, clientesClave(p), p.categoria, p.descripcion].join(" ")).join(" ")
      );
      const paso = (numero, titulo, cuerpo) => `
        <div class="nexus-step">
          <p class="nexus-step-title"><span>${numero}</span>${titulo}</p>
          ${cuerpo}
        </div>`;

      return `
        <div class="clients-group" data-client-group>
          <div class="cbrand${archivada ? " archivada" : ""}${abierta ? " abierta" : ""}" data-client-card data-archivada="${archivada ? "1" : "0"}" data-search="${escapeHtml(search)}" data-scope="${cliente === "Lima Retail" ? "interno" : "cliente"}">
            <div class="cbrand-head">
              <button class="cbrand-toggle" type="button" data-client-toggle="${escapeHtml(cliente)}" aria-expanded="${abierta}" aria-label="${abierta ? "Minimizar" : "Desplegar"} ${escapeHtml(cliente)}">
                <span class="cbrand-chevron" aria-hidden="true"></span>
                <span class="ctree-dot ${estado}"></span>
                <span class="cbrand-name">${escapeHtml(cliente)}</span>
              </button>
              <span class="cbrand-state">${estadoTexto}</span>
              ${project.cliente !== 'Lima Retail' ? `<button type="button" class="cbrand-archive" data-client-ficha="${escapeHtml(clientesClave(project))}">Ficha e ingreso</button>` : ''}
              ${archivada
                ? `<button class="cbrand-archive" type="button" data-client-restore="${escapeHtml(cliente)}" title="Vuelve a la lista de clientes">Restaurar</button>`
                : `<button class="cbrand-archive" type="button" data-client-archive="${escapeHtml(cliente)}" title="Sale de la lista y queda guardada en «Archivadas»">Archivar</button>`}
            </div>
            <div class="nexus-flow" ${abierta ? "" : "hidden"}>
              ${paso(1, "APIs", clientesArbolHtml(apis))}
              ${paso(2, "Repos", repos
                .map(
                  ({ item, nodo }) => `
                    ${clientesArbolHtml([nodo])}
                    <div class="client-links nexus-links">
                      ${item.repo ? clientesLinkHtml("Repo", clientesRepoUrl(item.repo), "") : ""}
                      ${item.repo ? clientesLinkHtml("Pages", item.publicado ? clientesDashboardUrl(item.repo) : "", "Sin dashboard publicado en GitHub Pages") : ""}
                      ${clientesLinkHtml("En vivo", clientesEnVivoUrl(item), "El subdominio de la marca todavia no esta publicado")}
                    </div>`
                )
                .join(""))}
              ${paso(3, "Estado", `<p class="nexus-estado ${estado}"><span class="ctree-dot ${estado}"></span>${estadoTexto}</p>`)}
              ${paso(4, "Copias en Drive", `${drive ? `<div class="client-links nexus-links">${clientesLinkHtml("Abrir Drive", drive, "")}</div>` : ""}${clientesArbolHtml(arbol)}`)}
            </div>
          </div>
        </div>
      `;
    });

    return `
      ${avisos}
      <div class="panel">
        <div class="cmap-legend">
          <span class="automation-light verde">Resuelto</span>
          <span class="automation-light rojo">Hay que arreglarlo</span>
          <span class="automation-light ambar">Atrasado</span>
          <span class="automation-light">Todavía no existe</span>
          ${leido ? `<span>${leido}</span>` : ""}
          <button class="ads-filter" type="button" data-clientes-carpetas-sync ${panelClientes.carpetasSync ? "disabled" : ""}>${panelClientes.carpetasSync ? "Leyendo…" : "Actualizar"}</button>
        </div>
        <div class="cbrands">${bloques.join("")}</div>
        <p class="clients-empty" id="clientsEmpty" style="display:none">No hay proyectos que coincidan con la búsqueda.</p>
      </div>
    `;
  }

  // El trabajo interno se parte por categoria: un bloque largo no cabe en una columna y obligaria
  // a hacer scroll. Esta etiqueta es la que encabeza la tarjeta y con la que se archiva la marca.
  function clientesEtiqueta(project) {
    return project.cliente === "Lima Retail" ? `Lima Retail · ${project.categoria}` : project.cliente;
  }

  function clientesArchivada(project) {
    return panelClientes.archivadas.includes(clientesEtiqueta(project));
  }

  function clientesGroups() {
    const groups = new Map();
    clientesProyectos.forEach((project) => {
      const label = clientesEtiqueta(project);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(project);
    });
    // New clients use the same directory; no second public client catalog.
    // Sin ingreso.js no hay fichas que añadir: el directorio se queda con lo publicado.
    (clientesIngresoApi()?.catalog(clientesProyectos, panelClientes.ingresos) || []).filter(c => !c.existing).forEach(c => {
      groups.set(c.nombre, [{clave:c.key, cliente:c.nombre, nombre:c.nombre, categoria:'Objetivos', descripcion:'Ingreso en preparación', publicado:false, envivo:false}]);
    });
    // Los clientes van primero y el trabajo interno cierra la lista.
    return [...groups.entries()].sort((left, right) => {
      const leftInterno = left[0].startsWith("Lima Retail");
      const rightInterno = right[0].startsWith("Lima Retail");
      if (leftInterno !== rightInterno) return leftInterno ? 1 : -1;
      return left[0].localeCompare(right[0]);
    });
  }

  function clientesShortName(project) {
    // El nombre del cliente ya encabeza el grupo, no hace falta repetirlo.
    const prefix = `${project.cliente} · `;
    return project.nombre.startsWith(prefix) ? project.nombre.slice(prefix.length) : project.nombre;
  }

  function clientesLinkHtml(label, url, faltante) {
    if (!url) {
      return `<span class="client-link off" title="${escapeHtml(faltante)}">${escapeHtml(label)}</span>`;
    }
    return `<a class="client-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
  }

  // Archivar no borra nada: la marca sale de la lista y queda en «Archivadas» con sus accesos
  // y su rama de carpetas. Antes lo preguntaba un confirm() cuyo propio texto acababa en «Se
  // puede restaurar cuando quieras», que es justo la señal de que la pregunta no hacía falta.
  // Ahora se archiva y queda el aviso con «Deshacer», que hace lo mismo que el botón de
  // restaurar de la pestaña «Archivadas».
  //
  // Se espera a que Supabase conteste antes de ofrecer el deshacer. La pantalla ya se
  // actualizó sola —guardarClientesArchivadas cambia la lista y repinta antes de guardar—, así
  // que la espera no se ve; y si el guardado falla, esa función devuelve la lista a como estaba
  // y lo dice, de modo que ofrecer «Deshacer» ahí sería ofrecer deshacer algo que no pasó.
  //
  // Con nombre y fuera del manejador del botón para que se pueda probar: lo hace
  // tests/archivar-marca.mjs.
  async function archivarMarcaDeCliente(marca) {
    if (!(await guardarClientesArchivadas([...panelClientes.archivadas, marca]))) return false;
    ofrecerDeshacer({
      texto: `${marca} está en «Archivadas»`,
      // La lista se lee al pulsar «Deshacer», no al archivar: entre medias pudo cambiar, y
      // quitar solo esta marca de la lista de ahora no se lleva por delante lo que haya
      // archivado alguien más mientras el aviso estaba en pantalla.
      alDeshacer: () =>
        guardarClientesArchivadas(panelClientes.archivadas.filter((nombre) => nombre !== marca)),
      // Más margen que los seis de una tarea interna: que falte una marca se nota más tarde,
      // cuando se mira la lista y se la echa en falta.
      segundos: 10
    });
    return true;
  }

  async function guardarClientesArchivadas(siguiente) {
    const anterior = panelClientes.archivadas;
    panelClientes.archivadas = siguiente;
    panelClientes.archivadasError = "";
    if (state.active === "clientes") clientesModule();

    const client = ensureSharedPendingClient();
    let fallo = "no hay sesion de Supabase";
    if (client && getSuiteAccessSession()) {
      const { error } = await client
        .from(PRIVATE_DATA_TABLE)
        .upsert(
          { key: "clientes-archivadas", payload: siguiente, updated_at: new Date().toISOString() },
          { onConflict: "key" }
        );
      fallo = error ? error.message : "";
    }
    if (fallo) {
      console.warn("No se pudo guardar la lista de marcas archivadas:", fallo);
      // Si no se guardo, la pantalla no puede decir que si: vuelve a como estaba.
      panelClientes.archivadas = anterior;
      panelClientes.archivadasError = "No se pudo guardar el cambio en Supabase. La lista quedó como estaba.";
      if (state.active === "clientes") clientesModule();
      return false;
    }
    return true;
  }

  async function syncClientesCarpetas() {
    if (panelClientes.carpetasSync) return;
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession()) return;
    panelClientes.carpetasSync = true;
    panelClientes.carpetasError = "";
    if (state.active === "clientes") clientesModule();
    try {
      const { data, error } = await client.rpc("sync_lr_suite_clientes_carpetas");
      if (error) {
        panelClientes.carpetasError = adsSyncErrorMessage(error).replace(
          "src/modules/anuncios/BBDD/sincronizacion-anuncios.sql",
          "src/modules/clientes/BBDD/carpetas-clientes.sql"
        );
      } else if (data) {
        panelClientes.carpetas = data;
        panelClientes.carpetasCargado = true;
      }
    } catch (error) {
      panelClientes.carpetasError = adsSyncErrorMessage(error);
    }
    panelClientes.carpetasSync = false;
    if (state.active === "clientes") clientesModule();
  }

  function clientesModule() {
    // Background catalog refreshes must not replace an open form.
    if (panelClientes.vista === 'ingreso' && document.getElementById('clientesIngreso')) return;
    const groups = clientesGroups();
    // Las marcas archivadas no cuentan como trabajo vivo: se resumen aparte.
    const activos = groups.flatMap(([,projects]) => projects).filter((project) => !clientesArchivada(project));
    const marcasArchivadas = groups.filter(([cliente]) => panelClientes.archivadas.includes(cliente)).length;
    const total = activos.length;
    const publicados = activos.filter((project) => project.publicado).length;
    const resumen = [
      `${publicados} dashboards activos`,
      total - publicados ? `${total - publicados} sin publicar` : "",
      marcasArchivadas ? `${marcasArchivadas} archivadas` : ""
    ]
      .filter(Boolean)
      .join(" · ");
    const hayInternos = activos.some((project) => project.cliente === "Lima Retail");

    shell(`
      <section class="module clients-module">
        <div class="panel clients-bar stacked">
          <div class="clients-bar-head">
            <h1 class="clients-title">Clientes</h1>
            <p class="clients-sub" id="clientsCount">${total} proyectos · ${resumen}</p>
          </div>
          ${panelClientes.vista === "clientes"
            ? `
              <input class="clients-search" id="clientsSearch" type="search" placeholder="Buscar cliente o repositorio" autocomplete="off" />
              <button class="clients-filter active" type="button" data-client-filter="todos">Todos</button>
              <button class="clients-filter" type="button" data-client-filter="cliente">Clientes</button>
              ${hayInternos ? `<button class="clients-filter" type="button" data-client-filter="interno">Lima Retail</button>` : ""}
              ${marcasArchivadas ? `<button class="clients-filter" type="button" data-client-filter="archivadas">Archivadas · ${marcasArchivadas}</button>` : ""}
            `
            : ""}
          <button class="clients-filter ${panelClientes.vista === "clientes" ? "active" : ""}" type="button" data-client-view="clientes">Conexiones</button>
          <button class="clients-filter ${panelClientes.vista === "automatizacion" ? "active" : ""}" type="button" data-client-view="automatizacion">Automatización</button>
          <button class="clients-filter ${panelClientes.vista === "ingreso" ? "active" : ""}" type="button" data-client-view="ingreso">Ficha e ingreso</button>
          ${panelClientes.vista === "automatizacion" ? automationToolbar() : ""}
        </div>

        ${panelClientes.vista === "automatizacion" ? automationSectionHtml() : panelClientes.vista === "ingreso" ? '<div class="panel" id="clientesIngreso"></div>' : clientesArbolPanelHtml(groups)}
      </section>
    `);

    document.querySelectorAll("[data-client-view]").forEach((button) => {
      button.addEventListener("click", () => {
        if (document.querySelector('#clientesIngreso[data-saving="true"]')) return;
        if (document.querySelector('#clientesIngreso[data-dirty="true"]') && !window.confirm('Hay cambios sin guardar. ¿Descartarlos?')) return;
        panelClientes.vista = button.dataset.clientView;
        clientesModule();
      });
    });

    if (panelClientes.vista === 'ingreso' && !clientesIngresoApi()) {
      // El archivo no llegó: se dice dónde está el problema en vez de dejar el panel en
      // blanco, y el resto del módulo sigue a un clic de distancia.
      const aviso = document.getElementById('clientesIngreso');
      if (aviso) {
        aviso.innerHTML =
          '<p role="alert">No se pudo cargar la ficha de ingreso (falta <code>src/modules/clientes/ingreso.js</code>). ' +
          'Recarga la página; si sigue igual, revisa que el archivo esté publicado. El resto de Clientes funciona.</p>';
      }
      return;
    }
    if (panelClientes.vista === 'ingreso') {
      clientesIngresoApi().mount(document.getElementById('clientesIngreso'), {
        client: getSuiteAccessSession() ? ensureSharedPendingClient() : null,
        projects: clientesProyectos,
        selected: clienteIngresoSeleccionado,
        review: body => agentePeticion(body, 'clientes-supervisor'),
        openAgent: async () => {
          const client = ensureSharedPendingClient();
          const {data,error} = await client.rpc('lr_suite_agente_ficha',{p_clave:'supervisor',p_dias:7});
          if (error) { window.alert('No se pudo abrir Agentes IA. Revisa tu sesión.'); return; }
          state.active = 'agentes'; panelAgentes.ficha = null; panelAgentes.fichaPedida = '';
          panelAgentes.abierto = data?.agente ? 'supervisor' : '';
          panelAgentes.nuevoAgente = !data?.agente;
          panelAgentes.altaSugerida = data?.agente ? {} : {clave:'supervisor',nombre:'Supervisor de ingreso',donde:'Clientes · Ficha e ingreso',funcion:'clientes-supervisor',rol:'Revisa el checklist y propone próximos pasos. No escribe ni envía mensajes.'};
          render();
        },
        onLoad: rows => { panelClientes.ingresos = rows; }
      });
      clienteIngresoSeleccionado = '';
      return;
    }
    document.querySelectorAll('[data-client-ficha]').forEach(button => {
      button.addEventListener('click', () => {
        clienteIngresoSeleccionado = button.dataset.clientFicha;
        panelClientes.vista = 'ingreso';
        clientesModule();
      });
    });

    document.querySelectorAll("[data-clientes-carpetas-sync]").forEach((button) => {
      button.addEventListener("click", syncClientesCarpetas);
    });

    if (panelClientes.vista === "automatizacion") {
      // Redibujar el proceso es volver a dibujar Clientes, que es quien lo contiene.
      wireAutomationModule(clientesModule);
      return;
    }
    // El resto de la pantalla es la vista de tarjetas: en el mapa no hay nada que filtrar.
    if (panelClientes.vista !== "clientes") return;

    let clientsScope = "todos";

    function applyClientsFilters() {
      const query = normalizeText(document.getElementById("clientsSearch")?.value || "");
      let visible = 0;

      document.querySelectorAll("[data-client-group]").forEach((group) => {
        let groupVisible = 0;
        group.querySelectorAll("[data-client-card]").forEach((card) => {
          // Una marca archivada solo sale en su propia pestaña, nunca mezclada con las demás.
          const archivada = card.dataset.archivada === "1";
          const matchesScope =
            clientsScope === "archivadas"
              ? archivada
              : !archivada && (clientsScope === "todos" || card.dataset.scope === clientsScope);
          const matchesQuery = !query || card.dataset.search.includes(query);
          const show = matchesScope && matchesQuery;
          card.style.display = show ? "" : "none";
          if (show) groupVisible += 1;
        });

        group.style.display = groupVisible ? "" : "none";
        const counter = group.querySelector("[data-client-group-count]");
        if (counter) counter.textContent = groupVisible;
        visible += groupVisible;
      });

      const count = document.getElementById("clientsCount");
      if (count) {
        const sinFiltrar = clientsScope === "todos" && !query;
        count.textContent = sinFiltrar
          ? `${total} proyectos · ${resumen}`
          : `${visible} ${visible === 1 ? "marca" : "marcas"} a la vista · ${resumen}`;
      }

      const empty = document.getElementById("clientsEmpty");
      if (empty) empty.style.display = visible ? "none" : "";
    }

    document.getElementById("clientsSearch")?.addEventListener("input", applyClientsFilters);

    document.querySelectorAll("[data-client-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        clientsScope = button.dataset.clientFilter;
        document.querySelectorAll("[data-client-filter]").forEach((other) => {
          other.classList.toggle("active", other === button);
        });
        applyClientsFilters();
      });
    });

    document.querySelectorAll("[data-client-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const marca = button.dataset.clientToggle;
        const card = button.closest("[data-client-card]");
        const abierta = !clientesAbiertas.has(marca);
        if (abierta) clientesAbiertas.add(marca);
        else clientesAbiertas.delete(marca);
        try {
          localStorage.setItem(CLIENTES_ABIERTAS_KEY, JSON.stringify([...clientesAbiertas]));
        } catch {
          // Sin almacenamiento local, la tarjeta igual se abre; solo no se recuerda.
        }
        card?.classList.toggle("abierta", abierta);
        card?.querySelector(".nexus-flow")?.toggleAttribute("hidden", !abierta);
        button.setAttribute("aria-expanded", String(abierta));
        button.setAttribute("aria-label", `${abierta ? "Minimizar" : "Desplegar"} ${marca}`);
      });
    });

    document.querySelectorAll("[data-client-archive]").forEach((button) => {
      button.addEventListener("click", () => {
        // La tarjeta de la marca se apaga mientras se guarda que queda archivada.
        void salirSuave(button.closest("[data-client-card]")).then(() => archivarMarcaDeCliente(button.dataset.clientArchive));
      });
    });

    document.querySelectorAll("[data-client-restore]").forEach((button) => {
      button.addEventListener("click", () => {
        const marca = button.dataset.clientRestore;
        guardarClientesArchivadas(panelClientes.archivadas.filter((nombre) => nombre !== marca));
      });
    });

    // Al dibujar, las archivadas ya tienen que estar fuera de la lista.
    applyClientsFilters();
  }

  const api = {configurar, clientesIngresoApi, clientesProyectos, clientesRepoUrl, clientesDashboardUrl, clientesClave, clientesDriveUrl, clientesEnVivoUrl, clientesAbiertas, clientesCarpetaHoja, clientesEsArtes, clientesMapCarpetaNodo, clientesArbol, clientesArbolRojos, clientesArbolHtml, clientesArbolPanelHtml, clientesEtiqueta, clientesArchivada, clientesGroups, clientesShortName, clientesLinkHtml, clientesModule, archivarMarcaDeCliente, guardarClientesArchivadas};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRClientesPantalla = api;
})(typeof window === 'undefined' ? globalThis : window);
