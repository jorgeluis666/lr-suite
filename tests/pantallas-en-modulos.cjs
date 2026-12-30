// Las pantallas de módulo viven en su módulo, no en el index.
//
// Por qué esta prueba existe, que no es por orden: LR Suite se instala en la empresa del cliente, y
// allí el index.html es SUYO —lleva su CSP, su configuración de Supabase, su marca— y por eso no se
// actualiza nunca. Una pantalla que vive en el index es una pantalla que el cliente no puede recibir
// arreglada: habría que fusionar el archivo que él modificó, 25.000 líneas, en cada actualización.
// De ahí la regla que esta prueba fija: una pantalla está en UN sitio, y ese sitio es su módulo.
//
// Hasta la tanda 45 el criterio era el contrario —«lo que está atado al marco se queda»— y era el
// correcto mientras el único objetivo fuese ordenar el index. Dejó de serlo cuando el objetivo pasó
// a ser venderlo. Lo que está atado al marco ya no se queda: recibe el marco por configurar().
//
// Las comprobaciones de aquí NO llevan lista de módulos migrados a mano: se leen del propio código.
// Así las tandas que vengan las heredan sin tocar este archivo, y una pantalla que vuelva al index
// las rompe aunque nadie se acuerde de esta regla.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');

// Todos los archivos de módulo, para buscar en ellos las pantallas.
function archivosDeModulos() {
  const base = path.join(raiz, 'src', 'modules');
  const salida = [];
  for (const modulo of fs.readdirSync(base)) {
    const dir = path.join(base, modulo);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.js')) salida.push({modulo, archivo: f, ruta: path.join(dir, f)});
    }
  }
  return salida;
}

const modulos = archivosDeModulos().map((m) => ({...m, texto: fs.readFileSync(m.ruta, 'utf8')}));

// Las pantallas que cada módulo define y expone. El nombre acaba en Module y no empieza por «wire»,
// que es el enganchador de los eventos y no la pantalla.
function pantallasDeLosModulos() {
  const salida = [];
  for (const m of modulos) {
    for (const hit of m.texto.matchAll(/^  (?:async )?function ([a-zA-Z]\w*Module)\s*\(/gm)) {
      const nombre = hit[1];
      if (nombre.startsWith('wire')) continue;
      salida.push({...m, pantalla: nombre});
    }
  }
  return salida;
}

test('ninguna pantalla que ya vive en un módulo sigue definida en el index', () => {
  const duplicadas = pantallasDeLosModulos().filter(({pantalla}) =>
    new RegExp(`^      (?:async )?function ${pantalla}\\s*\\(`, 'm').test(index),
  );
  assert.deepEqual(
    duplicadas.map((d) => `${d.pantalla} (también en ${d.modulo}/${d.archivo})`),
    [],
    'una pantalla definida en los dos sitios: el index gana por orden de carga y el módulo queda de adorno',
  );
});

test('cada pantalla que vive en un módulo la exporta su api', () => {
  const sinExportar = pantallasDeLosModulos().filter(({texto, pantalla}) => {
    const api = texto.match(/const api = \{[^}]*\}/s);
    return !api || !new RegExp(`\\b${pantalla}\\b`).test(api[0]);
  });
  assert.deepEqual(
    sinExportar.map((d) => `${d.pantalla} en ${d.modulo}/${d.archivo}`),
    [],
    'la pantalla está en el módulo pero no sale en su api: el index no puede llamarla y la pestaña se queda en blanco',
  );
});

test('y el index la recupera, porque es quien la llama', () => {
  const sinRecuperar = pantallasDeLosModulos().filter(({pantalla}) => {
    // La llama en render() pero no la desestructura de ningún módulo: ReferenceError al abrir.
    const laLlama = new RegExp(`\\b${pantalla}\\(\\)`).test(index);
    const laRecupera = new RegExp(`[{,]\\s*${pantalla}\\s*[,}]`).test(index);
    return laLlama && !laRecupera;
  });
  assert.deepEqual(
    sinRecuperar.map((d) => d.pantalla),
    [],
    'el index la llama sin recuperarla del módulo: ReferenceError al abrir esa pestaña, y callado hasta entonces',
  );
});

