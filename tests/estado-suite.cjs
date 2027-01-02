// Guarda del estado de la sesión de la Suite, agrupado en «panelSuite» en la vigesimosexta tanda.
//
// Once «let» sueltos repartidos por cinco mil líneas del index pasaron a ser campos de un objeto. No
// es cosmética: tres de ellos los tocan funciones que se quedan en el index —signOutSuite,
// recoverSharedSession y registrarCierreDeSesion—, así que mientras fueran «let» la familia entera no
// podía salir a un módulo. El index la recuperaría por desestructuración, que es una FOTO: el módulo
// reasignaría su copia y el index seguiría viendo el token de antes. No falla nada; enseña datos
// viejos, que es el fallo más caro de encontrar. Un objeto se muta, y mutar se ve desde los dos
// lados. Con esto la familia pasó de ocho congelables a cero.
//
// Lo que esta guarda vigila es que nadie lo deshaga sin querer: ni reasignando el objeto entero, ni
// volviendo a declarar uno de los once sueltos, ni tocando los homónimos que NO son la variable.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// El acceso entero se fue a src/modules/acceso/sesion.js en la vigesimoséptima tanda, y panelSuite
// con él. Las pruebas de abajo están escritas contra la sangría del index, así que el módulo se pega
// RE-SANGRADO de dos espacios a seis y ninguna cambia de idea. Del módulo se recorta el andamiaje
// —los muñones y configurar()—: un muñón de inyección no es estado.
//
// Lo que sigue en el index y estas pruebas miran ahí: signOutSuite y registrarCierreDeSesion, que
// son del marco, más los homónimos de CSS y las claves de la hoja. recoverSharedSession se fue a
// sincronizacion.js en la tanda 60, así que ese archivo entra también en el texto que se mira.
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'acceso', 'sesion.js'), 'utf8');
const iConf = modulo.indexOf('function configurar(deps) {');
assert.ok(iConf > 0, 'el módulo ya no tiene configurar(): revisa este recorte');
// Con «\r?\n»: git entrega CRLF en Windows y LF en Linux, y dar por hecho uno hace que la prueba
// pase en el CI y falle en casa, o al revés.
const mCuerpo = /\r?\n {2}\}\r?\n/.exec(modulo.slice(iConf));
assert.ok(mCuerpo, 'no encuentro el cierre de configurar(): revisa este recorte');
const sincronizacion = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'lista-pendientes', 'sincronizacion.js'), 'utf8')
  .replace(/^ {2}/gm, ' '.repeat(6));
// Y en la tanda 78 salio tambien su CSS, a src/modules/acceso/acceso.css. Los homonimos que la
// prueba de mas abajo cuenta -«.access-users» entre ellos- viven ahora ahi, asi que la hoja entra en
// el texto que se mira. Lo que se protege no cambia: que un renombrado por texto de la palabra
// «users» no se lleve por delante la clase CSS ni la clave de la hoja de almacenamiento.
const estilos = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'acceso', 'acceso.css'), 'utf8');
const html = indexHtml + modulo.slice(iConf + mCuerpo.index).replace(/^ {2}/gm, ' '.repeat(6))
  + sincronizacion + estilos;

const CAMPOS = ['users', 'accessSession', 'authStorageError', 'authVolcadoPendiente', 'authVolcando',
  'clockSkewSeconds', 'sessionSavedAtLogin', 'sessionAtFailure', 'lastRefreshError', 'cerrarSesion',
  'notificationsOutsideReady'];

// Los nombres que tenían antes, en el mismo orden. Ninguno puede volver a aparecer suelto.
const VIEJOS = ['suiteUsers', 'suiteAccessSession', 'suiteAuthStorageError', 'suiteAuthVolcadoPendiente',
  'suiteAuthVolcando', 'suiteClockSkewSeconds', 'suiteSessionSavedAtLogin', 'suiteSessionAtFailure',
  'suiteLastRefreshError', 'cerrarSesionDeLaSuite', 'suiteNotificationsOutsideReady'];

test('el objeto existe, con sus once campos y su sangría', () => {
  const m = /^ {6}const panelSuite = \{\r?\n([\s\S]*?)^ {6}\};/m.exec(html);
  assert.ok(m, 'no encuentro «const panelSuite = {» con seis espacios de sangría');
  const cuerpo = m[1];
  for (const c of CAMPOS) {
    assert.ok(new RegExp(`^ {8}${c}:`, 'm').test(cuerpo), `falta el campo ${c}, o no está a ocho espacios`);
  }
  const claves = [...cuerpo.matchAll(/^ {8}(\w+):/gm)].map((x) => x[1]);
  assert.deepStrictEqual(claves, CAMPOS, 'los campos no son exactamente estos, o cambiaron de orden');
});

