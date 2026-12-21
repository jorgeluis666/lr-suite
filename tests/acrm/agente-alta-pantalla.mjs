// La pantalla del alta: que diga y haga lo que el diseño promete.
//
// No comprueba que se vea bonita. Comprueba cuatro propiedades que son de seguridad y que un
// cambio distraído puede romper sin que nada falle:
//
//   · el campo del token es de contraseña y sin autocompletado;
//   · la pantalla dice que el token no se puede volver a ver, porque es verdad y porque si no lo
//     dice alguien lo buscará;
//   · dice que las cuatro frases de la identidad son obligatorias, y nombra qué pasa sin ellas;
//   · dice que el alta no crea usuarios, que es la pregunta que todo el mundo va a hacer.
//
// La función salió del index.html a src/modules/agenda/pantalla.js, así que ya se puede importar en vez
// de recortarla del archivo por marcadores. Las dos constantes siguen en el index, que es quien se las
// pasa al módulo, así que de ahí se leen.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync('../../index.html', 'utf8');

// Las dos constantes, tal cual las tiene el index.
const leerConst = (nombre) => {
  const m = html.match(new RegExp('^ {6}const ' + nombre + ' = \\[[^]*?^ {6}\\];', 'm'));
  assert.ok(m, 'se encuentra ' + nombre + ' en index.html');
  return new Function(m[0] + '; return ' + nombre + ';')();
};
const AGENDA_ALTA_CAMPOS = leerConst("AGENDA_ALTA_CAMPOS");
const AGENDA_ALTA_IDENTIDAD = leerConst("AGENDA_ALTA_IDENTIDAD");

// En el navegador el módulo coge escapeHtml del ámbito léxico global: un «const» de nivel superior en
// un script clásico lo comparten todos los archivos, aunque no quede colgado de window. Node no tiene
// eso, así que aquí se pone a mano; es lo mismo que el navegador le da.
const escapeHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) =>
  ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
globalThis.escapeHtml = escapeHtml;

// Y el módulo de verdad, con lo que necesita para dibujar el alta.
const api = (await import('../../src/modules/agenda/pantalla.js')).default
  ?? require('../../src/modules/agenda/pantalla.js');
api.configurar({panelAgenda: {alta: null, altaHecha: null}, AGENDA_ALTA_CAMPOS, AGENDA_ALTA_IDENTIDAD});
const {agendaVistaAltaHtml} = api;

const formulario = agendaVistaAltaHtml();

// ── El token ───────────────────────────────────────────────────────────────
assert.match(formulario, /id="agendaAltaToken"[^>]*/, 'hay un campo para el token');
const campoToken = formulario.match(/<input[^>]*id="agendaAltaToken"[^>]*>/)[0];
assert.match(campoToken, /type="password"/, 'el token va en un campo de contraseña, sin eco');
assert.match(campoToken, /autocomplete="off"/, 'y sin autocompletado: no se guarda en el navegador');
assert.ok(!/value="/.test(campoToken), 'y nunca se rellena con un valor: no hay token que mostrar');

assert.match(formulario, /No se puede volver a ver/i,
  'la pantalla dice que el token no se puede consultar, porque es verdad');
assert.match(formulario, /se escribe otro/i, 'y dice qué hacer para cambiarlo');

// ── Las cuatro frases ──────────────────────────────────────────────────────
assert.equal(AGENDA_ALTA_IDENTIDAD.length, 4, 'son las cuatro de la migración 093200');
for (const [campo] of AGENDA_ALTA_IDENTIDAD) {
  assert.match(formulario, new RegExp(`data-agenda-alta="${campo}"`), `${campo} tiene su campo`);
}
assert.match(formulario, /obligatorias/i, 'dice que son obligatorias');
assert.match(formulario, /Lima Retail ante los consumidores de otro\s+negocio/i,
  'y dice por qué, que es lo que hace que nadie las deje en blanco «por ahora»');

// Cada una explica qué diría el bot sin ella: es lo que convierte un formulario en algo que se
// rellena bien a la primera.
for (const frase of [/Agencia Lima Retail/, /Google Ads/, /Diego/, /llamada de exploración/]) {
  assert.match(formulario, frase, `la ayuda nombra el guion que saldría por defecto: ${frase}`);
}

// ── Meta, antes de guardar ─────────────────────────────────────────────────
assert.match(formulario, /se le pregunta a Meta/i, 'dice que se comprueba contra Meta antes');
assert.match(formulario, /no se guarda nada/i, 'y que si no sirve no se guarda a medias');

// ── Y lo que el alta no hace ───────────────────────────────────────────────
api.configurar({panelAgenda: {alta: null, altaHecha: {clave: 'clinica-sur', numero: '+51 999 000 777'}},
  AGENDA_ALTA_CAMPOS, AGENDA_ALTA_IDENTIDAD});
const hecho = api
  .agendaVistaAltaHtml();
assert.match(hecho, /clinica-sur/, 'al terminar nombra al cliente creado');
assert.match(hecho, /\+51 999 000 777/, 'y el número con el que Meta lo reconoce');
assert.match(hecho, /no crea usuarios/i,
  'y dice que nadie del cliente puede entrar todavía: es la pregunta que sigue');
assert.ok(!/EAAG|token/i.test(hecho.replace(/No se puede volver a ver[^<]*/g, '')),
  'y la pantalla de «hecho» no vuelve a hablar del token ni lo muestra');

console.log('PASS pantalla del alta: el token va en campo de contraseña sin autocompletado y sin ' +
  'valor, la pantalla dice que no se puede volver a ver, las cuatro frases de la identidad están ' +
  'marcadas como obligatorias con el guion que saldría por defecto, y al terminar avisa de que el ' +
  'alta no crea usuarios.');
