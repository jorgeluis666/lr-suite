// La agenda guarda su estado en un objeto, no en veintiuna variables sueltas.
//
// Por qué existe: la agenda son 947 líneas que salen del index.html por solo DIEZ inyecciones —95
// líneas por inyección, la mejor proporción medida del proyecto— y estaban bloqueadas por catorce de
// estas veintiuna. Son «let» que se reasignan, así que si salieran con el módulo, la copia que el
// index recupera por desestructuración se quedaría congelada: el calendario enseñaría la semana de
// antes y no fallaría nada.
//
// Es el mismo movimiento que estado-sincronizacion, estado-tablero, estado-agentes, estado-gasto y
// estado-acrm. Ya van seis. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// La pantalla de la agenda salió a src/modules/agenda/pantalla.js, y con ella los tres casos delicados
// de abajo. Lo que se comprueba es lo mismo; solo hay que mirar los dos archivos.
const modulo = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'agenda', 'pantalla.js'), 'utf8');
const ambos = html + modulo;

const CAMPOS = ['vista', 'alta', 'altaHecha', 'resumen', 'cargado', 'cargando', 'error', 'aviso',
  'calendarioVista', 'calendarioFecha', 'eventoAbierto', 'rango', 'desde', 'fuente', 'generacion',
  'chatActivo', 'chat', 'config', 'ocupado', 'nuevaCita', 'moviendo'];

function objeto() {
  const m = html.match(/^ {6}const panelAgenda = \{[^]*?^ {6}\};/m);
  assert.ok(m, 'Ya no existe el objeto «panelAgenda»: el estado de la agenda volvió a estar suelto');
  return m[0];
}

test('el objeto existe, con sus 21 campos y su sangría', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelAgenda: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelAgenda tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  assert.ok(/^ {6}const panelAgenda = \{/m.test(html), 'panelAgenda dejó de ser const');
  const reasigna = html.split('\n')
    .filter((l) => /^ {6}panelAgenda\s*=[^=]/.test(l) || /^ {6}(?:let|var) panelAgenda\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelAgenda entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta', () => {
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (agenda[A-Z]\w*)/gm)].map((m) => m[1]);
  assert.deepStrictEqual(sueltas, [],
    `Hay estado de la agenda otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('el primer campo sigue leyendo el día de hoy al arrancar', () => {
  // calendarioFecha arranca con localDayKey(), que viene de src/core/fechas.js. Es el único valor
  // inicial de los 21 que no es un literal, y por eso el agrupador estuvo a punto de negarse: juntar
  // las variables las sube a todas al sitio de la primera, y un valor que nombre algo declarado más
  // abajo revienta al subir. Aquí es seguro porque la desestructuración de fechas.js está 16.000
  // líneas más arriba, pero conviene que quede atado: si alguien la mueve, esto avisa.
  const o = objeto();
  assert.ok(/calendarioFecha: localDayKey\(\),/.test(o),
    'calendarioFecha ya no arranca con localDayKey(): el calendario abriría en una fecha vacía');
  const destruct = html.indexOf('localDayKey,');
  const objetoEn = html.indexOf('const panelAgenda = {');
  assert.ok(destruct >= 0 && destruct < objetoEn,
    'localDayKey se recupera DESPUÉS del objeto: al arrancar lanza «before initialization»');
});

test('lo que no es la variable sigue sin tocarse', () => {
  // Tres casos que un renombrado por texto habría destrozado, y que el AST dejó en paz:
  // dos atributos del DOM y el id de un <select>. Es lo mismo que pasó con «tasks» en la quinta.
  assert.ok(/boton\.dataset\.agendaVista/.test(ambos),
    'Se tocó dataset.agendaVista, que es el atributo data-agenda-vista del botón, no la variable');
  assert.ok(/campo\.dataset\.agendaAlta/.test(ambos),
    'Se tocó dataset.agendaAlta, que es un atributo del DOM, no la variable');
  assert.ok(/id="agendaFuente"/.test(ambos) && /getElementById\("agendaFuente"\)/.test(ambos),
    'Se tocó el id del <select> agendaFuente: el filtro dejaría de encontrarse');
});

test('nadie tapa «panelAgenda» en un sitio que lo use', () => {
  const lineas = html.split('\n');
  const locales = [];
  lineas.forEach((l, i) => { if (/^\s{8,}(?:const|let|var) panelAgenda\b/.test(l)) locales.push(i); });
  for (const i of locales) {
    let fin = i;
    while (fin < lineas.length - 1 && !/^ {6}\S/.test(lineas[fin + 1])) fin += 1;
    const dentro = lineas.slice(i, fin + 1).filter((l) => /panelAgenda\.\w+/.test(l));
    assert.deepStrictEqual(dentro, [],
      `Hay un «panelAgenda» local en la línea ${i + 1} y debajo se usa: se lee el objeto equivocado`);
  }
});
