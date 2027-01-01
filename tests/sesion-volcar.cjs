// La sesión de la suite sobrevive a recargar aunque el navegador pierda lo que se escribe al renovar.
//
// Por qué existe: en el navegador de Jorge Luis lo que Supabase guarda al renovar el token (localStorage
// y cookie) no se quedaba, la copia guardada se atrasaba días y al recargar se usaba un token de
// renovación ya gastado («refresh_token_already_used»): la suite volvía al login. La memoria sí tenía la
// sesión vigente. Ahora esa sesión se vuelve a escribir poco después de guardarla y al ocultar o cerrar la
// página, sin pisar una copia más reciente. Además la cookie de respaldo se buscaba con un nombre que no
// existe (`lrs_sb_` en vez de `lrs_sb-`).

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// El volcado de la sesión se fue a src/modules/acceso/sesion.js en la vigesimoséptima tanda. Se pega
// RE-SANGRADO de dos espacios a seis —los del index— porque entre() recorta por texto y el contexto
// de abajo declara las variables con esa sangría. Al final, para que los indexOf del index no se
// muevan.
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'acceso', 'sesion.js'), 'utf8')
  .replace(/^ {2}/gm, ' '.repeat(6));
const sincronizacion = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'lista-pendientes', 'sincronizacion.js'), 'utf8')
  .replace(/^ {2}/gm, ' '.repeat(6));
const html = indexHtml + modulo + sincronizacion;

function entre(desde, hasta, texto = html) {
  const a = texto.indexOf(desde);
  const b = texto.indexOf(hasta, a);
  assert.ok(a !== -1 && b !== -1, `No encuentro el bloque entre «${desde}» y «${hasta}»`);
  return texto.slice(a, b);
}

const KEY = 'sb-proyecto-auth-token';
const sesion = (expira, refresco) => JSON.stringify({ access_token: 'a', refresh_token: refresco, expires_at: expira, user: { email: 'x@y.z' } });

function entorno() {
  const cookies = new Map();
  const oyentes = {};
  const estado = { soltarEscrituras: false, ls: new Map() };
  const timers = [];
  const ctx = {
    console,
    encodeURIComponent, decodeURIComponent,
    localStorage: {
      getItem: (k) => (estado.ls.has(k) ? estado.ls.get(k) : null),
      setItem: (k, v) => { if (!estado.soltarEscrituras) estado.ls.set(k, String(v)); },
      removeItem: (k) => estado.ls.delete(k),
      key: (i) => [...estado.ls.keys()][i],
      get length() { return estado.ls.size; }
    },
    document: {
      visibilityState: 'visible',
      get cookie() { return [...cookies].map(([k, v]) => `${k}=${v}`).join('; '); },
      set cookie(texto) {
        if (estado.soltarEscrituras) return;
        const [par, ...attrs] = texto.split('; ');
        const i = par.indexOf('=');
        const borra = attrs.some((a) => a === 'max-age=0');
        if (borra) cookies.delete(par.slice(0, i)); else cookies.set(par.slice(0, i), par.slice(i + 1));
      },
      addEventListener: (ev, fn) => { (oyentes['doc:' + ev] ||= []).push(fn); }
    },
    freeLocalStorageSpace: () => {},
    window: {
      location: { protocol: 'https:' },
      addEventListener: (ev, fn) => { (oyentes[ev] ||= []).push(fn); },
      setTimeout: (fn) => { timers.push(fn); return timers.length; },
      clearTimeout: (id) => { if (id) timers[id - 1] = null; }
    }
  };
  vm.createContext(ctx);
  const codigo =
    // El trozo que se recorta toca panelSuite, que desde la vigesimosexta tanda es donde vive el
    // estado de la sesión. Antes eran «let» sueltos y aquí se declaraban uno a uno; ahora basta con
    // el objeto, y los campos que el trozo no use sobran sin molestar.
    'const suiteAuthMemory = new Map(); const panelSuite = {authStorageError: "", authVolcadoPendiente: 0, authVolcando: false};\n' +
    // Las cookies y suiteAuthStorage, del módulo; el volcado y sus oyentes, del index. Antes era un
    // solo recorte porque estaban contiguos en el mismo archivo.
    entre('const SUITE_AUTH_COOKIE_CHUNK', 'function normalizeSuiteUser', modulo) +
    // El corte de abajo era «function writeStoredJson», que la tanda 65 se llevó a src/core/almacen.js.
    // Ahora cierra en prunePresenceMap, la siguiente función que queda en el index.
    entre('function volcarSesionGuardada', 'function prunePresenceMap', indexHtml) +
    '\n;this.suiteAuthStorage = suiteAuthStorage; this.volcarSesionGuardada = volcarSesionGuardada; this.suiteAuthMemory = suiteAuthMemory;' +
    '\nthis.hasStoredSupabaseToken = function () { return /(?:^|;\\s*)lrs_sb[-_][^=]*_0=/.test(document.cookie); };';
  vm.runInContext(codigo, ctx);
  return { ctx, estado, oyentes, timers, cookies, ejecutarTimers: () => { const t = timers.splice(0); t.forEach((f) => f && f()); } };
}

