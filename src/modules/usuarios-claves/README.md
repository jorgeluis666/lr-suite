# Usuarios y Claves

## Roles y permisos por módulo

Quién entra a la Suite, con qué rol y qué módulos ve vive en **`public.lr_suite_perfiles`**
(`BBDD/perfiles.sql`). Antes era una lista escrita a mano en dos sitios —`SUITE_SUPERADMIN_KEYS` en
`index.html` y `public.is_lr_suite_pending_user()` en la BBDD— con los dos correos de la casa y los
dos como superadmin.

- **Superadmin: solo `jorgeluis@limaretail.com`.** No es una convención de la pantalla: la tabla
  lleva una restricción `lr_suite_perfiles_un_solo_superadmin`, así que ninguna otra fila puede
  tener ese rol ni desde el editor de Supabase. En el navegador el rol se deduce del correo y no de
  lo guardado, porque el `localStorage` se puede escribir a mano.
- **Cualquier otra cuenta es `usuario`**: ve los módulos que tenga en `modulos` y no ve «Usuarios y
  Claves» salvo que el superadmin se lo marque, en cuyo caso solo ve su propia fila y su contraseña.
- `public.is_lr_suite_pending_user()` —la puerta de toda la Suite, la que usan las políticas RLS de
  todos los módulos— pregunta por esta tabla. Dar de alta a alguien es insertar su fila; quitarle el
  acceso es borrarla. Sigue exigiendo el correo confirmado en `auth.users`.
- `public.lr_suite_tiene_modulo(id)` es la segunda llave: la misma fila, pero mirando `modulos`.
  Devuelve true siempre para el superadmin. Las políticas y las funciones de cada módulo preguntan
  por las dos.
- `public.lr_suite_es_superadmin()` es el rol, que es otra pregunta: estar en la Suite no es
  administrarla. `public.is_lr_superadmin()` quedó como alias suyo.
- Solo el superadmin escribe la tabla (política `lr_suite_perfiles_escritura`); cada quien lee su
  fila y el superadmin lee todas. Los nombres y el orden del equipo, que hacen falta en todas las
  pantallas, salen de `public.lr_suite_directorio()`, que no devuelve roles ni módulos.
- Un trigger impide quedarse sin superadmin: la tabla es la puerta, y vaciarla dejaría a todos
  fuera sin forma de arreglarlo desde la aplicación.

Los ids de `modulos` son los del array `modules` de `index.html`, que es lo que pregunta la barra
lateral: `tasks` (Pendientes), `cobranzas`, `prospeccion` (CRM), `agenda`, `clientes`, `gasto`
(Alertas de Gasto), `keywords` (Análisis de Palabras Clave), `ads` (Anuncios), `financial` (Pérdidas
y Ganancias), `utm` (UTM Builder), `agentes` (Agentes IA) y `access` (este módulo). Un id que ya no
exista no da acceso a nada, así que añadir un módulo a la Suite no pide migración.

### Qué protege cada capa

Son tres capas y hacen tres cosas distintas. Confundirlas es lo que dejó el agujero que se cerró el
10-12-2026: `modulos` decidía lo que se dibuja y nadie preguntaba por ello en la base, así que una
cuenta con `modulos = '{tasks}'` —o con `'{}'`— podía pedirle a PostgREST con la clave anónima los
datos de Pérdidas y Ganancias o del CRM, y borrar leads.

| Capa | Qué protege | Dónde vive |
| --- | --- | --- |
| La barra lateral | Lo que se ve y se puede abrir. **No protege nada**: es comodidad. | `render()` en `index.html` |
| `is_lr_suite_pending_user()` | Que quien pregunta sea una cuenta de la casa, con sesión y correo confirmado. | `BBDD/perfiles.sql` |
| `lr_suite_tiene_modulo(id)` | Que esa cuenta tenga ese módulo marcado. El superadmin pasa siempre. | `BBDD/perfiles.sql` |
| `lr_suite_tiene_modulo(lista)` | Lo mismo con varios ids: basta tener uno. Para lo que es de dos módulos a la vez. | `BBDD/perfiles.sql` |

