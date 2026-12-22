// La bandeja de WhatsApp trae sus propios valores de arranque: nadie se los pasa.
//
// Por qué existe: hasta la cuadragésima primera tanda, las siete «ACRM_WA_*» se declaraban en el
// index.html y entraban por configurar(). No las leía nadie más —ni el index ni otro módulo—, así
// que el viaje era de ida y vuelta al mismo sitio. MODULARIDAD lo dejó anotado el día de la
// extracción: «su casa es ese módulo, y ahí deberían acabar». Tardó catorce tandas.
//
// Lo que se comprueba aquí es el COMPORTAMIENTO, y la forma de comprobarlo es NO llamar a
// configurar(): si una constante volviera al index, su hueco en el módulo quedaría vacío y estas
// pruebas caerían. Los huecos que había eran además «[]» para un número, un objeto y tres cadenas,
// y «[] - 5» en JavaScript no revienta: da -5. Por eso la ventana de 24 horas cerrada no se notaba
// como un error, sino como una conversación que siempre había caducado.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

// El módulo usa window.localStorage, document y dos ayudantes del ámbito léxico global que en Node
// no existe. Se ponen antes del require porque el IIFE mira «typeof window» al cargarse.
const almacen = new Map();
global.window = {
  localStorage: {
    getItem: (k) => (almacen.has(k) ? almacen.get(k) : null),
    setItem: (k, v) => almacen.set(k, String(v)),
  },
};
global.document = { getElementById: () => null };
globalThis.escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
globalThis.fmtNumber = (n) => String(n);

const acrm = require(path.join(__dirname, '..', 'src', 'modules', 'prospeccion', 'acrm-whatsapp.js'));

const HORA = 60 * 60 * 1000;

// EL RELOJ VA CONGELADO, Y NO ES UN CAPRICHO
// La primera versión de esto ponía el mensaje «hace una hora» con el reloj de verdad y pedía que
// quedaran MENOS de 23 horas. Cuando las dos líneas caen en el mismo milisegundo quedan 23 exactas,
// así que la prueba se contradecía a sí misma una de cada tantas veces. En local pasó por azar y la
// cazó el CI, que es el peor sitio: una prueba que falla a veces bloquea despliegues al azar y nadie
// sabe por qué. Con el reloj quieto la cuenta es exacta y la prueba dice lo que quiere decir.
// node --test da un proceso por archivo, así que esto no toca a nadie más.
const AHORA = Date.parse('2026-12-21T12:00:00.000Z');
Date.now = () => AHORA;

const cliente = (hace) => ({ rol: 'cliente', creado_at: new Date(AHORA - hace).toISOString() });

test('la ventana de 24 horas vale 24 horas sin que nadie la configure', () => {
  acrm.acrmWa.mensajes = [cliente(1 * HORA)];
  const abierta = acrm.acrmWaVentana();
  assert.equal(abierta.abierta, true, 'con un mensaje de hace una hora la ventana está abierta');
  assert.equal(abierta.restan, 23 * HORA,
    `quedan ${abierta.restan / HORA} h y tienen que quedar 23 clavadas: 24 menos la que lleva esperando`);

  acrm.acrmWa.mensajes = [cliente(25 * HORA)];
  assert.equal(acrm.acrmWaVentana().abierta, false, 'pasadas 24 horas la ventana está cerrada');

  acrm.acrmWa.mensajes = [];
  const nunca = acrm.acrmWaVentana();
  assert.equal(nunca.nunca, true, 'sin ningún mensaje del cliente no hay ventana que contar');
});

test('el visto se guarda bajo su clave de siempre', () => {
  // La clave viaja a localStorage tal cual. Si el hueco quedara vacío se guardaría bajo «» o
  // «undefined» y los vistos de todos los navegadores que ya la usan se darían por perdidos.
  almacen.clear();
  acrm.acrmWaVistosGuardar({ '51900000000': 1766275200000 });
  assert.deepEqual([...almacen.keys()], ['lr-suite-acrm-wa-vistos'],
    'la clave de localStorage cambió: los vistos guardados dejarían de encontrarse');
  assert.deepEqual(acrm.acrmWaVistosLeer(), { '51900000000': 1766275200000 },
    'lo guardado tiene que volver a leerse');
});

