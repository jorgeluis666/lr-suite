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
        for (const sel of pendientes) fuera.push({sel, props: new Map()});
      }
      nivel += 1;
      buffer = "";
    } else if (ch === "}") {
      nivel -= 1;
      pendientes = null;
      buffer = "";
    } else if (ch === ";" && nivel > 0) {
      const corte = buffer.indexOf(":");
      const prop = corte < 0 ? "" : buffer.slice(0, corte).trim();
      const valor = corte < 0 ? "" : buffer.slice(corte + 1).trim().replace(/\s+/g, " ");
      if (prop && pendientes) {
        for (const r of fuera.slice(-pendientes.length)) r.props.set(prop, valor);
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
  if (!DEL_ESTILO.has(sel)) DEL_ESTILO.set(sel, new Map());
  for (const [prop, valor] of props) DEL_ESTILO.get(sel).set(prop, valor);
}

// Cuanto pesa un selector. El <style> va despues que las hojas, así que con el mismo peso gana él.
function especificidad(sel) {
  const limpio = sel.replace(/::?[a-z-]+(\([^)]*\))?/g, " ");
  return (limpio.match(/#[\w-]+/g) || []).length * 10000
    + ((limpio.match(/\.[\w-]+/g) || []).length + (limpio.match(/\[[^\]]+\]/g) || []).length) * 100
    + (limpio.match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) || []).length;
}

