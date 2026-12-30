# ACRM: de la captura a la venta

El objetivo comercial es convertir prospectos en ventas mediante la contactabilidad.
El ritmo de captura debe compararse con una meta por periodo y canal: Meta Ads / WhatsApp y cargas de LinkedIn. La IA debe priorizar la próxima acción del usuario o ejecutar seguimientos autorizados, no limitarse a resumir fichas.

## Entregado en esta integración

- Base existente de contactos unificados de Supabase, con las sesiones reales del equipo.
- Responsable y primer contacto compartidos por URL de LinkedIn.
- Reserva atómica antes del envío manual, sin caducidad automática; cierre por quien reservó.
- Registro de autor y fecha del contacto; eventos de auditoría separados.
- Actualizaciones por Supabase Realtime y respaldo de lectura cada 15 segundos mientras el módulo está abierto y visible.
- RPC con control de versión, identidad de sesión y comprobación de colaboradores activos. Sin escritura directa de clientes sobre el registro de coordinación.

La reserva coordina el primer contacto desde ACRM. No intercepta mensajes que alguien envíe directamente en LinkedIn. «Cancelar · no envié» solo debe usarse cuando el mensaje no se envió. Un error de red no libera la reserva: actualizar antes de volver a contactar.

## Pacing y cola comercial

Implementado en noviembre de 2026: dos metas mensuales editables (LinkedIn y Meta Ads / WhatsApp), capturados, ritmo esperado, faltantes y ritmo diario necesario. Las fechas se agrupan en America/Lima. Meta 0 significa sin objetivo, no una meta cumplida. El mes cerrado no muestra un ritmo diario inventado.

LinkedIn cuenta una sola URL incorporada por primera vez al CRM, aunque ambos usuarios la importen o vuelvan a cargar el CSV. No equivale a fecha de conexión ni supone que la persona sea un lead calificado. La base previa se incorpora usando la primera carga registrada, sin fabricar capturas históricas.

La cola se filtra por responsable. «Priorizar con IA» prepara hasta cinco acciones abiertas por persona con perfiles disponibles, respetando reservas y asignaciones; Claude analiza hasta 30 próximas acciones por responsable. Puntúa y justifica el orden. El servidor obtiene la cola, valida todas las respuestas y descarta resultados de tareas que hayan cambiado. La fecha y el responsable no cambian por decisión del modelo. La prioridad caduca a las 24 horas; los cambios de fecha, texto o respuesta del lead invalidan la prioridad anterior.

El usuario puede agregar seguimientos, editar sus fechas y acciones y completar los propios. El primer contacto de LinkedIn se completa desde la reserva existente; la tarea se cierra automáticamente al registrar el envío. Realtime actualiza metas, capturas y acciones para el equipo.

### Funciones y conexiones

- `acrm-priorizar`: valida sesión y membresía; reutiliza `ANTHROPIC_API_KEY`. Modelo configurable con `ACRM_MODELO`, con respaldo en `PENDIENTES_MODELO`. Una solicitud por minuto por usuario. No hay claves de Claude en el navegador. Si falla, el orden anterior se conserva y la interfaz identifica el error; preparar por fecha no se presenta como IA.
- `acrm-meta`: recepción firmada con `META_APP_SECRET`, validación con `WHATSAPP_VERIFY_TOKEN` y filtrado estricto por `WHATSAPP_PHONE_ID`. Se debe suscribir el campo `messages` del número correcto en Meta. No cambiar un webhook existente de Agenda sin coordinar antes su convivencia.
- Endpoint: `https://brfsipssqfsuoplxxcth.supabase.co/functions/v1/acrm-meta`.
- No se necesita `WHATSAPP_TOKEN` para recibir mensajes. `acrm-meta` no envía mensajes: con el lead ya guardado, reenvía el mismo cuerpo firmado al bot (ver «Bot de WhatsApp»). No activa por sí mismo una conexión en Meta; si falta esa suscripción, la pantalla mostrará sin eventos recibidos.
- Solo cuenta WhatsApp entrante; el dato de anuncio viene de `referral.source_type=ad`. Sin referral no se atribuye a pauta. Formularios Instant Forms requieren un conector adicional y no se cuentan aquí.
- Los mensajes se persisten antes del 200. No se llama a Claude en el webhook. Si la escritura falla o supera 1,8 s, se devuelve 503 para que Meta reintente. ID de mensaje único y transacción por evento impiden contar doble. La primera captura permanece estable incluso con eventos fuera de orden.
- Cada nueva consulta crea/reabre una acción de respuesta, asignada al responsable previo o al miembro con menor cola. Si el bot responde, esa acción se cierra sola.
- GitHub Actions `acrm.yml` despliega ambas funciones. Necesita los secretos de repositorio `SUPABASE_ACCESS_TOKEN` y `SUPABASE_PROJECT_REF`. La autenticación de usuario/HMAC se comprueba dentro de cada función.

## Control de Leads y Cotizaciones: el ACRM en una sola página

Desde el 10/11/2026 el ACRM no tiene pestañas: las de Acciones y Cotizaciones se retiraron. Lo que era de cada lead está en su ficha (sus acciones con la reserva de LinkedIn, su cotización editable con desglose, el formulario para cotizar y su agente) y lo que es de todo el equipo quedó en la misma página: el marcador del mes con las metas y el reparto de primeros contactos, la inversión del mes (tarjeta de arriba), Importar / Exportar XLS, la carga del Connections.csv de LinkedIn («Subir archivo») y quién va ganando al final. La cola por persona ya no se ve (cada lead tiene sus acciones), pero se monta oculta porque el agente general la lee; «Priorizar con IA» queda como herramienta de ese agente.

La página: Una tabla maestra con todos los leads —LinkedIn, Meta Ads / WhatsApp, Ads Library, los dos de Nexus y los directos— leída desde `lr_acrm_embudo` con su captura incrustada, ordenada por el último movimiento (arriba lo que está vivo) y paginada de 50 en 50 en el servidor. Arriba, cuatro cifras: leads por canal, sin tocar / contactados (conteos sin filas) y cotizaciones enviadas y monto promedio del mes.

