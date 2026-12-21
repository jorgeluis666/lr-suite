// ¿Qué se lleva una tanda, y a qué precio?
//
// Dado un grupo de declaraciones del script en línea, aplica los TRES cortes que hacen falta para
// que el grupo pueda salir del index.html sin romper nada, y dice cuánto se lleva, cuánto hay que
// inyectarle y cuánto tiene que recuperar el index.
//
//   node herramientas/cerrar-grupo.cjs '^agentes'
//   node herramientas/cerrar-grupo.cjs '^(agente[A-Z]|AGENTE_|tasksAgente)'
//
// Sin argumento, el grupo es todo lo que toca el tablero de Pendientes.
//
// ── Los tres cortes ───────────────────────────────────────────────────────────────────────────
//
// Los dos primeros miran lo que una declaración LEE:
//
//   1. Lo que repinta está atado al marco. Si llama a render, shell, state o a un módulo de la
//      pantalla, se queda: sacarlo arrastraría el marco entero.
//   2. Lo que lee un «let» que el index reasigna se queda. Una copia inyectada se congela en el
//      valor que tenía al arrancar, y eso no lo caza ninguna prueba de texto.
//
// El tercero mira lo que una declaración ES, y es el que más caro sale olvidar:
//
//   3. Un «let» que alguien reasigna NO puede salir si el index lo recupera por desestructuración.
//      El index hace «const {x} = window.LRModulo», y eso es una foto: si el módulo reasigna su x,
//      el index sigue viendo la de antes. No falla nada; enseña datos viejos.
//
// El tercero cambia las conclusiones. La pantalla de agentes parecía la mejor extracción del
// proyecto —1.728 líneas por solo diez inyecciones— y estuvo bloqueada hasta que sus 41 «let» de
// estado pasaron a ser el objeto «panelAgentes». Ver MODULARIDAD.md.
//
// ── Lo que NO resuelve ────────────────────────────────────────────────────────────────────────
//
// El grafo mira las referencias DENTRO de otras declaraciones. Una llamada suelta de nivel superior
// —«alAbrirBaseCompartida(() => agenteResumenDiarioInstalar())»— no está dentro de ninguna y no se
// ve aquí. De eso se encarga la guarda de tests/pendientes-modulos.cjs, que ata el otro lado: todo
// lo que el index siga llamando lo tiene que recuperar.
//
// Y el filtro por nombre cuela: «Timer» cogía siete cronómetros ajenos. Mira siempre la lista.

const path = require('node:path');
const fs = require('node:fs');

const raiz = path.join(__dirname, '..');
const semilla = process.argv[2] ? new RegExp(process.argv[2]) : null;
const {decl, usa} = require(path.join(raiz, 'herramientas', 'grafo-modulos.cjs'));
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');

// Lo que ya salió: lo declara un módulo Y ya no lo declara el index. Los muñones de las inyecciones
// de otro módulo («let findPendingTaskById = () => …») llevan el mismo nombre y no cuentan: creerlos
// costó el fallo del 17 de diciembre.
// Todas las familias, no solo Pendientes: los del ACRM viven en prospeccion, los de cobranzas en la
// suya. Mirar una sola carpeta hacía contar como inyección algo que ya es un global.
const modulos = path.join(raiz, 'src', 'modules');
const yaFuera = new Set();
for (const d of fs.readdirSync(modulos)) {
  const carpeta = path.join(modulos, d);
  if (!fs.statSync(carpeta).isDirectory()) continue;
  for (const f of fs.readdirSync(carpeta).filter((x) => x.endsWith('.js'))) {
    const t = fs.readFileSync(path.join(carpeta, f), 'utf8');
    for (const m of t.matchAll(/^  (?:async )?(?:function|const|let|var) (\w+)/gm)) {
      if (!new RegExp(`^ {6}(?:async )?(?:function|const|let|var) ${m[1]}\\b`, 'm').test(html)) yaFuera.add(m[1]);
    }
  }
}

const MARCO = new Set(['render', 'shell', 'header', 'state', 'tasksModule', 'renderTasksIfActive',
  'agenteUI', 'renderPresenceFromSync', 'clientesModule', 'gastoModule', 'acrmModule',
  'renderTasks', 'renderApp']);

// Los «let» de nivel superior que alguien reasigna.
const VIVAS = new Set();
for (const d of decl.keys()) {
  if (!new RegExp(`^ {6}let ${d}\\b`, 'm').test(html)) continue;
  const esc = html.match(new RegExp(`(^|[^.\\w])${d}\\s*(=[^=]|\\+\\+|--|\\+=|-=)`, 'g')) || [];
  if (esc.length > 1) VIVAS.add(d); // >1 porque la propia declaración cuenta
}

