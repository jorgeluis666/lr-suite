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
  // Guardar lo que haya en el buffer como declaración. Hace falta en el «;» y TAMBIÉN en el «}»:
  // la última declaración de un bloque puede no llevar punto y coma, y así está escrita media Suite
  // —«.acrm-msg-editar{visibility:visible}»—. Mientras esto solo miraba el «;», esa última
  // declaración no existía para ninguna de estas pruebas. No fallaba nada: simplemente medían de
  // menos, en verde, desde la tanda 69. Apareció al morder la prueba del @media y ver que no saltaba
  // con un choque que era evidente a mano.
  const soltar = () => {
    const corte = buffer.indexOf(":");
    const prop = corte < 0 ? "" : buffer.slice(0, corte).trim();
    const valor = corte < 0 ? "" : buffer.slice(corte + 1).trim().replace(/\s+/g, " ");
    if (prop && pendientes) {
      for (const r of fuera.slice(-pendientes.length)) r.props.set(prop, valor);
    }
    buffer = "";
  };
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
      if (nivel > 0) soltar();
      nivel -= 1;
      pendientes = null;
      buffer = "";
    } else if (ch === ";" && nivel > 0) {
      soltar();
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
//
// Los dos puntos cuentan, y durante muchísimas tandas no contaron: esta función los borraba junto
// con su nombre antes de contar nada, así que «.btn:hover» pesaba lo mismo que «.btn». CSS dice otra
// cosa: una pseudo-clase (:hover, :focus, :disabled) pesa como una clase, y un pseudo-elemento
// (::before, ::after) como un elemento. Con el peso mal, «.btn:hover» salía a 100 y «.x.btn» a 200,
// y ninguna comparación los emparejaba nunca: en el navegador empatan a 200 y gana el <style> por
// ir después. De ahí salieron los tres botones de borrar que se encendían en azul (tandas 74 y 76),
// y por eso hubo que encontrarlos a mano.
//
// «:not(X)» e «:is(X)» no pesan por sí mismos: pesa lo que llevan dentro.
function especificidad(sel) {
  let limpio = sel.replace(/:(not|is)\(([^)]*)\)/g, " $2 ");
  const pseudoElementos = (limpio.match(/::[a-z-]+/g) || []).length;
  limpio = limpio.replace(/::[a-z-]+/g, " ");
  const pseudoClases = (limpio.match(/:[a-z-]+(\([^)]*\))?/g) || []).length;
  limpio = limpio.replace(/:[a-z-]+(\([^)]*\))?/g, " ");
  return (limpio.match(/#[\w-]+/g) || []).length * 10000
    + ((limpio.match(/\.[\w-]+/g) || []).length + (limpio.match(/\[[^\]]+\]/g) || []).length
      + pseudoClases) * 100
    + (limpio.match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) || []).length + pseudoElementos;
}

// Las clases que un selector simple exige: el elemento ha de llevarlas todas a la vez.
//
// Lo de dentro de un «:not(…)» se tira antes de contar, y es justo lo contrario de lo que estas
// funciones buscan: en «.keywords-sync-status:not(.error)» el elemento NO lleva «error». Contarla
// como exigida pedia que las dos clases convivieran en un class= real, cosa que no pasa nunca, asi
// que la regla se saltaba todas sus comparaciones. La guarda se relajaba sola, en verde.
function sinLoQueNiega(sel) {
  return sel.replace(/:not\([^)]*\)/g, "");
}

