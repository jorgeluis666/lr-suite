// El aviso por correo de los pedidos de la Agenda que llevan días abiertos.
// Lo que se prueba: el corte de un día (lo de hoy no avisa), el orden, lo que dice el correo, que la
// corrida quede anotada en el Control de Automatización sin que anotarla pueda tumbar el envío y —lo
// que más importa— que el registro público del workflow no lleve teléfonos ni textos de clientes.
// Ver scripts/correo/agenda-pedidos.mjs, supabase/migrations/20261208220000_agenda_pedidos_correo.sql
// y supabase/migrations/20261208234500_correo_agenda_pedidos_control.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  DIAS_AVISO, DIAS_GRAVE, diasAbierto, clasificar, armarCorreo, anotaCorrida, anotarCorrida,
} from '../../scripts/correo/agenda-pedidos.mjs';

const PIEZA = 'correo-agenda-pedidos';
const leerRepo = relativo => fs.readFileSync(fileURLToPath(new URL(`../../${relativo}`, import.meta.url)), 'utf8');

const SCRIPT = fileURLToPath(new URL('../../scripts/correo/agenda-pedidos.mjs', import.meta.url));
const AHORA = '2026-12-08T14:00:00.000Z'; // 9 a. m. de Lima
const hace = horas => new Date(Date.parse(AHORA) - horas * 3600000).toISOString();

// Un teléfono y un texto inventados, pero con la forma de los de verdad: si alguno aparece en la
// salida del script, el registro público de GitHub Actions estaría publicando datos de clientes.
const TELEFONO = '51987654321';
const DETALLE = 'pide mover la llamada al viernes a las 12:00 p. m.';

const pedidos = [
  { id: 1, tipo: 'otro', detalle: 'pide hablar con un ejecutivo', creado_at: hace(24 * 7), wa_id: TELEFONO, nombre: 'Marcela Prueba', chat: 'bot' },
  { id: 2, tipo: 'reprogramar', detalle: DETALLE, creado_at: hace(26), wa_id: '51900000002', nombre: null, chat: 'humano' },
  { id: 3, tipo: 'consulta', detalle: 'pregunta por el precio', creado_at: hace(4), wa_id: '51900000003', nombre: 'Hoy Mismo', chat: 'bot' },
];

test('un pedido no avisa hasta que cumple un día entero', () => {
  assert.equal(DIAS_AVISO, 1);
  assert.equal(diasAbierto(hace(4), AHORA), 0);
  assert.equal(diasAbierto(hace(23), AHORA), 0, 'a las 23 horas todavía es su día');
  assert.equal(diasAbierto(hace(24), AHORA), 1);
  assert.equal(diasAbierto(hace(24 * 7), AHORA), 7);

  const { avisar, recientes } = clasificar(pedidos, AHORA);
  assert.deepEqual(avisar.map(p => p.id), [1, 2], 'el de hace 4 horas no entra; el más viejo va primero');
  assert.equal(recientes, 1);
});

test('sin pedidos abiertos no hay nada que avisar', () => {
  assert.deepEqual(clasificar([], AHORA), { avisar: [], recientes: 0 });
  assert.deepEqual(clasificar(null, AHORA), { avisar: [], recientes: 0 });
  assert.deepEqual(clasificar([{ id: 9, tipo: 'otro' }], AHORA), { avisar: [], recientes: 0 }, 'una fila sin fecha no cuenta');
});

test('el correo dice quién espera, desde cuándo y qué pidió', () => {
  const { avisar, recientes } = clasificar(pedidos, AHORA);
  const { asunto, html, graves } = armarCorreo({ avisar, recientes, ahora: AHORA });

  assert.match(asunto, /2 pedidos de la Agenda sin atender/);
  assert.match(asunto, /el más viejo lleva 7 días/);
  assert.equal(graves, 1, `solo el de 7 días pasa de ${DIAS_GRAVE}; el de 26 horas lleva 1`);

  assert.match(html, /Marcela Prueba/);
  assert.ok(html.includes(`+${TELEFONO}`), 'el teléfono va en el correo: es con lo que se busca el chat');
  assert.match(html, /pide hablar con un ejecutivo/);
  assert.match(html, /Quiere mover su cita/, 'el tipo se dice como lo diría una persona');
  assert.match(html, /Ya la atiende una persona/, 'el chat que pasó a humano se marca');
  assert.match(html, /de las últimas 24 horas/, 'el que no cumplió el día se menciona, sin detalle');
  assert.match(html, /Agenda → Chats/, 'dice dónde cerrarlo');
  assert.ok(!html.includes('pregunta por el precio'), 'el pedido de hoy no se detalla');
});

test('con un solo pedido el correo habla en singular', () => {
  const { avisar, recientes } = clasificar([{ ...pedidos[1], creado_at: hace(25) }], AHORA);
  const { asunto, html, graves } = armarCorreo({ avisar, recientes, ahora: AHORA });
  assert.match(asunto, /Un pedido de la Agenda sin atender · el más viejo lleva 1 día$/);
  assert.match(html, /Un pedido lleva 1 día esperando/);
  assert.equal(graves, 0);
});

