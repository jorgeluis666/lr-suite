// Los dos objetos de estado que la trigésima tanda armó para que la lista de pendientes pudiera
// salir: «dialogoListas» (la ventana de crear lista y el menú de cada pendiente) y «cierreTarea»
// (qué tarea se acaba de cerrar y qué avisar). Siete «let» sueltos que se congelarían al sacar el
// módulo, porque el index los recupera por desestructuración y eso es una foto del valor de entonces.
//
// Esta guarda vigila que sigan siendo objetos, que no se reasignen, que nadie resucite los nombres
// viejos y que cada campo conserve su «// antes X», que es lo que deja seguir el rastro.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const OBJETOS = {
  dialogoListas: {
    campos: ['abierto', 'borradorNombre', 'borradorIds', 'menuAbiertoId', 'borrarArmadoId'],
    antes: {
      abierto: 'pendingListDialogOpen',
      borradorNombre: 'pendingListDraftName',
      borradorIds: 'pendingListDraftIds',
      menuAbiertoId: 'openPendingListMenuId',
      borrarArmadoId: 'pendingListDeleteArmedId',
    },
  },
  cierreTarea: {
    campos: ['ultimaTarea', 'aviso'],
    antes: {ultimaTarea: 'lastClosedTaskKey', aviso: 'pendingTaskFeedback'},
  },
};

// Lo que se queda fuera a propósito, y por qué. Si alguien las mete dentro, que falle y lo piense.
const FUERA = {
  pendingListCatalog: 'es el dato guardado, no la pantalla: lo tocan otras cuatro funciones',
  closingTaskIds: 'es «const» y se muta, nunca se reasigna: no congela a nadie',
  restoringTaskKeys: 'es «const» y se muta, nunca se reasigna: no congela a nadie',
  tasksRerenderPending: 'acaba en «Pending» por casualidad: es del repintado, no de los pendientes',
  ultimaFirmaPresencia: 'es privada de writePendingPresence, que se va entera al módulo',
};

const objeto = (nombre) => {
  const m = html.match(new RegExp(`const ${nombre} = \\{[^]*?\\n {6}\\};`));
  assert.ok(m, `Ya no existe el objeto «${nombre}»: ese estado volvió a estar suelto`);
  return m[0];
};

for (const [nombre, {campos, antes}] of Object.entries(OBJETOS)) {
  test(`«${nombre}» tiene sus ${campos.length} campos, en su orden`, () => {
    const s = objeto(nombre);
    const hay = [...s.matchAll(/^ {8}(\w+):/gm)].map((m) => m[1]);
    assert.deepStrictEqual(hay, campos,
      `Los campos de «${nombre}» no son los que eran. Si añades uno, ponlo aquí y dale su «// antes».`);
  });

  test(`«${nombre}» es «const» y nadie lo reasigna`, () => {
    // Un objeto de estado que se reasigna deja al otro lado mirando el de antes, y no falla nada.
    // Mutar sus campos, siempre; reasignarlo, nunca.
    assert.match(html, new RegExp(`^ {6}const ${nombre} = \\{`, 'm'),
      `«${nombre}» tiene que ser «const»`);
    const reasigna = new RegExp(`^(?! *(?:const|let|var) )[^\\r\\n]*[^.\\w]${nombre} = `, 'm');
    assert.ok(!reasigna.test(html),
      `Alguien reasigna «${nombre}» entero. Muta sus campos en vez de cambiar el objeto.`);
  });

  test(`los nombres viejos de «${nombre}» no vuelven`, () => {
    // Ni declarados ni usados ni nombrados en un comentario que no sea su «// antes».
    for (const viejo of Object.values(antes)) {
      assert.ok(!new RegExp(`^ {6}(?:const|let|var) ${viejo}\\b`, 'm').test(html),
        `«${viejo}» volvió a declararse suelto`);
      const sinComentarios = html.replace(/\/\/[^\r\n]*/g, '');
      const usos = [...sinComentarios.matchAll(new RegExp(`\\b${viejo}\\b`, 'g'))].length;
      assert.strictEqual(usos, 0,
        `«${viejo}» sigue nombrado en ${usos} sitios de código. En un comentario que explique de `
        + 'dónde viene está bien; en código, no.');
    }
  });

  test(`cada campo de «${nombre}» dice de dónde viene`, () => {
    // El «// antes X» es lo que deja buscar el nombre viejo en el historial dentro de un año.
    const s = objeto(nombre);
    const faltan = campos.filter((c) => !new RegExp(`^ {8}${c}:[^\\r\\n]*// antes ${antes[c]}\\b`, 'm').test(s));
    assert.deepStrictEqual(faltan, [],
      `Estos campos de «${nombre}» perdieron su «// antes»: ${faltan}`);
  });
}

