// El aviso con «Deshacer», que es la pieza en la que se apoya el resto del pulido de la interfaz.
//
// Nació dentro del borrado de tareas internas y ahora es de toda la Suite: `ofrecerDeshacer`. Como
// va a tener más usos, lo que antes se comprobaba a ojo en una sola pantalla aquí queda escrito:
//
//   · Sale un aviso con el texto que se le pasa y un botón «Deshacer», anunciable por un lector
//     de pantalla (role="status").
//   · Pulsar «Deshacer» llama UNA vez a lo que deshace, y se lleva el aviso.
//   · Si nadie lo pulsa, el aviso se va solo y NO deshace nada: lo borrado se queda borrado.
//   · Hay un solo aviso a la vez; el temporizador del primero no se lleva al segundo por
//     delante, ni queda suelto para cancelar el del siguiente. Es el fallo sutil de tener un
//     único temporizador compartido, y lo único que no pillaba la prueba al escribirla.
//   · La duración se puede cambiar, para los borrados que merezcan más margen.
//   · Y `offerSubtaskUndo` sigue llamándose igual y diciendo lo mismo, porque es el uso que ya
//     estaba en producción.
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
  let inicio = html.indexOf(`function ${nombre}(`);
  assert.notEqual(inicio, -1, `no se encontró la función ${nombre}`);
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

// Un DOM de mentira, con lo justo que toca la función: nada de dependencias para una pieza de
// catorce líneas. Y un reloj de mentira, para no esperar seis segundos de verdad.
function montar() {
  const cuerpo = {hijos: []};
  const nodo = (tag) => ({
    tag,
    hijos: [],
    atributos: {},
    oyentes: {},
    clases: [],
    get classList() { return {add: (clase) => this.clases.push(clase)}; },
    className: '',
    textContent: '',
    type: '',
    setAttribute(clave, valor) { this.atributos[clave] = valor; },
    append(...hijos) { this.hijos.push(...hijos); },
    addEventListener(evento, fn) { (this.oyentes[evento] ||= []).push(fn); },
    pulsar() { (this.oyentes.click || []).forEach((fn) => fn()); },
    remove() {
      const i = cuerpo.hijos.indexOf(this);
      if (i >= 0) cuerpo.hijos.splice(i, 1);
    }
  });

  const relojes = new Map();
  let siguienteReloj = 1;
  let ahora = 0;

  const contexto = {
    document: {
      body: {append: (...hijos) => cuerpo.hijos.push(...hijos)},
      createElement: nodo,
      querySelector: (selector) =>
        selector === '.undo-toast'
          ? cuerpo.hijos.find((hijo) => hijo.className === 'undo-toast') || null
          : null
    },
    window: {
      setTimeout(fn, ms) {
        const id = siguienteReloj++;
        relojes.set(id, {fn, cuando: ahora + ms});
        return id;
      },
      clearTimeout(id) { relojes.delete(id); },
      matchMedia: () => ({matches: false})
    },
    restauradas: [],
    restoreDeletedSubtask(...argumentos) { contexto.restauradas.push(argumentos); }
  };

  vm.createContext(contexto);


  ponerTablero(contexto);
  vm.runInContext(
    `let avisoDeshacerTimer = null;\n${extraer('salirSuave')}\n${extraer('ofrecerDeshacer')}\n${extraer('offerSubtaskUndo')}`,
    contexto
  );

  return {
    contexto,
    avisos: () => cuerpo.hijos.filter((hijo) => hijo.className === 'undo-toast'),
    aviso: () => cuerpo.hijos.find((hijo) => hijo.className === 'undo-toast') || null,
    // El aviso ya no desaparece en el acto: se apaga durante 150 ms y se quita al terminar. Esto
    // es esperar a que acabe, que es lo que hace quien lo mira.
    async irse() {
      this.avanzar(150);
      await Promise.resolve();
      await Promise.resolve();
    },
    avanzar(ms) {
      ahora += ms;
      for (const [id, reloj] of [...relojes]) {
        if (reloj.cuando <= ahora) {
          relojes.delete(id);
          reloj.fn();
        }
      }
    }
  };
}

const texto = (aviso) => aviso.hijos.map((hijo) => hijo.textContent).join(' | ');

