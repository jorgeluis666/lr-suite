// Saca del index.html el grupo que cerró herramientas/cerrar-grupo.cjs y lo deja en un módulo.
//
//   node herramientas/sacar-modulo.cjs <archivo.js> <GlobalDelModulo> [carpeta]
//
// La carpeta es la de src/modules donde vive el módulo; por omisión, lista-pendientes. Cada familia
// tiene la suya y su manera de llamar al global: los del ACRM están en prospeccion y se llaman
// LRACRM<Algo>. Conviene mirar un vecino antes de elegir el nombre.
//
// Lee herramientas/cerrado.json. Mueve los cuerpos TAL CUAL, sin tocar una sola línea: si editar lo
// movido pareciera necesario, casi siempre es que se está moviendo la pieza equivocada.
//
// Lo que hace, por orden:
//   1. encuentra cada declaración de nivel superior con el AST, y se lleva los comentarios «//» que
//      lleve pegados encima, que son suyos
//   2. comprueba que ningún rango se solape
//   3. borra de abajo arriba, para que los desplazamientos no se muevan bajo los pies
//   4. escribe el módulo con la cabecera de la casa: IIFE, 'use strict', muñones, configurar(), api
//
// Lo que NO hace, y hay que hacer a mano después:
//   - la etiqueta <script> en el index.html, en el sitio correcto. Ojo: si el módulo lee otro global
//     AL CARGAR —dentro del inicializador de un const, no dentro de una función— su etiqueta tiene
//     que ir después de la de ese otro. Pasó con AGENTE_PERFILES y LRPendientesCatalogo.
//   - la desestructuración que devuelve los nombres al script en línea
//   - la llamada a configurar(), que va DESPUÉS de la última const/let que se le pasa, porque un
//     const no se iza y llamarla antes mata el script entero
//   - la entrada en TANDAS de tests/pendientes-modulos.cjs, que vigila las tres cosas de arriba

const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const archivo = process.argv[2];
const global = process.argv[3];
const carpeta = process.argv[4] || 'lista-pendientes';
if (!archivo || !global) {
  console.error('  node herramientas/sacar-modulo.cjs <archivo.js> <GlobalDelModulo> [carpeta]');
  process.exit(1);
}
if (!fs.existsSync(path.join(raiz, 'src/modules', carpeta))) {
  console.error(`  no existe src/modules/${carpeta}`);
  process.exit(1);
}

let ts;
for (const s of ['tests/calendar', 'tests/cobranzas', 'tests/acrm']) {
  try { ts = require(path.join(raiz, s, 'node_modules', 'typescript')); break; } catch { /* la siguiente */ }
}

const cerrado = JSON.parse(fs.readFileSync(path.join(raiz, 'herramientas', 'cerrado.json'), 'utf8'));
const GRUPO = new Set(cerrado.grupo);
const INYECTA = cerrado.faltan.map((f) => f[0]);