test('lo que se dejó fuera sigue fuera, y suelto', () => {
  for (const [nombre, porque] of Object.entries(FUERA)) {
    assert.match(html, new RegExp(`^ {6}(?:const|let) ${nombre}\\b`, 'm'),
      `«${nombre}» ya no se declara suelto. Se dejó fuera porque ${porque}.`);
    for (const obj of Object.keys(OBJETOS)) {
      assert.ok(!new RegExp(`^ {8}${nombre}:`, 'm').test(objeto(obj)),
        `«${nombre}» acabó dentro de «${obj}». Se dejó fuera porque ${porque}.`);
    }
  }
});

test('los dos objetos van donde se usan, no en un cajón común', () => {
  // Cada uno al lado de las funciones que lo tocan: dialogoListas con openPendingListDialog y
  // cierreTarea con pendingTaskNoticeHtml. Juntarlos arriba del todo sería volver al cajón.
  const linea = (re) => html.slice(0, html.search(re)).split('\n').length;
  const dialogo = linea(/^ {6}const dialogoListas = \{/m);
  const abre = linea(/^ {6}function openPendingListDialog\(/m);
  assert.ok(abre - dialogo > 0 && abre - dialogo < 30,
    `«dialogoListas» quedó a ${abre - dialogo} líneas de openPendingListDialog`);
  const cierre = linea(/^ {6}const cierreTarea = \{/m);
  const aviso = linea(/^ {6}function pendingTaskNoticeHtml\(/m);
  assert.ok(aviso - cierre > 0 && aviso - cierre < 30,
    `«cierreTarea» quedó a ${aviso - cierre} líneas de pendingTaskNoticeHtml`);
});

test('el menú se cierra al pulsar fuera', () => {
  // La razón de ser de «menuAbiertoId»: handleTaskModuleClick lo vacía en cada clic para que el menú
  // de una lista no se quede abierto encima del tablero. Si deja de hacerlo, no falla nada: el menú
  // se queda pegado y tapa lo de debajo.
  const m = html.match(/^ {6}function handleTaskModuleClick\([^]*?^ {6}\}/m);
  assert.ok(m, 'No encuentro handleTaskModuleClick');
  assert.match(m[0], /dialogoListas\.menuAbiertoId = ""/,
    'handleTaskModuleClick ya no cierra el menú de listas al pulsar');
});

test('cerrar la ventana borra el borrador entero', () => {
  // Si closePendingListDialog deja el borrador a medias, la próxima vez que se abra aparecerá con lo
  // que se escribió la vez anterior, que es peor que vacío porque parece elegido.
  const m = html.match(/^ {6}function closePendingListDialog\([^]*?^ {6}\}/m);
  assert.ok(m, 'No encuentro closePendingListDialog');
  for (const campo of ['abierto', 'borradorNombre', 'borradorIds']) {
    assert.match(m[0], new RegExp(`dialogoListas\\.${campo} = `),
      `closePendingListDialog ya no limpia «${campo}»`);
  }
});