Las políticas RLS y las funciones `security definer` de cada módulo preguntan por las dos llaves:
la puerta y su módulo. Quien instaló esa segunda pregunta en la base que ya estaba en marcha es
`supabase/migrations/20261210120000_permisos_por_modulo.sql`, que además lleva escrita la lista de
lo que se quedó a propósito con la puerta a secas y por qué: los pendientes compartidos (su fila
lleva también la presencia y el cronómetro de toda la Suite), esta misma tabla y
`lr_suite_directorio()`, los avisos push (son de la cuenta) y el Control de automatización (no es un
módulo de la barra y enseña los workflows de todos). `tests/usuarios-claves/permisos.test.cjs`
recorre los `.sql` del repositorio y falla si aparece un sitio nuevo que pregunte solo por la
puerta sin estar en esa lista.

Tres casos no caben en la regla «una tabla, un módulo» y van escritos a mano:

- **`lr_suite_private_data`** es una tabla de clave y valor que comparten seis módulos. De quién es
  cada fila lo dice su clave, y ese mapa es `public.lr_suite_private_data_modulos()`, que vive aquí y
  no en el archivo de esa tabla porque sus políticas se crean en dos archivos distintos. Una clave
  que no esté en el mapa se queda con la puerta a secas, para que una fila que nadie haya visto siga
  funcionando en vez de quedarse sin dueño.
- **`lr_pros_usuario_habilitado()`** es la puerta propia del CRM —estar activo en
  `lr_pros_colaboradores`— y la usan las políticas de veintitantas migraciones. Pide además el
  módulo `prospeccion`: estar en el equipo del CRM no es tenerlo marcado.
- **Lo que de verdad es de dos módulos** pide la lista, no un id. Son dos cosas, y las dos las
  encontró la revisión del PR que trajo esto: las conversaciones de WhatsApp
  (`lr_suite_agenda_conversaciones`, `_mensajes` y `_config`, más `lr_suite_agenda_asignar()`), que
  las lee la Agenda y las lee la bandeja del CRM —que además apaga y enciende el bot—, y los
  informes de Nexus (`gasto-*`) y de palabras clave (`keywords*`), que entran en el modelo de
  Pérdidas y Ganancias. Acotar cualquiera de esas cosas a un solo módulo no daba un error: dejaba
  la bandeja vacía o el informe sin la inversión del mes, que es peor.

En el navegador, `cargarPerfilesSuite()` relee la tabla en cada arranque y en cada login: quitarle
un módulo a alguien se nota en su siguiente entrada o recarga, no en la pestaña que tenga abierta.
La copia en `localStorage` existe solo para que un corte de red no deje a nadie fuera; cuando la
BBDD contesta, su respuesta la reemplaza entera. El guard de la barra lateral vive en `render()`:
el módulo activo que no esté permitido se cambia por el primero que sí, y quien no tenga ninguno ve
`renderNoModuleAccess()`. Lo que protege los datos de un módulo ajeno son las políticas RLS de ese
módulo, no la barra.

**Dar de alta a alguien** son dos pasos, y el segundo no se puede hacer desde aquí: «Nuevo usuario»
crea su fila con sus módulos, y la cuenta y la contraseña se crean en **Supabase > Authentication >
Users** con el mismo correo. La clave anónima no puede crear cuentas. Mientras no exista la cuenta,
la fila no deja entrar a nadie.

`BBDD/perfiles.sql` y `supabase/migrations/20261210090000_perfiles_permisos.sql` son el mismo
archivo byte a byte, y `tests/usuarios-claves/permisos.test.cjs` falla si dejan de serlo: así
reinstalar el módulo a mano no deshace la migración ni al revés. Es idempotente y el `insert` de las
dos cuentas es `on conflict do nothing`, de modo que volver a ejecutarlo no pisa lo que haya
configurado el superadmin.

