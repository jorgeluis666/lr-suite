// Archivar una marca de cliente: sale de la lista y queda el aviso con «Deshacer».
//
// Antes lo guardaba un window.confirm() cuyo propio texto acababa en «Se puede restaurar cuando
// quieras». Ahora no pregunta: archiva y ofrece deshacer. Lo que hay que sostener, y que a ojo en
// una pantalla no se ve:
//
//   · Archivar añade la marca a la lista, sin tocar las que ya estaban.
//   · El deshacer quita SOLO esa marca, y de la lista tal como esté al pulsarlo. Si mientras el
//     aviso estaba en pantalla alguien archivó otra marca, deshacer no se la puede llevar por
//     delante: es el fallo clásico de guardarse una copia de la lista al crear el aviso.
//   · Si Supabase no guarda, no se ofrece deshacer. Ofrecerlo sería ofrecer deshacer algo que no
//     pasó, porque guardarClientesArchivadas ya devolvió la lista a como estaba.
process.env.TZ = 'America/Lima';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

// La tanda 47 se llevó archivarMarcaDeCliente al módulo de clientes, junto con la pantalla y
// guardarClientesArchivadas. Esta prueba la sigue extrayendo con el mismo recortador, solo que del
// archivo donde ahora vive: lo que comprueba no cambió, porque el cuerpo de la función es el mismo.
const fuente = readFileSync(new URL('../src/modules/clientes/pantalla.js', import.meta.url), 'utf8');

function extraer(nombre) {
  let inicio = fuente.indexOf(`function ${nombre}(`);
  assert.notEqual(inicio, -1, `no se encontró la función ${nombre}`);
  if (fuente.slice(inicio - 6, inicio) === 'async ') inicio -= 6;
  let i = fuente.indexOf('{', fuente.indexOf('(', inicio));
  let nivel = 0;
  for (; i < fuente.length; i++) {
    if (fuente[i] === '{') nivel++;
    else if (fuente[i] === '}' && --nivel === 0) break;
  }
  return fuente.slice(inicio, i + 1);
}

// Los arrays nacidos dentro del vm son de otro realm y el deepEqual estricto los rechaza aunque
// tengan lo mismo dentro: se copian en este lado antes de comparar.
const copia = (lista) => [...lista];

function montar({guardaBien = true} = {}) {
  const contexto = {
    console,
    // El estado de clientes vive en un objeto; ver tests/estado-clientes.cjs. La función de debajo lee
    // panelClientes.archivadas, así que el ctx tiene que darle el objeto y no la variable suelta.
    panelClientes: {archivadas: ['Royal Baby']},
    guardados: [],
    avisos: [],
    async guardarClientesArchivadas(siguiente) {
      contexto.guardados.push([...siguiente]);
      if (!guardaBien) return false;
      contexto.panelClientes.archivadas = siguiente;
      return true;
    },
    ofrecerDeshacer(opciones) { contexto.avisos.push(opciones); }
  };
  vm.createContext(contexto);
  vm.runInContext(extraer('archivarMarcaDeCliente'), contexto);
  return contexto;
}

// Archiva, no toca lo que ya había, y deja un aviso que dice dónde quedó.
{
  const c = montar();
  assert.equal(await c.archivarMarcaDeCliente('Tierra Films'), true);
  assert.deepEqual(c.guardados, [['Royal Baby', 'Tierra Films']]);
  assert.equal(c.avisos.length, 1);
  assert.match(c.avisos[0].texto, /Tierra Films/);
  assert.match(c.avisos[0].texto, /Archivadas/);
  assert.equal(c.avisos[0].segundos, 10);
}

// Deshacer quita solo esa marca.
{
  const c = montar();
  await c.archivarMarcaDeCliente('Tierra Films');
  await c.avisos[0].alDeshacer();
  assert.deepEqual(c.guardados[1], ['Royal Baby']);
  assert.deepEqual(copia(c.panelClientes.archivadas), ['Royal Baby']);
}

// Y lo quita de la lista de AHORA, no de la copia de cuando salió el aviso: lo que otro archivó
// mientras el aviso estaba en pantalla se queda archivado.
{
  const c = montar();
  await c.archivarMarcaDeCliente('Tierra Films');
  c.panelClientes.archivadas = [...c.panelClientes.archivadas, 'Sumi'];
  await c.avisos[0].alDeshacer();
  assert.deepEqual(
    c.guardados[1],
    ['Royal Baby', 'Sumi'],
    'el deshacer se guardó una copia vieja de la lista y desarchivó Sumi de rebote'
  );
}

// Si Supabase no guarda, no hay nada que deshacer.
{
  const c = montar({guardaBien: false});
  assert.equal(await c.archivarMarcaDeCliente('Tierra Films'), false);
  assert.deepEqual(c.avisos, [], 'ofreció deshacer un archivado que no se guardó');
  assert.deepEqual(copia(c.panelClientes.archivadas), ['Royal Baby'], 'la lista no vuelve a como estaba');
}

console.log('OK: 12 comprobaciones de archivar una marca con «Deshacer».');