// Los módulos que componen su pantalla reciben «state» por referencia, porque necesitan leer
// state.active para saber si la pestaña visible es la suya. Eso solo es seguro mientras nadie lo
// reasigne: la referencia que cada módulo guardó en configurar() apuntaría al objeto viejo, los
// módulos leerían un state congelado y sus pantallas dejarían de repintarse. Sin un solo error en
// consola, porque leer de un objeto obsoleto no falla: devuelve el valor de antes.
//
// Es la misma trampa que tests/estado-clientes.cjs ata para el Set de clientesAbiertas, y aquí vale
// para toda la campaña: cada tanda que saque una pantalla suma un módulo que depende de esto.
test('nadie reasigna «state»: los módulos guardan su referencia', () => {
  assert.match(index, /^      const state = \{/m, 'state dejó de ser const: una reasignación congelaría a los módulos que lo reciben');
  const reasignan = index.split(/\r?\n/)
    .map((l, i) => ({l, n: i + 1}))
    .filter(({l}) => /(?<![.\w])state\s*=[^=]/.test(l))
    .filter(({l}) => !/^\s*(?:\/\/|\*|const |let |var )/.test(l));
  assert.deepEqual(reasignan.map(({n}) => n), [], 'alguien reasigna state entero: los módulos se quedan con el objeto de antes');
});

// ── La tanda 46: palabras clave ────────────────────────────────────────────
const keywords = modulos.find((m) => m.modulo === 'analisis-palabras-clave' && m.archivo === 'pantalla.js');

test('la pantalla de palabras clave está en su módulo', () => {
  assert.ok(keywords, 'no encuentro analisis-palabras-clave/pantalla.js');
  assert.match(keywords.texto, /^  function keywordsModule\(\) \{$/m, 'keywordsModule no está en su módulo');
  assert.doesNotMatch(index, /^      function keywordsModule\(\) \{$/m, 'keywordsModule sigue en el index');
});

test('y recibe del marco las dos piezas que necesita para componerla', () => {
  // shell y header son del index y siguen siéndolo. Lo que cambió es la dirección: el módulo las
  // pide en vez de que el index le inyecte la pantalla ya hecha.
  for (const pieza of ['shell', 'header']) {
    assert.match(
      keywords.texto,
      new RegExp(`if \\(deps\\.${pieza} !== undefined\\) ${pieza} = deps\\.${pieza};`),
      `el módulo no recibe ${pieza}: keywordsModule revienta al componer la pantalla`,
    );
  }
  const cfg = index.match(/window\.LRKeywordsPantalla\?\.configurar\?\.\(\{[^}]*\}/s);
  assert.ok(cfg, 'no encuentro el configurar de palabras clave en el index');
  assert.match(cfg[0], /\bshell\b/, 'el index no le pasa shell');
  assert.match(cfg[0], /\bheader\b/, 'el index no le pasa header');
  assert.doesNotMatch(
    cfg[0],
    /\bkeywordsModule\b/,
    'el index sigue inyectando la pantalla: si el módulo ya la trae, la inyectada la tapa y gana la vieja',
  );
});

// ── La tanda 48: usuarios y claves ─────────────────────────────────────────
// La pantalla no entra en un «pantalla.js» nuevo sino en el sesion.js que ya existía, y es a
// propósito: siete de los nombres que usa —panelSuite, los dos roles, suiteUserModuleIds,
// defaultSuiteUserOrder y las dos de las casillas— viven ahí dentro. En un archivo aparte habría
// que inyectárselos, y panelSuite es un objeto que se MUTA desde los dos lados. Compartir el IIFE
// sale gratis; inyectar, no. Por eso las comprobaciones de arriba leen todos los .js de cada
// módulo y no solo los que se llaman pantalla.js.
const acceso = modulos.find((m) => m.modulo === 'acceso' && m.archivo === 'sesion.js');

test('la pantalla de usuarios y claves está en su módulo', () => {
  assert.ok(acceso, 'no encuentro acceso/sesion.js');
  assert.match(acceso.texto, /^  function accessModule\(\) \{$/m, 'accessModule no está en su módulo');
  assert.doesNotMatch(index, /^      function accessModule\(\) \{$/m, 'accessModule sigue en el index');
});

test('y recibe del marco las cuatro piezas que necesita', () => {
  for (const pieza of ['state', 'shell', 'header', 'signOutSuite']) {
    assert.match(
      acceso.texto,
      new RegExp(`if \\(deps\\.${pieza} !== undefined\\) ${pieza} = deps\\.${pieza};`),
      `el módulo no recibe ${pieza}: accessModule se queda sin eso y la pestaña no pinta`,
    );
  }
  const cfg = index.match(/window\.LRAcceso\?\.configurar\?\.\(\{[^}]*\}/s);
  assert.ok(cfg, 'no encuentro el configurar del acceso en el index');
  for (const pieza of ['state', 'shell', 'header', 'signOutSuite']) {
    assert.match(cfg[0], new RegExp(`\\b${pieza}\\b`), `el index no le pasa ${pieza}`);
  }
});

// Las seis funciones que escriben en lr_suite_perfiles se fueron con la pantalla porque NADIE MÁS
// las llamaba: dejarlas en el index habría costado seis inyecciones para nada. Si alguna vuelve
// allí, vuelve el acoplamiento que esta tanda quitó.
test('lo que escribe los perfiles viajó con la pantalla', () => {
  const mutadoras = ['guardarPerfilSuite', 'updateSuiteUserName', 'updateSuiteUserOrder',
    'updateSuiteUserModules', 'createSuiteUser', 'updateOwnSuitePassword'];
  const enElIndex = mutadoras.filter((n) =>
    new RegExp(`^      (?:async )?function ${n}\\(`, 'm').test(index));
  assert.deepEqual(enElIndex, [], 'estas volvieron al index: la pantalla las llama desde el módulo y gana la del módulo, así que la del index queda muerta y divergiendo');
  const enElModulo = mutadoras.filter((n) =>
    !new RegExp(`^  (?:async )?function ${n}\\(`, 'm').test(acceso.texto));
  assert.deepEqual(enElModulo, [], 'estas no están en el módulo: accessModule las llama y da ReferenceError al abrir la pestaña');
});

// signOutSuite es la excepción y conviene que siga siéndolo. Echar a alguien de la aplicación
// entera toca el marco —limpia el tablero, para los temporizadores, repinta el portal—, así que
// vive en el index y entra aquí por configurar(). Quien lo «arregle» trayéndolo al módulo deja al
// index llamando a una copia que no limpia nada, y el cierre de sesión se queda a medias sin un
// solo error en consola.
test('cerrar la sesión sigue siendo cosa del index', () => {
  assert.match(index, /^      async function signOutSuite\(\) \{$/m, 'signOutSuite ya no está en el index: el marco se quedó sin quien lo limpie');
  assert.doesNotMatch(acceso.texto, /^  async function signOutSuite\(/m, 'signOutSuite se copió al módulo: hay dos y el index limpia con la suya mientras el botón llama a la otra');
});

// ── La tanda 49: pérdidas y ganancias ──────────────────────────────────────
// La más grande de la campaña: 1.083 líneas y 35 piezas de una vez. Pudo serlo porque 34 de las 35
// solo se llamaban entre ellas, así que costó seis inyecciones.
const financiero = modulos.find((m) => m.modulo === 'estado-perdidas-ganancias' && m.archivo === 'financial-panel.js');

test('la pantalla de pérdidas y ganancias está en su módulo', () => {
  assert.ok(financiero, 'no encuentro estado-perdidas-ganancias/financial-panel.js');
  assert.match(financiero.texto, /^  function financialModule\(\) \{$/m, 'financialModule no está en su módulo');
  assert.doesNotMatch(index, /^      function financialModule\(\) \{$/m, 'financialModule sigue en el index');
});

test('y recibe del marco las seis piezas que necesita', () => {
  for (const pieza of ['state', 'shell', 'render', 'normalizeXlsHeader', 'PRIVATE_DATA_TABLE', 'ensureFinancialLoaded']) {
    assert.match(
      financiero.texto,
      new RegExp(`if \\(deps\\.${pieza} !== undefined\\) ${pieza} = deps\\.${pieza};`),
      `el módulo no recibe ${pieza}`,
    );
  }
  const cfg = index.match(/window\.LRFinancialPanel\?\.configurar\?\.\(\{[^}]*\}/s);
  assert.ok(cfg, 'no encuentro el configurar del panel financiero en el index');
  for (const pieza of ['state', 'shell', 'render', 'normalizeXlsHeader', 'PRIVATE_DATA_TABLE', 'ensureFinancialLoaded']) {
    assert.match(cfg[0], new RegExp(`\\b${pieza}\\b`), `el index no le pasa ${pieza}`);
  }
  // Ni panelFinancial ni financialIndicatorRows: el archivo los trae, y una inyección los taparía
  // con la copia del index, que ya no existe —daría undefined y la pantalla no pintaría nada—.
  for (const ya of ['panelFinancial', 'financialIndicatorRows']) {
    assert.doesNotMatch(cfg[0], new RegExp(`\\b${ya}\\b`), `el index sigue inyectando ${ya}, que ahora vive en el módulo`);
  }
});

// LA PRUEBA DE ESTA TANDA. El bloque financiero estuvo tres tandas sin poder salir, y por un motivo
// escrito en tres sitios: «financialModel lee keywordsModel, un let que el index reasigna; si
// saliera, la copia se congelaría y el panel calcularía con la inversión de Google de antes».
//
// Era cierto. Dejó de serlo cuando el análisis de palabras clave se fue a su módulo y aquel «let»
// se convirtió en panelKeywords.model: un «const» que se MUTA. Nadie actualizó los comentarios, así
// que el bloque siguió en el index tres tandas de más.
//
// Esto ata que el arreglo siga en pie. Si alguien vuelve a hacer de panelKeywords un «let» que se
// reasigna, el panel financiero vuelve a calcular con la inversión del mes pasado — y no falla
// nada: leer de un objeto obsoleto devuelve el valor de antes.
test('panelKeywords sigue siendo un const que se muta, que es lo que dejó salir a finanzas', () => {
  const keywords = modulos.find((m) => m.modulo === 'analisis-palabras-clave' && m.archivo === 'pantalla.js');
  assert.ok(keywords, 'no encuentro analisis-palabras-clave/pantalla.js');
  assert.match(keywords.texto, /^  const panelKeywords = \{/m,
    'panelKeywords dejó de ser const: el panel financiero lee panelKeywords.model y se quedaría con la foto de arranque');
  const reasignan = [index, keywords.texto, financiero.texto].flatMap((fuente) => fuente.split(/\r?\n/)
    .filter((l) => /(?<![.\w])panelKeywords\s*=[^=]/.test(l))
    .filter((l) => !/^\s*(?:\/\/|\*|const |let |var )/.test(l)));
  assert.deepEqual(reasignan, [], 'alguien reasigna panelKeywords entero: finanzas calcularía con la inversión de Google de antes');
  // Y que el nombre viejo no vuelva como variable. En comentarios sí aparece, contando esta historia.
  assert.doesNotMatch(index, /^\s*(?:let|const|var) keywordsModel\b/m, 'volvió keywordsModel como variable');
});

// Las 35 piezas salieron del index. Esta lista es la de verdad: si una vuelve, la del módulo queda
// de adorno y las dos empiezan a divergir sin que nada avise.
test('ninguna de las 35 piezas de finanzas quedó en el index', () => {
  const PIEZAS = ['panelFinancial', 'metaAdsPayload', 'commercialData', 'parseSheetCsv', 'sheetNumber',
    'sheetDate', 'sheetMonthNumber', 'sheetTable', 'buildFinancialModel', 'financialModel',
    'groupSalesByService', 'financialPeriod', 'financialHeader', 'financialSelectedPeriod',
    'financialMonthView', 'financialModule', 'wireFinancialModule', 'COMMERCIAL_TEMPLATE_COLUMNS',
    'COMMERCIAL_TEMPLATE_FIELDS', 'commercialTemplateSegments', 'commercialRows',
    'downloadCommercialTemplate', 'templateDate', 'templateCount', 'spreadsheetRowsFromFile',
    'metaUploadMonth', 'metaUploadAmount', 'uploadMetaSpend', 'uploadCommercialTemplate',
    'financialIndicatorRows', 'financialIndicators', 'fechaLimaCorta', 'loadPrivateFinancial',
    'syncFinancialFromSheet', 'syncMetaAdsInvestment'];
  const enElIndex = PIEZAS.filter((n) =>
    new RegExp(`^      (?:async )?(?:function ${n}\\(|const ${n}\\b|let ${n}\\b)`, 'm').test(index));
  assert.deepEqual(enElIndex, [], 'estas volvieron al index');
  const faltan = PIEZAS.filter((n) =>
    !new RegExp(`^  (?:async )?(?:function ${n}\\(|const ${n}\\b|let ${n}\\b)`, 'm').test(financiero.texto));
  assert.deepEqual(faltan, [], 'estas no están en el módulo: ReferenceError al abrir la pestaña');
});

// La carga diferida es del marco: cargarUnaVez y cargaDiferida los comparten diez módulos. Es la
// misma excepción que signOutSuite en la tanda 48.
test('la carga diferida sigue siendo cosa del index', () => {
  assert.match(index, /^      const ensureFinancialLoaded = \(\) =>$/m,
    'ensureFinancialLoaded ya no está en el index: se llevó al módulo la carga diferida del marco');
  assert.doesNotMatch(financiero.texto, /^  const ensureFinancialLoaded = \(\) =>/m,
    'ensureFinancialLoaded se copió al módulo: hay dos y cargaDiferida deja de contar las cargas de verdad');
});

// ── La tanda 50: el generador de UTM, y la primera vez que viajan los estilos ───────────────
// 323 líneas de pantalla y 238 de CSS por dos inyecciones. La pantalla más independiente de las
// trece: 63 de sus 67 nombres se declaran dentro de utmModule.
const utm = modulos.find((m) => m.modulo === 'generador-utm' && m.archivo === 'pantalla.js');

test('la pantalla del generador de UTM está en su módulo', () => {
  assert.ok(utm, 'no encuentro generador-utm/pantalla.js');
  assert.match(utm.texto, /^  function utmModule\(\) \{$/m, 'utmModule no está en su módulo');
  assert.doesNotMatch(index, /^      function utmModule\(\) \{$/m, 'utmModule volvió al index');
});

test('y recibe del marco las dos piezas que necesita', () => {
  for (const pieza of ['shell', 'header']) {
    assert.match(
      utm.texto,
      new RegExp(`if \\(deps\\.${pieza} !== undefined\\) ${pieza} = deps\\.${pieza};`),
      `el módulo no recibe ${pieza}`,
    );
  }
  const cfg = index.match(/window\.LRUtm\?\.configurar\?\.\(\{[^}]*\}/);
  assert.ok(cfg, 'el index no configura LRUtm: la pantalla se abriría en blanco, sin un solo error');
  for (const pieza of ['shell', 'header']) {
    assert.match(cfg[0], new RegExp(`\\b${pieza}\\b`), `el index no le pasa ${pieza}`);
  }
});

// Primera tanda que saca CSS del index. Una pantalla sin sus estilos no falla: pinta, arma las URL
// bien, y se ve como una lista de campos sueltos. Nadie se entera por la consola.
test('los estilos del generador salieron con él', () => {
  const css = path.join(raiz, 'src', 'modules', 'generador-utm', 'utm.css');
  assert.ok(fs.existsSync(css), 'no está utm.css');
  // Por nombre y no por número: una cuenta redonda se rompe sola en cuanto alguien añade una
  // regla, y entonces se sube el número sin mirar. Estas seis son las que dibujan los tres
  // niveles —campaña, conjunto, anuncio— y el recuadro de la URL. Sin ellas la pantalla pierde
  // justo lo que explica para qué sirve.
  const texto = fs.readFileSync(css, 'utf8');
  for (const clase of ['.utm-campaign-block', '.utm-adset-row', '.utm-ad-row', '.utm-url-output',
    '.utm-preview', '.utm-copy-btn']) {
    assert.match(texto, new RegExp(`^\\${clase}\\b`, 'm'), `utm.css perdió ${clase}`);
  }
  const enElIndex = (index.match(/^      \.utm-[\w-]*/gm) || []);
  assert.deepEqual(enElIndex, [], 'volvieron reglas .utm- al index: habría dos copias que divergen');
  assert.match(index, /<link rel="stylesheet" href="\.\/src\/modules\/generador-utm\/utm\.css/,
    'el index no carga utm.css: la pantalla se vería sin jerarquía y sin avisar de nada');
});

// LA PRUEBA DE ESTA TANDA. El CSS del generador pudo irse ENTERO porque ninguna otra pantalla usa
// una clase .utm-. Con anuncios.css no fue así: clientes reutiliza .ads-filter para su botón de
// sincronizar carpetas, y por eso su cabecera tiene que avisar de que ese botón se queda sin estilo
// si el archivo no viaja. Es una deuda que solo se descubre mirando.
//
// Esto ata que no vuelva a pasar en silencio: si mañana alguien usa .utm-copy-btn en otra pantalla,
// el CSS deja de ser solo de este módulo, la cabecera de utm.css pasa a mentir, y quien copie el
// generador a su empresa se lleva estilos que no sabe que otra pantalla necesita.
test('ninguna otra pantalla usa las clases del generador de UTM', () => {
  const ajenos = [];
  for (const m of modulos) {
    if (m.modulo === 'generador-utm') continue;
    const usos = [...new Set(m.texto.match(/utm-[\w-]+/g) || [])];
    if (usos.length) ajenos.push(`${m.modulo}/${m.archivo}: ${usos.join(', ')}`);
  }
  // El index puede nombrar la pestaña ("utm"), pero no vestirse con sus clases.
  const enIndex = [...new Set(index.match(/class="[^"]*\butm-[\w-]+/g) || [])];
  assert.deepEqual(ajenos, [], 'otro módulo usa clases .utm-: utm.css ya no es solo del generador');
  assert.deepEqual(enIndex, [], 'el index pinta con clases .utm- fuera de la pantalla');
});

// El menú y el repintado son del marco, no de la pantalla. Igual que signOutSuite en la 48 y
// ensureFinancialLoaded en la 49.
test('el catálogo de pestañas y la llamada siguen en el index', () => {
  assert.match(index, /id: "utm",/, 'se fue del index la entrada del menú, que es del marco');
  assert.match(index, /state\.active === "utm"\) utmModule\(\)/,
    'el index ya no llama a la pantalla: la pestaña se abriría vacía');
  assert.doesNotMatch(utm.texto, /state\.active/,
    'el módulo empezó a leer state.active, que es del marco y no se le pasa');
});

// ── La tanda 51: la agenda y el gasto, y cuatro cables que sobraron ─────────────────────────
// Dos pantallas de una vez, 255 líneas en siete piezas. Lo que la hace distinta: el index dejó de
// inyectar CUATRO nombres, porque lo que necesitaban rodear ya no es una frontera.
const agenda = modulos.find((m) => m.modulo === 'agenda' && m.archivo === 'pantalla.js');
const gasto = modulos.find((m) => m.modulo === 'alertas-gasto' && m.archivo === 'gasto-panel.js');

test('las pantallas de la agenda y del gasto están en sus módulos', () => {
  assert.ok(agenda && gasto, 'falta alguno de los dos archivos');
  assert.match(agenda.texto, /^  function agendaModule\(\) \{$/m, 'agendaModule no está en su módulo');
  assert.match(gasto.texto, /^  function gastoModule\(\) \{$/m, 'gastoModule no está en su módulo');
  for (const n of ['agendaModule', 'agendaRerender', 'cargarAgendaResumen', 'cargarAgendaChat',
    'cargarAgendaConfig', 'gastoModule', 'wireGastoModule']) {
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} volvió al index`);
  }
  // AGENDA_VISTAS se fue con la pantalla: es la lista de sus cuatro pestañas y solo ella la usa.
  assert.match(agenda.texto, /^  const AGENDA_VISTAS = \[$/m, 'AGENDA_VISTAS no está en el módulo');
  assert.doesNotMatch(index, /^      const AGENDA_VISTAS = \[$/m, 'AGENDA_VISTAS sigue en el index');
});

test('y reciben del marco lo que necesitan', () => {
  for (const [mod, piezas] of [[agenda, ['shell', 'header', 'state']], [gasto, ['shell', 'state']]]) {
    for (const pieza of piezas) {
      assert.match(
        mod.texto,
        new RegExp(`if \\(deps\\.${pieza} !== undefined\\) ${pieza} = deps\\.${pieza};`),
        `${mod.archivo} no recibe ${pieza}`,
      );
    }
  }
  const cfgA = index.match(/window\.LRAgenda\?\.configurar\?\.\(\{[^}]*\}/s);
  const cfgG = index.match(/window\.LRGasto\?\.configurar\?\.\(\{[^}]*\}/s);
  assert.ok(cfgA && cfgG, 'falta algún configurar en el index');
  for (const pieza of ['shell', 'header', 'state']) {
    assert.match(cfgA[0], new RegExp(`\\b${pieza}\\b`), `el index no le pasa ${pieza} a la agenda`);
  }
  for (const pieza of ['shell', 'state']) {
    assert.match(cfgG[0], new RegExp(`\\b${pieza}\\b`), `el index no le pasa ${pieza} al gasto`);
  }
});

// LA PRUEBA DE ESTA TANDA. El index pasaba agendaModule, cargarAgendaResumen, cargarAgendaChat y
// cargarAgendaConfig a su propio módulo, para que el resto del archivo pudiera llamarlas. Eran
// cables que existían solo para rodear una frontera: la pantalla estaba en el index y el módulo la
// necesitaba. Movida la pantalla, los cuatro sobran y las llamadas son locales.
//
// Volver a inyectar una de ellas no rompe nada visible —el módulo recibiría la misma función que ya
// tiene— pero deja el cable puesto y la siguiente lectura del archivo vuelve a creer que la pantalla
// vive fuera. Esto lo ata: el módulo ya no puede tener un muñón de ninguna de las cuatro.
test('las cuatro inyecciones que sobraron no volvieron', () => {
  const cfgA = index.match(/window\.LRAgenda\?\.configurar\?\.\(\{[^}]*\}/s)[0];
  for (const n of ['agendaModule', 'cargarAgendaResumen', 'cargarAgendaChat', 'cargarAgendaConfig']) {
    assert.doesNotMatch(cfgA, new RegExp(`\\b${n}\\b`),
      `el index vuelve a inyectar ${n}, que ahora vive en el propio módulo`);
    assert.doesNotMatch(agenda.texto, new RegExp(`^  let ${n} = `, 'm'),
      `el módulo volvió a tener un muñón de ${n}: taparía a la función de verdad`);
  }
  // Y el index sí las recupera cuando las llama: tres de las siete vuelven por el api.
  for (const n of ['agendaModule', 'agendaRerender', 'cargarAgendaResumen']) {
    assert.match(index, new RegExp(`\\b${n}\\b[^;]*= window\\.LRAgenda`, 's'),
      `el index llama a ${n} pero no la recupera del api`);
  }
  assert.match(index, /gastoModule,[\s\S]{0,80}= window\.LRGasto/, 'el index no recupera gastoModule');
});

// El refresco automático se queda fuera: arranca al cargar la página, como el resto del arranque.
// Es la misma frontera que ensureFinancialLoaded en la 49.
test('el refresco de cada cinco minutos sigue siendo del index', () => {
  // Partido en tres comprobaciones y no en un regex largo: uno solo falla por el motivo
  // equivocado en cuanto alguien reformatea la condición, y entonces se relaja hasta que deja de
  // comprobar nada.
  const refresco = index.split(/\r?\n/).findIndex((l) => l.includes('}, 300000);'));
  assert.notStrictEqual(refresco, -1, 'ya no hay ningún temporizador de cinco minutos en el index');
  const bloque = index.split(/\r?\n/).slice(refresco - 2, refresco + 1).join('\n');
  assert.match(bloque, /window\.setInterval/, 'el temporizador de cinco minutos dejó de ser un setInterval');
  assert.match(bloque, /cargarAgendaResumen/, 'el refresco de la agenda ya no llama a cargarAgendaResumen');
  const codigo = agenda.texto.split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  assert.doesNotMatch(codigo, /window\.setInterval/,
    'el módulo arrancó un temporizador propio: habría dos refrescos a la vez');
});