test('es const, para que nadie lo reemplace entero', () => {
  assert.ok(/^ {6}const panelSuite = \{/m.test(html), 'panelSuite dejó de ser const');
  // Reasignarlo entero rompería el arreglo: el módulo tendría un objeto y el index otro. Mutar sus
  // campos está bien y es justo lo que se busca; cambiar la referencia, no.
  assert.ok(!/^\s*panelSuite = /m.test(html), 'alguien reasigna panelSuite entero');
});

test('ninguno de los once volvió a declararse suelto', () => {
  const sueltos = VIEJOS.filter((n) => new RegExp(`^ {6}(?:const|let|var) ${n}\\b`, 'm').test(html));
  assert.deepStrictEqual(sueltos, [], `volvieron al index como variables sueltas: ${sueltos}`);
  // Y tampoco mencionados a secas en el código: si alguien escribe «suiteAccessSession» otra vez,
  // es un ReferenceError en producción y aquí se ve antes.
  const vivos = VIEJOS.filter((n) => new RegExp(`(?<![.\\w"])${n}\\b(?!["\\w])`).test(html));
  assert.deepStrictEqual(vivos, [], `siguen nombrados en el index: ${vivos}`);
});

test('cada comentario sigue pegado a su campo', () => {
  // La herramienta se lleva el comentario de encima de cada declaración al campo nuevo. Si se
  // quedara atrás, quedarían párrafos explicando una variable que ya no está ahí. Cinco bloques:
  const PEGADOS = [
    ['refresh_token_already_used', 'authVolcadoPendiente'],
    ['Diferencia entre el reloj de este equipo', 'clockSkewSeconds'],
    ['si la sesion se pudo leer justo despues de entrar', 'sessionSavedAtLogin'],
    ['echar a la persona de la', 'cerrarSesion'],
    ['Zona de notificaciones de la barra superior', 'notificationsOutsideReady'],
  ];
  for (const [texto, campo] of PEGADOS) {
    const i = html.indexOf(texto);
    assert.ok(i > 0, `se perdió el comentario que dice «${texto}»`);
    const j = html.indexOf(`\n        ${campo}:`, i);
    assert.ok(j > i && j - i < 1200,
      `el comentario de «${texto}» ya no está pegado a ${campo}: quedó explicando otra cosa`);
  }
});

test('los homónimos que no son la variable siguen como estaban', () => {
  // «users» es la palabra más repetida del repositorio y casi ninguna es el campo. Un renombrado por
  // texto habría destrozado la clase CSS y la clave de almacenamiento; se cuentan para que se note.
  const veces = (s) => html.split(s).length - 1;
  for (const [aguja, minimo] of [['.access-users', 2], ['class="access-users"', 1],
                                 ['icons.users', 1], ['"lr-suite-users-v1"', 1]]) {
    assert.ok(veces(aguja) >= minimo, `desapareció «${aguja}»: lo tocó un renombrado que no debía`);
  }
  // Y las constantes de la familia que NO son estado se quedan donde estaban, sueltas.
  for (const n of ['DEFAULT_SUITE_USERS', 'SUITE_USERS_STORAGE_KEY', 'SUITE_MEMBER_ROLE']) {
    assert.ok(new RegExp(`^ {6}const ${n}\\b`, 'm').test(html), `${n} dejó de ser una constante del index`);
  }
});

test('el registro de cierre de sesión sigue en pie', () => {
  // cerrarSesion no es estado como los otros diez: es el punto donde la sincronización de Pendientes
  // avisa de que el token caducó y la Suite decide qué hacer. Son tres piezas y las tres tienen que
  // seguir casando, porque si el registro se rompe nadie cierra la sesión y la persona se queda
  // mirando una aplicación que ya no puede consultar nada.
  assert.ok(/^ {8}cerrarSesion: async \(\) => \{\},/m.test(html),
    'cerrarSesion dejó de empezar vacía: el registro la rellena después');
  assert.ok(/^ {8}panelSuite\.cerrarSesion = cerrar;/m.test(html),
    'registrarCierreDeSesion ya no rellena panelSuite.cerrarSesion');
  assert.ok(/await panelSuite\.cerrarSesion\(\);/.test(html),
    'nadie llama a panelSuite.cerrarSesion: la sesión caducada no echaría a nadie');
});

test('las que tocan el objeto lo siguen tocando, vivan donde vivan', () => {
  // Estas tres son el motivo de la tanda 27: tocan el estado de la Suite. Si alguna dejara de usar
  // panelSuite —porque alguien le devolvió un «let» propio— volvería el problema de la foto sin que
  // ninguna otra prueba se enterara.
  //
  // Cada una se mira en el archivo donde vive, Y SE DICE CUÁL: contra un texto concatenado esta
  // prueba no distinguiría «sigue donde debe» de «se fue a otro sitio», que es media prueba. La
  // tanda 60 movió recoverSharedSession al módulo de sincronización; las otras dos son del marco.
  const DONDE = [
    ['signOutSuite', 'accessSession', indexHtml, 'el index', 6],
    ['registrarCierreDeSesion', 'cerrarSesion', indexHtml, 'el index', 6],
    ['recoverSharedSession', 'lastRefreshError', sincronizacion, 'sincronizacion.js', 6],
  ];
  for (const [fn, campo, texto, donde, sangria] of DONDE) {
    const i = texto.indexOf(`function ${fn}(`);
    assert.ok(i > 0, `ya no existe ${fn}() en ${donde}`);
    const cuerpo = texto.slice(i, texto.indexOf('\n' + ' '.repeat(sangria) + '}', i));
    assert.ok(cuerpo.includes(`panelSuite.${campo}`),
      `${fn}() dejó de tocar panelSuite.${campo}: revisa si le devolvieron un «let» suelto`);
  }
});

test('nadie tapa panelSuite con una variable local', () => {
  // Una local con el mismo nombre dentro de una función taparía al objeto y esa función trabajaría
  // sobre otra cosa, en silencio.
  assert.ok(!/^\s+(?:const|let|var) panelSuite\b/m.test(html.replace(/^ {6}const panelSuite = \{/m, '')),
    'alguien declara otro panelSuite dentro de una función');
});
