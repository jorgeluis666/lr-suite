// El ACRM guarda su estado vivo en un objeto, no en ocho variables sueltas.
//
// Por qué existe: el ACRM son 2.879 líneas, el trozo más grande que queda en el index.html, y tres
// de estos ocho lo tenían bloqueado. Son «let» que se reasignan, así que si salieran con el módulo,
// la copia que el index recupera por desestructuración se quedaría congelada: la bandeja enseñaría
// conversaciones viejas, el vigía creería que no está mirando nadie, y no fallaría nada.
//
// Tres de los ocho guardan cosas que NO son datos —un temporizador, una suscripción de push en
// curso, el vigía de la bandeja—. Congelar una de esas no muestra cifras viejas: deja un
// temporizador huérfano corriendo o pide al navegador una segunda suscripción, que es peor.
//
// Es el mismo movimiento que estado-sincronizacion, estado-tablero, estado-agentes y estado-gasto.
// Ya van cinco. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
// Y las cotizaciones, que desde la vigesimoquinta tienen su propio módulo al lado.
const cotizaciones = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'prospeccion',
  'cotizaciones.js'), 'utf8');
const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'prospeccion',
  'pantalla.js'), 'utf8');
// Y la bandeja de WhatsApp, que desde la cuadragésima primera declara dentro sus siete ACRM_WA_*.
const whatsapp = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'prospeccion',
  'acrm-whatsapp.js'), 'utf8');

const CAMPOS = ['leadsEspera', 'cotArchivoPara', 'fichaAuto', 'avisosTimer', 'avisosMirando',
  'pushEscuchando', 'pushEnCurso', 'waVigia'];

function objeto() {
  const m = html.match(/^ {6}const panelAcrm = \{[^]*?^ {6}\};/m);
  assert.ok(m, 'Ya no existe el objeto «panelAcrm»: el estado del ACRM volvió a estar suelto');
  return m[0];
}

test('el objeto existe, con sus ocho campos y su sangría', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelAcrm: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelAcrm tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  assert.ok(/^ {6}const panelAcrm = \{/m.test(html), 'panelAcrm dejó de ser const');
  const reasigna = html.split('\n')
    .filter((l) => /^ {6}panelAcrm\s*=[^=]/.test(l) || /^ {6}(?:let|var) panelAcrm\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelAcrm entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta', () => {
  // La que importa: basta un «let acrmLoQueSea» para volver a bloquear la salida del ACRM, que es
  // el trozo más grande que queda, y nada más lo avisaría.
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (acrm[A-Z]\w*)/gm)].map((m) => m[1]);
  assert.deepStrictEqual(sueltas, [],
    `Hay estado del ACRM otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('las funciones y las constantes del ACRM siguen fuera del objeto', () => {
  // Comparten prefijo y no son estado: las funciones son el código, y las ACRM_* son valores de
  // arranque que no cambian. El agrupador solo mira «let», pero conviene que quede atado.
    // acrmOrigenHtml y acrmEtapaPuntosHtml se fueron a prospeccion/pantalla.js, y acrmLeadCotizacion
    // a prospeccion/cotizaciones.js en la vigesimoquinta: no lee panelAcrm, solo panelQuotes.lista,
    // así que su casa es la de las cotizaciones. Vale cualquiera de los tres sitios: lo que se ata es
    // que sigan siendo funciones de nivel superior y no campos del objeto.
  for (const f of ['acrmLeadCotizacion', 'acrmOrigenHtml', 'acrmEtapaPuntosHtml']) {
    assert.ok(new RegExp(`^ {6}(?:async )?function ${f}\\b`, 'm').test(html)
      || new RegExp(`^ {2}(?:async )?function ${f}\\b`, 'm').test(modulo + cotizaciones),
      `${f} dejó de ser una función de nivel superior`);
  }
    // Se cuentan en los TRES archivos: desde la cuadragésima primera tanda las siete ACRM_WA_* se
    // declaran en acrm-whatsapp.js, que es su casa. Siguen siendo dos docenas, solo que repartidas.
    // Contar en dos y no en tres es como fallaba esta prueba el día del movimiento: decía que habían
    // desaparecido siete constantes cuando solo habían cambiado de archivo.
  const constantes = (html.match(/^ {6}const ACRM\w*/gm) || []).length
      + (modulo.match(/^ {2}const ACRM\w*/gm) || []).length
      + (whatsapp.match(/^ {2}const ACRM\w*/gm) || []).length;
  assert.ok(constantes >= 20, `Quedan ${constantes} constantes ACRM_* y había dos docenas`);
});

test('nadie tapa «panelAcrm» en un sitio que lo use', () => {
  // Una local con el mismo nombre leería otro objeto y no fallaría nada. Es el aviso que dejó la
  // quinta tanda, donde ya existía un «tablero» local dentro del propio ACRM.
  const lineas = html.split('\n');
  const locales = [];
  lineas.forEach((l, i) => { if (/^\s{8,}(?:const|let|var) panelAcrm\b/.test(l)) locales.push(i); });
  for (const i of locales) {
    let fin = i;
    while (fin < lineas.length - 1 && !/^ {6}\S/.test(lineas[fin + 1])) fin += 1;
    const dentro = lineas.slice(i, fin + 1).filter((l) => /panelAcrm\.\w+/.test(l));
    assert.deepStrictEqual(dentro, [],
      `Hay un «panelAcrm» local en la línea ${i + 1} y debajo se usa: se lee el objeto equivocado`);
  }
});

test('lo que explica el push sigue pegado a su campo', () => {
  // Tres de los ocho llevaban comentarios largos que explican por qué existen —por qué hay dos
  // avisos conviviendo, por qué una segunda suscripción se cuelga de la primera, por qué el vigía
  // pregunta por una sola cifra—. Al agrupar, ese comentario viaja con su campo; si se queda atrás,
  // explica una variable que ya no está ahí. Pasó al escribir el agrupador.
  const o = objeto();
  for (const [frag, campo] of [
    ['Avisos con la Suite cerrada', 'pushEscuchando'],
    ['dos suscripciones', 'pushEnCurso'],
    ['una vez cada 30 s', 'waVigia'],
  ]) {
    const i = o.indexOf(frag);
    assert.ok(i >= 0, `Se perdió lo que explica «${campo}»: ya no está dentro de panelAcrm`);
    const j = o.indexOf(campo + ':');
    assert.ok(j > i, `Lo que explica «${campo}» quedó debajo de su campo, no encima`);
  }
});
