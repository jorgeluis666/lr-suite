# LR Suite

LR Suite es la aplicación operativa interna de Lima Retail: gestión financiera, comercial y de
performance. Es un `index.html` estático —sin framework, sin compilación— que GitHub Pages sirve en
`suite.limaretail.com`, con Supabase detrás (migraciones, Edge Functions y `pg_cron`) y los
workflows de `.github/workflows/` como procesos programados. Hubo una app Next.js y se retiró: no
queda nada de ella en el repositorio.

## Estructura Principal

```txt
index.html              La aplicación entera: estilos, módulos y lógica
lr-suite-config.js      URL y clave anónima de Supabase
recuperar.html          Recuperación de contraseña, fuera del login
privacidad.html         Política de privacidad (la exige Meta)
assets/                 Imágenes e iconos
src/modules/<modulo>/   El JS y el CSS que el index.html carga aparte
  BBDD/                 Esquema, SQL y notas de ese módulo
supabase/migrations/    El esquema de la base
supabase/functions/     Edge Functions
scripts/                Node para los workflows (correo, agenda, acrm)
tests/                  Pruebas que se corren con node --test
.github/workflows/      Publicación y procesos programados
private/                Datos y planes privados. Ignorada por git
```

## Módulos

### `control-roas`

Era el módulo de la app Next.js que se retiró. No se referencia en `index.html`: de él quedan su carpeta `BBDD/` con el esquema y las notas de ROAS, costos, empresas, workspaces y miembros del equipo, conservadas para retomarlo.

### `estado-perdidas-ganancias`

Módulo financiero del `index.html`. Lee la hoja de Google "Perdidas y ganancias - Lima Retail" a través de Supabase: actualización automática diaria (pg_cron, 06:00 Lima) y botón "Actualizar". Ver `src/modules/estado-perdidas-ganancias/BBDD/README.md`.

### `analisis-palabras-clave`

Módulo de marketing del `index.html`. Muestra las palabras clave de Google Ads por campaña y mes, leídas de los informes mensuales de una carpeta de Google Drive: actualización automática diaria (pg_cron, 06:20 Lima), botón "Actualizar" que lee las hojas desde el navegador y exclusión de campañas (la del hackeo de la cuenta). Ver `src/modules/analisis-palabras-clave/README.md`.

### `control-automatizacion`

Módulo del `index.html`. Sigue el proceso de automatización sobre el que corren los datos de todas las marcas: Meta Ads y Google Ads, descarga automática, carpetas de Google Drive, carga de datos (automática o con el botón manual) y módulos del dashboard. Cada pieza está registrada en Supabase y muestra su estado real (corridas, errores, frescura con semáforo) o "Pendiente" si todavía no existe. Debajo del proceso, y aparte de él porque no recibe datos del dashboard, va la etapa "Asistente de la Agenda" con sus tres piezas (webhook de WhatsApp, asistente y reuniones en Google Calendar). Ver `src/modules/control-automatizacion/README.md`.

### `seguimiento-cotizaciones`

Ya no es un módulo del menú: es la sección **Cotizaciones** del ACRM (`prospeccion`). Los datos viven en `lr_acrm_cotizaciones` y la pantalla los lee y escribe por `src/modules/prospeccion/acrm-cotizaciones.js`. Ver `src/modules/prospeccion/ACRM-CONTACTABILIDAD.md`.

### `cobranzas`

Módulo de seguimiento de cobro del `index.html`. Registra solo nombre, correo y empresa; envía el
recordatorio diario desde `cobros@limaretail.com` y detiene los siguientes envíos al marcar el pago
como completado. La programación propuesta es a las 07:00 de Lima. Requiere instalar el SQL y
configurar los secretos del correo antes de activarlo; ver `src/modules/cobranzas/BBDD/README.md`.

### `lista-pendientes`

Módulo operativo para seguimiento de tareas, prioridades, responsables, vencimientos y estados. Ver `src/modules/lista-pendientes/BBDD/README.md`.

El [mapa de funciones del Agente IA](src/modules/lista-pendientes/AGENTE-FUNCIONES.md) documenta sus 48 herramientas ejecutables: consultas paginadas, pendientes, tareas internas, hitos, enlaces, seguimientos, listas, cronómetros, historial y agenda. El catálogo se comparte entre el navegador y la Edge Function.

Lleva un **Agente IA** (botón en la cabecera del módulo): un chat lateral que al abrirse entra con la
foto del tablero —cuántos pendientes hay, cuáles están vencidos o trabados, cuánto se lleva trabajado
hoy— y propone el orden para cerrarlos cuanto antes. Parte pendientes en tareas internas, lleva el
cronómetro y agenda reuniones en Google Calendar.

También lleva el **control de lo que cierra cada persona**: cuántos pendientes cerró y cuántas tareas
internas marcó, hoy y en lo que va del mes. Se ve en la tarjeta de cada usuario, al lado del tiempo
trabajado, el agente lo recibe con el tablero, y a la 1 y a las 5 de la tarde cada uno recibe el suyo
por correo, con lo que le queda abierto y lo que tiene vencido. Ver
`src/modules/lista-pendientes/BBDD/README.md`.

Propone cada cambio como una acción con "Hazlo" / "Ahora no": nada se mueve sin confirmación. Las
acciones del tablero las ejecuta el navegador sobre el mismo estado compartido que el tablero; las de
Google Calendar las ejecuta la Edge Function, que es donde vive el acceso a Google. Consultar los
huecos libres (`ver_agenda`) no cambia nada, así que se resuelve solo.

