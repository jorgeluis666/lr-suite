// El pacing de gasto guarda su estado en un objeto, no en doce variables sueltas.
//
// Por qué existe: son 1.443 líneas que pueden salir del index.html por veinte inyecciones, y estaban
// bloqueadas por estos doce. Son «let» que se reasignan, así que si salieran con el módulo, la copia
// que el index recupera por desestructuración se quedaría congelada: el pacing enseñaría cifras
// viejas y no fallaría nada.
//
// Es el mismo movimiento que tests/estado-sincronizacion.cjs, tests/estado-tablero.cjs y
// tests/estado-agentes.cjs. Ya van cuatro. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// El panel del gasto salió a src/modules/alertas-gasto/gasto-panel.js, y con él estas funciones. Lo
// que se comprueba es lo mismo —que siguen siendo funciones de nivel superior y no campos del
// objeto—, solo que ahora el nivel superior es el del módulo.
const modulo = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'alertas-gasto', 'gasto-panel.js'), 'utf8');

const CAMPOS = ['datos', 'cargado', 'cargadoAt', 'cargando', 'visibilidadLista', 'intentado',
  'guardando', 'error', 'mensaje', 'mes', 'canalAbierto', 'cuentasAbierto'];

function objeto() {
  const m = html.match(/^ {6}const panelGasto = \{[^]*?^ {6}\};/m);
  assert.ok(m, 'Ya no existe el objeto «panelGasto»: el estado del pacing volvió a estar suelto');
  return m[0];
}

test('el objeto existe, con sus doce campos y su sangría', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelGasto: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelGasto tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  // Si fuera «let» y alguien le asignara un objeto nuevo, quien tuviera la referencia vieja se
  // quedaría mirando cifras que ya no actualiza nadie. El mismo fallo, más difícil de ver.
  assert.ok(/^ {6}const panelGasto = \{/m.test(html), 'panelGasto dejó de ser const');
  const reasigna = html.split('\n')
    .filter((l) => /^ {6}panelGasto\s*=[^=]/.test(l) || /^ {6}(?:let|var) panelGasto\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelGasto entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta', () => {
  // La que importa: basta un «let gastoLoQueSea» para volver a bloquear la salida del pacing, y
  // nada más lo avisaría.
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (gasto[A-Z]\w*)/gm)].map((m) => m[1]);
  assert.deepStrictEqual(sueltas, [],
    `Hay estado del pacing otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('las funciones gasto* siguen fuera del objeto', () => {
  // Comparten prefijo con las variables y no tienen nada que ver: son el código, no el estado.
  // El agrupador solo mira «let», pero conviene que quede atado.
  for (const f of ['gastoNormalizar', 'gastoRitmoPrevio', 'gastoNotificationItems']) {
    const enElIndex = new RegExp(`^ {6}(?:async )?function ${f}\\b`, 'm').test(html);
    const enElModulo = new RegExp(`^  (?:async )?function ${f}\\b`, 'm').test(modulo);
    assert.ok(enElIndex || enElModulo,
      `${f} dejó de ser una función de nivel superior, ni en el index ni en el módulo`);
  }
});

test('nadie tapa «panelGasto» en un sitio que lo use', () => {
  // Una local con el mismo nombre leería otro objeto y no fallaría nada: daría cifras de otra cosa.
  // Es el aviso que dejó la quinta tanda con el «tablero» del ACRM.
  const lineas = html.split('\n');
  const locales = [];
  lineas.forEach((l, i) => { if (/^\s{8,}(?:const|let|var) panelGasto\b/.test(l)) locales.push(i); });
  for (const i of locales) {
    let fin = i;
    while (fin < lineas.length - 1 && !/^ {6}\S/.test(lineas[fin + 1])) fin += 1;
    const dentro = lineas.slice(i, fin + 1).filter((l) => /panelGasto\.\w+/.test(l));
    assert.deepStrictEqual(dentro, [],
      `Hay un «panelGasto» local en la línea ${i + 1} y debajo se usa: se lee el objeto equivocado`);
  }
});

test('el rótulo de la sección del pacing sigue en su sección', () => {
  // Al agrupar, el comentario de cada variable viaja con su campo. Un rótulo de sección NO: describe
  // el código que viene, no la variable. Llevárselo deja la sección sin título y mete en el objeto
  // un comentario que no es suyo. Pasó, y por eso está esta prueba.
  const rotulo = html.indexOf('// ── Pacing de gasto por canal y día');
  assert.ok(rotulo >= 0, 'Desapareció el rótulo de la sección del pacing por canal');
  const o = objeto();
  assert.ok(!o.includes('Pacing de gasto por canal y día'),
    'El rótulo de la sección se coló dentro de panelGasto: describe el código, no un campo');
});
