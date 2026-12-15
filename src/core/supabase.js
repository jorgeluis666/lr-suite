(function (root) {
  'use strict';

  // El cliente de Supabase que comparte toda la aplicacion. Se llamaba ensureSharedPendingClient y
  // vivia entre el codigo de Pendientes, pero lo llaman OCHO modulos —ACRM, Agentes IA,
  // Cotizaciones, Agenda, P&G, Clientes, Anuncios y el propio Pendientes—, 83 veces. Mientras
  // tuviera nombre y sitio de Pendientes, Pendientes no podia salir sin llevarse la fontaneria de
  // los otros siete. Ver MODULARIDAD.md.
  //
  // La variable sharedPendingClient se queda en el index.html: la leen veinte sitios del codigo de
  // sincronizacion, y moverla obligaria a tocarlos todos hoy para nada. El modulo la lee y la
  // escribe por accesores, asi que sigue habiendo una sola copia y ninguna de esas lecturas cambio.
  let leerCliente = () => null;
  let guardarCliente = () => {};
  let suiteAuthStorage = null;
  let compactLocalPendingBackups = () => {};

  function configurar(deps) {
    leerCliente = deps.leerCliente;
    guardarCliente = deps.guardarCliente;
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
        const actual = leerCliente();   // era la variable sharedPendingClient, que se queda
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
        guardarCliente(creado);   // la variable del index sigue siendo la unica copia
        return creado;
      }
  const api = {configurar, sharedPendingConfig, canUseSharedPendingDb, ensureSharedPendingClient};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRSupabase = api;
})(typeof window === 'undefined' ? globalThis : window);
