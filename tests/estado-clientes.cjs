// Los clientes guardan su estado en un objeto, no en nueve variables sueltas.
//
// Por qué existe: son 437 líneas que salen del index.html por ocho inyecciones —55 por inyección, la
// mejor proporción que queda— y las nueve de aquí la tenían bloqueada. Son «let» que se reasignan, así
// que si salieran con el módulo, la copia que el index recupera por desestructuración se quedaría
// congelada: la pantalla enseñaría las marcas archivadas de antes y no fallaría nada.
//
// Y paga dos veces: «clientesArchivadas» es también el «let» que obligó a «gastoMarcaArchivada» a
// quedarse en el index cuando salió el panel del gasto. Agrupado, esa huérfana ya puede salir.
//
// Es la octava agrupación: sincro, tablero, panelAgentes, panelGasto, panelAcrm, panelAgenda,
// panelFinancial y este. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// La pantalla salió a su módulo y se llevó clientesAbiertas. Lo que se comprueba es lo mismo; solo hay
// que mirar los dos archivos. Una guarda que solo mira un archivo caduca en cuanto ese archivo se parte.
const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules',
  'clientes', 'pantalla.js'), 'utf8');
const ambos = html + modulo;

const CAMPOS = ['driveLinks', 'ingresos', 'archivadas', 'archivadasError', 'carpetas',
  'carpetasCargado', 'carpetasSync', 'carpetasError', 'vista'];

function objeto() {
  const m = html.match(/^ {6}const panelClientes = \{[^]*?^ {6}\};/m);
  assert.ok(m, 'Ya no existe «panelClientes»: el estado de clientes volvió a estar suelto');
  return m[0];
}

