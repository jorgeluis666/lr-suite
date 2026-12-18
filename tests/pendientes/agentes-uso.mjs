// El módulo «Agentes IA»: el tablero de lo que gastan los agentes en API y tokens.
//
// Lo que se comprueba aquí es lo que no se ve abriendo la pantalla una vez:
//   · Que «Gasto del mes» sume solo los días del mes en curso. La serie que llega son los últimos
//     N días, así que a final de mes trae días del anterior: sumarlos todos daría un mes inflado
//     justo cuando alguien mira para decidir si el gasto se le está yendo.
//   · Que la tira de días deje hueco en los días sin gasto. Sin el hueco, tres días seguidos sin
//     hablar con ningún agente se leen como tres días juntos de trabajo.
//   · Que el modelo y el esfuerzo que se enseñan sean los de la última llamada, no lo que diga la
//     ficha: el modelo se cambia por secreto y el tablero tiene que delatar el cambio.
//   · Que lo que viene de la base se escape. El nombre de usuario sale de una fila, y una fila es
//     dato, no HTML.
//   · Que el navegador NO lea la tabla de uso: solo el resumen ya sumado. Bajar una fila por
//     llamada cada vez que alguien abre el módulo es egress pagado por nada.
process.env.TZ = 'America/Lima';
import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {ponerTablero} from './tablero-de-prueba.mjs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  // El núcleo salió del index.html a src/core/; extraer() y constante() lo buscan ahí también,
  // así que la siguiente pieza que salga no obliga a volver a tocar este archivo. Ver MODULARIDAD.md.
  + readdirSync(new URL('../../src/core/', import.meta.url))
    .map((f) => readFileSync(new URL(`../../src/core/${f}`, import.meta.url), 'utf8')).join('\n')
    // Y las piezas de Pendientes que ya salieron a su propia carpeta, por lo mismo.
    + readdirSync(new URL('../../src/modules/lista-pendientes/', import.meta.url))
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(new URL(`../../src/modules/lista-pendientes/${f}`, import.meta.url), 'utf8'))
      .join('\n');

function extraer(nombre) {
  let inicio = html.indexOf(`function ${nombre}(`);
  assert.notEqual(inicio, -1, `no se encontró la función ${nombre}`);
  if (html.slice(inicio - 6, inicio) === 'async ') inicio -= 6;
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

// Un const que es un objeto de varias líneas (AGENTES_NOMBRES): se lee del archivo en vez de
// copiarlo aquí, para que los nombres que se prueban sean los que de verdad se pintan.
function objeto(nombre) {
  const inicio = html.indexOf(`const ${nombre} = {`);
  assert.notEqual(inicio, -1, `no se encontró el objeto ${nombre}`);
  let i = html.indexOf('{', inicio);
  let nivel = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') nivel++;
    else if (html[i] === '}' && --nivel === 0) break;
  }
  return `${html.slice(inicio, i + 1)};`;
}

function linea(nombre) {
  const encontrada = html.match(new RegExp(`\\n\\s*const ${nombre} = [^\\n]+`));
  assert.ok(encontrada, `no se encontró la constante ${nombre}`);
  return encontrada[0].trim();
}

