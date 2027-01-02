// El almacén local de la Suite, probado por lo que hace.
//
// Por qué existe: readStoredJson lo llaman ocho módulos y writeStoredJson otros ocho, de áreas que
// no se tocan entre sí. Es el código que decide si lo que el usuario escribe llega al disco o se
// queda en el aire, y cuando el navegador se llena es el único sitio donde se hace algo al
// respecto. Un fallo aquí no da error: se pierde trabajo en silencio.
//
// Lo que vigila este archivo: la conducta del módulo, y el contrato con la página —que el index
// reciba lo que desestructura y le pase lo que el módulo necesita—, igual que tests/core-identidad.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const almacen = require('../src/core/almacen.js');
const html = fs.readFileSync('index.html', 'utf8');

// Un localStorage con cuota, como el de un navegador lleno.
function navegador(limite = Infinity) {
  const datos = new Map();
  const tamano = () => [...datos].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    datos,
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    removeItem: (k) => datos.delete(k),
    setItem(k, v) {
      const previo = datos.get(k);
      datos.set(k, String(v));
      if (tamano() > limite) {
        if (previo === undefined) datos.delete(k); else datos.set(k, previo);
        const error = new Error('QuotaExceededError');
        error.name = 'QuotaExceededError';
        throw error;
      }
    }
  };
}

function conNavegador(ls, hacer) {
  const antes = global.localStorage;
  const antesConsola = console.warn;
  global.localStorage = ls;
  console.warn = () => {};
  try { return hacer(); } finally {
    console.warn = antesConsola;
    if (antes === undefined) delete global.localStorage; else global.localStorage = antes;
  }
}

test('leer devuelve lo guardado, y el respaldo cuando no hay nada o está roto', () => {
  const ls = navegador();
  conNavegador(ls, () => {
    assert.deepEqual(almacen.readStoredJson('x', {vacio: true}), {vacio: true}, 'sin nada, el respaldo');
    ls.datos.set('x', '{"a":1}');
    assert.deepEqual(almacen.readStoredJson('x', null), {a: 1});
    ls.datos.set('roto', '{no es json');
    assert.deepEqual(almacen.readStoredJson('roto', 'a salvo'), 'a salvo',
      'un JSON roto no puede tumbar a quien lo lee');
  });
});

test('escribir guarda, y devuelve si pudo', () => {
  const ls = navegador();
  conNavegador(ls, () => {
    assert.equal(almacen.writeStoredJson('x', {a: 1}), true);
    assert.equal(ls.datos.get('x'), '{"a":1}');
    assert.equal(almacen.writeStoredValue('y', 'hola'), true);
    assert.equal(ls.datos.get('y'), 'hola');
  });
});

test('reconoce las cuatro formas en que un navegador dice que no cabe', () => {
  assert.equal(almacen.isStorageQuotaError({name: 'QuotaExceededError'}), true);
  assert.equal(almacen.isStorageQuotaError({code: 22}), true, 'la de los navegadores viejos');
  assert.equal(almacen.isStorageQuotaError({code: 1014}), true, 'la de Firefox');
  assert.equal(almacen.isStorageQuotaError({message: 'exceeded the quota'}), true);
  assert.equal(almacen.isStorageQuotaError(new Error('otra cosa')), false);
  assert.equal(almacen.isStorageQuotaError(null), false, 'ni siquiera con nada');
});

test('con el navegador lleno libera sitio y vuelve a intentarlo', () => {
  // Esto es lo que salva el guardado del usuario el día que el almacén se llena: sin el reintento,
  // escribir devolvía false y lo que acababa de escribir se quedaba solo en memoria.
  const ls = navegador(40);
  let liberaciones = 0;
  almacen.configurar({
    liberarEspacio: () => { liberaciones += 1; ls.datos.delete('basura'); },
    clavesQueNoLiberan: ['la-copia']
  });
  conNavegador(ls, () => {
    ls.datos.set('basura', 'x'.repeat(30));
    assert.equal(almacen.writeStoredValue('importante', 'lo que escribió el usuario'), true,
      'tras liberar sitio, el segundo intento tiene que entrar');
    assert.equal(liberaciones, 1);
    assert.equal(ls.datos.get('importante'), 'lo que escribió el usuario');
  });
});

