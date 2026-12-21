// Cuándo el CRM vuelve a pedir los mensajes de un lead y cuándo no.
//
// Cada cambio en un lead pasa por acrmLeadOperar, y hasta ahora todos terminaban releyendo la
// ficha completa: el hilo (20 mensajes) y la conversación de WhatsApp (hasta 60). La mayoría de los
// cambios no escribe ningún mensaje —la etapa, un correo, un hito, devolver el lead a «Sin tocar»,
// tomarle la conversación al bot—, así que esas 80 filas volvían para enseñar lo mismo que ya
// estaba en pantalla.
//
// Lo que esta prueba sostiene:
//
//   · Un cambio que no escribe mensajes no los vuelve a pedir, y los que había siguen en pantalla.
//   · Un cambio que sí los escribe los pide, siempre. Si esto se rompe, el mensaje que acabas de
//     mandar no aparece en el hilo, que es peor que una lectura de más.
//   · Por omisión se piden. Un cambio nuevo que se añada sin pensar en esto se ve bien.
//   · Abrir OTRO lead los pide aunque se diga que no: son los mensajes de otra persona.
//   · Y un lead cuyo hilo no se ha cargado nunca los pide igual, porque no hay nada que conservar.
process.env.TZ = 'America/Lima';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

// El panel del ACRM se fue a su módulo; re-sangrado a los seis espacios del index para que los
// extractores de esta prueba sigan valiendo tal cual.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  + readFileSync(new URL('../src/modules/prospeccion/pantalla.js', import.meta.url), 'utf8')
    .replace(/^  /gm, '      ');

