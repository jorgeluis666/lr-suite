// Que la lista de dependencias de cada módulo siga diciendo la verdad.
//
// Un módulo de esta casa usa nombres que no declara ni recibe por configurar(). Funcionan porque el
// index.html los declara con «const» al desestructurar los módulos: un const de nivel superior no se
// cuelga de window, pero vive en el ámbito global léxico, y la cadena de ámbitos del IIFE de cada
// módulo llega hasta ahí. Por eso el acoplamiento es invisible: no hay import, no hay parámetro, y
// window.loQueSea da undefined aunque el nombre exista.
//
// Esa lista escrita en la cabecera es lo único que dice qué hace falta para llevarse el archivo a
// otro proyecto. Una lista que envejece es peor que no tenerla, porque se la cree alguien. De ahí
// esta guarda: compara la cabecera con lo que el AST encuentra hoy, en los dos sentidos.
//
// Vive en tests/dependencias/ y NO en tests/, a propósito: necesita typescript, que se instala en el
// paso del CI de tests/calendar, después del primer «node --test tests/*.cjs». En tests/ se ejecutaría
// antes de que exista y fallaría por no encontrarlo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..', '..');
const ts = require(path.join(RAIZ, 'tests', 'calendar', 'node_modules', 'typescript'));

// Lo que da el navegador, más lo del patrón UMD: no son dependencias del proyecto.
const DEL_ENTORNO = new Set(('window document console setTimeout clearTimeout setInterval clearInterval '
  + 'requestAnimationFrame cancelAnimationFrame fetch localStorage sessionStorage navigator location history '
  + 'alert confirm prompt Math JSON Object Array String Number Boolean Date RegExp Error TypeError Promise Map '
  + 'Set WeakMap WeakSet Symbol Proxy Reflect parseInt parseFloat isNaN isFinite encodeURIComponent '
  + 'decodeURIComponent encodeURI decodeURI btoa atob structuredClone crypto Intl URL URLSearchParams FormData '
  + 'Blob File FileReader Image Audio CustomEvent Event AbortController IntersectionObserver MutationObserver '
  + 'ResizeObserver getComputedStyle matchMedia BroadcastChannel globalThis undefined NaN Infinity arguments Function Uint8Array '
  + 'ArrayBuffer TextEncoder TextDecoder performance queueMicrotask DOMParser XMLHttpRequest Node Element '
  + 'HTMLElement CSS Notification indexedDB IDBKeyRange ClipboardItem Option Range Selection AudioContext '
  + 'MediaRecorder SpeechRecognition webkitSpeechRecognition ResizeObserverEntry '
  + 'module exports require process').split(' '));

function archivos() {
  const fuera = [];
  const dirs = ['src/core', ...fs.readdirSync(path.join(RAIZ, 'src', 'modules')).map((x) => 'src/modules/' + x)];
  for (const d of dirs) {
    const p = path.join(RAIZ, d);
    if (!fs.statSync(p).isDirectory()) continue;
    for (const f of fs.readdirSync(p).sort()) if (f.endsWith('.js')) fuera.push(d + '/' + f);
  }
  // Solo los que el index.html carga de verdad. Esta lista habla del ámbito global léxico del
  // index: un archivo que el index no carga no lo tiene, y escribirle que sus nombres «llegan del
  // index» sería mentira. Hoy deja fuera metricool-analysis/, que está apartado esperando volver
  // al <script> principal, y recovery.js y reset-page.js, que viven en recuperar.html. Esos dos
  // son, no por casualidad, los únicos módulos sin una sola dependencia implícita: en su página
  // no hay un script gigante del que pescar nombres.
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const carga = new Set([...html.matchAll(/<script src="\.\/(src\/[^"?]+)/g)].map((m) => m[1]));
  return fuera.filter((f) => carga.has(f));
}