- Cada fila: origen (y bajo él, en los de LinkedIn, quién lo importó con su `Connections.csv`, leído de `lr_pros_contactos_propios`; si los dos tienen el perfil, salen los dos), cliente, servicio (si tiene cotización; si no, su próxima acción), rubro, empresa, web, etapa editable hacia delante, cotización y contactabilidad (los ocho contactos si hay cotización; si no, los pasos del embudo y la próxima acción).
- **Rubro, empresa y web** (migración `20261111100000_acrm_rubro_empresa_web.sql`: tres columnas en `lr_acrm_capturas` y la RPC `lr_acrm_datos`) son los datos con los que se califica a un lead antes de escribirle. Se editan en la misma celda, con el cuadro del mail de contacto; la web se guarda completa (`https://…`, que la función pone si falta) y se lee por su dominio, con un enlace al lado. Van en la captura y no en la cotización porque los tiene todo lead, tenga cotización o no. Sin la migración, la tabla se lee sin esas tres columnas y editarlas avisa qué falta.
- Pasar a «Cotizado» sin cotización abre la cotización nueva unida al lead. Con cotización, «Ganado» y «Perdido» la aprueban o la pierden, para que el seguimiento se detenga.
- **«No interesado», la etapa de quien contestó que no** (migración `20261229230000_acrm_no_interesado.sql`). Muchos contactos de LinkedIn contestan que no buscan esto, y sin etapa propia se quedaban en «Respondió», mezclados con los que siguen en juego, o se marcaban «Perdido», que es otra cosa: una venta que se cayó y que el marcador cuenta como cierre. La clave es `no_interesado` y **comparte orden con `respondio`**, y de ahí salen sus reglas: decir que no es responder, así que sella `respondio_en` y cuenta en «respondieron» del marcador; no es un cierre, así que `cerrado_en` se queda en NULL y no suma en «perdidos»; si cambia de opinión vuelve a «Respondió» sin que el embudo lo tome por retroceso; si se le crea una cotización pasa solo a «Cotizado»; desde «Cotizado» no se llega aquí, que para eso está «Perdido»; y desde «Perdido» sí, porque desde ahí el embudo abre todas las puertas. La tabla trae su filtro «No interesados» y sus puntos del embudo se pintan como los de un cierre. La ponen a mano la tabla y la ficha, y también los dos agentes: `mover_etapa` en `acrm-agente` y `proponer_cambio` en `acrm-ficha`, cuyas listas de etapas tienen que coincidir con la que valida `pantalla.js` —lo que una acepte y la otra rechace es una propuesta que el agente hace y que al aprobarla no pasa nada—. Pruebas: `tests/acrm/no-interesado.mjs` y `tests/acrm/agente-no-interesado.mjs`.
- **Lo cerrado no recibe nada automático** (migración `20261229233000_acrm_cerrados_sin_toque.sql`, función `private.lr_acrm_etapa_sin_toque`). Cambiar de etapa nunca tocó las acciones, así que quien se cerraba seguía con su acción pendiente en la cola, el agente la seguía priorizando y «preparar» hasta podía estrenarle un primer contacto nuevo; no era cosa de la etapa nueva, «Ganado» y «Perdido» estaban igual desde el principio. Los tres cierres —no interesado, ganado y perdido— se tratan ahora igual: al entrar en uno se retira su acción pendiente (el mismo `DELETE` que ya hacían las cotizaciones aprobadas o perdidas), «preparar» no les estrena primer contacto —sin esto el borrado no serviría de nada, porque la siguiente priorización lo repone— y el reenganche por etiqueta los salta, tanto al armarse como al enviarse, por si se cerraron entre aprobar y mandar (ahí el destino queda «frenado» con su motivo, como los otros seis frenos). La tercera puerta de atrás era `lr_acrm_cotizaciones_al_dia`, que reponía el toque de cualquier cotización viva sin mirar el embudo y encima lo reasignaba, porque el responsable se lee de la acción anterior y esa se acababa de borrar: ahora también mira la etapa. La migración retira además las acciones que ya colgaban de un lead cerrado. Lo que no cambia: el marcador, la tanda que se arma a mano con una lista de teléfonos y el primer contacto del demo de Power KPI, que nace de que la persona acaba de dejar sus datos y ahí la etapa no debe frenar nada. Nada impide volver a agendarle a quien cambie de opinión. Prueba: `tests/acrm/cerrados-sin-toque.mjs`.
- El perfil del lead (panel derecho): datos, contactabilidad, hilo de mensajes, y tres acciones que pasan por `lr_acrm_operar`: registrar un contacto (mensaje enviado: mueve el embudo y cuenta para la racha), programar una tarea en la cola y cotizar.
- **Abrir la ficha deja las tres columnas al día** (`acrmLeadTomar`), sin bajar a la tabla a tocar sus selectores: «Contactado por» queda a nombre de la sesión que la abrió si estaba sin asignar (RPC `lr_acrm_contactado_por`, la del selector), «Estado» pasa de «Sin tocar» a «Contactado» si nadie lo había tocado (`lr_acrm_operar('etapa')`, la del otro selector) y «Contactabilidad» enciende su primer punto con él, porque sin cotización son los pasos del embudo. Las dos escrituras van por separado: solo se rellena lo vacío —a nadie se le quita su lead, aunque su estado sí avance— y lo que la base rechace se deshace en pantalla con su aviso. Un lead ya tocado no se mueve: el embudo no retrocede ni se salta pasos. Abrir una ficha solo para mirarla también mueve el estado y baja la cifra de «Sin tocar» de arriba: es lo que se pidió, que trabajar un lead desde su panel no obligue a repetirlo en la tabla.
- **Volver a «Sin tocar»** (migración `20261114060000_acrm_sin_tocar.sql`, RPC `lr_acrm_sin_tocar`): entre abrir la ficha y mandar el mensaje puede no haber mensaje —LinkedIn corta por límite, el perfil no deja escribir, se abrió el que no era—, así que la ficha trae un botón que deshace esa marca y devuelve el lead a la cola de los que nadie tocó, sin fecha de contacto. El embudo sigue sin retroceder: la base solo abre esa puerta desde «contactado», si el hilo no tiene **ningún mensaje enviado** y si la reserva de LinkedIn no tiene cerrado su primer contacto. Lo que se deshace es la marca de la pantalla, nunca un contacto de verdad. El botón se dibuja con lo que la ficha ya leyó (`sePuedeDevolver` en `acrm-leads.js`, con el hilo y la reserva), así que no pide nada más a la base, y mientras la ficha siga abierta el lead devuelto no se vuelve a marcar solo. Sin la migración, el botón avisa qué falta. Prueba: `tests/acrm/sin-tocar.mjs`.
- **El teléfono del lead** (migración `20261114110000_acrm_telefono.sql`: columna `telefono` en `lr_acrm_capturas`, dentro de la RPC `lr_acrm_datos` que ya guardaba rubro, empresa y web). Hasta ahora el número salía de la clave de la captura —`wa:<número del negocio>:<cliente>`, que solo tienen los de WhatsApp— o del campo teléfono de su cotización, así que un lead de LinkedIn al que alguien le sacaba el número no tenía dónde dejarlo y su ficha decía «Este lead no tiene teléfono» para siempre. Se escribe en la ficha, en el mismo cuadro que el rubro y el mail, y la base lo guarda normalizado igual que el de la clave: solo dígitos, con el 51 delante si son nueve que empiezan en 9, de modo que «+51 987 654 321» y «987654321» no son dos números distintos. Lo que no deja un número usable se rechaza y no borra el que había; vacío sí lo borra, que es como se corrige. Una pantalla vieja en caché manda los tres campos de antes y ninguna clave `telefono`: entonces el número se queda como está. Con el número puesto no hace falta nada más —`claveWhatsapp()` arma `wa:0:<número>`—, así que la ficha de un lead de LinkedIn enseña su conversación y el estado del bot con el código que ya existía. El teléfono de la cotización, cuando lo hay, sigue mandando sobre este. Prueba: `tests/acrm/telefono.mjs`.
- **Plantillas de mensaje** (`acrm-plantillas.js`): lo que ya funcionó se guarda una vez y aparece en la ficha de todos los demás leads. La misma fila de cuatro controles —elegir una plantilla, copiar lo escrito, guardarlo como plantilla y borrar la elegida— acompaña a las tres cajas donde se le escribe a un lead: el primer contacto de LinkedIn, «Registrar contacto» y el formulario de hitos (ahí la plantilla trae también su canal y, si falta, el rótulo). Cada hito con mensaje tiene además su botón para guardarlo tal cual. Son del equipo y viven en la fila compartida `lr_suite_private_data`, clave `acrm-plantillas` (sin migración, como la inversión del mes): cada escritura relee la fila y fusiona, el mismo texto por el mismo canal no se duplica y el tope son 60. Guardar o borrar solo redibuja el selector: la ficha entera se llevaría por delante el mensaje a medio escribir. Prueba: `tests/acrm/plantillas.mjs`.
- **La ficha desde la bandeja de WhatsApp** (botón «Agente Lima Retail»). La bandeja tapa la tabla, así que hasta diciembre de 2026 no había forma de llegar a la ficha de quien escribía. Ahora la cabecera de cada conversación trae una franja con lo que hace falta para decidir sin salir del chat —origen, etapa, «Contactado por», próxima acción y el nivel de contactabilidad, con el mismo dibujo que la ficha (`acrmLeadNivelHtml`)— y el botón **Ver ficha**, que abre el mismo panel lateral de la tabla encima del chat (`acrmLeadAbrirDesdeFuera`). El lead se busca por el número al abrir la conversación (`porWhatsapp` en `acrm-leads.js`): primero la clave `wa:<negocio>:<número>` y, si no hay, el teléfono escrito en la ficha. Si el número no tiene lead, la franja lo dice. Abrir la ficha desde aquí hace lo mismo que abrirla desde la tabla (ver «Abrir la ficha deja las tres columnas al día»). Prueba: `tests/acrm/leads.mjs`.
- **La ficha, en orden:** el nombre con el nivel de contactabilidad debajo, los datos, la caja de **hitos hacia la reunión**, el chat del agente, la cotización y el hilo.
- **Los hitos** son acciones de la cola con canal (LinkedIn, WhatsApp, correo, llamada o reunión), fecha y el mensaje ya redactado (migración `20261110070000_acrm_hitos.sql`: columnas `mensaje` y `canal` en `lr_acrm_acciones` y la RPC `lr_acrm_hito` para crear y editar). Cada hito se copia, se envía por WhatsApp con el texto puesto o abre LinkedIn; «Cumplido» deja su mensaje en el hilo como enviado (mueve el embudo y cuenta para la racha) y lo cierra. El primer contacto de LinkedIn se sigue cerrando con la reserva. Sin la migración, la ficha lee los hitos sin mensaje ni canal y crear uno avisa qué falta.
- **El agente de la ficha**, dentro del perfil y aparte del agente general (el del icono de la izquierda, que mira la cola entera). Su misión es conseguir la reunión: construye sobre la caja de hitos la secuencia de contactos (proponer_hito, con el mensaje ya redactado y la fecha) que termina en una propuesta de reunión, y completa los hitos a los que les falta mensaje o fecha (completar_hito). También deja la ficha al día: etapa, contacto registrado y, si hay cotización, contacto, teléfono, correo, servicio, monto, fecha de envío y estado. Cada propuesta llega con su motivo y botones Aplicar / Descartar (o «Aplicar las N»); al aprobarla se aplica por las mismas operaciones que los botones. **Aplicar estados solo:** el interruptor de la ficha («Aplicar solo los cambios de estado que proponga», apagado de fábrica y recordado en este navegador) deja que el agente aplique sin preguntar los dos datos que únicamente ordenan el embudo —etapa del lead y estado de la cotización—, por la misma función que el botón, con la misma validación y dejando el aviso en el chat; los hitos, los mensajes y los datos de la cotización siguen esperando Aplicar / Descartar. Antes de ofrecer el botón se valida en el navegador: catálogo cerrado, el embudo no retrocede, y los datos de cotización solo si la hay. El modelo vive en la función `acrm-ficha` (solo propone); el protocolo en `acrm-ficha.js`. Prueba: `tests/acrm/ficha.mjs`.
- La cola de acciones no se ve en esta sección pero se monta oculta: el agente general la lee.
- **Acompañar en LinkedIn** (botón de la barra de la tabla): el panel con el que Claude in Chrome lleva la cuenta de una tanda de mensajes. LinkedIn no permite que un bot escriba, así que los mensajes los manda la persona; el panel copia las instrucciones para Claude (con la cola del día dentro) y abre LinkedIn, muestra los primeros contactos pendientes de quien tiene la sesión abierta —solo los perfiles sin ningún mensaje enviado registrado, porque un perfil está en el ACRM por el `Connections.csv` de alguien y no por estar sin contactar; los descartados se cuentan debajo— y tiene el único formulario que Claude toca: URL del perfil y mensaje enviado. Lo que se registra queda a nombre de la sesión abierta (Diego o Jorge Luis), que es el punto: saber quién escribió a quién para no cruzarse. Cada envío pasa por `registrarEnvioLinkedin` (`acrm-leads.js`): normaliza la URL, cierra la reserva del primer contacto si estaba abierta (atribución y hito) y deja el texto en el hilo como mensaje enviado, que es lo que mueve el embudo y la contactabilidad; con el perfil ya contactado entra como seguimiento. No registra nada si el perfil no está en el ACRM o lo tiene otra persona, y el registro de la sesión dice por cada línea si fue primer contacto, seguimiento o error. Una página web no puede abrir la extensión: Claude in Chrome se abre desde su icono en Chrome y ahí se pegan las instrucciones. Detalle en `CLAUDE-EN-CHROME-LINKEDIN.md`; prueba en `tests/acrm/linkedin-sesion.mjs`.
- **PowerKpi, el séptimo canal** (`20261211120000_acrm_powerkpi.sql`): los leads de la app de Power KPI —otro despliegue de Nexus—, es decir, quien deja sus datos en el demo y quien crea un tablero. Entran por la misma `lr_acrm_captura_externa()` con el origen `powerkpi` y la misma clave de ingesta; la migración solo abre el canal y enseña a la función a escribirlo. Como en los otros dos, un correo que ya estaba en el ACRM conserva su canal.
- **Los leads que trae Nexus** (migración `20261127090000_acrm_nexus.sql`): los canales quinto y sexto, **Demo de la agencia** y **Auditoría Google Ads**. Nexus tiene dos puertas abiertas al público que piden nombre y correo —el alta de `/demo` y el auditor de `/audit/google`, que pregunta antes de conectar Google— y hasta ahora esos leads se quedaban en su propia pantalla mientras el comercial vivía acá. Entran por `lr_acrm_captura_externa(p_clave, p_datos)`, que ejecuta el rol `anon` con la clave de ingesta guardada en `lr_suite_notificaciones_claves` (`id = 'acrm-ingesta'`), el mismo patrón con el que Nexus escribe el gasto del mes: lo que decide es la clave, no el rol. El lead entra en «Sin tocar» con su correo y lo que Nexus sepa de él (la cuenta auditada va en «empresa»). La clave de la captura es `nx:<correo>`, salvo que ese correo ya esté en el ACRM —la hoja los trae desde `20261126120000`—, y entonces **es ese lead**: conserva su canal, que es su origen de verdad, y la visita nueva se añade en otra línea de su consulta. Lo que no se puede evitar es el duplicado de quien está por LinkedIn sin correo conocido: esos dos los une una persona. Nada de lo que alguien corrigió a mano se pisa. Prueba: `tests/acrm/nexus.mjs`, contra las migraciones reales en PGlite.
- **Prospectos de la hoja** (botón «+ Prospectos de la hoja», migración `20261119093000_acrm_ads_library.sql`): el cuarto origen del ACRM, **Ads Library**. La prospección semanal se trabaja en la hoja «Prospección comercial – Lima Retail» —empresas que pautan en Perú, comprobadas en el Centro de Transparencia de Google y en la Biblioteca de Anuncios de Meta, y la persona responsable de cada una—, y hasta ahora esas filas no tenían cómo entrar: o se cargaban a mano de una en una, o se les inventaba una cotización (canal `directo`, que entra ya en «cotizado» y por tanto miente el embudo). El panel recibe las filas pegadas de la pestaña **Contactos** con su fila de títulos y da de alta cada una con `lr_acrm_prospecto`: lead de canal `ads_library` en «Sin tocar», con su empresa, dominio, rubro y, como consulta, el cargo publicado y la pregunta comercial. Las columnas se leen por su título y sin tildes (`prospectosDeTexto`), no por su posición: la hoja tiene once y solo seis dicen algo del prospecto; «Búsqueda LinkedIn» no es el perfil. La clave sigue la convención de los demás canales: `li:<perfil>` cuando se conoce el perfil público —así la ficha enseña su enlace, la reserva del primer contacto funciona igual y un `Connections.csv` posterior no lo duplica; y desde `20261124150000_acrm_hoja_origen.sql` el perfil que ya estaba por una carga de LinkedIn **pasa a origen Ads Library**, porque lo que explica por qué está en la lista es la hoja y no la agenda de alguien (quién lo tiene en su `Connections.csv` se sigue leyendo de `lr_pros_contactos_propios`, no del canal); un lead de `meta_whatsapp` o `directo` conserva el suyo, que es un hecho de su conversación— y `ads:<dominio>` cuando todavía no hay persona, que es el estado normal de media hoja; en ese caso el prospecto se ve con el nombre de la empresa y, la semana en que la hoja identifica a la persona, ese mismo lead pasa a ser ella si nadie lo tocó. Volver a pegar la hoja no duplica ni pisa lo que alguien corrigió en la tabla: solo rellena huecos. Dos límites conocidos: si la hoja copia el texto del enlace («Abrir perfil») en vez de la URL —o el identificador interno de LinkedIn, `…/in/ACoAAA…`, que sale al copiar desde Sales Navigator y que `20261124180000_acrm_perfil_publico.sql` rechaza porque distingue mayúsculas y acá el enlace nacería roto—, el prospecto entra sin LinkedIn y el perfil se pega después en su ficha; y el reparto de primeros contactos (`preparar`) sigue siendo solo de LinkedIn, así que estos leads se trabajan desde los hitos de su ficha. El marcador del mes cuenta el canal nuevo. Prueba: `tests/acrm/prospectos.mjs`.
- **La hoja entra sola** (migración `20261123090000_acrm_hoja_texto.sql` y, para la descarga, `BBDD/prospeccion-hoja-sincronizar.sql`). La hoja pasó de 13 filas a más de doscientas y crece cada lunes, así que pegarlas a mano dejó de tener sentido: ahora la base descarga la pestaña Contactos como TSV (extensión `http`, la hoja compartida por enlace), compara su **md5** con el de la última vez —modificada quiere decir que sus filas son otras, no que alguien la abrió— y, si cambió, da de alta cada fila con `private.lr_acrm_prospecto_hoja`, que lee las columnas por su título y reusa el alta de un prospecto. `pg_cron` lo corre cada día a las 12:30 de Lima —después de la tarea «Actualizar prospectos de Lima Retail» de los lunes a las 9:00, para que lo que esa revisión añade entre el mismo día—; el botón «Sincronizar ahora» del panel llama a la misma función y «Volver a traer todo» la relee entera. El navegador nunca llama a Google: lee `lr_pros_hoja_estado` (~400 B) al abrir el panel. El enlace del perfil viaja en la columna **«URL del perfil»** de la hoja, que lo extrae del `=HYPERLINK` con una fórmula por fila (`FORMULATEXT` + `REGEXEXTRACT`; con `MAP` la exportación devolvía `#REF!`), porque el TSV exporta el texto del enlace («Abrir perfil») y no su destino; esa columna manda sobre «Perfil LinkedIn» tanto en la base como en el navegador. Sin la migración, el panel sigue aceptando filas pegadas a mano. Pruebas del parseo y del alta en bloque: `tests/acrm/prospectos.mjs`; la descarga y el cron no se prueban (no hay `http` ni `pg_cron` en PGlite), como los otros dos barridos de Drive.
- Datos: `acrm-leads.js`. Prueba: `tests/acrm/leads.mjs`.

