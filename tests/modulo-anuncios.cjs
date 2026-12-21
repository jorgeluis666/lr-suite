// Anuncios es el primer módulo que sale entero del index.html: su estado se fue con él. Lo que
// este archivo vigila no es lo que hace el módulo —de eso ya se ocupan tests/anuncios.cjs,
// video-privado.cjs e imagen-privada.cjs, que siguen cortando su código— sino el contrato entre
// el módulo y la página: que exporte exactamente lo que el index desestructura, que reciba
// exactamente lo que el index le pasa, y que el código no se haya quedado duplicado en los dos
// sitios. Es la prueba que habría cazado sola cada uno de los errores de las extracciones
// anteriores. Ver MODULARIDAD.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const api = require('../src/modules/anuncios/anuncios.js');
const html = fs.readFileSync('index.html', 'utf8');
const fuente = fs.readFileSync('src/modules/anuncios/anuncios.js', 'utf8');

// Los nombres que el index.html saca de window.LRAnuncios, leídos del propio archivo.
function desestructurados() {
  // Acepta la línea con red y sin ella: ver tests/arranque-sin-un-archivo.cjs.
  const i = html.search(/\} = window\.LRAnuncios(?: \|\| \{\})?;/);
  const abre = html.lastIndexOf('const {', i);
  return html.slice(abre + 7, i).split(',').map((x) => x.trim()).filter(Boolean).sort();
}

// Lo que el index.html le pasa a configurar(), leído del propio archivo.
function inyectados() {
  // Acepta la llamada con red y sin ella: ver tests/arranque-sin-un-archivo.cjs.
  // Se corta por el FINAL del match y no por «i + 30»: la llamada mide distinto con red («?.») que
  // sin ella, y un desplazamiento contado a mano se lleva por delante el primer nombre.
  const m = html.match(/window\.LRAnuncios\??\.configurar\??\.?\(\{/);
  assert.ok(m, 'No encuentro la llamada a configurar de LRAnuncios');
  const i = m.index + m[0].length;
  const fin = html.indexOf('});', i);
  return html.slice(i, fin).replace(/\/\/[^\n]*/g, '')
    .split(',').map((x) => x.trim()).filter(Boolean).sort();
}

test('exporta exactamente lo que el index.html desestructura', () => {
  const exporta = Object.keys(api).filter((n) => n !== 'configurar' && n !== 'payload').sort();
  assert.deepEqual(exporta, desestructurados());
  assert.equal(typeof api.configurar, 'function');
  assert.equal(typeof api.payload, 'function');
});

test('recibe exactamente lo que el index.html le pasa en configurar()', () => {
  // Cada nombre que configurar() asigna tiene que venir en el objeto, y al revés: si al módulo le
  // falta uno se queda en null y falla en silencio al primer clic, que es lo peor que puede pasar.
  const asigna = [...fuente.matchAll(/^\s{4}(\w+) = deps\.(\w+);$/gm)].map((m) => m[2]).sort();
  assert.deepEqual(asigna, inyectados());
  const declara = [...fuente.matchAll(/^\s{2}let (\w+) = null;$/gm)].map((m) => m[1]).sort();
  assert.deepEqual(declara, asigna, 'cada dependencia se declara arriba y se asigna en configurar');
});

test('el código de Anuncios ya no está también en el index.html', () => {
  for (const nombre of Object.keys(api)) {
    if (nombre === 'configurar' || nombre === 'payload') continue;
    assert.equal(html.includes(`function ${nombre}(`), false,
      `${nombre} sigue declarada en el index.html: quedaron dos copias`);
  }
  assert.equal(/\bads(Payload|Loaded|Error|Syncing|PollTimer|Images|Playing|Slide)\b/.test(html), false,
    'el estado de Anuncios se fue con el módulo; el index no debe nombrarlo');
});

test('el estado arranca vacío y es suyo', () => {
  assert.equal(api.payload(), null);
  assert.equal(typeof globalThis.adsPayload, 'undefined');
});

test('configurar() deja el módulo en pie con el tablero vacío', () => {
  api.configurar({
    state: {active: 'ads'},
    render: () => {},
    shell: (x) => x,
    header: () => '',
    ensureSharedPendingClient: () => null,
    getSuiteAccessSession: () => null,
    PRIVATE_DATA_TABLE: 'lr_suite_private_data',
  });
  // Sin marca ni mes elegidos, las cuatro funciones de lectura contestan en vacío en vez de
  // reventar: es lo que ve quien abre Anuncios antes de que haya terminado la primera lectura.
  assert.deepEqual(api.adsBrandList(), []);
  assert.equal(api.adsCurrentBrand(), null);
  assert.equal(api.adsMonthKey(), '');
  assert.equal(api.adsCurrentMonth(), null);
});

test('adsMoney lleva espacio duro, al revés que fmtMoney', () => {
  // Es la única función con formato propio que se llevó el módulo, y no se comporta como el
  // fmtMoney del núcleo: aquél cambia el espacio duro de Intl por uno normal y éste lo deja. Si
  // algún día se unifican, que sea a propósito y no por descuido.
  assert.equal(api.adsMoney(0), 'S/ 0.00');
  assert.equal(api.adsMoney(1234.56), 'S/ 1,234.56');
  assert.equal(api.adsMoney(10, 'USD'), 'USD 10.00', 'en dólares escribe el código, no el símbolo');
  assert.equal(api.adsMoney(10, 'cualquier-otra'), 'S/ 10.00', 'lo que no es USD cae en soles');
  assert.equal(api.adsMoney(0).charCodeAt(2), 160);
});

test('el módulo necesita un navegador, y eso está dicho en su README', () => {
  // Usa document, IntersectionObserver y blobs de Drive: no es un módulo que corra en Node, y
  // quien se lo lleve a otro proyecto tiene que saberlo antes de intentarlo.
  assert.ok(/document|IntersectionObserver/.test(fuente));
  const readme = fs.readFileSync('src/modules/anuncios/README.md', 'utf8');
  assert.ok(/navegador/i.test(readme), 'el README lo tiene que decir');
});