// Lo de verdad: correr el script como lo corre el workflow. Confirma el guion de import.meta.url
// (que importarlo en esta prueba no dispare un envío) y, sobre todo, que en la salida no haya datos.
function correr(datos, extra = [], env = {}) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'lr-pedidos-'));
  const archivo = path.join(carpeta, 'datos.json');
  fs.writeFileSync(archivo, JSON.stringify(datos), 'utf8');
  try {
    return {
      salida: execFileSync(process.execPath, [SCRIPT, '--datos', archivo, ...extra], {
        encoding: 'utf8',
        env: { ...process.env, ...env },
      }),
    };
  } finally {
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
}

test('el registro del workflow lleva cuentas, nunca datos de clientes', () => {
  const { salida } = correr({ pedidos, destinatarios: [{ nombre: 'Equipo', email: 'equipo@example.test' }], ahora: AHORA }, ['--dry-run']);

  assert.match(salida, /Abiertos\s+: 3 \(2 de 1\+ día · 1 sin cumplir el día\)/);
  assert.match(salida, /Más viejo\s+: 7 días/);
  assert.match(salida, /\[DRY-RUN\]/);

  // El registro de GitHub Actions es público.
  assert.ok(!salida.includes(TELEFONO), 'no se imprime ningún teléfono');
  assert.ok(!salida.includes(DETALLE), 'no se imprime el texto de un pedido');
  assert.ok(!salida.includes('Marcela Prueba'), 'no se imprime el nombre de nadie');
  assert.ok(!salida.includes('equipo@example.test'), 'ni los correos del equipo');
  assert.match(salida, /Para\s+: 1 correo/);
});

test('si ningún pedido llegó al día, el script no manda nada', () => {
  const { salida } = correr({ pedidos: [pedidos[2]], destinatarios: [{ email: 'equipo@example.test' }], ahora: AHORA });
  assert.match(salida, /no se envía nada/);
  assert.ok(!salida.includes('[DRY-RUN]'), 'sale antes de armar el correo');
});

test('la vista previa escribe el correo entero', () => {
  const salidaHtml = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lr-vista-')), 'correo.html');
  correr({ pedidos, destinatarios: [], ahora: AHORA }, ['--preview', salidaHtml]);
  const html = fs.readFileSync(salidaHtml, 'utf8');
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /suite\.limaretail\.com/);
  fs.rmSync(path.dirname(salidaHtml), { recursive: true, force: true });
});

// ── El Control de Automatización ──────────────────────────────
// La pieza «correo-agenda-pedidos» es la tercera de la etapa 'correos'. Sin ella, el correo podía
// dejar de salir y nadie se enteraba salvo mirando GitHub Actions.

// Deja a mano un fetch de mentira y recoge lo que se le pidió. Devuelve lo que se le diga y, si se
// le pasa un Error, lo lanza: así se prueba también el camino en que la red falla.
async function conFetch(respuesta, accion) {
  const fetchOriginal = global.fetch;
  const warnOriginal = console.warn;
  const claveOriginal = process.env.LR_GASTO_CLAVE;
  const llamadas = [];
  const avisos = [];
  global.fetch = async (url, opciones) => {
    llamadas.push({ url: String(url), cuerpo: JSON.parse(opciones.body) });
    if (respuesta instanceof Error) throw respuesta;
    return { ok: respuesta.ok, status: respuesta.status, json: async () => respuesta.cuerpo ?? null };
  };
  console.warn = mensaje => avisos.push(String(mensaje));
  process.env.LR_GASTO_CLAVE = 'clave-de-prueba';
  try {
    return { resultado: await accion(), llamadas, avisos };
  } finally {
    global.fetch = fetchOriginal;
    console.warn = warnOriginal;
    if (claveOriginal === undefined) delete process.env.LR_GASTO_CLAVE;
    else process.env.LR_GASTO_CLAVE = claveOriginal;
  }
}

test('la corrida se anota en la pieza del correo de pedidos, con su clave y su inicio', async () => {
  const { resultado, llamadas } = await conFetch({ ok: true, status: 200 }, () =>
    anotarCorrida('ok', { enviados: 2, pedidos: 2 }));

  assert.equal(resultado, 'anotada');
  assert.equal(llamadas.length, 1);
  assert.match(llamadas[0].url, /\/rest\/v1\/rpc\/lr_suite_correo_anotar$/);
  const cuerpo = llamadas[0].cuerpo;
  assert.equal(cuerpo.p_pieza, PIEZA);
  assert.equal(cuerpo.p_estado, 'ok');
  assert.equal(cuerpo.p_clave, 'clave-de-prueba', 'la misma clave con la que pidió los datos');
  assert.deepEqual(cuerpo.p_detalle, { enviados: 2, pedidos: 2 });
  assert.equal(cuerpo.p_error, null);
  assert.ok(!Number.isNaN(Date.parse(cuerpo.p_desde)), 'p_desde es cuándo arrancó el script');
});