**Es el primer archivo que se ejecuta en una instalación.** Seis archivos de `BBDD/` definían
`is_lr_suite_pending_user()`, cada uno con los dos correos de la casa escritos dentro —los cuatro
de `lista-pendientes`, el de `control-roas` y `security-hardening-2026-09.sql`—, así que reinstalar
cualquiera de esos módulos devolvía la puerta a esos dos correos y deshacía los roles y los
permisos sin que nada avisara. Ahora los seis llevan una guarda que para la ejecución si falta
`perfiles.sql` y dice qué ejecutar antes; una prueba recorre todos los `.sql` del repo y falla si
alguno vuelve a definirla.

Verificación: `node --test tests/usuarios-claves/permisos.test.cjs` (roles, barra lateral y el
repaso de los `.sql`, leídos de los propios archivos) y, con el Postgres embebido,
`cd tests/acrm && npm ci && node --test ../usuarios-claves/perfiles-sql.mjs` y
`node --test ../usuarios-claves/permisos-modulo-sql.mjs`: el primero aplica el archivo dos veces y
comprueba las políticas de esta tabla; el segundo aplica además la migración de los permisos por
módulo y pregunta con la sesión de una cuenta a la que le falta un módulo. Las tres las corre
`publicar.yml`. Las migraciones se aplican con el workflow **«Aplicar una migración»**, no pegando
SQL en el editor de Supabase; el orden es `20261210090000_perfiles_permisos.sql` (es idempotente,
así que volver a aplicarlo es lo normal) y después `20261210120000_permisos_por_modulo.sql`.

## Recuperación de contraseñas

La recuperación automática corresponde a **LR Suite**, no a las contraseñas de los buzones del hosting.

- Login → «Olvidé mi contraseña», o Usuarios y Claves → «Recuperar mi contraseña».
- `recuperar.html` solicita el correo corporativo (también admite el nombre de usuario).
- Supabase Auth emite y valida el enlace temporal de un solo uso; no se almacenan contraseñas ni tokens propios.
- La página admite una nueva clave de al menos 12 caracteres únicamente después de `PASSWORD_RECOVERY`. Su cliente tiene sesión en memoria aislada de la sesión normal. Recargar la página después de consumir el enlace exige solicitar otro.
- Tras actualizar la clave se pide el cierre global de sesiones. Los access tokens ya emitidos pueden seguir vigentes hasta su expiración; el cierre invalida los refresh tokens.
- La respuesta de solicitud es genérica para cuentas existentes e inexistentes. Los límites reales los aplica Supabase; el minuto de espera y bloqueo concurrente del cliente evitan dobles clics.

## Configuración y operación

Workflow manual **Configurar recuperación de contraseñas**: reutiliza los secretos SMTP y de Supabase existentes en GitHub Actions, verifica conexión/autenticación SMTP antes de modificar Auth y comprueba la configuración guardada sin imprimir secretos. No envía mensajes de prueba. Conserva redirects y configuraciones ajenas a este flujo; no sustituye un SMTP con otro host.

El token necesita `Auth Config` y `Project Settings` (`project_admin_write`) de lectura/escritura para este proyecto: la API exige ambos para guardar SMTP. Si el token habitual solo permite desplegar funciones, usar el secreto temporal `SUPABASE_AUTH_CONFIG_TOKEN` y revocarlo/eliminarlo después de configurar. No hace falta un token de administración para el funcionamiento diario de la recuperación.

Redirect exacto: `https://suite.limaretail.com/recuperar.html`. Se corrige `site_url` solo si falta o apunta al localhost original. Plantilla de recuperación en español; entrega mediante el correo corporativo ya utilizado por la Suite. La configuración afecta al proveedor de envío del proyecto Auth; no modifica cuentas ni claves de usuarios.

Verificación local: `node --test tests/usuarios-claves/recovery.test.cjs` y `node scripts/check-index.js`. El workflow de publicación ejecuta ambas comprobaciones. Para verificar entrega de extremo a extremo, solicitar un enlace a una cuenta autorizada y comprobar su recepción; el titular define la nueva contraseña.

Documentación: https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail y https://supabase.com/docs/guides/auth/auth-smtp
