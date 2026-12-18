// La pregunta de las de parar: el <dialog> propio que reemplazó a window.confirm() en lo que no
// se puede deshacer —la plantilla del equipo, las fichas del asistente y borrar un lead—.
//
// Lo que esta prueba sostiene, que es justo lo que un cuadro del navegador daba gratis y una
// pantalla hecha a mano se deja:
//
//   · Cancelar y Esc devuelven null. Esc es importante: el navegador cierra el <dialog> con
//     returnValue vacío, y si eso se tomara por un sí, pulsar Esc borraría.
//   · Confirmar devuelve {extra}, con la casilla si la hay. Null y objeto, nunca booleano suelto,
//     para que `if (!(await preguntar(…))) return;` se lea igual que el viejo confirm().
//   · La casilla empieza como se le diga, y sin decir nada, desmarcada: la segunda decisión no se
//     toma sola.
//   · El foco empieza en Cancelar.
//   · Los textos entran como texto, no como HTML: por aquí pasan nombres de leads y de marcas que
//     vienen de la base.
//   · Y el cuadro se va del documento al cerrarse, pase lo que pase.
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
  // Los paréntesis primero: el parámetro de preguntar() lleva llaves por desestructuración, y
  // buscar la primera llave a secas corta la función por la mitad.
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

function montar() {
  const cuerpo = {hijos: []};
  const nodo = (tag) => {
    const elemento = {
      tag,
      hijos: [],
      oyentes: {},
      className: '',
      textContent: '',
      type: '',
      value: '',
      method: '',
      checked: false,
      autofocus: false,
      returnValue: '',
      abierto: false,
      append(...hijos) { this.hijos.push(...hijos); },
      addEventListener(evento, fn) { (this.oyentes[evento] ||= []).push(fn); },
      showModal() { this.abierto = true; },
      remove() {
        const i = cuerpo.hijos.indexOf(this);
        if (i >= 0) cuerpo.hijos.splice(i, 1);
      },
      // Lo que hace el navegador al pulsar un botón de un <form method="dialog">, y con '' lo que
      // hace al pulsar Esc.
      cerrarCon(valor) {
        this.returnValue = valor;
        (this.oyentes.close || []).forEach((fn) => fn());
      },
      busca(tag) { return this.todos(tag)[0] || null; },
      todos(tag) {
        return this.hijos.flatMap((hijo) => [...(hijo.tag === tag ? [hijo] : []), ...(hijo.todos ? hijo.todos(tag) : [])]);
      }
    };
    return elemento;
  };

  const contexto = {
    console,
    Boolean,
    Promise,
    document: {createElement: nodo, body: {append: (...hijos) => cuerpo.hijos.push(...hijos)}}
  };
  vm.createContext(contexto);

  ponerTablero(contexto);
  vm.runInContext(extraer('preguntar'), contexto);
  return {contexto, cuadros: () => cuerpo.hijos, cuadro: () => cuerpo.hijos[cuerpo.hijos.length - 1] || null};
}

const abrir = (opciones) => {
  const s = montar();
  const promesa = s.contexto.preguntar(opciones);
  return {...s, promesa, dialogo: s.cuadro()};
};

// Sale un cuadro modal, con su título, su detalle y dos botones.
{
  const s = abrir({titulo: '¿Borrar la plantilla «Bienvenida»?', detalle: 'Desaparece para todo el equipo.'});
  assert.equal(s.dialogo.className, 'pregunta');
  assert.equal(s.dialogo.abierto, true, 'el cuadro se añadió al documento pero no se abrió como modal');
  assert.equal(s.dialogo.busca('h2').textContent, '¿Borrar la plantilla «Bienvenida»?');
  assert.equal(s.dialogo.busca('p').textContent, 'Desaparece para todo el equipo.');
  const botones = s.dialogo.todos('button');
  assert.equal(botones.length, 2);
  assert.equal(botones[0].textContent, 'Cancelar');
  assert.equal(botones[0].autofocus, true, 'el foco no empieza en Cancelar');
  assert.equal(botones[1].textContent, 'Borrar');
  assert.equal(s.dialogo.busca('form').method, 'dialog');
}

// Cancelar: null, y el cuadro se va.
{
  const s = abrir({titulo: '¿Borrar?'});
  s.dialogo.cerrarCon('no');
  assert.equal(await s.promesa, null);
  assert.deepEqual(s.cuadros(), [], 'el cuadro se queda en el documento después de cerrarse');
}

// Esc: el navegador cierra con returnValue vacío. Eso es cancelar, no borrar.
{
  const s = abrir({titulo: '¿Borrar?'});
  s.dialogo.cerrarCon('');
  assert.equal(await s.promesa, null, 'pulsar Esc estaría borrando');
  assert.deepEqual(s.cuadros(), []);
}

// Confirmar sin casilla: objeto, con el extra en false.
{
  const s = abrir({titulo: '¿Borrar?'});
  s.dialogo.cerrarCon('si');
  const r = await s.promesa;
  assert.ok(r, 'confirmar tiene que devolver algo que no sea null');
  assert.equal(r.extra, false);
}

// Con casilla: empieza desmarcada si no se dice otra cosa, y lo que devuelve es lo que quedó.
{
  const s = abrir({titulo: '¿Borrar a Ana?', extra: {texto: 'Borrar también la conversación'}});
  const casilla = s.dialogo.busca('input');
  assert.equal(casilla.checked, false, 'la segunda decisión viene tomada de casa');
  assert.equal(s.dialogo.busca('label').todos('span')[0].textContent, 'Borrar también la conversación');
  casilla.checked = true;
  s.dialogo.cerrarCon('si');
  const r = await s.promesa;
  assert.equal(r.extra, true);
}

// Cancelar con la casilla marcada no borra nada: null manda.
{
  const s = abrir({titulo: '¿Borrar a Ana?', extra: {texto: 'y la conversación', marcada: true}});
  assert.equal(s.dialogo.busca('input').checked, true);
  s.dialogo.cerrarCon('no');
  assert.equal(await s.promesa, null);
}

// Un nombre con HTML dentro se queda como texto.
{
  const s = abrir({titulo: '¿Borrar <img src=x onerror=alert(1)>?'});
  assert.equal(s.dialogo.busca('h2').textContent, '¿Borrar <img src=x onerror=alert(1)>?');
  assert.equal(s.dialogo.busca('h2').hijos.length, 0, 'el nombre se interpretó como HTML');
}

// Sin detalle no se pinta el párrafo vacío.
{
  const s = abrir({titulo: '¿Borrar?'});
  assert.equal(s.dialogo.busca('p'), null);
}

console.log('OK: 20 comprobaciones del cuadro de preguntar, incluidos Esc y el texto que llega de la base.');
