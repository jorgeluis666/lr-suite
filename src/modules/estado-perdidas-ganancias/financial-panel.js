(function (root) {
  'use strict';

  // El panel de pérdidas y ganancias: el estado de cuenta, los gráficos, la tabla de ventas, las
  // métricas, la vista mensual y el aviso de sincronización. 17 declaraciones y 606 líneas que el
  // index.html ya no tiene que cargar.
  //
  // Ojo con el vecino: financial-sources.js, en esta misma carpeta, exporta LRFinancialSources y hace
  // otra cosa —de dónde sale cada cifra de inversión—. Este es LRFinancialPanel, el que dibuja.
  //
  // Ocho «financial*» se quedaron en el index, y no por capricho. La raíz es una sola:
  //
  //   financialModel lee keywordsModel, un «let» que el index reasigna en dos sitios. Si saliera, la
  //   copia se congelaría y el panel calcularía con la inversión de Google de antes: no fallaría
  //   nada, daría cifras viejas. Es el segundo corte.
  //
  // Y de ahí cae el resto en cascada: financialPeriod llama a financialModel, financialIndicatorRows
  // llama a financialPeriod, y financialModule es además el marco de la pantalla. Por eso
  // financialIndicatorRows aparece abajo entre lo que llega por configurar(): se queda fuera y se le
  // pasa, para que cada llamada lea el valor de verdad.
  //
  // panelFinancial es el objeto de estado que se agrupó justo antes de esta extracción (ver
  // MODULARIDAD.md). Mientras los nueve «let financial*» fueron variables sueltas, esto no se podía
  // hacer.

  // DEPENDENCIAS IMPLÍCITAS — 17 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 3 módulos:
  //   LRFormato  escapeHtml (42 veces), fmtMoney (8 veces), fmtMoneyCents (8 veces),
  //              normalizeText (5 veces), fmtNumber (3 veces), fmtPercent, fmtDateTime,
  //              signedMoney, fmtDate
  //   LRFechas   dayKeyFrom (7 veces), localDayKey (6 veces), parseDayKey (3 veces),
  //              SHEET_MONTH_SHORT, monthLabelFor, dayCount
  //   LRIconos   icons (5 veces)
  //
  // Y usa el objeto global entero de otro módulo, no un nombre suelto suyo:
  //   LRFinancialSources

  let suiteUserForEmail = () => {};
  let keywordsAgencyLoad = () => {};
  let panelFinancial = {};
  let FINANCIAL_STALE_HOURS = 0;
  let variation = () => {};
  let trend = () => {};
  let metric = () => {};
  let compactMoney = () => {};
  let financialIndicatorRows = () => {};

  function configurar(deps) {
    if (deps.suiteUserForEmail !== undefined) suiteUserForEmail = deps.suiteUserForEmail;
    if (deps.keywordsAgencyLoad !== undefined) keywordsAgencyLoad = deps.keywordsAgencyLoad;
    if (deps.panelFinancial !== undefined) panelFinancial = deps.panelFinancial;
    if (deps.FINANCIAL_STALE_HOURS !== undefined) FINANCIAL_STALE_HOURS = deps.FINANCIAL_STALE_HOURS;
    if (deps.variation !== undefined) variation = deps.variation;
    if (deps.trend !== undefined) trend = deps.trend;
    if (deps.metric !== undefined) metric = deps.metric;
    if (deps.compactMoney !== undefined) compactMoney = deps.compactMoney;
    if (deps.financialIndicatorRows !== undefined) financialIndicatorRows = deps.financialIndicatorRows;
  }

  function financialSyncPanel(model) {
    const syncedAt = model?.syncedAt ? new Date(model.syncedAt) : null;
    const validSync = syncedAt && !Number.isNaN(syncedAt.getTime());
    const requester = model?.requestedBy ? suiteUserForEmail(model.requestedBy)?.name || model.requestedBy : "";
    const origin = !model
      ? ""
      : model.trigger === "manual"
        ? `Actualización manual${requester ? ` · ${requester}` : ""}`
        : model.trigger === "instalacion"
          ? "Primera carga"
          : "Actualización automática";
    const monthlyAds = model?.platforms.find((platform) => platform.monthly)?.monthly;
    const adsSource = monthlyAds
      ? `Google Ads por mes: ${monthlyAds.size} ${monthlyAds.size === 1 ? "informe" : "informes"} de Drive`
      : keywordsAgencyLoad().loading || keywordsAgencyLoad().syncing
        ? "Google Ads por mes: cargando informes de Drive…"
        : "";
    return `
      <div class="financial-sync">
        <div class="financial-sync-info">
          <p class="small">Google Sheets · diario a las 6:00 a. m.</p>
          <strong>${validSync ? `Actualizado ${escapeHtml(fmtDateTime(syncedAt))}` : "Sin sincronizar"}</strong>
          ${origin ? `<p class="small">${escapeHtml(origin)}</p>` : ""}
          ${adsSource ? `<p class="small">${escapeHtml(adsSource)}</p>` : ""}
        </div>
        <button class="btn primary" type="button" data-financial-sync ${panelFinancial.syncing ? "disabled" : ""}>
          <span class="financial-sync-icon ${panelFinancial.syncing ? "spinning" : ""}">${icons.refresh}</span>
          ${panelFinancial.syncing ? "Actualizando…" : "Actualizar"}
        </button>
      </div>
    `;
  }

  function financialNotices(model) {
    const notices = [];
    if (panelFinancial.error) {
      notices.push(`<div class="financial-notice error" role="alert">${escapeHtml(panelFinancial.error)}</div>`);
    }
    const syncedAt = model?.syncedAt ? new Date(model.syncedAt).getTime() : 0;
    if (syncedAt && Date.now() - syncedAt > FINANCIAL_STALE_HOURS * 3600000) {
      notices.push(
        `<div class="financial-notice">La última actualización tiene más de un día. Revisa el cron <code>lr-suite-financial-daily</code> en Supabase.</div>`
      );
    }
    // Lo que la hoja trae y el tablero no cuenta. Sin estos avisos desaparece sin rastro: una
    // fecha mal escrita o una venta del año que viene simplemente no aparecían en ningún lado.
    if (model?.invalidDates) {
      notices.push(
        `<div class="financial-notice">${model.invalidDates} ${
          model.invalidDates === 1 ? "venta tiene" : "ventas tienen"
        } una fecha no válida en la pestaña Ventas (día/mes/año) y no se ${
          model.invalidDates === 1 ? "cuenta" : "cuentan"
        }.</div>`
      );
    }
    if (model?.otherYears?.count) {
      notices.push(
        `<div class="financial-notice">${model.otherYears.count} ${
          model.otherYears.count === 1 ? "venta es" : "ventas son"
        } de otro año (${fmtMoney(model.otherYears.billed)}) y no ${
          model.otherYears.count === 1 ? "entra" : "entran"
        } en ${model.year}.</div>`
      );
    }
    if (keywordsAgencyLoad().error) {
      notices.push(`<div class="financial-notice">Inversión mensual de Google Ads: ${escapeHtml(keywordsAgencyLoad().error)}</div>`);
    }
    return notices.join("");
  }

  function financialCompareCard(period, previous, model) {
    const change = (now, before) => {
      if (now === null || before === null || before === undefined || !before) return "<strong>—</strong>";
      const value = variation(now, before);
      return `<strong class="${value < 0 ? "negative" : "up"}">${value > 0 ? "+" : ""}${value.toFixed(1)}%</strong>`;
    };
    const subtitle = period.isTotal
      ? `${period.range} · ${period.salesCount} ventas y ${period.quotes ?? "—"} cotizaciones registradas en la hoja`
      : previous
        ? `${period.label} frente a ${previous.label}`
        : `${period.label} · no hay un mes anterior en la hoja para comparar`;
    const grid = period.isTotal
      ? `
          <span>Facturación<strong>${fmtMoney(period.billed)}</strong></span>
          <span>Inversión<strong>${period.investment === null ? "—" : fmtMoney(period.investment)}</strong></span>
          <span>Resultado<strong class="${period.result === null ? "" : period.result < 0 ? "negative" : "up"}">${period.result === null ? "—" : fmtMoney(period.result)}</strong></span>
          <span>ROAS<strong>${period.roas === null ? "—" : `${period.roas.toFixed(2)}x`}</strong></span>`
      : `
          <span>Facturación${change(period.billed, previous?.billed)}</span>
          <span>Monto cotizado${change(period.quoted, previous?.quoted)}</span>
          <span>Ventas<strong>${period.salesCount}${previous ? ` vs. ${previous.salesCount}` : ""}</strong></span>
          <span>Tasa de cierre<strong>${period.closeRate === null ? "—" : fmtPercent(period.closeRate)}</strong></span>`;
    return `
      <div class="compare-card">
        <div class="compare-left">
          <span class="compare-icon">${icons.trend}</span>
          <div>
            <p class="compare-title">${period.isTotal ? "Consolidado del año" : "Comparativo contra el mes anterior"}</p>
            <p class="small">${escapeHtml(subtitle)}</p>
          </div>
          <select class="compare-period" data-financial-period aria-label="Periodo del estado de resultados">
            <option value="ytd" ${period.isTotal ? "selected" : ""}>Acumulado ${model.year}</option>
            ${model.months.map((month) => `<option value="${month.id}" ${period.id === month.id ? "selected" : ""}>${escapeHtml(month.label)}</option>`).join("")}
          </select>
        </div>
        <div class="compare-grid">${grid}</div>
      </div>
    `;
  }

  function financialMetrics(model, period, previous) {
    const trendFor = (now, before) =>
      previous && now !== null && before !== null && before !== undefined && before ? variation(now, before) : null;
    const versus = (now, before) =>
      previous && now !== null && before !== null && before !== undefined ? `${signedMoney(now - before)} vs. ${previous.label}` : "";

    // Meta Ads y Google Ads dentro de la misma tarjeta. Una plataforma sin dato en el periodo queda en "—".
    const platformRows = model.platforms
      .map((platform) => {
        const line = period.investmentLines.find((item) => item.key === normalizeText(platform.name));
        return `<div class="financial-platform"><span>${escapeHtml(platform.name)}</span><strong>${line ? fmtMoney(line.amount) : "—"}</strong></div>`;
      })
      .join("");
    const missingNames = period.investmentMissing.map((item) => item.label).join(" y ");
    // Una plataforma a la que le faltan meses deja el Acumulado corto. Se nombra el mes que
    // falta, que es lo que permite ir a buscarlo a Drive.
    const partialNote = (period.investmentPartial || [])
      .map((item) => `${item.label} sin informe de ${item.months.join(", ")}`)
      .join("; ");
    const investmentNote =
      period.investment === null
        ? period.isTotal
          ? "La hoja no registra inversión"
          : "Sin informes de inversión para este mes"
        : missingNames
          ? `No incluye ${missingNames}: sin informe mensual`
          : partialNote || "";
    const investmentTrend = trendFor(period.investment, previous?.investment);
    const investmentCard = `
      <article class="metric-card">
        <div class="metric-head">
          <p class="metric-label">Inversión publicitaria</p>
          ${typeof investmentTrend === "number" ? trend(investmentTrend, true) : ""}
        </div>
        <p class="metric-value">${period.investment === null ? "Sin desglose" : fmtMoney(period.investment)}</p>
        ${platformRows ? `<div class="financial-platforms">${platformRows}</div>` : ""}
        ${investmentNote ? `<p class="metric-detail">${escapeHtml(investmentNote)}</p>` : ""}
      </article>
    `;
    const roasDetail =
      period.roas === null
        ? "Necesita la inversión del periodo"
        : missingNames
          ? `Facturación por sol invertido, sin ${missingNames}`
          : "Facturación por cada sol invertido";

    const named = period.newClients.filter((sale) => sale.client).map((sale) => sale.client);
    const unnamed = period.newClients.length - named.length;
    const clientsDetail = !period.newClients.length
      ? "Sin primeras ventas en el periodo"
      : period.newClients.length <= 3
        ? [...named, ...(unnamed ? [`${unnamed} sin nombre en la hoja`] : [])].join(", ")
        : `${named.length} con nombre${unnamed ? ` · ${unnamed} sin nombre en la hoja` : ""}`;

    return `
      <div class="metrics financial-metrics">
        ${investmentCard}
        ${metric("Facturación", fmtMoney(period.billed), versus(period.billed, previous?.billed) || `${period.salesCount} ventas cerradas`, trendFor(period.billed, previous?.billed))}
        ${metric("ROAS", period.roas === null ? "—" : `${period.roas.toFixed(2)}x`, escapeHtml(roasDetail))}
        ${metric("Nuevos clientes", fmtNumber(period.newClients.length), escapeHtml(clientsDetail))}
      </div>
    `;
  }

  function financialStatement(period, previous) {
    const compare = !period.isTotal;
    const columns = compare ? 4 : 3;
    // value || 0: una inversión de 0 llega negada (-0) y se mostraría como "-S/ 0.00".
    const money = (value) =>
      value === null || value === undefined
        ? `<td class="right muted">—</td>`
        : `<td class="right ${value < 0 ? "negative" : ""}">${fmtMoneyCents(value || 0)}</td>`;
    // Acumulado: % sobre la facturación. Mes: monto del mes anterior y variación.
    const tail = (now, before) => {
      if (!compare) {
        return `<td class="right muted">${now === null || !period.billed ? "—" : fmtPercent(Math.abs(now) / period.billed)}</td>`;
      }
      const change = now === null || before === null || before === undefined || !before ? null : variation(now, before);
      return `${money(before)}<td class="right ${change !== null && change < 0 ? "negative" : "muted"}">${change === null ? "—" : `${change.toFixed(1)}%`}</td>`;
    };
    const lineLabel = (label, detail) =>
      `<td class="muted">${escapeHtml(label)}${detail ? `<span class="financial-line-detail">${escapeHtml(detail)}</span>` : ""}</td>`;

    const previousGroups = new Map((previous?.incomeGroups || []).map((group) => [group.key, group]));
    const incomeGroups = [...period.incomeGroups];
    if (compare) {
      previousGroups.forEach((group, key) => {
        if (!incomeGroups.some((item) => item.key === key)) incomeGroups.push({ ...group, amount: 0, clients: [] });
      });
    }
    const incomeRows = incomeGroups.length
      ? incomeGroups
          .map((group) => `
            <tr>
              ${lineLabel(group.service, group.clients.join(", "))}
              ${money(group.amount)}
              ${tail(group.amount, previous ? previousGroups.get(group.key)?.amount ?? 0 : null)}
            </tr>`)
          .join("")
      : `<tr><td class="muted" colspan="${columns}">Sin ventas registradas en el periodo.</td></tr>`;

    // Plataformas sin dato en el periodo: fila en "—" con el motivo, para que se vea qué falta sumar.
    const missingRows = period.investmentMissing
      .map((item) => {
        const previousLine = previous?.investmentLines.find((line) => line.key === item.key);
        return `
          <tr>
            ${lineLabel(item.label, item.detail)}
            ${money(null)}
            ${compare ? `${money(previousLine ? -previousLine.amount : null)}<td class="right muted">—</td>` : `<td class="right muted">—</td>`}
          </tr>`;
      })
      .join("");
    const faltanMeses = new Map(
      (period.investmentPartial || []).map((item) => [item.key, `Sin informe de ${item.months.join(", ")}`])
    );
    const investmentRows =
      period.investmentLines.length || missingRows
        ? period.investmentLines
            .map((line) => {
              const previousLine = previous?.investmentLines.find((item) => item.key === line.key);
              const falta = faltanMeses.get(line.key);
              return `
                <tr>
                  ${lineLabel(line.label, [line.detail, falta].filter(Boolean).join(" · "))}
                  ${money(-line.amount)}
                  ${tail(-line.amount, previousLine ? -previousLine.amount : null)}
                </tr>`;
            })
            .join("") + missingRows
        : `<tr><td class="muted" colspan="${columns}">${
            period.isTotal
              ? "La hoja no registra inversión publicitaria."
              : "Sin inversión registrada para este mes."
          }</td></tr>`;

    const investment = period.investment === null ? null : -period.investment;
    const previousInvestment = previous?.investment === null || previous?.investment === undefined ? null : -previous.investment;
    const notes = period.notes.length
      ? `<div class="financial-notes">${period.notes.map((note) => `<p class="small">${escapeHtml(note)}</p>`).join("")}</div>`
      : "";

    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Estado de Pérdidas y Ganancias</strong>
          <p class="small">Facturación por servicio vendido e inversión publicitaria por plataforma</p>
        </div>
        <div class="table-wrap">
          <table class="financial-statement">
            <thead>
              <tr>
                <th>Concepto</th>
                <th class="right">${escapeHtml(period.isTotal ? period.range : period.label)}</th>
                ${compare ? `<th class="right">${escapeHtml(previous ? previous.label : "Mes anterior")}</th><th class="right">Var.</th>` : `<th class="right">% de facturación</th>`}
              </tr>
            </thead>
            <tbody>
              <tr class="section-row">
                <td>Ingresos · facturación</td>
                ${money(period.billed)}
                ${tail(period.billed, previous?.billed)}
              </tr>
              ${incomeRows}
              <tr class="section-row">
                <td>Inversión publicitaria</td>
                ${money(investment)}
                ${tail(investment, previousInvestment)}
              </tr>
              ${investmentRows}
              <tr class="final-row">
                <td>Resultado</td>
                ${money(period.result)}
                ${tail(period.result, previous?.result)}
              </tr>
            </tbody>
          </table>
        </div>
        ${notes}
      </div>
    `;
  }

  function financialChart(model, period) {
    const months = model.months;
    if (!months.length) {
      return `<div class="panel chart-panel"><p class="small">La hoja no tiene meses registrados.</p></div>`;
    }
    const billedOf = (month) => month.sales.reduce((sum, sale) => sum + sale.billed, 0);
    const max = Math.max(1, ...months.flatMap((month) => [month.quoted || 0, billedOf(month)]));
    const rawStep = max / 4;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((value) => value >= rawStep);
    const top = step * Math.ceil(max / step);
    const chartStart = 60;
    const chartWidth = 488;
    const baseline = 330;
    const xStep = chartWidth / months.length;
    const barWidth = Math.min(22, Math.max(8, xStep / 4));
    const y = (value) => baseline - (value / top) * 280;
    const compact = (value) =>
      value >= 1000
        ? `S/ ${(value / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k`
        : `S/ ${fmtNumber(value)}`;
    const ticks = [];
    for (let value = step; value <= top + step / 1000; value += step) ticks.push(value);
    const grid = ticks
      .map((value) => `
          <line x1="${chartStart - 4}" x2="${chartStart + chartWidth}" y1="${y(value)}" y2="${y(value)}" stroke="#dbe2ea" stroke-dasharray="4 7"></line>
          <text x="${chartStart - 10}" y="${y(value) + 4}" text-anchor="end" fill="#7a8797" font-size="12">${compact(value)}</text>`)
      .join("");
    const groups = months
      .map((month, index) => {
        const centerX = chartStart + index * xStep + xStep / 2;
        const quoted = month.quoted || 0;
        const billed = billedOf(month);
        const active = period.id === month.id;
        return `
          <g>
            ${active ? `<rect x="${chartStart + index * xStep + 3}" y="40" width="${xStep - 6}" height="${baseline - 30}" rx="6" fill="#eff6ff"></rect>` : ""}
            <rect x="${centerX - barWidth - 2}" y="${y(quoted)}" width="${barWidth}" height="${baseline - y(quoted)}" rx="3" fill="#93c5fd"><title>${escapeHtml(month.label)} · cotizado ${fmtMoneyCents(quoted)}</title></rect>
            <rect x="${centerX + 2}" y="${y(billed)}" width="${barWidth}" height="${baseline - y(billed)}" rx="3" fill="#2563eb"><title>${escapeHtml(month.label)} · facturado ${fmtMoneyCents(billed)}</title></rect>
            <text x="${centerX}" y="${baseline + 24}" text-anchor="middle" fill="${active ? "#1d4ed8" : "#7a8797"}" font-size="13" font-weight="${active ? 600 : 400}">${month.short}</text>
          </g>`;
      })
      .join("");

    return `
      <div class="panel chart-panel">
        <div class="chart-head">
          <div>
            <strong>Cotizado vs. facturado por mes</strong>
            <p class="small">Monto cotizado y facturación registrados en la hoja, ${model.year}</p>
          </div>
          <div class="legend">
            <span><i class="dot" style="background:#93c5fd"></i>Cotizado</span>
            <span><i class="dot" style="background:#2563eb"></i>Facturado</span>
          </div>
        </div>
        <svg viewBox="0 0 560 370" width="100%" role="img" aria-label="Monto cotizado y facturación por mes">
          ${grid}
          <line x1="${chartStart - 4}" x2="${chartStart + chartWidth}" y1="${baseline}" y2="${baseline}" stroke="#cbd5e1"></line>
          ${groups}
        </svg>
      </div>
    `;
  }

  function financialSalesTable(period) {
    const rows = period.sales.length
      ? period.sales
          .map((sale) => `
            <tr>
              <td>${sale.date ? fmtDate(sale.date) : escapeHtml(sale.monthName || "—")}</td>
              <td>${sale.client ? escapeHtml(sale.client) : `<span class="muted">Sin nombre en la hoja</span>`}</td>
              <td>${escapeHtml(sale.service)}</td>
              <td class="right">${fmtMoneyCents(sale.base)}</td>
              <td class="right">${fmtNumber(sale.units)}</td>
              <td class="right">${fmtMoneyCents(sale.billed)}</td>
            </tr>`)
          .join("")
      : `<tr><td class="muted" colspan="6">Sin ventas registradas en el periodo.</td></tr>`;
    return `
      <div class="panel">
        <div class="panel-head">
          <strong>Ventas del periodo</strong>
          <p class="small">Pestaña Ventas de la hoja · ${escapeHtml(period.label)}</p>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Cliente / marca</th>
                <th>Servicio</th>
                <th class="right">Monto base</th>
                <th class="right">Meses / unid.</th>
                <th class="right">Facturación</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  // Completa el calendario solo para esta vista: un mes sin informes se puede elegir,
  // sin modificar el modelo compartido con Cotizaciones ni el consolidado anual.
  function financialMonthlyModel(model) {
    const existing = new Map(model.months.map((month) => [month.id, month]));
    return { ...model, months: Array.from({ length: 12 }, (_, index) => {
      const id = `${model.year}-${String(index + 1).padStart(2, "0")}`;
      return existing.get(id) || { id, short: SHEET_MONTH_SHORT[index], label: monthLabelFor(id),
        sales: [], quotes: null, quoted: null, investment: null, notes: "", _financialPlaceholder: true };
    }) };
  }

  function financialMonthToolbar(model, period) {
    return `<div class="panel financial-month-toolbar">
      <label>Mes <select class="compare-period" data-financial-period>
        ${model.months.map((month) => `<option value="${month.id}" ${month.id === period.id ? "selected" : ""}>${escapeHtml(month.label)}</option>`).join("")}
        <option value="ytd">Acumulado ${model.year}</option>
      </select></label>
      <p class="small">Detalle diario a la izquierda · evolución mensual a la derecha</p>
      <details class="financial-data-tools"><summary>Cargar datos</summary><div class="indicator-actions">
        <button class="btn" type="button" data-commercial-template="${model.year}">${icons.download} Descargar plantilla</button>
        <button class="btn" type="button" data-commercial-upload>${icons.upload} Subir plantilla</button>
        <input type="file" accept=".xls,.xlsx,.csv,.tsv,.html" data-commercial-file hidden />
        <button class="btn" type="button" data-meta-upload>${icons.upload} Gasto Meta Ads</button>
        <input type="file" accept=".xls,.xlsx,.csv,.tsv,.html" data-meta-file hidden />
      </div></details>
    </div>${panelFinancial.notice ? `<p class="prospect-aviso" role="status">${escapeHtml(panelFinancial.notice)}</p>` : ""}`;
  }

  // Un único indicador por eje: no se mezclan soles y cantidades en la misma escala.
  // Los huecos interrumpen la línea y los estimados se dibujan discontinuos.
  function financialCount(value) {
    return new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(value);
  }

  function financialSeriesChart(row, buckets, options = {}) {
    const large = Boolean(options.large);
    const width = large ? 680 : 340, height = large ? 380 : 180;
    const left = large ? 84 : 58, right = 16, top = 26, bottom = large ? 46 : 30;
    const values = row.cells.map((cell) => Number.isFinite(cell.value) ? cell.value : null);
    const present = values.filter((value) => value !== null);
    const max = Math.max(1, ...present), min = Math.min(0, ...present);
    const x = (index) => left + (buckets.length > 1 ? index / (buckets.length - 1) : .5) * (width - left - right);
    const y = (value) => top + (max - value) / (max - min) * (height - top - bottom);
    const fmt = (value) => row.money ? compactMoney(value) : financialCount(Math.round(value * 100) / 100);
    const segments = []; let segment = [];
    values.forEach((value, index) => {
      if (value === null) { if (segment.length) segments.push(segment); segment = []; }
      else segment.push(`${x(index)},${y(value)}`);
    });
    if (segment.length) segments.push(segment);
    const selected = buckets.findIndex((bucket) => bucket.key === options.selected);
    const color = row.color || "#2563eb";
    const estimated = row.cells.some((cell) => cell.estimated);
    const every = large ? 5 : 2;
    return `<div class="financial-series ${large ? "financial-series-large" : ""}">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(row.label)} ${large ? "por día" : "por mes"}${estimated ? ", estimado" : ""}">
        ${selected >= 0 ? `<rect x="${x(selected) - 7}" y="${top}" width="14" height="${height - top - bottom}" fill="#dbeafe" rx="4"/>` : ""}
        ${[0, 1, 2, 3].map((i) => { const value = min + (max - min) * i / 3; return `<line x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}" stroke="#e2e8f0"/><text x="${left - 9}" y="${y(value) + 4}" text-anchor="end" fill="#64748b" font-size="${large ? 13 : 11}">${present.length ? escapeHtml(fmt(value)) : ""}</text>`; }).join("")}
        ${segments.map((points) => `<polyline points="${points.join(" ")}" fill="none" stroke="${color}" stroke-width="${large ? 3 : 2}" ${estimated ? 'stroke-dasharray="6 5"' : ""} stroke-linejoin="round" stroke-linecap="round"/>`).join("")}
        ${values.map((value, index) => value === null || (estimated && index % 5 !== 0 && index !== values.length - 1) ? "" : `<circle cx="${x(index)}" cy="${y(value)}" r="${buckets[index].key === options.selected ? 5 : 3}" fill="${color}" stroke="white" stroke-width="1.5" tabindex="0" role="img" aria-label="${escapeHtml(`${buckets[index].title}: ${estimated ? '≈ ' : ''}${row.money ? fmtMoneyCents(value) : financialCount(value)}`)}"><title>${escapeHtml(`${buckets[index].title}: ${estimated ? '≈ ' : ''}${row.money ? fmtMoneyCents(value) : financialCount(value)}`)}</title></circle>`).join("")}
        ${buckets.map((bucket, index) => index === 0 || index === buckets.length - 1 || (large ? (index + 1) % every === 0 : index % every === 0) ? `<text x="${x(index)}" y="${height - (large ? 24 : 10)}" text-anchor="middle" fill="${bucket.key === options.selected ? '#1d4ed8' : '#64748b'}" font-size="${large ? 13 : 11}">${escapeHtml(bucket.label)}</text>` : "").join("")}
        ${large ? `<text x="${(left + width - right) / 2}" y="${height - 3}" text-anchor="middle" fill="#64748b" font-size="13">Día del mes</text><text x="${left}" y="15" fill="#64748b" font-size="13">${row.money ? 'Gasto (S/)' : 'Cantidad'}</text>` : ""}
      </svg>
      ${!present.length ? `<p class="financial-chart-empty">${escapeHtml(options.empty || "Sin datos disponibles")}</p>` : ""}
    </div>`;
  }

  function financialDailySeries(model, period) {
    const buckets = financialIndicatorBuckets(model, period.id, "diario");
    const rows = financialIndicatorRows(model, buckets, "diario");
    const monthly = financialIndicatorRows(model, financialIndicatorBuckets(model, period.id, "mes").filter((bucket) => bucket.key === period.id), "mes");
    const google = model.platforms.find((platform) => /google/.test(normalizeText(platform.name)));
    const amount = period.investmentLines.find((line) => google && line.key === normalizeText(google.name))?.amount ?? null;
    const spend = rows.find((row) => row.sub && /google/.test(normalizeText(row.label)));
    const leads = rows.find((row) => row.sub && row.label === "Ads");
    const nexusSpend = google?.monthly?.get(period.id);
    const quoteSeries = rows.find(row => row.key === "cotizaciones");
    return { buckets, series: [
      { key: "inversion", label: "Gasto Google Ads", money: true, color: "#2563eb", total: amount,
        cells: nexusSpend?.source === "Nexus" ? LRFinancialSources.daily(nexusSpend, buckets) : spend?.cells || buckets.map(() => ({ value: null })), empty: "Sin informe mensual de Google Ads" },
      { key: "leads", label: "Leads Ads", color: "#0d9488", total: monthly.find((row) => row.sub && row.label === "Ads")?.cells[0]?.value ?? null,
        cells: leads?.cells || buckets.map(() => ({ value: null })), empty: "Sin desglose diario de conversiones" },
      { key: "cotizaciones", label: "Cotizaciones", color: "#d97706", total: model.quoteRecords ? period.quotes : null,
        cells: model.quoteRecords ? quoteSeries.cells : buckets.map(() => ({ value: null })), empty: model.quoteRecords ? "Sin cotizaciones fechadas" : "Pendiente de integración automática" }
    ] };
  }

  function financialMonthContext(model, period) {
    const buckets = financialIndicatorBuckets(model, period.id, "mes");
    const rows = financialIndicatorRows(model, buckets, "mes").filter((row) => row.chart);
    const selected = buckets.findIndex((bucket) => bucket.key === period.id);
    return `<aside class="financial-month-context" aria-labelledby="financial-context-title">
      <div class="financial-context-heading"><h2 id="financial-context-title">Evolución mensual</h2><p class="small">${model.year} · ${escapeHtml(period.label)} resaltado</p></div>
      <div class="financial-context-charts">${rows.map((source) => {
        const row = { ...source, cells: source.cells.map((cell, index) => (source.key === "cotizaciones" && !model.quoteRecords) || (source.key === "ventas" && model.months[index]._financialPlaceholder) ? { value: null } : cell) };
        const value = row.cells[selected]?.value ?? null;
        return `<section class="panel financial-context-chart" aria-label="${escapeHtml(row.label)} por mes"><div class="financial-context-chart-heading"><h3>${escapeHtml(row.label)}</h3><strong>${value === null ? "—" : row.money ? fmtMoney(value) : financialCount(value)}</strong></div><p class="small">${source.key === "cotizaciones" ? (model.quoteRecords ? "Tabla madre" : "Pendiente de integración") : source.key === "leads" ? `Conversiones Google Ads${model.googleConversions?.[period.id]?.through ? ` · al ${escapeHtml(model.googleConversions[period.id].through)}` : ""}` : escapeHtml(period.label)}</p>${financialSeriesChart(row, buckets, { selected: period.id, empty: source.key === "cotizaciones" && !model.quoteRecords ? "Pendiente de integración automática" : "Sin datos mensuales" })}</section>`;
      }).join("")}</div>
    </aside>`;
  }

  function financialSourceStatus(model, period) {
    const sources = model.platforms.filter(p => p.nexus).map(platform => {
      const entry = platform.monthly?.get(period.id);
      const amount = period.isTotal ? period.investmentLines.find(line => line.key === normalizeText(platform.name))?.amount : entry?.amount;
      return `<span><strong>${escapeHtml(platform.name)}</strong>: ${amount == null ? (period.isTotal ? "sin importe consolidado" : "sin informe del mes") : fmtMoneyCents(amount)}${entry?.through ? ` · al ${escapeHtml(entry.through)}` : ""}</span>`;
    });
    return `<section class="panel financial-source-status" aria-label="Fuentes de datos"><div class="financial-month-heading"><div><strong>Tabla madre + Nexus</strong><p class="small">Ventas y cotizaciones: tabla madre · sincronizada ${escapeHtml(String(model.syncedAt || "").slice(0,10))}</p><p class="small">${sources.join(" · ") || "Nexus: pendiente de configurar cuentas"}</p>${period.investmentMissing.length || period.investmentPartial.length ? '<p class="small">Inversión parcial: faltan informes de algunas plataformas o meses.</p>' : ""}</div><button class="btn" type="button" data-financial-sync ${panelFinancial.syncing ? "disabled" : ""}>${panelFinancial.syncing ? "Actualizando…" : "Actualizar datos"}</button></div></section>`;
  }

  // Semanas de lunes a domingo. En un mes se recortan a sus días; en el acumulado son las
  // últimas 12 semanas hasta hoy.
  function financialIndicatorBuckets(model, periodId, grain) {
    const shortDay = (key) => {
      const date = parseDayKey(key);
      return `${date.getDate()} ${SHEET_MONTH_SHORT[date.getMonth()].toLowerCase()}`;
    };
    if (grain === "mes") {
      return model.months.map((month) => {
        const [year, number] = month.id.split("-").map(Number);
        return { key: month.id, label: month.short, title: month.label, start: dayKeyFrom(year, number, 1), end: dayKeyFrom(year, number + 1, 0) };
      });
    }
    if (grain === "diario" && /^\d{4}-\d{2}$/.test(periodId)) {
      const [year, number] = periodId.split("-").map(Number);
      const days = dayCount(dayKeyFrom(year, number, 1), dayKeyFrom(year, number + 1, 0));
      return Array.from({ length: days }, (_, index) => {
        const day = dayKeyFrom(year, number, index + 1);
        return { key: day, label: String(index + 1), title: shortDay(day), start: day, end: day };
      });
    }
    let rangeStart;
    let rangeEnd;
    if (periodId === "ytd") {
      const today = parseDayKey(localDayKey());
      const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
      rangeStart = localDayKey(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7 * 11));
      rangeEnd = localDayKey(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6));
    } else {
      const [year, number] = periodId.split("-").map(Number);
      rangeStart = dayKeyFrom(year, number, 1);
      rangeEnd = dayKeyFrom(year, number + 1, 0);
    }
    const buckets = [];
    let cursor = parseDayKey(rangeStart);
    cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
    while (localDayKey(cursor) <= rangeEnd) {
      const weekStart = localDayKey(cursor);
      const weekEnd = localDayKey(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 6));
      const start = weekStart < rangeStart ? rangeStart : weekStart;
      const end = weekEnd > rangeEnd ? rangeEnd : weekEnd;
      buckets.push({ key: start, label: `S${buckets.length + 1}`, title: `${shortDay(start)} – ${shortDay(end)}`, start, end });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7);
    }
    return buckets;
  }

  // Un gráfico de línea por indicador, con el mismo eje de periodos: soles y cantidades no comparten
  // escala, así que no van en un mismo eje.
  function financialLineChart(row, buckets) {
    const width = 320;
    const height = 150;
    const left = 8;
    const right = 8;
    const top = 22;
    const bottom = 26;
    const values = row.cells.map((cell) => cell.value);
    const present = values.filter((value) => value !== null);
    const max = Math.max(1, ...present);
    const step = buckets.length > 1 ? (width - left - right) / (buckets.length - 1) : 0;
    const x = (index) => (buckets.length > 1 ? left + index * step : width / 2);
    const y = (value) => top + (1 - value / max) * (height - top - bottom);
    const format = (value) => (row.money ? compactMoney(value) : financialCount(value));
    // La línea se corta donde falta el dato, para no inventar un tramo.
    const segments = [];
    let current = [];
    values.forEach((value, index) => {
      if (value === null) {
        if (current.length) segments.push(current);
        current = [];
      } else current.push(`${x(index).toFixed(1)},${y(value).toFixed(1)}`);
    });
    if (current.length) segments.push(current);
    const lastIndex = values.reduce((found, value, index) => (value !== null ? index : found), -1);
    const maxIndex = values.indexOf(Math.max(...present));
    const labelEvery = Math.ceil(buckets.length / 8);
    const total = present.reduce((sum, value) => sum + value, 0);
    return `
      <figure class="indicator-chart">
        <figcaption><strong>${escapeHtml(row.label)}</strong><span>${present.length ? format(total) : "—"}</span></figcaption>
        <svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${escapeHtml(row.label)} por periodo">
          <line x1="${left}" x2="${width - right}" y1="${height - bottom}" y2="${height - bottom}" stroke="#e2e8f0"></line>
          ${segments.map((points) => `<polyline points="${points.join(" ")}" fill="none" stroke="#2563eb" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></polyline>`).join("")}
          ${values
            .map((value, index) => {
              if (value === null) return "";
              const label = `${buckets[index].label}${buckets[index].title && buckets[index].title !== buckets[index].label ? ` (${buckets[index].title})` : ""}: ${row.cells[index].estimated ? "≈ " : ""}${format(value)}`;
              return `<g><circle cx="${x(index)}" cy="${y(value)}" r="4" fill="#2563eb" stroke="#fff" stroke-width="2"></circle><circle cx="${x(index)}" cy="${y(value)}" r="12" fill="transparent"><title>${escapeHtml(label)}</title></circle></g>`;
            })
            .join("")}
          ${[...new Set([maxIndex, lastIndex])]
            .filter((index) => index >= 0 && values[index] !== null)
            .map((index) => `<text x="${x(index)}" y="${y(values[index]) - 9}" text-anchor="${index === 0 ? "start" : index === buckets.length - 1 ? "end" : "middle"}" fill="#0f172a" font-size="11" font-weight="600">${format(values[index])}</text>`)
            .join("")}
          ${buckets
            .map((bucket, index) =>
              index % labelEvery === 0 || index === buckets.length - 1
                ? `<text x="${x(index)}" y="${height - 8}" text-anchor="${index === 0 ? "start" : index === buckets.length - 1 ? "end" : "middle"}" fill="#64748b" font-size="10">${escapeHtml(bucket.label)}</text>`
                : ""
            )
            .join("")}
        </svg>
      </figure>`;
  }

  function financialSyncErrorMessage(error) {
    const code = String(error?.code || "");
    const message = String(error?.message || "");
    if (code === "PGRST202" || /could not find the function/i.test(message)) {
      return "Falta instalar la sincronización en Supabase: ejecuta src/modules/estado-perdidas-ganancias/BBDD/sincronizacion-google-sheets.sql en el SQL Editor.";
    }
    if (code === "57014") return "Google Sheets tardó demasiado en responder. Vuelve a intentarlo en unos segundos.";
    if (code === "42501") return "Tu usuario no tiene permiso para actualizar Pérdidas y Ganancias.";
    return `No se pudo actualizar desde Google Sheets: ${message || "error desconocido"}`;
  }

  const api = {configurar, financialSyncPanel, financialNotices, financialCompareCard, financialMetrics, financialStatement, financialChart, financialSalesTable, financialMonthlyModel, financialMonthToolbar, financialCount, financialSeriesChart, financialDailySeries, financialMonthContext, financialSourceStatus, financialIndicatorBuckets, financialLineChart, financialSyncErrorMessage};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRFinancialPanel = api;
})(typeof window === 'undefined' ? globalThis : window);
