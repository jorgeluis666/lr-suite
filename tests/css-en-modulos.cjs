// Lo que hace seguro sacar CSS del <style> del index a la hoja de su módulo.
//
// Las hojas de los módulos se cargan con <link> en la cabecera, o sea ANTES del <style>. Entre dos
// reglas que alcanzan al mismo elemento manda la especificidad; el orden del documento solo decide
// cuando las dos tienen la MISMA. Así que sacar un bloque solo es inofensivo si ninguno de sus
// selectores repite, exactamente, uno que se quede dentro del <style>. Eso es lo que se mide aquí,
// y se mide para TODAS las hojas, no solo para la que movió la tanda 69: la siguiente tanda que
// saque CSS hereda la comprobación sin escribir nada.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const RAIZ = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const estilo = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));

// Las hojas que el index carga de verdad, en el orden en que las carga.
const HOJAS = [...html.matchAll(/<link rel="stylesheet" href="\.\/([^"?]+)/g)].map((m) => m[1]);

// Las reglas de un CSS: cada selector con las propiedades que declara. Hacen falta las dos cosas,
// porque un selector repetido en dos sitios solo hace daño si las dos reglas declaran la MISMA
// propiedad; si una pone el color y la otra el margen, las dos se aplican y no se pisa nada.
function reglas(css) {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const fuera = [];
  let nivel = 0;
  let buffer = "";
  let pendientes = null;
  for (const ch of limpio) {
    if (ch === "{") {
      const t = buffer.trim();
      if (t && !t.startsWith("@")) {
        pendientes = t.split(",").map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean);
        for (const sel of pendientes) fuera.push({sel, props: new Set()});
      }
      nivel += 1;
      buffer = "";
    } else if (ch === "}") {
      nivel -= 1;
      pendientes = null;
      buffer = "";
    } else if (ch === ";" && nivel > 0) {
      const prop = buffer.split(":")[0].trim();
      if (prop && pendientes) {
        for (const r of fuera.slice(-pendientes.length)) r.props.add(prop);
      }
      buffer = "";
    } else {
      buffer += ch;
    }
  }
  return fuera;
}

function selectores(css) {
  return reglas(css).map((r) => r.sel);
}

const DEL_ESTILO = new Map();
for (const {sel, props} of reglas(estilo)) {
  if (!DEL_ESTILO.has(sel)) DEL_ESTILO.set(sel, new Set());
  for (const prop of props) DEL_ESTILO.get(sel).add(prop);
}

// Nueve selectores están escritos en una hoja de módulo Y en el <style>: ocho de pendientes.css y
// uno de agente-guia.css. Parece que el <style> los pisa, porque se carga después. Se midió
// propiedad por propiedad y no pisa ninguna: el <style> les pone overflow-wrap y word-break, y la
// hoja les pone otras cosas, así que las dos reglas se aplican enteras. Por eso la lista está
// vacía y la comprobación es de verdad, no una excepción: el día que alguien declare en los dos
// sitios la misma propiedad para el mismo selector, esto se pone rojo y nombra cuál.
const PISADAS = {};
test("ninguna propiedad de una hoja de módulo la pisa el <style> del index", () => {
  const choques = [];
  for (const hoja of HOJAS) {
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8");
    const suyas = new Map();
    for (const {sel, props} of reglas(css)) {
      if (!suyas.has(sel)) suyas.set(sel, new Set());
      for (const prop of props) suyas.get(sel).add(prop);
    }
    for (const [sel, props] of suyas) {
      // :root y * son del documento entero: repetirlos no le quita nada a nadie.
      if (sel === ":root" || sel === "*") continue;
      const fuera = DEL_ESTILO.get(sel);
      if (!fuera) continue;
      const sabidas = (PISADAS[hoja] || {})[sel] || [];
      for (const prop of props) {
        if (fuera.has(prop) && !sabidas.includes(prop)) choques.push(`${hoja} «${sel}» { ${prop} }`);
      }
    }
  }
  assert.deepEqual(choques, [],
    "el <style> declara esta misma propiedad para este mismo selector, y se carga después que la "
    + "hoja, así que gana él: quien edite la hoja no verá ningún cambio");
});

test("la lista de propiedades pisadas no se queda pasada", () => {
  // Si alguien arregla una, que la lista deje de nombrarla: una deuda saldada no se queda escrita.
  const fantasmas = [];
  for (const [hoja, porSelector] of Object.entries(PISADAS)) {
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8");
    const suyas = new Map();
    for (const {sel, props} of reglas(css)) {
      if (!suyas.has(sel)) suyas.set(sel, new Set());
      for (const prop of props) suyas.get(sel).add(prop);
    }
    for (const [sel, props] of Object.entries(porSelector)) {
      for (const prop of props) {
        const sigue = suyas.get(sel)?.has(prop) && DEL_ESTILO.get(sel)?.has(prop);
        if (!sigue) fantasmas.push(`${hoja} «${sel}» { ${prop} }`);
      }
    }
  }
  assert.deepEqual(fantasmas, [],
    "esto ya está arreglado: quítalo de PISADAS para que la lista siga diciendo la verdad");
});

test("el CSS de Palabras Clave salió entero del index", () => {
  assert.equal(/\.keywords-/.test(estilo), false,
    "quedó CSS .keywords-* dentro del <style>: o no salió todo, o alguien escribió más ahí");
  const hoja = "src/modules/analisis-palabras-clave/palabras-clave.css";
  assert.ok(HOJAS.includes(hoja), `el index no carga ${hoja}`);
  const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8");
  assert.ok(selectores(css).length > 40, "la hoja se quedó casi vacía");
});

test("la hoja de un módulo no se lleva selectores que no son suyos", () => {
  const css = fs.readFileSync(
    path.join(RAIZ, "src/modules/analisis-palabras-clave/palabras-clave.css"), "utf8");
  const ajenos = selectores(css).filter((sel) => !/^[^\s>+~]*\.keywords-/.test(sel));
  assert.deepEqual(ajenos, [],
    "estos selectores no anclan en .keywords-*, así que viajarían de polizón a otro proyecto con "
    + "la hoja del módulo: " + ajenos.join(", "));
});

test("las tres variantes de .trend siguen juntas en el CSS compartido", () => {
  // .trend.neutral vivía suelta dentro del bloque de Palabras Clave. Es del sistema visual de la
  // Suite, no del módulo, así que la tanda 69 la dejó con su familia en vez de llevársela.
  for (const sel of [".trend", ".trend.bad", ".trend.neutral"]) {
    assert.ok(DEL_ESTILO.has(sel), `${sel} ya no está en el CSS compartido del index`);
  }
  const posicion = (s) => estilo.indexOf(`${s} {`);
  assert.ok(posicion(".trend.neutral") - posicion(".trend") < 900,
    ".trend.neutral volvió a quedarse lejos de .trend: las variantes de una pieza compartida van "
    + "juntas, o la siguiente persona no sabe que existen");
});