// Sale, dice lo suyo y se puede anunciar.
{
  const s = montar();
  s.contexto.ofrecerDeshacer({texto: 'Lead borrado', alDeshacer: () => {}});
  const aviso = s.aviso();
  assert.ok(aviso, 'no apareció el aviso');
  assert.equal(aviso.atributos.role, 'status', 'sin role=status un lector de pantalla no lo anuncia');
  assert.equal(texto(aviso), 'Lead borrado | Deshacer');
}

// Deshacer deshace una vez, y se lleva el aviso.
{
  const s = montar();
  let veces = 0;
  s.contexto.ofrecerDeshacer({texto: 'Lead borrado', alDeshacer: () => { veces++; }});
  s.aviso().hijos.find((hijo) => hijo.tag === 'button').pulsar();
  assert.equal(veces, 1);
  assert.ok(s.aviso(), 'el aviso se fue de golpe: tiene que apagarse primero');
  assert.deepEqual(s.aviso().clases, ['saliendo'], 'el aviso no se marcó como que se va');
  await s.irse();
  assert.equal(s.aviso(), null, 'el aviso se queda en pantalla después de deshacer');
  s.avanzar(10000);
  assert.equal(veces, 1, 'el temporizador volvió a deshacer por su cuenta');
}

// Si nadie lo pulsa, se va solo y no deshace nada.
{
  const s = montar();
  let veces = 0;
  s.contexto.ofrecerDeshacer({texto: 'Lead borrado', alDeshacer: () => { veces++; }});
  s.avanzar(5999);
  assert.ok(s.aviso(), 'se fue antes de los seis segundos');
  s.avanzar(1);
  await s.irse();
  assert.equal(s.aviso(), null, 'no se fue a los seis segundos');
  assert.equal(veces, 0, 'lo borrado tiene que quedarse borrado si nadie deshace');
}

// Un solo aviso a la vez, y el reloj del primero no cierra el segundo antes de hora.
{
  const s = montar();
  s.contexto.ofrecerDeshacer({texto: 'Primero', alDeshacer: () => {}});
  s.avanzar(3000);
  s.contexto.ofrecerDeshacer({texto: 'Segundo', alDeshacer: () => {}});
  assert.equal(s.avisos().length, 1, 'dos avisos apilados al pie de la pantalla');
  assert.equal(texto(s.aviso()), 'Segundo | Deshacer');
  s.avanzar(4000);
  assert.ok(s.aviso(), 'el temporizador del primero se llevó el segundo a los 6 s de ARRANCAR, no de salir');
  s.avanzar(2000);
  await s.irse();
  assert.equal(s.aviso(), null, 'el segundo no se fue a sus propios seis segundos');
}

// Deshacer el primero no puede dejar un reloj suelto: al vencer cancelaría el del segundo y ese
// se quedaría en pantalla para siempre. Por eso cerrar también limpia el temporizador.
{
  const s = montar();
  s.contexto.ofrecerDeshacer({texto: 'Primero', alDeshacer: () => {}});
  s.aviso().hijos.find((hijo) => hijo.tag === 'button').pulsar();
  s.contexto.ofrecerDeshacer({texto: 'Segundo', alDeshacer: () => {}});
  s.avanzar(6000);
  await s.irse();
  assert.equal(s.aviso(), null, 'el reloj suelto del primero canceló el del segundo: se queda para siempre');
}

// La duración se puede cambiar.
{
  const s = montar();
  s.contexto.ofrecerDeshacer({texto: 'Con margen', alDeshacer: () => {}, segundos: 12});
  s.avanzar(6000);
  assert.ok(s.aviso(), 'ignoró los segundos que se le pasaron');
  s.avanzar(6000);
  await s.irse();
  assert.equal(s.aviso(), null, 'no se fue a los doce segundos que se le pidieron');
}

// Y el uso que ya estaba en producción sigue igual.
{
  const s = montar();
  s.contexto.offerSubtaskUndo('tarea-7', {id: 'sub-3', title: 'Pintar'}, 2);
  assert.equal(texto(s.aviso()), 'Tarea interna borrada | Deshacer');
  s.aviso().hijos.find((hijo) => hijo.tag === 'button').pulsar();
  assert.deepEqual(s.contexto.restauradas, [['tarea-7', {id: 'sub-3', title: 'Pintar'}, 2]]);
}

console.log('OK: 20 comprobaciones del aviso con Deshacer, incluido que se apaga antes de irse.');
