// Que falte un archivo de src/ rompa su pestaña, y no la Suite entera.
//
// Por qué esta prueba existe: hasta el commit anterior, el index decía «= window.LRX;» a secas
// veinticuatro veces y «window.LRX.configurar({» otras veintiuna. Un solo archivo que no llegara
// —un despliegue a medias, un 404, una caché rancia— hacía que la PRIMERA de esas líneas lanzara
// «Cannot destructure property of undefined» y matara el script en línea entero. Comprobado
// escondiendo src/core/formato.js: el script moría en su segunda línea, todo lo de después quedaba
// sin declarar, y la pantalla se quedaba en «Cargando el proyecto…» para siempre sin decir qué
// faltaba. Con la red puesta, la Suite arranca y un aviso nombra el archivo.
//
// Lo que se vigila aquí es que nadie vuelva a escribir una de esas líneas sin red, y que la tabla
// del aviso siga diciendo la verdad: de nada sirve un aviso que nombra un archivo que ya se
// renombró.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
// Sin comentarios: esta prueba busca líneas de código y la explicación que hay arriba de ellas
// las cita como ejemplo. Contar el ejemplo es decir que el fallo sigue ahí cuando no está.
const codigo = html.replace(/\/\/[^\r\n]*/g, '').replace(/<!--[^]*?-->/g, '');

const tabla = (nombre) => {
  const m = html.match(new RegExp(`const ${nombre} = \\{([^]*?)^      \\};`, 'm'));
  assert.ok(m, `No encuentro la tabla ${nombre} en el index`);
  const out = new Map();
  for (const l of m[1].split(/\r?\n/)) {
    const uno = l.match(/^\s*(LR[A-Za-z]+): "([^"]+)",/);
    const dos = l.match(/^\s*(LR[A-Za-z]+): \["([^"]+)", "([^"]+)"\],/);
    if (uno) out.set(uno[1], {archivo: uno[2]});
    if (dos) out.set(dos[1], {archivo: dos[2], pestana: dos[3]});
  }
  return out;
};
const NUCLEO = tabla('SUITE_NUCLEO');
const PESTANAS = tabla('SUITE_PESTANAS');

test('ninguna desestructuración de window.LR se quedó sin red', () => {
  // «const {a, b} = window.LRX;» sin «|| {}» es la línea que mataba la Suite entera.
  const desnudas = [...codigo.matchAll(/= window\.(LR[A-Za-z]+);/g)].map((m) => m[1]);
  assert.deepStrictEqual(desnudas, [],
    `Estas desestructuraciones no llevan «|| {}»: si su archivo no llega, se cae toda la Suite`);
});