## Cotizaciones dentro del ACRM

Noviembre de 2026. Cotizaciones dejó de ser un módulo del menú y, después, también una pantalla: cada cotización vive en la ficha de su lead. Quien tenía Cotizaciones guardado como módulo activo entra al ACRM.

- **Fuente única:** `lr_acrm_cotizaciones` (migración `20261110010000_acrm_cotizaciones.sql`). El bloque JSON de `lr_suite_private_data` (clave `quotes`) se borró el 10/11/2026, después de comprobar que sus 22 cotizaciones estaban todas en la tabla; `quotes-backup` ya no existía.
- **Puente:** `acrm-cotizaciones.js` traduce la tabla al formato que siempre usó la pantalla (y que usan P&G, el exportador y el agente). Guarda una sola cotización por llamada con `lr_acrm_cotizaciones_guardar` (migración `20261110020000`, que añade servicio estándar, registro de toques y cantidad de contactos), tomando los toques de la base en ese momento para no deshacer lo que avanzó la cola; si esa migración no estuviera aplicada, cae a `lr_acrm_operar('cotizacion')`. Los puntos de contactabilidad van por `cotizacion_toque`. Nunca se manda la lista entera: con la lista, la pestaña que guardaba después pisaba con datos viejos lo que otra había cambiado.
- **Estados:** Enviado, En revisión, Aprobado y Perdido. Aprobado lleva el prospecto a «ganado» y Perdido a «perdido»; los dos detienen el seguimiento.
- **Cola:** un toque de cotización trae «Ver cotización». Un prospecto sin precio trae «Cotizar», que abre el formulario ya unido a su captura: la cotización entra en su embudo y no crea un prospecto «directo» repetido. «Nueva cotización» sin prospecto crea uno de canal `directo`.
- **Importar XLS:** se fusiona por id contra lo que hay en la base en ese momento y se guarda fila por fila. Una fila que la base rechaza se informa en pantalla y no detiene a las demás. Los toques solo cambian si el archivo trae su columna.
- **Tiempo real:** mientras la sección está abierta, los cambios de otra persona llegan por Realtime de `lr_acrm_cotizaciones`.
- **Fecha de envío editable** en la tabla: arranca la cadencia y decide el mes. Con la migración `20261110030000` (aplicada el 10/11/2026 por la API de migraciones, que la registró en el historial como versión `20261110054106`), cambiarla mueve también el día en que el lead cuenta como «cotizado» en el marcador (al mediodía de Lima), y corrige las que ya estaban desfasadas: las migradas sin fecha recibieron `now()`, y las demás quedaron a medianoche UTC, que en Lima es el día anterior.
- **Inversión del mes** (Ads y plataformas): en `lr_suite_private_data`, clave `quote-investments`, fusionada mes por mes. Lo que cada navegador tenía guardado sube la primera vez.
- **Límites conocidos:** guardar no compara versión (si dos personas editan la misma cotización a la vez, queda el último cambio).

