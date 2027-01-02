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
// ─────────────────────────────────────────────────────────────────────────────
// TANDA 52 — la pantalla del CRM
//
// Once piezas y 1.015 líneas: la tabla de leads con sus KPIs, el seguimiento de cotizaciones, el
// resumen de pérdidas, los 528 renglones de enlazado de eventos y el marco que lo monta todo.
//
// Lo que la hace distinta de las once anteriores: el index pasó a inyectar CINCO nombres menos, y no
// porque se simplificara nada. Este módulo recibía acrmCotNuevaGuardar, acrmLeadsPintar,
// acrmPerdidasResumen, acrmAvisosIr y acrmAgenteEnlaces para poder llamarlas —38 veces— mientras
// vivían en el index. Son cables que existen solo cuando la frontera está en el sitio equivocado.
const crm = modulos.find((m) => m.modulo === 'prospeccion' && m.archivo === 'pantalla.js');

test('las once piezas del CRM están en su módulo y no en el index', () => {
  const PIEZAS = ['acrmCotNuevaGuardar', 'acrmSeguimientoLista', 'acrmPerdidasResumen',
    'acrmSeguimientoPintar', 'acrmLeadsKpisHtml', 'acrmLeadsPintar', 'acrmLeadAbrirDesdeFuera',
    'acrmLeadsEnlazar', 'acrmAvisosIr', 'acrmLeadsModule', 'acrmAgenteEnlaces'];
  for (const n of PIEZAS) {
    assert.match(crm.texto, new RegExp(`^  (?:async )?function ${n}\\(`, 'm'),
      `${n} no está en prospeccion/pantalla.js`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} volvió al index.html, que es el archivo que cada cliente personaliza`);
  }
});

test('el módulo recibe lo que la pantalla necesitaba del marco', () => {
  const cfg = index.match(/window\.LRACRMPantalla\?\.configurar\?\.\(\{[^}]*\}/s)[0];
  for (const n of ['state', 'panelAgentes', 'render', 'metric', 'saveActiveModule',
    'motivoSinLibreria', 'modules', 'shell', 'AGENTES_WA']) {
    assert.match(cfg, new RegExp(`\\b${n}\\b`), `el index dejó de inyectar ${n}`);
    assert.match(crm.texto, new RegExp(`^  let ${n} = `, 'm'), `el módulo perdió el muñón de ${n}`);
    assert.match(crm.texto, new RegExp(`^    if \\(deps\\.${n} !== undefined\\) ${n} = deps\\.${n};`, 'm'),
      `configurar() no recoge ${n}: el muñón se queda vacío y la pantalla sale en blanco, sin un error`);
  }
});

// LA PRUEBA DE ESTA TANDA, y es la misma idea que la de la 51 con la agenda: el cable que sobra.
// Volver a inyectar una de las cinco no rompe nada visible —el módulo recibiría la función que ya
// tiene— pero deja puesto un cable que no va a ninguna parte, y la siguiente lectura del archivo
// vuelve a creer que la pantalla vive fuera. Dos caras: ni el index la pasa, ni el módulo la espera.
test('las cinco inyecciones que sobraron no volvieron', () => {
  const cfg = index.match(/window\.LRACRMPantalla\?\.configurar\?\.\(\{[^}]*\}/s)[0];
  for (const n of ['acrmCotNuevaGuardar', 'acrmLeadsPintar', 'acrmPerdidasResumen', 'acrmAvisosIr',
    'acrmAgenteEnlaces']) {
    assert.doesNotMatch(cfg, new RegExp(`\\b${n}\\b`),
      `el index vuelve a inyectar ${n}, que ahora vive dentro del propio módulo`);
    assert.doesNotMatch(crm.texto, new RegExp(`^  let ${n} = `, 'm'),
      `el módulo volvió a tener un muñón de ${n}: taparía a la de verdad y la pantalla no pintaría`);
  }
});

// EL CONFIGURAR DE ESTE MÓDULO ESTÁ ABAJO DEL TODO, Y NO PUEDE SUBIR. panelAgentes y AGENTES_WA se
// declaran con «const» cerca del final del index, y un const no se iza: leerlos desde donde estaba
// el configurar antes de esta tanda da «Cannot access … before initialization», y eso mata el
// <script> entero —la Suite se queda en blanco, no «falla el CRM»—. Ya pasó en la cuarta tanda.
test('el configurar del CRM va después de lo que lee', () => {
  const lineas = index.split(/\r?\n/);
  const donde = (re) => lineas.findIndex((l) => re.test(l));
  const cfg = donde(/window\.LRACRMPantalla\?\.configurar\?\.\(\{/);
  assert.notStrictEqual(cfg, -1, 'ya no hay configurar de LRACRMPantalla en el index');
  for (const [nombre, re] of [['panelAgentes', /^      const panelAgentes = \{/],
    ['AGENTES_WA', /^      const AGENTES_WA = /]]) {
    const decl = donde(re);
    assert.notStrictEqual(decl, -1, `ya no se declara ${nombre} en el index`);
    assert.ok(decl < cfg,
      `${nombre} se declara en la línea ${decl + 1} y el configurar está en la ${cfg + 1}: `
      + 'un const no se iza, así que esto deja la Suite entera en blanco al cargar');
  }
});

test('el index recupera las tres piezas que hacen falta fuera, y solo esas', () => {
  // Tres, y cada una por un motivo distinto:
  //   · acrmLeadsModule         — la llama render() al abrir la pestaña
  //   · acrmLeadAbrirDesdeFuera — la llaman los avisos del sistema
  //   · acrmLeadsPintar         — NO la llama el index: se la pasa a LRCotizaciones, que repinta la
  //                               tabla al guardar una cotización. Esta tercera es la que faltaba y
  //                               dejó la Suite en blanco antes de salir de la rama.
  for (const n of ['acrmLeadsModule', 'acrmLeadAbrirDesdeFuera', 'acrmLeadsPintar']) {
    assert.match(index, new RegExp(`[{,]\\s*${n}\\s*[,}]`), `el index no recupera ${n}, y le hace falta`);
  }
  // Las otras nueve no salen: exportarlas sería ofrecer al index lo que ya no necesita.
  const api = crm.texto.match(/^  const api = \{[^;]*\};/m)[0];
  for (const n of ['acrmLeadsEnlazar', 'acrmLeadsKpisHtml', 'acrmSeguimientoLista']) {
    assert.doesNotMatch(api, new RegExp(`\\b${n}\\b`),
      `${n} se exporta y nadie de fuera la llama: un nombre más que mantener para nada`);
  }
});
// ─────────────────────────────────────────────────────────────────────────────
// LA GUARDA QUE FALTABA, Y QUE ESTA TANDA PAGÓ POR DESCUBRIR
//
// Al sacar la pantalla del CRM, acrmLeadsPintar dejó de existir en el index. Las 29 pruebas de
// arriba pasaron, los siete pasos del CI pasaron, y la Suite se quedó EN BLANCO al abrirla: resulta
// que el configurar() de LRCotizaciones —otro módulo, 400 líneas más abajo— también le pasaba
// acrmLeadsPintar, y nadie comprobaba que ese nombre siguiera estando.
//
// El fallo es de los peores que tiene este archivo: un ReferenceError dentro de un <script> clásico
// mata el script ENTERO, así que no se rompe el CRM, se rompe la Suite. Y no lo caza ninguna prueba
// de texto, porque el nombre está escrito correctamente: lo que falta es la declaración.
//
// Esto lo mira para TODOS los configurar() del index a la vez, no solo para los de esta tanda. Cada
// nombre que el index pasa a un módulo tiene que venir de algún sitio: declarado allí, o recuperado
// del api de algún módulo. Si no, es una variable que no existe.
test('todo lo que el index inyecta existe en el index', () => {
  const texto = index
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/[^\n]*/gm, ' ');

  // Lo que el index declara en su nivel superior, y lo que recupera de los módulos.
  const hay = new Set();
  for (const m of texto.matchAll(/^ {6}(?:async )?(?:function|const|let|var) ([A-Za-z_$][\w$]*)/gm)) {
    hay.add(m[1]);
  }
  for (const m of texto.matchAll(/(?:const|let)\s*\{([\s\S]*?)\}\s*=\s*window\.LR[A-Za-z]*/g)) {
    for (const n of m[1].split(',')) {
      const limpio = n.trim().split(':').pop().trim().replace(/=.*$/s, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(limpio)) hay.add(limpio);
    }
  }
  // Y lo que es del navegador o del propio IIFE.
  for (const n of ['window', 'document', 'console', 'Math', 'JSON', 'Object', 'Array', 'String',
    'Number', 'Date', 'Promise', 'Set', 'Map', 'localStorage', 'navigator', 'fetch', 'Intl']) hay.add(n);

  const faltan = [];
  for (const m of texto.matchAll(/window\.(LR[A-Za-z]*)\?\.configurar\?\.\(\{([^}]*)\}/g)) {
    for (const n of m[2].split(',')) {
      const trozo = n.trim();
      if (!trozo) continue;
      // En «clave: valor» lo que tiene que existir en el ámbito es el VALOR, no la clave. Con la
      // forma abreviada «state,» coinciden, y por eso esto pasó inadvertido hasta la tanda 61:
      // «LRPendientesGuia: window.LRPendientesGuia» se leía como si el index necesitara un
      // LRPendientesGuia suelto, que no tiene ni le hace falta.
      const dosPuntos = trozo.indexOf(':');
      const valor = (dosPuntos < 0 ? trozo : trozo.slice(dosPuntos + 1)).trim();
      // Un valor que no sea un identificador suelto (window.X, una llamada, un literal) no puede
      // dar ReferenceError por sí mismo: eso lo vigila el paso que comprueba que el index compila.
      if (!/^[A-Za-z_$][\w$]*$/.test(valor)) continue;
      if (!hay.has(valor)) faltan.push(`${m[1]} recibe «${valor}», que el index no tiene`);
    }
  }
  assert.deepEqual(faltan, [],
    'el index pasa a un módulo un nombre que no existe en su ámbito: eso es un ReferenceError al '
    + 'cargar, y un ReferenceError mata el <script> entero, así que la Suite sale EN BLANCO');
});
// ─────────────────────────────────────────────────────────────────────────────
// TANDA 53 — el orden del tablero y la ruta crítica
//
// No es una pantalla: son las diecinueve funciones que deciden en qué orden y en qué grupo sale
// cada pendiente. Salen antes que la pantalla, y el motivo está escrito en la cabecera de orden.js:
// tasksModule pedía 48 inyecciones porque lastTasksRenderSignature es un «let» que ella reasigna y
// que renderTasksIfActive lee desde fuera. Estas diecinueve no tienen ese problema.
//
// Lo que las pruebas de aquí vigilan es justo eso: que la frontera siga donde se puso, y sobre todo
// que los tres nombres que no se pueden inyectar NO vuelvan a inyectarse nunca.
const orden = modulos.find((m) => m.modulo === 'lista-pendientes' && m.archivo === 'orden.js');

test('las diecinueve piezas del orden están en su módulo', () => {
  const PIEZAS = ['pinVisibleTasksToTheirGroups', 'reorderTaskByDrop', 'moveTaskWithArrow',
    'ensureTaskManualOrder', 'hasManualOrder', 'reordenarSoloLaMovida', 'topTaskManualOrder',
    'taskManualOrder', 'taskRoutePin', 'adoptGroupFromNeighbour', 'compareTasksByManualOrder',
    'beginTaskPointerDrag', 'setCriticalRouteHeading', 'setCriticalRouteResponsible',
    'criticalRouteColor', 'suggestedCriticalRoutes', 'criticalTaskRouteMap', 'criticalRouteHeading',
    'responsibleSummaryForTasks'];
  assert.strictEqual(PIEZAS.length, 19, 'la lista de esta prueba dejó de tener diecinueve');
  for (const n of PIEZAS) {
    assert.match(orden.texto, new RegExp(`^  (?:async )?function ${n}\\(`, 'm'),
      `${n} no está en lista-pendientes/orden.js`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} volvió al index.html, que es el archivo que cada cliente personaliza`);
  }
});

