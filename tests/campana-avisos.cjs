// La campana de avisos no debe conocer a Pendientes por el nombre.
//
// Por qué esta prueba existe: la campana vive en la barra de todos los módulos y pinta también la
// pestaña de pendientes. Mientras llamaba a cuatro funciones de Pendientes directamente, cualquier
// módulo que repintara los avisos entraba por ahí en todo el módulo: Clientes y Gasto compartían
// 716 declaraciones con Pendientes, y al cortar esta atadura bajaron a 103 y 93. Si alguien vuelve
// a escribir el nombre dentro de la campana, el acoplamiento vuelve entero y en silencio.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const raiz = require('node:path').join(__dirname, '..');
const html = fs.readFileSync(require('node:path').join(raiz, 'index.html'), 'utf8');
// Lo que esta prueba vigila es que las prestadas existan y que la campana no las nombre, no dónde
// vivan: si solo se mira el index, sacar un módulo rompe la prueba sin que nada esté mal. Por eso
// las fuentes se van sumando tanda a tanda: lista.js (restorePendingTaskFromButton), completadas.js
// (downloadCompletedTasksTable en la 59), desde la 61 la campana entera en suite/avisos.js y
// desde la 62 los avisos de asignación en lista-pendientes/asignaciones.js.
const leer = (...partes) => fs.readFileSync(require('node:path').join(raiz, ...partes), 'utf8');
const FUENTES = {
  'index.html': html,
  'lista.js': leer('src', 'modules', 'lista-pendientes', 'lista.js'),
  'completadas.js': leer('src', 'modules', 'lista-pendientes', 'completadas.js'),
  'avisos.js': leer('src', 'modules', 'suite', 'avisos.js'),
  // Y la 62 se llevó los avisos de asignación, que son de Pendientes, a los suyos.
  'asignaciones.js': leer('src', 'modules', 'lista-pendientes', 'asignaciones.js'),
};

// Devuelve el cuerpo y DÓNDE estaba: así una prueba puede exigir que algo viva en un archivo
// concreto sin volver a buscarlo, que es lo que hace falta desde que la campana es un módulo.
function dondeVive(nombre) {
  const re = new RegExp(`^( *)(?:async )?function ${nombre}\\([^]*?^\\1}`, 'm');
  for (const [archivo, texto] of Object.entries(FUENTES)) {
    const m = texto.match(re);
    if (m) return {archivo, cuerpo: m[0]};
  }
  assert.fail(`No encuentro ${nombre} en ninguna de: ${Object.keys(FUENTES).join(', ')}`);
}
const cuerpo = (nombre) => dondeVive(nombre).cuerpo;

const PRESTADAS = {
  html: 'pendingNotificationsHtml',
  restaurar: 'restorePendingTaskFromButton',
  descargar: 'downloadCompletedTasksTable',
  enlazarAsignaciones: 'wireAssignmentNotificationButtons',
};

test('la campana no nombra ninguna función de Pendientes', () => {
  const campana = cuerpo('suiteNotificationsHtml') + cuerpo('wireSuiteNotificationControls');
  for (const fn of Object.values(PRESTADAS)) {
    assert.ok(!campana.includes(fn), `La campana volvió a llamar a ${fn} por su nombre`);
  }
});

test('la campana las pide por el registro', () => {
  const campana = cuerpo('suiteNotificationsHtml') + cuerpo('wireSuiteNotificationControls');
  for (const clave of Object.keys(PRESTADAS)) {
    assert.ok(
      campana.includes(`avisosDePendientes.${clave}`),
      `La campana ya no usa avisosDePendientes.${clave}`
    );
  }
});

test('Pendientes registra las cuatro, y ninguna de más', () => {
  const m = html.match(/registrarAvisosDePendientes\(\{[^]*?\n      \}\);/);
  assert.ok(m, 'Falta la llamada a registrarAvisosDePendientes');
  const registradas = [...m[0].matchAll(/^\s{8}(\w+):/gm)].map((x) => x[1]);
  assert.deepStrictEqual(registradas.sort(), Object.keys(PRESTADAS).sort());
  for (const [clave, fn] of Object.entries(PRESTADAS)) {
    assert.ok(
      // Hasta el final de esa línea, no hasta la primera coma: «(button, key)» lleva una dentro.
      new RegExp(`^\\s*${clave}:.*\\b${fn}\\(`, 'm').test(m[0]),
      `${clave} ya no apunta a ${fn}`
    );
  }
});

test('el registro se declara antes de usarse, que es un const y no se iza', () => {
  // Desde la 61 el const vive en el módulo y quien lo llena es el index, así que el orden que
  // importa ya no es el de un archivo: son dos, y el peligro cambió de sitio.
  const avisos = FUENTES['avisos.js'];
  const declaracion = avisos.indexOf('const avisosDePendientes = {');
  const funcion = avisos.indexOf('function registrarAvisosDePendientes(');
  assert.ok(declaracion > 0, 'avisosDePendientes ya no se declara en avisos.js');
  assert.ok(
    declaracion < funcion,
    'El registro se declara antes que su const: eso da ReferenceError al llamarlo'
  );
});