Prueba: `tests/acrm/cotizaciones-ui.mjs`.

## Bot de WhatsApp para los leads de pauta

Claude responde solo a quien escribe al WhatsApp de la agencia, con prioridad en los que llegan por un anuncio: su objetivo es agendar la reunión de diagnóstico. Es el asistente de la Agenda (`supabase/functions/whatsapp`), no un segundo bot.

```txt
Meta ─webhook firmado─> acrm-meta ──1. guarda el lead (lr_acrm_recibir_meta) y responde 200
                            └──────2. reenvía el mismo cuerpo y la misma firma ─> whatsapp
                                                     │ lee el lead (anuncio, consulta, etapa)
                                                     │ Claude redacta → filtro de estándares → envía
                                                     └─> lr_acrm_bot_respondio: el mensaje queda en el hilo
```

- **Un solo webhook**: Meta admite una URL por app, así que se suscribe solo `acrm-meta`. El bot vuelve a comprobar la firma de Meta: lo que no venga de Meta no lo hace hablar. Si guardar el lead falla, Meta recibe 503 y el bot no responde hasta el reintento.
- **En el ACRM**: lo que escribe el bot va al hilo sin autor del equipo (`origen = 'agente'`). Mueve el embudo (nuevo → contactado) y cierra la tarea «Responder consulta», pero no suma a la racha ni al marcador de nadie. Si agenda, la reunión queda como hito (canal reunión) del último responsable.
- **Prompt comercial**: el bot habla como parte del equipo comercial de la agencia (ya no se presenta como «Agente Comercial Senior»). Responde solo con la base de conocimiento (si no sabe, lo deja al equipo), detecta interés y propone de inmediato una llamada de exploración de 30 min con Diego, ofrece como máximo 2 horarios reales (Calendar), confirma solo si la reserva salió, y escribe en texto plano de 2 a 3 oraciones (negrita con un solo `*`). El filtro frena markdown (`#`, `**`) y más de 2 horarios.
- **Banderas del prompt → acciones reales**: `[FLAG: PAUSE_BOT]` es la herramienta `transferir_a_humano`: responde la frase fija «Voy a transferir tu consulta a uno de nuestros asesores para que te atienda directamente.», el bot calla y la tarea de responder queda abierta en el ACRM. `[FLAG: SCHEDULED_SUCCESS]` es la reserva: la cita queda en la Agenda, como hito y como «Cita agendada» en la tabla. Si el modelo escribe una bandera en el texto, se quita antes de enviar (y `PAUSE_BOT` transfiere igual).
- **En la tabla**: tarjeta «Chatbot WhatsApp» (Activo/Apagado y citas que agendó hoy) y columna «Estado bot» por lead de WhatsApp: Respondiendo, Buscando cita, Cita agendada, Control humano, Conversación cerrada o Sin chat. Los leads de LinkedIn muestran «—»: LinkedIn no permite que un bot responda. El servicio va bajo el nombre del cliente.
- **Para todo lead con teléfono** (no solo los que entraron por WhatsApp): el número de Perú se completa con 51 y con él se leen la conversación de la Agenda y el estado del bot (clave `wa:0:<número>`; las funciones del bot solo usan el número). Sin teléfono, el panel lo dice y queda «Registrar contacto».
- **Conversación con el cliente**: el panel es un chat; la barra de abajo envía (Enter o ➤) por la API desde el número de la agencia (función `agenda-panel`, acción `enviar`) y el mensaje queda en la conversación y en el hilo. Se habilita dentro de las 24 h siguientes al último mensaje del cliente, que es lo que permite WhatsApp.
- **En la ficha**: «Estado del bot» con el botón rojo **Pausar bot y tomar control humano** (o **Devolver al bot**), las alertas, la conversación como chat (el lead a la derecha, el asistente IA y el equipo a la izquierda) y el «Resumen IA» con la cita agendada.
- **Apagar**: `bot_activo = false` en Reglas de la Agenda, o el secreto `ACRM_BOT=off` en `acrm-meta` (el lead sigue entrando al ACRM; nadie responde). Una conversación tomada por el equipo tampoco recibe respuestas del bot.
- **Requisitos**: migración `20261110090000_acrm_bot_whatsapp.sql`; función `whatsapp` desplegada; secretos `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `META_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `ANTHROPIC_API_KEY`; conocimiento y estándares cargados en la Agenda. El número debe estar en la Cloud API (un WhatsApp personal no sirve tal cual: hay que pasarlo a WhatsApp Business con coexistencia o registrarlo directo en la Cloud API).

