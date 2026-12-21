// Agrupa en un objeto los «let» sueltos de nivel superior que comparten prefijo.
//
//   node herramientas/agrupar-estado.cjs gasto panelGasto
//   node herramientas/agrupar-estado.cjs gasto panelGasto --probar
//
// El campo es el nombre sin el prefijo, con la primera letra en minúscula: gastoCargadoAt ->
// panelGasto.cargadoAt. Con --probar no escribe nada; solo dice qué haría.
//
// ── Por qué existe ────────────────────────────────────────────────────────────────────────────
//
// Es el tercer corte de herramientas/cerrar-grupo.cjs, el que más caro sale olvidar: un «let» que
// alguien reasigna NO puede salir del index.html si el index lo recupera por desestructuración,
// porque «const {x} = window.LRModulo» es una foto. El módulo reasigna su x y el index sigue viendo
// la de antes. No falla nada: enseña datos viejos.
//
// Agrupar ese estado en un objeto lo arregla de raíz, porque el objeto viaja por referencia. Va por
// la tercera vez: sincro (8), tablero (2), panelAgentes (41). Cada una desbloqueó una extracción.
//
// ── Lo que comprueba antes de tocar nada ──────────────────────────────────────────────────────
//
// Se niega a seguir si encuentra algo que un renombrado a secas rompería:
//
//   - formas abreviadas «{gastoMes}», que hay que escribir «{gastoMes: panelGasto.mes}»
//   - claves de objeto con ese nombre, que NO son la variable
//   - propiedades ajenas «otraCosa.gastoMes», que tampoco
//   - locales con el mismo nombre dentro de una función, que taparían al objeto
//   - menciones dentro de textos, que son datos y no se tocan
//
// Las cuenta con el AST, nunca por texto: un renombrado por texto destroza «id: "tasks"» y
// «state.active === "tasks"». Eso costó la quinta tanda.
//
// Y una que el tablero no necesitaba: los «let» casi nunca están juntos —entre ellos viven
// constantes que se quedan donde están—, así que se borra cada declaración por su cuenta y el objeto
// ocupa el sitio de la primera. Eso SUBE a todos los demás, de modo que si algún valor inicial
// nombrara algo declarado más abajo, al subir reventaría. Si alguno no es un literal, se niega.
//
// ── Cómo se comprueba después ─────────────────────────────────────────────────────────────────
//
// Deshacerlo no sirve cuando se mueven líneas, así que la cuenta tiene que cuadrar exacta: las
// apariciones que desaparecen deben ser justo los usos más las declaraciones. Lo imprime al final.

const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
// Sin un «^» delante, aunque se escriba: cerrar-grupo.cjs lo pide CON él y esta lo pone sola, y
// confundirlas sale caro y en silencio. El «^^keywords[A-Z]» de la línea 86 sigue casando —un
// segundo ancla no estorba— pero el campo salía con una letra de menos: panelKeywords.odel en vez
// de .model, en los 54 sitios de golpe. Lo cazó --probar, no la herramienta.
const prefijo = (process.argv[2] || '').replace(/^\^/, '');
const objeto = process.argv[3];
const probar = process.argv.includes('--probar');
// Por omisión el objeto ocupa el hueco de la primera declaración del grupo. Con «--en <nombre>» ocupa
// el de la que se diga. Hace falta cuando un valor inicial nombra un «const» que está EN MEDIO del
// grupo: subir el objeto por encima de ese «const» lo rompería, y la comprobación de más abajo se
// niega, con razón. Poniéndolo en el hueco de una declaración posterior a ese «const», todo encaja.
const iEn = process.argv.indexOf('--en');
const en = iEn > 0 ? process.argv[iEn + 1] : null;
if (!prefijo || !objeto) {
  console.error('  node herramientas/agrupar-estado.cjs <prefijo> <nombreObjeto> [--en <nombre>] [--probar]');
  process.exit(1);
}

let ts;
for (const s of ['tests/calendar', 'tests/cobranzas', 'tests/acrm']) {
  try { ts = require(path.join(raiz, s, 'node_modules', 'typescript')); break; } catch { /* la siguiente */ }
}
if (!ts) throw new Error('no encuentro typescript; están en tests/*/node_modules');

