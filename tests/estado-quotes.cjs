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

// Las cotizaciones se fueron a src/modules/prospeccion/cotizaciones.js en la vigesimoquinta tanda, y
// el objeto con ellas. Las ocho pruebas de abajo siguen escritas contra la sangría del index, así que
// el módulo se pega RE-SANGRADO de dos a seis y ninguna cambia de idea. Del módulo se recorta el
// andamiaje —los muñones y configurar()—, como en la guarda de keywords: un muñón de inyección no es
// estado, y re-sangrado casa igual que una declaración de nivel superior del index.
//
// Lo que se queda en el index y estas pruebas siguen mirando ahí: cargaDiferida y los literales de
// la pestaña.
//
// Y financialPeriod, con su «quotes» local, se fue a estado-perdidas-ganancias/financial-panel.js en
// la tanda 49. Se pega igual, re-sangrado de dos a seis y sin su andamiaje, por la misma razón: las
// pruebas de abajo están escritas contra la sangría del index y así ninguna cambia de idea.
//
// Y en la tanda 52 la pantalla del CRM se llevó dos de los cuatro «cargaDiferida.quotes». Ese
// contador de abajo no mide estado: mide que nadie renombre una propiedad ajena que se llama igual,
// y para eso da igual en qué archivo viva el uso. Por eso se pega prospeccion/pantalla.js también,
// en vez de bajar el número a dos, que es lo que habría tapado el agujero sin vigilar nada.
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'prospeccion',
  'cotizaciones.js'), 'utf8');
const iConf = modulo.indexOf('function configurar(deps) {');
assert.ok(iConf > 0, 'el módulo ya no tiene configurar(): revisa este recorte');
// Con «\r?\n», que es la lección de la vigesimocuarta: git entrega el archivo en CRLF en Windows y
// en LF en Linux, así que dar por hecho uno de los dos hace que la prueba pase en el CI y falle en
// la máquina de casa, o al revés.
const mCuerpo = /\r?\n {2}\}\r?\n/.exec(modulo.slice(iConf));
assert.ok(mCuerpo, 'no encuentro el cierre de configurar(): revisa este recorte');
// El mismo recorte para el panel financiero, que desde la tanda 49 trae financialPeriod.
const financiero = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules',
  'estado-perdidas-ganancias', 'financial-panel.js'), 'utf8');
const iConfF = financiero.indexOf('function configurar(deps) {');
assert.ok(iConfF > 0, 'financial-panel.js ya no tiene configurar(): revisa este recorte');
const mCuerpoF = /\r?\n {2}\}\r?\n/.exec(financiero.slice(iConfF));
assert.ok(mCuerpoF, 'no encuentro el cierre de su configurar(): revisa este recorte');

// El mismo recorte para la pantalla del CRM, que desde la tanda 52 usa dos cargaDiferida.quotes.
const crm = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'prospeccion',
  'pantalla.js'), 'utf8');
const iConfC = crm.indexOf('function configurar(deps) {');
assert.ok(iConfC > 0, 'prospeccion/pantalla.js ya no tiene configurar(): revisa este recorte');
const mCuerpoC = /\r?\n {2}\}\r?\n/.exec(crm.slice(iConfC));
assert.ok(mCuerpoC, 'no encuentro el cierre de su configurar(): revisa este recorte');

const html = indexHtml + modulo.slice(iConf + mCuerpo.index).replace(/^ {2}/gm, ' '.repeat(6))
  + financiero.slice(iConfF + mCuerpoF.index).replace(/^ {2}/gm, ' '.repeat(6))
  + crm.slice(iConfC + mCuerpoC.index).replace(/^ {2}/gm, ' '.repeat(6));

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

test('el módulo arranca su propio estado', () => {
  // Esta línea estaba suelta en el index, debajo de la declaración, y sacar-modulo.cjs no la movió
  // porque solo mueve declaraciones: se quedó atrás, huérfana, leyendo dos nombres que ya no estaban
  // declarados ahí. Se movió a mano al módulo, que es su sitio. Si volviera al index, el módulo
  // seguiría funcionando DENTRO de la Suite y no se podría copiar a ninguna parte, que es el fallo
  // más caro de ver: nada se rompe hasta que alguien intenta reusarlo.
  assert.ok(/try \{ panelQuotes\.investments = JSON\.parse\(localStorage/.test(modulo),
    'El módulo ya no lee la inversión guardada al arrancar: o se perdió, o volvió al index');
  assert.ok(!/panelQuotes\.investments = JSON\.parse/.test(indexHtml),
    'El arranque volvió al index: ahí es una sentencia suelta que depende de dos nombres recuperados');
  // Y en el orden que toca: la clave se declara antes de usarse.
  const iClave = modulo.indexOf('const QUOTE_INVESTMENT_STORAGE_KEY');
  const iLectura = modulo.indexOf('localStorage.getItem(QUOTE_INVESTMENT_STORAGE_KEY)');
  assert.ok(iClave > 0 && iLectura > iClave,
    'El arranque quedó por encima de la clave que lee: un const no se iza y el módulo muere al cargar');
});

test('los ayudantes de hojas de cálculo siguen en el index', () => {
  // Hay una semilla que saca 497 líneas por siete inyecciones en vez de 477 por nueve —proporción 71
  // contra 53— y se lleva estas dos al módulo. Está mal: las usan también uploadMetaSpend() y
  // uploadCommercialTemplate(), del panel financiero, así que Finanzas tendría que preguntarle a
  // LRCotizaciones cómo se lee una hoja de cálculo. La proporción es una medida, no el objetivo.
  for (const n of ['spreadsheetRowsFromText', 'normalizeXlsHeader']) {
    assert.ok(new RegExp(`^ {6}(?:async )?function ${n}\\b`, 'm').test(indexHtml),
      `${n} dejó de estar en el index: lo comparte con el panel financiero, no es de cotizaciones`);
    assert.ok(!new RegExp(`^ {2}(?:async )?function ${n}\\b`, 'm').test(modulo),
      `${n} acabó dentro del módulo de cotizaciones, y Finanzas también lo usa`);
  }
  // parseMoneyCell y parseImportedContacts sí son suyas: solo las llama importQuotesText.
  for (const n of ['parseMoneyCell', 'parseImportedContacts']) {
    assert.ok(new RegExp(`^ {2}function ${n}\\b`, 'm').test(modulo),
      `${n} salió del módulo: solo la usa importQuotesText, su sitio es este`);
  }
});