test('ninguna llamada de arranque se quedó sin red', () => {
  // «window.LRX.configurar({» sin «?.» mata el script desde esa línea.
  const desnudas = [...codigo.matchAll(/window\.(LR[A-Za-z]+)\.(configurar|mount)\(/g)]
    .map((m) => `${m[1]}.${m[2]}`);
  assert.deepStrictEqual(desnudas, [],
    'Estas llamadas de arranque no llevan «?.»: si su archivo no llega, se cae toda la Suite');
});

test('cada archivo de la tabla existe de verdad', () => {
  // Un aviso que nombra un archivo renombrado es peor que no avisar: manda a buscar donde no hay.
  const faltan = [...NUCLEO, ...PESTANAS]
    .filter(([, v]) => !fs.existsSync(path.join(raiz, v.archivo)))
    .map(([g, v]) => `${g} -> ${v.archivo}`);
  assert.deepStrictEqual(faltan, [], 'La tabla del aviso nombra archivos que no existen');
});

test('cada archivo de la tabla exporta de verdad su global', () => {
  // Cuatro formas de exportar conviven en la casa: root.LRX, window.LRX, global.LRX y globalThis.
  const mal = [];
  for (const [g, v] of [...NUCLEO, ...PESTANAS]) {
    const t = fs.readFileSync(path.join(raiz, v.archivo), 'utf8');
    if (!new RegExp(`(?:root|window|global|globalThis)\\.${g}\\s*=(?!=)`).test(t)) mal.push(`${g} no sale de ${v.archivo}`);
  }
  assert.deepStrictEqual(mal, [], 'La tabla del aviso empareja mal global y archivo');
});

test('cada archivo de la tabla tiene su etiqueta <script> en el index', () => {
  const sinEtiqueta = [...NUCLEO, ...PESTANAS]
    .filter(([, v]) => !html.includes(`src="./${v.archivo}?`))
    .map(([g]) => g);
  assert.deepStrictEqual(sinEtiqueta, [], 'La tabla nombra archivos que el index no carga');
});

test('todo src/core/ está en el núcleo, no entre las pestañas', () => {
  // Lo que vive en core lo usa todo el mundo: si falta, no hay pestaña que salvar.
  const pestanasCore = [...PESTANAS].filter(([, v]) => v.archivo.startsWith('src/core/')).map(([g]) => g);
  assert.deepStrictEqual(pestanasCore, [], 'Un archivo de src/core/ está catalogado como de pestaña');
  const nucleoNoCore = [...NUCLEO].filter(([, v]) => !v.archivo.startsWith('src/core/'))
    .map(([g]) => g);
  assert.deepStrictEqual(nucleoNoCore, ['LRAcceso'],
    'El núcleo son los de src/core/ más sesion.js, que pinta la entrada');
});

test('el aviso se cuelga del body y no de #app', () => {
  // #app se repinta entero al arrancar y se llevaba el aviso por delante: detectaba bien y no se
  // veía nada. La casa ya tenía la lección escrita en el CSS del panel del agente.
  const m = html.match(/function avisarSiFaltaUnArchivo\(\)[^]*?\}\)\(\);/);
  assert.ok(m, 'No encuentro la guarda del aviso');
  assert.match(m[0], /document\.body\.appendChild\(caja\)/,
    'El aviso tiene que colgar del <body>: #app se repinta y se lo lleva');
  assert.ok(!/getElementById\("app"\)[^]*?prepend/.test(m[0]), 'El aviso volvió a colgar de #app');
});

test('el aviso no usa innerHTML', () => {
  // Se arma con createElement y textContent a propósito: aquí no hay escapeHtml, porque formato.js
  // puede ser justo el archivo que no llegó.
  const m = codigo.match(/function avisarSiFaltaUnArchivo\(\)[^]*?\}\)\(\);/);
  assert.ok(m, 'No encuentro la guarda del aviso');
  assert.ok(!/innerHTML/.test(m[0]),
    'El aviso usa innerHTML, y el nombre de archivo que pinta no pasa por ningún escape');
});

test('el aviso dice el archivo y no solo el global', () => {
  const m = html.match(/function avisarSiFaltaUnArchivo\(\)[^]*?\}\)\(\);/);
  assert.match(m[0], /archivos\.join|for \(const f of archivos\)/,
    'El aviso tiene que enumerar los ARCHIVOS: «falta LRAgenda» no le sirve a nadie');
  assert.match(m[0], /console\.error/,
    'El aviso tiene que ir también a la consola, que es donde mira quien despliega');
});

test('la tabla nombra todos los módulos de los que el index depende', () => {
  // Esta guarda nació sin vigilar nada. Pedía que ningún módulo quedara fuera de la tabla «y» sin
  // «?.», pero al poner la red TODAS las llamadas pasaron a llevar «?.», así que la condición
  // perdonaba a todo el mundo: quitar un módulo de la tabla no la hacía fallar. Lo cazó una mordida.
  //
  // Lo que de verdad dice «el index depende de este módulo» es que lo DESESTRUCTURE: esos nombres
  // se usan sueltos por todo el script, así que si el archivo no llega hay que poder nombrarlo.
  const desestructura = new Set(
    [...codigo.matchAll(/= window\.(LR[A-Za-z]+)(?: \|\| \{\})?;/g)].map((m) => m[1]));
  const enTabla = new Set([...NUCLEO.keys(), ...PESTANAS.keys()]);
  const fuera = [...desestructura].filter((g) => !enTabla.has(g));
  assert.deepStrictEqual(fuera, [],
    'El index desestructura estos módulos y la tabla no los nombra: el aviso callaría sobre ellos');
});
