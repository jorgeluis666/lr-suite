// Lo que ata el objeto de estado de keywords, para que lo que costó agruparlo no se deshaga solo.
//
// El estado de keywords eran seis «let» sueltos de nivel superior, y mientras lo fueran su pantalla
// no podía salir del index.html: un «let» que el index reasigna no puede viajar a un módulo, porque
// el index lo recupera con una desestructuración y eso es una FOTO. No falla nada; enseña datos
// viejos. Agrupados en un objeto, la foto copia la REFERENCIA y los dos lados ven lo mismo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// La pantalla se fue a src/modules/analisis-palabras-clave/pantalla.js en la vigesimotercera tanda, y
// el objeto con ella. Las ocho pruebas de abajo siguen escritas contra la sangría del index (seis
// espacios), así que el módulo se pega RE-SANGRADO de dos a seis y ninguna cambia de idea.
//
// Del módulo se recorta el ANDAMIAJE —los muñones y configurar()—, y no por limpieza: un muñón
// re-sangrado de dos a seis espacios casa igual que una declaración de nivel superior del index, y la
// prueba de «ninguno volvió a declararse suelto» lo contaría como estado suelto otra vez, fallando por
// un falso positivo. Un muñón de inyección no es estado.
//
// El ejemplo era «let keywordsModule = () => {}», que la tanda 46 se llevó: la pantalla entró en el
// módulo y dejó de ser una inyección. Ahora los muñones son «let shell» y «let header», y el riesgo
// es MAYOR que antes, no menor: shell y header sí son funciones de nivel superior del index, así que
// sin este recorte el choque no sería hipotético.
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const modulo = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'analisis-palabras-clave', 'pantalla.js'), 'utf8');
const iConf = modulo.indexOf('function configurar(deps) {');
assert.ok(iConf > 0, 'el módulo ya no tiene configurar(): revisa este recorte');
// Sin dar por hecho el final de línea. Buscaba el texto «\n  }\n» a pelo y eso era una trampa con
// fecha: cuando se escribió, el módulo recién salido tenía el andamiaje en LF y los cuerpos copiados
// en CRLF, así que casaba. Viniendo de un checkout, git lo entrega entero en CRLF en Windows —y en
// LF en Linux—, de modo que esta prueba pasaba en el CI y reventaba en la máquina de casa, con el
// archivo del repositorio intacto. Sexta mordida del CRLF.
const mCuerpo = /\r?\n {2}\}\r?\n/.exec(modulo.slice(iConf));
assert.ok(mCuerpo, 'no encuentro el cierre de configurar(): revisa este recorte');
const iCuerpo = iConf + mCuerpo.index;
const html = indexHtml + modulo.slice(iCuerpo).replace(/^ {2}/gm, ' '.repeat(6));

test('panelKeywords existe con sus seis campos', () => {
  const m = html.match(/^ {6}const panelKeywords = \{\r?\n([^]*?)^ {6}\};/m);
  assert.ok(m, 'panelKeywords dejó de ser un objeto de nivel superior');
  const campos = [...m[1].matchAll(/^ {8}(\w+):/gm)].map((x) => x[1]);
  assert.deepStrictEqual(campos,
    ['model', 'status', 'statusError', 'statusPromise', 'marcas', 'prefs'],
    'Cambiaron los campos de panelKeywords: ' + campos.join(', '));
});

test('es un const y nadie lo reasigna entero', () => {
  // Si alguien lo reasignara, la referencia dejaría de ser la misma y volveríamos al problema de la
  // foto, pero en silencio: el módulo seguiría viendo el objeto viejo.
  assert.ok(/^ {6}const panelKeywords = \{/m.test(html), 'panelKeywords ya no es const');
  const reasignan = html.split('\n')
    .filter((l) => /(?<![.\w])panelKeywords\s*=[^=]/.test(l))
    .filter((l) => !/^\s*(?:\/\/|const |let |var )/.test(l));
  assert.deepStrictEqual(reasignan, [],
    'Alguien reasigna panelKeywords entero: ' + reasignan.map((l) => l.trim()).join(' | '));
});

test('ninguno de los seis volvió a declararse suelto', () => {
  // El agrupador solo mira «let». Un «let keywordsModel» nuevo volvería a bloquear la salida.
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (keywords[A-Z]\w*)/gm)].map((x) => x[1]);
  assert.deepStrictEqual(sueltas, [],
    'Hay estado de keywords otra vez suelto, y eso vuelve a bloquear su salida: ' + sueltas.join(', '));
});

