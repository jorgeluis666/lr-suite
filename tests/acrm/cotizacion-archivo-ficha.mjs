// Archivo, toques y próximo seguimiento: lo que enseña la fila de la tabla y la ficha.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  // El panel del ACRM se fue a src/modules/prospeccion/pantalla.js: las funciones que esta prueba
  // saca por su nombre viven ahí ahora. Se pega RE-SANGRADO de dos espacios a seis, los del index,
  // para que los extractores de siempre —que buscan «      function x(» y cierran en «\n      }»—
  // sigan valiendo sin tocarlos. La idea de la prueba no cambia, solo dónde mira.
  + readFileSync(new URL('../../src/modules/prospeccion/pantalla.js', import.meta.url), 'utf8')
    .replace(/^  /gm, '      ')
  // Y las cotizaciones, que salieron a prospeccion/cotizaciones.js en la vigesimoquinta tanda:
  // quoteMonthKey, quoteContactSchedule y las demás reglas viven ahí. Mismo re-sangrado.
  + readFileSync(new URL('../../src/modules/prospeccion/cotizaciones.js', import.meta.url), 'utf8')
    .replace(/^  /gm, '      ');
const fn = (name) => { const i = html.search(new RegExp(`      (?:async )?function ${name}\\(`)); assert.ok(i >= 0, name); return html.slice(i, html.indexOf('\n      }', i) + 8); };
const c = vm.createContext({
  escapeHtml: v => String(v ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),
  fmtDate: v => v, localDayKey: (d) => d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` : '2026-11-10',
  QUOTE_CONTACT_OFFSETS: [1, 3, 5, 12, 19, 26, 41, 56], quoteContactCount: () => 0,
  quoteCerrada: q => ['Aprobado', 'Perdido'].includes(q.estado), window: { LRACRMCotizaciones: { nombreArchivo: q => String(q.archivoUrl).split('/').pop() } }
});
vm.runInContext([fn('quoteContactSchedule'), fn('quoteContactsDone'), fn('acrmLeadSeguimientoHtml'), 'const acrmCotArchivoEsPdf = (q) => /\\.pdf(\\?|$)/i.test(String(q?.archivoUrl || ""));', fn('acrmCotArchivoFilaHtml')].join('\n') +
  '\nthis.t={quoteContactSchedule,acrmLeadSeguimientoHtml,acrmCotArchivoFilaHtml};', c);
const { quoteContactSchedule, acrmLeadSeguimientoHtml, acrmCotArchivoFilaHtml } = c.t;
const q = { id: 'cot-1', fechaEnvio: '2026-11-01', estado: 'Enviado', contactosRealizados: 1, contactos: [['otro', '2026-11-02', 1, 'WhatsApp <b>jueves</b>']] };

// Fila: sin archivo → «+ Adjuntar»; con PDF → «Ver PDF» y reemplazar; imagen → «Ver archivo».
assert.match(acrmCotArchivoFilaHtml(q), /data-cot-adjuntar="cot-1"[^>]*>\+ Adjuntar/);
assert.doesNotMatch(acrmCotArchivoFilaHtml(q), /data-cot-ver/);
const conPdf = acrmCotArchivoFilaHtml({ ...q, archivoUrl: 'cot-1/ab12-oferta.pdf' });
assert.match(conPdf, /data-cot-ver="cot-1"[^>]*>📎 Ver PDF/);
assert.match(conPdf, /data-cot-adjuntar="cot-1"[^>]*>Reemplazar/);
assert.match(acrmCotArchivoFilaHtml({ ...q, archivoUrl: 'cot-1/ab12-foto.png' }), /Ver archivo/);

// Cadencia y fecha puesta a mano: solo cambia el toque que toca.
const base = quoteContactSchedule(q);
assert.equal(base.length, 8);
const fijada = quoteContactSchedule({ ...q, proximoSeguimiento: '2026-11-20' });
assert.equal(fijada[1], '2026-11-20', 'con 1 hecho, el que toca es el segundo');
assert.equal(fijada[0], base[0]); assert.equal(fijada[2], base[2]);
assert.deepEqual([...quoteContactSchedule({ ...q, proximoSeguimiento: 'mañana' })], [...base], 'una fecha mal escrita no cuenta');

// Ficha: 8 círculos, nota escapada, botón del contacto que sigue, fecha del próximo.
const ficha = acrmLeadSeguimientoHtml(q);
assert.equal((ficha.match(/data-ficha-toque=/g) || []).length, 8);
assert.match(ficha, /Marcar contacto 2 hecho/);
assert.match(ficha, /Guardar nota en el contacto 1/);
assert.ok(!ficha.includes('<b>jueves'), 'la nota se escapa');
assert.match(ficha, /data-ficha-proximo value="2026-11-04"/);
assert.match(ficha, /Esta cotización no tiene archivo/);
assert.match(ficha, /\+ Adjuntar/);
assert.match(acrmLeadSeguimientoHtml({ ...q, archivoUrl: 'cot-1/ab12-oferta.pdf' }), /data-ficha-archivo-ver[\s\S]*data-ficha-archivo-bajar[\s\S]*Reemplazar/);
assert.match(acrmLeadSeguimientoHtml({ ...q, proximoSeguimiento: '2026-11-20' }), /fijado a mano[\s\S]*data-ficha-proximo-restablecer/);
// Cerrada: círculos y fecha bloqueados, sin botón de avanzar.
const cerrada = acrmLeadSeguimientoHtml({ ...q, estado: 'Aprobado' });
assert.match(cerrada, /Seguimiento cerrado/);
assert.equal((cerrada.match(/data-ficha-toque="\d" [^>]*disabled/g) || []).length, 8);
// Sin contactos hechos no hay a qué ponerle nota; con los 8, no hay siguiente.
assert.match(acrmLeadSeguimientoHtml({ ...q, contactosRealizados: 0, contactos: [] }), /data-ficha-nota-sola disabled/);
assert.match(acrmLeadSeguimientoHtml({ ...q, contactosRealizados: 8 }), /Seguimiento cerrado/);
console.log('PASS cotizacion-archivo-ficha: «+ Adjuntar» / «Ver PDF» en cada fila, ocho toques con nota escapada, próximo seguimiento que manda sobre la cadencia y bloqueos de una cotización cerrada.');