test('liberar sitio para guardar la copia de seguridad borraría esa misma copia', () => {
  const ls = navegador(20);
  let liberaciones = 0;
  almacen.configurar({liberarEspacio: () => { liberaciones += 1; }, clavesQueNoLiberan: ['la-copia']});
  conNavegador(ls, () => {
    ls.datos.set('relleno', 'x'.repeat(15));
    assert.equal(almacen.writeStoredValue('la-copia', 'x'.repeat(30)), false, 'no cabe, y se dice');
    assert.equal(liberaciones, 0, 'y sobre todo: no se ha puesto a liberar para meter la copia');
  });
});

test('sin configurar, liberar sitio no borra nada', () => {
  // La red de quien monte este módulo en otra instalación sin cablearlo: lo peor que puede pasar es
  // que no se libere sitio, nunca que se borre algo que no tocaba.
  delete require.cache[require.resolve('../src/core/almacen.js')];
  const virgen = require('../src/core/almacen.js');
  const ls = navegador();
  conNavegador(ls, () => {
    ls.datos.set('mio', 'no me toques');
    virgen.freeLocalStorageSpace();
    assert.equal(ls.datos.get('mio'), 'no me toques');
    assert.equal(ls.datos.size, 1);
  });
  const texto = fs.readFileSync('src/core/almacen.js', 'utf8');
  assert.match(texto, /^  let liberarEspacio = \(\) => \{\};$/m,
    'el valor por defecto de liberarEspacio tiene que no hacer nada');
});

test('el contrato con la página: el index pide lo que hay y pasa lo que hace falta', () => {
  // Acepta la línea con red y sin ella: ver tests/arranque-sin-un-archivo.cjs.
  const fin = html.search(/\} = window\.LRAlmacen(?: \|\| \{\})?;/);
  assert.notEqual(fin, -1, 'el index.html ya no desestructura window.LRAlmacen');
  const pide = html.slice(html.lastIndexOf('const {', fin) + 7, fin)
    .split(',').map((x) => x.trim()).filter(Boolean);
  assert.deepEqual(pide.filter((n) => !(n in almacen)), [],
    'el index pide nombres que el módulo no exporta');

  const cfg = /window\.LRAlmacen\?\.configurar\?\.\(\{([\s\S]*?)\n {6}\}\);/.exec(html);
  assert.ok(cfg, 'el index.html ya no configura window.LRAlmacen');
  for (const dep of ['liberarEspacio', 'clavesQueNoLiberan']) {
    assert.match(cfg[1], new RegExp(`${dep}:`), `el index ya no le pasa ${dep}`);
  }

  // Y que se configure antes de que medio arranque lo use: la sesión, la lista y la presencia
  // escriben desde muy pronto, y hasta que no esté configurado no sabe liberar sitio.
  const etiqueta = html.indexOf('<script src="./src/core/almacen.js');
  assert.notEqual(etiqueta, -1, 'falta la etiqueta <script>: todo sería undefined');
  assert.ok(etiqueta < html.indexOf('window.LRAlmacen'), 'se usa antes de cargarse');
  // La tanda 68 se llevó el encendido al módulo, así que el ancla ya no es «function loadTaskState»
  // sino la llamada que lo arranca. El ancla vieja devolvía -1 y la comparación pasaba a ser falsa:
  // la prueba se ponía roja sin que nada estuviera mal. Se cambia el ancla, no lo que comprueba.
  const encendido = html.indexOf('window.LRPendientesArranque.arrancar()');
  assert.notEqual(encendido, -1,
    'el index ya no arranca Pendientes: las tareas guardadas no vuelven al tablero');
  assert.ok(cfg.index < encendido,
    'el configurar quedó después del encendido de Pendientes: durante el arranque no sabría liberar sitio');
});

