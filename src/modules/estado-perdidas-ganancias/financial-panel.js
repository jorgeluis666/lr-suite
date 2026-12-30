(function (root) {
  'use strict';

  // Pérdidas y Ganancias, entero: el modelo que arma las cifras, la pantalla que las pinta, la
  // lectura de la hoja de Google, las plantillas comerciales y la carga de la inversión de Meta.
  // 52 declaraciones y 1.689 líneas que el index.html ya no tiene que cargar, en dos viajes: 606 en
  // la extracción original y 1.083 más en la tanda 49.
  //
  // Ojo con el vecino: financial-sources.js, en esta misma carpeta, exporta LRFinancialSources y hace
  // otra cosa —de dónde sale cada cifra de inversión—. Este es LRFinancialPanel, el que dibuja.
  //
  // ── Lo que decía esta cabecera hasta la tanda 49, y por qué ya no ────────────────────────────
  //
  // Decía que ocho «financial*» no podían salir del index, y daba una raíz: «financialModel lee
  // keywordsModel, un let que el index reasigna en dos sitios; si saliera, la copia se congelaría y
  // el panel calcularía con la inversión de Google de antes». Era cierto cuando se escribió.
  //
  // Ya no: keywordsModel NO EXISTE. Cuando el análisis de palabras clave se fue a su módulo, ese
  // «let» reasignable se convirtió en panelKeywords.model —un «const» que se MUTA, no se reasigna—,
  // y con eso desapareció el obstáculo. El comentario sobrevivió tres tandas al código que
  // describía, en este archivo, en el index y en el README de la carpeta.
  //
  // La lección va más allá de esta extracción: un motivo escrito para NO hacer algo envejece peor
  // que el código, porque nadie vuelve a comprobarlo. Si lees aquí que algo no se puede mover,
  // búscalo primero con grep: puede que lleve tiempo pudiéndose.
  //
  // ── Lo que NO se trajo, y sigue en el index ─────────────────────────────────────────────────
  //
  // ensureFinancialLoaded, que llama a cargarUnaVez y lee cargaDiferida: la carga diferida es del
  // marco y la comparten nueve módulos más. Entra por configurar(), igual que signOutSuite en
  // acceso/sesion.js. Es el mismo criterio: lo que está atado al marco recibe el marco.
  //
  // ── Un cabo suelto que esta tanda NO tocó ───────────────────────────────────────────────────
  //
  // syncMetaAdsInvestment (16 líneas) NO LA LLAMA NADIE, ni aquí ni en el index, y ya era así antes
  // de moverla. Se trajo tal cual en vez de borrarla, porque borrar código es una decisión aparte y
  // mezclarla con una extracción deja las dos sin revisar. Está en el api y a la espera.

  // DEPENDENCIAS IMPLÍCITAS — 32 nombres que este archivo usa sin declararlos y sin
  // recibirlos por configurar(). No llegan por ningún cable visible: el index.html los declara
  // con «const» al desestructurar los módulos, y un const de nivel superior vive en el ámbito
  // global léxico, que la cadena de ámbitos de este IIFE alcanza. NO están en window, así que
  // no se ven con window.X. Copiar este archivo a otro proyecto sin llevarse lo de abajo da
  // ReferenceError AL LLAMAR a la función que los usa, no al cargar: el fallo queda callado
  // hasta que alguien abre esa pantalla.
  // Para llevarse este archivo hay que llevarse también estos 7 módulos:
  //   LRFormato            escapeHtml (51 veces), normalizeText (23 veces), fmtMoneyCents (11 veces),
  //                        fmtMoney (9 veces), fmtNumber (5 veces), fmtPercent (3 veces),
  //                        fmtDateTime, signedMoney, fmtDate
  //   LRFechas             dayKeyFrom (12 veces), localDayKey (11 veces), dayCount (7 veces),
  //                        parseDayKey (5 veces), SHEET_MONTH_SHORT (5 veces),
  //                        SHEET_MONTH_NAMES, monthLabelFor, localMonthKey, shiftMonthKey, sumarDias
  //   LRIconos             icons (9 veces)
  //   LRAcceso             getSuiteAccessSession (4 veces)
  //   LRSupabase           ensureSharedPendingClient (4 veces)
  //   LRKeywordsPantalla   panelKeywords (3 veces), KEYWORDS_AGENCY_ID, ensureKeywordsLoaded,
  //                        refreshKeywordsFromDrive
  //   LRCotizaciones       panelQuotes, spreadsheetRowsFromText
  //   LRIdentidad          currentSuiteUserName
  //
  // Y usa el objeto global entero de otro módulo, no un nombre suelto suyo:
  //   LRFinancialSources
  //
  // Y estos dos los declara el propio index.html y no los exporta ningún módulo, así que
  // en otro proyecto hay que reimplementarlos:
  //   fechaLimaFormato, loadSheetJs
  //
  // De los 32, quince llegaron con la tanda 49. Las cuatro de LRKeywordsPantalla son el
  // acoplamiento que más dice: el estado de resultados necesita la inversión de Google Ads, y la
  // lee del panel de palabras clave. Son dos módulos de negocio que se hablan, no uno que usa una
  // utilidad.

  let suiteUserForEmail = () => {};
  let keywordsAgencyLoad = () => {};
  let FINANCIAL_STALE_HOURS = 0;
  let variation = () => {};
  let trend = () => {};
  let metric = () => {};
  let compactMoney = () => {};
  let state = {};
  let shell = () => {};
  let render = () => {};
  let normalizeXlsHeader = () => "";
  let PRIVATE_DATA_TABLE = "";
  let ensureFinancialLoaded = () => {};

  function configurar(deps) {
    if (deps.suiteUserForEmail !== undefined) suiteUserForEmail = deps.suiteUserForEmail;
    if (deps.keywordsAgencyLoad !== undefined) keywordsAgencyLoad = deps.keywordsAgencyLoad;
    if (deps.FINANCIAL_STALE_HOURS !== undefined) FINANCIAL_STALE_HOURS = deps.FINANCIAL_STALE_HOURS;
    if (deps.variation !== undefined) variation = deps.variation;
    if (deps.trend !== undefined) trend = deps.trend;
    if (deps.metric !== undefined) metric = deps.metric;
    if (deps.compactMoney !== undefined) compactMoney = deps.compactMoney;
    if (deps.state !== undefined) state = deps.state;
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.render !== undefined) render = deps.render;
    if (deps.normalizeXlsHeader !== undefined) normalizeXlsHeader = deps.normalizeXlsHeader;
    if (deps.PRIVATE_DATA_TABLE !== undefined) PRIVATE_DATA_TABLE = deps.PRIVATE_DATA_TABLE;
    if (deps.ensureFinancialLoaded !== undefined) ensureFinancialLoaded = deps.ensureFinancialLoaded;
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

  // ── Lo que llegó en la tanda 49 ─────────────────────────────────────────────────────────────
  //
  // El modelo, la pantalla, la carga y las plantillas: 1.083 líneas y 35 piezas que estaban en el
  // index. De las 35, 34 no las llamaba nadie de fuera; la única que sí es financialModule, desde
  // render(), más loadPrivateFinancial, que el index recupera porque la llama desde dos sitios.

  const panelFinancial = {
    payload: null,
    nexus: null,
    nexusStatus: null,
    sources: null,
    loaded: false,
    syncing: false,
    error: "",
    modelCache: null,
    notice: "",
  };
  // Inversión mensual de Meta Ads (API de Meta, clave "meta-ads") y plantilla de leads y
  // cotizaciones (clave "commercial-indicators"). Se leen junto con la fila "financial".
  let metaAdsPayload = null;
  let commercialData = null;

  function parseSheetCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    const source = String(text || "").replace(/^﻿/, "");
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      if (quoted) {
        if (char === '"' && source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else if (char === '"') {
          quoted = false;
        } else {
          cell += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (char === "\n" || char === "\r") {
        if (char === "\r" && source[index + 1] === "\n") index += 1;
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += char;
      }
    }
    if (cell || row.length) {
      row.push(cell.trim());
      rows.push(row);
    }
    return rows;
  }

  // "S/ 5,600.00", "1,557.87", "23.5%" o "2.21x" -> número; vacío -> null.
  // Los negativos se detectan antes de limpiar: la hoja los escribe de tres formas —menos
  // normal, menos tipográfico (− o –) y entre paréntesis, como en contabilidad— y quitar los
  // caracteres no numéricos los convertía a todos en positivos. "1.200,50" (formato europeo)
  // devuelve null en vez de un número equivocado: esa hoja se exporta en en_US.
  function sheetNumber(value) {
    const texto = String(value ?? "").trim();
    const sinMoneda = texto.replace(/S\/\.?/gi, "").trim();
    if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(sinMoneda)) return null;
    const negativo = /^\(.*\)$/.test(sinMoneda) || /^[-−–]/.test(sinMoneda);
    // Un guion en medio no es un signo: "2026-01" no es un número, como antes.
    if (/[-−–]/.test(sinMoneda.replace(/^[(\s]*[-−–]/, ""))) return null;
    const cleaned = sinMoneda.replace(/[^0-9.]/g, "");
    // "S/ -" y "(-)" son el cero de la contabilidad, no una celda vacía.
    if (!/\d/.test(cleaned)) return /^[(\s]*[-−–][)\s]*$/.test(sinMoneda) ? 0 : null;
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return null;
    return negativo ? -Math.abs(parsed) : parsed;
  }

  // "19/01/2026" -> "2026-01-19". Una fecha imposible devuelve "": antes "10/13/2026" pasaba
  // como mes 13 y más adelante tumbaba el módulo entero al buscar el nombre de ese mes.
  function sheetDate(value) {
    const match = String(value || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!match) return "";
    const dia = Number(match[1]);
    const mes = Number(match[2]);
    if (!(mes >= 1 && mes <= 12) || !(dia >= 1 && dia <= 31)) return "";
    return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  }

  // "Septiembre" (o "Setiembre") -> 9; texto que no es un mes -> 0.
  function sheetMonthNumber(value) {
    const name = normalizeText(value).trim().replace(/^setiembre$/, "septiembre");
    return SHEET_MONTH_NAMES.indexOf(name) + 1;
  }

  // Las pestañas tienen títulos y notas encima de la tabla: se ubica la fila de encabezados por su
  // primera celda y las columnas se leen por nombre, para tolerar columnas nuevas o reordenadas.
  function sheetTable(rows, firstHeader) {
    const headerIndex = rows.findIndex((row) => normalizeText(row[0]).trim() === normalizeText(firstHeader));
    if (headerIndex < 0) return { rows: [], value: () => "" };
    const headers = rows[headerIndex].map((cell) => normalizeText(cell).trim());
    return {
      rows: rows.slice(headerIndex + 1),
      value: (row, name) => {
        const index = headers.findIndex((header) => header.startsWith(normalizeText(name)));
        return index >= 0 ? row[index] || "" : "";
      }
    };
  }

  // adsMonths: meses del modelo de palabras clave (informes de Google Ads de la carpeta de Drive).
  function buildFinancialModel(payload, adsMonths = [], metaAds = null) {
    const tabs = payload?.tabs || {};
    const ventasRows = parseSheetCsv(tabs.ventas);
    const inversionRows = parseSheetCsv(tabs.inversion);
    const resultadosRows = parseSheetCsv(tabs.resultados);
    const monthId = (year, monthNumber) => `${year}-${String(monthNumber).padStart(2, "0")}`;

    const ventas = sheetTable(ventasRows, "Fecha");
    const allSales = ventas.rows
      .map((row) => {
        const base = sheetNumber(ventas.value(row, "Monto base"));
        const units = sheetNumber(ventas.value(row, "Meses")) ?? 1;
        return {
          date: sheetDate(ventas.value(row, "Fecha")),
          monthName: ventas.value(row, "Mes"),
          client: ventas.value(row, "Cliente"),
          service: ventas.value(row, "Servicio") || "Servicio sin nombre",
          base: base || 0,
          units,
          billed: sheetNumber(ventas.value(row, "Facturacion")) ?? (base === null ? null : base * units),
          status: ventas.value(row, "Estado")
        };
      })
      .filter((sale) => sale.billed !== null && !/anulad|cancelad|perdid|devuel/.test(normalizeText(sale.status)));

    // Filas con algo escrito en Fecha que sheetDate no pudo leer: un mes 13, un día 00, o el
    // formato de EE. UU. Se cuentan para avisarlo, porque si no desaparecen sin rastro.
    const invalidDates = ventas.rows.filter((row) => {
      const crudo = String(ventas.value(row, "Fecha") || "").trim();
      return crudo && !sheetDate(crudo);
    }).length;

    const titleYear = String(resultadosRows[0]?.[0] || ventasRows[0]?.[0] || "").match(/\b(20\d{2})\b/);
    const year =
      Number(titleYear?.[1]) ||
      Number(allSales.find((sale) => sale.date)?.date.slice(0, 4)) ||
      new Date().getFullYear();
    allSales.forEach((sale) => {
      const monthNumber = sale.date ? Number(sale.date.slice(5, 7)) : sheetMonthNumber(sale.monthName);
      sale.monthId = monthNumber ? monthId(sale.date ? sale.date.slice(0, 4) : year, monthNumber) : "";
    });
    // Nuevo cliente: la primera venta de cada cliente en toda la pestaña Ventas. Una venta sin nombre
    // de cliente cuenta como un cliente distinto, porque la hoja no permite saber si ya compró antes.
    const seenClients = new Set();
    [...allSales]
      .sort((a, b) => (a.date || a.monthId).localeCompare(b.date || b.monthId))
      .forEach((sale, index) => {
        const key = sale.client ? normalizeText(sale.client).trim() : `sin-nombre-${index}`;
        sale.isNewClient = !seenClients.has(key);
        seenClients.add(key);
      });
    const sales = allSales
      .filter((sale) => sale.monthId.startsWith(`${year}-`))
      .sort((a, b) => (a.date || a.monthId).localeCompare(b.date || b.monthId));

    // Venta vs Resultados: montos cotizados y conteos de respaldo. Fecha y Mes de
    // Cotizaciones se proyectan por separado, sin descargar las columnas de contacto.
    const resultados = sheetTable(resultadosRows, "Mes");
    const monthRows = new Map();
    for (const row of resultados.rows) {
      if (normalizeText(row[0]).trim() === "total") break;
      const monthNumber = sheetMonthNumber(row[0]);
      if (!monthNumber) continue;
      monthRows.set(monthId(year, monthNumber), {
        quotes: sheetNumber(resultados.value(row, "Cotizaciones")),
        quoted: sheetNumber(resultados.value(row, "Monto cotizado")),
        investment: sheetNumber(resultados.value(row, "Inversion")),
        notes: resultados.value(row, "Observaciones")
      });
    }

    const inversion = sheetTable(inversionRows, "Plataforma");
    // La pestaña puede cerrar con una fila Total y llevar notas al pie. Sin cortar ahí, el
    // total se leía como una plataforma más y la inversión salía duplicada.
    const finInversion = inversion.rows.findIndex((row) => /^(total|subtotal)/.test(normalizeText(row[0]).trim()));
    const platforms = (finInversion >= 0 ? inversion.rows.slice(0, finInversion) : inversion.rows)
      .filter((row) => !/^nota/.test(normalizeText(row[0]).trim()))
      .map((row) => ({
        name: row[0],
        period: inversion.value(row, "Periodo"),
        currency: inversion.value(row, "Moneda"),
        origin: sheetNumber(inversion.value(row, "Inversion origen")),
        rate: inversion.value(row, "TC"),
        amount: sheetNumber(inversion.value(row, "Inversion en PEN")),
        resultLabel: inversion.value(row, "Resultado principal"),
        results: sheetNumber(inversion.value(row, "Resultados")),
        monthly: null
      }))
      .filter((platform) => platform.name && platform.amount !== null);

    // Google Ads mes a mes: fila "Total: Cuenta" de cada informe de Drive, en la moneda de la cuenta y
    // convertida con el TC de la fila Google Ads de esta pestaña. Meta Ads no tiene informe mensual:
    // queda con el total consolidado de la hoja.
    const google = platforms.find((platform) => /google/.test(normalizeText(platform.name)));
    if (google) {
      const sheetRate = sheetNumber(google.rate);
      google.monthly = new Map();
      adsMonths
        .filter((month) => month.id.startsWith(`${year}-`) && month.account)
        .forEach((month) => {
          const rate = month.currency === "PEN" ? 1 : month.currency === google.currency ? sheetRate : null;
          google.monthly.set(month.id, {
            currency: month.currency,
            origin: month.account.cost,
            rate,
            amount: rate === null ? null : month.account.cost * rate
          });
        });
      if (!google.monthly.size) google.monthly = null;
    }

    // Meta Ads mes a mes: API de Meta (sincronizacion-meta-ads.sql). Sin la fila de la hoja, se crea la
    // plataforma con lo que trae la API; en otra moneda se convierte con el TC de la hoja.
    const metaMonths = (metaAds?.months || []).filter((month) => String(month.month || "").startsWith(`${year}-`));
    if (metaMonths.length) {
      let meta = platforms.find((platform) => /meta|facebook/.test(normalizeText(platform.name)));
      if (!meta) {
        meta = { name: "Meta Ads", period: String(year), currency: metaAds.currency || "PEN", origin: null, rate: "", amount: 0, resultLabel: "", results: null, monthly: null };
        platforms.push(meta);
      }
      const currency = metaAds.currency || "PEN";
      const rate = currency === "PEN" ? 1 : currency === meta.currency ? sheetNumber(meta.rate) : null;
      meta.monthlySource = metaAds.trigger === "manual-upload" ? "manual" : "api";
      meta.monthly = new Map(
        metaMonths.map((month) => {
          const spend = Number(month.spend) || 0;
          return [month.month, { currency, origin: spend, rate, amount: rate === null ? null : spend * rate }];
        })
      );
    }

    LRFinancialSources.overlay(platforms, year, panelFinancial.nexus, panelFinancial.sources, panelFinancial.nexusStatus);
    const googleConversions = LRFinancialSources.conversions(adsMonths, year);
    // Solo Fecha y Mes: Google exporta estas columnas sin contactos ni teléfonos.
    let quoteRecords = null;
    if (tabs.cotizaciones) {
      const records = parseSheetCsv(tabs.cotizaciones);
      if (records[0]?.join(",") !== "Fecha,Mes" || records.some(row => row.length !== 2)) throw new Error("Revisa las columnas Fecha y Mes de Cotizaciones");
      quoteRecords = records.slice(1).filter(row => row.some(Boolean)).map(row => {
        const parsed = sheetDate(row[0]);
        const date = parsed && new Date(parsed + "T12:00:00Z").toISOString().slice(0,10) === parsed ? parsed : "";
        const monthNumber = date ? Number(date.slice(5,7)) : sheetMonthNumber(row[1]);
        return {date, monthId: monthNumber ? monthId(date ? date.slice(0,4) : year, monthNumber) : ""};
      }).filter(record => record.monthId.startsWith(`${year}-`));
      const todayMonth = localMonthKey();
      for (let number = 1; number <= 12; number++) {
        const id = monthId(year, number);
        if (id > todayMonth && !quoteRecords.some(r => r.monthId === id)) continue;
        monthRows.set(id, {...monthRows.get(id), quotes: quoteRecords.filter(r => r.monthId === id).length});
      }
    }

    // Notas que la hoja deja junto a las tablas ("Nota", "Nota de inversión", "Nota ROAS mensual").
    const notes = [];
    [...inversionRows, ...resultadosRows].forEach((row) => {
      row.forEach((cell, index) => {
        if (/^nota\b/.test(normalizeText(cell).trim()) && row[index + 1]) {
          notes.push({ label: cell, text: row[index + 1] });
        }
      });
    });

    const ids = [
      ...new Set([
        ...monthRows.keys(),
        ...Object.keys(googleConversions),
        ...sales.map((sale) => sale.monthId),
        ...platforms.flatMap((platform) => [...(platform.monthly?.keys() || [])])
      ])
    ]
      // Un id con un mes imposible no tiene nombre que mostrar y rompía el tablero entero.
      .filter((id) => {
        const numero = Number(String(id).slice(5, 7));
        return numero >= 1 && numero <= 12;
      })
      .sort();
    const months = ids.map((id) => {
      const sheetRow = monthRows.get(id) || {};
      const monthNumber = Number(id.slice(5, 7));
      const name = SHEET_MONTH_NAMES[monthNumber - 1];
      return {
        id,
        short: SHEET_MONTH_SHORT[monthNumber - 1],
        label: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`,
        sales: sales.filter((sale) => sale.monthId === id),
        quotes: sheetRow.quotes ?? null,
        quoted: sheetRow.quoted ?? null,
        investment: sheetRow.investment ?? null,
        notes: sheetRow.notes || ""
      };
    });

    // Ventas de otro año: la hoja es de un año y el resto se descarta en silencio. Se cuentan
    // para decirlo, que es lo barato; el selector de año es otra decisión.
    const otherYearSales = allSales.filter((sale) => sale.monthId && !sale.monthId.startsWith(`${year}-`));

    return {
      year,
      months,
      platforms,
      quoteRecords,
      googleConversions,
      notes,
      invalidDates,
      otherYears: {
        count: otherYearSales.length,
        billed: otherYearSales.reduce((total, sale) => total + (Number(sale.billed) || 0), 0)
      },
      syncedAt: payload?.syncedAt || "",
      trigger: payload?.trigger || "",
      requestedBy: payload?.requestedBy || ""
    };
  }

  // Un dato raro en la hoja no puede dejar colgados dos módulos. Antes no había try/catch y el
  // error subía hasta el render: P&G se quedaba en «Cargando…» y Cotizaciones ni se dibujaba,
  // porque usa este mismo modelo para la venta del mes. Además el fallo se repetía en cada
  // pintado, porque solo se guardaba en caché el resultado bueno.
  function financialModel() {
    if (!panelFinancial.payload) return null;
    if (
      panelFinancial.modelCache?.payload !== panelFinancial.payload ||
      panelFinancial.modelCache.ads !== panelKeywords.model ||
      panelFinancial.modelCache.meta !== metaAdsPayload ||
      panelFinancial.modelCache.nexus !== panelFinancial.nexus ||
      panelFinancial.modelCache.sources !== panelFinancial.sources ||
      panelFinancial.modelCache.status !== panelFinancial.nexusStatus
    ) {
      let model = null;
      let error = "";
      try {
        model = buildFinancialModel(panelFinancial.payload, panelKeywords.model?.months || [], metaAdsPayload);
      } catch (fallo) {
        console.error("No se pudo leer la hoja de Pérdidas y Ganancias:", fallo);
        error = "La hoja tiene un dato que no se pudo leer; revisa la pestaña Ventas. (" + (fallo?.message || fallo) + ")";
      }
      panelFinancial.modelCache = {
        payload: panelFinancial.payload,
        ads: panelKeywords.model,
        meta: metaAdsPayload,
        nexus: panelFinancial.nexus,
        sources: panelFinancial.sources,
        status: panelFinancial.nexusStatus,
        model,
        error
      };
      if (error) panelFinancial.error = error;
    }
    return panelFinancial.modelCache.model;
  }

  function groupSalesByService(sales) {
    const groups = new Map();
    sales.forEach((sale) => {
      const key = normalizeText(sale.service).trim();
      const group = groups.get(key) || { key, service: sale.service, amount: 0, clients: [] };
      group.amount += sale.billed;
      if (sale.client && !group.clients.includes(sale.client)) group.clients.push(sale.client);
      groups.set(key, group);
    });
    return [...groups.values()].sort((a, b) => b.amount - a.amount);
  }

  // periodId: "ytd" (acumulado del año) o "AAAA-MM".
  function financialPeriod(model, periodId) {
    const isTotal = periodId === "ytd";
    const months = isTotal ? model.months : model.months.filter((month) => month.id === periodId);
    if (!isTotal && !months.length) return null;
    const sales = months.flatMap((month) => month.sales);
    const billed = sales.reduce((sum, sale) => sum + sale.billed, 0);
    const quoteMonths = months.filter((month) => month.quotes !== null);
    const quotes = quoteMonths.length ? quoteMonths.reduce((sum, month) => sum + month.quotes, 0) : null;
    const quoted = months.some((month) => month.quoted !== null)
      ? months.reduce((sum, month) => sum + (month.quoted || 0), 0)
      : null;

    // Inversión por plataforma. Con detalle mensual (Google Ads, informes de Drive) se suman los meses
    // del periodo. Sin él (Meta Ads) solo existe el total consolidado de la pestaña Inversion: entra
    // al Acumulado y no se reparte entre meses para no inventarlo, así que en un mes queda pendiente.
    const decimals = (value) => value.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const investmentLines = [];
    const investmentMissing = [];
    // Distinto de investmentMissing: ahí la plataforma no aporta nada al periodo. Aquí sí
    // aporta, pero le faltan meses, así que el Acumulado sale corto sin decirlo.
    const investmentPartial = [];
    model.platforms.forEach((platform) => {
      const key = normalizeText(platform.name);
      if (platform.nexus) {
        const value = LRFinancialSources.investment(platform, months, isTotal);
        if (value.amount === null) investmentMissing.push({key, label:platform.name, detail:"Sin importe disponible en Nexus para este periodo"});
        else investmentLines.push({key, label:platform.name, detail:value.detail, amount:value.amount});
        if (isTotal && value.missing.length) investmentPartial.push({key, label:platform.name, months:value.missing});
        return;
      }
      if (platform.monthly) {
        const covered = months.filter((month) => platform.monthly.has(month.id));
        const entries = covered.map((month) => platform.monthly.get(month.id));
        if (!entries.length) {
          investmentMissing.push({ key, label: platform.name, detail: "Sin informe del mes en Drive" });
          return;
        }
        if (entries.some((entry) => entry.amount === null)) {
          investmentMissing.push({ key, label: platform.name, detail: `Falta el TC ${entries[0].currency}/PEN en la pestaña Inversion` });
          return;
        }
        const [first] = entries;
        const origin = entries.reduce((sum, entry) => sum + entry.origin, 0);
        const conversion =
          first.currency !== "PEN" && entries.every((entry) => entry.currency === first.currency && entry.rate === first.rate)
            ? `${first.currency} ${decimals(origin)} × TC ${decimals(first.rate)}`
            : "";
        const range = `${covered[0].short} – ${covered[covered.length - 1].short}`;
        const source =
          platform.monthlySource === "api" || platform.monthlySource === "manual"
            ? `${platform.monthlySource === "api" ? "API de Meta" : "Subida manual"}${isTotal ? ` (${range})` : ""}`
            : isTotal
              ? `${covered.length} ${covered.length === 1 ? "informe" : "informes"} de Drive (${range})`
              : "Informe de Drive";
        investmentLines.push({
          key,
          label: platform.name,
          detail: [conversion, source].filter(Boolean).join(" · "),
          amount: entries.reduce((sum, entry) => sum + entry.amount, 0)
        });
        if (isTotal) {
          const sinInforme = months.filter((month) => !platform.monthly.has(month.id) && month.sales.length);
          if (sinInforme.length) {
            investmentPartial.push({ key, label: platform.name, months: sinInforme.map((month) => month.short) });
          }
        }
      } else if (isTotal) {
        investmentLines.push({
          key,
          label: platform.name,
          detail: [
            platform.currency && platform.currency !== "PEN" && platform.origin !== null
              ? `${platform.currency} ${decimals(platform.origin)} × TC ${platform.rate || "?"}`
              : "",
            platform.results !== null ? `${fmtNumber(platform.results)} ${platform.resultLabel || "resultados"}` : "",
            platform.period
          ].filter(Boolean).join(" · "),
          amount: platform.amount
        });
      } else {
        investmentMissing.push({ key, label: platform.name, detail: "Sin informe mensual: la hoja solo trae el total del año" });
      }
    });
    let investment = investmentLines.length ? investmentLines.reduce((sum, line) => sum + line.amount, 0) : null;
    // Sin datos de ninguna plataforma: la columna "Inversión (S/)" de Venta vs Resultados, si la hoja la llena.
    if (investment === null && months.length && months.every((month) => month.investment !== null)) {
      investment = months.reduce((sum, month) => sum + month.investment, 0);
      investmentLines.push({ key: "mes", label: "Inversión publicitaria", detail: "Venta vs Resultados", amount: investment });
      investmentMissing.length = 0;
    }
    const result = investment === null ? null : billed - investment;
    const first = model.months[0];
    const last = model.months[model.months.length - 1];

    return {
      id: periodId,
      isTotal,
      label: isTotal ? `Acumulado ${model.year}` : months[0].label,
      range: isTotal ? (first ? `${first.short} – ${last.short} ${model.year}` : String(model.year)) : months[0].label,
      sales,
      billed,
      salesCount: sales.length,
      quotes,
      quoted,
      closeRate: quotes ? sales.length / quotes : null,
      investment,
      investmentLines,
      // Plataformas sin dato en el periodo: la inversión, el resultado y el ROAS quedan sin ellas.
      investmentMissing,
      // Plataformas con dato incompleto: faltan meses que sí tuvieron ventas.
      investmentPartial,
      result,
      margin: result !== null && billed ? result / billed : null,
      roas: investment ? billed / investment : null,
      ticket: sales.length ? billed / sales.length : null,
      newClients: sales.filter((sale) => sale.isNewClient),
      incomeGroups: groupSalesByService(sales),
      notes: isTotal
        ? model.notes.map((note) => `${note.label}: ${note.text}`)
        : months.map((month) => month.notes).filter(Boolean)
    };
  }

  function financialHeader(model) {
    return header(
      "Estado de Pérdidas y Ganancias",
      "Resultado comercial de Lima Retail: facturación de ventas, inversión publicitaria y conversión de cotizaciones.",
      // Los datos se actualizan solos cada mañana; el botón solo aparece mientras no hay datos.
      model && (model.months.length || model.platforms.length) ? "" : financialSyncPanel(model)
    );
  }

  function financialSelectedPeriod(model) {
    if (state.financialMonth === "ytd") return "ytd";
    if (new RegExp(`^${model.year}-(0[1-9]|1[0-2])$`).test(state.financialMonth)) return state.financialMonth;
    const current = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Lima", year: "numeric", month: "2-digit" }).format(new Date());
    return current.startsWith(`${model.year}-`) ? current : model.months.at(-1)?.id || `${model.year}-01`;
  }

  function financialMonthView(model, period) {
    const { buckets, series } = financialDailySeries(model, period);
    const selected = series.find((row) => row.key === state.financialDailyMetric) || series[0];
    return `<section class="panel financial-month-view" aria-labelledby="financial-month-title">
      <div class="financial-month-heading"><div><p class="small">Detalle diario · Google Ads</p><h2 id="financial-month-title">${escapeHtml(period.label)}</h2></div><span class="financial-frequency">Diario</span></div>
      <div class="financial-series-tabs" role="group" aria-label="Indicador del gráfico diario">
        ${series.map((row) => `<button type="button" data-financial-daily-metric="${row.key}" aria-pressed="${row.key === selected.key}" aria-controls="financial-daily-chart" style="--series-color:${row.color}"><span>${row.label}</span><strong>${row.total === null ? "—" : row.money ? fmtMoneyCents(row.total) : financialCount(row.total)}</strong><small>${row.key === "cotizaciones" ? (model.quoteRecords ? "Tabla madre" : "Pendiente de integración") : row.key === "leads" ? "Conversiones Google Ads" : "Total del mes"}</small></button>`).join("")}
      </div>
      <div id="financial-daily-chart">${financialSeriesChart(selected, buckets, { large: true, empty: selected.empty })}</div>
      <p class="financial-chart-note">${selected.key === "inversion" ? "≈ Línea discontinua: reparto estimado del gasto mensual de Google Ads; no es el gasto real de cada día." : selected.key === "leads" ? `Leads Ads = conversiones de las campañas de búsqueda de Lima Retail${model.googleConversions?.[period.id]?.through ? `, al ${escapeHtml(model.googleConversions[period.id].through)}` : ""}. El informe es mensual; no hay desglose diario.` : model.quoteRecords ? `Cotizaciones de la tabla madre por fecha. ${model.quoteRecords.filter(q => q.monthId === period.id && !q.date).length} sin fecha: incluidas solo en el total mensual.` : "Las cotizaciones se cargarán automáticamente desde el módulo de origen. No se representan como cero."}</p>
      <details class="financial-chart-data"><summary>Ver valores diarios</summary><div class="financial-daily-scroll" tabindex="0" role="region" aria-label="Valores del gráfico diario"><table class="financial-daily-table"><thead><tr><th scope="col">Día</th><th scope="col">${selected.label}${selected.money ? " ≈" : ""}</th></tr></thead><tbody>${buckets.map((bucket, index) => `<tr><th scope="row">${escapeHtml(bucket.title)}</th><td>${selected.cells[index].value === null ? "—" : selected.money ? `≈ ${fmtMoneyCents(selected.cells[index].value)}` : financialCount(selected.cells[index].value)}</td></tr>`).join("")}</tbody></table></div></details>
    </section>`;
  }

  function financialModule() {
    ensureFinancialLoaded();
    ensureKeywordsLoaded(); // informes de Google Ads: inversión mensual
    const model = financialModel();
    if (!model || (!model.months.length && !model.platforms.length)) {
      const message = !panelFinancial.loaded
        ? "Cargando los datos de la hoja de Google…"
        : model
          ? "La hoja se sincronizó, pero no se encontraron las tablas de Ventas, Inversion ni Venta vs Resultados. Revisa que sus encabezados no hayan cambiado."
          : "Todavía no hay datos sincronizados. Pulsa «Actualizar» para traer la hoja de Google.";
      shell(`
        <section class="module financial-module">
          ${financialHeader(model)}
          ${financialNotices(model)}
          <div class="panel financial-empty"><p>${message}</p></div>
        </section>
      `);
      wireFinancialModule();
      return;
    }

    const periodId = financialSelectedPeriod(model);
    const viewModel = periodId === "ytd" ? model : financialMonthlyModel(model);
    const period = financialPeriod(viewModel, periodId);
    const previousId = shiftMonthKey(periodId, -1);
    const previous = model.months.some((month) => month.id === previousId) ? financialPeriod(model, previousId) : null;

    shell(`
      <section class="module financial-module">
        ${financialHeader(model)}
        ${financialNotices(model)}
        ${financialSourceStatus(model, period)}
        ${period.isTotal ? `
          ${financialCompareCard(period, previous, financialMonthlyModel(model))}
          ${financialMetrics(model, period, previous)}
          ${financialIndicators(model, periodId)}
        ` : `${financialMonthToolbar(viewModel, period)}<div class="financial-month-layout">
          ${financialMonthView(viewModel, period)}
          ${financialMonthContext(viewModel, period)}
        </div>`}
        <details class="financial-accounting"><summary>Ver estado de resultados y ventas</summary>
        <div class="split">
          ${financialStatement(period, previous)}
          ${financialChart(model, period)}
        </div>
        ${financialSalesTable(period)}
        </details>
      </section>
    `);
    wireFinancialModule();
  }

  function wireFinancialModule() {
    document.querySelector("[data-financial-sync]")?.addEventListener("click", syncFinancialFromSheet);
    document.querySelector("[data-commercial-template]")?.addEventListener("click", (event) => {
      downloadCommercialTemplate(Number(event.currentTarget.dataset.commercialTemplate));
    });
    const commercialFile = document.querySelector("[data-commercial-file]");
    document.querySelector("[data-commercial-upload]")?.addEventListener("click", () => commercialFile?.click());
    commercialFile?.addEventListener("change", () => {
      const file = commercialFile.files?.[0];
      commercialFile.value = "";
      if (file) uploadCommercialTemplate(file);
    });
    const metaFile = document.querySelector("[data-meta-file]");
    document.querySelector("[data-meta-upload]")?.addEventListener("click", () => metaFile?.click());
    metaFile?.addEventListener("change", () => {
      const file = metaFile.files?.[0];
      metaFile.value = "";
      if (file) uploadMetaSpend(file);
    });
    // Periodo del comparativo, el estado de resultados y las tarjetas (acumulado o un mes).
    document.querySelector("[data-financial-period]")?.addEventListener("change", (event) => {
      state.financialMonth = event.target.value;
      state.financialGrain = "";
      financialModule();
    });
    document.querySelectorAll("[data-financial-daily-metric]").forEach((button) => {
      button.addEventListener("click", () => {
        state.financialDailyMetric = button.dataset.financialDailyMetric;
        financialModule();
        document.querySelector(`[data-financial-daily-metric="${state.financialDailyMetric}"]`)?.focus();
      });
    });
    document.querySelectorAll("[data-financial-grain]").forEach((button) => {
      button.addEventListener("click", () => {
        state.financialGrain = button.dataset.financialGrain;
        financialModule();
      });
    });
  }

  // ── Plantilla de leads y cotizaciones ─────────────────────────────────────
  // Una fila por semana (lunes a domingo) recortada al mes, para que la suma por mes sea exacta.
  // Se descarga, se completa en Excel y se sube: queda en lr_suite_private_data, clave
  // "commercial-indicators", y manda sobre los datos automáticos en los periodos que cubre.
  const COMMERCIAL_TEMPLATE_COLUMNS = ["Mes", "Semana", "Desde", "Hasta", "Leads Ads", "Leads referidos", "Cotizaciones enviadas"];
  const COMMERCIAL_TEMPLATE_FIELDS = { "leads ads": "leadsAds", "leads referidos": "leadsReferidos", "cotizaciones enviadas": "cotizaciones" };

  function commercialTemplateSegments(year) {
    const segments = [];
    for (let month = 1; month <= 12; month += 1) {
      const monthEnd = dayKeyFrom(year, month + 1, 0);
      let start = dayKeyFrom(year, month, 1);
      let week = 1;
      while (start <= monthEnd) {
        const date = parseDayKey(start);
        const sunday = localDayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + (6 - ((date.getDay() + 6) % 7))));
        const end = sunday < monthEnd ? sunday : monthEnd;
        segments.push({ month, week, desde: start, hasta: end });
        start = sumarDias(end, 1);
        week += 1;
      }
    }
    return segments;
  }

  function commercialRows() {
    return Array.isArray(commercialData?.rows) ? commercialData.rows : [];
  }

  function downloadCommercialTemplate(year) {
    const saved = new Map(commercialRows().map((row) => [row.desde, row]));
    const cell = (value, text = false) =>
      `<td${text ? ` style="mso-number-format:'\\@'"` : ""}>${value === null || value === undefined ? "" : escapeHtml(value)}</td>`;
    const rows = commercialTemplateSegments(year)
      .map((segment) => {
        const row = saved.get(segment.desde) || {};
        return `<tr>${cell(SHEET_MONTH_SHORT[segment.month - 1])}${cell(`S${segment.week}`)}${cell(segment.desde, true)}${cell(segment.hasta, true)}${cell(row.leadsAds)}${cell(row.leadsReferidos)}${cell(row.cotizaciones)}</tr>`;
      })
      .join("");
    const html = `<html><head><meta charset="utf-8" /></head><body><table><thead><tr>${COMMERCIAL_TEMPLATE_COLUMNS.map((column) => `<th>${column}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `plantilla-leads-cotizaciones-${year}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  // Excel puede devolver la fecha como texto ISO, como dd/mm/aaaa o como número de serie.
  function templateDate(value) {
    const text = String(value ?? "").trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
    const local = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (local) return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
    const serial = Number(text);
    if (Number.isFinite(serial) && serial > 30000 && serial < 80000) return localDayKey(new Date(1899, 11, 30 + Math.floor(serial)));
    return "";
  }

  function templateCount(value) {
    const text = String(value ?? "").trim();
    if (!text) return null;
    const number = Number(text.replace(",", "."));
    return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
  }

  async function spreadsheetRowsFromFile(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer.slice(0, 4));
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isBiff = bytes[0] === 0xd0 && bytes[1] === 0xcf;
    if (isZip || isBiff) {
      const XLSX = await loadSheetJs();
      const book = XLSX.read(buffer, { type: "array" });
      const sheet = book.Sheets[book.SheetNames[0]];
      return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" }).map((row) => row.map((cell) => String(cell ?? "").trim()));
    }
    return spreadsheetRowsFromText(new TextDecoder("utf-8").decode(buffer));
  }

  // ── Gasto mensual de Meta Ads subido a mano ──────────────────────────────
  // Mientras no exista el token de la API, el gasto se sube exportado del Administrador de anuncios
  // (desglose por mes) o con dos columnas: Mes y Gasto. Se guarda en la clave "meta-ads" con la misma
  // forma que la sincronización automática, así que cuando el token exista la reemplaza sin cambios.
  function metaUploadMonth(value) {
    const text = String(value ?? "").trim();
    const iso = text.match(/(\d{4})-(\d{2})(?:-\d{2})?/);
    if (iso) return `${iso[1]}-${iso[2]}`;
    const local = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (local) return `${local[3]}-${local[2].padStart(2, "0")}`;
    const named = normalizeText(text).match(/^([a-z]+)[\s-]+(?:de\s+)?(\d{4})$/);
    if (named) {
      const month = sheetMonthNumber(named[1]);
      if (month) return `${named[2]}-${String(month).padStart(2, "0")}`;
    }
    const serial = Number(text);
    if (Number.isFinite(serial) && serial > 30000 && serial < 80000) return localDayKey(new Date(1899, 11, 30 + Math.floor(serial))).slice(0, 7);
    return "";
  }

  // "1,234.56", "1.234,56", "80,5" o "S/ 600" -> número. El separador que va último es el decimal.
  function metaUploadAmount(value) {
    let text = String(value ?? "").replace(/[^0-9.,-]/g, "");
    if (!/\d/.test(text)) return null;
    const lastComma = text.lastIndexOf(",");
    const lastDot = text.lastIndexOf(".");
    if (lastComma > lastDot) {
      // Coma decimal solo si le siguen 1 o 2 dígitos; "1,234" es un millar.
      text = /,\d{1,2}$/.test(text) ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
    } else {
      text = text.replace(/,/g, "");
    }
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
  }

  async function uploadMetaSpend(file) {
    panelFinancial.notice = "";
    try {
      const [headers, ...body] = await spreadsheetRowsFromFile(file);
      const normalized = (headers || []).map(normalizeXlsHeader);
      const find = (patterns) => normalized.findIndex((header) => patterns.some((pattern) => pattern.test(header)));
      const monthAt = find([/^mes\b/, /^month\b/]);
      const startAt = find([/inicio del informe/, /reporting starts/, /^fecha/, /^desde/]);
      const endAt = find([/fin del informe/, /reporting ends/, /^hasta/]);
      const spendAt = find([/importe gastado/, /amount spent/, /^gasto/, /^spend/, /^inversion/]);
      if (spendAt < 0 || (monthAt < 0 && startAt < 0)) {
        throw new Error("No encontré las columnas del mes y del importe gastado. Exporta el informe del Administrador de anuncios con desglose por mes, o usa dos columnas: Mes y Gasto.");
      }
      const currency = (headers[spendAt].match(/\(([A-Z]{3})\)/) || [])[1] || "PEN";
      const totals = new Map();
      for (const row of body) {
        const month = metaUploadMonth(row[monthAt >= 0 ? monthAt : startAt]);
        const spend = metaUploadAmount(row[spendAt]);
        if (!month || spend === null) continue;
        // Un informe sin desglose por mes trae un solo periodo largo: no se puede repartir sin inventar.
        if (monthAt < 0 && endAt >= 0) {
          const endMonth = metaUploadMonth(row[endAt]);
          if (endMonth && endMonth !== month) {
            throw new Error("El informe no está desglosado por mes. En el Administrador de anuncios usa Desglose → Por tiempo → Mes y vuelve a exportarlo.");
          }
        }
        totals.set(month, (totals.get(month) || 0) + spend);
      }
      if (!totals.size) throw new Error("El archivo no tiene meses con gasto.");
      // Los meses subidos reemplazan a los guardados; los demás se conservan.
      const months = new Map((metaAdsPayload?.months || []).map((item) => [item.month, item]));
      totals.forEach((spend, month) => months.set(month, { month, spend: Math.round(spend * 100) / 100 }));
      const next = {
        source: "Subida manual · Administrador de anuncios",
        syncedAt: new Date().toISOString(),
        trigger: "manual-upload",
        requestedBy: currentSuiteUserName(),
        account: "act_1547666408881704",
        currency,
        months: [...months.values()].sort((left, right) => left.month.localeCompare(right.month))
      };
      const client = ensureSharedPendingClient();
      if (!client || !getSuiteAccessSession()) throw new Error("Inicia sesión para guardar el gasto de Meta Ads.");
      const { error } = await client
        .from(PRIVATE_DATA_TABLE)
        .upsert({ key: "meta-ads", payload: next, updated_at: next.syncedAt }, { onConflict: "key" });
      if (error) throw new Error(`No se pudo guardar en Supabase: ${error.message}`);
      metaAdsPayload = next;
      panelFinancial.notice = `Gasto de Meta Ads cargado: ${totals.size} ${totals.size === 1 ? "mes" : "meses"} (${currency}).`;
    } catch (error) {
      panelFinancial.notice = error?.message || "No se pudo leer el archivo de Meta Ads.";
    }
    if (state.active === "financial") financialModule();
  }

  async function uploadCommercialTemplate(file) {
    panelFinancial.notice = "";
    try {
      const [headers, ...body] = await spreadsheetRowsFromFile(file);
      const normalized = (headers || []).map(normalizeXlsHeader);
      const at = (name) => normalized.indexOf(name);
      if (at("desde") < 0 || at("hasta") < 0) throw new Error("El archivo no tiene las columnas Desde y Hasta de la plantilla.");
      const imported = body
        .map((row) => {
          const entry = { desde: templateDate(row[at("desde")]), hasta: templateDate(row[at("hasta")]) };
          Object.entries(COMMERCIAL_TEMPLATE_FIELDS).forEach(([header, field]) => {
            entry[field] = at(header) >= 0 ? templateCount(row[at(header)]) : null;
          });
          return entry;
        })
        .filter((entry) => entry.desde && entry.hasta && Object.values(COMMERCIAL_TEMPLATE_FIELDS).some((field) => entry[field] !== null));
      if (!imported.length) throw new Error("La plantilla no tiene filas con datos.");
      // Las filas que llegan reemplazan a las guardadas del mismo periodo; las demás se conservan.
      const merged = new Map(commercialRows().map((row) => [row.desde, row]));
      imported.forEach((row) => merged.set(row.desde, row));
      const next = {
        updatedAt: new Date().toISOString(),
        updatedBy: currentSuiteUserName(),
        rows: [...merged.values()].sort((left, right) => left.desde.localeCompare(right.desde))
      };
      const client = ensureSharedPendingClient();
      if (!client || !getSuiteAccessSession()) throw new Error("Inicia sesión para guardar la plantilla.");
      const { error } = await client
        .from(PRIVATE_DATA_TABLE)
        .upsert({ key: "commercial-indicators", payload: next, updated_at: next.updatedAt }, { onConflict: "key" });
      if (error) throw new Error(`No se pudo guardar en Supabase: ${error.message}`);
      commercialData = next;
      panelFinancial.notice = `Plantilla cargada: ${imported.length} ${imported.length === 1 ? "semana" : "semanas"} con datos.`;
    } catch (error) {
      panelFinancial.notice = error?.message || "No se pudo leer la plantilla.";
    }
    if (state.active === "financial") financialModule();
  }

  function financialIndicatorRows(model, buckets, grain) {
    const inRange = (day, bucket) => day && day >= bucket.start && day <= bucket.end;
    const monthly = new Map(
      model.months.map((month) => {
        const period = financialPeriod(model, month.id);
        const byPlatform = new Map((period?.investmentLines || []).map((line) => [line.key, line.amount]));
        return [month.id, { total: period?.investment ?? null, byPlatform }];
      })
    );

    // La inversión solo existe por mes: en una semana se reparte por días y se marca como estimada.
    const investmentOf = (pick) =>
      buckets.map((bucket) => {
        let total = 0;
        let estimated = false;
        let found = false;
        model.months.forEach((month) => {
          const [year, number] = month.id.split("-").map(Number);
          const monthStart = dayKeyFrom(year, number, 1);
          const monthEnd = dayKeyFrom(year, number + 1, 0);
          const start = bucket.start > monthStart ? bucket.start : monthStart;
          const end = bucket.end < monthEnd ? bucket.end : monthEnd;
          if (start > end) return;
          const amount = pick(monthly.get(month.id));
          if (amount === null || amount === undefined) return;
          const share = dayCount(start, end) / dayCount(monthStart, monthEnd);
          if (share < 1) estimated = true;
          // Diferencias de acumulados redondeados: los días y las semanas cuadran al
          // céntimo con el total del mes, sin redondear cada fracción por separado.
          const days = dayCount(monthStart, monthEnd);
          const before = dayCount(monthStart, start) - 1;
          total += (Math.round(amount * 100 * (before + dayCount(start, end)) / days)
            - Math.round(amount * 100 * before / days)) / 100;
          found = true;
        });
        return { value: found ? total : null, estimated };
      });
    const platformKey = (pattern) => model.platforms.map((platform) => normalizeText(platform.name)).find((key) => pattern.test(key));
    const googleKey = platformKey(/google/);
    const metaKey = platformKey(/meta|facebook/);

    // Respaldo de cotizaciones para instalaciones sin la proyección de la tabla madre.
    // Leads Ads se obtiene por separado de las conversiones de Google Ads.
    // Se calcula semana a semana (las mismas semanas de la plantilla): cada una usa la plantilla si la
    // trae y si no el dato automático, así el mes y sus semanas siempre suman lo mismo.
    const templateRows = new Map(commercialRows().map((row) => [row.desde, row]));
    const years = [...new Set(buckets.flatMap((bucket) => [Number(bucket.start.slice(0, 4)), Number(bucket.end.slice(0, 4))]))];
    const segments = years.flatMap((year) => commercialTemplateSegments(year));
    const bySegments = (bucket, field, automatic) => {
      if (grain === "diario") {
        // Una plantilla semanal no permite conocer el día de captura. Solo una fila
        // cuyo rango sea ese día (o el origen automático fechado) aporta al detalle.
        const saved = templateRows.get(bucket.start);
        const value = saved?.hasta === bucket.end ? saved[field] : null;
        return { value: value ?? automatic(bucket) };
      }
      let total = 0;
      let found = false;
      segments
        .filter((segment) => segment.desde >= bucket.start && segment.hasta <= bucket.end)
        .forEach((segment) => {
          const saved = templateRows.get(segment.desde)?.[field];
          const value = saved !== null && saved !== undefined ? saved : automatic({ start: segment.desde, end: segment.hasta });
          if (value === null || value === undefined) return;
          total += value;
          found = true;
        });
      return { value: found ? total : null };
    };
    const quotesIn = (range, filter = () => true) =>
      panelQuotes.lista.filter((quote) => filter(quote) && inRange(String(quote.fechaEnvio || "").slice(0, 10), range)).length;
    // Leads Ads significa conversiones de las campañas de búsqueda de la agencia.
    // La fuente mensual nunca se reparte entre días/semanas ni se mezcla con el CRM.
    const leadsAds = buckets.map(bucket => ({
      value: grain === "mes" ? model.googleConversions?.[bucket.key]?.value ?? null : null
    }));
    // Sin cotizaciones en el módulo ni plantilla, el mes usa el conteo de la hoja (Venta vs Resultados).
    const quotesSent = buckets.map((bucket) => {
      if (model.quoteRecords) {
        if (grain === "mes") return {value:model.months.find(month => month.id === bucket.key)?.quotes ?? null};
        if (bucket.start > localDayKey()) return {value:null};
        return {value:model.quoteRecords.filter(quote => inRange(quote.date, bucket)).length};
      }
      const cell = bySegments(bucket, "cotizaciones", (range) => (panelQuotes.lista.length ? quotesIn(range) : null));
      if (cell.value === null && grain === "mes") cell.value = model.months.find((month) => month.id === bucket.key)?.quotes ?? null;
      return cell;
    });
    const salesOf = (bucket) =>
      model.months
        .flatMap((month) => month.sales)
        .filter((sale) => (sale.date ? inRange(sale.date, bucket) : grain === "mes" && sale.monthId === bucket.key));
    const sales = buckets.map((bucket) => {
      const items = salesOf(bucket);
      return { value: items.reduce((total, sale) => total + sale.billed, 0), count: items.length };
    });

    return [
      { key: "inversion", label: "Inversión", money: true, chart: true, cells: investmentOf((month) => month?.total) },
      ...(googleKey ? [{ key: "inversion", label: "Google Ads", money: true, sub: true, cells: investmentOf((month) => month?.byPlatform.get(googleKey) ?? null) }] : []),
      ...(metaKey ? [{ key: "inversion", label: "Meta Ads", money: true, sub: true, cells: investmentOf((month) => month?.byPlatform.get(metaKey) ?? null) }] : []),
      { key: "leads", label: "Leads", chart: true, cells: leadsAds },
      { key: "leads", label: "Ads", sub: true, cells: leadsAds },
      { key: "cotizaciones", label: "Cotizaciones enviadas", chart: true, cells: quotesSent },
      { key: "ventas", label: "Ventas", money: true, chart: true, cells: sales }
    ];
  }

  function financialIndicators(model, periodId) {
    const grain = state.financialGrain || (periodId === "ytd" ? "mes" : "semanas");
    const buckets = financialIndicatorBuckets(model, periodId, grain);
    if (!buckets.length) return "";
    const rows = financialIndicatorRows(model, buckets, grain);
    const format = (row, value) => (value === null ? "—" : row.money ? compactMoney(value) : financialCount(value));
    const body = rows
      .map((row) => {
        const values = row.cells.map((cell) => cell.value).filter((value) => value !== null);
        const max = Math.max(0, ...values);
        const total = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
        const cells = row.cells
          .map((cell) => {
            const width = cell.value && max ? Math.max(4, (cell.value / max) * 100) : 0;
            const detail = cell.count ? `<span class="small">${cell.count} ${cell.count === 1 ? "venta" : "ventas"}</span>` : "";
            return `<td class="${cell.estimated ? "estimated" : ""}" ${cell.estimated ? 'title="Estimado: inversión del mes repartida por días"' : ""}>
              <strong>${cell.estimated && cell.value !== null ? "≈ " : ""}${format(row, cell.value)}</strong>${detail}
              ${row.sub ? "" : `<span class="indicator-bar ${row.key}"><i style="width:${width}%"></i></span>`}
            </td>`;
          })
          .join("");
        const totalCount = row.cells.reduce((sum, cell) => sum + (cell.count || 0), 0);
        return `<tr class="${row.sub ? "indicator-sub" : ""}"><th scope="row">${row.label}</th>${cells}<td class="indicator-total"><strong>${format(row, total)}</strong>${totalCount ? `<span class="small">${totalCount} ${totalCount === 1 ? "venta" : "ventas"}</span>` : ""}</td></tr>`;
      })
      .join("");
    const metaSync = !metaAdsPayload?.syncedAt
      ? "Meta Ads: sin datos por mes (sube el gasto con «Gasto Meta Ads» o conecta el token)"
      : metaAdsPayload.trigger === "manual-upload"
        ? `Meta Ads: subida manual del ${fechaLimaCorta(metaAdsPayload.syncedAt)}`
        : `Meta Ads: API de Meta, actualizado ${fechaLimaCorta(metaAdsPayload.syncedAt)}`;
    const templateInfo = "Leads Ads: conversiones mensuales de las campañas de búsqueda de Lima Retail; sin desglose diario o semanal";
    const notes = [
      "Google Ads: informes de Drive",
      metaSync,
      templateInfo,
      "Ventas: pestaña Ventas",
      ...(grain === "semanas" ? ["≈: inversión del mes repartida por días"] : [])
    ];
    return `
      <div class="panel financial-indicators">
        <div class="chart-head">
          <div>
            <strong>Indicadores comerciales</strong>
            <p class="small">${grain === "mes" ? `Por mes, ${model.year}` : periodId === "ytd" ? "Últimas 12 semanas" : `Por semana, ${escapeHtml(model.months.find((month) => month.id === periodId)?.label || "")}`}</p>
          </div>
          <div class="indicator-actions">
            <button class="btn" type="button" data-commercial-template="${model.year}">${icons.download} Descargar plantilla</button>
            <button class="btn" type="button" data-commercial-upload>${icons.upload} Subir plantilla</button>
            <input type="file" accept=".xls,.xlsx,.csv,.tsv,.html" data-commercial-file hidden />
            <button class="btn" type="button" data-meta-upload title="Informe del Administrador de anuncios con desglose por mes, o columnas Mes y Gasto">${icons.upload} Gasto Meta Ads</button>
            <input type="file" accept=".xls,.xlsx,.csv,.tsv,.html" data-meta-file hidden />
            <div class="segmented" role="group" aria-label="Agrupar por">
              <button type="button" class="${grain === "semanas" ? "active" : ""}" data-financial-grain="semanas" aria-pressed="${grain === "semanas"}">Semanas</button>
              <button type="button" class="${grain === "mes" ? "active" : ""}" data-financial-grain="mes" aria-pressed="${grain === "mes"}">Meses</button>
            </div>
          </div>
        </div>
        ${panelFinancial.notice ? `<p class="prospect-aviso">${escapeHtml(panelFinancial.notice)}</p>` : ""}
        <div class="indicator-charts">${rows.filter((row) => row.chart).map((row) => financialLineChart(row, buckets)).join("")}</div>
        <div class="table-wrap">
          <table class="indicator-table">
            <thead><tr><th>Indicador</th>${buckets.map((bucket) => `<th title="${escapeHtml(bucket.title)}">${bucket.label}<span class="small">${grain === "semanas" ? escapeHtml(bucket.title) : ""}</span></th>`).join("")}<th class="indicator-total">Total</th></tr></thead>
            <tbody>${body}</tbody>
          </table>
        </div>
        <p class="small financial-indicators-note">${notes.join(" · ")}.</p>
      </div>
    `;
  }

  function fechaLimaCorta(valor) {
    if (!valor) return "";
    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? "" : fechaLimaFormato.format(fecha);
  }

  // Pérdidas y Ganancias: hoja, informes Nexus y configuración privada en una lectura autenticada.
  async function loadPrivateFinancial() {
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession()) return;
    const { data, error } = await client
      .from(PRIVATE_DATA_TABLE)
      .select("key, payload")
      .in("key", ["financial", "meta-ads", "commercial-indicators", "gasto-alertas", "gasto-status", "financial-sources"]);
    panelFinancial.loaded = true;
    if (error) {
      console.warn("No se pudo cargar Pérdidas y Ganancias:", error.message);
      panelFinancial.error = "No se pudieron leer los datos de Pérdidas y Ganancias desde Supabase. Recarga la página o pulsa «Actualizar».";
    } else {
      const byKey = new Map((data || []).map((row) => [row.key, row.payload]));
      panelFinancial.payload = byKey.get("financial") || null;
      metaAdsPayload = byKey.get("meta-ads") || null;
      panelFinancial.nexus = byKey.get("gasto-alertas") || null;
      panelFinancial.nexusStatus = byKey.get("gasto-status") || null;
      panelFinancial.sources = byKey.get("financial-sources") || null;
      commercialData = byKey.get("commercial-indicators") || null;
    }
    if (state.active === "financial") render();
  }

  // Supabase descarga la hoja (RPC sync_lr_suite_financial) y devuelve la fila guardada. A la vez se
  // releen de Drive los informes de Google Ads, de donde sale la inversión mensual en esa plataforma.
  async function syncFinancialFromSheet() {
    if (panelFinancial.syncing) return;
    const client = ensureSharedPendingClient();
    if (!client || !getSuiteAccessSession()) {
      panelFinancial.error = "Inicia sesión para actualizar los datos.";
      if (state.active === "financial") render();
      return;
    }
    panelFinancial.syncing = true;
    panelFinancial.error = "";
    if (state.active === "financial") render();
    refreshKeywordsFromDrive(KEYWORDS_AGENCY_ID);

    try {
      const { data, error } = await client.rpc("sync_lr_suite_financial");
      if (error) {
        panelFinancial.error = financialSyncErrorMessage(error);
      } else if (data) {
        panelFinancial.payload = data;
        panelFinancial.loaded = true;
        await loadPrivateFinancial();
      }
    } catch (error) {
      panelFinancial.error = financialSyncErrorMessage(error);
    } finally {
      panelFinancial.syncing = false;
      // Dentro del finally: si el render de fuera no llegaba a ejecutarse, el botón se quedaba
      // en «Actualizando…» para siempre.
      if (state.active === "financial") render();
    }
  }

  // Inversión mensual de Meta Ads desde la API de Meta (RPC sync_lr_suite_meta_ads). Un fallo aquí no
  // detiene la actualización de la hoja: solo se avisa.
  async function syncMetaAdsInvestment(client) {
    try {
      const { data, error } = await client.rpc("sync_lr_suite_meta_ads");
      if (error) {
        panelFinancial.notice =
          error.code === "PGRST202" || /could not find the function/i.test(error.message || "")
            ? "Meta Ads aún no está conectado: ejecuta src/modules/estado-perdidas-ganancias/BBDD/sincronizacion-meta-ads.sql en Supabase."
            : `No se pudo actualizar Meta Ads: ${error.message}`;
      } else if (data) {
        metaAdsPayload = data;
      }
    } catch (error) {
      panelFinancial.notice = `No se pudo actualizar Meta Ads: ${error?.message || error}`;
    }
    if (state.active === "financial") render();
  }
  const api = {configurar, financialSyncPanel, financialNotices, financialCompareCard, financialMetrics, financialStatement, financialChart, financialSalesTable, financialMonthlyModel, financialMonthToolbar, financialCount, financialSeriesChart, financialDailySeries, financialMonthContext, financialSourceStatus, financialIndicatorBuckets, financialLineChart, financialSyncErrorMessage, panelFinancial, parseSheetCsv, sheetNumber, sheetDate, sheetMonthNumber, sheetTable, buildFinancialModel, financialModel, groupSalesByService, financialPeriod, financialHeader, financialSelectedPeriod, financialMonthView, financialModule, wireFinancialModule, COMMERCIAL_TEMPLATE_COLUMNS, COMMERCIAL_TEMPLATE_FIELDS, commercialTemplateSegments, commercialRows, downloadCommercialTemplate, templateDate, templateCount, spreadsheetRowsFromFile, metaUploadMonth, metaUploadAmount, uploadMetaSpend, uploadCommercialTemplate, financialIndicatorRows, financialIndicators, fechaLimaCorta, loadPrivateFinancial, syncFinancialFromSheet, syncMetaAdsInvestment};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRFinancialPanel = api;
})(typeof window === 'undefined' ? globalThis : window);