function clasesQueExige(sel) {
  if (/[\s>+~]/.test(sel)) return null;
  if (/:(?!not\()/.test(sel.replace(/\.[\w-]+/g, ""))) return null;
  const clases = (sinLoQueNiega(sel).match(/\.[\w-]+/g) || []).map((c) => c.slice(1));
  return clases.length ? clases : null;
}

// Los estados que un elemento toma y suelta solo, sin que el codigo le cambie el class=.
const ESTADOS = /:(hover|focus|focus-visible|focus-within|active|disabled|checked|valid|invalid)\b/;

// Lo mismo que clasesQueExige, pero sin rendirse ante un estado: «.btn:hover» exige «.btn» igual
// que «.btn», solo que ademas pide que el raton este encima. Los pseudo-ELEMENTOS si la hacen
// rendirse, y no es lo mismo: «::before» no viste al elemento, viste a una caja que el elemento
// genera, asi que no le disputa ninguna propiedad.
function clasesQueExigeAunEnUnEstado(sel) {
  if (/[\s>+~]/.test(sel)) return null;
  if (/::/.test(sel)) return null;
  const sinClases = sel.replace(/\.[\w-]+/g, "");
  if (/:(?!not\()/.test(sinClases.replace(ESTADOS, ""))) return null;
  const clases = (sinLoQueNiega(sel).match(/\.[\w-]+/g) || []).map((c) => c.slice(1));
  return clases.length ? clases : null;
}

// El contenido de cada class="…" de un archivo. Parece que bastaría un regex, y no basta: la Suite
// escribe casi todas sus clases dentro de plantillas, y ahí dentro hay comillas dobles.
//
//   class="notif-panel ${tab === "funciones-ia" ? "funciones-ia" : ""}"
//
// Con /class="([^"]*)"/ eso se corta en la comilla de «funciones-ia» y la clase nunca se ve. Con
// /class="([^"${}]*)"/ —lo que hacía esta guarda— el class= entero se descarta por llevar un ${}.
// Las dos formas dejaban fuera 90 clases, y no en silencio inofensivo: una clase que no se ve
// cuenta como «de nadie», y una regla que la menciona se da por anclada en algo propio cuando no lo
// está. La guarda medía menos de lo que decía medir, en verde.
//
// Esto avanza a mano hasta la comilla que cierra de verdad, saltándose lo que haya dentro de ${…}.
function trozosDeClass(txt) {
  const fuera = [];
  let i = 0;
  while ((i = txt.indexOf('class="', i)) !== -1) {
    i += 7;
    let j = i;
    let prof = 0;
    while (j < txt.length) {
      if (txt[j] === "$" && txt[j + 1] === "{") { prof += 1; j += 2; continue; }
      if (prof > 0 && txt[j] === "{") { prof += 1; j += 1; continue; }
      if (prof > 0 && txt[j] === "}") { prof -= 1; j += 1; continue; }
      if (prof === 0 && txt[j] === '"') break;
      j += 1;
    }
    fuera.push(txt.slice(i, j));
    i = j;
  }
  return fuera;
}

// De un trozo de class=, los nombres que pueden ser una clase. Lo de dentro de un ${…} viene con
// operadores y nombres de variable pegados, así que se parte por todo eso y se queda lo que tiene
// forma de clase. Cuela alguna palabra suelta («gasto», «con»), y eso no hace daño: una palabra de
// más en el mapa solo puede añadir un caso a revisar, nunca esconder uno.
function clasesDelTrozo(trozo) {
  return trozo.split(/[\s${}'"+()?:]+/).filter((x) => /^[a-zA-Z][\w-]*$/.test(x));
}

// Las combinaciones de clases que el código escribe de verdad en un class="…".
const COMBINACIONES = [];
(function recorrer(dir) {
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    if (["node_modules", ".git", "assets", "tests"].includes(e.name)) continue;
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) { recorrer(ruta); continue; }
    if (!/\.(js|html)$/.test(e.name)) continue;
    for (const trozo of trozosDeClass(fs.readFileSync(ruta, "utf8"))) {
      const cs = clasesDelTrozo(trozo);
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
// Dos reglas pueden estar en el mismo class= y no encontrarse nunca, porque las pone un ternario
// que elige una u otra. Eso no es un choque: es la misma decisión escrita en dos sitios. Ya pasaba
// con .trend.bad y .trend.neutral, y el panel de avisos trae dos más:
//
//   class="notif-panel ${tab === "funciones-ia" ? "funciones-ia" : ""} ${… === "pendientes" ? …}"
//
// «funciones-ia» pide que la pestaña sea funciones-ia; «from-board» y «pendientes» piden que sea
// pendientes, y «tab» sale de «notificationsTab». Son el mismo dato con dos valores, así que no hay
// un panel que lleve las dos clases. Se declaran con la condición para que se pueda comprobar en el
// código en vez de fiarse de esta nota.
const NUNCA_COINCIDEN = [
  "src/modules/lista-pendientes/agente-guia.css «.notif-panel.funciones-ia» vs «.notif-panel.pendientes» { width }",
  "src/modules/lista-pendientes/agente-guia.css «.notif-panel.funciones-ia» vs «.notif-panel.from-board» { max-height }",
];

const PIERDEN_DESDE_ANTES = [
  // Una fecha sin valor lleva las dos clases (tablero-pantalla.js: class="task-date ${… : "empty"}")
  // y «.empty» pesa lo mismo, así que le gana el color desde que pendientes.css salió del <style>.
  // Es de otro módulo y de otra tanda: se declara, no se arregla aquí.
  "src/modules/lista-pendientes/pendientes.css «.task-date» vs «.empty» { color }",
  // Las cinco del botón de borrar y de los dos textos de tandas se arreglaron en la tanda 74,
  // poniéndoles en el selector la otra clase que el elemento ya lleva. Quedan las dos del botón de
  // refrescar, que son de tamaño y no de color: pide 28px de alto y «0 10px» de relleno, y «.btn» le
  // impone 40px y «0 14px». Se dibuja como un botón normal en vez de como el botoncito que quería
  // ser. Arreglarlo encoge un botón que hoy se ve a su tamaño en dos sitios (acrm-mensajes.js:446 y
  // :492), así que es un cambio que se nota y va con su propia mirada, no de paso.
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
  const nuevos = [...choques]
    .filter((c) => !PIERDEN_DESDE_ANTES.includes(c) && !NUNCA_COINCIDEN.includes(c));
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

// Una regla de hoja puede ganar en reposo y perderse en cuanto el elemento entra en un estado. Es
// el defecto que salio tres veces en esta campana, las tres en el mismo sitio: un boton de borrar
// que lleva «.btn» ademas de su clase propia. «.btn:hover» pone color, background y border-color y
// pesa (0,2,0); la regla de la hoja pesaba menos o empataba, y se carga antes, asi que en cuanto el
// raton llegaba el rojo se perdia y el boton se encendia en el azul de marca. El de confirmar un
// borrado se volvia azul entero.
//
// Ninguna guarda lo vio, por dos motivos que estan arreglados mas arriba: «especificidad» borraba
// los dos puntos antes de contar, asi que «.btn:hover» pesaba 100 y no se emparejaba con nada, y
// «clasesQueExige» se rendia al verlos. Los tres defectos se encontraron a mano, leyendo la regla
// de al lado.
//
// Lo que se mira aqui es estrecho a proposito: solo avisa cuando la regla que gana NO es una
// version mas especifica de la de la hoja. Que «.x.is-synced» pise a «.x» es el patron normal; lo
// que no lo es, es que «.btn:hover» -otra clase, la compartida- le quite el color a
// «.agentes-borrar» porque el estado le da el peso que le faltaba.
function loQuePierdeUnEstado() {
  const delEstilo = reglas(estilo);
  const deLasHojas = HOJAS.flatMap((h) => reglas(fs.readFileSync(path.join(RAIZ, h), "utf8")));
  const avisos = new Set();
  for (const hoja of HOJAS) {
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8");
    for (const mia of reglas(css)) {
      const clasesMias = clasesQueExigeAunEnUnEstado(mia.sel);
      if (!clasesMias) continue;
      const peso = especificidad(mia.sel);
      for (const suya of delEstilo) {
        if (suya.sel === mia.sel) continue;
        if (!ESTADOS.test(suya.sel) && !ESTADOS.test(mia.sel)) continue;  // sin estado ya lo miran otras
        // Un boton apagado tiene que verse apagado: que «.btn:disabled» se imponga a lo que el
        // modulo pinta es justamente lo que se quiere, en todos los casos y sin excepcion conocida.
        // Declararlo uno a uno llenaria la lista de abajo de entradas que nadie va a querer tocar.
        if (/:disabled/.test(suya.sel)) continue;
        if (especificidad(suya.sel) < peso) continue;  // pesa menos: la hoja gana igual
        const clasesSuyas = clasesQueExigeAunEnUnEstado(suya.sel);
        if (!clasesSuyas) continue;
        // Si la del <style> pide todas las clases de la mia y alguna mas, es una version mas
        // especifica de la misma regla y que pise es lo que se espera de ella.
        if (clasesMias.every((c) => clasesSuyas.includes(c))) continue;
        const conviven = COMBINACIONES.some((juntas) =>
          clasesMias.every((c) => juntas.has(c)) && clasesSuyas.every((c) => juntas.has(c)));
        if (!conviven) continue;
        const estado = (suya.sel.match(ESTADOS) || [""])[0];
        for (const [prop, valor] of mia.props) {
          if (!suya.props.has(prop) || suya.props.get(prop) === valor) continue;
          // Si el modulo ya se ha ocupado del estado -una regla suya, en ese mismo estado, que
          // declare la propiedad y pese mas-, no hay nada que avisar: es justo el arreglo que se
          // pide. Asi quedaron los tres botones de borrar de las tandas 74 y 76.
          const cubierto = deLasHojas.some((otra) => {
            if (!otra.sel.includes(estado)) return false;
            if (!otra.props.has(prop)) return false;
            if (especificidad(otra.sel) <= especificidad(suya.sel)) return false;
            const suyas = clasesQueExigeAunEnUnEstado(otra.sel);
            return suyas && clasesMias.every((c) => suyas.includes(c));
          });
          if (cubierto) continue;
          avisos.add(`${hoja} «${mia.sel}» la pierde en «${suya.sel}» { ${prop} }`);
        }
      }
    }
  }
  return avisos;
}

const PIERDEN_EN_UN_ESTADO = [];
// Las dos funciones de arriba se arreglaron en la tanda 77 y nada de lo que hay hoy en el CSS las
// ejercita en los casos que fallaban: el unico selector con «:not(» de una hoja no tiene rival a su
// peso. Asi que el contrato se fija aqui, a mano. Si alguien las vuelve a dejar como estaban, estas
// dos saltan aunque el CSS no haya cambiado.
test("el peso de un selector cuenta los dos puntos como manda CSS", () => {
  assert.equal(especificidad(".btn"), 100, "una clase");
  assert.equal(especificidad(".btn:hover"), 200, "una pseudo-clase pesa como una clase");
  assert.equal(especificidad(".btn:disabled"), 200);
  assert.equal(especificidad(".a.b"), 200, "y por eso «.btn:hover» empata con «.a.b»");
  assert.equal(especificidad(".btn::before"), 101, "un pseudo-elemento pesa como un elemento");
  assert.equal(especificidad("a:hover"), 101);
  assert.equal(especificidad(".a:not(.b)"), 200, "«:not» no pesa; pesa lo que lleva dentro");
  assert.equal(especificidad("#x .a span"), 10101, "un id, una clase y un elemento");
});

test("clasesQueExige no cuenta como exigida la clase que el selector niega", () => {
  assert.deepEqual(clasesQueExige(".a:not(.b)"), ["a"],
    "en «.a:not(.b)» el elemento lleva «a» y justamente NO lleva «b»");
  assert.deepEqual(clasesQueExige(".a.b"), ["a", "b"]);
  assert.equal(clasesQueExige(".a:hover"), null, "esta si se rinde ante un estado; la otra no");
  assert.deepEqual(clasesQueExigeAunEnUnEstado(".a:hover"), ["a"]);
  assert.deepEqual(clasesQueExigeAunEnUnEstado(".a.b:hover"), ["a", "b"]);
  assert.equal(clasesQueExigeAunEnUnEstado(".a::before"), null,
    "un pseudo-elemento no viste al elemento, viste a una caja que el elemento genera");
  assert.equal(clasesQueExigeAunEnUnEstado(".a .b"), null, "descendientes, todavia fuera");
});
test("ninguna regla de una hoja la pierde cuando el elemento entra en un estado", () => {
  const nuevos = [...loQuePierdeUnEstado()].filter((c) => !PIERDEN_EN_UN_ESTADO.includes(c)).sort();
  assert.deepEqual(nuevos, [],
    "en ese estado manda la regla del <style>, que pesa igual o mas y se carga despues: lo que pone "
    + "la hoja no se ve. Declara la propiedad tambien en el estado, o subele el peso al selector "
    + "poniendole la otra clase que el elemento ya lleva");
});

test("la lista de las que pierden en un estado no se queda pasada", () => {
  const vivos = loQuePierdeUnEstado();
  const arreglados = PIERDEN_EN_UN_ESTADO.filter((c) => !vivos.has(c));
  assert.deepEqual(arreglados, [],
    "esto ya esta arreglado: quitalo de PIERDEN_EN_UN_ESTADO para que la lista diga la verdad");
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
  // Las dos de «module-access-» salieron en la tanda 78, al bajar Acceso a su hoja: eran muertas de
  // verdad -nadie las escribe y sesion.js no usa un <details>- y se borraron en vez de mudarse.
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

// La tercera forma de que el CSS de un módulo deje de ser suyo, y la que va contra el objetivo de
// todo esto: una regla de la hoja de un módulo que alcanza elementos de OTRO. Pasa cuando el
// selector no está anclado en nada propio —ninguna clase que solo use ese módulo, ningún id suyo—,
// así que cualquiera que se ponga esa clase recibe el estilo desde una hoja que quizá no cargue.
//
// Importa porque la Suite se va a instalar por piezas. Si Clientes depende de la hoja de Anuncios
// para pintar un filtro, llevarse Clientes y no Anuncios deja el filtro sin estilo, y no hay error
// que lo avise: se ve mal y ya.
//
// Ojo con lo que NO es un caso: «.gasto-canal-card > .small» redefine «.small» solo dentro de una
// tarjeta del módulo, y eso está bien; es el patrón normal y hay medio centenar así. Lo que se mide
// aquí es el selector SIN ancla, que es otra cosa.
//
// De los seis que hubo, cinco se arreglaron en la tanda 73 subiendo la regla al <style>: las dos de
// «.ads-filter», que Anuncios y Clientes comparten de hecho, y las cuatro del panel de la campana
// que vivían en la hoja del agente de Pendientes. Cada base subió CON su @media, que es la parte
// que se puede olvidar: si la base sube y el @media se queda abajo, pesan lo mismo y el <style> se
// carga después, así que el @media deja de aplicarse y el fallo solo se ve al estrechar la ventana.
//
// El que queda no se arregla moviendo CSS. «.acrm-mensajes-toggle» la escribe el propio index.html
// (línea 8262), porque el panel del ACRM todavía está ahí en vez de en su módulo. Subir su regla al
// <style> sería llevar CSS del ACRM al CSS compartido, justo al revés de lo que busca todo esto, y
// no arreglaría nada: el botón seguiría en el index de un proyecto que no instale el ACRM. Se
// arregla cuando el panel se vaya a su módulo, no antes. Queda aquí para que no se pierda.
const ALCANZAN_A_OTRO_MODULO = [
  "src/modules/prospeccion/acrm-mensajes.css «.acrm-mensajes-toggle span» -> (index)",
];

// Qué módulos se ponen cada clase. El dueño de un archivo es su carpeta bajo src/modules; lo que
// vive en el index o fuera cuenta como «(index)», que siempre está cargado.
function quienSePoneCadaClase() {
  const fuera = new Map();
  (function rec(dir) {
    for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
      if (e.name === "node_modules") continue;
      const ruta = path.join(dir, e.name);
      if (e.isDirectory()) { rec(ruta); continue; }
      if (!/\.(js|html)$/.test(e.name)) continue;
      const rel = path.relative(RAIZ, ruta).replace(/\\/g, "/");
      const m = rel.match(/^src\/modules\/([^/]+)\//);
      const duenno = m ? m[1] : "(index)";
      for (const trozo of trozosDeClass(fs.readFileSync(ruta, "utf8"))) {
        for (const cl of clasesDelTrozo(trozo)) {
          if (!fuera.has(cl)) fuera.set(cl, new Set());
          fuera.get(cl).add(duenno);
        }
      }
    }
  })(RAIZ);
  return fuera;
}

function reglasQueAlcanzanAOtroModulo() {
  const porClase = quienSePoneCadaClase();
  const fuera = new Set();
  for (const hoja of HOJAS) {
    const m = hoja.match(/^src\/modules\/([^/]+)\//);
    if (!m) continue;
    const duenno = m[1];
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const r of css.matchAll(/([^{}]+)\{/g)) {
      const sel = r[1].trim();
      if (!sel || sel.startsWith("@")) continue;
      for (const uno of sel.split(",").map((x) => x.trim().replace(/\s+/g, " "))) {
        if (/#[\w-]+/.test(uno)) continue;   // un id ancla tanto como una clase propia
        const clases = [...new Set((uno.match(/\.([\w-]+)/g) || []).map((x) => x.slice(1)))];
        if (!clases.length) continue;
        const propia = clases.some((c) => {
          const d = porClase.get(c);
          return !d || (d.size === 1 && d.has(duenno));
        });
        if (propia) continue;
        const otros = [...new Set(clases.flatMap((c) =>
          [...(porClase.get(c) || [])].filter((d) => d !== duenno)))].sort();
        fuera.add(`${hoja} «${uno}» -> ${otros.join(" ")}`);
      }
    }
  }
  return fuera;
}

test("ninguna regla nueva de una hoja alcanza elementos de otro módulo", () => {
  const vivos = reglasQueAlcanzanAOtroModulo();
  const nuevos = [...vivos].filter((c) => !ALCANZAN_A_OTRO_MODULO.includes(c)).sort();
  assert.deepEqual(nuevos, [],
    "una regla de la hoja de un módulo está vistiendo elementos de otro: ánclala en algo propio " +
    "(una clase que solo use ese módulo, o su id), o sube la regla al CSS compartido del index");
});

test("la lista de reglas que alcanzan a otro módulo no se queda pasada", () => {
  const vivos = reglasQueAlcanzanAOtroModulo();
  const arreglados = ALCANZAN_A_OTRO_MODULO.filter((c) => !vivos.has(c));
  assert.deepEqual(arreglados, [],
    "esto ya está arreglado: quítalo de ALCANZAN_A_OTRO_MODULO");
});

test("el CSS del panel de Alertas de Gasto salió entero del index", () => {
  const hoja = "src/modules/alertas-gasto/gasto-panel.css";
  assert.ok(HOJAS.includes(hoja), "el index ya no carga la hoja del panel de gasto");
  // Lo único .gasto-* que puede quedar en el <style>, y cada cosa por su razón.
  const SE_QUEDAN = [".gasto-vejez", ".gasto-mes", ".gasto-fila-foco"];
  const dentro = selectores(estilo)
    .filter((sel) => /(^|[\s>+~])\.gasto-/.test(sel))
    .filter((sel) => !SE_QUEDAN.some((q) => sel.startsWith(q)));
  assert.deepEqual(dentro, [],
    "quedó CSS del panel de gasto en el index: o se fue a medias, o alguien escribió ahí uno nuevo");
});

test("el aviso de informe atrasado sigue siendo de los dos que lo pintan", () => {
  // .gasto-vejez y .notif-vejez comparten declaración: el panel de gasto y la campana pintan el
  // mismo aviso. Si una se va a la hoja del módulo, la otra se queda sin estilo o se duplican los
  // valores. Es el mismo caso que .trend.neutral en la 69, y se resuelve igual: las dos se quedan.
  const hoja = fs.readFileSync(
    path.join(RAIZ, "src/modules/alertas-gasto/gasto-panel.css"), "utf8");
  assert.ok(!/\.gasto-vejez/.test(hoja.replace(/\/\*[\s\S]*?\*\//g, "")),
    ".gasto-vejez se fue a la hoja del módulo y deja a la campana sin su aviso");
  for (const sel of [".gasto-vejez", ".notif-vejez"]) {
    assert.ok(selectores(estilo).some((s) => s.startsWith(sel)),
      `${sel} ya no está en el CSS compartido del index`);
  }
});

// Subirle el peso a un selector para que gane una pelea lo mete en otra, contra su propio @media.
// Pasó al arreglar «.keywords-sync-status» en esta misma tanda: la regla base subió a dos clases
// para ganarle a «.small», y con eso empezó a ganarle también al @media de 1040px que la devuelve a
// «max-width: none» en pantalla estrecha. El arreglo de un defecto había traído otro, invisible por
// encima de 1040px. Lo vio la comparación de valores calculados a los dos lados del corte, no una
// prueba: por eso existe esta, para que la próxima no dependa de acordarse de mirar.
//
// Una regla de dentro del @media pierde cuando otra de fuera, más específica, exige un subconjunto
// de sus clases (así que alcanza a los mismos elementos) y declara la misma propiedad.
test("ninguna regla de una hoja le gana a su propio @media", () => {
  const tapadas = [];
  for (const hoja of HOJAS) {
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // Las de fuera de todo @media y las de dentro, por separado.
    const fuera = [];
    const dentro = [];
    let resto = css;
    for (const m of css.matchAll(/@media[^{]*\{/g)) {
      let i = m.index + m[0].length;
      let nivel = 1;
      while (i < css.length && nivel > 0) {
        if (css[i] === "{") nivel += 1;
        if (css[i] === "}") nivel -= 1;
        i += 1;
      }
      const cuerpo = css.slice(m.index + m[0].length, i - 1);
      for (const r of reglas(cuerpo)) dentro.push(r);
      resto = resto.replace(css.slice(m.index, i), "");
    }
    for (const r of reglas(resto)) fuera.push(r);

    for (const suya of dentro) {
      const cd = clasesQueExige(suya.sel);
      if (!cd) continue;
      for (const otra of fuera) {
        const cf = clasesQueExige(otra.sel);
        if (!cf) continue;
        if (especificidad(otra.sel) <= especificidad(suya.sel)) continue;
        if (!cd.every((c) => cf.includes(c))) continue;  // no alcanza a los mismos elementos
        for (const [prop, valor] of suya.props) {
          if (otra.props.has(prop) && otra.props.get(prop) !== valor) {
            tapadas.push(hoja + " @media «" + suya.sel + "» la tapa «" + otra.sel + "» { " + prop + " }");
          }
        }
      }
    }
  }
  assert.deepEqual([...new Set(tapadas)].sort(), [],
    "la regla de fuera pesa más, así que el @media no llega a aplicarse. Dale a la de dentro el "
    + "mismo peso (las mismas clases en el selector) para que vuelva a ganar por ir después");
});

// La prueba de arriba mira una hoja contra sí misma. Falta el otro lado, y es el que casi se lleva
// por delante la tanda 73: un @media que se queda en la hoja cuando su regla base sube al <style>.
// Las dos pesan igual y el <style> se carga después, así que gana el <style> y el @media no llega a
// aplicarse nunca. Por encima del corte todo se ve bien, y el fallo solo aparece al estrechar la
// ventana, que es donde menos se mira.
//
// Se acota igual que las demás: la regla del <style> tiene que alcanzar a los mismos elementos
// —pedir un subconjunto de las clases del @media— y declarar la misma propiedad con otro valor.
const MEDIA_QUE_EL_ESTILO_TAPA = [];
test("ningún @media de una hoja lo tapa el <style> del index", () => {
  const tapados = [];
  const delEstilo = reglas(estilo);
  for (const hoja of HOJAS) {
    const css = fs.readFileSync(path.join(RAIZ, hoja), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/@media[^{]*\{/g)) {
      let i = m.index + m[0].length;
      let nivel = 1;
      while (i < css.length && nivel > 0) {
        if (css[i] === "{") nivel += 1;
        if (css[i] === "}") nivel -= 1;
        i += 1;
      }
      for (const suya of reglas(css.slice(m.index + m[0].length, i - 1))) {
        const cd = clasesQueExige(suya.sel);
        if (!cd) continue;
        for (const suyaDelEstilo of delEstilo) {
          const cf = clasesQueExige(suyaDelEstilo.sel);
          if (!cf) continue;
          // Mismo peso exactamente: solo entonces decide el orden, y el orden lo gana el <style>.
          // Si el del <style> pesa MÁS es porque pide algo más —«.x.is-synced» frente a «.x»—, y que
          // un estado pise a la base es el patrón normal, no un defecto. Con «<» en vez de «!==»
          // salía justamente uno de esos, el toggle de sincronizar de las subtareas.
          if (especificidad(suyaDelEstilo.sel) !== especificidad(suya.sel)) continue;
          if (!cd.every((c) => cf.includes(c))) continue;
          for (const [prop, valor] of suya.props) {
            if (suyaDelEstilo.props.has(prop) && suyaDelEstilo.props.get(prop) !== valor) {
              tapados.push(hoja + " @media «" + suya.sel + "» lo tapa el <style> «"
                + suyaDelEstilo.sel + "» { " + prop + " }");
            }
          }
        }
      }
    }
  }
  const nuevos = [...new Set(tapados)].filter((c) => !MEDIA_QUE_EL_ESTILO_TAPA.includes(c)).sort();
  assert.deepEqual(nuevos, [],
    "el <style> se carga después y pesa igual o más, así que este @media no se aplica. Si la regla "
    + "base ya subió al <style>, sube también su @media; si no, dale más peso al selector del @media");
});

// Una hoja que nadie carga no la echa en falta nadie: el modulo se ve sin estilo y todas las
// demas pruebas siguen verdes, porque miran lo que el index carga. Lo encontro una mordida de la
// tanda 75 -quitar el <link> recien puesto-, y es justo la forma del fallo que deja una
// instalacion a medias en casa de un cliente: el archivo viaja y el <link> se queda.
const HOJAS_QUE_NADIE_CARGA = [
  // Su README dice que se copia dentro del <style> del proyecto que la use, no que se enlace.
  "src/modules/metricool-analysis/metricool-analysis.css",
];

test("el index carga todas las hojas que hay en src", () => {
  const enDisco = [];
  (function anda(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules") continue;
      const r = path.join(d, e.name);
      if (e.isDirectory()) anda(r);
      else if (e.name.endsWith(".css")) enDisco.push(path.relative(RAIZ, r).replace(/\\/g, "/"));
    }
  })(path.join(RAIZ, "src"));
  const huerfanas = enDisco
    .filter((h) => !HOJAS.includes(h) && !HOJAS_QUE_NADIE_CARGA.includes(h))
    .sort();
  assert.deepEqual(huerfanas, [],
    "esta hoja existe y el index no la enlaza: su modulo se dibuja sin estilo y ninguna otra "
    + "prueba lo nota. Ponle su <link>, o declarala arriba si de verdad no se carga");

  const sinArchivo = HOJAS.filter((h) => !fs.existsSync(path.join(RAIZ, h))).sort();
  assert.deepEqual(sinArchivo, [], "el index enlaza una hoja que no existe");

  const pasadas = HOJAS_QUE_NADIE_CARGA.filter((h) => HOJAS.includes(h));
  assert.deepEqual(pasadas, [], "esta hoja ya se carga: quitala de HOJAS_QUE_NADIE_CARGA");
});
