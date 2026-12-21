import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  // El panel del ACRM se fue a src/modules/prospeccion/pantalla.js: las funciones que esta prueba
  // saca por su nombre viven ahí ahora. Se pega RE-SANGRADO de dos espacios a seis, los del index,
  // para que los extractores de siempre —que buscan «      function x(» y cierran en «\n      }»—
  // sigan valiendo sin tocarlos. La idea de la prueba no cambia, solo dónde mira.
  + readFileSync(new URL('../../src/modules/prospeccion/pantalla.js', import.meta.url), 'utf8')
    .replace(/^  /gm, '      ');
const a = html.indexOf('      const acrmCotNueva =');
const b = html.indexOf('      async function acrmSeguimientoCargar()');
// acrmCotNuevaGuardar es una de las doce que NO se fueron al módulo: lee panelAcrm y repinta, así
// que se quedó en el index. Antes caía dentro de este trozo por estar al lado; ahora hay que ir a
// buscarla. Se añade su código de verdad y no un muñón, porque lo que esta prueba comprueba es
// justo lo que le llega a guardarCotizacion al enviar el formulario.
const iG = html.indexOf('      async function acrmCotNuevaGuardar(form) {');
assert.ok(iG >= 0, 'no se encontró acrmCotNuevaGuardar');
const guardar = html.slice(iG, html.indexOf('\n      }', iG) + 8);
const src = html.slice(a, b) + '\n' + guardar;
const dom = new JSDOM('<button id="acrmCotNuevaAbrir"></button><div id="acrmCotNueva" hidden></div>', { url: 'https://example.test' });
const guardadas = [];
const ctx = vm.createContext({ document: dom.window.document, window: dom.window, setTimeout, clearTimeout,
  escapeHtml: v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  QUOTE_SERVICES: ['Google Ads'], QUOTE_SERVICE_OTHER: 'Otro', localDayKey: () => '2026-12-12',
  ensureSharedPendingClient: () => ({}), getSuiteAccessSession: () => ({}), newQuoteDefaults: () => ({}),
  panelQuotes: {lista: [], investments: {}}, acrmSeguimiento: {}, acrmLeadsPintar() {}, acrmLeadsCargar: async () => {}, avisoCotizaciones() {},
  guardarCotizacion: async (q) => { guardadas.push(q); return true; } });
dom.window.LRACRMLeads = { buscarParaCotizar: async () => [{ captura: 'li:x', nombre: 'Ana <b>', empresa: 'Acme', telefono: '51987', canal: 'linkedin' }],
  crearProspecto: async (_c, p) => ({ clave: 'ads:nuevo', ...p }), crearHito: async () => ({}) };
dom.window.LRACRMCotizaciones = { nuevoId: () => 'cot-1', validarArchivo: () => '', subirArchivo: async () => ({ archivoUrl: 'cot-1/a.pdf', archivoTipo: 'file' }) };
vm.runInContext(src + '\nthis.__t={acrmCotNuevaCambiar,acrmCotNueva,acrmCotLeadPintar};', ctx);
const { acrmCotNuevaCambiar, acrmCotNueva } = ctx.__t;
const d = dom.window.document;
acrmCotNuevaCambiar(true);
assert.equal(d.getElementById('acrmCotNueva').hidden, false);
const form = d.getElementById('acrmCotNuevaForm');
const enviar = async () => { form.dispatchEvent(new dom.window.Event('submit', { cancelable: true })); await new Promise(r => setTimeout(r, 20)); return d.getElementById('acrmCotNuevaMsg')?.textContent ?? ''; };
assert.match(await enviar(), /Elige un lead/);
// buscar y elegir
const q = d.getElementById('acrmCotLeadQ'); q.value = 'Ana'; q.dispatchEvent(new dom.window.Event('input'));
await new Promise(r => setTimeout(r, 400));
assert.ok(!d.getElementById('acrmCotLeadRes').innerHTML.includes('<b>'), 'escapa HTML');
d.querySelector('[data-cot-lead="0"]').click();
assert.match(d.getElementById('acrmCotLeadElegido').textContent, /Acme/);
assert.match(await enviar(), /importe/);
form.elements.montoCotizado.value = '1500';
assert.equal(await enviar(), '');
assert.equal(guardadas.length, 1);
assert.equal(guardadas[0].captura, 'li:x'); assert.equal(guardadas[0].montoCotizado, 1500); assert.equal(guardadas[0].archivoUrl, null);
assert.equal(d.getElementById('acrmCotNueva').hidden, true, 'se cierra al guardar');
// lead nuevo
acrmCotNuevaCambiar(true); d.getElementById('acrmCotLeadModo').click();
const f2 = d.getElementById('acrmCotNuevaForm'); f2.elements.montoCotizado.value = '10';
f2.dispatchEvent(new dom.window.Event('submit', { cancelable: true })); await new Promise(r => setTimeout(r, 20));
assert.match(d.getElementById('acrmCotNuevaMsg').textContent, /nombre del contacto/);
f2.elements.nuevoNombre.value = 'Luis'; f2.elements.nuevoTelefono.value = '999111222';
f2.dispatchEvent(new dom.window.Event('submit', { cancelable: true })); await new Promise(r => setTimeout(r, 20));
assert.equal(guardadas.length, 2); assert.equal(guardadas[1].captura, 'ads:nuevo'); assert.equal(guardadas[1].contacto, '');
console.log('PASS nueva-cotizacion-ui: abrir el formulario, elegir lead (con HTML escapado), validar, crear lead nuevo y guardar sin salir de la vista.');
