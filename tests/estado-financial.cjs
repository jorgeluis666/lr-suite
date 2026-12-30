// Lo financiero guarda su estado en un objeto, no en nueve variables sueltas.
//
// Por qué existe: nueve «let» que se reasignan tenían bloqueada la salida del panel, porque la copia
// que el index recupera por desestructuración se habría quedado congelada —el panel enseñaría el
// cierre del mes pasado y no fallaría nada—. Agruparlos en un objeto que se MUTA quitó el bloqueo.
//
// Y lo quitó del todo: en la tanda 49 salió el bloque financiero entero, panelFinancial incluido,
// así que el objeto ya no vive en el index sino dentro del módulo. Esta guarda vale igual, pero
// tiene que mirar los DOS archivos: dónde esté no importa, lo que importa es que siga siendo un
// objeto const que nadie reasigna. Por eso casi todo lo de aquí abajo acepta las dos sangrías,
// seis en el index y dos dentro del IIFE del módulo.
//
// Es la séptima agrupación: sincro, tablero, panelAgentes, panelGasto, panelAcrm, panelAgenda y
// este. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// El panel salió a su módulo y se llevó parte de lo que esta guarda vigila. Lo que se comprueba es lo
// mismo; solo hay que mirar los dos archivos.
const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules',
  'estado-perdidas-ganancias', 'financial-panel.js'), 'utf8');
const ambos = html + modulo;

const CAMPOS = ['payload', 'nexus', 'nexusStatus', 'sources', 'loaded', 'syncing', 'error',
  'modelCache', 'notice'];

function objeto() {
  const m = html.match(/^ {6}const panelFinancial = \{[^]*?^ {6}\};/m)
    || modulo.match(/^ {2}const panelFinancial = \{[^]*?^ {2}\};/m);
  assert.ok(m, 'Ya no existe «panelFinancial»: el estado financiero volvió a estar suelto');
  return m[0];
}

test('el objeto existe, con sus 9 campos y su sangría', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelFinancial: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelFinancial tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  assert.ok(/^ {6}const panelFinancial = \{/m.test(html) || /^ {2}const panelFinancial = \{/m.test(modulo),
    'panelFinancial dejó de ser const');
  const reasigna = ambos.split('\n').filter((l) => /^ {2,6}panelFinancial\s*=[^=]/.test(l)
    || /^ {2,6}(?:let|var) panelFinancial\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelFinancial entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta', () => {
  // En los dos archivos. Hoy no hay ni una: cuando el bloque entró en el módulo, el único «let
  // financial*» que allí había —el muñón de financialIndicatorRows— sobró, porque la función de
  // verdad entró con él.
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (financial[A-Z]\w*)/gm)].map((m) => m[1])
    .concat([...modulo.matchAll(/^ {2}(?:let|var) (financial[A-Z]\w*)/gm)].map((m) => m[1]));
  assert.deepStrictEqual(sueltas, [],
    `Hay estado financiero otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('las funciones financial* siguen fuera del objeto', () => {
  // Comparten prefijo con las variables y no tienen nada que ver: son el código, no el estado.
  for (const f of ['financialModel', 'financialPeriod', 'financialSyncPanel', 'financialNotices']) {
    // Seis espacios si está en el index, dos si está dentro del IIFE del módulo.
    const enElIndex = new RegExp(`^ {6}(?:async )?function ${f}\\b`, 'm').test(html);
    const enElModulo = new RegExp(`^  (?:async )?function ${f}\\b`, 'm').test(modulo);
    assert.ok(enElIndex || enElModulo,
      `${f} dejó de ser una función de nivel superior, ni en el index ni en el módulo`);
  }
});

test('no se tocó LRFinancialSources, que solo se parece', () => {
  // «financialSources» es la variable y pasó a ser panelFinancial.sources. «LRFinancialSources» es
  // el módulo de src/modules, y un renombrado por texto se lo habría llevado por delante.
  // Se usa sin «window.» delante, porque una propiedad de window es una variable global.
  // Los cuatro usos siguen estando; uno viajó al módulo con la función que lo hace. Se cuentan los dos
  // archivos a la vez, porque lo que importa es que no se perdiera ninguno por el camino.
  const usos = (ambos.match(/(?<![.\w])LRFinancialSources\.\w+\(/g) || []).length;
  assert.strictEqual(usos, 4,
    `LRFinancialSources se usa ${usos} veces y eran 4: el renombrado se lo llevó por delante`);
  assert.ok(/LRFinancialSources\.overlay\(platforms, year, panelFinancial\.nexus/.test(ambos),
    'En la llamada a overlay el módulo quedó tocado o la variable sin renombrar');
  assert.ok(!/LRPanelFinancial|LRFinancialpanelFinancial/.test(ambos),
    'El renombrado entró dentro del nombre del módulo');
});

test('el comentario de metaAdsPayload no se vino al objeto', () => {
  // Vivía entre dos declaraciones del grupo, y explica metaAdsPayload y commercialData, que no son
  // del grupo. En la novena tanda un rótulo así acabó dentro del objeto; esto lo ata.
  const o = objeto();
  assert.ok(!/Inversión mensual de Meta Ads/.test(o),
    'El comentario de metaAdsPayload acabó dentro de panelFinancial, donde no explica nada');
  const m = ambos.match(/\/\/ Inversión mensual de Meta Ads[^]*?\n( *)let metaAdsPayload/);
  assert.ok(m, 'El comentario de metaAdsPayload ya no está encima de su variable');
});

test('nadie tapa «panelFinancial» en un sitio que lo use', () => {
  // Un «const panelFinancial» local tapa al de verdad y lo que se lea debajo sale del objeto
  // equivocado, sin un solo error. El umbral de sangría es distinto en cada archivo: en el index
  // el nivel superior son seis espacios, y dentro del IIFE del módulo son dos.
  for (const [fuente, nivel] of [[html, 6], [modulo, 2]]) {
    const lineas = fuente.split('\n');
    const locales = [];
    lineas.forEach((l, i) => {
      if (new RegExp(`^\\s{${nivel + 2},}(?:const|let|var) panelFinancial\\b`).test(l)) locales.push(i);
    });
    for (const i of locales) {
      let fin = i;
      while (fin < lineas.length - 1 && !new RegExp(`^ {${nivel}}\\S`).test(lineas[fin + 1])) fin += 1;
      const dentro = lineas.slice(i, fin + 1).filter((l) => /panelFinancial\.\w+/.test(l));
      assert.deepStrictEqual(dentro, [],
        `Hay un «panelFinancial» local en la línea ${i + 1} y debajo se usa: se lee el objeto equivocado`);
    }
  }
});