test('el index carga la campana antes de llamarla', () => {
  // El riesgo que trajo sacarla a un módulo: el index recupera registrarAvisosDePendientes por
  // desestructuración y lo llama más abajo. Si el <script> no va antes, es undefined y revienta
  // al cargar, sin que ninguna otra prueba lo note.
  // Buscar la ruta a secas no vale: el catálogo de módulos la nombra también, así que quitar
  // el <script> dejaba pasar la prueba. Hay que buscar la etiqueta que de verdad lo carga.
  const script = html.indexOf('<script src="./src/modules/suite/avisos.js');
  const llamada = html.indexOf('registrarAvisosDePendientes({');
  assert.ok(script > 0, 'El index ya no carga src/modules/suite/avisos.js');
  assert.ok(llamada > 0, 'Falta la llamada a registrarAvisosDePendientes');
  assert.ok(script < llamada, 'El index llama a la campana antes de cargar su <script>');
});

test('la campana entera vive en su módulo, no repartida', () => {
  // Las dos piezas que dibujan y enlazan la campana tienen que estar en el mismo archivo: si una
  // vuelve al index, el módulo deja de ser copiable y nadie se entera hasta copiarlo.
  for (const fn of ['suiteNotificationsHtml', 'wireSuiteNotificationControls', 'pendingNotificationsHtml']) {
    assert.strictEqual(
      dondeVive(fn).archivo, 'avisos.js',
      `${fn} salió de avisos.js: la campana volvió a quedar repartida`
    );
  }
});

test('el aviso en vivo viaja entero con la campana', () => {
  // liveActivityMessage es un «let» que showLiveActivity reasigna y pendingNotificationsHtml lee.
  // Si uno de los dos se queda fuera, el otro lo recibe por valor y el aviso no sale nunca, sin un
  // solo error. Por eso las dos piezas y el «let» tienen que estar en el mismo archivo.
  const avisos = FUENTES['avisos.js'];
  assert.ok(
    /^  let liveActivityMessage = /m.test(avisos),
    'liveActivityMessage ya no se declara en avisos.js: si se inyecta, llega por valor y se queda vacío'
  );
  assert.strictEqual(dondeVive('showLiveActivity').archivo, 'avisos.js');
  assert.ok(
    // En el index la sangría del nivel superior es de SEIS espacios, no de dos: con el patrón del
    // módulo esta comprobación no miraba nada y dejaba pasar que hubiera dos.
    !/^ {6}let liveActivityMessage\b/m.test(html),
    'liveActivityMessage volvió al index: ahora hay dos y el módulo mira la suya'
  );
});

test('las cuatro funciones prestadas siguen existiendo y están fuera de la campana', () => {
  for (const fn of Object.values(PRESTADAS)) {
    assert.ok(cuerpo(fn).length > 0);
  }
});

test('la campana no llama a ningún módulo de la casa como global suelta', () => {
  // La 61 encontró dos —LRPendientesGuia y LRPendientesCatalogo— que el index llamaba directamente
  // y que, al salir a un módulo, se quedaban sin red: copiado el archivo a otro proyecto, abrir la
  // campana lanzaba TypeError y la dejaba en blanco. Ahora entran por configurar(), con un valor
  // por defecto que degrada en vacío. Esta prueba existe para que no vuelva a colarse ninguna.
  const avisos = FUENTES['avisos.js'];
  const cuerpoModulo = avisos.slice(avisos.indexOf('function configurar'));
  const sueltas = new Set(
    [...cuerpoModulo.matchAll(/(?:^|[^.\w$])(LR[A-Z][A-Za-z]*)\s*\./g)].map((m) => m[1])
  );
  for (const nombre of ['LRPendientesGuia', 'LRPendientesCatalogo']) {
    assert.ok(
      new RegExp(`^  let ${nombre} = `, 'm').test(avisos),
      `${nombre} ya no tiene muñón en avisos.js: vuelve a ser una global sin red`
    );
    assert.ok(
      new RegExp(`deps\\.${nombre} !== undefined`).test(avisos),
      `${nombre} ya no entra por configurar()`
    );
    sueltas.delete(nombre);
  }
  assert.deepStrictEqual(
    [...sueltas], [],
    'La campana llama a un módulo de la casa sin recibirlo por configurar(): no es copiable'
  );
});

test('el index solo recupera de la campana lo que la campana exporta', () => {
  // Si el api deja de exportar algo que el index desestructura, el index se queda con undefined y
  // revienta al llamarlo: en el navegador, no al cargar, así que ninguna otra prueba lo nota.
  const avisos = FUENTES['avisos.js'];
  const api = avisos.match(/const api = \{([^}]*)\}/);
  assert.ok(api, 'avisos.js ya no tiene su objeto api');
  const exporta = new Set(api[1].split(',').map((n) => n.trim().split(':')[0].trim()).filter(Boolean));

  const bloque = html.match(/const \{([^}]*)\} = window\.LRSuiteAvisos/);
  assert.ok(bloque, 'el index ya no recupera nada de LRSuiteAvisos');
  const pide = bloque[1].split(',').map((n) => n.trim().split(':').pop().trim()).filter(Boolean);

  const faltan = pide.filter((n) => !exporta.has(n));
  assert.deepStrictEqual(faltan, [],
    'el index recupera de la campana algo que su api no exporta: será undefined al llamarlo');
});