Pruebas: `tests/acrm/bot.mjs` (base de datos), `tests/acrm/relay.mjs` (el reenvío del webhook) y `tests/acrm/bot-formato.mjs` (prompt, banderas, transferencia y filtro).

## Segmentos de broadcast por tiempo: caliente, tibio y frío

Desde el 7 de diciembre de 2026 (migración `20261207140000_acrm_segmentos_por_tiempo.sql`). Es lo
vigente; la sección de abajo, «Segmentación dinámica», describe el modelo anterior —por situación,
hecho con el historial de ManyChat— y quedó reemplazada en lo que dice del catálogo y las reglas.
Se conservan de ella la mecánica (una etiqueta por lead con su motivo, su historia y quién la
puso) y la partición entre lo que decide una cuenta y lo que decide un modelo.

Las reglas del equipo, tal como están en la base:

1. **El lead entra y lo atiende el agente.** Dentro de las 24 horas desde su último mensaje se le
   escribe con libertad, y eso es del agente: etiqueta `wa_conversando`, que no es de broadcast.
2. **Sin tokens, sin mensaje fijo.** Si el modelo falla —incluido quedarse sin saldo— al cliente no
   se le manda nada. El mensaje del cliente ya está guardado y el lead ya existe en el CRM, y la
   conversación queda marcada con atención «error»: cae en «sin responder» de la bandeja y la
   contesta una persona. Antes salía «Tuve un problema técnico…».