test('el tope del adjunto son 4 MB, por los dos lados', () => {
  // Con el hueco vacío el tope era «[]», que comparado con un número vale 0: TODO archivo pesaba
  // de más. El caso que cuenta es el de abajo, el que debe pasar.
  acrm.acrmWa.adjunto = null;
  acrm.acrmWaAdjuntoElegir({ name: 'catalogo.pdf', type: 'application/pdf', size: 5 * 1024 * 1024 });
  assert.match(acrm.acrmWa.error, /pesa 5\.0 MB y el tope son 4 MB/, 'un archivo de 5 MB debe rebotar');
  assert.equal(acrm.acrmWa.adjunto, null, 'y no debe quedar adjuntado');

  acrm.acrmWaAdjuntoElegir({ name: 'propuesta.pdf', type: 'application/pdf', size: 1024 * 1024 });
  assert.equal(acrm.acrmWa.error, '', 'un archivo de 1 MB no debe dar error');
  assert.equal(acrm.acrmWa.adjunto?.nombre, 'propuesta.pdf', 'y sí debe quedar adjuntado');
  acrm.acrmWa.adjunto = null;
});

test('los nombres de las clases de archivo salen en la burbuja', () => {
  const sinGuardar = acrm.acrmWaMediaHtml({ media_clase: 'audio', media_ruta: '' });
  assert.match(sinGuardar, /Llegó una nota de voz/, 'el texto de la clase «audio» es suyo, no «un archivo»');
  const desconocida = acrm.acrmWaMediaHtml({ media_clase: 'lo-que-sea', media_ruta: '' });
  assert.match(desconocida, /Llegó un archivo/, 'una clase que no está en la tabla cae en «un archivo»');
});

test('los emoji y los dos iconos dibujados salen en la caja de respuesta', () => {
  acrm.acrmWa.mensajes = [cliente(1 * HORA)];
  acrm.acrmWa.emoji = true;
  acrm.acrmWa.borrador = '';
  const html = acrm.acrmWaEnviarHtml(true);
  // La cuenta va exacta y no «más de cuarenta»: el riesgo de copiar una tabla de seis líneas es
  // truncarla, y un umbral flojo deja pasar que falte media. Si algún día se añade un emoji, esta
  // línea pide que alguien cambie el número a mano, que es justo el momento de mirar la tabla.
  const emojis = [...html.matchAll(/data-acrm-wa-emoji-poner=/g)].length;
  assert.equal(emojis, 56, `salieron ${emojis} emoji y la tabla tiene cincuenta y seis`);
  assert.ok(html.includes('data-acrm-wa-emoji-poner="🙂"') && html.includes('data-acrm-wa-emoji-poner="😢"'),
    'faltan el primero o el último: la tabla llegó cortada por un extremo');
  assert.ok(html.includes('data-acrm-wa-emoji title="Emoji"') && html.includes('<circle cx="12" cy="12" r="8.6"/>'),
    'el botón de emoji lleva su dibujo, no el emoji del sistema');
  assert.ok(html.includes('data-acrm-wa-adjuntar') && html.includes('M18.4 11.3 12 17.7'),
    'el botón de adjuntar lleva el clip dibujado');
  acrm.acrmWa.emoji = false;
});

test('ninguna ACRM_WA_* vuelve al index.html ni entra por un cable', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'prospeccion', 'acrm-whatsapp.js'), 'utf8');
  const NOMBRES = ['ACRM_WA_EMOJIS', 'ACRM_WA_ICONO_EMOJI', 'ACRM_WA_ICONO_CLIP', 'ACRM_WA_VENTANA',
    'ACRM_WA_VISTOS', 'ACRM_WA_CLASE_TEXTO', 'ACRM_WA_ADJUNTO_MAX'];
  for (const n of NOMBRES) {
    assert.ok(!new RegExp(`\\b${n}\\b`).test(html), `${n} volvió al index.html`);
    assert.ok(new RegExp(`^  const ${n}\\b`, 'm').test(modulo), `${n} dejó de declararse en el módulo`);
    assert.ok(!new RegExp(`deps\\.${n}\\b`).test(modulo), `${n} volvió a entrar por configurar()`);
  }
});
