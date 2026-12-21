// La identidad de quien mira y el cliente de Supabase compartido. Vivían entre el código de
// Pendientes y llevaban su nombre, pero los llaman cuatro y ocho módulos respectivamente; mientras
// siguieran ahí, Pendientes no podía salir sin arrastrar la fontanería de los demás.
//
// Lo que vigila este archivo es el contrato con la página, igual que tests/modulo-anuncios.cjs:
// que exporten lo que el index.html desestructura, que reciban lo que les pasa, y que el estado
// —que NO se vino aquí— siga siendo de la aplicación. Ver MODULARIDAD.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

require('../src/modules/lista-pendientes/control.js');   // deja LRControl en globalThis
const identidad = require('../src/core/identidad.js');
const supabase = require('../src/core/supabase.js');
const html = fs.readFileSync('index.html', 'utf8');

function desestructurados(global) {
  // Acepta la línea con red y sin ella: ver tests/arranque-sin-un-archivo.cjs.
  const fin = html.search(new RegExp(`\\} = window\\.${global}(?: \\|\\| \\{\\})?;`));
  return html.slice(html.lastIndexOf('const {', fin) + 7, fin)
    .split(',').map((x) => x.trim()).filter(Boolean).sort();
}

function inyectados(global) {
  // Acepta la llamada con red y sin ella: ver tests/arranque-sin-un-archivo.cjs.
  const i = html.search(new RegExp(`window\\.${global}\\??\\.configurar\\??\\.?\\(\\{`));
  const fin = html.indexOf('      });', i);
  return html.slice(i, fin).split('\n').slice(1)
    .map((x) => x.replace(/\/\/[^\n]*/, '').trim()).filter(Boolean)
    .map((x) => x.split(':')[0].replace(',', '').trim()).sort();
}

// Es una función y no un objeto a propósito: «panelSuite» llega por referencia, así que si todas
// las pruebas compartieran el mismo, la que le cambie la lista se la cambiaría a las demás. Cada
// llamada da uno nuevo.
const base = () => ({
  panelSuite: {users: [{key: 'ana@limaretail.com', name: 'Ana'}]},
  getSuiteAccessSession: () => 'ana@limaretail.com',
  SUITE_SUPERADMIN_KEYS: ['jefe@limaretail.com'],
});

test('exportan lo que el index.html desestructura', () => {
  assert.deepEqual(Object.keys(identidad).filter((n) => n !== 'configurar').sort(),
    desestructurados('LRIdentidad'));
  assert.deepEqual(Object.keys(supabase).filter((n) => n !== 'configurar').sort(),
    desestructurados('LRSupabase'));
});

test('reciben lo que el index.html les pasa', () => {
  const fuenteI = fs.readFileSync('src/core/identidad.js', 'utf8');
  const fuenteS = fs.readFileSync('src/core/supabase.js', 'utf8');
  // Acepta las dos formas que convivien en la casa: la directa «x = deps.x;» y la guardada
  // «if (deps.x !== undefined) x = deps.x;», que es la que se usa para lo que llega por referencia
  // y no debe pisarse con undefined si alguien configura a medias.
  const asigna = (f) => [...f.matchAll(/^\s{4}(?:if \(deps\.\w+ !== undefined\) )?(\w+) = deps\.(\w+);/gm)]
    .map((m) => m[2]).sort();
  assert.deepEqual(asigna(fuenteI), inyectados('LRIdentidad'));
  assert.deepEqual(asigna(fuenteS), inyectados('LRSupabase'));
});

test('el código ya no está también en el index.html', () => {
  for (const n of Object.keys(identidad).concat(Object.keys(supabase))) {
    if (n === 'configurar') continue;
    assert.equal(html.includes(`function ${n}(`), false, `${n} quedó duplicada en el index.html`);
  }
  assert.equal(html.includes('function normalizeText('), false,
    'normalizeText se fue a formato.js, que es donde debía estar desde el principio');
});