const contexto = {
  // Las piezas comunes de la Suite que usan estas funciones. Se definen aquí con el mismo
  // comportamiento que en la app: lo que prueba este archivo es el módulo, no el formateador.
  escapeHtml: (valor = '') =>
    String(valor).replace(/[&<>"']/g, (caracter) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'})[caracter]),
  fmtNumber: (valor) => new Intl.NumberFormat('es-PE', {maximumFractionDigits: 0}).format(valor),
  fmtDateTime: (valor) => String(valor),
  state: {active: 'agentes'}
};
vm.createContext(contexto);

ponerTablero(contexto);

vm.runInContext(
  [
    linea('SHEET_MONTH_NAMES'),
    objeto('AGENTES_NOMBRES'),
    objeto('AGENTES_FOTOS'),
    // panelAgentes.ocupado es la fila que está esperando respuesta del servidor:
    // agentesFilaHtml lo consulta para deshabilitar su interruptor mientras tanto. Desde que la
    // pantalla guarda su estado en un objeto, basta con uno: los campos que falten salen
      // undefined, igual que antes salían las variables que no se declaraban aquí.
    'const panelAgentes = {dias: 30, panel: null, ocupado: null};',
    extraer('monthLabelFor'),
    extraer('badgeTone'),
    extraer('badge'),
    extraer('agentesUsd'),
    extraer('agentesRotulo'),
    extraer('agentesNombre'),
    extraer('agentesDelMes'),
    extraer('agentesCorto'),
    extraer('agentesResumenHtml'),
    extraer('agentesAlertas'),
    extraer('agentesRayitaHtml'),
    extraer('agentesFilaHtml'),
    extraer('agentesListaHtml'),
    extraer('agentesPorPersonaHtml'),
    extraer('agentesPorDiaHtml')
  ].join('\n\n'),
  contexto
);

// Un resumen como el que devuelve lr_suite_agente_uso_resumen: 30 días que cruzan el cambio de
// mes, con dos días sin nada en medio.
const datos = {
  dias: 30,
  desde: '2026-10-13',
  hoy: '2026-11-11',
  total: {llamadas: 46, entrada: 900000, salida: 30000, cache_lee: 0, cache_escribe: 0, busquedas: 7, codigo: 2, costo: 2.1},
  // El catálogo con el gasto de cada agente pegado. «reglas» tiene en su ficha un modelo y está
  // corriendo con otro: es el caso que el tablero tiene que delatar.
  agentes: [
    {clave: 'pendientes', nombre: 'Pendientes', rol: 'Resumen diario', activo: true, sin_ficha: false,
     donde: 'Edge Function', funcion: 'resumen-persona', modelo: 'claude-sonnet-5-5', modelo_real: 'claude-sonnet-5-5',
     esfuerzo: 'low', tiene_marco: true, recursos_activos: 2, caracteres: 1200, ultimo: '2026-11-11T09:00:00Z',
     llamadas: 30, entrada: 700000, salida: 20000, cache_lee: 0, busquedas: 7, codigo: 2, costo: 1.6,
     costo_reciente: 1, costo_previo: 0.6, por_dia: [{dia: '2026-11-11', llamadas: 16, costo: 0.6}]},
    // La transcripción de notas de voz. Desde que la tarifa de Gemini está en la tabla de precios
    // (9/12/2026), una fila así —cuatro llamadas y costo cero— ya no es lo normal: es la señal de
    // que el proveedor no devolvió el consumo. Se deja tal cual a propósito, porque es justo el caso
    // que el tablero tiene que delatar en vez de dejar que se lea como «esto fue gratis».
    {clave: 'voz', nombre: 'Notas de voz a texto', activo: true, sin_ficha: false,
     donde: 'WhatsApp', funcion: 'whatsapp', modelo: 'gemini-3.5-transcribe', modelo_real: 'gemini-3.5-transcribe',
     esfuerzo: null, tiene_marco: false, recursos_activos: 0, caracteres: 0, ultimo: '2026-11-11T08:00:00Z',
     llamadas: 4, entrada: 0, salida: 0, cache_lee: 0, busquedas: 0, codigo: 0, costo: 0,
     costo_reciente: 0, costo_previo: 0, por_dia: []},
    {clave: 'reglas', nombre: 'Análisis de reglas', activo: true, sin_ficha: false,
     donde: 'Edge Function', funcion: 'reglas', modelo: 'claude-sonnet-5-5', modelo_real: 'claude-opus-5-5',
     esfuerzo: null, tiene_marco: false, recursos_activos: 0, caracteres: 0, ultimo: '2026-11-10T09:00:00Z',
     llamadas: 2, entrada: 60000, salida: 4000, cache_lee: 0, busquedas: 0, codigo: 0, costo: 0.32,
     costo_reciente: 0.1, costo_previo: 0.22, por_dia: []}
  ],
  por_persona: [
    {usuario: 'jorgeluis@limaretail.com', llamadas: 40, costo: 1.9},
    {usuario: '<img src=x onerror=alert(1)>', llamadas: 6, costo: 0.2}
  ],
  por_dia: [
    {dia: '2026-10-30', llamadas: 10, costo: 0.5},
    {dia: '2026-11-02', llamadas: 20, costo: 1.0},
    {dia: '2026-11-11', llamadas: 16, costo: 0.6}
  ]
};

// ── El mes en curso no se come los días del mes anterior ───────────────────
const mes = contexto.agentesDelMes(datos);
assert.equal(mes.mes, '2026-11');
assert.equal(
  Number(mes.costo.toFixed(2)),
  1.6,
  'el gasto del mes tiene que dejar fuera el 30 de octubre'
);
assert.equal(mes.llamadas, 36, 'las llamadas del mes son solo las de noviembre');
assert.equal(mes.hoy.costo, 0.6, 'el día de hoy sale de la serie, no de otra cuenta');

const resumen = contexto.agentesResumenHtml(datos);
assert.ok(resumen.includes('$1.6000'), `«Gasto del mes» tendría que decir $1.6000:\n${resumen}`);
assert.ok(resumen.includes('$0.6000'), 'tiene que salir el gasto de hoy');
// 2.1 / 46 llamadas = 0.0457 por llamada. A dos decimales esto sería «$0.05» y a cero, «$0».
assert.ok(resumen.includes('$0.0457'), 'el costo medio por llamada se lee con cuatro decimales');

// ── El modelo que se enseña es el que corrió ───────────────────────────────
const lista = contexto.agentesListaHtml(datos);
assert.ok(lista.includes('claude-sonnet-5-5'), 'el modelo del agente sale de su última llamada');
assert.ok(lista.includes('claude-opus-5-5'), 'un agente con otro modelo tiene que delatarse');
assert.ok(lista.includes('Modelo cambiado'), 'y si no es el de su ficha, el tablero lo avisa');

// ── Un costo en cero que no significa gratis ───────────────────────────────
// Hasta el 9/12/2026 este aviso decía «Costo sin tarifa» y solo miraba la clave «voz», porque Gemini
// no estaba en la tabla de precios y su costo se anotaba en cero adrede. Con la tarifa puesta, ese
// aviso sería falso, y un panel que avisa de un problema resuelto gasta la credibilidad de todos sus
// avisos.
//
// Lo que queda por avisar es el caso que el cálculo hace posible: hubo llamadas y el costo salió
// cero. Con tarifa, eso solo pasa si el proveedor no devolvió el consumo, y entonces ese cero es
// indistinguible de una llamada baratísima.
assert.ok(lista.includes('Costo incompleto'), 'una fila con llamadas y sin costo avisa de que su cero no es gratis');
// Comparado campo por campo: el array viene de dentro del vm y no comparte prototipo con los de
// aquí, así que un deepStrictEqual falla aunque el contenido sea idéntico.
const sinCosto = {clave: 'voz', activo: true, sin_ficha: false, llamadas: 4, costo_reciente: 0, costo_previo: 0};
const avisoVoz = contexto.agentesAlertas(sinCosto).at(-1);
assert.equal(avisoVoz[0], 'Costo incompleto', 'el aviso va al final, después de «Al día»');
assert.equal(avisoVoz[1], '', 'en tono neutro: no es una avería, es una cifra que no se lee igual');

// Y esto es lo que cambió de fondo: el aviso ya no es de un agente ni de un proveedor. Le puede
// pasar a cualquiera, así que mira la cifra y no el nombre. Si alguien vuelve a atarlo a «voz»,
// esta aserción se cae.
assert.equal(
  contexto.agentesAlertas({clave: 'pendientes', activo: true, sin_ficha: false, llamadas: 30, costo_reciente: 0, costo_previo: 0}).at(-1)[0],
  'Costo incompleto',
  'un agente de Claude con llamadas y sin costo tiene el mismo problema y el mismo aviso',
);

// Y al contrario, que es lo que antes no se podía comprobar: una fila de voz con su costo calculado
// NO lleva aviso. Mientras el cero era deliberado, esta comprobación no existía.
assert.ok(
  contexto.agentesAlertas({clave: 'voz', activo: true, sin_ficha: false, llamadas: 4, costo_reciente: 0.004, costo_previo: 0.002})
    .every(([texto]) => texto !== 'Costo incompleto'),
  'con la tarifa puesta, una nota de voz con costo real es una fila normal',
);
assert.ok(
  contexto.agentesAlertas({clave: 'voz', activo: true, sin_ficha: false, llamadas: 0})
    .every(([texto]) => texto !== 'Costo incompleto'),
  'sin llamadas no hay nada que aclarar'
);

// Y la nota del panel: ahora dice que las notas de voz SÍ entran, y de dónde salen las cifras.
assert.ok(lista.includes('también'), 'la nota del panel dice que el costo incluye las notas de voz');
assert.ok(lista.includes('no de la factura'),
  'y que son listas de precios publicadas: sirven para comparar agentes, no para cuadrar el cobro');
assert.ok(!lista.includes('Costo sin tarifa'), 'y ya no queda rastro del aviso viejo');
assert.ok(lista.includes('esfuerzo low'), 'el esfuerzo de la última llamada también se ve');
assert.ok(lista.includes('Pendientes') && lista.includes('Análisis de reglas'), 'cada agente con su nombre de la agencia');

// ── Cada uno es «Agente algo», con su dibujo y sin la raya de los días en blanco ───────────
assert.ok(
  lista.includes('>Agente Pendientes<') && lista.includes('>Agente Análisis de reglas<'),
  `en la lista todos se llaman «Agente algo»:\n${lista}`
);
assert.ok(
  lista.includes('assets/agentes/pendientes.png'),
  'el agente que ya tiene dibujo lo lleva en su fila'
);
// «reglas» no gastó nada en el periodo: ni barras ni pie, que era la raya ploma de lado a lado.
assert.equal(
  (lista.match(/class="agentes-fila-foto"/g) || []).length,
  3,
  'el hueco del dibujo se reserva en los tres, también en los dos que todavía no tienen uno'
);
assert.equal(
  (lista.match(/class="agentes-fila-pie"/g) || []).length,
  1,
  'un agente sin gasto en el periodo no dibuja tira ni pie'
);
assert.equal(
  contexto.agentesRayitaHtml([], datos),
  '',
  'sin un solo día con gasto no hay tira que pintar'
);
assert.ok(
  /ejecuci[óo]n de c[óo]digo/i.test(lista),
  'la nota tiene que decir que la ejecución de código no está sumada en el costo'
);

// ── Lo que viene de la base es dato, no HTML ───────────────────────────────
const porPersona = contexto.agentesPorPersonaHtml(datos);
assert.ok(!porPersona.includes('<img src=x'), 'el nombre de usuario tiene que ir escapado');
assert.ok(porPersona.includes('&lt;img src=x'), 'y escapado de verdad, no borrado');

// ── La tira de días deja hueco donde no hubo gasto ─────────────────────────
const porDia = contexto.agentesPorDiaHtml(datos);
const columnas = porDia.match(/class="agentes-dia [^"]*"/g) || [];
const vacias = porDia.match(/class="agentes-dia vacio"/g) || [];
assert.equal(columnas.length, 30, 'la tira tiene una columna por día del periodo');
assert.equal(vacias.length, 27, 'los 27 días sin gasto van en gris, no desaparecen');
assert.ok(porDia.includes('height:100%'), 'el día más caro llega al techo de la tira');

// Un periodo entero sin una sola llamada no pinta una tira vacía: no hay nada que mirar.
assert.equal(
  contexto.agentesPorDiaHtml({dias: 30, hoy: '2026-11-11', por_dia: []}),
  '',
  'sin gasto no hay gráfico'
);

// ── El navegador no baja el detalle ────────────────────────────────────────
assert.ok(
  !html.includes('lr_suite_agente_uso"') && !html.includes("lr_suite_agente_uso'"),
  'el index.html no puede leer la tabla de uso: para eso está el resumen'
);
assert.ok(
  html.includes('lr_suite_agentes_panel'),
  'el módulo lee el panel ya sumado por Postgres: catálogo y gasto en una sola llamada'
);

console.log('ok · agentes-uso');
