// La tarea diaria se desmarca sola al día siguiente.
//
// Una diaria es la que se hace todos los días («Enviar PPT por LinkedIn»), así que su check vale
// solo para el día en que se puso: a la mañana siguiente tiene que volver a salir pendiente sin
// que nadie le dé a «Reabrir». Antes se quedaba tachada hasta que alguien se acordaba, y el
// tablero del día decía que ya estaba hecha.
//
// Lo que se prueba aquí es lo que no se ve marcando la casilla una vez:
//   · El check de AYER se borra; el de HOY no se toca.
//   · Lo que se borra no se pierde: queda anotado en `dailyLog` con el día y la persona, para que
//     el control del mes —el del tablero y el del correo de la 1 y las 5— siga contando esa tarea
//     en el día en que se hizo. Sin esto, la diaria no sumaba nada al mes.
//   · Los hitos de la diaria amanecen sin marcar: el 5/5 de ayer vuelve a 0/5 aunque la tarea
//     entera nunca se diera por hecha, y lo marcado hoy no se toca.
//   · Solo le pasa a las diarias: una tarea interna normal terminada ayer sigue terminada, y su
//     lista de hitos tampoco se toca.
//   · Si la diaria está compartida con otro tablero, la otra fila se desmarca igual.
//   · Al fusionar con el estado del otro navegador, los días cerrados se suman, no se pisan.
//   · La marca de diaria NO se cae sola al fusionar: una pestaña con el estado viejo que estampa
//     la tarea por otra cosa (el salto de día le pone `carriedFrom`, o se reordena la lista) ya no
//     se lleva la marca por delante. Solo la quita quien pulsa el botón.
process.env.TZ = 'America/Lima';
import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {ponerTablero} from './tablero-de-prueba.mjs';
import '../../src/modules/lista-pendientes/control.js';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  // El núcleo salió del index.html a src/core/; extraer() y constante() lo buscan ahí también,
  // así que la siguiente pieza que salga no obliga a volver a tocar este archivo. Ver MODULARIDAD.md.
  + readdirSync(new URL('../../src/core/', import.meta.url))
    .map((f) => readFileSync(new URL(`../../src/core/${f}`, import.meta.url), 'utf8')).join('\n')
    // Y las piezas de Pendientes que ya salieron a su propia carpeta, por lo mismo.
    + readdirSync(new URL('../../src/modules/lista-pendientes/', import.meta.url))
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(new URL(`../../src/modules/lista-pendientes/${f}`, import.meta.url), 'utf8'))
      .join('\n');

function extraer(nombre) {
  let inicio = html.indexOf(`function ${nombre}(`);
  assert.notEqual(inicio, -1, `no se encontró la función ${nombre}`);
  if (html.slice(inicio - 6, inicio) === 'async ') inicio -= 6;
  let i = html.indexOf('(', inicio);
  let parens = 0;
  for (; i < html.length; i++) {
    if (html[i] === '(') parens++;
    else if (html[i] === ')' && --parens === 0) break;
  }
  i = html.indexOf('{', i);
  let nivel = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') nivel++;
    else if (html[i] === '}' && --nivel === 0) break;
  }
  return html.slice(inicio, i + 1);
}

function constante(nombre) {
  const inicio = html.indexOf(`const ${nombre} =`);
  assert.notEqual(inicio, -1, `no se encontró la constante ${nombre}`);
  const fin = html.indexOf(';', html.indexOf('=', inicio));
  return html.slice(inicio, fin + 1);
}

function indice(nombre) {
  const encontrado = html.match(new RegExp(`const ${nombre} = (\\d+);`));
  assert.ok(encontrado, `no se encontró el índice ${nombre}`);
  return Number(encontrado[1]);
}

const SUBTAREAS = indice('TASK_SUBTASKS_INDEX');

