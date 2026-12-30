(function (root) {
  'use strict';

  // El generador de UTM: la pantalla que arma las URL con utm_source, utm_medium y utm_campaign
  // para que GA4 cuente cada anuncio por separado. Una sola función de 323 líneas, y con ella sus
  // 238 líneas de estilos en 24 reglas, que viajan en utm.css al lado de este archivo.
  //
  // Es la pantalla más independiente de las trece: 63 declaraciones viven dentro de utmModule y
  // solo cuatro nombres vienen de fuera. Dos llegan por configurar() y dos son de módulos que ya
  // estaban fuera del index. No toca Supabase, no guarda nada, no lee el estado de la aplicación:
  // escribe su HTML, engancha sus propios eventos y arma texto. Por eso cuesta dos inyecciones
  // mover lo que en otras pantallas costó seis o trece.
  //
  // DOS COSAS QUE SE QUEDAN EN EL INDEX, a propósito:
  //
  //   · La entrada del catálogo de pestañas (id "utm", «UTM Builder») — es el menú de la Suite,
  //     no la pantalla. Quien se lleve este módulo a otra empresa querrá su propio menú.
  //   · La línea de render que la llama — es el marco que decide qué pestaña se pinta.
  //
  // UN DATO DE PRODUCTO QUE VIAJA DENTRO, y que quien copie esto tendrá que cambiar: la lista
  // MARCAS trae «Royal Baby» y dos marcas de ejemplo («Marca B», «Marca C»). Son de Lima Retail,
  // no del mecanismo. Se dejan tal cual porque cambiarlas es decisión de producto, no de
  // estructura, y mezclar las dos cosas deja las dos sin revisar.

  // DEPENDENCIAS IMPLÍCITAS — 2 nombres que este archivo usa sin declararlos y sin recibirlos
  // por configurar(). No llegan por ningún cable visible: el index.html los declara con «const» al
  // desestructurar los módulos, y un const de nivel superior vive en el ámbito global léxico, que
  // la cadena de ámbitos de este IIFE alcanza. NO están en window, así que no se ven con window.X.
  // Copiar este archivo sin llevarse lo de abajo da ReferenceError AL LLAMAR, no al cargar: la
  // pestaña se abre en blanco y la consola no dice nada hasta que alguien pulsa un botón.
  // Para llevarse este archivo hay que llevarse también estos 2 módulos:
  //   LRIconos    icons (6 veces)
  //   LRFormato   escapeHtml (2 veces)
  //
  // icons es la papelera de cada fila —borrar un anuncio, un conjunto, una campaña— y escapeHtml
  // viste los <option> de marca y de fuente.
  //
  // Y los estilos: sin utm.css la pantalla pinta, pero se ve como una lista de campos sueltos.

  // Lo que recibe del marco. Las dos son funciones del index que componen la página.
  let shell = () => {};
  let header = () => "";

  function configurar(deps) {
    if (deps.shell !== undefined) shell = deps.shell;
    if (deps.header !== undefined) header = deps.header;
  }

  function utmModule() {
    /* ── Constantes ── */
    const BLOCKS = [
      { id: "meta",   source: "meta",   defaultMedium: "paid_social", label: "Meta Ads"   },
      { id: "google", source: "google", defaultMedium: "cpc",         label: "Google Ads" },
      { id: "tiktok", source: "tiktok", defaultMedium: "paid_social", label: "TikTok Ads" }
    ];
    const MARCAS = [
      { value: "royal_baby", label: "Royal Baby" },
      { value: "marca_b",    label: "Marca B" },
      { value: "marca_c",    label: "Marca C" }
    ];

    /* ── Estado por bloque ── */
    const seqs = {};
    BLOCKS.forEach(b => { seqs[b.id] = { camp: 0, as: 0, ad: 0 }; });

    /* ── Utilidades ── */
    function sanitizeUtm(text) {
      const M = {á:"a",à:"a",ä:"a",â:"a",ã:"a",é:"e",è:"e",ë:"e",ê:"e",í:"i",ì:"i",ï:"i",î:"i",ó:"o",ò:"o",ö:"o",ô:"o",õ:"o",ú:"u",ù:"u",ü:"u",û:"u",ñ:"n",ç:"c"};
      return text.toLowerCase().split("").map(c => M[c] ?? c).join("").replace(/\s+/g,"_").replace(/[^a-z0-9_]/g,"").replace(/_+/g,"_").replace(/^_|_$/g,"");
    }
    function getVal(id) { return document.getElementById(id)?.value ?? ""; }
    // source y medium se escriben a mano y llegaban tal cual: «Paid Social» acababa dentro de
    // la URL con mayúsculas y un espacio, y GA4 lo cuenta aparte de «paid_social».
    function utmToken(text) { return String(text || "").trim().toLowerCase().replace(/\s+/g, "_"); }
    function opts(items, p) {
      return `<option value="">${p}</option>` + items.map(i => `<option value="${escapeHtml(i.value)}">${escapeHtml(i.label)}</option>`).join("");
    }

    /* ── HTML: fila de anuncio (Nivel 3) ── */
    function adRowHtml(blockId, campId, adId, asId) {
      return `
        <div class="utm-ad-row" id="utm-${blockId}-${campId}-ad-${adId}" data-ad="${adId}" data-as="${asId}" data-camp="${campId}" data-block="${blockId}">
          <span class="utm-ad-label">AD</span>
          <input type="text" class="utm-ad-name-input" id="utm-${blockId}-${campId}-ad-name-${adId}" placeholder="Nombre del Anuncio" />
          <input type="text" class="utm-url-output" id="utm-${blockId}-${campId}-ad-url-${adId}" readonly placeholder="Completa los campos de campaña…" />
          <button class="utm-copy-btn" data-action="copy-url" data-url-id="utm-${blockId}-${campId}-ad-url-${adId}">Copiar</button>
          <button class="utm-delete-btn" data-action="delete-ad" data-ad="${adId}" data-as="${asId}" data-camp="${campId}" data-block="${blockId}" title="Eliminar anuncio">${icons.trash}</button>
        </div>`;
    }

    /* ── HTML: conjunto de anuncios (Nivel 2) ── */
    function adSetHtml(blockId, campId, asId) {
      const firstAdId = `ad${++seqs[blockId].ad}`;
      return `
        <div class="utm-adset-row" id="utm-${blockId}-${campId}-as-${asId}" data-as="${asId}" data-camp="${campId}" data-block="${blockId}">
          <div class="utm-adset-header">
            <span class="utm-adset-label">CONJUNTO</span>
            <input type="text" id="utm-${blockId}-${campId}-as-name-${asId}" placeholder="Nombre del Conjunto" />
            <button class="utm-delete-btn" data-action="delete-adset" data-as="${asId}" data-camp="${campId}" data-block="${blockId}" title="Eliminar conjunto">${icons.trash}</button>
          </div>
          <div id="utm-${blockId}-${campId}-as-preview-${asId}" style="display:none;padding:3px 12px 7px">
            <span class="utm-preview" style="display:inline-flex">
              <span class="utm-preview-label">utm_term:</span>
              <span class="utm-preview-value" id="utm-${blockId}-${campId}-as-pv-${asId}"></span>
            </span>
          </div>
          <div id="utm-${blockId}-${campId}-ads-${asId}" class="utm-ads-container">
            ${adRowHtml(blockId, campId, firstAdId, asId)}
          </div>
          <button class="utm-add-ad-btn" data-action="add-ad" data-as="${asId}" data-camp="${campId}" data-block="${blockId}">+ Añadir Anuncio</button>
        </div>`;
    }

    /* ── HTML: contenedor de campaña (Nivel 1) ── */
    function campaignHtml(blockId, campId) {
      const firstAsId = `as${++seqs[blockId].as}`;
      return `
        <div class="utm-campaign-container" id="utm-${blockId}-${campId}" data-camp="${campId}" data-block="${blockId}" style="border-top:1px solid var(--line)">
          <div style="display:flex;align-items:center;padding:8px 18px;background:var(--surface-subtle);border-bottom:1px solid var(--line-soft)">
            <p style="margin:0;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:var(--subtle)">Nivel 1 · Campaña</p>
            <button class="utm-delete-btn" data-action="delete-campaign" data-camp="${campId}" data-block="${blockId}" style="margin-left:auto" title="Eliminar campaña">${icons.trash}</button>
          </div>
          <div style="padding:14px 18px 16px;border-bottom:1px solid var(--line-soft)">
            <div class="utm-campaign-block">
              <div class="form-field"><span>URL de Destino</span><input id="utm-${blockId}-${campId}-base-url" type="url" placeholder="https://…" /></div>
              <div class="form-field"><span>Marca</span><select id="utm-${blockId}-${campId}-marca">${opts(MARCAS, "Seleccionar…")}</select></div>
              <div class="form-field"><span>Nombre de la Campaña</span><input id="utm-${blockId}-${campId}-campaign-name" type="text" placeholder="ej. verano 2025" /></div>
            </div>
            <div id="utm-${blockId}-${campId}-preview" class="utm-preview" style="display:none;margin-top:10px">
              <span class="utm-preview-label">utm_campaign:</span>
              <span class="utm-preview-value" id="utm-${blockId}-${campId}-pv"></span>
            </div>
          </div>
          <div style="padding:14px 18px 18px">
            <p style="margin:0 0 12px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:var(--subtle)">Niveles 2 y 3 · Conjuntos y Anuncios</p>
            <div id="utm-${blockId}-${campId}-tree" style="display:flex;flex-direction:column;gap:10px">
              ${adSetHtml(blockId, campId, firstAsId)}
            </div>
            <button class="utm-add-adset-btn" style="margin-top:12px" data-action="add-adset" data-camp="${campId}" data-block="${blockId}">
              ${icons.checks} Añadir Conjunto de Anuncios
            </button>
          </div>
        </div>`;
    }

    /* ── HTML: bloque de plataforma ── */
    function blockHtml(block) {
      const firstCampId = `camp${++seqs[block.id].camp}`;
      const pillStyle = `display:inline-flex;align-items:center;border:1px solid var(--green-line);border-radius:5px;background:var(--green-soft);overflow:hidden`;
      const lblStyle  = `padding:3px 6px 3px 9px;font-size:11px;font-weight:600;color:var(--green-700);font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;white-space:nowrap;line-height:1`;
      const inpStyle  = `border:none;border-left:1px solid var(--green-line);background:transparent;color:var(--green-700);padding:0 6px;font-size:11px;font-weight:600;height:26px;outline:none;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;min-width:0`;
      return `
        <div class="panel" id="utm-${block.id}-block" style="overflow:hidden;padding:0">
          <div style="display:flex;align-items:center;gap:10px;padding:11px 16px;border-bottom:1px solid var(--line);background:var(--surface-subtle);flex-wrap:wrap">
            <strong style="font-size:13px;font-weight:700;color:var(--ink)">${block.label}</strong>
            <div style="${pillStyle}">
              <span style="${lblStyle}">utm_source =</span>
              <input id="utm-${block.id}-source" value="${block.source}" style="${inpStyle};width:80px" />
            </div>
            <div style="${pillStyle}">
              <span style="${lblStyle}">utm_medium =</span>
              <input id="utm-${block.id}-medium" value="${block.defaultMedium}" style="${inpStyle};width:100px" />
            </div>
            <div style="display:flex;gap:6px;margin-left:auto">
              <button class="btn" style="font-size:11px;height:28px;padding:0 10px;display:inline-flex;align-items:center;gap:5px" data-action="export-csv" data-block="${block.id}">${icons.download} Exportar CSV</button>
              <button class="btn" style="font-size:11px;height:28px;padding:0 10px" data-action="clear-block" data-block="${block.id}">Limpiar</button>
            </div>
          </div>
          <div id="utm-${block.id}-campaigns">
            ${campaignHtml(block.id, firstCampId)}
          </div>
          <div style="padding:10px 18px 14px;border-top:1px solid var(--line-soft)">
            <button class="utm-add-adset-btn" data-action="add-campaign" data-block="${block.id}">
              ${icons.checks} Añadir Campaña
            </button>
          </div>
        </div>`;
    }

    /* ── Render ── */
    shell(`
      <section class="module">
        ${header("UTM Builder", "Genera URLs con parámetros UTM para Meta, Google y TikTok Ads. Los resultados aparecen inline en cada anuncio.", "<span></span>")}
        ${BLOCKS.map(b => blockHtml(b)).join("")}
      </section>
    `);

    /* ── Actualizar URLs (itera campañas del bloque) ── */
    function updateBlockUrls(blockId) {
      const source = getVal(`utm-${blockId}-source`) || BLOCKS.find(b => b.id === blockId).source;
      const medium = getVal(`utm-${blockId}-medium`) || BLOCKS.find(b => b.id === blockId).defaultMedium;
      document.getElementById(`utm-${blockId}-campaigns`)
        ?.querySelectorAll(".utm-campaign-container")
        .forEach(campEl => updateCampaignUrls(blockId, campEl.dataset.camp, source, medium));
    }

    function updateCampaignUrls(blockId, campId, source, medium) {
      const baseUrl  = getVal(`utm-${blockId}-${campId}-base-url`).trim();
      const marca    = getVal(`utm-${blockId}-${campId}-marca`);
      const cname    = sanitizeUtm(getVal(`utm-${blockId}-${campId}-campaign-name`));
      const campaign = (marca && cname) ? `${marca}_${cname}` : "";
      // Antes se pegaban los parámetros al final con "?" o "&". Con un #ancla en la URL base
      // terminaban dentro del fragmento —y GA4 no los ve—, y si la base ya traía utm_* se
      // duplicaban. Con URL se respeta el ancla y los utm_* viejos se reemplazan.
      let base = null;
      try {
        base = new URL(/^https?:\/\//i.test(baseUrl) ? baseUrl : `https://${baseUrl}`);
      } catch {
        base = null;
      }
      const utmSource = utmToken(source);
      const utmMedium = utmToken(medium);
      const prevEl   = document.getElementById(`utm-${blockId}-${campId}-preview`);
      const pvVal    = document.getElementById(`utm-${blockId}-${campId}-pv`);
      if (prevEl && pvVal) {
        if (campaign) { prevEl.style.display = ""; pvVal.textContent = campaign; }
        else prevEl.style.display = "none";
      }
      const treeEl = document.getElementById(`utm-${blockId}-${campId}-tree`);
      if (!treeEl) return;
      treeEl.querySelectorAll(".utm-adset-row").forEach(asEl => {
        const asId    = asEl.dataset.as;
        const term    = sanitizeUtm(getVal(`utm-${blockId}-${campId}-as-name-${asId}`));
        const asPrev  = document.getElementById(`utm-${blockId}-${campId}-as-preview-${asId}`);
        const asPvVal = document.getElementById(`utm-${blockId}-${campId}-as-pv-${asId}`);
        if (asPrev && asPvVal) {
          if (term) { asPrev.style.display = ""; asPvVal.textContent = term; }
          else asPrev.style.display = "none";
        }
        asEl.querySelectorAll(".utm-ad-row").forEach(adEl => {
          const adId    = adEl.dataset.ad;
          const content = sanitizeUtm(getVal(`utm-${blockId}-${campId}-ad-name-${adId}`));
          const urlEl   = document.getElementById(`utm-${blockId}-${campId}-ad-url-${adId}`);
          if (!urlEl) return;
          if (!base || !campaign) {
            urlEl.value = "";
            urlEl.title = base ? "" : baseUrl ? "La dirección de destino no es válida" : "";
            urlEl.classList.remove("has-url");
            return;
          }
          const destino = new URL(base.href);
          [...destino.searchParams.keys()]
            .filter((clave) => /^utm_/i.test(clave))
            .forEach((clave) => destino.searchParams.delete(clave));
          destino.searchParams.set("utm_source", utmSource);
          destino.searchParams.set("utm_medium", utmMedium);
          destino.searchParams.set("utm_campaign", campaign);
          if (term) destino.searchParams.set("utm_term", term);
          if (content) destino.searchParams.set("utm_content", content);
          const url = destino.href;
          urlEl.value = url; urlEl.title = url; urlEl.classList.add("has-url");
        });
      });
    }

    /* ── Exportar CSV de un bloque ── */
    function exportBlockCsv(blockId) {
      // Normalizados igual que en la URL: si no, el CSV decía «Paid Social» y el enlace
      // llevaba «paid_social».
      const source = utmToken(getVal(`utm-${blockId}-source`) || BLOCKS.find(b => b.id === blockId).source);
      const medium = utmToken(getVal(`utm-${blockId}-medium`) || BLOCKS.find(b => b.id === blockId).defaultMedium);
      const rows = [];
      document.getElementById(`utm-${blockId}-campaigns`)
        ?.querySelectorAll(".utm-campaign-container")
        .forEach(campEl => {
          const campId   = campEl.dataset.camp;
          const campaign = document.getElementById(`utm-${blockId}-${campId}-pv`)?.textContent || "";
          campEl.querySelectorAll(".utm-adset-row").forEach(asEl => {
            const asId = asEl.dataset.as;
            asEl.querySelectorAll(".utm-ad-row").forEach(adEl => {
              const adId  = adEl.dataset.ad;
              const urlEl = document.getElementById(`utm-${blockId}-${campId}-ad-url-${adId}`);
              if (!urlEl?.value) return;
              rows.push({source,medium,campaign,term:sanitizeUtm(getVal(`utm-${blockId}-${campId}-as-name-${asId}`)),content:sanitizeUtm(getVal(`utm-${blockId}-${campId}-ad-name-${adId}`)),url:urlEl.value});
            });
          });
        });
      if (!rows.length) return;
      const BOM="﻿",HEADERS=["#","utm_source","utm_medium","utm_campaign","utm_term","utm_content","URL"].join(",");
      const body=rows.map((r,i)=>[i+1,`"${r.source}"`,`"${r.medium}"`,`"${r.campaign}"`,`"${r.term}"`,`"${r.content}"`,`"${r.url}"`].join(",")).join("\n");
      const blob=new Blob([BOM+HEADERS+"\n"+body],{type:"text/csv;charset=utf-8;"});
      const url=URL.createObjectURL(blob);
      const a=Object.assign(document.createElement("a"),{href:url,download:`utm_${blockId}_${new Date().toISOString().slice(0,10)}.csv`});
      document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url);
    }

    /* ── Event listeners por bloque ── */
    BLOCKS.forEach(block => {
      const blockEl = document.getElementById(`utm-${block.id}-block`);
      if (!blockEl) return;
      blockEl.addEventListener("input",  () => updateBlockUrls(block.id));
      blockEl.addEventListener("change", () => updateBlockUrls(block.id));
      blockEl.addEventListener("click", e => {
        const btn = e.target.closest("[data-action]");
        if (!btn) return;
        const action  = btn.dataset.action;
        const blockId = btn.dataset.block || block.id;
        const campId  = btn.dataset.camp;
        const asId    = btn.dataset.as;
        const adId    = btn.dataset.ad;

        if (action === "add-campaign") {
          const campsEl = document.getElementById(`utm-${blockId}-campaigns`);
          if (!campsEl) return;
          const newCampId = `camp${++seqs[blockId].camp}`;
          const div = document.createElement("div");
          div.innerHTML = campaignHtml(blockId, newCampId);
          campsEl.appendChild(div.firstElementChild);
          document.getElementById(`utm-${blockId}-${newCampId}-base-url`)?.focus();
        }
        if (action === "delete-campaign" && campId) {
          const campsEl = document.getElementById(`utm-${blockId}-campaigns`);
          if (!campsEl || campsEl.querySelectorAll(".utm-campaign-container").length <= 1) return;
          document.getElementById(`utm-${blockId}-${campId}`)?.remove();
        }
        if (action === "add-adset" && campId) {
          const treeEl = document.getElementById(`utm-${blockId}-${campId}-tree`);
          if (!treeEl) return;
          const newAsId = `as${++seqs[blockId].as}`;
          const div = document.createElement("div");
          div.innerHTML = adSetHtml(blockId, campId, newAsId);
          treeEl.appendChild(div.firstElementChild);
          document.getElementById(`utm-${blockId}-${campId}-as-name-${newAsId}`)?.focus();
          updateBlockUrls(blockId);
        }
        if (action === "add-ad" && campId && asId) {
          const adsEl = document.getElementById(`utm-${blockId}-${campId}-ads-${asId}`);
          if (!adsEl) return;
          const newAdId = `ad${++seqs[blockId].ad}`;
          const div = document.createElement("div");
          div.innerHTML = adRowHtml(blockId, campId, newAdId, asId);
          adsEl.appendChild(div.firstElementChild);
          document.getElementById(`utm-${blockId}-${campId}-ad-name-${newAdId}`)?.focus();
          updateBlockUrls(blockId);
        }
        if (action === "delete-adset" && campId && asId) {
          const treeEl = document.getElementById(`utm-${blockId}-${campId}-tree`);
          if (!treeEl || treeEl.querySelectorAll(".utm-adset-row").length <= 1) return;
          document.getElementById(`utm-${blockId}-${campId}-as-${asId}`)?.remove();
        }
        if (action === "delete-ad" && campId && asId && adId) {
          const adsEl = document.getElementById(`utm-${blockId}-${campId}-ads-${asId}`);
          if (!adsEl || adsEl.querySelectorAll(".utm-ad-row").length <= 1) return;
          document.getElementById(`utm-${blockId}-${campId}-ad-${adId}`)?.remove();
        }
        if (action === "copy-url") {
          const urlEl = document.getElementById(btn.dataset.urlId);
          if (!urlEl?.value) return;
          navigator.clipboard.writeText(urlEl.value).catch(() => {});
          const orig = btn.textContent; btn.textContent = "✓";
          setTimeout(() => { btn.textContent = orig; }, 1500);
        }
        if (action === "export-csv") exportBlockCsv(blockId);
        if (action === "clear-block") {
          const b = BLOCKS.find(x => x.id === blockId);
          const srcEl = document.getElementById(`utm-${blockId}-source`);
          const medEl = document.getElementById(`utm-${blockId}-medium`);
          if (srcEl) srcEl.value = b.source;
          if (medEl) medEl.value = b.defaultMedium;
          seqs[blockId].camp = 0; seqs[blockId].as = 0; seqs[blockId].ad = 0;
          const campsEl = document.getElementById(`utm-${blockId}-campaigns`);
          if (!campsEl) return;
          campsEl.innerHTML = "";
          const newCampId = `camp${++seqs[blockId].camp}`;
          const div = document.createElement("div");
          div.innerHTML = campaignHtml(blockId, newCampId);
          campsEl.appendChild(div.firstElementChild);
        }
      });
    });
  }

  const api = {configurar, utmModule};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRUtm = api;
})(typeof window === 'undefined' ? globalThis : window);
