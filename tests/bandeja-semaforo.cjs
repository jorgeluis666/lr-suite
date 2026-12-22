// El semáforo de ventas: verde, amarillo o gris por conversación, en la bandeja de WhatsApp.
//
// Viene del producto —agente.limaretail.com—, que es donde lleva meses funcionando. Lo que se
// trajo no es una vista: es una cadena de cuatro piezas que solo sirve entera.
//
//   1. La columna en la base, con su check.
//   2. El prompt, que le pide al modelo la marca al final de cada respuesta.
//   3. sinBanderas(), que la lee y LA QUITA del texto que se envía.
//   4. El webhook, que guarda el color cuando el modelo lo dijo.
//
// Y el quinto eslabón es la bandeja, que lo dibuja. Romper cualquiera de los cinco no da un error:
// da un semáforo que no se mueve, o —el caso feo— una marca interna que llega al cliente por
// WhatsApp. Eso es lo que vigila este archivo.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const leer = (...p) => fs.readFileSync(path.join(raiz, ...p), 'utf8');

const bandeja = leer('src', 'modules', 'prospeccion', 'acrm-whatsapp.js');
const asistente = leer('supabase', 'functions', '_shared', 'asistente.ts');
const datos = leer('supabase', 'functions', '_shared', 'datos.ts');
const webhook = leer('supabase', 'functions', 'whatsapp', 'index.ts');
const agendaSql = leer('src', 'modules', 'agenda', 'BBDD', 'agenda.sql');