const FUNCIONES = [
  'normalizeText',
  'taskDateInputValue',
  'taskTimeInputValue',
  'taskId',
  'taskEditStamp',
  'nextTaskStamp',
  'pendingSubtaskStamp',
  'nextSubtaskStamp',
  'generatedTaskId',
  'legacySubtaskId',
  'safeSubtaskLinkUrl',
  'subtaskLinkLabelFromUrl',
  'normalizeSubtaskLink',
  'normalizeSubtaskLinks',
  'normalizeSubtaskChecklistItem',
  'normalizeSubtaskChecklist',
  'subtaskChecklist',
  'isDailySubtask',
  'subtaskDailyStamp',
  'mergeSubtaskDailyMark',
  'isClaudeSubtask',
  'subtaskClaudeStamp',
  'mergeSubtaskClaudeMark',
  'normalizeSubtaskProgress',
  'normalizeSubtaskProgressBack',
  'completeSubtaskProgress',
  'reopenSubtaskProgress',
  'subtaskProgressStamp',
  'mergeSubtaskProgressMark',
  'normalizeSubtaskDailyLog',
  'mergeSubtaskDailyLogs',
  'subtaskDailyLog',
  'normalizePendingSubtask',
  'pendingSubtaskBlocks',
  'flattenPendingSubtaskBlocks',
  'pendingSubtasks',
  'localDayKey',
  'suiteUserByAnyName',
  'suitePersonKey',
  'subtaskSyncId',
  'findSyncedSubtaskPartner',
  'propagateSubtaskSync',
  'subtasksDoneByUserMap',
  'resetDailySubtaskChecklist',
  'resetDailySubtasks',
  'mergePendingSubtaskLists'
];

// El reloj de la prueba: hoy es el martes 10 de noviembre de 2026 en Lima.
const HOY = '2026-11-10';
const AYER = '2026-11-09';
const ANTEAYER = '2026-11-08';

function tablero(tareas) {
  const contexto = {
    window: {LRControl: globalThis.LRControl},
    // La lista de «Usuarios y Claves», vacía a propósito: así suiteUserByAnyName() no encuentra a
    // nadie y suitePersonKey() cae en la regla de control.js, que es la que estas pruebas
    // comprueban. Con la lista llena se comprobaría el atajo, no la regla.
    suiteUsers: [],
    Number,
    String,
    Boolean,
    Object,
    JSON,
    Math,
    Date,
    URL,
    console,
    TASK_SUBTASKS_INDEX: SUBTAREAS,
    TASK_UPDATED_AT_INDEX: indice('TASK_UPDATED_AT_INDEX'),
    SUBTASK_FOLLOWUP_TITLE_LIMIT: indice('SUBTASK_FOLLOWUP_TITLE_LIMIT'),
    SUBTASK_PROGRESS_STEP: indice('SUBTASK_PROGRESS_STEP'),
    SUBTASK_SYNC_TITLE_LIMIT: indice('SUBTASK_SYNC_TITLE_LIMIT'),
    SUBTASK_LINKS_LIMIT: indice('SUBTASK_LINKS_LIMIT'),
    SUBTASK_LINK_LABEL_LIMIT: indice('SUBTASK_LINK_LABEL_LIMIT'),
    SUBTASK_LINK_SCHEMES: ['http:', 'https:', 'mailto:'],
    tasks: tareas,
    lastTaskStamp: 0,
    guardados: [],
    // Ningún cronómetro ajeno: lo que bloquea una tarea se prueba en su propia suite.
    isTaskLockedByOtherUser: () => false,
    currentSuiteUserName: () => 'Jorge Luis',
    // Nada borrado: lo que revive una subtarea eliminada se prueba en su propia suite.
    taskTombstones: () => ({}),
    saveTaskState: (motivo) => contexto.guardados.push(motivo?.reason || '')
  };
  vm.createContext(contexto);

  ponerTablero(contexto);
  vm.runInContext(
    [
      constante('SUBTASK_CHECKLIST_LIMIT'),
      constante('SUBTASK_CHECKLIST_TITLE_LIMIT'),
      constante('SUBTASK_DAILY_LOG_DAYS'),
      constante('SUBTASK_SYNC_FIELDS'),
      ...FUNCIONES.map(extraer)
    ].join('\n'),
    contexto
  );
  return contexto;
}

// Un pendiente del tablero: [título, responsable, prioridad, estado, …, subtareas].
function pendiente(titulo, subtareas) {
  const task = ['LUNES 9', 'Jorge Luis', 'Alta', 'Pendiente', '', '', '', '', '', []];
  task[SUBTAREAS] = subtareas;
  task[0] = titulo;
  return task;
}