function extraer(nombre) {
  const marcas = [`async function ${nombre}(`, `function ${nombre}(`];
  const inicio = marcas.map((m) => html.indexOf(m)).find((i) => i !== -1);
  assert.notEqual(inicio, undefined, `no se encontró la función ${nombre}`);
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

function montar({abierto = 'wa:51900000001', hilo = [{texto: 'hola'}], chat = [{texto: 'buenas'}]} = {}) {
  const pedidos = {hilo: 0, chat: 0, detalle: 0, bot: 0, lista: 0};
  const acrmLeads = {
    abierto,
    hilo,
    chat: chat === null ? null : {captura: abierto, mensajes: chat},
    detalle: null,
    bot: null,
    formulario: '',
    reprogramar: '',
    devuelto: '',
    lista: [{captura: abierto, nombre: 'Ana', telefono: '51900000001', version: 1}]
  };
  const contexto = {
    console,
    Array,
    Boolean,
    Promise,
    Error,
    acrmLeads,
    pedidos,
    avisos: [],
    pintadas: 0,
    ensureSharedPendingClient: () => ({}),
    acrmLeadAviso(texto, esError) { contexto.avisos.push({texto, esError: Boolean(esError)}); },
    acrmLeadsPintar() { contexto.pintadas++; },
    async acrmLeadsCargar() { pedidos.lista++; },
    acrmLeadTomar() {},
    acrmLeadCotizacion: () => null,
    window: {
      LRACRMLeads: {
        async hilo() { pedidos.hilo++; return [{texto: 'hola'}, {texto: 'recién llegado'}]; },
        async chatWhatsapp() { pedidos.chat++; return [{texto: 'buenas'}, {texto: 'y este'}]; },
        async detalle() { pedidos.detalle++; return {acciones: []}; },
        async botEstado() { pedidos.bot++; return null; },
        claveWhatsapp: (captura) => captura,
        waDe: () => '51900000001',
        telefonoDe: () => '51900000001'
      }
    }
  };
  vm.createContext(contexto);
  vm.runInContext(`${extraer('acrmLeadAbrir')}\n${extraer('acrmLeadOperar')}`, contexto);
  return contexto;
}

const nada = async () => {};

// Un cambio que no escribe mensajes: no se piden, y los que había se quedan.
{
  const s = montar();
  await s.acrmLeadOperar(nada, 'Etapa cambiada.', {tocaElHilo: false});
  assert.equal(s.pedidos.hilo, 0, 'se releyeron los 20 mensajes del hilo para nada');
  assert.equal(s.pedidos.chat, 0, 'se releyeron hasta 60 mensajes de WhatsApp para nada');
  assert.deepEqual(s.acrmLeads.hilo.map((m) => m.texto), ['hola'], 'el hilo que estaba en pantalla se perdió');
  assert.deepEqual(s.acrmLeads.chat.mensajes.map((m) => m.texto), ['buenas'], 'la conversación de WhatsApp se perdió');
  // La ficha y la lista sí se releen: la etapa y el responsable se ven en la tabla.
  assert.equal(s.pedidos.detalle, 1);
  assert.equal(s.pedidos.lista, 1);
  assert.equal(s.avisos[0].texto, 'Etapa cambiada.');
}

// Un cambio que sí los escribe: se piden, y llega el nuevo.
{
  const s = montar();
  await s.acrmLeadOperar(nada, 'Contacto registrado.', {tocaElHilo: true});
  assert.equal(s.pedidos.hilo, 1, 'el mensaje que se acaba de escribir no se fue a buscar');
  assert.equal(s.pedidos.chat, 1);
  assert.deepEqual(s.acrmLeads.hilo.map((m) => m.texto), ['hola', 'recién llegado']);
}

// Por omisión se piden: lo seguro.
{
  const s = montar();
  await s.acrmLeadOperar(nada, 'Algo nuevo.');
  assert.equal(s.pedidos.hilo, 1, 'el valor por omisión dejó de releer los mensajes');
  assert.equal(s.pedidos.chat, 1);
}

// Si el cambio falla, el aviso es de error y la ficha se relee igual: puede que el lead haya
// cambiado por debajo y lo que hay que ver es la verdad nueva.
{
  const s = montar();
  await s.acrmLeadOperar(async () => { throw new Error('El lead cambió. Actualiza la tabla.'); }, 'No se usa', {tocaElHilo: false});
  assert.equal(s.avisos[0].esError, true);
  assert.match(s.avisos[0].texto, /El lead cambió/);
  assert.equal(s.pedidos.lista, 1, 'tras un choque de versiones hay que volver a leer la lista');
}

// Abrir OTRO lead pide los mensajes aunque se diga que no: son de otra persona.
{
  const s = montar();
  await s.acrmLeadAbrir('wa:51900000002', {sinHilo: true});
  assert.equal(s.pedidos.hilo, 1, 'se habría enseñado el hilo de Ana en la ficha de otro lead');
  assert.equal(s.pedidos.chat, 1);
}

// Un lead cuyo hilo no se cargó nunca: no hay nada que conservar, así que se pide.
{
  const s = montar({hilo: null, chat: null});
  await s.acrmLeadAbrir('wa:51900000001', {sinHilo: true});
  assert.equal(s.pedidos.hilo, 1, 'la ficha se habría quedado sin hilo');
}

// Sin ficha abierta no se toca nada de la ficha, con marca o sin ella.
{
  const s = montar({abierto: ''});
  await s.acrmLeadOperar(nada, 'Etapa cambiada.', {tocaElHilo: false});
  assert.equal(s.pedidos.hilo, 0);
  assert.equal(s.pedidos.detalle, 0);
  assert.equal(s.pedidos.lista, 1);
}

// Y los dos cambios que escriben mensajes siguen sin marca en el archivo: registrar un contacto y
// enviar por WhatsApp. Si alguien les pone tocaElHilo: false, el mensaje enviado no aparecería.
{
  const llamadas = [...html.matchAll(/(?:void|await) acrmLeadOperar\(/g)];
  assert.ok(llamadas.length >= 10, `se esperaban al menos 10 cambios que pasen por acrmLeadOperar, hay ${llamadas.length}`);
  // La regla son dos cosas, y las dos importan:
  //
  //   · Un cambio que escribe un mensaje —registrarContacto, o el envío por WhatsApp— no puede
  //     estar marcado con tocaElHilo: false. Ese es el error grave: el mensaje que acabas de mandar
  //     no aparecería en el hilo hasta cerrar y abrir la ficha.
  //   · Cualquier otro tiene que decir en la llamada si toca el hilo. Lo que no lo dice es un
  //     cambio que nadie decidió; se ve bien, pero relee 80 mensajes de más.
  // Hasta donde llega la llamada, contando paréntesis. Con una ventana de tantos caracteres no
  // vale: la del control del bot se colaba en el formulario de WhatsApp que viene justo después y
  // la daba por un cambio que escribe mensajes.
  const llamadaEntera = (desde) => {
    let i = html.indexOf('(', desde);
    let nivel = 0;
    for (; i < html.length; i++) {
      if (html[i] === '(') nivel++;
      else if (html[i] === ')' && --nivel === 0) break;
    }
    return html.slice(desde, i + 1);
  };
  for (const m of llamadas) {
    const trozo = llamadaEntera(m.index);
    const resumen = trozo.slice(0, 120).replace(/\s+/g, ' ');
    if (/registrarContacto|agentePeticion/.test(trozo)) {
      assert.ok(
        !/tocaElHilo: false/.test(trozo),
        `este cambio escribe un mensaje y se marcó como que no toca el hilo: no aparecería. «${resumen}»`
      );
    } else {
      assert.match(trozo, /tocaElHilo/, `este cambio no dice si escribe en el hilo: «${resumen}»`);
    }
  }
}

console.log('OK: 22 comprobaciones de cuándo el CRM relee los mensajes de un lead.');