El modelo se consulta en la Edge Function `supabase/functions/pendientes-agente`, que exige la sesión
de la Suite y guarda como secretos la clave de Anthropic (`ANTHROPIC_API_KEY`) y el acceso a Google
(`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`, los mismos
que usa la Agenda). Sin los de Google el chat funciona igual y solo avisa que falta configurarlos. Se
despliega desde GitHub con el workflow `.github/workflows/desplegar-funciones.yml` (el equipo de la
agencia no puede: algo intercepta el TLS y la CLI no llega a `api.supabase.com`); el modelo, el
esfuerzo y la jornada se
cambian sin tocar el código con `supabase secrets set PENDIENTES_MODELO=... PENDIENTES_ESFUERZO=...
JORNADA_INICIO=9 JORNADA_FIN=18`. La conversación vive solo mientras la pestaña esté abierta: no se
guarda en el navegador ni en Supabase.

### `alertas-gasto`

Módulo del `index.html`. Compara el presupuesto asignado a cada cuenta de Google Ads y Meta Ads con lo que ya gastó, y lo resume en el pacing de cada marca. La campana de la barra superior avisa de lo que no va en ritmo y, todos los días a las 8:30 a. m., esas mismas alertas llegan por correo; los correos que las reciben se cambian con la ruedita del panel de Notificaciones. Ver `src/modules/alertas-gasto/BBDD/README.md`.

### `utm-builder`

Generador de URLs con parámetros UTM para campañas.

### `clientes`

Tablero de accesos. Reúne todos los proyectos de GitHub del equipo con su enlace al dashboard publicado en GitHub Pages y a su repositorio, agrupados por cliente. Añade la pestaña «Ficha e ingreso» con responsable, contacto, objetivos, servicios y un checklist de seis etapas. Persiste en `lr_suite_private_data` y la interfaz se carga desde `ingreso.js` e `ingreso.css`. Ver `src/modules/clientes/README.md`.

### `agenda`

Módulo del `index.html`. Un asistente atiende el WhatsApp de la agencia: asesora con el conocimiento
cargado, ofrece huecos reales (horario de atención menos lo ocupado en Google Calendar) y cierra la
cita creando la reunión con invitación y Meet. Ninguna respuesta se envía sin pasar los estándares que
la agencia escribe en el panel. El webhook y las acciones del panel corren en Edge Functions
(`supabase/functions/whatsapp` y `supabase/functions/agenda-panel`). Sus tres piezas —webhook de
WhatsApp, asistente y reuniones en Google Calendar— también se ven en la vista "Automatización" de
Clientes, en una etapa aparte del camino de los datos de las marcas. Ver `src/modules/agenda/README.md`.

### `prospeccion`

El ACRM, módulo del `index.html`: lleva al prospecto de la captura a la venta. Sección «Acciones»
(cola priorizada por IA, embudo y metas por canal, lista compartida de LinkedIn con reserva) y sección
«Cotizaciones» (propuestas y sus ocho contactos de seguimiento, sobre `lr_acrm_cotizaciones`). Ver
`src/modules/prospeccion/README.md`.

### `crm`

Fase 1, solo base de datos. Une en una ficha por persona lo que ya está repartido en ManyChat (`mc_leads`),
Prospección, la Agenda de WhatsApp (conversaciones y citas) y Cotizaciones: reconoce a la misma persona
por teléfono, correo o perfil de LinkedIn, traduce las etapas de cada fuente a un solo embudo y deja vistas
de lectura (ficha, historia, embudo, registros sin cruzar y posibles duplicados). No toca las fuentes ni el
`index.html`. Ver `src/modules/crm/README.md`.

### `manychat`

Módulo retirado de la navegación. Sus componentes se conservan en `src/modules/manychat` para retomarlos en el futuro; ya no existe la ruta `/manychat`.

## Carpeta `BBDD`

Cada módulo tiene su propia carpeta `BBDD`. Su finalidad es centralizar:

- Esquemas de tablas.
- Diccionarios de campos.
- SQL o migraciones.
- Datos demo.
- Notas de Supabase.
- Decisiones de modelo de datos.

Esto evita que la información generada por cada módulo quede dispersa o se pierda.

## Archivos Importantes

- `index.html`: la aplicación. Todo lo que ve el usuario sale de aquí, y aquí se construyen los
  módulos nuevos.
- `lr-suite-config.js`: URL y clave anónima del proyecto de Supabase. Cambiar de proyecto obliga a
  cambiar también la Content-Security-Policy del `<head>` de `index.html`, o el login y el tiempo
  real dejan de funcionar.
- `src/modules/<modulo>/README.md`: cómo funciona cada módulo. Es la documentación que se mantiene
  al día; este archivo solo da el mapa.
- `supabase/migrations/`: el esquema de la base. Se aplica con el workflow «Aplicar una migración».
- `.github/workflows/publicar.yml`: verifica que compile, publica en Pages y comprueba que el sitio
  en vivo corresponde a ese commit.

## Comandos

No hay instalación ni compilación: no existe `package.json` en la raíz. Lo que se corre es la
verificación.

```bash
node scripts/check-index.js                 # index.html y sus módulos compilan
node --test tests/financial/monthly.cjs     # una suite concreta
```

`publicar.yml` corre el verificador y todas las suites de `tests/` en cada push y en cada pull
request, y lo que no compila no se publica. Para la vista previa basta un servidor estático sobre la
carpeta; conviene detenerlo antes de un `git switch`, porque en Windows bloquea `index.html`.

Los scripts de `scripts/correo/` sí tienen dependencias (`nodemailer`, `pg`) y su propio
`package.json`: se instalan solo dentro del workflow que los usa.

