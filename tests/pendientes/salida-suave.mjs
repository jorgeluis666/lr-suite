// salirSuave(): lo que se va se apaga antes de irse.
//
// Es la pieza que faltaba de la salida suave. Las listas de la Suite se repintan enteras, así que
// una fila no se quita: desaparece cuando se vuelve a dibujar la lista sin ella. Para que no se
// evapore de golpe, primero se desvanece y después se repinta, y eso hay que esperarlo.
//
// Lo que esta prueba sostiene:
//
//   · Quien pide menos movimiento no espera nada: ni clase, ni temporizador, ni 150 ms de retraso
//     entre pulsar y ver el resultado. Es un ajuste de accesibilidad, no un gusto.
//   · Quien no lo pide ve la clase puesta, y la promesa no se cumple hasta que pasa el tiempo: si
//     se cumpliera antes, la lista se repintaría con la fila a medio apagar y no se vería nada.
//   · Sin elemento no se rompe. Pasa: la tarjeta puede no estar si la lista se repintó por otra
//     razón entre el clic y esta llamada.
//   · Y se espera con un temporizador, no con animationend. Si el elemento está oculto o ya salió
//     del documento, animationend no llega nunca y lo que se estaba borrando se quedaría a medias
//     para siempre; el temporizador siempre vuelve.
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

// El mundo: un reloj que no corre solo y un navegador que dice si se pide menos movimiento.
function montar({menosMovimiento = false, conMatchMedia = true} = {}) {
  const relojes = [];
  const contexto = {
    console,
    Promise,
    window: {
      setTimeout(fn, ms) { relojes.push({fn, ms}); return relojes.length; },
      ...(conMatchMedia ? {matchMedia: (consulta) => ({matches: menosMovimiento && /reduce/.test(consulta)})} : {})
    }
  };
  vm.createContext(contexto);

  ponerTablero(contexto);
  vm.runInContext(extraer('salirSuave'), contexto);
  const correrRelojes = () => {
    const pendientes = relojes.splice(0, relojes.length);
    pendientes.forEach(({fn}) => fn());
  };
  return {...contexto, relojes, correrRelojes};
}

const elemento = () => {
  const clases = [];
  return {clases, classList: {add: (clase) => clases.push(clase)}};
};

// Lo normal: se pone la clase y la promesa espera.
{
  const s = montar();
  const fila = elemento();
  let cumplida = false;
  const promesa = s.salirSuave(fila).then(() => { cumplida = true; });
  assert.deepEqual(fila.clases, ['saliendo'], 'la fila no se marcó como que se va');
  assert.equal(s.relojes.length, 1, 'no se programó la espera');
  assert.equal(s.relojes[0].ms, 150, 'el retraso por omisión cambió');
  await Promise.resolve();
  assert.equal(cumplida, false, 'la promesa se cumplió antes de la animación: la fila se iría de golpe');
  s.correrRelojes();
  await promesa;
  assert.equal(cumplida, true);
}

// Se puede pedir otro tiempo.
{
  const s = montar();
  void s.salirSuave(elemento(), {ms: 40});
  assert.equal(s.relojes[0].ms, 40);
}

// Menos movimiento: ni clase ni espera, y vuelve en el acto.
{
  const s = montar({menosMovimiento: true});
  const fila = elemento();
  await s.salirSuave(fila);
  assert.deepEqual(fila.clases, [], 'se animó la salida aunque el sistema pide menos movimiento');
  assert.equal(s.relojes.length, 0, 'se hizo esperar 150 ms a quien pidió menos movimiento');
}

// Sin elemento: vuelve y no revienta.
{
  const s = montar();
  await s.salirSuave(null);
  await s.salirSuave(undefined);
  assert.equal(s.relojes.length, 0);
}

// Un navegador sin matchMedia sigue funcionando: la salida se anima y no se cae.
{
  const s = montar({conMatchMedia: false});
  const fila = elemento();
  const promesa = s.salirSuave(fila);
  assert.deepEqual(fila.clases, ['saliendo']);
  s.correrRelojes();
  await promesa;
}

// En el archivo: los seis sitios que quitan algo de una lista pasan por aquí. Si alguien llama
// directo a completeTask o a deleteTask desde un clic, la tarjeta vuelve a desaparecer de golpe.
{
  const usos = [...html.matchAll(/salirSuave\(/g)].length;
  assert.ok(usos >= 7, `salirSuave se usa en ${usos - 1} sitios; se esperaban al menos 6 más su definición`);
  assert.ok(
    !/addEventListener\("click", \(\) => (completeTask|deleteTask)\(/.test(html),
    'hay un botón que cierra un pendiente sin apagar su tarjeta antes'
  );
}

console.log('OK: 15 comprobaciones de la salida suave, incluido que no se hace esperar a quien pide menos movimiento.');
