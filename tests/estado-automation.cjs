// La automatización guarda su estado en un objeto, no en seis variables sueltas.
//
// Por qué existe: son 700 líneas que salen del index.html por dieciséis inyecciones —44 por inyección—
// y las seis de aquí la tenían bloqueada. Son «let» que se reasignan, así que si salieran con el
// módulo, la copia que el index recupera por desestructuración se quedaría congelada: el panel
// enseñaría el estado de la última corrida y no fallaría nada.
//
// Es la novena agrupación: sincro, tablero, panelAgentes, panelGasto, panelAcrm, panelAgenda,
// panelFinancial, panelClientes y este. Ver MODULARIDAD.md.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// La pantalla salió a su módulo y se llevó automationLoad y automationRerun. Lo que se comprueba es lo
// mismo; solo hay que mirar los dos archivos.
const modulo = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules',
  'control-automatizacion', 'panel.js'), 'utf8');
const ambos = html + modulo;

const CAMPOS = ['status', 'statusAt', 'pollTimer', 'pollStartedAt', 'selected', 'prefs'];

function objeto() {
  const m = html.match(/^ {6}const panelAutomation = \{[^]*?^ {6}\};/m);
  assert.ok(m, 'Ya no existe «panelAutomation»: el estado de la automatización volvió a estar suelto');
  return m[0];
}

