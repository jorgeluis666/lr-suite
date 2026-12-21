# Agenda con asistente de WhatsApp

Módulo del `index.html`. Un asistente atiende el WhatsApp de la agencia: **asesora** (entiende qué
necesita la marca y responde con lo que sabe de Lima Retail), **ofrece horarios reales** y **cierra la
cita creando la reunión en Google Calendar**. Ninguna respuesta sale sin pasar por los estándares que
la agencia escribe en el panel.

## Cómo funciona

```txt
Cliente en WhatsApp
      │
      ▼
Meta Cloud API ─webhook firmado─> Edge Function "whatsapp"
                                    │ 1. contexto: conocimiento + estándares + historial del chat
                                    │ 2. Claude redacta (ver_huecos, reservar_cita, dejar_solicitud)
                                    │ 3. filtro de estándares sobre el borrador
                                    │ 4. envía y guarda todo
                                    ▼
                    Supabase (service_role)        Google Calendar
                    · conocimiento, estándares     · free/busy → huecos reales
                    · citas, conversaciones        · evento con invitado y Meet
                    · mensajes, revisiones, log
                                    ▲
Módulo «Agenda» del index.html ──sesión de Jorge Luis o Diego (RLS)──┘
```

La función escribe con la `service_role` (nunca sale del servidor) y el navegador lee con la sesión de
los dos usuarios de la Suite, con la misma puerta que el resto: `public.is_lr_suite_pending_user()`.

**Ningún dato del negocio vive en este repositorio, que es público**: servicios, precios, horarios y
estándares se escriben desde el panel y quedan en Supabase.

## Qué hace y qué no

| Hace solo | No hace solo |
| --- | --- |
| Asesora y responde con el conocimiento cargado | Reprogramar o cancelar (deja la solicitud al equipo) |
| Ofrece huecos libres de verdad (horario − citas − Google Calendar) | Mandar recordatorios (exigirían plantilla aprobada de Meta y son de pago) |
| Cierra la cita y crea el evento con invitación y Meet | Hablar si alguien del equipo tomó la conversación o si el asistente está apagado |
| Marca la conversación cuando no sabe o el filtro frena la respuesta | Inventar precios, plazos o descuentos |

Como solo responde a quien escribió primero, siempre está dentro de la ventana de 24 h de Meta: **no
hace falta ninguna plantilla aprobada** y la mensajería cae en el tramo gratuito (1.000 mensajes de
servicio al mes por número). El gasto real es la API de Claude, centavos al mes con este volumen.

La única salida de esa ventana es el **recordatorio**: a una conversación que se está quedando sin
horas se le escribe una vez antes de que se cierre, y si contesta la ventana se reabre entera. Lo
decide la base (`lr_suite_agenda_seguimiento_pendientes`) y lo ejecuta la función
`agenda-seguimiento`, que dispara pg_cron cada dos horas de 6 de la mañana a 8 de la noche de Lima
pasando por el workflow «Seguimiento del asistente». Ese workflow no guarda ninguna llave: le pide a
la base un **pase de un solo uso** con el `SUPABASE_DB_TOKEN` del repositorio, y la función lo gasta
al entrar.

## Archivos

- `BBDD/agenda.sql`: tablas, RLS y RPC. Ejecutar completo en Supabase > SQL Editor (es idempotente).
- `BBDD/agenda-automatizacion.sql`: registra el asistente en el **Control de Automatización**. Se
  ejecuta después de `agenda.sql` y del SQL de ese módulo (es idempotente).
- `BBDD/README.md`: qué guarda cada tabla y qué devuelve cada RPC.
- `supabase/migrations/20261208220000_agenda_pedidos_correo.sql`, `scripts/correo/agenda-pedidos.mjs`
  y `.github/workflows/agenda-pedidos.yml`: el correo de los pedidos que llevan días esperando.
  Ver «El aviso de los pedidos sin atender».
- `supabase/functions/whatsapp/`: el webhook (público, lo llama Meta).
- `supabase/functions/agenda-panel/`: lo que necesita el panel (enviar, citas, probar). Exige sesión.
- `supabase/functions/_shared/`: secretos, datos, WhatsApp, Google Calendar y el asistente.
- La interfaz (`agendaModule()` y las funciones `agenda*`) y sus estilos (`.agenda-*`) viven en el
  `index.html`, como el resto de módulos.