3. **Si no se llegó a agendar, lo sigue otro miembro del equipo.** El cliente no tiene por qué saber
   que antes hablaba con un agente: la frase de derivación dice «le paso tu consulta a un compañero
   del equipo», sin «transferir» ni «asesores», y el prompt habla como una persona más del equipo.
   Un límite que se mantiene a propósito: si alguien pregunta directamente y en serio si habla con
   una persona o con un bot, el agente no dice que es una persona. No lo anuncia, no lo niega.
4. **Pasadas las 24 horas, el lead se acumula en un segmento por tiempo**, contado desde su último
   mensaje y no desde que entró: hasta 7 días `wa_caliente`, hasta 15 `wa_tibio`, más `wa_frio`.
   Un lunes o un viernes una persona decide si sale el reenganche; la pantalla dice cuál es el
   próximo y avisa si se va a enviar otro día.
5. **Está fuera de los segmentos** quien ya agendó (`wa_agendado`), quien está en manos de una
   persona que le debe la respuesta (`wa_conversacion_viva`, ahora «Con una persona»: derivado, o
   sin tokens) y quien se marcó a mano como `descartado_no_contactar`.
6. **Un reenganche por tramo**, y como mucho tres. Si el lead vuelve a escribir, el ciclo empieza
   otra vez. La espera entre mensajes pasa de 21 a 3 días, los que separan un lunes de un viernes.
   Los frenos cuentan lo que mandó una persona o un broadcast, **no la respuesta del bot**: contarla
   bloquearía el tramo caliente durante los primeros días y el tercer reenganche llegaría con el
   tope de intentos ya cumplido.

Dos cosas se calculan en vivo y no con la etiqueta guardada, porque sin una actualización diaria
las guardadas envejecen: los contadores de la pantalla (`lr_acrm_alcance_todas`, una sola pasada) y
quién entra en una tanda. Y al enviar, la base vuelve a comprobar que el lead siga en el segmento de
la tanda: entre armarla y mandarla pasan días, y si escribió o cambió de tramo el mensaje que se
aprobó ya no es el suyo.

Las ocho etiquetas de situación (`wa_lead_nuevo`, `wa_react_*`, `wa_frio_sin_contexto`,
`wa_aparcado_sin_respuesta`, `wa_agotado_no_enviar`) se desactivan sin borrarse, y lo que una regla
había puesto con ellas se descarta y se recalcula. Lo que puso una persona se queda.

