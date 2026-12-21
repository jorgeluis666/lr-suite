const {test} = require('node:test');
const assert = require('node:assert/strict');
const fmt = require('../src/core/formato.js');
const iconos = require('../src/core/iconos.js');

test('el núcleo exporta lo que el index.html desarma, ni más ni menos', () => {
 // La lista se lee del `const {...} = window.LRFormato` del propio index.html, no se copia aquí a
 // mano: una copia a mano envejece sin avisar y deja de comprobar lo único que importa. Si alguien
 // quita un nombre de un lado y no del otro, el tablero entero cae al cargar, porque el bloque
 // muere en su primera línea. Es el mismo trato que tests/modulo-anuncios.cjs.
 const html = require('node:fs').readFileSync('index.html', 'utf8');
 // La red del arranque («|| {}») cambió la FORMA de esta línea sin cambiar lo que dice, así que
// lo que se busca acepta las dos. Un patrón que solo conoce la forma de hoy convierte el próximo
// arreglo del index en una prueba rota que no señala nada.
const fin = html.search(/\} = window\.LRFormato(?: \|\| \{\})?;/);
 const esperados = html.slice(html.lastIndexOf('const {', fin) + 7, fin)
   .split(',').map((x) => x.trim()).filter(Boolean);
 assert.deepEqual(Object.keys(fmt).sort(), esperados.slice().sort());
 assert.deepEqual(Object.keys(iconos), ['icons']);
});

test('escapeHtml tapa los cinco caracteres y aguanta lo que no es texto', () => {
 assert.equal(fmt.escapeHtml('<b>"x"&\'</b>'), '&lt;b&gt;&quot;x&quot;&amp;&#039;&lt;/b&gt;');
 assert.equal(fmt.escapeHtml(), '');            // sin argumento, por el valor por defecto
 assert.equal(fmt.escapeHtml(null), 'null');    // String(null), no una excepción
 assert.equal(fmt.escapeHtml(12), '12');
});

test('el dinero sale con espacio normal, no con el espacio duro de Intl', () => {
 // Intl pone U+00A0 entre «S/» y la cifra; fmtMoney lo cambia por un espacio corriente (32).
 // Sin ese reemplazo, buscar «S/ 1,500» en el tablero no encuentra nada.
 const salida = fmt.fmtMoney(1500);
 assert.equal(salida, 'S/ 1,500');
 assert.equal(salida.codePointAt(2), 32);
 assert.equal(fmt.fmtMoneyCents(12.5).codePointAt(2), 32);
});

test('los decimales de cada formato son los que el tablero espera', () => {
 assert.equal(fmt.fmtNumber(45678.7), '45,679');        // sin decimales
 assert.equal(fmt.fmtMoney(1500.4), 'S/ 1,500');        // sin decimales
 assert.equal(fmt.fmtMoneyCents(12.5), 'S/ 12.50');     // siempre dos
 assert.equal(fmt.fmtPercent(0.1234), '12.3%');         // recibe la fracción
 assert.equal(fmt.fmtMetricPercent(12.34), '12.3%');    // recibe ya el porcentaje
 assert.equal(fmt.signedMoney(50), '+S/ 50');
 assert.equal(fmt.signedMoney(-50), '-S/ 50');          // el signo lo pone Intl
 assert.equal(fmt.signedMoney(0), 'S/ 0');              // el cero no lleva signo
});

test('fmtDate lee la clave del día al mediodía y no se corre de día', () => {
 // El T12:00:00 existe para que la zona horaria no mueva la fecha al día anterior.
 assert.equal(fmt.fmtDate('2026-12-15'), '15 dic. 2026');
 assert.equal(fmt.fmtDate('no-es-fecha'), '—');
 assert.equal(fmt.fmtDate(''), '—');
});

test('los iconos son cadenas SVG listas para insertar', () => {
 const todos = Object.values(iconos.icons);
 assert.equal(todos.length, 31);
 assert.ok(todos.every(svg => svg.startsWith('<svg class="svg-icon"') && svg.endsWith('</svg>')));
 assert.ok(iconos.icons.checks.includes('viewBox'));
});

test('se puede cargar en Node y en el navegador con el mismo archivo', () => {
 // El contrato de MODULARIDAD.md: exportación doble. Es lo que permite copiarlo a otro proyecto.
 const raiz = {};
 delete require.cache[require.resolve('../src/core/formato.js')];
 const fuente = require('node:fs').readFileSync(require.resolve('../src/core/formato.js'), 'utf8');
 new Function('module', 'window', fuente)(undefined, raiz);
 assert.equal(typeof raiz.LRFormato.fmtMoney, 'function');
 assert.equal(raiz.LRFormato.fmtMoney(1500), 'S/ 1,500');
});