const lineas = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').split('\n');
const marca = (e) => lineas.map((x, n) => [x, n]).filter(([x]) => x.trim() === e).pop()[1];
const ini = marca('<script>');
const fin = marca('</script>');
const src = lineas.slice(ini + 1, fin).join('\n');
const sf = ts.createSourceFile('inline.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

// 1. Los rangos, con los comentarios pegados encima.
const piezas = [];
for (const st of sf.statements) {
  let nombre = null;
  if (ts.isFunctionDeclaration(st) && st.name) nombre = st.name.text;
  else if (ts.isVariableStatement(st) && st.declarationList.declarations.length === 1) {
    const d = st.declarationList.declarations[0];
    if (ts.isIdentifier(d.name)) nombre = d.name.text;
  }
  if (!nombre || !GRUPO.has(nombre)) continue;
  let a = st.getStart(sf);
  // hacia atrás, línea a línea, mientras sean comentarios «//» pegados
  let lineaA = src.slice(0, a).split('\n').length;
  while (lineaA > 1 && /^\s*\/\//.test(src.split('\n')[lineaA - 2])) lineaA -= 1;
  a = src.split('\n').slice(0, lineaA - 1).join('\n').length + (lineaA > 1 ? 1 : 0);
  // El final del nodo de TypeScript NO incluye el comentario de cola, pero el borrado del paso 3 sí
  // llega hasta el final de la línea. El comentario se iba del index y no llegaba al módulo: una
  // pérdida silenciosa, y solo en las declaraciones de UNA línea —dentro de una función el comentario
  // viaja con el cuerpo—. Se comió el «// id -> { model, meta, dataset, load }» de keywordsBrands en
  // la vigesimotercera tanda, y lo cazó el comparador de cuerpos, no una prueba.
  //
  // Sin «$»: src conserva los «\r» porque lineas viene de split('\n'), y «$» no casa detrás de un
  // «\r». Es el mismo tropiezo de CRLF de siempre; esta es la cuarta vez que muerde en este repo.
  let b = st.end;
  let finLinea = b;
  while (finLinea < src.length && src[finLinea] !== '\n') finLinea += 1;
  if (/^[^\S\r\n]*\/\//.test(src.slice(b, finLinea))) b = finLinea;
  piezas.push({n: nombre, a, b});
}

const faltan = [...GRUPO].filter((n) => !piezas.some((p) => p.n === n));
if (faltan.length) throw new Error('sin nodo de nivel superior: ' + faltan.join(', '));

// 2. ¿se solapa alguno?
piezas.sort((x, y) => x.a - y.a);
for (let i = 1; i < piezas.length; i += 1) {
  if (piezas[i].a < piezas[i - 1].b) {
    throw new Error(`se solapan ${piezas[i - 1].n} y ${piezas[i].n}`);
  }
}

const cuerpos = piezas.map((p) => ({n: p.n, texto: src.slice(p.a, p.b)}));

// 3. Borrar de abajo arriba.
//
// Y con el hueco: una declaración que se va suele dejar la línea en blanco de encima Y la de debajo,
// así que cada extracción deja un vacío de dos o más donde había código. Nadie lo vio en veintiséis
// tandas y el index llegó a acumular 90 rachas de tres o más líneas en blanco —781 líneas, una racha
// de 40 seguidas—. No rompe nada; hace el archivo más difícil de leer, que es justo lo que estas
// extracciones vienen a arreglar. Tras borrar cada pieza se dejan como mucho dos líneas en blanco
// seguidas, que es lo que separa dos funciones en este archivo.
let out = src;
for (const p of [...piezas].reverse()) {
  let b = p.b;
  while (b < out.length && out[b] !== '\n') b += 1;
  const antes = out.slice(0, p.a);
  const despues = out.slice(b + 1);
  // Cuántas líneas en blanco quedan pegadas a cada lado del hueco.
  const vaciasAntes = /(?:[^\S\r\n]*\r?\n)*$/.exec(antes)[0];
  const vaciasDespues = /^(?:[^\S\r\n]*\r?\n)*/.exec(despues)[0];
  const nl = antes.includes('\r\n') || despues.includes('\r\n') ? '\r\n' : '\n';
  const cuantas = (s) => (s.match(/\r?\n/g) || []).length;
  if (cuantas(vaciasAntes) + cuantas(vaciasDespues) > 2) {
    out = antes.slice(0, antes.length - vaciasAntes.length) + nl + nl
      + despues.slice(vaciasDespues.length);
  } else {
    out = antes + despues;
  }
}

fs.writeFileSync(path.join(raiz, 'index.html'),
  [...lineas.slice(0, ini + 1), ...out.split('\n'), ...lineas.slice(fin)].join('\n'), 'utf8');

// 4. El módulo.
const MUNON = {panelAgentes: '{}', badge: '() => ""'};
const munonDe = (n) => MUNON[n] || (/^[A-Z_]+$/.test(n) ? '[]' : '() => {}');

const cabecera = `(function (root) {
  'use strict';

  // RELLENA AQUÍ: qué es este módulo y por qué se cerró donde se cerró.

${INYECTA.map((n) => `  let ${n} = ${munonDe(n)};`).join('\n')}

  function configurar(deps) {
${INYECTA.map((n) => `    if (deps.${n} !== undefined) ${n} = deps.${n};`).join('\n')}
  }
`;

const cuerpo = cuerpos
  .map((c) => c.texto.split('\n').map((l) => (l.trim() ? '  ' + l.replace(/^ {6}/, '') : l)).join('\n'))
  .join('\n\n');

const pie = `
  const api = {configurar, ${cuerpos.map((c) => c.n).join(', ')}};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.${global} = api;
})(typeof window === 'undefined' ? globalThis : window);
`;

const destino = path.join(raiz, 'src/modules', carpeta, archivo);
// Con el final de línea del index, el archivo entero. Sin esto el módulo nace MIXTO: los cuerpos
// copiados conservan el CRLF del index y el andamiaje sale en LF, porque los saltos de un template
// literal los normaliza el propio JavaScript. En la vigesimoquinta eran 456 líneas CRLF y 122 LF en
// el mismo archivo. No rompe nada —core.autocrlf lo normaliza al hacer el commit— pero mientras
// tanto un parche falla o no según en qué mitad caiga, y eso ya costó un rato en la vigesimotercera.
const NL = lineas.join('\n').includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(destino, (cabecera + '\n' + cuerpo + '\n' + pie).replace(/\r?\n/g, NL), 'utf8');
fs.writeFileSync(path.join(raiz, 'herramientas', 'cuerpos.json'), JSON.stringify(cuerpos, null, 1));

console.log('  movidas:', cuerpos.length, 'declaraciones');
console.log('  index.html:', lineas.length, '->', ini + 1 + out.split('\n').length + (lineas.length - fin), 'líneas');
console.log('  escrito  :', 'src/modules/' + carpeta + '/' + archivo, '| exporta', cuerpos.length + 1, '| recibe', INYECTA.length);
console.log('  falta a mano: la etiqueta <script>, la desestructuración, configurar() y la entrada en TANDAS');