**Actualización diaria** (migración `20261207170000_acrm_resegmentar_diario.sql`): `pg_cron` llama
cada día a las 11:00 UTC —las 6 de la mañana de Lima— a `private.lr_acrm_resegmentar_diario()`, que
pasa las reglas por todos los leads y mueve los que cambiaron de tramo. Cada pasada deja una fila
en `lr_acrm_resegmentar_log` (a cuántos miró, cuántos movió, el reparto), **también cuando falla**:
un trabajo programado que se rompe sin rastro es indistinguible de uno que no tuvo nada que hacer.
Guarda 90 días. No envía nada ni llama a ningún modelo; los envíos siguen necesitando a una persona.
Para apagarla: `SELECT cron.unschedule('lr-suite-acrm-resegmentar')`.

Pendiente: los mensajes de tibio y frío —el de frío son ganchos que valida el equipo— y las
etiquetas de interés (Google Ads, Meta Ads, SEO, Diseño Web, Landing; varias por lead; son de la
ficha, no segmentan). Prueba: `tests/acrm/etiquetas.mjs`.

## Segmentación dinámica: la etiqueta que le toca a cada lead hoy

Diciembre de 2026 (migración `20261201160000_acrm_etiquetas.sql`). Los segmentos vivían en dos
sitios donde no se podían consultar: como etiquetas dentro de ManyChat y como diez constantes
escritas a mano en `acrm-mensajes.js`, con su fecha de corte bien visible precisamente por eso.

El problema de fondo no era dónde se guardaban. Una etiqueta no es un hecho fijo: «lead nuevo»
deja de serlo a los tres días, quien no contestó dos veces no está donde estaba al tercer intento,
y quien respondió ayer es una conversación viva aunque lleve meses en la lista. Las respuestas no
son inmediatas y los días siguen pasando, así que la etiqueta tiene que moverse sola.

- **Tres tablas:** `lr_acrm_etiquetas` (el catálogo, con su estado `envio` / `mano` / `fuera` y la
  plantilla que le toca), `lr_acrm_lead_etiqueta` (dónde está cada lead, con su motivo y desde
  cuándo) y `lr_acrm_etiqueta_historia`, que guarda los cambios y no las pasadas.
- **Quién la puso importa tanto como cuál es.** `regla` la calculó `lr_acrm_resegmentar` contando
  días; `agente` la propuso el Agente CRM · Supervisor leyendo lo que la persona escribió;
  `persona` la puso alguien del equipo, y esa no la mueve nada. Ese es el freno que sostiene
  `descartado_no_contactar`.
- **Solo entran los que tienen teléfono o conversación.** La primera pasada sobre los leads reales
  devolvió 5.657 «lead nuevo»: casi seis mil contactos importados de los `Connections.csv` y
  prospectos de la hoja, que nunca fueron leads de WhatsApp. «Nadie le ha escrito» era cierto y
  no decía nada.
- **La respuesta del bot no cuenta como atención nuestra**, ni para «conversación viva» ni para
  los intentos (migración `20261201180000`). La misma pasada devolvió **cero** conversaciones
  vivas, que es imposible: la regla preguntaba quién habló último, y acá el bot contesta siempre
  y al instante, así que el último mensaje es nuestro. La pregunta buena es si hay algo que una
  **persona** le debe: escribió, y desde entonces solo salió la respuesta automática. Con ventana
  de siete días, porque lo de hace tres semanas ya no se atiende hoy, se reactiva. Por el mismo
  motivo un mensaje del bot no gasta un intento: contestar no es salir a buscar a alguien, y
  contarlo inflaba los intentos justo de quien sí había respondido.
- **Las reglas resuelven lo que se puede contar**, en este orden: escribió y solo le contestó el
  bot → conversación viva (manda sobre todo: escribirle una reactivación a quien acaba de
  preguntar algo es el peor error del catálogo); tres intentos sin respuesta → aparcado si hay
  cotización o reunión detrás, agotado si no; cotización viva o reunión por rehacer → su segmento
  de reactivación; ningún saliente → lead nuevo; nunca dijo nada → frío.
- **Lo que las fechas no ven queda sin etiqueta.** Distinguir «consultó por el curso» de «pidió
  precio y no lo recibió» exige leer la conversación. `lr_acrm_etiquetas_dudosas` devuelve solo
  esos, con sus últimos doce mensajes: es lo que se le da al modelo, y nada más. Mandarle los
  cuatro mil leads sería pagar por releer cada día lo que una cuenta ya resolvió.
- **`lr_acrm_resegmentar(simulacion)`** cuenta lo que movería sin escribir nada, y aplicado mueve
  lo mismo. Correrlo dos veces el mismo día no mueve nada ni ensucia la historia.
- **El botón «Actualización de etiquetas»** (módulo `acrm-resegmentar.js`) vive en Agentes IA, en
  la ficha del **Agente CRM · Supervisor** (`prospeccion` / `acrm-agente`), y es quien dispara las
  dos mitades: primero la simulación de las reglas con el reparto por etiqueta y su botón de
  aplicar, y después «que el agente lea los dudosos», que le manda solo esos —con su conversación
  recortada y sin un dato más de la ficha— y devuelve una propuesta por lead con Aplicar o
  Descartar. Lo que el modelo conteste se comprueba contra lo que se le mandó: una etiqueta fuera
  del catálogo o un lead que no se le pasó no entran. Desde el panel se etiqueta como `agente` o
  como `persona`, nunca como `regla` (migración `20261202010000`): si no, una decisión a mano
  quedaría disfrazada de cálculo y la siguiente pasada la pisaría sin avisar.

Falta: el botón «Actualización de Etiquetas» en la ficha del Agente CRM · Supervisor
(`acrm-agente`), que una tanda se arme eligiendo una etiqueta, y asignar plantilla por etiqueta.

Prueba: `tests/acrm/etiquetas.mjs`.

## Tandas de WhatsApp: escribirle a un segmento con aprobación previa

Diciembre de 2026 (migración `20261201120000_acrm_tandas.sql`, módulo `acrm-tandas.js`, acción
`tanda_enviar` de `agenda-panel`). Viven en **Agentes IA → Asistente de WhatsApp → Envíos a
segmentos**: salen por el número del asistente y con su token, y mientras una tanda está viva es a
él a quien le contestan. Desde CRM → Historia de Mensajes → «Tandas de envío» se llega de un clic
y la ficha aterriza en esa sección, porque el camino natural es mirar la estrategia de segmentos
—que dice a quién habría que escribirle— y querer escribirle; pero el panel tiene un solo sitio.

