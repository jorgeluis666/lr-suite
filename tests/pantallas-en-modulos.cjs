// Las pantallas de módulo viven en su módulo, no en el index.
//
// Por qué esta prueba existe, que no es por orden: LR Suite se instala en la empresa del cliente, y
// allí el index.html es SUYO —lleva su CSP, su configuración de Supabase, su marca— y por eso no se
// actualiza nunca. Una pantalla que vive en el index es una pantalla que el cliente no puede recibir
// arreglada: habría que fusionar el archivo que él modificó, 25.000 líneas, en cada actualización.
// De ahí la regla que esta prueba fija: una pantalla está en UN sitio, y ese sitio es su módulo.
//
// Hasta la tanda 45 el criterio era el contrario —«lo que está atado al marco se queda»— y era el
// correcto mientras el único objetivo fuese ordenar el index. Dejó de serlo cuando el objetivo pasó
// a ser venderlo. Lo que está atado al marco ya no se queda: recibe el marco por configurar().
//
// Las comprobaciones de aquí NO llevan lista de módulos migrados a mano: se leen del propio código.
// Así las tandas que vengan las heredan sin tocar este archivo, y una pantalla que vuelva al index
// las rompe aunque nadie se acuerde de esta regla.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');

// Todos los archivos de módulo, para buscar en ellos las pantallas.
function archivosDeModulos() {
  const base = path.join(raiz, 'src', 'modules');
  const salida = [];
  for (const modulo of fs.readdirSync(base)) {
    const dir = path.join(base, modulo);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.js')) salida.push({modulo, archivo: f, ruta: path.join(dir, f)});
    }
  }
  return salida;
}

const modulos = archivosDeModulos().map((m) => ({...m, texto: fs.readFileSync(m.ruta, 'utf8')}));

// Las pantallas que cada módulo define y expone. El nombre acaba en Module y no empieza por «wire»,
// que es el enganchador de los eventos y no la pantalla.
function pantallasDeLosModulos() {
  const salida = [];
  for (const m of modulos) {
    for (const hit of m.texto.matchAll(/^  (?:async )?function ([a-zA-Z]\w*Module)\s*\(/gm)) {
      const nombre = hit[1];
      if (nombre.startsWith('wire')) continue;
      salida.push({...m, pantalla: nombre});
    }
  }
  return salida;
}

test('ninguna pantalla que ya vive en un módulo sigue definida en el index', () => {
  const duplicadas = pantallasDeLosModulos().filter(({pantalla}) =>
    new RegExp(`^      (?:async )?function ${pantalla}\\s*\\(`, 'm').test(index),
  );
  assert.deepEqual(
    duplicadas.map((d) => `${d.pantalla} (también en ${d.modulo}/${d.archivo})`),
    [],
    'una pantalla definida en los dos sitios: el index gana por orden de carga y el módulo queda de adorno',
  );
});

test('cada pantalla que vive en un módulo la exporta su api', () => {
  const sinExportar = pantallasDeLosModulos().filter(({texto, pantalla}) => {
    const api = texto.match(/const api = \{[^}]*\}/s);
    return !api || !new RegExp(`\\b${pantalla}\\b`).test(api[0]);
  });
  assert.deepEqual(
    sinExportar.map((d) => `${d.pantalla} en ${d.modulo}/${d.archivo}`),
    [],
    'la pantalla está en el módulo pero no sale en su api: el index no puede llamarla y la pestaña se queda en blanco',
  );
});

test('y el index la recupera, porque es quien la llama', () => {
  const sinRecuperar = pantallasDeLosModulos().filter(({pantalla}) => {
    // La llama en render() pero no la desestructura de ningún módulo: ReferenceError al abrir.
    const laLlama = new RegExp(`\\b${pantalla}\\(\\)`).test(index);
    const laRecupera = new RegExp(`[{,]\\s*${pantalla}\\s*[,}]`).test(index);
    return laLlama && !laRecupera;
  });
  assert.deepEqual(
    sinRecuperar.map((d) => d.pantalla),
    [],
    'el index la llama sin recuperarla del módulo: ReferenceError al abrir esa pestaña, y callado hasta entonces',
  );
});

// Los módulos que componen su pantalla reciben «state» por referencia, porque necesitan leer
// state.active para saber si la pestaña visible es la suya. Eso solo es seguro mientras nadie lo
// reasigne: la referencia que cada módulo guardó en configurar() apuntaría al objeto viejo, los
// módulos leerían un state congelado y sus pantallas dejarían de repintarse. Sin un solo error en
// consola, porque leer de un objeto obsoleto no falla: devuelve el valor de antes.
//
// Es la misma trampa que tests/estado-clientes.cjs ata para el Set de clientesAbiertas, y aquí vale
// para toda la campaña: cada tanda que saque una pantalla suma un módulo que depende de esto.
test('nadie reasigna «state»: los módulos guardan su referencia', () => {
  assert.match(index, /^      const state = \{/m, 'state dejó de ser const: una reasignación congelaría a los módulos que lo reciben');
  const reasignan = index.split(/\r?\n/)
    .map((l, i) => ({l, n: i + 1}))
    .filter(({l}) => /(?<![.\w])state\s*=[^=]/.test(l))
    .filter(({l}) => !/^\s*(?:\/\/|\*|const |let |var )/.test(l));
  assert.deepEqual(reasignan.map(({n}) => n), [], 'alguien reasigna state entero: los módulos se quedan con el objeto de antes');
});

// ── La tanda 46: palabras clave ────────────────────────────────────────────
const keywords = modulos.find((m) => m.modulo === 'analisis-palabras-clave' && m.archivo === 'pantalla.js');

test('la pantalla de palabras clave está en su módulo', () => {
  assert.ok(keywords, 'no encuentro analisis-palabras-clave/pantalla.js');
  assert.match(keywords.texto, /^  function keywordsModule\(\) \{$/m, 'keywordsModule no está en su módulo');
  assert.doesNotMatch(index, /^      function keywordsModule\(\) \{$/m, 'keywordsModule sigue en el index');
});

test('y recibe del marco las dos piezas que necesita para componerla', () => {
  // shell y header son del index y siguen siéndolo. Lo que cambió es la dirección: el módulo las
  // pide en vez de que el index le inyecte la pantalla ya hecha.
  for (const pieza of ['shell', 'header']) {
    assert.match(
      keywords.texto,
      new RegExp(`if \\(deps\\.${pieza} !== undefined\\) ${pieza} = deps\\.${pieza};`),
      `el módulo no recibe ${pieza}: keywordsModule revienta al componer la pantalla`,
    );
  }
  const cfg = index.match(/window\.LRKeywordsPantalla\?\.configurar\?\.\(\{[^}]*\}/s);
  assert.ok(cfg, 'no encuentro el configurar de palabras clave en el index');
  assert.match(cfg[0], /\bshell\b/, 'el index no le pasa shell');
  assert.match(cfg[0], /\bheader\b/, 'el index no le pasa header');
  assert.doesNotMatch(
    cfg[0],
    /\bkeywordsModule\b/,
    'el index sigue inyectando la pantalla: si el módulo ya la trae, la inyectada la tapa y gana la vieja',
  );
});
