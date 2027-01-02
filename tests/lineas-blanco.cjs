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

// EL TOPE ERA UN PORCENTAJE, Y LA CAMPAÑA LO ROMPIÓ SIN ENSUCIAR NADA
//
// Hasta la tanda 56 esto medía «menos del 10% del archivo». Esa cifra suponía un archivo de tamaño
// más o menos estable, y dejó de serlo: sacar la pantalla del tablero se llevó 1.756 líneas, casi
// todas de cuerpo de función. Una función de 675 líneas aporta 675 de código y una sola en blanco,
// así que al sacarla el porcentaje SUBE aunque el archivo quede más limpio. Y quedó más limpio: de
// 1.818 líneas en blanco a 1.711, mientras el porcentaje pasaba del 9,8% al 10,2%.
//
// Así que el tope es ahora absoluto, que es lo que de verdad se quería vigilar: que no se acumulen.
// Un hueco nuevo lo rompe, saque quien saque lo que saque. Al vaciar más el index esta cifra baja;
// bájala entonces, nunca la subas: subirla es justo lo que esta guarda existe para impedir.
const TOPE_BLANCAS = 1173;

test('las líneas en blanco no se acumulan', () => {
  const blancas = lineas.filter((l) => l.trim() === '').length;
  assert.ok(blancas <= TOPE_BLANCAS,
    `El index tiene ${blancas} líneas en blanco y el tope es ${TOPE_BLANCAS}: alguien dejó huecos.`);
  assert.ok(blancas >= TOPE_BLANCAS - 60,
    `Ahora son ${blancas}, bastantes menos que el tope de ${TOPE_BLANCAS}: baja TOPE_BLANCAS a `
    + `${blancas} en esta misma tanda, o el margen se convierte en sitio para ensuciar.`);
});
