(function (root) {
  'use strict';

  // Anuncios, sacado del index.html sin tocar una linea de su cuerpo. Ver MODULARIDAD.md.
  //
  // Lo que necesita de quien lo aloja, y que por eso recibe en configurar(): el estado de la
  // aplicacion y su render, las dos piezas de interfaz (shell y header), el cliente de Supabase
  // compartido y la sesion, y el nombre de la tabla de datos privados. Esa lista es, literalmente,
  // todo lo que hay que darle para que funcione en otro proyecto.
  let state = null;
  let render = null;
  let shell = null;
  let header = null;
  let ensureSharedPendingClient = null;
  let getSuiteAccessSession = null;
  let PRIVATE_DATA_TABLE = null;

  function configurar(deps) {
    state = deps.state;
    render = deps.render;
    shell = deps.shell;
    header = deps.header;
    ensureSharedPendingClient = deps.ensureSharedPendingClient;
    getSuiteAccessSession = deps.getSuiteAccessSession;
    PRIVATE_DATA_TABLE = deps.PRIVATE_DATA_TABLE;
  }

  // Del nucleo, que viaja con el modulo: no se redeclaran aqui porque para eso se saco.
  // El «|| {}» es la red: sin el, un archivo del nucleo que no llegue revienta este modulo al
  // cargar, con un «Cannot destructure property of null» que se lleva la pantalla entera por
  // delante. Con el, lo que falta queda en undefined y solo falla quien lo use. Lo mismo que hace
  // el almacen en los diez modulos de la tanda 66.
  const pedir = (n) => root['LR' + n] || (typeof require === 'function'
    ? require('../../core/' + n.toLowerCase() + '.js') : null) || {};
  const {escapeHtml, fmtDateTime, number} = pedir('Formato');
  const {icons} = pedir('Iconos');

      // Anuncios: una fila (clave "ads") con los anuncios de cada marca y mes ya sumados, y la pieza de
      // Drive de cada uno. Hoy son ~12 KB para una marca y un mes. Una lectura por sesion.
      let adsPayload = null;
      let adsLoaded = false;
      let adsError = "";
      let adsSyncing = false;

      async function loadPrivateAds() {
        const client = ensureSharedPendingClient();
        if (!client || !getSuiteAccessSession()) return;
        const { data, error } = await client
          .from(PRIVATE_DATA_TABLE)
          .select("payload")
          .eq("key", "ads")
          .maybeSingle();
        adsLoaded = true;
        if (error) {
          console.warn("No se pudieron cargar los anuncios:", error.message);
          adsError = "No se pudieron leer los anuncios desde Supabase. Recarga la página.";
        } else {
          adsResetViewState();
          adsPayload = data?.payload || null;
          adsError = adsPayload?.syncError || "";
          if (adsPayload?.syncState === "queued") watchAdsSync();
        }
        if (state.active === "ads") render();
      }
      function adsSyncErrorMessage(error) {
        const code = String(error?.code || "");
        const message = String(error?.message || "");
        if (code === "PGRST202" || /could not find the function/i.test(message)) {
          return "Falta instalar la sincronización en Supabase: ejecuta src/modules/anuncios/BBDD/sincronizacion-anuncios.sql en el SQL Editor.";
        }
        if (code === "57014") return "Google tardó demasiado en responder. Vuelve a intentarlo en unos segundos.";
        if (code === "42501") return "Tu usuario no tiene permiso para actualizar los anuncios.";
        if (/falta configurar alguna marca/i.test(message)) {
          return "Todavía no hay ninguna marca configurada: ejecuta lr_suite_ads_set_brand() en el SQL Editor.";
        }
        return `No se pudo actualizar: ${message || "error desconocido"}`;
      }

      let adsPollTimer = null;
      let adsPollStarted = 0;
      function watchAdsSync() {
        if (adsPollTimer) return;
        if (!adsPollStarted) adsPollStarted = Date.now();
        adsSyncing = true;
        adsPollTimer = window.setTimeout(async () => {
          adsPollTimer = null;
          if (!getSuiteAccessSession()) { adsSyncing = false; adsPollStarted = 0; return; }
          if (Date.now() - adsPollStarted > 10 * 60 * 1000) {
            adsSyncing = false; adsPollStarted = 0;
            adsError = "La carga sigue pendiente en el servidor. Recarga más tarde para consultar el resultado.";
            if (state.active === "ads") render();
            return;
          }
          await loadPrivateAds();
          if (adsPayload?.syncState !== "queued") {
            adsSyncing = false; adsPollStarted = 0;
            if (state.active === "ads") render();
          } else {
            watchAdsSync();
          }
        }, 30000);
      }

      async function syncAdsFromDrive() {
        if (adsSyncing) return;
        const client = ensureSharedPendingClient();
        if (!client || !getSuiteAccessSession()) {
          adsError = "Inicia sesión para actualizar los anuncios.";
          if (state.active === "ads") render();
          return;
        }
        adsSyncing = true;
        adsError = "";
        if (state.active === "ads") render();
        try {
          const { data, error } = await client.rpc("sync_lr_suite_ads");
          if (error) {
            adsError = adsSyncErrorMessage(error);
          } else if (data) {
            adsPayload = data;
            adsLoaded = true;
          }
        } catch (error) {
          adsError = adsSyncErrorMessage(error);
        }
        adsSyncing = false;
        if (adsPayload?.syncState === "queued") watchAdsSync();
        if (state.active === "ads") render();
      }
      // ── Anuncios ─────────────────────────────────────────────
      // Los anuncios salen del export mensual de Meta Ads que vive en la carpeta "01 Meta Ads" de la
      // marca, ya sumados por anuncio, y cada uno trae su pieza de "06 Artes": un video, una imagen o un
      // carrusel. Una subcarpeta cuyo nombre termina en "(Carrusel)" es un anuncio carrusel y aqui se ve
      // lamina por lamina. Un anuncio sin pieza igual muestra sus numeros, con el hueco a la vista.
      // Las miniaturas se piden a Drive; el video usa lectura autenticada y su ACL de Drive solo al pulsarlo.
      const adsThumb = (id, ancho) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${ancho}`;

      let adsBrand = "";
      let adsMonth = "";
      let adsFilter = "todos";
      let adsSlide = {};
      let adsPlaying = {};
      let adsVideoEpoch = 0;

      async function adsPlayPrivate(index) {
        const ad = adsCurrentMonth()?.anuncios?.[index];
        const id = ad?.creativo?.archivoId;
        const client = ensureSharedPendingClient();
        if (!id || !client || !getSuiteAccessSession() || adsPlaying[index]?.loading) return;
        const epoch = adsVideoEpoch;
        adsPlaying[index] = { loading: true };
        adsModule();
        try {
          const parts = [];
          let offset = 0, total = null, version = null;
          do {
            const { data, error } = await client.rpc('lr_suite_ads_video_chunk', { p_id: id, p_offset: offset, p_version: version });
            if (epoch !== adsVideoEpoch || !getSuiteAccessSession()) return;
            if (error || !data?.ok || data.id !== id || data.mime !== 'video/mp4' ||
                !Number.isInteger(data.total) || data.total < 1 || data.total > 256 * 1024 * 1024 ||
                !Number.isInteger(data.bytes) || data.bytes < 1 || data.bytes !== Math.min(8 * 1024 * 1024, data.total - offset) ||
                data.offset !== offset || !/^[0-9]{1,30}$/.test(data.version || '') ||
                (total !== null && (data.total !== total || data.version !== version)) ||
                typeof data.data !== 'string' || data.data.length !== 4 * Math.ceil(data.bytes / 3)) {
              throw new Error('No se pudo leer una parte del video.');
            }
            const binary = atob(data.data);
            if (binary.length !== data.bytes) throw new Error('El video no llegó completo.');
            parts.push(Uint8Array.from(binary, ch => ch.charCodeAt(0)));
            total = data.total; version = data.version; offset += data.bytes;
            const progress = document.querySelector(`[data-ad-progress="${index}"]`);
            if (progress) progress.textContent = `Cargando video… ${Math.round(offset / total * 100)}%`;
          } while (offset < total);
          adsPlaying[index] = { url: URL.createObjectURL(new Blob(parts, { type: 'video/mp4' })) };

        } catch (error) {
          if (epoch !== adsVideoEpoch) return;
          adsPlaying[index] = { error: 'No se pudo cargar el video. Comprueba tu acceso e inténtalo otra vez.' };
        }
        if (state.active === 'ads') adsModule();
      }

      // Private images stay in memory and are discarded on account/month changes.
      let adsImages = new Map();
      let adsImageObserver = null;
      let adsImageQueue = Promise.resolve();
      function adsLoadImage(img) {
        const id = img.dataset.adImage, epoch = adsVideoEpoch;
        const client = ensureSharedPendingClient();
        if (!id || !client || !getSuiteAccessSession()) return;
        if (!adsImages.has(id)) {
          const pending = adsImageQueue.then(async () => {
            if (epoch !== adsVideoEpoch || !getSuiteAccessSession()) return null;
            const { data, error } = await client.rpc('lr_suite_ads_image', { p_id: id });
            if (epoch !== adsVideoEpoch || !getSuiteAccessSession()) return null;
            if (error || !data?.ok || data.id !== id || !['image/jpeg','image/png','image/webp'].includes(data.mime) ||
                !Number.isInteger(data.bytes) || data.bytes < 1 || data.bytes > 8 * 1024 * 1024 ||
                typeof data.data !== 'string' || data.data.length !== 4 * Math.ceil(data.bytes / 3)) throw new Error('Imagen no disponible');
            const binary = atob(data.data);
            if (binary.length !== data.bytes) throw new Error('Imagen incompleta');
            return URL.createObjectURL(new Blob([Uint8Array.from(binary, ch => ch.charCodeAt(0))], {type:data.mime}));
          });
          adsImages.set(id, pending);
          adsImageQueue = pending.catch(() => null);
        }
        adsImages.get(id).then(url => {
          if (url && epoch === adsVideoEpoch && img.isConnected) img.src = url;
        }).catch(() => { if (epoch === adsVideoEpoch && img.isConnected) img.alt = 'No se pudo cargar la lámina con tu acceso actual'; });
      }

      // Los indices son los del mes que se esta viendo: al cambiar de marca o de mes dejan de valer.
      function adsResetViewState() {
        adsVideoEpoch++;
        adsImageObserver?.disconnect();
        adsImages.forEach(p => p.then(url => { if (url) URL.revokeObjectURL(url); }).catch(() => {}));
        adsImages = new Map();
        Object.values(adsPlaying).forEach(video => { if (video?.url) URL.revokeObjectURL(video.url); });
        adsSlide = {};
        adsPlaying = {};
      }

      function adsBrandList() {
        return Array.isArray(adsPayload?.marcas) ? adsPayload.marcas : [];
      }

      function adsCurrentBrand() {
        const brands = adsBrandList();
        return brands.find((brand) => brand.marca === adsBrand) || brands[0] || null;
      }

      // Una hoja cuyo nombre no dice el mes llega sin `mes`: entonces manda su etiqueta.
      function adsMonthKey(month) {
        return String(month?.mes || month?.etiqueta || "");
      }

      function adsCurrentMonth() {
        const months = adsCurrentBrand()?.meses;
        if (!Array.isArray(months) || !months.length) return null;
        return months.find((month) => adsMonthKey(month) === adsMonth) || months[0];
      }

      function adsCreativeHtml(ad, index) {
        const creative = ad.creativo;
        if (!creative) {
          return `<div class="ad-creative empty">Sin pieza en Drive<br />con este nombre</div>`;
        }
        if (creative.tipo === "carrusel") {
          const slides = Array.isArray(creative.laminas) ? creative.laminas : [];
          if (!slides.length) return `<div class="ad-creative empty">El carrusel no tiene láminas</div>`;
          const position = ((adsSlide[index] || 0) % slides.length + slides.length) % slides.length;
          return `
            <div class="ad-creative">
              <img data-ad-image="${escapeHtml(slides[position])}" alt="Lámina ${position + 1} de ${slides.length}" loading="lazy" referrerpolicy="no-referrer" />
              <span class="ad-tag">Carrusel ${position + 1}/${slides.length}</span>
              ${slides.length > 1 ? `
                <button class="ad-slide-nav prev" type="button" data-ad-slide="${index}" data-ad-step="-1" aria-label="Lámina anterior">‹</button>
                <button class="ad-slide-nav next" type="button" data-ad-slide="${index}" data-ad-step="1" aria-label="Lámina siguiente">›</button>
                <div class="ad-dots">${slides.map((_, slideIndex) => `<i class="${slideIndex === position ? "on" : ""}"></i>`).join("")}</div>
              ` : ""}
            </div>
          `;
        }
        if (creative.tipo === "video") {
          const video = adsPlaying[index];
          if (video?.loading) return `<div class="ad-creative empty" role="status" data-ad-progress="${index}">Cargando video…</div>`;
          if (video?.url) return `<div class="ad-creative"><video src="${escapeHtml(video.url)}" controls autoplay playsinline style="width:100%;height:100%;object-fit:contain" aria-label="${escapeHtml(creative.nombre || ad.nombre)}"></video></div>`;
          if (video?.error) return `<div class="ad-creative empty"><span role="alert">${escapeHtml(video.error)}</span><button type="button" data-ad-play="${index}">Reintentar video</button></div>`;
          return `
            <div class="ad-creative">
              <img src="${escapeHtml(adsThumb(creative.archivoId, 480))}" alt="${escapeHtml(creative.nombre || ad.nombre)}" loading="lazy" referrerpolicy="no-referrer" />
              <span class="ad-tag">Video</span>
              <button class="ad-play" type="button" data-ad-play="${index}" aria-label="Reproducir el video"></button>
            </div>
          `;
        }
        return `
          <div class="ad-creative">
            <img data-ad-image="${escapeHtml(creative.archivoId)}" alt="${escapeHtml(creative.nombre || ad.nombre)}" loading="lazy" referrerpolicy="no-referrer" />
            <span class="ad-tag">Imagen</span>
          </div>
        `;
      }

      function adsMoney(value, currency = "PEN") {
        const code = currency === "USD" ? "USD" : "PEN";
        return new Intl.NumberFormat("es-PE", { style: "currency", currency: code, currencyDisplay: code === "USD" ? "code" : "symbol", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0);
      }

      function adsCardHtml(ad, index) {
        const roas = ad.gasto > 0 && ad.ingresos > 0 ? ad.ingresos / ad.gasto : null;
        const resultLabel = ad.tipoResultado || "Resultados";
        return `
          <article class="ad-card">
            ${adsCreativeHtml(ad, index)}
            <div class="ad-body">
              <p class="ad-name" title="${escapeHtml(ad.nombre)}">${escapeHtml(ad.nombre)}</p>
              <p class="ad-campaign">${escapeHtml(ad.campana || "Sin campaña")}${ad.conjunto ? ` · ${escapeHtml(ad.conjunto)}` : ""}</p>
              <div class="ad-metrics">
                <div><span>Gasto</span><strong>${adsMoney(ad.gasto, ad.moneda)}</strong></div>
                <div><span>Impresiones</span><strong>${number.format(ad.impresiones)}</strong></div>
                <div><span>Clics</span><strong>${number.format(ad.clics)}</strong></div>
                <div><span>${escapeHtml(resultLabel)}</span><strong>${number.format(ad.resultados)}</strong></div>
                ${roas ? `<div><span>ROAS</span><strong>${roas.toFixed(2)}x</strong></div>` : ""}
                ${ad.conversaciones ? `<div><span>Conversaciones</span><strong>${number.format(ad.conversaciones)}</strong></div>` : ""}
              </div>
              ${ad.creativo?.ordenIncierto ? `<p class="ad-note">Las láminas no traen número: el orden puede no ser el real.</p>` : ""}
              <div class="ad-foot">
                ${ad.preview ? `<a class="client-link" href="${escapeHtml(ad.preview)}" target="_blank" rel="noopener noreferrer">Vista previa</a>` : ""}
                ${ad.creativo ? `<a class="client-link" href="${escapeHtml(ad.creativo.tipo === "carrusel" ? `https://drive.google.com/drive/folders/${ad.creativo.carpetaId}` : `https://drive.google.com/file/d/${ad.creativo.archivoId}/view`)}" target="_blank" rel="noopener noreferrer">Pieza</a>` : ""}
              </div>
            </div>
          </article>
        `;
      }

      function adsModule() {
        const brands = adsBrandList();
        const brand = adsCurrentBrand();
        const month = adsCurrentMonth();
        const all = Array.isArray(month?.anuncios) ? month.anuncios : [];
        const withCreative = all.filter((ad) => ad.creativo).length;
        const shown = all.filter((ad) =>
          adsFilter === "con" ? ad.creativo : adsFilter === "sin" ? !ad.creativo : true
        );
        const spend = all.reduce((total, ad) => total + (Number(ad.gasto) || 0), 0);
        const impressions = all.reduce((total, ad) => total + (Number(ad.impresiones) || 0), 0);

        const syncedAt = adsPayload?.updatedAt || "";
        const notices = [
          adsError ? `<div class="financial-notice error" role="alert">${escapeHtml(adsError)}</div>` : "",
          adsSyncing ? `<div class="financial-notice" role="status">Actualización en curso. Puede tardar varios minutos; los datos se renovarán al terminar.</div>` : "",
          // El cron corre a diario: si lo ultimo guardado tiene mas de un dia, algo no esta corriendo.
          syncedAt && Date.now() - new Date(syncedAt).getTime() > 30 * 3600000
            ? `<div class="financial-notice">La última sincronización tiene más de un día. Pulsa «Actualizar» o revisa el cron <code>lr-suite-ads-daily</code> en Supabase.</div>`
            : "",
          // Un mes que no se pudo leer no deja el modulo vacio: se avisa y se muestra el resto.
          Array.isArray(adsPayload?.errors) && adsPayload.errors.length
            ? `<div class="financial-notice">${adsPayload.errors.map((item) => escapeHtml(String(item))).join(" · ")}</div>`
            : ""
        ].join("");

        let body;
        if (adsError && !all.length) {
          body = `<div class="panel"><p class="clients-empty">${escapeHtml(adsError)}</p></div>`;
        } else if (!adsLoaded) {
          body = `<div class="panel"><p class="clients-empty">Cargando los anuncios…</p></div>`;
        } else if (!all.length) {
          body = `<div class="panel"><p class="clients-empty">Todavía no hay anuncios sincronizados. Instala src/modules/anuncios/BBDD/sincronizacion-anuncios.sql en Supabase, configura la marca con lr_suite_ads_set_brand() y pulsa «Actualizar».</p></div>`;
        } else {
          // El indice es el del mes entero, no el de lo filtrado: asi la lamina abierta o el video que se
          // esta viendo siguen siendo los del mismo anuncio al cambiar de filtro.
          body = `<div class="panel"><div class="ads-grid">${shown.map((ad) => adsCardHtml(ad, all.indexOf(ad))).join("")}</div></div>`;
        }

        shell(`
          <section class="module">
            ${header("Anuncios", "Rendimiento de cada anuncio por marca y mes, con su pieza de Drive.", "")}
            <div class="panel ads-bar">
              <select data-ads-brand aria-label="Marca">
                ${brands.map((item) => `<option value="${escapeHtml(item.marca)}" ${item === brand ? "selected" : ""}>${escapeHtml(item.marca)}</option>`).join("")}
              </select>
              <select data-ads-month aria-label="Mes">
                ${(brand?.meses || []).map((item) => `<option value="${escapeHtml(adsMonthKey(item))}" ${item === month ? "selected" : ""}>${escapeHtml(item.etiqueta || item.mes || "Sin mes")}</option>`).join("")}
              </select>
              <button class="ads-filter ${adsFilter === "todos" ? "active" : ""}" type="button" data-ads-filter="todos">Todos ${all.length}</button>
              <button class="ads-filter ${adsFilter === "con" ? "active" : ""}" type="button" data-ads-filter="con">Con pieza ${withCreative}</button>
              <button class="ads-filter ${adsFilter === "sin" ? "active" : ""}" type="button" data-ads-filter="sin">Sin pieza ${all.length - withCreative}</button>
              <div class="ads-totals">
                <div class="ads-total"><span>Gasto</span><strong>${all.length ? [...new Set(all.map(ad => ad.moneda || "PEN"))].map(currency => adsMoney(all.filter(ad => (ad.moneda || "PEN") === currency).reduce((sum, ad) => sum + (Number(ad.gasto) || 0), 0), currency)).join(" · ") : adsMoney(0, "PEN")}</strong></div>
                <div class="ads-total"><span>Impresiones</span><strong>${number.format(impressions)}</strong></div>
                <div class="ads-total">
                  <span>${syncedAt ? "Actualizado" : "Sincronización"}</span>
                  <strong>${syncedAt ? escapeHtml(fmtDateTime(syncedAt)) : "Sin sincronizar"}</strong>
                </div>
              </div>
              <button class="btn primary" type="button" data-ads-sync ${adsSyncing ? "disabled" : ""}>
                <span class="financial-sync-icon ${adsSyncing ? "spinning" : ""}">${icons.refresh}</span>
                ${adsSyncing ? "Actualizando…" : "Actualizar"}
              </button>
            </div>
            ${notices}
            ${body}
          </section>
        `);

        document.querySelectorAll("[data-ads-brand]").forEach((select) => {
          select.addEventListener("change", () => {
            adsBrand = select.value;
            adsMonth = "";
            adsResetViewState();
            adsModule();
          });
        });
        document.querySelectorAll("[data-ads-month]").forEach((select) => {
          select.addEventListener("change", () => {
            adsMonth = select.value;
            adsResetViewState();
            adsModule();
          });
        });
        document.querySelectorAll("[data-ads-filter]").forEach((button) => {
          button.addEventListener("click", () => {
            adsFilter = button.dataset.adsFilter;
            adsModule();
          });
        });
        document.querySelectorAll("[data-ad-slide]").forEach((button) => {
          button.addEventListener("click", () => {
            const index = Number(button.dataset.adSlide);
            adsSlide[index] = (adsSlide[index] || 0) + Number(button.dataset.adStep);
            adsModule();
          });
        });
        document.querySelectorAll("[data-ads-sync]").forEach((button) => {
          button.addEventListener("click", syncAdsFromDrive);
        });
        document.querySelectorAll("[data-ad-play]").forEach((button) => {
          button.addEventListener("click", () => {
            adsPlayPrivate(Number(button.dataset.adPlay));
          });
        });
        adsImageObserver?.disconnect();
        adsImageObserver = new IntersectionObserver(entries => {
          entries.forEach(entry => {
            if (entry.isIntersecting) { adsImageObserver.unobserve(entry.target); adsLoadImage(entry.target); }
          });
        }, { rootMargin: '150px' });
        document.querySelectorAll('[data-ad-image]').forEach(img => adsImageObserver.observe(img));
        // Drive arma las miniaturas a pedido y, con varias a la vez, responde con error a algunas. Se
        // reintentan tres veces, cada vez un poco mas tarde, con un parametro nuevo para que el navegador
        // vuelva a pedirla y no reuse la respuesta fallida.
        document.querySelectorAll(".ad-creative img:not([data-ad-image])").forEach((img) => {
          img.addEventListener("error", () => {
            const tries = Number(img.dataset.adsRetry || 0);
            if (tries >= 3) return;
            img.dataset.adsRetry = String(tries + 1);
            const base = img.src.replace(/&r=\d+$/, "");
            window.setTimeout(() => {
              img.src = `${base}&r=${tries + 1}`;
            }, 1200 * (tries + 1));
          });
        });
      }
  const api = {
    configurar,
    // Clientes muestra cuando se sincronizo cada marca y para eso necesita la fila entera. Es el
    // unico punto por el que otro modulo mira dentro de Anuncios; antes leia la variable directamente.
    payload: () => adsPayload,
    loadPrivateAds, adsSyncErrorMessage, watchAdsSync, syncAdsFromDrive, adsPlayPrivate,
    adsLoadImage, adsResetViewState, adsBrandList, adsCurrentBrand, adsMonthKey, adsCurrentMonth,
    adsCreativeHtml, adsMoney, adsCardHtml, adsModule,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRAnuncios = api;
})(typeof window === 'undefined' ? globalThis : window);