// ── El check de ayer se borra, el de hoy se queda ──────────────────────────
{
  const tareas = [
    pendiente('MARTES 10', [
      {
        id: 'ppt',
        title: 'Enviar PPT por LinkedIn',
        daily: true,
        status: 'Completado',
        completedAt: `${AYER}T14:00:00-05:00`,
        completedBy: 'Jorge Luis'
      },
      {
        id: 'reportes',
        title: 'Revisar los reportes de Resultados',
        daily: true,
        status: 'Completado',
        completedAt: `${HOY}T09:30:00-05:00`,
        completedBy: 'Diego'
      },
      {
        id: 'normal',
        title: 'Cerrar la propuesta de Royal Baby',
        status: 'Completado',
        completedAt: `${AYER}T16:00:00-05:00`,
        completedBy: 'Diego'
      }
    ])
  ];
  const contexto = tablero(tareas);
  contexto.Date = class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [`${HOY}T11:00:00-05:00`]));
    }
    static now() {
      return new Date(`${HOY}T11:00:00-05:00`).getTime();
    }
  };
  vm.runInContext('resetDailySubtasks();', contexto);

  const subtareas = vm.runInContext('pendingSubtasks(tasks[0])', contexto);
  const porId = Object.fromEntries(subtareas.map((s) => [s.id, s]));

  assert.equal(porId.ppt.status, 'Pendiente', 'la diaria marcada ayer tiene que volver a salir pendiente');
  assert.equal(porId.ppt.completedAt, '', 'y sin fecha de cierre, como si nadie la hubiera marcado hoy');
  assert.equal(porId.ppt.completedBy, '');
  assert.deepEqual(porId.ppt.dailyLog, {[AYER]: 'jorge'}, 'el cierre de ayer queda anotado, no se tira');

  assert.equal(porId.reportes.status, 'Completado', 'el check de HOY no se toca');
  assert.equal(porId.reportes.completedAt, `${HOY}T09:30:00-05:00`);

  assert.equal(porId.normal.status, 'Completado', 'una tarea interna normal terminada ayer sigue terminada');

  assert.deepEqual(contexto.guardados, ['diaria-reabierta'], 'el cambio se guarda una sola vez');

  // Sin nada que desmarcar, no se vuelve a guardar: un guardado por render sería ruido en la BBDD.
  contexto.guardados.length = 0;
  vm.runInContext('resetDailySubtasks();', contexto);
  assert.deepEqual(contexto.guardados, [], 'una segunda pasada del mismo día no guarda nada');
}

