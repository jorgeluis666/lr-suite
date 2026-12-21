// La sección «Orígenes del tráfico» del panel de Agentes IA › WhatsApp: dibuja un guion por origen,
// no deja editar el código de los orígenes que se reconocen solos y no revienta sin la tabla.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// El módulo usa estas dos como globales de la página.
globalThis.escapeHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
globalThis.fmtNumber = (n) => String(n);

const require = createRequire(import.meta.url);
const P = require('../src/modules/lista-pendientes/agentes-pantalla.js');
const panel = {waError: '', waOrigenes: null, waOrigenesError: ''};
P.configurar({panelAgentes: panel, badge: (texto) => `<b>${texto}</b>`});

const fila = (clave, nombre, codigo, instrucciones, activo = true) => ({id: 'id-' + clave, clave, nombre, codigo, instrucciones, activo});

test('sin leer todavía no dibuja nada', () => {
  assert.equal(P.agentesWaOrigenesHtml(), '');
});

test('dibuja un guion por origen y el código solo donde se edita', () => {
  panel.waOrigenes = [
    fila('meta_ads', 'Anuncios de Meta', '', 'Guion Meta'),
    fila('google_ads', 'Anuncios de Google (web)', 'gads', 'Guion <Google>'),
    fila('demo_powerkpi', 'Demo de Power KPI', '', 'Guion demo', false),
  ];
  const html = P.agentesWaOrigenesHtml();
  assert.ok(html.includes('Orígenes del tráfico') && html.includes('Anuncios de Google (web)'), 'lleva los orígenes');
  assert.ok(html.includes('data-wa-origen-codigo="id-google_ads"'), 'el origen web tiene campo de código');
  assert.ok(!html.includes('data-wa-origen-codigo="id-meta_ads"') && !html.includes('data-wa-origen-codigo="id-demo_powerkpi"'),
    'Meta y el demo se reconocen solos: sin campo de código');
  assert.ok(html.includes('data-agentes-wa="guardar-origen"') && html.includes('data-agentes-wa="activar-origen"'), 'guardar y activar');
  assert.ok(html.includes('Guion &lt;Google&gt;'), 'el texto se escapa');
  assert.ok(html.includes('Apagado') && html.includes('2 guiones activos'), 'cuenta solo los activos con guion');
});

test('si la tabla no se pudo leer lo dice y no rompe', () => {
  panel.waOrigenes = [];
  panel.waOrigenesError = 'No se pudieron leer los orígenes: no existe la tabla';
  const html = P.agentesWaOrigenesHtml();
  assert.ok(html.includes('no existe la tabla') && html.includes('guiones de siempre'));
});