test('el objeto existe, con sus 9 campos y su sangría', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelClientes: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelClientes tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  assert.ok(/^ {6}const panelClientes = \{/m.test(html), 'panelClientes dejó de ser const');
  const reasigna = html.split('\n').filter((l) => /^ {6}panelClientes\s*=[^=]/.test(l)
    || /^ {6}(?:let|var) panelClientes\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelClientes entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta', () => {
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (clientes[A-Z]\w*)/gm)].map((m) => m[1]);
  assert.deepStrictEqual(sueltas, [],
    `Hay estado de clientes otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('el objeto va POR DEBAJO de CLIENTES_ARCHIVADAS_INICIALES', () => {
  // El caso que define esta tanda. «archivadas» arranca con CLIENTES_ARCHIVADAS_INICIALES.slice(), y
  // ese «const» vive EN MEDIO del grupo. Juntar las nueve en el hueco de la primera habría subido el
  // objeto por encima de él, y un «const» no se iza: «Cannot access before initialization» al cargar,
  // con el script entero muerto. Por eso el objeto ocupa el hueco de «clientesArchivadas» y no el de
  // «clientesDriveLinks» —la bandera «--en» de herramientas/agrupar-estado.cjs—.
  //
  // Esto no es una preferencia de estilo: es la diferencia entre que la Suite cargue o no cargue.
  const lineas = html.split('\n');
  const elConst = lineas.findIndex((l) => /^ {6}const CLIENTES_ARCHIVADAS_INICIALES\b/.test(l));
  const elObjeto = lineas.findIndex((l) => /^ {6}const panelClientes = \{/.test(l));
  assert.ok(elConst >= 0, 'Ya no existe CLIENTES_ARCHIVADAS_INICIALES');
  assert.ok(elObjeto >= 0, 'Ya no existe panelClientes');
  assert.ok(elConst < elObjeto,
    `panelClientes (línea ${elObjeto + 1}) quedó por ENCIMA de CLIENTES_ARCHIVADAS_INICIALES `
    + `(línea ${elConst + 1}): un «const» no se iza, así que esto revienta el script al cargar`);
  assert.ok(/archivadas: CLIENTES_ARCHIVADAS_INICIALES\.slice\(\)/.test(objeto()),
    'El valor inicial de «archivadas» cambió: ya no copia la lista, o la comparte por referencia');
});

test('las funciones clientes* siguen fuera del objeto', () => {
  // Comparten prefijo con las variables y no tienen nada que ver: son el código, no el estado.
  const o = objeto();
  for (const f of ['clientesModule', 'clientesDriveUrl', 'clientesRepoUrl']) {
    // clientesModule se quedó en el index —es el marco— y las otras dos se fueron con la pantalla.
    // Seis espacios si está en el index, dos si está dentro del IIFE del módulo.
    const enElIndex = new RegExp(`^ {6}(?:async )?(?:function|const) ${f}\\b`, 'm').test(html);
    const enElModulo = new RegExp(`^  (?:async )?(?:function|const) ${f}\\b`, 'm').test(modulo);
    assert.ok(enElIndex || enElModulo,
      `${f} dejó de ser una declaración de nivel superior, ni en el index ni en el módulo`);
    assert.ok(!new RegExp(`^\\s*${f.replace(/^clientes/, '').replace(/^./, (c) => c.toLowerCase())}:`, 'm')
      .test(o), `${f} acabó dentro de panelClientes, y es código, no estado`);
  }
});

test('las vecinas que solo se parecen siguen intactas', () => {
  // «clienteIngresoSeleccionado» va en singular y NO es del grupo: un renombrado por prefijo que no
  // distinga el plural se la lleva por delante. «clientesAbiertas» sí va en plural, pero tampoco es del
  // grupo —es un Set que se declara en otro sitio—, y además se usa con spread: «...clientesAbiertas».
  // Ese spread es justo lo que engaña a un «busca y reemplaza» hecho con prisa.
  // Se cuenta en los DOS archivos, no en el index: la tanda 47 se llevó la pantalla al módulo y con
  // ella tres de las cuatro apariciones. La vecina sigue intacta; lo que cambió es dónde vive. Contar
  // solo en el index haría que esta prueba se rompiera en cada tanda del corte sin que nadie tocase
  // el nombre, que es justo lo que no debe pasar.
  assert.strictEqual(((html + modulo).match(/clienteIngresoSeleccionado/g) || []).length, 4,
    'clienteIngresoSeleccionado (singular) cambió de cuenta: el renombrado se la llevó');
  // clientesAbiertas viajó al módulo con la pantalla y el index la recupera por desestructuración. Que
  // eso sea seguro depende de una cosa: es un Set que se MUTA, nunca se reasigna. La foto copia la
  // referencia, así que un .add() de un lado se ve del otro; un «clientesAbiertas = new Set()» la
  // rompería en silencio. Se cuenta en los dos archivos y se ata que nadie la reasigne.
  assert.ok(/^  const clientesAbiertas = new Set\(/m.test(modulo),
    'clientesAbiertas dejó de declararse en el módulo, o dejó de ser const');
  const reasignan = (html + modulo).split('\n')
    .filter((l) => /(?<![.\w])clientesAbiertas\s*=[^=]/.test(l))
    .filter((l) => !/^\s*(?:\/\/|const |let |var )/.test(l));
  assert.deepStrictEqual(reasignan, [],
    'Alguien reasigna clientesAbiertas entero: la copia del index se queda con el Set viejo');
  assert.ok(/\[\.\.\.clientesAbiertas\]/.test(html + modulo),
    'El spread de clientesAbiertas quedó tocado');
  assert.ok(/^        clientesArbolPanelHtml, clientesProyectos, clientesAbiertas,$/m.test(html),
    'El index dejó de recuperar clientesAbiertas del módulo');
  // Y las tres que se fueron en la tanda 47, por el mismo motivo: si el index deja de recuperarlas,
  // render() las llama y revienta con ReferenceError al abrir la pestaña de clientes.
  assert.ok(/^        clientesModule, archivarMarcaDeCliente, guardarClientesArchivadas,$/m.test(html),
    'El index dejó de recuperar la pantalla de clientes o el archivado');
  assert.ok(/\[\.\.\.panelClientes\.archivadas, marca\]/.test(html + modulo),
    'El spread de archivadas no se renombró, o se renombró mal');
  assert.ok(!/panelpanelClientes|panelClientesClientes/.test(html + modulo),
    'El renombrado entró dentro de un nombre ya renombrado');
});

test('nadie tapa «panelClientes» en un sitio que lo use', () => {
  // Se mira en los dos archivos desde la tanda 47. Y el umbral de sangría cambia con el archivo: en
  // el index las funciones están a seis espacios, así que un local va a ocho o más; en el módulo están
  // a dos, así que un local va a cuatro. Con el umbral del index, un «const panelClientes» dentro de
  // clientesModule pasaría desapercibido justo en el archivo al que acaba de mudarse.
  const tapan = [
    ...html.split('\n').map((l, i) => ({l, i, donde: 'index.html'}))
      .filter(({l}) => /^\s{8,}(?:const|let|var) panelClientes\b/.test(l)),
    ...modulo.split('\n').map((l, i) => ({l, i, donde: 'pantalla.js'}))
      .filter(({l}) => /^\s{4,}(?:const|let|var) panelClientes\b/.test(l)),
  ];
  assert.deepStrictEqual(tapan.map(({donde, i}) => `${donde}:${i + 1}`), [],
    'Hay un panelClientes local tapando al de arriba: dentro de esa función el estado es otro');
});