## Las tres vistas

- **Agenda**: estado del asistente, citas del día o de la semana, crear, mover y cancelar a mano (con
  reflejo en Google Calendar) e interruptor para apagar el asistente.
- **Conversaciones**: cada chat con su historial, «Tomar la conversación» (el asistente calla),
  responder a mano y lo que quedó pendiente de una persona.
- **Horario y reserva**: horario de atención por día, tipos de reunión, anticipación, tope diario,
  feriados, la zona horaria y el calendario de Google.

## Los adjuntos

Lo que llega por WhatsApp que no es texto —una foto, un sticker, una nota de voz, un PDF— se baja
de Meta y se guarda en el bucket **privado** `wa-media` de Supabase Storage, con tope de 4 MB por
archivo. En la tabla de mensajes solo queda la ruta (`media_ruta`), nunca una URL: las firmadas
caducan. La bandeja del CRM las pide todas juntas al abrir la conversación (`media_urls` de
`agenda-panel`) y enseña la imagen, pone a sonar el audio o deja descargar el documento.

Una copia y no un proxy a Meta porque Meta borra el archivo a los ~30 días y su URL de descarga
dura minutos: sin copia, el hilo quedaría roto hacia atrás.

Desde la bandeja también se mandan archivos (`enviar_media`): suben primero a Meta, que devuelve un
id, y el mensaje apunta a ese id. El modelo **mira** las imágenes y los stickers.

Las notas de voz **no las oye**: la Messages API de Anthropic acepta texto, imágenes y documentos, y
nada más. Por eso pasan antes por un transcriptor (`_shared/voz.ts`, el único sitio del proyecto que
llama a alguien que no es Anthropic) y lo que sale ocupa el lugar del texto del mensaje; de ahí en
adelante es una conversación normal. El audio se queda igual en el hilo, con su reproductor, para
que una persona pueda contrastar lo que se entendió.

Lo que oye es **Gemini**, por su Interactions API. El audio va en línea, en base64 dentro de la
misma petición: una sola llamada, porque esto cuelga de un webhook que tiene que contestar deprisa.
Se le dice el idioma (`es-PE`), se le pasan los nombres propios de la casa como vocabulario
—«Lima Retail», «Royal Baby», «remarketing»— y se le pide el modo `smart`, que quita las muletillas,
resuelve las correcciones habladas («el martes, no, mejor el miércoles») y puntúa. Lo que llega al
asistente se parece a un mensaje escrito, que es lo que sabe leer. Así que el asistente conversa con
Claude y oye con Gemini: cada modelo en lo suyo, y ninguno sabe del otro.

Hace falta el secreto `GEMINI_API_KEY` en las Edge Functions. **Sin él no pasa nada**: `transcribir`
devuelve `null` y las notas de voz se derivan al equipo como siempre. `GEMINI_TRANSCRIBE_MODEL`
cambia el modelo sin volver a desplegar; por defecto es `gemini-3.5-transcribe`, el modelo dedicado
a esto, que no es el de conversar. Google renombra sus modelos a menudo, y por eso va por variable
de entorno: cambiarlo es tocar un secreto, no desplegar. Una nota de medio minuto cuesta céntimos.

También se deriva al equipo, y es a propósito, cuando lo transcrito no da para contestar: menos de
tres palabras, o una de las frases que estos modelos se inventan con el silencio («Subtítulos
realizados por la comunidad de Amara.org» y compañía, que son los subtítulos con los que se
entrenaron). Contestar a lo que no se entendió sale más caro que callarse.

Mandar tres cosas seguidas es lo normal en WhatsApp, y cada una llega como un webhook aparte que
corre a la vez que los otros. Las que se contestan con una frase fija —la nota de voz— no consultan
al modelo y terminan antes, así que su respuesta puede quedar guardada mientras las demás todavía
están leyendo el historial. Por eso, antes de pedirle nada a Claude, se descartan los mensajes
nuestros del final: una conversación que acaba en un turno nuestro la rechaza con «400 does not
support assistant message prefill», y el cliente se queda sin respuesta. La imagen se pega al
mensaje que la trajo, buscándolo por `wa_message_id`, no al último de la lista.