function leer(rel) {
  const src = fs.readFileSync(path.join(RAIZ, rel), 'utf8');
  return {src, sf: ts.createSourceFile('m.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)};
}

// Los nombres que el módulo usa y no declara ni recibe.
function sueltas(rel) {
  const {src, sf} = leer(rel);
  const recibe = new Set([...src.matchAll(/if \(deps\.(\w+)(?: !== undefined)?\)/g)].map((m) => m[1]));
  const declara = new Set();
  (function anda(n) {
    const pon = (nom) => {
      if (!nom) return;
      if (ts.isIdentifier(nom)) declara.add(nom.text);
      else if (ts.isObjectBindingPattern(nom) || ts.isArrayBindingPattern(nom)) for (const e of nom.elements) pon(e.name);
    };
    if (ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) pon(n.name);
    if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isFunctionExpression(n)) && n.name) declara.add(n.name.text);
    if (ts.isCatchClause(n) && n.variableDeclaration) pon(n.variableDeclaration.name);
    ts.forEachChild(n, anda);
  })(sf);

  const usa = new Set();
  (function lee(n) {
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      let es = true;
      if (p && ts.isPropertyAccessExpression(p) && p.name === n) es = false;
      if (p && ts.isPropertyAssignment(p) && p.name === n) es = false;
      if (p && ts.isMethodDeclaration(p) && p.name === n) es = false;
      // {X: y} = o — «X» es el nombre de la propiedad, no una lectura. Sin esto, la guarda
      // inventa dependencias que no existen: así aparecieron «errors» y «data» al escribirla.
      if (p && ts.isBindingElement(p) && (p.propertyName === n || p.name === n)) es = false;
      if (p && (ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isParameter(p)
        || ts.isClassDeclaration(p)) && p.name === n) es = false;
      if (es) usa.add(n.text);
    }
    ts.forEachChild(n, lee);
  })(sf);

  return [...usa].filter((k) => !declara.has(k) && !recibe.has(k) && !DEL_ENTORNO.has(k)
    && !/^(root|global|api|deps)$/.test(k)).sort();
}

// Dónde empieza el bloque de verdad. Se busca la LÍNEA entera y no la palabra suelta, porque dos
// cabeceras la mencionan antes en prosa («la lista va más abajo, bajo DEPENDENCIAS IMPLÍCITAS») y
// cortar por la primera aparición del texto dejaba la lista vacía y acusaba al módulo de no
// escribir nada. Una marca que también aparece en la prosa no es una marca.
function marca(src) {
  // «[ \t]» y no «\s»: \s incluye el salto de línea, así que «^\s*» en modo multilínea empieza a
  // casar en la línea ANTERIOR y el índice que devuelve cae antes del principio real. Cortando por
  // ahí, la primera línea del trozo queda vacía y el bucle de abajo rompe en la primera vuelta.
  const m = src.match(/^[ \t]*\/\/ DEPENDENCIAS IMPLÍCITAS —/m);
  return m ? m.index : -1;
}

