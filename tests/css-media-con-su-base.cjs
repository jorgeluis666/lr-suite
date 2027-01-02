// Guarda del hueco que destapo la tanda 78: cuando un bloque de CSS baja del <style> del index a la
// hoja de su modulo, nadie comprobaba que bajara ENTERO. Una regla puede tener su declaracion normal en
// un archivo y su variante responsive -la que vive dentro de un @media- en otro, y ninguna prueba se
// enteraba. Eso no rompe la pantalla, porque el <style> se carga despues de las hojas y su @media gana
// igual; rompe lo que esta campana persigue, que es poder llevarse un modulo copiando su carpeta. Quien
// copie la hoja se lleva la regla y NO se lleva su responsive, asi que el modulo se ve bien en el
// escritorio del cliente y se descuadra en su movil, que es donde menos se mira.
//
// Lo que esta prueba exige es una sola cosa: si un selector aparece dentro de un @media, su regla base
// -el mismo selector fuera de todo @media- tiene que estar EN EL MISMO ARCHIVO. No exige que exista:
// un @media puede introducir una regla que no tiene base en ningun sitio, y eso es corriente (94 de las
// 311 reglas dentro de un @media de hoy). Lo que no puede es estar partida entre dos archivos.
//
// Por que no reutiliza el extractor de css-en-modulos.cjs: aquel APLANA: devuelve todas las reglas sin
// decir cual estaba dentro de un @media, que es justo el dato que aqui hace falta. Son dos lecturas
// distintas del mismo CSS y conviene que cada una diga lo suyo; la de abajo lleva sus propias pruebas
// de contrato para que no se rompa en silencio, que es como la tanda 72 descubrio un extractor roto
// llevaba tres tandas midiendo de menos, en verde.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');

// Devuelve una entrada por selector con el @media que lo envuelve, o "" si no esta dentro de ninguno.
// Anidados: se quedan los dos, unidos por «&&», porque un @media dentro de otro solo vale con los dos.
function reglasConSuMedia(css) {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const fuera = [];
  const pila = [];
  let nivel = 0;
  let buffer = "";
  for (const ch of limpio) {
    if (ch === "{") {
      const t = buffer.trim().replace(/\s+/g, " ");
      if (t.startsWith("@")) {
        pila.push({txt: t, nivel});
      } else if (t) {
        const medias = pila.filter((x) => x.txt.startsWith("@media")).map((x) => x.txt);
        for (const sel of t.split(",").map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean)) {
          fuera.push({sel, media: medias.join(" && ")});
        }
      } else {
        // Una llave sin selector delante: no deberia pasar en CSS valido, pero si pasa se apila para
        // que el conteo de llaves no se descuadre y arrastre el @media de todo lo que venga detras.
        pila.push({txt: "", nivel});
      }
      nivel += 1;
      buffer = "";
    } else if (ch === "}") {
      nivel -= 1;
      // Lo que decide si este «}» cierra una envoltura es la PROFUNDIDAD a la que se apilo, no el tipo
      // de bloque. El @media se apila anotando el nivel que habia antes de entrar en el; al cerrar una
      // regla normal de dentro, el nivel no ha vuelto todavia a ese numero, asi que no se desapila y
      // lo que siga sigue contando como dentro del @media. Aqui hubo un «if» de mas que comprobaba
      // ademas si veniamos de una regla; una mordida enseno que sobraba -romperlo no cambiaba nada-,
      // porque la comparacion de nivel ya lo cubre entera. Fuera, y el porque escrito.
      if (pila.length && pila[pila.length - 1].nivel === nivel) pila.pop();
      buffer = "";
    } else if (ch === ";" && nivel > 0) {
      buffer = "";
    } else {
      buffer += ch;
    }
  }
  return fuera;
}

const html = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const estilo = html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>"));
const HOJAS = [...html.matchAll(/href="\.\/(src\/[^"?]+\.css)/g)].map((m) => m[1]);

const ARCHIVOS = {"el <style> del index": estilo};
for (const h of HOJAS) ARCHIVOS[h] = fs.readFileSync(path.join(RAIZ, h), "utf8");

const POR_ARCHIVO = {};
for (const [nombre, css] of Object.entries(ARCHIVOS)) POR_ARCHIVO[nombre] = reglasConSuMedia(css);

// Donde vive la base de cada selector. Un mismo selector puede tener base en varios archivos.
const BASE_EN = new Map();
for (const [nombre, rs] of Object.entries(POR_ARCHIVO)) {
  for (const r of rs) {
    if (r.media) continue;
    if (!BASE_EN.has(r.sel)) BASE_EN.set(r.sel, new Set());
    BASE_EN.get(r.sel).add(nombre);
  }
}