// LA PRUEBA DE ESTA TANDA. draggedTaskId es un «let» que el arrastre reasigna siete veces. Si se
// quedara en el index y se inyectara, el módulo recibiría el valor del arranque —null— y se
// quedaría con él: el arrastre creería que no hay nada arrastrándose y soltar un pendiente no
// haría nada. NO FALLA NADA VISIBLE, simplemente el tablero deja de poderse reordenar.
//
// Es el mismo fallo que la guarda de pendientes-modulos.cjs caza en los api (metaAdsPayload en la
// tanda 49), pero por el otro lado: allí era exportar un let, aquí sería inyectarlo.
test('los tres nombres que no se pueden inyectar viajaron dentro', () => {
  for (const n of ['draggedTaskId', 'criticalRouteDefinitions']) {
    assert.match(orden.texto, new RegExp(`^  (?:let|const) ${n}\\b`, 'm'),
      `${n} no está declarado dentro del módulo`);
    assert.doesNotMatch(index, new RegExp(`^      (?:let|const) ${n}\\b`, 'm'),
      `${n} sigue declarado en el index: si además se inyecta, el módulo se queda con la foto del arranque`);
  }
  const cfg = index.match(/window\.LRPendientesOrden\?\.configurar\?\.\(\{[^}]*\}/s)[0];
  assert.doesNotMatch(cfg, /\bdraggedTaskId\b/,
    'el index inyecta draggedTaskId: el módulo recibiría null y se quedaría con él, así que soltar '
    + 'un pendiente no lo movería y no saltaría ningún error');
  // Y el muñón tampoco: un muñón de un nombre que el archivo declara lo taparía.
  assert.doesNotMatch(orden.texto, /^  let draggedTaskId = null;[\s\S]*^  let draggedTaskId/m,
    'draggedTaskId está declarado dos veces en el módulo');
});

// Los dos …Overrides sí se inyectan, y la diferencia con draggedTaskId es la razón de la tanda: a
// estos se les cambian las claves de dentro, no se les reasigna el objeto. La referencia que el
// módulo guarda sigue siendo la buena. Es lo mismo que panelKeywords en la tanda 49.
test('los dos overrides se mutan, no se reasignan', () => {
  for (const n of ['criticalRouteHeadingOverrides', 'criticalRouteResponsibleOverrides']) {
    assert.match(index, new RegExp(`^      let ${n} = `, 'm'), `${n} dejó de declararse en el index`);
    const reasignado = new RegExp(`(?<![.\\w$])${n}\\s*=[^=]`, 'g');
    const veces = (index.match(reasignado) || []).length;
    assert.strictEqual(veces, 1,
      `${n} se reasigna ${veces} veces y solo debería ser su declaración: en cuanto alguien le pone `
      + 'un objeto nuevo, la copia del módulo se queda vieja y la ruta crítica deja de guardarse');
  }
});