// Los nombres escritos en el bloque de la cabecera.
function enLaCabecera(rel) {
  const src = fs.readFileSync(path.join(RAIZ, rel), 'utf8');
  const i = marca(src);
  if (i < 0) return null;
  // Desde el PRINCIPIO de esa línea, no desde la palabra: cortando en la palabra, la primera
  // línea del trozo ya no empieza por «//» y el bucle de abajo sale en la primera vuelta,
  // dejando la lista vacía y acusando a todos los módulos de no escribir nada.
  // Se parte por /\r?\n/ y no por '\r\n': en disco estos archivos son CRLF, pero el CI corre en
  // Linux y git entrega LF en el checkout, así que allí '\r\n' no parte nada, la cabecera queda
  // como UNA sola línea y la guarda acusa a los diecinueve módulos de no escribir ninguna lista.
  // Pasaba en local y fallaba en el CI, que es la peor forma de equivocarse.
  const lineas = src.slice(src.lastIndexOf('\n', i) + 1).split(/\r?\n/);
  const fuera = new Set();
  let globalEntero = false;
  for (const l of lineas) {
    if (!/^\s*\/\//.test(l)) break;
    if (l.includes('objeto global entero')) { globalEntero = true; continue; }
    if (l.includes('declara el propio index')) globalEntero = false;
    // Solo las líneas de la lista: las que van sangradas bajo un módulo o tras «//   ».
    const m = l.match(/^\s*\/\/\s{3,}(.*)$/);
    if (!m) continue;
    // Se sacan TODOS los identificadores de la línea, no se parte por comas: una línea de la
    // lista empieza por el nombre del módulo y sigue con los suyos separados por espacios
    // («//   LRFormato    escapeHtml (23 veces), normalizeText»), así que partir por comas deja
    // «LRFormato    escapeHtml» pegado en un solo trozo y la guarda no reconoce ninguno.
    // «1 vez» en singular es tan válido como «23 veces», y si no se descarta aquí la guarda lee
    // «vez» como una dependencia más. Pasó en la tanda 55, con monthLabelFor.
    const nombres = [...m[1].replace(/\(\d+ (?:veces|vez)\)/g, ' ').matchAll(/[A-Za-z_$][\w$]*/g)].map((x) => x[0]);
    // Y en una línea de grupo ese primer LR* es la ETIQUETA del módulo de origen, no una
    // dependencia: hay que saltarlo. Pero bajo «usa el objeto global entero» el LR* SÍ es la
    // dependencia. Sin distinguir los dos casos, la guarda acusa de sobrar a todos los módulos
    // de origen, o se deja fuera los globales enteros. Falló de las dos maneras al escribirla.
    const esEtiqueta = nombres.length && /^LR[A-Z]/.test(nombres[0]) && !globalEntero;
    for (const n of nombres.slice(esEtiqueta ? 1 : 0)) fuera.add(n);
  }
  return fuera;
}

const CON_LISTA = archivos().filter((r) => sueltas(r).length);

test('todo módulo con dependencias implícitas las lleva escritas en su cabecera', () => {
  const sin = CON_LISTA.filter((r) => enLaCabecera(r) === null);
  assert.deepStrictEqual(sin, [],
    'Estos módulos usan nombres que no declaran ni reciben, y no lo dicen en su cabecera');
});

test('la cabecera no se deja ninguna dependencia fuera', () => {
  const fallos = [];
  for (const rel of CON_LISTA) {
    const escritas = enLaCabecera(rel);
    if (!escritas) continue;
    const faltan = sueltas(rel).filter((n) => !escritas.has(n));
    if (faltan.length) fallos.push(`${rel}: faltan ${faltan.join(', ')}`);
  }
  assert.deepStrictEqual(fallos, [],
    'La cabecera se quedó corta: hay dependencias nuevas sin apuntar');
});

test('la cabecera no nombra dependencias que ya no existen', () => {
  // El sentido que se olvida. Sin esto una lista crece y nunca adelgaza, y acaba mandando a
  // llevarse módulos que ya no hacen falta.
  const fallos = [];
  for (const rel of CON_LISTA) {
    const escritas = enLaCabecera(rel);
    if (!escritas) continue;
    const hoy = new Set(sueltas(rel));
    const sobran = [...escritas].filter((n) => !hoy.has(n));
    if (sobran.length) fallos.push(`${rel}: sobran ${sobran.join(', ')}`);
  }
  assert.deepStrictEqual(fallos, [],
    'La cabecera nombra dependencias que el archivo ya no usa');
});

test('la cuenta que anuncia la cabecera es la de verdad', () => {
  const fallos = [];
  for (const rel of CON_LISTA) {
    const src = fs.readFileSync(path.join(RAIZ, rel), 'utf8');
    const m = src.match(/DEPENDENCIAS IMPLÍCITAS — (\d+) nombres/);
    if (!m) continue;
    const dice = Number(m[1]);
    const hay = sueltas(rel).length;
    if (dice !== hay) fallos.push(`${rel}: dice ${dice} y son ${hay}`);
  }
  assert.deepStrictEqual(fallos, [], 'Una cifra que no cuadra es una cabecera que nadie actualizó');
});

test('la cabecera va dentro del IIFE, no encima del archivo', () => {
  // Fuera del IIFE se pierde al copiar el archivo con su primera línea, que es justo cuando hace
  // falta. La casa ya pide lo mismo para la cabecera general en tests/pendientes-modulos.cjs.
  const fallos = [];
  for (const rel of CON_LISTA) {
    const src = fs.readFileSync(path.join(RAIZ, rel), 'utf8');
    const i = marca(src);
    if (i < 0) continue;
    const abre = src.indexOf('(function');
    if (abre < 0 || i < abre) fallos.push(rel);
  }
  assert.deepStrictEqual(fallos, [], 'La lista tiene que ir dentro del IIFE');
});
