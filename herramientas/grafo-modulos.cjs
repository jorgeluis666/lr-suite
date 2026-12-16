// Grafo de referencias del script en línea del index.html.
//
// Por qué existe: para saber qué se lleva un módulo al salir hay que saber qué nombres usa, y las
// expresiones regulares no sirven. Buscar por prefijo cuenta de más («acrmAvisosTimer» lleva
// «timer» y es del ACRM) y de menos («addPendingSubtask» no empieza por «task»). Esto analiza el
// JavaScript de verdad con TypeScript, que ya está en tests/calendar/node_modules.
//
//   node herramientas/grafo-modulos.cjs            resumen del grafo
//   node herramientas/grafo-modulos.cjs tasksModule  qué alcanza un módulo, y qué comparte
//
// Lo que NO resuelve, y conviene saberlo antes de fiarse: el grafo está casi todo conectado porque
// render(), shell, header y state son centros por los que cualquier módulo llega a cualquier otro.
// Hay que cortarlos para ver fronteras, y al cortarlos se cortan también los caminos de un módulo
// hacia su propio código cuando vuelve por render(). Por eso el resultado se lee como una medida de
// la forma del acoplamiento, no como una lista de qué mover.

const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
let ts;
for (const sitio of ['tests/calendar', 'tests/cobranzas', 'tests/acrm']) {
  try {
    ts = require(path.join(raiz, sitio, 'node_modules', 'typescript'));
    break;
  } catch { /* la siguiente */ }
}
if (!ts) {
  console.error('Falta TypeScript. Corre «npm ci» dentro de tests/calendar.');
  process.exit(1);
}

const lineas = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').split('\n');
const marca = (etiqueta) => lineas.map((x, n) => [x, n]).filter(([x]) => x.trim() === etiqueta).pop()[1];
const ini = marca('<script>');
const fuente = lineas.slice(ini + 1, marca('</script>')).join('\n');
const sf = ts.createSourceFile('inline.js', fuente, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

// Declaraciones de nivel superior, con su rango de líneas dentro del index.html.
const decl = new Map();
const registrar = (nombre, nodo) => {
  if (!nombre || decl.has(nombre)) return;
  decl.set(nombre, {
    a: sf.getLineAndCharacterOfPosition(nodo.getStart(sf)).line + ini + 2,
    b: sf.getLineAndCharacterOfPosition(nodo.getEnd()).line + ini + 2,
    nodo,
  });
};
for (const st of sf.statements) {
  if (ts.isFunctionDeclaration(st) && st.name) registrar(st.name.text, st);
  else if (ts.isVariableStatement(st)) {
    for (const d of st.declarationList.declarations) {
      if (ts.isIdentifier(d.name)) registrar(d.name.text, st);
    }
  }
}

// Qué nombres de nivel superior menciona cada declaración. Se descartan los que aparecen como
// nombre de propiedad (obj.render) para no confundirlos con la función render.
const usa = new Map();
for (const [nombre, {nodo}] of decl) {
  const vistos = new Set();
  (function visitar(n) {
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      const esPropiedad = (ts.isPropertyAccessExpression(p) && p.name === n)
        || (ts.isPropertyAssignment(p) && p.name === n)
        || (ts.isBindingElement(p) && p.propertyName === n);
      if (!esPropiedad && decl.has(n.text) && n.text !== nombre) vistos.add(n.text);
    }
    ts.forEachChild(n, visitar);
  })(nodo);
  usa.set(nombre, vistos);
}

const MODULOS = ['financialModule', 'keywordsModule', 'accessModule', 'utmModule', 'clientesModule',
  'gastoModule', 'agendaModule', 'acrmLeadsModule', 'prospeccionModule', 'agentesModule', 'tasksModule']
  .filter((n) => decl.has(n));
const CENTROS = ['render', 'shell', 'header', 'state'];

function alcance(raizNombre, corte) {
  const vistos = new Set([raizNombre]);
  const cola = [raizNombre];
  while (cola.length) {
    const n = cola.pop();
    if (n !== raizNombre && corte.has(n)) continue;
    for (const d of (usa.get(n) || [])) if (!vistos.has(d)) { vistos.add(d); cola.push(d); }
  }
  return vistos;
}

module.exports = {decl, usa, alcance, MODULOS, CENTROS};

if (require.main === module) {
  const pedido = process.argv[2];
  const corte = new Set([...CENTROS, ...MODULOS]);
  if (!pedido) {
    console.log(`declaraciones de nivel superior: ${decl.size}`);
    console.log(`referencias entre ellas: ${[...usa.values()].reduce((s, v) => s + v.size, 0)}`);
    console.log('\nsin cortar nada, cada módulo alcanza casi todo:');
    for (const m of MODULOS.slice(0, 3)) console.log(`  ${m.padEnd(18)} ${alcance(m, new Set()).size}`);
    console.log('\ncortando render, shell, header, state y los demás *Module:');
    for (const m of MODULOS) console.log(`  ${m.padEnd(18)} ${alcance(m, corte).size}`);
    process.exit(0);
  }
  if (!decl.has(pedido)) { console.error(`No existe «${pedido}» en el nivel superior.`); process.exit(1); }
  const P = alcance(pedido, corte);
  let lin = 0;
  for (const n of P) lin += decl.get(n).b - decl.get(n).a + 1;
  console.log(`${pedido} alcanza ${P.size} declaraciones (${lin} líneas) con los centros cortados.`);
  console.log('comparte con:');
  for (const m of MODULOS.filter((n) => n !== pedido)) {
    const comun = [...alcance(m, corte)].filter((n) => P.has(n)).length;
    if (comun) console.log(`  ${m.padEnd(18)} ${comun}`);
  }
}
