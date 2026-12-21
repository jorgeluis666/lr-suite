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

  // DEPENDENCIAS IMPLÍCITAS — 7 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 2 módulos:
  //   LRFormato  escapeHtml (20 veces), normalizeText (7 veces), fmtDateTime, fmtDate
  //   LRGasto    gastoModeloVigente, gastoPlataforma
  //
  // Y usa el objeto global entero de otro módulo, no un nombre suelto suyo:
  //   LRClientesIngreso

  let CLIENTES_OWNER = "";
  let panelClientes = {};
  let CLIENTES_DOMINIO = "";
  let readStoredJson = () => {};
  let CLIENTES_ABIERTAS_KEY = "";
  let CLIENTES_MAP_STALE_HOURS = 0;
  let ensureGastoCargado = () => {};
  let panelGasto = {};

  function configurar(deps) {
    if (deps.CLIENTES_OWNER !== undefined) CLIENTES_OWNER = deps.CLIENTES_OWNER;
    if (deps.panelClientes !== undefined) panelClientes = deps.panelClientes;
    if (deps.CLIENTES_DOMINIO !== undefined) CLIENTES_DOMINIO = deps.CLIENTES_DOMINIO;
    if (deps.readStoredJson !== undefined) readStoredJson = deps.readStoredJson;
    if (deps.CLIENTES_ABIERTAS_KEY !== undefined) CLIENTES_ABIERTAS_KEY = deps.CLIENTES_ABIERTAS_KEY;
    if (deps.CLIENTES_MAP_STALE_HOURS !== undefined) CLIENTES_MAP_STALE_HOURS = deps.CLIENTES_MAP_STALE_HOURS;
    if (deps.ensureGastoCargado !== undefined) ensureGastoCargado = deps.ensureGastoCargado;
    if (deps.panelGasto !== undefined) panelGasto = deps.panelGasto;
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

  const api = {configurar, clientesIngresoApi, clientesProyectos, clientesRepoUrl, clientesDashboardUrl, clientesClave, clientesDriveUrl, clientesEnVivoUrl, clientesAbiertas, clientesCarpetaHoja, clientesEsArtes, clientesMapCarpetaNodo, clientesArbol, clientesArbolRojos, clientesArbolHtml, clientesArbolPanelHtml, clientesEtiqueta, clientesArchivada, clientesGroups, clientesShortName, clientesLinkHtml};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRClientesPantalla = api;
})(typeof window === 'undefined' ? globalThis : window);
