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
// La función vive dentro del index.html, que no se puede importar, así que se extrae del archivo.
// Si la extracción falla, la prueba falla: vale más eso que pasar sin haber mirado nada.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync('../../index.html', 'utf8');

const desde = html.indexOf('const AGENDA_ALTA_CAMPOS = [');
const hasta = html.indexOf('function agendaModule()');
assert.ok(desde > 0, 'se encuentra AGENDA_ALTA_CAMPOS en index.html');
assert.ok(hasta > desde, 'y agendaVistaAltaHtml está antes de agendaModule');
const bloque = html.slice(desde, hasta);
assert.match(bloque, /function agendaVistaAltaHtml\(\)/, 'el trozo extraído trae la función');

const escapeHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);

// El trozo declara las constantes y las dos funciones. La agenda guarda su estado en un objeto,
// igual que en el index, así que lo que se inyecta es ese objeto: alta y altaHecha son suyos.
const hacer = new Function('escapeHtml', 'panelAgenda',
  bloque + '\nreturn {agendaVistaAltaHtml, AGENDA_ALTA_IDENTIDAD, AGENDA_ALTA_CAMPOS};');

const {agendaVistaAltaHtml, AGENDA_ALTA_IDENTIDAD} = hacer(escapeHtml, {alta: null, altaHecha: null});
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
const hecho = hacer(escapeHtml, {alta: null, altaHecha: {clave: 'clinica-sur', numero: '+51 999 000 777'}})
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
