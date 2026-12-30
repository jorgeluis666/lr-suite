// El Agente WhatsApp es un módulo de la barra lateral, no un botón dentro del CRM.
//
// Por qué existe: hasta la cuadragésima segunda tanda la bandeja era un «div» hermano de la tabla
// de leads, y un botón decidía cuál de los dos se veía. El código ya estaba aparte desde la
// undécima —src/modules/prospeccion/acrm-whatsapp.js—, pero su pantalla no, así que la bandeja era
// invisible para quien no entraba al CRM.
//
// Lo que se vigila aquí son las dos cosas que se pueden deshacer sin que nadie lo note:
//
//   1. Que el módulo siga completo. Una entrada en «modules» sin rama en render(), o al revés, deja
//      una pestaña que no pinta nada o una función muerta.
//   2. **Que la llave de la base nombre el módulo.** Desde el 10-12-2026 el permiso no decide solo
//      lo que se dibuja: lo decide la RLS, con lr_suite_tiene_modulo(). Si el código dice
//      «whatsapp» y el SQL no, a quien tenga ese módulo sin el CRM ni la Agenda le sale la bandeja
//      vacía SIN UN ERROR QUE LO EXPLIQUE. No es una hipótesis: ya pasó una vez al acotar esas
//      tablas a «agenda», y está contado en agenda.sql y en usuarios-claves/README.md. Esta prueba
//      existe para que no haya una tercera.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const bandeja = fs.readFileSync(path.join(raiz, 'src', 'modules', 'prospeccion', 'acrm-whatsapp.js'), 'utf8');
const agendaSql = fs.readFileSync(path.join(raiz, 'src', 'modules', 'agenda', 'BBDD', 'agenda.sql'), 'utf8');

const ID = 'whatsapp';

