// El estado de la sincronización vive en un objeto, no en variables sueltas.
//
// Por qué existe: lo escriben los dos lados. signOutSuite pone «disponible» en false y deja el canal
// en null; el código de sincronización de Pendientes lo escribe también. Mientras fueron «let»
// sueltos, nada que los tocara podía salir del index.html, porque una copia inyectada se quedaría
// congelada en el valor que tenía al arrancar. Como objeto viajan por referencia.
//
// Si alguien vuelve a declarar una suelta, el día que se mueva el código que la usa el fallo no se
// vería: cada lado leería su propia copia y el tablero diría que está sincronizado cuando no lo
// está. Esto lo impide. Ver MODULARIDAD.md.
//
// Van en tres tandas. Las ocho primeras entraron por signOutSuite. Las once siguientes son el resto
// del mismo estado y entraron catorce tandas después, al ir a sacar la sincronización entera: el
// index las lee y las funciones que las escriben se van al módulo. Con eso la familia pasó de trece
// congelables a cero, y por eso esta guarda no distingue entre unas y otras.
//
// El vigésimo, «ultimoVistoRemoto», entró en la tanda siguiente y enseña el agujero que dejan las
// dos primeras: se agrupó por PREFIJO, y esta variable se llamaba «lastSeenRemoteStamp». No empieza
// por «shared», así que no la vio nadie, y era estado de la sincronización igual que las otras: la
// tocan cuatro funciones de la familia y ninguna de fuera. Lo destapó la extracción al negarse a
// llevarse tres de ellas. El prefijo del nombre no es el asunto de la variable.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sincronizacion = fs.readFileSync(
  path.join(__dirname, '..', 'src/modules/lista-pendientes/sincronizacion.js'), 'utf8');

// En su orden exacto. El orden importa poco para que funcione y mucho para leerlo: las ocho de la
// primera tanda van primero y las once de la segunda detrás, así que el objeto se lee como la
// historia de por qué está ahí.
const CAMPOS = ['disponible', 'canal', 'listo', 'suscrito', 'reconexionTimer', 'validacionTimer',
  'error', 'estado',
  'cliente', 'aplicando', 'guardando', 'guardadoPendiente', 'reintentoTimer', 'ultimaComprobacion',
  'salud', 'copiaIntentada', 'bajando', 'bajarOtraVez', 'ultimoEstado',
  'ultimoVistoRemoto'];
const VIEJAS = ['sharedPendingAvailable', 'sharedLiveChannel', 'sharedLiveReady',
  'sharedLiveSubscribed', 'sharedLiveReconnectTimer', 'sharedPendingValidationTimer',
  'sharedPendingError', 'sharedPendingStatus',
  'sharedPendingClient', 'sharedPendingApplying', 'sharedPendingSaveInFlight',
  'sharedPendingSavePending', 'sharedPendingRetryTimer', 'lastSharedPendingCheckAt',
  'sharedPendingHealth', 'sharedBackupRecoveryTried', 'sharedPendingPullInFlight',
  'sharedPendingPullAgain', 'lastSharedStateAt',
  'lastSeenRemoteStamp'];
// Y las que NO están dentro a propósito, que es media decisión de esta agrupación. Las cinco
// primeras son privadas de funciones que se van enteras al módulo: nadie de fuera las lee, así que
// allí dentro irán de «let» y bien están. Las dos últimas son el candado de reentrada de
// recoverSharedSession, que renueva el token de Supabase: es la sesión, no esta base.
//
// Un objeto de estado no es un cajón de todo lo que empieza por el mismo prefijo. Si alguien las
// mete aquí, que sea a sabiendas y cambiando esta lista, no de pasada.
const FUERA = ['sharedPendingInitializing', 'sharedPendingSaveTimer', 'sharedPendingRemoteDirty',
  'sharedLiveRetryDelay', 'sharedPendingResumeListenersReady',
  'sharedSessionRecovery', 'sharedSessionRecoveryFailures'];

function objeto() {
  const m = html.match(/const sincro = \{[^]*?\n {6}\};/);
  assert.ok(m, 'Ya no existe el objeto «sincro»: el estado volvió a estar suelto');
  return m[0];
}

test('el objeto existe y lleva los veinte campos, en su orden', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en sincro: ${faltan}`);
  const orden = [...o.matchAll(/^ {8}(\w+):/gm)].map((m) => m[1]);
  assert.deepStrictEqual(orden, CAMPOS, 'El orden de los campos cambió');
});

test('cada campo dice de qué variable viene', () => {
  // El «// antes sharedX» no es adorno: es lo único que une este campo con los años de código,
  // commits y comentarios que lo llamaban por el otro nombre. Sin él, quien busque el nombre viejo
  // en el repositorio no encuentra nada y no tiene forma de saber que es este campo.
  const o = objeto();
  const sin = CAMPOS.filter((c) => !new RegExp(`^ {8}${c}:.*// antes \\w+`, 'm').test(o));
  assert.deepStrictEqual(sin, [], `Campos sin «// antes X»: ${sin}`);
});

