// El trabajador que recibe los avisos cuando LR Suite no está abierta.
//
// Un service worker vive en el navegador, no en la página: Chrome lo despierta cuando llega un
// push aunque no haya ninguna pestaña de la Suite. Por eso este archivo está en la raíz del sitio
// y no dentro del index.html, que es donde vive todo lo demás: un service worker solo manda sobre
// las páginas que cuelgan de su carpeta, y desde la raíz manda sobre todas.
//
// A propósito NO guarda nada en caché. La Suite es un index.html de casi dos megas que cambia
// cada día, y un service worker que lo cachee es la forma más rápida de que alguien siga viendo
// la versión de ayer sin saberlo.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener("push", (evento) => {
  let datos = {};
  try {
    datos = evento.data ? evento.data.json() : {};
  } catch {
    datos = { titulo: "LR Suite", cuerpo: evento.data ? evento.data.text() : "" };
  }
  const titulo = datos.titulo || "LR Suite";
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: datos.cuerpo || "",
    // El dibujo del agente sobre un cuadrado blanco. El original es alto y con fondo transparente:
    // Windows lo mete a la fuerza en un cuadrado y encima lo pone sobre el oscuro del aviso, así
    // que se veía sucio y desenfocado. Esta copia ya viene cuadrada y con su fondo.
    icon: "./assets/avisos/lead.png",
    badge: "./assets/favicon-32.png",
    // Un tag por conversación: tres mensajes seguidos del mismo contacto reemplazan el aviso en
    // vez de apilar tres ventanas. renotify hace que el reemplazo vuelva a sonar.
    tag: datos.tag || "lr-suite",
    renotify: true,
    data: { url: datos.url || "./", wa: datos.wa || "" }
  }));
});

// Clic en el aviso: si ya hay una ventana de la Suite abierta se trae al frente en vez de abrir
// otra. Abrir una segunda copia de la Suite es perder la sesión de vista y duplicar el trabajo.
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url || "./", self.registration.scope).href;
  const wa = evento.notification.data?.wa || "";
  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const ventana of ventanas) {
      if (ventana.url.startsWith(self.registration.scope)) {
        await ventana.focus();
        // La página decide qué abrir: ella sabe si la bandeja ya está delante.
        ventana.postMessage({ lr: "aviso", url: destino, wa });
        return;
      }
    }
    await self.clients.openWindow(destino);
  })());
});