// ── Los hitos de la diaria amanecen sin marcar ─────────────────────────────
// La lista de una diaria es el paso a paso de ESE día («Abrir alertas de gasto», «Revisar los
// presupuestos ingresados»), así que el 5/5 de ayer tiene que volver a 0/5, y no solo cuando
// alguien llegó a dar la tarea entera por hecha: una diaria a medias también amanece limpia.
{
  const tareas = [
    pendiente('MARTES 10', [
      {
        id: 'proceso',
        title: 'APLICAR EL PROCESO DIARIO: VER CHECKLIST',
        daily: true,
        status: 'Pendiente',
        checklist: [
          {id: 'h1', title: 'Abrir alertas de gasto', done: true, doneAt: `${AYER}T09:10:00-05:00`, doneBy: 'Diego'},
          {id: 'h2', title: 'Revisar los presupuestos ingresados', done: true, doneAt: `${AYER}T09:20:00-05:00`, doneBy: 'Diego'},
          {id: 'h3', title: 'Optimizar en base a resultados', done: true, doneAt: `${HOY}T08:00:00-05:00`, doneBy: 'Diego'},
          {id: 'h4', title: 'Reajustar el presupuesto', done: false, doneAt: '', doneBy: ''}
        ]
      },
      {
        id: 'cerrada',
        title: 'Enviar PPT por LinkedIn',
        daily: true,
        status: 'Completado',
        completedAt: `${AYER}T14:00:00-05:00`,
        completedBy: 'Jorge Luis',
        // Hito de antes de que el hito guardara su fecha: se va con el check de la tarea, que sí
        // dice de qué día era todo lo de dentro.
        checklist: [{id: 'viejo', title: 'Copiar el mensaje', done: true, doneAt: '', doneBy: 'Jorge Luis'}]
      },
      {
        id: 'normal',
        title: 'Cerrar la propuesta de Royal Baby',
        status: 'Pendiente',
        // No es diaria: su lista es el avance de una tarea que dura días, y no se toca.
        checklist: [{id: 'n1', title: 'Armar la propuesta', done: true, doneAt: `${AYER}T11:00:00-05:00`, doneBy: 'Diego'}]
      }
    ])
  ];
  const contexto = tablero(tareas);
  contexto.Date = class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [`${HOY}T11:00:00-05:00`]));
    }
    static now() {
      return new Date(`${HOY}T11:00:00-05:00`).getTime();
    }
  };
  vm.runInContext('resetDailySubtasks();', contexto);

  const subtareas = vm.runInContext('pendingSubtasks(tasks[0])', contexto);
  const porId = Object.fromEntries(subtareas.map((s) => [s.id, s]));
  const hitos = (subtask) => Object.fromEntries(subtask.checklist.map((item) => [item.id, item]));

  const proceso = hitos(porId.proceso);
  assert.equal(proceso.h1.done, false, 'el hito marcado ayer amanece sin marcar');
  assert.equal(proceso.h1.doneAt, '', 'y sin fecha ni persona, como si nadie lo hubiera tocado');
  assert.equal(proceso.h1.doneBy, '');
  assert.equal(proceso.h2.done, false);
  assert.equal(proceso.h3.done, true, 'lo marcado HOY no se toca');
  assert.equal(proceso.h4.done, false);

  assert.equal(hitos(porId.cerrada).viejo.done, false, 'el hito sin fecha se va con el check de ayer');

  assert.equal(hitos(porId.normal).n1.done, true, 'la lista de una tarea que no es diaria no se toca');

  assert.deepEqual(contexto.guardados, ['diaria-reabierta'], 'el cambio se guarda una sola vez');

  contexto.guardados.length = 0;
  vm.runInContext('resetDailySubtasks();', contexto);
  assert.deepEqual(contexto.guardados, [], 'una segunda pasada del mismo día no guarda nada');
}

// ── Un hito sin fecha de una diaria abierta se queda ───────────────────────
// Sin fecha propia y sin check de la tarea que diga el día, no hay forma de saber si se marcó
// hoy: se deja antes que borrar sin querer algo que se acaba de hacer.
{
  const tareas = [
    pendiente('MARTES 10', [
      {
        id: 'proceso',
        title: 'APLICAR EL PROCESO DIARIO: VER CHECKLIST',
        daily: true,
        status: 'Pendiente',
        checklist: [{id: 'sinfecha', title: 'Abrir alertas de gasto', done: true, doneAt: '', doneBy: 'Diego'}]
      }
    ])
  ];
  const contexto = tablero(tareas);
  contexto.Date = class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [`${HOY}T11:00:00-05:00`]));
    }
    static now() {
      return new Date(`${HOY}T11:00:00-05:00`).getTime();
    }
  };
  vm.runInContext('resetDailySubtasks();', contexto);

  const hito = vm.runInContext('pendingSubtasks(tasks[0])[0].checklist[0]', contexto);
  assert.equal(hito.done, true, 'sin fecha y sin check de la tarea, el hito se queda como está');
  assert.deepEqual(contexto.guardados, [], 'y no se guarda nada');
}

// ── Los hitos de una diaria compartida se desmarcan en las dos filas ───────
{
  const lista = () => [
    {id: 'h1', title: 'Abrir alertas de gasto', done: true, doneAt: `${AYER}T09:10:00-05:00`, doneBy: 'Diego'}
  ];
  const tareas = [
    pendiente('Proyecto de TLM', [
      {
        id: 'origen',
        title: 'APLICAR EL PROCESO DIARIO',
        daily: true,
        syncId: 'par-2',
        status: 'Pendiente',
        checklist: lista()
      }
    ]),
    pendiente('MARTES 10', [
      {
        id: 'copia',
        title: 'APLICAR EL PROCESO DIARIO',
        syncId: 'par-2',
        syncFromTaskId: 'proyecto-tlm',
        syncFromTitle: 'Proyecto de TLM',
        status: 'Pendiente',
        checklist: lista()
      }
    ])
  ];
  const contexto = tablero(tareas);
  contexto.Date = class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [`${HOY}T11:00:00-05:00`]));
    }
    static now() {
      return new Date(`${HOY}T11:00:00-05:00`).getTime();
    }
  };
  vm.runInContext('resetDailySubtasks();', contexto);

  const copia = vm.runInContext('pendingSubtasks(tasks[1])[0]', contexto);
  assert.equal(copia.checklist[0].done, false, 'la otra fila de la diaria compartida amanece igual de limpia');
}

