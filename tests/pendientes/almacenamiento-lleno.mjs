// Lote 6 de la auditoría: con el almacenamiento del navegador lleno, la sincronización de
// Pendientes se congelaba sin avisar.
//
// El mecanismo era este: mergePendingPresence escribía con localStorage.setItem a pelo, y se la
// llama desde applySharedPendingRow entre `sincro.aplicando = true` y `= false`. Si la
// escritura lanzaba QuotaExceededError, la bandera se quedaba en true y a partir de ahí nada
// subía a Supabase, mientras la etiqueta seguía diciendo «BBDD verificada».
//
// Esta prueba saca las funciones reales del index.html y las corre con un localStorage que tiene
// cuota. No necesita navegador ni red.
import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {ponerTablero} from './tablero-de-prueba.mjs';

// Se leen también las piezas que ya salieron del index: las de Pendientes en su carpeta y las del
// núcleo en src/core —ahí está el almacén desde la tanda 65, con isStorageQuotaError y
// writeStoredValue, que es justo lo que esta prueba ejercita—. Ver MODULARIDAD.md.
const leerCarpeta = (ruta) => readdirSync(new URL(ruta, import.meta.url))
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(new URL(ruta + f, import.meta.url), 'utf8'))
  .join('\n');

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  + leerCarpeta('../../src/modules/lista-pendientes/')
  + leerCarpeta('../../src/core/');

// Saca `function nombre(...) { ... }` contando llaves, que es lo único fiable en un archivo de
// 26.000 líneas sin módulos.
function extraer(nombre) {
  const inicio = html.indexOf(`function ${nombre}(`);
  assert.notEqual(inicio, -1, `no se encontró la función ${nombre} en index.html`);
  let i = html.indexOf('{', inicio);
  let nivel = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') nivel++;
    else if (html[i] === '}' && --nivel === 0) break;
  }
  return html.slice(inicio, i + 1);
}

// localStorage con cuota, como el de un navegador lleno.
function almacenamiento(limite) {
  const datos = new Map();
  const peso = () => [...datos].reduce((total, [k, v]) => total + k.length + v.length, 0);
  return {
    datos,
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    removeItem: (k) => datos.delete(k),
    setItem(k, v) {
      const previo = datos.get(k) || '';
      if (peso() - previo.length - k.length + k.length + String(v).length > limite) {
        const error = new Error('QuotaExceededError');
        error.name = 'QuotaExceededError';
        throw error;
      }
      datos.set(k, String(v));
    }
  };
}

function entorno(limite) {
  const localStorage = almacenamiento(limite);
  const contexto = {
    localStorage,
    // Con canal, como cualquier navegador actual: freeLocalStorageSpace borra además la copia del
    // aviso entre pestañas (lote 6, segunda mitad).
    window: {localStorage, BroadcastChannel: class {}},
    TASK_SYNC_EVENT_KEY: 'lr-aviso-pestanas',
    console: {warn() {}, error() {}},
    JSON,
    Date,
    Object,
    Array,
    Number,
    String,
    PRESENCE_STORAGE_KEY: 'lr-presencia',
    TASK_BACKUP_STORAGE_KEY: 'lr-respaldos',
    MAX_LOCAL_PENDING_BACKUPS: Number(/const MAX_LOCAL_PENDING_BACKUPS = (\d+);/.exec(html)?.[1]),
    // El mismo valor que declara el index.html, leído de ahí para que la prueba no se quede con
    // un número inventado si alguien lo cambia.
    PRESENCE_MAX_AGE_MS: Number(/const PRESENCE_MAX_AGE_MS = (\d+);/.exec(html)?.[1])
  };
  assert.ok(contexto.PRESENCE_MAX_AGE_MS > 0, 'no se encontró PRESENCE_MAX_AGE_MS en index.html');
  // Si el index deja de pasarle al almacén alguna de las dos, esta prueba estaría midiendo un
  // cableado que ya no existe y seguiría en verde. Por eso se comprueba contra el archivo.
  const configurarAlmacen = /window\.LRAlmacen\?\.configurar\?\.\(\{([\s\S]*?)\n {6}\}\);/.exec(html);
  assert.ok(configurarAlmacen, 'el index.html ya no configura window.LRAlmacen');
  assert.match(configurarAlmacen[1], /compactLocalPendingBackups\(1\)/,
    'el index ya no compacta las copias al liberar sitio: este entorno miente');
  assert.match(configurarAlmacen[1], /retirarCopiaDeSincronizacion\(\)/,
    'el index ya no retira la copia de sincronización al liberar sitio: este entorno miente');
  assert.match(configurarAlmacen[1], /clavesQueNoLiberan: \[TASK_BACKUP_STORAGE_KEY\]/,
    'el index ya no protege la copia de seguridad de la liberación: este entorno miente');
  vm.createContext(contexto);

  ponerTablero(contexto);
  const fuente = [
    'isStorageQuotaError',
    'readStoredJson',
    'compactLocalPendingBackup',
    'compactLocalPendingBackups',
    'freeLocalStorageSpace',
    'retirarCopiaDeSincronizacion',
    'writeStoredValue',
    'writeStoredJson',
    'prunePresenceMap',
    'mergePendingPresence'
  ].map(extraer).join('\n');
  // Desde la tanda 65 el almacén vive en src/core y no sabe qué se puede tirar para hacer sitio:
  // se lo dice el index al configurarlo. Aquí se le da lo mismo, porque lo que esta prueba mide es
  // la Suite montada, no el módulo suelto. El assert de abajo vigila que siga siendo lo mismo.
  const cableado = [
    "var liberarEspacio = () => { compactLocalPendingBackups(1); retirarCopiaDeSincronizacion(); };",
    "var clavesQueNoLiberan = [TASK_BACKUP_STORAGE_KEY];"
  ].join('\n');
  vm.runInContext([cableado, fuente].join('\n'), contexto);
  return contexto;
}