test('los diez modulos piden el almacen al nucleo, y nadie se lo cablea', () => {
  // La tanda 66 quito los diecisiete cables del index: los modulos lo piden. Si alguien vuelve a
  // cablearlo, el index y el modulo acaban con dos almacenes distintos y el que gana depende del
  // orden de carga. Esta guarda ata las dos mitades.
  const fs = require('node:fs');
  const path = require('node:path');
  const raiz = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  const PIEZAS = ['readStoredJson', 'writeStoredJson', 'writeStoredValue', 'freeLocalStorageSpace'];
  const MODULOS = ['acceso/sesion.js', 'clientes/pantalla.js', 'lista-pendientes/agente-nucleo.js',
    'lista-pendientes/asignaciones.js', 'lista-pendientes/completadas.js',
    'lista-pendientes/cronometro.js', 'lista-pendientes/estado.js', 'lista-pendientes/lista.js',
    'lista-pendientes/sincronizacion.js', 'prospeccion/cotizaciones.js'];

  for (const rel of MODULOS) {
    const texto = fs.readFileSync(path.join(raiz, 'src', 'modules', rel), 'utf8');
    // lo pide al nucleo, y con red
    // La forma exacta, sin comodines que se coman medio archivo: el «|| {}» tiene que estar en
    // ESTA sentencia. Con un [\s\S]*? perezoso, un «|| {};» cualquiera de mas abajo la daba por
    // buena y la mordida que quitaba la red se colaba.
    assert.match(texto, /const almacen = root\.LRAlmacen \|\| \(typeof require === 'function'\r?\n *\? require\('\.\.\/\.\.\/core\/almacen\.js'\) : null\) \|\| \{\};/,
      rel + ' tiene que pedir el almacen al nucleo, con su «|| {}» de red: sin el revienta al cargar');
    // El respaldo de cada pieza, con su valor: no vale «que haya alguno». readStoredJson tiene que
    // devolver lo que le piden, porque un respaldo que devuelve {} o null le miente a quien lo
    // llama y el modulo se cree que el almacen estaba vacio.
    const RESPALDO = {
      readStoredJson: '(clave, respaldo) => respaldo',
      writeStoredJson: '() => false',
      writeStoredValue: '() => false',
      freeLocalStorageSpace: '() => {}',
    };
    for (const [pieza, valor] of Object.entries(RESPALDO)) {
      if (!texto.includes('const ' + pieza + ' = almacen.')) continue;
      assert.ok(texto.includes('const ' + pieza + ' = almacen.' + pieza + ' || (' + valor + ');'),
        rel + ': el respaldo de ' + pieza + ' tiene que ser ' + valor);
    }

    // y ya no lo recoge por configurar ni lo declara suyo
    for (const pieza of PIEZAS) {
      assert.ok(!new RegExp('deps\\.' + pieza).test(texto),
        rel + ' sigue recogiendo ' + pieza + ' en configurar(): ya no se cablea');
      assert.ok(!new RegExp('^  let ' + pieza + ' =', 'm').test(texto),
        rel + ' vuelve a declarar ' + pieza + ' suyo: tiene que venir del nucleo');
    }
  }

  // Y el otro lado: que el index no se lo pase a ninguno de ellos.
  for (const cfg of html.matchAll(/window\.(LR[A-Za-z]+)\?\.configurar\?\.\(\{([\s\S]*?)\n {6}\}\);/g)) {
    for (const pieza of PIEZAS) {
      assert.ok(!new RegExp('(^|[\\s])' + pieza + ',').test(cfg[2]),
        'el index le vuelve a pasar ' + pieza + ' a ' + cfg[1] + ': ese cable sobra desde la tanda 66');
    }
  }
});
