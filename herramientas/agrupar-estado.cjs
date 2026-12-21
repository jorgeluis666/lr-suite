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
// Con «--ampliar», el objeto YA EXISTE y los campos se le añaden al final en vez de crear uno nuevo.
// Hizo falta en la vigesimoctava tanda: «sincro» agrupó ocho variables de la sincronización hace
// catorce tandas, y las que congelan ahora son el RESTO del mismo estado. Un «panelShared» al lado
// de «sincro», con los dos describiendo lo mismo, sería la peor de las dos salidas: el que lee no
// sabría en cuál mirar. Un objeto por asunto, no uno por tanda.
const ampliar = process.argv.includes('--ampliar');
// Con «--solo», el grupo son EXACTAMENTE los «--campo» que se listen, y el prefijo deja de decidir
// quién entra. En la vigesimoctava tanda el prefijo «shared» casaba dieciséis variables y solo once
// tenían que entrar: cinco son privadas de funciones que se van enteras al módulo —nadie de fuera
// las lee, así que dentro irán de «let» y bien están— y dos son el candado de reentrada de
// recoverSharedSession, que es la sesión de Supabase y no la base compartida de Pendientes. Meter
// esas siete habría hecho público lo que es privado, que es justo lo contrario de lo que se busca.
//
// Hay que escribir los once, uno a uno. Es deliberado: si entrar al objeto se decide por una lista
// escrita a mano, queda escrito en el comando quién entra, y la revisión puede discutirlo.
const solo = process.argv.includes('--solo');
// El filtro de abajo pide «prefijo + MAYÚSCULA», así que NO ve el nombre que es el prefijo a secas
// ni su plural: con prefijo «quote» se le escapa «quotes», en silencio y sin decir nada. Y ese era
// justo uno de los dos congelables de la vigesimocuarta tanda. Tampoco vale meterlo sin más, porque
// el campo saldría de quitarle el prefijo: «panelQuotes.s». Con «--campo quotes=lista» entra al grupo
// y se le pone nombre a mano. Repetible.
const EXTRA = new Map();
for (let i = 0; i < process.argv.length; i += 1) {
  if (process.argv[i] !== '--campo') continue;
  const [n, c] = (process.argv[i + 1] || '').split('=');
  if (!n || !c) { console.error('  --campo pide <nombre>=<campo>, por ejemplo quotes=lista'); process.exit(1); }
  EXTRA.set(n, c);
}
if (!prefijo || !objeto) {
  console.error('  node herramientas/agrupar-estado.cjs <prefijo> <nombreObjeto> [--campo <nombre>=<campo>] [--en <nombre>] [--ampliar] [--solo] [--probar]');
  process.exit(1);
}

let ts;
for (const s of ['tests/calendar', 'tests/cobranzas', 'tests/acrm']) {
  try { ts = require(path.join(raiz, s, 'node_modules', 'typescript')); break; } catch { /* la siguiente */ }
}
if (!ts) throw new Error('no encuentro typescript; están en tests/*/node_modules');

const original = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
// Con el final de línea del propio archivo. Estuvo declarada y SIN USAR nueve agrupaciones, así que
// el bloque del objeto nacía con «\n» dentro de un index que es CRLF y dejaba un puñado de líneas con
// otro final de línea en medio. No rompe nada —core.autocrlf lo normaliza al hacer el commit—, pero
// mientras tanto cualquier parche a esas líneas falla por no casar el «\r», y falla distinto según en
// qué mitad del archivo caiga. Es la quinta vez que el CRLF muerde en este repositorio.
const NL = original.includes('\r\n') ? '\r\n' : '\n';
const lineas = original.split('\n');
const marca = (e) => lineas.map((x, n) => [x, n]).filter(([x]) => x.trim() === e).pop()[1];
const ini = marca('<script>');
const fin = marca('</script>');
const src = lineas.slice(ini + 1, fin).join('\n');
const sf = ts.createSourceFile('i.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

// Sin «--ampliar» el nombre tiene que estar libre; con él, al revés: tiene que existir y ser un
// objeto literal, porque lo que se va a hacer es meterle campos dentro.
let objExistente = null;
if (ampliar) {
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.name.text === objeto) objExistente = d;
    }
  }
  if (!objExistente) throw new Error(`--ampliar: no encuentro «${objeto}» de nivel superior en el script`);
  if (!objExistente.initializer || !ts.isObjectLiteralExpression(objExistente.initializer)) {
    throw new Error(`--ampliar: «${objeto}» existe pero no es un objeto literal`);
  }
} else if (new RegExp(`^ {6}(?:const|let|var|function) ${objeto}\\b`, 'm').test(src)) {
  throw new Error(`el nombre «${objeto}» ya está ocupado en el script; ¿querías --ampliar?`);
}