const cuerpoDe = (d) => {
  const n = decl.get(d).nodo;
  const src = n.getSourceFile().text;
  return src.slice(n.getStart(n.getSourceFile()), n.end);
};
const lineasDe = (d) => cuerpoDe(d).split('\n').length;

const grupo = new Set();
for (const d of decl.keys()) {
  if (yaFuera.has(d)) continue;
  if (semilla ? semilla.test(d) : /\btablero\.(tareas|completadas)\b/.test(cuerpoDe(d))) grupo.add(d);
}
const semillaN = grupo.size;

// Cortes 1 y 2, hasta que no se mueva nada.
const expulsadas = [];
for (let v = 0; v < 50; v += 1) {
  let q = false;
  for (const d of [...grupo]) {
    const refs = [...(usa.get(d) || [])].filter((r) => r !== d);
    const malos = [...refs.filter((r) => MARCO.has(r) && !grupo.has(r)).map((x) => x + ' (marco)'),
      ...refs.filter((r) => VIVAS.has(r) && !grupo.has(r)).map((x) => x + ' (let vivo)')];
    if (malos.length) { grupo.delete(d); expulsadas.push([d, malos.join(', ')]); q = true; }
  }
  if (!q) break;
}

const faltan = new Map();
for (const d of grupo) {
  for (const r of usa.get(d) || []) {
    if (grupo.has(r) || yaFuera.has(r) || !decl.has(r) || r === d) continue;
    faltan.set(r, (faltan.get(r) || 0) + 1);
  }
}
const recupera = new Set();
for (const [d, refs] of usa) {
  if (grupo.has(d) || yaFuera.has(d)) continue;
  for (const r of refs) if (grupo.has(r)) recupera.add(r);
}

// Y lo que el grafo no ve. «usa» va de declaración a lo que nombra, así que una sentencia suelta de
// nivel superior no está en el mapa. La que muerde es el configurar() de los módulos vecinos: el
// index les pasa nombres como propiedad abreviada —el nombre solo, en su línea, con una coma—.
//
// Sacando la agenda, cuatro se escaparon así: agendaTexto y agendaBadgeVeredicto los recibe
// agentes-pantalla, y agendaHora y agendaDesdeAhora los recibe acrm-whatsapp. Contados de menos, el
// index se queda sin ellos y los vecinos reciben «undefined», que no se queja hasta que dibuja.
//
// Pasarse contando aquí no hace daño: solo significa desestructurar un nombre de más.
for (const n of grupo) {
  if (new RegExp("^\\s*" + n + ",\\s*$", "m").test(html)) recupera.add(n);
}

// Corte 3: ¿se llevaría algún «let» vivo que el index tenga que recuperar?
const congelan = [...grupo].filter((d) => VIVAS.has(d) && recupera.has(d));

let L = 0;
for (const d of grupo) L += lineasDe(d);
console.log('  semilla:', semillaN, '-> expulsadas:', expulsadas.length, '-> grupo:', grupo.size, 'decl,', L, 'líneas');
console.log('  se inyectan:', faltan.size, '| proporción:', faltan.size ? (L / faltan.size).toFixed(0) : '∞', 'líneas por inyección');
console.log('  el index recupera:', recupera.size);
console.log('  SE CONGELARÍAN:', congelan.length, congelan.length ? '<- NO se puede sacar así: agrúpalos en un objeto primero' : '');
for (const d of congelan.slice(0, 12)) console.log('    -', d);
if (expulsadas.length) {
  console.log('  ── a quién echaron los cortes 1 y 2, y por quién ──');
  // En el orden en que salieron: la primera salió por algo de fuera, y las de debajo pueden haber
  // salido por ella, en cadena. Mirar solo la última lleva a cambiar la semilla por el sitio que no es.
  for (const [d, por] of expulsadas) console.log(`    ${d.padEnd(34)} <- ${por}`);
}

console.log('\n  ── lo que se lleva ──');
for (const d of [...grupo].sort((a, b) => lineasDe(b) - lineasDe(a))) {
  console.log('   ', String(lineasDe(d)).padStart(4), d);
}
console.log('\n  ── lo que se le inyecta ──');
for (const [k, v] of [...faltan].sort((a, b) => b[1] - a[1])) {
  console.log('   ', String(v).padStart(3), k.padEnd(32), VIVAS.has(k) ? 'LET VIVO' : '');
}

fs.writeFileSync(path.join(raiz, 'herramientas', 'cerrado.json'),
  JSON.stringify({grupo: [...grupo], faltan: [...faltan], recupera: [...recupera], congelan}, null, 1));
console.log('\n  escrito herramientas/cerrado.json');