test('el index recupera las quince que hacen falta fuera', () => {
  // Catorce las llama el propio index; reorderTaskByDrop no, pero se la pasa a LRPendientesAgente,
  // que es quien la necesita. Esa quincuagésima es la lección de la tanda 52: un nombre que viaja a
  // otro módulo es una dependencia igual de real que una llamada.
  //
  // Eran once, y las cuatro que faltaban —topTaskManualOrder, beginTaskPointerDrag y las dos
  // setCriticalRoute…— las encontró el revisor del pull request, no estas pruebas.
  const QUINCE = ['criticalRouteColor', 'suggestedCriticalRoutes', 'criticalTaskRouteMap',
    'criticalRouteHeading', 'responsibleSummaryForTasks', 'ensureTaskManualOrder', 'hasManualOrder',
    'taskManualOrder', 'compareTasksByManualOrder', 'moveTaskWithArrow', 'reorderTaskByDrop',
    'topTaskManualOrder', 'beginTaskPointerDrag', 'setCriticalRouteHeading',
    'setCriticalRouteResponsible'];
  assert.strictEqual(QUINCE.length, 15, 'la lista de esta prueba dejó de tener quince');
  for (const n of QUINCE) {
    assert.match(index, new RegExp(`[{,]\\s*${n}\\s*[,}]`), `el index no recupera ${n}`);
    assert.match(orden.texto, new RegExp(`const api = \\{[^;]*\\b${n}\\b`),
      `${n} no sale en el api del módulo`);
  }
  // Y las CUATRO que no salen. Aquí había seis, con beginTaskPointerDrag y topTaskManualOrder
  // entre ellas, y era falso: el index llama a las dos. Esta prueba solo miraba el api, nunca las
  // llamadas, así que no verificaba nada — daba permiso. La guarda del final del archivo es la que
  // mira lo que importa; esta se queda solo para que el api no engorde sin motivo.
  const api = orden.texto.match(/^  const api = \{[^;]*\};/m)[0];
  for (const n of ['reordenarSoloLaMovida', 'taskRoutePin', 'adoptGroupFromNeighbour',
    'pinVisibleTasksToTheirGroups']) {
    const llamadas = (index.replace(/^\s*\/\/[^\n]*/gm, ' ').match(new RegExp(`(?<![.\\w$])${n}\\(`, 'g')) || []).length;
    assert.strictEqual(llamadas, 0,
      `el index llama ${llamadas} veces a ${n}: ya no es privada, hay que exportarla y recuperarla`);
    assert.doesNotMatch(api, new RegExp(`\\b${n}\\b`),
      `${n} se exporta y nadie de fuera la llama`);
  }
});

// ── La tanda 54: la pantalla de las subtareas ──────────────────────────────
//
// La aritmética de las subtareas ya vivía en subtareas.js desde la primera tanda de Pendientes.
// Lo que quedaba en el index era la capa de pantalla: el HTML de cada fila, los dos arrastres,
// los dos desplegables y el reseteo diario. Diez piezas, 830 líneas.
//
// Se eligió esta y no la PANTALLA DEL TABLERO porque se midió: el tablero pide 38 nombres del
// index —33 de ellos funciones— y estas diez piden 12. Sacar estas baja el tablero a 32, así que
// además de ser la tanda viable, deja la siguiente más barata.
const SUBTAREAS_PANTALLA = ['pendingSubtasksContent', 'beginSubtaskPointerDrag',
  'beginChecklistPointerDrag', 'openSubtaskOwnerSelect', 'resetDailySubtasks',
  'openSubtaskSyncSelect', 'restoreDeletedSubtask', 'finishInlineSubtaskEdit',
  'applySubtaskBoardSync', 'findSyncedSubtaskPartner'];

test('las diez piezas de la pantalla de subtareas están en su módulo y no en el index', () => {
  const modulo = fs.readFileSync(
    path.join(raiz, 'src/modules/lista-pendientes/subtareas-pantalla.js'), 'utf8');
  for (const n of SUBTAREAS_PANTALLA) {
    assert.match(modulo, new RegExp(`^  function ${n}\\(`, 'm'), `${n} no está en el módulo`);
    assert.doesNotMatch(index, new RegExp(`^      function ${n}\\(`, 'm'),
      `${n} volvió al index: una pantalla vive en UN sitio`);
  }
});

test('el módulo recibe del marco las doce piezas que necesita', () => {
  const modulo = fs.readFileSync(
    path.join(raiz, 'src/modules/lista-pendientes/subtareas-pantalla.js'), 'utf8');
  const cables = ['state', 'tablero', 'TASK_UPDATED_AT_INDEX', 'tasksModule', 'setEditingPresence',
    'canCurrentUserControlTask', 'showLiveActivity', 'saveTaskState', 'nextTaskStamp',
    'taskEditStamp', 'syncBoardTargets', 'ensureSyncBoardForList'];
  for (const n of cables) {
    assert.match(modulo, new RegExp(`^  let ${n}\\b`, 'm'),
      `${n} no está declarado en el módulo: configurar() lanzaría ReferenceError al arrancar`);
    assert.match(modulo, new RegExp(`if \\(deps\\.${n} !== undefined\\) ${n} = deps\\.${n};`),
      `configurar() no recoge ${n}`);
    assert.match(index, new RegExp(`window\\.LRPendientesSubtareasPantalla\\?\\.configurar[\\s\\S]{0,400}\\b${n}\\b`),
      `el index no le pasa ${n}`);
  }
});

test('las dos listas de «de aquí no se arrastra» viajaron con sus funciones', () => {
  const modulo = fs.readFileSync(
    path.join(raiz, 'src/modules/lista-pendientes/subtareas-pantalla.js'), 'utf8');
  for (const n of ['SUBTASK_DRAG_IGNORE_SELECTOR', 'CHECKLIST_DRAG_IGNORE_SELECTOR']) {
    assert.match(modulo, new RegExp(`const ${n} =`), `${n} no viajó`);
    assert.doesNotMatch(index, new RegExp(`const ${n} =`), `${n} sigue en el index, duplicado`);
  }
});

