/* Claves de dia y de mes, y las etiquetas de los selectores de meses.
   Sin estado y sin dependencias: se copia a otro proyecto tal cual. Ver MODULARIDAD.md. */
(function (root) {
  'use strict';
  function sumarDias(fecha, dias) {
    const base = parseDayKey(fecha);
    return localDayKey(new Date(base.getFullYear(), base.getMonth(), base.getDate() + dias));
  }

  function localDayKey(value = Date.now()) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function localMonthKey(value = Date.now()) {
    if (typeof value === "string") {
      const dateOnly = value.trim().match(/^(\d{4}-\d{2})-\d{2}$/);
      if (dateOnly) return dateOnly[1];
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  }

  function dayKeyFrom(year, month, day) {
    return localDayKey(new Date(year, month - 1, day));
  }

  function parseDayKey(key) {
    const [year, month, day] = String(key).split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function dayCount(start, end) {
    return Math.round((parseDayKey(end) - parseDayKey(start)) / 86400000) + 1;
  }

  const SHEET_MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const SHEET_MONTH_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

  // Los meses de los selectores de Pendientes y Cotizaciones se arman al dibujar, nunca al
  // cargar el archivo: SHEET_MONTH_NAMES y SHEET_MONTH_SHORT son const declaradas aquí arriba,
  // y una const calculada que las usara antes de su línea rompería todo el script con un
  // ReferenceError. Por eso son funciones y no una lista. Antes había una lista escrita a mano
  // con los doce meses de 2026: desde el 1 de enero de 2027 el selector de Pendientes no tenía
  // ninguna opción que marcar y el navegador mostraba «Enero 2026» mientras el filtro usaba
  // 2027-01, sin forma de volver sin recargar.
  const SUITE_MONTH_FLOOR = "2026-01";

  // "2027-01" → "Enero 2027". Arma el nombre desde la clave, así que nunca se escapa el crudo.
  function monthLabelFor(id) {
    const match = String(id || "").match(/^(\d{4})-(\d{2})$/);
    if (!match) return String(id || "");
    const name = SHEET_MONTH_NAMES[Number(match[2]) - 1];
    if (!name) return String(id);
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${match[1]}`;
  }

  function monthShortFor(id) {
    const match = String(id || "").match(/^(\d{4})-(\d{2})$/);
    if (!match) return String(id || "");
    return SHEET_MONTH_SHORT[Number(match[2]) - 1] || String(id);
  }

  function shiftMonthKey(id, months) {
    const match = String(id || "").match(/^(\d{4})-(\d{2})$/);
    if (!match) return "";
    return localMonthKey(new Date(Number(match[1]), Number(match[2]) - 1 + months, 1));
  }

  // Devuelve [id, abreviatura, etiqueta] desde el mes más antiguo que haga falta hasta el mes
  // actual más `ahead`. En extraIds van los meses que tienen datos y el que está elegido, para
  // que el selector nunca se quede sin la opción marcada.
  function suiteMonthLabels(extraIds = [], ahead = 2) {
    const valid = [...new Set(extraIds.filter((id) => /^\d{4}-\d{2}$/.test(String(id || ""))))];
    const current = localMonthKey();
    const first = valid.reduce((min, id) => (id < min ? id : min), SUITE_MONTH_FLOOR);
    const last = valid.reduce((max, id) => (id > max ? id : max), shiftMonthKey(current, ahead) || current);
    const out = [];
    let cursor = first;
    // El tope corta el bucle si alguna clave llegara corrupta pese al filtro.
    for (let guard = 0; cursor && cursor <= last && guard < 600; guard += 1) {
      out.push([cursor, monthShortFor(cursor), monthLabelFor(cursor)]);
      cursor = shiftMonthKey(cursor, 1);
    }
    return out;
  }

  const api = {SHEET_MONTH_NAMES, SHEET_MONTH_SHORT, SUITE_MONTH_FLOOR, monthLabelFor, monthShortFor, shiftMonthKey, suiteMonthLabels, localDayKey, localMonthKey, parseDayKey, dayKeyFrom, dayCount, sumarDias};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRFechas = api;
})(typeof window === 'undefined' ? globalThis : window);
