// «+ Nueva cotización»: el buscador de leads y la subida del archivo, contra un cliente de mentira.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const cargar = (archivo) => {
  const ctx = { window: {}, crypto: {}, console, Date, Math };
  ctx.window = ctx;
  vm.runInNewContext(readFileSync(new URL(`../../src/modules/prospeccion/${archivo}`, import.meta.url), 'utf8'), ctx);
  return ctx;
};
const { LRACRMLeads: L } = cargar('acrm-leads.js');
const { LRACRMCotizaciones: C } = cargar('acrm-cotizaciones.js');

// Buscador: texto corto no consulta; el comodín y las comas no rompen el filtro; baja de columnas si faltan.
const llamadas = [];
const cliente = (falla42703 = 0) => ({ from: () => {
  const q = { cols: '', filtro: '' };
  const api = { select(c) { q.cols = c; return api; }, or(f) { q.filtro = f; return api; }, order() { return api; },
    limit() { llamadas.push({ ...q }); const r = llamadas.length <= falla42703 ? { error: { code: '42703', message: 'column does not exist' } }
      : { data: [{ clave: 'wa:0:51987654321', canal: 'meta_whatsapp', nombre: 'Ana', empresa: 'Tierra, Films', telefono: '' }] }; return Promise.resolve(r); } };
  return api;
} });
assert.equal((await L.buscarParaCotizar(cliente(), 'a')).length, 0);
assert.equal(llamadas.length, 0, 'con menos de dos letras no se consulta');
let r = await L.buscarParaCotizar(cliente(), '987 654 321');
assert.match(llamadas[0].filtro, /telefono\.ilike\.%987654321%/);
assert.equal(r[0].telefono, '51987654321', 'sin teléfono guardado sale el de la clave');
llamadas.length = 0;
await L.buscarParaCotizar(cliente(), 'a,b%c)');
assert.ok(!/b%c|a,b/.test(llamadas[0].filtro.replace(/\.or\(/, '')), 'la coma y el % se neutralizan');
llamadas.length = 0;
r = await L.buscarParaCotizar(cliente(2), 'Ana');
assert.equal(llamadas.length, 3, 'reintenta con menos columnas');
assert.equal(llamadas[2].cols, 'clave,canal,nombre,capturado_en');
await L.buscarParaCotizar(cliente(), 'https://www.linkedin.com/in/ana-perez/');
assert.match(llamadas.at(-1).filtro, /^clave\.eq\.li:https:\/\/www\.linkedin\.com\/in\/ana-perez$/);

// Archivo: tipos, tope, ruta en el bucket y enlace firmado.
const pdf = { name: 'Cotización Ñandú #1.pdf', type: 'application/pdf', size: 1000 };
assert.equal(C.validarArchivo(pdf), '');
assert.match(C.validarArchivo({ ...pdf, type: 'text/html' }), /PDF o una imagen/);
assert.match(C.validarArchivo({ ...pdf, size: C.TOPE_BYTES + 1 }), /10 MB/);
let subido;
const storage = { from: (b) => ({
  upload: async (ruta, f, o) => { subido = { b, ruta, o }; return { error: null }; },
  createSignedUrl: async (ruta, s) => ({ data: { signedUrl: `https://firmada/${ruta}?s=${s}` }, error: null }) }) };
const out = await C.subirArchivo({ storage }, 'cot-abc', pdf);
assert.equal(subido.b, 'cotizaciones');
assert.match(out.archivoUrl, /^cot-abc\/[a-z0-9]+-Cotizacion_Nandu_1\.pdf$/);
assert.equal(out.archivoTipo, 'file');
assert.equal(subido.o.upsert, false);
assert.equal(await C.urlArchivo({ storage }, { archivoUrl: 'https://drive/x' }), 'https://drive/x', 'un enlace viejo se abre tal cual');
assert.match(await C.urlArchivo({ storage }, out), /^https:\/\/firmada\/cot-abc\//);
await assert.rejects(C.subirArchivo({ storage: { from: () => ({ upload: async () => ({ error: { message: 'Bucket not found' } }) }) } }, 'x', pdf), /20261212140000/);
console.log('PASS nueva-cotizacion: buscador de leads (texto, comodines, columnas que faltan, LinkedIn) y archivo (tipo, tope, ruta, enlace firmado, bucket ausente).');
