// El chat de «Mejora con IA»: se conserva al recargar y el audio cae como texto en el cuadro.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const codigo = fs.readFileSync(path.join(__dirname, '..', 'src/modules/lista-pendientes/agentes-pantalla.js'), 'utf8');
const guardado = new Map();
const llamadas = [];

function abrir() {
  const ventana = {};
  const contexto = {
    window: ventana, console, setTimeout, clearTimeout, Date, JSON, Blob,
    navigator: {},
    document: { querySelector: () => null },
    localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)) },
    FileReader: class { readAsDataURL() { this.result = 'data:audio/ogg;base64,QUJD'; this.onload(); } },
    escapeHtml: (t) => String(t).replace(/</g, '&lt;'),
    agendaLlamar: async (accion, cuerpo) => { llamadas.push([accion, cuerpo]); return { texto: accion === 'mejora_dictar' ? 'que sea más breve' : 'Te propongo esto', propuesta: { cambios: [1], vista: [] } }; },
  };
  vm.createContext(contexto);
  vm.runInContext(codigo, contexto);
  const api = Object.values(ventana).find((x) => x && x.agentesWaMejoraHtml);
  const panelAgentes = {};
  api.configurar({ panelAgentes, badge: () => '', render: () => api.agentesWaMejoraHtml() });
  return { api, panelAgentes };
}

(async () => {
  const uno = abrir();
  assert.match(uno.api.agentesWaMejoraHtml(), /Adjuntar audio/);
  uno.panelAgentes.waMejora.borrador = 'saluda por el nombre';
  await uno.api.agentesWaMejoraAccion('mejora-enviar');
  const dos = abrir();
  const html = dos.api.agentesWaMejoraHtml();
  assert.match(html, /saluda por el nombre/, 'la conversación sigue tras recargar');
  assert.match(html, /Aplicar cambios/, 'y la propuesta sin aplicar también');
  await dos.api.agentesWaMejoraAccion('mejora-reiniciar');
  assert.doesNotMatch(abrir().api.agentesWaMejoraHtml(), /saluda por el nombre/);
  assert.match(codigo, /agendaLlamar\("mejora_dictar"/);
  console.log('✓ mejora: el chat se conserva, se reinicia y acepta audio');
})().catch((e) => { console.error(e); process.exit(1); });