// Los let de nivel superior con el prefijo.
const campo = (n) => {
  if (EXTRA.has(n)) return EXTRA.get(n);
  const r = n.slice(prefijo.length); return r[0].toLowerCase() + r.slice(1);
};
const casa = (n) => (solo ? EXTRA.has(n) : new RegExp(`^${prefijo}[A-Z]`).test(n) || EXTRA.has(n));
if (solo && !EXTRA.size) throw new Error('--solo sin ningún --campo: no habría grupo');
// Con lo que se cuentan las apariciones POR TEXTO: la comprobación final, las menciones dentro de
// literales y las declaraciones sueltas que quedan. Sin los nombres de «--campo» aquí dentro, la
// cuenta final diría «NO CUADRA» sobre un trabajo perfectamente correcto.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PAT = `(?:${prefijo}[A-Z]\\w*${[...EXTRA.keys()].map((n) => '|' + esc(n) + '\\b').join('')})`;
const DEST = [];
for (const st of sf.statements) {
  if (!ts.isVariableStatement(st) || !(st.declarationList.flags & ts.NodeFlags.Let)) continue;
  for (const d of st.declarationList.declarations) {
    if (!ts.isIdentifier(d.name)) continue;
    if (!casa(d.name.text)) continue;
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
        // Qué identificadores EXTERNOS menciona el valor inicial. No basta con saber si es literal: lo
        // que importa es si lo que nombra ya está declarado donde va a parar el objeto.
        //
        // Externos: los que la propia expresión liga no cuentan. «DEFAULT_SUITE_USERS.map((user) =>
        // ({...user}))» nombra «user» dos veces y las dos son el parámetro de la flecha, que no
        // depende de dónde esté el objeto. Sin esta cuenta, la vigesimosexta tanda se negó a agrupar
        // por un parámetro, y lo dijo dos veces: una por el parámetro y otra por su uso.
        const vistos = [];
        const ligados = (x) => {
          const n = [];
          const mete = (b) => {
            if (!b) return;
            if (ts.isIdentifier(b)) { n.push(b.text); return; }
            if (ts.isObjectBindingPattern(b) || ts.isArrayBindingPattern(b)) {
              for (const e of b.elements) if (ts.isBindingElement(e)) mete(e.name);
            }
          };
          if (ts.isArrowFunction(x) || ts.isFunctionExpression(x) || ts.isFunctionDeclaration(x) ||
              ts.isMethodDeclaration(x)) for (const p of x.parameters) mete(p.name);
          if (ts.isVariableDeclaration(x)) mete(x.name);
          if (ts.isCatchClause(x) && x.variableDeclaration) mete(x.variableDeclaration.name);
          return n;
        };
        if (d.initializer) (function w(x, tapados) {
          const dentro = ligados(x);
          const ahora = dentro.length ? new Set([...tapados, ...dentro]) : tapados;
          if (ts.isIdentifier(x) && !(ts.isPropertyAccessExpression(x.parent) && x.parent.name === x)
              && !ahora.has(x.text)) {
            vistos.push(x.text);
          }
          ts.forEachChild(x, (c) => w(c, ahora));
        })(d.initializer, new Set());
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
if (ampliar && en) throw new Error('--en no tiene sentido con --ampliar: el objeto ya tiene su sitio');
const anclas = en ? DEST.filter((d) => d.n === en) : DEST;
if (!anclas.length) {
  throw new Error('--en ' + en + ': no está en el grupo. El grupo es: ' + DEST.map((d) => d.n).join(', '));
}
// Dónde van a parar los valores iniciales. Ampliando es la línea del objeto que ya está, y entonces
// una declaración que esté POR ENCIMA de él baja: la comprobación de abajo vale igual, porque lo que
// mira es si lo que el valor nombra está declarado antes de ese punto, suba o baje la declaración.
const lineaDelObjeto = ampliar
  ? src.slice(0, objExistente.getStart(sf)).split('\n').length
  : Math.min(...anclas.map((d) => d.linea));
// Para los avisos: dentro se trabaja con las líneas del <script>, pero quien lee el aviso las busca
// en el index.html y no están ahí. «la línea 9755» eran 11.071 líneas más abajo.
const enElArchivo = (l) => l + ini + 1;
const lineasSrc = src.split('\n');
const declaradoEn = (nombre) => {
  const i = lineasSrc.findIndex((l) => new RegExp(`^ {6}(?:async )?(?:function|const|let|var) ${nombre}\\b`).test(l));
  if (i >= 0) return {linea: i + 1, izado: /^ {6}(?:async )?function /.test(lineasSrc[i])};
  // Puede venir de la desestructuración de un módulo: eso es un «const», pero cuenta su línea.
  //
  // SOLO las de nivel superior, que son las que importan: seis espacios de sangría para el «const {»
  // y ocho para las líneas de continuación. Sin mirar la sangría, esto casaba también un «const {
  // user, error } = await authenticateSuiteUser(» metido dentro de una función, y entonces un
  // parámetro de flecha pasaba por un const de nivel superior declarado más abajo. Ese fue el
  // segundo motivo del plantón de la vigesimosexta; cualquiera de los dos bastaba por su cuenta.
  const j = lineasSrc.findIndex((l) => new RegExp(`(?:^|[,{ ])${nombre}(?:,|\\s*\\}|$)`).test(l)
    && /^(?: {6}const \{| {8}\w+,)/.test(l));
  return j >= 0 ? {linea: j + 1, izado: false} : null;
};
const tarde = [];
for (const d of DEST) {
  for (const nombre of d.nombra) {
    if (NOM.has(nombre)) continue; // uno del propio grupo: se mueve con él
    const donde = declaradoEn(nombre);
    if (!donde) continue;          // global del navegador o de otro archivo
    if (donde.izado) continue;     // una función declarada se iza
    if (donde.linea >= lineaDelObjeto) tarde.push(`${d.n} = ${d.valor} (nombra ${nombre}, declarado en la línea ${enElArchivo(donde.linea)} del index.html, y el objeto va en la ${enElArchivo(lineaDelObjeto)})`);
  }
}
if (tarde.length) {
  throw new Error('estos valores iniciales nombran algo declarado más abajo y reventarían al subir: '
    + tarde.join(' | '));
}

// ── El ámbito, que hasta la vigesimocuarta tanda no se miraba ──────────────────────────────────
//
// Una función que declara DENTRO una variable con el mismo nombre tapa a la de fuera. Los
// identificadores de ahí dentro no son la global, y reescribirlos destroza esa función: en el
// index, financialPeriod() tiene su propio «const quotes» —la suma de cotizaciones del periodo— y
// lo devuelve abreviado como «quotes,». Sin mirar el ámbito salían un «LOCALES: 1» y un
// «ABREVIADAS: 1» que frenaban la herramienta, y forzarla habría convertido esa suma local en
// «panelQuotes.lista».
//
// Es el mismo punto ciego que en la vigesimotercera hizo que cerrar-grupo.cjs contara «badge» como
// inyección por un «const badge» local dentro de keywordMetricCard. La misma enfermedad en dos
// herramientas: contar un nombre sin preguntarse de quién es.
//
// Conservador a propósito: si una función declara el nombre en CUALQUIER punto de su interior, todo
// ese interior se deja en paz, sin distinguir bloques. Lo peor que puede pasar así es dejar sin
// reescribir un uso que sí era el global, y eso no es silencioso: el index leería un nombre que ya
// no existe y la página reventaría al cargar, que es el fallo más fácil de ver que hay.
const esFuncion = (x) => ts.isFunctionDeclaration(x) || ts.isFunctionExpression(x)
  || ts.isArrowFunction(x) || ts.isMethodDeclaration(x);
const declaraDentro = new Map();
(function w(n) {
  if ((ts.isVariableDeclaration(n) || ts.isParameter(n)) && ts.isIdentifier(n.name) && NOM.has(n.name.text)) {
    let a = n.parent;
    while (a) {
      if (esFuncion(a)) {
        if (!declaraDentro.has(a)) declaraDentro.set(a, new Set());
        declaraDentro.get(a).add(n.name.text);
        break;
      }
      a = a.parent;
    }
  }
  ts.forEachChild(n, w);
})(sf);
const quienLoTapa = (n, nombre) => {
  let a = n.parent;
  while (a) {
    if (declaraDentro.get(a) && declaraDentro.get(a).has(nombre)) {
      return esFuncion(a) && a.name ? a.name.getText(sf) : "(anónima)";
    }
    a = a.parent;
  }
  return null;
};

// Clasificar cada aparición. Lo que no sea un uso llano para el transformador.
const usos = [];
const problemas = {abreviadas: [], claves: [], ajenas: [], tapadas: [], textos: []};
(function w(n) {
  if (ts.isIdentifier(n) && NOM.has(n.text)) {
    const p = n.parent;
    const tapa = quienLoTapa(n, n.text);
    if (ts.isVariableDeclaration(p) && p.name === n) { /* la declaración */ }
    // Una clave de objeto «quotes: algo» NO es la variable, nunca: el nombre está a la izquierda de
    // los dos puntos. Se queda como está y no frena nada.
    else if (ts.isPropertyAssignment(p) && p.name === n) problemas.claves.push(n.text);
    else if (ts.isPropertyAccessExpression(p) && p.name === n) problemas.ajenas.push(n.text);
    else if (tapa) problemas.tapadas.push(`${n.text} en ${tapa}()`);
    else if (ts.isShorthandPropertyAssignment(p)) problemas.abreviadas.push(n.text);
    else usos.push({a: n.getStart(sf), b: n.end, n: n.text});
  }
  const esTexto = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)
    || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n);
  if (esTexto) {
    for (const m of (n.text || '').matchAll(new RegExp(`\\b${PAT}`, 'g'))) {
      if (NOM.has(m[0])) problemas.textos.push(m[0]);
    }
  }
  ts.forEachChild(n, w);
})(sf);

if (solo) {
  // Los de la familia que se quedan fuera, dichos en voz alta: si uno sobra en esa lista, lo que
  // sigue es una extracción que se congela más adelante, y se tarda media tanda en verlo.
  const fuera = (src.match(new RegExp(`^ {6}(?:let|var) (${prefijo}\\w+)`, 'gm')) || [])
    .map((l) => l.trim().split(' ')[1]).filter((n) => !EXTRA.has(n));
  if (fuera.length) console.log('  --solo deja fuera:', fuera.join(', '));
}
console.log('  variables:', DEST.length, '| usos a reescribir:', usos.length);
for (const d of DEST) console.log('   ', d.n.padEnd(26), '->', (objeto + '.' + d.campo).padEnd(30), '=', d.valor);
for (const [k, v] of Object.entries(problemas)) {
  if (v.length) console.log('  ' + k.toUpperCase() + ':', v.length, '->', [...new Set(v)].join(', '));
}
const duros = problemas.abreviadas.length;
if (duros) {
  console.log('\n  NO sigo: hay apariciones que un renombrado a secas rompería. Trátalas a mano primero.');
  process.exit(1);
}
if (problemas.ajenas.length || problemas.textos.length || problemas.claves.length || problemas.tapadas.length) {
  console.log('  (las claves, las propiedades ajenas, lo tapado por una local y las menciones en textos\n   se dejan en paz, como debe ser)');
}
if (probar) { console.log('\n  --probar: no he escrito nada'); process.exit(0); }

// Ampliando no se escribe objeto nuevo: los campos entran justo antes del «};» del que ya está. Se
// mete por el principio de esa línea para no tocar lo que ya hay dentro ni su última coma.
const cierre = ampliar
  ? src.lastIndexOf('\n', objExistente.initializer.end - 1) + 1
  : -1;

// Reescribir de atrás hacia delante.
const cortes = [
  ...usos.map((u) => ({...u, tipo: 'uso'})),
  ...DEST.map((d) => ({a: d.inicioConComentario, b: d.b, tipo: 'decl', d})),
  ...(ampliar ? [{a: cierre, b: cierre, tipo: 'ampliar'}] : []),
].sort((x, y) => y.a - x.a);

const sangria = ' '.repeat(6);
const campos = [];
for (const d of DEST) {
  for (const c of d.encima) campos.push(`${sangria}  ${c}`);
  campos.push(`${sangria}  ${d.campo}: ${d.valor},` + (d.comentario ? ' ' + d.comentario : ''));
}
const bloque = [`${sangria}const ${objeto} = {`, ...campos, `${sangria}};`].join(NL);

let out = src;
// El hueco que ocupa el objeto: el de la primera del grupo, o el que diga «--en». Las demás dejan su
// hueco vacío, estén por encima o por debajo.
const primera = anclas.reduce((m, d) => (d.a < m.a ? d : m), anclas[0]);
for (const c of cortes) {
  if (c.tipo === 'uso') {
    out = out.slice(0, c.a) + objeto + '.' + campo(c.n) + out.slice(c.b);
  } else if (c.tipo === 'ampliar') {
    out = out.slice(0, c.a) + campos.join(NL) + NL + out.slice(c.a);
  } else {
    let b = c.b;
    while (b < out.length && out[b] !== '\n') b += 1; // llévate el comentario y el salto
    // El bloque se trae su propio salto de línea, para que los dos casos corten igual —en b + 1, que
    // es pasado el «\n»—. Antes el que llevaba el objeto cortaba en b, o sea EN el «\n», y se quedaba
    // con el de la línea borrada: el «\r» se iba con el trozo cortado y el cierre del objeto nacía con
    // un final de línea distinto al de todo el archivo. Una sola línea, y ya bastaba para que un parche
    // a esa línea no casara.
    const reemplazo = !ampliar && c.d === primera ? bloque + NL : '';
    out = out.slice(0, c.a) + reemplazo + out.slice(b + 1);
  }
}

const nuevo = [...lineas.slice(0, ini + 1), ...out.split('\n'), ...lineas.slice(fin)].join('\n');
fs.writeFileSync(path.join(raiz, 'index.html'), nuevo, 'utf8');

// La cuenta tiene que cuadrar exacta.
const cuenta = (t) => (t.match(new RegExp(`\\b${PAT}`, 'g')) || []).length;
const antes = cuenta(original), despues = cuenta(nuevo);
console.log('\n  apariciones:', antes, '->', despues, '| desaparecen:', antes - despues);
console.log('  usos + declaraciones:', usos.length + DEST.length,
  antes - despues === usos.length + DEST.length ? '-> cuadra exacto' : '-> NO CUADRA');
const sueltas = (nuevo.match(new RegExp(`^ {6}(?:let|var) ${PAT}`, 'gm')) || []).length;
console.log('  declaraciones sueltas que quedan:', sueltas);

// La sangría, que ya se ha torcido dos veces. Ampliando se comprueba además que los campos nuevos
// han caído DENTRO del objeto y no detrás: ocho espacios y por encima del «};».
const bien = new RegExp(`^ {6}const ${objeto} = \\{`, 'm').test(nuevo);
if (ampliar) {
  const i = nuevo.indexOf(`      const ${objeto} = {`);
  const j = nuevo.indexOf(`${NL}      };`, i);
  const dentro = nuevo.slice(i, j);
  const fuera = DEST.filter((d) => !new RegExp(`^ {8}${d.campo}:`, 'm').test(dentro));
  console.log('  campos nuevos dentro del objeto:', DEST.length - fuera.length, 'de', DEST.length,
    fuera.length ? '-> SE HAN QUEDADO FUERA: ' + fuera.map((d) => d.campo).join(', ') : '');
  if (fuera.length) process.exit(1);
}
const torcida = (nuevo.match(new RegExp(`^ *const ${objeto} = \\{`, 'm')) || [''])[0];
console.log('  sangría del objeto:', bien ? 'seis espacios, como el resto'
  : `MAL, ${torcida.length - torcida.trimStart().length} espacios`);
const donde = ampliar ? out.indexOf(`      const ${objeto} = {`) : out.indexOf(bloque);
console.log('  el objeto va en las líneas', ini + 1 + out.slice(0, donde).split('\n').length,
  'y siguientes');
if (!bien) process.exit(1);