// Las clases que un selector simple exige: el elemento ha de llevarlas todas a la vez.
function clasesQueExige(sel) {
  if (/[\s>+~]/.test(sel)) return null;
  if (/:(?!not\()/.test(sel.replace(/\.[\w-]+/g, ""))) return null;
  const clases = (sel.match(/\.[\w-]+/g) || []).map((c) => c.slice(1));
  return clases.length ? clases : null;
}

// Las combinaciones de clases que el código escribe de verdad en un class="…".
const COMBINACIONES = [];
(function recorrer(dir) {
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    if (["node_modules", ".git", "assets", "tests"].includes(e.name)) continue;
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) { recorrer(ruta); continue; }
    if (!/\.(js|html)$/.test(e.name)) continue;
    for (const m of fs.readFileSync(ruta, "utf8").matchAll(/class="([^"${}]*)"/g)) {
      const cs = m[1].trim().split(/\s+/).filter(Boolean);
      if (cs.length > 1) COMBINACIONES.push(new Set(cs));
    }
  }
})(RAIZ);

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
      if (!suyas.has(sel)) suyas.set(sel, new Map());
      for (const [prop, valor] of props) suyas.get(sel).set(prop, valor);
    }
    for (const [sel, props] of suyas) {
      // :root y * son del documento entero: repetirlos no le quita nada a nadie.
      if (sel === ":root" || sel === "*") continue;
      const fuera = DEL_ESTILO.get(sel);
      if (!fuera) continue;
      const sabidas = (PISADAS[hoja] || {})[sel] || [];
      for (const [prop, valor] of props) {
        if (!fuera.has(prop) || fuera.get(prop) === valor) continue;   // mismo valor: da igual quién gane
        if (sabidas.includes(prop)) continue;
        choques.push(`${hoja} «${sel}» { ${prop} }: la hoja pide ${valor} y el <style> ${fuera.get(prop)}`);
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
      if (!suyas.has(sel)) suyas.set(sel, new Map());
      for (const [prop, valor] of props) suyas.get(sel).set(prop, valor);
    }
    for (const [sel, props] of Object.entries(porSelector)) {
      for (const prop of props) {
        const mia = suyas.get(sel)?.get(prop);
        const suya = DEL_ESTILO.get(sel)?.get(prop);
        if (mia === undefined || suya === undefined || mia === suya) {
          fantasmas.push(`${hoja} «${sel}» { ${prop} }`);
        }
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

// El agujero que dejó la primera versión de este archivo, y que encontró el revisor automático del
// PR 230: dos selectores DISTINTOS, con el mismo peso, que alcanzan al mismo elemento porque lleva
// varias clases a la vez. `.keywords-metrics` en la hoja y `.metrics` en el <style> no comparten ni
// una letra, pero el contenedor lleva las dos (class="metrics keywords-metrics"), así que compiten.
// Mientras las dos reglas vivían en el <style> ganaba la del módulo por ir escrita más abajo; al
// sacarla a una hoja que se carga antes, pasó a perder, y los seis indicadores habrían salido en
// cuatro columnas. Comparar nombres de selector no lo ve. Hay que cruzar las combinaciones de clases
// que el código escribe de verdad con el peso de cada regla.
//
// Estas tres llevan así desde antes de la tanda 69 y son de módulos que no toca: el valor de la
// hoja no se aplica y manda el del <style>. Se nombran con los dos valores para que arreglar una
// sea quitarla de aquí, y para que ninguna nueva pase.
const PIERDEN_DESDE_ANTES = [
  "src/modules/prospeccion/acrm-tandas.css «.acrm-tanda-aviso» vs «.small» { font-size }",
  "src/modules/prospeccion/acrm-tandas.css «.acrm-tanda-que» vs «.small» { font-size }",
  "src/modules/prospeccion/acrm-mensajes.css «.acrm-msg-refrescar» vs «.btn» { height }",
  "src/modules/prospeccion/acrm-mensajes.css «.acrm-msg-refrescar» vs «.btn» { padding }",
];

test("ninguna regla de una hoja la gana otra del <style> por llegar después", () => {
  const delEstilo = reglas(estilo);
  const choques = new Set();
  for (const hoja of HOJAS) {
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8");
    for (const mia of reglas(css)) {
      const clasesMias = clasesQueExige(mia.sel);
      if (!clasesMias) continue;
      const peso = especificidad(mia.sel);
      for (const suya of delEstilo) {
        if (suya.sel === mia.sel) continue;            // ese caso lo mira la prueba de arriba
        if (especificidad(suya.sel) !== peso) continue; // distinto peso: decide el peso, no el orden
        const clasesSuyas = clasesQueExige(suya.sel);
        if (!clasesSuyas) continue;
        // ¿Hay algún elemento de verdad que lleve a la vez las clases de las dos reglas?
        const coinciden = COMBINACIONES.some((juntas) =>
          clasesMias.every((c) => juntas.has(c)) && clasesSuyas.every((c) => juntas.has(c)));
        if (!coinciden) continue;
        for (const [prop, valor] of mia.props) {
          if (!suya.props.has(prop) || suya.props.get(prop) === valor) continue;
          choques.add(`${hoja} «${mia.sel}» vs «${suya.sel}» { ${prop} }`);
        }
      }
    }
  }
  const nuevos = [...choques].filter((c) => !PIERDEN_DESDE_ANTES.includes(c));
  assert.deepEqual(nuevos, [],
    "el <style> se carga después y pesa lo mismo, así que gana él: la regla de la hoja no se aplica. "
    + "Súbele el peso al selector de la hoja (por ejemplo .a.b en vez de .a) o deja la regla donde "
    + "estaba");
});

test("la lista de las que ya perdían no se queda pasada", () => {
  const delEstilo = reglas(estilo);
  const vivos = new Set();
  for (const hoja of HOJAS) {
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8");
    for (const mia of reglas(css)) {
      const clasesMias = clasesQueExige(mia.sel);
      if (!clasesMias) continue;
      const peso = especificidad(mia.sel);
      for (const suya of delEstilo) {
        if (suya.sel === mia.sel || especificidad(suya.sel) !== peso) continue;
        const clasesSuyas = clasesQueExige(suya.sel);
        if (!clasesSuyas) continue;
        const coinciden = COMBINACIONES.some((juntas) =>
          clasesMias.every((c) => juntas.has(c)) && clasesSuyas.every((c) => juntas.has(c)));
        if (!coinciden) continue;
        for (const [prop, valor] of mia.props) {
          if (suya.props.has(prop) && suya.props.get(prop) !== valor) {
            vivos.add(`${hoja} «${mia.sel}» vs «${suya.sel}» { ${prop} }`);
          }
        }
      }
    }
  }
  const arreglados = PIERDEN_DESDE_ANTES.filter((c) => !vivos.has(c));
  assert.deepEqual(arreglados, [],
    "esto ya está arreglado: quítalo de PIERDEN_DESDE_ANTES para que la lista diga la verdad");
});

// Una clase que el <style> viste y que nadie se pone. Es el otro modo de que el CSS del index
// engorde: no por lo que se escribe, sino por lo que se deja. Una regla cuya clase ya no aparece en
// ningún class= no se puede probar en el navegador ni se nota al borrarla, así que sobrevive a
// cualquier limpieza hecha a ojo. La tanda 70 encontró 23 en el <style>, de ocho módulos, y quitó
// las ocho de Clientes (90 líneas). Las otras quince quedan aquí declaradas, con su módulo, para
// que se vea de quién es cada una y para que el número no vuelva a subir sin que nadie lo note.
//
// Dos de ellas son una funcionalidad a medias, no un descuido: «tono-gasto» y «tono-acrm» son el
// color de la burbuja del agente de Alertas de Gasto y del ACRM. El comentario del index promete
// tres colores —azul Pendientes, ámbar Gasto, verde ACRM— y solo el azul llega a pintarse. Borrar
// esas dos reglas dejaría además pasada una guarda ajena (tests/css-pendientes.cjs las nombra), así
// que se quedan hasta que se decida si los otros dos agentes tendrán su color.
const MUERTAS_TOLERADAS = {
  "acrm-accion": "prospeccion",
  "acrm-agente-boton": "prospeccion",
  "acrm-seguimiento-boton": "prospeccion",
  "tono-acrm": "prospeccion",
  "tono-gasto": "alertas-gasto",
  "agenda-cal-todo": "agenda",
  "agenda-dia": "agenda",
  "category-create-panel": "categorias",
  "module-access-details": "usuarios-claves",
  "module-access-summary": "usuarios-claves",
  "month-chip": "calendario",
  "month-period": "calendario",
  "quote-actions": "prospeccion (cotizaciones)",
  "quote-kpi-inputs": "prospeccion (cotizaciones)",
  "quote-kpis": "prospeccion (cotizaciones)",
  "user-form": "usuarios-claves",
};

// Dónde buscar si alguien se pone la clase: SOLO donde se construye la interfaz. Acotarlo importa,
// y las dos veces que me lo salté la guarda se quedó ciega:
//
//   - Con el index entero, el <style> se encuentra a sí mismo y toda clase parece viva (cero
//     muertas). Por eso aquí se lee el index sin su <style>.
//   - Con tests/ y los .md dentro, este mismo archivo y MODULARIDAD.md nombran las clases muertas
//     al declararlas, así que volvían a parecer vivas y la prueba pasaba sin medir nada.
//
// La pregunta es si el código que pinta la pantalla se pone la clase, y eso solo ocurre en los .js
// de src y en los .html. Una mención en una prueba o en la documentación no viste a nadie.
function dondeSePonenLasClases() {
  const textos = [html.slice(0, html.indexOf("<style>")) + html.slice(html.indexOf("</style>"))];
  for (const otro of fs.readdirSync(RAIZ)) {
    if (otro === "index.html" || !otro.endsWith(".html")) continue;
    textos.push(fs.readFileSync(path.join(RAIZ, otro), "utf8"));
  }
  (function rec(dir) {
    for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
      if (e.name === "node_modules") continue;
      const ruta = path.join(dir, e.name);
      if (e.isDirectory()) { rec(ruta); continue; }
      if (!/\.(js|html)$/.test(e.name)) continue;
      textos.push(fs.readFileSync(ruta, "utf8"));
    }
  })(path.join(RAIZ, "src"));
  return textos.join("\n");
}

test("ninguna clase nueva del <style> se queda sin que nadie se la ponga", () => {
  const vestidas = new Set();
  for (const m of estilo.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.([a-zA-Z][\w-]*)/g)) {
    vestidas.add(m[1]);
  }
  const enElRepo = dondeSePonenLasClases();
  const muertas = [...vestidas].filter((c) => !enElRepo.includes(c)).sort();
  const nuevas = muertas.filter((c) => !(c in MUERTAS_TOLERADAS));
  assert.deepEqual(nuevas, [],
    "el <style> viste clases que nadie se pone: o alguien dejó de usarlas y sobra la regla, o la " +
    "clase se escribe mal en algún sitio. Si de verdad sobran, bórralas; si no, arregla el class=");
});

test("la lista de muertas toleradas no se queda pasada", () => {
  const vestidas = new Set();
  for (const m of estilo.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.([a-zA-Z][\w-]*)/g)) {
    vestidas.add(m[1]);
  }
  const enElRepo = dondeSePonenLasClases();
  const resueltas = Object.keys(MUERTAS_TOLERADAS)
    .filter((c) => !vestidas.has(c) || enElRepo.includes(c));
  assert.deepEqual(resueltas, [],
    "estas ya no están muertas (o ya no existen): quítalas de MUERTAS_TOLERADAS");
});