test('prefs sigue llamando a readKeywordsPrefs, que se iza y lee una clave de arriba', () => {
  // Este es el punto fino. El objeto va en el hueco de la primera declaración, y ahí llama a
  // readKeywordsPrefs(). Vale por dos razones que hay que mantener las dos:
  //
  //   1. readKeywordsPrefs es «function» declarada, así que SE IZA: da igual que esté 85 líneas más
  //      abajo. Si alguien la pasa a «const readKeywordsPrefs = () => …», revienta al cargar.
  //   2. su cuerpo lee KEYWORDS_PREFS_KEY, que es un «const» y NO se iza. Está por encima del
  //      objeto, así que al llamarla ya existe. Si bajara, también revienta al cargar.
  //
  // Las dos fallan igual: ReferenceError al abrir la página, con la pantalla en blanco.
  assert.ok(/^ {8}prefs: readKeywordsPrefs\(\),/m.test(html),
    'prefs dejó de llamar a readKeywordsPrefs');
  assert.ok(/^ {6}function readKeywordsPrefs\(\)/m.test(html),
    'readKeywordsPrefs dejó de ser una «function» declarada, y entonces no se iza');
  const lineas = html.split('\n');
  const clave = lineas.findIndex((l) => /^ {6}const KEYWORDS_PREFS_KEY\b/.test(l));
  const objeto = lineas.findIndex((l) => /^ {6}const panelKeywords = \{/.test(l));
  assert.ok(clave >= 0 && objeto >= 0, 'no encuentro KEYWORDS_PREFS_KEY o panelKeywords');
  assert.ok(clave < objeto,
    `KEYWORDS_PREFS_KEY está en la línea ${clave + 1} y el objeto en la ${objeto + 1}: `
    + 'readKeywordsPrefs() se llama al crear el objeto y la leería antes de existir');
});

test('el const que quedó en medio no lo necesita nadie al nacer', () => {
  // keywordsBrands es un «const» que vivía ENTRE las declaraciones del grupo, igual que pasó en
  // clientes. Aquí no estorbó porque ningún valor inicial lo nombra: si alguno pasara a usarlo, el
  // objeto tendría que bajar por debajo con «--en».
  const m = html.match(/^ {6}const panelKeywords = \{\r?\n([^]*?)^ {6}\};/m);
  assert.ok(m, 'no encuentro el objeto');
  // Los tres puntos del spread se quitan antes de mirar. «...keywordsBrands» lleva un punto justo
  // delante, así que un lookbehind que descarta el punto —para no confundir «x.keywordsBrands» con
  // el nombre suelto— lo deja pasar también a él. Es el mismo tropiezo de los puntos del spread que
  // dio un falso positivo en la tanda de clientes; aquí daba un falso NEGATIVO, que es peor: la
  // mordida pasaba y la guarda callaba.
  const cuerpo = m[1].replace(/\.\.\./g, ' ');
  assert.ok(!/(?<![.\w])keywordsBrands(?![\w$])/.test(cuerpo),
    'Un valor inicial de panelKeywords nombra keywordsBrands, que se declara DEBAJO: '
    + 'hay que mover el objeto con «--en» o reventará al cargar');
});

test('las funciones y las constantes de keywords siguen fuera del objeto', () => {
  // Comparten prefijo y no son estado. Si alguna cayera dentro, dejaría de poder salir al módulo
  // como función de nivel superior.
  for (const f of ['readKeywordsPrefs', 'saveKeywordsPrefs', 'keywordsBrandState']) {
    assert.ok(new RegExp(`^ {6}(?:async )?function ${f}\\b`, 'm').test(html),
      `${f} dejó de ser una función de nivel superior`);
  }
  const constantes = (html.match(/^ {6}const KEYWORDS?\w*/gm) || []).length;
  assert.ok(constantes >= 5, `Quedan ${constantes} constantes KEYWORD* y había media docena`);
});

test('las vecinas que solo se parecen siguen como estaban', () => {
  // keywordsBrands es un Map que se MUTA, nunca se reasigna, así que no hacía falta agruparlo: una
  // foto de él ve lo mismo que el original. keywordsAgencyLoad vive en otro sitio y no es del grupo.
  assert.ok(/^ {6}const keywordsBrands = new Map\(/m.test(html),
    'keywordsBrands dejó de ser un const con un Map');
  const reasignan = html.split('\n')
    .filter((l) => /(?<![.\w])keywordsBrands\s*=[^=]/.test(l))
    .filter((l) => !/^\s*(?:\/\/|const |let |var )/.test(l));
  assert.deepStrictEqual(reasignan, [],
    'Alguien reasigna keywordsBrands entero, y entonces sí tendría que entrar en el objeto: '
    + reasignan.map((l) => l.trim()).join(' | '));
});

test('nadie tapa panelKeywords con una variable local', () => {
  const tapan = html.split('\n')
    .filter((l) => /^\s+(?:let|const|var|function)\s+panelKeywords\b/.test(l))
    .filter((l) => !/^ {6}const panelKeywords = \{/.test(l));
  assert.deepStrictEqual(tapan, [],
    'Algo tapa panelKeywords en un ámbito interior: ' + tapan.map((l) => l.trim()).join(' | '));
});