// ensureSyncBoardForList se QUEDA, y la razón está medida: llevársela arrastra createPendingTask
// —crear tareas no es asunto de la pantalla de subtareas— y syncListBoards detrás. Trece cables en
// vez de doce por una función de catorce líneas. Si alguien la mueve, que sea a sabiendas.
test('crear el tablero de una lista sigue siendo del index, y se inyecta', () => {
  assert.match(index, /^      function ensureSyncBoardForList\(/m,
    'ensureSyncBoardForList se fue: comprueba antes qué arrastra consigo, que es createPendingTask');
  assert.match(index, /window\.LRPendientesSubtareasPantalla\?\.configurar[\s\S]{0,400}ensureSyncBoardForList/,
    'el módulo la llama y el index ya no se la pasa');
});

// Lo que esta tanda NO toca, y conviene que siga sin tocarse hasta que le toque: estas diez no
// reasignan nada del index. Es justo lo que las dejó salir, y lo que separa esta tanda de la
// pantalla del tablero, que sí reasigna lastTasksRenderSignature.
test('ninguna de las diez reasigna un nombre del index', () => {
  const modulo = fs.readFileSync(
    path.join(raiz, 'src/modules/lista-pendientes/subtareas-pantalla.js'), 'utf8');
  const cuerpo = modulo.slice(modulo.indexOf('function configurar'));
  for (const n of ['state', 'tablero', 'tasksModule', 'saveTaskState', 'lastTasksRenderSignature']) {
    const reasigna = new RegExp(`^\\s{4,}${n} = (?!deps\\.)`, 'm');
    assert.doesNotMatch(cuerpo, reasigna,
      `el módulo reasigna ${n}: un let reasignado aquí no se ve en el index, y el fallo es callado`);
  }
});

// ── La tanda 55: la pantalla de agentes, entera ──────────────────────────────────────────────
// La tanda 8 se llevó el dibujo y dejó dentro lo que carga, guarda y escucha, porque llama a
// render(). Lo que la destrabó no fue agrupar nada: fue comprobar que ninguna de las trece
// reasigna un nombre del index, así que render, state y shell se pueden inyectar sin más.

test('las trece piezas de la pantalla de agentes están en su módulo y no en el index', () => {
  const modulo = fs.readFileSync(
    path.join(raiz, 'src/modules/lista-pendientes/agentes-pantalla.js'), 'utf8');
  const piezas = ['agentesModule', 'agentesWaAccion', 'agentesEscuchar', 'agentesWaCargar',
    'agentesWaRegistroCargar', 'agentesFichaCabeceraHtml', 'agentesFichaHtml', 'agentesCargarFicha',
    'agentesBorrar', 'agentesEscribir', 'agentesCargar', 'agentesWaEscribir', 'agentesMarcoHtml'];
  for (const n of piezas) {
    assert.match(modulo, new RegExp(`^  (?:async )?function ${n}\\(`, 'm'), `${n} no está en el módulo`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} sigue en el index: una pantalla vive en UN sitio`);
  }
});

test('el módulo de agentes recibe del marco las siete piezas nuevas', () => {
  const llamada = index.match(/window\.LRAgentesPantalla\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/);
  assert.ok(llamada, 'no encuentro el configurar de LRAgentesPantalla');
  for (const n of ['state', 'render', 'shell', 'motivoSinLibreria', 'preguntar', 'funcionLlamar',
    'textoDeArchivo']) {
    assert.ok(llamada[0].includes(n), `el index no le pasa ${n}`);
  }
});

// Los tres periodos del gasto solo los lee esta pantalla, así que viajan dentro en vez de ser un
// cable más. Es la única de las que el index declaraba que se fue de verdad.
test('los periodos del gasto de agentes viajaron, y no quedaron duplicados', () => {
  const modulo = fs.readFileSync(
    path.join(raiz, 'src/modules/lista-pendientes/agentes-pantalla.js'), 'utf8');
  assert.match(modulo, /const AGENTES_PERIODOS = \[7, 30, 90\];/, 'AGENTES_PERIODOS no viajó');
  assert.doesNotMatch(index, /const AGENTES_PERIODOS = /, 'AGENTES_PERIODOS sigue en el index');
});

// funcionLlamar y textoDeArchivo parecían de la pantalla y no lo son: las usan también el agente y
// la carga de archivos del índice. Se inyectan, y esta prueba fija que siguen siendo del index.
test('llamar a una función y leer un archivo siguen siendo del index, y se inyectan', () => {
  for (const n of ['funcionLlamar', 'textoDeArchivo']) {
    assert.match(index, new RegExp(`^      async function ${n}\\(`, 'm'),
      `${n} se fue al módulo, y fuera de la pantalla hay quien la llama`);
  }
});

// Lo que dejó salir a estas trece, y lo que hay que volver a comprobar si alguien añade más.
test('ninguna de las trece reasigna un nombre del index', () => {
  const modulo = fs.readFileSync(
    path.join(raiz, 'src/modules/lista-pendientes/agentes-pantalla.js'), 'utf8');
  const cuerpo = modulo.slice(modulo.indexOf('function configurar'));
  for (const n of ['state', 'render', 'shell', 'panelAgentes', 'motivoSinLibreria', 'preguntar']) {
    const reasigna = new RegExp(`^\\s{4,}${n} = (?!deps\\.)`, 'm');
    assert.doesNotMatch(cuerpo, reasigna,
      `el módulo reasigna ${n}: un let reasignado aquí no se ve en el index, y el fallo es callado`);
  }
});

// La pantalla es lo único que el index recupera de todo lo que entró, y render() la llama.
test('el index recupera la pantalla de agentes del módulo y la llama', () => {
  assert.match(index, /agentesModule, \/\/ la 55/,
    'el index no recupera agentesModule: la pestaña de Agentes se quedaría en blanco sin un error');
  assert.match(index, /agentesModule\(\)/, 'nadie llama a agentesModule desde el index');
});

// ── La tanda 56: la pantalla del tablero, la última de las trece ─────────────────────────────
// La tanda 53 dejó aquí una prueba que decía que esta pantalla no podía moverse mientras
// lastTasksRenderSignature fuera un «let» del index que tasksModule reasigna y renderTasksIfActive
// lee. Decía también: «si deja de serlo, bórrala, no la relajes». Dejó de serlo, y no por agruparlo
// en un objeto, que era lo que se esperaba: las tandas 53 y 54 se llevaron a los lectores de fuera
// —el orden del tablero y las subtareas— y con ellos el motivo. El «let» ahora viaja dentro.

const TABLERO_PIEZAS = ['tasksModule', 'handleTaskModuleClick', 'wireTaskInteractions',
  'wirePendingListControls', 'categoryTaskFormHtml', 'renderTasksIfActive', 'tasksRenderSignature',
  'escucharSalidaDeFoco', 'toggleTaskTimer', 'deleteTask', 'updatePendingTaskView',
  'openTaskBadgeSelect', 'beginInlineTaskEdit', 'finishInlineTaskEdit', 'updatePendingTaskOwner',
  'finishRouteHeadingEdit', 'finishRouteResponsibleEdit', 'finishTaskTimerDurationEdit',
  'taskMonthOptions', 'editableTaskBadgeHtml', 'setPendingTaskColor'];

const tableroPantalla = () => fs.readFileSync(
  path.join(raiz, 'src/modules/lista-pendientes/tablero-pantalla.js'), 'utf8');

test('las veintiuna piezas del tablero están en su módulo y no en el index', () => {
  const modulo = tableroPantalla();
  for (const n of TABLERO_PIEZAS) {
    assert.match(modulo, new RegExp(`^  (?:async )?function ${n}\\(`, 'm'), `${n} no está en el módulo`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} sigue en el index: una pantalla vive en UN sitio`);
  }
});

// Los tres «let» que tuvieron la pantalla dentro trece tandas. Ahora no los lee nadie de fuera, así
// que viajan. Si alguno vuelve al index, la pantalla deja de repintarse sin avisar de nada.
test('los tres «let» del repintado viajaron con la pantalla', () => {
  const modulo = tableroPantalla();
  for (const n of ['lastTasksRenderSignature', 'tasksRerenderPending', 'salidaDeFocoLista']) {
    assert.match(modulo, new RegExp(`^  let ${n} = `, 'm'), `${n} no viajó al módulo`);
    assert.doesNotMatch(index, new RegExp(`^      let ${n} = `, 'm'),
      `${n} sigue siendo un «let» del index: el módulo lo reasigna y el index no se enteraría`);
  }
});

test('el módulo del tablero recibe del marco sus dieciséis piezas', () => {
  const llamada = index.match(/window\.LRPendientesTableroPantalla\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/);
  assert.ok(llamada, 'no encuentro el configurar de LRPendientesTableroPantalla');
  for (const n of ['state', 'tablero', 'taskTimer', 'editingState', 'criticalRoutePalette',
    'TASK_COLOR_INDEX', 'showLiveActivity', 'setEditingPresence', 'saveTaskState',
    'canCurrentUserControlTask', 'updateTaskTimerDom', 'salirSuave', 'renderPresenceFromSync',
    'updateLiveActivityNotice', 'shell', 'header']) {
    assert.ok(llamada[0].includes(n), `el index no le pasa ${n}`);
  }
});

// dialogoListas viaja con la pantalla, pero LRPendientesLista lo recibe por configurar(): el index
// tiene que recuperarlo del api ANTES de pasárselo. Sin eso es un ReferenceError al cargar, que
// mata el <script> entero y deja la Suite en blanco. Lo cazó la guarda de inyecciones.
test('dialogoListas viaja, se exporta y el index lo recupera antes de repartirlo', () => {
  assert.match(tableroPantalla(), /^  const dialogoListas = \{/m, 'dialogoListas no viajó');
  assert.doesNotMatch(index, /^      const dialogoListas = \{/m, 'dialogoListas sigue en el index');
  const recupera = index.search(/window\.LRPendientesTableroPantalla \|\| \{\}; \/\/ la 56/);
  const reparte = index.search(/window\.LRPendientesLista\?\.configurar/);
  assert.ok(recupera > 0, 'el index no recupera dialogoListas del módulo');
  assert.ok(recupera < reparte,
    'el index se lo pasa a LRPendientesLista antes de recuperarlo: eso es un ReferenceError al cargar');
});

test('el index recupera del tablero los nueve nombres que usa', () => {
  const desest = index.match(/const \{[\s\S]*?\} = window\.LRPendientesTableroPantalla \|\| \{\}; \/\/ la 56/);
  assert.ok(desest, 'no encuentro la desestructuración de la 56');
  for (const n of ['dialogoListas', 'renderTasksIfActive', 'tasksModule', 'toggleTaskTimer',
    'updatePendingTaskOwner', 'taskMonthOptions', 'deleteTask', 'updatePendingTaskView',
    'setPendingTaskColor']) {
    assert.ok(desest[0].includes(n), `el index no recupera ${n}`);
  }
  assert.match(index, /tasksModule\(\)/, 'nadie llama a tasksModule desde el index');
});

// La tanda 56 puso aquí que el index tenía que LLAMAR a renderTasksIfActive. Su única llamada
// estaba dentro de applyTaskSyncPayload, y la 67 se llevó esa función a estado.js, así que el
// index ya solo la reparte. Lo que importaba no era quién la llama, sino que algo repinte el
// tablero cuando entra trabajo de otra pestaña: eso es lo que se mide ahora, y en su sitio nuevo.
test('quien repinta el tablero al entrar algo de fuera es el módulo del estado', () => {
  const estado = fs.readFileSync(
    path.join(raiz, 'src', 'modules', 'lista-pendientes', 'estado.js'), 'utf8');
  assert.match(estado, /renderTasksIfActive\(\);/,
    'nadie repinta el tablero tras aplicar lo que llega: los pendientes de otra pestaña entrarían '
    + 'en el tablero y no se verían hasta que el usuario cambiara de pestaña a mano');
  assert.match(index, /renderTasksIfActive,/,
    'el index ya no le pasa renderTasksIfActive a nadie: el módulo se queda con su valor por '
    + 'defecto, que no pinta nada, y el repintado se pierde en silencio');
});

// La tanda 56 dejó aquí dos nombres que parecían del tablero y eran de otros grupos. Los dos
// salieron después en su propia tanda: el dock del agente en la 57 y el histórico de completadas
// en la 59. Lo que esta guarda vigila ahora es que el histórico saliera ENTERO y a su archivo, no
// repartido entre el del tablero y el del agente, que es como se vuelve a enredar.
test('el histórico de completadas salió entero y a su propio archivo', () => {
  const completadas = () => fs.readFileSync(
    path.join(raiz, 'src', 'modules', 'lista-pendientes', 'completadas.js'), 'utf8');
  for (const n of ['moveTaskToCompleted', 'restoreCompletedTask', 'openCompletedTaskHistory',
    'downloadCompletedTasksTable', 'archiveCompletedTask', 'completedTaskSnapshot',
    'loadArchivedCompletedTasks', 'migrateCompletedFromTasks', 'mergeCompletedTaskHistory',
    'recoverLegacyCompletedTasks', 'completedDailySecondsForUser']) {
    assert.match(completadas(), new RegExp(`^  (?:async )?function ${n}\\(`, 'm'),
      `${n} no está en completadas.js: el histórico salió a medias`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} sigue en el index: quedó una copia y las dos se van a separar`);
    for (const otro of ['tablero-pantalla.js', 'agente-nucleo.js']) {
      const t = fs.readFileSync(path.join(raiz, 'src', 'modules', 'lista-pendientes', otro), 'utf8');
      assert.doesNotMatch(t, new RegExp(`^  (?:async )?function ${n}\\(`, 'm'),
        `${n} acabó en ${otro}: el histórico es de completadas.js`);
    }
  }
});

test('ninguna de las veintiuna reasigna un nombre del index', () => {
  const cuerpo = tableroPantalla().slice(tableroPantalla().indexOf('function configurar'));
  for (const n of ['state', 'tablero', 'taskTimer', 'shell', 'header', 'saveTaskState',
    'editingState']) {
    assert.doesNotMatch(cuerpo, new RegExp(`^\\s{4,}${n} = (?!deps\\.)`, 'm'),
      `el módulo reasigna ${n}: un let reasignado aquí no se ve en el index, y el fallo es callado`);
  }
});

// El estado de la campaña, medido y no recordado: en el index ya no queda ninguna pantalla, solo
// dos envoltorios que delegan en su módulo. Si aparece una función «xModule» nueva ahí, es una
// pantalla que volvió al archivo que el cliente personaliza, y esta prueba lo dice.
test('en el index solo quedan los dos envoltorios, no pantallas', () => {
  // wireAutomationModule queda fuera de la cuenta a propósito: no dibuja una pantalla, cablea los
  // controles de una que ya está dibujada.
  const dentro = [...index.matchAll(/^      (?:async )?function ([a-zA-Z]+Module)\(/gm)]
    .map((m) => m[1]).filter((n) => !n.startsWith('wire')).sort();
  assert.deepEqual(dentro, ['prospeccionModule', 'whatsappModule'],
    'apareció una pantalla en el index, o se fue uno de los dos envoltorios sin actualizar esto');
  const envoltorio = index.match(/^      function prospeccionModule\(\)[^]*?^      \}/m);
  assert.ok(envoltorio[0].split('\n').length <= 4,
    'prospeccionModule dejó de ser un envoltorio de una línea: si ya tiene pantalla, sácala');
});
// LA GUARDA QUE ESTA TANDA PAGÓ POR DESCUBRIR, Y LA PAGÓ EN EL PULL REQUEST
//
// La primera versión de esta tanda dejó cuatro piezas privadas que el index sigue llamando:
// topTaskManualOrder, beginTaskPointerDrag, setCriticalRouteHeading y setCriticalRouteResponsible.
// Crear o restaurar un pendiente, arrastrar una tarea y guardar el título o el responsable de una
// ruta lanzaban ReferenceError. Las 712 pruebas pasaron, las 14 mordidas se cazaron, los siete pasos
// iban en verde en CRLF y en LF, y el navegador no dijo nada porque nunca se abrió el tablero: solo
// se ejercitaron las funciones que el api sí exportaba.
//
// Lo encontró el revisor automático del pull request. Y había una prueba aquí mismo que afirmaba lo
// contrario —«las ocho que no salen: nadie de fuera las llama»—, porque solo comprobaba que no
// estuvieran en el api, no que nadie las llamara. Una prueba que mira el lado equivocado es peor que
// no tener ninguna: da permiso.
//
// Esto lo mira para TODAS las piezas movidas, de esta tanda y de las que vengan: si el index la
// llama, el módulo la exporta y el index la recupera. Es la dirección que ni check-index, ni las
// cabeceras, ni la guarda de los configurar() miraban.
test('todo lo que el index llama de un módulo, el módulo lo exporta', () => {
  const codigo = index.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/[^\n]*/gm, ' ');
  // Leer los nombres de una desestructuración con un regex por nombre no vale: el PRIMERO no lleva
  // coma delante, y cualquiera puede llevar un comentario de fin de línea justo antes. Mis dos
  // primeras versiones de esta prueba acusaron a 17 funciones que el index recupera perfectamente.
  const nombres = (bloque) => new Set(bloque.replace(/\/\/[^\n]*/g, ' ').split(',')
    .map((s) => s.trim().split(':')[0].trim()).filter(Boolean));
  const faltan = [];
  for (const m of modulos) {
    const api = m.texto.match(/^  const api = \{[^;]*\};/m);
    const global = m.texto.match(/(?:root|raiz|globalThis)\.(LR[A-Za-z]+) ?= ?api/);
    if (!api || !global) continue;
    const desest = codigo.match(new RegExp(`\\{([^}]*)\\} = window\\.${global[1]}\\b`, 's'));
    const recuperadas = desest ? nombres(desest[1]) : new Set();
    for (const d of m.texto.matchAll(/^  (?:async )?function ([A-Za-z_$][\w$]*)\(/gm)) {
      const n = d[1];
      if (n === 'configurar') continue;
      const llamadas = (codigo.match(new RegExp(`(?<![.\\w$])${n}\\(`, 'g')) || []).length;
      if (llamadas && !recuperadas.has(n)) faltan.push(`${m.archivo}: ${n} (${llamadas} llamadas en el index)`);
    }
  }
  assert.deepEqual(faltan, [],
    'el index llama a estas funciones, que viven en un módulo y no las recupera de él: cada llamada '
    + 'es un ReferenceError en cuanto el usuario toque esa parte, y no salta al cargar');
});

// ── La tanda 57: el dock del agente ───────────────────────────────────────────────────────
// La ventana flotante desde la que se habla con el agente. Se quedó seis tandas porque reasigna
// «agente», un «let» que la pantalla de agentes leía desde fuera; esa pantalla salió en la 55 y
// con ella el motivo. Fue al MISMO archivo que su núcleo, no a uno nuevo: 14 de los 24 nombres
// que usaba los declara el núcleo, y juntarlos borró nueve cables.
const nucleo = () => fs.readFileSync(
  path.join(raiz, 'src', 'modules', 'lista-pendientes', 'agente-nucleo.js'), 'utf8');

test('el dock del agente vive en el núcleo, no en el index', () => {
  for (const n of ['agentePerfil', 'agenteMesTexto', 'agenteResponsables', 'agenteAbrir', 'agenteDibujar',
    'agenteSincronizarDock', 'agenteMensajesHtml', 'agenteTurno', 'agenteResultados', 'agenteLlamar',
    'agenteEnviar', 'agenteResolver', 'agentePropuestaHtml', 'agenteIrAlAviso']) {
    assert.match(nucleo(), new RegExp(`^  (?:async )?function ${n}\\(`, 'm'),
      `${n} no está en agente-nucleo.js`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} sigue en el index: una pantalla en dos sitios es la que el cliente no puede recibir`);
  }
});

test('«agente» viaja con el dock y el index no se queda una copia', () => {
  assert.match(nucleo(), /^  let agente = agenteEstado\("tasks"\);$/m,
    'el let «agente» no está en el núcleo');
  assert.doesNotMatch(index, /^      let agente = /m,
    'el let «agente» sigue en el index: agenteSincronizarDock lo reasigna en el módulo y la copia '
    + 'del index se quedaría congelada en el agente del primer módulo que se abra');
  const api = nucleo().match(/^  const api = \{[^;]*\};/m)[0];
  assert.doesNotMatch(api, /(?<![.\w$])agente(?![\w$])/,
    'el núcleo exporta «agente»: quien lo recupere con const se queda una copia que no cambia '
    + 'al cambiar de módulo, que es justo el fallo que tuvo el dock seis tandas fuera');
});

test('«agente» se declara después de las constantes que lee al cargar', () => {
  // Se evalúa AL CARGAR el archivo: agenteEstado lee agenteEstados, y un const no se iza. Si el
  // dock quedara por encima, sería «Cannot access … before initialization» y el módulo entero
  // no se registra. Ya pasó en la cuarta tanda con otro const; ver MODULARIDAD.md.
  const t = nucleo();
  assert.ok(t.indexOf('let agente = agenteEstado') > t.indexOf('const agenteEstados'),
    'el let «agente» se evalúa antes de declararse agenteEstados: el módulo revienta al cargar');
});

test('el index ya no inyecta las nueve que ahora viven junto al núcleo', () => {
  const reparto = index.match(/window\.LRPendientesAgente\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/);
  assert.ok(reparto, 'no encuentro el reparto a LRPendientesAgente');
  for (const n of ['agentePerfil', 'agenteResponsables', 'agenteAbrir', 'agenteResolver', 'agenteTurno',
    'agenteEnviar', 'agenteIrAlAviso', 'agenteSincronizarDock', 'agenteDibujar']) {
    assert.doesNotMatch(reparto[0], new RegExp(`^        ${n},$`, 'm'),
      `el index sigue inyectando ${n}, que el núcleo ya tiene al lado: un cable de más que `
      + 'quien copie el módulo tendrá que entender para nada');
  }
});

test('el marco que el dock necesita sí se le pasa', () => {
  const reparto = index.match(/window\.LRPendientesAgente\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/)[0];
  for (const n of ['state', 'saveActiveModule', 'render']) {
    assert.match(reparto, new RegExp(`^        ${n},$`, 'm'),
      `el index no le pasa ${n} al núcleo: el dock lo usa y el muñón no se queja, así que la `
      + 'ventana del agente se queda muda sin un solo error en consola');
    assert.match(nucleo(), new RegExp(`^    if \\(deps\\.${n} !== undefined\\) ${n} = deps\\.${n};$`, 'm'),
      `el núcleo no recoge ${n} en configurar()`);
  }
});

test('el núcleo no reasigna el marco que recibe', () => {
  const cuerpo = nucleo().slice(nucleo().indexOf('function configurar'));
  for (const n of ['state', 'render', 'saveActiveModule', 'tablero', 'taskTimer']) {
    assert.doesNotMatch(cuerpo, new RegExp(`^\\s{2,}${n} = (?!deps\\.)`, 'm'),
      `el módulo reasigna ${n}: su copia cambia y la del index no, y el fallo es callado`);
  }
});

// ── La tanda 58: el agente del tablero ────────────────────────────────────────────────────
// Lo que el agente puede hacer sobre los pendientes (tasksAgenteEjecutarExtendido) y la foto del
// tablero que le pasa de contexto (tasksAgenteInforme). Fue al archivo de su núcleo, que es quien
// las llamaba: el index le inyectaba las dos, y ahora las tiene al lado.
test('el agente del tablero vive en el núcleo, no en el index', () => {
  for (const n of ['tasksAgenteInforme', 'tasksAgenteEjecutarExtendido']) {
    assert.match(nucleo(), new RegExp(`^  (?:async )?function ${n}\\(`, 'm'),
      `${n} no está en agente-nucleo.js`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} sigue en el index: es lógica de producto, y en el index es lógica que el cliente `
      + 'no puede recibir actualizada');
  }
});

test('el index ya no inyecta las dos que el núcleo tiene al lado', () => {
  const reparto = index.match(/window\.LRPendientesAgente\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/)[0];
  for (const n of ['tasksAgenteInforme', 'tasksAgenteEjecutarExtendido']) {
    assert.doesNotMatch(reparto, new RegExp(`^        ${n},$`, 'm'),
      `el index sigue inyectando ${n}, que el núcleo ya declara: el muñón ganaría a la función `
      + 'de verdad y el agente se quedaría sin contexto, sin un solo error');
  }
});

test('lo que el agente del tablero necesita del index sí se le pasa', () => {
  const reparto = index.match(/window\.LRPendientesAgente\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/)[0];
  // Las nueve que entraron con la 58. Cuatro de ellas —las del histórico— ya no viven en el
  // index desde la 59: el index las recupera de completadas.js y las sigue repartiendo igual.
  // Por eso la guarda no cambia: lo que vigila es que al agente le lleguen, no de dónde salen.
  for (const n of ['sincro', 'criticalRoutePalette', 'canCurrentUserControlTask',
    'loadArchivedCompletedTasks', 'syncBoardTargets', 'restoreCompletedTask',
    'openCompletedTaskHistory', 'downloadCompletedTasksTable', 'syncBoardFromDestino']) {
    assert.match(reparto, new RegExp(`^        ${n},$`, 'm'),
      `el index no le pasa ${n}: el muñón no se queja, así que la acción del agente devuelve `
      + 'vacío y la persona ve que «no hay nada», no un error');
    assert.match(nucleo(), new RegExp(`^    if \\(deps\\.${n} !== undefined\\) ${n} = deps\\.${n};$`, 'm'),
      `el núcleo no recoge ${n} en configurar()`);
  }
});

test('el agente del tablero no se evalúa al cargar', () => {
  // Las dos se llaman en ejecución, nunca al montar el archivo. Si alguien las moviera a un let
  // de arranque, leerían const declarados más abajo y el módulo no llegaría a registrarse.
  const t = nucleo();
  assert.doesNotMatch(t, /^  (?:const|let) \w+ = tasksAgente(?:Informe|EjecutarExtendido)\(/m,
    'alguien llama al agente del tablero al cargar el archivo: leería const que aún no existen');
});


// ---------------------------------------------------------------------------------------------
// La tanda 59: el histórico de completadas, a su propio módulo.

const completadas = () => fs.readFileSync(
  path.join(raiz, 'src', 'modules', 'lista-pendientes', 'completadas.js'), 'utf8');

test('el estado del cierre viaja con el histórico, no se queda de inyección', () => {
  // Los tres los leía SOLO este grupo, así que llevárselos dentro bajó las inyecciones de 17 a 13.
  // Si alguien los devuelve al index, vuelven los tres cables y el módulo pierde su estado propio.
  for (const n of ['cierreTarea', 'closingTaskIds', 'restoringTaskKeys', 'HISTORY_WATERMARK_KEY',
    'COMPLETED_STORAGE_KEY', 'LEGACY_COMPLETED_STORAGE_KEYS']) {
    assert.match(completadas(), new RegExp(`^  const ${n} = `, 'm'),
      `${n} no se declara en completadas.js`);
    assert.doesNotMatch(index, new RegExp(`^      const ${n} = `, 'm'),
      `${n} volvió al index: o es una copia, o el módulo lo recibe inyectado otra vez`);
  }
});

test('cierreTarea se recupera antes de repartirlo', () => {
  // El index se lleva cierreTarea del módulo Y se lo pasa a otro. Si la desestructuración quedara
  // DEBAJO del reparto, el otro módulo recibiría undefined y nadie se quejaría: el muñón es mudo.
  const recupera = index.indexOf('} = window.LRPendientesCompletadas || {}; // la 59');
  assert.ok(recupera > 0, 'el index ya no recupera nada de completadas.js');
  // El reparto, no la propia desestructuración: se busca DENTRO del bloque de configurar.
  const bloque = index.match(/\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/g)
    .find((t) => /^        cierreTarea,$/m.test(t));
  assert.ok(bloque, 'el index ya no reparte cierreTarea a nadie');
  const reparte = index.indexOf(bloque);
  assert.ok(recupera < reparte,
    'el index reparte cierreTarea antes de recuperarlo: el otro módulo recibiría undefined');
});

test('lo que el histórico necesita del index sí se le pasa', () => {
  const reparto = index.match(/window\.LRPendientesCompletadas\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/)[0];
  for (const n of ['tablero', 'state', 'taskTimer', 'sincro', 'editingState',
    'TASK_UPDATED_AT_INDEX', 'TASK_MANUAL_ORDER_INDEX', 'refreshPendingSurfaces', 'saveTaskState',
    'setEditingPresence', 'nextTaskStamp']) {
    assert.match(reparto, new RegExp(`(?:^|[ {])${n},`, 'm'),
      `el index no le pasa ${n} al histórico: el muñón no se queja y la tarea se cierra a medias`);
    assert.match(completadas(), new RegExp(`^    if \\(deps\\.${n} !== undefined\\) ${n} = deps\\.${n};$`, 'm'),
      `completadas.js no recoge ${n} en configurar()`);
  }
});

test('el histórico no se evalúa al cargar', () => {
  // Todas se llaman en ejecución. Un let de arranque aquí leería los muñones vacíos y guardaría
  // un archivo de completadas en blanco encima del de la persona.
  assert.doesNotMatch(completadas(), /^  (?:const|let) \w+ = (?:loadArchivedCompletedTasks|migrateCompletedFromTasks|recoverLegacyCompletedTasks)\(/m,
    'alguien lee el histórico al cargar el archivo: los muñones aún están vacíos');
});

// ---------------------------------------------------------------------------------------------
// La tanda 60: la sesión compartida y lo que publica, al módulo de sincronización.

const sincro60 = () => fs.readFileSync(
  path.join(raiz, 'src', 'modules', 'lista-pendientes', 'sincronizacion.js'), 'utf8');

test('la capa que habla con Supabase ya no vive en el index', () => {
  // La tanda 29 dejó estas fuera a propósito —«repintan la pantalla»— cuando las pantallas estaban
  // en el index. Hoy son módulos, así que la frontera dejó de tener sentido y se cruzó entera.
  for (const n of ['restoreSuiteAccessSession', 'recoverSharedSession', 'loadSharedPendingDb',
    'applySharedLivePayload', 'applySharedPendingRow', 'flushSharedPendingSave',
    'initTaskRealtimeSync', 'validateSharedPendingState', 'applySharedTimerPayload',
    'publishTaskSync', 'publishPresenceSync', 'publishAssignmentNotification', 'taskSyncPayload',
    'retirarCopiaDeSincronizacion', 'hasStoredSupabaseToken', 'alAbrirBaseCompartida']) {
    assert.match(sincro60(), new RegExp(`^  (?:async )?function ${n}\\(`, 'm'),
      `${n} no está en sincronizacion.js: la capa salió a medias`);
    assert.doesNotMatch(index, new RegExp(`^      (?:async )?function ${n}\\(`, 'm'),
      `${n} sigue en el index: quedó una copia y las dos se van a separar`);
  }
});

test('los seis que se reasignan viajaron dentro, no por cable', () => {
  // Un «let» inyectado y reasignado DENTRO de un módulo es el fallo más callado que hay: el módulo
  // cambia su copia y el index se queda mirando el valor viejo, sin un solo error. Por eso los seis
  // tenían que salir con el grupo, no quedarse en el index como inyección.
  for (const n of ['sharedSessionRecovery', 'sharedSessionRecoveryFailures', 'taskSyncReady',
    'taskSyncChannel', 'presenceSyncChannel', 'assignmentSyncChannel']) {
    assert.match(sincro60(), new RegExp(`^  let ${n}\\b`, 'm'),
      `${n} no se declara en sincronizacion.js`);
    assert.doesNotMatch(index, new RegExp(`^      (?:const|let) ${n}\\b`, 'm'),
      `${n} volvió al index: si se lo inyectan y el módulo lo reasigna, el index no se entera`);
    assert.doesNotMatch(sincro60(), new RegExp(`^    if \\(deps\\.${n} `, 'm'),
      `${n} vuelve a llegar por configurar(): el módulo lo reasigna, así que esa copia se pudre`);
  }
});

test('las siete que el index le pasaba ya no se le pasan', () => {
  // Ahora son funciones propias del módulo. Si alguien las dejara también en el reparto, el
  // configurar() las machacaría con lo que viniera del index: el módulo llamaría a la copia vieja.
  const reparto = index.match(/window\.LRPendientesSincronizacion\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/)[0];
  for (const n of ['applySharedPendingRow', 'applySharedLivePayload', 'applySharedTimerPayload',
    'flushSharedPendingSave', 'loadSharedPendingDb', 'recoverSharedSession', 'publishPresenceSync']) {
    assert.doesNotMatch(reparto, new RegExp(`(^|[ \n])${n},`),
      `el index sigue pasando ${n}: machacaría la función propia del módulo con un muñón`);
    assert.doesNotMatch(sincro60(), new RegExp(`^    if \\(deps\\.${n} `, 'm'),
      `sincronizacion.js sigue recogiendo ${n} en configurar()`);
  }
});

test('lo que la capa compartida necesita del index sí se le pasa', () => {
  const reparto = index.match(/window\.LRPendientesSincronizacion\?\.configurar\?\.\(\{[\s\S]*?\n      \}\);/)[0];
  for (const n of ['state', 'panelClientes', 'PRESENCE_STORAGE_KEY',
    'renderPresenceFromSync', 'ensureTaskIds', 'ensureTaskStartDates', 'persistTaskStateVersion',
    'showLiveActivity', 'updateTaskTimerDom', 'applyTaskSyncPayload', 'loadClientesPrivados',
    'loadClientesCarpetas', 'render', 'saveTaskState', 'refreshTaskStateFromStorage',
    'pruneTaskTombstones']) {
    assert.match(reparto, new RegExp(`(?:^|[ {])${n},`, 'm'),
      `el index no le pasa ${n}: el muñón no se queja y la sincronización falla en silencio`);
    assert.match(sincro60(), new RegExp(`^    if \\(deps\\.${n} !== undefined\\) ${n} = deps\\.${n};$`, 'm'),
      `sincronizacion.js no recoge ${n} en configurar()`);
  }
});

test('la capa compartida no se evalúa al cargar', () => {
  // Todas se llaman después de configurar(). Un let de arranque aquí leería los muñones vacíos y
  // se conectaría a Supabase sin sesión, o pisaría el estado guardado con uno en blanco.
  assert.doesNotMatch(sincro60(),
    /^  (?:const|let) \w+ = (?:restoreSuiteAccessSession|loadSharedPendingDb|initTaskRealtimeSync|recoverSharedSession)\(/m,
    'alguien arranca la capa compartida al cargar el archivo: los muñones aún están vacíos');
});

// La tanda 68 abrió una excepción que NO es deuda, y por eso no va en la lista de DEUDA de abajo:
// un módulo puede pedirle piezas a otros si lo hace A SABIENDAS. arranque.js necesita 23 nombres de
// seis módulos; recibirlos por configurar() obligaría al index a repartir los 23, y pedirlos al
// cargar sería un ciclo, porque lista.js depende de estado.js. Los pide al ARRANCAR, que es cuando
// todos los <script> ya pasaron.
//
// El permiso viene con deberes, y se comprueban en la prueba de más abajo: declarar qué pide, saber
// decir qué falta y lanzar un error que lo nombre. Sin los tres, el TypeError opaco de la tanda 61
// vuelve, que es justo lo que esta prueba existe para impedir. Los dos de DEUDA no cumplen ninguno.
const PIDEN_A_SABIENDAS = {
  'lista-pendientes/arranque.js': ['LRAlmacen', 'LRAcceso', 'LRPendientesEstado',
    'LRPendientesCronometro', 'LRPendientesCompletadas', 'LRPendientesLista',
    'LRPendientesSincronizacion'],
};

test('ningún módulo llama a otro módulo de la casa como global suelta', () => {
  // La tanda 61 descubrió esto en la campana: llamaba a LRPendientesGuia sin recibirlo por
  // configurar(). En el index funcionaba, porque allí todo está en el mismo window; copiado el
  // archivo a otro proyecto, la primera llamada lanzaba TypeError. Es el fallo que más
  // directamente va contra el objetivo de la campaña, que es que estos archivos se puedan copiar.
  //
  // Los dos de abajo son deuda conocida, de antes de que existiera esta prueba. Están aquí para
  // que la lista no crezca: cualquier módulo nuevo que lo haga rompe, y arreglar estos dos es
  // quitarlos de aquí.
  const DEUDA = {
    'estado-perdidas-ganancias/financial-panel.js': ['LRFinancialSources'],
    'lista-pendientes/agente-nucleo.js': ['LRPendientesCatalogo'],
  };

  const malos = [];
  for (const m of modulos) {
    const limpio = m.texto.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/[^\n]*/gm, ' ');
    const sueltas = new Set();
    for (const uso of limpio.matchAll(/(?:^|[^.\w$])(LR[A-Z][A-Za-z]*)\s*[.([]/g)) sueltas.add(uso[1]);
    // Un nombre que el módulo declara —su muñón, o una variable suya— no es una global suelta.
    for (const n of [...sueltas]) {
      if (new RegExp(`(?:let|const|var)\\s+${n}\\b`).test(limpio)) sueltas.delete(n);
    }
    const clave = `${m.modulo}/${m.archivo}`;
    for (const n of DEUDA[clave] || []) sueltas.delete(n);
    for (const n of PIDEN_A_SABIENDAS[clave] || []) sueltas.delete(n);
    for (const n of sueltas) malos.push(`${clave} llama a ${n} sin recibirlo por configurar()`);
  }
  assert.deepStrictEqual(malos, [],
    'un módulo llama a otro módulo de la casa como global suelta: funciona aquí, pero copiado a '
    + 'otro proyecto lanza TypeError en la primera llamada');
});

test('la deuda de globales sueltas sigue siendo la que dice la lista, ni una más', () => {
  // Si alguien arregla uno de los dos, esta prueba se lo dice para que lo quite de la lista: una
  // excepción que ya no hace falta es una puerta abierta.
  const DEUDA = {
    'estado-perdidas-ganancias/financial-panel.js': 'LRFinancialSources',
    'lista-pendientes/agente-nucleo.js': 'LRPendientesCatalogo',
  };
  for (const [clave, nombre] of Object.entries(DEUDA)) {
    const m = modulos.find((x) => `${x.modulo}/${x.archivo}` === clave);
    assert.ok(m, `ya no existe ${clave}: quítalo de la lista de deuda`);
    const limpio = m.texto.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/[^\n]*/gm, ' ');
    const sigue = new RegExp(`(?:^|[^.\\w$])${nombre}\\s*[.([]`, 'm').test(limpio)
      && !new RegExp(`(?:let|const|var)\\s+${nombre}\\b`).test(limpio);
    assert.ok(sigue, `${clave} ya no llama a ${nombre} suelto: quítalo de la lista de deuda`);
  }
});

test('quien pide a otros módulos a sabiendas cumple sus tres deberes', () => {
  // El permiso de PIDEN_A_SABIENDAS no es gratis. Si alguien se apunta a la lista para callar esta
  // prueba sin cumplir los deberes, rompe aquí.
  for (const [clave, globales] of Object.entries(PIDEN_A_SABIENDAS)) {
    const m = modulos.find((x) => `${x.modulo}/${x.archivo}` === clave);
    assert.ok(m, `ya no existe ${clave}: quítalo de PIDEN_A_SABIENDAS`);

    // Deber 1: decir qué pide, en un sitio que se pueda leer sin seguir el código.
    const contrato = m.texto.match(/const PIEZAS = \{[\s\S]*?\n  \};/);
    assert.ok(contrato, `${clave} no declara un PIEZAS: nadie puede saber qué le hace falta`);
    for (const g of globales) {
      assert.ok(contrato[0].includes(g + ':'),
        `${clave} pide ${g} pero no lo declara en PIEZAS: si cambia de archivo, falla por dentro`);
    }
    // Y al revés: lo que declara es lo que pide. Un PIEZAS que miente es peor que no tenerlo.
    for (const g of [...contrato[0].matchAll(/^    (LR[A-Za-z]+):/gm)].map((x) => x[1])) {
      assert.ok(globales.includes(g),
        `${clave} declara ${g} en PIEZAS pero no está en PIDEN_A_SABIENDAS: la lista se quedó corta`);
    }

    // Deber 2: saber decir qué falta, pieza por pieza y no solo «algo falla».
    assert.match(m.texto, /function piezasQueFaltan\(\) \{/,
      `${clave} no sabe decir qué le falta: el fallo saldría como un TypeError sin nombre`);

    // Deber 3: lanzarlo, no callárselo. Un return silencioso aquí deja el tablero vacío y el
    // usuario cree que perdió su trabajo.
    assert.match(m.texto, /const faltan = piezasQueFaltan\(\);[\s\S]{0,200}?throw new Error\([\s\S]{0,160}?faltan\.join/,
      `${clave} comprueba lo que falta pero no lo lanza: un fallo de instalación no se vería`);
  }
});