// ── La poda ────────────────────────────────────────────────────────────────
const solo = entorno(1_000_000);
const ahora = Date.now();
const podado = solo.prunePresenceMap({
  viva: {id: 'viva', updatedAt: ahora - 5000},
  vieja: {id: 'vieja', updatedAt: ahora - 3_600_000},
  sinFecha: {id: 'sinFecha'}
});
assert.deepEqual(Object.keys(podado), ['viva'], 'solo sobrevive la presencia reciente');

// Sin poda, cada carga de página dejaba una entrada para siempre. Con ella, el mapa deja de
// crecer aunque pasen cien sesiones.
const muchas = {};
for (let i = 0; i < 100; i++) muchas['s' + i] = {id: 's' + i, updatedAt: ahora - 7_200_000};
muchas.actual = {id: 'actual', updatedAt: ahora};
solo.localStorage.setItem('lr-presencia', JSON.stringify({}));
solo.mergePendingPresence(muchas);
assert.deepEqual(
  Object.keys(JSON.parse(solo.localStorage.getItem('lr-presencia'))),
  ['actual'],
  'el mapa guardado no arrastra las cien sesiones viejas'
);

// Liberar espacio también se lleva la copia completa del aviso entre pestañas, que con
// BroadcastChannel es el mismo mensaje por segunda vez (lote 6, segunda mitad).
const conAviso = entorno(100000);
conAviso.localStorage.setItem('lr-aviso-pestanas', JSON.stringify({tasks: ['x'.repeat(500)]}));
conAviso.freeLocalStorageSpace();
assert.equal(conAviso.localStorage.getItem('lr-aviso-pestanas'), null, 'la copia del aviso entre pestañas se libera');

// ── Con el almacenamiento lleno ────────────────────────────────────────────
const lleno = entorno(200);
lleno.localStorage.datos.set('relleno', 'x'.repeat(190));

// Antes del lote 6 esto lanzaba QuotaExceededError y dejaba trabada la sincronización.
let fallo = null;
try {
  lleno.mergePendingPresence({uno: {id: 'uno', updatedAt: Date.now()}});
} catch (error) {
  fallo = error;
}
assert.equal(fallo, null, 'con el navegador lleno, guardar la presencia no puede lanzar');

// Y la bandera que congelaba todo: se comprueba sobre el código real, porque reconstruir
// applySharedPendingRow entero aquí pediría medio index.html.
const aplicar = extraer('applySharedPendingRow');
assert.match(aplicar, /finally\s*\{\s*\n?\s*sincro\.aplicando = false;/,
  'applySharedPendingRow tiene que devolver la bandera a false en un finally');
assert.doesNotMatch(aplicar.replace(/finally\s*\{[\s\S]*?\}/g, ''), /sincro\.aplicando = false;/,
  'no puede quedar ninguna asignación suelta fuera del finally');
const vivo = extraer('applySharedLivePayload');
assert.match(vivo, /finally\s*\{\s*\n?\s*sincro\.aplicando = false;/,
  'applySharedLivePayload igual');

// Las tres escrituras que el lote 6 vino a proteger.
assert.doesNotMatch(html, /localStorage\.setItem\(PRESENCE_STORAGE_KEY/,
  'la presencia se guarda con writeStoredJson');
assert.doesNotMatch(html, /localStorage\.setItem\(COMPLETED_STORAGE_KEY/,
  'el historial se guarda con writeStoredJson');

console.log('PASS almacenamiento lleno: la presencia se poda, guardarla no lanza con la cuota llena, la bandera de sincronización vuelve a false en un finally, y liberar espacio se lleva la copia del aviso entre pestañas.');