// Las que hoy estan partidas y todavia no se han juntado. Cada entrada dice el archivo del @media, el
// selector, y donde quedo su base. Vaciar esta lista es juntar la regla con su responsive, no tocar la
// prueba. NO es una lista de perdonados para siempre: es la deuda que la guarda encontro el dia que se
// escribio, anotada para que la proxima no pase inadvertida.
const PARTIDAS_DESDE_ANTES = [
  // Las subtareas de Pendientes. Su base bajo a pendientes.css en una tanda anterior y los @media se
  // quedaron en el index, dentro de bloques que comparten con .content, .metrics, .task-form y una
  // docena mas de reglas que NO son de pendientes. Juntarlas es partir tres @media compartidos, que es
  // el trabajo de una tanda de movimiento y no de esta.
  ["el <style> del index", ".task-subtask-form", "src/modules/lista-pendientes/pendientes.css"],
  ["el <style> del index", ".task-subtask-sync-toggle.is-synced", "src/modules/lista-pendientes/pendientes.css"],
  ["el <style> del index", ".task-subtask-sync-toggle:focus-visible", "src/modules/lista-pendientes/pendientes.css"],
];

const clave = (a, s, d) => `${a} | ${s} | ${d}`;

test("ninguna regla tiene su base en un archivo y su @media en otro", () => {
  const perdonadas = new Set(PARTIDAS_DESDE_ANTES.map((p) => clave(...p)));
  const malas = [];
  for (const [nombre, rs] of Object.entries(POR_ARCHIVO)) {
    for (const r of rs) {
      if (!r.media) continue;
      const donde = BASE_EN.get(r.sel);
      if (!donde) continue;           // sin base en ningun sitio: corriente y legitimo
      if (donde.has(nombre)) continue; // la base esta aqui mismo: es lo que se pide
      for (const d of donde) {
        if (perdonadas.has(clave(nombre, r.sel, d))) continue;
        malas.push(`«${r.sel}» tiene su «${r.media}» en ${nombre} y su base en ${d}`);
      }
    }
  }
  assert.deepStrictEqual([...new Set(malas)], [],
    "una regla quedo partida entre dos archivos: quien copie el modulo se lleva la mitad");
});

test("las partidas declaradas siguen partidas, o se quitan de la lista", () => {
  // La lista de arriba es deuda anotada, no permiso. Cuando una se junte, esta prueba obliga a sacarla,
  // para que no proteja a una partida nueva que por casualidad lleve el mismo selector.
  const juntadas = PARTIDAS_DESDE_ANTES.filter(([nombre, sel, donde]) => {
    const r = (POR_ARCHIVO[nombre] || []).find((x) => x.sel === sel && x.media);
    if (!r) return true;                                    // ya no esta el @media
    const base = BASE_EN.get(sel);
    return !base || base.has(nombre) || !base.has(donde);    // la base volvio, o se fue a otro sitio
  });
  assert.deepStrictEqual(juntadas, [],
    "estas ya no estan partidas (o ya no existen): quitalas de PARTIDAS_DESDE_ANTES");
});

test("el extractor sabe de que @media cuelga cada regla", () => {
  // Contrato del extractor, porque ningun CSS de hoy ejercita todos estos casos y un extractor que mide
  // de menos pasa en verde sin protegerte de nada.
  const m = (css) => reglasConSuMedia(css).map((r) => `${r.sel} @ ${r.media}`);
  assert.deepEqual(m(".a { color: red; }"), [".a @ "],
    "una regla suelta no esta dentro de ningun @media");
  assert.deepEqual(m("@media (max-width: 9px) { .a { color: red; } }"),
    [".a @ @media (max-width: 9px)"]);
  assert.deepEqual(m("@media (max-width: 9px) { .a { color: red; } } .b { color: red; }"),
    [".a @ @media (max-width: 9px)", ".b @ "],
    "al cerrar el @media, lo que viene despues vuelve a estar fuera");
  assert.deepEqual(m("@media (max-width: 9px) { .a { color: red; } .b { color: red; } }"),
    [".a @ @media (max-width: 9px)", ".b @ @media (max-width: 9px)"],
    "el «}» de la primera regla no cierra el @media");
  assert.deepEqual(m("@media (max-width: 9px) { @media (hover: hover) { .a { color: red; } } }"),
    [".a @ @media (max-width: 9px) && @media (hover: hover)"], "anidados: cuentan los dos");
  assert.deepEqual(m("@supports (d: g) { .a { color: red; } }"), [".a @ "],
    "@supports no es un @media y no cuenta como tal");
  assert.deepEqual(m("@media (max-width: 9px) { .a, .b { color: red; } }"),
    [".a @ @media (max-width: 9px)", ".b @ @media (max-width: 9px)"],
    "un grupo de selectores da una entrada por selector");
  assert.deepEqual(m("@media (a: b) { .a { c: r; } } @media (d: e) { .f { c: r; } }"),
    [".a @ @media (a: b)", ".f @ @media (d: e)"],
    "dos @media seguidos: el segundo no arrastra al primero");
  assert.deepEqual(m("@media (a: b) { .a { c: r; } .b { c: r; } } .c { c: r; }"),
    [".a @ @media (a: b)", ".b @ @media (a: b)", ".c @ "],
    "varias reglas dentro, y la de fuera queda fuera: esto es lo que la profundidad protege");
  assert.deepEqual(m(".a { color: red }"), [".a @ "],
    "la ultima declaracion sin punto y coma no descuadra nada");
});