test('la columna existe en los dos archivos de SQL', () => {
  // agenda.sql es el que se reejecuta al reinstalar; la migración, lo que arregla una base viva.
  // Si solo estuviera la migración, reinstalar la Agenda se llevaría la columna por delante.
  assert.match(agendaSql, /semaforo text not null default 'gris' check \(semaforo in \('verde', 'amarillo', 'gris'\)\)/,
    'agenda.sql no declara la columna: reinstalar la Agenda dejaría la bandeja sin semáforo');
  assert.match(agendaSql, /semaforo_at timestamptz/, 'falta cuándo se puso el color');

  const migraciones = fs.readdirSync(path.join(raiz, 'supabase', 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .map((f) => leer('supabase', 'migrations', f))
    .join('\n');
  assert.ok(migraciones.includes('add column if not exists semaforo text not null default \'gris\''),
    'ninguna migración añade la columna a una base que ya existe');
  assert.ok(/check \(semaforo in \('verde', 'amarillo', 'gris'\)\)/.test(migraciones),
    'la migración no acota los valores: cabría cualquier cadena');
});

test('el prompt le pide al modelo las tres marcas', () => {
  for (const marca of ['LEAD_VERDE', 'LEAD_AMARILLO', 'LEAD_GRIS']) {
    assert.ok(asistente.includes(`[FLAG: ${marca}]`),
      `el prompt no pide ${marca}: ese color no se pondría nunca`);
  }
  // La instrucción vieja decía lo contrario y tenía que irse, o el modelo recibiría las dos.
  assert.ok(!asistente.includes('No escribas banderas como [FLAG: …]'),
    'sigue la orden de NO escribir banderas: contradice la que pide el semáforo');
  // Pero la prohibición del resto tiene que seguir en pie.
  assert.match(asistente, /única bandera que escribes/,
    'se perdió el límite: el modelo podría inventarse otras banderas');
  // El prompt va partido en varias líneas, así que el salto puede caer en cualquier hueco.
  assert.match(asistente.replace(/\s+/g, " "), /Valóralo por toda la conversación, no solo por el último mensaje/,
    'sin esto el color salta con cada mensaje suelto');
});

test('la marca se lee Y SE QUITA del texto que sale a WhatsApp', () => {
  // La más importante de todas. Lo que se pinta de una conversación lo lee un cliente por WhatsApp:
  // si la marca sobrevive al filtro, el cliente recibe «[FLAG: LEAD_VERDE]» en su chat.
  assert.match(asistente, /const SEMAFOROS: Record<string, Semaforo> = \{/,
    'no está la tabla que traduce la marca a color');
  assert.match(asistente, /if \(SEMAFOROS\[clave\]\) semaforo = SEMAFOROS\[clave\];/,
    'sinBanderas no reconoce la marca del semáforo');
  assert.match(asistente, /return \{ texto: limpio, pausa, semaforo \};/,
    'sinBanderas no devuelve el color que acaba de leer');

  // El reemplazo devuelve "" para CUALQUIER [FLAG: X], reconocida o no: una marca mal escrita por
  // el modelo se borra igual en vez de viajar. Eso es lo que hace segura la pieza 2.
  const i = asistente.indexOf('export function sinBanderas(');
  const cuerpo = asistente.slice(i, asistente.indexOf('\r\n}', i));
  assert.match(cuerpo, /texto\.replace\(BANDERA, \(_, nombre: string\) => \{/,
    'ya no se limpia el texto con la expresión de las banderas');
  assert.match(cuerpo, /return "";/, 'la bandera dejó de borrarse: viajaría dentro del mensaje');
});

test('el webhook guarda el color, y solo cuando el modelo lo dijo', () => {
  assert.match(webhook, /\.\.\.\(ctx\.semaforo \? \{ semaforo: ctx\.semaforo, semaforo_at: new Date\(\)\.toISOString\(\) \} : \{\}\)/,
    'el webhook no guarda el semáforo: el color nunca llegaría a la base');
  // El condicional no es cosmético: sin él, un turno en el que el modelo calla escribiría
  // «undefined» y borraría el verde que se ganó el turno anterior.
  assert.match(asistente, /if \(semaforo\) ctx\.semaforo = semaforo;/,
    'el color no se recoge en el contexto, que es por donde viaja hasta el webhook');
  assert.match(datos, /"nombre" \| "semaforo">>/,
    'marcarConversacion no acepta el campo: TypeScript lo rechazaría');
  assert.match(datos, /semaforo_at\?: string/, 'falta la fecha en lo que se puede guardar');
});

test('la bandeja lo trae de la base y lo dibuja', () => {
  assert.match(bandeja, /atencion, semaforo, asignado_a/,
    'la consulta no pide la columna: llegaría undefined y no se pintaría nada');
  assert.match(bandeja, /class="acrm-wa-semaforo \$\{acrmWaSemaforo\(chat\)\}"/,
    'el punto no se dibuja en la fila');
  assert.match(bandeja, /if \(acrmWa\.semaforo && chat\.semaforo !== acrmWa\.semaforo\) return false;/,
    'el filtro no filtra: los botones de color no harían nada');
  // El CSS tiene que existir, o el punto es un span invisible de 0 px.
  const html = leer('index.html');
  assert.match(html, /\.acrm-wa-semaforo\.verde \{ background: var\(--ok\); \}/,
    'sin regla para el verde el punto no se ve');
  assert.match(html, /\.acrm-wa-semaforo\.amarillo \{ background: var\(--amber\); \}/,
    'sin regla para el amarillo el punto no se ve');
  // --green en esta paleta es el azul de la marca: usarlo pintaría el semáforo de azul.
  assert.ok(!/\.acrm-wa-semaforo\.verde \{ background: var\(--green\)/.test(html),
    'el verde usa --green, que en esta paleta es azul');
});

// ── Lo que el semáforo hace al mirarlo ────────────────────────────────────────

const almacen = new Map();
global.window = {
  localStorage: { getItem: (k) => (almacen.has(k) ? almacen.get(k) : null), setItem: (k, v) => almacen.set(k, String(v)) },
  LRACRMLeads: { chatWhatsapp: async () => [] },
};
global.document = { getElementById: () => null, visibilityState: 'hidden' };
globalThis.escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
globalThis.fmtNumber = (n) => String(n);
globalThis.ensureSharedPendingClient = () => null;

const wa = require(path.join(raiz, 'src', 'modules', 'prospeccion', 'acrm-whatsapp.js'));
wa.configurar({ acrmLeads: { yo: 'yo', equipo: [], lista: [] }, panelAcrm: {} });

const CHATS = [
  { wa_id: '1', nombre: 'Verde', semaforo: 'verde', estado: 'bot', etapa: 'propuesta', ultimo_mensaje_at: '2026-12-22T10:00:00Z' },
  { wa_id: '2', nombre: 'Amarilla', semaforo: 'amarillo', estado: 'bot', etapa: 'asesoria', ultimo_mensaje_at: '2026-12-22T09:00:00Z' },
  { wa_id: '3', nombre: 'Gris', semaforo: 'gris', estado: 'bot', etapa: 'nuevo', ultimo_mensaje_at: '2026-12-22T08:00:00Z' },
  // Una conversación de una base sin la migración: la columna no viene.
  { wa_id: '4', nombre: 'Sin columna', estado: 'bot', etapa: 'nuevo', ultimo_mensaje_at: '2026-12-22T07:00:00Z' },
];

function conChats(filtro) {
  Object.assign(wa.acrmWa, {
    chats: CHATS, carpeta: 'todas', cerradas: false, sinResponder: false,
    semaforo: filtro || '', antiguas: false, busqueda: '', seleccion: new Set(), wa: '',
  });
}

test('filtrar por un color deja solo ese color', () => {
  conChats('verde');
  assert.deepEqual(wa.acrmWaVisibles().map((c) => c.wa_id), ['1'], 'el filtro verde trajo otras');
  conChats('amarillo');
  assert.deepEqual(wa.acrmWaVisibles().map((c) => c.wa_id), ['2'], 'el filtro amarillo trajo otras');
  conChats('');
  assert.equal(wa.acrmWaVisibles().length, 4, 'sin filtro deben verse las cuatro');
});

test('gris no pinta punto, y una base sin la columna tampoco', () => {
  conChats('');
  const html = wa.acrmWaListaHtml();
  // Dos puntos y no cuatro: gris y la que no trae el campo se quedan sin él.
  const puntos = (html.match(/class="acrm-wa-semaforo (verde|amarillo)"/g) || []);
  assert.equal(puntos.length, 2, `se pintaron ${puntos.length} puntos; deberían ser 2`);
  assert.ok(!html.includes('acrm-wa-semaforo gris'), 'gris no debe pintar punto: no es una etiqueta que leer');
  assert.ok(!html.includes('acrm-wa-semaforo undefined'),
    'una base sin la migración pintaría un punto roto en vez de ninguno');
  // Y el nombre sigue ahí, que es lo que el punto acompaña y no sustituye.
  for (const n of ['Verde', 'Amarilla', 'Gris', 'Sin columna']) {
    assert.ok(html.includes(n), `desapareció el nombre «${n}» de la lista`);
  }
});

test('el color viene con su nombre en claro, no solo con un color', () => {
  // Un punto de color a secas no se entiende, y quien no distingue el verde del ámbar no lo ve en
  // absoluto. El título lo dice con palabras, en la fila y en el botón del filtro.
  conChats('');
  assert.match(wa.acrmWaListaHtml(), /title="Listo para cerrar"/, 'el punto verde no dice qué significa');
  assert.match(wa.acrmWaListaHtml(), /title="Interesado"/, 'el punto amarillo no dice qué significa');
});

test('ninguna marca sobrevive al filtro, ni siquiera mal escrita', () => {
  // La prueba de arriba comprueba que el código de limpieza está; esta comprueba que FUNCIONA.
  //
  // Se saca la expresión del propio archivo en vez de copiarla aquí: una copia se queda vieja en
  // silencio, y entonces la prueba pasaría mientras lo que corre en producción deja escapar algo.
  // No se importa el módulo porque arrastra el SDK de Anthropic y medio Deno, y este archivo corre
  // en el primer paso del CI, antes de instalar nada.
  //
  // La comprobación sobre el código REAL vive en tests/acrm/bot-formato.mjs, que empaqueta
  // asistente.ts con esbuild y llama a sinBanderas() de verdad. Esta de aquí no la sustituye: la
  // dobla en el paso que siempre corre, porque lo que vigilan las dos —que una marca interna no
  // llegue a un cliente por WhatsApp— no es algo que convenga tener colgando de un npm ci.
  const m = asistente.match(/^const BANDERA = \/(.+)\/gi;$/m);
  assert.ok(m, 'no se encontró la expresión de las banderas: ¿le cambiaron el nombre?');
  const bandera = new RegExp(m[1], 'gi');
  const limpiar = (t) => t.replace(bandera, '').replace(/[ \t]+\n/g, '\n').trim();

  const casos = [
    'Te espero el jueves.\n[FLAG: LEAD_VERDE]',
    'Te espero.\n[FLAG:LEAD_VERDE]',            // sin espacio
    'Te espero.\n[ FLAG : LEAD_AMARILLO ]',     // con espacios de sobra
    'Te espero.\n[flag: lead_gris]',            // en minúsculas
    'Te espero.\n[FLAG: PAUSE_BOT]',            // la de pausa, de siempre
    'Te espero.\n[FLAG: LEAD_INVENTADO]',       // una que el modelo se inventó
    'Primero.\n[FLAG: LEAD_VERDE]\nY algo más.', // en medio del texto
  ];
  for (const caso of casos) {
    const limpio = limpiar(caso);
    assert.ok(!/FLAG/i.test(limpio),
      `una marca llegaría al cliente por WhatsApp: ${JSON.stringify(limpio)}`);
    assert.ok(limpio.includes('espero') || limpio.includes('Primero'),
      `se llevó por delante el mensaje: ${JSON.stringify(limpio)}`);
  }

  // Y lo que NO es una marca se queda, que es el otro lado del mismo riesgo: un corchete en el
  // texto de un cliente no debería desaparecer.
  assert.equal(limpiar('El precio es S/ 300 [oferta]'), 'El precio es S/ 300 [oferta]',
    'se borró algo que no era una bandera');
});

test('las tres marcas del prompt son las tres que el código reconoce', () => {
  // Si el prompt pidiera una cuarta, el modelo la escribiría y sinBanderas la borraría sin guardar
  // nada: el color no se movería y no habría ningún error que lo explicara.
  const enElPrompt = [...asistente.matchAll(/\[FLAG: (LEAD_[A-Z]+)\]/g)].map((x) => x[1]);
  const enElCodigo = [...asistente.matchAll(/^  (LEAD_[A-Z]+): "(\w+)",$/gm)].map((x) => x[1]);
  assert.deepEqual([...new Set(enElPrompt)].sort(), [...new Set(enElCodigo)].sort(),
    'el prompt y la tabla de colores no dicen las mismas marcas');
  assert.equal(enElCodigo.length, 3, `la tabla tiene ${enElCodigo.length} colores; deberían ser 3`);
});

test('el seguimiento NO escribe el color', () => {
  // El color lo decide lo que la persona dice, y en un seguimiento no ha dicho nada: lleva horas
  // callada, que es el motivo del mensaje. Si esto se guardara, un silencio degradaría a gris el
  // verde que se ganó la última conversación de verdad. La guarda existe porque es fácil añadirlo
  // «por coherencia» con el webhook sin ver que los dos casos no son el mismo.
  const seguimiento = leer('supabase', 'functions', 'agenda-seguimiento', 'index.ts');
  assert.ok(!/semaforo/.test(seguimiento),
    'el seguimiento escribe el semáforo: un silencio podría borrar un verde');
  // Y el tipo tiene que dejar construir una conversación sin color, porque este archivo lo hace.
  assert.match(datos, /semaforo\?: Semaforo;/,
    'el campo es obligatorio: agenda-seguimiento no compilaría y el despliegue fallaría');
});
