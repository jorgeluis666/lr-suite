(function (root) {
  'use strict';

  // El almacén local de la Suite: leer y escribir JSON en localStorage sin que un fallo tumbe la
  // página, y aguantar el día que el navegador se queda sin sitio. Cinco piezas y 42 líneas de la
  // tanda 65.
  //
  // ── Por qué está en el núcleo y no en Pendientes ──────────────────────────────────────────
  //
  // Vivía en el index, entre el código de Pendientes, pero readStoredJson lo llaman ocho módulos y
  // writeStoredJson otros ocho, de áreas que no se tocan entre sí: la pantalla de acceso, los
  // clientes, las cotizaciones del ACRM. No es el almacén de Pendientes, es el de la Suite, y
  // mientras viviera ahí ninguno de esos módulos se podía copiar a otro proyecto sin llevarse de
  // paso media lista de pendientes.
  //
  // ── El núcleo no sabe qué hay guardado ────────────────────────────────────────────────────
  //
  // Liberar sitio cuando el navegador dice basta es cosa de quien sabe qué se puede tirar, y eso
  // no es el almacén: hoy es la lista de pendientes —compacta sus copias de seguridad y retira la
  // copia de sincronización—, mañana puede ser otra cosa. Por eso entra como una estrategia,
  // «liberarEspacio», y no como las dos funciones de Pendientes que el index tenía escritas aquí
  // dentro. Lo mismo con clavesQueNoLiberan: el almacén no sabe cuál de sus claves ES la copia de
  // seguridad, solo que al escribir algunas no hay que ponerse a liberar —si no, liberar sitio
  // para guardar la copia acabaría borrando la copia que se está guardando—.

  let liberarEspacio = () => {};
  let clavesQueNoLiberan = [];

  // liberarEspacio tiene que ser inerte por defecto: si alguien monta este módulo sin configurarlo,
  // lo peor que puede pasar es que no se libere sitio, nunca que se borre algo que no tocaba.
  // tests/core-almacen.cjs lo vigila.

  function configurar(deps = {}) {
    if (deps.liberarEspacio !== undefined) liberarEspacio = deps.liberarEspacio;
    if (deps.clavesQueNoLiberan !== undefined) {
      clavesQueNoLiberan = Array.isArray(deps.clavesQueNoLiberan)
        ? deps.clavesQueNoLiberan
        : [deps.clavesQueNoLiberan];
    }
  }

  function readStoredJson(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch {
      return fallback;
    }
  }

  function isStorageQuotaError(error) {
    return (
      error?.name === "QuotaExceededError" ||
      error?.code === 22 ||
      error?.code === 1014 ||
      /quota/i.test(String(error?.message || ""))
    );
  }

  function freeLocalStorageSpace() {
    liberarEspacio();
  }

  function writeStoredValue(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (error) {
      if (isStorageQuotaError(error) && !clavesQueNoLiberan.includes(key)) {
        freeLocalStorageSpace();
        try {
          localStorage.setItem(key, value);
          return true;
        } catch (retryError) {
          console.warn(`No se pudo guardar ${key} en este navegador.`, retryError);
          return false;
        }
      }
      console.warn(`No se pudo guardar ${key} en este navegador.`, error);
      return false;
    }
  }

  function writeStoredJson(key, value) {
    return writeStoredValue(key, JSON.stringify(value));
  }

  const api = {configurar, readStoredJson, isStorageQuotaError, freeLocalStorageSpace,
    writeStoredValue, writeStoredJson};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRAlmacen = api;
})(typeof window === 'undefined' ? globalThis : window);