// ── El control del mes sigue contando lo que la diaria cerró ───────────────
{
  const subtarea = {
    id: 'ppt',
    title: 'Enviar PPT por LinkedIn',
    daily: true,
    owner: 'Jorge Luis',
    dailyLog: {[AYER]: 'jorge', [ANTEAYER]: 'jorge'},
    status: 'Completado',
    completedAt: `${HOY}T09:00:00-05:00`,
    completedBy: 'Jorge Luis'
  };
  const tareas = [pendiente('MARTES 10', [subtarea])];
  const contexto = tablero(tareas);

  const control = globalThis.LRControl.contar(
    {cerrados: [], tareas, subtareas: (t) => vm.runInContext('pendingSubtasks', contexto)(t)},
    'Jorge Luis',
    HOY,
    '2026-11'
  );
  assert.equal(control.tareasDia, 1, 'hoy cuenta una sola vez: el check de hoy, no los del historial');
  assert.equal(control.tareasMes, 3, 'en el mes cuentan los tres días que la diaria se cerró');

  // Lo que el pendiente se lleva al historial cuando se cierra: los tres días, no solo hoy.
  // JSON de por medio: lo que sale del vm vive en otro realm y no es deepStrictEqual a un objeto de aquí.
  const llevado = JSON.parse(vm.runInContext('JSON.stringify(subtasksDoneByUserMap(tasks[0]))', contexto));
  assert.deepEqual(llevado, {[ANTEAYER]: {jorge: 1}, [AYER]: {jorge: 1}, [HOY]: {jorge: 1}});
}

// ── Una diaria compartida con otro tablero se desmarca en las dos filas ────
{
  const tareas = [
    pendiente('Proyecto de TLM', [
      {
        id: 'origen',
        title: 'Enviar PPT por LinkedIn',
        daily: true,
        syncId: 'par-1',
        status: 'Completado',
        completedAt: `${AYER}T14:00:00-05:00`,
        completedBy: 'Jorge Luis'
      }
    ]),
    pendiente('MARTES 10', [
      {
        id: 'copia',
        title: 'Enviar PPT por LinkedIn',
        syncId: 'par-1',
        syncFromTaskId: 'proyecto-tlm',
        syncFromTitle: 'Proyecto de TLM',
        status: 'Completado',
        completedAt: `${AYER}T14:00:00-05:00`,
        completedBy: 'Jorge Luis'
      }
    ])
  ];
  const contexto = tablero(tareas);
  contexto.Date = class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [`${HOY}T11:00:00-05:00`]));
    }
    static now() {
      return new Date(`${HOY}T11:00:00-05:00`).getTime();
    }
  };
  vm.runInContext('resetDailySubtasks();', contexto);

  const copia = vm.runInContext('pendingSubtasks(tasks[1])[0]', contexto);
  assert.equal(copia.status, 'Pendiente', 'la otra fila de la tarea compartida se desmarca igual');
  assert.equal(copia.completedAt, '');
}

// ── Al fusionar, los días cerrados se suman y no se pisan ──────────────────
{
  const contexto = tablero([]);
  const unidos = vm.runInContext(
    `mergeSubtaskDailyLogs({'${ANTEAYER}': 'jorge'}, {'${AYER}': 'diego'})`,
    contexto
  );
  assert.deepEqual(unidos, {[AYER]: 'diego', [ANTEAYER]: 'jorge'});

  // El estado compartido se baja entero en cada sincronización: el historial no puede crecer sin fin.
  const tope = vm.runInContext('SUBTASK_DAILY_LOG_DAYS', contexto);
  const largo = {};
  for (let i = 0; i < tope + 40; i += 1) {
    largo[`2026-${String(1 + (i % 9)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`] = 'jorge';
  }
  const recortado = vm.runInContext('normalizeSubtaskDailyLog', contexto)(largo);
  assert.ok(Object.keys(recortado).length <= tope, 'el historial de la diaria se recorta a los últimos días');

  // Basura de un estado viejo: ni días inventados ni personas vacías.
  const limpio = vm.runInContext('normalizeSubtaskDailyLog', contexto)({
    'ayer': 'jorge',
    [AYER]: '',
    [HOY]: 'diego'
  });
  assert.deepEqual(limpio, {[HOY]: 'diego'});
}

