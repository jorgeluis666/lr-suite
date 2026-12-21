// La pantalla de agentes guarda su estado en un objeto, no en 41 variables sueltas.
//
// Por qué existe: la pantalla son 1.728 líneas que salen del index.html por solo diez inyecciones
// —la mejor proporción medida del proyecto— y estaban bloqueadas por estas 41. Son «let» que se
// reasignan, así que si salieran con el módulo, la copia que el index recupera por desestructuración
// se quedaría congelada: la pantalla enseñaría datos viejos y no fallaría nada.
//
// Es el mismo movimiento que tests/estado-sincronizacion.cjs y tests/estado-tablero.cjs.
// Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function objeto() {
  const m = html.match(/^ {6}const panelAgentes = \{[^]*?^ {6}\};/m);
  assert.ok(m, 'Ya no existe el objeto «panelAgentes»: el estado de la pantalla volvió a estar suelto');
  return m[0];
}

const CAMPOS = ['panel', 'dias', 'cargando', 'error', 'pedido', 'abierto', 'irA', 'ficha',
  'fichaCargando', 'fichaError', 'fichaPedida', 'ocupado', 'aviso', 'nuevoAgente', 'altaSugerida',
  'borrando', 'waEstandares', 'waConocimiento', 'waRevisiones', 'waCriterio', 'waCriterioError',
  'waCola', 'waColaError', 'waCorrigiendo', 'waCorreccion', 'waConfig', 'waPrueba',
  'waPruebaMensaje', 'waPruebaRespuestas', 'waSeguimientoLista', 'waError', 'waPedido',
  'waRegistro', 'waRegistroWa', 'waRegistroPedido', 'waRegistroError', 'waFiltroTipo',
  'waMedidas', 'waCanal', 'waModulos', 'waModulosBorrador', 'waOrigenes', 'waOrigenesError'];

test('el objeto existe y lleva los 43 campos', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelAgentes: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelAgentes tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  // Si fuera «let» y alguien le asignara un objeto nuevo, quien tuviera la referencia vieja se
  // quedaría mirando una pantalla que ya no usa nadie. Es el mismo fallo, más difícil de ver.
  assert.ok(/^ {6}const panelAgentes = \{/m.test(html), 'panelAgentes dejó de ser const');
  const reasigna = html.split('\n')
    .filter((l) => /^ {6}panelAgentes\s*=[^=]/.test(l) || /^ {6}(?:let|var) panelAgentes\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelAgentes entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta', () => {
  // Esta es la que importa: basta con que alguien añada un «let agentesLoQueSea» para volver a
  // bloquear la pantalla entera, y nada más lo avisaría.
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (agentes[A-Z]\w*)/gm)].map((m) => m[1]);
  assert.deepStrictEqual(sueltas, [],
    `Hay estado de la pantalla otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('las constantes AGENTES_* siguen fuera del objeto', () => {
  // Vivían entremezcladas con los «let» y se quedan donde estaban: son valores de arranque que no
  // cambian, no estado. Meterlas dentro habría movido código que no hacía falta mover.
  for (const c of ['AGENTES_WA_MODULOS', 'AGENTES_WA_REGLAS_TOPE', 'AGENTES_NOMBRES']) {
    assert.ok(new RegExp(`^ {6}const ${c}\\b`, 'm').test(html),
      `${c} dejó de ser una constante de nivel superior`);
  }
});

test('nadie tapa «panelAgentes» en un sitio que lo use', () => {
  // Una local con el mismo nombre leería otro objeto y no fallaría nada: devolvería datos de otra
  // cosa. Es el aviso que dejó la quinta tanda con el «tablero» del ACRM.
  const lineas = html.split('\n');
  const locales = [];
  lineas.forEach((l, i) => { if (/^\s{8,}(?:const|let|var) panelAgentes\b/.test(l)) locales.push(i); });
  for (const i of locales) {
    let fin = i;
    while (fin < lineas.length - 1 && !/^ {6}\S/.test(lineas[fin + 1])) fin += 1;
    const dentro = lineas.slice(i, fin + 1).filter((l) => /panelAgentes\.\w+/.test(l));
    assert.deepStrictEqual(dentro, [],
      `Hay un «panelAgentes» local en la línea ${i + 1} y debajo se usa: se lee el objeto equivocado`);
  }
});
