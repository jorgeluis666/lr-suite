// El aviso por correo de los pedidos de la Agenda que llevan días abiertos.
// Lo que se prueba: el corte de un día (lo de hoy no avisa), el orden, lo que dice el correo y —lo
// que más importa— que el registro público del workflow no lleve teléfonos ni textos de clientes.
// Ver scripts/correo/agenda-pedidos.mjs y supabase/migrations/20261208220000_agenda_pedidos_correo.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { DIAS_AVISO, DIAS_GRAVE, diasAbierto, clasificar, armarCorreo } from '../../scripts/correo/agenda-pedidos.mjs';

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
function correr(datos, extra = []) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'lr-pedidos-'));
  const archivo = path.join(carpeta, 'datos.json');
  fs.writeFileSync(archivo, JSON.stringify(datos), 'utf8');
  try {
    return { salida: execFileSync(process.execPath, [SCRIPT, '--datos', archivo, ...extra], { encoding: 'utf8' }) };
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