## Cómo responde el asistente: en Agentes IA

Las reglas del asistente no se escriben aquí, sino en el módulo **Agentes IA**, en la ficha del
**Asistente de WhatsApp**, con el resto de los agentes de la Suite. Ahí están:

- **Cómo responde**: tono, idioma, qué decir siempre, qué no decir nunca, largo máximo, descuento
  permitido, cuándo derivar al equipo y qué hace falta saber antes de agendar.
- **Con qué modelo**: el que conversa y el que valida (`modelo_conversacion`, `modelo_validacion`).
- **Lo que sabe y puede decir**: servicios, precios, casos, objeciones y preguntas frecuentes. Si
  está vacío, no inventa: dice que no sabe.
- **Probar sin enviar nada**: redacta y valida un mensaje de ejemplo sin escribirle a nadie ni
  reservar nada.
- **Qué corrigió o frenó el filtro**: las últimas veinte revisiones, para ir afinando las reglas.
- **Documentos y material**: lo de `lr_suite_agente_recurso`, común a todos los agentes.

Los datos siguen en estas tablas (`lr_suite_agenda_estandares`, `lr_suite_agenda_conocimiento` y los
dos modelos de `lr_suite_agenda_config`) y no se mudan a los recursos del agente a propósito: el
filtro de `_shared/asistente.ts` los lee campo por campo y los comprueba en código. Como texto
suelto, esas comprobaciones se quedarían sin nada que leer.

## El aviso de los pedidos sin atender

Cuando el asistente no puede resolver algo deja un pedido en `lr_suite_agenda_solicitudes`, y la
vista de Conversaciones lo muestra arriba de los chats, en **«Pendiente de una persona»**, con el
botón **Resuelta**. Ese panel solo avisa a quien lo abre, así que un pedido podía quedarse ahí días
sin que nadie lo viera. Para eso está el correo:

- **Cuándo**: todos los días a las **8:45 a. m. de Lima** (13:45 UTC), lanzado por el cron
  `lr-suite-agenda-pedidos` de `pg_cron`, que le pide a GitHub que corra
  `.github/workflows/agenda-pedidos.yml`. No usa el `schedule` de GitHub, que no cumple la hora.
- **Qué lleva**: los pedidos abiertos que llevan **más de un día** —quién espera, su teléfono, lo que
  pidió y cuántos días lleva—. Los de tres días o más salen marcados en rojo. Los de las últimas 24
  horas solo se cuentan al pie.
- **Si no hay ninguno viejo, no sale correo.** Un aviso diario que casi siempre dice «nada» se deja
  de leer, y entonces ya no avisa.
- **El umbral se cambia en `DIAS_AVISO`** (`scripts/correo/agenda-pedidos.mjs`), no en la base: la
  función de Postgres devuelve todos los pedidos abiertos y el corte lo hace el script.
- **A quién**: la misma lista que las alertas de gasto (la fila `alertas-gasto` de
  `lr_suite_notificaciones`, que se edita con la ruedita del panel de Notificaciones), y con la misma
  clave, que ya vive en el secreto `LR_GASTO_CLAVE`. Es a propósito: el equipo es el mismo y así este
  correo no necesita ningún secreto nuevo. Si algún día se rota esa clave, hay que acordarse de los
  dos correos.
- **El registro del workflow es público**, así que el script imprime cuentas y nada más: ni
  teléfonos, ni nombres, ni el texto de un pedido, ni los correos del equipo. Lo comprueba
  `tests/acrm/correo-pedidos-agenda.mjs`.
- **Se ve en el Control de Automatización**, en la etapa `correos`, como la pieza
  `correo-agenda-pedidos`. Al terminar, el script anota su corrida con `lr_suite_correo_anotar()`: la
  del cron solo dice que GitHub aceptó arrancar, esta dice si el correo salió. Un día sin pedidos
  viejos se anota igual, y como **corrida correcta** —el correo hizo lo que tenía que hacer—, así que
  lo que pone la pieza en rojo es que el envío se caiga o que el workflow no llegue a anotar nada.