test('si el navegador pierde la escritura, el volcado la deja guardada', () => {
  const e = entorno();
  e.ctx.suiteAuthStorage.setItem(KEY, sesion(100, 'viejo'));
  e.ejecutarTimers();
  e.estado.soltarEscrituras = true;               // Supabase renueva y el navegador no conserva nada
  e.ctx.suiteAuthStorage.setItem(KEY, sesion(200, 'nuevo'));
  assert.strictEqual(JSON.parse(e.estado.ls.get(KEY)).refresh_token, 'viejo', 'la prueba debe partir con la copia atrasada');
  e.estado.soltarEscrituras = false;              // un momento después el navegador vuelve a guardar
  e.ejecutarTimers();
  assert.strictEqual(JSON.parse(e.estado.ls.get(KEY)).refresh_token, 'nuevo', 'localStorage quedó con la sesión vigente');
  assert.strictEqual(JSON.parse(e.ctx.suiteAuthStorage.getItem(KEY)).refresh_token, 'nuevo');
});

test('al ocultar o cerrar la página se vuelve a escribir la sesión vigente', () => {
  for (const [evento, cambia] of [['pagehide', () => {}], ['doc:visibilitychange', (c) => { c.document.visibilityState = 'hidden'; }]]) {
    const e = entorno();
    e.estado.soltarEscrituras = true;
    e.ctx.suiteAuthStorage.setItem(KEY, sesion(300, 'vigente'));
    e.estado.soltarEscrituras = false;
    assert.strictEqual(e.estado.ls.has(KEY), false);
    cambia(e.ctx);
    assert.ok((e.oyentes[evento] || []).length > 0, `nadie escucha ${evento}`);
    e.oyentes[evento].forEach((fn) => fn());
    assert.strictEqual(JSON.parse(e.estado.ls.get(KEY)).refresh_token, 'vigente', `tras ${evento} la copia guardada es la vigente`);
  }
});

test('no pisa una copia más reciente que dejó otra pestaña', () => {
  const e = entorno();
  e.ctx.suiteAuthStorage.setItem(KEY, sesion(100, 'mia'));
  e.ejecutarTimers();
  e.estado.ls.set(KEY, sesion(900, 'de-otra-pestana'));
  e.ctx.volcarSesionGuardada();
  assert.strictEqual(JSON.parse(e.estado.ls.get(KEY)).refresh_token, 'de-otra-pestana');
});

test('no se repite sin fin cuando el navegador no guarda nada', () => {
  const e = entorno();
  e.estado.soltarEscrituras = true;
  e.ctx.suiteAuthStorage.setItem(KEY, sesion(100, 'x'));
  for (let i = 0; i < 5; i++) e.ejecutarTimers();
  assert.strictEqual(e.timers.filter(Boolean).length, 0, 'el volcado sigue agendándose a sí mismo');
});

test('la cookie de respaldo se reconoce con su nombre real', () => {
  const e = entorno();
  e.ctx.suiteAuthStorage.setItem(KEY, sesion(100, 'x'));
  e.estado.ls.clear();
  assert.ok([...e.cookies.keys()].some((n) => n.startsWith('lrs_sb-')), 'la cookie lleva guion tras sb');
  assert.ok(e.ctx.hasStoredSupabaseToken(), 'la comprobación no ve la cookie que existe');
  assert.ok(/lrs_sb\[-_\]/.test(html), 'el index.html volvió al patrón lrs_sb_ que no existe');
});
