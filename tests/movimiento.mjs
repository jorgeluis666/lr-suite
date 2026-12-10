// El movimiento del aviso con «Deshacer» y del cuadro de preguntar.
//
// Son las dos piezas que aparecen encima de todo lo demás, y entran con una animación corta para
// que se vea de dónde salen. Lo que esta prueba sostiene no es que la animación sea bonita, que
// eso no lo sabe un archivo, sino las dos formas de romperla sin darse cuenta:
//
//   · Que alguien añada movimiento y se olvide de apagarlo cuando el sistema pide menos. Es un
//     ajuste de accesibilidad, y la Suite ya lo respeta en el robot y el reloj de las subtareas.
//   · Que la animación del aviso pierda el translateX(-50%) con el que está centrado. Es fácil:
//     se escribe `translateY(10px)` por costumbre y el aviso entra desde el borde izquierdo de la
//     pantalla en vez de desde abajo, porque el transform de la animación pisa al del centrado.
process.env.TZ = 'America/Lima';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// Todo lo que el archivo declara para un selector, junto. Son varias reglas: una pieza suele
// tener su aspecto en un sitio y su movimiento en otro, y la pregunta «¿tiene animación?» se hace
// sobre el conjunto, no sobre la primera que aparezca.
function regla(selector) {
  const trozos = [];
  for (let i = html.indexOf(`\n      ${selector} {`); i !== -1; i = html.indexOf(`\n      ${selector} {`, i + 1)) {
    trozos.push(html.slice(i, html.indexOf('}', i)));
  }
  assert.notEqual(trozos.length, 0, `no se encontró ninguna regla para ${selector}`);
  return trozos.join('\n');
}

// Los bloques de «menos movimiento», todos.
const bloquesReducidos = [...html.matchAll(/@media \(prefers-reduced-motion: reduce\) \{/g)].map((m) => {
  let i = html.indexOf('{', m.index);
  let nivel = 0;
  let j = i;
  for (; j < html.length; j++) {
    if (html[j] === '{') nivel++;
    else if (html[j] === '}' && --nivel === 0) break;
  }
  return html.slice(i, j + 1);
});

assert.ok(bloquesReducidos.length >= 3, 'se perdió algún bloque de prefers-reduced-motion');

// Cada pieza que se mueve tiene que estar apagada en alguno de esos bloques.
for (const selector of ['.undo-toast', '.pregunta[open]', '.pregunta[open]::backdrop', '.saliendo']) {
  assert.match(regla(selector), /animation:/, `${selector} se quedó sin su animación`);
  const apagada = bloquesReducidos.some((bloque) => bloque.includes(selector) && /animation:\s*none/.test(bloque));
  assert.ok(apagada, `${selector} se mueve aunque el sistema pida menos movimiento`);
}

// El aviso está centrado con translateX(-50%): la animación no puede perderlo por el camino.
{
  const i = html.indexOf('@keyframes aviso-entra');
  assert.notEqual(i, -1, 'no se encontró la animación del aviso');
  const cuadros = html.slice(i, html.indexOf('\n      }', i));
  const transforms = [...cuadros.matchAll(/transform:\s*([^;]+);/g)].map((m) => m[1]);
  assert.equal(transforms.length, 2, 'la animación del aviso debería tener un transform en cada extremo');
  for (const transform of transforms) {
    assert.match(
      transform,
      /-50%/,
      `«${transform}» pisa el centrado del aviso: entraría desde el borde izquierdo de la pantalla`
    );
  }
}

// Y la duración se queda corta: esto es un acuse de recibo, no una presentación.
for (const selector of [".undo-toast", ".pregunta[open]", ".pregunta[open]::backdrop", ".saliendo"]) {
  const ms = Number((regla(selector).match(/animation:[^;]*?(\d+)ms/) || [])[1]);
  // La de salida además se espera antes de repintar, así que aquí un número grande no es solo
  // feo: son milisegundos entre pulsar y ver el resultado.
  assert.ok(ms > 0 && ms <= 250, `${selector} tarda ${ms}ms: se nota la espera`);
}

console.log('OK: 17 comprobaciones del movimiento, la salida y el respeto a «menos movimiento».');