test('el módulo está entero: entrada, rama y pantalla', () => {
  assert.match(html, new RegExp(`id: "${ID}",\\s*\\r?\\n\\s*icon: icons\\.whatsapp,\\s*\\r?\\n\\s*title: "Agente WhatsApp"`),
    'desapareció la entrada del módulo en «modules»');
  assert.match(html, new RegExp(`else if \\(state\\.active === "${ID}"\\) whatsappModule\\(\\);`),
    'render() ya no sabe pintar el módulo: la pestaña quedaría en blanco');
  assert.match(html, /function whatsappModule\(\) \{/, 'falta la función que pinta la pantalla');
  assert.match(html, /<div id="acrmWaPanel"><\/div>/, 'la bandeja no tiene dónde pintarse');
});

test('la bandeja ya no cuelga del CRM', () => {
  // El div de la bandeja estaba dentro de la section del CRM, con «hidden», y un botón lo
  // destapaba. Si vuelve cualquiera de los dos, volvió el acoplamiento.
  assert.ok(!html.includes('<div id="acrmWaPanel" hidden></div>'),
    'el panel volvió a la pantalla del CRM, escondido detrás de un botón');
  assert.ok(!html.includes('id="acrmWaBoton"'),
    'volvió el botón «Agente Lima Retail» dentro de la tabla de leads');
  assert.ok(!bandeja.includes('data-acrm-wa-cerrar'),
    'volvió el botón de cerrar: desde un módulo propio no hay adonde volver');
  // acrmWaArriba subía la vista hasta «.acrm-leads .clients-bar», que es del CRM.
  assert.ok(!bandeja.includes('acrmWaArriba'),
    'volvió acrmWaArriba, que buscaba un contenedor que ya no es el suyo');
});

test('el aviso del sistema lleva al módulo nuevo y no al CRM', () => {
  // acrmAvisosIr se fue con la pantalla del CRM en la tanda 52. Se la busca donde vive ahora, con su
  // sangría de dos: lo que esta prueba vigila es a dónde manda el aviso, y eso no depende del archivo.
  const pantalla = fs.readFileSync(path.join(raiz, 'src', 'modules', 'prospeccion', 'pantalla.js'), 'utf8');
  const i = pantalla.indexOf('function acrmAvisosIr(wa) {');
  assert.ok(i > 0, 'no está acrmAvisosIr en prospeccion/pantalla.js');
  const cuerpo = pantalla.slice(i, pantalla.indexOf('\n  }', i));
  assert.match(cuerpo, new RegExp(`currentSuiteUserCanAccessModule\\("${ID}"\\)`),
    'el aviso sigue pidiendo el permiso del CRM');
  assert.match(cuerpo, new RegExp(`state\\.active = "${ID}";`),
    'el aviso sigue llevando al CRM');
  assert.ok(!cuerpo.includes('"prospeccion"'),
    'queda una mención al CRM en el camino del aviso');
});

test('la llave de la base nombra el módulo', () => {
  // Las tres tablas que lee la bandeja. El array vive en agenda.sql, que es el archivo que se
  // vuelve a ejecutar al reinstalar: si solo estuviera en la migración, reinstalar la Agenda
  // devolvería las políticas a la lista vieja y la bandeja se vaciaría meses después.
  assert.match(agendaSql, /then array\['agenda', 'prospeccion', 'whatsapp'\]/,
    'agenda.sql no da acceso al módulo «whatsapp»: su bandeja saldría vacía y sin error');

  const migraciones = fs.readdirSync(path.join(raiz, 'supabase', 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .map((f) => fs.readFileSync(path.join(raiz, 'supabase', 'migrations', f), 'utf8'))
    .join('\n');
  assert.ok(migraciones.includes("array['agenda', 'prospeccion', 'whatsapp']"),
    'ninguna migración pasa las políticas vivas a la lista nueva: en la base seguiría la vieja');
  assert.ok(migraciones.includes('{agenda,prospeccion,whatsapp}'),
    'las funciones de asignar, que la bandeja llama por RPC, se quedan con la lista vieja');
});

test('toda RPC que la bandeja llama acepta el módulo whatsapp', () => {
  // La prueba que faltó en la tanda 42. Aquella migración recorrió las tres tablas y las dos
  // funciones de asignar, pero lr_suite_agenda_borrar_masivo se quedó pidiendo «prospeccion» a
  // secas: a quien tenga solo el módulo nuevo, la bandeja le pinta el botón de borrar, le pide
  // confirmación y la base le contesta «Cuenta no autorizada».
  //
  // Lo que se fija aquí no es esa función: es la LISTA. Cualquier RPC que la bandeja llame tiene
  // que tener en el repo una migración que la haga nombrar el módulo. Así, quien añada mañana una
  // llamada nueva se encuentra esta prueba en rojo y tiene que pensar en el permiso, que es
  // exactamente lo que no pasó entonces.
  const llamadas = new Set([
    ...[...bandeja.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]),
    ...[...bandeja.matchAll(/acrmWaMasiva\("(\w+)"/g)].map((m) => m[1]),
  ]);
  assert.ok(llamadas.size >= 3,
    `solo se encontraron ${llamadas.size} RPC en la bandeja: el patrón de búsqueda dejó de valer`);

  const dir = path.join(raiz, 'supabase', 'migrations');
  const archivos = fs.readdirSync(dir).filter((n) => n.endsWith('.sql'))
    .map((n) => fs.readFileSync(path.join(dir, n), 'utf8'));

  const huerfanas = [...llamadas].filter(
    (fn) => !archivos.some((sql) => sql.includes(fn) && sql.includes('whatsapp')),
  );
  assert.deepEqual(huerfanas, [],
    `la bandeja llama a estas y ninguna migración les da el módulo «whatsapp»: ${huerfanas}`);
});

test('ningún módulo de la barra se queda sin pintar', () => {
  // No es solo del módulo nuevo: cualquier id de «modules» tiene que tener quien lo dibuje. Si
  // alguien añade uno y olvida la rama, su pestaña se queda en blanco sin decir nada.
  const i = html.indexOf('const modules = [');
  const lista = html.slice(i, html.indexOf('\n      ];', i));
  const ids = [...lista.matchAll(/id: "(\w+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 12, `solo se encontraron ${ids.length} módulos: el corte de la lista falló`);
  // financialModule() es el «else» final, así que no aparece nombrado en ninguna rama.
  const sinRama = ids.filter((id) => id !== 'financial'
    && !new RegExp(`state\\.active === "${id}"`).test(html));
  assert.deepEqual(sinRama, [], `estos módulos salen en la barra y no los pinta nadie: ${sinRama}`);
});

// ── Qué conversación se abre al entrar ────────────────────────────────────────
// Este bloque existe por un fallo que se coló al hacer el módulo y no lo cazó ninguna prueba.
//
// Antes, el aviso del sistema hacía: fijar «acrmWa.wa» y DESPUÉS pedir la lista. Al separar la
// bandeja, quien pide la lista pasó a ser la pantalla al pintarse —antes que el aviso fijara
// nada—, y acrmWaCargar() abre la primera conversación de la lista cuando no hay ninguna marcada.
// Resultado: pulsar el aviso de un lead abría la conversación de otro. Sin error, sin aviso.
//
// El arreglo movió la decisión a acrmWaCargar(), que es quien de verdad sabe cuándo acaba de
// cargar. Lo que se prueba aquí es esa decisión, no el camino que la llama.

const almacen = new Map();
global.window = {
  localStorage: {
    getItem: (k) => (almacen.has(k) ? almacen.get(k) : null),
    setItem: (k, v) => almacen.set(k, String(v)),
  },
  LRACRMLeads: { chatWhatsapp: async () => [] },
};
global.document = { getElementById: () => null, visibilityState: "hidden" };
globalThis.escapeHtml = (s) => String(s);
globalThis.fmtNumber = (n) => String(n);

const CHATS = [
  { wa_id: "51900000001", nombre: "Primera", estado: "abierta", ultimo_mensaje_at: "2026-12-20T10:00:00Z" },
  { wa_id: "51900000002", nombre: "Segunda", estado: "abierta", ultimo_mensaje_at: "2026-12-19T10:00:00Z" },
];
// Lo mínimo del cliente de Supabase que usa acrmWaCargar: una lista y la config del bot.
globalThis.ensureSharedPendingClient = () => ({
  from: (tabla) => ({
    select: () => ({
      order: () => ({ limit: async () => ({ data: CHATS, error: null }) }),
      eq: () => ({ maybeSingle: async () => ({ data: { bot_activo: true }, error: null }) }),
    }),
  }),
});

const wa = require(path.join(raiz, 'src', 'modules', 'prospeccion', 'acrm-whatsapp.js'));
wa.configurar({ acrmLeads: { yo: "yo", equipo: [], lista: [] }, panelAcrm: {} });

function reiniciar(marcada) {
  almacen.clear();
  Object.assign(wa.acrmWa, {
    abierto: true, cargando: false, error: "", chats: [], config: null,
    wa: marcada || "", mensajes: null, ocupado: "", carpeta: "todas", cerradas: false,
    sinResponder: false, antiguas: false, busqueda: "", seleccion: new Set(),
    plantillas: null, plantillasError: "", plantillasPedido: false, adjunto: null, emoji: false,
    borrador: "", media: {}, ficha: { wa: "", lead: null, cargando: false, error: "" },
  });
}

test('al entrar sin nada marcado se abre la primera de la lista', async () => {
  reiniciar("");
  await wa.acrmWaCargar();
  assert.equal(wa.acrmWa.wa, "51900000001", 'debería abrirse la conversación de arriba');
});

test('si un aviso dejó una marcada, se abre ESA y no la primera', async () => {
  // Es lo que hace acrmAvisosIr: fija el número y pone «mensajes» en null antes de entrar.
  reiniciar("51900000002");
  await wa.acrmWaCargar();
  assert.equal(wa.acrmWa.wa, "51900000002",
    'se abrió la primera de la lista: el aviso llevaría a la conversación equivocada');
});

test('una marcada que ya no está en la lista no deja la bandeja en blanco', async () => {
  // Un aviso viejo, de una conversación que se cerró o que el filtro de hoy deja fuera.
  reiniciar("51900000099");
  await wa.acrmWaCargar();
  assert.equal(wa.acrmWa.wa, "51900000001", 'debería caer en la primera de la lista');
});

test('volver al módulo con una conversación ya abierta no la cambia', async () => {
  reiniciar("51900000002");
  await wa.acrmWaCargar();
  wa.acrmWa.mensajes = [{ rol: "cliente", texto: "hola" }];   // ya se abrió: hay mensajes
  wa.acrmWa.wa = "51900000002";
  await wa.acrmWaCargar();
  assert.equal(wa.acrmWa.wa, "51900000002", 'recargar la lista no debe saltar a otra conversación');
  assert.deepEqual(wa.acrmWa.mensajes, [{ rol: "cliente", texto: "hola" }],
    'ni volver a pedir los mensajes de una que ya estaba abierta');
});

test('salir del módulo apaga la bandeja', () => {
  // Es una guarda de forma y no de comportamiento porque shell() vive en el index.html y no se
  // puede cargar en Node. Se vigila igual porque lo que se pierde al borrarla no se ve: el vigía
  // de los treinta segundos seguiría pidiendo la lista de conversaciones desde otro módulo, para
  // nadie, hasta cerrar la pestaña. Nada se rompe; solo se gasta.
  const i = html.indexOf('      function shell(content) {');
  assert.ok(i > 0, 'no está shell()');
  const cuerpo = html.slice(i, html.indexOf('\n      }', i));
  assert.match(cuerpo, new RegExp(`state\\.active !== "${ID}"\\) acrmWa\\.abierto = false;`),
    'shell() ya no apaga la bandeja al pintar otro módulo: el vigía seguiría consultando a solas');
  // Y el vigía tiene que seguir preguntando por ella antes de pedir nada.
  assert.match(bandeja, /if \(!acrmWa\.abierto \|\| document\.hidden \|\| acrmWa\.cargando\) return;/,
    'el vigía dejó de mirar si la bandeja está abierta: apagarla ya no lo callaría');
});
