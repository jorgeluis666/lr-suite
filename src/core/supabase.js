(function (root) {
  'use strict';

  // El cliente de Supabase que comparte toda la aplicacion. Se llamaba ensureSharedPendingClient y
  // vivia entre el codigo de Pendientes, pero lo llaman OCHO modulos —ACRM, Agentes IA,
  // Cotizaciones, Agenda, P&G, Clientes, Anuncios y el propio Pendientes—, 83 veces. Mientras
  // tuviera nombre y sitio de Pendientes, Pendientes no podia salir sin llevarse la fontaneria de
  // los otros siete. Ver MODULARIDAD.md.
  //
  // EL CLIENTE LLEGA DENTRO DE «sincro», POR REFERENCIA, Y NO POR ACCESORES
  // Cuando este modulo salio, el cliente era una variable suelta del index llamada
  // sharedPendingClient, y para leerla y escribirla desde aqui hacian falta dos funciones puente:
  // «leerCliente: () => sharedPendingClient» y «guardarCliente: (c) => { sharedPendingClient = c; }».
  // Un rodeo necesario, porque una variable suelta que el index reasigna no se puede compartir: la
  // copia de aca se quedaria con el valor de arranque.
  //
  // En la tanda siguiente esa variable paso a ser «sincro.cliente», un campo de un objeto que el
  // index declara con «const» y nadie reasigna nunca. Un campo de objeto SI se puede compartir: los
  // dos lados miran el mismo objeto, y escribir «sincro.cliente = creado» aqui se ve alla. Desde
  // entonces los accesores no hacian falta, pero se quedaron.
  //
  // Asi lo hacen ya lista.js y sincronizacion.js, que reciben el mismo «sincro» y leen
  // «sincro.cliente» directamente en quince sitios. Dos inyecciones menos y una forma menos que
  // entender para quien copie este archivo.
  //
  // LO UNICO QUE LO ROMPERIA: que alguien reasigne «sincro», aqui o en el index. Entonces cada lado
  // se queda mirando un objeto distinto y nada avisa. Mutar sus campos, siempre; reasignarlo, nunca.
  let sincro = {};
  let suiteAuthStorage = null;
  let compactLocalPendingBackups = () => {};

  function configurar(deps) {
    if (deps.sincro !== undefined) sincro = deps.sincro;
    suiteAuthStorage = deps.suiteAuthStorage;
    compactLocalPendingBackups = deps.compactLocalPendingBackups;
  }

      function sharedPendingConfig() {
        const config = window.LR_SUITE_SUPABASE || {};
        return {
          anonKey: config.anonKey || config.anon_key || "",
          url: config.url || ""
        };
      }

      function canUseSharedPendingDb() {
        const config = sharedPendingConfig();
        return Boolean(window.supabase?.createClient && config.url && config.anonKey);
      }

      function ensureSharedPendingClient() {
        const actual = sincro.cliente;   // el objeto es el mismo que el del index: una sola copia
        if (actual || !canUseSharedPendingDb()) return actual;
        const config = sharedPendingConfig();
        // Antes de crear el cliente (y de guardar cualquier sesion) se achican los respaldos locales.
        compactLocalPendingBackups();
        const creado = window.supabase.createClient(config.url, config.anonKey, {
          auth: {
            storage: suiteAuthStorage
          },
          realtime: {
            params: {
              eventsPerSecond: 8
            }
          }
        });
        sincro.cliente = creado;   // se muta el campo, nunca se reasigna «sincro»
        return creado;
      }
  const api = {configurar, sharedPendingConfig, canUseSharedPendingDb, ensureSharedPendingClient};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRSupabase = api;
})(typeof window === 'undefined' ? globalThis : window);