const original = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const NL = original.includes('\r\n') ? '\r\n' : '\n';
const lineas = original.split('\n');
const marca = (e) => lineas.map((x, n) => [x, n]).filter(([x]) => x.trim() === e).pop()[1];
const ini = marca('<script>');
const fin = marca('</script>');
const src = lineas.slice(ini + 1, fin).join('\n');
const sf = ts.createSourceFile('i.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

if (new RegExp(`^ {6}(?:const|let|var|function) ${objeto}\\b`, 'm').test(src)) {
  throw new Error(`el nombre «${objeto}» ya está ocupado en el script`);
}

// Los let de nivel superior con el prefijo.
const campo = (n) => { const r = n.slice(prefijo.length); return r[0].toLowerCase() + r.slice(1); };
const DEST = [];
for (const st of sf.statements) {
  if (!ts.isVariableStatement(st) || !(st.declarationList.flags & ts.NodeFlags.Let)) continue;
  for (const d of st.declarationList.declarations) {
    if (!ts.isIdentifier(d.name)) continue;
    if (!new RegExp(`^${prefijo}[A-Z]`).test(d.name.text)) continue;
    if (st.declarationList.declarations.length > 1) {
      throw new Error(`${d.name.text} comparte declaración con otras; sepáralas a mano primero`);
    }
    const linea = src.slice(0, st.getStart(sf)).split('\n').length;
    const texto = src.split('\n')[linea - 1];
    // El comentario que la declaración lleve en SU MISMA LÍNEA. Hay que quitarle el «\r» antes de
    // mirar: index.html es CRLF, src.split('\n') deja el retorno de carro al final de cada línea, y en
    // una expresión regular «\r» es un fin de línea —así que «.» no lo cruza y «$» no casa detrás de
    // él—. Sin esto el comentario no se encuentra y se pierde sin que nadie se entere: la declaración
    // desaparece con su línea y el campo nuevo nace pelado.
    //
    // Estuvo callado ocho agrupaciones, porque hasta automation ninguna de las variables agrupadas
    // llevaba comentario de cola. La de encima nunca tuvo el problema: usa trim().
    const comentario = (texto.replace(/\r$/, '').match(/\s+(\/\/.*)$/) || [])[1] || '';
    // Y el comentario que lleve ENCIMA, que también es suyo. Si se queda atrás, apunta a una
    // variable que ya no está ahí: cuatro líneas sueltas explicando algo que se fue. Se las lleva.
    // Ojo con los rótulos de sección —«// ── Pacing de gasto por canal ──»—: esos describen el
    // trozo de código que viene, no la variable, y tienen que quedarse donde están. Si el bloque de
    // encima lleva uno, el bloque entero es de la sección y no se toca. Conservador a propósito:
    // llevarse un rótulo deja la sección sin título y el objeto con un comentario que no es suyo.
    const todas = src.split('\n');
    let arriba = linea - 1;
    while (arriba > 0 && /^\s*\/\//.test(todas[arriba - 1])) arriba -= 1;
    const bloqueArriba = todas.slice(arriba, linea - 1).map((l) => l.trim());
    const esRotulo = bloqueArriba.some((l) => /──|═══|---{3,}|\*\*\*/.test(l));
    const encima = esRotulo ? [] : bloqueArriba;
    if (esRotulo) arriba = linea - 1;
    // Siempre desde el principio de la línea, lleve comentario o no: así el bloque que se pone en su
    // sitio se escribe con su propia sangría y no hereda media de la línea que había. Mezclar las
    // dos cosas es lo que dejó el objeto con doce espacios.
    const inicioConComentario = todas.slice(0, arriba).join('\n').length + (arriba > 0 ? 1 : 0);
    DEST.push({n: d.name.text, campo: campo(d.name.text), linea, encima, inicioConComentario,
      valor: d.initializer ? d.initializer.getText(sf) : 'undefined',
      nombra: (() => {
        // Qué identificadores menciona el valor inicial. No basta con saber si es literal: lo que
        // importa es si lo que nombra ya está declarado donde va a parar el objeto.
        const vistos = [];
        if (d.initializer) (function w(x) {
          if (ts.isIdentifier(x) && !(ts.isPropertyAccessExpression(x.parent) && x.parent.name === x)) {
            vistos.push(x.text);
          }
          ts.forEachChild(x, w);
        })(d.initializer);
        return vistos;
      })(),
      comentario, a: st.getStart(sf), b: st.end});
  }
}
if (!DEST.length) throw new Error(`ningún «let ${prefijo}*» de nivel superior`);
const NOM = new Set(DEST.map((d) => d.n));

// Juntarlos los sube a todos al sitio del primero, así que un valor inicial que nombre algo
// declarado MÁS ABAJO reventaría al subir. Lo que importa no es si es literal —«localDayKey()» no lo
// es y es perfectamente seguro, porque viene de un módulo que se desestructura 16.000 líneas antes—,
// sino dónde está declarado lo que nombra.
//
// Una función declarada sí se iza, así que esa vale desde cualquier sitio. Un «const» o un «let», no.
const anclas = en ? DEST.filter((d) => d.n === en) : DEST;
if (!anclas.length) {
  throw new Error('--en ' + en + ': no está en el grupo. El grupo es: ' + DEST.map((d) => d.n).join(', '));
}
const lineaDelObjeto = Math.min(...anclas.map((d) => d.linea));
const lineasSrc = src.split('\n');
const declaradoEn = (nombre) => {
  const i = lineasSrc.findIndex((l) => new RegExp(`^ {6}(?:async )?(?:function|const|let|var) ${nombre}\\b`).test(l));
  if (i >= 0) return {linea: i + 1, izado: /^ {6}(?:async )?function /.test(lineasSrc[i])};
  // puede venir de la desestructuración de un módulo: eso es un «const», pero cuenta su línea
  const j = lineasSrc.findIndex((l) => new RegExp(`(?:^|[,{ ])${nombre}(?:,|\\s*\\}|$)`).test(l)
    && /^\s*(const \{|\s+\w+,)/.test(l));
  return j >= 0 ? {linea: j + 1, izado: false} : null;
};
const tarde = [];
for (const d of DEST) {
  for (const nombre of d.nombra) {
    if (NOM.has(nombre)) continue; // uno del propio grupo: se mueve con él
    const donde = declaradoEn(nombre);
    if (!donde) continue;          // global del navegador o de otro archivo
    if (donde.izado) continue;     // una función declarada se iza
    if (donde.linea >= lineaDelObjeto) tarde.push(`${d.n} = ${d.valor} (nombra ${nombre}, declarado en la línea ${donde.linea}, y el objeto va en la ${lineaDelObjeto})`);
  }
}
if (tarde.length) {
  throw new Error('estos valores iniciales nombran algo declarado más abajo y reventarían al subir: '
    + tarde.join(' | '));
}

// Clasificar cada aparición. Lo que no sea un uso llano para el transformador.
const usos = [];
const problemas = {abreviadas: [], claves: [], ajenas: [], locales: [], textos: []};
(function w(n) {
  if (ts.isIdentifier(n) && NOM.has(n.text)) {
    const p = n.parent;
    if (ts.isVariableDeclaration(p) && p.name === n) { /* la declaración */ }
    else if (ts.isShorthandPropertyAssignment(p)) problemas.abreviadas.push(n.text);
    else if (ts.isPropertyAssignment(p) && p.name === n) problemas.claves.push(n.text);
    else if (ts.isPropertyAccessExpression(p) && p.name === n) problemas.ajenas.push(n.text);
    else usos.push({a: n.getStart(sf), b: n.end, n: n.text});
  }
  if ((ts.isVariableDeclaration(n) || ts.isParameter(n)) && ts.isIdentifier(n.name) && NOM.has(n.name.text)) {
    let a = n.parent, dentro = false;
    while (a) { if (ts.isFunctionDeclaration(a) || ts.isFunctionExpression(a) || ts.isArrowFunction(a) || ts.isMethodDeclaration(a)) { dentro = true; break; } a = a.parent; }
    if (dentro) problemas.locales.push(n.name.text);
  }
  const esTexto = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)
    || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n);
  if (esTexto) {
    for (const m of (n.text || '').matchAll(new RegExp(`\\b${prefijo}[A-Z]\\w*`, 'g'))) {
      if (NOM.has(m[0])) problemas.textos.push(m[0]);
    }
  }
  ts.forEachChild(n, w);
})(sf);

console.log('  variables:', DEST.length, '| usos a reescribir:', usos.length);
for (const d of DEST) console.log('   ', d.n.padEnd(26), '->', (objeto + '.' + d.campo).padEnd(30), '=', d.valor);
for (const [k, v] of Object.entries(problemas)) {
  if (v.length) console.log('  ' + k.toUpperCase() + ':', v.length, '->', [...new Set(v)].join(', '));
}
const duros = problemas.abreviadas.length + problemas.claves.length + problemas.locales.length;
if (duros) {
  console.log('\n  NO sigo: hay apariciones que un renombrado a secas rompería. Trátalas a mano primero.');
  process.exit(1);
}
if (problemas.ajenas.length || problemas.textos.length) {
  console.log('  (las propiedades ajenas y las menciones en textos se dejan en paz, como debe ser)');
}
if (probar) { console.log('\n  --probar: no he escrito nada'); process.exit(0); }

// Reescribir de atrás hacia delante.
const cortes = [
  ...usos.map((u) => ({...u, tipo: 'uso'})),
  ...DEST.map((d) => ({a: d.inicioConComentario, b: d.b, tipo: 'decl', d})),
].sort((x, y) => y.a - x.a);

const sangria = ' '.repeat(6);
const campos = [];
for (const d of DEST) {
  for (const c of d.encima) campos.push(`${sangria}  ${c}`);
  campos.push(`${sangria}  ${d.campo}: ${d.valor},` + (d.comentario ? ' ' + d.comentario : ''));
}
const bloque = [`${sangria}const ${objeto} = {`, ...campos, `${sangria}};`].join('\n');

let out = src;
// El hueco que ocupa el objeto: el de la primera del grupo, o el que diga «--en». Las demás dejan su
// hueco vacío, estén por encima o por debajo.
const primera = anclas.reduce((m, d) => (d.a < m.a ? d : m), anclas[0]);
for (const c of cortes) {
  if (c.tipo === 'uso') {
    out = out.slice(0, c.a) + objeto + '.' + campo(c.n) + out.slice(c.b);
  } else {
    let b = c.b;
    while (b < out.length && out[b] !== '\n') b += 1; // llévate el comentario y el salto
    const reemplazo = c.d === primera ? bloque : '';
    out = out.slice(0, c.a) + reemplazo + out.slice(c.d === primera ? b : b + 1);
  }
}

const nuevo = [...lineas.slice(0, ini + 1), ...out.split('\n'), ...lineas.slice(fin)].join('\n');
fs.writeFileSync(path.join(raiz, 'index.html'), nuevo, 'utf8');

// La cuenta tiene que cuadrar exacta.
const cuenta = (t) => (t.match(new RegExp(`\\b${prefijo}[A-Z]\\w*`, 'g')) || []).length;
const antes = cuenta(original), despues = cuenta(nuevo);
console.log('\n  apariciones:', antes, '->', despues, '| desaparecen:', antes - despues);
console.log('  usos + declaraciones:', usos.length + DEST.length,
  antes - despues === usos.length + DEST.length ? '-> cuadra exacto' : '-> NO CUADRA');
const sueltas = (nuevo.match(new RegExp(`^ {6}(?:let|var) ${prefijo}[A-Z]`, 'gm')) || []).length;
console.log('  declaraciones sueltas que quedan:', sueltas);

// La sangría, que ya se ha torcido dos veces.
const bien = new RegExp(`^ {6}const ${objeto} = \\{`, 'm').test(nuevo);
const torcida = (nuevo.match(new RegExp(`^ *const ${objeto} = \\{`, 'm')) || [''])[0];
console.log('  sangría del objeto:', bien ? 'seis espacios, como el resto'
  : `MAL, ${torcida.length - torcida.trimStart().length} espacios`);
console.log('  el objeto va en las líneas', ini + 1 + out.slice(0, out.indexOf(bloque)).split('\n').length,
  'y siguientes');
if (!bien) process.exit(1);