test('el objeto existe, con sus 6 campos y su sangría', () => {
  const o = objeto();
  const faltan = CAMPOS.filter((c) => !new RegExp(`^\\s*${c}:`, 'm').test(o));
  assert.deepStrictEqual(faltan, [], `Faltan campos en panelAutomation: ${faltan.join(', ')}`);
  const tiene = [...o.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  assert.strictEqual(tiene.length, CAMPOS.length,
    `panelAutomation tiene ${tiene.length} campos y se esperaban ${CAMPOS.length}`);
});

test('es const, para que nadie lo reemplace entero', () => {
  assert.ok(/^ {6}const panelAutomation = \{/m.test(html), 'panelAutomation dejó de ser const');
  const reasigna = html.split('\n').filter((l) => /^ {6}panelAutomation\s*=[^=]/.test(l)
    || /^ {6}(?:let|var) panelAutomation\b/.test(l));
  assert.deepStrictEqual(reasigna, [],
    'Alguien reasigna panelAutomation entero: las referencias de fuera verían el objeto viejo');
});

test('ninguna volvió a declararse suelta', () => {
  const sueltas = [...html.matchAll(/^ {6}(?:let|var) (automation[A-Z]\w*)/gm)].map((m) => m[1]);
  assert.deepStrictEqual(sueltas, [],
    `Hay estado de automatización otra vez suelto, y eso vuelve a bloquear su salida: ${sueltas.join(', ')}`);
});

test('prefs sigue llamando a readAutomationPrefs, que se iza', () => {
  // El caso que define esta tanda, y el espejo del de clientes. Ahí un «const» vivía EN MEDIO del
  // grupo y el objeto no podía subir por encima de él: un «const» no se iza. Aquí el objeto LLAMA a
  // readAutomationPrefs, que está declarada NUEVE LÍNEAS MÁS ABAJO, y eso vale, porque una función
  // declarada sí se iza. Misma forma de problema, veredicto contrario.
  //
  // Si alguien la convirtiera en «const readAutomationPrefs = () => {...}» dejaría de izarse y esto
  // reventaría al cargar, con el script entero muerto. Por eso se ata que sea «function».
  const o = objeto();
  assert.ok(/prefs: readAutomationPrefs\(\),/.test(o),
    'El valor inicial de «prefs» cambió: ya no lee las preferencias guardadas');
  const lineas = html.split('\n');
  const elObjeto = lineas.findIndex((l) => /^ {6}const panelAutomation = \{/.test(l));
  const laFuncion = lineas.findIndex((l) => /^ {6}function readAutomationPrefs\b/.test(l));
  assert.ok(laFuncion >= 0,
    'readAutomationPrefs dejó de ser una «function» declarada: si es const o let ya no se iza, y el '
    + 'objeto la llama antes de su línea, así que el script muere al cargar');
  assert.ok(laFuncion > elObjeto,
    'readAutomationPrefs se movió por encima del objeto: ya no prueba el izado, y la próxima vez que '
    + 'alguien la mueva abajo nadie avisará');
});

test('los dos comentarios de cola siguen pegados a su campo', () => {
  // Estos dos se perdieron la primera vez que se corrió la herramienta, y fue un fallo de verdad, no
  // del comparador: index.html es CRLF, y el «\r» del final de línea rompía el ancla «$» de la regex
  // que captura el comentario de la misma línea. Ocho agrupaciones sin enterarse, porque hasta esta
  // ninguna variable agrupada llevaba comentario de cola. Arreglado en agrupar-estado.cjs.
  const o = objeto();
  assert.ok(/status: null, \/\/ respuesta de lr_suite_automation_status/.test(o),
    'El comentario de «status» se perdió: dice de dónde sale ese dato');
  assert.ok(/statusAt: 0, \/\/ Date\.now\(\) al recibirla/.test(o),
    'El comentario de «statusAt» se perdió: explica que con eso avanza el reloj de Supabase');
});

test('las funciones automation* siguen fuera del objeto', () => {
  // Comparten prefijo con las variables y no tienen nada que ver: son el código, no el estado.
  const o = objeto();
  for (const f of ['readAutomationPrefs', 'saveAutomationPrefs', 'rerenderAutomation']) {
    assert.ok(new RegExp(`^ {6}(?:async )?(?:function|const) ${f}\\b`, 'm').test(html),
      `${f} dejó de ser una declaración de nivel superior`);
  }
  assert.ok(!/readAutomationPrefs:/.test(o), 'readAutomationPrefs acabó dentro del objeto');
});

test('automationLoad y automationRerun siguen siendo suyos', () => {
  // Estos dos ya eran objetos antes de esta tanda: quien escribió la pantalla agrupó parte del estado
  // por su cuenta. No entran en panelAutomation —no hay por qué mover lo que ya está bien— y, como son
  // «const» que se mutan, tampoco bloquean la salida del módulo. Se atan para que nadie los deshaga
  // ni los meta dentro del objeto nuevo pensando que ordena algo.
  const o = objeto();
  for (const n of ['automationLoad', 'automationRerun']) {
    // Viajaron al módulo con la pantalla y el index los recupera por desestructuración. Que eso sea
    // seguro depende de una cosa, y se ve en el propio index:
    //
    //     Object.assign(automationLoad, { started: false, checkedAt: 0, ... });
    //
    // Los MUTA, no los reasigna. La foto copia la referencia, así que los dos lados ven el mismo
    // objeto. Un «automationLoad = {...}» dejaría al index con el objeto viejo, en silencio.
    assert.ok(new RegExp(`^  const ${n} = \\{`, 'm').test(modulo),
      `${n} dejó de ser un const de nivel superior en el módulo`);
    const reasigna = ambos.split('\n')
      .filter((l) => new RegExp(`(?<![.\\w$])${n}\\s*=[^=]`).test(l))
      .filter((l) => !/^\s*(?:\/\/|const |let |var )/.test(l));
    assert.deepStrictEqual(reasigna, [],
      `Alguien reasigna ${n} entero: la copia del index se queda con el objeto viejo`);
    assert.ok(new RegExp(`Object\\.assign\\(${n}`).test(ambos),
      `Ya nadie muta ${n} con Object.assign: si ahora se reemplaza, el index no lo verá`);
  }
  assert.ok(/^        automationToolbar, automationSectionHtml, automationLoad,$/m.test(html),
    'El index dejó de recuperar automationLoad del módulo');
  assert.ok(!/^\s*(?:load|rerun):/m.test(o),
    'automationLoad o automationRerun acabaron dentro de panelAutomation');
});

test('nadie tapa «panelAutomation» en un sitio que lo use', () => {
  const locales = [];
  html.split('\n').forEach((l, i) => {
    if (/^\s{8,}(?:const|let|var) panelAutomation\b/.test(l)) locales.push(i + 1);
  });
  assert.deepStrictEqual(locales, [],
    'Hay un panelAutomation local tapando al de arriba: dentro de esa función el estado es otro');
});
