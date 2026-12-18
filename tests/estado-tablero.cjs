// El tablero de Pendientes vive en un objeto, no en dos variables sueltas.
//
// Por qué existe: «tasks» y «completedTasks» las escriben los dos lados, igual que pasaba con las
// ocho de la sincronización antes de «sincro». Mientras fueran «let» sueltos, las 54 declaraciones
// de Pendientes que solo dependen de ellas —1.447 líneas— no podían salir del index.html: una copia
// inyectada se quedaría congelada en el array que había al arrancar, y el tablero enseñaría tareas
// viejas sin que nada avisara. Ver MODULARIDAD.md y tests/estado-sincronizacion.cjs.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function objeto() {
  const m = html.match(/const tablero = \{[^]*?\n {6}\};/);
  assert.ok(m, 'Ya no existe el objeto «tablero»: el estado del tablero volvió a estar suelto');
  return m[0];
}

test('el objeto existe y lleva las dos listas', () => {
  const o = objeto();
  for (const campo of ['tareas', 'completadas']) {
    assert.ok(new RegExp(`^\\s*${campo}: \\[\\],`, 'm').test(o), `Falta ${campo} en tablero`);
  }
});

test('es const, para que nadie lo reemplace entero', () => {
  // Si fuera «let» y alguien le asignara un objeto nuevo, quien tuviera la referencia vieja se
  // quedaría mirando un tablero que ya no usa nadie. Es el mismo fallo, más difícil de ver.
  assert.ok(/^ {6}const tablero = \{/m.test(html), 'tablero dejó de ser const');
  // Solo las asignaciones al de nivel superior, con su sangría de seis. Dentro del ACRM hay un
  // «const tablero» local que no tiene nada que ver con este, y no es un fallo.
  const reasigna = html.split('\n')
    .filter((l) => /^ {6}tablero\s*=[^=]/.test(l) || /^ {6}(?:let|var) tablero\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna tablero entero: las referencias de fuera se quedarían con el objeto viejo');
});

test('nadie tapa «tablero» en un sitio que lo use', () => {
  // Dentro del ACRM hay un «const tablero» local, suyo y sin relación con este. Hoy no convive con
  // ningún tablero.tareas, pero si alguien mete código de Pendientes ahí dentro leería el objeto
  // equivocado y no fallaría nada: devolvería datos de otra cosa.
  const lineas = html.split('\n');
  const locales = [];
  lineas.forEach((l, i) => { if (/^\s{8,}(?:const|let|var) tablero\b/.test(l)) locales.push(i); });
  for (const i of locales) {
    // El ámbito de una local así llega, como mucho, hasta la siguiente declaración de nivel superior.
    let fin = i;
    while (fin < lineas.length - 1 && !/^ {6}\S/.test(lineas[fin + 1])) fin += 1;
    const dentro = lineas.slice(i, fin + 1).filter((l) => /tablero\.(tareas|completadas)\b/.test(l));
    assert.deepStrictEqual(dentro, [],
      `Hay un «tablero» local en la línea ${i + 1} y debajo se usa tablero.tareas: se lee el objeto equivocado`);
  }
});

test('ni tasks ni completedTasks volvieron a declararse sueltas', () => {
  const sueltas = ['tasks', 'completedTasks']
    .filter((v) => new RegExp(`^ {6}(?:let|const|var) ${v}\\b`, 'm').test(html));
  assert.deepStrictEqual(sueltas, [], `Volvieron a estar sueltas: ${sueltas}`);
});

test('el tablero arranca vacío, sin semillas', () => {
  // Aquí vivieron doce tareas de ejemplo y una migración que las reimponía. Que siga vacío.
  const o = objeto();
  assert.ok(/tareas: \[\],/.test(o) && /completadas: \[\],/.test(o),
    'El tablero ya no arranca vacío: alguien volvió a poner semillas');
});

test('«tasks» como texto sigue siendo el identificador del módulo', () => {
  // Esto es lo que un renombrado a ciegas habría roto: state.active === "tasks" NO es la variable,
  // es el nombre del módulo. Si esto desaparece, alguien pasó la expresión regular por los textos.
  assert.ok(/state\.active === "tasks"/.test(html),
    'Se perdió state.active === "tasks": el renombrado tocó los textos, que no debía');
  assert.ok(/"lr-suite-standalone-tasks-v4"/.test(html),
    'Se perdió la clave de almacenamiento: el renombrado tocó los textos, que no debía');
});

test('las cargas que viajan serializadas conservan su clave', () => {
  // currentPendingBackup y pendingTasksDigest arman objetos que se guardan y se comparan fuera.
  // Si la clave pasara a llamarse «tareas», las copias viejas dejarían de leerse.
  assert.ok(/tasks: tablero\.tareas,/.test(html),
    'La carga de respaldo perdió la clave «tasks»: las copias viejas no se leerían');
  assert.ok(/completedTasks: tablero\.completadas,/.test(html),
    'La carga de respaldo perdió la clave «completedTasks»');
});