test('un día sin pedidos viejos se anota como corrida correcta, no como fallo', async () => {
  // El script no manda correo esos días y eso es lo que tiene que hacer: si fuera «error», el
  // tablero estaría en rojo casi todos los días y el equipo dejaría de mirarlo.
  const { llamadas } = await conFetch({ ok: true, status: 200 }, () =>
    anotarCorrida('ok', { enviados: 0, pedidos: 0 }));
  assert.equal(llamadas[0].cuerpo.p_estado, 'ok');
  assert.deepEqual(llamadas[0].cuerpo.p_detalle, { enviados: 0, pedidos: 0 });
});

test('un envío caído se anota con su error', async () => {
  const { llamadas } = await conFetch({ ok: true, status: 200 }, () =>
    anotarCorrida('error', {}, 'faltan SMTP_HOST (correo del hosting)'));
  assert.equal(llamadas[0].cuerpo.p_estado, 'error');
  assert.match(llamadas[0].cuerpo.p_error, /SMTP_HOST/);
});

test('no poder anotar no tumba nada: se avisa y se sigue', async () => {
  const caida = await conFetch({ ok: false, status: 404, cuerpo: { message: 'function does not exist' } }, () =>
    anotarCorrida('ok', { enviados: 1 }));
  assert.equal(caida.resultado, 'fallo', 'el Control sin instalar no es un problema del correo');
  assert.equal(caida.avisos.length, 1);
  assert.match(caida.avisos[0], /No se anotó la corrida/);

  const sinRed = await conFetch(new Error('fetch failed'), () => anotarCorrida('ok', {}));
  assert.equal(sinRed.resultado, 'fallo', 'tampoco se propaga el error de red');
  assert.match(sinRed.avisos[0], /No se anotó la corrida/);
});

test('una prueba no se anota como corrida del correo diario', () => {
  assert.equal(anotaCorrida({}), true, 'la corrida de verdad sí se anota');
  assert.equal(anotaCorrida({ dryRun: true }), false);
  assert.equal(anotaCorrida({ preview: 'correo.html' }), false);
  assert.equal(anotaCorrida({ datos: 'datos.json' }), false);
});

test('corriendo con --datos no se intenta anotar nada', () => {
  // Con la clave puesta y Supabase apuntando a un puerto cerrado: si el script intentara anotar,
  // la llamada fallaría y el aviso saldría en la salida.
  const { salida } = correr(
    { pedidos, destinatarios: [{ email: 'equipo@example.test' }], ahora: AHORA },
    [],
    { LR_GASTO_CLAVE: 'clave-de-prueba', SUPABASE_URL: 'http://127.0.0.1:1', DRY_RUN: 'true' },
  );
  assert.match(salida, /\[DRY-RUN\]/);
  assert.ok(!salida.includes('No se anotó la corrida'), 'ni lo intenta');
  assert.ok(!salida.includes('Control de Automatización'));
});

test('la pieza está registrada en los dos sitios, y los dos dicen lo mismo', () => {
  const modulo = leerRepo('src/modules/control-automatizacion/BBDD/correos-automatizacion.sql');
  const migracion = leerRepo('supabase/migrations/20261208234500_correo_agenda_pedidos_control.sql');

  for (const [nombre, sql] of [['el archivo del módulo', modulo], ['la migración', migracion]]) {
    assert.ok(sql.includes(`'${PIEZA}', 'correos'`), `${nombre} registra la pieza en la etapa correos`);
    assert.ok(sql.includes("'lr-suite-agenda-pedidos'"), `${nombre} la ata a su job de pg_cron`);
    // El mapeo de claves: sin él, el script no puede anotar aunque la fila exista.
    assert.match(sql, new RegExp(`when '${PIEZA}' then 'alertas-gasto'`), `${nombre} le da su clave`);
    // Las tres piezas, para que volver a ejecutar cualquiera de los dos no borre el mapeo del otro.
    assert.match(sql, /when 'correo-gasto' then 'alertas-gasto'/, `${nombre} mantiene el correo de gasto`);
    assert.match(sql, /when 'correo-pendientes' then 'pendientes-persona'/, `${nombre} mantiene el de pendientes`);
  }

  // Ninguna pieza de correo lleva run_function: «Ejecutar ahora» mandaría un correo de verdad al
  // equipo con un clic. Las tres filas acaban en «null, null, null, <sort>».
  const filas = [...migracion.matchAll(/\('correo-[a-z-]+', 'correos',[\s\S]*?(\d+)\)/g)];
  assert.equal(filas.length, 3, 'las tres piezas de la etapa correos');
  filas.forEach(fila => assert.match(fila[0], /null, null, null, \d+\)$/, 'sin run_function'));

  // Y el dibujo de respaldo del index.html, el que se usa mientras el SQL no está instalado.
  assert.ok(leerRepo('index.html').includes(`id: "${PIEZA}", stage: "correos"`), 'el index.html la dibuja');
});
