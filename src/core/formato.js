/* Formato de numeros, dinero, porcentajes y fechas, mas escapeHtml.
   Sin estado y sin dependencias: se copia a otro proyecto tal cual. Ver MODULARIDAD.md. */
(function (root) {
  'use strict';
  const number = new Intl.NumberFormat("es-PE", {
    maximumFractionDigits: 0
  });
  const money = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    maximumFractionDigits: 0
  });
  const moneyCents = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    maximumFractionDigits: 2,
    minimumFractionDigits: 2
  });
  const percent = new Intl.NumberFormat("es-PE", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1
  });
  const dates = new Intl.DateTimeFormat("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });

  const fmtNumber = (value) => number.format(value);
  const fmtMoney = (value) => money.format(value).replace(/\s/g, " ");
  const fmtMoneyCents = (value) => moneyCents.format(value).replace(/\s/g, " ");
  const fmtPercent = (value) => `${percent.format(value * 100)}%`;
  const fmtMetricPercent = (value) => `${percent.format(value)}%`;
  const fmtDate = (value) => {
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime()) ? "—" : dates.format(date);
  };
  const fmtDateTime = (value) =>
    new Intl.DateTimeFormat("es-PE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(value));
  const escapeHtml = (value = "") =>
    String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  const signedMoney = (value) => `${value > 0 ? "+" : ""}${fmtMoney(value)}`;
  const api = {number, money, moneyCents, percent, dates, fmtNumber, fmtMoney, fmtMoneyCents, fmtPercent, fmtMetricPercent, fmtDate, fmtDateTime, escapeHtml, signedMoney};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRFormato = api;
})(typeof window === 'undefined' ? globalThis : window);