El panel se reengancha cuando la ficha se repinta en vez de volver a montarse: la ficha se
redibuja sola con cada evento y eso no puede costar la lista a medio pegar ni cortar un envío.
Se desmonta de verdad al salir de Agentes IA, y un envío en curso se detiene si su nodo deja la
página.

- **Se aprueba la frase, no el mensaje.** El cuerpo de la plantilla ya pasó por Meta y es el mismo
  para todo el segmento. Lo que nadie revisaba nunca es el `{{2}}` —«Te pasamos el costo de tu
  tienda online, S/950 + IGV»—, que lleva cifras y recuerdos de conversaciones viejas. La pantalla
  enseña el mensaje completo para juzgarla en contexto, pero lo que queda aprobado es la frase.
- **La aprobación deja huella** (un md5 de plantilla + nombre + frase). Editar cualquiera de los
  tres devuelve la fila a «sin revisar». Es lo que una hoja de cálculo no puede dar: aprobar y
  después cambiar el texto deja de ser una forma de mandar algo que nadie leyó.
- **Dos mitades con permisos distintos.** `lr_acrm_tanda(accion, datos)` la llama el navegador con
  la sesión de una persona: crea, aprueba, excluye y corrige. `lr_acrm_tanda_siguiente`,
  `_enviado` y `_fallo` solo las puede llamar la clave de servicio desde `agenda-panel`. Quien
  aprueba no envía por la misma puerta por la que aprobó, y lo que decide a quién se le manda sale
  de la base, no de lo que mande el navegador.
- **El freno que no se apaga:** a quien escribió después de que aprobaran su mensaje no le sale
  nada; queda «frenado» con su motivo y lo atiende una persona. Es el peor error posible y es el
  que una hoja no puede ver, porque pasa entre la aprobación y el envío.
- **Los dos que sí se apagan,** porque son del armado de la lista y no del envío: tope de intentos
  (3 de fábrica; un intento es un día con al menos un saliente posterior al último mensaje real
  del contacto) y espera entre tandas (21 días). La tanda de aparcados existe justo para
  escribirle a quien ya lleva tres intentos: se le pone 0 y pasa.
- **Antes de la tanda, el mensaje de la etiqueta** (migración `20261201220000`). En Envíos hay una
  fila por etiqueta con a cuántos alcanza, el mensaje que le toca —la casa sugiere uno y se puede
  cambiar—, si está aprobado y el cambio que alguien proponga. Es el paso que faltaba: una
  etiqueta es gente en la misma situación y su mensaje se decide una vez, no cada semana ni lead
  a lead. Cambiar el mensaje deshace su aprobación, igual que la huella de las tandas y por el
  mismo motivo. Sin mensaje aprobado la base no deja armar la tanda, así que el orden —etiqueta →
  mensaje → aprobación → tanda → aprobación por contacto → envío— está escrito donde se cumple.
- **La tanda nace de una etiqueta** (migración `20261201200000`): se elige la etiqueta y los
  destinos son quien está hoy en ella, con el número que sale de su captura o de la clave de su
  conversación. Cada etiqueta puede llevar su plantilla asignada, así no hay que elegirla cada
  semana, y a una etiqueta marcada `fuera` la base no deja escribirle. Es lo que hace que la
  segmentación dinámica sirva de algo: si la etiqueta se mueve con los días, la tanda también.
- **También entra pegada**, cuando las frases se escriben a mano: desde una hoja (tabulaciones) o
  desde un CSV (comas dentro de las frases, entre comillas). Las columnas se leen por su título
  —teléfono, nombre, frase— y por su posición si no hay títulos. El número se normaliza como el
  de la captura y un repetido no entra dos veces.
- **El lead se resuelve al crear y se crea al enviar:** a quien se excluye no se le abre ficha. Al
  enviar, el que no era lead entra como `meta_whatsapp` con clave `wa:0:<número>`, y el texto que
  recibió queda en `lr_acrm_mensajes`, así que mueve el embudo y la Historia de Mensajes lo cuenta.
- **Meta no acepta una variable vacía:** un contacto sin nombre no se puede aprobar. El panel deja
  escribirle uno; si no hay ninguno razonable —hay contactos que en WhatsApp se llaman «👽»—, se
  excluye y se le escribe a mano.
- **Antes de enviar se dice cuánto cuesta:** cada plantilla de marketing abre una conversación
  facturada, y el botón lo muestra junto al número de aprobados.
- **El envío va de a veinte con pausa**, y la pantalla vuelve a llamar mientras queden. Cerrar la
  vista detiene la tanda en vez de dejarla corriendo a ciegas.

**Las fuentes están separadas a propósito** (decidido el 1-12-2026). Las 518 conversaciones de
ManyChat se quedan en ManyChat: el CRM trabaja solo con los leads que captura él. Eso significa
que lo que el Agente CRM · Supervisor tiene para leer sale únicamente de lo que entra por
`acrm-meta`, y que ese material se acumula con el tiempo en vez de llegar de golpe. No es un
pendiente: es la decisión. Análisis previo —que recomendaba lo contrario— en
`private/analisis-aprobacion-envios.md`.

Prueba: `tests/acrm/tandas.mjs`.

## Siguiente alcance de producto

1. Mensajes editables de cada hito y ejecución de envíos con deduplicación.
2. IA que ajuste el plan completo y ejecute lo autorizado, con pausas al responder el cliente o al tomar control humano.
3. Métricas de conversión por responsable y canal sobre los montos de la tabla.

## Operación

Migración: `supabase/migrations/20261109083029_acrm_contacto_compartido.sql`.
Fue aplicada por SQL Editor al proyecto de LR Suite; antes de usar `db push` hay que reconciliar el historial de migraciones con la base existente, que incluye SQL históricos fuera del directorio de migraciones.
La migración no elimina contactos ni cambia la lista de colaboradores autorizados.

La sincronización publica las tablas base (la vista unificada no se publica directamente). Los eventos provocan una nueva lectura bajo RLS. El registro operativo no copia los datos privados del lead.

Para revertir la interfaz, restaurar la versión anterior de `contactos-propios.js` y su referencia en `index.html`; conservar las nuevas tablas para no perder reservas ni auditoría. No retirar la protección con contactos reservados en curso.
