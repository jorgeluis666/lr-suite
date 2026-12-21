// Que el index no vuelva a llenarse de huecos.
//
// Treinta y una tandas sacando módulos dejaron 667 líneas en blanco de más: cada extracción se lleva
// un bloque de código y deja su hueco, y nadie los cuenta. Llegaron a ser el 11% del archivo, con
// una racha de 35 líneas seguidas. No es una cuestión de gusto: son 667 líneas que hay que recorrer
// buscando una función, y que ensucian cada diff que pasa cerca.
//
// La regla es una sola línea en blanco, porque es la que el archivo ya usaba en 2.030 sitios.
//
// OJO si esta guarda falla por una plantilla: dentro de una cadena `...` una línea en blanco es
// CONTENIDO, y quitarla cambia el HTML que se pinta. Hoy no hay ninguna racha dentro de una
// plantilla —se comprobó con el AST al limpiar—, así que la guarda puede mirar el archivo entero sin
// distinguir. Si mañana hace falta una de verdad dentro de una plantilla, hay que añadir aquí la
// excepción a mano y explicar cuál es; no basta con subir el número.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const lineas = html.split('\n').map((l) => l.replace(/\r$/, ''));

function rachas() {
  const fuera = [];
  let i = 0;
  while (i < lineas.length) {
    if (lineas[i].trim() === '') {
      let j = i;
      while (j < lineas.length && lineas[j].trim() === '') j++;
      if (j - i >= 2) fuera.push({linea: i + 1, n: j - i});
      i = j;
    } else i++;
  }
  return fuera;
}

test('ninguna racha de dos o más líneas en blanco seguidas', () => {
  const r = rachas();
  const donde = r.slice(0, 10).map((x) => `línea ${x.linea}: ${x.n} seguidas`).join('; ');
  assert.strictEqual(r.length, 0,
    `Hay ${r.length} rachas de líneas en blanco seguidas: ${donde}. Déjalas en una sola.`);
});

test('las líneas en blanco no pasan de la décima parte del archivo', () => {
  // La cifra no vigila el estilo, vigila que no se acumule: si un día vuelve a subir al 11% es que
  // los huecos de las extracciones han dejado de limpiarse, aunque ninguno llegue a dos seguidos.
  const blancas = lineas.filter((l) => l.trim() === '').length;
  const parte = blancas / lineas.length;
  assert.ok(parte < 0.10,
    `Las líneas en blanco son el ${(parte * 100).toFixed(1)}% del index (${blancas} de ${lineas.length}).`);
});
