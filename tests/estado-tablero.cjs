// El tablero de Pendientes vive en un objeto, no en dos variables sueltas.
//
// Por qué existe: «tasks» y «completedTasks» las escriben los dos lados, igual que pasaba con las
// ocho de la sincronización antes de «sincro». Mientras fueran «let» sueltos, las 54 declaraciones
// de Pendientes que solo dependen de ellas —1.447 líneas— no podían salir del index.html: una copia
// inyectada se quedaría congelada en el array que había al arrancar, y el tablero enseñaría tareas
// viejas sin que nada avisara. Ver MODULARIDAD.md y tests/estado-sincronizacion.cjs.
//
// Después entró «version», que era «pendingStateVersion». Va aquí y no en «sincro» porque dice por
// qué versión va ESTE tablero, no qué ha visto del de fuera: diez funciones la tocan y seis son del
// tablero —touchTaskStateVersion, loadTaskState, applyTaskSyncPayload—. La distinción no es
// cosmética: si viviera en «sincro», un módulo de sincronización se llevaría la versión del
// contenido, y el día que el tablero salga por su cuenta tendría que pedírsela prestada.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
// La tanda 60 se llevó taskSyncPayload —y con él la carga que viaja serializada— al módulo de
// sincronización. Esta guarda vigila que las claves no se renombren, no en qué archivo están.
const sincronizacion = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'lista-pendientes', 'sincronizacion.js'), 'utf8');
// Y la tanda 64 se llevó el guardado —saveTaskState, touchTaskStateVersion y las marcas de
// edición— al módulo del estado. Mismo criterio: se vigila que las claves y las condiciones
// sigan ahí, no en qué archivo viven.
const estado = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'lista-pendientes', 'estado.js'), 'utf8');

function objeto() {
  const m = html.match(/const tablero = \{[^]*?\n {6}\};/);
  assert.ok(m, 'Ya no existe el objeto «tablero»: el estado del tablero volvió a estar suelto');
  return m[0];
}

test('el objeto existe y lleva las dos listas y la versión', () => {
  const o = objeto();
  for (const campo of ['tareas', 'completadas']) {
    assert.ok(new RegExp(`^\\s*${campo}: \\[\\],`, 'm').test(o), `Falta ${campo} en tablero`);
  }
  assert.ok(/^ {8}version: 0,.*\/\/ antes pendingStateVersion/m.test(o),
    'Falta version en tablero, o perdió el «// antes» que dice de dónde viene');
});

test('la versión del estado no se fue a «sincro»', () => {
  // Es la decisión de dónde vive cada cosa, y se deshace sin querer con solo moverla de objeto: la
  // versión es del contenido y «sincro» es del transporte. Si acaba allí, el módulo de
  // sincronización se lleva la versión del tablero y nadie se entera hasta que el tablero salga.
  const s = html.match(/const sincro = \{[^]*?\n {6}\};/);
  assert.ok(s, 'No encuentro sincro');
  assert.ok(!/^ {8}version:/m.test(s[0]), 'La versión del tablero acabó dentro de sincro');
});

test('tocar el tablero sube su versión', () => {
  // La razón de ser de «version»: decidir qué copia es más nueva cuando dos navegadores escriben. Si
  // touchTaskStateVersion deja de subirla, el tablero de esta pestaña parece viejo para siempre y lo
  // que escriba se lo come la copia de enfrente, sin un solo error por ninguna parte.
  const m = estado.match(/^ {2}function touchTaskStateVersion\([^]*?^ {2}\}/m);
  assert.ok(m, 'No encuentro touchTaskStateVersion');
  assert.match(m[0], /tablero\.version = Date\.now\(\)/,
    'touchTaskStateVersion ya no sube la versión del tablero');
  // Y que no la suba cuando está aplicando algo que viene de fuera, que sería contarse a sí mismo.
  assert.match(m[0], /sincro\.aplicando/,
    'touchTaskStateVersion ya no mira si está aplicando: subiría la versión al recibir');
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

test('ni tasks ni completedTasks ni la versión volvieron a declararse sueltas', () => {
  const sueltas = ['tasks', 'completedTasks', 'pendingStateVersion']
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
  assert.ok(/"lr-suite-standalone-tasks-v4"/.test(html + estado),
    'Se perdió la clave de almacenamiento: el renombrado tocó los textos, que no debía');
});

test('las cargas que viajan serializadas conservan su clave', () => {
  // currentPendingBackup y pendingTasksDigest arman objetos que se guardan y se comparan fuera.
  // Si la clave pasara a llamarse «tareas», las copias viejas dejarían de leerse.
  assert.ok(/tasks: tablero\.tareas,/.test(html + sincronizacion),
    'La carga de respaldo perdió la clave «tasks»: las copias viejas no se leerían');
  assert.ok(/completedTasks: tablero\.completadas,/.test(html + sincronizacion),
    'La carga de respaldo perdió la clave «completedTasks»');
});