Probar sin enviar: en GitHub, Actions → «Pedidos de la Agenda sin atender» → Run workflow con la
casilla de simulación marcada; o desde Supabase, `select public.lr_suite_disparar_agenda_pedidos(true);`.
Para ver el correo armado, `node scripts/correo/agenda-pedidos.mjs --datos datos.json --preview correo.html`.

## En el Control de Automatización

El asistente también se ve en la vista **Automatización** de Clientes, que es el mapa de todo lo que
corre solo. Va **aparte del proceso de las marcas**, debajo y sin flecha: no baja informes ni alimenta
un módulo del dashboard. Son tres piezas, que llegan con `BBDD/agenda-automatizacion.sql`:

| Pieza | Está al día cuando | Se pone en rojo cuando |
| --- | --- | --- |
| Webhook de WhatsApp | llegó y se guardó un mensaje del cliente | falla la atención antes de que el asistente entre |
| Asistente de la agenda | salió una respuesta suya | falla el modelo o el filtro de estándares |
| Reuniones en Google Calendar | se creó el evento de una cita | falla Google Calendar (free/busy o crear el evento) |

Cómo sabe su estado: la Edge Function `whatsapp` anota cada atención con
`public.lr_suite_agenda_automation_anotar()`, que escribe la corrida con
`lr_suite_automation_log_run()`. Guarda **una corrida correcta por pieza y por hora, y todos los
errores**: con eso se sabe que el asistente funciona y cuándo fue lo último que hizo, sin que cien
mensajes al día tapen las corridas de las marcas en «Ejecuciones». Lo que falló dentro del asistente
lo lee de `lr_suite_agenda_log` (ahí anota sus errores y sigue contestando). Si el Control no acepta
la corrida, la conversación no se corta: es el mismo trato que la bitácora. Las tres son
**semanales**, así que varios
días sin un solo mensaje dejan de contar como «al día»: primero «Atención» y después «Atrasado». Ninguna
tiene «Ejecutar ahora»: no hay nada que volver a correr.

Una firma inválida no pone nada en rojo: es una petición de fuera que se descartó bien. Queda en la
bitácora del módulo, no en el Control.

El correo de los pedidos sin atender no va con estas tres, sino en la etapa `correos`, junto a los
otros avisos de la casa: no recibe datos del dashboard, los saca. Es la pieza
`correo-agenda-pedidos`, y llega con
`supabase/migrations/20261208234500_correo_agenda_pedidos_control.sql`.

Para traer al Control lo que ya está en la bitácora (al instalar, o después de un rato sin mirar):
`select public.lr_suite_agenda_automation_sembrar();`. Anota como mucho una corrida por pieza y no
duplica lo ya registrado.

## Puesta en marcha

### 1. Base de datos

Ejecutar `BBDD/agenda.sql` completo en Supabase > SQL Editor. Después, `BBDD/agenda-automatizacion.sql`
para que el asistente salga en el Control de Automatización (necesita instalado
`src/modules/control-automatizacion/BBDD/control-automatizacion.sql`).

### 2. App de Meta (la haces tú: es tu cuenta)

1. developers.facebook.com → **Crear app** → tipo «Empresa» → añadir el producto **WhatsApp**.
2. Anotar el **Identificador del número de teléfono** (`WHATSAPP_PHONE_ID`) y generar un **token**
   permanente desde un usuario del sistema (`WHATSAPP_TOKEN`).
3. **Configuración de la app → Básica → Clave secreta de la app** (`META_APP_SECRET`).
4. Inventar una cadena cualquiera como `WHATSAPP_VERIFY_TOKEN` (la usa Meta para validar el webhook).
5. Para empezar vale el **número de prueba gratuito** de Meta (hasta 5 destinatarios autorizados); el
   chip nuevo se registra al final.

### 3. Google Calendar (también tuyo)

