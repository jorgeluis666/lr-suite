'use strict';

// NINGUNA INYECCIÓN ES UN ACCESOR DE UN OBJETO QUE PODRÍA IR POR REFERENCIA
//
// Cuando el index le pasa a un módulo «() => X.campo» o «(v) => { X.campo = v; }», está dando un
// rodeo: dos funciones puente para leer y escribir algo que vive en otro sitio. El rodeo hace falta
// cuando X es una VARIABLE SUELTA que el index reasigna, porque entonces compartirla no sirve: la
// copia del módulo se quedaría con el valor de arranque.
//
// Pero cuando X es un OBJETO que nadie reasigna nunca, el rodeo sobra: basta pasar el objeto. Los
// dos lados miran el mismo, y «X.campo = v» en el módulo se ve en el index. Así reciben ya «sincro»
// supabase.js, lista.js y sincronizacion.js.
//
// Esta guarda vigila que no vuelva a aparecer un accesor de los que sobran. Mira el <script> del
// index con el AST de typescript, busca las llamadas a configurar() y, por cada inyección con forma
// de accesor, comprueba si su objeto se reasigna en algún sitio de index.html o de src/.
//
// Por qué con AST y no con una expresión regular: «() => sincro.cliente» aparece también dentro de
// comentarios y de cadenas, y una regular no distingue una inyección de verdad de un ejemplo
// escrito en la prosa de una cabecera. Este archivo mismo tiene varios.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..', '..');
const ts = require(path.join(RAIZ, 'tests', 'calendar', 'node_modules', 'typescript'));

// LO QUE FALTA POR ARREGLAR, A PROPÓSITO Y CON FECHA DE CADUCIDAD
// Cada entrada es un accesor que sobra y que todavía no se ha quitado. La guarda falla si se añade
// uno nuevo, y TAMBIÉN si una de estas entradas ya no está: así, cuando alguien lo arregle, esta
// lista le obliga a borrar su línea en vez de dejarla mintiendo para siempre.
const PERDONADOS = [
  // identidad.js no usa la lista directamente: construye «suiteUsers = {find, some}» para que el
  // cuerpo que salió del index siga escribiendo «suiteUsers.find(...)» igual que cuando era un
  // array. Pasarle «panelSuite» quitaría el accesor pero no ese adaptador, así que es un cambio
  // de otra naturaleza que el de supabase.js y va aparte.
  'LRIdentidad.leerUsuarios',
];

function scriptDelIndice() {
  const src = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const i = src.indexOf('<script>', src.indexOf('<body'));
  const j = src.indexOf('</script>', i);
  assert.ok(i > 0 && j > i, 'no se encontró el <script> grande del index.html');
  return src.slice(i + '<script>'.length, j);
}

// Un objeto se puede compartir si NADIE le hace «X = algo» en ninguna parte. Se mira en el index y
// en todo src/, porque el muñón «let X = {}» de cada módulo que lo recibe no cuenta: ese es
// justamente el patrón de recibirlo, y se descarta exigiendo que la asignación no venga de deps.
function seReasigna(nombre) {
  const archivos = [path.join(RAIZ, 'index.html')];
  const anda = (d) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) anda(p);
      else if (f.endsWith('.js')) archivos.push(p);
    }
  };
  anda(path.join(RAIZ, 'src'));
  // «X = …» que no sea «.X = …», ni «==», ni la declaración, ni el muñón que lo recibe.
  const re = new RegExp(String.raw`(^|[^.\w$])${nombre}\s*=[^=]`, 'm');
  for (const p of archivos) {
    const txt = fs.readFileSync(p, 'utf8');
    for (const linea of txt.split(/\r?\n/)) {
      if (!re.test(linea)) continue;
      const t = linea.trim();
      if (t.startsWith('//')) continue;                       // un comentario
      if (new RegExp(String.raw`(let|const|var)\s+${nombre}\s*=`).test(t)) continue;  // la declaración
      if (new RegExp(String.raw`${nombre}\s*=\s*deps\.`).test(t)) continue;           // recibirlo
      return `${path.relative(RAIZ, p).replace(/\\/g, '/')}: ${t}`;
    }
  }
  return null;
}

function accesores() {
  const js = scriptDelIndice();
  const sf = ts.createSourceFile('indice.js', js, ts.ScriptTarget.Latest, true);
  const halladas = [];
  const anda = (n) => {
    if (ts.isCallExpression(n) && /configurar$/.test(n.expression.getText())
        && n.arguments[0] && ts.isObjectLiteralExpression(n.arguments[0])) {
      const modulo = (n.expression.getText().match(/LR\w+/) || ['?'])[0];
      for (const p of n.arguments[0].properties) {
        if (!ts.isPropertyAssignment(p) || !ts.isArrowFunction(p.initializer)) continue;
        const t = p.initializer.getText().replace(/\s+/g, ' ');
        const lee = t.match(/^\( ?\) ?=> ?([A-Za-z_$][\w$]*)\.([\w$]+) ?$/);
        const escribe = t.match(/^\( ?\w+ ?\) ?=> ?\{ ?([A-Za-z_$][\w$]*)\.([\w$]+) ?= ?\w+;? ?\}$/);
        const m = lee || escribe;
        if (m) halladas.push({quien: `${modulo}.${p.name.getText()}`, objeto: m[1], campo: m[2]});
      }
    }
    n.forEachChild(anda);
  };
  anda(sf);
  return halladas;
}

test('ningún accesor nuevo donde bastaría pasar el objeto', () => {
  const sobran = [];
  for (const a of accesores()) {
    const donde = seReasigna(a.objeto);
    if (donde) continue;                                   // el objeto se reasigna: el accesor hace falta
    if (PERDONADOS.includes(a.quien)) continue;            // conocido, con su razón escrita arriba
    sobran.push(`${a.quien}: «${a.objeto}.${a.campo}» — a «${a.objeto}» no le hace «${a.objeto} = …» `
      + `nadie, así que pásalo por referencia y lee «${a.objeto}.${a.campo}» dentro del módulo`);
  }
  assert.deepEqual(sobran, [], 'accesores que sobran:\n  ' + sobran.join('\n  '));
});

test('los accesores perdonados siguen existiendo, o se borran de la lista', () => {
  const hay = accesores().map((a) => a.quien);
  const fantasmas = PERDONADOS.filter((p) => !hay.includes(p));
  assert.deepEqual(fantasmas, [], 'ya no están en el index.html, quítalos de PERDONADOS:\n  '
    + fantasmas.join('\n  '));
});

test('supabase.js recibe el objeto, no accesores del cliente', () => {
  const src = fs.readFileSync(path.join(RAIZ, 'src', 'core', 'supabase.js'), 'utf8');
  const cuerpo = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(/if \(deps\.sincro !== undefined\) sincro = deps\.sincro;/.test(cuerpo),
    'supabase.js debería recibir sincro por referencia');
  assert.ok(!/deps\.leerCliente|deps\.guardarCliente/.test(cuerpo),
    'volvieron las funciones puente del cliente a supabase.js');
  assert.ok(/sincro\.cliente = creado;/.test(cuerpo) && /const actual = sincro\.cliente;/.test(cuerpo),
    'supabase.js debería leer y escribir sincro.cliente directamente');
});
