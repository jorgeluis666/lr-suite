// Tandas de WhatsApp: escribirle a un segmento entero con una plantilla, leyendo antes lo que le
// va a llegar a cada uno.
//
// Es la tercera vista del popover de Historia de Mensajes, al lado del calendario y la estrategia
// de segmentos. La estrategia dice a quién habría que escribirle; esto es escribirle.
//
// Lo que se aprueba no es el mensaje entero: el cuerpo de la plantilla ya pasó por Meta y es el
// mismo para todo el segmento. Lo que se lee y se aprueba es la frase variable de cada contacto
// —el {{2}}—, que es la que lleva cifras y recuerdos de conversaciones viejas y la que nadie había
// revisado nunca. La pantalla muestra el mensaje completo para poder juzgarla en contexto.
//
// Editar la frase o el nombre devuelve la fila a pendiente. Ese es el seguro que una hoja de
// cálculo no puede dar: aprobar y después cambiar el texto deja de ser una forma de mandar algo
// que nadie leyó.
//
// Este archivo no envía nada. El envío lo hace la función agenda-panel con la clave de servicio,
// y lo que decide a quién se le manda sale de la base (lr_acrm_tanda_siguiente), no de acá.
// Migración: 20261201120000_acrm_tandas.sql. Prueba: tests/acrm/tandas.mjs.
(function () {
"use strict";

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const limpio = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
// El número como lo guarda el resto del ACRM: solo dígitos, con el 51 de los celulares peruanos.
// Es la misma regla que private.lr_acrm_tel, repetida acá para avisar antes de mandar la lista.
const tel = (v) => {
 const d = String(v ?? '').replace(/[^0-9]/g, '');
 if (/^9[0-9]{8}$/.test(d)) return '51' + d;
 return /^[0-9]{7,20}$/.test(d) ? d : '';
};

const ESTADOS = {
 pendiente: 'Sin revisar', aprobado: 'Aprobado', excluido: 'Excluido',
 frenado: 'Frenado', enviado: 'Enviado', fallo: 'Falló'
};
// Lo que cuesta una conversación de marketing en Perú, para que el número de antes de enviar no
// sea una sorpresa en la factura. Es una referencia: Meta la cambia y no se consulta desde acá.
const COSTO_USD = 0.0493;

// ── Leer la lista pegada ──────────────────────────────────────────────────
// Se pega desde una hoja (tabulaciones) o desde el CSV que ya se genera (comas y comillas). Las
// frases llevan comas dentro, así que el separador no se puede adivinar por línea: si el texto
// tiene tabulaciones, manda la tabulación.
function filasDeTexto(texto) {
 const crudo = String(texto ?? '').replace(/\r\n/g, '\n').replace(/^﻿/, '').trim();
 if (!crudo) return [];
 if (crudo.includes('\t')) return crudo.split('\n').filter((l) => l.trim()).map((l) => l.split('\t'));
 // CSV con comillas: una coma dentro de comillas es parte del texto, no un separador.
 const filas = [];
 let campo = '';
 let fila = [];
 let dentro = false;
 for (let i = 0; i < crudo.length; i += 1) {
  const c = crudo[i];
  if (dentro) {
   if (c === '"' && crudo[i + 1] === '"') { campo += '"'; i += 1; }
   else if (c === '"') dentro = false;
   else campo += c;
  } else if (c === '"') dentro = true;
  else if (c === ',') { fila.push(campo); campo = ''; }
  else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
  else campo += c;
 }
 fila.push(campo);
 filas.push(fila);
 return filas.filter((f) => f.some((c) => String(c).trim()));
}

const norm = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Los destinos de lo pegado. Las columnas se leen por su título cuando hay títulos —la hoja tiene
// más columnas de las que hacen falta y no siempre en el mismo orden— y por su posición cuando no.
function destinosDeTexto(texto) {
 const filas = filasDeTexto(texto);
 if (!filas.length) return { destinos: [], sinNumero: 0 };
 const cabecera = filas[0].map(norm);
 const busca = (...nombres) => cabecera.findIndex((c) => nombres.includes(c));
 const iTel = busca('telefono', 'tel', 'numero', 'celular', 'whatsapp');
 const iNom = busca('nombre', 'contacto', 'saludo');
 const iFra = busca('frase', 'mensaje personalizado', 'mensaje', 'personalizado');
 const conTitulos = iTel >= 0;
 const cuerpo = conTitulos ? filas.slice(1) : filas;
 const col = conTitulos
  ? { t: iTel, n: iNom >= 0 ? iNom : -1, f: iFra >= 0 ? iFra : -1 }
  : { t: 0, n: 1, f: 2 };

 const destinos = [];
 const vistos = new Set();
 let sinNumero = 0;
 for (const fila of cuerpo) {
  const numero = tel(fila[col.t]);
  if (!numero) { sinNumero += 1; continue; }
  if (vistos.has(numero)) { sinNumero += 1; continue; }
  vistos.add(numero);
  destinos.push({
   telefono: numero,
   nombre: limpio(col.n >= 0 ? fila[col.n] : '', 300),
   frase: limpio(col.f >= 0 ? fila[col.f] : '', 600)
  });
 }
 return { destinos, sinNumero };
}

// El texto que recibiría el contacto, igual que lo arma el servidor antes de guardarlo en el hilo.
function rellenar(plantilla, variables) {
 const partes = [plantilla?.encabezado, plantilla?.cuerpo, plantilla?.pie].filter(Boolean);
 return partes.join('\n\n').replace(/\{\{\s*(\d+)\s*\}\}/g, (marca, n) => variables[Number(n) - 1] ?? marca);
}

// Los reenganches salen un lunes o un viernes, y los decide una persona. Esto no impide enviar otro
// día —una persona puede tener una razón—, solo dice cuál es el próximo de los habituales y lo
// avisa si se va a enviar fuera de ellos. El día es el de Lima, no el del navegador.
const DIAS_DE_ENVIO = [1, 5];   // 1 = lunes, 5 = viernes (getUTCDay en la fecha de Lima)
const ZONA = 'America/Lima';
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// La fecha de Lima de un instante, como {y, m, d, dia} con dia 0-6.
function fechaLima(fecha) {
 const partes = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' })
  .format(fecha).split('-').map(Number);
 const [y, m, d] = partes;
 return { y, m, d, dia: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

// El próximo lunes o viernes, contando hoy si hoy lo es. Devuelve {hoyEsDeEnvio, texto}.
function proximoEnvio(ahora = new Date()) {
 const hoy = fechaLima(ahora);
 const hoyEsDeEnvio = DIAS_DE_ENVIO.includes(hoy.dia);
 for (let i = 0; i < 7; i += 1) {
  const f = new Date(Date.UTC(hoy.y, hoy.m - 1, hoy.d + i));
  if (!DIAS_DE_ENVIO.includes(f.getUTCDay())) continue;
  const nombre = SEMANA[f.getUTCDay()];
  const dia = f.getUTCDate();
  // En minúscula: según la versión de ICU, es-PE devuelve «Diciembre» o «diciembre».
  const mes = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', month: 'long' }).format(f).toLowerCase();
  return { hoyEsDeEnvio, nombre, texto: i === 0 ? `hoy, ${nombre} ${dia} de ${mes}` : `${nombre} ${dia} de ${mes}` };
 }
 return { hoyEsDeEnvio, nombre: '', texto: '' };
}

const resumenDe = (destinos) => {
 const r = { total: 0, pendiente: 0, aprobado: 0, excluido: 0, frenado: 0, enviado: 0, fallo: 0, sinNombre: 0 };
 for (const d of destinos || []) {
  r.total += 1;
  if (r[d.estado] !== undefined) r[d.estado] += 1;
  if (d.estado === 'pendiente' && !String(d.nombre || '').trim()) r.sinNombre += 1;
 }
 return r;
};

const costoDe = (cuantos) => (cuantos * COSTO_USD);

// ── Estado de la vista ────────────────────────────────────────────────────
let root = null;
let client = null;
let llamar = null;
let epoch = 0;
let tandas = [];
let sel = '';
let destinos = [];
let catalogo = null;      // las plantillas aprobadas en Meta, o null si todavía no se pidieron
let errorCatalogo = '';
let etiquetas = null;     // el catálogo de etiquetas con su alcance, o null si no se ha leído
let subiendo = '';        // el nombre de la plantilla que se está subiendo a Meta
let editandoNota = '';    // la etiqueta cuyo «cambio propuesto» se está escribiendo
let errorPl = '';
let cargando = false;
let error = '';
let aviso = '';
let enviando = false;
let nueva = null;         // el formulario de tanda nueva, mientras está abierto
let editando = null;      // {id, campo:'frase'|'nombre', valor}

const activo = (n) => n === epoch;

async function leerTandas() {
 const r = await client.from('lr_acrm_tandas')
  .select('id,nombre,segmento,plantilla,idioma,estado,tope_intentos,espera_dias,creada_en')
  .order('creada_en', { ascending: false }).limit(50);
 if (r.error) throw new Error(r.error.message);
 return r.data || [];
}

async function leerDestinos(tanda) {
 const r = await client.from('lr_acrm_tanda_destinos')
  .select('id,telefono,nombre,frase,estado,motivo,captura,enviado_en')
  .eq('tanda', tanda).order('estado').order('nombre').limit(600);
 if (r.error) throw new Error(r.error.message);
 return r.data || [];
}

async function cargar() {
 if (!client) { error = 'Sin sesión: entra a la Suite para ver las tandas.'; render(); return; }
 const n = epoch;
 cargando = true; error = ''; render();
 try {
  tandas = await leerTandas();
  if (sel && !tandas.some((t) => t.id === sel)) sel = '';
  destinos = sel ? await leerDestinos(sel) : [];
 } catch (e) {
  if (!activo(n)) return;
  error = 'No se pudieron leer las tandas: ' + e.message;
 } finally {
  if (activo(n)) { cargando = false; render(); }
 }
}

// Las plantillas vivas de Meta. No se guardan: una aprobada ayer puede estar pausada hoy, y
// ofrecerla sería ofrecer un envío que falla.
async function cargarCatalogo(forzar) {
 if (catalogo && !forzar) return;
 if (!llamar) { errorCatalogo = 'Esta pantalla no puede hablar con el servidor.'; render(); return; }
 const n = epoch;
 errorCatalogo = '';
 try {
  const r = await llamar('plantillas');
  if (!activo(n)) return;
  catalogo = Array.isArray(r?.plantillas) ? r.plantillas : [];
 } catch (e) {
  if (!activo(n)) return;
  errorCatalogo = 'No se pudo leer la lista de plantillas de Meta: ' + e.message;
 }
 if (activo(n)) render();
}

// Las etiquetas a las que se les puede escribir, con cuántos tienen número. Las de estado
// «fuera» no salen: a esas no se les escribe, y ofrecerlas sería ofrecer un error.
async function cargarEtiquetas() {
 if (etiquetas || !client) return;
 const n = epoch;
 try {
  const r = await client.from('lr_acrm_etiquetas')
   .select('id,nombre,que,estado,plantilla,plantilla_aprobada,aprobada_en,nota')
   .eq('activa', true).order('orden');
  if (r.error) throw new Error(r.error.message);
  const lista = (r.data || []).filter((e) => e.estado !== 'fuera');
  // Una sola pasada para todos y en vivo, no lo guardado: las etiquetas envejecen con los días y
  // un contador que miente donde se decide a quién escribirle es peor que no tenerlo.
  const alcance = await client.rpc('lr_acrm_alcance_todas');
  if (alcance.error) throw new Error(alcance.error.message);
  if (!activo(n)) return;
  etiquetas = lista.map((e) => ({
   ...e,
   leads: Number(alcance.data?.[e.id]?.leads || 0),
   conTelefono: Number(alcance.data?.[e.id]?.con_telefono || 0),
   // A quienes de verdad se les puede escribir hoy: los que aún no recibieron el reenganche de
   // su tramo. Un lead recibe uno por tramo.
   pendientes: Number(alcance.data?.[e.id]?.pendientes || 0),
   // Aprobada quiere decir: lo aprobado es lo que dice hoy. Cambiar el mensaje la deshace.
   aprobada: Boolean(e.aprobada_en && e.plantilla && e.plantilla === e.plantilla_aprobada)
  }));
 } catch (e) {
  if (!activo(n)) return;
  error = 'No se pudieron leer las etiquetas: ' + e.message;
 }
 if (activo(n)) render();
}

const etiquetaDe = (id) => (etiquetas || []).find((e) => e.id === id) || null;
const plantillaDe = (nombre) => (catalogo || []).find((p) => p.nombre === nombre) || null;
const tandaDe = (id) => tandas.find((t) => t.id === id) || null;

async function operar(accion, datos) {
 const r = await client.rpc('lr_acrm_tanda', { p_accion: accion, p_datos: datos });
 if (r.error) throw new Error(r.error.message);
 return r.data;
}

// Las acciones sobre el mensaje de una etiqueta. Releen el catálogo de etiquetas, que es lo que
// la tabla pinta: aprobar o cambiar el mensaje tiene que verse en el acto.
async function conEtiquetas(accion, datos, fn = 'tanda') {
 const n = epoch;
 error = ''; aviso = '';
 try {
  const r = await client.rpc(fn === 'mensaje' ? 'lr_acrm_etiqueta_mensaje' : 'lr_acrm_tanda',
   fn === 'mensaje' ? { p_accion: accion, p_datos: datos } : { p_accion: accion, p_datos: datos });
  if (r.error) throw new Error(r.error.message);
  if (!activo(n)) return;
  etiquetas = null;
  await cargarEtiquetas();
 } catch (e) {
  if (!activo(n)) return;
  error = e.message;
  render();
 }
}

async function hacer(accion, datos, despues) {
 const n = epoch;
 error = ''; aviso = '';
 try {
  const salida = await operar(accion, datos);
  if (!activo(n)) return null;
  if (typeof despues === 'function') despues(salida);
  destinos = sel ? await leerDestinos(sel) : [];
  if (activo(n)) render();
  return salida;
 } catch (e) {
  if (!activo(n)) return null;
  error = e.message;
  render();
  return null;
 }
}

// ── Las plantillas de la casa ─────────────────────────────────────────────
// Los catorce mensajes de reactivación que ya están escritos y aprobados por Meta… en la otra
// cuenta. Las plantillas son de la cuenta de WhatsApp, no del número, y la del agente es otra:
// ahí no hay ninguna. Esto dice cuáles faltan y las sube.
const PIE_DE = (seg) => (seg === 'wa_react_curso_ads' ? 'adsacademy.pe' : 'www.limaretail.com');
const EJEMPLO = ['Marisa', 'Nos consultaste por conexiones entre plataformas y quedó pendiente.'];

function plantillasCasa() {
 const M = window.LRACRMMensajes;
 if (!M?.PLANTILLAS_SEGMENTO) return [];
 return M.PLANTILLAS_SEGMENTO.map((p) => {
  const meta = M.EN_META?.[`${p.seg}|${p.v}`] || null;
  const nombre = meta?.name || '';
  return {
   seg: p.seg, v: p.v, nombre, cuerpo: p.cuerpo,
   pie: PIE_DE(p.seg),
   botones: String(p.botones || '').split('·').map((b) => b.trim()).filter(Boolean),
   enCuenta: Boolean(nombre && plantillaDe(nombre))
  };
 }).filter((p) => p.nombre);
}

// El mensaje que la casa sugiere para una etiqueta: su variante A, o la única que tenga. Es una
// sugerencia, no una regla; el selector deja cambiarla y lo que manda es lo aprobado.
function sugeridaPara(id) {
 const M = window.LRACRMMensajes;
 const clave = Object.keys(M?.EN_META || {}).find((k) => k.split('|')[0] === id);
 return clave ? M.EN_META[clave].name : '';
}

// La tabla que se pedía: una fila por etiqueta, con a cuántos alcanza, el mensaje que le toca,
// la columna de aprobación y el cambio propuesto. Es el paso de antes de la tanda: aquí se
// decide qué se le dice a un grupo, y en la tanda quién lo recibe.
function etiquetasHtml() {
 if (!etiquetas) return `<p class="acrm-tanda-vacio">Leyendo las etiquetas…</p>`;
 if (!etiquetas.length) return `<p class="acrm-tanda-vacio">Todavía no hay etiquetas con gente dentro.</p>`;
 return `<div class="acrm-tanda-casa">
  <p class="label">Mensaje por segmento</p>
  <p class="small">Pasadas las 24 horas desde su último mensaje, cada lead entra a un segmento por tiempo: caliente hasta 7 días, tibio hasta 15 y frío después. Lo que se aprueba acá es qué se le dice a cada uno. Cambiar el mensaje deshace su aprobación, y sin mensaje aprobado no se puede armar la tanda.</p>
  <p class="acrm-tanda-ok" role="status">Los reenganches salen un lunes o un viernes. Próximo: <strong>${esc(proximoEnvio().texto)}</strong>.</p>
  <ul class="acrm-tanda-eti">${etiquetas.map((e) => {
   const nombre = e.plantilla || sugeridaPara(e.id);
   const pl = plantillaDe(nombre);
   const sugerida = !e.plantilla && nombre;
   const opciones = (catalogo || []).map((p) =>
    `<option value="${esc(p.nombre)}" ${p.nombre === nombre ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('');
   const editaNota = editandoNota === e.id;
   return `<li class="${e.aprobada ? 'aprobada' : ''}">
    <div class="acrm-tanda-eti-cab">
     <strong>${esc(e.nombre)}</strong>
     <span class="acrm-tanda-seg">${esc(e.id)}</span>
     <span class="small">${e.pendientes} pendiente${e.pendientes === 1 ? '' : 's'} de este reenganche${e.conTelefono !== e.pendientes ? ` · ${e.conTelefono - e.pendientes} ya lo recibieron` : ''}${e.leads !== e.conTelefono ? ` · ${e.leads - e.conTelefono} sin número` : ''}</span>
     <span class="acrm-tanda-estado ${e.aprobada ? 'aprobado' : 'pendiente'}">${e.aprobada ? 'Aprobado' : 'Sin aprobar'}</span>
    </div>
    <label class="acrm-tanda-eti-pl">Mensaje
     <select data-eti-plantilla="${esc(e.id)}" ${catalogo ? '' : 'disabled'}>
      <option value="">${catalogo ? 'Elige uno' : 'Leyendo…'}</option>${opciones}
     </select>
    </label>
    ${sugerida ? `<p class="small">Sugerido por la casa para este grupo. Apruébalo o cambia el mensaje.</p>` : ''}
    ${pl ? `<p class="acrm-tanda-texto">${esc(rellenar(pl, ['Nombre', 'La frase de cada uno.']))}</p>`
         : nombre ? `<p class="acrm-tanda-motivo">«${esc(nombre)}» no está entre las aprobadas de Meta.</p>` : ''}
    ${editaNota
     ? `<textarea class="acrm-tanda-edita" rows="2" data-eti-nota-valor maxlength="600" aria-label="Cambio propuesto">${esc(e.nota || '')}</textarea>`
     : e.nota ? `<p class="acrm-tanda-motivo">Cambio propuesto: ${esc(e.nota)}</p>` : ''}
    <div class="acrm-tanda-fila-acciones">
     ${editaNota
      ? `<button class="btn primary" type="button" data-eti-nota-guardar="${esc(e.id)}">Guardar</button>
         <button class="btn" type="button" data-eti-nota-cancelar>Cancelar</button>`
      : `<button class="btn ${e.aprobada ? '' : 'primary'}" type="button" data-eti-aprobar="${esc(e.id)}" ${e.aprobada || !nombre ? 'disabled' : ''}>Aprobar</button>
         <button class="btn" type="button" data-eti-nota="${esc(e.id)}">${e.nota ? 'Editar el cambio' : 'Proponer un cambio'}</button>
         <button class="btn" type="button" data-eti-tanda="${esc(e.id)}" ${e.aprobada && e.pendientes ? '' : 'disabled'}>Armar la tanda</button>`}
    </div>
   </li>`;
  }).join('')}</ul>
 </div>`;
}

function plantillasCasaHtml() {
 const lista = plantillasCasa();
 if (!lista.length) return '';
 const faltan = lista.filter((p) => !p.enCuenta);
 return `<div class="acrm-tanda-casa">
  <p class="label">Plantillas de la casa</p>
  <p class="small">Son de la cuenta de WhatsApp, no del número. ${catalogo
   ? `${lista.length - faltan.length} de ${lista.length} están en la cuenta de este número.`
   : 'Leyendo lo que hay en Meta…'}</p>
  ${errorPl ? `<p class="acrm-msg-error" role="alert">${esc(errorPl)}</p>` : ''}
  <ul class="acrm-tanda-casa-lista">${lista.map((p) => `
   <li>
    <code>${esc(p.nombre)}</code>
    <span class="small">${esc(p.seg)} · ${esc(p.v)}</span>
    <span class="acrm-tanda-estado ${p.enCuenta ? 'enviado' : 'pendiente'}">${p.enCuenta ? 'En la cuenta' : 'Falta'}</span>
   </li>`).join('')}</ul>
  ${faltan.length ? `<div class="acrm-tanda-acciones">
   <button class="btn primary" type="button" data-tanda-subir ${subiendo ? 'disabled' : ''}>
    ${subiendo ? `Subiendo… ${subiendo}` : `Crear en Meta las ${faltan.length} que faltan`}</button>
  </div>
  <p class="small">Meta las revisa en minutos. Hasta que las apruebe no se pueden usar, y la lista de arriba lo dirá sola al actualizar.</p>` : ''}
 </div>`;
}

async function subirPlantillas() {
 if (!llamar || subiendo) return;
 const n = epoch;
 const faltan = plantillasCasa().filter((p) => !p.enCuenta);
 let hechas = 0;
 const fallos = [];
 for (const p of faltan) {
  if (!activo(n)) return;
  subiendo = p.nombre;
  errorPl = '';
  render();
  try {
   await llamar('crear_plantilla', {
    nombre: p.nombre, idioma: 'es', categoria: 'MARKETING',
    cuerpo: p.cuerpo, pie: p.pie, botones: p.botones, ejemplo: EJEMPLO
   });
   hechas += 1;
  } catch (e) {
   fallos.push(`${p.nombre}: ${e.message}`);
  }
 }
 if (!activo(n)) return;
 subiendo = '';
 aviso = `${hechas} plantilla${hechas === 1 ? '' : 's'} enviada${hechas === 1 ? '' : 's'} a Meta.`;
 errorPl = fallos.length ? fallos.slice(0, 3).join(' · ') : '';
 await cargarCatalogo(true);
}

// ── Pintar ────────────────────────────────────────────────────────────────
function listaHtml() {
 if (!tandas.length) {
  return `<p class="acrm-tanda-vacio">Todavía no hay ninguna tanda. Se arma desde un segmento, con su mensaje aprobado, o pegando una lista con la frase de cada contacto.</p>`;
 }
 return `<ul class="acrm-tanda-lista">${tandas.map((t) => `
  <li><button type="button" class="acrm-tanda-item ${t.id === sel ? 'sel' : ''}" data-tanda="${esc(t.id)}" aria-pressed="${t.id === sel}">
   <strong>${esc(t.nombre)}</strong>
   <span class="small">${esc(t.plantilla)}${t.segmento ? ' · ' + esc(t.segmento) : ''}</span>
  </button></li>`).join('')}</ul>`;
}

// Desde una etiqueta basta con la etiqueta y la plantilla; pegando, hace falta haber revisado la
// lista. En los dos casos, sin plantilla no hay nada que crear.
function puedeCrear() {
 if (!nueva?.plantilla) return false;
 if (nueva.modo === 'etiqueta') return Boolean(nueva.etiqueta);
 return Boolean(nueva.leidos?.destinos.length && nueva.nombre.trim());
}

function formularioHtml() {
 const opciones = (catalogo || []).map((p) =>
  `<option value="${esc(p.nombre)}" ${nueva.plantilla === p.nombre ? 'selected' : ''}>${esc(p.nombre)} · ${p.variables} variable${p.variables === 1 ? '' : 's'}</option>`).join('');
 const elegida = plantillaDe(nueva.plantilla);
 const eti = etiquetaDe(nueva.etiqueta);
 const opcionesEti = (etiquetas || []).map((e) =>
  `<option value="${esc(e.id)}" ${nueva.etiqueta === e.id ? 'selected' : ''}>${esc(e.nombre)} · ${e.pendientes} pendientes</option>`).join('');
 return `<div class="acrm-tanda-form">
  <div class="acrm-tanda-modo">
   <p class="label">Tanda nueva</p>
   <button class="btn ${nueva.modo === 'etiqueta' ? 'primary' : ''}" type="button" data-tanda-modo="etiqueta">Desde una etiqueta</button>
   <button class="btn ${nueva.modo === 'lista' ? 'primary' : ''}" type="button" data-tanda-modo="lista">Pegando una lista</button>
  </div>
  ${nueva.modo === 'etiqueta' ? `
  <div class="acrm-tanda-campos">
   <label>Etiqueta
    <select data-tanda-campo="etiqueta" ${etiquetas ? '' : 'disabled'}>
     <option value="">${etiquetas ? 'Elige una' : 'Leyendo las etiquetas…'}</option>${opcionesEti}
    </select>
   </label>
   ${eti ? `<p class="small acrm-tanda-que">${esc(eti.que)}${eti.leads !== eti.conTelefono ? ` · ${eti.leads - eti.conTelefono} sin número se quedan fuera` : ''}${eti.conTelefono !== eti.pendientes ? ` · ${eti.conTelefono - eti.pendientes} ya recibieron el de este tramo` : ''}</p>` : ''}
  </div>` : ''}
  <div class="acrm-tanda-campos">
   <label>Nombre<input type="text" data-tanda-campo="nombre" value="${esc(nueva.nombre)}" placeholder="${esc(eti ? eti.nombre : 'Reactivación leads nuevos')}" maxlength="120"></label>
   ${nueva.modo === 'lista' ? `<label>Segmento<input type="text" data-tanda-campo="segmento" value="${esc(nueva.segmento)}" placeholder="wa_lead_nuevo" maxlength="60"></label>` : ''}
   <label>Plantilla
    <select data-tanda-campo="plantilla" ${catalogo ? '' : 'disabled'}>
     <option value="">${catalogo ? 'Elige una' : 'Leyendo las de Meta…'}</option>${opciones}
    </select>
   </label>
   <label>Tope de intentos<input type="number" min="0" max="20" data-tanda-campo="tope_intentos" value="${esc(nueva.tope_intentos)}"></label>
   <label>Días de espera<input type="number" min="0" max="365" data-tanda-campo="espera_dias" value="${esc(nueva.espera_dias)}"></label>
  </div>
  <p class="small">Un lead recibe un reenganche por tramo —caliente, tibio, frío— y como mucho tres. Con 3 días de espera, un lunes y un viernes no le llegan seguidos. El freno que no se apaga: a quien escriba después de que aprueben su mensaje no le sale nada.</p>
  ${errorCatalogo ? `<p class="acrm-msg-error" role="alert">${esc(errorCatalogo)}</p>` : ''}
  ${elegida ? `<pre class="acrm-tanda-muestra">${esc(rellenar(elegida, ['Nombre', 'La frase de cada uno.']))}</pre>` : ''}
  ${nueva.modo === 'lista' ? `
  <label class="acrm-tanda-pegar">Pega la lista: teléfono, nombre y frase
   <textarea rows="6" data-tanda-campo="pegado" placeholder="telefono	nombre	frase">${esc(nueva.pegado)}</textarea>
  </label>
  ${nueva.leidos ? `<p class="small">${nueva.leidos.destinos.length} contacto${nueva.leidos.destinos.length === 1 ? '' : 's'} con número${nueva.leidos.sinNumero ? ` · ${nueva.leidos.sinNumero} descartado${nueva.leidos.sinNumero === 1 ? '' : 's'} por repetido o sin número` : ''}</p>` : ''}` : ''}
  <div class="acrm-tanda-acciones">
   ${nueva.modo === 'lista' ? '<button class="btn" type="button" data-tanda-leer>Revisar la lista</button>' : ''}
   <button class="btn primary" type="button" data-tanda-crear ${puedeCrear() ? '' : 'disabled'}>Crear la tanda</button>
   <button class="btn" type="button" data-tanda-cancelar>Cancelar</button>
  </div>
 </div>`;
}

function filaHtml(d, plantilla, segmento) {
 const variables = [d.nombre || '', d.frase || ''];
 const texto = plantilla ? rellenar(plantilla, variables) : '';
 const editaFrase = editando?.id === d.id && editando.campo === 'frase';
 const editaNombre = editando?.id === d.id && editando.campo === 'nombre';
 const bloqueado = d.estado === 'enviado' || d.estado === 'fallo';
 const sinNombre = !String(d.nombre || '').trim();
 return `<li class="acrm-tanda-fila ${esc(d.estado)}">
  <div class="acrm-tanda-fila-cab">
   ${segmento ? `<span class="acrm-tanda-seg">${esc(segmento)}</span>` : ''}
   ${editaNombre
    ? `<input type="text" class="acrm-tanda-edita" data-tanda-valor value="${esc(editando.valor)}" maxlength="300" aria-label="Nombre del contacto">`
    : `<strong>${sinNombre ? '<em>sin nombre</em>' : esc(d.nombre)}</strong>`}
   <span class="small">${esc(d.telefono)}${d.captura ? '' : ' · todavía no es un lead'}</span>
   <span class="acrm-tanda-estado ${esc(d.estado)}">${esc(ESTADOS[d.estado] || d.estado)}</span>
  </div>
  ${d.motivo ? `<p class="acrm-tanda-motivo">${esc(d.motivo)}</p>` : ''}
  ${editaFrase
   ? `<textarea class="acrm-tanda-edita" rows="3" data-tanda-valor aria-label="Frase del contacto" maxlength="600">${esc(editando.valor)}</textarea>`
   : `<p class="acrm-tanda-texto">${esc(texto || d.frase)}</p>`}
  <div class="acrm-tanda-fila-acciones">
   ${editaFrase || editaNombre
    ? `<button class="btn primary" type="button" data-tanda-guardar="${esc(d.id)}">Guardar</button>
       <button class="btn" type="button" data-tanda-cancelar-edicion>Cancelar</button>`
    : `${bloqueado ? '' : `
       <button class="btn ${d.estado === 'pendiente' ? 'primary' : ''}" type="button" data-tanda-aprobar="${esc(d.id)}" ${d.estado === 'aprobado' || sinNombre ? 'disabled' : ''}>Aprobar</button>
       <button class="btn" type="button" data-tanda-excluir="${esc(d.id)}" ${d.estado === 'excluido' ? 'disabled' : ''}>Excluir</button>
       <button class="btn" type="button" data-tanda-editar="${esc(d.id)}|frase">Editar frase</button>
       <button class="btn" type="button" data-tanda-editar="${esc(d.id)}|nombre">Editar nombre</button>`}`}
  </div>
  ${sinNombre && !bloqueado ? `<p class="small acrm-tanda-aviso">Meta no acepta una variable vacía: sin nombre esta plantilla no sale. Escríbele uno o exclúyelo y mándaselo a mano.</p>` : ''}
 </li>`;
}

function detalleHtml() {
 const t = tandaDe(sel);
 if (!t) return '';
 const plantilla = plantillaDe(t.plantilla);
 const r = resumenDe(destinos);
 const costo = costoDe(r.aprobado);
 return `<div class="acrm-tanda-detalle">
  <div class="acrm-tanda-detalle-cab">
   <div>
    <strong>${esc(t.nombre)}</strong>
    <p class="small">Plantilla ${esc(t.plantilla)}${plantilla ? '' : ' · no está entre las aprobadas de Meta'} ·
     ${t.tope_intentos ? `tope de ${t.tope_intentos} intentos` : 'sin tope de intentos'} ·
     ${t.espera_dias ? `${t.espera_dias} días de espera` : 'sin espera entre tandas'}</p>
   </div>
   <button class="btn" type="button" data-tanda-refrescar ${cargando ? 'disabled' : ''}>${cargando ? 'Cargando…' : 'Actualizar'}</button>
  </div>
  <p class="acrm-tanda-cifras" role="status">
   ${r.total} contacto${r.total === 1 ? '' : 's'} ·
   <strong>${r.aprobado} aprobado${r.aprobado === 1 ? '' : 's'}</strong> ·
   ${r.pendiente} sin revisar · ${r.excluido} excluido${r.excluido === 1 ? '' : 's'} ·
   ${r.frenado} frenado${r.frenado === 1 ? '' : 's'} · ${r.enviado} enviado${r.enviado === 1 ? '' : 's'}${r.fallo ? ` · ${r.fallo} con fallo` : ''}
  </p>
  <p class="small">Enviar los ${r.aprobado} aprobados abre ${r.aprobado} conversación${r.aprobado === 1 ? '' : 'es'} de marketing: unos ${costo.toFixed(2)} dólares.${r.sinNombre ? ` ${r.sinNombre} no se pueden aprobar porque no tienen nombre.` : ''}</p>
  ${!plantilla && catalogo ? `<p class="acrm-msg-error" role="alert">La plantilla «${esc(t.plantilla)}» no está entre las aprobadas de la cuenta. Mientras siga así, el envío va a rechazar cada destino.</p>` : ''}
  ${error ? `<p class="acrm-msg-error" role="alert">${esc(error)}</p>` : ''}
  ${aviso ? `<p class="acrm-tanda-ok" role="status">${esc(aviso)}</p>` : ''}
  <div class="acrm-tanda-acciones">
   <button class="btn" type="button" data-tanda-aprobar-todos ${r.pendiente ? '' : 'disabled'}>Aprobar los ${r.pendiente} sin revisar</button>
   <button class="btn primary" type="button" data-tanda-enviar ${r.aprobado && !enviando && plantilla ? '' : 'disabled'}>${enviando ? 'Enviando…' : `Enviar los ${r.aprobado} aprobados`}</button>
  </div>
  <ul class="acrm-tanda-filas">${destinos.map((d) => filaHtml(d, plantilla, t.segmento)).join('')}</ul>
 </div>`;
}

function render() {
 if (!root) return;
 root.innerHTML = `
  <div class="acrm-tanda-cuerpo">
   <div class="acrm-tanda-col">
    <div class="acrm-tanda-col-cab">
     <p class="label">Tandas</p>
     <button class="btn" type="button" data-tanda-nueva ${nueva ? 'disabled' : ''}>Nueva</button>
    </div>
    ${listaHtml()}
   </div>
   <div class="acrm-tanda-vista">
    ${nueva ? formularioHtml() : (sel ? detalleHtml() : `
     ${aviso ? `<p class="acrm-tanda-ok" role="status">${esc(aviso)}</p>` : ''}
     ${error ? `<p class="acrm-msg-error" role="alert">${esc(error)}</p>` : ''}
     ${etiquetasHtml()}
     ${plantillasCasaHtml()}`)}
    ${!nueva && !sel && error ? `<p class="acrm-msg-error" role="alert">${esc(error)}</p>` : ''}
   </div>
  </div>`;
 enlazar();
}

function enlazar() {
 const on = (sel2, fn) => root.querySelectorAll(sel2).forEach((el) => { el.onclick = () => fn(el); });

 on('[data-tanda]', (el) => { sel = el.dataset.tanda; nueva = null; editando = null; aviso = ''; void cargar(); });
 on('[data-tanda-refrescar]', () => void cargar());
 on('[data-tanda-subir]', () => void subirPlantillas());

 // ── La tabla de etiquetas ──
 root.querySelectorAll('[data-eti-plantilla]').forEach((el) => {
  el.onchange = () => void conEtiquetas('plantilla_de_etiqueta',
   { etiqueta: el.dataset.etiPlantilla, plantilla: el.value });
 });
 on('[data-eti-aprobar]', (el) => void conEtiquetas('aprobar', { etiqueta: el.dataset.etiAprobar }, 'mensaje'));
 on('[data-eti-nota]', (el) => { editandoNota = el.dataset.etiNota; render(); });
 on('[data-eti-nota-cancelar]', () => { editandoNota = ''; render(); });
 on('[data-eti-nota-guardar]', (el) => {
  const caja = root.querySelector('[data-eti-nota-valor]');
  const nota = caja ? caja.value : '';
  editandoNota = '';
  void conEtiquetas('nota', { etiqueta: el.dataset.etiNotaGuardar, nota }, 'mensaje');
 });
 on('[data-eti-tanda]', (el) => {
  const e = etiquetaDe(el.dataset.etiTanda);
  if (!e) return;
  nueva = { modo: 'etiqueta', etiqueta: e.id, nombre: e.nombre, segmento: '', plantilla: e.plantilla,
            tope_intentos: 3, espera_dias: 3, pegado: '', leidos: null };
  sel = ''; error = ''; aviso = '';
  render();
  void cargarCatalogo();
 });

 on('[data-tanda-nueva]', () => {
  nueva = { modo: 'etiqueta', etiqueta: '', nombre: '', segmento: '', plantilla: '', tope_intentos: 3, espera_dias: 3, pegado: '', leidos: null };
  sel = ''; error = ''; aviso = '';
  render();
  void cargarCatalogo();
  void cargarEtiquetas();
 });
 on('[data-tanda-modo]', (el) => {
  if (!nueva) return;
  nueva.modo = el.dataset.tandaModo;
  render();
  if (nueva.modo === 'etiqueta') void cargarEtiquetas();
 });
 on('[data-tanda-cancelar]', () => { nueva = null; render(); });

 root.querySelectorAll('[data-tanda-campo]').forEach((el) => {
  el.oninput = () => {
   if (!nueva) return;
   const campo = el.dataset.tandaCampo;
   nueva[campo] = el.type === 'number' ? Number(el.value) : el.value;
   // Cambiar la plantilla cambia la muestra; lo demás no necesita repintar y repintar borraría
   // lo que se está escribiendo.
   if (campo === 'plantilla') render();
  };
  if (el.tagName === 'SELECT') el.onchange = () => {
   if (!nueva) return;
   const campo = el.dataset.tandaCampo;
   nueva[campo] = el.value;
   // Elegir la etiqueta trae su mensaje ya asignado, que es el camino normal: una etiqueta
   // tiene un mensaje que le corresponde y no hay que volver a elegirlo cada semana.
   if (campo === 'etiqueta') {
    const e = etiquetaDe(el.value);
    if (e?.plantilla) nueva.plantilla = e.plantilla;
    if (e && !nueva.nombre.trim()) nueva.nombre = e.nombre;
   }
   render();
  };
 });

 on('[data-tanda-leer]', () => {
  if (!nueva) return;
  const caja = root.querySelector('[data-tanda-campo="pegado"]');
  if (caja) nueva.pegado = caja.value;
  nueva.leidos = destinosDeTexto(nueva.pegado);
  render();
 });

 on('[data-tanda-crear]', async () => {
  if (!puedeCrear()) return;
  const comun = {
   nombre: nueva.nombre, plantilla: nueva.plantilla,
   idioma: plantillaDe(nueva.plantilla)?.idioma || 'es',
   tope_intentos: Number(nueva.tope_intentos) || 0,
   espera_dias: Number(nueva.espera_dias) || 0
  };
  const salida = nueva.modo === 'etiqueta'
   ? await hacer('crear_de_etiqueta', { ...comun, etiqueta: nueva.etiqueta })
   : await hacer('crear', { ...comun, segmento: nueva.segmento, destinos: nueva.leidos.destinos });
  if (!salida?.id) return;
  sel = salida.id; nueva = null;
  aviso = `Tanda creada con ${salida.creados} contacto${salida.creados === 1 ? '' : 's'}.`;
  await cargar();
 });

 on('[data-tanda-aprobar]', (el) => void hacer('aprobar', { id: el.dataset.tandaAprobar }));
 on('[data-tanda-excluir]', (el) => void hacer('excluir', { id: el.dataset.tandaExcluir, motivo: 'Excluido a mano' }));
 on('[data-tanda-aprobar-todos]', () => void hacer('aprobar_todos', { tanda: sel }, (s) => {
  aviso = `${s.aprobados} aprobado${s.aprobados === 1 ? '' : 's'}.` + (s.sin_nombre ? ` ${s.sin_nombre} se quedaron sin aprobar por no tener nombre.` : '');
 }));

 on('[data-tanda-editar]', (el) => {
  const [id, campo] = String(el.dataset.tandaEditar).split('|');
  const d = destinos.find((x) => x.id === id);
  if (!d) return;
  editando = { id, campo, valor: campo === 'frase' ? (d.frase || '') : (d.nombre || '') };
  render();
 });
 on('[data-tanda-cancelar-edicion]', () => { editando = null; render(); });
 on('[data-tanda-guardar]', async (el) => {
  if (!editando) return;
  const caja = root.querySelector('[data-tanda-valor]');
  const valor = caja ? caja.value : editando.valor;
  const campo = editando.campo;
  editando = null;
  await hacer(campo, { id: el.dataset.tandaGuardar, [campo]: valor });
 });

 on('[data-tanda-enviar]', async () => {
  const r = resumenDe(destinos);
  const t = tandaDe(sel);
  if (!r.aprobado || !t) return;
  const fuera = proximoEnvio();
  const aviso = fuera.hoyEsDeEnvio ? '' : ` Hoy no es lunes ni viernes: el próximo habitual es ${fuera.texto}.`;
  const pregunta = `Van a salir ${r.aprobado} mensaje${r.aprobado === 1 ? '' : 's'} con la plantilla «${t.plantilla}». `
   + `Son unos ${costoDe(r.aprobado).toFixed(2)} dólares en conversaciones de marketing y no se pueden deshacer.${aviso} ¿Enviar?`;
  if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(pregunta)) return;
  await enviar();
 });

 const valor = root.querySelector('[data-tanda-valor]');
 if (valor) {
  valor.oninput = () => { if (editando) editando.valor = valor.value; };
  valor.focus();
 }
 const nota = root.querySelector('[data-eti-nota-valor]');
 if (nota) nota.focus();
}

// El envío va de a poco: la función manda un puñado por llamada y dice si quedan. Se vuelve a
// llamar mientras queden y mientras la vista siga abierta, que es lo que hace que cerrarla pare
// la tanda en vez de dejarla corriendo a ciegas.
async function enviar() {
 if (!llamar || enviando) return;
 const n = epoch;
 const tanda = sel;
 enviando = true; error = ''; aviso = ''; render();
 let enviados = 0;
 let fallos = 0;
 try {
  for (let vuelta = 0; vuelta < 30; vuelta += 1) {
   const r = await llamar('tanda_enviar', { tanda, tope: 20 });
   // Se para si la vista se fue de la pantalla. Un repintado del anfitrión no cuenta: ahí el
   // panel se reengancha a su nodo nuevo y sigue.
   if (!activo(n) || sel !== tanda || !root || !root.isConnected) return;
   enviados += Number(r?.enviados || 0);
   fallos += Number(r?.fallos || 0);
   destinos = await leerDestinos(tanda);
   aviso = `${enviados} enviado${enviados === 1 ? '' : 's'}${fallos ? `, ${fallos} con fallo` : ''}…`;
   render();
   if (!r?.quedan) break;
  }
  aviso = `Listo: ${enviados} enviado${enviados === 1 ? '' : 's'}${fallos ? `, ${fallos} con fallo` : ''}.`;
 } catch (e) {
  if (!activo(n)) return;
  error = 'El envío se detuvo: ' + e.message;
 } finally {
  if (activo(n)) {
   enviando = false;
   try { destinos = sel ? await leerDestinos(sel) : []; } catch (_) { /* el aviso ya está puesto */ }
   render();
  }
 }
}

function unmount() {
 epoch += 1;
 root = null; client = null; llamar = null;
 tandas = []; sel = ''; destinos = []; catalogo = null; errorCatalogo = ''; etiquetas = null;
 cargando = false; error = ''; aviso = ''; enviando = false; nueva = null; editando = null;
 subiendo = ''; errorPl = ''; editandoNota = '';
}

// La ficha que la aloja se repinta por su cuenta —un evento de Realtime, cambiar el periodo— y
// cada repintado rehace su DOM. Volver a montar en el nodo nuevo no puede costar perder la lista
// a medio pegar ni cortar un envío en curso: si es el mismo cliente, esto solo se reengancha.
function mount(element, db, { llamar: fn } = {}) {
 if (typeof fn === 'function') llamar = fn;
 if (root && element && client === db) { root = element; render(); return; }
 unmount();
 if (typeof fn === 'function') llamar = fn;
 root = element; client = db;
 if (!root) return;
 render();
 void cargar();
 void cargarCatalogo();
 // La tabla de mensaje por segmento vive en la pantalla de entrada, no detrás de «Nueva»: sin
 // esta carga se quedaba para siempre en «Leyendo las etiquetas…» hasta que alguien pulsaba otro
 // botón. Es lo que se veía desde que se añadió la tabla.
 void cargarEtiquetas();
}

window.LRACRMTandas = {
 mount, unmount, render,
 filasDeTexto, destinosDeTexto, rellenar, resumenDe, costoDe, tel, proximoEnvio,
 ESTADOS, COSTO_USD
};
})();
