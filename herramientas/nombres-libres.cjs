// ¿Qué nombres usa un módulo sin tenerlos? Los que no declara, no recibe y no son del navegador.
//
// Por qué existe: la medición anterior daba por «ya fuera» cualquier nombre que apareciera
// declarado en otro módulo de la carpeta —y los muñones de las inyecciones de OTRO módulo cuentan
// como declaración—. Un muñón de subtareas.js no está disponible en operaciones.js. Esto lo caza.
const fs = require('node:fs');
const path = require('node:path');
let ts;
for (const sitio of ['tests/calendar', 'tests/cobranzas', 'tests/acrm']) {
  try { ts = require(path.join(__dirname, '..', sitio, 'node_modules', 'typescript')); break; } catch { /* la siguiente */ }
}
if (!ts) { console.error('Falta TypeScript. Corre «npm ci» dentro de tests/calendar.'); process.exit(1); }

const archivo = process.argv[2];
const src = fs.readFileSync(archivo, 'utf8');
const sf = ts.createSourceFile('m.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

const GLOBALES = new Set(['window', 'document', 'console', 'Math', 'JSON', 'Date', 'Object', 'Array',
  'String', 'Number', 'Boolean', 'Set', 'Map', 'Promise', 'RegExp', 'Error', 'globalThis', 'module',
  'require', 'parseInt', 'parseFloat', 'isNaN', 'setTimeout', 'clearTimeout', 'setInterval',
  'clearInterval', 'encodeURIComponent', 'decodeURIComponent', 'localStorage', 'navigator',
  'undefined', 'NaN', 'Infinity', 'crypto', 'fetch', 'alert', 'confirm', 'prompt', 'Intl',
  'requestAnimationFrame', 'cancelAnimationFrame', 'structuredClone', 'root', 'api', 'deps',
  'arguments', 'this', 'Symbol', 'WeakMap', 'Int32Array', 'Uint8Array', 'TextEncoder', 'btoa', 'atob',
  'performance', 'URL', 'Blob', 'FileReader', 'DOMParser', 'MutationObserver', 'CustomEvent', 'Event']);

// Todo lo que el módulo declara en cualquier ámbito, más parámetros y variables locales.
const declarados = new Set();
(function recoge(n) {
  if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) && n.name) declarados.add(n.name.text);
  if (ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) {
    const añade = (b) => {
      if (ts.isIdentifier(b)) declarados.add(b.text);
      else if (ts.isObjectBindingPattern(b) || ts.isArrayBindingPattern(b)) {
        for (const e of b.elements) if (e.name) añade(e.name);
      }
    };
    if (n.name) añade(n.name);
  }
  if (ts.isFunctionExpression(n) && n.name) declarados.add(n.name.text);
  ts.forEachChild(n, recoge);
})(sf);

// Los identificadores que se leen de verdad (no propiedades, no claves de objeto).
const libres = new Map();
(function busca(n) {
  if (ts.isIdentifier(n)) {
    const p = n.parent;
    const esPropiedad = (ts.isPropertyAccessExpression(p) && p.name === n)
      || (ts.isPropertyAssignment(p) && p.name === n)
      || ts.isPropertySignature(p)
      || (ts.isMethodDeclaration(p) && p.name === n)
      || (ts.isBindingElement(p) && p.propertyName === n);
    if (!esPropiedad && !declarados.has(n.text) && !GLOBALES.has(n.text)) {
      const linea = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      if (!libres.has(n.text)) libres.set(n.text, []);
      libres.get(n.text).push(linea);
    }
  }
  ts.forEachChild(n, busca);
})(sf);

console.log('  nombres que usa sin tenerlos:', libres.size);
for (const [k, v] of [...libres].sort((a, b) => b[1].length - a[1].length)) {
  console.log('   ', String(v.length).padStart(3), k.padEnd(32), 'línea ' + v[0]);
}
