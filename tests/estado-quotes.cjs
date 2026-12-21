// Las cotizaciones guardan su estado en un objeto, no en dos variables sueltas.
//
// Por qué existe: son 368 líneas que salen del index.html por trece inyecciones —28 por inyección— y
// las dos de aquí la tenían bloqueada. Son «let» que se reasignan, así que si salieran con el módulo,
// la copia que el index recupera por desestructuración se quedaría congelada: la pantalla enseñaría
// la lista de cotizaciones de la última carga y no fallaría nada.
//
// Es la décima agrupación: sincro, tablero, panelAgentes, panelGasto, panelAcrm, panelAgenda,
// panelFinancial, panelClientes, panelAutomation y este. Ver MODULARIDAD.md.
//
// Esta tanda tiene una dificultad que ninguna anterior tuvo, y de ahí la mitad de las pruebas de
// abajo: «quotes» es una palabra corriente en este dominio y choca con DIECINUEVE homónimos que no
// son la variable —claves de fila, propiedades de otros objetos y un «const quotes» local dentro de
// financialPeriod—. Ninguno se puede tocar, y todos llevan el mismo nombre.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const CAMPOS = ['lista', 'investments'];

function objeto() {
  const m = html.match(/^ {6}const panelQuotes = \{[^]*?^ {6}\};/m);
  assert.ok(m, 'Ya no existe «panelQuotes»: el estado de las cotizaciones volvió a estar suelto');
  return m[0];
}

test('el objeto existe, con sus 2 campos y su sangría', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelQuotes: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelQuotes tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  assert.ok(/^ {6}const panelQuotes = \{/m.test(html), 'panelQuotes dejó de ser const');
  const reasigna = html.split('\n').filter((l) => /^ {6}panelQuotes\s*=[^=]/.test(l)
    || /^ {6}(?:let|var) panelQuotes\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelQuotes entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta, ni «quotes» a secas', () => {
  // El segundo nombre importa tanto como el primero: «quotes» no empieza por «quote» seguido de
  // MAYÚSCULA, así que agrupar-estado.cjs no lo veía y cerrar-grupo.cjs sí lo contaba entre los
  // congelables. Si vuelve a aparecer suelto, la salida del módulo se bloquea otra vez y la
  // herramienta que la desbloquea no se entera.
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (quotes|quote[A-Z]\w*)\b/gm)].map((m) => m[1]);
  assert.deepStrictEqual(sueltas, [],
    `Hay estado de cotizaciones otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('el comentario de dónde viven las cotizaciones sigue pegado a «lista»', () => {
  // No es decoración: dice que los datos de clientes, contactos y montos NO están en este archivo,
  // que es público, sino en lr_acrm_cotizaciones. Quien venga a añadir un campo aquí tiene que
  // leerlo antes de pegar datos de verdad en un repositorio abierto.
  const o = objeto();
  assert.ok(/no viven en este archivo, que es/.test(o),
    'Se perdió el comentario de «lista»: es el que avisa de que este archivo es público');
  assert.ok(/lr_acrm_cotizaciones/.test(o),
    'El comentario de «lista» ya no dice de qué tabla se leen las cotizaciones');
});

test('financialPeriod conserva su «quotes» local, intacto', () => {
  // La prueba que define esta tanda. financialPeriod() declara su propio «const quotes» —la suma de
  // cotizaciones del periodo, que sale de month.quotes— y lo devuelve abreviado como «quotes,».
  // Renombrar eso a panelQuotes.lista convierte un número en una lista y rompe el cierre de ventas.
  //
  // agrupar-estado.cjs no miraba el ámbito y los habría reescrito; por eso frenaba con «LOCALES: 1».
  // Ahora los respeta, y esto ata que siga respetándolos.
  const m = html.match(/^ {6}function financialPeriod\([^]*?^ {6}\}/m);
  assert.ok(m, 'No encuentro financialPeriod');
  const f = m[0];
  assert.ok(/^ {8}const quotes = quoteMonths\.length/m.test(f),
    'financialPeriod perdió su «const quotes» local: esa suma es suya, no la lista de cotizaciones');
  assert.ok(/^ {10}quotes,$/m.test(f),
    'financialPeriod ya no devuelve «quotes,» abreviado: alguien tocó la local');
  assert.ok(/months\.filter\(\(month\) => month\.quotes !== null\)/.test(f),
    'financialPeriod dejó de filtrar por month.quotes: de ahí sale la suma, y sin ese filtro los meses '
    + 'sin cotizaciones reportadas cuentan como cero en vez de quedarse fuera');
  assert.ok(!/panelQuotes/.test(f),
    'Entró un panelQuotes dentro de financialPeriod: ahí dentro «quotes» es la suma local, no la lista');
});

test('los homónimos que no son la variable siguen como estaban', () => {
  // Diecinueve apariciones de «quotes» que el renombrado no debe tocar. Si alguna se convirtiera en
  // «lista», lo que se rompe no es el estado: es la lectura de la hoja de cálculo o el mapa de qué
  // módulos ya se cargaron, y cada una falla en un sitio distinto.
  const claves = [
    'quotes: sheetNumber(resultados.value(row, "Cotizaciones")),',  // una fila de la hoja
    'quotes: sheetRow.quotes ?? null,',                             // el mes que se arma con ella
    'const cargaDiferida = { quotes: false, financial: false };',    // qué módulos ya se cargaron
  ];
  for (const c of claves) {
    assert.ok(html.includes(c), `Se tocó una clave de objeto que no es la variable: ${c}`);
  }
  // Y las propiedades ajenas, que llevan el mismo nombre y son de otro.
  const veces = (s) => html.split(s).length - 1;
  for (const [p, n] of [['month.quotes', 2], ['cargaDiferida.quotes', 4], ['sheetRow.quotes', 1]]) {
    assert.ok(veces(p) >= n,
      `«${p}» aparecía ${n} veces y ahora ${veces(p)}: es una propiedad de otro objeto y no se toca`);
  }
});

test('la pestaña se sigue llamando "quotes" en los textos', () => {
  // Tres literales y una clave de Supabase. Un renombrado por texto se los lleva por delante y la
  // Suite deja de saber qué módulo abrir: es lo que costó la quinta tanda con «tasks».
  assert.ok(/storedModule === "quotes"/.test(html),
    'El módulo guardado dejó de llamarse "quotes": la Suite no recuerda en qué pestaña estabas');
  assert.ok(/state\.active === "quotes"/.test(html),
    'La barra ya no reconoce la pestaña "quotes"');
  assert.ok(/cargarUnaVez\("quotes"/.test(html),
    'La carga diferida ya no se pide con la clave "quotes"');
});

test('nadie tapa «panelQuotes» en un sitio que lo use', () => {
  const locales = [];
  html.split('\n').forEach((l, i) => {
    if (/^\s{8,}(?:const|let|var) panelQuotes\b/.test(l)) locales.push(i + 1);
  });
  assert.deepStrictEqual(locales, [],
    'Hay un panelQuotes local tapando al de arriba: dentro de esa función el estado es otro');
});
