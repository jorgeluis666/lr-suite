// «Actualización de etiquetas»: la segmentación del día, en la ficha del Agente CRM · Supervisor.
//
// Una etiqueta no es un hecho fijo. Las respuestas no son inmediatas y los días siguen pasando:
// quien era un lead nuevo el lunes lleva dos intentos el jueves, y quien contestó ayer es una
// conversación viva aunque llevara meses callado. Esto vuelve a mirar a todos y reubica a cada
// uno donde le toca hoy.
//
// Va en dos pasos porque son dos cosas distintas:
//
//   1. Las reglas. Fechas y conteos: contestó, cuántos intentos lleva, si hay cotización viva.
//      Eso lo resuelve la base sin llamar a nadie (lr_acrm_resegmentar), primero en simulación
//      —qué movería— y después aplicando. Es gratis y es auditable.
//
//   2. El agente. Lo que las fechas no ven: de qué habló. Distinguir «consultó por el curso» de
//      «pidió precio y recibió una reunión» exige leer la conversación, y eso cuesta. Por eso
//      solo se le pasan los que la regla no pudo decidir, y propone: cada fila se aprueba o se
//      descarta, como el agente de la ficha.
//
// Este archivo no escribe nada sin que alguien lo pulse. Prueba: tests/acrm/resegmentar.mjs.
(function () {
"use strict";

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TOPE_AGENTE = 40;

// Lo que se le manda al modelo de cada lead: su conversación recortada y nada más. Ni teléfono,
// ni correo, ni el resto de su ficha: para decidir de qué habló no hacen falta.
function paraElAgente(leads) {
 return (leads || []).slice(0, TOPE_AGENTE).map((l) => ({
  captura: l.captura,
  conversacion: (l.conversacion || []).map((m) => ({
   de: m.de === 'recibido' ? 'cliente' : 'nosotros',
   texto: String(m.texto || '').slice(0, 400)
  }))
 })).filter((l) => l.conversacion.length);
}

const resumenCambios = (cambios) => {
 const porEtiqueta = new Map();
 for (const c of cambios || []) porEtiqueta.set(c.a, (porEtiqueta.get(c.a) || 0) + 1);
 return [...porEtiqueta.entries()].sort((a, b) => b[1] - a[1]);
};

// ── Estado ────────────────────────────────────────────────────────────────
let root = null, client = null, llamar = null, epoch = 0;
let simulacion = null;     // lo que las reglas moverían
let dudosos = null;        // los que necesitan que alguien los lea
let propuestas = null;     // lo que el agente propone para esos
let catalogo = [];         // las etiquetas, para el motivo y el nombre
let ocupado = '';          // 'simular' | 'aplicar' | 'agente' | 'aplicando'
let error = '';
let aviso = '';
const activo = (n) => n === epoch;

const nombreDe = (id) => catalogo.find((e) => e.id === id)?.nombre || id;

async function leerCatalogo() {
 const r = await client.from('lr_acrm_etiquetas').select('id,nombre,que,estado').order('orden');
 if (!r.error) catalogo = r.data || [];
}

async function paso(nombre, fn) {
 const n = epoch;
 ocupado = nombre; error = ''; aviso = '';
 render();
 try {
  await fn();
 } catch (e) {
  if (!activo(n)) return;
  error = e.message;
 } finally {
  if (activo(n)) { ocupado = ''; render(); }
 }
}

const simular = () => paso('simular', async () => {
 const r = await client.rpc('lr_acrm_resegmentar', { p_simulacion: true });
 if (r.error) throw new Error(r.error.message);
 simulacion = r.data;
 propuestas = null;
 dudosos = null;
});

const aplicar = () => paso('aplicar', async () => {
 const r = await client.rpc('lr_acrm_resegmentar', { p_simulacion: false });
 if (r.error) throw new Error(r.error.message);
 simulacion = r.data;
 aviso = `${r.data?.movidos || 0} lead${r.data?.movidos === 1 ? '' : 's'} cambió de etiqueta.`;
});

const leerDudosos = () => paso('agente', async () => {
 const r = await client.rpc('lr_acrm_etiquetas_dudosas', { p_tope: TOPE_AGENTE });
 if (r.error) throw new Error(r.error.message);
 dudosos = r.data?.leads || [];
 propuestas = null;
 if (!dudosos.length) { aviso = 'No hay ninguno que necesite leerse: las reglas los resolvieron todos.'; return; }
 if (!llamar) throw new Error('Esta pantalla no puede hablar con el agente.');
 const salida = await llamar('acrm-agente', {
  tarea: 'etiquetar',
  leads: paraElAgente(dudosos),
  etiquetas: catalogo.filter((e) => e.estado !== 'fuera').map((e) => ({ id: e.id, que: e.que }))
 });
 propuestas = (salida?.propuestas || []).map((p) => ({ ...p, estado: 'pendiente' }));
 if (!propuestas.length) aviso = 'El agente leyó las conversaciones y no vio ninguna clara. Mejor eso que inventarlas.';
});

async function aplicarPropuesta(i) {
 const p = propuestas?.[i];
 if (!p || p.estado !== 'pendiente') return;
 const n = epoch;
 ocupado = 'aplicando'; error = ''; render();
 try {
  const r = await client.rpc('lr_acrm_etiquetar', {
   p_datos: { captura: p.captura, etiqueta: p.etiqueta, motivo: p.motivo, origen: 'agente' }
  });
  if (r.error) throw new Error(r.error.message);
  if (!activo(n)) return;
  p.estado = 'aplicada';
 } catch (e) {
  if (activo(n)) error = e.message;
 } finally {
  if (activo(n)) { ocupado = ''; render(); }
 }
}

// ── Pintar ────────────────────────────────────────────────────────────────
function reglasHtml() {
 if (!simulacion) return '';
 const cambios = simulacion.cambios || [];
 const reparto = resumenCambios(cambios);
 return `<div class="acrm-res-bloque">
  <p class="acrm-tanda-cifras">
   Miró <strong>${simulacion.mirados ?? 0}</strong> leads con conversación o teléfono ·
   ${simulacion.movidos ?? 0} cambiarían de etiqueta · ${simulacion.sin_cambio ?? 0} se quedan igual ·
   ${simulacion.dudosos ?? 0} necesitan leerse${simulacion.fijados ? ` · ${simulacion.fijados} fijados a mano` : ''}
  </p>
  ${reparto.length ? `<ul class="acrm-res-reparto">${reparto.map(([id, n]) =>
   `<li><span class="acrm-tanda-seg">${esc(id)}</span> ${n}</li>`).join('')}</ul>` : ''}
  ${simulacion.simulacion && (simulacion.movidos || 0) > 0 ? `
   <div class="acrm-tanda-acciones">
    <button class="btn primary" type="button" data-res-aplicar ${ocupado ? 'disabled' : ''}>
     ${ocupado === 'aplicar' ? 'Aplicando…' : `Aplicar los ${simulacion.movidos} cambios`}</button>
   </div>` : ''}
 </div>`;
}

function propuestasHtml() {
 if (!propuestas?.length) return '';
 return `<div class="acrm-res-bloque">
  <p class="label">Lo que propone el agente</p>
  <p class="small">Leyó ${dudosos?.length || 0} conversación${(dudosos?.length || 0) === 1 ? '' : 'es'} que las reglas no podían decidir. Cada una se aprueba o se descarta.</p>
  <ul class="acrm-res-props">${propuestas.map((p, i) => `
   <li class="${esc(p.estado)}">
    <div class="acrm-tanda-fila-cab">
     <strong>${esc(p.captura)}</strong>
     <span class="acrm-tanda-seg">${esc(nombreDe(p.etiqueta))}</span>
     ${p.estado === 'aplicada' ? '<span class="acrm-tanda-estado enviado">Aplicada</span>' : ''}
     ${p.estado === 'descartada' ? '<span class="acrm-tanda-estado excluido">Descartada</span>' : ''}
    </div>
    <p class="acrm-tanda-texto">${esc(p.motivo)}</p>
    ${p.estado === 'pendiente' ? `<div class="acrm-tanda-fila-acciones">
     <button class="btn primary" type="button" data-res-si="${i}" ${ocupado ? 'disabled' : ''}>Aplicar</button>
     <button class="btn" type="button" data-res-no="${i}">Descartar</button>
    </div>` : ''}
   </li>`).join('')}</ul>
 </div>`;
}

function render() {
 if (!root) return;
 root.innerHTML = `
  <div class="acrm-res">
   <p class="small">Las reglas resuelven lo que se puede contar —si contestó, cuántos intentos lleva, si tiene cotización viva— y no cuestan nada. Lo que no ven es de qué habló cada uno: eso lo lee el agente, y solo de los que quedan sin decidir.</p>
   <div class="acrm-tanda-acciones">
    <button class="btn primary" type="button" data-res-simular ${ocupado ? 'disabled' : ''}>
     ${ocupado === 'simular' ? 'Mirando…' : 'Actualización de etiquetas'}</button>
    <button class="btn" type="button" data-res-agente ${ocupado || !simulacion ? 'disabled' : ''}>
     ${ocupado === 'agente' ? 'El agente está leyendo…' : 'Que el agente lea los dudosos'}</button>
   </div>
   ${error ? `<p class="acrm-msg-error" role="alert">${esc(error)}</p>` : ''}
   ${aviso ? `<p class="acrm-tanda-ok" role="status">${esc(aviso)}</p>` : ''}
   ${reglasHtml()}
   ${propuestasHtml()}
  </div>`;

 const on = (sel, fn) => root.querySelectorAll(sel).forEach((el) => { el.onclick = () => fn(el); });
 on('[data-res-simular]', () => void simular());
 on('[data-res-aplicar]', () => void aplicar());
 on('[data-res-agente]', () => void leerDudosos());
 on('[data-res-si]', (el) => void aplicarPropuesta(Number(el.dataset.resSi)));
 on('[data-res-no]', (el) => {
  const p = propuestas?.[Number(el.dataset.resNo)];
  if (p) { p.estado = 'descartada'; render(); }
 });
}

function unmount() {
 epoch += 1;
 root = null; client = null; llamar = null;
 simulacion = null; dudosos = null; propuestas = null; catalogo = [];
 ocupado = ''; error = ''; aviso = '';
}

// Igual que el panel de tandas: si la ficha se repinta, esto se reengancha al nodo nuevo en vez
// de empezar de cero y perder lo que el agente acaba de proponer.
function mount(element, db, { llamar: fn } = {}) {
 if (typeof fn === 'function') llamar = fn;
 if (root && element && client === db) { root = element; render(); return; }
 unmount();
 if (typeof fn === 'function') llamar = fn;
 root = element; client = db;
 if (!root) return;
 render();
 if (client) void leerCatalogo().then(() => activo(epoch) && render());
}

window.LRACRMResegmentar = { mount, unmount, paraElAgente, resumenCambios, TOPE_AGENTE };
})();
