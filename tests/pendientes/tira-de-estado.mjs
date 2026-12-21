// La tira de estado de la BBDD en el tablero de Pendientes.
//
// Debajo del filtro hay una línea naranja con el detalle del estado. Estaba puesta para que los
// problemas se vieran sin abrir nada, pero se mostraba en todo lo que no fuera «ok», y guardar
// —que pasa en cada tachado y en cada borrado— cuenta como «busy». Resultado: la línea aparecía y
// desaparecía sola, y como ocupa sitio, la lista entera daba un salto en cada clic.
//
// Lo que esta prueba sostiene:
//   · Guardar NO es un problema: la línea no se asoma, aunque el estado sea «Sincronizando BBDD».
//   · Los problemas de verdad —sin espacio, tabla sin instalar, modo local— sí.
//   · Y la regla es una sola. Son dos sitios los que la aplican, el dibujo inicial y la
//     actualización de cada cambio; si cada uno decide por su cuenta, vuelve el salto a medias.
process.env.TZ = 'America/Lima';
import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {ponerTablero} from './tablero-de-prueba.mjs';

// Se leen también las piezas de Pendientes que ya salieron a su propia carpeta, para que la
// extracción por nombre las encuentre allí. Ver MODULARIDAD.md.
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  + readdirSync(new URL('../../src/modules/lista-pendientes/', import.meta.url))
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(new URL(`../../src/modules/lista-pendientes/${f}`, import.meta.url), 'utf8'))
    .join('\n');

function extraer(nombre) {
  const inicio = html.indexOf(`function ${nombre}(`);
  assert.notEqual(inicio, -1, `no se encontró la función ${nombre}`);
  let i = html.indexOf('{', html.indexOf('(', inicio));
  let nivel = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') nivel++;
    else if (html[i] === '}' && --nivel === 0) break;
  }
  return html.slice(inicio, i + 1);
}

// Las diecinueve variables de la sincronización viven ahora en el objeto «sincro». Los casos de
// abajo siguen pidiéndolas por su nombre de antes porque así se lee mejor qué situación describe
// cada uno; la traducción se hace aquí y en un solo sitio. Ver MODULARIDAD.md.
const EN_SINCRO = {
  sharedPendingStatus: 'estado',
  sharedPendingError: 'error',
  sharedPendingAvailable: 'disponible',
  sharedPendingClient: 'cliente',
  sharedPendingSaveInFlight: 'guardando',
  sharedPendingSavePending: 'guardadoPendiente',
  sharedPendingHealth: 'salud',
};

function estado(mundo) {
  const sincro = {estado: 'ok', error: '', disponible: true, canal: null, listo: false,
    suscrito: false, reconexionTimer: null, validacionTimer: null, cliente: {}, aplicando: false,
    guardando: false, guardadoPendiente: false, reintentoTimer: null, ultimaComprobacion: 0,
    copiaIntentada: false, bajando: false, bajarOtraVez: false, ultimoEstado: 0,
    salud: {readOk: true, writeOk: true, storageOk: true, lastWriteAt: 1, lastReadAt: 1}};
  const resto = {};
  for (const [clave, valor] of Object.entries(mundo || {})) {
    if (EN_SINCRO[clave]) sincro[EN_SINCRO[clave]] = valor;
    else resto[clave] = valor;
  }
  const contexto = {
    console,
    sincro,
    tasks: [],
    pendingHealthTime: () => 'hace un rato',
    pendingTasksDigest: () => 'abc',
    ...resto
  };
  vm.createContext(contexto);

  ponerTablero(contexto);
  vm.runInContext(`${extraer('pendingSyncStatusInfo')}\n${extraer('esProblemaDeSincronizacion')}`, contexto);
  const info = contexto.pendingSyncStatusInfo();
  return {...info, seAsoma: contexto.esProblemaDeSincronizacion(info.tone)};
}

// Guardar: se ve en el icono de arriba, pero no empuja el tablero.
{
  const e = estado({sharedPendingSaveInFlight: true});
  assert.equal(e.tone, 'busy');
  assert.equal(e.label, 'Sincronizando BBDD');
  assert.equal(e.seAsoma, false, 'la línea vuelve a aparecer al guardar y el tablero da un salto en cada clic');
}

// Un guardado en cola es lo mismo: sigue siendo trabajo normal.
{
  assert.equal(estado({sharedPendingSavePending: true}).seAsoma, false);
}

// Todo bien: tampoco se asoma, que es como estaba antes.
{
  const e = estado({});
  assert.equal(e.tone, 'ok');
  assert.equal(e.seAsoma, false);
}

// Sin espacio en la BBDD: esto hay que verlo sin abrir nada.
{
  const e = estado({sharedPendingStatus: 'storage'});
  assert.equal(e.tone, 'danger');
  assert.equal(e.seAsoma, true, 'se dejó de avisar de que la BBDD no acepta escrituras');
}

// La tabla sin instalar, y el modo local, también. Van con sharedPendingAvailable en false porque
// así es como llegan de verdad: si la conexión estuviera sana, la rama de «BBDD verificada» gana
// antes y estos dos estados no se alcanzan nunca.
{
  assert.equal(estado({sharedPendingStatus: 'missing', sharedPendingAvailable: false}).seAsoma, true);
  assert.equal(estado({sharedPendingAvailable: false, sharedPendingError: 'sin sesión'}).seAsoma, true);
}

// Y el aviso del guardado tiene que seguir llegando por otro lado: el estado lo dice igual, solo
// que quien lo pinta es el icono de la barra, que no mueve la página.
{
  assert.match(estado({sharedPendingSaveInFlight: true}).detail, /Guardando la copia visible/);
}

// Una sola regla para los dos sitios que la aplican: la definición y sus dos usos.
{
  const usos = html.split('esProblemaDeSincronizacion(').length - 1;
  assert.ok(
    usos >= 3,
    `esProblemaDeSincronizacion aparece ${usos} veces: el dibujo inicial o la actualización dejaron de usarla y vuelven a decidir por su cuenta`
  );
}

console.log('OK: 11 comprobaciones de cuándo se asoma la tira de estado y cuándo no.');