test('el estado se queda en la aplicación, no en el módulo', () => {
  // Es la decisión de diseño de esta extracción: la lista la reescriben siete sitios del arranque y
  // el cliente de Supabase lo leen veinte sitios del código de sincronización. Si algún día el
  // módulo se quedara con una copia, habría dos fuentes de verdad y este test es el que debe avisar.
  //
  // La lista y la sesión dejaron de ser «let» sueltos en la vigesimosexta tanda y son campos de
  // panelSuite; lo que esta prueba vigila no es cómo se llaman, es que el dueño siga siendo la
  // aplicación. Ver tests/estado-suite.cjs y MODULARIDAD.md.
  // El acceso salió a src/modules/acceso/sesion.js en la vigesimoséptima; lo que esta prueba vigila
  // no es en qué archivo está, es que el dueño NO sea src/core/identidad.js, que es quien lo pide.
  const acceso = fs.readFileSync('src/modules/acceso/sesion.js', 'utf8');
  assert.ok(/^ {4}users: DEFAULT_SUITE_USERS/m.test(acceso), 'la lista de usuarios se perdió');
  assert.ok(/^ {4}accessSession: "",/m.test(acceso), 'la sesión se perdió');
  // El cliente pasó a ser sincro.cliente en la vigesimoctava tanda, con el resto del estado de la
  // sincronización. Sigue siendo del index, que es lo que aquí importa.
  assert.ok(/^ {8}cliente: null,/m.test(html), 'el cliente sigue en el index.html');
  const fuente = fs.readFileSync('src/core/identidad.js', 'utf8');
  assert.equal(/^\s{2}let suiteUsers =/m.test(fuente), false, 'el módulo no guarda su propia lista');
  // En la trigesimonovena tanda el módulo dejó de recibir «leerUsuarios: () => panelSuite.users» y
  // pasó a recibir el objeto. Así que ahora SÍ declara un «panelSuite», y buscar que no exista
  // dejaría de vigilar nada: lo que importa es que sea un hueco vacío, el mismo «let X = {}» de
  // todos los que reciben por referencia, y no un objeto con la lista dentro.
  assert.equal(/^\s{2}const panelSuite =/m.test(fuente), false,
    'el módulo no declara su propio panelSuite: lo recibe');
  assert.ok(/^\s{2}let panelSuite = \{\};$/m.test(fuente),
    'el hueco de panelSuite debe estar vacío; con algo dentro parecería estado propio del módulo');
  assert.equal(/^\s{2}let panelSuite = \{\s*users/m.test(fuente), false,
    'el módulo no arranca con una lista de usuarios propia');
});

test('si falta el archivo que trae la lista, la identidad contesta vacío en vez de reventar', () => {
  // Lo que pide el blindaje: que falte un archivo rompa su pestaña, no la Suite entera. Si
  // acceso/sesion.js no está, el index desestructura un panelSuite indefinido y no se lo pasa, así
  // que el módulo se queda con el hueco vacío. Antes, con el accesor, esto reventaba al llamar.
  //
  // Esta prueba nació de una mordida que se escapó: quitarle el «|| []» al adaptador no lo cazaba
  // nadie, y es justo la línea que sostiene esto.
  identidad.configurar({getSuiteAccessSession: () => 'ana@limaretail.com',
    SUITE_SUPERADMIN_KEYS: []});
  assert.doesNotThrow(() => identidad.currentSuiteUserName(), 'no debe reventar sin la lista');
  assert.equal(identidad.hasSuiteAccess(), false, 'sin lista, nadie tiene acceso');
  assert.equal(identidad.currentSuiteUserIsSuperadmin(), false);
  // Y lo mismo si alguien pasa el objeto pero todavía sin el campo.
  identidad.configurar({...base(), panelSuite: {}});
  assert.doesNotThrow(() => identidad.currentSuiteUserName(), 'no debe reventar sin el campo users');
  assert.equal(identidad.hasSuiteAccess(), false);
});

test('la identidad contesta con la lista que tenga la aplicación en ese momento', () => {
  const panelSuite = {users: [{key: 'ana@limaretail.com', name: 'Ana'}]};
  identidad.configurar({...base(), panelSuite});
  assert.equal(identidad.currentSuiteUserName(), 'Ana');
  // El arranque reescribe la lista; el módulo tiene que ver la nueva, no una copia vieja. Se cambia
  // el CAMPO y no el objeto, que es lo que hacen los siete sitios de verdad: cuatro en el index.html
  // y tres en acceso/sesion.js, todos con «panelSuite.users = …».
  panelSuite.users = [{key: 'ana@limaretail.com', name: 'Ana Pérez'}];
  assert.equal(identidad.currentSuiteUserName(), 'Ana Pérez');
  // Y la vuelta: reasignar el OBJETO no se ve, porque el módulo se quedó con el de antes. Por eso
  // la regla es mutar sus campos y no reasignarlo nunca.
  const otro = {users: [{key: 'ana@limaretail.com', name: 'Otra Ana'}]};
  assert.equal(identidad.currentSuiteUserName(), 'Ana Pérez',
    'cambiar la variable por otro objeto no debe afectar al módulo: sigue mirando el que recibió');
  assert.equal(otro.users[0].name, 'Otra Ana');
});

test('la identidad no firma con el nombre de otro', () => {
  // El bug que cuenta el comentario de la función: cualquier cosa con «jorge» dentro salía como
  // «Jorge Luis», así que el trabajo de otra persona quedaba firmado con ese nombre.
  identidad.configurar({...base(),
    panelSuite: {users: [{key: 'jorgeluis@limaretail.com', name: 'Jorge Luis'}]},
    getSuiteAccessSession: () => 'jorgemendoza@limaretail.com'});
  assert.notEqual(identidad.currentSuiteUserName(), 'Jorge Luis');
  assert.equal(identidad.currentSuiteUserIsSuperadmin(), false);
  assert.equal(identidad.hasSuiteAccess(), false, 'quien no está en la lista no tiene acceso');
});

test('la misma persona escrita de las tres maneras da la misma clave', () => {
  identidad.configurar(base());
  const porNombre = identidad.suitePersonKey('Ana');
  const porCorreo = identidad.suitePersonKey('ana@limaretail.com');
  assert.equal(porNombre, porCorreo);
  assert.equal(identidad.isSameSuitePerson('Ana', 'ana@limaretail.com'), true);
  assert.equal(identidad.isSameSuitePerson('Ana', 'otra@limaretail.com'), false);
  assert.equal(identidad.isSameSuitePerson('', ''), false, 'dos vacíos no son la misma persona');
});

test('el cliente de Supabase se crea una vez y se reutiliza', () => {
  // El objeto que comparten el index y el módulo. Aquí se hace de index: se pasa tal cual y se
  // mira después, que es justo lo que no podría hacerse si el módulo lo reasignara.
  const sincro = {cliente: null};
  let compactados = 0;
  const previo = globalThis.window;
  globalThis.window = {
    LR_SUITE_SUPABASE: {url: 'https://x.supabase.co', anonKey: 'clave'},
    supabase: {createClient: (url, key, opciones) => ({url, key, opciones})},
  };
  try {
    supabase.configurar({
      sincro,
      suiteAuthStorage: {marca: 'almacen'},
      compactLocalPendingBackups: () => { compactados++; },
    });
    assert.equal(supabase.canUseSharedPendingDb(), true);
    const uno = supabase.ensureSharedPendingClient();
    const dos = supabase.ensureSharedPendingClient();
    assert.equal(uno, dos, 'la segunda llamada devuelve el mismo cliente');
    // Lo que de verdad prueba que la referencia funciona: el módulo escribió en EL OBJETO de aquí.
    // Con las funciones puente de antes, esto no se podía comprobar sin un accesor que lo contara.
    assert.equal(sincro.cliente, uno, 'el cliente creado queda en el sincro que se le pasó');
    assert.equal(compactados, 1, 'los respaldos locales se achican una sola vez, antes de crearlo');
    assert.equal(uno.opciones.auth.storage.marca, 'almacen');
    assert.equal(uno.opciones.realtime.params.eventsPerSecond, 8);
  } finally {
    globalThis.window = previo;
  }
});

test('sin configuración de Supabase no se intenta crear nada', () => {
  const previo = globalThis.window;
  globalThis.window = {LR_SUITE_SUPABASE: {}, supabase: {createClient: () => {
    throw new Error('no debería llegar aquí');
  }}};
  try {
    supabase.configurar({sincro: {cliente: null},
      suiteAuthStorage: {}, compactLocalPendingBackups: () => {}});
    assert.deepEqual(supabase.sharedPendingConfig(), {anonKey: '', url: ''});
    assert.equal(supabase.canUseSharedPendingDb(), false);
    assert.equal(supabase.ensureSharedPendingClient(), null);
  } finally {
    globalThis.window = previo;
  }
});
