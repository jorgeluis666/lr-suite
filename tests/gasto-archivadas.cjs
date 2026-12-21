// Una marca archivada en Clientes no pide presupuesto en el panel del gasto.
//
// Por qué existe: hasta la cuadragésima tanda, «gastoMarcaArchivada» vivía en el index.html y
// llegaba inyectada, porque leía «clientesArchivadas», un «let» que el index reasignaba. Esa
// variable dejó de existir —hoy es «panelClientes.archivadas», un campo de un objeto «const»— así
// que la función se fue con el módulo y lo que llega es el objeto, por referencia.
//
// Lo que se comprueba aquí es el COMPORTAMIENTO, no la implementación: que archivar una marca la
// saca de la lista de «solo presupuesto» y que desarchivarla la devuelve, sin volver a configurar.
// Eso último es lo que prueba que la referencia funciona: el módulo lee la lista de verdad en cada
// llamada, no una copia del momento de configurar.
//
// La prueba del «|| []» va aparte y es deliberada: en la tanda anterior una mordida igual se escapó
// —nadie vigilaba la tolerancia del adaptador de identidad.js— y no se descubrió hasta morder.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const gasto = require(path.join(__dirname, '..', 'src', 'modules', 'alertas-gasto', 'gasto-panel.js'));

const MES = '2026-12';
const CUENTA = {id: 'cta-1', nombre: 'Cuenta de Prueba', plataforma: 'google', moneda: 'PEN'};

// El panel con una cuenta cuya marca está fijada a mano, para no depender de gastoMarcaSugerida.
function montar(archivadas) {
  const panelClientes = {archivadas};
  gasto.configurar({
    panelClientes,
    panelGasto: {datos: {cuentas: {'cta-1': {marca: 'Marca Prueba', presupuestos: {[MES]: 1000}}}}},
  });
  return panelClientes;
}

const informes = {[MES]: {cuentas: [CUENTA]}};
const ausentes = () => gasto.gastoAusentes(informes, [], MES).map((f) => f.marca);

test('una marca archivada no pide presupuesto', () => {
  montar([]);
  assert.deepEqual(ausentes(), ['Marca Prueba'], 'sin archivar debe pedir presupuesto');
  montar(['Marca Prueba']);
  assert.deepEqual(ausentes(), [], 'archivada no debe pedirlo');
});

test('archivar y desarchivar se nota sin volver a configurar', () => {
  // Lo que de verdad prueba la referencia: se cambia el CAMPO del objeto que ya se le pasó, igual
  // que hacen los tres sitios del index.html, y el módulo lo ve en la siguiente llamada.
  const panelClientes = montar([]);
  assert.deepEqual(ausentes(), ['Marca Prueba']);
  panelClientes.archivadas = ['Marca Prueba'];
  assert.deepEqual(ausentes(), [], 'el módulo debe leer la lista de verdad, no una copia');
  panelClientes.archivadas = [];
  assert.deepEqual(ausentes(), ['Marca Prueba'], 'y desarchivar la devuelve');
});

test('sin la lista no se cae: es como no tener ninguna archivada', () => {
  // Si el index no configuró todavía, o si falta el archivo que declara panelClientes, el hueco del
  // módulo está vacío y «panelClientes.archivadas» es undefined. El «|| []» es lo que sostiene esto,
  // y es justo la clase de línea que se borra sin querer.
  gasto.configurar({
    panelClientes: {},
    panelGasto: {datos: {cuentas: {'cta-1': {marca: 'Marca Prueba', presupuestos: {[MES]: 1000}}}}},
  });
  assert.doesNotThrow(() => ausentes(), 'no debe reventar sin la lista');
  assert.deepEqual(ausentes(), ['Marca Prueba'], 'sin lista, ninguna marca está archivada');
});

test('la comparación es exacta: una marca parecida no se archiva sola', () => {
  // includes() sobre la lista compara textos completos. Si algún día alguien lo cambia por una
  // búsqueda laxa, archivar «Marca» dejaría fuera también a «Marca Prueba».
  montar(['Marca']);
  assert.deepEqual(ausentes(), ['Marca Prueba'], 'archivar «Marca» no debe tocar a «Marca Prueba»');
});