// ── La marca de diaria no se cae sola al fusionar ──────────────────────────
// Lo que pasaba: la fusión se queda con la versión de la tarea editada más tarde. Una pestaña con
// el estado viejo —otra pestaña abierta desde ayer, el navegador del otro usuario que aún no había
// sincronizado, o uno con el index.html viejo en caché— no sabe que la tarea es diaria, así que al
// pasar el día le pone `carriedFrom` y la vuelve a estampar. Esa versión ganaba por ser más nueva
// y se llevaba la marca por delante, sin que nadie hubiera tocado el botón.
{
  const contexto = tablero([]);
  const fusionar = (...listas) => vm.runInContext('mergePendingSubtaskLists', contexto)(...listas);

  // Jorge pulsa el botón: la marca lleva su propia fecha.
  const marcada = {
    id: 'ppt',
    title: 'Enviar PPT por LinkedIn',
    daily: true,
    dailyAt: `${AYER}T09:00:00.000Z`,
    updatedAt: `${AYER}T09:00:00.000Z`
  };
  // La pestaña vieja: no sabe de la marca y estampa la tarea después, por el salto de día.
  const arrastrada = {
    id: 'ppt',
    title: 'Enviar PPT por LinkedIn',
    carriedFrom: 'LUNES 9',
    updatedAt: `${HOY}T06:00:00.000Z`
  };

  const [unida] = fusionar([marcada], [arrastrada]);
  assert.equal(unida.daily, true, 'la marca aguanta aunque la otra versión sea más nueva');
  assert.equal(unida.carriedFrom, 'LUNES 9', 'el resto de la versión nueva sí entra');

  // Da igual en qué orden lleguen las dos fuentes.
  const [alReves] = fusionar([arrastrada], [marcada]);
  assert.equal(alReves.daily, true, 'y da igual cuál de las dos se fusione primero');

  // Quitar la marca sí se respeta: el botón deja su fecha, y la más nueva manda.
  const quitada = {
    id: 'ppt',
    title: 'Enviar PPT por LinkedIn',
    daily: false,
    dailyAt: `${HOY}T08:00:00.000Z`,
    updatedAt: `${HOY}T08:00:00.000Z`
  };
  const [sinMarca] = fusionar([marcada], [quitada]);
  assert.equal(sinMarca.daily, false, 'quitar la marca con el botón sí la quita');
  const [sinMarcaAlReves] = fusionar([quitada], [marcada]);
  assert.equal(sinMarcaAlReves.daily, false, 'y tampoco vuelve porque llegue antes el estado viejo');

  // Datos de antes de la fecha propia: sin ninguna fecha que comparar, la marca se pega.
  const vieja = {id: 'ppt', title: 'Enviar PPT por LinkedIn', daily: true, updatedAt: `${AYER}T09:00:00.000Z`};
  const [pegada] = fusionar([vieja], [arrastrada]);
  assert.equal(pegada.daily, true, 'una diaria de antes del cambio tampoco se pierde');

  // ── Y al revés: el día del que se arrastra tampoco se cae ────────────────
  // `carriedFrom` se escribe una sola vez, en el salto de día, así que la versión que no vio
  // ese instante llega siempre con el hueco vacío. Si gana por ser más nueva, borra la marca.
  const conDia = {
    id: 'supabase',
    title: 'Crear un supabase con Performance',
    carriedFrom: 'LUNES 16',
    updatedAt: `${HOY}T06:00:00.000Z`
  };
  const sinDia = {
    id: 'supabase',
    title: 'Crear un supabase con Performance',
    updatedAt: `${HOY}T07:00:00.000Z`
  };
  assert.equal(fusionar([conDia], [sinDia])[0].carriedFrom, 'LUNES 16', 'el hueco no borra el día del que viene');
  assert.equal(fusionar([sinDia], [conDia])[0].carriedFrom, 'LUNES 16', 'da igual en qué orden lleguen');
}

console.log('ok · tarea-diaria: el check de la diaria se borra solo al día siguiente y el cierre sigue contando');
