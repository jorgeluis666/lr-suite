# Control de Automatización

**Ya no es un módulo aparte: es la vista «Automatización» del módulo de Clientes**, que es donde se mira
cómo le llegan los datos a cada marca. Su SQL, sus tablas y sus RPC no cambian; lo que cambió es dónde se
dibuja (`automationSectionHtml()` en el `index.html`, en lugar de una entrada propia en la barra lateral).

Sigue el proceso de automatización sobre el que corren (y correrán) los datos de
todas las marcas, tal como está dibujado en el proceso de la agencia:

```txt
Meta Ads ─┐
          ├─> Descarga automática ─> Carpetas en Google Drive ─> Carga de datos ─> Dashboard Lima Retail
Google Ads┘                                                      (automática y      (Objetivos / Ventas, Gasto
                                                                  botón manual)      publicitario, Proyecciones,
                                                                                     Palabras clave, Anuncios…)

Aparte, porque no recibe datos del dashboard:

WhatsApp de la agencia ─> Webhook ─> Asistente de la agenda ─> Reuniones en Google Calendar

Aparte, porque no trae datos: los saca.

pg_cron ─> GitHub Actions ─> correo del hosting ─> bandeja del equipo
           (alertas de gasto 8:30 · resumen personal de pendientes 1 y 5)
```

Es observación: no cambia datos ni reimplementa ninguna sincronización. No mira los repositorios de cada
marca; sigue la infraestructura común.

## Archivos

- `BBDD/control-automatizacion.sql`: registro de piezas, corridas y RPC del módulo. Ejecutarlo completo en
  Supabase > SQL Editor (es idempotente y sirve aunque ya se haya instalado la versión 1).
- `BBDD/README.md`: tablas, RPC y cómo sumar una automatización nueva.
- `src/modules/agenda/BBDD/agenda-automatizacion.sql`: la etapa `asistente` y sus tres piezas. Vive en
  la Agenda porque es suyo; se ejecuta después de los dos SQL (este y el de la Agenda).
- `BBDD/correos-automatizacion.sql`: la etapa `correos` y sus tres piezas (las alertas de gasto de las
  8:30, el resumen personal de pendientes de la 1 y las 5, y los pedidos de la Agenda sin atender de
  las 8:45), más `lr_suite_correo_anotar()`, con la que cada script anota si el correo salió de verdad.
  La tercera pieza llegó con `supabase/migrations/20261208234500_correo_agenda_pedidos_control.sql`, que
  es el mismo SQL: los dos archivos tienen que decir lo mismo, porque ejecutar el del módulo reescribe
  `lr_suite_correo_anotar()`. Un correo nuevo se añade en los dos sitios, en el mismo commit.
- La interfaz (`automationModule()` y funciones `automation*`) y sus estilos (`.automation-*`) viven en el
  `index.html`, como el resto de módulos.

## Qué muestra

- **Proceso**: las cinco etapas del gráfico, conectadas con flechas. Cada pieza muestra su estado; cada
  etapa toma el de su pieza más grave. Al elegir una pieza se abre su detalle.
- **Asistente de la Agenda**: debajo del proceso, separado por una línea y sin flecha, porque atiende el
  WhatsApp de la agencia y no viaja por el camino de los datos de las marcas. Cuenta igual en los
  indicadores y en las ejecuciones.
- **Avisos por correo**: también debajo y sin flecha, porque no traen datos: los sacan. Cada correo deja
  **dos** corridas y las dos importan. La de pg_cron sale correcta en cuanto GitHub responde 204, aunque
  después el correo no se envíe; la que anota el script al terminar es la que dice si salió. Si falta la
  segunda, se cayó el workflow; si viene con error, falló el envío (casi siempre el SMTP). Ninguna de las
  dos piezas tiene «Ejecutar ahora»: mandaría correos de verdad a todo el equipo con un clic.
- **Indicadores**: etapas al día, piezas activas y pendientes, errores de los últimos 7 días y el dato más
  antiguo que muestra el dashboard.
- **Detalle de la pieza**: últimas corridas (automáticas y manuales, con duración y error), ficha (job de
  pg_cron, último dato, filas o archivos) y errores recientes. Las cargas tienen el botón «Ejecutar ahora».
- **Ejecuciones**: todas las corridas del proceso, con filtro «Solo errores».
- **Cargas manuales**: quién, cuándo y qué se cargó («Ejecutar ahora» y el botón «Actualizar» de cada módulo).

## Piezas de hoy

| Etapa | Pieza | Estado |
| --- | --- | --- |
| Descarga automática | Descarga de Meta Ads · Descarga de Google Ads | Pendiente |
| Carpetas en Google Drive | Hoja «Perdidas y ganancias» · Carpeta de informes de Google Ads | Activa |
| Carga de datos | Carga de Pérdidas y Ganancias (pg_cron 06:00) · Carga de palabras clave (pg_cron 06:20) · Carga de anuncios (pg_cron 06:40) | Activa, con «Ejecutar ahora» |
| Dashboard | Palabras clave · Pérdidas y Ganancias · Anuncios | Activa |
| Dashboard | Objetivos / Ventas por cliente · Gasto publicitario · Proyecciones | Pendiente |
| Asistente de la Agenda (aparte) | Webhook de WhatsApp · Asistente de la agenda · Reuniones en Google Calendar | Activa, sin «Ejecutar ahora» |

Las piezas viven en `lr_suite_automation_components`. Cuando se construya una automatización nueva (por
ejemplo, la descarga de Meta Ads de una marca), se registra ahí y aparece sola en el proceso: ver
`BBDD/README.md`.

## Reglas

- **Activa**: existe y se mide. **Pendiente**: todavía no existe. **Pausada**: existe pero está detenida.
- Estado de una pieza activa: **Error** si su última corrida falló o su job de pg_cron no existe o está
  desactivado; si no, la antigüedad de su último dato: verde hasta la mitad del umbral, ámbar hasta el
  umbral y rojo después. El umbral se elige en el módulo (24 h a 7 días; 48 h por defecto). Las piezas
  semanales suman 7 días y las mensuales 31 (la carpeta de informes de Google Ads es mensual).
- Las piezas del asistente no corren con pg_cron ni dejan un dato guardado: su estado son las corridas
  que anota la Edge Function del webhook en cada atención, con `lr_suite_agenda_automation_anotar()`
  (una correcta por pieza y por hora, y todos los errores: así no tapan a las marcas en «Ejecuciones»).
  Son semanales, así que varios días sin un solo mensaje dejan de contar como «al día»: primero
  «Atención» y después «Atrasado». Un fallo del modelo, del filtro o de Google Calendar queda rojo en la
  pieza que corresponde, leído de la bitácora del asistente.
- Las antigüedades se miden con el reloj de Supabase (`serverNow` del RPC) y las fechas se muestran en hora
  de Lima, así no dependen del reloj ni de la zona horaria del equipo.
- **Ejecutar ahora**: la corrida entra en cola (`run_lr_suite_automation`), pg_cron la ejecuta en el minuto
  siguiente y el módulo relee el estado cada 15 s hasta que termina.
- Sin el SQL instalado, el proceso se dibuja igual (con las piezas de hoy) y avisa que falta instalarlo.
- Egress: una lectura de ~6 KB al abrir el módulo, como máximo cada 2 minutos, y cada 15 s solo mientras
  hay una corrida en cola.