test('salud sigue siendo el objeto de seis banderas, no un bool', () => {
  // Entró como objeto anidado y así se queda: pendingSyncStatusInfo lee sus seis campos para
  // decidir qué pone la tira de estado. Aplanarlo a un booleano se llevaría por delante el detalle.
  const o = objeto();
  const m = o.match(/^ {8}salud: \{[^]*?^ {8}\},/m);
  assert.ok(m, 'salud dejó de ser un objeto');
  for (const c of ['checkedAt', 'lastReadAt', 'lastWriteAt', 'readOk', 'storageOk', 'writeOk']) {
    assert.ok(new RegExp(`^ {10}${c}:`, 'm').test(m[0]), `salud perdió ${c}`);
  }
});

test('las siete que se dejaron fuera siguen fuera', () => {
  const o = objeto();
  const dentro = FUERA.filter((v) => {
    const campo = v.replace(/^shared|^last/, '');
    return new RegExp(`// antes ${v}\\b`).test(o)
      || new RegExp(`^ {8}${campo[0].toLowerCase()}${campo.slice(1)}:`, 'm').test(o);
  });
  assert.deepStrictEqual(dentro, [], `Entraron al objeto sin cambiar la lista FUERA: ${dentro}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  // Si fuera «let» y alguien le asignara un objeto nuevo, quien tuviera la referencia vieja se
  // quedaría mirando un objeto que ya no usa nadie. Es el mismo fallo, más difícil de ver.
  assert.ok(/const sincro = \{/.test(html), 'sincro dejó de ser const');
  assert.ok(!/(^|[^.\w])sincro\s*=[^=]/m.test(html.replace('const sincro =', '')),
    'Alguien reasigna sincro entero: las referencias de fuera se quedarían con el objeto viejo');
});

test('ninguna de las veinte volvió a declararse suelta', () => {
  const sueltas = VIEJAS.filter((v) => new RegExp(`^ {6}(?:let|const|var) ${v}\\b`, 'm').test(html));
  assert.deepStrictEqual(sueltas, [], `Volvieron a estar sueltas: ${sueltas}`);
});

test('no queda código llamándolas por su nombre viejo', () => {
  // Los comentarios «// antes sharedX» del propio objeto sí pueden quedarse: dicen de dónde viene.
  // Van al final de la línea, así que no basta con descartar las líneas que empiezan por //. Y sin
  // ancla final: el archivo es CRLF, «.» no cruza el \r y «$» no llegaría a casar nunca.
  const sinComentarios = html.split('\n').map((l) => l.replace(/\/\/.*/, '')).join('\n');
  const vivas = VIEJAS.filter((v) => new RegExp(`(^|[^.\\w])${v}\\b`).test(sinComentarios));
  assert.deepStrictEqual(vivas, [], `Siguen usándose: ${vivas}`);
});

test('los dos lados escriben el mismo objeto', () => {
  // Esta es la razón de ser del cambio: si signOutSuite dejara de tocarlo, cerrar sesión no
  // apagaría la sincronización y la pestaña seguiría creyendo que tiene canal.
  const m = html.match(/^ {6}async function signOutSuite\(\)[^]*?^ {6}\}/m);
  assert.ok(m, 'No encuentro signOutSuite');
  assert.ok(/sincro\.disponible = false/.test(m[0]),
    'signOutSuite ya no apaga la sincronización al cerrar sesión');
  assert.ok(/sincro\.canal = null/.test(m[0]), 'signOutSuite ya no suelta el canal en vivo');
});

test('quien guarda apunta lo último visto, y quien sondea lo mira', () => {
  // La razón de ser de «ultimoVistoRemoto»: saber qué versión de la fila compartida ya está
  // fusionada en este navegador, para no volver a bajarla. Si quien guarda deja de apuntarla, cada
  // sondeo se cree que hay algo nuevo y baja la fila entera: egress que se paga, y nada falla.
  // Las dos se fueron al módulo en la tanda siguiente, así que se las busca allí y con dos espacios
  // de sangría. El campo que leen sigue siendo del index: llega por configurar().
  const fn = (n) => {
    const m = sincronizacion.match(new RegExp(`^ {2}(?:async )?function ${n}\\([^]*?^ {2}\\}`, 'm'));
    assert.ok(m, `No encuentro ${n} en el módulo de sincronización`);
    return m[0];
  };
  assert.match(fn('saveSharedPendingState'), /sincro\.ultimoVistoRemoto\s*=/,
    'saveSharedPendingState ya no apunta la versión que acaba de escribir');
  // Lo apuntan DOS funciones, no una: saveSharedPendingState tras escribir y pullSharedPendingState
  // tras bajar la fila. Si se le olvida a la segunda, el siguiente sondeo vuelve a bajarla entera.
  assert.match(fn('pullSharedPendingState'), /sincro\.ultimoVistoRemoto\s*=/,
    'pullSharedPendingState ya no apunta el sello de la fila que acaba de bajar');
  // Y lo miran dos: el sondeo corto y la comprobación remota de la carga.
  assert.match(fn('checkSharedPendingRemote'), /!==\s*sincro\.ultimoVistoRemoto/,
    'checkSharedPendingRemote ya no compara con lo último visto: bajaría la fila en cada sondeo');
  // Y antes de escribir, quien guarda vuelve a mirarlo: si la fila cambió mientras tanto, hay que
  // fusionar primero en vez de pisar lo que haya puesto la otra pestaña.
  assert.match(fn('saveSharedPendingState'), /remoteStamp\s*!==\s*sincro\.ultimoVistoRemoto/,
    'saveSharedPendingState ya no comprueba si la fila cambió mientras guardaba: pisaría lo de enfrente');
});