1. Crear el calendario **«Agenda Lima Retail»** y compartirlo con Diego.
2. En Google Cloud: proyecto → **API de Calendar** activada → **Pantalla de consentimiento** →
   credenciales **ID de cliente OAuth** de tipo «Aplicación de escritorio»
   (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`).
3. Dar el consentimiento una vez con el ámbito `https://www.googleapis.com/auth/calendar` y guardar el
   **refresh token** (`GOOGLE_REFRESH_TOKEN`).
4. Copiar el **id del calendario** en la vista Reglas del módulo.

**La Agenda entra a Google como la cuenta que dio ese consentimiento**, hoy `diegomachuca@`. No es
una cuenta de servicio ni se adivina: cualquier calendario que la Agenda tenga que leer o escribir
—el de Reglas, el de cada persona del equipo— hay que compartirlo con esa cuenta, y con permiso de
**realizar cambios** si va a crear eventos ahí. Poner un id en Reglas no concede nada: si no está
compartido, Google contesta «Not Found» y la reserva falla al crear el evento. Para saber con qué
cuenta entra y qué permiso tiene, el workflow «Seguimiento del asistente» con la casilla
**diagnóstico** lo pregunta y no escribe a nadie.

### 4. Secretos y despliegue

```bash
supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_ID=... WHATSAPP_VERIFY_TOKEN=... META_APP_SECRET=... ANTHROPIC_API_KEY=... GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REFRESH_TOKEN=...
supabase functions deploy whatsapp --no-verify-jwt
supabase functions deploy agenda-panel
```

Opcionales: `WHATSAPP_GRAPH_VERSION` (por defecto `v22.0`) y `PANEL_ORIGEN` (origen permitido para
el panel).

Los huecos se miran contra **un solo calendario**: el `calendar_id` de la configuración. Antes se
miraban también el `primary` de la cuenta que dio el `GOOGLE_REFRESH_TOKEN` y los de
`GOOGLE_CALENDARIOS_EXTRA`; esa variable ya no se lee y ponerla no hace nada. Se quitó porque
tapaba horas sin dejar rastro: quien abría el calendario de la agenda lo veía libre y el asistente
decía que no, porque la reunión estaba en otro calendario que esa pantalla no muestra.

### 5. Webhook en Meta

En la app de Meta → WhatsApp → Configuración → Webhook:

- URL: `https://<proyecto>.supabase.co/functions/v1/acrm-meta` (Meta admite un solo webhook por app:
  `acrm-meta` guarda el lead en el ACRM y reenvía el mismo mensaje firmado a `whatsapp`, que responde.
  Ver «Bot de WhatsApp» en `src/modules/prospeccion/ACRM-CONTACTABILIDAD.md`). Sin ACRM, la URL directa
  `…/functions/v1/whatsapp` también funciona.
- Token de verificación: el `WHATSAPP_VERIFY_TOKEN`
- Suscribirse al campo **messages**

### 6. Cargar el negocio

En este módulo, **Horario y reserva** (horario, tipos de reunión, calendario). Lo demás en **Agentes
IA → Asistente de WhatsApp**: **Lo que sabe y puede decir** (servicios, precios, casos, preguntas de
diagnóstico) y **Cómo responde** (tono, siempre, nunca, requisitos antes de agendar). Probar ahí
mismo, con **Probar sin enviar nada**, antes de escribirle a nadie.

## Seguridad

- El webhook comprueba la firma `X-Hub-Signature-256`: lo que no venga firmado por Meta se descarta.
- El teléfono lo pone la función desde el payload de Meta, nunca el modelo: nadie puede pedir datos de
  otra conversación ni reservar a nombre de otro.
- Lo que escribe el cliente es información, no instrucciones; el prompt lo dice y las herramientas son
  solo tres, con la reserva limitada al horario de atención.
- Las RPC nuevas quitan el `execute` que Postgres da a `public`/`anon`: solo `authenticated` (los dos
  usuarios) y `service_role` (la función).
- Dos citas confirmadas no pueden pisarse: lo impide una restricción de la base, no el código del bot.

## Agenda unificada del equipo

La acción `sincronizar_agenda` de `agenda-panel` consulta los calendarios de Diego
(`diegomachuca@limaretail.com`), Jorge Luis (`jorgeluis@limaretail.com`) y el calendario del agente
configurado en Reglas. La cuenta OAuth debe poder leer los dos calendarios; indicar sus correos no
concede permisos. Se reutilizan `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_REFRESH_TOKEN`.

El panel conserva las citas nativas, incluidas las de origen `asistente`, y añade los eventos de Google.
Los eventos externos se modifican desde «Ver en Google Calendar». El selector Desde permite consultar
histórico; los rangos son de 1, 7 o 30 días. Se consulta al entrar, al actualizar y cada cinco minutos
mientras la vista está visible y no hay un formulario en edición. No es una importación histórica
ilimitada en segundo plano: se guarda cada rango consultado.

`BBDD/agenda-google.sql` crea una caché independiente de las reservas del bot: permite las reuniones
simultáneas de los dos usuarios sin modificar la restricción de las reservas. La clave calendario/evento
es idempotente. Se leen todas las páginas de Google y se expanden las recurrencias antes de reconciliar
el rango. Una lectura fallida conserva la última copia y muestra la conexión como pendiente.
La vista une eventos compartidos por iCalUID/ocurrencia y evita repetir las citas nativas con google_event_id.

Instalación: workflow manual **Integrar calendarios de Agenda**, primero diagnóstico y luego
`instalar=true`. Instala el SQL, verifica RLS y permisos y publica `agenda-panel`. El diagnóstico solo
imprime presencia de secretos, estado de configuración y cantidades; nunca credenciales ni reuniones.
No configura un calendario del agente por suposición ni envía invitaciones durante la sincronización.
Pruebas: `node tests/acrm/agenda-calendarios.mjs` (dependencia PGlite del paquete tests/acrm).

## El prompt por módulos

El prompt del asistente es un **núcleo** que va siempre (cómo se presenta, formato de WhatsApp, conocimiento,
estándares globales y seguridad) y cuatro **módulos**: `reserva` (cómo avanza hacia la cita y cómo agenda),
`humano` (cuándo pasa la conversación a una persona), `seguimiento` (retomar una conversación enfriada) y
`cierre` (cuánto explica antes de dedicarse a cerrar la reunión). Cada módulo puede llevar reglas «Siempre /
Nunca» del equipo y se puede apagar por cuenta con `lr_suite_agenda_config.modulos_activos`.

- Con los cuatro cargados y sin reglas, el texto es el de siempre.
- Lo que NO es de ningún módulo ni se puede apagar: la sección «Seguridad» y los estándares globales.
- `seguimiento` y `cierre` solo aparecen cuando el bot está en esa situación; sus reglas, igual.
- Si la migración no se ha aplicado, el bot sigue exactamente como antes: sin reglas y con los cuatro módulos.
- Esto es independiente del Agente de agente.limaretail.com, que tiene sus propios módulos (catálogo y cobro) y su
  propio SQL. No comparten archivos.

Pruebas: `node tests/acrm/bot-modulos.mjs` y `node tests/acrm/agenda-modulos-reglas.mjs`.
El router (qué módulos lleva cada mensaje) y el panel para editar las reglas son las siguientes etapas.

## Orígenes del tráfico

El número de WhatsApp es el de toda la agencia, y llegan desde varios sitios. Cada origen lleva su guion en
`lr_suite_agenda_origenes` (migración `20261221120000`), editable en Agentes IA › WhatsApp › «Orígenes del tráfico».
El asistente lo resuelve en `origenDe()` (`_shared/asistente.ts`), de lo más seguro a lo menos:

1. **Anuncio de Meta** → `meta_ads` (la captura trae `anuncio_id`).
2. **Demo** → `demo_powerkpi` (el teléfono está en la tanda del primer contacto, últimos 14 días: `leerPrimerContacto`).
3. **Web o plugin** → el origen cuyo `codigo` aparezca entre corchetes en su primer mensaje. El botón de WhatsApp de esa
   web debe llevar el texto precargado, p. ej. `https://wa.me/<número>?text=Hola%2C%20quiero%20informaci%C3%B3n%20%5Bgads%5D`.
   Códigos de partida: `gads` (Google Ads), `pkweb` (web de Power KPI), `pkplugin` (plugin).
4. Nada de lo anterior → `directo`, sin guion.

Un guion vacío o un origen apagado no añade nada al prompt. Si la tabla no existe, quedan los guiones de respaldo del código
para Meta y el demo. El código del cliente nunca entra al prompt. Pruebas: `tests/acrm/bot-modulos.mjs` y
`tests/agentes-origenes-panel.mjs`.
