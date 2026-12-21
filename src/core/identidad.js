(function (root) {
  'use strict';

  // Quien esta usando el tablero: su nombre, su correo y si dos textos son la misma persona.
  // Salio del index.html sin tocar una sola linea de su cuerpo. Lo usaban cuatro modulos distintos
  // —Pendientes, Agentes IA, ACRM y Alertas de gasto—, y por eso esta aqui y no dentro de ninguno
  // de ellos. Ver MODULARIDAD.md.
  //
  // El estado NO se viene aqui: la lista de usuarios la reescriben SIETE sitios durante el arranque
  // y el alta —cuatro en el index.html y tres en acceso/sesion.js—, y la sesion cambia al entrar y
  // al salir. La aplicacion sigue siendo su duena y este modulo la consulta, asi que ninguna de sus
  // ~75 lecturas cambio de forma.
  //
  // LA LISTA LLEGA DENTRO DE «panelSuite», POR REFERENCIA, Y NO POR UN ACCESOR
  // Antes el index inyectaba «leerUsuarios: () => panelSuite.users», una funcion puente para leer
  // algo que vive en otro sitio. Hacia falta cuando la lista era una variable suelta que el index
  // reasignaba, porque entonces compartirla no sirve: la copia de aca se quedaria con el valor de
  // arranque. Pero «panelSuite» es un objeto que declara acceso/sesion.js con «const» y que no
  // reasigna nadie: los tres lados miran el mismo, y los siete sitios que hacen
  // «panelSuite.users = …» cambian el CAMPO, no el objeto, asi que aqui se ven. Ver MODULARIDAD.md.
  //
  // De paso, si sesion.js no esta, antes esto reventaba al llamar —el index inyectaba un accesor
  // sobre un «panelSuite» indefinido— y ahora se queda con la lista vacia de abajo, que es lo que
  // pide el blindaje: que falte un archivo rompa su pestana, no la Suite entera.
  //
  // getSuiteAccessSession no se movio: son tres lineas que solo devuelven esa variable, y viene
  // inyectada con su mismo nombre para que el cuerpo de arriba la llame como siempre. Esa SI es una
  // variable suelta que el index reasigna al entrar y al salir, y por eso sigue siendo un accesor.
  // Un hueco vacio, igual que el «let sincro = {}» de los modulos que reciben por referencia. No
  // lleva «{users: []}» dentro a proposito: eso parece una lista propia, y aqui no hay ninguna. La
  // tolerancia a que nadie configure la da el «|| []» del adaptador de mas abajo.
  let panelSuite = {};
  let getSuiteAccessSession = () => '';
  let SUITE_SUPERADMIN_KEYS = [];

  function configurar(deps) {
    if (deps.panelSuite !== undefined) panelSuite = deps.panelSuite;
    getSuiteAccessSession = deps.getSuiteAccessSession;
    SUITE_SUPERADMIN_KEYS = deps.SUITE_SUPERADMIN_KEYS;
  }

  // El cuerpo movido llama a window.LRControl.persona(), que ya es su propio modulo. Dejar esa
  // linea tal cual, en vez de inyectar la funcion, es lo que permite que las pruebas que sacan
  // estas funciones del archivo y las corren en un contexto simulado sigan valiendo sin cambios:
  // ellas ya ponen un window con LRControl dentro. Fuera del navegador root es globalThis, que es
  // donde control.js se cuelga.
  const window = root;

  // El cuerpo escribe «suiteUsers.find(...)» y «suiteUsers.some(...)», y nada mas: este adaptador da
  // esas dos sobre la lista de verdad, la que tenga la aplicacion en ese momento. Si algun dia el
  // cuerpo necesita otra, hay que anadirla aqui a proposito.
  //
  // El adaptador se queda aunque el accesor se haya ido: existe para que el cuerpo que salio del
  // index siga escribiendo «suiteUsers.find(...)» igual que cuando era un array, no para leer la
  // lista. Lo unico que cambio es de donde la saca. Cambiar las cinco llamadas del cuerpo a
  // «panelSuite.users.find(...)» seria tocar el cuerpo movido, que es justo lo que no se hace.
  //
  // El «|| []» mantiene la tolerancia que ya habia: antes el valor por defecto era «() => []», asi
  // que leer sin configurar devolvia vacio en vez de reventar. Sigue igual.
  const suiteUsers = {
    find: (f) => (panelSuite.users || []).find(f),
    some: (f) => (panelSuite.users || []).some(f),
  };

  const {normalizeText} = root.LRFormato
    || (typeof require === 'function' ? require('./formato.js') : {});

      function currentSuiteUserName() {
        const sessionKey = getSuiteAccessSession();
        const currentUser = suiteUsers.find((user) => user.key === sessionKey);
        // Con la sesión de alguien que no está en la lista, su correo es lo único que se sabe de
        // esa persona: antes salía «Jorge Luis» por llevar «jorge» dentro, que es firmar con otro
        // nombre el trabajo de quien sea.
        return suitePendingOwnerName(currentUser || { key: sessionKey }, sessionKey || "Usuario");
      }

      function currentSuiteUserKey() {
        return String(getSuiteAccessSession() || "").trim().toLowerCase();
      }

      // El correo de la sesión, comparado entero. Antes el respaldo comparaba suitePersonKey(), que
      // reduce cualquier cosa con «jorge» dentro a «jorge» (control.js, para firmar los cierres):
      // con eso, dar de alta a un jorgemendoza@limaretail.com le habría dado el rol de superadmin.
      function currentSuiteUserIsSuperadmin() {
        const sessionKey = currentSuiteUserKey();
        if (!sessionKey) return false;
        return SUITE_SUPERADMIN_KEYS.includes(sessionKey);
      }

      // Con qué nombre sale una persona en el tablero: el que tenga en «Usuarios y Claves», que es
      // donde se edita. Antes esta función lo reescribía a mano —lo que llevara «jorge» salía como
      // «Jorge Luis»—, así que el módulo decía una cosa y el filtro otra, y renombrar a alguien allí
      // no se notaba en ninguna parte. Un usuario del que solo se sabe el correo se busca en la
      // lista para darle su nombre.
      function suitePendingOwnerName(user, fallback = "Usuario") {
        const key = String(user?.key || "").trim().toLowerCase();
        const known = key ? suiteUsers.find((item) => item.key === key) : null;
        const name = String(user?.name || known?.name || "").trim();
        return name || key || String(fallback || "").trim() || "Usuario";
      }

      // La misma persona escrita de las tres maneras que circulan: su correo, el nombre que tiene
      // hoy en «Usuarios y Claves» y el que quedó firmado en lo ya guardado. Las dos primeras se
      // resuelven por la lista de usuarios y se reducen a la clave de su correo, que no cambia al
      // renombrar; la tercera cae en la regla de siempre de control.js, compartida con el correo
      // diario. Las dos dan la misma clave («jorge», «diego»), así que los cronómetros y los
      // contadores que ya están guardados con ella siguen cuadrando.
      function suiteUserByAnyName(value) {
        const wanted = normalizeText(value).trim();
        if (!wanted) return null;
        const igual = (campo) => normalizeText(campo).trim() === wanted;
        return suiteUsers.find((user) => igual(user.key)) || suiteUsers.find((user) => igual(user.name)) || null;
      }

      // La identidad vive en src/modules/lista-pendientes/control.js, compartida con el correo.
      function suitePersonKey(value) {
        const user = suiteUserByAnyName(value);
        return window.LRControl.persona(user ? user.key : value);
      }

      function isSameSuitePerson(left, right) {
        const leftKey = suitePersonKey(left);
        const rightKey = suitePersonKey(right);
        return Boolean(leftKey && rightKey && leftKey === rightKey);
      }

      function hasSuiteAccess() {
        const sessionKey = getSuiteAccessSession();
        return Boolean(sessionKey && suiteUsers.some((user) => user.key === sessionKey));
      }
  const api = {configurar, currentSuiteUserName, currentSuiteUserKey, currentSuiteUserIsSuperadmin,
    suitePendingOwnerName, suiteUserByAnyName, suitePersonKey, isSameSuitePerson, hasSuiteAccess};

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LRIdentidad = api;
})(typeof window === 'undefined' ? globalThis : window);
