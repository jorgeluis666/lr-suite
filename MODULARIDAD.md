# Sacar un módulo de LR Suite y ponerlo en otro proyecto

LR Suite es el laboratorio: aquí se construye un módulo, se usa a diario y se corrige con datos
reales. Lo que funciona pasa después a un producto suelto —el Agente Lima Retail, Power KPI—. Este
documento audita qué tan caro es hoy ese paso y qué lo abarata.

El resultado corto: **el problema no son los módulos, es dónde está su código.**

---

## Lo que ya está bien, y no hay que romper

Tres cosas funcionan y conviene nombrarlas antes de proponer cambios, porque cualquier propuesta que
las desarme empeora el proyecto.

**Los módulos que ya salieron no dependen del `index.html`.** Se midió: de los 18 archivos que el
`index.html` carga desde `src/modules/`, el único nombre que toman prestado del archivo grande es
`fmtNumber`, en `metricool-analysis`, que además es un módulo retirado. Los demás no usan ni una
función de fuera. No es casualidad: `estado-perdidas-ganancias/financial-sources.js` se redeclara sus
propios `number` y `cents` en vez de tomar los del tablero. Copiar ese archivo a otro proyecto
funciona tal cual.

**El patrón de empaquetado ya existe y es bueno.** El mismo archivo termina así:

```js
const api = {overlay, investment, daily, conversions};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.LRFinancialSources = api;
})(typeof window === 'undefined' ? globalThis : window);
```

Una función anónima que se ejecuta sola, los ayudantes privados dentro, un objeto `api` explícito al
final y una exportación que sirve igual en el navegador y en Node. Por eso
`analisis-palabras-clave/keyword-report.js` lo comparten el `index.html` y un script de Node sin
tocar nada. Ese es el contrato; no hace falta inventar otro.

**La capa de datos ya está documentada por módulo.** Los 16 módulos tienen su carpeta `BBDD/` con
esquema, SQL y notas. En una mudanza a otro proyecto, esa mitad del trabajo —qué tablas hacen falta,
qué RLS, qué pg_cron— ya está escrita y no hay que reconstruirla leyendo código.

---

## Lo que hoy bloquea el copiar y pegar

### 1. La mayor parte del código de un módulo no está en su carpeta

| Dónde | Líneas |
| --- | --- |
| `index.html` | **42.380** (2,0 MB) |
| └ CSS en línea | 11.152 |
| └ JavaScript en un solo `<script>` (líneas 11.249–42.378) | **31.129** |
| Todas las carpetas de `src/modules/` juntas | ~5.900 |

Ese bloque de JavaScript define **1.610 nombres de nivel superior**. Siete de los dieciséis módulos
no tienen ni un archivo `.js` propio: su código entero vive ahí dentro.

Esto no es un descuido. `AGENTS.md` lo dice como norma —«los módulos nuevos se construyen aquí»— y
para un laboratorio es la decisión correcta: sin compilación, sin imports, se abre el archivo y se
escribe. **El costo de esa velocidad se paga entero el día que quieres sacar el módulo**, y es el día
que ya llegó.

### 2. El código ya está agrupado por módulo, pero solo en los nombres

De esos 1.610 nombres, **942 (58%) se dejan atribuir a un módulo por su propio nombre**:

| Módulo | Nombres | Módulo | Nombres |
| --- | ---: | --- | ---: |
| ACRM / prospección | 205 | Control de automatización | 68 |
| Agentes IA | 189 | Palabras clave | 53 |
| Pendientes | 162 | Clientes / conexiones | 36 |
| Alertas de gasto | 95 | P&G financiero | 35 |
| Agenda / WhatsApp | 71 | Anuncios | 28 |

La buena noticia es que mover eso es mecánico, no un rediseño: las fronteras ya existen, solo que
dibujadas con prefijos en vez de con archivos. La mala es el 41% restante.

### 3. Hay funciones de un módulo disfrazadas de núcleo

Este es el obstáculo que de verdad rompe una mudanza, porque no se ve hasta que el módulo ya está
pegado en el otro proyecto y no arranca.

Entre los 668 nombres sin prefijo de módulo, los más llamados son dos familias muy distintas:

**Núcleo de verdad** — lo necesita cualquier módulo, en cualquier producto:

| Función | Llamadas |
| --- | ---: |
| `escapeHtml` | 890 |
| `fmtNumber` | 103 |
| `normalizeText` | 92 |
| `localDayKey` | 60 |
| `readStoredJson` / `writeStoredJson` | 49 |
| `badge` | 27 |
| `localMonthKey` | 18 |

Más `fmtMoney`, `fmtPercent`, `fmtDate`, `escapeHtml`, `icons` y los ayudantes de mes
(`monthLabelFor`, `shiftMonthKey`, `suiteMonthLabels`).

**Pendientes con nombre de núcleo** — parecen compartidas y no lo son:

| Función | Llamadas | De quién es en realidad |
| --- | ---: | --- |
| `ensureSharedPendingClient` | 87 | Pendientes |
| `saveTaskState` | 48 | Pendientes |
| `findPendingTaskById` | 47 | Pendientes |
| `canCurrentUserControlTask` | 43 | Pendientes |
| `setEditingPresence` | 24 | Pendientes (tiempo real) |
| `activeTimerEntry` | 20 | Pendientes (cronómetro) |
| `isDailySubtask` | 18 | Pendientes |

Un tercer grupo está en medio: `getSuiteAccessSession` (60), `currentSuiteUserName` (56),
`suitePersonKey` (32) e `isSameSuitePerson` (28). Son sesión y permisos, y **todo producto los
necesita pero ninguno los quiere iguales**: LR Suite tiene dos cuentas fijas del equipo, mientras que
Power KPI tiene clientes con marcas. Esas cuatro no se copian: se convierten en lo que el módulo pide
de fuera.

### 4. Los estilos no salieron con los módulos

Solo cinco módulos tienen CSS propio (`prospeccion` lleva cinco archivos; `alertas-gasto`,
`clientes`, `cobranzas` y `lista-pendientes`, uno cada uno). El resto de las clases sigue en los
11.152 renglones del `<style>` del `index.html`:

| Prefijo de clase | Clases en el index |
| --- | ---: |
| `.acrm*` | 125 |
| `.task*` | 102 |
| `.agente*` | 88 |
| `.agenda*` | 64 |
| `.gasto*` | 30 |
| `.automation*` | 29 |
| `.pend*` | 28 |
| `.keyword*` | 23 |

Copiar el JavaScript y dejar el CSS da un módulo que funciona y se ve roto, que es la peor forma de
fallar: no avisa con un error.

### 5. Cinco módulos no tienen su `README.md`

`AGENTS.md` dice que cada módulo lleva el suyo y que «ahí está la verdad de cómo funciona». Les falta
a `cobranzas`, `control-roas`, `estado-perdidas-ganancias`, `lista-pendientes` y
`seguimiento-cotizaciones`. Los dos últimos están retirados o absorbidos, pero `cobranzas`,
`lista-pendientes` y `estado-perdidas-ganancias` están vivos, y uno de ellos es el más grande que
queda por sacar.

---

### 6. Los tests leen el `index.html` y sacan las funciones por su nombre

Esto no estaba en la primera versión de esta auditoría: apareció al sacar el segundo bloque del
núcleo, cuando CI se puso en rojo con 22 pruebas caídas.

**59 archivos de `tests/` leen el `index.html` como texto**, y 30 de ellos definen su propio
`extraer(nombre)`, que busca `function <nombre>(` y recorta contando llaves. Mover una función fuera
del archivo no rompe el tablero —el navegador la carga igual— pero deja a esos tests sin nada que
extraer, y fallan con «no se encontró la función X».

Es el bloqueo menos visible de todos y el que más va a doler, porque **no aparece en el navegador ni
en la revisión del diff**: solo en CI, después de subir. Conviene contarlo con los dedos antes de
mover nada: `grep -rl "'<nombre>'" tests/` dice a cuántos archivos hay que avisar.

El arreglo que ya está puesto en los diez archivos que fallaron es leer también la carpeta del
núcleo, por carpeta y no por archivo, para que la siguiente pieza que salga no obligue a tocarlos
otra vez:

```js
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  + readdirSync(new URL('../../src/core/', import.meta.url))
    .map((f) => readFileSync(new URL(`../../src/core/${f}`, import.meta.url), 'utf8')).join('\n');
```

Dos detalles que costaron encontrar, los dos del mismo tipo —una prueba que daba por supuesta la
forma del `index.html`—:

- `tests/financial/monthly.cjs` exigía **seis espacios exactos** de sangría en su expresión regular.
  Dentro del `index.html` son seis; dentro de un archivo de `src/core/` son dos, por el IIFE que lo
  envuelve. Ahora la sangría se captura y se exige igual en el cierre, en vez de darla por supuesta.
- `tests/calendar/month-selectors.cjs` no usa `extraer()`: analiza los `<script>` en línea con
  TypeScript y exige encontrar nueve funciones por su nombre en el árbol. También se le da ahora la
  carpeta del núcleo como fuente.

Y la lección de método, que es la que más tiempo cuesta: **`publicar.yml` tiene seis pasos que
corren pruebas**, no uno, y tres de ellos necesitan su propio `npm ci` en `tests/calendar`,
`tests/cobranzas` y `tests/acrm`. Correr solo el primero en local deja pasar fallos que CI sí ve.
Los seis, de corrido:

```sh
node --test tests/*.cjs tests/*.mjs tests/financial/*.cjs tests/pendientes/*.mjs tests/usuarios-claves/*.cjs
node --test tests/calendar/month-selectors.cjs
cd tests/cobranzas && node --test *.test.mjs
cd tests/acrm && node --test *.mjs
cd tests/acrm && node --test ../usuarios-claves/perfiles-sql.mjs
cd tests/acrm && node --test ../usuarios-claves/permisos-modulo-sql.mjs
```

## El contrato de un módulo portátil

Lo que sigue no es un diseño nuevo: es escribir lo que `financial-sources.js` ya hace, para que lo
siguiente que salga del `index.html` salga igual.

Un módulo es portátil cuando cumple seis cosas:

1. **Una carpeta, todo dentro.** JavaScript, CSS y `BBDD/` bajo `src/modules/<modulo>/`.
2. **Una función que se ejecuta sola**, con los ayudantes privados dentro y un objeto `api`
   explícito al final. Sin `function` sueltas en el ámbito global.
3. **Exportación doble**, `module.exports` y `root.LR<Nombre>`, para que sirva en el navegador y en
   Node sin tocarlo.
4. **Cero nombres de fuera.** Si necesita `escapeHtml` o `fmtNumber`, los redeclara dentro. Son
   cuatro líneas y evitan la dependencia.
5. **Lo que no puede redeclarar, lo recibe.** Sesión, identidad y permisos entran como argumentos o
   como un objeto de configuración —nunca leídos de un global—, porque son lo único que cambia de un
   producto a otro.
6. **Su CSS con prefijo propio**, en su carpeta, con todas las clases bajo `.<modulo>-`.

Con eso, mudar un módulo es copiar una carpeta, correr el SQL de su `BBDD/` y pasarle la sesión del
producto nuevo.

---

## Por dónde empezar

El orden va de menor a mayor costo medido, no por importancia. Cada paso deja el laboratorio
funcionando igual; ninguno es un rediseño.

**Primero, el núcleo, una sola vez.** Sacar a `src/core/` las funciones de la primera tabla
—formato, fechas, `escapeHtml`, `normalizeText`, almacenamiento local, `icons`, meses—. Son ~20
funciones sin estado y sin dependencias; el `index.html` las carga como carga hoy los módulos. A
partir de ahí, un módulo nuevo ya tiene de dónde copiarlas.

**Segundo, los dos módulos que ya casi están fuera.** `analisis-palabras-clave` y
`estado-perdidas-ganancias` tienen su archivo, no toman nada prestado y su CSS es mínimo. Son la
prueba de que el contrato se cumple sin fricción, y sirven de plantilla para los demás.

**Tercero, Pendientes.** Es el que más valor tiene para el Agente Lima Retail —tareas, subtareas,
cronómetro, cierre por persona— y el que peor está: 162 nombres con prefijo, siete funciones con
nombre de núcleo que son suyas, 130 clases de CSS en el index y sin `README.md`. Es el trabajo real
de esta auditoría, y conviene hacerlo cuando los dos pasos anteriores ya dieron el molde.

**Cuarto, lo que pide Power KPI.** `alertas-gasto` y `anuncios` son los que más se parecen a lo que
un producto de KPIs necesita; `alertas-gasto` ya tiene archivo y CSS propios, así que está a medio
camino.

**El ACRM, al final.** Son 205 nombres en el index más 3.585 líneas ya fuera y 125 clases de CSS: es
el más grande y el que menos falta hace en otro producto, porque la prospección de la agencia no se
reusa en una herramienta de cliente.

---

## Lo hecho hasta ahora

**El núcleo, completo.** `src/core/formato.js` (14 nombres), `src/core/iconos.js` (31 iconos) y
`src/core/fechas.js` (13 nombres). El `index.html` los carga y los desestructura arriba, así que
ninguna de las ~890 llamadas a `escapeHtml` ni ninguna otra cambió de forma.

**Anuncios, el primer módulo entero.** 406 líneas movidas sin tocar una sola, más 29 reglas de CSS.
Se saltó el orden de la lista de arriba a propósito: Anuncios era el siguiente paso útil para Power
KPI y, medido, resultó más barato que los dos que iban antes.

Lo que enseñó, y que la lista de arriba no anticipaba:

- **El estado mutable no era el problema.** Quince variables (`adsPayload`, `adsSyncing`,
  `adsPollTimer`…) parecían el obstáculo serio, y no lo fueron: el módulo se las lleva dentro, y
  resultó que **solo un sitio del resto del index las miraba** —Clientes leía `adsPayload` para
  decir cuándo se sincronizó cada marca—. Ese punto ahora es `LRAnuncios.payload()`.
- **Lo que de verdad cuesta medir son las dependencias.** El primer barrido dio cuatro nombres, y
  eran siete: buscaba llamadas `nombre(` y constantes en mayúsculas, así que se dejó fuera `state`
  y `render`, que se usan sin paréntesis. El segundo barrido, que quitaba las cadenas, vació los
  `${…}` de las plantillas y escondió otros. **Ningún atajo con expresiones regulares sirve aquí**:
  hay que cruzar las dos listas y verificar cada candidato contra el código real. De los que
  aparecieron, `modules` resultó falso —era parte de una ruta escrita en un texto—.
- **El módulo no se queda con cuatro nombres del núcleo**, los toma de `src/core/` directamente,
  porque el núcleo viaja con él. Lo que recibe en `configurar()` son solo las siete cosas que son
  de esta aplicación y de ninguna otra. Esa lista es la respuesta exacta a «¿qué hace falta para
  montarlo en Power KPI?», y está en el README del módulo.
- **El CSS tenía un préstamo escondido.** El botón de sincronizar carpetas de Clientes usa la clase
  `.ads-filter`, que es de Anuncios. Se fue con el módulo y queda anotado; es justo el tipo de hilo
  que solo aparece cuando se corta.
- **Las clases no se llaman como el módulo.** La cuenta inicial dio seis clases `.ads-*`, pero el
  módulo usa además doce familias `.ad-*` en singular: 29 reglas en total, no nueve. Contar por
  prefijo subestima, y conviene mirar el bloque del `<style>` entero.

**La capa compartida, antes de Pendientes.** Al medir Pendientes para sacarlo salió que no son 162
nombres sino unos 465, repartidos en 58 trozos del archivo, y que arrastra **88 dependencias** del
anfitrión frente a las 7 de Anuncios. Pero la mitad de esas 88 son suyas con nombre genérico
—`showLiveActivity`, `setEditingPresence`, `ensureSharedRealtimeAlive`, `selectEditableText` solo
las usa él—, así que se irán con el módulo. El bloqueo real iba al revés:

- **`ensureSharedPendingClient` la llaman ocho módulos**, 83 veces: ACRM, Agentes IA, Cotizaciones,
  Agenda, P&G, Clientes, Anuncios y Pendientes. Es el cliente de Supabase de toda la aplicación,
  viviendo entre el código de Pendientes y llevando su nombre.
- `currentSuiteUserName` la usan cuatro familias; `readStoredJson`, `suitePersonKey` e
  `isSameSuitePerson`, dos o tres cada una.
- Y `normalizeText`, núcleo puro de seis líneas llamada 85 veces, se había quedado en el
  `index.html` cuando salió el resto del formato.

Es el bloqueo nº 3 de esta lista pero del revés: infraestructura de todos disfrazada de un módulo.
Mientras siguiera así, Pendientes no podía salir sin llevarse la fontanería de los otros siete. Por
eso `src/core/identidad.js` y `src/core/supabase.js` salieron primero, y `normalizeText` subió a
`formato.js`, que es donde debía estar.

Lo que enseñó esta tanda:

- **El estado se queda donde lo reescriben.** `suiteUsers` lo reescriben siete sitios del arranque y
  del alta de usuarios, y `sharedPendingClient` lo leen veinte del código de sincronización.
  Llevárselos habría obligado a tocar casi cien sitios para nada; los módulos los consultan y la
  aplicación sigue siendo su dueña. No todo lo que usa una función tiene que mudarse con ella.
- **Tres veces intenté editar una línea del cuerpo movido, y las tres lo pagué.** Cambiar
  `window.LRControl.persona` por una función inyectada rompió `tarea-avance.mjs`, que ya ponía un
  `window` falso con `LRControl` dentro. Cambiar `return suiteAccessSession` por un accesor rompió
  `permisos.test.cjs`. La salida buena no fue arreglar las pruebas: fue **no mover
  `getSuiteAccessSession`** —tres líneas que solo devuelven esa variable— e inyectarla con su mismo
  nombre. Dentro del IIFE, `const window = root;` hace que el cuerpo siga diciendo `window.X` y
  funcione igual en el navegador y en Node. Las dos piezas quedaron como movimiento puro.
- **`permisos.test.cjs` volvió a exigir seis espacios de sangría**, como `monthly.cjs` en su día.
  Mismo arreglo: capturar la sangría y exigirla igual en el cierre.

El contrato entre el módulo y la página lo vigila `tests/modulo-anuncios.cjs`: compara las
exportaciones con lo que el `index.html` desestructura, las dependencias con lo que le pasa, y
comprueba que el código no quedó duplicado en los dos sitios, y `tests/core-identidad.cjs` hace lo
mismo con la capa compartida. Es la prueba que habría cazado sola
cada uno de los errores de las extracciones anteriores.

---

## Pendientes: por qué no se partió en tres, y por qué tampoco salió entero

Con la capa compartida fuera, el plan era partir Pendientes en tres PR: la fontanería de
sincronización, el modelo de tareas y el render. Medirlo lo desmintió.

- La **fontanería** son 47 funciones y 743 líneas, pero necesitan **65 nombres de fuera**: `tasks` 36
  veces, `completedTasks` 21, `taskTimer` 12. No es una capa debajo del modelo, es el mismo tejido.
- El **render** son 28 funciones y 1.483 líneas que necesitan 153 nombres, y **121 son del propio
  Pendientes**.

Así que se intentó entero, y ahí apareció el problema de fondo. Hasta aquí la medida se hacía con
expresiones regulares sobre el texto, y a esta escala eso no vale: buscar por prefijo cuenta de más
(`acrmAvisosTimer` lleva «timer» y es del ACRM) y de menos (`addPendingSubtask` no empieza por
«task»). De 497 candidatos por nombre, 176 eran dudosos. Por eso ahora hay un
[instrumento de verdad](herramientas/grafo-modulos.cjs): analiza el JavaScript con TypeScript y
construye el grafo de referencias del script en línea.

Lo que dice el grafo, y es el hallazgo principal de esta tanda:

| | |
|---|---|
| Declaraciones de nivel superior | 1.536 |
| Referencias entre ellas | 4.391 |
| Lo que alcanza cualquier módulo, sin cortar nada | **1.482 de 1.536** |

**No hay fronteras de módulo en el grafo.** Desde `utmModule` se llega al interior de Pendientes y
al revés, porque `render()`, `shell`, `header` y `state` son centros por los que todo pasa.

Cortando esos cuatro centros los módulos se separan, y entonces Pendientes alcanza 845
declaraciones. Pero **comparte 716 con Clientes y 716 con Gasto**, y ese número idéntico delata un
solo puente. Trazándolo:

```
clientesModule -> clientesArbolPanelHtml -> ensureGastoCargado -> loadGastoAlertas
  -> rerenderGasto -> updateSuiteNotificationsDom -> wireSuiteNotificationControls
  -> restorePendingTaskFromButton -> ... todo Pendientes
```

Es **la campana de avisos**: engancha un botón que restaura una tarea. Cualquier módulo que repinte
los avisos entra en Pendientes por ahí. Cortando esa sola arista, lo compartido con Clientes cae de
716 a 59.

Hay más puentes del mismo tipo, cada uno una línea concreta:

| Arista | Qué hace |
|---|---|
| `wireSuiteNotificationControls` → `restorePendingTaskFromButton` | la campana restaura una tarea |
| `initSharedPendingDb` → `acrmAvisosInstalar` | al abrir la base, Pendientes instala el vigilante del ACRM |
| `handleTaskModuleClick` → `tasksAgenteResolverPendiente` | un clic en una tarea entra en el adaptador del agente |
| `recoverSharedSession` → `signOutSuite` | la recuperación de sesión cierra la sesión de la Suite |

### Lo que esto significa para sacar Pendientes

Que **primero hay que cortar los puentes, y después mover**, no al revés. Mientras existan, ninguna
frontera automática es de fiar: con los centros cortados el grafo deja fuera `acrmAvisosInstalar`
—que Pendientes sí llama— y mete dentro `agenteEnviar` y `gastoAgenteInforme`, que son de Agentes IA
y de Gasto y solo aparecen ahí porque sus módulos vuelven a su propio código por `render()`. La
frontera gotea en las dos direcciones a la vez.

Cada puente se corta como se cortó el de Anuncios, donde `clientesArbolPanelHtml` leía `adsPayload`
y pasó a pedirlo por `LRAnuncios.payload()`: un PR pequeño, con una prueba que fija el contrato. Son
cuatro cambios de pocas líneas cada uno. Cuando estén hechos, la frontera de Pendientes se puede
calcular y el movimiento vuelve a ser mecánico.

### Cómo fueron los puentes, uno a uno

**El de la campana** salió como estaba previsto. La campana llamaba por su nombre a cuatro funciones
de Pendientes, y como Clientes y Gasto repintan los avisos al cargar su pacing, por ahí entraban en
todo el módulo. Ahora las pide por un registro en el que Pendientes se anuncia. Lo compartido con
Clientes bajó de 716 a 103 y con Gasto a 93.

**El del ACRM** arrastró más de lo esperado. `initSharedPendingDb` arrancaba en su `finally` el
resumen diario del agente y los avisos del ACRM: dos cosas que no son de Pendientes, puestas ahí
porque es el sitio donde ya hay sesión y el historial está en memoria. Con una lista de arranques en
la que cada módulo se apunta al lado de su código, el ACRM bajó de 115 a 35 y Agenda de 100 a 20.

**El de Agentes IA no era un puente**, y conviene dejarlo escrito para no volver a intentarlo. El
agente toca 182 nombres que solo son de Pendientes, desde 60 de sus funciones, en 329 aristas:
`tasksAgenteEjecutarExtendido` sola toca 76. Cortar la del clic habría movido el número del grafo
sin cambiar nada real.

---

## El agente y Pendientes: dos módulos, no uno

La pregunta que quedaba era si el agente y Pendientes son una pieza. La respuesta es que no, y el
propio código ya enseña la forma buena en dos sitios.

`AGENTE_PERFILES` es un registro, y cada módulo entra en él con tres funciones:

```js
tasks: { contexto: () => tasksAgenteInforme(), ejecutar: tasksAgenteEjecutar, etiqueta: tasksAgenteEtiqueta }
gasto: { contexto: () => gastoAgenteInforme(), ejecutar: gastoAgenteEjecutar, etiqueta: gastoAgenteEtiqueta }
acrm:  { contexto: () => acrmAgenteInforme(),  ejecutar: acrmAgenteEjecutar,  etiqueta: acrmAgenteEtiqueta }
```

O sea que el chat **ya habla con los módulos por un contrato**, no por sus nombres. Partiendo sus
declaraciones por lo que tocan fuera de sí mismas:

| | Declaraciones | Líneas |
|---|---|---|
| Núcleo del chat (genérico) | 69 | 872 |
| Adaptador a Pendientes | 19 | **946** |
| Adaptador de Gasto (`gastoAgente*`) | 5 | 155 |
| Adaptador del ACRM (`acrmAgente*`) | 9 | 424 |

El adaptador de Pendientes pesa más que el núcleo entero, y ahí estaba el malentendido: no es que
el agente dependa de Pendientes, es que **su adaptador estaba mal puesto y mal llamado**. Los de
Gasto y del ACRM se llaman `gastoAgente*` y `acrmAgente*` y viven con su módulo; el de Pendientes
se llamaba `agenteTablero`, `agenteEjecutar`, `agenteEtiquetaAccion` y vivía dentro del agente, así
que parecía parte de él.

Ocho de esas funciones **ya se renombraron a `tasksAgente*`**: las tres del contrato y cinco
ayudantes privados que nadie del núcleo llama. Al mover Pendientes se van con él, igual que las de
Gasto se irían con Gasto.

Las once restantes **se dejaron como estaban, a propósito**: el cronómetro (`agenteCronometro`,
`agenteTiempoHtml`) y el resumen diario (`agenteTrabajoDePersona`, `agenteCierreFilas` y compañía)
los llama el núcleo del chat, así que ponerles `tasksAgente*` diría una mentira sobre quién los
usa. Son de Pendientes en sustancia y viven en el núcleo: ese es un problema distinto, y el día que
Pendientes salga habrá que decidir si el núcleo los pide por el contrato o se quedan donde están.

Un aviso sobre la medida: para ver fronteras hay que cortar `render`, `shell`, `header` y `state`, y
al cortarlos un módulo pierde los caminos hacia su propio código cuando vuelve por `render()`. Eso
mete ruido en las dos direcciones. Aquí apareció clasificando como «de Pendientes» la variable
`agente`, que es del chat, y con ella media docena de funciones suyas (`agenteEnviar`,
`agenteDibujar`, `agenteAbrir`). Los números de arriba excluyen a mano el estado propio del chat;
sin esa corrección el adaptador salía de 28 declaraciones en vez de 19.

---

## Lo que esta auditoría no comprobó

- **No se midió en ejecución.** Todo el acoplamiento se midió leyendo el código: nombres definidos y
  nombres llamados. Una llamada armada como texto (`window['fmt'+'Number']`) no aparecería.
- **No se revisaron las Edge Functions.** Un módulo con agente —Pendientes, ACRM, Agenda— también
  depende de su función en `supabase/functions/`, y eso viaja aparte del navegador.
- **No se tocó una sola línea de código.** Este documento describe; no mueve nada.

---

## La primera tanda de Pendientes, ya fuera

Con los cuatro puentes cortados, se midió Pendientes de verdad. Dos correcciones a lo escrito más
arriba, porque la herramienta mentía:

**El tamaño estaba mal.** Las líneas que daba el grafo salían de cortar la cadena equivocada: sus
desplazamientos son del script extraído y se estaban aplicando al `index.html` entero. Decía 18
líneas donde `handleTaskModuleClick` tiene 363. Medido bien, Pendientes son **547 declaraciones y
7.993 líneas**, no las ~2.200 que figuraban antes.

**La frontera seguía goteando, por cuarta vez.** De las 618 que el grafo da como exclusivas, 71 no
son de Pendientes: 67 del chat del agente, 12 del ACRM y 6 de Gasto. Entran porque la puerta real
del chat es `render()`, que hay que cortar para ver fronteras; una vez cortada, el único camino que
queda hasta el chat pasa por Pendientes. Hay que quitarlas a mano, como ya hubo que hacer al medir
el adaptador.

Lo bueno: **solo necesita 25 nombres de fuera**, no los 65 y 153 que se midieron con la partición
anterior.

### Qué se movió

`src/modules/lista-pendientes/subtareas.js`: **95 declaraciones, 722 líneas** de código —841 con sus
comentarios—. Las subtareas: normalizarlas, mezclarlas cuando dos pestañas tocan la misma, sus
enlaces, sus marcas diarias y su casilla. No se editó una sola línea de ningún cuerpo; las 95 son
idénticas a como estaban.

Se eligió midiendo, no a ojo: partiendo de las puras de subtareas y siguiendo todo lo que
necesitan, el grupo se cierra solo. El `index.html` recupera **74 nombres** por desestructuración
—las otras 21 no las usa nadie de fuera— y ninguna llamada cambió de forma.

### Lo que no se pudo llevar, y por qué

| | Por qué se quedó |
|---|---|
| `findPendingTaskById` | Lee `tasks`, que **reescriben trece sitios de fuera**. Si `tasks` se mudara, esas trece asignaciones dejarían de verse desde dentro. Son 7 líneas; se quedó y entra inyectada. |
| `taskTimer` | `taskTombstones` escribe una **propiedad** suya, no la variable, así que va por referencia con su mismo nombre. |

Ese es el muro de verdad para lo que queda: unas ocho variables de módulo que Pendientes y el marco
de la Suite escriben los dos. `signOutSuite` pone `sharedPendingAvailable = false` y los
`sharedLive*` a null; la sincronización los escribe también. Mientras sigan siendo `let` sueltos,
lo que los toque no puede mudarse sin editar su cuerpo —y editar lo que se mueve ha sido, cada vez,
la señal de estar moviendo la pieza equivocada.

### Dónde queda

De las 547, salieron 95. Las 452 restantes siguen en el `index.html`, y 65 de ellas tocan ese
estado compartido.

### La segunda tanda, y por qué se eligió al revés

El candidato que parecía obvio —arrastrar y soltar— **no sirve**: `beginTaskPointerDrag` y sus dos
hermanas llaman a `render()`, y por ahí se alcanza la aplicación entera. Su cierre pide **859
nombres de fuera**. Cualquier grupo que repinte está atado al marco, no a Pendientes.

Así que la segunda tanda se eligió por lo contrario. En vez de partir de un tema, se marcó **todo
nombre que alguien reasigna en cualquier parte del script** —431 de ellos— y se movió solo lo que
no depende de ninguno:

`src/modules/lista-pendientes/formato.js`: **80 declaraciones, 650 líneas** de código. Dar formato a
un pendiente en Markdown, pintar el medidor de subtareas, repartir el tiempo de un día, decidir si
una tarea cae en un mes, armar el texto de un aviso de asignación.

**No recibe nada.** No lleva `configurar()` porque no hay nada que inyectar: su cierre no sale de
sí mismo. Si al añadir algo ahí hiciera falta un `configurar()`, es señal de que esa pieza toca
estado y va en otra tanda.

La guarda (`tests/pendientes-modulos.cjs`) está escrita para la lista, no para un módulo: la tercera
tanda solo tiene que añadirse a `TANDAS` y hereda las seis comprobaciones.

Y las pruebas que sacaban funciones del `index.html` por su nombre ahora leen la carpeta entera de
`lista-pendientes`. Son veintitantos archivos; se hizo de una vez para que la siguiente tanda no
vuelva a ponerlas rojas.

De las 547 declaraciones de Pendientes han salido **175**. Quedan 372.

### El estado de la sincronización, en un objeto

El muro que quedaba: ocho variables que escriben **los dos lados**. `signOutSuite` pone
`sharedPendingAvailable` en false y deja los `sharedLive*` en null; el código de sincronización de
Pendientes las escribe también. Mientras fueran `let` sueltos, nada que las tocara podía salir del
`index.html`: una copia inyectada se quedaría congelada en el valor que tenía al arrancar.

Ahora son un objeto, `sincro`, con los mismos ocho valores y nombres más cortos:

| Antes | Ahora |
|---|---|
| `sharedPendingAvailable` | `sincro.disponible` |
| `sharedLiveChannel` | `sincro.canal` |
| `sharedLiveReady` | `sincro.listo` |
| `sharedLiveSubscribed` | `sincro.suscrito` |
| `sharedLiveReconnectTimer` | `sincro.reconexionTimer` |
| `sharedPendingValidationTimer` | `sincro.validacionTimer` |
| `sharedPendingError` | `sincro.error` |
| `sharedPendingStatus` | `sincro.estado` |

Viaja por referencia, igual que `taskTimer` con el módulo de subtareas, así que los dos lados ven
lo que escribe el otro aunque uno de ellos viva en otro archivo.

**Cómo se hizo, que es lo que importa.** Son 109 sitios y el cambio se hizo con el AST, no con
expresiones regulares. El inventario previo comprobó las cuatro formas en que un renombrado
mecánico se rompe —una propiedad ajena con el mismo nombre, la forma abreviada `{x}`, una variable
local que tape a la de fuera, y el nombre dentro de un texto— y las cuatro dieron **cero**. Después
se comprobó la equivalencia: renombrando el archivo original por texto y comparando con el
resultado, **todo lo demás es idéntico**.

`tasks` y `completedTasks` **no** entraron aquí. Son 209 sitios y son el estado del tablero, no el
de la sincronización; van en su propio cambio.

Lo que esto desbloquea: las 65 declaraciones de Pendientes que tocaban este estado ya pueden
moverse sin editar su cuerpo.

### Tercera tanda: el cronómetro

`src/modules/lista-pendientes/cronometro.js`, global `LRPendientesCronometro`: **35 declaraciones,
581 líneas**. Arrancar y parar el tiempo de una tarea, repartirlo por persona y por día, fundir lo
que llega de otra pestaña con lo que hay aquí, y soltar un cronómetro colgado.

**Cómo se eligió, que es lo único que vale la pena contar.** Un filtro por el nombre no sirve, y es
la cuarta vez que se comprueba: «Timer» coge `acrmAvisosTimer` (del ACRM), `agenteResumenTimer`
(del agente) y `avisoDeshacerTimer` (del aviso de deshacer). Esos siete se quitaron a mano.

Después el grupo se cerró con dos cortes:

1. **Lo que repinta está atado al marco**, no a Pendientes. `applySharedTimerPayload` llama a
   `renderTasksIfActive`, `finishTaskTimerDurationEdit` a `tasksModule` y `updateTaskTimerDom` a
   `agenteUI`: se quedan.
2. **Lo que LEE un `let` que el index reasigna, se queda.** `taskByTimerId`,
   `localTaskIdForTimer` y `toggleTaskTimer` leen `tasks`; `publishSharedTimerState` lee
   `sharedPendingApplying`. Una copia inyectada de un `let` vivo se congela en el valor que tenía
   al arrancar, y **ese fallo no lo caza ninguna prueba de texto**. Es el corte que importa.

Lo que recibe por `configurar()` son nueve nombres: **ocho funciones y un `const` de arranque**
(`pendingSyncSourceId`). Ninguno es un `let` vivo, a propósito.

| | antes | ahora |
|---|---|---|
| declaraciones de Pendientes en el index | 372 | **337** |
| fuera, en `src/modules/lista-pendientes` | 175 | **210** |

**Nota honesta:** esta tanda **no necesitó el objeto `sincro`**. La única pieza del grupo que lo
leía, `publishSharedTimerState`, se quedó en el index por leer `sharedPendingApplying`. El `sincro`
desbloquea otras tandas, no esta.

### Cuarta tanda: las operaciones sobre subtareas

`src/modules/lista-pendientes/operaciones.js`, global `LRPendientesOperaciones`:
**33 declaraciones, 685 líneas**. Añadir, borrar, renombrar, mover, marcar y reordenar las
subtareas de un pendiente, más el emparejado con el tablero.

Se cerró con los dos cortes de la tercera. **Repinta → se queda**: `openSubtaskOwnerSelect`,
`applySubtaskBoardSync`, `openSubtaskSyncSelect`, `finishInlineSubtaskEdit` y
`beginSubtaskPointerDrag`, todas por llamar a `tasksModule`. **Lee un `let` vivo → se queda**:
`resetDailySubtasks` y `findSyncedSubtaskPartner`, por leer `tasks`. Recibe 16 nombres: 14
funciones y 2 `const` de arranque.

### Cómo resuelven los módulos los nombres que no declaran

Esta tanda dejó claro algo que conviene escribir, porque parece un fallo y no lo es.

`operaciones.js` usa **35 nombres que no declara ni recibe**: `findPendingTaskById`, `taskId`,
`pendingSubtasks`, `TASK_SUBTASKS_INDEX`… No es un descuido, y no es nuevo: `cronometro.js` usa
`taskTimer` **132 veces** sin declararlo, y `formato.js` tiene 40 nombres así. Los tres llevan
meses funcionando en producción.

Funciona porque **las declaraciones de nivel superior del script en línea están en el ámbito léxico
global**, y cualquier otro script las alcanza. Los módulos se cargan antes que el script en línea,
pero sus funciones solo se *ejecutan* después, cuando ya está todo declarado. Los nombres libres se
resuelven **al llamar, no al cargar**.

De ahí sale la regla de cuándo hace falta `configurar()` y cuándo no:

| | |
|---|---|
| una **función** o un **`const`** del script en línea | se alcanza sola, no hace falta inyectarla |
| un **`let` que alguien reasigna** | hay que dejarlo fuera: una copia se congela |
| un **objeto** cuyo contenido cambia | se inyecta y viaja por referencia (`taskTimer`, `sincro`) |

Lo que se inyecta de verdad son las piezas que el módulo necesita **poder sustituir**, para que las
pruebas puedan ponerles una marca y ver si se encienden.

`herramientas/nombres-libres.cjs` lista los nombres libres de un módulo:

```sh
node herramientas/nombres-libres.cjs src/modules/lista-pendientes/operaciones.js
```

| | antes | ahora |
|---|---|---|
| declaraciones de Pendientes en el index | 337 | **304** |
| fuera, en `src/modules/lista-pendientes` | 210 | **243** |

### Dónde va la llamada a `configurar()`, y por qué tumbó el sitio

El 17 de diciembre de 2025 la cuarta tanda dejó `suite.limaretail.com` **sin cargar**. Vale la pena
contarlo entero porque el fallo es fácil de repetir.

La llamada `window.LRPendientesOperaciones.configurar({...})` se puso junto a las otras dos, sobre
la línea 16336. Pero dos de los dieciséis nombres que pasa, `SUBTASK_SYNC_FIELDS` y
`TASK_UPDATED_AT_INDEX`, son **`const` declarados más abajo** (líneas 20975 y 21858). Un `const` no
se iza: al evaluar el objeto saltó `Cannot access 'SUBTASK_SYNC_FIELDS' before initialization`, **el
script en línea murió ahí**, y nada declarado después llegó a existir. La pantalla quedó en «LR
Suite no pudo cargar».

Lo que engaña es que **las funciones sí se izan**. Catorce de los dieciséis nombres eran funciones y
no daban el menor problema, así que el patrón parecía seguro.

**La regla:** la llamada a `configurar()` va **después** de la última declaración `const`/`let` que
le pasa, no junto a las demás por simetría. Si el módulo solo recibe funciones, da igual dónde esté.

**Por qué no lo cazó nada.** Las pruebas de estos módulos son de texto y el orden de declaración no
se ve ahí. En el navegador sí se veía: el error salía en la consola al primer cargue. No se miró la
consola de la copia local de esa tanda —en las tres anteriores sí—, y la comprobación en producción
lo tapó porque se llamó a `configurar()` a mano antes de leer la consola, así que la inyección
parecía viva cuando nunca había prendido al cargar.

`tests/pendientes-modulos.cjs` ahora comprueba este orden para cada tanda, saltándose las funciones
porque esas sí se izan. La mordida es poner la llamada donde estaba.

### El tablero, en un objeto

Después de cuatro tandas, lo que quedaba en el `index.html` ya no se podía partir por temas: se midió
el adaptador del agente (`tasksAgente*`) y **siete de sus ocho piezas leen `tasks` o tocan el
marco**; los grupos pequeños que sí cerraban daban 12 o 13 líneas por inyección, más cableado que
código. El muro era siempre el mismo.

**54 declaraciones y 1.447 líneas estaban bloqueadas por `tasks` y `completedTasks` y por nada más.**
Así que pasan a un objeto, igual que las ocho de la sincronización en su día:

| Antes | Ahora |
|---|---|
| `tasks` | `tablero.tareas` |
| `completedTasks` | `tablero.completadas` |

Una referencia tomada antes ve hasta **la reasignación del array entero** (`tablero.tareas = []`),
que es justo lo que un `let` nunca pudo hacer y lo que bloqueaba esas 54.

**Aquí había tres formas, no una**, y por eso el cambio se hizo con el AST:

| | |
|---|---|
| el uso normal, 186 sitios | `tasks.find(…)` → `tablero.tareas.find(…)` |
| la forma abreviada, 6 sitios | `{tasks,}` → `{tasks: tablero.tareas,}` |
| la declaración, 2 | se borran, las sustituye el objeto |

Y **dos que no se tocan**: una propiedad ajena con el mismo nombre (42) y el nombre dentro de un
texto (29). Esto último importa: **`state.active === "tasks"` es el identificador del módulo, no
esta variable.** Son cosas distintas con el mismo nombre, y un renombrado por texto se las come —se
comprobó: destroza `"lr-suite-standalone-tasks-v4"` y `id: "tasks"`.

Las seis formas abreviadas conservan su clave a propósito: arman cargas que se **guardan y se
comparan fuera**, así que si la clave pasara a `tareas` las copias viejas dejarían de leerse.

**Cómo se comprobó que el cambio es solo un renombrado:** deshaciéndolo. Se aplicó la transformación
inversa al resultado y **devuelve el original byte a byte**.

**Un aviso que dejó esta tanda:** ya existe otro `tablero`, local, dentro del ACRM. Hoy no convive
con ningún `tablero.tareas`, pero si alguien mete código de Pendientes ahí dentro leería el objeto
equivocado **y no fallaría nada**: devolvería datos de otra cosa. `tests/estado-tablero.cjs` lo
vigila.

#### Las pruebas y el alias

Veintiocho pruebas montan funciones en una caja y le daban `tasks` y `completedTasks` sueltos.
`tests/pendientes/tablero-de-prueba.mjs` le pone al contexto un `tablero` que es un **alias vivo**
del mismo almacenamiento —con getters y setters, así que una escritura por cualquiera de los dos
nombres la ve el otro, también al reasignar—. No es un parche para que pasen: es exactamente la
relación que hay en producción, donde `tablero.tareas` **es** la lista, no una copia. Las
aserciones siguen hablando de `tasks`, que es como se lee en la hoja y en el resto del proyecto.

Cuatro pruebas más sí se cambiaron de verdad, porque afirmaban sobre el texto del código:
`codigo-muerto.mjs`, `egress-sondeo.mjs`, `regresar-no-resucita.mjs` y la del calendario.

### El tercer corte: lo que una declaración ES

Las cinco primeras tandas se cerraron con dos cortes, y los dos miran lo que una declaración **lee**:
lo que repinta está atado al marco, y lo que lee un `let` que el index reasigna se queda. La sexta
necesitó un tercero, que mira lo que una declaración **es**:

> Un `let` que alguien reasigna **no puede salir** si el index lo recupera por desestructuración.

El index hace `const {x} = window.LRModulo`, y eso es una **foto**. Si el módulo reasigna su `x`, el
index sigue viendo la de antes. No falla nada: enseña datos viejos.

Ese corte cambia las conclusiones, y por eso importa medirlo antes de elegir:

| candidato | decl | líneas | inyecta | proporción | se congelarían |
|---|---|---|---|---|---|
| la pantalla de agentes | 80 | 1.728 | 10 | **173** | **39** ✗ |
| WhatsApp del agente | 73 | 1.207 | 23 | 52 | **23** ✗ |
| **el cerebro del agente** | **71** | **1.270** | **36** | **35** | **0** ✓ |
| lo que toca el tablero | 39 | 979 | 49 | 20 | 0 |

La pantalla de agentes parecía la mejor extracción del proyecto —1.728 líneas por solo diez
inyecciones— y está descartada: 39 de sus declaraciones son `let` de estado. Es el mismo muro que
`sincro` y `tablero`, una planta más arriba, y se quita igual: agrupándolos en un objeto.

`herramientas/` no tiene aún esta medida; vive en los scripts de la sesión (`cerrar6.cjs`,
`peligro.cjs`). Antes de elegir una tanda, hay que correrla.

### La sexta tanda: el cerebro del agente

`src/modules/lista-pendientes/agente-nucleo.js`, global `LRPendientesAgente`: **71 declaraciones,
1.270 líneas**, cuerpos intactos. Lo que entiende una orden, la ejecuta sobre los pendientes, arma
el resumen diario y redacta el cierre.

**La hizo posible la quinta.** El adaptador de Pendientes (`tasksAgente*`) estaba bloqueado porque
siete de sus ocho piezas leían `tasks`. Con el tablero en un objeto, sale entero. Comprobado en el
navegador: se mete una tarea en el `tablero` del index y `tasksAgenteGrupos()` del módulo la ve,
también después de reasignar el array entero.

Se quedaron en el index `agenteAbrir`, `agenteDibujar`, `agenteEnviar`, `agenteResolver`,
`agenteTurno`, `agenteIrAlAviso` y `agenteSincronizarDock`: son el dock y el marco.

#### Dos fallos que cazaron las pruebas, no yo

**Uno: hay dependencias de CARGA, no solo de llamada.** El módulo arma `AGENTE_PERFILES` al cargar
el archivo, y ahí dentro lee `LRPendientesCatalogo.consultas`. Puse su etiqueta `<script>` con las
otras cuatro tandas, por simetría, y reventaba al arrancar. Va **después** de `agente-catalogo.js`,
con el comentario que lo explica y una guarda para que nadie la suba.

Esto rompe la regla que valía hasta ahora —«los nombres libres se resuelven al llamar, no al
cargar»—. Vale para lo que está **dentro de una función**. Lo que está en el cuerpo del módulo, como
el inicializador de un `const`, corre al cargar el archivo.

**Dos, y es el peor: la herramienta no ve las llamadas sueltas.** El grafo mira las referencias
**dentro de otras declaraciones**. La línea `alAbrirBaseCompartida(() => agenteResumenDiarioInstalar())`
es una sentencia de nivel superior, no está dentro de ninguna declaración, y no la vio. El nombre se
fue sin que nadie lo recuperara. **No falla al cargar**: falla el día que alguien entra y se abre la
base compartida.

La guarda nueva ata el otro lado, que es el que no se puede olvidar: *todo lo que el index sigue
llamando, lo tiene que recuperar*. Cubre las cinco tandas, no solo esta.

### La pantalla de agentes, en un objeto

Tercera vez que se hace el mismo movimiento, y ya es un patrón con nombre: **el estado que escriben
los dos lados vive en un objeto, no en variables sueltas**. Primero `sincro` (ocho), luego `tablero`
(dos), ahora `panelAgentes` (**41**).

Lo que lo pide es siempre el mismo corte, el tercero: un `let` que alguien reasigna no puede salir
si el index lo recupera por desestructuración. La pantalla de agentes son **1.728 líneas que salen
por solo diez inyecciones** —la mejor proporción medida del proyecto— y estaban presas de estas 41.

Fue el caso más limpio de los tres: **0** formas abreviadas, **0** propiedades ajenas con el mismo
nombre, **0** claves de objeto, **0** locales que tapen, **0** menciones dentro de textos. Solo usos,
411 de ellos.

**Dos cosas que este tenía y el tablero no:**

**Los 41 no estaban juntos.** Entre ellos viven las constantes `AGENTES_*`, que se quedan donde
estaban porque son valores de arranque, no estado. Así que se borra cada declaración por su cuenta y
el objeto ocupa el sitio de la primera. Eso **las sube a todas**, y por eso hay que comprobar antes
que ningún valor inicial nombre nada: si uno llamara a algo declarado más abajo, al subir
reventaría. El transformador lo comprueba y se niega si no se cumple.

**Cada uno llevaba su valor y su comentario**, y los dos se conservan.

**Cómo se comprobó que es solo un renombrado**, ya que deshacerlo no sirve cuando se mueven líneas:
la cuenta tiene que cuadrar exacta. 648 menciones `agentes[A-Z]` en `main`, 196 después —las
funciones, que no se tocan— y las **452 que faltan son 411 usos + 41 declaraciones**. Más: cero
comentarios perdidos y los 41 valores iniciales idénticos.

**Qué desbloquea.** Con esto, la pantalla de agentes y su sección de WhatsApp pueden salir. Son las
dos extracciones más grandes que quedan en el proyecto.

### La pantalla de agentes sale: 1.777 líneas

La extracción más grande del proyecto, y la que llevaba más tiempo bloqueada. Son **43 declaraciones
y 1.777 líneas** a `src/modules/lista-pendientes/agentes-pantalla.js`, con los cuerpos intactos: todo
lo que dibuja la pantalla —la lista, la ficha, los permisos, los recursos, el gasto, y la sección
entera de WhatsApp—.

**La hizo posible la tanda anterior.** Hasta que los 41 `let agentes*` pasaron a ser `panelAgentes`,
esto no podía salir, por el tercer corte. Agrupar el estado primero y extraer después es el camino, y
ya van dos veces: `tablero` abrió el cerebro del agente, `panelAgentes` abre esto.

**La frontera se cortó sola**, y conviene ver dónde: fuera quedaron las trece que **cargan y
guardan** (`agentesCargar`, `agentesEscribir`, `agentesCargarFicha`, `agentesFichaHtml`…), porque
llaman a `render`. Dentro quedó solo el dibujo. Nadie decidió ese reparto: salió de aplicar los tres
cortes. Cuando la frontera aparece sola así, suele ser la buena.

**Diez de las 43 no se recuperan en el `index.html`**, y está bien: son las que solo se llaman desde
dentro del módulo (`agentesFilaHtml`, `agentesRayitaHtml`, `agentesWaCuentas`…). La guarda de
huérfanos no las marca porque el index no las nombra. Un módulo con interior propio es mejor módulo:
expone 44 nombres y solo 33 cruzan la frontera.

**Las herramientas, por fin dentro del repositorio.** `herramientas/cerrar-grupo.cjs` aplica los tres
cortes y dice el precio de una tanda; `herramientas/sacar-modulo.cjs` mueve los cuerpos sin tocarlos.
Vivían en scripts de sesión y **se perdieron dos veces**; este documento ya las daba por existentes.

**Qué queda, medido sobre `776b766`.** La sección de WhatsApp ya no existe como candidata: se
absorbió entera en esta tanda, porque dibujar la pantalla y dibujar su WhatsApp resultaron ser lo
mismo. Lo que queda, por orden de lo que se gana:

| candidato | decl | líneas | inyecta | proporción | bloquean |
|---|---|---|---|---|---|
| ACRM | 142 | **2.887** | 55 | 52 | **3** |
| gasto | 77 | 1.443 | 20 | 72 | 12 |
| clientes | 28 | 276 | 5 | 55 | 9 |

El ACRM es el doble de grande que lo que acaba de salir, y lo bloquean **solo tres** `let`:
`acrmLeadsEspera`, `acrmCotArchivoPara` y `acrmFichaAuto`. Tres líneas de trabajo para abrir 2.887.
El gasto pide agrupar doce, y son doce que piden un objeto a gritos: `gastoDatos`, `gastoCargado`,
`gastoCargando`, `gastoError`, `gastoMes`…

### El pacing de gasto, en un objeto — y el agrupador se vuelve herramienta

Cuarta vez que se agrupa estado: `sincro` (8), `tablero` (2), `panelAgentes` (41) y ahora
`panelGasto` (**12**). A la cuarta, el transformador pasa a ser del repositorio:
**`herramientas/agrupar-estado.cjs`**.

```sh
node herramientas/agrupar-estado.cjs gasto panelGasto --probar
```

Comprueba con el AST todo lo que un renombrado a secas rompería —formas abreviadas, claves de
objeto, propiedades ajenas, locales que tapen, menciones dentro de textos— y **se niega a seguir** si
lo encuentra. También si algún valor inicial no es literal, porque juntarlos los sube a todos y uno
que nombrara algo de más abajo reventaría al subir.

El gasto fue el caso más limpio de los cuatro: **0** de todo lo anterior, 64 usos y nada más.

**Dos cosas que la herramienta aprendió al escribirse, cada una con su prueba:**

**La sangría.** El bloque se pone donde estaba la primera declaración, y esa línea *ya tiene* su
sangría: volver a ponérsela deja el objeto con doce espacios. Pasó con `tablero` en la quinta tanda y
**volvió a pasar aquí**, así que ahora la herramienta lo comprueba antes de terminar y se niega si
está torcida.

**Los rótulos de sección.** El comentario de cada variable viaja con su campo —si se queda atrás,
explica una variable que ya no está ahí—. Pero `// ── Pacing de gasto por canal y día ──` describe el
código que viene, no la variable. Llevárselo deja la sección sin título y mete en el objeto un
comentario que no es suyo. Ahora, un bloque que lleve un rótulo **se queda donde está**.

Las dos salieron de mirar el resultado, no de pensarlo antes. Por eso conviene leer siempre el objeto
que queda.

### El ACRM, en un objeto: la agrupación más barata abre la extracción más grande

Quinta agrupación: `sincro` (8), `tablero` (2), `panelAgentes` (41), `panelGasto` (12) y ahora
**`panelAcrm` (8)**. Solo **24 usos**, la más barata de las cinco. Y lo que abre es el trozo más
grande que queda en el `index.html`: **2.879 líneas**.

**Medido antes y después**, que es lo que convierte esto en un hecho y no en una intención: los que se
congelarían pasan de **3 a 0**.

```sh
node herramientas/cerrar-grupo.cjs '^acrm'   # SE CONGELARÍAN: 3  ->  0
```

**Tres de los ocho no guardan datos, y eso cambia lo que está en juego.** Son un temporizador
(`avisosTimer`), una suscripción de push a medio hacer (`pushEnCurso`) y el vigía de la bandeja
(`waVigia`). Congelar una de esas no enseña cifras viejas: deja un temporizador huérfano corriendo, o
le pide al navegador una segunda suscripción que deja muerta la primera —y entonces cada lead sale a
buscar una dirección que ya no existe—. El propio comentario del código lo advertía desde antes.

Por eso esos tres llevaban comentarios largos explicando por qué existen. Viajan con su campo, y hay
una prueba que lo ata: si se quedaran atrás, explicarían una variable que ya no está ahí.

**Dónde queda el proyecto.** Seis módulos fuera y cinco objetos de estado. El `index.html` pasó de
~37.900 a ~36.100 líneas, y la única pieza grande que sigue dentro es el ACRM, ahora ya desbloqueado.

### La bandeja de WhatsApp del CRM: partir por donde el código ya estaba partido

41 declaraciones y 918 líneas a `src/modules/prospeccion/acrm-whatsapp.js`. La lista de
conversaciones, el chat, los adjuntos, las notas, los vistos y los envíos masivos.

**Por qué solo WhatsApp y no el ACRM entero.** El número grande decía 2.879 líneas, y la tentación
era partirlo en dos mitades. Medirlo dijo otra cosa:

| trozo | decl | líneas | inyecta | proporción | expulsadas |
|---|---|---|---|---|---|
| ACRM entero | 134 | 2.879 | 56 | 51 | 12 |
| **solo WhatsApp** | 41 | **918** | **16** | **57** | **0** |
| solo cotizaciones | 14 | 318 | 11 | 29 | 1 |
| solo leads | 18 | 524 | **41** | **13** | 6 |

Lo que arrastraba la proporción del conjunto era **la parte de leads**: 524 líneas por 41
inyecciones, la peor cifra del proyecto. Está genuinamente enredada con el marco y **no debe salir**.
WhatsApp, en cambio, sale con mejor proporción que el ACRM entero y con **cero declaraciones
expulsadas**: un bloque que no toca el marco por ningún lado.

La lección: **partir por la mitad habría sido peor que partir por donde el código ya estaba
partido**. Y eso solo se ve midiendo los trozos por separado, no el conjunto.

**Dos estilos en la casa, y uno es inmune al tercer corte.** Los cinco módulos de Pendientes se
recuperan por desestructuración —`const {x} = window.LRModulo`— y por eso ningún sitio de llamada
cambia. Los nueve del ACRM se llaman directo: `window.LRACRMLeads.x(...)`, 54 veces. Este módulo se
cableó con el primer estilo, porque son 22 sitios de llamada que así no se tocan.

Pero conviene saber esto: **el estilo del ACRM no tiene el problema del tercer corte**. Leer
`window.LRACRMWhatsApp.x` cada vez lee el objeto vivo, así que un «let» reasignado nunca se congela.
La desestructuración es una foto; el acceso directo, no. Aquí da igual —el grupo no se lleva ningún
«let» vivo—, pero para una tanda futura puede ser la diferencia entre poder sacar algo y no poder.

**La guarda de huérfanos ya no es solo de Pendientes.** `tests/pendientes-modulos.cjs` heredaba sus
seis comprobaciones a cualquier tanda de su lista, pero tenía la carpeta fija. Ahora cada entrada dice
la suya, y este módulo entra con los otros cinco.

### La agenda, en un objeto: lo que importa no es si el valor es literal

Sexta agrupación: `sincro` (8), `tablero` (2), `panelAgentes` (41), `panelGasto` (12), `panelAcrm` (8)
y **`panelAgenda` (21)**. Catorce de las veintiuna bloqueaban la agenda; medido antes y después, los
que se congelarían pasan de **14 a 0**. Lo que abre son **947 líneas por solo diez inyecciones**: 95
líneas por inyección, **la mejor proporción medida del proyecto**.

**La herramienta se negó a empezar, y tenía media razón.** Uno de los 21 arranca con `localDayKey()`,
que no es un literal. La comprobación decía: «si el valor inicial no es literal, no sigo», porque
juntar las variables las sube a todas al sitio de la primera y un valor que nombre algo declarado más
abajo revienta al subir.

Pero lo que importa no es si el valor es literal. Es **dónde está declarado lo que nombra**:

- `localDayKey` se recupera de `src/core/fechas.js` **16.000 líneas más arriba** → seguro
- una **función declarada** se iza, así que vale desde cualquier sitio → seguro
- un `const` o un `let` declarado **por debajo** del sitio del objeto → eso sí revienta

Ahora la herramienta mira eso. Y la guarda ata que la desestructuración de `fechas.js` siga estando
por encima del objeto: si alguien la mueve, el calendario abriría en una fecha vacía y nadie más lo
avisaría.

**Tres casos que un renombrado por texto habría destrozado**, y que el AST dejó en paz:
`boton.dataset.agendaVista` y `campo.dataset.agendaAlta` son atributos del DOM
(`data-agenda-vista`), e `id="agendaFuente"` es el id de un `<select>`. Ninguno es la variable. Hay
una prueba para los tres, porque es exactamente lo que pasó con `tasks` en la quinta tanda —y allí
costó descubrirlo—.

### La agenda sale: la mejor proporción, y el punto ciego que mordió

41 declaraciones y 1.028 líneas a `src/modules/agenda/pantalla.js`. El calendario, los chats del
asistente de WhatsApp, el panel de estándares y el alta. **95 líneas por inyección**: la mejor
proporción de todas las extracciones. El `index.html` baja de 35.200 a 34.266 líneas.

Tres `agenda*` se quedaron, y la tercera enseña algo:

| se queda | por qué |
|---|---|
| `agendaModule` | es el marco de la pantalla |
| `agendaRerender` | repinta: lee `state.active`, que es del marco |
| `agendarVolcadoDeSesion` | **no es la agenda**: es «agendar» un volcado de la sesión |

La herramienta expulsó la tercera sola, al ver que nada del grupo la nombra. Un prefijo no es una
familia, y conviene que quien decide el grupo no se fíe del prefijo.

**El punto ciego, que estaba documentado y esta vez mordió.** `cerrar-grupo.cjs` dijo «el index
recupera 11», y eran **15**. El grafo va de declaración a lo que esa declaración nombra, así que no ve
una sentencia suelta de nivel superior. Y el `configurar()` de los módulos vecinos es justo eso: el
index les pasa nombres como **propiedad abreviada**, el nombre solo en su línea con una coma.

Cuatro se escapaban por ahí:

- `agentes-pantalla.js` recibe `agendaTexto` y `agendaBadgeVeredicto`
- `acrm-whatsapp.js` recibe `agendaHora` y `agendaDesdeAhora`

Un módulo al que le llega `undefined` **no se queja al cargar**: se queja el día que dibuja. Arreglado
en los dos sitios —la herramienta y la guarda de huérfanos, que solo buscaba llamadas `nombre(`—. Con
la guarda ampliada aparecieron dos que yo ya había dado por buenos.

**Y una pieza del lenguaje que conviene tener clara.** Los módulos usan `escapeHtml` sin recibirlo y
sin que exista `window.escapeHtml`. No es un descuido: un `const` de nivel superior en un **script
clásico** vive en el ámbito léxico global, que **todos los archivos comparten**. Por eso
`typeof escapeHtml` es `function` desde cualquier módulo aunque no cuelgue de `window`, y por eso no
cuenta como inyección. Node no tiene ese ámbito compartido, así que una prueba que importe un módulo
tiene que ponérselo a mano.

### El gasto sale: la mayor, y el segundo corte en acción

65 declaraciones y **1.529 líneas** a `src/modules/alertas-gasto/gasto-panel.js`: el pacing por marca
y por canal, los presupuestos, el informe del agente, las notificaciones de salto y el detalle de
cuenta. **La extracción más grande del proyecto.** El `index.html` baja de 34.267 a 32.765 líneas.

La hizo posible agrupar `panelGasto` en su día: doce variables que abrieron mil quinientas líneas.

**Dos se quedaron, y la primera es el segundo corte de manual:**

- **`gastoMarcaArchivada`** lee `clientesArchivadas`, un `let` que el index reasigna tres veces.
  Saliendo con el módulo, la copia se congelaría y el panel creería que no hay ninguna marca
  archivada. No fallaría nada: **enseñaría datos viejos**. Se queda fuera y se le pasa por
  `configurar()`, para que cada llamada lea el valor de verdad.
  *(Esto fue verdad hasta la cuadragésima tanda, donde `clientesArchivadas` ya no existía y la
  función pudo salir. Se deja escrito como estaba porque explica por qué entonces no salió.)*
- **`gastoModule`** es el marco; llama a render.

**La guarda cerró otro hueco, y esta vez lo buscó una mordida.** La comprobación de orden miraba la
lista de `inyecta` de la propia guarda, no lo que el `configurar()` pasa de verdad; y tiene que dar
por buenos los nombres que no se declaran en el script, porque `escapeHtml` y los suyos viven en el
ámbito léxico global. Así que **añadir una dependencia y olvidarse de declararla no lo veía nadie**, y
eso es un ReferenceError que mata el script entero al cargar.

Ahora hay una prueba que ata que **la llamada real y la lista de la guarda digan lo mismo**. Si no
coinciden, o falta una declaración o la lista se quedó vieja, y las dos cosas hay que verlas.

### Lo financiero, en un objeto: cuidado con lo que solo se parece

Séptima agrupación: `sincro` (8), `tablero` (2), `panelAgentes` (41), `panelGasto` (12), `panelAcrm`
(8), `panelAgenda` (21) y **`panelFinancial` (9)**. Las nueve bloqueaban la salida; medido antes y
después, los que se congelarían pasan de **9 a 0**. Lo que abre son **598 líneas por nueve
inyecciones**.

**Dos cosas que un renombrado por texto habría roto.** La primera es la que hay que mirar siempre:

- **`LRFinancialSources`** es el módulo de `src/modules`, y solo se parece a la variable
  `financialSources`. Sigue con sus cuatro usos intactos. Hay una prueba que lo ata por la llamada a
  `overlay`, donde conviven en la misma línea el módulo sin tocar y la variable renombrada —si alguien
  rompe una de las dos, esa línea lo dice—.
- El **comentario de `metaAdsPayload`** vivía entre dos declaraciones del grupo sin ser de ninguna.
  Se queda con su variable. Es la misma trampa del rótulo de la novena tanda, y por eso hay prueba.

**Lo que enseña, ya con siete hechas:** el riesgo de estas tandas no está en las variables que se
mueven, sino en **lo que comparte prefijo sin ser de la familia**. Van cuatro casos —`tasks`, los
`dataset` de la agenda, el id del `<select>`, y ahora un módulo entero—, y los cuatro los salvó mirar
el AST en vez del texto, más una prueba que deja dicho por qué ese caso no es lo que parece.

### El panel de pérdidas y ganancias sale: una raíz y su cascada

17 declaraciones y **606 líneas** a `src/modules/estado-perdidas-ganancias/financial-panel.js`: el
estado de cuenta, los gráficos, la tabla de ventas, las métricas, la vista mensual y el aviso de
sincronización. El `index.html` baja de 32.767 a 32.184 líneas.

> **Caducado desde la tanda 49.** Lo de abajo fue cierto hasta que el análisis de palabras clave se
> fue a su módulo y `keywordsModel` se convirtió en `panelKeywords.model`, un `const` que se muta.
> Las ocho salieron en la tanda 49 y hoy no queda ninguna `financial*` en el index.

**Ocho `financial*` se quedaron, y la raíz es una sola.** `financialModel` lee `keywordsModel`, un
`let` que el index reasigna en dos sitios. Saliendo con el módulo, la copia se congelaría y el panel
calcularía con la inversión de Google de antes: no fallaría nada, **daría cifras viejas**.

De ahí cae el resto **en cascada**: `financialPeriod` llama a `financialModel`,
`financialIndicatorRows` llama a `financialPeriod`, y `financialModule` es además el marco. Por eso
`financialIndicatorRows` aparece entre lo que llega por `configurar()`: se queda fuera y se le pasa.

Conviene verlo así, porque el segundo corte casi nunca afecta a una sola declaración. **Un `let` vivo
ancla todo lo que lo alcanza por llamada**, y eso es lo que decide el tamaño real de una extracción.

**Dos vecinos que se parecen, en la misma carpeta.** `financial-sources.js` exporta
`LRFinancialSources` y dice de dónde sale cada cifra de inversión; este es `LRFinancialPanel` y
dibuja. Por eso el global lleva «Panel»: dos nombres que solo se distinguen por un sufijo son una
trampa para quien lea esto dentro de un año.

Uno de los cuatro usos de `LRFinancialSources` viajó con la función que lo hace: el index tiene tres y
el módulo uno. El módulo lo alcanza porque es una propiedad de `window` —no un `const` léxico como
`escapeHtml`— y porque lo usa dentro de una función, no al cargar.

**Y eso lo encontró una guarda escrita la tanda anterior.** La que cuenta los usos de
`LRFinancialSources` avisó en cuanto el total del index bajó de 4 a 3. Ahora cuenta los dos archivos,
porque lo que importa no es dónde están, sino que no se pierda ninguno. Una guarda que solo mira un
archivo caduca en cuanto ese archivo se parte.

### Los clientes, en un objeto: dónde va el objeto también importa

Las nueve `let clientes*` pasan a ser campos de `panelClientes`, con **63 usos** reescritos. La
aritmética cuadra exacta: 155 apariciones menos 72 son 83, y esas 72 son 63 usos más 9 declaraciones.

Esto desbloquea **437 líneas por ocho inyecciones** —55 por inyección, la mejor proporción que queda—.
Y **paga dos veces**: `clientesArchivadas` es también el `let` que obligó a `gastoMarcaArchivada` a
quedarse en el index cuando salió el panel del gasto. Agrupado, esa huérfana ya puede salir.

**El caso que define la tanda es dónde va el objeto.** Hasta ahora las ocho agrupaciones lo han puesto
en el hueco de la primera declaración del grupo, y ha dado igual. Aquí no: `archivadas` arranca con
`CLIENTES_ARCHIVADAS_INICIALES.slice()`, y ese `const` vive **en medio** del grupo.

```
16559  let clientesDriveLinks = {};          <- el hueco de la primera
16560  let clientesIngresos = [];
...
16568  const CLIENTES_ARCHIVADAS_INICIALES = [...];
16569  let clientesArchivadas = CLIENTES_ARCHIVADAS_INICIALES.slice();
```

Juntar las nueve arriba habría subido el objeto **nueve líneas por encima** del `const`. Y un `const`
no se iza: «Cannot access before initialization» al cargar, con el script entero muerto. No es un
fallo sutil de los que enseñan datos viejos — es la Suite en blanco.

**`agrupar-estado.cjs` se negó a empezar, y esta vez tenía toda la razón.** Es la comprobación que se
corrigió en la duodécima tanda, cuando era demasiado tosca y rechazaba `localDayKey()` por no ser
literal. Ahora pregunta lo que hay que preguntar —¿está declarado antes del sitio donde va el objeto?—
y acertó.

Así que en vez de rodearla, se le enseña a elegir el sitio: la bandera **`--en <nombre>`** pone el
objeto en el hueco de la declaración que se diga. Aquí va en el de `clientesArchivadas`, una línea por
debajo del `const`. **Sin la bandera sigue negándose**, que es lo correcto: quien venga detrás debe
toparse con la negativa y decidir, no heredar un atajo.

La guarda lo ata con una comprobación que no es de estilo: que `panelClientes` siga **por debajo** de
`CLIENTES_ARCHIVADAS_INICIALES`.

**Dos vecinas que solo se parecen.** `clienteIngresoSeleccionado` va en **singular** y no es del grupo;
`clientesAbiertas` va en plural pero tampoco lo es —es un `Set` que se declara en otro sitio y se usa
con spread, `[...clientesAbiertas]`—. Ese spread es justo lo que engaña a un buscar-y-reemplazar hecho
con prisa, y de hecho engañó a mi propio comparador: `...clientesArchivadas` contiene
`.clientesArchivadas`, así que mi regex de puntos lo contó como una propiedad ajena perdida. Era el
spread. **Tercera vez que un falso positivo sale de mi comparador y no del código**; la lección es no
escribir una regex de punto que pueda casar dentro de unos puntos suspensivos.

### La pantalla de clientes sale: lo que una agrupación compra

20 declaraciones y **457 líneas** a `src/modules/clientes/pantalla.js`: el árbol de marcas y proyectos,
los enlaces a Drive y al tablero, las marcas archivadas y las direcciones «en vivo». El `index.html`
pasa de 32.186 a **31.748** líneas —por debajo de 32 mil por primera vez—.

**Solo una declaración se quedó**: `clientesModule`, el marco de la pantalla, como `gastoModule`,
`agendaModule` y `financialModule` antes que él. **Cero congelables**, y eso no fue suerte: la tanda
anterior agrupó los nueve `let clientes*` en `panelClientes` precisamente para esto. Mientras fueron
variables sueltas, esta extracción estaba bloqueada por el segundo corte.

Es el par más limpio que ha dado este trabajo: una agrupación de 63 usos reescritos, y al día
siguiente 457 líneas salen sin discusión.

**El `Set` que viaja, y por qué es seguro.** `clientesAbiertas` —qué marcas están desplegadas en el
árbol— se va con el módulo y el index la recupera por desestructuración. Eso normalmente es el tercer
corte: una desestructuración es una foto. Aquí no muerde, y la razón es precisa:

> La foto copia la **referencia**, no el contenido. Un `Set` que se **muta** —`.add`, `.delete`,
> `.has`— se ve igual desde los dos lados. Lo que rompería sería **reasignarlo**:
> `clientesAbiertas = new Set()` deja al index con el Set viejo, en silencio.

Comprobado en el navegador en las dos direcciones: añadir desde el index lo ve el módulo, y borrar
desde el módulo lo ve el index. La guarda lo ata —que siga siendo `const` en el módulo y que nadie lo
reasigne en ninguno de los dos archivos— y la mordida correspondiente la caza.

**Dos guardas avisaron solas** en cuanto el archivo se partió: la que cuenta `clientesAbiertas` y la
que comprueba dónde viven las funciones `clientes*`. Las dos había que ampliarlas a mirar los dos
archivos, no cambiarlas de idea. Van ya tres tandas seguidas en que una guarda escrita antes detecta
el movimiento antes que yo.

`configurar()` va tras `panelGasto`, que es el último `const` de los ocho —**por detrás de
`CLIENTES_ABIERTAS_KEY`**, que es la que parece ir última si uno mira solo los nombres—. Mirar nombres
en vez de líneas es justo cómo se cuela un «before initialization».

Y `LRClientesPantalla`, no `LRClientes`, porque `ingreso.js` vive en la misma carpeta y exporta
`LRClientesIngreso`. Misma lección que `LRFinancialPanel`.

### La automatización, en un objeto: el izado al derecho, y un fallo de ocho tandas

Las seis `let automation*` pasan a ser campos de `panelAutomation`, con **43 usos** reescritos. La
aritmética cuadra exacta: 247 apariciones menos 49 son 198, y esas 49 son 43 usos más 6 declaraciones.
Desbloquea **700 líneas por dieciséis inyecciones**, la extracción más grande que queda.

**El izado, esta vez al derecho.** Es el espejo exacto del caso de clientes:

| | clientes | automation |
|---|---|---|
| el estorbo | `const CLIENTES_ARCHIVADAS_INICIALES` | `function readAutomationPrefs` |
| dónde está | **en medio** del grupo | **nueve líneas por debajo** |
| ¿se iza? | **no** —un `const` no se iza— | **sí** —una función declarada, sí— |
| la herramienta | se negó, y había que darle `--en` | aceptó sin rechistar |

Misma forma de problema, veredicto contrario, y la herramienta acertó en los dos. Eso es lo que hace
útil una comprobación: que distinga, no que prohíba.

Compilar no demuestra esto —el izado es cosa de ejecución—, así que se comprueba en el navegador:
`panelAutomation.prefs` trae su objeto y es **idéntico a llamar la función ahora**.

### El fallo de verdad: CRLF contra el ancla `$`

La primera corrida **perdió dos comentarios de cola**. No era el comparador, como las tres veces
anteriores: era `agrupar-estado.cjs`.

`index.html` es CRLF. `src.split('\n')` deja el `\r` al final de cada línea, y en una expresión regular
`\r` cuenta como fin de línea: `.` no lo cruza y `$` no casa detrás de él. Así que esto

```js
const comentario = (texto.match(/\s+(\/\/.*)$/) || [])[1] || '';
```

no encontraba nada, la declaración desaparecía con su línea, y el campo nuevo nacía pelado. **Sin
aviso.**

Estuvo callado **ocho agrupaciones** porque hasta automation ninguna de las variables agrupadas llevaba
comentario en su misma línea. La captura del comentario de ENCIMA nunca tuvo el problema: usa `trim()`.

Arreglado en la herramienta —quitar el `\r` antes de mirar—, no en el resultado, y la agrupación se
rehízo desde cero. La lección para la siguiente: **en este repositorio, toda regex que use `$` sobre
una línea de `index.html` está mal hasta que se demuestre lo contrario.**

### Lo que ya estaba bien

`automationLoad` y `automationRerun` **ya eran objetos** antes de esta tanda: quien escribió la pantalla
agrupó parte del estado por su cuenta. No entran en `panelAutomation` —no hay por qué mover lo que ya
está bien— y la guarda los ata para que nadie los deshaga ni los meta dentro pensando que ordena algo.

### El panel de la automatización sale: la mayor, y lo que la sangría cambia

47 declaraciones y **694 líneas** a `src/modules/control-automatizacion/panel.js`. El `index.html` pasa
de 31.750 a **31.069** líneas. Es la extracción más grande de todas.

**Nada se expulsó, y es la primera vez.** El marco existe —lee `state.active` y `panelClientes.vista`,
así que se queda en el index como todos los marcos—, pero se llama `rerenderAutomation`, **sin el
prefijo**, así que ni entró en la semilla. Comprobado antes de sacar nada: ninguna de las 47 lo llama,
ni toca `state` ni `panelClientes`. Que una familia salga entera es buena señal, pero conviene
mirarlo: también podría significar que el prefijo no abarca lo que la pantalla necesita.

`automationLoad` y `automationRerun` ya estaban agrupados antes, por quien escribió la pantalla. Viajan
al módulo y el index los recupera, y eso es seguro por lo mismo que `clientesAbiertas`: el index hace
`Object.assign(automationLoad, {...})`, los **muta**, no los reasigna. Tres `Object.assign`, cero
reasignaciones.

### El mismo tropiezo de CRLF, tres veces en una tanda

La tanda anterior encontró que `$` no casa detrás de un `\r`. Aquí volvió a morder **dos veces más**:

1. En **mi comparador de cuerpos**: el `|$)` del lookahead disparaba al final de la primera línea, así
   que las comprobaciones de «cuerpos idénticos» de las tandas anteriores compararon **una línea por
   declaración**. Rehechas todas con `(?![^])`, el verdadero fin de cadena: **184/184 cuerpos, 4.322
   líneas**. Las afirmaciones se sostienen; la prueba detrás era más fina de lo que dije.
2. En **el arreglo que escribí para la guarda**, veinte minutos después de documentar el primero: un
   `/\/\/.*$/` que no quitaba ningún comentario, y dejó colarse un «(ver gastoPatch)» como si fuera un
   uso real.

La regla queda: **en este repositorio, toda regex con `$` sobre una línea de `index.html` está mal
hasta que se demuestre lo contrario.**

### Lo que la re-sangría cambia, y hasta dónde

`automationSectionHtml` componía **17.008** caracteres antes de salir y **15.792** después. Con el
mismo estado, el mismo origen y la misma sesión. Perseguirlo costó cinco sondas, tres de ellas mal
escritas por mí.

No era lógica: `sacar-modulo.cjs` re-sangra los cuerpos **cuatro columnas a la izquierda**, y dentro de
una plantilla eso sale en el HTML. Comprobado carácter a carácter:

```
diferencia total:    1.216
diferencia de espacios: 1.216      <- toda, sin excepción
mismo DOM: 207 elementos vs 207 | mismas clases | mismo texto
```

**Pasa en todas las extracciones desde la primera**, y no se había visto porque el comparador de
cuerpos recorta cada línea antes de comparar: justo lo que lo esconde.

Es inocuo mientras nadie pinte donde el espacio se ve. Hoy hay más de treinta `<textarea>` repartidos
por los módulos y **ninguno sufre**, porque todos llevan su contenido en la misma línea que las
etiquetas. Abrir la etiqueta y poner el contenido en la línea siguiente metería la sangría dentro del
valor, y el usuario vería —y guardaría— espacios de más. Hay una guarda que lo ata, y solo salta en ese
caso: tenerlo no basta para ser culpable.

### El ACRM sale entero: lo que vale ensanchar la semilla

110 declaraciones y **2.017 líneas** a `src/modules/prospeccion/pantalla.js`. El `index.html` baja de
31.069 a **28.940**. Es la mayor extracción de todas, casi tres veces la de automation.

Lo que más valió en esta tanda no fue sacar: fue **mirar la semilla antes de sacar**.

```
^acrm                     93 decl  1.961 líneas  45 iny  prop 44  cruzan 36
^(acrm|ACRM_)            117 decl  2.037 líneas  32 iny  prop 64  cruzan 49
^(acrm|ACRM_(?!WA_))     110 decl  2.017 líneas  32 iny  prop 63  cruzan 42   <- la elegida
```

Las constantes `ACRM_*` en mayúsculas no entraban en «^acrm» porque **la semilla distingue
mayúsculas**, así que se inyectaban una a una: **trece de las cuarenta y cinco** que pedía. Son suyas;
ensanchar la semilla las trae y deja la cuenta en 32. La proporción pasa de 44 a 63 líneas por
inyección, **la mejor de todas las tandas**.

La tercera deja fuera las siete `ACRM_WA_*`, que son de `acrm-whatsapp.js`: el index se las pasa a su
`configurar()`, y traerlas aquí solo para devolvérselas sería un rodeo. Cuesta **una línea** de
proporción y ahorra **siete nombres** cruzando la frontera. Su casa es ese módulo, y ahí deberían
acabar.

> **Llegaron en la cuadragésima primera tanda**, catorce después de escribirse esta línea. Ya no se
> declaran en el index ni entran por `configurar()`. Lo que falló no fue el diagnóstico —era exacto—
> sino que nadie volvió a leerlo.

**La lección, para las que queden**: antes de medir un grupo, comprobar si la familia tiene constantes
en mayúsculas fuera de la semilla. Es gratis mirarlo y aquí valió trece inyecciones.

### Una cuarta razón para que la desestructuración vaya arriba

Hasta ahora iba donde estaba el bloque. Aquí no puede: el index le pasa `acrmLeads` y `acrmLeadsAviso`
al `configurar()` de `LRACRMWhatsApp`, que es una **llamada de nivel superior** y corre a media carga.
Una desestructuración más abajo llegaría tarde y reventaría por zona muerta, al cargar, con la pantalla
en blanco.

La regla queda más simple de lo que era: **la desestructuración, arriba con las demás; el
`configurar()`, tras el último `const` que recibe.** Los cuerpos de las funciones no se evalúan al
cargar, así que solo las llamadas de nivel superior mandan sobre el orden.

### Mover pruebas de sitio sin cambiarles la idea: el re-sangrado

Doce pruebas ajenas sacaban funciones del ACRM del `index.html` **por su nombre**, cada una con su
propio idioma: `indexOf('      function x(')`, `search(/      (?:async )?function x\(/)`, o un rango
entre dos marcas. Parchear doce extractores habría sido doce sitios donde equivocarse.

En vez de eso se les pega el módulo **re-sangrado de dos espacios a seis**, los del index:

```js
+ readFileSync(... 'pantalla.js'), 'utf8').replace(/^  /gm, '      ')
```

Con eso los extractores de siempre valen tal cual, incluido el cierre en `'\n      }'`. Diez quedaron
arregladas con esa línea.

Las **dos que cortan un rango entre dos marcas** necesitaron más, y enseñan por qué ese idioma es
frágil: `nueva-cotizacion-ui.mjs` se quedó sin `acrmCotNuevaGuardar`, que es de las doce que **no**
salieron, y que antes caía dentro del trozo solo por estar al lado. Se le añade su código de verdad y
no un muñón, porque lo que la prueba comprueba es justo lo que le llega a `guardarCotizacion`.

### El huérfano que la guarda volvió a cazar, por el mismo sitio

Al morder, `acrmAvisosInstalar`: el index lo llama dentro de una flecha que le pasa a
`alAbrirBaseCompartida`, y ahí `cerrar-grupo.cjs` no mira. **Es el punto ciego que esta misma guarda
documenta desde la sexta tanda**, por el mismo `alAbrirBaseCompartida`. La guarda existe porque aquello
pasó; hoy ha pagado otra vez.

De paso, su analizador no quitaba comentarios al leer una desestructuración, y como la del ACRM lleva
dos explicando ese mismo caso, cada trozo entre comas entraba como si fuera un nombre.

### Keywords, en un objeto: el izado con dos patas, y dos trampas de herramienta

Los seis `let keywords*` pasan a `panelKeywords`. 54 usos reescritos, 153 apariciones → 93, cero
declaraciones sueltas, cero comentarios perdidos.

Con el grupo cerrado: **52 declaraciones y 687 líneas por 8 inyecciones, proporción 86.** Es la mejor
de todas las tandas, muy por encima del 63 del ACRM.

**El izado, esta vez con dos patas.** El objeto va en el hueco de la primera declaración y ahí llama a
`readKeywordsPrefs()`. Vale por dos razones, y hay que mantener las dos:

1. `readKeywordsPrefs` es **`function` declarada**, así que se iza: da igual que esté 85 líneas más
   abajo. Es el caso de automation.
2. su cuerpo lee `KEYWORDS_PREFS_KEY`, que es un **`const` y no se iza**. Está por encima del objeto,
   así que al llamarla ya existe.

La segunda es nueva: hasta ahora bastaba mirar si la función se izaba. **No basta: hay que mirar
también qué lee su cuerpo.** Si esa constante bajara, revienta al cargar igual que si la función
dejara de izarse. La guarda ata las dos por separado, y las dos mordidas pasan.

Y hay un `const keywordsBrands` **en medio del grupo**, como en clientes. Aquí no estorbó porque
ningún valor inicial lo nombra, así que no hizo falta `--en`.

#### Dos trampas, las dos cazadas al probar y no por la herramienta

**Los dos prefijos.** `cerrar-grupo.cjs` pide el prefijo **con** `^`; `agrupar-estado.cjs` lo pide
**sin** él y lo pone sola. Pasarle `^keywords` **no dio error**: el `^^keywords[A-Z]` casa igual, un
segundo ancla no estorba. Pero el campo salía con una letra de menos:

```
keywordsModel -> panelKeywords.odel     (en vez de .model)
keywordsStatus -> panelKeywords.tatus   (en vez de .status)
```

En los 54 sitios de golpe, y sin una queja. **Lo cazó `--probar`**, que es justo para esto. Ahora la
herramienta acepta las dos formas, que es mejor que recordar cuál quiere cada una.

**Los puntos del spread, otra vez.** La guarda comprueba que ningún valor inicial nombre el `const` de
en medio, con un lookbehind que descarta el punto para no confundir `x.y` con el nombre suelto.
`...keywordsBrands` lleva un punto justo delante, así que **pasaba**. Es el mismo tropiezo de la tanda
de clientes, pero allí dio un falso positivo y aquí un **falso negativo**, que es peor: la mordida
pasaba y la guarda callaba. Se quitan los `...` antes de mirar.

Comprobado que las guardas hermanas no lo tienen: `estado-clientes.cjs` lo usa para reasignaciones —un
spread nunca va seguido de `=`— y `estado-financial.cjs` para contar usos con punto detrás, donde
quedarse corto hace fallar la cuenta en vez de callar.

### La pantalla de keywords sale: la mejor proporción de las veintitrés

64 declaraciones y 1.046 líneas a `src/modules/analisis-palabras-clave/pantalla.js`, junto a
`keyword-report.js`, que ya vivía ahí. **Cuatro inyecciones. Proporción 261.** El index baja de 28.946
a 27.888 líneas.

**Lo que la agrupación de la tanda anterior desbloqueó.** `panelKeywords` se va con el grupo. Siendo
seis `let` sueltos no habría podido: el index los recupera con una desestructuración, que es una foto,
y los seis se habrían congelado. Hecho un objeto que solo se muta, la foto copia la referencia y los
dos lados ven lo mismo. Comprobado en el navegador: `panelKeywords === LRKeywordsPantalla.panelKeywords`,
y la mutación se ve en las dos direcciones. Agrupar no era una mejora de estilo; era el requisito.

**La semilla, otra vez más ancha de lo que parece.** La lección del ACRM —las mayúsculas quedan fuera—
vuelve con una vuelta de tuerca. `[Kk]eyword` no casa `KEYWORDS_PREFS_KEY`, porque `EYWORD` no es
`eyword`: hay que pedir las dos formas. Medido sobre `87c187e`:

| semilla | decl | líneas | inyecta | proporción |
|---|---|---|---|---|
| `^(keyword\|KEYWORDS_)` | 45 | 673 | 9 | 75 |
| `[Kk]eyword` | 58 | 1.033 | 11 | 94 |
| `^(keyword\|KEYWORD_\|fmtKeyword\|sumKeyword\|groupKeyword)` | 47 | 735 | 6 | 123 |
| **`eyword\|KEYWORD`** | **64** | **1.046** | **5 → 4** | **209 → 261** |

`cerrar-grupo.cjs` hace `new RegExp(arg)` sin anclar, así que la semilla puede ser cualquier regex, no
solo un prefijo. Vale la pena probar tres o cuatro antes de elegir: aquí la diferencia entre la primera
y la última es 373 líneas y cinco inyecciones.

### El punto ciego de la herramienta, ahora al revés: una local que tapa el nombre

`cerrar-grupo.cjs` dio **cinco** inyecciones y la quinta no existe. Contó `badge` porque el grupo
nombra `badge`… dentro de `keywordMetricCard`, donde hay un `const badge` **local**, una cadena con el
`<span class="trend">` que no tiene nada que ver con la función `badge(value, extraClass)` del index.
La herramienta cuenta el nombre sin mirar si una declaración local lo tapa.

Es el punto ciego de `alAbrirBaseCompartida` **al revés**: allí la herramienta calla un uso que existe,
aquí inventa uno que no. El primero deja un `ReferenceError` esperando; el segundo solo mete un muñón
de más, así que es barato, pero ensucia la cuenta de inyecciones, que es la medida con la que se decide
si un grupo merece salir. Antes de quitar el muñón se comprobó a mano que en el archivo no hay ninguna
llamada `badge(`; las otras apariciones son la clase CSS `class="badge …"`.

**La regla:** cuando una inyección tenga una cuenta de uno o dos, mírala. Puede no ser una inyección.

### El comentario de cola que `sacar-modulo.cjs` se comía, y el CRLF por cuarta vez

El comparador de cuerpos dio 63 de 64. La única diferencia:

```js
// en el index, antes
const keywordsBrands = new Map(); // id -> { model, meta, dataset, load }
// en el módulo, después
const keywordsBrands = new Map();
```

La herramienta tiene una **asimetría** entre lo que copia y lo que borra:

- al copiar usa `st.end`, el final del nodo de TypeScript, que **no** incluye el comentario de cola;
- al borrar avanza `while (out[b] !== '\n') b += 1`, o sea **hasta el final de la línea**.

Resultado: el comentario se iba del index y no llegaba al módulo. Una pérdida silenciosa, y solo en las
declaraciones de **una línea** —dentro de una función el comentario viaja con el cuerpo, que por eso no
se notó en veintidós tandas—. Arreglado en la herramienta: el final se extiende hasta el fin de línea
cuando lo que queda es solo un `//`.

Y el arreglo tropezó con lo de siempre: `src` viene de `split('\n')`, así que **conserva los `\r`**, y
un `/^\s*\/\/[^\r\n]*$/` no casa detrás del `\r`. **Cuarta vez** que el CRLF contra `$` muerde en este
repositorio. La regla sigue valiendo: toda regex con `$` sobre una línea de este index está mal hasta
que se demuestre lo contrario.

Comprobado en el historial que **ninguna tanda anterior perdió un comentario así**: de las 13
declaraciones de una línea con comentario de cola borradas del index, ninguna vive hoy en un módulo sin
su comentario.

### Los finales de línea de un módulo recién sacado son mixtos

`sacar-modulo.cjs` escribe su **andamiaje** (la IIFE, los muñones, `configurar()`, el `api`) con `\n`, y
los **cuerpos copiados** conservan los `\r\n` del index. Aquí: 152 líneas LF y 1.018 CRLF en el mismo
archivo. No rompe nada —`core.autocrlf` está en `true`, así que git guarda LF y entrega CRLF, y el
archivo acaba igual que sus hermanos—, pero **un parche escrito con el final de línea equivocado falla**,
y falla distinto según en qué mitad del archivo caiga.

Para parchear: `\n` en el andamiaje, `\r\n` en los cuerpos y en el `index.html`. Y nada de `sed -i`
sobre estos archivos, que reescribe el archivo entero normalizando los finales de línea.

### El huérfano de esta tanda entró por un sitio nuevo

La guarda volvió a cazar uno, `keywordsAgencyLoad`, y esta vez **no** por `alAbrirBaseCompartida`: el
index se lo pasa al `configurar()` de **otro módulo**, `LRFinancialPanel`, como propiedad abreviada.

```js
window.LRFinancialPanel.configurar({
  suiteUserForEmail, keywordsAgencyLoad, panelFinancial,   // <- aquí
```

`cerrar-grupo.cjs` no mira dentro de los `configurar()` ajenos. Son ya **dos sitios** por los que se
escapa un recuperado, y los dos los ha cazado la misma guarda. Se recuperan 22 nombres, no 21.

Esto también enseña algo del mapa: la pestaña de **Finanzas depende de la de palabras clave**.
`financialModel()` lee `panelKeywords.model` y `financialModule()` llama a `ensureKeywordsLoaded()`, y
las dos viven más arriba en el archivo. Quinta razón para que la desestructuración vaya arriba.

### Re-sangrar una guarda de estado: hay que recortar el andamiaje

`tests/estado-keywords.cjs` estaba escrita contra la sangría del index. Se le pega el módulo
re-sangrado de dos a seis espacios, como en la tanda del ACRM, y las ocho pruebas siguen igual. Pero
**del módulo hay que recortar el andamiaje**, y no por limpieza: entre los muñones hay un
`let keywordsModule = () => {}` que, re-sangrado, casa exactamente igual que un `let keywords…` suelto
de nivel superior. La prueba de «ninguno volvió a declararse suelto» lo contaría como estado suelto
otra vez y fallaría por un falso positivo. Un muñón de inyección no es estado.

### La prueba del mismo puerto, otra vez concluyente

42 llamadas con los mismos argumentos contra `87c187e` y contra la rama, en el **mismo puerto** —mismo
origen, mismo `localStorage`— y comparadas carácter a carácter, los errores incluidos:

- **38 idénticas**,
- **4 que difieren solo en espacios** (44, 20, 36 y 36), el efecto conocido de la re-sangría,
- **0 distintas de verdad**.

Y los cuatro producen **el mismo DOM**: mismo número de elementos (13, 10, 8 y 6), mismas etiquetas,
mismas clases, mismos atributos y mismo texto, sin un solo `<pre>` ni `<textarea>`. De los doce
selectores con `white-space: pre` de toda la hoja, ninguno es de keywords.

Una cosa que conviene no repetir: la primera versión de esta comparación resolvía los nombres con
`eval(n)` en los dos lados, y en la rama solo 22 de los 65 están en el ámbito global —las otras 43 son
internas del módulo, que es justo el objetivo—. Daba 33 «is not defined» que parecían un desastre y
eran el diseño. En el lado del módulo hay que resolver por `LRKeywordsPantalla[n]`.

### Las cotizaciones, en un objeto: el nombre que la herramienta no veía

Vigesimocuarta tanda, la décima agrupación. Dos `let` sueltos, `quotes` y `quoteInvestments`, que eran
los dos congelables que bloqueaban la salida de la familia `quote`. Quedaron en
`panelQuotes.lista` y `panelQuotes.investments`.

Lo que se aprende de esta es **cómo se le escapa un nombre a `agrupar-estado.cjs`**. Su filtro es
`^prefijo[A-Z]`, así que con prefijo `quote` ve `quoteInvestments` y **no ve `quotes`**: el nombre que
es el prefijo en plural. Sin ruido, sin aviso. Y tampoco basta con meterlo, porque el campo sale de
quitarle el prefijo: habría quedado `panelQuotes.s`. De ahí la opción nueva:

    node herramientas/agrupar-estado.cjs quote panelQuotes --campo quotes=lista

`--campo <nombre>=<campo>` mete ese nombre en el grupo aunque no case el filtro y le pone nombre a
mano. Repetible. Y los nombres que entran por ahí hay que sumarlos al patrón con el que la
herramienta cuenta las apariciones al final; si no, su propia comprobación diría «NO CUADRA» sobre un
trabajo correcto.

Conviene fijarse en quién avisó de qué: **`cerrar-grupo.cjs` sí contaba `quotes`** entre los
congelables —su semilla es una regex libre, no un prefijo— mientras `agrupar-estado.cjs`, que es la
que lo arregla, no lo veía. Una decía que había dos piedras y la otra solo encontraba una.

### El ámbito léxico: la misma enfermedad en dos herramientas

La primera pasada se negó a seguir, y con razón:

    ABREVIADAS: 1 -> quotes
    CLAVES: 4 -> quotes
    AJENAS: 9 -> quotes
    LOCALES: 1 -> quotes
    TEXTOS: 4 -> quotes

    NO sigo: hay apariciones que un renombrado a secas rompería.

`financialPeriod()` tiene su propio `const quotes` —la suma de cotizaciones del periodo, que sale de
`month.quotes`— y lo devuelve abreviado como `quotes,`. La herramienta recogía los identificadores
**sin mirar de quién son**, así que los habría reescrito a `panelQuotes.lista`: un número convertido
en una lista, y el cierre de ventas roto.

Es el punto ciego de la vigesimotercera, en la otra herramienta: allí `cerrar-grupo.cjs` contó `badge`
como inyección por un `const badge` local dentro de `keywordMetricCard`. La misma enfermedad —contar
un nombre sin preguntarse de quién es— con los dos signos: allí inventó un uso que no existía, aquí
habría pisado uno que sí.

Arreglado en `agrupar-estado.cjs`: si una función declara el nombre dentro, todo su interior se deja
en paz. Conservador a propósito, sin distinguir bloques. Lo peor que puede pasar así es dejar sin
reescribir un uso que sí era el global, y **eso no es silencioso**: el index leería un nombre que ya no
existe y la página revienta al cargar, que es el fallo más fácil de ver que hay.

Después del arreglo: 33 usos reescritos, 3 tapados, y `financialPeriod` **idéntica carácter a
carácter** antes y después.

### Diecinueve homónimos que no se tocan

`quotes` es una palabra corriente en este dominio, y de sus 60 apariciones solo 35 eran la variable.
Las otras llevan el mismo nombre y son de otro:

| qué | cuántas | ejemplos |
|---|---|---|
| claves de objeto | 4 | `quotes: sheetNumber(...)`, `const cargaDiferida = { quotes: false, ... }` |
| propiedades ajenas | 9 | `month.quotes`, `cargaDiferida.quotes`, `sheetRow.quotes` |
| menciones en textos | 4 | `state.active === "quotes"`, `cargarUnaVez("quotes", ...)` |
| tapadas por la local | 3 | las de dentro de `financialPeriod` |

Una clave de objeto **nunca** es la variable: el nombre está a la izquierda de los dos puntos. Así que
ya no frena la herramienta; antes sí, y no tenía por qué.

Esto es exactamente lo que costó la quinta tanda con `tasks`: un renombrado por texto se lleva por
delante `id: "tasks"` y `state.active === "tasks"`. Por eso la mitad de las ocho pruebas de
`tests/estado-quotes.cjs` no atan el objeto nuevo, sino los homónimos: que la hoja de cálculo siga
leyendo su columna, que el mapa de módulos cargados siga llamándose igual y que la Suite siga sabiendo
qué pestaña abrir.

### El `NL` que llevaba nueve agrupaciones declarado y sin usar

`agrupar-estado.cjs` calculaba el final de línea del archivo en un `NL`… y luego armaba el bloque del
objeto con `'\n'` a pelo. Resultado: siete líneas LF en medio de un index que es CRLF. No rompe nada
—`core.autocrlf` lo normaliza al hacer el commit— pero mientras tanto **cualquier parche a esas líneas
falla por no casar el `\r`**, y falla distinto según en qué mitad del archivo caiga. Es lo mismo que
pasó con los módulos recién sacados en la tanda anterior.

Enchufar `NL` dejó una sola línea suelta, la del cierre: el trozo que inserta el bloque cortaba **en**
el `\n` de la línea borrada y se quedaba con él, sin su `\r`. Ahora el bloque trae su propio salto y
los dos casos cortan igual, pasado el `\n`.

Con las dos cosas, el index sale **CRLF puro, cero líneas sueltas**. Quinta mordida del CRLF en este
repositorio.

### Una prueba que pasaba en el CI y fallaba en casa

`tests/estado-keywords.cjs` buscaba el cierre de `configurar()` con `indexOf('\n  }\n')`. Cuando se
escribió, el módulo recién salido tenía el andamiaje en LF y casaba. Viniendo de un checkout limpio no:
git entrega el archivo **en CRLF en Windows y en LF en Linux**, así que la prueba pasaba en el CI y
reventaba en la máquina de casa, con el archivo del repositorio intacto. Comprobado que falla igual
sobre `e2a5761` limpio: no lo trajo esta tanda, lo destapó.

La regla, que es nueva y vale para todas las guardas: **una prueba que lee el texto de un archivo no
puede dar por hecho el final de línea.** `\r?\n` siempre. Sexta mordida.

### Lo que la agrupación compra

| | antes | después |
|---|---|---|
| congelables de `uote\|QUOTE` | **2** | **0** |
| declaraciones del grupo | 36 | 35 |
| líneas | 363 | 368 |
| inyecciones | 13 | 13 |
| proporción | 28 | 28 |

La familia `quote` queda **desbloqueada**: 368 líneas que ya pueden salir a su módulo por trece
inyecciones. Con la semilla ancha (`uote|QUOTE|cotiz|Cotiz`) son 41 declaraciones y 421 líneas por
once, proporción 38.

### La prueba del mismo puerto: 57 de 57

57 llamadas con los mismos argumentos contra `e2a5761` y contra la rama, en el **mismo puerto**, y
comparadas carácter a carácter con los errores incluidos: **57 idénticas, 0 diferencias**. Aquí no hay
ni el ruido de espacios de la tanda anterior, porque esto es un renombrado y no mueve una sola línea
de sitio.

Entre ellas, la que importa: `financialPeriod(modelo, 'ytd').quotes` da **108**, un número, en los dos
lados. Esa es la local que la herramienta estuvo a punto de reescribir.

### Las cotizaciones salen: el módulo que no pinta nada

Vigesimoquinta tanda. 45 declaraciones y 477 líneas a `src/modules/prospeccion/cotizaciones.js`, por
nueve inyecciones: **proporción 53**. El index baja de 27.891 a 27.421 líneas.

Lo que hace barato este módulo no es el tamaño, es que **las cotizaciones no pintan pantalla propia**.
La pestaña `quotes` se dibuja dentro de la del ACRM —`repintarCotizaciones()` no hace más que llamar a
`acrmLeadsPintar()`— así que no hay nada atado al marco: son datos, reglas de negocio y la hoja de
cálculo que entra y sale. El primer corte de `cerrar-grupo.cjs` —lo que repinta se queda— aquí no
recorta casi nada, y por eso la proporción sale alta sin esfuerzo.

### La proporción no manda: la semilla de 71 estaba mal

Hay una semilla que saca **497 líneas por siete inyecciones, proporción 71**, la segunda mejor de las
veinticinco tandas. Y hay que descartarla. Se lleva `spreadsheetRowsFromText` y `normalizeXlsHeader`,
que no son de cotizaciones: las usan también `uploadMetaSpend()` y `uploadCommercialTemplate()`, del
panel financiero. Con esa semilla, Finanzas tendría que preguntarle a `LRCotizaciones` cómo se lee una
hoja de cálculo.

| semilla | decl | líneas | inyecta | proporción | veredicto |
|---|---|---|---|---|---|
| `^(quote\|QUOTE)` | 24 | 129 | 1 | 129 | deja fuera casi todo |
| `uote\|QUOTE` | 35 | 368 | 13 | 28 | |
| `…\|nversiones` | 43 | 458 | 11 | 42 | |
| **`…\|nversiones\|MoneyCell\|portedContacts`** | **45** | **477** | **9** | **53** | **la elegida** |
| `…\|XlsHeader\|sheetRowsFromText` | 47 | 497 | 7 | 71 | se lleva piezas ajenas |

`parseMoneyCell` y `parseImportedContacts` sí entran, porque solo los llama `importQuotesText()`. La
diferencia entre una y otra no la dice la herramienta: hay que mirar **quién llama a cada ayudante**.

La proporción es una medida de lo que cuesta sacar algo, no una medida de que esté bien sacado.

### Veinte recuperados de golpe por el `configurar()` ajeno

`cerrar-grupo.cjs` dijo que el index recupera 24. Son **32**. Los ocho que faltaban están dentro del
`configurar()` de `LRACRMPantalla`, como propiedades abreviadas, y ahí la herramienta no mira — el
mismo punto ciego de `acrmAvisosInstalar` en la vigesimoprimera y `keywordsAgencyLoad` en la
vigesimotercera. La diferencia es la escala: aquí **veinte** de los 32 no los usa el index para nada,
se los pasa al ACRM, que es quien pinta las cotizaciones.

Con dos huérfanos sueltos se podía vivir mirando la guarda. Con veinte conviene no fiarse: la lista de
esta tanda se calculó con el AST, mirando llamadas, abreviadas, argumentos y menciones, y la guarda de
huérfanos confirmó que estaba completa.

### Las dependencias que ninguna herramienta ve: 471 nombres

El hallazgo que más dice sobre el encargo original —que copiar un módulo a otro proyecto sea simple—.
`grafo-modulos.cjs`, línea 53:

    if (ts.isIdentifier(d.name)) registrar(d.name.text, st);

Una desestructuración `const {a, b} = window.LRModulo` **no tiene un identificador por nombre, tiene un
patrón**. Así que ninguno de esos nombres existe para la herramienta. El index desestructura **471**.

Este módulo usa ocho de ellos y no aparecían entre las inyecciones:

| de | nombres |
|---|---|
| `LRSupabase` | `ensureSharedPendingClient` |
| `LRFormato` | `normalizeText`, `escapeHtml`, `fmtDate` |
| `LRFechas` | `localDayKey` |
| `LRIdentidad` | `currentSuiteUserName` |
| `LRACRMPantalla` | `acrmLeadsAviso`, `acrmLeadsCargar` |

No es un fallo que rompa nada, y se sabía a medias desde la vigesimotercera: un `const` de nivel
superior de un script clásico vive en el ámbito léxico global, que todos los scripts comparten, y por
eso `escapeHtml` nunca contó como inyección. Comprobado otra vez en el navegador, y ahora con las
ocho: las ocho son `function` desde dentro del módulo y **ninguna está en `window`**.

Dentro de la Suite funciona. Para **copiar el archivo a otro proyecto** no: hacen falta las nueve
declaradas más estas ocho, que hasta ahora no estaban escritas en ninguna parte. Quedan apuntadas en
la cabecera del módulo. No se han metido en `configurar()` porque ninguna de las veinticuatro tandas
anteriores lo hizo, y cambiar el criterio en un módulo de treinta y ocho haría el conjunto menos
parejo, no más.

**Lo que esto deja pendiente**: o se añaden a los treinta y ocho módulos, o se les pone a todos una
cabecera que las liste. Lo segundo es barato y se puede generar; lo primero es el contrato de verdad.

### La sentencia suelta que `sacar-modulo.cjs` no mueve

`sacar-modulo.cjs` mueve declaraciones. El arranque del estado no lo era:

    try { panelQuotes.investments = JSON.parse(localStorage.getItem(QUOTE_INVESTMENT_STORAGE_KEY) || "{}"); } catch { ... }

Se quedó en el index, huérfana, leyendo dos nombres que ya no se declaraban ahí. Funcionaba —la
desestructuración va más arriba— y ese es el problema: **un módulo que no arranca su propio estado no
se puede copiar a ninguna parte, y nada se rompe hasta que alguien lo intenta**. Movida a mano al
módulo, debajo de la clave que lee, y atada con una prueba.

Conviene buscarlas antes de cablear: sentencias de nivel superior que no son declaraciones y mencionan
algo del grupo. En esta tanda había dos, y la otra era el `configurar()` de arriba.

### La prueba de la etiqueta llevaba seis tandas sin dientes

Una mordida —quitar la etiqueta `<script>` y ver si alguien se entera— destapó que no. La prueba hacía:

    const etiqueta = html.indexOf(`src/modules/${carpeta}/${tanda.archivo}`);

y buscaba **la ruta como texto**. Los comentarios que explican dónde se fue cada módulo nombran esa
misma ruta, así que `indexOf` la encontraba aunque la etiqueta no existiera. Estaba neutralizada en
**seis de las nueve tandas**, justo las que llevan un comentario así, que son las que mejor
documentadas están. Arreglada: ahora busca `<script src="./src/modules/…`.

### Los finales de línea, cerrados también en `sacar-modulo.cjs`

El módulo nacía con 456 líneas CRLF y 122 LF: los cuerpos copiados conservan el CRLF del index y el
andamiaje sale en LF, porque **los saltos de un template literal los normaliza el propio JavaScript**.
Arreglado como en `agrupar-estado.cjs` en la tanda anterior: el archivo entero se escribe con el final
de línea del index. Módulo e index salen ahora CRLF puro, sin una línea suelta.

### La prueba del mismo puerto: 52 de 52

52 llamadas con los mismos argumentos contra `a5c886b` y contra la rama, en el **mismo puerto**, y
comparadas carácter a carácter con los errores incluidos: **52 idénticas, 0 diferencias**. Aquí
tampoco hay ruido de espacios, porque ninguna de las 45 piezas pinta en un sitio donde el espacio se
vea. Las 45, además, están en el módulo **idénticas carácter a carácter** a como estaban en el index,
re-sangradas y nada más.

Entre las 52, `financialPeriod(modelo, 'ytd').quotes` sigue dando **108** desde el index, leyendo
`panelQuotes.lista` del módulo.

### El estado de la sesión, agrupado: de ocho congelables a cero

Vigesimosexta tanda. Once `let` sueltos repartidos por cinco mil líneas del index pasan a ser campos
de `panelSuite`: 80 usos reescritos, 2 líneas más de archivo. Es la cuarta agrupación y la que más
desbloquea, porque la familia `uite|SUITE` era la que tenía más congelables de las tres que quedaban.

| | antes | después |
|---|---|---|
| congelables de `uite\|SUITE` | **8** | **0** |
| declaraciones del grupo | 70 | 60 |
| líneas | 500 | 533 |
| inyecciones | 15 | 15 |
| proporción | 33 | 36 |

El motivo de los ocho es el de siempre, el tercer corte: `signOutSuite`, `recoverSharedSession` y
`registrarCierreDeSesion` **se quedan en el index** y tocan ese estado. Mientras fueran `let`, la
familia no podía salir: el index los recuperaría por desestructuración, que es una foto, el módulo
reasignaría su copia y el index seguiría enseñando el token de antes sin que nada fallara.

### Una función dentro de un objeto de estado

`cerrarSesionDeLaSuite` no era estado como los otros diez: es el punto donde la sincronización de
Pendientes avisa de que el token caducó y la Suite decide qué hacer —el registro que se montó
precisamente para que un módulo no pudiera cerrarle la sesión a nadie—. Empieza como
`async () => {}` y `registrarCierreDeSesion` la rellena en marcha.

Entró al objeto igual que las otras diez, y es lo que más chirría de `panelSuite`. Entró porque **el
criterio no es qué guarda la variable, es si reasignarla deja a alguien mirando el valor viejo**. Un
número, un `Set` y una función se congelan exactamente igual. Dejarla fuera habría dejado la familia
en un congelable, es decir, sin poder salir, y habría obligado a expulsarla a mano de la semilla cada
vez que se midiera.

### Tres fallos de `agrupar-estado.cjs` que destapó un parámetro

La herramienta se negó a agrupar:

    estos valores iniciales nombran algo declarado más abajo y reventarían al subir:
    suiteUsers = DEFAULT_SUITE_USERS.map((user) => ({ ...user })) (nombra user, declarado en la
    línea 9755, y el objeto va en la 921) | <lo mismo otra vez>

Tres cosas mal, y **cualquiera de las dos primeras bastaba por su cuenta**:

1. **El ámbito del propio valor inicial.** El recorrido recogía todos los identificadores de la
   expresión, parámetros incluidos. Ese `user` es el parámetro de la flecha: no depende de dónde esté
   el objeto. Por eso además salía dos veces, una por el parámetro y otra por su uso en `...user`.
   Arreglado llevando el conjunto de nombres que la expresión liga hacia abajo, como ya se hizo con
   las locales en la vigesimocuarta.
2. **`declaradoEn` casaba desestructuraciones locales.** Su segunda rama busca nombres que vengan de
   un `const {…} = window.LRModulo`, y lo hacía sin mirar la sangría: casó un
   `const { user, error } = await authenticateSuiteUser(` metido dentro de una función. Así un
   parámetro de flecha pasó por un `const` de nivel superior declarado más abajo. Ahora exige seis
   espacios para el `const {` y ocho para las líneas de continuación.
3. **Las líneas del aviso eran del `<script>`, no del archivo.** «La línea 9755» estaba 11.071 líneas
   más abajo en el index, y quien lee el aviso la busca ahí. La herramienta trabaja por dentro con
   las líneas del script, que para eso están bien; solo el mensaje engañaba.

El tercero no rompe nada y es el que más tiempo cuesta: manda a mirar un sitio donde no hay nada.

### El comentario que apuntaba a una variable que ya no existía

La guarda nueva no se conforma con que los once nombres viejos no vuelvan a declararse: comprueba que
**no se nombren en ninguna parte**, comentarios incluidos. Encontró dos que explicaban cosas sobre
`suiteUsers`, y `suiteUsers` ya no existía.

No es celo de más. Un comentario que nombra una variable muerta es peor que ninguno: el siguiente que
lo lea buscará algo que no está, y es exactamente lo que este repositorio usa para explicarse. Las
agrupaciones anteriores no tenían esta comprobación; esta la tiene y las otras deberían llevarla.

### Una prueba que casaba por casualidad

`tests/usuarios-claves/permisos.test.cjs` saca funciones por su nombre del index **y de `src/core/`
juntos**, y las corre en un contexto propio. `suiteUserByAnyName` viene de `src/core/identidad.js`,
donde `suiteUsers` es un **puente** con `find`/`some` que llama a la lista inyectada —el módulo no
guarda estado, que es su decisión de diseño—. Dentro del módulo ese nombre existe; en el index, desde
esta tanda, ya no.

La prueba funcionaba porque el puente del módulo se llamaba **igual** que el `let` del index, y el
contexto le daba un array con ese nombre. Al renombrar la variable del index, la coincidencia se
rompió. Arreglado dándole al contexto el mismo puente que le da el módulo, que además es lo que
describe la realidad.

### Una mordida que mordía en otro sitio

De dieciséis mordidas, una pasó por escapada: quitarle a `signOutSuite` la línea que toca el objeto.
La guarda estaba bien; la mordida era la defectuosa. Buscaba
`'        panelSuite.accessSession = "";'` con ocho espacios, y esa cadena **casa como subcadena**
dentro de las líneas de diez y doce espacios: `replace` sustituyó la primera de las tres, en otra
función, y `signOutSuite` se quedó intacta.

Segunda vez que pasa —en la vigesimocuarta fue `month.quotes`—, así que ya es un patrón: **una mordida
que no falla hay que comprobarla antes de creerse que hay un agujero**. Atada a la función, la cazó.
Dieciséis de dieciséis.

### El instrumento de medida movía la medición

Las 64 llamadas comparadas contra `8025844` en el mismo puerto dieron 63 iguales y una distinta:

    almacenamiento 3 KB        (rama)
    almacenamiento 19 KB       (commit anterior)

`suiteSessionDiagnostics()` informa de cuánto ocupa el `localStorage`, y lo que lo había hecho crecer
era la clave `__suite26` donde guardo los resultados para compararlos: **el propio instrumento**.
Quitado ese número, las 64 son idénticas carácter a carácter.

Vale la pena apuntarlo porque la comparación del mismo puerto se usa en cada tanda y este es el primer
dato que toca que se mide a sí mismo. Cuando lo que se compara incluye el tamaño de algo que la
comparación escribe, la diferencia la pone el método.

### Y la cuenta de las líneas que cambiaron

101 líneas del index dejaron de estar tal cual. Repartidas: **70** solo cambian de nombre, **11** son
las declaraciones que desaparecen, **19** son comentarios que se fueron con su campo al objeto —y por
eso cambian de sangría— y **1** es el comentario reescrito a mano. Nada más se movió.

### El acceso sale del index: el módulo más céntrico

Vigesimoséptima tanda. 62 declaraciones y 542 líneas a `src/modules/acceso/sesion.js`, por trece
inyecciones: **proporción 42**. El index baja de 27.434 a **26.793 líneas**, 641 menos.

Es el núcleo: quién entra, con qué sesión de Supabase, qué puede ver y en qué orden. La diferencia con
las veintiséis tandas anteriores no es el tamaño, es **a cuánta gente le hace falta**. El index
recupera 38 de los 63 nombres que exporta, y **veinte de esos 38 no los usa**: se los pasa a los
`configurar()` de otros diez módulos —Finanzas, Anuncios, Keywords, Automatización, Agenda, Gasto,
Cotizaciones, el ACRM, la identidad y el cliente compartido—, que necesitan saber quién mira y si
puede.

La agrupación de la tanda anterior fue lo que lo hizo posible: con los once `let` sueltos, esto no
salía.

### La semilla que se llevaba el almacenamiento de toda la casa

| semilla | decl | líneas | inyecta | proporción | veredicto |
|---|---|---|---|---|---|
| `^(suite\|SUITE)` | 30 | 182 | 9 | 20 | deja fuera medio módulo |
| **`uite\|SUITE\|RawCookie`** | **62** | **542** | **13** | **42** | **la elegida** |
| `…\|StoredJson` | 64 | 553 | 12 | 46 | se lleva el almacenamiento de la casa |
| `…\|esion\|Sesion` | 63 | 560 | 14 | 40 | se lleva `registrarCierreDeSesion` |

`writeStoredJson` y `readStoredJson` tienen **23 usos desde doce sitios**, casi todos de Pendientes:
`loadTaskState`, `saveSharedPendingState`, `applySharedPendingRow`. Guardar un JSON en el navegador no
es cosa del acceso. `writeRawCookie` y `readRawCookie` sí entraron, porque solo los llaman las tres
funciones de cookie de esta misma familia. **Segunda vez que la mejor proporción es la respuesta
equivocada**, y la diferencia la sigue decidiendo quién llama a cada ayudante, no ninguna herramienta.

La cuarta semilla se lleva `registrarCierreDeSesion`, que es del marco. Echar a la persona de la
aplicación entera no puede estar en un módulo; eso fue lo que motivó montar el registro.

### El primer ciclo del proyecto

Seis nombres que el módulo usa y no recibe. Cinco vienen de otros módulos:

    LRFormato    escapeHtml, normalizeText
    LRIdentidad  suitePersonKey, currentSuiteUserKey
    LRSupabase   ensureSharedPendingClient

La segunda línea es un **ciclo**: este módulo usa `src/core/identidad.js`, y a `identidad.js` el index
le inyecta `panelSuite` y `getSuiteAccessSession`, que son de aquí. No se muerde la cola porque las dos
direcciones van por caminos distintos —una por inyección, la otra por el ámbito léxico compartido— y
porque nadie llama a nadie hasta que el index ha terminado de enchufar las dos cosas.

Funciona, pero es el primer ciclo que aparece y conviene no fingir que no está: quien quiera separar
estos dos archivos tiene que romperlo antes, y la forma natural es que `identidad.js` deje de pedir el
estado y lo reciba ya resuelto.

### Los huecos que llevaban veintiséis tandas acumulándose

Al borrar una declaración, `sacar-modulo.cjs` se llevaba la línea pero dejaba **la línea en blanco de
encima y la de debajo**. Cada extracción dejaba un vacío de dos o más donde había código, y nadie lo
miró nunca. El index había acumulado **90 rachas de tres o más líneas en blanco, 781 líneas, con una
racha de 40 seguidas**.

No rompe nada. Hace el archivo más difícil de leer, que es exactamente lo que estas extracciones
vienen a arreglar. Arreglado en la herramienta: tras borrar cada pieza deja como mucho dos líneas en
blanco, que es lo que separa dos funciones en este archivo.

La extracción se **rehízo entera** con la herramienta ya arreglada, en vez de parchear el index a
mano: así lo que queda es exactamente lo que produce la herramienta y se puede volver a producir. Las
rachas bajaron de 90 a 88, y el index cayó 641 líneas en vez de 583.

Las 781 viejas siguen ahí: limpiarlas es una pasada aparte y no tiene que ir mezclada con un refactor.

### Cuando un bloque de pruebas queda partido en dos archivos

Siete pruebas tuvieron que adaptarse, y dos de ellas enseñan algo que no había salido antes: **lo que
recortaban dejó de estar en un solo sitio**.

`tests/sesion-volcar.cjs` recortaba «desde `SUITE_AUTH_COOKIE_CHUNK` hasta `writeStoredJson`», que en
el index eran dos extremos contiguos. Ahora las cookies y `suiteAuthStorage` están en el módulo y
`volcarSesionGuardada` con sus oyentes se queda en el index. Recorta una mitad de cada archivo, que es
lo que hay.

`tests/pendientes/arranque-visible.mjs` buscaba `arrancarSuite` y el disparo contra `DOMContentLoaded`
en el mismo trozo. `arrancarSuite()` se fue al módulo y el disparo se queda en el index, que es quien
sabe cuándo arrancar. Buscar las dos en el concatenado habría pasado **sin que ninguna de las dos
estuviera donde toca**, y eso es peor que fallar.

La regla que sale de aquí: cuando una prueba comprueba que dos piezas casan y las piezas se separan,
hay que separar la prueba también. Concatenarlo todo es cómodo y deja de comprobar lo que comprobaba.

Por lo mismo, en `tests/estado-suite.cjs` la prueba de que `signOutSuite`, `recoverSharedSession` y
`registrarCierreDeSesion` siguen tocando el objeto mira **el index a secas**, no el concatenado: esas
tres se quedan a propósito y lo que vigila es justamente eso.

### Comprobado

- **518 pruebas, 0 fallos** en los seis pasos del CI en local.
- **17 de 17 mordidas**, entre ellas quitar el disparo del `DOMContentLoaded`, volver a declarar
  `arrancarSuite` en el index, llevarse `writeStoredJson` al módulo y dejar de recuperar uno de los
  veinte nombres que solo viajan a los `configurar()` ajenos.
- **Las 62 piezas idénticas carácter a carácter** a como estaban en el index, re-sangradas y nada más.
  542 líneas, las mismas que midió la herramienta.
- **85 llamadas** contra `0d552c6` y contra la rama, en el **mismo puerto**: **85 idénticas, 0
  diferencias**. El guion es el mismo por los dos lados y llega a cada función por el camino que ese
  lado tiene —en la rama, 25 de los 63 nombres solo existen dentro del módulo porque el index no los
  usa—. Lo que se compara es la función, no el camino.
- En el navegador: consola sin errores y la portada del login dibujada, que la pinta `suiteGate` desde
  el módulo.

### El objeto que ya estaba a medias

Vigesimoctava tanda. Once «let» sueltos entran en **`sincro`**, el objeto que agrupó otros ocho hace
catorce tandas. La familia `shared` pasa de **trece congelables a cero** y la extracción queda
desbloqueada: 27 declaraciones y 273 líneas esperando.

Lo distinto de esta tanda no es lo que se hizo, es lo que se encontró al mirar: **el objeto ya
existía**. `const sincro = {...}` llevaba catorce tandas en la línea 12191, justo en medio del bloque
de declaraciones, con ocho campos y un comentario por campo diciendo «antes sharedPendingAvailable»,
«antes sharedLiveChannel». Los trece que congelan ahora son **el resto del mismo estado**.

Se agrupó por tandas porque la razón para agrupar cambió. Las ocho primeras entraron porque
`signOutSuite` las escribía y el código de sincronización también: dos lados escribiendo. Las once de
ahora entran porque el index las **lee** y las funciones que las escriben se van al módulo. Misma
cura, enfermedad distinta.

Lo fácil era hacer un `panelShared` al lado y seguir. Habría sido la peor de las dos salidas: dos
objetos describiendo lo mismo y nadie sabiendo en cuál mirar. **Un objeto por asunto, no uno por
tanda.** Lo mismo con la guarda: `tests/estado-sincronizacion.cjs` ya existía, y se amplió en vez de
nacer un `estado-shared.cjs` al lado.

### Lo que se dejó fuera, que es media decisión

De las dieciocho variables `shared*` del bloque, entraron **once**. Las siete que se quedaron fuera no
se olvidaron:

    sharedPendingInitializing            privadas de funciones que se van
    sharedPendingSaveTimer               enteras al módulo: nadie de fuera
    sharedPendingRemoteDirty             las lee, así que allí dentro irán
    sharedLiveRetryDelay                 de «let» y bien están
    sharedPendingResumeListenersReady

    sharedSessionRecovery                el candado de reentrada de
    sharedSessionRecoveryFailures        recoverSharedSession: es la sesión
                                         de Supabase, no esta base

Meterlas habría hecho **público lo que es privado**, que es lo contrario de lo que se busca: un campo
de un objeto de estado lo puede tocar cualquiera, y un `let` dentro del módulo no. Que los nombres
empiecen igual no las hace lo mismo. **Un objeto de estado no es un cajón de todo lo que comparte
prefijo.**

Las dos de la sesión tienen consecuencia: la semilla de la extracción tendrá que ser
`hared(?!SessionRecovery)|SHARED`, porque `hared|SHARED` se las lleva y vuelven a congelar. Medido: con
la semilla ajustada son **27 declaraciones, 273 líneas y cero congelables**.

### Dos cosas que aprendió la herramienta

`agrupar-estado.cjs` solo sabía crear objetos nuevos, así que aprendió dos banderas:

- **`--ampliar`**: los campos entran antes del `};` del objeto que ya está, en vez de crear uno. La
  comprobación de orden pasa a mirar la línea de ese objeto, porque ahora una declaración que esté
  **por encima** de él baja al entrar.
- **`--solo`**: el grupo son exactamente los `--campo` que se escriban, y el prefijo deja de decidir
  quién entra. Hizo falta porque `shared` casaba dieciséis variables y solo once debían entrar. Hay
  que escribir las once a mano, y es deliberado: si entrar al objeto se decide con una lista escrita
  en el comando, queda escrito quién entra y la revisión puede discutirlo.

Además dice en voz alta cuáles deja fuera. Si en esa lista sobra una, lo que viene detrás es una
extracción que se congela, y eso se tarda media tanda en ver.

El parche de `--ampliar` reventó a la primera: `cierre` se usaba en la lista de cortes y estaba
declarado veinte líneas más abajo. **Es la misma enfermedad que esta herramienta vigila en el
index** —un valor que nombra algo declarado después—, cazada por la herramienta al reventar ella
misma. El index no se llegó a tocar.

### El puente que la agrupación deja sin razón de ser

`window.LRSupabase.configurar()` recibe dos flechas:

    leerCliente: () => sincro.cliente,
    guardarCliente: (cliente) => { sincro.cliente = cliente; },

Ese puente existe **porque el cliente era un `let` que se reasigna**: `src/core/supabase.js` no podía
recibir la variable, así que recibe dos funciones que la leen y la escriben por él. Ahora que es un
campo de un objeto, el módulo podría recibir `sincro` y escribir `sincro.cliente` directamente.

No se ha tocado en esta tanda: cambia el contrato de otro módulo y sus pruebas, y mezclarlo con la
agrupación habría hecho el cambio más difícil de revisar. Queda apuntado, porque es exactamente la
clase de andamiaje que estas agrupaciones vienen a quitar.

### Cuando una prueba traduce en un solo sitio

`tests/pendientes/tira-de-estado.mjs` ya tenía, de la primera agrupación, un mapa que traducía los
nombres viejos a campos de `sincro`, para que los casos pudieran seguir diciendo
`{sharedPendingStatus: 'error'}` —que se lee— en vez de `{sincro: {estado: 'error'}}`. Esta tanda solo
añadió cuatro entradas a ese mapa.

Es lo contrario de lo que hicieron las otras cinco pruebas, que escriben `sincro.x` directamente. Las
dos formas valen, y la diferencia es para qué es la prueba: la de la tira describe **situaciones**
—«está guardando», «se cayó la red»—, y ahí el nombre de la situación importa más que el del campo.
Las otras comprueban **código**, y ahí lo que importa es el campo.

### Comprobado

- **524 pruebas, 0 fallos** en los seis pasos del CI en local. Seis archivos adaptados.
- **16 de 16 mordidas**, entre ellas quitar un campo de los nuevos y otro de los viejos, cambiarlos de
  orden, aplanar `salud` a un booleano, meter en el objeto una de las siete que van fuera, y que
  `applySharedPendingRow` deje de devolver la bandera en su `finally`.
- La cuenta de la herramienta cuadra exacta: **87 apariciones desaparecen = 76 usos + 11
  declaraciones**.
- **67 llamadas** contra `c2c3507` y contra la rama, en el **mismo puerto**: **67 idénticas, 0
  diferencias**. Entre ellas diecisiete casos de la tira de estado con su HTML. El guion es el mismo
  por los dos lados y pone cada valor donde ese lado lo tenga —en el campo si existe, en la variable
  suelta si no—, así que lo que se compara es lo que la persona ve.
- En el navegador: consola sin errores, los diecinueve campos en su orden, los once nombres viejos
  dando `ReferenceError` y las siete de fuera todavía sueltas.

Una mordida salió defectuosa y pasó por guarda que se escapa: la línea de `copiaIntentada` lleva siete
espacios antes del comentario y yo escribí diez. **Tercera vez que una mordida mal escrita se disfraza
de guarda que no muerde**, y van tres causas distintas: una subcadena que casa de más, un recorte que
muerde otra función y ahora unos espacios mal contados. Conviene mirar el fallo antes de creerse que
la guarda está mal, porque la mordida es código nuevo sin revisar y la guarda lleva tandas pasando.

### El agujero que deja agrupar por prefijo

Vigesimonovena tanda, primera mitad. Dos «let» más entran en un objeto: `lastSeenRemoteStamp` a
**`sincro.ultimoVistoRemoto`** y `pendingStateVersion` a **`tablero.version`**. La extracción de la
sincronización pasa de **12 funciones expulsadas a 7** y de proporción **11 a 18**.

No se buscaron: los destapó la extracción al negarse. Al ir a sacar el módulo, la herramienta echaba
del grupo a doce funciones de la familia, y nueve de ellas salían por estas dos variables. Agrupar
`shared` dejó fuera dos que eran del mismo estado **porque no se llaman `shared*`**.

Ese es el fallo de método, y tiene nombre: **agrupé por prefijo, y el prefijo del nombre no es el
asunto de la variable**. `lastSeenRemoteStamp` es el `updated_at` de la fila compartida que este
navegador ya tiene fusionado —lo dice su propio comentario— y lo tocan cuatro funciones de la familia
y ninguna de fuera. Era estado de la sincronización desde el primer día. Lo mismo valdría para
cualquier variable del montón que alguien bautizara `remoteStamp` o `syncVersion`.

La semilla sirve para *encontrar* candidatos, no para *decidir* el grupo. Lo que decide sigue siendo
quién lee y quién escribe cada variable, y eso hay que mirarlo nombre a nombre.

### Dos objetos, no uno

Las dos variables son del mismo problema y van a objetos distintos:

| variable | va a | por qué |
|---|---|---|
| `lastSeenRemoteStamp` | `sincro.ultimoVistoRemoto` | dice **qué he visto de fuera**: la tocan cuatro funciones de la sincronización y ninguna más |
| `pendingStateVersion` | `tablero.version` | dice **por dónde voy yo**: de las diez que la tocan, seis son del tablero —`touchTaskStateVersion`, `loadTaskState`, `applyTaskSyncPayload`— |

La distinción no es cosmética. Si la versión viviera en `sincro`, el módulo de sincronización se
llevaría **la versión del contenido**, y el día que el tablero salga por su cuenta tendría que
pedírsela prestada al transporte. Hay una prueba que lo vigila: `estado-tablero.cjs` comprueba que
`version` **no** aparezca dentro de `sincro`, porque esa decisión se deshace sin querer con solo mover
una línea de objeto.

### Lo que la herramienta sabía y no decía

`cerrar-grupo.cjs` guardaba desde la primera tanda, en una lista llamada `expulsadas`, **a quién
echaban los cortes 1 y 2 y por culpa de quién**. No lo imprimía nunca. Con 39 declaraciones en la
semilla, 27 en el grupo y 25 inyecciones, no hay forma de juzgar si el corte está bien puesto o parte
la familia por la mitad: hace falta saber a quién echó.

Ahora lo dice, y el diagnóstico salió de una lectura:

    applySharedPendingRow       <- renderTasksIfActive (marco), pendingStateVersion (let vivo)
    pullSharedPendingState      <- lastSeenRemoteStamp (let vivo)
    publishSharedChangedPing    <- pendingStateVersion (let vivo)
    saveSharedPendingState      <- lastSeenRemoteStamp (let vivo)

Dos nombres repetidos nueve veces. Si la herramienta lo hubiera dicho en la tanda anterior, las dos
variables habrían entrado entonces.

Las siete que siguen fuera lo están **todas por el marco** —`renderTasksIfActive`,
`renderPresenceFromSync`, `state`—, más `recoverSharedSession`, que es del marco por decisión tomada
dos tandas atrás. Ningún «let» bloquea ya nada, y el corte quedó donde tiene que estar: lo que repinta
la pantalla se queda, lo que habla con Supabase se va.

### Dos mordidas que no cazó nadie

Las guardas nuevas pillaron doce de las trece mordidas a la primera, y las dos que se escaparon eran
**huecos de verdad**: nada comprobaba que `saveSharedPendingState` apuntara lo último visto ni que
`touchTaskStateVersion` subiera la versión. Es lo mismo que la guarda vieja ya hacía con
`signOutSuite` —«si deja de apagar la sincronización, cerrar sesión no la apaga»— y a los campos
nuevos se les olvidó.

Los dos fallos que esas pruebas ahora impiden no dan error por ninguna parte:

- Si quien guarda deja de apuntar lo visto, **cada sondeo se cree que hay algo nuevo** y baja la fila
  entera. Egress que se paga, y nada falla.
- Si `touchTaskStateVersion` deja de subir la versión, el tablero de esta pestaña **parece viejo para
  siempre** y lo que escriba se lo come la copia de enfrente, en silencio.

Añadir una guarda por campo nuevo no basta: hay que añadir una por **razón de ser** del campo.

### El instrumento, otra vez

La primera comparación dijo que difieren siete líneas de dieciocho. Ninguna era del código:

- `pendingSyncSourceId` lleva un `Math.random()` y cambia en cada carga.
- `currentPendingBackup` pone la hora en `createdAt`.
- Y la versión del estado la deja guardada `loadTaskState` **de la ejecución anterior en el mismo
  origen**, que es mi propio guion contaminando la medición siguiente.

Las tres normalizadas, las diecisiete líneas salieron idénticas. Es la segunda vez que el instrumento
se mide a sí mismo —en la vigesimosexta fue la clave del `localStorage` donde guardaba los
resultados—, y las dos veces el síntoma fue el mismo: diferencias que no se explican mirando el
diff. **Cuando una comparación difiere en algo que el diff no toca, sospechar del instrumento antes
que del código.**

### Comprobado

- **525 pruebas, 0 fallos** en los seis pasos del CI en local. Ninguna hubo que adaptarla: ninguna
  nombraba las dos variables.
- **13 de 13 mordidas**, con dos guardas nuevas escritas para las dos que se escaparon.
- Las dos cuentas de la herramienta cuadran exactas: **6 = 5 usos + 1 declaración** y **24 = 23 + 1**.
- **17 llamadas** contra `4a0fe32` y contra la rama, en el **mismo puerto**: **17 idénticas, 0
  diferencias**, entre ellas los cuatro casos de `touchTaskStateVersion` y la carga que viaja por el
  canal con tres versiones distintas.
- En el navegador: consola sin errores, `sincro` con veinte campos y `tablero` con tres.

Cuatro mordidas de la primera pasada dieron error en vez de resultado: el recorte del objeto acababa
**antes** del `};`, así que al último campo le faltaba su salto de línea y una mordida contra él no
casaba nunca. Son las cuatro primeras de la lista y las cuatro apuntaban al último campo, que era
justo el recién llegado.

### La sincronización sale del índice

Vigesimonovena tanda, segunda mitad. Treinta y dos declaraciones y 423 líneas salen a
**`src/modules/lista-pendientes/sincronizacion.js`** (global `LRPendientesSincronizacion`, 584 líneas
con su cabecera). El índice baja de 26.856 a **26.407 líneas**.

Es el módulo que más depende de otros de todos los sacados hasta ahora, y eso tenía que quedar
escrito, no descubrirse al copiarlo.

### Trece nombres de cinco módulos que no llegan por configurar()

El contrato de la casa inyecta las dependencias por `configurar(deps)`. Pero un módulo también usa
nombres que **ya están en el ámbito léxico global** cuando su archivo carga, porque el índice los
desestructuró antes de `window.LR*`. Esos no aparecen en ningún `configurar()` y no los ve nadie:

| de dónde | qué usa |
|---|---|
| `LRSupabase` | `ensureSharedPendingClient` |
| `LRAcceso` | `getSuiteAccessSession` |
| `LRIdentidad` | `currentSuiteUserName` |
| `LRPendientesFormato` | `isSharedAuthError`, `sharedRowStamp`, `isSharedChannelDown`, `isStorageCapacityError` |
| `LRPendientesCronometro` | `TIMER_STORAGE_KEY`, `sharedTimerPayload`, `mergeTaskTombstones`, `mergedTaskTimerForSharedSave`, `applyTaskTimerSnapshot`, `mergeArchivedTaskTimer` |

En la Suite funciona porque las etiquetas `<script>` van en ese orden. **En otro proyecto, no**: hay
que llevarse esos cinco módulos o escribir esos trece nombres. La cabecera del módulo los lista por
origen, y esa lista es la única forma de saber qué más hay que copiar.

Medirlo costó dos intentos. El primero dio **32 nombres**, y diecinueve eran locales: mi recolector de
variables ligadas miraba solo el nodo, así que un `const { data, error } = await …` de la línea cinco
no tapaba el `error` de la línea tres del mismo `try`. Hay que recoger **las declaraciones de todo el
bloque**, no las del nodo que se mira.

### Cinco «let» que no se exportan a propósito

`sharedPendingInitializing`, `sharedPendingSaveTimer`, `sharedPendingRemoteDirty`,
`sharedLiveRetryDelay` y `sharedPendingResumeListenersReady` son las cinco que la tanda anterior dejó
fuera de `sincro` por privadas. La herramienta las metió en el `api` igual que a todo lo demás, y ahí
**exportarlas es el corte 3 del revés**: el índice haría `const {x} = window.LRModulo`, que es una
foto; el módulo reasignaría su `let` y el índice seguiría mirando el valor de arranque. No falla nada:
enseña viejo.

Fuera del `api`. Y para que no vuelva a pasar, una guarda nueva: **ningún módulo exporta un «let» que
él mismo reasigna**. Encontró dos más, en módulos sacados hace tandas: `cronometro.js` exportaba
`taskTimerInterval` y `agente-nucleo.js` exportaba `agenteResumenTimer`, los dos identificadores de
temporizador. Hoy no rompen —nadie los desestructura— pero son la trampa cargada. Los dos, fuera.

### Lo que las guardas no vigilaban

Las mordidas de esta tanda destaparon **cuatro huecos**, y tres de ellos eran de guardas que ya
existían y habían dejado de servir:

- `sacar-modulo.cjs` escribe **«RELLENA AQUÍ»** dentro de cada módulo nuevo para que nadie publique
  uno sin explicar qué es. Se quita al escribir la cabecera de verdad, pero **nada lo comprobaba**:
  esta vez sobrevivió a la extracción y lo pilló de rebote el comparador de piezas. Ahora hay guarda.
- `NO_SE_MUDA`, la lista de estado que un módulo no debe traerse, nombraba `sharedPendingAvailable`,
  `sharedLiveChannel`, `sharedLiveReady` y `sharedLiveSubscribed`. La tanda anterior los metió dentro
  de `sincro` y nadie tocó la lista: **llevaba una tanda entera vigilando nombres muertos**, que es no
  vigilar nada. Ahora nombra `sincro` y `tablero`.
- Nada comprobaba que `configurar()` **recoja de verdad** cada nombre que el índice le pasa. Quitar un
  `if (deps.x !== undefined)` deja al módulo con el muñón para siempre: un objeto vacío, una función
  que no hace nada. No falla; enseña vacío.

Afinar las dos primeras enseñó algo: **un muñón no siempre es `= {};`**. `agente-nucleo.js` declara
`let tablero = {tareas: [], completadas: []}` para no reventar si alguien lo lee antes de
`configurar()`, y eso es más seguro, no menos. Lo que separa un muñón de estado mudado no es su forma:
es **si el módulo lo recibe**. Lo declara y lo recibe, muñón; lo declara y no lo recibe, se lo trajo.

También salió que hay dos contratos conviviendo: las primeras tandas escribieron `if (deps.x)` y las
de ahora `if (deps.x !== undefined)`. La segunda es la buena —la primera se deja fuera un `0`, un `''`
o un `false`—, pero para una función o un objeto da igual, así que la guarda acepta las dos en vez de
reescribir ocho módulos que funcionan.

### Y una atribución mía, mal

Escribí una guarda diciendo que `loadSharedPendingDb` compara el sello remoto. No lo hace: esa
comparación está dentro de **`saveSharedPendingState`**, y es el «¿cambió la fila mientras yo
guardaba?» de antes de escribir. La prueba falló y tenía razón.

De paso apareció que `ultimoVistoRemoto` lo escriben **dos** funciones y lo leen **dos**, no una de
cada: `saveSharedPendingState` tras escribir y `pullSharedPendingState` tras bajar la fila; el sondeo
corto y la comprobación de antes de guardar. Las cuatro tienen guarda ahora, cada una con su razón de
ser escrita al lado.

### Comprobado

- **570 pruebas, 0 fallos** en los seis pasos del CI en local (457 + 1 + 16 + 94 + 1 + 1).
- **32 de 32 piezas idénticas** carácter a carácter contra el índice de antes, sin contar los
  veinticuatro muñones, y **0 declaraciones** del grupo quedándose en el índice.
- **15 de 15 mordidas**, con cuatro guardas nuevas y una mordida retirada por no describir un fallo.
- **21 llamadas** contra `c399928` y contra la rama, en el **mismo puerto**: **21 idénticas**, incluidas
  las cuatro claves de la tabla, la carga que viaja por el canal, el objeto de salud y encolar un
  guardado sin cliente.
- En el navegador: el módulo exporta **28**, el índice recupera **19**, las ocho que se quedaron siguen
  siendo funciones del índice, los cinco «let» privados no asoman, y `sincro` dentro del módulo es **la
  misma referencia** que la del índice, no una copia.
- El 401 de la consola sale **igual en el commit anterior**: es la petición sin sesión de la portada.

### El prefijo también mete de más

Trigésima tanda, primera mitad. Siete «let» sueltos entran en **dos** objetos: `dialogoListas` (la
ventana de «Crear lista» y el menú de cada pendiente, cinco campos) y `cierreTarea` (qué tarea se
acaba de cerrar y qué avisar, dos). La extracción de la lista de pendientes pasa de **6 congelables a
0** y queda en 71 declaraciones y 838 líneas con 29 inyecciones: **proporción 29**, la mejor medida
hasta ahora.

La tanda anterior enseñó que agrupar por prefijo **deja fuera** estado del mismo asunto con otro
nombre. Esta enseña la otra mitad: también **mete dentro** cosas que no son del asunto.

`tasksRerenderPending` casaba con la semilla `ending|PENDING` y el módulo se la habría llevado. No es
estado de los pendientes: es «pendiente de repintar». La escribe `renderTasksIfActive` y la lee
`escucharSalidaDeFoco`, las dos del marco. Acaba en «Pending» por casualidad gramatical, y el remedio
no es agruparla —meterla en un objeto para que no congele sería esconder el error— sino **sacarla de
la semilla**: `^(?!tasksRerenderPending$).*(?:ending|PENDING)`. Eso solo bajó de 6 congelables a 5 y
no perdió nada, porque nunca fue del grupo.

Lo contrario pasó con `ultimaFirmaPresencia`, que no casa con la semilla y expulsaba a
`writePendingPresence` por el corte 2. Es **privada de esa función**: solo la toca ella. Meterla en un
objeto habría hecho público lo privado; **añadirla a la semilla** la manda al módulo con su función y
recupera la función entera. De 15 expulsadas a 14.

Dos variables, dos problemas opuestos, dos remedios opuestos, y ninguno es «agrupar».

### Dos objetos porque son dos asuntos

Las siete que quedaban no eran un grupo: eran dos, y se ve en quién las toca.

| objeto | campos | quién los toca |
|---|---|---|
| `dialogoListas` | `abierto`, `borradorNombre`, `borradorIds`, `menuAbiertoId`, `borrarArmadoId` | las mismas siete funciones del diálogo y el menú, ninguna de fuera |
| `cierreTarea` | `ultimaTarea`, `aviso` | `moveTaskToCompleted` y `restoreCompletedTask` escriben, `pendingTaskNoticeHtml` lee |

Dos de los siete nombres no empiezan por «pendingList» ni por «pending»: `openPendingListMenuId`
empieza por «open» y `lastClosedTaskKey` por «last». Buscarlos por prefijo no los habría juntado nunca
con los suyos. Hay una prueba que comprueba que cada objeto está **al lado de las funciones que lo
tocan** —menos de treinta líneas— porque juntarlos los dos arriba del todo sería volver al cajón.

Y apareció una quinta que ninguna herramienta señalaba: **`pendingListDialogOpen`**. No congelaba a
nadie, pero es del asunto, así que entra. Para encontrarla hizo falta preguntar al revés —dadas estas
funciones, qué «let» tocan— en vez de partir del nombre. El script que lo hace, `vecinas31.cjs`, es lo
que ayer habría encontrado `lastSeenRemoteStamp` sin esperar a que la extracción se negara. En todo el
script hay **35 «let» de primer nivel**: ese es el total de lo que puede congelarse, y revisarlos uno
a uno es trabajo de una tarde, no de una tanda.

### Lo que se queda fuera, y por qué

- **`pendingListCatalog`**: es el dato guardado, no la pantalla. Lo tocan otras cuatro funciones
  (`createPendingList`, `deletePendingList`, `savePendingListCatalog`, `pendingLists`).
- **`closingTaskIds`** y **`restoringTaskKeys`**: son del asunto del cierre, están justo encima, y son
  `const` que se mutan. Nadie las reasigna nunca, así que no congelan a nadie y meterlas sería ruido.
  **Lo que decide quién entra no es de qué va la variable: es si reasignarla deja a alguien mirando el
  valor viejo.**
- **`liveActivityMessage`**: expulsa a `pendingNotificationsHtml`, pero esa función sale igualmente por
  `state`, del marco. Agruparla no habría desbloqueado nada, así que no se tocó.

### Un detector que contaba mal

El análisis de quién lee y quién escribe dijo que `tasksRerenderPending` **no la lee nadie**, lo que
habría sido código muerto. No lo era: `ts.isPrefixUnaryExpression` abarca el `!`, así que
`if (!tasksRerenderPending)` contaba como **escritura** y la única lectura quedaba invisible. Solo `++`
y `--` escriben.

El fallo importa más de lo que parece: lo que decide a qué objeto pertenece una variable es
exactamente la lista de quién la lee y quién la escribe. Un detector que cuenta mal manda la variable
al cajón equivocado, y eso no lo cazaría ninguna prueba.

### Cinco anclas que no eran únicas

Cinco veces esta tanda un reemplazo de texto apuntó a más de un sitio, cada una por un motivo
distinto, y conviene tenerlas juntas porque el síntoma siempre es el mismo:

1. **Una raya de comentario** (`// ── ... ────`) tiene tantos «─» como haga falta: contarlos a ojo es
   perder un intento. Se lee la línea real del archivo por un trozo suyo.
2. **`aviso: "",`** existe en otros dos objetos del index. Un campo se ancla **dentro de su objeto**,
   nunca contra el archivo entero. Igual que `guardando: false,` dos tandas atrás.
3. **Una tercera aserción escondida** al final de una línea larga, que el `cut -c1-150` de mi propia
   consulta recortó. Si se va a reemplazar una línea, hay que leerla entera.
4. **`dialogoListas.menuAbiertoId = "";`** sale cuatro veces con la misma sangría. Lo que sí es único
   es la función entera: se muta el recorte y se cambia el recorte.
5. **`cierreTarea.aviso =`** es única como línea pero es **prefijo** de otras cuatro escrituras. Un
   ancla que es prefijo de otra línea necesita llevar su fin de línea dentro.

### Comprobado

- **584 pruebas, 0 fallos** en los seis pasos del CI en local (469 + 1 + 16 + 94 + 1 + 1), con una
  guarda nueva de doce pruebas para los dos objetos.
- Las dos agrupaciones cuadran exactas: **36 = 31 usos + 5 declaraciones** y **17 = 15 + 2**.
- **13 de 13 mordidas.**
- **10 llamadas** contra `bf633a2` y contra la rama, en el **mismo puerto**: **10 idénticas**, entre
  ellas abrir la ventana, escribir un borrador, cerrarla y comprobar que el borrador quedó limpio, el
  aviso del cierre pintado y el botón de lista con su menú abierto.
- En el navegador: los dos objetos con sus campos en orden, los siete nombres viejos dando
  `ReferenceError`, las cinco de fuera vivas y sueltas, reasignar cualquiera de los dos da
  `TypeError`, y la consola limpia.

Tres pruebas hubo que adaptar, las tres por la misma razón: montan un entorno falso y declaran a mano
lo que la función recortada necesita. Al agrupar, esas funciones nombran el objeto, así que el entorno
tiene que darles el objeto. Una de ellas, `cierre-seguro.mjs`, tiene **dos** entornos, y el segundo
—el que recorta `handleTaskModuleClick`— también lo necesitaba.

### El módulo más dependiente de todos

Trigésima tanda, segunda mitad. La lista de pendientes sale a `lista.js`: **71 declaraciones, 1.093
líneas**, 29 inyecciones, **proporción 29** —la mejor de las once extracciones—, y el índice baja de
26.450 a **25.492 líneas**. Con las dos mitades, la tanda quita **958 líneas** del índice.

Y aun así este módulo es el que peor se copia a otro proyecto, por una razón que no se ve en ninguna
de esas cifras: **usa 41 nombres que no declara ni recibe**, de **nueve** módulos distintos. Los
anteriores tenían trece, de cinco. Funcionan porque el índice los desestructura antes en el ámbito
global del script, así que nadie los ve y nada los declara. Están listados en la cabecera por su
origen, agrupados por módulo, que es lo único que convierte «este archivo no arranca» en «faltan
estos nueve».

La proporción dice cuánto código sale por cada cable que hay que enchufar. No dice cuántos cables hay
escondidos.

### Un cajón honesto es mejor que cinco módulos inventados

Las 71 declaraciones **no son un asunto**. Son cinco: los catálogos que viven en este navegador
(categorías, listas, vista del tablero), las copias locales de seguridad, las tres funciones de
fusión que deciden qué gana cuando la misma tarea cambió aquí y allá, la presencia con su semáforo, y
los trozos de HTML que no son el tablero.

Lo que las une es **a quién no necesitan**: ninguna llama a `renderTasksIfActive` ni toca `state`, que
es justo lo que mantiene dentro del índice a las trece que se quedaron. Partirlo en cinco módulos
sería rediseñar, y una tanda de extracción no rediseña: movería las mismas líneas y además habría que
inventarse cinco fronteras que nadie ha probado. Se saca como está, y la cabecera dice en su primera
línea que son cinco cosas, para que el que lo copie sepa lo que se lleva.

### Lo que encontró el cableado, no las pruebas

Al mirar dónde enchufar las 29 inyecciones salieron tres cosas que ninguna prueba vigilaba:

**`applyingPresenceSync` no se pone en `true` en ningún sitio.** Se declara en `false`, hay un
`if (applyingPresenceSync) return;` que la mira, y nadie la enciende —tampoco antes de esta tanda, así
que no la rompió la extracción—. La guarda no se dispara jamás: o falta quien la encienda, o sobra.
Se deja exactamente igual, con el aviso escrito encima, porque cambiarla es cambiar comportamiento y
esto es una mudanza.

**`manualPendingCategories` se exporta y puede.** El módulo solo la muta —`unshift` y asignación por
índice—, nunca la reasigna, así que la lista es siempre la misma y la foto que tiene el índice sirve.
Importa porque el índice se la pasa a `LRPendientesAgente`: si la reasignara, el agente se quedaría
con las categorías de arranque para siempre.

**`pendingListCatalog` se exporta y no puede.** Esa sí la reasigna, dos veces, al crear y al borrar una
lista. Nadie de fuera la usa, así que se quitó del `api`. La diferencia entre las dos no se ve en el
nombre ni en el tipo: **se ve en si alguien la reasigna**.

Y un cuarto, que sí vigilaba una prueba: la guarda escrita ayer —«ningún módulo exporta un `let` que
él mismo reasigna»— encontró **`pendingConnectivityListenersReady`** y **`ultimaFirmaPresencia`** en el
`api` de este módulo. Dos trampas más, cargadas y sin disparar, fuera antes de nacer. Eso es lo que
compra escribir la guarda el día que se entiende el fallo y no el día que explota.

### Una mordida que no cazaba nadie

De las quince mordidas, una se escapó: **declarar en el índice un nombre que el módulo también
declara**. No falla nada —cada lado trabaja con su copia—, y el daño es que crear una lista en una
pantalla no aparecería en la otra. Ninguna de las doscientas pruebas lo miraba.

Ahora sí: una guarda nueva compara las declaraciones de cada módulo con las del índice, saltándose los
muñones, y corre en los treinta y tres. La encontró una mordida, no una prueba, que es exactamente
para lo que están las mordidas.

Otras dos mordidas fallaron por culpa mía y las dos enseñan algo. La de «alejar el objeto de sus
vecinas» metía el relleno **del lado equivocado**: la prueba mide la distancia a la más cercana, y yo
estaba alejando la que estaba lejos. Una mordida que no muerde donde cree da un falso aprobado tan
engañoso como una prueba que no comprueba. Y la de TANDAS no casaba porque el primer nombre de la
lista no era el que yo recordaba: **leer el archivo, siempre**.

### Las pruebas que miran un solo archivo se rompen al sacar un módulo

Cuatro pruebas fallaron tras la extracción y **ninguna señalaba un fallo**. Las cuatro buscaban en
`index.html` una función que acababa de mudarse. Hay dos formas de arreglar eso y solo una aguanta la
tanda siguiente:

- `campana-avisos.cjs` comprobaba que cuatro funciones prestadas **existen**. Da igual en qué archivo:
  ahora mira en los dos.
- `estado-pendientes.cjs` comprobaba que lo dejado fuera sigue **suelto**. Dos de las cinco se fueron
  al módulo con sus funciones, que era el plan: ahora mira si está suelta en cualquiera de los dos, y
  lo que de verdad vigila —que no haya acabado dentro de un objeto— no ha cambiado.
- La prueba de cercanía medía contra **una función concreta**, y las dos se fueron. Ahora mide contra
  «la más cercana de las que lo usan», que dice lo mismo y sobrevive a la próxima mudanza.
- La de cerrar la ventana simplemente busca ahora con dos espacios de sangría en vez de seis.

La regla que queda: **una prueba que nombra un archivo está apostando a que ese código no se mueva
nunca.** Cuando lo que se comprueba es que algo existe o que algo está cerca de quien lo usa, la
prueba debe preguntar por la propiedad, no por la dirección.

### El instrumento, por cuarta vez

La comparación contra `2ec1734` dio primero «difieren 5 de 35», y las cinco eran mías: el id de sesión
de presencia lleva la hora y un número al azar, y eso contaminaba tres llamadas. Normalizado, bajó a
dos. Las dos restantes eran peores: **la lista de presencia tenía dos entradas en un lado y una en el
otro, porque medir el lado viejo había dejado su propia entrada guardada en el mismo origen**. Cada
carga de página añade una.

Cuarta vez en cuatro tandas que una medición se mide a sí misma, y la cuarta forma distinta: antes fue
una versión guardada, un aleatorio y una hora; ahora, una lista que crece con cada visita. Partiendo
de cero a los dos lados: **35 de 35 idénticas**.

### Comprobado

- **611 pruebas, 0 fallos** en los seis pasos del CI en local (498 + 1 + 16 + 94 + 1 + 1).
- **71 de 71 piezas idénticas** carácter a carácter, y **0 declaraciones** en los dos archivos a la vez.
- **15 de 15 mordidas**, con la guarda nueva que hizo falta para la última.
- **35 de 35 llamadas idénticas** contra `2ec1734` en el mismo puerto.
- En el navegador: exporta 68, el índice recupera 53, las tres trampas fuera del `api`, los cinco
  objetos de estado llegando por referencia, 43 globales `LR*`, consola limpia.

Al comparador de piezas le pasó lo mismo que a la guarda de ayer: contaba como muñón todo lo que
tuviera **forma** de muñón, y `pendingConnectivityListenersReady` —un `let … = false` movido de
verdad— se le coló, dejando la cuenta en 70 de 71 sin que faltara nada. **Un muñón no es el que tiene
forma de muñón: es el que `configurar()` recibe.** La lección era de ayer; hoy mordió en la
herramienta de medir en vez de en la de vigilar.

### Que falte un archivo rompa su pestaña, y no la Suite entera

Treinta y una tandas sacando módulos dejaron una factura que no se veía en ninguna métrica: el índice
decía **`= window.LRX;`** a secas veinticuatro veces, y **`window.LRX.configurar({`** otras veintiuna.
Cada módulo que salía añadía una línea más de esas. Un solo archivo que no llegara —un despliegue a
medias, un 404, una caché rancia— hacía que la **primera** de ellas lanzara «Cannot destructure
property of undefined» y matara el script en línea **entero**: con él, el login, el tablero y los
otros treinta y dos módulos que sí habían llegado.

Comprobado escondiendo `src/core/formato.js` en el commit anterior: el script moría en su **segunda
línea** —`escapeHtml` y todo lo de después quedaban sin declarar— y la pantalla se quedaba en
*«Cargando el proyecto… Si no avanza en unos segundos, recarga con Ctrl + F5»* para siempre, sin
decir qué faltaba. Ese es exactamente el síntoma de la captura de la Suite colgada de hace unos
meses.

Con `|| {}` y `?.` los nombres quedan `undefined` en vez de reventar la línea: la Suite arranca, se
puede entrar, y lo único que no funciona es la pestaña que de verdad necesitaba ese archivo. El `?.`
no es invención: la casa ya lo usaba en los ocho `unmount` del cambio de pestaña.

### Media solución es peor que ninguna

Poner la red sola cambia una caída ruidosa por una callada, y eso no es una mejora: es esconder el
problema hasta que alguien entra en la pestaña rota y no entiende nada. Por eso la red viene con una
tabla y un aviso.

La tabla empareja cada global con su archivo, y el aviso, al arrancar, mira quién falta y lo dice
**en pantalla y en la consola, con el nombre del archivo**. «Falta `LRAgenda`» no le sirve a nadie;
«falta `src/modules/agenda/pantalla.js`», sí. El núcleo y las pestañas van separados porque el
mensaje no es el mismo: sin `src/core/formato.js` la Suite no puede arrancar; sin
`src/modules/agenda/pantalla.js` lo único que no va es Agenda.

Dos detalles del aviso que costaron sendos intentos:

- **Cuelga del `<body>` y no de `#app`.** La primera versión detectaba perfectamente y no se veía
  nada, porque el arranque repinta `#app` entero y se llevaba el aviso por delante. La casa ya tenía
  esta lección escrita en el CSS del panel del agente, que cuelga del `<body>` por lo mismo.
- **Se arma con `createElement` y `textContent`, nunca con `innerHTML`.** Aquí no hay `escapeHtml`,
  porque `formato.js` puede ser justo el archivo que no llegó.

### Lo que destapó la prueba de verdad

Escondiendo `src/core/formato.js` con la red puesta, el aviso nombró **dos** archivos: `formato.js` y
`anuncios/anuncios.js`, que yo no había tocado. No era un error del aviso: `anuncios.js` hace
`const {escapeHtml, fmtDateTime, number} = pedir('Formato');` en su nivel superior, así que sin
formato **no se exporta** y arrastra su propia ausencia. Mi grep no lo había visto porque buscaba
`= root.LR` y ese módulo lo pide a través de una función suya.

Es decir: el aviso no solo dice el archivo que falta, también los que se caen con él. Y de paso
enseña que la cadena de dependencias entre módulos es más profunda de lo que dicen las cabeceras.

Lo que **no** se tocó: las llamadas de Prospección que viven dentro de funciones
(`window.LRACRMLeads.uno` y las demás). Esas solo se ejecutan al abrir esa pestaña, así que su daño
ya estaba acotado desde siempre y envolverlas sería ruido. Tampoco se tocó el `pedir()` de
`anuncios.js`: que ese módulo se caiga sin `formato.js` es correcto, y ahora se ve.

### Noventa y tres pruebas rotas, ninguna señalando un fallo

Poner la red rompió **93 pruebas de golpe**, todas por lo mismo: buscaban el texto literal
`} = window.LRX;` o `window.LRX.configurar({`, y la forma había cambiado sin que cambiara lo que
dicen. Seis archivos, nueve sitios.

El arreglo evidente —cambiarlas a la forma nueva— es el malo, porque convierte el próximo arreglo del
índice en otras noventa y tres pruebas rotas. Lo que se hizo fue hacerlas **tolerantes a las dos
formas**: `(?: \|\| \{\})?` y `\??\.configurar\??\.?\(`. Una prueba que solo conoce la forma de hoy
es una prueba que se opone a que el código mejore.

Una de ellas, además, recortaba el bloque con `html.slice(i + 30, fin)` —treinta caracteres contados
a mano— y la llamada con red mide distinto, así que se comía el primer nombre. Ahora corta por el
final del match.

### Una guarda que nació sin vigilar nada

La prueba de cobertura pedía que ningún módulo quedara fuera de la tabla **y** sin `?.`. Parecía
razonable al escribirla; dejó de serlo en cuanto la red puso `?.` en las veintiuna llamadas: a partir
de ahí **todos** los módulos tenían un `?.` en alguna parte, la condición perdonaba a todo el mundo y
quitar un módulo de la tabla no la hacía fallar. Lo cazó una mordida, no yo.

Lo que de verdad dice «el índice depende de este módulo» es que lo **desestructure**: esos nombres se
usan sueltos por todo el script. Con ese criterio la guarda vuelve a morder.

Es la segunda vez en dos tandas que una guarda nueva resulta no vigilar nada, y las dos veces lo
encontró una mordida. **Escribir la prueba no es la comprobación; romperla a propósito, sí.**

### Comprobado

- **621 pruebas, 0 fallos** en los seis pasos del CI en local (508 + 1 + 16 + 94 + 1 + 1), con diez
  guardas nuevas en `tests/arranque-sin-un-archivo.cjs`.
- **11 de 11 mordidas**, incluida la que destapó la guarda que no vigilaba.
- **14 de 14 llamadas idénticas** contra `b43957e` en el mismo puerto **con todos los archivos
  puestos**: la red no cambia nada cuando no falta nada.
- Escondiendo un archivo de pestaña: la Suite arranca, el login funciona y el aviso dice
  `src/modules/agenda/pantalla.js`. Escondiendo uno del núcleo: el aviso dice que no puede arrancar y
  nombra los dos archivos afectados.

Y una advertencia sobre las pruebas de esta tanda: cuatro de las diez fallaron al escribirlas porque
leían **mis propios comentarios** como si fueran código —el ejemplo `= window.LRX;` que explica el
problema y el «nunca con `innerHTML`» que explica el remedio—. Es la misma lección de la tanda
anterior, que ya estaba escrita aquí. Una guarda que mira el índice tiene que mirar solo el código,
siempre, y conviene escribirlo en la propia guarda.

### Seiscientas sesenta y siete líneas que nadie puso

Cada extracción se lleva un bloque de código del índice y deja su hueco. Nadie cuenta los huecos. Al
cabo de treinta y una tandas eran **2.819 líneas en blanco, el 11% del archivo**, con rachas de 35
líneas seguidas en dos sitios y de 30, 27, 25 y 23 en otros cuatro.

Conviene mirar el reparto antes de llamarlo un problema:

| rachas | cuántas | líneas |
|---|---|---|
| de una sola línea | 2.030 | 2.030 |
| de dos o más | 122 | 789 |

Las 2.030 de una línea son separación normal y no sobra ninguna. Lo que sobra son **667 líneas**: lo
que queda al dejar en una sola cada racha de dos o más. No es una cuestión de gusto — son 667 líneas
que hay que recorrer buscando una función, y que ensucian cada diff que pasa cerca.

### Lo que había que comprobar antes de tocar

Dentro de una cadena de plantilla una línea en blanco **es contenido**: quitarla cambia el HTML que
se pinta. El índice está lleno de plantillas que arman pantallas, así que la limpieza no se podía
hacer con un `sed` ni contando líneas. Se sacó con el AST el rango de cada literal del script y se
comprobó racha por racha.

Resultado: **ninguna** de las 122 caía dentro de una plantilla. La comprobación se queda en el script
de todos modos, porque mañana puede haber una.

### Cómo se sabe que solo cambiaron los blancos

Quitando las líneas en blanco a los dos lados y comparando lo que queda: **22.769 líneas de contenido
antes, 22.769 después, 0 distintas**, y el script extraído del índice es **idéntico carácter a
carácter**. Eso es más fuerte que cualquier prueba de comportamiento: dice que el cambio es
exactamente lo que dice ser.

Al medir en el navegador, una sola de las catorce comparaciones difirió: el largo de
`document.body.innerHTML`, por 663 caracteres. No era un fallo — **el `<script>` vive dentro del
`<body>`, así que su texto cuenta como contenido del body**, y 663 son los saltos quitados dentro del
script (667 menos los 4 que estaban fuera de él). Midiendo el body **sin** los scripts, que es lo que
de verdad se pinta, los dos lados dan el mismo largo y el mismo hash.

*Una medición que incluye el código fuente además de lo pintado mide dos cosas a la vez.* Es la misma
familia de la contaminación del instrumento de tandas anteriores, pero al revés: aquí el instrumento
no se ensuciaba solo, es que medía de más.

### La guarda, que es la mitad del trabajo

Limpiar sin vigilar es limpiar otra vez dentro de treinta tandas. `tests/lineas-blanco.cjs` exige que
no haya **ninguna** racha de dos o más, y además que las líneas en blanco no pasen del 10% del
archivo. Las dos hacen falta y vigilan cosas distintas: una mordida que mete una línea en blanco cada
tres —muchas, pero nunca dos seguidas— se escapa de la primera y la caza la segunda.

La guarda **no usa el AST**, aunque el script de limpieza sí: `npm ci` de `tests/calendar` corre en el
**segundo** paso del CI y esta prueba va en el primero, así que typescript no está disponible
todavía. En su lugar mira el archivo entero sin distinguir plantillas, y lleva escrito encima qué
hacer si un día falla por una línea en blanco que sí sea contenido: añadir la excepción a mano y
explicar cuál es, nunca subir el número.

### Comprobado

- **623 pruebas, 0 fallos** en los seis pasos del CI en local (510 + 1 + 16 + 94 + 1 + 1).
- **5 de 5 mordidas**, incluida la que distingue las dos guardas.
- **0 líneas de contenido distintas** y el script idéntico carácter a carácter.
- **14 de 14 medidas iguales** en el navegador contra `e24e3a7` en el mismo puerto, con la de
  `body.innerHTML` explicada y vuelta a medir sin los scripts: mismo largo y mismo hash.
- El índice pasa de **25.588 a 24.921 líneas**, y las líneas en blanco del 11% al 8,6%.

### El acoplamiento que no se ve: el ámbito global léxico

Treinta y dos tandas sacando módulos y ninguna métrica decía esto: **ningún módulo de la Suite es
autónomo**. Diecinueve de los cuarenta y dos que el índice carga usan nombres que **no declaran y no
reciben por `configurar()`** —281 en total—, y funcionan igualmente.

El mecanismo, comprobado en producción:

```
normalizeText      libre = function    window.normalizeText      = undefined
taskDateInputValue libre = function    window.taskDateInputValue = undefined
localDayKey        libre = function    window.localDayKey        = undefined
```

El índice hace `const {normalizeText, escapeHtml, …} = window.LRFormato || {};` a nivel superior de
su `<script>`. Un `const` de nivel superior **no se cuelga de `window`**, pero vive en el ámbito
global léxico, que todos los scripts clásicos de la página comparten. La cadena de ámbitos del IIFE
de cada módulo termina ahí, así que el módulo ve esos nombres sin que nadie se los pase.

Por eso el acoplamiento es invisible por los dos lados: no hay `import`, no hay parámetro, y
`window.loQueSea` da `undefined` aunque el nombre exista y funcione.

### Por qué importa para el encargo

Copiar `src/modules/lista-pendientes/formato.js` a otro proyecto y cargarlo **no da ningún error al
cargar**. El archivo se evalúa, las funciones se declaran, el global aparece. El fallo llega después,
al **llamar** a la función que usa uno de los 39 nombres que faltan, es decir cuando alguien abre esa
pantalla. Un `ReferenceError` en producción, lejos del cambio que lo causó.

Esa es la diferencia entre un módulo que *parece* portable y uno que lo es.

Dos datos que lo confirman desde el otro lado:

- `formato.js` llevaba escrito en su cabecera, literalmente, *«este módulo **no recibe nada**: no hay
  `configurar()`, porque no hay nada que inyectar»*. Es verdad que no hay nada **que inyectar**, y es
  falso que no necesite nada: usa 39 nombres de cinco módulos.
- Los dos únicos módulos **sin una sola dependencia implícita** son `recovery.js` y `reset-page.js`,
  y no es casualidad: son los dos que no viven en `index.html` sino en `recuperar.html`, una página
  sin script gigante del que pescar nombres.

### Esto no se descubrió aquí

El mecanismo ya estaba escrito en tres archivos —`acceso/sesion.js`, `prospeccion/cotizaciones.js` y
`control-automatizacion/panel.js`—, cada uno con su propia redacción, desde las tandas en que
salieron. Lo que faltaba no era saberlo: era **tenerlo en los diecinueve** y que no envejeciera.

Las tres notas antiguas decían además cosas que una lista generada no sabe, y se conservan:
el **ciclo** entre `sesion.js` e `identidad.js` (el primero del proyecto), y por qué
`grafo-modulos.cjs` no ve estas dependencias —solo registra declaraciones cuyo nombre es un
identificador, y `const {a, b} = window.LRModulo` es un patrón—.

### Tres clases de dependencia, y solo una se arregla sola

Cada lista separa:

1. **De otro módulo** (275 de 281): lo exporta un global `LR*`. Para llevarse el archivo hay que
   llevarse ese otro.
2. **Del índice** (6): `taskTimer` en `cronometro.js` —132 veces— y cinco `metricool*`. No los exporta
   nadie: en otro proyecto hay que reimplementarlos.
3. **Del navegador o del patrón UMD**: `module`, `require`, `CSS`, `Notification`… No son
   dependencias y no se listan.

### La guarda, y por qué vive en otra carpeta

Una lista de dependencias que envejece es peor que no tenerla, porque alguien se la cree.
`tests/dependencias/cabeceras.cjs` compara cada cabecera con lo que el AST encuentra hoy, **en los dos
sentidos**: que no falte ninguna y que no sobre ninguna. El segundo sentido es el que se olvida: sin
él una lista solo crece, y acaba mandando a llevarse módulos que ya no hacen falta.

Vive en `tests/dependencias/` y no en `tests/` a propósito: necesita typescript, que se instala en el
paso del CI de `tests/calendar`, **después** del primer `node --test tests/*.cjs`. En `tests/` se
ejecutaría antes de que exista.

### Cuatro veces se equivocó el instrumento, y una fue grave

- **«De otros módulos: 0» en los 46 archivos.** El primer analizador solo entendía una forma de
  exportar. Hay **cuatro formas de construir el objeto** —`const api = {...}` (25 módulos), literal
  (14), UMD con `factory()` (2) y `Object.freeze({...})` (1)— por tres receptores (`root`, `window`,
  `global`). MODULARIDAD decía «cuatro patrones» mezclando las dos dimensiones. *Un cero perfecto en
  una columna es un fallo del instrumento, no un hallazgo.*
- **Dependencias inventadas.** `errors` y `data` aparecían como cables y eran claves de
  desestructuración (`const {errors: _errors} = x`). El detector contaba el nombre de la propiedad
  como una lectura.
- **Una marca que también estaba en la prosa.** La guarda cortaba por la primera aparición del texto
  «DEPENDENCIAS IMPLÍCITAS», y dos cabeceras lo mencionan antes para remitir a la lista. Cortaba en
  la frase y leía una lista vacía.
- **`\s` incluye el salto de línea.** `/^\s*\/\/ DEP…/m` empezaba a casar en la línea **anterior**, el
  índice caía antes del principio real, y el bucle rompía en la primera vuelta. Mismo síntoma que el
  anterior y causa distinta: la guarda acusaba a los diecinueve módulos de no escribir nada.

Las cuatro se cazaron comparando con algo medido aparte, nunca leyendo el código del instrumento.

### Comprobado

- **628 pruebas, 0 fallos** en los siete pasos del CI en local (510 + 1 + 5 + 16 + 94 + 2).
- **6 de 6 mordidas**: borrar una dependencia, borrar la lista entera, dejar una que ya no se usa,
  mentir en la cuenta, usar un nombre nuevo sin apuntarlo, sacar la lista fuera del IIFE.
- **Cero líneas que no sean comentario** en todo el diff de `src/`: 319 puestas, 63 quitadas, ninguna
  de código.
- Mismo hash de lo que se pinta (1209486151) que en producción, 43 globales, consola limpia.
- La cuenta generada coincide con la que `lista.js` y `sincronizacion.js` ya tenían escritas a mano
  (41 y 13), que es la mejor prueba de que el analizador mide lo que decía medir.

### Y una quinta: la guarda pasaba en local y fallaba en el CI

El sexto fallo del instrumento no se vio hasta empujar. La guarda partía la cabecera por «\r\n»
porque en disco estos archivos son CRLF. El CI corre en Linux, y **git entrega LF en el checkout**:
allí «\r\n» no parte nada, la cabecera queda como UNA sola línea y la guarda acusaba a los
diecinueve módulos de no escribir ninguna lista. Verde en local, rojo en CI, que es la peor forma de
equivocarse.

Se arregló con «/\r?\n/», y a partir de ahora se comprueba antes de empujar: copiar el repo a otra
carpeta, pasarlo entero a LF y correr allí la prueba. Son dos minutos y evita un CI rojo.

## Tanda 38: dos funciones puente que sobraban desde hacía dos tandas

El cliente de Supabase lo comparte toda la aplicación. Cuando `supabase.js` salió del índice, ese
cliente era una variable suelta llamada `sharedPendingClient`, y para leerla y escribirla desde el
módulo hacían falta dos funciones puente:

```js
window.LRSupabase.configurar({
  leerCliente: () => sharedPendingClient,
  guardarCliente: (cliente) => { sharedPendingClient = cliente; },
  …
});
```

El rodeo era necesario. Una variable suelta que el índice **reasigna** no se puede compartir: si el
módulo se quedara una copia, seguiría viendo el valor del arranque mientras el índice ya tiene otro.

### Por qué dejó de hacer falta, y nadie lo notó

En la tanda siguiente esa variable pasó a ser `sincro.cliente`: un campo de un objeto que el índice
declara con `const` y que nadie reasigna nunca. **Un campo de objeto sí se puede compartir.** Los dos
lados miran el mismo objeto, y `sincro.cliente = creado` en el módulo se ve en el índice. Desde ese
día los accesores no hacían nada que no hiciera la referencia, pero se quedaron.

No era invisible: `lista.js` y `sincronizacion.js` reciben ese mismo `sincro` y leen `sincro.cliente`
directamente en **quince sitios**. `supabase.js` era el único que daba el rodeo, para lo mismo.

Y la cabecera del archivo llevaba dos tandas mintiendo. Decía que la variable «se queda en el
index.html» y que «la leen veinte sitios del código de sincronización». Las dos cosas dejaron de ser
verdad cuando la variable se convirtió en campo y el código de sincronización salió a su módulo.
**Un comentario que explica una decisión envejece con la decisión, no con el archivo.**

### La regla, que no es «los accesores son malos»

| Lo que se comparte | Cómo | Por qué |
| --- | --- | --- |
| Variable suelta que alguien **reasigna** | Accesores | Compartirla no sirve: la copia se queda vieja |
| Objeto que **nadie reasigna** | Por referencia | Los dos lados miran el mismo; mutar sus campos se ve |

El índice tiene hoy **134 `const` de nivel superior y 24 `let`, de los que 21 se reasignan**. Esa es
la frontera real: lo que vive en un `const` puede viajar por referencia; lo que vive en un `let`
reasignado necesita accesor o no puede salir. Por eso `findPendingTaskById` sigue en el índice: lee
`tasks`, que reescriben trece sitios.

### La guarda, y el control que casi me engaña

`tests/dependencias/accesores.cjs` lee el `<script>` del índice con el AST de typescript, busca las
inyecciones con forma de accesor —`() => X.campo` y `(v) => { X.campo = v; }`— y falla si a `X` no le
hace `X = …` nadie, porque entonces sobra. Con AST y no con una expresión regular porque esa forma
aparece también dentro de comentarios y de cadenas: este mismo documento tiene varios ejemplos.

Seis mordidas, seis cazadas. Pero la mordida que importaba era la séptima, la de control: un accesor
**legítimo** no debe ser acusado, porque un falso positivo obliga a perdonar a mano algo que está
bien, y así es como mueren las guardas. El primer control que escribí —`() => panelClientes.archivadas`—
salió acusado, y estuve a punto de apuntarlo como fallo de la guarda. No lo era: **`panelClientes`
también es un `const` que nadie reasigna**, así que ese accesor también sobraría. El control estaba
mal elegido, no la guarda. Rehecho con `commercialData`, que sí se reasigna dos veces, la guarda lo
perdona. Distingue.

### El caso que queda, declarado en vez de escondido

Queda un accesor de los que sobran: `leerUsuarios: () => panelSuite.users`, de `identidad.js`. Va
aparte y no en esta tanda, porque no es el mismo cambio: ahí el accesor alimenta un adaptador

```js
const suiteUsers = { find: (f) => leerUsuarios().find(f), some: (f) => leerUsuarios().some(f) };
```

que existe para que el cuerpo salido del índice siga escribiendo `suiteUsers.find(...)` igual que
cuando era un array. Pasarle `panelSuite` quitaría el accesor pero no el adaptador.

Está en una lista `PERDONADOS` dentro de la guarda, con su razón escrita, y **la guarda falla también
si una entrada de esa lista ya no existe**. Así, cuando alguien lo arregle, se ve obligado a borrar su
línea en vez de dejarla mintiendo para siempre, que es exactamente lo que le pasó a la cabecera de
`supabase.js` durante dos tandas.

## Tanda 39: el gemelo, y una guarda que había dejado de vigilar su propia intención

El segundo y último accesor de los que sobraban: `leerUsuarios: () => panelSuite.users`, que el
índice le inyectaba a `identidad.js`. Mismo mecanismo que la tanda anterior, mismo motivo para que
sobrara —`panelSuite` es un objeto que declara `acceso/sesion.js` con `const` y no reasigna nadie—,
y un detalle que lo confirma: **los siete sitios que reescriben la lista cambian el campo, no el
objeto.** Cuatro en el `index.html` y tres en `sesion.js`:

```js
panelSuite.users = mergeSuiteUsers(panelSuite.users, [ … ]);   // index.html
panelSuite.users = lista;                                       // sesion.js
```

La cabecera de `identidad.js` decía «suiteUsers lo reescriben siete sitios» desde que el archivo
salió. El recuento dio exactamente siete. **Cuando un comentario viejo resiste la medición, es que
se escribió mirando el código y no de memoria**; los de `supabase.js`, que decían veinte sitios de un
código que ya no estaba, no la resistieron.

### El adaptador se queda, y por qué eso no es incoherente

`identidad.js` no lee la lista directamente: construye

```js
const suiteUsers = {
  find: (f) => (panelSuite.users || []).find(f),
  some: (f) => (panelSuite.users || []).some(f),
};
```

El adaptador existe para que el cuerpo que salió del índice siga escribiendo `suiteUsers.find(...)`
igual que cuando era un array, **no para leer la lista**. Lo único que cambió es de dónde la saca.
Cambiar las cinco llamadas del cuerpo a `panelSuite.users.find(...)` sería tocar el cuerpo movido,
que es justo lo que no se hace en estas extracciones.

### Dos cosas que no estaban en el plan

**El hueco debe estar vacío.** Lo escribí primero como `let panelSuite = {users: []};`, con la
tolerancia dentro. Eso parece una lista propia del módulo, que es exactamente lo que estas
extracciones evitan. Ahora es `let panelSuite = {};`, el mismo patrón de todos los que reciben por
referencia, y la tolerancia vive en el `|| []` del adaptador.

**Y una guarda que llevaba una tanda sin vigilar nada.** La prueba «el estado se queda en la
aplicación» comprobaba que `identidad.js` NO declarase ningún `panelSuite`:

```js
assert.equal(/^\s{2}const panelSuite =/m.test(fuente), false, 'el módulo no guarda su propio estado');
```

Al recibir el objeto, el módulo pasa a declarar el hueco. Con ese regex la prueba **seguía pasando**,
pero por un detalle sintáctico —`let` frente a `const`—, no porque su intención siguiera siendo
cierta. Es el mismo defecto que la guarda de cobertura de la tanda 34, que nació perdonando a todo el
mundo: *una prueba que pasa por la forma y no por el fondo no está vigilando*. Reescrita, ahora exige
que el hueco esté vacío, que es lo que de verdad distingue recibir el estado de tenerlo.

### La mordida que se escapó

Seis mordidas; cinco cazadas a la primera. La que se escapó fue quitarle el `|| []` al adaptador: no
lo cazaba ninguna prueba. Y es la línea que sostiene el blindaje de la tanda 34 — si `sesion.js` no
está, el índice no le pasa `panelSuite`, el módulo se queda con el hueco vacío y
`panelSuite.users.find` reventaría la identidad entera.

Con el accesor viejo también reventaba, así que no es una regresión, pero sí una mejora que nadie
defendía. Prueba nueva: sin la lista, la identidad contesta vacío y no tira. Seis de seis.

### Dónde queda esto

`PERDONADOS`, la lista de excepciones de la guarda de accesores, **se queda vacía**: cero accesores
que sobran en todo el índice. La propia guarda obligó a borrar la entrada en cuanto se arregló, que
es para lo que se escribió así.

## Tanda 40: el segundo corte caducó sin que nadie lo mirara

`gastoMarcaArchivada` llevaba desde la extracción del gasto siendo el ejemplo de manual del segundo
corte: una función que no podía salir con su módulo porque leía `clientesArchivadas`, un `let` suelto
que el índice reasignaba. Una copia de un `let` reasignado se congela, y el panel habría creído que
no hay ninguna marca archivada: **no habría fallado nada, habría enseñado datos viejos.**

Era cierto cuando se escribió. Al ir a moverla, el cuerpo decía otra cosa:

```js
function gastoMarcaArchivada(cuenta) {
  const marca = gastoMarcaDe(cuenta);
  return !!marca && panelClientes.archivadas.includes(marca);   // no clientesArchivadas
}
```

**`clientesArchivadas` ya no existe en el proyecto.** Lo único que quedaba de ella eran los dos
comentarios que la nombraban: el del índice y el de la cabecera del módulo. Hoy la lista es
`panelClientes.archivadas`, un campo de un objeto que el índice declara con `const` y no reasigna
nadie, así que basta pasar el objeto y la función puede vivir donde se usa.

Los tres sitios que el comentario contaba siguen siendo tres. Lo que cambió es qué son:

```js
panelClientes.archivadas = Array.isArray(archivadas) ? archivadas.map(String) : [];
panelClientes.archivadas = siguiente;
panelClientes.archivadas = anterior;
```

Escriben el **campo**, no el objeto. **El recuento era exacto; lo que contaba, no.** Es el tercer
comentario de esta tanda larga que envejece así, después de los dos de `supabase.js`, y los tres
fallan igual: describían bien un código que después se movió debajo de ellos.

### Dónde vive ahora, y qué se lleva

La función se fue junto a `gastoMarcaDe`, que es lo único que usa aparte de la lista, **sin tocar una
línea de su cuerpo**. El índice pierde cuatro líneas y pasa a inyectar `panelClientes` en vez de la
función entera. Una inyección sigue siendo una inyección, pero ahora es de datos y no de
comportamiento: el módulo tiene la lógica y la aplicación tiene el estado, que es el reparto que
persigue todo este documento.

### La prueba, sobre el comportamiento y no sobre la implementación

`tests/gasto-archivadas.cjs` no mira el código: llama a `gastoAusentes()`, que es lo que de verdad
usa la función, y comprueba cuatro cosas.

1. Una marca archivada no pide presupuesto; sin archivar, sí.
2. **Archivar y desarchivar se nota sin volver a configurar.** Esta es la que prueba la referencia: se
   cambia el campo del objeto que ya se le pasó, igual que hacen los tres sitios del índice, y el
   módulo lo ve en la siguiente llamada.
3. Sin la lista no se cae: es como no tener ninguna archivada.
4. La comparación sigue siendo exacta, para que archivar una marca no se lleve por delante a otra
   cuyo nombre la contenga.

La tercera existe por la tanda anterior, donde una mordida igual **se escapó**: nadie vigilaba el
`|| []` del adaptador de `identidad.js`, y no se supo hasta morder. Escrita de antemano esta vez, las
seis mordidas se cazaron a la primera, las dos que se habrían escapado incluidas.

### Lo que queda del segundo corte

De los dos que se quedaron en aquella extracción, ahora queda uno: `gastoModule`, que es el marco de
la pantalla y llama a render. Ese no es un corte de estado, es el borde de la pantalla.

Y conviene no sacar la lección equivocada. **El segundo corte sigue siendo correcto**: una variable
suelta que alguien reasigna no se puede compartir, y `getSuiteAccessSession` sigue inyectado por eso
mismo. Lo que caducó no fue la regla, fue el caso. La forma de saberlo es volver a mirar el código,
no releer el comentario.

## Tanda 41: siete constantes que llevaban catorce tandas esperando un permiso que ya tenían

Las siete `ACRM_WA_*` se declaraban en el `index.html` y entraban por el `configurar()` de
`acrm-whatsapp.js`. **No las leía nadie más**: ni el índice, ni otro módulo. Las catorce apariciones
que tenían allí eran siete declaraciones y siete líneas de inyección, el viaje de ida y vuelta al
mismo sitio.

Lo llamativo no es el rodeo. Es que **ya estaba diagnosticado, por escrito y en tres sitios**, desde
el día de la extracción del ACRM:

> Quedan FUERA las `ACRM_WA_*`, que son de `acrm-whatsapp.js`: el index se las pasa a su
> `configurar()`, y moverlas aquí solo para devolvérselas sería dar un rodeo. **Su casa es ese
> módulo, y ahí deberían acabar.**

Estaba en la cabecera de `pantalla.js`, en este documento y en el comentario de una prueba. El
diagnóstico era exacto y la conclusión, la correcta. Y ahí se quedó catorce tandas.

**La diferencia con las tandas 38, 39 y 40**: allí los comentarios habían caducado —describían bien
un código que después se movió debajo de ellos— y bloqueaban trabajo porque al releerlos uno se los
cree. Aquí el comentario era verdad, decía qué había que hacer, y tampoco pasó nada. Un pendiente
escrito en un comentario no es un pendiente: es una nota que nadie lee dos veces. **Las dos formas de
fallar son la misma: el comentario se escribe una vez y no se vuelve a mirar.**

### Lo que sí había caducado: las dos cuentas

El comentario que explicaba por qué la llamada a `configurar()` va al final del bloque decía:

> Aquí abajo y no arriba: **nueve de los dieciséis** nombres que recibe son constantes, y esta es la
> última. Un «const» no se iza, así que llamar a configurar() antes de esta línea lanza «Cannot
> access ... before initialization» y mata el script en línea entero.

Eran **siete de dieciocho**. La lista creció con los dos de la franja de la ficha —quien los añadió
escribió una frase para explicarlos y no tocó la cifra— y encogió cuando el ACRM se llevó lo suyo. La
cabecera del módulo arrastraba la misma cuenta vieja: «Recibe 16». **Cuatro cifras en dos archivos, y
ninguna cuadraba.** Los recuentos a mano en los comentarios caducan solos; los únicos que aguantan son
los que una prueba vuelve a contar.

La razón cualitativa, en cambio, sigue viva: `panelAcrm` es un `const` y un `const` no se iza, así
que la llamada sigue teniendo que ir después de su línea. **No se movió.** Lo que se corrigió es lo
que decía por qué.

### Los huecos mentían sobre la forma

El generador de la extracción dejó siete huecos iguales:

```js
let ACRM_WA_VENTANA = [];        // un número: 24 * 60 * 60 * 1000
let ACRM_WA_CLASE_TEXTO = [];    // un objeto de seis campos
let ACRM_WA_ICONO_EMOJI = [];    // una cadena con un <svg>
let ACRM_WA_VISTOS = [];         // una clave de localStorage
```

Un `[]` para un número, un objeto y tres cadenas. Y **JavaScript no se queja**: `[] - 5` da `-5`, no
`NaN`, porque el array vacío se convierte en `0`. Sin configurar, la ventana de 24 horas no reventaba
—se comportaba como una conversación que siempre había caducado—, y la clave de `localStorage` habría
sido la cadena vacía. Nada de eso llegó a pasar en producción porque el índice siempre configuraba.
Lo que importa es que **el hueco no avisaba de nada**: ese es el precio de un cable que no hace falta.

Ahora son siete `const` dentro del módulo, con la forma que les toca y con sus comentarios al lado,
que viajaron enteros desde el índice.

### La prueba, y por qué no llama a configurar()

`tests/acrm-wa-constantes.cjs` carga el módulo en Node y **no llama a `configurar()` en absoluto**.
Esa es toda la gracia: si una constante volviera al índice, su hueco quedaría vacío y las seis pruebas
caerían. Comprueba comportamiento, no código:

1. La ventana de 24 horas vale 24 horas: abierta con un mensaje de hace una hora, cerrada con uno de
   hace veinticinco.
2. El visto se guarda bajo `lr-suite-acrm-wa-vistos`, la clave de siempre. Cambiarla daría por
   perdidos los vistos de todos los navegadores que ya la usan.
3. El tope del adjunto son 4 MB **por los dos lados**: 5 MB rebota y 1 MB entra. El segundo es el que
   cuenta, porque con el hueco vacío el tope valía 0 y rebotaba todo.
4. Los nombres de las clases de archivo salen en la burbuja, y una clase desconocida cae en «un
   archivo».
5. Los cincuenta y seis emoji y los dos iconos dibujados salen en la caja de respuesta.
6. Y una guarda estructural: ninguna `ACRM_WA_*` se declara en el `index.html` ni entra por
   `configurar()`.

### La prueba que fallaba sola, y por qué no podía cazarla en local

La primera versión de la primera prueba ponía el mensaje «hace una hora» con el reloj de verdad y
pedía que quedaran **menos** de 23 horas:

```js
const cliente = (hace) => ({rol: 'cliente', creado_at: new Date(Date.now() - hace).toISOString()});
assert.ok(abierta.restan > 22 * HORA && abierta.restan < 23 * HORA);   // falla a veces
```

Cuando esas dos líneas caen en el **mismo milisegundo**, quedan 23 horas exactas y la prueba se
contradice a sí misma. En local pasó diez veces seguidas por azar; **la cazó el CI**, y además el
revisor automático la señaló con el mismo diagnóstico. Comprobado después: con el reloj congelado y
el límite estricto, falla **siempre** — eran 23 clavadas.

El arreglo no es ensanchar el margen, que solo hace el fallo más raro: el reloj se congela y la
cuenta se afirma exacta. `node --test` da un proceso por archivo, así que `Date.now` tocado ahí no
afecta a nadie más.

**Van tres veces en esta tanda larga que el CI encuentra algo que la verificación local no podía
encontrar**: dos por los saltos de línea —en disco CRLF, en el checkout de Linux LF— y esta por el
reloj. Las tres son lo mismo: el entorno del CI no es el mío, y una prueba que depende del entorno
falla donde no se la está mirando. Por eso las guardas se corren ya sobre una copia pasada entera a
LF, y por eso una prueba no debe depender de cuánto tardan dos líneas seguidas.

### Lo que queda cruzando la frontera, y de dónde viene

El módulo pasa de recibir dieciocho nombres a once. Mirando de dónde nacen los once, **la mitad no son
del índice**: `acrmLeads`, `acrmLeadNivelHtml`, `acrmAvisosEncendidos` y `acrmAvisosCambiar` los
exporta `prospeccion/pantalla.js`, y `agendaLlamar`, `agendaHora` y `agendaDesdeAhora` los exporta la
agenda. El índice los recupera por desestructuración arriba del todo y se los vuelve a pasar aquí
abajo: **es el mismo rodeo que las constantes, pero entre dos módulos y con el índice de
intermediario.** Queda anotado, no hecho: mover eso es tocar la frontera entre tres módulos, no
declarar siete valores donde se usan.

## Tanda 42: la bandeja ya era un módulo; lo que seguía pegado era su pantalla

El encargo pedía separar el CRM del Agente WhatsApp. Lo primero que hizo falta fue mirar, porque la
palabra «separar» daba por hecho un acoplamiento que a medias no existía: **el código de la bandeja
llevaba fuera desde la undécima tanda**, en `src/modules/prospeccion/acrm-whatsapp.js`, con su
estado propio y sus cuarenta y pico funciones. Lo que seguía dentro del CRM era **la pantalla**.

Dentro de `prospeccionModule()` había dos `div` hermanos —`acrmCrmPanel`, la tabla de leads, y
`acrmWaPanel`, la bandeja— y un botón decidía cuál de los dos se veía. De ahí salían las tres cosas
que la separación arregla:

- **La bandeja era invisible para quien no entraba al CRM.** No es una cuestión de permisos: el
  único camino hasta ella pasaba por la tabla de leads.
- **El aviso del sistema llevaba al CRM** y encendía la bandeja desde fuera, poniéndole
  `acrmWa.abierto = true` a mano.
- **`acrmWaAbrir()` alternaba** —`abierto = !abierto`—, que es lo que hace un botón, no lo que hace
  un módulo. Entrar dos veces seguidas lo apagaba.

Ahora es un módulo de la barra lateral, con su id: `whatsapp`. El nombre y el pie son los que ya
usa el producto en agente.limaretail.com, para que sea la misma cosa en los dos sitios, y el icono
ya estaba en `src/core/iconos.js` sin que nadie lo usara. `acrmWaAbrir()` solo enciende; apagar es
cosa de `shell()`, al pintar otro módulo.

### Lo que NO se separó, a propósito

La bandeja sigue leyendo del CRM la ficha del lead, su nivel y el equipo que atiende, y sigue
llamando a la agenda para asignar. Eso no es deuda: **son las conversaciones DE LOS LEADS**. Lo que
se separó es dónde se mira, no de qué se alimenta. Un módulo portátil no es un módulo sin vecinos.

Tampoco se llevó el indicador «Chatbot WhatsApp activo · N agendados hoy». Vive en
`acrmBotEstadoHtml()`, que lee `acrmLeads`, y entrando directo al módulo nuevo esa lista puede no
estar cargada: habría pintado un estado falso. Se queda en el CRM hasta que alguien decida si el
dato es del CRM o de la bandeja.

### Un fallo que se coló al separar, y lo que enseña

`acrmAvisosIr()` hacía dos cosas en orden: fijar la conversación y después pedir la lista. Un
comentario de la tanda 11 explicaba por qué ese orden: **`acrmWaCargar()` abre la primera
conversación de la lista cuando no hay ninguna marcada**.

Al separar, quien pide la lista pasó a ser la pantalla al pintarse —antes de que el aviso fijara
nada—, así que el comentario seguía ahí, correcto palabra por palabra, y la razón que protegía ya
no se cumplía. Pulsar el aviso de un lead habría abierto la conversación de otro. Sin error, sin
nada en la consola, sin ninguna prueba en rojo: las 521 de entonces pasaron.

**La lección no es «revisa los comentarios».** Es que un comentario que explica un ORDEN protege
algo que deja de estar protegido en cuanto el orden lo decide otro. Mover una llamada de sitio es
mover todas las razones que dependían de cuándo ocurría.

El arreglo no fue restaurar el orden: fue quitarle la decisión a quien ya no la podía tomar.
`acrmWaCargar()` es quien sabe cuándo acaba de cargar, así que ahora distingue entre «ninguna
marcada» y «la marcó un aviso», y el aviso solo marca y entra. Una sola carga en vez de dos.

### La base también se entera, y esto ya había pasado una vez

Desde la tanda del 10-12-2026 el permiso por módulo no decide solo lo que se dibuja: lo decide la
RLS, con `lr_suite_tiene_modulo()`. Las tres tablas de la bandeja —`lr_suite_agenda_config`,
`_conversaciones` y `_mensajes`— y las dos funciones de asignar estaban abiertas a
`array['agenda', 'prospeccion']`.

Sin tocarlas, a quien se le marcara `whatsapp` **sin** el CRM ni la Agenda le habría salido la
bandeja vacía y sin un error que lo explicara. Eso no es una hipótesis: **es exactamente lo que ya
ocurrió** al acotar esas tablas a «agenda», y está contado en `agenda.sql` y en
`usuarios-claves/README.md`. El mismo fallo, un módulo más tarde.

El id nuevo va en los dos sitios que manda ese precedente: `agenda.sql`, que es el archivo que se
reejecuta al reinstalar la Agenda, y una migración para lo que ya está vivo en la base. Si solo
estuviera en la migración, reinstalar la Agenda devolvería las políticas a la lista vieja y la
bandeja se vaciaría meses después sin que nadie atara una cosa con la otra.

**Quien tenga el CRM o la Agenda sigue viendo la bandeja aunque el SQL no se haya corrido**, así que
el despliegue del código no depende de él. Lo que depende es poder dar el módulo nuevo sin dar el
CRM entero, que es para lo que sirve haberlo separado. Queda una cosa que no arregla ningún SQL: a
quien tenga una lista explícita en `user.modules` hay que marcarle el módulo a mano; los demás lo
reciben por `defaultSuiteUserModules()`, que lee de `modules`.

### La guarda

`tests/agente-whatsapp-modulo.cjs`, diez pruebas. Seis de forma —el módulo entero, que la bandeja
no vuelva a colgar del CRM, que el aviso no vuelva al CRM, que la llave de la base nombre el módulo
en los dos archivos, que ningún id de `modules` se quede sin quien lo pinte, y que `shell()` siga
apagando la bandeja— y cuatro de comportamiento sobre qué conversación se abre al entrar, que son
las que fijan el fallo de arriba.

La de «ningún id sin quien lo pinte» no es solo de este módulo: vale para el siguiente que alguien
añada y olvide cablear. Es la clase de guarda que esta tanda no tenía y por eso no avisó de nada.

Ocho mordidas, ocho cazadas. La octava —borrar el apagado de `shell()`— se escapó a la primera
vuelta y obligó a escribir la décima prueba: lo que se pierde al borrarla no se ve, porque el vigía
de los treinta segundos seguiría pidiendo conversaciones desde otro módulo, para nadie, hasta cerrar
la pestaña. Nada se rompe; solo se gasta.

## Tanda 75 - Agentes IA baja a su hoja, menos lo que al bajar cambiaria de color

El CSS de Agentes IA estaba apuntado como «67 lineas limpias». Al medirlo resultaron **42 reglas
y once choques reales**: la nota venia de antes del criterio de ahora. Bajan 33; cinco se quedan
arriba porque pesan lo mismo que una clase compartida que el elemento tambien lleva, y hoy ganan
solo por ir escritas despues:

| Se queda | Contra | Se veria |
| --- | --- | --- |
| `.agentes-borrar` y sus dos estados | `.btn`, `.btn:hover`, `.btn:disabled` | el boton de borrar, gris |
| `.agentes-cola-rotulo` | `.small` | otro margen |
| `.agentes-area-larga` | `.agenda-area` | el area, mas baja |

La sexta, `.agentes-nota`, tampoco baja: la usa tambien el modulo de agenda. Bajar las cinco es
una tanda de arreglo como la 74, no un movimiento, y por eso no se mezcla aqui.

El modulo vive en `lista-pendientes/agentes-pantalla.js`, asi que la hoja es
`lista-pendientes/agentes.css`: la carpeta `agentes-ia/` solo guarda documentacion.

### Dos guardas de otra tanda cazaron esta

Los siete pasos salieron rojos dos veces, y las dos por pruebas que yo no habia mirado:

- **El `<link>` de Pendientes tiene que ser el ultimo.** Lo puse detras suyo y salto. Es su
  tanda la que lo exige: cargado antes que otra hoja, Pendientes perderia empates que ganaba
  cuando vivia en el `<style>`. La hoja nueva va delante.
- **`.agentes-config .agentes-wa-filtro` estaba declarada como «se queda».** Se quedaba porque
  perdia contra `.agentes-config .panel-head`, que seguia en el `<style>`. Ahora las dos bajan
  juntas y en el mismo orden, asi que la de abajo sigue ganando y el motivo desaparecio: se
  quita de esa lista, con la razon escrita al lado.

Las dos son del tipo bueno: te paran antes de romper algo, y explican por que.

### Una hoja que nadie carga no la echaba en falta nadie

La mordida de quitarle el `<link>` a la hoja recien creada **no la cazaba nada**: las quince
pruebas seguian verdes y el modulo se dibujaba sin estilo. Es la forma exacta del fallo que deja
una instalacion a medias en casa de un cliente -el archivo viaja y el `<link>` se queda-, asi que
la tanda cierra el hueco: una prueba nueva recorre `src/`, exige que cada `.css` este enlazado, y
al reves, que cada `<link>` tenga archivo. La unica excepcion declarada es
`metricool-analysis.css`, cuyo README dice que se copia dentro del `<style>`.

Queda un hueco hermano, sin cubrir: una **clase que alguien se pone y nadie viste**.

### Lo que no se toco

Los comentarios del bloque viajaron tal cual, varios descolocados: describen reglas que se fueron
en tandas anteriores y ahora parecen hablar de la regla que tienen debajo. Ya estaban asi en el
`<style>`; ordenarlos es otra cosa que mover, y mezclarlo habria hecho ilegible el diff.

## Tanda 74 - el ACRM recupera su rojo y su ambar

Las tres colisiones que la tanda 73 destapo al arreglar el parser eran reales y se veian. El arreglo
es el mismo en los tres: poner en el selector la otra clase que el elemento ya lleva, para que pese
mas que la regla compartida en vez de empatar con ella.

| Elemento | Se veia | Se ve |
| --- | --- | --- |
| `.acrm-msg-borrar` | tinta, y **azul de marca al pasar el raton** | rojo, y rojo claro al pasar |
| `.acrm-tanda-aviso` | gris a 12px | ambar a 10px |
| `.acrm-tanda-que` | `--subtle` a 12px | `--muted` a 11px |

El hover es el que mas dolia y el que ninguna guarda veia: `.acrm-msg-borrar:hover` y `.btn:hover`
pesan lo mismo, asi que el boton de **borrar** se encendia en el azul de confirmar. La guarda no mira
los pseudo-estados -`clasesQueExige` devuelve null en cuanto ve dos puntos que no son `:not(`-, asi
que esto salio de leer la regla de al lado, no de una prueba. Queda como hueco conocido.

Lo que no se toco, y por que:

- **`.acrm-msg-refrescar`** pierde `height` y `padding` contra `.btn` igual que los otros, pero es un
  cambio de tamano, no de color: hoy se dibuja como un boton normal de 40px y arreglarlo lo encogeria
  a 28px en dos sitios. Se nota mas que un color, asi que se queda declarado hasta que alguien lo
  mire de frente.
- **`.acrm-msg-borrar:disabled`** sigue ganandole al arreglo, que es lo correcto: un boton apagado
  debe verse apagado.

La leccion de arriba se confirma al reves: estas tres colisiones llevaban cuatro tandas existiendo y
la guarda las declaro el dia que el parser empezo a leer bien. Un defecto que una guarda no nombra no
esta arreglado, esta invisible.

## Tanda 73 — las reglas que vestían a otro módulo suben al CSS compartido

De las seis reglas de la hoja de un módulo que alcanzaban elementos de otro, cinco suben al `<style>`
del index. La sexta no se arregla moviendo CSS.

### Por qué suben en vez de renombrarse

Las cinco tienen la misma forma: **la clase la escribe un módulo y la viste la hoja de otro.**

| Regla | La clase la pone | La vestía |
| --- | --- | --- |
| `.ads-filter`, `.ads-filter.active` | Anuncios **y** Clientes | `anuncios.css` |
| `.notif-panel.funciones-ia` (×2, una en `@media`) | la campana (`suite/avisos.js`) | `agente-guia.css` |
| `.notif-tabs` | la campana | `agente-guia.css` |
| `.notif-panel .notif-tabs button` (en `@media`) | la campana | `agente-guia.css` |

Renombrar sería lo ideal en el caso de `.ads-filter` —Clientes la usa para un botón de sincronizar
que no filtra nada, así que son dos cosas con un nombre—, pero toca JavaScript de dos módulos y es
otra tanda. Mientras tanto, lo que usan dos módulos es vocabulario compartido, y el vocabulario
compartido vive en el `<style>`. Las cuatro de la campana ni siquiera son discutibles: el panel es
suyo, y estaban en la hoja del agente solo porque el agente se dibuja dentro.

### El riesgo de mover en esta dirección

Las tandas 69-71 sacaban CSS del `<style>` a una hoja, y ahí una regla **pierde** donde antes ganaba
por orden. Esta lo hace al revés, así que **gana donde antes perdía**. Se midió regla por regla:
ninguna de las cinco cambia de ganador, porque o gana por especificidad en los dos sitios o nadie más
declara sus propiedades sobre el mismo elemento.

Lo que sí hay que cuidar es otra cosa: **cada base sube con su `@media`**. Si la base sube y el
`@media` se queda en la hoja, las dos pesan igual y el `<style>` se carga después, así que el `@media`
puede dejar de aplicarse — y eso solo se ve al estrechar la ventana. Medido: en estas dos en concreto
no habría pasado, porque no comparten propiedad con lo que el `<style>` ya les pone. Subieron juntas
igualmente, y ahora hay una prueba para el caso general.

### La sexta no es un defecto de CSS

`.acrm-mensajes-toggle span{display:none}` oculta el texto del botón en móvil. La clase la escribe el
**propio `index.html`** (línea 8262), porque el panel del ACRM sigue ahí en vez de en su módulo.
Subir su regla al `<style>` sería llevar CSS del ACRM al CSS compartido, justo al revés de lo que
busca todo esto, y no arreglaría nada: el botón seguiría en el index de un proyecto que no instale el
ACRM. Se arregla cuando el panel se vaya a su módulo. Queda declarada para que no se pierda.

### El parser llevaba cuatro tandas midiendo de menos

Al morder la prueba nueva del `@media` con un choque evidente, no saltó. El motivo no estaba en la
prueba: **`reglas()` se perdía la última declaración de cada bloque cuando no lleva punto y coma.**
Cortaba por `;` y tiraba el buffer al llegar al `}`. Media Suite está escrita así:

```css
.acrm-msg-editar{visibility:visible}
.acrm-msg-borrar{margin-left:auto;color:#b91c1c}
```

Ese `visibility`, ese `color`, no existían para ninguna guarda de CSS desde la tanda 69. No fallaba
nada: medían de menos, en verde. Es el mismo patrón que el extractor de clases de la 72, y van dos
seguidas: **cuando una guarda no encuentra nada, la primera sospecha debe ser la guarda.**

Con el parser arreglado aparecen tres colisiones más, todas preexistentes y todas del ACRM:

- `.acrm-msg-borrar` vs `.btn` { color } — el botón de borrar se dibuja gris en vez de rojo.
- `.acrm-tanda-aviso` vs `.small` { color } — el aviso pierde su ámbar.
- `.acrm-tanda-que` vs `.small` { color }.

Verificado que las clases conviven de verdad (`acrm-mensajes.js:372`, `acrm-tandas.js:476` y `:535`).
Son hermanas de las que ya estaban declaradas con otra propiedad, y cada una cambia algo que se ve,
así que se declaran y se arreglan mirándolas, no de paso.

### Comprobado

- Los siete pasos en CRLF y en LF: 71 piezas, **755 + 1 + 8 + 16 + 102 + 2**.
- Navegador, rama contra `main`, a 1500 y 400 px, con el DOM sacado de los tres módulos que escriben
  estas clases: **huellas idénticas** (`-441608280` y `-621947877`), 13 elementos × 16 propiedades, y
  **2662 reglas cargadas en las cuatro medidas**. El movimiento es invisible, que es de lo que se
  trata.
- Cinco mordidas de seis.

### El hueco que esta tanda deja a la vista

La sexta mordida fue quitar `.ads-filter` del `<style>` después de subirla: el botón de Clientes se
queda sin estilo y **las quince pruebas siguen en verde**. Hay guarda para una clase del `<style>` que
nadie se pone, y no la hay para lo contrario: una clase que alguien se pone y nadie viste. Es
justamente el fallo que deja una instalación parcial, así que conviene que esté escrito.

## Tanda 72 — la guarda medía con un extractor roto, y tapaba un fallo mío de la 69

Esta tanda iba a arreglar las cinco reglas que visten a otro módulo. Al abrir la primera resultó que
la lista de cinco no era de fiar, y arreglarla costó más que las reglas.

### Noventa clases que la guarda no veía

Las tres comprobaciones que leen el código para saber quién se pone cada clase lo hacían con un
regex sobre `class="…"`. La Suite escribe casi todas sus clases dentro de plantillas, y ahí dentro
hay comillas dobles:

```js
class="notif-panel ${tab === "funciones-ia" ? "funciones-ia" : ""}"
```

`/class="([^"]*)"/` se corta en la comilla de «funciones-ia». `/class="([^"${}]*)"/` —lo que hacía
la comprobación de co-ocurrencia— descarta el `class=` entero por llevar un `${}`. Entre las dos
formas se quedaban fuera **90 clases**.

Y no fallaba en silencio inofensivo. Una clase que no se ve cuenta como «de nadie», y por cómo está
escrito el criterio, **una regla que menciona una clase de nadie se da por anclada en algo propio**.
La guarda medía menos de lo que decía medir, y lo hacía en verde.

El arreglo es un recorrido a mano que salta lo que hay dentro de `${…}` y busca la comilla que cierra
de verdad. Con él, las combinaciones que se ven pasan de 343 a 511.

### Lo que estaba tapado

Cuatro colisiones y una dependencia entre módulos. No todas eran defectos:

| Lo que aparece | Qué es |
| --- | --- |
| `.keywords-sync-status` vs `.small` | **fallo mío de la tanda 69**, en producción |
| `.task-date` vs `.empty` | preexistente, de otro módulo: declarado |
| `.notif-panel.funciones-ia` vs `.pendientes` / `.from-board` | imposibles: las pone un ternario |
| `.notif-panel.funciones-ia` alcanza a suite | real, se suma a la lista |

Las dos «imposibles» estrenan lista propia, `NUNCA_COINCIDEN`. `funciones-ia` pide que la pestaña
sea funciones-ia; `from-board` y `pendientes` piden que sea pendientes. Salen de la misma variable
con valores distintos, así que no hay un panel que lleve las dos clases. Eso no es un choque: es la
misma decisión escrita en dos sitios.

### El fallo de la 69, y por qué nadie lo vio

La tanda 69 sacó el CSS de Palabras Clave del `<style>` a una hoja. El párrafo del estado de
sincronización lleva dos clases (`class="small keywords-sync-status"`) y `.small` pesa lo mismo, así
que mientras las dos reglas vivían en el `<style>` ganaba la del módulo por ir escrita más abajo.
Desde que la hoja se carga antes, `.small` le ponía su color: **gris claro en vez de tinta, dos
tandas en producción**.

Es el mismo fallo que el revisor automático encontró en la 69 con `.keywords-metrics` y `.metrics`.
Arreglé aquel caso y no busqué los hermanos, porque la guarda que escribí para no repetirlo era
precisamente la que medía con el extractor roto. **La prueba que debía cubrirme estaba ciega por la
misma razón que el fallo existía.**

Medido en las dos copias con el DOM sacado de `pantalla.js`: en `main` el estado calcula
`rgb(100, 116, 139)`; en la rama, `rgb(15, 23, 42)`, que es lo que la hoja pide.

### El arreglo trajo otro fallo, y ahí sí hubo suerte

Subir el selector a `.keywords-sync-status.small` le gana a `.small`. También le ganó a **su propio
`@media`**: el bloque de 1040px, que devuelve el párrafo a `max-width: none` y alineado a la
izquierda en pantalla estrecha, seguía escrito con una sola clase y pasó a pesar menos que la regla
base. Por debajo de 1040px el párrafo se quedaba a 320px y a la derecha, que es justo lo que ese
bloque existe para evitar.

No lo vio ninguna prueba. Lo vio comparar los valores calculados a los dos lados del corte, con el
pane del navegador estrecho por casualidad. Esa casualidad es la única razón por la que no se fue
con el PR.

De ahí la prueba nueva, **«ninguna regla de una hoja le gana a su propio `@media`»**: una regla de
dentro del `@media` pierde cuando otra de fuera, más específica, exige un subconjunto de sus clases
—así que alcanza a los mismos elementos— y declara la misma propiedad. La mordida la confirma en dos
hojas distintas, no solo en la mía.

Lo que esto enseña: **subirle el peso a un selector para que gane una pelea lo mete en otra**. El
criterio de las tandas 69-71 miraba la hoja contra el `<style>`; faltaba mirar la hoja contra sí
misma.

### Comprobado

- Los siete pasos en CRLF y en LF: 71 piezas, **754 + 1 + 8 + 16 + 102 + 2**.
- **Siete mordidas de ocho.** Entre ellas, volver al regex roto pone **tres** pruebas en rojo, porque
  las listas declaradas se quedan sin materia: el extractor queda blindado por sus propias
  declaraciones, no por un comentario que pida no tocarlo.
- Navegador, rama contra `main`, a 1500 y 900 px, con el DOM sacado del código: **cambia exactamente
  un valor en un elemento**, el color del estado. El `@media` calcula lo mismo en las dos.

### El hueco que sigue abierto

La octava mordida no salta: una clase muerta **dentro de una hoja de módulo** no la ve nadie. La
comprobación de clases muertas se escribió para el `<style>` del index y solo mira ahí. Una regla
inventada en `palabras-clave.css` pasa las catorce pruebas. No es de esta tanda, pero conviene que
esté escrito antes de que alguien lo descubra por las malas.

## Tanda 71 — el panel de Alertas de Gasto se va, y aparece la tercera forma de perder un módulo

**423 líneas** del `<style>` a `src/modules/alertas-gasto/gasto-panel.css`: la tabla de marcas, las
barras de consumo, el desplegable de pacing por canal y sus gráficos SVG. El índice baja **419
líneas netas** y queda en **10.782**; su CSS, en **7.107**. `check-index` pasa a **71 piezas**.

Esta vez la medición previa salió limpia a la primera —ningún selector repetido, ninguna colisión
por clases que conviven— y **las nueve pruebas de la 69 y la 70 cubrieron la hoja nueva sin escribir
una línea**. Es la primera tanda de CSS en que el criterio ya estaba hecho.

### Tres cosas no vinieron, y cada una por su razón

- **`.gasto-vejez`** se queda junto a `.notif-vejez`, porque el aviso de informe atrasado lo pintan
  dos módulos: este panel y la campana (`suite/avisos.js`). Las dos comparten declaración. Es el
  mismo caso que `.trend.neutral` en la 69 y se resuelve igual.
- **`.gasto-mes`** tampoco: el agente IA de Pendientes reutiliza ese selector de mes. Con nombre de
  este módulo, es de dos — el mismo problema que bloqueó Clientes entero en la 70, aquí en pequeño.
- **`.gasto-fila-foco`** se queda donde estaba, 2.000 líneas más arriba: la clase la pone y la quita
  **el propio `index.html`** con `classList`. Mover el estilo sin mover esa lógica repartiría la
  misma función en más sitios, no en menos.

### La tercera forma: una hoja que viste a otro módulo

Buscando si algo del gasto alcanzaba a otros apareció un patrón que no se había medido nunca: **una
regla de la hoja de un módulo cuyo selector no está anclado en nada suyo**. Cualquiera que se ponga
esa clase recibe el estilo **desde una hoja que quizá no cargue**.

Va directo contra el objetivo de la campaña. Si Clientes depende de la hoja de Anuncios para pintar
un filtro, llevarse Clientes sin Anuncios deja el filtro sin estilo, y **no hay error que lo avise**:
se ve mal y ya. Hay cinco casos, ninguno de esta tanda:

| hoja | selector | alcanza a |
|---|---|---|
| `anuncios/anuncios.css` | `.ads-filter` | clientes |
| `anuncios/anuncios.css` | `.ads-filter.active` | agenda, clientes |
| `lista-pendientes/agente-guia.css` | `.notif-tabs` | suite (la campana) |
| `lista-pendientes/agente-guia.css` | `.notif-panel .notif-tabs button` | suite |
| `prospeccion/acrm-mensajes.css` | `.acrm-mensajes-toggle span` | el index |

El criterio costó dos afinados. Con solo mirar clases compartidas salían **53 casos**, casi todos
inofensivos: `.gasto-canal-card > .small` redefine `.small` **dentro** de una tarjeta del módulo, que
es el patrón normal y correcto. Lo que hace daño es el selector **sin ancla**. Y un `#id` ancla tanto
como una clase propia: no contarlo metía dos falsos positivos más.

### El hueco que ninguna prueba tapa

De las seis mordidas, **cinco se ven y una no**: si al sacar el CSS se pierde una regla por el
camino, ninguna guarda lo nota. Una prueba no puede saber qué había antes.

Eso lo cubre **el navegador, y solo el navegador**: contar las reglas que el documento tiene
cargadas, aquí y en `main`. Salen **2.662 en las dos**, así que ninguna se perdió ni se duplicó. Por
eso la medición del navegador no es un adorno al final de la tanda: es la única que contesta esa
pregunta.

### Comprobado

- `check-index` ✓ 71 piezas. Los siete pasos **en CRLF y en LF**: 752 + 1 + 8 + 16 + 102 + 2.
- **5 de 6 mordidas vistas**, y la sexta documentada arriba como hueco conocido.
- Navegador, con el DOM sacado de `gasto-panel.js` —gráficos SVG incluidos—: **90 elementos × 50
  propiedades idénticos a `main`** a 1500 y 800 px, **2.662 reglas en ambos**, consola limpia.
- `TOPE_BLANCAS` baja de 1234 a 1168.

---
## Tanda 70 — el CSS «de Clientes» no era de Clientes, y 23 clases no las lleva nadie

La tanda 69 dejó a Clientes como el siguiente candidato: 593 líneas en tres secciones contiguas y
«cero colisiones» por el criterio de entonces. Medirlo con el criterio nuevo —el que la 69 aprendió
a golpes— lo desmontó entero. **No se movió nada**, y esa es la conclusión de la tanda.

### Qué son esas 593 líneas

Cuatro cosas distintas bajo un mismo título:

| qué | cuánto | de quién |
|---|---|---|
| clases exclusivas de Clientes | 25 | `cbrand*`, `ctree*`, `nexus-*`, `cmap-legend` |
| clases `clients-*` que usan otros módulos | 7 | agenda, alertas-gasto, lista-pendientes, prospeccion |
| clases `gasto-*` | 16 | alertas-gasto, que ya tiene carpeta propia |
| `.notif-vejez` | 1 | la campana (`suite/avisos.js`) |

Lo segundo es lo que impide mover. `.clients-bar`, `.clients-title`, `.clients-sub`,
`.clients-bar-head`, `.clients-module`, `.clients-filter` y `.clients-search` se las ponen **cuatro
módulos más**. Con el nombre de un módulo, `.clients-*` se ha vuelto de hecho **vocabulario
compartido de la Suite**. Sacarlo a `src/modules/clientes/clientes.css` obligaría a la agenda, al
gasto, a pendientes y a prospección a cargar la hoja de Clientes: una dependencia de cuatro módulos
sobre uno, que es justo lo contrario de lo que busca la campaña.

Moverlo de verdad pide antes **renombrar** lo compartido a algo neutro, y eso toca cinco módulos a la
vez. No es una tanda de CSS: es otra cosa, y más grande.

### Las dos colisiones que habría provocado

Por si hiciera falta más razón, la comprobación de clases que conviven encontró dos, ambas
verificadas en el código:

- `class="module clients-module"` → `.clients-module` (flex, gap 12px) contra `.module` (grid, gap
  22px), misma especificidad. **Exactamente el fallo de la tanda 69**, otra vez.
- `class="panel clients-bar agenda-header"` (lo escribe `agenda/pantalla.js`) → `.clients-bar` (gap
  10px) contra `.agenda-header` (gap 12px), misma especificidad.

La segunda tiene además su gracia: `.agenda-header` **ya vive en una hoja de módulo**, cargada antes
del `<style>`, así que hoy gana `.clients-bar`. Si Clientes se fuera a una hoja, el resultado
dependería de cuál de las dos hojas cargara después — que es ordenar por suerte.

### Lo que sí se fue: el CSS que nadie puede ver

Buscando dueños apareció otra cosa: **clases que el `<style>` viste y que no aparecen en ningún
`class=` del repo**. Son 23, de ocho módulos. No las ve nadie, no se pueden probar en el navegador, y
no se nota al borrarlas: sobreviven a cualquier limpieza hecha a ojo.

Se fueron las ocho de Clientes — `client-row`, `client-row-head`, `client-row-name`, `client-dot`,
`clients-board`, `clients-group-title`, `clients-group-count`, `cbrand-project` —: **12 reglas, un
`@media` que se quedó sin nada dentro, 90 líneas**. El índice baja a **11.201**.

Dos de las quince que quedan no son descuido sino **funcionalidad a medias**: `tono-gasto` y
`tono-acrm` son el color de la burbuja del agente de Alertas de Gasto y del ACRM. El comentario del
index promete tres colores —azul Pendientes, ámbar Gasto, verde ACRM— y solo el azul llega a
pintarse. Se quedan hasta que se decida si los otros dos agentes tendrán el suyo.

### La guarda nueva, y las dos veces que estuvo ciega

`tests/css-en-modulos.cjs` comprueba ahora que ninguna clase del `<style>` se quede sin que nadie se
la ponga. Lo delicado no es la comprobación, es **dónde se busca**:

1. Con el índice entero, el `<style>` **se encuentra a sí mismo** y toda clase parece viva. Primer
   intento: cero muertas, con 23 delante.
2. Con `tests/` y los `.md` dentro, **este mismo archivo y `MODULARIDAD.md` las nombran al
   declararlas**, así que volvían a parecer vivas. La prueba pasaba sin medir nada.

Las dos veces la prueba daba verde. Es la misma forma de fallo que la 69: **una prueba que se
contesta sola**. Ahora busca solo en los `.js` de `src` y en los `.html`, que es donde una clase se
pone de verdad; una mención en una prueba o en la documentación no viste a nadie.

### Comprobado

- `check-index` ✓ 70 piezas. Los siete pasos **en CRLF y en LF**: 748 + 1 + 8 + 16 + 102 + 2.
- **5 de 5 mordidas**, entre ellas las dos que importan: volver a meter una de las ocho borradas, y
  escribir mal en el `class=` una clase viva (la guarda la da por muerta, que es justo lo que debe
  hacer: una clase vestida que nadie se pone es un error, venga de donde venga).
- El índice **solo pierde líneas: ninguna añadida**. Es un borrado puro.
- Navegador, con el DOM sacado de `clientes/*.js`: **53 elementos × 45 propiedades idénticos a
  `main`** a 1500, 1100 y 800 px, y **13 reglas menos** cargadas. Consola sin un solo mensaje.

### Para la próxima

El camino limpio que queda en el CSS ya no es «la siguiente sección grande». Es, en este orden:

1. Las **`gasto-*`** a `src/modules/alertas-gasto/`, resolviendo antes el `.notif-vejez` que comparte
   con la campana (igual que `.trend.neutral` en la 69).
2. Las **15 clases muertas** de los otros siete módulos.
3. Y solo después, si se quiere, renombrar el vocabulario `.clients-*` compartido.

---
## Tanda 69 — empieza el CSS, y en CSS lo que decide es la especificidad, no el orden

El `<style>` del `index.html` tenía **7.966 líneas**, el 68 % del archivo. Esta es la primera tanda
que saca CSS: se fue el de **Análisis de Palabras Clave**, 351 líneas, a
`src/modules/analisis-palabras-clave/palabras-clave.css`. El índice baja **347 líneas netas** y
queda en **11.292**; su CSS, en **7.619**. `check-index` pasa a **70 piezas**.

### Lo que hay que medir antes de mover CSS

Las hojas de los módulos se cargan con `<link>` en la cabecera, o sea **antes** del `<style>`. Eso
suena peligroso, y casi siempre no lo es: entre dos reglas que alcanzan al mismo elemento manda la
**especificidad**, y el orden del documento solo decide cuando las dos tienen la misma. Así que la
pregunta no es «¿se carga antes?», sino «¿hay algún selector repetido, igual de específico, en los
dos sitios?».

Medido con un analizador, no con regex: de los **65 selectores** del bloque, **64 anclaban en algo
`.keywords-*`**, ninguno repetía un selector del resto del `<style>`, y ninguno compartía raíz y
especificidad con uno de fuera.

**Esa medición tenía un agujero**, y lo encontró el revisor automático del PR. Mirar si dos
selectores comparten raíz solo ve las parejas que se parecen. `.keywords-metrics` y `.metrics` no
comparten ni una letra de raíz, pesan lo mismo, y alcanzan al mismo elemento porque el contenedor
lleva **las dos clases a la vez**: `class="metrics keywords-metrics"`. Mientras las dos reglas
vivían en el `<style>`, la del módulo ganaba por ir escrita 250 líneas más abajo. Sacarla a una hoja
que se carga antes le quitó esa ventaja, y los seis indicadores habrían salido **en cuatro
columnas**, con 16 px de hueco en vez de 12. Entre 1041 y 1360 px, en 4 + 2 en vez de 3 + 3.

El propio comentario del CSS lo avisaba —«con las cuatro columnas que trae `.metrics` se partían en
4 + 2»— y aun así la medición no lo vio, porque preguntaba por el parecido de los nombres en lugar
de por **qué elementos existen de verdad**.

Arreglado subiendo el peso: las cuatro reglas que apuntan al contenedor son ahora
`.keywords-metrics.metrics`. Dice exactamente lo que pasa —cuando el elemento lleva las dos clases,
manda la del módulo— y ya no depende de quién se cargue antes.

### El selector número 65

El que no anclaba era `.trend.neutral`, y estaba ahí por costumbre: `.trend` y `.trend.bad` viven en
el CSS compartido y esta era su **tercera variante**, escrita 380 líneas más abajo porque quien la
añadió estaba trabajando en Palabras Clave.

No se vino a la hoja del módulo. La pone únicamente `pantalla.js` de Palabras Clave, sí, pero
`.trend` es del sistema visual de la Suite: si su tercera variante se va en la maleta de un módulo,
el día que otra pantalla quiera un «trend» neutro no lo tendrá. Se subió con su familia. Antes se
comprobó que el cambio de orden no podía afectar a nada: el ternario que escribe las clases pone
`neutral`, o `bad`, o ninguna — **nunca las dos**, así que nunca compiten.

### Verificar CSS es otra cosa que verificar código

Que pasen las pruebas no dice nada del aspecto. Se verificó **midiendo el navegador**, en dos
niveles:

1. **Las reglas que el navegador tiene cargadas**, vengan del `<style>` o del `<link>`, sacadas de
   `document.styleSheets` y comparadas una a una contra `main`. Salieron las mismas 60, con los
   mismos selectores, ninguno de más ni de menos.
2. **Los valores que el navegador calcula**, sobre un DOM de prueba que ejercita los 60 selectores,
   **a cuatro anchos de ventana** (1500, 1200, 900 y 700 px, los puntos de ruptura del módulo):
   69 elementos × 43 propiedades. Idénticos a `main` en los cuatro, y estables al medir dos veces.

La primera versión de ese DOM **lo escribí yo a mano, y por eso no sirvió**: puse
`class="keywords-metrics"` donde el módulo escribe `class="metrics keywords-metrics"`, y lo mismo
con otros cuatro (`keywords-module` lleva también `module`; `keywords-campaign`, `keywords-filters`
y `keywords-notes` llevan `panel`). Medía un DOM que no existe, así que daba verde sobre el fallo.
Ahora las combinaciones salen **del propio `pantalla.js`**, leídas de sus `class="…"`. La lección no
es que me equivocara al teclear: es que **una prueba que inventa su entrada comprueba lo que uno ya
creía**, y eso vale cero.

También hacía falta mover la ventana. Cambiar el ancho de la caja no cambia las `@media`, que miran
el viewport: con la ventana estrecha del panel, las cuatro mediciones caían todas en la misma rama
del CSS y parecían cubrir cuatro casos cuando cubrían uno.

El segundo nivel hizo falta. El primero marcó **una** regla distinta, `.keywords-evolution
.selected`, y resultó que su valor multilínea de `box-shadow` lleva un `\r` literal dentro: en un
archivo `.css` servido tal cual se conserva, y dentro del `<style>` del HTML el navegador lo
normaliza. El texto difiere; el valor calculado, no (`rgb(191, 219, 254) 2px 0px 0px 0px inset, …`
en las dos). Era texto, no aspecto — pero eso se midió, no se dedujo.

### Una guarda que protege a las tandas que vengan

`tests/css-en-modulos.cjs` no mira solo la hoja de esta tanda: mide **las trece**. Y la comprobación
se afinó tres veces, cada una quitando falsos positivos o tapando un agujero:

1. **Por nombre de selector.** Encontró nueve repetidos entre hojas y `<style>`. Casi todos
   inofensivos.
2. **Por propiedad.** De esos nueve, ninguno declaraba la misma propiedad en los dos sitios: el
   `<style>` les pone `overflow-wrap` y `word-break`, las hojas les ponen otras cosas.
3. **Por valor, y por las clases que conviven de verdad.** Lo primero quita los casos en que las dos
   reglas dicen lo mismo (`.cobranzas-note` y `.small` ponen las dos `margin: 0`: gane quien gane,
   igual da). Lo segundo es lo que faltaba: cruzar cada regla con **las combinaciones de clases que
   el código escribe**, para ver si dos selectores distintos alcanzan al mismo elemento.

Con el tercer nivel aparecieron **tres casos que ya perdían antes de esta tanda**, en módulos que no
toca: `.acrm-tanda-aviso` y `.acrm-tanda-que` piden 10 y 11 px de letra y el `.small` del `<style>`
se los pone a 12; `.acrm-msg-refrescar` pide un botón de 28 px de alto y el `.btn` del `<style>` lo
deja en 40, con 14 px de relleno en vez de 10. Están en producción así. Quedan declarados con su
valor, uno a uno, para que arreglarlos sea quitarlos de la lista y para que ninguno nuevo pase.

Esa distinción importó. La primera versión comparaba solo nombres y encontró **nueve** selectores
escritos en una hoja y en el `<style>` —ocho de `pendientes.css`, uno de `agente-guia.css`—, lo que
parecía un defecto de la tanda 219. Al medir propiedad por propiedad: **ninguna pisada**. El
`<style>` les pone `overflow-wrap` y `word-break`; las hojas les ponen otras cosas. La lista de
deuda quedó vacía porque no había deuda.

También se cayó una prueba que escribí: exigía que el `<link>` de una hoja fuera detrás del
`<script>` de su módulo. Dos hojas que llevan tandas funcionando no lo cumplían, y la regla era
**mía**, no del proyecto, y no cambia nada para el navegador. Se quitó. No se inventa una norma
para luego tocar código ajeno hasta que cuadre.

### Lo comprobado

- `check-index` ✓ 70 piezas. Los siete pasos **en CRLF y en LF**: 746 + 1 + 8 + 16 + 101 + 2.
- **11 de 11 mordidas**, entre ellas la importante: deshacer el arreglo de `.keywords-metrics.metrics`
  y comprobar que la guarda nombra la colisión. Antes no la veía.
- Navegador: 60 reglas iguales, y 69 elementos con los mismos valores calculados que `main` a los
  cuatro anchos, con el DOM sacado del código y no inventado.
- La hoja responde **200** y la consola sale sin un solo mensaje.
- `TOPE_BLANCAS` baja de 1308 a 1246, que es lo que su propia guarda pide al adelgazar el índice.

### Lo que queda del CSS

7.619 líneas. Medidas por secciones y por colisiones, las que siguen limpias son **Clientes** (593
líneas en tres secciones, 0 colisiones), **Agentes IA** (67) y los campos compartidos (38). Las
caras son «Agente IA del módulo Pendientes» (37 selectores repetidos fuera) y «La ventana de Nueva
lista» (14): ahí hay que desenredar antes de mover.

Y un hallazgo suelto: **`metricool-analysis.css` no lo carga nadie**. Su README dice «copiar dentro
del `<style>`», así que es una hoja para copiar a mano, justo lo contrario de lo que necesita una
Suite que se instala en casa de un cliente.

### Lo que hay que medir, en orden, antes de la próxima

1. Que ningún selector del bloque se repita, **con el mismo valor para la misma propiedad**, en el
   `<style>`.
2. Que ninguna regla del bloque **pese lo mismo** que otra del `<style>` y alcance al mismo elemento
   por las clases que conviven en un `class="…"` de verdad. Este es el que se escapa.
3. Que los valores calculados coincidan con `main`, sobre un DOM **sacado del código** y a todos los
   anchos que el bloque distingue.

Los tres están en `tests/css-en-modulos.cjs` salvo el último, que es de navegador.

---
## Tanda 68 — el encendido sale del index, y pedir al llamar disuelve el ciclo

`loadTaskState` se fue del `index.html` a `src/modules/lista-pendientes/arranque.js`, un archivo
nuevo. Era lo último que quedaba del estado en el índice, que baja **44 líneas netas** y queda en
**11.634**. `check-index` pasa de 68 piezas a **69**.

### Los 27 cables que eran 4

La tanda 67 midió 18 cables y dejó esta pieza fuera. Al mirar de quién es cada cable, el número se
desploma: de los 27 que usa, **23 son de otros seis módulos** y solo **4 los declara el índice**
—`tablero`, `sincro`, `editingState` y `renderPresenceFromSync`—. El índice no era el dueño de casi
nada: era el repartidor.

### La razón por la que el ciclo no existe

La tanda 67 escribió aquí que un módulo no podía pedirle piezas a otro «porque `lista.js` depende a
su vez de este módulo». Eso era cierto **para el caso de la 66**, donde los módulos piden al CARGAR.
Este no necesita nada al cargar, solo al ARRANCAR, y para entonces todos los `<script>` ya pasaron.

Así que pide en el momento de la llamada. El ciclo no era del patrón, era del momento. Son 23
cables que el índice no tiene que repartir, y la diferencia entre los dos casos no está en quién
depende de quién, sino en **cuándo** se necesita.

### Y no lleva red, al revés que la 66

En la tanda 66 la red (`|| {}` y respaldos inertes) estaba bien: perder el guardado es malo, perder
la pantalla entera es peor. Aquí es al revés. Si falta un módulo y el arranque sigue como si nada,
el usuario ve **el tablero vacío y cree que perdió su trabajo**. Un fallo callado en el encendido es
el peor de todos.

Por eso `arrancar()` comprueba lo que le falta y **lanza** un `Error` que lo nombra, pieza por pieza.
No escribe en la pantalla: de eso ya sabía `bootSuite()`, que recoge el error y lo pone en la portada
con la versión. No hizo falta inventar un mecanismo; ya estaba probado.

La misma regla vale dentro: sin `configurar()`, `arrancar()` lanza en vez de callarse. En `estado.js`
la bandera hace un `return` silencioso, y ahí es lo correcto; en el encendido, no.

### Una excepción con deberes, no una entrada en la lista de deuda

La guarda de la tanda 61 prohíbe que un módulo llame a otro como global suelta, porque copiado a
otro proyecto lanza un `TypeError` opaco en la primera llamada. Este módulo lo hace por diseño.

No se apuntó a la lista de DEUDA —sería mentir, y esa lista dice que arreglar sus dos casos es
quitarlos de ella—. Se abrió `PIDEN_A_SABIENDAS`, y **el permiso viene con tres deberes que la
prueba comprueba**: declarar qué pide (`PIEZAS`), saber decir qué falta (`piezasQueFaltan`), y
lanzarlo con los nombres dentro. Además la prueba exige que `PIEZAS` no mienta en ninguno de los dos
sentidos, y que cada pieza siga exportada por el archivo que la declara. Los dos casos de deuda no
cumplen ninguno de los tres, así que siguen siendo deuda. Se mordió: otro módulo que llame a una
global suelta sigue rompiendo.

### `window` donde ya había `root`

El cuerpo traía dos `window.setInterval`. El módulo ya recibe `root` —`window` en el navegador,
`globalThis` en Node—, así que asumir `window` de más era justo lo que impide copiar un archivo: en
el índice funcionaba porque allí `window` existe siempre. Es el único cambio al cuerpo; el resto
viajó palabra por palabra. Con `root`, el arranque entero se puede probar en Node.

### Dos anclas de texto que medían lo que no era

Se pusieron rojas dos guardas con todo bien puesto, y las dos por el mismo motivo: **medían la
posición en el texto donde importaba el orden de ejecución**.

- La del almacén comparaba contra `function loadTaskState`. Al irse del índice, `indexOf` devolvía
  `-1` y la comparación pasaba a ser falsa. Se le cambió el ancla, no lo que comprueba.
- Una mía, recién escrita, comparaba el `configurar` con la llamada a `arrancar()`. Esa llamada se
  escribe dentro de `bootSuite()`, que se declara arriba del todo; quien la dispara de verdad es
  `arrancarSuite()`, al final. El orden real se midió: 443.609 contra 448.041.

Es un patrón que conviene reconocer: una guarda anclada a un nombre se pudre cuando ese nombre se
muda, y se pudre **en verde o en rojo según la forma del `assert`** —`indexOf` devolviendo `-1`
puede dejar pasar tanto como puede romper—.

### El mensaje que nombra el archivo

Sirviendo una copia sin `arranque.js`, la portada decía «no pudo iniciar: Cannot read properties of
undefined (reading "arrancar")». Es cierto y es inútil: quien esté instalando la Suite en su empresa
no sabe dónde mirar. El índice comprueba ahora y lanza **«falta el archivo
src/modules/lista-pendientes/arranque.js»**. Los otros 68 archivos siguen dando el error críptico;
esta tanda arregla el que introduce.

### Lo comprobado

- `check-index` ✓ 69 piezas.
- Los siete pasos del CI **en CRLF y en LF**, cero fallos: 738 + 1 + 8 + 16 + 99 + 2.
- **14 de 14 mordidas**, entre ellas que otro módulo con una global suelta sigue rompiendo: la
  excepción no abrió la puerta.
- Navegador contra `main`, y la prueba de verdad del encendido: aplicar tareas, guardar, **recargar**
  y ver si vuelven al tablero. Vuelven, las dos, con los mismos identificadores y las mismas cuatro
  filas pintadas que `main`, y sin error en la portada.
- `piezasQueFaltan()` devuelve `[]` contra los módulos de verdad, en el navegador.
- Los dos caminos de fallo, servidos en local: sin `arranque.js`, la portada nombra el archivo; con
  el archivo pero sin `cronometro.js`, dice «a Pendientes le faltan piezas de sus modulos:
  LRPendientesCronometro (entero)».

### Lo que queda

Del estado, nada: era la última pieza. Quedan los cuatro cables del índice, y de ellos
`renderPresenceFromSync` se midió y **no conviene mover**: llevársela sube el coste de 4 a 6 y la
usan cinco sitios del índice.

---
## Tanda 67 — la fusión baja de 44 cables a 9, y el encendido se queda donde está

Se fueron del `index.html` a `src/modules/lista-pendientes/estado.js` las tres piezas del estado que
seguían allí: `applyTaskSyncPayload` (la puerta de entrada de todo lo que llega de otra pestaña o de
la base compartida), `refreshTaskStateFromStorage` (esa misma puerta leyendo del almacenamiento) y
`retirarClavesAntiguas`. Son **48 líneas menos** en el índice, que queda en **11.668**.

### Lo que enseñó el precio

La tanda 64 había dejado estas piezas fuera a propósito, y su guarda lo explicaba: juntas con el
encendido costaban **44 cables** en vez de los 17 del guardado. Al medirlas ahora, la fusión cuesta
**9**, y las tres juntas **14**.

La función no ha cambiado ni una línea. Lo que cambió es lo que hay debajo: las tandas 65 y 66
metieron en este módulo justo lo que ella necesitaba —el almacén, las claves de almacenamiento,
`ensureTaskIds`, `ensureTaskStartDates`, `saveTaskState`, `tablero`—, así que al llegar se encontró
con media factura pagada. De los 38 cables en bruto que el parser cuenta para el grupo, **11 ya los
tenía el módulo**.

Eso cambia cómo conviene leer un «cuesta demasiado» de una tanda vieja: **no es un veredicto, es una
medición con fecha**. Antes de descartar una mudanza por cara, hay que volver a medirla contra el
módulo de hoy, no contra el de entonces.

Un caso concreto: `readStoredJson` no aparece entre los cables. Las tres la usan, y sin embargo el
índice no se la pasa a nadie, porque la trae el almacén del núcleo. Ese cable lo pagó la tanda 66.

### Por qué `loadTaskState` se queda en el índice

No por lo que cuesta —18 cables—, sino por lo que es. Se leyó entera antes de decidir, y no es
estado: es **el encendido de Pendientes**. Arranca el tiempo real, la base compartida, la presencia,
el monitor de conectividad y dos `setInterval`. Traerla aquí le daría a este módulo temporizadores
vivos y el orden de arranque de toda la pestaña, que es justo lo contrario de un módulo portátil.

Su sitio es un módulo de arranque propio. Que cuatro funciones compartan el prefijo `TaskState` no
las hace del mismo grupo.

### Los respaldos que no mienten, y la guarda que los mide uno a uno

Los trece cables nuevos entran con valor por defecto, como todos. La lección de la 66 es que un
respaldo tiene que **devolver lo que le piden**, y aquí eso importa más que nunca:
`mergePendingTaskLists` y `mergeCompletedTaskHistory` deciden qué lista queda en el tablero. Un
respaldo que devuelva `[]` donde tenía que devolver la lista que ya había **vacía el tablero del
usuario sin dar un solo error**. Los suyos devuelven `(actuales) => actuales`.

Lo mismo con `completedTaskIdentity`, que por defecto devuelve el propio registro: así el `Set` no
casa con nada y `retirarClavesAntiguas` no retira ninguna clave. Y `LEGACY_COMPLETED_STORAGE_KEYS`
llega vacía, de modo que sin configurar no hay ninguna que recorrer.

La guarda de `tests/estado-guardado.cjs` compara ahora **el texto exacto de cada respaldo**, no que
exista: en la 66 una guarda que solo miraba si había respaldo dejó pasar uno que mentía.

`retirarClavesAntiguas` además respeta la bandera `configurado` que puso la 66. Es la única de las
tres que **borra** del almacenamiento, y un cableado a medias podría darle las claves viejas sin
darle el historial contra el que compararlas.

### Una guarda que cambió de sitio, no de propósito

La tanda 56 exigía que el índice **llamara** a `renderTasksIfActive`. Su única llamada estaba dentro
de `applyTaskSyncPayload`, así que al mudarse la función el índice dejó de llamarla y la guarda se
puso roja. No se borró: lo que importaba no era quién la llama, sino **que algo repinte el tablero
cuando entra trabajo de otra pestaña**. Eso es lo que mide ahora, y en el archivo donde vive hoy.

### Lo comprobado

- `check-index` ✓ 68 piezas.
- Los siete pasos del CI **en CRLF y en LF**, cero fallos: 725 + 1 + 8 + 16 + 99 + 2.
- **15 de 15 mordidas** vistas por las guardas, incluidas las cuatro sutiles: un respaldo sin valor,
  `readStoredJson` inventado en vez de pedido al núcleo, el `configurar` que deja de recoger una
  clave, y el índice volviendo a declarar la función por su cuenta.
- Navegador, copia nueva contra `main`, misma secuencia limpia: **idénticos clave por clave** —las
  once claves, los títulos, las fechas, las marcas de edición y las filas pintadas—, y también en
  las dos piezas que no toca el camino principal: `retirarClavesAntiguas` retira la clave vieja y
  deja intacto el historial, y `refreshTaskStateFromStorage` recoge un cambio hecho por debajo.
  Consola con los mismos seis mensajes, todos de Supabase sin sesión.
- El indicador del cambio: en `main`, `window.applyTaskSyncPayload` es una función (las `function` de
  nivel superior del índice van a `window`); en la rama es `undefined`, y la función vive en
  `window.LRPendientesEstado`.

### Lo que queda del estado

`loadTaskState`, y con ella la pregunta de si Pendientes necesita un módulo de arranque. Los trece
cables nuevos salen de otros seis módulos y el índice solo los reparte; que `estado.js` se los pida
a ellos, como pidió el almacén en la 66, exige antes resolver el orden de carga, porque `lista.js`
depende a su vez de este módulo. Ahí hay un ciclo, y no se toca en una tanda que mueve código.

---
## Tanda 66 — los diez módulos piden el almacén, y la red que se cayó al quitar los cables

La tanda 65 subió el almacén al núcleo pero dejó a medias lo que de verdad importaba: los diez
módulos que lo usan lo seguían recibiendo cableado desde el `index.html`. Esta tanda quita ese
cableado —**diecisiete cables y diecisiete valores por defecto, treinta y cuatro piezas**— y deja
que cada módulo lo pida. El índice baja de 11.723 a **11.716 líneas**.

Es el cambio que abarata copiar un módulo suelto. Hasta hoy, llevarse `completadas.js` a otro
proyecto obligaba a cablearle a mano `readStoredJson` y `writeStoredJson`; ahora basta con copiar
también `src/core/almacen.js`.

### La forma, y por qué no la de anuncios.js

`anuncios.js` ya pedía cosas al núcleo, y su forma tenía un defecto anotado desde la tanda 62:

```js
const pedir = (n) => root['LR' + n] || (typeof require === 'function'
  ? require('../../core/' + n.toLowerCase() + '.js') : null);
const {escapeHtml, fmtDateTime, number} = pedir('Formato');
```

Si el archivo del núcleo no llegó, `pedir` devuelve `null` y el destructuring **revienta al
cargar**, con un «Cannot destructure property of null» que se lleva la pantalla entera por delante.
Replicar eso en diez módulos habría multiplicado el problema por diez, así que la forma nueva lleva
red:

```js
const almacen = root.LRAlmacen || (typeof require === 'function'
  ? require('../../core/almacen.js') : null) || {};
const readStoredJson = almacen.readStoredJson || ((clave, respaldo) => respaldo);
const writeStoredJson = almacen.writeStoredJson || (() => false);
```

El `|| {}` es lo que cambia: sin él, el módulo muere al cargar; con él, lo que falta queda en
`undefined` y el respaldo se hace cargo. Son los mismos valores inertes que estos módulos tenían
antes como valor por defecto, así que cuando falta el archivo no pasa nada nuevo. **De paso se le
puso el `|| {}` a `anuncios.js`**, que es una línea y cierra esa deuda.

Los respaldos no son intercambiables, y la guarda los ata uno a uno. `readStoredJson` tiene que
devolver lo que le piden —`(clave, respaldo) => respaldo`— porque un respaldo que devuelve `{}` o
`null` **le miente a quien llama**: el módulo se cree que el almacén estaba vacío y actúa en
consecuencia. Una mordida lo comprueba.

### La red que se cayó sin que nadie la viera

Aquí estaba el riesgo de verdad de esta tanda, y no se vio venir: apareció porque una guarda de la
tanda 64 se puso roja.

Hasta ahora, quien montara `estado.js` sin configurarlo no rompía nada: `writeStoredJson` valía
`() => {}` por defecto y **no escribía**. Al darle el almacén de verdad desde que carga, se le dio
también la capacidad de hacer daño. Medido:

```
escrituras sin configurar: 4
   lr-suite-standalone-task-state-version-v1 = 1798770439638
   lr-suite-standalone-tasks-v4 = []
   lr-suite-standalone-completed-v4 = []
```

`saveTaskState()` vuelca `tablero.tareas`, que sin configurar es **una lista vacía**, encima de las
tareas de verdad. Es exactamente el escenario del cliente: alguien monta el módulo en su
instalación, olvida llamar a `configurar`, y al primer guardado se queda sin pendientes.

La solución es una bandera `configurado` que frena `saveTaskState` y `persistTaskStateVersion`. Lo
interesante es que **en la tanda 64 se probó una bandera igual y se retiró**, porque una mordida
demostró que no detenía ningún daño: la red eran los valores por defecto inertes, y la bandera
sobraba. Al quitar esos valores por defecto hay que devolverla. La misma línea de código es
redundante o imprescindible según lo que haya debajo.

Se comprobaron los otros nueve módulos, uno a uno: ninguno escribe al cargar, y los tres que tienen
funciones de escritura llamables sin configurar (`completadas`, `sincronizacion`, `cronometro`) no
escriben nada, porque sus claves de almacén son `undefined` hasta que se configuran.

### Las guardas, y las dos mordidas que se colaron

Veinte menciones del almacén salieron de las listas de inyección de `pendientes-modulos.cjs` y
`pantallas-en-modulos.cjs`, que afirmaban que el índice **debe** pasarlo. En su lugar hay una guarda
nueva que comprueba lo contrario: que los diez módulos lo pidan al núcleo con su red, que ninguno
lo recoja en `configurar` ni lo declare suyo, y que el índice no se lo pase a ninguno.

`tests/estado-guardado.cjs` cubría el guardado inyectándole un `writeStoredJson` de mentira. Ya no
puede: el módulo toma el almacén real. Ahora se le da un `localStorage` falso y se mira lo que acaba
dentro, así que **cubre más que antes** —el camino entero, módulo → núcleo → almacén— en vez de solo
la función inyectada.

De las ocho mordidas, **dos se colaron en la primera pasada** y las dos señalaban un fallo de mi
propia guarda:

- La regex que exigía el `|| {}` usaba `[\s\S]*?` y, perezosa como es, daba por buena la sentencia
  si encontraba **cualquier** `|| {};` más abajo en el archivo. Quitar la red no la despertaba.
  Acotada a la forma exacta.
- El respaldo de cada pieza solo se comprobaba por su existencia, no por su valor. Cambiar
  `(clave, respaldo) => respaldo` por `() => ({})` pasaba limpio. Atado pieza por pieza.

Arregladas las dos, **ocho de ocho**.

### Lo que queda

El índice sigue usando el almacén por su cuenta para `loadTaskState`, `applyTaskSyncPayload`,
`refreshTaskStateFromStorage` y `retirarClavesAntiguas`, que son las cuatro piezas del estado que
siguen dentro. Esas son la tanda siguiente.

## Tanda 65 — el almacén sube al núcleo, y un comentario que volvió con su código

El `index.html` baja de 11.756 a **11.723 líneas**: las cinco piezas del almacén local se van a
`src/core/almacen.js`. Es la primera tanda de la campaña que no saca código a un módulo de pantalla,
sino **al núcleo**, y por eso es la que más se va a notar el día que la Suite se instale en casa de
un cliente.

### Por qué el almacén no era de Pendientes

Vivía en el `index.html`, rodeado del código de Pendientes, y llevaba años pareciendo suyo. Pero
`readStoredJson` lo llaman **ocho módulos** y `writeStoredJson` **otros ocho**, de áreas que no se
tocan entre sí: la pantalla de acceso, los clientes, las cotizaciones del ACRM. Mientras viviera
ahí, ninguno de esos módulos se podía copiar a otro proyecto sin llevarse de paso media lista de
pendientes.

Medido con el parser: **5 piezas, 42 líneas, 3 cables**. Es el grupo más limpio de toda la campaña
—la tanda 64 necesitaba diecisiete cables para quince piezas—, y la razón es que un almacén no sabe
nada de nadie: abre `localStorage`, escribe y se aparta.

### El núcleo no sabe qué hay guardado

Los tres cables contaban, ellos solos, dónde estaba el problema de diseño:

- `compactLocalPendingBackups` y `retirarCopiaDeSincronizacion`, las dos que `freeLocalStorageSpace`
  llamaba por su nombre. Son de Pendientes.
- `TASK_BACKUP_STORAGE_KEY`, que `writeStoredValue` comparaba con la clave que le pedían escribir.
  También es de Pendientes.

Un módulo del núcleo que nombra a Pendientes no es del núcleo. Así que las dos primeras entran como
**una estrategia**, `liberarEspacio`, y la tercera como **`clavesQueNoLiberan`**. El almacén ya no
sabe qué se puede tirar para hacer sitio ni cuál de sus claves es la copia de seguridad: se lo dice
quien lo monta. Hoy es la lista de pendientes; mañana puede ser otra cosa, y el núcleo no se entera.

El comportamiento no cambia: `clavesQueNoLiberan.includes(key)` con un solo elemento hace lo mismo
que el `key !== TASK_BACKUP_STORAGE_KEY` de antes. Se comprobó en el navegador contra `main`, en las
dos copias a la vez.

### Dónde se configura, y por qué no al final con los demás

Los `configurar` de esta campaña van todos juntos al final del script. El del almacén **no**: va
arriba, justo después de `PRESENCE_STORAGE_KEY`, que es el primer punto del archivo donde las tres
piezas que necesita ya existen.

El motivo es que del almacén depende medio arranque —la sesión, la lista, la presencia escriben
desde muy pronto—, y hasta que no se configure no sabe liberar sitio si el navegador está lleno. No
se rompería nada: `liberarEspacio` por defecto es inerte, así que lo peor que pasaría es que un
usuario con el almacenamiento al límite perdiera un guardado que se podía haber salvado. Eso es
exactamente el fallo que este código existe para evitar, así que no tiene sentido dejarlo apagado
durante el arranque. **Una mordida mueve el `configurar` al final y la guarda lo caza.**

### El comentario que llevaba una tanda huérfano

Al vaciar ese trozo del índice apareció algo que la tanda 64 dejó atrás: el bloque de comentarios
«── Marca de edicion por pendiente ──», cinco líneas que explican por qué cada pendiente lleva su
propia marca en vez de una versión global del tablero… **y cuyo código se había ido al módulo del
estado una tanda antes**. Llevaba desde entonces en el índice, explicando algo que ya no estaba
debajo. Vuelve con su código, a `estado.js`.

No rompía nada, y por eso ninguna guarda lo vio: un comentario huérfano no da error, solo miente.

### Las dos guardas que hubo que reparar, y la que se quedó sin dientes

Dos pruebas buscaban este código dentro del `index.html`:

- **`tests/pendientes/almacenamiento-lleno.mjs`** saca las funciones por nombre y las corre en un
  `vm` con un `localStorage` que tiene cuota. Ya leía los módulos de Pendientes además del índice;
  ahora lee también `src/core/`.
- **`tests/sesion-volcar.cjs`** recortaba el bloque «entre `function volcarSesionGuardada` y
  `function writeStoredJson`». El cierre se mudó al núcleo, así que ahora cierra en
  `prunePresenceMap`.

La primera necesitaba además el cableado que el índice le pasa al almacén, porque el módulo ya no
trae dentro las dos funciones de Pendientes. Y ahí estaba el riesgo de dejarla sin dientes: una
prueba que se fabrica su propio cableado sigue en verde aunque el índice deje de pasarlo. Por eso
**comprueba contra el archivo** que el `configurar` del índice siga compactando las copias,
retirando la de sincronización y protegiendo la copia de seguridad. Tres mordidas lo confirman.

### Lo comprobado

**Trece mordidas, trece cazadas**, entre ellas las tres que vacían el `configurar` del índice, la
que mueve ese `configurar` detrás del arranque, la que quita la etiqueta `<script>` y la que pone un
valor por defecto de `liberarEspacio` que borra el almacén entero.

En el navegador, la misma secuencia en la copia nueva y en `main`: las cuatro claves del guardado
idénticas, las siete claves del almacén iguales, y **el camino de la cuota llena igual en las dos**
—tres intentos al escribir algo normal (falla, libera, entra) y **uno solo** al escribir la propia
copia de seguridad, sin ponerse a liberar—.

### Lo que esto desbloquea

Los diez módulos que usan el almacén lo siguen recibiendo cableado desde el índice: **diecisiete
cables en los `configurar` y diecisiete valores por defecto repartidos por esos diez archivos**. Esa
es la siguiente tanda, y es la que de verdad abarata copiar un módulo suelto: hoy, llevarse
`completadas.js` a otro proyecto obliga a cablearle a mano `readStoredJson` y `writeStoredJson`;
cuando lo pida al núcleo, bastará con copiar también `src/core/almacen.js`.

## Tanda 64 — el guardado del estado, y las cuatro veces que medí mal

El `index.html` baja de 11.859 a **11.765 líneas**: quince piezas del guardado del estado de
Pendientes se van a `src/modules/lista-pendientes/estado.js`. Son pocas líneas para el trabajo que
costaron, y eso es justamente lo que esta tanda tiene que contar.

### Lo que se movió, y por qué no más

El bloque del estado tiene diecinueve piezas. Medí cuatro recortes antes de elegir:

| variante | piezas | líneas | nombres que cruzan |
|---|---|---|---|
| el bloque entero | 19 | 211 | **44** |
| sin `loadTaskState` | 18 | 158 | 31 |
| **guardado + estampado (la elegida)** | **15** | **104** | **17** |
| solo el estampado | 9 | 57 | 8 |

La diferencia entre la primera fila y la tercera es una sola función. **`loadTaskState` no es
«guardar», es el encendido**: ella sola arrastra trece nombres porque arranca la sincronización en
vivo, la presencia, las copias de seguridad y la recuperación de historiales. Sacarla significaría
traerse medio índice detrás, así que se queda, y con ella `applyTaskSyncPayload`, que es la fusión.

`readStoredJson` y `writeStoredJson` tampoco se fueron, y por otro motivo: **no son de Pendientes**.
Los usan siete módulos cada uno, de áreas que no se tocan entre sí —`acceso/sesion.js`,
`acrm/cotizaciones.js`, `agenda/pantalla.js`—. Son el almacén de la Suite entera y merecen ir a
`src/core/` en su propia tanda, no colarse de polizones en esta.

### Los ocho módulos que no hubo que tocar

La sorpresa agradable: ocho módulos llaman a `saveTaskState`, cuatro a `nextTaskStamp` y tres a
`taskEditStamp`, y **ninguno hubo que tocarlo**. Todos las reciben ya por su `configurar`, porque
las tandas anteriores dejaron de pasar globales hace tiempo. Mover la función de sitio no cambia
nada para quien la recibe por parámetro. Es la primera vez en la campaña que el trabajo de las
tandas viejas se cobra solo.

### Tres objetos que viajan por valor

`tablero`, `sincro` y `taskTimer` entran al módulo **como valor**, no por función. Eso sería un fallo
si alguien los reasignara, porque el módulo se quedaría con el objeto viejo; se puede hacer porque
son `const` y nadie los reasigna —solo se mutan sus propiedades, y una mutación la ve quien tenga la
referencia—. `taskFieldSignatures` y `lastTaskStamp` sí se reasignan, pero **solo desde dentro del
grupo que se movió**, así que se vinieron con él y siguen siendo suyos.

### La bandera que resultó ser adorno

Escribí un `if (!configurado) return` al principio de cada función que escribe, convencido de que era
la red de seguridad por si alguien llamaba al módulo antes de cablearlo. Una mordida lo desmintió:
**al quitarlo no se rompía nada**, porque `writeStoredJson` por defecto ya es `() => {}`. La
protección no estaba en la bandera, estaba en que **los valores por defecto son inertes** —las cinco
funciones que escriben o avisan no hacen nada—. Retiré el código que aparentaba proteger y puse en
su lugar una prueba que vigila lo que de verdad protege: que esos cinco defaults sigan sin hacer
nada. Trece mordidas, trece cazadas.

### Cuatro mediciones equivocadas, y qué las delató

Esta tanda se fue en comprobar, no en mover, y conviene dejar por escrito en qué me equivoqué.

**1. El inventario dijo 9 nombres y eran 44.** Mi contador de dependencias solo registraba
`ts.isIdentifier(d.name)`, así que **se saltaba entero el `const { … } = window.LRX`** del principio
del índice: como esos nombres no quedaban registrados como declarados, tampoco aparecían al buscar
quién los usa. Lo cacé leyendo el texto de las piezas y viendo `COMPLETED_STORAGE_KEY` donde la
cifra decía que no había nada. **Una cifra que sale de un parser sigue necesitando que alguien lea lo
que cuenta.**

**2. El orden de arranque que no era tal.** Vi `configurar()` después de `bootSuite` en el archivo y
di por hecho que el módulo trabajaría sin cablear durante el arranque —que habría machacado la fecha
de inicio de todas las tareas—. Era falso: ahí `bootSuite` solo se **declara** y se pasa en una
lista; no se llama. Buscar un nombre por offsets no distingue una llamada de una mención.

**3. El reloj, otra vez.** Comparando el almacén contra `main` salían hashes distintos. No era el
código: el campo 7 de cada tarea es una **fecha ISO creada con el reloj**, y mi normalización solo
cubría números. Sin normalizar también las cadenas `20\d\d-\d\d-\d\dT…Z`, dos copias idénticas
parecen distintas.

**4. El estado de la pasada anterior.** `localStorage.clear()` no basta: la Suite ya arrancó con
datos en memoria y al guardar los reescribe. Hay que **limpiar, recargar y montar después**. Dos
diferencias que parecían graves —las tareas se estampaban en una copia y no en la otra, y la versión
salía distinta— eran residuos de la medición anterior. Con la secuencia limpia, las dos copias dan
exactamente lo mismo.

### El servidor de pruebas estaba roto, y parecía un fallo del código

El susto más largo de la tanda no venía del cambio. La copia de `main` dejó de arrancar: `LRAcceso`
sin definir, y en consola «no llegaron estos archivos» señalando **un archivo distinto en cada
carga**. Eso último es la pista: un fallo del código no cambia de archivo al recargar.

Eran dos defectos del servidor de pruebas, `servir.py`, que no tienen nada que ver con la Suite:

- Usaba `HTTPServer`, de un solo hilo, y el índice pide dos docenas de scripts a la vez.
- Y `SimpleHTTPRequestHandler` habla **HTTP/1.0**, que cierra la conexión después de cada respuesta.
  El navegador la reutiliza igual y recibe un `ERR_CONNECTION_RESET` en cualquier archivo.

Y como el arranque de la Suite **aborta si falta un archivo** —que es lo correcto—, la página se
quedaba sin definir nada y daba todas las señales de estar rota. Con `ThreadingHTTPServer` y
`protocol_version = 'HTTP/1.1'` arrancó a la primera. Lo anoto porque volverá a pasar: **antes de
creer que el código rompió algo, hay que descartar el banco de pruebas**, y un síntoma que se mueve
de sitio es la señal de que el problema está ahí.

### Lo que encontró la revisión: un valor por defecto que no era inerte, era falso

La revisión del PR encontró un fallo que las trece mordidas no habían visto, y es justo del tipo
que esta campaña existe para evitar. El valor por defecto de `COMPLETED_STORAGE_KEY` era
`"lr-suite-standalone-completed-tasks-v1"`, **una clave que no existe en ningún sitio del
proyecto**: la de verdad es `"…-completed-v4"`, y vive en `completadas.js`.

En LR Suite no fallaba nada, porque el índice siempre pasa la clave al configurar. El escenario es
el otro, el que da sentido a toda la campaña: alguien monta este módulo en la instalación de un
cliente, cablea `writeStoredJson` —que sí escribe— y no pasa esa clave porque el nombre por defecto
parece razonable. El historial de completadas se guardaría entonces en una clave que nadie lee, y
al recargar aparecería vacío **sin un solo error en consola**.

Lo interesante es por qué mi propia prueba de «los defaults son inertes» no lo cazó: vigilaba las
cinco funciones que escriben o avisan, y una clave de almacén **no puede ser inerte** —siempre
apunta a algún sitio—. Donde no cabe un valor que no haga nada, hace falta que el valor sea el
correcto, y que algo lo ate al otro lado: la prueba nueva compara el valor por defecto de
`estado.js` con el que lee `completadas.js` y cae si alguno de los dos se mueve. Dos mordidas lo
confirman.

De paso salieron dos nombres que el índice tomaba del módulo y no usaba —`taskFieldSignature` y
`stampLocallyEditedTasks`—. No rompían nada, pero daban a entender que el índice sigue estampando
por su cuenta cuando ya no lo hace.

### Lo que queda del estado

`loadTaskState` (53 líneas, el encendido), `applyTaskSyncPayload` (la fusión),
`refreshTaskStateFromStorage` y `retirarClavesAntiguas`. Son las cuatro que viven de los cuarenta y
cuatro cables, y saldrán cuando antes salga el almacén genérico a `src/core/`.

## Tanda 63 — el CSS, y la regla que se volvió gris

El `index.html` baja de 14.622 a **11.859 líneas**: **358 reglas, 2.763 líneas** de CSS se van a
`src/modules/lista-pendientes/pendientes.css`. Es el salto más grande de la campaña, y también el
primero en el que una comprobación encontró un fallo de verdad en mi propio trabajo.

### Por qué tocaba el CSS

Terminada la tanda 62, medí qué quedaba en el index y el reparto fue este: **10.718 líneas de CSS,
3.764 de JavaScript, 115 de HTML**. De las de JavaScript solo 1.585 eran funciones, y la mayor,
`shell`, es el marco. Dicho de otro modo: la campaña de sacar JavaScript estaba casi terminada y el
problema se había mudado de piso sin que nadie lo anunciara.

Y es el mismo problema. Un cliente personaliza su `index.html`; si el estilo de un módulo vive en
el `<style>` de ese archivo, la actualización le llega a medias: lógica nueva, aspecto viejo.

### El orden es el riesgo, no el reparto

Mover CSS no se parece a mover funciones. Una función da igual dónde esté; una regla CSS **pelea**
con las demás, y cuando dos empatan gana la que se declara después. Los `<link>` del index se
cargan antes del `<style>`, así que toda regla que sale pasa a perder los empates que ganaba.

El `<link>` nuevo va **el último de los `<link>`, justo antes del `<style>`**. Esa posición conserva
lo que se puede conservar: estas reglas siguen ganando a los demás CSS de módulos, como antes.
Contra el `<style>` pierden, y por eso hubo que medir con qué reglas empatan.

### El detector, tres veces

**Primer intento.** Dos reglas compiten si tienen la misma especificidad, declaran la misma
propiedad y **comparten una clase**. Dio 14 reglas a dejar quietas. Parecía razonable.

Era falso, y lo demostró la comparación contra `main`: el botón del agente salía
**gris en vez del azul de la marca**. `.task-agente` se había ido al módulo y allí perdía contra
`.task-copy`, que se quedaba. Las dos reglas no comparten ninguna clase. Comparten **botón**, que
lleva `class="task-copy task-agente"`.

El error de fondo es fácil de nombrar: confundí *parecerse* con *coincidir*. Dos selectores compiten
cuando pueden caer sobre el mismo elemento, y un elemento lleva varias clases a la vez.

**Segundo intento.** Admitir cualquier pareja de la misma forma y especificidad. Salvaba el caso del
agente y dejaba movibles 53 de 393: daba por peligrosas parejas como `.filters` contra `.sidebar`,
que no coinciden en ningún elemento de la aplicación. Correcto y de ningún uso.

**Tercero, el bueno.** Mirar el código y anotar qué clases aparecen **juntas** en un `class="…"` o
en un `classList.add`. Con eso, dos reglas compiten solo si existe de verdad un elemento que lleve
las clases de ambas. Resultado: **11 choques**, todos concretos, incluidos el del agente y los tres
del mensaje de sincronización que la comparación también había señalado.

**Cuarto, el que faltaba.** Con los tres anteriores se abrió el PR, y el revisor automático
encontró lo que ninguno veía: el foco de los contadores de lista **terminados**.
`.task-subtask-checklist-count:focus-visible` se iba al módulo y allí perdía el borde contra
`.task-subtask-checklist-count.complete`, que se quedaba; como esa misma regla hace `outline: 0`,
un botón completado y enfocado con el teclado se quedaba **sin ninguna señal de foco**.

La causa era una línea tonta: **no separaba los selectores por comas**. La regla es
`.x:hover, .x:focus-visible`, y midiendo la cadena entera la especificidad salía `0-4-0` en vez de
`0-2-0`, así que no empataba con nada. Comparando cada selector por su cuenta, empata.

Al arreglarlo apareció otro efecto que tampoco había visto: **dejar una regla en el index crea
choques nuevos**. `.agente-burbuja:hover` se queda, y entonces `.agente-burbuja:focus-visible`,
que se iba tranquila, pasa a perder contra ella. Hay que repetir la cuenta hasta que deje de
crecer: **converge en tres vueltas**.

Se quedan en el index **35 reglas**, cada una con su porqué escrito en
`tests/css-pendientes.cjs`.

### Lo que de verdad dio la respuesta

Ninguna de las tres versiones del detector habría bastado sola. Lo que cerró la tanda fue comparar
contra una copia de `main` **el estilo computado de cada elemento**, con el tablero montado y tres
tareas en pantalla: 2.127 selectores, en escritorio y en móvil.

| | la 63 | `main` |
|---|---|---|
| Escritorio, 1280 px | `-564567381` | igual |
| Móvil, 375 px | `-407120947` | igual |
| Selectores con estilo distinto | **0** de 2.127 | — |

La primera vuelta de esa comparación dio **4 diferencias**, y por eso existe esta sección.

Un aviso para quien repita esto: **la primera carga tras cambiar el tamaño de ventana miente**. La
misma página medida dos veces seguidas dio `-354279433` y luego `-407120947`. Hay que medir dos
veces y quedarse con la segunda, o se persiguen fantasmas.

### Lo que queda escrito

`tests/lib/css.cjs` es un parser de CSS por caracteres, que respeta comillas, paréntesis y
comentarios. Hizo falta porque el primero, por líneas, inventaba `@media` anidados que no existen
—el index no tiene ninguno— y porque hay **71 reglas que comparten línea con otra**: cortar por
líneas las habría partido. Las reglas se mueven por posición de carácter.

Siete guardas en `tests/css-pendientes.cjs`. La última es la importante: recalcula los choques
—por partes, separando comas— y **falla si alguna regla del módulo puede perder contra el index**.
Son los dos errores de esta tanda convertidos en prueba, y dos mordidas los comprueban moviendo a
mano `.task-agente` y la regla del foco.

Una octava se escribió y se quitó: comprobar que no queda ninguna regla de Pendientes en el index
sin anotar. Distinguir «se queda porque perdería» de «se queda porque su clase la usa alguien más»
pedía rehacer el reparto de dueños dentro del test, y la primera versión marcaba como olvidadas
reglas que están ahí con razón. Una guarda que hay que desactivar a mano no vigila: estorba.

### Cómo se verificó

`check-index` ✓ 66 piezas. Los siete pasos del CI en CRLF y en LF: **785 pruebas, 0 fallos**.
**12 de 12 mordidas.** El conjunto de reglas de antes y el de ahora (index + módulo) son **el mismo
multiconjunto**: 1.988 reglas, ninguna perdida, ninguna duplicada.

### Qué queda de CSS

En el `<style>` quedan **7.955 líneas**: el marco, lo compartido entre módulos, y lo de los demás
módulos, que son tandas por venir. Las 1.109 líneas que ya vivían en once archivos `.css` de módulo
pasan a ser 3.864 en doce.

## Tanda 62 — los avisos de asignación, y el primer módulo que no debe nada

Cuando a alguien le cae una tarea: qué se le enseña, dónde se guarda hasta que lo cierra y cómo
viaja a las demás pestañas. **11 piezas, 78 líneas**, a `src/modules/lista-pendientes/asignaciones.js`.
El `index.html` baja de 14.699 a **14.622 líneas**.

Es el grupo más barato de toda la campaña: **once cables para once piezas**, ningún `let`, ninguna
reasignación. Y conviene decir por qué, porque no es mérito suyo.

### Barato por llegar tarde

Sus once dependencias estaban repartidas entre **siete módulos, y los siete ya existían**:
`LRFormato`, `LRIdentidad`, `LRPendientesFormato`, `LRPendientesLista`, `LRPendientesAgente`,
`LRPendientesSincronizacion` y `LRSuiteAvisos`, que salió en la tanda anterior. Sacado el primero,
este grupo habría arrastrado medio index detrás.

Eso también decidió el destino. Se miró cuál de los siete lo acogía mejor y **el que más resolvía,
resolvía dos**: ninguno dominaba. Un grupo cuyas dependencias están repartidas por igual entre
siete módulos no pertenece a ninguno; pide el suyo.

### El primero sin una sola dependencia implícita

Pasado el AST, `asignaciones.js` da **cero**. Todo lo que usa lo recibe por `configurar()` o lo
declara él. Para comparar, `completadas.js` tiene 33 y `sincronizacion.js` 33.

No es un detalle de estilo: la dependencia implícita es justo lo que hace que un archivo no se pueda
copiar. Este se lleva a otro proyecto con sus once cables y funciona. Es el primero de la campaña
del que puede decirse eso sin matices.

### La guarda que faltaba, puesta para todos

La tanda 61 encontró que la campana llamaba a `LRPendientesGuia` sin recibirlo, y le puso red. Lo que
no hizo fue preguntarse **cuántos más había**. Pasado el sondeo a los módulos: dos.

- `estado-perdidas-ganancias/financial-panel.js` → `LRFinancialSources`
- `lista-pendientes/agente-nucleo.js` → `LRPendientesCatalogo`

Los dos son anteriores a que existiera la comprobación, y arreglarlos es tocar dos módulos que esta
tanda no toca. Así que la guarda nueva los lleva escritos como **deuda conocida**: recorre todos los
módulos, falla con cualquier `LR…` suelto que no esté en esa lista, y una segunda prueba **falla
también si alguien arregla uno y se olvida de quitarlo de la lista**, porque una excepción que ya no
hace falta es una puerta abierta.

Vale la pena separar los dos casos que han aparecido: `BroadcastChannel` (tanda 60) era del
navegador y bastaba anotarlo; estos son de la casa, y la diferencia la decide quién lo pone en
`window`, no cómo se escribe.

### Una mordida que se escapó porque no corría la guarda que la caza

De doce mordidas, una pasó a la primera: quitar del módulo la constante
`ASSIGNMENT_NOTICE_STORAGE_KEY`, que lo dejaría con un `ReferenceError` en la primera lectura.
`check-index` no la ve —compila igual, el error es de ejecución— y las cuatro guardas que estaba
ejecutando tampoco.

La guarda que sí la caza ya existía: `tests/dependencias/cabeceras.cjs`, que compara la cabecera de
cada módulo con lo que el AST encuentra. **No estaba fallando: no estaba corriendo.** Vive en
`tests/dependencias/` porque necesita TypeScript, que se instala en otro paso del CI, y mi copia de
mordidas excluía `node_modules`.

El arreglo fue enlazarlo en la copia. La lección es más general: **una prueba que no se ejecuta da
exactamente la misma señal verde que una que pasa**, y la diferencia solo se ve cuando algo debería
haber fallado y no falló.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **778 pruebas, 0 fallos**. **12 de 12 mordidas**. El módulo
entra en la tabla de `pendientes-modulos.cjs` y hereda sus seis comprobaciones.

Y contra una copia de `main`, el ciclo entero por la API pública —el aviso entra por el canal en
vivo, se guarda, se dibuja, el usuario pulsa «Entendido» y se descarta—:

| | la 62 | `main` |
|---|---|---|
| Sin avisos | 0 car. | igual |
| Con dos | 509 car., `1561960633` | igual |
| Lo guardado | 458 car., `-1245330991` | igual |
| Tras «Entendido» | 254 car., `-2118516459` | igual |
| Lo guardado después | 457 car., `625106018` | igual |

La primera medición no sirvió, y por un motivo que conviene recordar: llamaba a
`receiveAssignmentNotification`, que es interna y no se exporta. Medir por la puerta de atrás no
prueba lo que usa el sistema. Rehecha por `applyAssignmentNotificationPayload`, que es por donde
entra de verdad.

En pantalla se ve algo que ninguna cifra dice: **el agente de Pendientes anuncia los dos avisos** y
abre su dock solo. Dos de los once cables —`agenteAvisar` y `textoAvisoAsignacion`— cruzan hasta el
agente y siguen funcionando desde el módulo.

### Qué queda en el index

El marco y el guardado del estado: `loadTaskState`, `saveTaskState`, `applyTaskSyncPayload` y su
familia, 45 piezas y 769 líneas.

## Tanda 61 — la campana de la Suite, y una trampa que dos tandas vieron y rodearon

Lo que cuelga de la campana de la barra superior: el resumen de pendientes y de gasto, la pantalla
de destinatarios del correo diario, y la tira de «actividad en vivo». **21 piezas, 513 líneas**, a
un módulo nuevo, `src/modules/suite/avisos.js`. El `index.html` baja de 15.204 a **14.699 líneas**.

Es el primer módulo de la carpeta `suite/`: no es un módulo de producto, es marco.

### El «let» que había bloqueado esto dos veces

`liveActivityMessage` es un `let` del index. `showLiveActivity` lo reasigna; `pendingNotificationsHtml`
—pieza central de la campana— lo lee. Mover solo la campana significaba inyectar ese `let` por valor:
el módulo habría visto siempre `""`, el aviso no habría salido nunca, y **no habría habido ni un
error en consola**.

Dos tandas anteriores se toparon con esto, decidieron bien y lo dejaron escrito. En `lista.js:26`:

> *«pendingNotificationsHtml, que además lee liveActivityMessage, un «let» que el index reasigna.»*

La salida no era un cable más listo: era **mover al dueño entero**. Las cuatro piezas del aviso en
vivo (`liveActivityMessage`, `liveActivityTimer`, `updateLiveActivityNotice`, `showLiveActivity`)
viajan dentro, y `showLiveActivity` se exporta porque la llaman el index y otros tres módulos.

Eso quitó la única inyección peligrosa y, de paso, **bajó el total**:

| | piezas | líneas | cables | «let» inyectados |
|---|---|---|---|---|
| solo la campana | 10 | 359 | 36 | **1** |
| + los ajustes | 17 | 477 | 36 | **1** |
| **+ el aviso en vivo** | **21** | **513** | **35** | **0** |
| + los avisos de asignación | 24 | 546 | 42 | 1 |

La cuarta fila importa: aquí, a diferencia de las dos tandas anteriores, **seguir añadiendo encarece**.
Los avisos de asignación son de Pendientes, no de la Suite, y arrastran siete dependencias nuevas.
La regla «el grupo se abarata incluyendo su estado» vale para el estado que **solo** el grupo toca;
no es una invitación a crecer.

### Dos módulos de la casa llamados a pelo

Al revisar el módulo ya escrito apareció algo que ninguna medición había señalado: la campana
llamaba a `LRPendientesGuia` y `LRPendientesCatalogo` **como globales directas**, sin recibirlas por
`configurar()`. En el index eso funcionaba. Copiado el archivo a otro proyecto, abrir la campana
lanzaba `TypeError` y la dejaba en blanco.

El medidor no podía verlo: solo mira nombres declarados en el nivel superior del index, y estos son
globales de `window` puestas por otros scripts. Es el mismo punto ciego que en la tanda 60 destapó
`BroadcastChannel`, con una diferencia que importa: aquél era del navegador y bastaba anotarlo;
**estos son de la casa y había que darles red**. Ahora entran por `configurar()`, con un valor por
defecto que degrada en vacío, y una guarda nueva recorre el módulo buscando cualquier otro `LR…`
suelto. Dos cables más, 35 en total, a cambio de que el archivo se pueda copiar.

### Tres guardas que escribí mal, y las mordidas que lo dijeron

De quince mordidas, cuatro se escaparon en la primera pasada. Una era culpa de la mordida; **las
otras tres eran guardas nuevas mías que no vigilaban nada**:

- La del `<script>` buscaba la ruta `src/modules/suite/avisos.js` con `indexOf`. El catálogo de
  módulos nombra esa misma ruta, así que quitar la etiqueta `<script>` entera seguía pasando.
- La del `let` duplicado buscaba `^  let liveActivityMessage` con **dos** espacios de sangría. En el
  index el nivel superior lleva **seis**. No miraba nada.
- Y faltaba una: si el api deja de exportar algo que el index desestructura, el index se queda con
  `undefined` y revienta al llamarlo, en el navegador, sin que ninguna prueba lo note.

Una guarda que no se ha visto fallar no es una guarda; es una línea que da tranquilidad.

### Una guarda vieja con un fallo escondido

`pantallas-en-modulos` comprueba que el index no pase a un módulo un nombre que no existe —un
`ReferenceError` ahí mata el `<script>` entero y la Suite sale en blanco—. Al añadir
`LRPendientesGuia: window.LRPendientesGuia` saltó, y tenía razón en la forma pero no en el fondo:
leía `n.split(':')[0]`, es decir **la clave**, cuando lo que tiene que existir en el ámbito es el
**valor**. En la forma abreviada (`state,`) clave y valor coinciden, y por eso el error llevaba ahí
desde que se escribió sin que nadie lo notara: hasta hoy todos los repartos usaban la forma corta.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **763 pruebas, 0 fallos**. **15 de 15 mordidas** cazadas con
el árbol sano. Y contra una copia de `main`, montando y midiendo en la misma llamada:

| | la 61 | `main` |
|---|---|---|
| Panel del tablero | 42.390 car., `1698173809` | igual |
| HTML de la campana | 2.669 car., `-951645100` | igual |
| Resumen de avisos | 1.291 car., `611041580` | igual |
| Pestaña de pendientes | 3.621 car., `253681929` | igual |
| …tras `showLiveActivity` | 3.640 car., `-147615986` | igual |

Las dos últimas filas son la prueba que importa: el HTML **cambia** al llamar a `showLiveActivity`,
igual que en `main`. El `let` sigue vivo dentro del módulo, que es exactamente lo que dos tandas
anteriores no se atrevieron a dar por hecho.

### Qué queda en el index

El marco (`shell`, `render`, `modules`, `renderSuiteLock`, `preguntar`, `panelAgentes`), el guardado
del estado —`loadTaskState`, `saveTaskState`, `applyTaskSyncPayload` y su familia, medidos aparte en
45 piezas y 769 líneas— y los avisos de asignación de tareas, que son de Pendientes.

## Tanda 60 — la capa que habla con Supabase, y una frontera que caducó

Restaurar la sesión, recuperarla cuando Supabase la rechaza, abrir la base compartida, aplicar lo que
llega por el canal en vivo y publicar lo que cambia aquí. **28 piezas, 573 líneas**, al módulo
`sincronizacion.js`, que ya existía. El `index.html` baja de 15.785 a **15.204 líneas**.

### La frontera de la tanda 29, que hoy ya no significa nada

El módulo de sincronización salió en la tanda 29, y su propia cabecera explicaba qué se había
quedado fuera y por qué:

> *«Siete funciones de la misma familia se quedaron en el index porque REPINTAN LA PANTALLA […] Esa
> es la frontera: lo que habla con Supabase se va, lo que dibuja se queda.»*

Aquella frontera era correcta **entonces**: las pantallas vivían en el index, así que una función que
llamaba a `renderTasksIfActive` no podía salir. Treinta tandas después las pantallas son módulos, y
la frontera se había quedado sin nada que separar. Esta tanda la cruza entera.

Merece la pena quedarse con la forma del hallazgo: **una decisión de diseño bien razonada puede
caducar sin que nadie la revise, porque el motivo que la justificaba desaparece en otro sitio.** Lo
que la hizo visible fue ir a leer la cabecera del módulo destino antes de tocarlo.

### Otra vez: el grupo se abarata incluyendo su estado

Como en la 59, la primera medición no era la buena:

| | el núcleo a secas | con lo que lo rodea |
|---|---|---|
| Piezas | 12 | 28 |
| Líneas | 500 | 573 |
| Inyecciones | **39** | **27** |
| «let» reasignados | **6** | **0** |

Los seis `let` —`sharedSessionRecovery`, `taskSyncChannel`, `presenceSyncChannel`,
`assignmentSyncChannel`, `taskSyncReady` y `sharedSessionRecoveryFailures`— y las seis constantes de
canal **solo los tocaban este grupo y tres funciones `publish*`**. Incluir esas tres hizo que los doce
viajaran dentro.

Y aquí la diferencia con la 59 no es de grado: **un `let` inyectado y reasignado dentro de un módulo
es el fallo más callado que existe.** El módulo cambia su copia, el index se queda mirando el valor
viejo y no hay ni un error. Seis de esos habrían sido seis bombas silenciosas. No era una mejora de
cifras: era la diferencia entre un módulo correcto y uno roto de maneras difíciles de ver.

También se midió llevarse además el guardado del estado entero (45 piezas, 769 líneas): bajaba a 26
inyecciones, apenas una menos, doblando el tamaño y tocando `loadTaskState` y `saveTaskState`. Se
descartó: el guardado merece su propia tanda.

### El precio, dicho claro

`sincronizacion.js` pasa de **24 cables a 34** y de **13 dependencias implícitas a 33**, en diez
módulos en vez de cinco. Pierde los siete muñones que ahora son funciones suyas y gana diecisiete
nombres del marco. Igual que en la 58: esas dependencias ya existían, pero vivían en el index, donde
nadie las contaba.

### El fallo de esta tanda: una línea que no era un comentario

El generador de cabeceras termina con una línea `SIN DUEÑO (n): …` para los nombres que no pertenecen
a ningún módulo. Esa línea **salía sin `//`**, y al pegarla en el archivo quedó código suelto:

```
SIN DUEÑO (1): BroadcastChannel
```

`check-index` lo dijo sin rodeos: *«Unexpected identifier 'DUEÑO'»*. El módulo entero no cargaba.

Dos cosas de aquí. La primera: el huérfano era `BroadcastChannel`, un global del navegador que no
estaba en la lista `DEL_ENTORNO` de la guarda; se añadió, junto a `localStorage` y compañía. La
segunda, más útil: **lo cazó el paso de compilación, no una guarda de contenido**. Hay una mordida
nueva que reproduce exactamente esa línea, y el generador quedó arreglado para que salga comentada.

### Una quinta fuente de no determinismo: la sesión no solo se cae, echa al usuario

Se sabía desde la 58 que la sesión inventada se cae sola. Lo que no se sabía es que, unos segundos
después, **la Suite entera vuelve a la pantalla de acceso** con «Tu sesión venció». Midiendo la copia
nueva salió un panel de 1.675 caracteres donde se esperaban 60.340.

Antes de dar por hecho que era culpa de la tanda —que tocaba justo esa capa— se midió `main` con la
misma espera: **hace exactamente lo mismo, con el mismo mensaje.** No era regresión.

La consecuencia práctica: **montar y medir tienen que ir en la misma llamada**. Entre dos llamadas
caben los segundos que tarda Supabase en rebotar.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **759 pruebas, 0 fallos**. Ocho guardas viejas aprendieron a
mirar también en `sincronizacion.js` —y una, la de `estado-suite`, se reescribió para mirar cada
función en el archivo donde vive **diciendo cuál**, porque contra un texto concatenado no distinguía
«sigue donde debe» de «se fue a otro sitio»—. Cinco guardas nuevas y **17 de 17 mordidas cazadas**.

Y contra una copia de `main`, montando y midiendo en la misma llamada:

| | la 60 | `main` |
|---|---|---|
| Panel del tablero | 60.340 car., hash `-1407120362` | igual |
| Estado guardado | 2.405 car., `-635406067` | igual |
| Exportaciones del módulo | 1.108 car. | 756 car. |

La última fila **tiene** que diferir: son los catorce nombres nuevos que el módulo expone. Es el
único cambio observable, y es el objetivo de la tanda.

### Qué queda en el index

El marco y las notificaciones: `shell`, `render`, `modules`, la campana con sus ajustes, el guardado
del estado, `renderSuiteLock`, `preguntar`, `panelAgentes` y las constantes que el index reparte.

## Tanda 59 — el histórico de completadas, y un grupo que se abarata llevándose su estado

Qué pasa cuando una tarea se cierra, cómo se recupera, el archivo que se guarda aparte del tablero
y la tabla que la persona se descarga. **17 piezas, 414 líneas.** El `index.html` baja de 16.185 a
**15.785 líneas**.

Es el primer módulo **nuevo** de la campaña en varias tandas: `completadas.js`, global
`LRPendientesCompletadas`.

### El hallazgo: un grupo se abarata incluyendo su estado, no dejándolo fuera

La medición inicial daba **17 inyecciones**. Midiendo quién usaba cada cosa apareció que seis
nombres —`cierreTarea`, `closingTaskIds`, `restoringTaskKeys`, `HISTORY_WATERMARK_KEY`,
`COMPLETED_STORAGE_KEY` y `LEGACY_COMPLETED_STORAGE_KEYS`— **solo los leían estas once funciones**.
Dejarlos en el index e inyectarlos habría sido pasarle al módulo lo que ya era suyo.

Llevárselos dentro bajó los cables de **17 a 13**:

| | dejando el estado fuera | llevándoselo dentro |
|---|---|---|
| Piezas | 13 | 17 |
| Líneas | 384 | 414 |
| **Inyecciones** | **17** | **13** |

El instinto dice que un grupo más grande cuesta más. Con el estado es al revés: **cada objeto que se
queda fuera es un cable, y cada cable es una forma de romperse en silencio.** Vale la pena medir las
dos variantes antes de decidir dónde corta el grupo.

### La trampa de esta tanda: recuperar después de repartir

`cierreTarea` sale al módulo **y** el index se lo pasa a otro módulo más abajo. Eso obliga a que la
desestructuración de `window.LRPendientesCompletadas` esté **por encima** del reparto. Si quedara
debajo, el otro módulo recibiría `undefined` y **nadie se quejaría**: el muñón es mudo, igual que
siempre. Hay una guarda nueva que compara las dos posiciones, y una mordida que lo reproduce.

### Lo que falló, y qué lo cazó

Al generar la cabecera de dependencias corté el texto del script auxiliar una línea de más y perdí
el primer módulo de la lista. **La guarda «la cabecera no se deja ninguna dependencia fuera» lo dijo
con nombre y apellido**: faltan `elapsedSecondsForTask` y `saveTimerState`. Dos tandas seguidas con
un fallo en la cabecera, las dos veces por cortar texto con un ancla mal elegida, las dos veces
cazado antes de salir del árbol de trabajo.

Después de reponerla comprobé, como manda la 58, que **los trece muñones siguieran en su sitio**.

También quedó mal formada la primera línea de la desestructuración (`const {` pegado al primer
nombre). No era un fallo funcional, pero sí una guarda mal escrita: la que compara posiciones
encontraba esa línea en vez del reparto. Se corrigieron las dos cosas.

### Cuatro fuentes de no determinismo, y una trampa de procedimiento

A las tres de la tanda 58 se suma una cuarta, y se repitió una trampa vieja:

4. **El sello de `Date.now()` en milisegundos** dentro del snapshot de la tarea: trece dígitos, de
   longitud fija. Otra vez el patrón de «el largo coincide y el hash no».

Y dos del procedimiento, para no repetirlas:

- **Medir `document.body` mide el `<script>` del index.** La diferencia salía constante —15.174
  caracteres en las tres medidas— porque estaba comparando el tamaño del propio código. El
  contenedor que hay que mirar es `#app`.
- **Recargar la página pisa el archivo de completadas**: al arrancar sin tareas, el guardado se
  reescribe vacío. Hay que medirlo en la misma sesión en que se cerró la tarea.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **754 pruebas, 0 fallos**. Cinco guardas viejas aprendieron
a mirar también en `completadas.js`, hay cuatro nuevas, y **16 de 16 mordidas cazadas**, entre ellas
la de los muñones perdidos y la del orden entre recuperar y repartir.

Y el ciclo completo de cerrar una tarea contra una copia de `main`, con la misma secuencia exacta:

| | la 59 | `main` |
|---|---|---|
| Panel antes de cerrar | 60.340 car., hash `-1407120362` | igual |
| Panel tras cerrar la tarea | 47.804 car., `-1984127973` | igual |
| Histórico abierto | 50.238 car., `-1830869892` | igual |
| Archivo guardado | 1.104 car., `1048371956` | igual |

### Qué queda en el index

Solo el marco: `shell`, `render`, `modules`, las notificaciones de la Suite, la sesión compartida,
el guardado del estado, `renderSuiteLock`, `preguntar`, `panelAgentes` y las constantes que el index
reparte a los módulos.

## Tanda 58 — el agente del tablero, y la primera tanda que sube los cables

Lo que el agente puede hacer sobre los pendientes (`tasksAgenteEjecutarExtendido`, 191 líneas) y la
foto del tablero que le pasa de contexto (`tasksAgenteInforme`). El `index.html` baja de **16.439 a
16.185 líneas**.

### El intercambio, dicho sin adornos

Esta es la **primera tanda de la campaña que empeora una cifra**: `agente-nucleo.js` pasa de **30
inyecciones a 37**, y sus dependencias implícitas de **41 a 87**.

Se hizo a sabiendas, y conviene dejar escrito el razonamiento porque la próxima vez habrá que
repetirlo. `tasksAgenteEjecutarExtendido` es un ejecutor de acciones: crea pendientes, los cambia de
estado, restaura del histórico, descarga la tabla, consulta los destinos de sincronización. Por eso
necesita nueve nombres que siguen en el index —cuatro del histórico de completadas, tres de la
sincronización, más `criticalRoutePalette` y `canCurrentUserControlTask`—.

Lo que se compra con esos nueve: **lo que el agente puede hacer sobre el tablero es lógica de
producto**, y en el index era lógica que el cliente no podía recibir actualizada. Si algún día sale
el histórico de completadas, cuatro de las nueve se van solas.

Y el salto de 41 a 87 dependencias implícitas no es que el archivo empeorara: **esas dependencias ya
existían, pero vivían en el index, donde nadie las contaba.** La cuenta que sube es la cuenta que
por fin se ve. Esa es, al final, toda la campaña.

A cambio desaparecen dos cables más: el index le inyectaba al núcleo `tasksAgenteInforme` y
`tasksAgenteEjecutarExtendido`, porque el núcleo las llamaba desde el otro lado. Con las tandas 57 y
58, once cables en total.

### Por qué no se eligió el histórico de completadas

Se midió antes de decidir. El histórico son 13 piezas y 384 líneas, pero **17 inyecciones y 11
nombres de vuelta**, y está entrelazado con el guardado del estado (`saveTaskState`, `loadTaskState`,
`applySharedPendingRow`). El agente del tablero son 2 piezas, 14 inyecciones y **cero** nombres de
vuelta. Se eligió el limpio.

### El fallo que cometí, y la guarda que lo cazó

Al reescribir la cabecera del núcleo corté el texto desde el comentario hasta el primer muñón, y usé
como final `let tasksAgenteInforme` — que **esa misma tanda acababa de borrar**. El corte cayó en el
siguiente muñón y se llevó por delante los tres que la tanda 57 había puesto: `state`,
`saveActiveModule` y `render`.

Lo cazó «recibe lo que no se pudo llevar», con el diagnóstico exacto: *«agente-nucleo.js recibe state
y no lo declara: configurar() lanzaría ReferenceError al arrancar y la Suite entera se quedaría en
blanco»*. Hay una mordida nueva que reproduce justo ese borrado.

La lección de método: **un ancla de corte que la propia tanda ha borrado no es un ancla**. Y la
segunda: las mordidas se habían pasado con el árbol ya roto, así que **todas podían estar cazando el
fallo de base y no la mordida**. Hubo que repetirlas enteras con el árbol sano; al hacerlo, tres
cambiaron de guarda delatora, lo que confirma que la primera pasada no valía. Una batería de
mordidas sobre un árbol que ya falla no mide nada.

### Tres fuentes de no determinismo, por fin identificadas

Comparar el agente contra `main` costó cuatro intentos, y cada fallo fue del procedimiento, no del
código. Quedan aquí porque van a repetirse:

1. **La sesión se cae sola.** Supabase responde 401 a la sesión inventada y la Suite vacía
   `accessSession`. A partir de ahí `currentSuiteUserName()` devuelve «Usuario» en vez del nombre
   real, y el contexto del agente encoge de 1.725 a 1.645 caracteres. Hay que **reafirmar la sesión
   justo antes de cada medición**, no solo al montar.
2. **`createdAt` de las categorías creadas al vuelo.** Marca de tiempo de longitud fija: el largo
   coincide y el hash no. Se normaliza con `replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'FECHA')`.
3. **El color de las tareas nuevas rota.** Cada `crear_pendiente` toma el siguiente color de la
   paleta, así que crear una tarea de más en una copia desplaza todos los colores siguientes. Para
   comparar, mejor **no crear nada**.

Y la trampa de la tanda 56, repetida por mí mismo: `localStorage.clear()` actúa sobre **el origen de
la pestaña en ese momento**. Lanzarlo antes de navegar limpia el puerto equivocado.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **765 pruebas, 0 fallos**. Cuatro guardas nuevas y **13 de 13
mordidas cazadas** con el árbol sano.

Y las seis llamadas del agente contra una copia de `main`, con el mismo procedimiento en las dos:

| | la 58 | `main` |
|---|---|---|
| Contexto del tablero | 1.725 car., hash `1078096203` | igual |
| `consultar_pendientes` | 1.404 car., `-504571479` | igual |
| `consultar_pendiente` | `1799137006` | igual |
| `consultar_organizacion` | `2040753514` | igual |
| `consultar_historial` | `-1250578407` | igual |
| `consultar_funciones` | 20.423 car., `-1098748356` | igual |

El catálogo de funciones que el agente anuncia —20.423 caracteres— sale carácter por carácter igual,
que es la prueba más fuerte de que no se perdió ninguna acción por el camino.

### Qué queda en el index

El marco y nada más: `shell`, `render`, `modules`, las notificaciones de la Suite, la sesión
compartida, el guardado del estado, el histórico de completadas y las constantes de configuración
que el index reparte a los módulos.

## Tanda 57 — el dock del agente, y la segunda vez que el bloqueo se deshizo solo

La ventana flotante desde la que se habla con el agente. El `index.html` baja de **16.758 a 16.439
líneas**, y con ella sale la última pieza grande que no era el marco.

### El mismo patrón que la 56, y ya no es casualidad

La cabecera de `agente-nucleo.js` explicaba desde la sexta tanda por qué el dock no podía salir:

> Un «let» que alguien reasigna NO puede salir si el index lo recupera por desestructuración,
> porque la copia del index se queda congelada. Por eso agenteAbrir, agenteDibujar, agenteEnviar,
> agenteResolver, agenteTurno, agenteIrAlAviso y agenteSincronizarDock se quedaron.

El `let` es `agente`, y lo reasigna `agenteSincronizarDock` cada vez que cambias de módulo. El
razonamiento era correcto. Al ir a medir, de los 24 usos que `agente` tenía fuera del dock **los 24
eran de la pantalla de agentes**, que salió en la tanda 55. Hoy sus 45 usos están todos dentro del
grupo, así que `agente` viaja con el dock y nadie se queda una copia.

| | lo que decía la lista | lo medido hoy |
|---|---|---|
| Piezas | 16 | 15 |
| Líneas | 547 | 301 |
| Inyecciones | 16 | **3** |
| Usos de `agente` fuera | 24 | **0** |
| Hace falta agrupar `agente` | sí, 185 usos | **no** |

Es la segunda tanda seguida en que un grupo «bloqueado» se desbloquea sin que nadie lo toque,
porque las tandas anteriores se llevaron a sus lectores. Y es la segunda vez que una lista de
pendientes escrita hace tres tandas resulta estar equivocada en todas sus cifras. La regla práctica:
**medir otra vez antes de empezar, siempre; una estimación vieja no es un dato.**

También cae la trampa que la tanda 55 documentó: `agenteEstado(id)` devuelve una referencia por
perfil con su historial, así que `Object.assign(agente, agenteEstado(id))` habría mezclado
conversaciones de agentes distintos. Esa agrupación no hizo falta, así que la trampa quedó sin
víctima. Se deja escrita por si alguien vuelve a necesitar agrupar algo parecido.

### Fue al archivo de su núcleo, no a uno nuevo

De los 24 nombres que el dock usa, **14 los declara `agente-nucleo.js`**. Y el index le inyectaba
al núcleo nueve de las propias piezas del dock —`agentePerfil`, `agenteResponsables`, `agenteAbrir`,
`agenteResolver`, `agenteTurno`, `agenteEnviar`, `agenteIrAlAviso`, `agenteSincronizarDock` y
`agenteDibujar`—, porque el núcleo las llamaba desde el otro lado del cable.

Juntarlos borra esos nueve cables de golpe. El núcleo pasa de **36 inyecciones a 30**: nueve menos,
tres más (`state`, que es un objeto que se muta, `saveActiveModule` y `render`). Es el mismo
movimiento que la tanda 55 hizo con la pantalla de agentes, y por la misma razón: dos mitades de una
cosa en dos archivos se cablean entre sí; en el mismo archivo, no.

Solo **tres nombres vuelven** al index, y los tres porque los llama código que se queda:
`agenteMesTexto` desde `tasksAgenteInforme`, `agenteResponsables` desde
`tasksAgenteEjecutarExtendido` y `agenteSincronizarDock` desde `render`.

### El fallo que cazó una guarda

Al preparar el movimiento di por hecho que `agenteResponsables` solo aparecía en el bloque donde el
index reparte dependencias, y la dejé fuera de lo que el index recupera. No era cierto: el agente
del tablero la llama dos veces. Lo cazó «todo lo que el index llama de un módulo, el módulo lo
exporta», y el aviso fue exacto —«cada llamada es un ReferenceError en cuanto el usuario toque esa
parte, y no salta al cargar»—, que es la peor clase de fallo de esta campaña: callado hasta que
alguien usa esa pantalla.

La misma guarda señaló algo que no era un fallo pero sí un descuido: yo había abierto una **segunda**
desestructuración del mismo módulo en vez de ampliar la que ya había. Dos bloques del mismo módulo
esconden la mitad de los nombres a quien lea el archivo, y la guarda solo mira el primero. Ahora
hay una sola, en orden alfabético.

### El orden importa dentro del módulo

`let agente = agenteEstado("tasks")` **se evalúa al cargar el archivo**, no al llamar a nada. Por eso
el dock entró al final del núcleo y no al principio: `agenteEstado` lee `agenteEstados`, y un `const`
no se iza. Puesto arriba habría sido «Cannot access … before initialization», que mata el módulo
entero antes de registrarse. Es la cuarta vez en la campaña que esta trampa aparece; esta vez hay
una prueba que fija el orden en lugar de confiar en que nadie mueva el bloque.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **761 pruebas, 0 fallos**. Seis guardas nuevas y **15 de 15
mordidas cazadas**, entre ellas que el dock vuelva al index, que el núcleo exporte `agente` (quien lo
recuperara se quedaría la conversación del primer módulo abierto), que el bloque suba por encima de
`agenteEstados`, que el index siga inyectando una de las nueve y que deje de pasar `state`.

Y el dock abierto contra una copia de `main` en otro puerto, con el mismo procedimiento en las dos:

| | la 57 | `main` |
|---|---|---|
| El dock entero | 2.135 car., hash `1163043990` | igual |
| Título, subtítulo | `303350552`, `-290527801` | iguales |
| Mensajes, chips, tiempo | `-399073717`, `-1765806446`, `1349394079` | iguales |

Con un clic de ratón de verdad sobre el botón flotante, el dock abre completo: el resumen del día,
los cuatro chips, el cronómetro y el campo de escribir. La consola, solo los 401 de Supabase sin
sesión.

Un detalle del método que costó una medición: **el primer clic programático sobre el flotante no
abre el dock**, ni aquí ni en `main`. Hay que dejar que termine el montaje y hacerlo en una segunda
llamada. La primera comparación dio el dock vacío en la referencia y pareció una regresión; era el
procedimiento, igual que en la tanda 56 con el `localStorage`.

### Qué queda en el index

El marco, y nada más que el marco: `shell`, `render`, `modules`, las notificaciones de la Suite, la
sesión compartida, el guardado del estado y el histórico de completadas. Más el agente del tablero
(`tasksAgenteEjecutarExtendido` y compañía), que **no** se trajo a propósito: medido junto al dock,
el grupo pasaba de 3 inyecciones a 16 y de 24 dependencias implícitas a 100. Es una tanda propia.

## Tanda 56 — la pantalla del tablero, y por qué no hizo falta agrupar nada

La última pantalla de Pendientes, y la que llevaba tres tandas bloqueada. El `index.html` baja de
**18.513 a 16.758 líneas**.

### El bloqueo se deshizo solo, y eso es lo que conviene aprender

La tanda 53 dejó escrita aquí una prueba que decía que esta pantalla no podía moverse:

> `tasksModule` reasigna `lastTasksRenderSignature`, y `renderTasksIfActive` lo lee. Un `let` que el
> módulo reasigna no se puede inyectar: la copia del módulo cambia y la del index no. Si alguien
> mueve la pantalla, deja de repintarse en silencio.

Esa prueba terminaba diciendo: *«si se agrupó en un objeto, esta prueba ya no tiene sentido; bórrala
entonces, no la relajes»*. Dejó de tener sentido, pero **no por agruparlo**. Las tandas 53 y 54 se
llevaron a los lectores de fuera —el orden del tablero y la pantalla de las subtareas—, y con ellos
el motivo. Hoy los tres `let` del repintado (`lastTasksRenderSignature`, `tasksRerenderPending`,
`salidaDeFocoLista`) no los lee nadie más, así que **viajan dentro** y el problema desaparece.

La medición lo dice mejor que cualquier explicación:

| | tras la 53 | hoy |
|---|---|---|
| Nombres que pide la pantalla | 32 | 16 |
| Bloqueada por un `let` | sí | no |

Dieciséis de los treinta y dos no es que se hayan resuelto: es que **se los llevaron las tandas
anteriores**. Un grupo caro se abarata vaciando lo que tiene alrededor, no atacándolo de frente. Y
el corolario incómodo: una lista de pendientes escrita hace tres tandas miente, siempre. Ésta decía
«32 nombres y un let que lo bloquea», y las dos cosas eran falsas al ir a mirar.

### Lo que entró

Veinticinco piezas y **1.755 líneas**: las siete declaradas (`tasksModule` con sus 675,
`handleTaskModuleClick` con 363, `wireTaskInteractions`, `wirePendingListControls`,
`categoryTaskFormHtml`, `renderTasksIfActive`, `tasksRenderSignature`), catorce funciones que nadie
más usa, el objeto `dialogoListas` y los tres `let`.

Dieciséis inyecciones: cuatro objetos de estado que se mutan (`state`, `tablero`, `taskTimer`,
`editingState`), dos constantes y diez funciones del marco.

Dos se quedaron a propósito, inyectadas: `agenteAbrir` es del dock del agente y
`openCompletedTaskHistory` del histórico de completadas. Nadie más las usa, así que podrían haber
viajado; llevárselas habría partido sus grupos. Hay una prueba que lo fija.

### El fallo que cazó una guarda, y que no se veía

`dialogoListas` viajó al módulo. Pero `LRPendientesLista` lo recibe por `configurar()`, así que el
index seguía pasando un nombre que ya no existía en su ámbito. Eso es un `ReferenceError` **al
cargar**, y un `ReferenceError` mata el `<script>` entero: la Suite habría salido EN BLANCO.

Lo cazó «todo lo que el index inyecta existe en el index», la guarda que la tanda 51 escribió para
exactamente esto. El arreglo: el módulo lo exporta, el index lo recupera del api —arriba, antes de
repartirlo— y se lo pasa a quien lo necesite. Hay una prueba nueva que comprueba también el ORDEN,
porque recuperarlo después de repartirlo falla igual.

### Tres guardas que medían lo que ya no era

- **`estado-pendientes.cjs`** vigilaba `dialogoListas` en el `index.html`. Ahora mira donde el objeto
  viva, entre los tres archivos. Sigue exigiendo lo mismo: que sea un objeto, que nadie lo reasigne
  y que cada campo conserve su `// antes`. De paso aprendió que `X = deps.X` dentro de un
  `configurar()` es un muñón recogiendo su inyección, no una reasignación.
- **`cierre-seguro.mjs`** recortaba `deleteTask` del índice para ejecutarla. Ahora la busca en los
  dos archivos. Es la tercera prueba de la campaña que hace falta reapuntar al mover su código, y
  las tres avisaron al romperse, que es lo que deben hacer.
- **`lineas-blanco.cjs`** exigía que las líneas en blanco fueran menos del 10% del archivo. Esa cifra
  suponía un archivo de tamaño estable, y la campaña lo está vaciando: una función de 675 líneas
  aporta 675 de código y **una sola** en blanco, así que al sacarla el porcentaje sube aunque el
  archivo quede más limpio. Y quedó más limpio: de 1.818 líneas en blanco a 1.711, mientras el
  porcentaje pasaba del 9,8% al 10,2%. El tope es ahora **absoluto** (1.711) y tiene suelo: si al
  vaciar más sobra margen, la propia guarda pide que se baje el número en esa misma tanda, para que
  el margen no se convierta en sitio donde ensuciar.

### La sesión de prueba cambia con esta tanda

La receta de la tanda 54 llamaba a `window.renderTasksIfActive()`. **Ya no existe**: ahora es un
`const` del index recuperado del módulo, y los `const` no están en `window`. Desde aquí se llama
`LRPendientesTableroPantalla.renderTasksIfActive()`.

Y una trampa que costó dos medidas erróneas: **hay que limpiar `localStorage` y RECARGAR antes de
montar**. Limpiarlo sin recargar no sirve, porque los datos ya están en memoria; y cada puerto es un
origen distinto, con su propio `localStorage`, así que la copia nueva y la de referencia arrancan
con tableros distintos y los hashes no se parecen en nada. La primera comparación dio 12 filas
contra 8 y pareció una regresión. No lo era: era el procedimiento.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **755 pruebas, 0 fallos** (633 + 1 + 8 + 16 + 95 + 2). Ocho
pruebas nuevas y **15 de 15 mordidas cazadas**, entre ellas devolver un `let` al index, repartir
`dialogoListas` sin recuperarlo, llevarse el dock de rebote y dejar un hueco doble.

Y el tablero abierto con la sesión de prueba, contra una copia de `main` en otro puerto, con el
mismo procedimiento en las dos:

| | la 56 | `main` |
|---|---|---|
| Filas y subtareas | 8 · 24 | 8 · 24 |
| Tarea `t-1` | 19.415 car., hash `-1070610821` | igual |
| Tareas `t-2`, `t-3`, `t-4` | hashes `1192573445`, `1904919279`, `-1023904211` | iguales |
| Subtareas `sub-1`, `sub-3`, `sub-4`, `sub-5` | `40735906`, `1873242814`, `472481965`, `-1029834187` | iguales |

Ejercitado sobre el tablero real: un clic en una fila (que pasa por `handleTaskModuleClick`), el
cronómetro —que cambia el DOM—, `updatePendingTaskView`, `setPendingTaskColor` y `taskMonthOptions`.
La consola, solo los 401 de Supabase sin sesión, iguales en las dos copias.

### Qué queda en el index

Ninguna pantalla. Dos envoltorios: `prospeccionModule`, que son tres líneas delegando en el CRM, y
`whatsappModule`, que dibuja el marco de la bandeja y llama al módulo. Hay una prueba que lista los
`xModule` que quedan y falla si aparece uno nuevo: si una pantalla vuelve al archivo que el cliente
personaliza, se sabrá en el acto.

Lo demás que sigue dentro no es pantalla: el marco (`shell`, `render`, las notificaciones, la
sesión compartida) y el dock del agente, que espera a que alguien agrupe `agente` con un contenedor
y un puntero —y no con `Object.assign`, por lo que explica la tanda 55—.

## Tanda 55 — la pantalla de agentes, entera, y lo que el plan tenía mal

La lista de tandas pendientes decía que lo siguiente era **el dock del agente de IA**, «unas catorce
piezas y 291 líneas». Medirlo lo descartó, y el que ocupó su sitio no estaba en la lista.

### Lo que el dock pide, y por qué no se puede todavía

El dock son las catorce funciones `agente*` del índice más `tasksAgenteEjecutarExtendido` y
`tasksAgenteInforme`: dieciséis piezas y 547 líneas, no catorce y 291. Pide **dieciséis
inyecciones**, y una de ellas lo bloquea:

```
agente [let] dentro 45, fuera 24
```

`agente` es el estado del dock, y el grupo lo **reasigna** —una sola vez, en
`agente = agenteEstado(perfil.id)`, al cambiar de perfil—. Un `let` que el módulo reasigna no se
puede inyectar: la copia del módulo cambia y la del índice no. Y no puede viajar dentro, porque
fuera del dock hay veinticuatro usos.

La salida habitual sería agruparlo, como se hizo diez veces en esta campaña. Aquí hay una trampa que
conviene dejar escrita: **`agenteEstado(id)` no construye nada, devuelve una referencia guardada**
en el diccionario `agenteEstados`, una por perfil, con el historial de mensajes de ese agente
dentro. Así que el atajo de «mutar en vez de reasignar», `Object.assign(agente, agenteEstado(id))`,
sería un error de los caros: mezclaría la conversación de un agente con la de otro, y quien tuviera
guardada la referencia al objeto del primero vería los mensajes del segundo. La agrupación correcta
es un contenedor con puntero —`agenteRef.actual`— y eso son 185 usos que tocar. Es una tanda propia,
y no es ésta.

### Lo que sí estaba listo, y llevaba trece tandas esperando

La tanda 8 sacó la pantalla de agentes al módulo `agentes-pantalla.js` y dejó dentro, a propósito,
lo que carga y guarda. Su cabecera lo dice: *«Esto es solo el dibujo»*. Trece funciones se quedaron:
`agentesModule`, `agentesEscuchar`, `agentesWaAccion`, las cuatro de leer y escribir, las tres de
WhatsApp, el marco y las dos fichas. **1.513 líneas.**

Medirlas dio el mejor número de toda la campaña:

| | |
|---|---|
| Piezas | 13 |
| Líneas | 1.531 (con la constante que viaja) |
| Nombres que pide | 12 |
| De esos, que viajan | 1 |
| **Inyecciones nuevas** | **7** |
| Nombres que el índice recupera | **1** |
| Reasignaciones | **ninguna** |

Siete cables por 1.531 líneas. El CRM costó nueve, las subtareas doce.

**Lo que las destrabó no fue agrupar nada.** Lo que las tenía fuera era la creencia de que llamar a
`render()` ata una función al marco. No la ata: `render` es una función, se inyecta como cualquier
otra, y ninguna de las trece la reasigna. La tanda 8 tenía razón en su criterio de entonces —«lo que
está atado al marco se queda»—, y ese criterio dejó de valer en la tanda 45, cuando el objetivo pasó
de ordenar el índice a venderlo. Estas trece llevaban trece tandas listas sin que nadie volviera a
medirlas.

### Juntarlas aquí quitó 34 cables invisibles

Hubo que decidir entre un archivo nuevo —`agentes-datos.js`, siguiendo el par
`financial-sources.js` / `financial-panel.js`— y meterlas en `agentes-pantalla.js`. Ganó lo segundo,
por dos razones:

- **No se parten limpio.** `agentesWaAccion` (524 líneas) y `agentesEscuchar` (390) son a la vez
  datos y dibujo, y `agentesModule` es la pantalla. La frontera «datos / panel» que sirve en
  financial aquí no existe.
- **34 de las 41 dependencias implícitas eran de `LRAgentesPantalla`.** Separadas, esas 34 habrían
  sido cables invisibles entre dos archivos hermanos. Juntas, son llamadas internas y desaparecen.
  La cabecera del módulo pasó de 5 dependencias implícitas a 10, no a 41.

Para una campaña cuyo fin es que el cliente reciba módulos que pueda copiar, un módulo que se basta
vale más que dos archivos ordenados que se necesitan.

### Las siete inyecciones

```
state, render, shell, motivoSinLibreria, preguntar, funcionLlamar, textoDeArchivo
```

`state` es un objeto que se muta; las seis restantes son funciones. Ninguna es un `let` que el
módulo reasigne, y hay una prueba que lo fija.

`AGENTES_PERIODOS` —los tres periodos del gasto, `[7, 30, 90]`— es lo único que viajó dentro: solo
lo lee esta pantalla.

`funcionLlamar` y `textoDeArchivo` **parecían de la pantalla y no lo son**: las usan también el dock
del agente y la carga de archivos del índice. Se inyectan, y hay una prueba que las fija en el
índice para que nadie se las lleve creyendo lo que yo creí al medir.

### La prueba que leía del index

`tests/agentes-guardar.cjs` recorta `agentesEscribir` del `index.html` con una expresión regular y
la ejecuta en un `vm`. Al mover la función, la prueba se quedó sin ella y falló al cargar, no al
comprobar. Ahora lee del módulo. **Una prueba que recorta código de un archivo por su nombre se
rompe en la tanda que mueve ese código, y eso es bueno**: avisa en vez de pasar en verde probando
nada.

### La guarda que no sabía contar en singular

`tests/dependencias/cabeceras.cjs` saca los identificadores de cada línea de la cabecera y descarta
los contadores con `/\(\d+ veces\)/`. La cabecera nueva tiene `monthLabelFor (1 vez)`, y la guarda
leyó `vez` como una dependencia más. Se amplió el patrón a `veces|vez`. Es la segunda vez que esta
guarda caza algo del formato de la cabecera en vez de su contenido; ambas veces el arreglo fue del
generador o del patrón, nunca callar la guarda.

### Cómo se verificó

Los siete pasos del CI en CRLF y en LF: **736 pruebas, 0 fallos** (614 + 1 + 8 + 16 + 95 + 2). Seis
pruebas nuevas en `pantallas-en-modulos.cjs` y **12 de 12 mordidas cazadas**, entre ellas llevarse
`funcionLlamar` al módulo, dejar la pantalla duplicada en el índice y hacer que el módulo reasigne
`state`.

Y la pestaña abierta, contra una copia de `main` servida en otro puerto:

| | la 55 | `main` |
|---|---|---|
| Pantalla de agentes, normalizada | 4.589 car., hash `624342805` | 4.589 car., hash `624342805` |
| Con el alta abierta | 4.587 car., hash `-1670042906` | 4.587 car., hash `-1670042906` |

En crudo difieren 88 caracteres: la sangría dentro de las plantillas, lo mismo que en la tanda 54.
Los tres periodos se pintan («Últimos 7 / 30 / 90 días»), que es la constante que viajó funcionando
desde su sitio nuevo.

### Lo que queda de Pendientes

El dock, cuando alguien agrupe `agente` con un contenedor y puntero. Y la pantalla del tablero, que
sigue pidiendo 32 nombres y reasignando `lastTasksRenderSignature`.

## Tanda 54 — la pantalla de las subtareas, y la sesión de prueba que faltaba

Diez funciones y las dos listas que solo ellas leen: 830 líneas de `index.html` a
`src/modules/lista-pendientes/subtareas-pantalla.js`, que queda en 944. El índice baja de 20.879 a
20.054 líneas.

### El plan decía otra cosa, y medirlo lo cambió

La lista de esta campaña decía que la tanda 54 era **agrupar el estado**: meter
`lastTasksRenderSignature` y `tasksRerenderPending` en un objeto que se mute, para desbloquear el
traslado de la pantalla del tablero. Al medirlo salieron tres cosas que lo desmontan:

1. **Es un solo nombre, no dos.** La pantalla reasigna exactamente un nombre del índice,
   `lastTasksRenderSignature`. `tasksRerenderPending` no lo toca ninguna de sus cinco piezas: lo
   escribe `renderTasksIfActive`, que se queda. La lista llevaba dos porque nadie la había medido.
2. **Agrupar ese `let` no desbloquea nada todavía.** La pantalla pide **38 nombres** del índice: 1
   `let`, 4 objetos y **33 funciones**. El `let` es el bloqueo más vistoso, pero no es el caro. El
   CRM pidió 9 inyecciones y finanzas 12; 38 no es una tanda, es un rediseño.
3. **Las subtareas sí son una tanda, y abaratan la pantalla.** Piden 12, ninguna reasignación, y de
   las 33 funciones que la pantalla pide, 6 son suyas: al salir dejan de ser inyecciones para
   convertirse en dependencias implícitas de otro módulo, como `LRPendientesFormato` ya lo es. Medido
   después de esta tanda: la pantalla pasó de pedir 38 a pedir **32**.

Por eso esta tanda saca las subtareas. El agrupamiento del `let` viajará con la pantalla, que es
cuando sirve de algo; hacerlo ahora sería un pull request para cambiar una línea que nadie usa.

### Lo que faltaba de verdad: abrir el tablero

La tanda 53 llegó al pull request con cuatro `ReferenceError` dentro. Pasaron 712 pruebas, 14
mordidas y los siete pasos del CI en CRLF y en LF. Lo que no pasó fue nadie abriendo el tablero: la
verificación en navegador llegaba hasta la pantalla de login y comprobaba que los módulos cargaran.

Esta tanda empieza por arreglar eso. El guion está en el repositorio de trabajo, y es corto:

1. Servir una copia local del árbol.
2. Sustituir `LRAcceso.panelSuite.users` por un usuario inventado —`prueba@ejemplo.test`, con los
   módulos `tasks` y `access`— y `panelSuite.accessSession` por su clave. No hace falta contraseña
   ni Supabase: el acceso es un objeto en memoria.
3. `window.render()` y clic en el botón de Pendientes, como lo haría una persona.
4. Meter tareas y subtareas de mentira por `applyTaskSyncPayload()`, que es el mismo camino por el
   que una pestaña avisa a las otras. Las tareas son arrays: 0 título, 1 responsable, 2 fecha fin,
   3 estado, 4 prioridad, 6 id, 8 categoría, 9 subtareas, 11 orden manual, 13 modificado.
5. `renderTasksIfActive()`.

Con eso el tablero se pinta entero: cuatro filas de tarea y veinticuatro nodos de subtarea, con la
diaria, la completada, la de lista de verificación y la del enlace. **Todo lo que esta campaña
mueve de Pendientes puede verse funcionando antes de empujarlo.**
**Esta sesión de prueba es de local, nunca de producción.** El paso 4 llama a
`applyTaskSyncPayload()`, y esa función termina llamando a `saveTaskState()`: las tareas de mentira
se guardarían en el tablero de verdad de quien esté usando la Suite. En producción se comprueba lo
que no escribe —que el módulo carga y exporta lo suyo, que el index lo recupera, que la consola está
limpia, y las funciones de solo lectura—, y la verificación con datos se hace contra una copia
servida en el puesto de trabajo. Se descubrió al ir a verificar la tanda 54 en producción, leyendo
la función antes de inyectarle nada.


### Comparar lo pintado: dos cosas que aprender

Con el tablero abierto se puede comparar el HTML de antes y el de después. Dos sorpresas:

**La indentación viaja dentro del HTML.** Al mover código al módulo se le quitan cuatro espacios de
sangría a cada línea, y las plantillas de cadena multilínea los llevaban dentro: cada subtarea
pintada salió **176 caracteres más corta**. No cambia nada de lo que se ve —el HTML normalizado es
idéntico, mismo hash— pero significa que **comparar el HTML crudo da siempre diferente**. La
comparación que vale colapsa los espacios primero.

**El panel entero no es determinista.** El contenedor de la lista no es igual a sí mismo entre dos
cargas de la MISMA versión: varía entre 15 y 29 caracteres. Así que su hash no prueba nada, ni a
favor ni en contra. Lo que sí es comparable es cada subtarea pintada y la salida de
`pendingSubtasksContent()`, y las dos salieron con el mismo hash normalizado que en `main`.

### Lo que no se llevó, y por qué

`ensureSyncBoardForList` parecía que viajaba: solo la llama este grupo. Pero llevársela arrastra
`createPendingTask` —crear tareas no es asunto de la pantalla de subtareas— y `syncListBoards`
detrás. Trece cables en vez de doce por una función de catorce líneas. Se queda e inyectada, y hay
una prueba que lo fija para que el día que alguien la mueva sea a sabiendas.

### Las doce inyecciones

`state`, `tablero`, `TASK_UPDATED_AT_INDEX`, `tasksModule`, `setEditingPresence`,
`canCurrentUserControlTask`, `showLiveActivity`, `saveTaskState`, `nextTaskStamp`, `taskEditStamp`,
`syncBoardTargets`, `ensureSyncBoardForList`.

Ninguna es un `let` que el módulo reasigne: `state` y `tablero` son objetos que se **mutan**,
`TASK_UPDATED_AT_INDEX` es un número fijo y las nueve restantes son funciones. Es la condición que
esta campaña repite desde la tanda 42, y la que separa esta tanda de la pantalla del tablero.

Viajan dentro las dos listas de «de aquí no se arrastra», `SUBTASK_DRAG_IGNORE_SELECTOR` y
`CHECKLIST_DRAG_IGNORE_SELECTOR`, porque solo las lee su propia función de arrastre.

### Las 64 dependencias implícitas, y una guarda que las cuenta por letras

La cabecera del módulo nombra 64 nombres que usa sin declarar ni recibir, repartidos en diez
módulos —33 de `LRPendientesSubtareas`, 11 de `LRPendientesFormato`, 8 de
`LRPendientesOperaciones`—. Esa lista se escribió a mano con un «y 23 más» al final, y
`tests/dependencias/cabeceras.cjs` la rechazó: **saca cada identificador de la línea**, así que leyó
tres dependencias nuevas llamadas `y`, `m` y `s`. La lista se genera ahora con un script, y los
renglones de continuación llevan `//` delante, porque la guarda corta en la primera línea que no lo
lleve.

### Por qué la pantalla del tablero sigue sin poder moverse

Sin cambios desde la tanda 53, y ahora con el número medido: pide 38 nombres, 33 de ellos funciones.
El `let` que reasigna, `lastTasksRenderSignature`, sigue siendo el bloqueo silencioso —el módulo se
quedaría con la foto del arranque y la pantalla dejaría de repintarse sin un error en consola—, pero
ya no es el único problema. Las 33 funciones se bajan sacando grupos como este, no de golpe.

## Tanda 53 — el orden del tablero, y la pantalla que no se pudo mover

Diecinueve funciones y 413 líneas salen a `src/modules/lista-pendientes/orden.js`, un archivo nuevo:
el orden manual del tablero —lo que el usuario arrastra o mueve con las flechas— y la ruta crítica
—el grupo que el algoritmo sugiere a partir de las palabras del título, y que el orden manual puede
desobedecer—. El `index.html` baja de 21.292 a 20.879 líneas.

**Esta tanda iba a ser otra.** El plan era llevarse `tasksModule` con ellas. No se pudo, y por qué no
se pudo es lo que vale la pena contar.

### Medir antes de prometer, otra vez — y esta vez sirvió

La lista del orden decía «`task` (988, 11) y `pending` (455, 3)». Al medir, el grupo de pendientes
resultó ser:

| bloque | funciones | líneas |
| --- | --- | --- |
| la pantalla y su enlazado | 5 | **1.392** |
| las subtareas | 13 | 745 |
| el dock del agente de IA | 14 | 291 |
| el orden manual y el arrastre | 12 | 290 |
| la ruta crítica | 7 | 83 |

Unas 2.800 líneas en 51 funciones, el cuádruple de lo anunciado. Y la pantalla **sola** ya es más
grande que la del CRM entera.

Medirlo costó tres intentos y los tres dieron cosas distintas:

1. El cierre transitivo desde `tasksModule` tocó **138 funciones y el 27% del índice**. Culpa mía:
   `tasksModule` llama a `render()`, y `render()` llama a todas las demás pantallas.
2. Con el corte en el marco, 93 funciones. Seguía colándose el dock del agente.
3. Con los bloques separados a mano, el mapa de arriba.

Y las inyecciones del grupo «pantalla + ruta + orden» salieron **46** con un regex y **18** con otro.
El parser de TypeScript zanjó que eran **48**. Es la segunda tanda seguida en que dos regex míos se
contradicen y el parser decide; a partir de aquí, para contar identificadores en este archivo se usa
el parser y no `grep`.

### Por qué la pantalla no se puede mover todavía: un «let»

`lastTasksRenderSignature` es un `let` que `tasksModule` **reasigna** al terminar de pintar, y que
`renderTasksIfActive` **lee** para decidir si hace falta repintar. Esa segunda se queda en el índice,
porque la llaman ocho sitios del índice y la mencionan dos módulos: es el repintado central de la
sincronización, no parte de la pantalla.

Un `let` reasignado no sobrevive a `configurar()`. El módulo se quedaría con la foto del valor de
arranque —la cadena vacía— y la comparación de firmas daría siempre «cambió»: **la pantalla se
repintaría en cada sincronización, perdiendo el foco y lo que el usuario estuviera escribiendo**. O al
revés, según qué lado guarde la copia. Y sin un error en consola.

Es la misma trampa que `metaAdsPayload` en la tanda 49, pero más cara: allí bastó con no exportar el
nombre, aquí bloquea la extracción entera. Antes de mover la pantalla hay que **agrupar ese estado en
un objeto**, que es el paso que ya se dio diez veces en este repositorio (`panelAcrm`, `panelQuotes`,
`panelAgenda`…). Son tres tandas, no una: ruta y orden · agrupar el estado · la pantalla.

### Por qué estas diecinueve sí salen

No tocan `state` —el criterio que la cabecera de `lista.js` lleva explicando desde su tanda— y los
tres nombres que no se podrían inyectar **viajan dentro**:

| nombre | qué es | por qué viaja |
| --- | --- | --- |
| `draggedTaskId` | `let` | el arrastre lo reasigna 7 veces, y solo él lo usa |
| `criticalRouteDefinitions` | `const` | el catálogo de rutas; solo lo lee `suggestedCriticalRoutes` |

Y los dos `criticalRoute*Overrides` **se mutan**, no se reasignan: se les cambian las claves de
dentro. La referencia que el módulo guarda sigue siendo la buena, así que esos sí se pueden inyectar.
Es lo mismo que `panelKeywords` en la tanda 49, y la diferencia entre los dos casos es exactamente de
lo que va esta tanda.

Quedan 13 inyecciones y el `api` exporta 15: catorce que llama el índice y `reorderTaskByDrop`, que no
la llama nadie del índice pero **viaja a `LRPendientesAgente`**. Esa undécima es la lección de la
tanda 52 aplicada antes de romper nada.

### La guarda de la 52 ya pagó, y la de cabeceras también

Al medir el grupo, la comprobación de los `configurar()` avisó de que **tres de las piezas viajan en
otros módulos**: `reorderTaskByDrop` a LRPendientesAgente, `criticalRouteColor` y `hasManualOrder` a
LRPendientesLista. En la tanda 52 eso costó abrir el navegador y ver la Suite en blanco; aquí salió
de una lista, antes de tocar un archivo.

Y en la cabecera del módulo escribí **«DEPENDENCIAS IMPLÍCITAS — ninguna»**. Era mentira: son nueve,
todas de `LRPendientesFormato`. No las vi porque mi medición solo buscaba nombres declarados en el
índice, y estas vienen de otro módulo, así que ni aparecían en la lista. Lo cazó
`tests/dependencias/cabeceras.cjs`, que no se fía de lo que diga la cabecera y vuelve a contar.

Dos guardas, dos fallos cazados, ninguno llegó a `main`. Es lo que la campaña lleva seis tandas
construyendo.

### La verificación

**590 pruebas** en el primer paso, cero fallos, repetidas sobre copia en LF. Y un dato que conviene
anotar: cuando se movieron las diecinueve piezas, **las 573 pruebas de entonces pasaron sin tocar
ninguna**. Ninguna guarda miraba este bloque. Las cinco pruebas nuevas son las primeras que lo vigilan.

En el navegador no se compone una pantalla, porque esto no pinta: **calcula**. Así que se le dieron
cuatro pendientes de mentira y se miró la cuenta:

- `suggestedCriticalRoutes()` agrupó y devolvió «Medicion -> Leads -> Contenido», o sea que
  `criticalRouteDefinitions` —que viajó dentro— se está leyendo.
- `criticalRouteColor()` devolvió los cuatro colores inyectados, y `taskManualOrder()` leyó el
  índice 11 de cada fila (3, 1, 2): las constantes llegan.
- `compareTasksByManualOrder()` ordenó bien, `criticalRouteHeading()` dio su encabezado y
  `reorderTaskByDrop()` corrió sin reventar.
- `draggedTaskId` no aparece en el `api`, que es lo que esta tanda protege.

Hash `-1771647424`, largo 1704, **48 globales** (la nueva), consola limpia.

### El revisor encontró lo que ocho capas de verificación no vieron

El pull request salió con 712 pruebas en verde, 14 de 14 mordidas cazadas, los siete pasos en CRLF y
en LF, y la aritmética ejercitada en el navegador. **El revisor automático encontró cuatro
`ReferenceError`.**

`topTaskManualOrder`, `beginTaskPointerDrag`, `setCriticalRouteHeading` y
`setCriticalRouteResponsible` se fueron al módulo sin exportarse, y el índice las sigue llamando ocho
veces. Crear o restaurar un pendiente, arrastrar una tarea y guardar el título o el responsable de
una ruta reventaban, cada uno al tocar esa parte, nunca al cargar.

Lo peor no es el fallo: es que **había una prueba aquí mismo afirmando lo contrario**. Decía «las
ocho que no salen: nadie de fuera las llama» y nombraba dos de las cuatro. Solo comprobaba que no
estuvieran en el `api`; jamás miró si alguien las llamaba. Una prueba que mira el lado equivocado da
permiso, y es peor que no tener ninguna.

Por qué no lo vio nadie más:

- `check-index.js` comprueba que el JavaScript **compile**, y esto compila: el error es en tiempo de
  ejecución, cuando se llama.
- La guarda de la tanda 52 mira los quince `configurar()`, no las llamadas sueltas del índice.
- La de cabeceras mira lo que el **módulo** usa y no recibe, no lo que el **índice** usa y no recupera.
- En el navegador se ejercitó lo que el `api` exportaba. Nunca se abrió el tablero, que es donde
  estaban las ocho llamadas.

La guarda nueva, al final de `tests/pantallas-en-modulos.cjs`, mira exactamente esa dirección para
todos los módulos: si el índice llama a una función que vive en un módulo, el módulo la exporta y el
índice la recupera. Escribirla costó tres intentos y los dos primeros acusaron a 17 funciones
inocentes, porque leer una desestructuración con un regex por nombre falla con el primero de la lista
—no lleva coma delante— y con cualquiera que tenga un comentario de fin de línea justo antes. Ahora
parte por comas y limpia comentarios. Ese segundo detalle ya había mordido dos veces en la tanda 52,
y volví a tropezar con él al escribir la nota de la desestructuración en medio en vez de al final.

**La lección de la tanda, y es incómoda: ocho capas de verificación propias pasaron por encima de un
fallo que un lector encontró leyendo el diff.** Las guardas se escriben mirando lo que ya se sabe que
falla. Un revisor que no sabe nada de la campaña mira lo que hay.

### Lo que las mordidas enseñaron esta vez: dos mitades que faltaban

Catorce mordidas, y dos «pasaron sin castigo». Al mirarlas una por una resultaron ser cosas
distintas, y la diferencia importa:

**La primera era un fallo de la mordida, no del repositorio.** Quitar `orden.js` del catálogo de
pestañas sí lo caza `tests/arranque-sin-un-archivo.cjs`, pero **ese archivo no estaba en la lista de
guardas que el script de mordidas ejecuta**. La mordida no probó nada. Queda anotado en el script:
una mordida solo prueba algo si la guarda que la cazaría está en su lista, y «pasó sin castigo» puede
significar «nadie miró».

**La segunda era un hueco de verdad.** Borrar el muñón `let tablero = …` del módulo no lo cazaba
nadie. La guarda de `pendientes-modulos.cjs` comprobaba que el índice **inyecte** cada dependencia,
pero no que el módulo tenga **dónde guardarla**. Sin la declaración, el `tablero = deps.tablero` de
`configurar()` es una asignación a un nombre que no existe: en modo estricto, `ReferenceError`. Y
como `configurar()` se llama al arrancar, no falla ese módulo: **mata el `<script>` del índice y deja
la Suite en blanco**, igual que la tanda 52. Ahora la guarda mira las dos mitades, para los 26
módulos de la lista, no solo para este.

También escribí una tercera guarda y la borré: duplicaba «la tabla nombra todos los módulos de los
que el index depende», y encima con una definición peor —leí el `Map` de la tabla como si fuera un
objeto y acusé a ocho módulos de pendientes que estaban perfectamente—. Queda dicho porque conviene:
antes de añadir una guarda, leer las que ya hay.

## Tanda 52 — la pantalla del CRM, y la guarda que faltaba

Once piezas y 1.015 líneas: la tabla de leads con sus KPIs, el seguimiento de cotizaciones, el
resumen de pérdidas, los 528 renglones de enlazado de eventos y el marco que lo monta todo. El
`index.html` baja de 22.308 a 21292 líneas; `prospeccion/pantalla.js` sube de 2.391 a 3455.

Es la sexta de la campaña y la primera que **falló de verdad** antes de salir de la rama. Eso es lo
que esta sección cuenta, porque es lo único nuevo que enseña.

### Primero, lo que ya sabíamos: cinco cables que sobran

El módulo recibía por `configurar()` cinco de las once piezas —`acrmCotNuevaGuardar`,
`acrmLeadsPintar`, `acrmPerdidasResumen`, `acrmAvisosIr` y `acrmAgenteEnlaces`— para poder llamarlas
mientras vivían en el índice. Las llamaba 38 veces. Movidas, esas llamadas son locales.

Es el mismo efecto que `panelFinancial` en la 49 y las cuatro de la agenda en la 51, y ya es regla:
cuando una pantalla vive en el índice y su módulo la llama, hay un cable que existe solo porque la
frontera está en el sitio equivocado.

Del marco entraron nueve: `state`, `panelAgentes`, `render`, `metric`, `saveActiveModule`,
`motivoSinLibreria`, `modules`, `shell` y `AGENTES_WA`.

### Y el `configurar` tuvo que bajar al final del índice

`panelAgentes` y `AGENTES_WA` se declaran con `const` cerca del final. Un `const` no se iza, así que
desde donde estaba el `configurar` —unas líneas antes— leerlos daba «Cannot access … before
initialization». Eso no rompe el CRM: **mata el `<script>` entero**, y la Suite sale en blanco. Ya
pasó en la cuarta tanda y volvió a estar a punto en la 49, así que esta vez se comprobó antes de
mover y hay una prueba que ata el orden.

### LO QUE FALLÓ: un segundo `configurar`, cuatrocientas líneas más abajo

Con las 29 pruebas en verde, los siete pasos del CI en verde —689 en CRLF, repetidos en LF— y catorce
mordidas cazadas, la Suite se abrió **en blanco**:

```
Uncaught ReferenceError: acrmLeadsPintar is not defined   index.html:19029
```

`acrmLeadsPintar` no la llamaba solo este módulo. El `configurar()` de **LRCotizaciones** —otro
módulo, 400 líneas más abajo en el índice— también la recibe, porque repinta la tabla de leads al
guardar una cotización. Al mover la pantalla, el nombre dejó de existir en el índice y ese
`configurar` se quedó leyendo una variable que ya no estaba.

El arreglo es de dos líneas: el `api` la exporta y el índice la recupera por desestructuración, como
`acrmLeadsModule`. Así que el índice recupera **tres** piezas, cada una por un motivo distinto:

| pieza | quién la necesita |
| --- | --- |
| `acrmLeadsModule` | `render()`, al abrir la pestaña |
| `acrmLeadAbrirDesdeFuera` | los avisos del sistema |
| `acrmLeadsPintar` | **otro módulo**, al que el índice se la pasa |

### Por qué no lo cazó nada, y la guarda que lo arregla

Mi medición de dependencias miró el `configurar` de LRACRMPantalla y no los otros catorce. Las
guardas comprueban que cada módulo **recoja** lo que el índice le pasa, y `cotizaciones.js` lo
recogía: su muñón estaba en su sitio. Lo que nadie comprobaba es que el nombre **existiera en el
índice** en el momento de pasarlo, porque está escrito correctamente — lo que falta es la
declaración, y eso ninguna prueba de texto lo ve.

La guarda nueva lo mira para **todos** los `configurar()` del índice a la vez:

> Cada nombre que el índice pasa a un módulo tiene que venir de algún sitio: declarado en el índice,
> o recuperado del `api` de algún módulo. Si no, es una variable que no existe.

Vale para las seis pantallas que quedan y para cualquier extracción futura, que es justo donde este
fallo vuelve a aparecer. Las dos mordidas que lo reproducen están en la cuenta de abajo.

### Lo que esto enseña sobre el método

El navegador no estaba ahí para confirmar que las pruebas tenían razón: estaba ahí para encontrar lo
que las pruebas no miran. **Es la primera vez en la campaña que lo hace**, y justifica el paso por sí
solo — cinco tandas de «hash idéntico, consola limpia» parecían ritual hasta esta.

También cambia qué medir antes de mover una pantalla. No basta con «quién llama a estas funciones»:
hay que mirar **qué `configurar()` las menciona**, los quince, porque un nombre que viaja a otro
módulo es una dependencia igual de real que una llamada, y no se ve leyendo el bloque que se mueve.

### Una cabecera que llevaba seis tandas diciendo lo contrario

`prospeccion/pantalla.js` explicaba por qué la pantalla **no** estaba allí: «lo que se quedó en el
index es el marco y lo que lee el estado del marco… `acrmLeadsPintar`, `acrmSeguimientoPintar` y
`acrmMetasPintar` repintan». Correcto hasta la tanda 45; dejó de serlo cuando el objetivo pasó de
ordenar el índice a venderlo. Tercer caso, tras `keywordsModel` en la 49 y la agenda en la 51.

Sus dependencias implícitas se remidieron **con el parser de TypeScript**, no con `grep`: este
archivo anida `${}` dentro de `${}` y tres patrones distintos dieron tres cuentas de `escapeHtml`
—30, 34 y 92— antes de que un parser dijera 129. Son 32 nombres en 9 módulos.

### La cuenta

| | antes | después |
| --- | --- | --- |
| `index.html` | 22.308 líneas | 21292 |
| `prospeccion/pantalla.js` | 2.391 | 3455 |
| inyecciones de LRACRMPantalla | 32 | 36 |
| piezas que el índice recupera | 0 | 3 |
| dependencias implícitas | 15 en 7 módulos | 32 en 9 |

**695 pruebas** —la de más es la guarda nueva—, cero fallos, repetidas sobre copia en LF. **Dieciséis mordidas, dieciséis cazadas**,
incluidas las dos del fallo de arriba. En el navegador, `acrmLeadsModule()` arma 16.706 caracteres
con los ocho filtros, la tabla y **43 de sus 53 botones con el manejador enganchado** — eso último es
lo que prueba que los 528 renglones de `acrmLeadsEnlazar` corrieron de verdad, y no solo que el HTML
salió.

## Tanda 51 — la agenda y el gasto, y cuatro cables que sobraron

Dos pantallas en una tanda: **255 líneas en siete piezas**. Lo interesante no es el tamaño sino que
el `index.html` salió de aquí **inyectando cuatro nombres menos**.

### El cable que existe solo para rodear la frontera

`agenda/pantalla.js` recibía por `configurar()` cuatro funciones: `agendaModule`,
`cargarAgendaResumen`, `cargarAgendaChat` y `cargarAgendaConfig`. Las necesitaba de verdad: el módulo
las llamaba **veintiocho veces** y vivían en el index.

Movidas al módulo, las veintiocho llamadas son locales y los cuatro cables sobran. Es el mismo
efecto que tuvo `panelFinancial` en la tanda 49, y conviene decirlo como regla:

> Cuando una pantalla vive en el index y su módulo la llama, hay un cable que existe **solo porque
> la frontera está en el sitio equivocado**. Mover la pantalla no añade una inyección: quita las que
> había.

Por eso `LRAgenda` pasa de 10 inyecciones a 9 pese a recibir tres nuevas (`shell`, `header`,
`state`): entran tres y salen cuatro.

### Por qué las dos juntas

Son las dos pantallas pequeñas que quedaban, las dos ya tenían carpeta y ninguna toca a la otra. Y
las dos enseñaban lo mismo desde el otro lado: su módulo existía desde hacía tandas, con todas las
piezas dentro, y lo único que faltaba era **la pantalla que las usa**.

| | gasto | agenda |
| --- | --- | --- |
| lo que entra | `gastoModule`, `wireGastoModule` | la pantalla, sus tres cargas y `AGENDA_VISTAS` |
| líneas | 128 | 127 |
| inyecciones nuevas | `shell`, `state` | `shell`, `header`, `state` |
| inyecciones que desaparecen | — | 4 |

`wireGastoModule` vino sin discusión: no la llama nadie más que `gastoModule`. Dejarla fuera habría
obligado a inyectarla, un cable nuevo para unir dos mitades de la misma pantalla.

`AGENDA_VISTAS` —la lista de las cuatro pestañas: Agenda, Conversaciones, Horario y reserva, Alta de
cliente— se fue con la pantalla porque solo ella la usa, y por eso nunca había hecho falta
inyectarla. `AGENDA_DIAS_SEMANA`, que está tres líneas más abajo, **se queda**: esa sí se inyecta, y
sacarla es otra decisión.

### Lo que se queda en el index, a propósito

**El `window.setInterval` que refresca la agenda cada cinco minutos.** Arranca al cargar la página,
como el resto del arranque, y lee `state.active` y `panelAgenda` antes de llamar a
`cargarAgendaResumen`. El index lo conserva y recupera del `api` las funciones que necesita. Misma
frontera que `ensureFinancialLoaded` en la 49 y `signOutSuite` en la 48.

La prueba comprueba las dos mitades: que el temporizador siga en el index **y** que el módulo no
arranque uno propio. Dos refrescos a la vez no fallarían; solo pedirían a Supabase el doble, para
nada.

**`panelAgenda` y `panelGasto`** siguen declarados en el index y siguen inyectándose: les quedan
cinco y veinte usos allí respectivamente. Lo mismo que pasó con `panelFinancial` en la 49, pero al
revés: allí el objeto de estado se fue porque **nada** de fuera lo usaba. Aquí no se puede, y
forzarlo sería inventar una inyección en sentido contrario.

### Una cabecera que llevaba seis tandas diciendo lo contrario

`agenda/pantalla.js` explicaba, con estas palabras, por qué la pantalla **no** estaba allí:

>   · agendaModule   — es el marco de la pantalla; llama a render y lo llaman desde fuera
>   · agendaRerender — repinta: lee state.active, que es del marco

Era el criterio correcto hasta la tanda 45, cuando el objetivo era ordenar el index. Dejó de serlo
cuando pasó a ser vender la Suite — eso está escrito en la cabecera de
`tests/pantallas-en-modulos.cjs` desde entonces—, pero este archivo siguió explicándoselo a quien lo
leyera. **Es el segundo caso de la campaña**, después de `keywordsModel` en la 49, y el patrón ya se
repite lo bastante para nombrarlo: un motivo escrito para no hacer algo sobrevive al motivo.

La diferencia con la 49: aquel decía algo que había dejado de ser **cierto**; este decía algo que
había dejado de ser **lo que queremos**. El primero se descubre con `grep`; el segundo, solo
releyendo con el objetivo nuevo en la cabeza.

### La cuenta

| | antes | después |
| --- | --- | --- |
| `index.html` | 22.568 líneas | 22.308 |
| `agenda/pantalla.js` | 1.057 | 1.211 |
| `alertas-gasto/gasto-panel.js` | 1.699 | 1.844 |
| inyecciones de LRAgenda | 10 | 9 |
| inyecciones de LRGasto | 21 | 23 |
| dependencias implícitas de la agenda | 7 | 9 |

### La verificación

689 pruebas en los siete pasos, cero fallos, repetidas sobre copia en LF. **Doce mordidas, doce
cazadas**, incluidas las dos propias de esta tanda: que vuelva una de las cuatro inyecciones que
sobraron, y que el módulo arranque su propio temporizador.

En el navegador, con el hash de siempre (`-1771647424`, 47 globales, consola limpia) y las dos
pantallas compuestas con un `shell` espía:

- `agendaModule()` arma **11.613 caracteres** con sus cuatro pestañas —`agenda`, `chats`, `reglas`,
  `alta`— y el calendario. Las cuatro salen de `AGENDA_VISTAS`, así que eso prueba de paso que la
  constante movida llega y se usa.
- `gastoModule()` arma la barra de «Alertas de Gasto». Son solo 481 caracteres porque sin sesión
  `panelGasto` no tiene datos, que es justo lo que debe pasar.
- El `api` de `LRAgenda` expone las cinco piezas nuevas y el de `LRGasto` solo `gastoModule`:
  `wireGastoModule` **no** se exporta, porque nadie de fuera la llama.

### Una aserción que acusó a su propio comentario

La prueba «el módulo no arranca un temporizador propio» buscaba `window.setInterval` en el archivo
entero, y saltó. No había ningún temporizador: lo que encontró fue **la línea de la cabecera que
explica por qué no lo hay**.

Es el mismo error que el detector de mordidas de la tanda 48, en pequeño: una herramienta que no
distingue código de prosa acusa al comentario que documenta la regla. La aserción filtra ahora las
líneas de comentario antes de mirar.

## Tanda 50 — el generador de UTM, y la primera vez que viajan los estilos

La quinta pantalla, y la más barata de todas: **323 líneas de pantalla y 238 de estilos por dos
inyecciones**. También la primera que se lleva CSS, lo que abre una pregunta que las cuatro
anteriores no tuvieron que contestar.

### Por qué cuesta dos y no trece

`utmModule` declara **63 nombres dentro de sí misma** y usa **cuatro de fuera**: `shell` y `header`,
que llegan por `configurar()`, e `icons` y `escapeHtml`, que ya vivían en módulos.

No toca Supabase. No guarda nada. No lee `state`. Escribe su HTML, engancha sus propios eventos y
arma texto. Es, de las catorce pantallas, la única que se habría podido mover en la tanda 1.

Eso enseña algo sobre las otras doce: lo que encarecía cada extracción nunca fue el tamaño. Finanzas
eran 1.083 líneas y costó seis inyecciones; Pendientes son 988 y necesitó agrupar ocho variables en
dos objetos antes de poder tocarlas. Lo caro es **el estado compartido**, no el código.

### Dónde vive

Carpeta nueva: `src/modules/generador-utm/`, con `pantalla.js` y `utm.css`.

No se metió en `anuncios`, que era la carpeta más parecida de nombre: esa es la pantalla de Anuncios,
con su Supabase y su tabla de datos privados. El generador de UTM no guarda nada. Dos cosas que se
nombran parecido no son la misma cosa, y juntarlas obliga a quien copie una a llevarse la otra.

El nombre sigue el patrón del repositorio, que usa español descriptivo para lo que **hace** algo
—`analisis-palabras-clave`, `seguimiento-cotizaciones`, `alertas-gasto`, `control-roas`— y nombres
cortos para lo que **es** una entidad —`clientes`, `agenda`, `acceso`, `crm`—.

### Lo que esta tanda añade al método: el CSS también se copia

Hasta aquí «llevarse un módulo» quería decir llevarse un `.js`. Esta pantalla obliga a decir también
los estilos, y con ellos aparece un modo de fallo nuevo:

**Una pantalla sin su CSS no falla.** Pinta, arma las URL bien, no dice nada en consola. Se ve como
una lista de campos sueltos, sin la jerarquía de campaña / conjunto / anuncio — que es justo lo que
explica para qué sirve. Es el mismo silencio de los muñones, en otra capa.

Por eso la prueba de esta tanda no comprueba solo que el archivo exista, sino que el `<link>` esté en
el index y que **ninguna otra pantalla use una clase `.utm-`**.

Esa segunda mitad viene de una deuda real. `anuncios.css` **no** es solo de Anuncios: Clientes
reutiliza `.ads-filter` para su botón de sincronizar carpetas, y la cabecera de ese archivo tiene que
avisar de que el botón se queda sin estilo si el CSS no viaja. Nadie lo decidió: pasó, y se descubrió
mirando. Con `.utm-` hoy no pasa, y la prueba lo deja atado: si mañana alguien usa
`.utm-copy-btn` en otra pantalla, salta. La cabecera de `utm.css` dejaría de ser verdad, y quien se
llevara el generador a su empresa se llevaría estilos que otra pantalla necesita sin saberlo.

### Lo que se queda en el index, a propósito

| | por qué |
| --- | --- |
| la entrada del menú (`id: "utm"`) | es el catálogo de pestañas de la Suite; quien instale esto querrá su propio menú |
| `else if (state.active === "utm") utmModule()` | es el marco decidiendo qué pestaña se pinta |

La misma frontera que `signOutSuite` en la 48 y `ensureFinancialLoaded` en la 49: **la pantalla se va,
el marco se queda**. Y la prueba comprueba además que el módulo **no** empiece a leer `state.active`,
porque no se lo pasamos: si alguien lo mete, la pantalla revienta al abrirse.

### Un dato de producto que viaja dentro

La lista `MARCAS` trae «Royal Baby» y dos marcas de ejemplo, «Marca B» y «Marca C». Son de Lima
Retail, no del mecanismo, y se van con el módulo tal cual. Cambiarlas es decisión de producto; la
cabecera lo avisa para que quien copie esto sepa que tiene que tocarlas. Es la misma regla que dejó
quieta la identidad en la tanda 48: **mover la pantalla es estructura, cambiar los datos es
producto**, y mezclarlas deja las dos sin revisar.

### La cuenta

| | antes | después |
| --- | --- | --- |
| `index.html` | 23.122 líneas | 22.568 |
| `generador-utm/pantalla.js` | — | 377 |
| `generador-utm/utm.css` | — | 246 (24 reglas) |
| inyecciones | — | 2 |
| dependencias implícitas | — | 2 |

### La verificación

685 pruebas en los siete pasos, cero fallos, repetidas sobre copia en LF. **Once mordidas, once
cazadas**, incluidas las tres nuevas que solo esta tanda podía tener: que el index deje de cargar el
CSS, que el CSS pierda una regla de la jerarquía, y que otra pantalla empiece a usar sus clases.

En el navegador, además del hash de siempre (`-1771647424`, largo 1704) y de las globales —**47**, una
más: la nueva `LRUtm`—, se comprobó lo que node no puede ver:

- las **24 reglas llegan desde `utm.css`** y **cero** desde el index;
- `utmModule()` compone **23.566 caracteres** con los tres bloques (Meta, Google, TikTok), sus
  conjuntos, sus anuncios y sus botones de copiar;
- y, pintándolo de verdad fuera de la vista, **los estilos se aplican**: `.utm-campaign-block`
  resuelve su `2fr 1fr 2fr` a 455 / 227 / 455 px y `.utm-ad-row` sale en `flex`.

Esto último es lo que hay que medir en una tanda con CSS. «El archivo existe» no basta: lo que
importa es que la regla llegue al elemento.

### Dos cosas que se corrigieron sobre la marcha

**Escribí «33 reglas» en dos cabeceras y en la prueba.** Venía de contar líneas que mencionan
`.utm-` en vez de selectores: son **24**. La prueba llegó a exigir «al menos 30» y falló, que es
exactamente para lo que sirve. Se cambió por las seis clases que dibujan la jerarquía, por nombre:
una cuenta redonda se rompe sola en cuanto alguien añade una regla, y entonces se sube el número sin
mirar.

**La cabecera traía las dependencias comentadas con texto dentro del paréntesis** —`icons (6 veces:
la papelera de cada fila)`— y `tests/dependencias/cabeceras.cjs` leyó «la», «papelera», «de» como
nombres de dependencia. El formato que esa guarda entiende es `nombre (N veces)` y nada más; la
explicación va en una línea aparte.

## Tanda 49 — pérdidas y ganancias, y un motivo para no hacerlo que llevaba tres tandas caducado

La más grande de la campaña: **1.083 líneas y 35 piezas** de una vez, por **seis inyecciones**. Es
también la que más enseña, y no por el tamaño.

### El comentario que lo tenía parado

Tres archivos decían lo mismo, con estas palabras:

> `financialModel` lee `keywordsModel`, un `let` que el index reasigna en dos sitios. Si saliera, la
> copia se congelaría y el panel calcularía con la inversión de Google de antes.

Era **verdad cuando se escribió**, y es un motivo excelente: el fallo que describe no rompe nada, da
cifras viejas en silencio, que es lo peor que puede pasar en un estado de resultados.

Pero `keywordsModel` **ya no existe**. Un `grep` lo encuentra en tres comentarios y en ninguna línea
de código. Cuando el análisis de palabras clave se fue a su módulo, aquel `let` reasignable se
convirtió en `panelKeywords.model`: un `const` que se **muta**, que es justo la cura que este
proyecto lleva diez tandas aplicando. El obstáculo desapareció y nadie volvió a mirar.

Resultado: el bloque financiero se quedó en el `index.html` **tres tandas de más**, y la cabecera de
su propio módulo seguía explicando a quien la leyera por qué no se podía mover.

**La lección no es «revisa los comentarios».** Es que un motivo escrito para NO hacer algo envejece
peor que el código, porque nadie vuelve a comprobarlo: el código se ejecuta y falla, un «esto no se
puede» solo se lee y se obedece. Si en este repositorio lees que algo no se puede mover, búscalo
primero con `grep`. Puede que lleve tiempo pudiéndose.

Por eso la prueba de esta tanda no comprueba el movimiento sino **el arreglo del que depende**: que
`panelKeywords` siga siendo un `const` que nadie reasigna. Si alguien lo deshace, finanzas vuelve a
calcular con la inversión del mes pasado, y sigue sin fallar nada.

### 35 piezas y seis inyecciones

El bloque estaba casi cerrado sobre sí mismo: de las 35, **34 no las llamaba nadie de fuera**. La
única era `financialModule`, desde `render()`, más `loadPrivateFinancial`, que el index recupera
porque la llama desde dos sitios.

De ahí que 1.083 líneas costaran seis inyecciones —`state`, `shell`, `render`,
`normalizeXlsHeader`, `PRIVATE_DATA_TABLE` y `ensureFinancialLoaded`— y que además **se quitaran
dos**: `panelFinancial` y `financialIndicatorRows` ya no se inyectan, porque el archivo los trae.

`panelFinancial` es el caso bonito: 43 menciones y ninguna fuera del bloque. El objeto de estado que
la séptima agrupación creó para desbloquear esta salida se fue con lo que desbloqueó.

### Lo que no entró, y por qué

`ensureFinancialLoaded` se queda en el index: llama a `cargarUnaVez` y lee `cargaDiferida`, que son
del marco y los comparten diez módulos. Entra por `configurar()`, exactamente como `signOutSuite` en
la tanda 48.

### Dos cosas que el movimiento obligó a cambiar de sitio

**El `configurar()` del panel bajó al final del index.** Estaba junto a `compactMoney`, y su
comentario explicaba por qué: un `const` no se iza, así que la llamada tenía que ir después del
último `const` de la lista. Con las piezas nuevas ese razonamiento cambia de respuesta:
`PRIVATE_DATA_TABLE` y `ensureFinancialLoaded` se declaran **más abajo** que aquel sitio. Leerlos
desde allí habría dado «before initialization».

**Cuatro guardas tuvieron que aprender a mirar dos archivos**: `estado-financial.cjs` (que vigila
`panelFinancial`), `estado-quotes.cjs` (que protege el `const quotes` local de `financialPeriod`),
`codigo-muerto.mjs` y `hoja-pyg.mjs`. Las dos últimas leen ahora la carpeta entera y no un archivo,
para que la próxima pieza que se mueva dentro de ella no obligue a volver.

### Un cabo suelto que NO se tocó

`syncMetaAdsInvestment` (16 líneas) **no la llama nadie**, ni en el index ni en el módulo, y ya era
así antes de moverla. Se trajo tal cual en vez de borrarla: borrar código es una decisión aparte, y
mezclarla con una extracción deja las dos sin revisar. Queda anotada en la cabecera del módulo.

### La cuenta

| | antes | después |
| --- | --- | --- |
| `index.html` | 24.214 líneas | 23.123 |
| `financial-panel.js` | 606 líneas | 1.689 |
| inyecciones del módulo | 9 | 13 |
| nombres en su `api` | 18 | 51 |
| dependencias implícitas | 17 | 32 |

De las quince dependencias implícitas nuevas, las cuatro de `LRKeywordsPantalla` son las que más
dicen: el estado de resultados necesita la inversión de Google Ads y la lee del panel de palabras
clave. **Son dos módulos de negocio que se hablan**, no uno que usa una utilidad. Quien se lleve
Pérdidas y Ganancias a otra empresa se lleva eso con él.

### La verificación, y dos herramientas que fallaron hacia el verde

680 pruebas en los siete pasos, cero fallos, repetidas sobre copia en LF. **Nueve mordidas, nueve
cazadas.**

Pero el camino hasta ahí dejó dos avisos que valen más que el resultado:

**1. La guarda cazó un error real mío.** Puse `metaAdsPayload` y `commercialData` en el `api`, y son
`let` que el propio módulo reasigna: quien los importara se quedaría con la foto del valor de
arranque. Lo cantó `pendientes-modulos.cjs`, que existe exactamente para eso. Salieron del `api`:
nadie de fuera los necesitaba.

**2. El servidor local servía el `index.html` TRUNCADO.** 979.200 bytes de 1.002.118, sin avisar. Un
HTML cortado parte el `<script>` grande a media sentencia, el navegador no ejecuta nada y la página
se queda en «Cargando el proyecto…»: **parecía que la rama estaba rota**. Cinco `curl` seguidos lo
delataron —una de cada tres peticiones venía corta— y el arreglo es servir con `Content-Length` y
HTTP/1.1. El `ERR_CONNECTION_RESET` de las tandas 46 y 48 era esto mismo.

Lo que salvó el diagnóstico fue tener un **número de referencia**: el hash de la pantalla de login en
`main`. Cuando no coincide, algo pasa; cuando coincide, el HTML llegó entero. Sin esa referencia, lo
más fácil habría sido «arreglar» código que no estaba roto.

Con el servidor ya correcto: hash `-1771647424`, largo 1704, 46 globales, `LR_SUITE_STARTED` en true,
consola limpia. Y lo que de verdad importa: con un `shell` espía, `financialModule()` compone la
pantalla —«Estado de Pérdidas y Ganancias», su cabecera y el aviso de carga— y `financialPeriod()`,
con un modelo de mentira, devuelve la suma correcta del mes dejando fuera el que no reportó
cotizaciones. Que es la lógica que el comentario caducado declaraba intocable.

## Tanda 48 — la pantalla de acceso, y el módulo que ya tenía dentro lo que hacía falta

Tercera de las trece. Es la más barata de la campaña hasta ahora y conviene entender por qué, porque
la razón decide dónde va a parar cada una de las diez que faltan.

### La pantalla no entra en un «pantalla.js» nuevo

Las dos anteriores crearon o usaron un `pantalla.js` propio. Esta entra en el `sesion.js` que ya
existía, y no es desorden: **siete de los nombres que `accessModule` usa viven dentro de ese mismo
IIFE** — `panelSuite`, los dos roles, `suiteUserModuleIds`, `defaultSuiteUserOrder` y las dos
funciones de las casillas de módulos.

En un archivo aparte habría que inyectarle los siete. Y uno de ellos, `panelSuite`, es un objeto que
se **muta** desde los dos lados: inyectarlo funciona, pero suma una referencia más que mantener viva.
Compartir el IIFE sale gratis.

Por eso `tests/pantallas-en-modulos.cjs` lee **todos los .js de cada módulo** y no solo los que se
llaman `pantalla.js`. Esa decisión se tomó en la tanda 46 sin saber que haría falta aquí; ahora se
cobra sola. La regla verdadera no es «cada pantalla en su pantalla.js», es **cada pantalla en el
archivo donde ya están sus dependencias**.

### Lo que viajó con ella, y por qué eso abarata la tanda

Seis funciones más: `guardarPerfilSuite` y las cinco que escriben en `lr_suite_perfiles`
(`updateSuiteUserName`, `updateSuiteUserOrder`, `updateSuiteUserModules`, `createSuiteUser`,
`updateOwnSuitePassword`). **Ninguna la llamaba nadie más que esta pantalla.** Dejarlas en el index
habría costado seis inyecciones para nada, y ninguna de las seis tiene que ver con el marco: todas
hablan con Supabase, igual que medio módulo.

Más `MODULOS_DEL_ALTA`, la lista vacía con la que abre el formulario de alta. También era suya sola.

**370 líneas fuera del index por cuatro inyecciones.** La 47 pagó ocho por 266 líneas. La diferencia
entera está en esto: antes de mover una pantalla hay que mirar qué queda huérfano al sacarla, porque
las sobras viajan gratis y cada una que se queda es una inyección que se paga.

### signOutSuite es la excepción, y la cabecera decía lo contrario

Hasta hoy la cabecera de `sesion.js` decía que `signOutSuite` «se queda en el index a propósito:
echar a la persona de la aplicación entera es cosa del marco, no de un módulo». Seguía siendo cierto
a medias y por eso había que reescribirla, no borrarla: la función **sigue viviendo en el index** y
sigue siendo del marco. Lo que cambió es que ahora **entra por configurar()**, porque el botón
«Cerrar sesión» está en esta pantalla.

Es el criterio nuevo de la campaña, el que invirtió la 46: lo que está atado al marco no se queda
fuera del módulo, **recibe el marco**.

Hay una prueba que lo ata en los dos sentidos: `signOutSuite` tiene que seguir en el index y **no**
puede aparecer en el módulo. Quien lo «arregle» trayéndolo aquí deja al index limpiando con su copia
mientras el botón llama a la otra, y el cierre de sesión se queda a medias sin un solo error.

### Lo que esta tanda NO tocó, a propósito

Dentro de esta pantalla viven dos de los bloqueantes del informe de portabilidad: el patrón
`@limaretail\.com` de `SUITE_EMAIL_PATTERN` y la lista `SUITE_SUPERADMIN_KEYS`. Mover la pantalla es
estructura; cambiar quién puede entrar es producto. **Mezclarlos en un PR es la forma fácil de que
ninguno de los dos quede bien revisado**, así que se quedan como estaban.

Lo único que cambió para ellos es la geografía, y a mejor: el dominio de la casa pasó de cinco
apariciones en el index a cinco en el index y cuatro más dentro de `acceso/sesion.js`, que es donde
ya estaban las otras cinco. Cuando se arregle, hay un archivo menos que tocar.

### La cuenta

| | antes | después |
| --- | --- | --- |
| `index.html` | 24.585 líneas | 24.214 |
| `acceso/sesion.js` | 765 líneas | 1.150 |
| inyecciones del módulo | 13 | 17 |
| nombres en su `api` | 63 | 71 |
| dependencias implícitas | 5 | 6 |

La sexta dependencia implícita es `currentSuiteUserIsSuperadmin`, y `escapeHtml` pasó de cuatro usos
a veintiuno. Es lo que cuesta componer HTML dentro de un módulo, y es acoplamiento **invisible**: sin
`LRFormato` cargado, la pestaña revienta al abrirse y no antes.

### La verificación, y un susto que no era

675 pruebas en los siete pasos, cero fallos, repetidas sobre una copia en LF —476 archivos de texto
convertidos, 30 binarios copiados tal cual— porque el CI recibe LF aunque en disco sea CRLF.

Siete mordidas, siete cazadas. Pero la primera vuelta dio **«pasó sin castigo» siete veces**, y no
era verdad: el detector contaba líneas `not ok` del TAP en vez de mirar el código de salida. Una
herramienta de verificación que falla hacia el verde es peor que no tenerla, y esta falló así.

En el navegador, el hash de la pantalla de login salió **distinto** al de la base y con 45 globales en
vez de 46. No era el cambio: el servidor local cortó la conexión de
`src/modules/prospeccion/pantalla.js`, y **el blindaje del #188 lo cantó** en consola con el nombre
del archivo. Recargando, hash `-1771647424`, largo 1704 y 46 globales, idénticos a la base.

La comprobación que de verdad importa no es esa: es que `accessModule()` **compone su pantalla**. Con
un `shell` espía y una fila de mentira, compuso 8.101 caracteres con el nombre, el recuento de
módulos, «Cambiar contraseña» y «Cerrar sesión», sin error. Un muñón habría devuelto una pestaña en
blanco y ni un solo aviso.

## Tanda 47 — la pantalla de clientes, y lo que de verdad cuesta mover una

La 46 movió una pantalla que no necesitaba casi nada. Esta movió una normal, y por eso enseña el
precio real. Tres cosas que conviene saber antes de las once que quedan.

### 1. Una pantalla y la lógica que la repinta se mueven juntas

`guardarClientesArchivadas` llama a `clientesModule()` para repintar cuando cambia la lista. Separarlas
obligaba a cruzar referencias en los dos sentidos: el índice le pasaría al módulo una función que a su
vez necesita otra del módulo. Así que se fueron las tres juntas —la pantalla, `archivarMarcaDeCliente`
y `guardarClientesArchivadas`—, y el resultado es que **ninguna de las ocho inyecciones nuevas es
lógica de clientes**: `state`, `render`, `shell`, `salirSuave`, `wireAutomationModule`,
`ofrecerDeshacer`, `getSuiteAccessSession` y `PRIVATE_DATA_TABLE` son del marco o de otros módulos.

La regla que deja: **si una función del índice llama a la pantalla, va con ella.** Mover solo la
pantalla habría dado siete inyecciones, dos de ellas lógica de clientes, y un cruce circular.

### 2. Hay nombres que NO se pueden inyectar, y no es evidente

El hallazgo de esta tanda. `clienteIngresoSeleccionado` es un `let` del índice que **la pantalla
escribe** —al cerrar una ficha y al abrir otra—:

```js
clienteIngresoSeleccionado = '';                          // al cerrar
clienteIngresoSeleccionado = button.dataset.clientFicha;   // al abrir otra
```

Una variable primitiva que se escribe **no se puede recibir por `configurar()`**: llegaría una copia,
el módulo escribiría la suya y el índice se quedaría con la de antes. Sin un error, sin un aviso: la
ficha simplemente no cambiaría. Mientras vivió en el índice funcionaba solo porque un `let` de nivel
superior está en el ámbito global léxico que el IIFE del módulo alcanza —el camino más frágil que
tiene la casa—.

La salida no fue inyectarla: fue **mirar quién más la usaba**. Nadie. Al irse la pantalla, en el
índice quedó la declaración y ni un solo uso. Lo mismo con `syncClientesCarpetas`. Así que las dos se
fueron al módulo y dejaron de ser cables.

> Cuando una pantalla se va, mirar qué quedó huérfano en el índice. Esas sobras no son restos: son
> las piezas que ya solo tienen un dueño, y moverlas es gratis.

### 3. El precio que no se ve: los vecinos

La cabecera de dependencias implícitas de `clientes/pantalla.js` pasó de **2 módulos a 6**, y de 7
nombres a 13. La pantalla trajo consigo `ensureSharedPendingClient`, `automationToolbar`,
`automationSectionHtml`, `agentePeticion`, `adsSyncErrorMessage` y `panelAgentes`.

Ese es el coste real de mover una pantalla y **no se ve al hacerlo**: lo cantó
`tests/dependencias/cabeceras.cjs`, que compara lo que el archivo usa con lo que su cabecera declara,
y además comprueba que la cifra del encabezado cuadre. Dijo, literalmente, «dice 7 y son 14».

El más incómodo es `panelAgentes`, que no es una función sino el **estado de otro módulo**: la
pantalla de clientes pinta cuántos agentes tiene cada marca leyéndolo. Quien copie el archivo sin
`lista-pendientes/agentes-pantalla.js` no verá un error, verá esa columna vacía — peor, porque parece
un dato y es un hueco.

### Lo que se ató, y una prueba que sirve para toda la campaña

`state` se inyecta **por referencia**, que es como ya lo reciben los demás módulos. Eso solo es
seguro mientras nadie lo reasigne: la referencia guardada en `configurar()` apuntaría al objeto
viejo, los módulos leerían un `state` congelado y sus pantallas dejarían de repintarse, sin un error
en consola, porque leer de un objeto obsoleto no falla — devuelve el valor de antes.

Hoy es `const` y nadie lo toca. La prueba nueva de `tests/pantallas-en-modulos.cjs` lo ata, y vale
para las once tandas que quedan: cada una suma un módulo que depende de esto.

Y en `tests/estado-clientes.cjs`, lo que se movió se cuenta ahora **en los dos archivos** —el criterio
que esa misma prueba ya usaba para el Set de `clientesAbiertas`—, porque contar solo en el índice la
rompería en cada tanda sin que nadie tocase un nombre. También cambió el umbral de sangría del
tapado de `panelClientes`: en el índice un local va a ocho espacios, en el módulo a cuatro, así que
con el umbral viejo un `const panelClientes` dentro de `clientesModule` pasaría desapercibido justo
en el archivo al que acaba de mudarse.

### Cuentas

| | |
|---|---|
| líneas que salieron del índice | 266 (pantalla 192, archivado 42, huérfanas 25, comentarios) |
| el índice | 24.852 → 24.586 |
| inyecciones del módulo | 8 → 16 |
| su cabecera de implícitas | 2 módulos / 7 nombres → 6 módulos / 13 |
| pruebas | 671 en los siete pasos, también en LF |
| mordidas | 6 de 6 |

---
## Tanda 46 — la pantalla de palabras clave, y el criterio que cambió

Esta tanda mueve 61 líneas, y aun así es la más importante de las cuarenta y seis, porque cambia la
regla que gobierna a las doce que vienen.

### Por qué cambia

Hasta aquí el criterio de la casa era: **«lo que está atado al marco se queda»**. Una pantalla que
compone con `header()` y pinta con `shell()` —las dos del `index.html`— se quedaba dentro del índice,
y el índice le inyectaba al módulo la pantalla ya hecha. Era el criterio correcto mientras el
objetivo fuese **ordenar el índice**: mover una pantalla que depende del marco solo cambia el
problema de sitio.

El objetivo dejó de ser ese. LR Suite se va a instalar en la empresa de clientes, y allí el
`index.html` **es suyo**: lleva su CSP con la URL de su Supabase, su `lr-suite-config.js`, su marca.
Por eso no se actualiza nunca. Y de ahí se sigue una consecuencia que no es de orden sino de
producto:

> Una pantalla que vive en el `index.html` es una pantalla que el cliente no puede recibir arreglada.

Para actualizarla habría que fusionar en su instalación el archivo que él modificó, 25.000 líneas,
en cada versión. Con un cliente eso se lleva a mano. Con veinte no se lleva.

Así que el criterio se invierte, y no se relaja: **lo que está atado al marco ya no se queda dentro;
recibe el marco por `configurar()`.** La dirección cambia, no de quién son las piezas. `shell` y
`header` siguen siendo del índice; lo que ya no pasa es que el índice componga la pantalla y se la
inyecte al módulo. Ahora el módulo la compone y pide las dos piezas que necesita.

| | antes | después |
|---|---|---|
| define `keywordsModule` | el índice | el módulo |
| el índice le pasa | `keywordsModule` | `shell`, `header` |
| el índice la obtiene | la tenía | la desestructura de `LRKeywordsPantalla` |
| inyecciones del módulo | 4 | 5 |

El número de inyecciones sube, y aun así es mejor: `shell` y `header` son el cascarón que cualquier
pantalla necesita, no lógica de palabras clave. Lo que baja es lo que de verdad importa, que es
cuánto del producto vive en el archivo que no se puede actualizar.

### Lo que mide el alcance que queda

Medido sobre `b7b7fb6`, para que las tandas siguientes no tengan que volver a contarlo:

| | cuánto |
|---|---|
| pantallas `*Module()` en el índice | 13 de 14 (solo `adsModule` estaba fuera) |
| lo que suman esas pantallas | 1.931 líneas |
| funciones de primer nivel en el `<script>` | 288, 11.275 líneas |
| de ellas, atribuibles a un módulo | unas 5.400 (agentes 1.548, task 988, acrmLeads 808, …) |
| compartido de verdad (`shell`, `render`, estado) | unas 5.871 |

El dato que corrige la intuición: **las pantallas son lo pequeño.** Mover las 13 son 1.931 líneas; el
trabajo está en las funciones que cada pantalla usa. Por eso el orden que sigue es por módulo entero
—su pantalla y sus funciones—, y no «las 13 pantallas primero».

### Qué fija esto, y por qué sin lista a mano

`tests/pantallas-en-modulos.cjs`, cinco pruebas. Las tres primeras **no nombran ningún módulo**: leen
de `src/modules/` las pantallas que ya viven en un módulo y comprueban, para cada una, que no está
también en el índice, que su `api` la exporta y que el índice la desestructura. Las doce tandas que
vienen las heredan sin tocar el archivo, y una pantalla que vuelva al índice las rompe aunque nadie
se acuerde de esta página.

Es el mismo patrón que la tanda 44: **fijar la lista, no el caso**. Allí nació porque la tanda 42
había listado las funciones a mano y se le escapó `lr_suite_agenda_borrar_masivo`.

Las dos últimas sí son de palabras clave: que la pantalla está en el módulo y no en el índice, y que
el índice le pasa `shell` y `header` y **ya no le inyecta la pantalla**. Esa última importa más de lo
que parece: si el índice siguiera inyectándola, la inyectada taparía a la del módulo y ganaría la
vieja, en silencio.

### La mordida que enseñó algo

Las cinco mordidas se cazaron. Una merece quedar escrita: **los muñones son silenciosos**. Quitarle
`shell` al módulo no revienta, porque el muñón es `let shell = () => {}` y devuelve `undefined` sin
quejarse. En el navegador se vio la diferencia: con la inyección puesta, llamar a la pantalla cambia
el DOM —pinta el cascarón de la Suite—; con el muñón no habría cambiado nada y la pestaña se habría
quedado en blanco sin un solo error en consola. Por eso la comprobación del navegador no fue «no
revienta» sino «el DOM cambió».

Y una consecuencia de esta tanda en `tests/estado-keywords.cjs`: su comentario explicaba el recorte
del andamiaje con el ejemplo de `let keywordsModule = () => {}`. Ese muñón ya no existe, y los que
ahora hay —`let shell`, `let header`— hacen el riesgo **mayor**, porque `shell` y `header` sí son
funciones de nivel superior del índice: sin el recorte, el choque dejaría de ser hipotético.

### El orden de las doce que quedan

Por módulo entero, de menor a mayor enredo, no de menor a mayor tamaño:

1. `clientes` (192 líneas, 1 función) y `access` (219, 1) — pantallas grandes pero solas.
2. `financial` (407, 8) — tiene ya `wireFinancialModule` fuera, igual que tenía keywords.
3. `utm` (323, 1) — sin carpeta propia en `src/modules`: hay que decidir dónde vive.
4. `agenda` (68, 3) y `gasto` (40, 1) — pequeñas; `gasto` es el borde de la pantalla, ya anotado.
5. ~~`acrmLeads` y `acrm` — el CRM~~ · **hecha en la tanda 52**: 1.006 líneas en 11 piezas, la
   única cifra de esta lista que resultó estar bien. Es la que encontró el fallo del segundo
   `configurar`, y de ahí sale la guarda que ahora cubre a las dos siguientes.
6. `task` y `pending` — la lista de pendientes, la más entretejida. **No son 1.443 líneas en 14
   piezas: son unas 2.800 en 51**, y van en tres tandas, no en una:
   - ~~el orden manual y la ruta crítica~~ · **hecha en la tanda 53**: 413 líneas en 19 piezas.
   - **agrupar el estado**: `lastTasksRenderSignature` y `tasksRerenderPending` en un objeto que se
     mute, como las diez agrupaciones anteriores. Sin esto la pantalla no se puede mover.
   - **la pantalla** (1.392 líneas), y detrás las subtareas (745) y el dock del agente (291).
7. `agentes` (1.548, 14) — la mayor, y la última a propósito.

**Las cifras de 6 y 7 vienen de la misma medición que dijo «financial 407» (eran 1.083) y
«agenda + gasto 108» (eran 255).** Acertó con el CRM, así que no es que mida siempre de menos: es que
no se puede anunciar un tamaño sin remedirlo. Y desde la tanda 52, remedir incluye mirar en qué
`configurar()` del índice aparece cada nombre, no solo quién lo llama.

Antes de la primera conviene decidir lo que esta tanda no decide: **si cada cliente lleva su propia
instalación o si se va a multiempresa**. La segunda no es una fase más de esto; son `tenant_id` en 92
migraciones y 45 SQL de módulo, y el Agente Lima Retail ya lo resolvió una vez.

---
## Tanda 45 · Dos pruebas que caducaron solas

`tests/acrm/cotizaciones.mjs` y `cotizacion-proximo.mjs` llevaban en rojo desde el **27/12/2026** sin
que nadie tocara nada. Sembraban una cotización con `fechaEnvio: 2026-11-01` escrita a mano y
esperaban que tuviera cola de seguimiento, pero la ventana dura 56 días —`lr_acrm_cadencia()` da
`[1,3,5,12,19,26,41,56]` y la consulta exige `enviada + 56 días >= hoy`—, así que ese día la
cotización se salió de su propia ventana y la prueba empezó a pedir algo que la base ya no hacía.

Lo irónico: es el mismo caso que `cotizaciones.mjs` comprueba **a propósito** con `cot-99` («una
cotización de febrero ya agotó su ventana»). Le pasó sin querer a la que sí debía tener cola.

### Ya había avisado una vez

En el mismo archivo hay un comentario de un arreglo anterior:

> «Pedir las dos cosas al marcador de noviembre hacía que esta prueba solo pasara durante noviembre
> de 2026; desde el 1 de diciembre lleva roja por esto.»

Es decir: **el archivo ya había caducado antes por lo mismo**, y entonces se arregló solo aquella
consulta —se calculó el mes de hoy— sin tocar la siembra. Por eso volvió a pasar siete semanas
después. Arreglar el síntoma en el sitio donde escuece deja la causa intacta.

### El arreglo: desfases, no fechas

Todas las fechas cuelgan ahora de un `dia(n)` contado desde hoy en hora de Lima, con los desfases
elegidos para que cada caso siga siendo el que la prueba quiere comprobar:

| | | por qué |
|---|---|---|
| `ENVIADA` | hoy − 35 | sus toques de los días 1 y 3 ya vencieron y quedan 21 de ventana |
| `OTRO_MES` | hoy − 75 | cae seguro en otro mes que ENVIADA, que es lo único que de ella se pide |
| `VIEJA` | hoy − 200 | pasó de largo los 56 días: es el caso de «ya agotó su ventana» |

**Los 35 no son un redondeo, y me costó un intento entenderlo.** Con hoy − 10 la prueba seguía
fallando, pero por otra cosa: el marcador cuenta las cotizaciones **sin** fecha de envío —`cot-03`—
en el mes corriente, así que al caer `ENVIADA` en el mes de hoy, `cot-03` se colaba y `cotizados`
daba 3 en vez de 2. El desfase tiene que pasar de 31 para que `ENVIADA` caiga siempre en un mes
anterior.

Comprobado que el diseño no vuelve a caducar: los cinco supuestos (ventana viva, toques vencidos,
`ENVIADA` en otro mes que hoy, `OTRO_MES` en otro mes que `ENVIADA`, `VIEJA` agotada) se cumplen en
los 800 días siguientes al arreglo.

### Tres patrones para el mismo problema, y cuál toca

Al barrer el resto de pruebas apareció que `cotizacion-perdida.mjs` **ya** estaba resuelto, y de otra
manera: siembra `fechaEnvio: "2999-01-01"`, una ventana que no se agota nunca. No es peor; es para
otra cosa:

- **Año 2999** cuando la prueba solo necesita que la fecha sea *válida y viva*. Es lo más simple.
- **Desfases desde hoy** cuando necesita además que sea *reciente*: toques ya vencidos, agrupación
  por mes, cualquier cosa que se compare con `now()` en los dos sentidos.
- **Fecha fija** solo cuando nada la compara con hoy, que es el caso de la mayoría de las pruebas del
  repo —y por eso tener fechas de 2026 escritas a mano no es, por sí mismo, una bomba—.
## Tanda 44 · El borrado de la bandeja se quedó sin su módulo

La cuadragésima segunda tanda sacó el Agente WhatsApp del CRM a su propio módulo y recorrió, para
darle la llave, las tres tablas y las dos funciones de asignar. Se dejó `lr_suite_agenda_borrar_masivo`,
que siguió pidiendo `prospeccion` mientras la bandeja que ofrece el botón pasaba a vivir en
`whatsapp`. A quien tenga solo el módulo nuevo, la bandeja le pinta el botón, le pide confirmación y
la base le contesta «Cuenta no autorizada». No pierde nada —falla del lado seguro—, pero se le ofrece
algo que no puede hacer.

### Se escapó por dos motivos, y el segundo es el que vuelve

1. La lista de nombres de aquella migración no la incluía.
2. Su `replace` buscaba `'{agenda,prospeccion}'`, y esta función no usa la forma de lista: dice
   `lr_suite_tiene_modulo('prospeccion')`, en singular. **Aunque hubiera estado en la lista, el
   replace no habría encontrado nada y habría seguido adelante sin decirlo.**

El segundo es el peligroso, porque no deja rastro. Por eso la migración de esta tanda comprueba que
encontró lo que buscaba y revienta si no:

> Una migración que no hace nada y acaba en verde es peor que una que falla: deja el permiso como
> estaba y, encima, la sensación de que ya está arreglado.

### Lo que NO se cambió

Borrar sigue fuera del alcance de `agenda`. El archivo que creó estas funciones lo dice expreso
—«asignar lo hace quien tenga Agenda o Prospección; borrar, solo Prospección»— y ampliarlo sería dar
un permiso nuevo a quien hoy no lo tiene. Eso es otra decisión, y no la que este arreglo viene a
tomar. Lo único que entra es el módulo donde la bandeja vive ahora.

### La prueba fija la lista, no el caso

Arreglar solo esta función habría dejado el mismo agujero para la siguiente. La prueba nueva saca del
módulo **todas** las RPC que la bandeja llama —las de `.rpc("…")` y las que se pasan por nombre a
`acrmWaMasiva`— y exige que cada una tenga en el repo una migración que la haga nombrar el módulo.
Quien añada mañana una llamada nueva se encuentra la prueba en rojo y tiene que pensar en el permiso,
que es exactamente lo que no pasó en la tanda 42. Comprobado con dos mordidas: quitar la migración
nombra a `borrar_masivo`, y renombrar la RPC a una inventada nombra a la inventada.

### Un hallazgo ajeno, encontrado al correr las pruebas

`tests/acrm/cotizaciones.mjs` y `cotizacion-proximo.mjs` fallan en `main` limpio, sin ningún cambio.
No es una regresión: es un **test que caduca con el calendario**. Siembra una cotización con
`fechaEnvio: 2026-11-01` fija y espera que genere un toque pendiente, pero la cadencia
(`lr_acrm_cadencia()` = `[1,3,5,12,19,26,41,56]` días) se agota el día 56, que para esa fecha cayó
el **27/12/2026**. Desde ese día el test pide algo que la base ya no hace, y seguirá pidiéndolo.

Es el mismo caso que el propio archivo comprueba a propósito con `cot-99` («una cotización de febrero
ya agotó su ventana»), solo que ahora le pasa sin querer a la que sí debía tener cola. Queda sin
arreglar aquí a propósito: tiene decisión de diseño detrás —congelar el reloj de la prueba o sembrar
las fechas relativas a hoy— y no es lo que esta tanda venía a hacer.

## Tanda 43: el semáforo, o lo que cuesta traer una funcionalidad de otro proyecto

La primera tanda que trae algo DE otro producto en vez de mover algo dentro de este. El encargo lo
pedía así —«actualiza el Agente WhatsApp con todas las funcionalidades del Agente Lima Retail»— y lo
primero que hizo falta fue medir las dos bandejas, porque la frase da por hecha una dirección que
resultó ser la contraria: **la bandeja de la Suite es bastante más completa**. Envío, plantillas,
adjuntos, nota de voz, ventana de 24 horas, ficha del lead, asignación al equipo, acciones masivas y
búsqueda; nada de eso existe en el producto, cuya bandeja **solo lee**.

Del producto faltaban tres cosas, y se eligió la más cara de las tres.

### Lo primero que se aprendió: no comparten base

Las dos apuntan a proyectos de Supabase distintos. Las tablas `lr_suite_agenda_*` existen en las
dos, pero son copias del mismo ESQUEMA con filas distintas, y ya habían divergido: el producto lee
una columna `semaforo` que en la Suite no estaba declarada en ningún SQL.

Eso cambia lo que significa «traer una funcionalidad». No era cablear una vista a otros datos: era
portar una cadena entera, columna incluida.

### Cinco piezas, y solo sirve entera

1. **La columna**, con su check de tres valores y un `semaforo_at` para saber si un verde ya está
   rancio. En `agenda.sql` y en una migración, que es lo que mandó el precedente de la tanda 42.
2. **El prompt**, que pasa de PROHIBIR banderas a pedir exactamente una. La prohibición del resto
   sigue viva en la frase «es la única bandera que escribes».
3. **`sinBanderas()`**, que la lee y LA QUITA del texto antes de enviarlo.
4. **El webhook**, que guarda el color cuando el modelo lo dijo en ese turno.
5. **La bandeja**, que lo dibuja: un punto antes del nombre y dos filtros.

Romper cualquiera de las cinco no da un error. Da un semáforo que no se mueve —y nadie sabe por
qué— o, en el caso feo, **una marca interna que llega a un cliente por WhatsApp**.

### Lo que no se calcula en la base, y por qué

No hay ningún trigger que deduzca el color. No se puede: depende de lo que la persona DIJO, no de
cuántos mensajes lleva ni de en qué etapa está. Por eso lo pone el modelo, que es el único que ha
leído la conversación, y cuesta unos pocos tokens de salida y ninguna llamada más.

Dos decisiones que parecen detalles y no lo son:

- **Gris no pinta punto.** «Todavía no se sabe» no es una etiqueta que haya que leer en cada fila, y
  si se pintaran todas el color dejaría de saltar a la vista, que es para lo único que sirve.
- **Callar no es decir gris.** Si el modelo no pone marca, se devuelve `null` y la conversación
  conserva el color que tenía. Un turno de «¿me repites la dirección?» no debería borrar el verde
  que se ganó el anterior.

### Dos cosas que salieron al verificar, no al escribir

**El campo obligatorio habría roto el despliegue.** `agenda-seguimiento` construye un
`Conversacion` literal, sin color, así que con `semaforo: Semaforo` ese archivo no compila. Y hay
una razón mejor para que sea opcional: `abrirConversacion()` hace un `select` de todo y castea lo
que venga, de modo que contra una base sin la migración el campo llega sin definir. Prometer en el
tipo que siempre hay color era mentir, y la mentira la pagaría quien lo leyera sin comprobar.

**El seguimiento no escribe el color, a propósito.** Añadirlo ahí «por coherencia» con el webhook
era lo natural, y habría estado mal: en un seguimiento la persona no ha dicho nada —lleva horas
callada, que es el motivo del mensaje—, así que un silencio habría degradado a gris el verde de la
última conversación de verdad. Los dos casos se parecen y no son el mismo. Queda escrito en el
archivo y con una guarda, porque el próximo que lo vea pensará lo mismo que yo.

### La prueba que ya existía hizo su trabajo

`tests/acrm/bot-formato.mjs` comparaba el objeto entero de `sinBanderas()` y **falló sola** al
aparecer el campo nuevo. Era exactamente su trabajo, y además señaló el mejor sitio para probar
esto: ese archivo empaqueta `asistente.ts` con esbuild y llama al código real, así que ahí fueron
las comprobaciones de verdad —las tres marcas, las mal escritas, el corchete del texto de un cliente
que no se debe tocar, pausa y color a la vez—.

Las del primer paso del CI se quedaron como segunda red. No es duplicar por duplicar: lo que las dos
vigilan —que una marca interna no llegue a un cliente— no conviene que cuelgue de un `npm ci`.

Once pruebas nuevas en `tests/bandeja-semaforo.cjs`, más las del asistente real. **Quince mordidas,
quince cazadas**, entre ellas la que hace que la marca viaje dentro del mensaje y la que pinta el
verde con `--green`, que en esta paleta es el azul de la marca.

### Y una tercera, que encontró el revisor automático

El color se leía DESPUÉS de la salida por transferencia. Cuando el modelo llama a
`transferir_a_humano`, `responder()` devuelve la frase fija y se sale; mi extracción estaba dos
líneas más abajo, así que la marca no se leía nunca.

Es el peor caso posible y no uno cualquiera: **quien pide hablar con una persona para cerrar es el
verde por excelencia**. Y como una conversación en «humano» ya no vuelve a pasar por el asistente,
ese color no se corregía nunca — el lead más caliente de la bandeja se quedaba gris para siempre.

El arreglo es mover dos líneas, y leerlo antes no cambia lo que se envía: con transferencia sigue
saliendo la frase fija y el texto redactado se tira igual. Lo único que se aprovecha es la marca que
venía pegada a él.

Lo que esto enseña no es «cuidado con los retornos tempranos». Es que **añadir una línea al final de
una función es un sitio distinto según por cuántas puertas se salga antes**, y esta tenía tres. Las
pruebas que escribí no lo vieron porque probaban `sinBanderas()` —que funcionaba— y no el camino
completo desde `responder()`. La prueba nueva sí va por ahí, y la mordida lo confirma.

### El orden del despliegue es parte del diseño

La columna y la bandeja pueden ir primero: sin el webhook nuevo todo se queda en gris, que es lo que
la bandeja ya dibuja hoy. El color empieza a moverse cuando se despliegue **a mano** la función
`whatsapp`, y eso no es un paso olvidado: `desplegar-funciones.yml` lo explica desde antes de esta
tanda —es el webhook que contesta a clientes reales y no debe reiniciarse porque alguien tocó una
utilidad compartida—. Tocar `_shared` sí despliega otras cuatro funciones, y para ellas el cambio es
aditivo: `sinBanderas()` devuelve un campo más y nadie más lo lee.

## Tanda 76 - Las cinco que se habian quedado de Agentes IA, y dos botones que se encendian en azul

La tanda 75 dejo cinco reglas de Agentes IA arriba, en el `<style>`, porque pesaban lo mismo que una
clase compartida que el elemento tambien lleva y ganaban solo por ir escritas despues. Desde una hoja,
que se carga antes, habrian perdido. Esta tanda las baja poniendo en el selector la otra clase:

| Antes | Ahora | Contra quien peleaba |
| --- | --- | --- |
| `.agentes-borrar` | `.agentes-borrar.btn` | `.btn` { color } |
| `.agentes-borrar:hover` | `.agentes-borrar.btn:hover` | `.btn:hover` |
| `.agentes-borrar-si` | `.agentes-borrar-si.btn` | `.btn` { background, color } |
| `.agentes-area-larga` | `.agentes-area-larga.agenda-area` | `.agenda-area` { min-height } |

Antes de tocar nada se midio, regla por regla y propiedad por propiedad, quien gana hoy y quien
ganaria despues. El rival que habia que vigilar no era `.btn` sino **`.btn.compacto`**: el boton se
escribe `class="btn compacto agentes-borrar"`, y `.btn.compacto` pesa lo mismo que el selector nuevo.
No declara ninguna de las propiedades en juego, asi que el empate no decide nada. Es la leccion de la
tanda 72 aplicada antes y no despues: subirle el peso a un selector para ganar una pelea puede meterlo
en otra.

### La quinta no bajo: no existia

`.agentes-cola-rotulo` pedia `margin: 0` sobre un parrafo que era `class="small muted
agentes-cola-rotulo"`. `.small` ya pone ese mismo `margin: 0` y `.muted` no toca el margen: la regla
no hacia nada desde que se escribio. Se borro, y con ella la clase del `class=` en
`agentes-pantalla.js`, que tampoco era gancho de JavaScript.

Lo destapo una mordida que no saltaba. Las otras cuatro, al quitarles la segunda clase, ponian en rojo
la guarda de colisiones; esta no. No era un hueco de la guarda -no hay conflicto que cazar cuando los
dos valores coinciden-: era la regla la que sobraba. Una mordida que no salta merece mirarse antes de
darla por un fallo de la prueba.

### Dos botones de borrar que se encendian en azul

Midiendo el `:hover` en el navegador, main y la rama daban lo mismo y las dos daban mal:

| Boton | Al pasar el raton, antes | Ahora |
| --- | --- | --- |
| Borrar un agente | texto en azul de marca sobre fondo rojo claro | rojo sobre rojo claro |
| Si, borrar (confirmar) | azul entero: fondo, borde y texto | no cambia nada |

`.btn:hover` pone `color`, `background` y `border-color`, y pesa (0,2,0). `.agentes-borrar` a secas
pesaba (0,1,0), asi que el rojo del reposo se perdia en cuanto el raton llegaba; y el boton de
confirmar no tenia `:hover` propio, asi que `.btn:hover` se lo quedaba entero. Es el mismo defecto que
la tanda 74 arreglo en el ACRM (`.acrm-msg-borrar`), y se arregla igual: con las dos clases y el
`color` declarado. Son defectos viejos, no del movimiento: se midieron en main antes de tocar nada.

Ninguna guarda los vio, y no por descuido: `clasesQueExige` devuelve `null` en cuanto ve dos puntos
que no sean `:not(`, asi que **ninguna regla con pseudo-estado pasa por ninguna comprobacion**. El
hueco sigue abierto y es el candidato natural a la siguiente tanda: los dos ultimos defectos de color
que han aparecido en esta campana estaban los dos en un `:hover`.

### De paso

Un `@media (max-width: 1100px)` que solo contenia un comentario -sus reglas se habian ido en alguna
tanda anterior, ya estaba asi en `df445da`- salio del `<style>`. Un `@media` vacio no lo ve ninguna
prueba.

### Lo que queda arriba

`.agentes-nota`, y no por peso: la usa tambien el modulo de agenda, asi que es de los dos y su sitio
es el CSS compartido. Con eso, Agentes IA esta entero en su hoja.

### Comprobado

Huella del navegador en reposo **identica** a main, sobre el DOM que escribe `agentes-pantalla.js`.
Los `:hover`, que la huella de reposo no mira, se midieron uno a uno en las dos copias. Las reglas
pasan de 2662 a 2661: dos menos por la regla muerta y el `@media` vacio, una mas por el `:hover` nuevo
del boton de confirmar.

## Tanda 77 - Los dos puntos pesan, y durante toda la campana no pesaron

Las tandas 74 y 76 arreglaron tres botones de borrar que se encendian en el azul de marca al pasar
el raton. Los tres se encontraron a mano, leyendo la regla de al lado, y las quince guardas de
`tests/css-en-modulos.cjs` los dieron por buenos. Esta tanda no mueve CSS: arregla por que no los
vieron.

### El fallo de fondo estaba en `especificidad`

La funcion empezaba borrando los dos puntos y su nombre antes de contar nada:

```js
const limpio = sel.replace(/::?[a-z-]+(\([^)]*\))?/g, " ");
```

Asi `.btn:hover` pesaba **100**, lo mismo que `.btn`. CSS dice otra cosa: una pseudo-clase (`:hover`,
`:focus`, `:disabled`) pesa como una clase, y un pseudo-elemento (`::before`, `::after`) como un
elemento. Con el peso mal, `.btn:hover` salia a 100 y `.agentes-borrar.btn` a 200, y **ninguna
comparacion los emparejaba nunca**: las guardas solo miran reglas del mismo peso. En el navegador
los dos pesan 200, empatan, y gana el `<style>` por ir escrito despues. Ese empate invisible es el
que dejo pasar los tres defectos.

Arreglado, a 357 selectores de los 2556 les cambia el peso, todos hacia lo que dice CSS.

### El segundo fallo: `clasesQueExige` se rendia al ver dos puntos

Devolvia `null` en cuanto veia un `:` que no fuera `:not(`, asi que **ninguna regla con estado pasaba
por ninguna comprobacion**: 233 de las 2927 reglas, mas 131 que ademas son descendientes. Se le
anade al lado `clasesQueExigeAunEnUnEstado`, que no se rinde ante una pseudo-clase pero si ante un
pseudo-elemento -`::before` no viste al elemento, viste a una caja que el elemento genera, asi que
no le disputa ninguna propiedad-.

### El tercero, de paso: `:not(` contaba al reves

En `.keywords-sync-status:not(.error)`, `clasesQueExige` devolvia `["keywords-sync-status", "error"]`
-o sea, exigia la clase que el selector precisamente niega-. Como las dos no conviven nunca en un
`class=` real, la regla se saltaba todas sus comparaciones. La guarda se relajaba sola, en verde.

### La prueba nueva

**"ninguna regla de una hoja la pierde cuando el elemento entra en un estado"**. Avisa cuando una
regla del `<style>` con estado le quita una propiedad a una de hoja. Es estrecha a proposito:

- Solo si la que gana **no** es una version mas especifica de la de la hoja. Que `.x.is-synced` pise
  a `.x` es el patron normal; lo que no lo es, es que `.btn:hover` -otra clase, la compartida- le
  quite el color a `.agentes-borrar`.
- No avisa si el modulo ya se ha ocupado del estado, con una regla suya en ese mismo estado que
  declare la propiedad y pese mas. Es justo el arreglo que se pide, y es como quedaron los tres
  botones.
- **`:disabled` no cuenta.** Un boton apagado tiene que verse apagado: que `.btn:disabled` se imponga
  es lo que se quiere, siempre. Declararlo caso por caso llenaria la lista de entradas que nadie va
  a querer tocar.

Con el CSS de hoy sale en verde y su lista de excepciones esta **vacia**: los tres defectos ya
estaban arreglados. No hereda deuda.

### Comprobado

Ocho mordidas, y la quinta es la que importa:

| Mordida | Salta |
| --- | --- |
| Deshacer la doble clase del borrar (76) | la guarda vieja, `vs .btn { color }` |
| Quitarle el color al `:hover` del borrar (76) | **la prueba nueva** |
| Deshacer la doble clase del ACRM (74) | la guarda vieja |
| Quitarle el color al `:hover` del ACRM (74) | **la prueba nueva** |
| Lo mismo, pero con el peso viejo | **nada: 17/17 en verde** |
| Dejar una entrada pasada en la lista nueva | su gemela |
| Devolver `especificidad` a como estaba | el contrato |
| Devolver el bug del `:not(` | el contrato |

La quinta es la demostracion: con el peso mal, el defecto del hover pasa sin que nadie diga nada.

Las dos funciones arregladas no las ejercita hoy ningun CSS en los casos que fallaban -el unico
selector con `:not(` de una hoja no tiene rival a su peso-, asi que su contrato se fija con dos
pruebas directas. Si alguien las vuelve a dejar como estaban, saltan aunque el CSS no cambie.

**Esta tanda no toca el CSS servido**: el unico archivo que cambia es `tests/css-en-modulos.cjs`. No
hay nada que mirar en el navegador.

### Lo que sigue fuera

Los **selectores descendientes**: 1168 reglas, el grueso de lo que las guardas no miran. `.a .b`
obliga a saber quien cuelga de quien, y eso no se saca del `class=` como se saca la co-ocurrencia.
Es una tanda entera, y mas dificil que esta.

## Tanda 78 - El primer modulo que se lleva su CSS entero

Acceso -quien entra en la Suite y que modulos ve cada uno- baja completo a
`src/modules/acceso/acceso.css`: 57 reglas, 388 lineas. Es la primera vez en toda la campana que un
bloque se va sin dejarse nada arriba, y el motivo es el que mas ha pesado desde el principio: **dueno
unico**. Las 23 clases propias del modulo se midieron contra todo `src/` y ninguna la escribe otro
sitio; `sesion.js` es el unico que las pinta. Todos los lios de esta campana vinieron de vocabulario
compartido, asi que cuando no lo hay el movimiento es mecanico.

Lo que SI se queda en el `<style>` es lo que escribe el propio indice: `suite-gate-*` -la puerta de
entrada es HTML del index, no del modulo- y las clases prestadas (`btn`, `panel`, `panel-head`,
`module`, `small`, `primary`).

### Las tres cosas que habia que medir

**Seis reglas redefinen una clase compartida dentro de un contenedor propio** -`.access-recovery .btn`,
`.access-new-user p.small` y cuatro mas-. Eso es el patron normal, no el defecto: tienen ancla propia,
asi que no alcanzan a nada ajeno. Se midio ademas que ninguna pierde al bajar, porque declaran
propiedades que nadie les disputa a su peso (`flex: none`, `height: 38px`, un margen).

**El `@media` estaba metido en uno compartido.** Las siete reglas responsive de acceso vivian dentro de
un `@media (max-width: 760px)` del index que lleva ademas doce reglas de la barra lateral y de
pendientes. Se extrajeron solo las siete y bajan **con su propio `@media`**, que es la leccion de la
tanda 73: una base sin su `@media` se rompe solo al estrechar la ventana, donde menos se mira.

**Dos clases muertas se borran en vez de mudarse.** `module-access-details` y `module-access-summary`
estaban declaradas en `MUERTAS_TOLERADAS` desde la tanda 70. Al bajar, la lista se habria quedado
pasada, y la guarda lo dijo: nadie escribe esas clases y `sesion.js` no usa un `<details>` siquiera.
Fuera sus cuatro reglas.

### Una guarda vieja tuvo que aprender donde mirar

`tests/estado-suite.cjs` cuenta que `.access-users` siga existiendo, para que un renombrado por texto
de la palabra «users» -la mas repetida del repositorio- no se lleve por delante la clase CSS. Esa
prueba ya venia sumando piezas segun el modulo se repartia (el index, luego `sesion.js`, luego
`sincronizacion.js`); ahora suma tambien la hoja. Lo que protege no cambia, y se comprobo: renombrar
`.access-users` dentro de `acceso.css` la sigue poniendo en rojo.

### Lo que el navegador verifico, y un fallo mio por el camino

Veinte de las reglas son selectores descendientes, que el medidor de las guardas no juzga. Esas las
comprobo la huella: el DOM de la pantalla sacado de `sesion.js`, medido en main y en la rama **a dos
anchos** -1024px y 700px, porque el `@media` los distingue-. Las cuatro huellas salieron identicas por
pares, y un surtido de control de otros modulos tampoco se movio.

La primera medicion NO coincidio, y la culpa era mia: habia metido en el DOM de prueba un
`<details class="module-access-details">`, que es justo la clase muerta que ningun codigo escribe. Al
borrar sus reglas mi caja inventada cambiaba, pero la pantalla real no. **El DOM de prueba no se
inventa ni en los detalles**: se saca del codigo, y una clase muerta no esta en el codigo.

### Un hueco que esta tanda destapo y no cierra

De las cinco mordidas, cuatro saltan: quitar el `<link>`, ponerlo detras del de pendientes, quitarle el
ancla a una regla y dejar declarada una muerta que ya no existe. **La quinta no salta**: si las reglas
de un `@media` se quedan sin bajar, desaparecen y ninguna prueba lo nota. No hay nada que compruebe
que lo que sale del `<style>` llega a la hoja. Aqui lo caza la huella del navegador, que es manual.

## Tanda 79 - La guarda del hueco que destapo la anterior, y tres reglas partidas que nadie veia

La tanda 78 termino con una mordida que no saltaba: si las reglas de un `@media` se quedan sin bajar,
nadie lo nota. Esta tanda escribe la guarda, `tests/css-media-con-su-base.cjs`, y de paso encuentra que
el hueco **ya estaba costando algo**.

### Lo que la guarda exige

Una sola cosa: **si un selector aparece dentro de un `@media`, su regla base -el mismo selector fuera de
todo `@media`- tiene que estar en el MISMO archivo**. No exige que exista: un `@media` puede introducir
una regla sin base en ningun sitio, y eso es corriente -94 de las 311 reglas dentro de un `@media` de
hoy-. Lo que no puede es estar partida entre dos archivos.

Por que importa, dicho sin rodeos: una regla partida **no rompe la pantalla**. El `<style>` se carga
despues de las hojas, asi que su `@media` gana igual y todo se ve bien. Rompe lo que esta campana
persigue: quien copie la hoja se lleva la regla y **no** se lleva su responsive, asi que el modulo se ve
bien en el escritorio del cliente y se descuadra en su movil, que es donde menos se mira.

### Lo que encontro: tres reglas de las subtareas

De 311 reglas dentro de un `@media`, 212 tienen su base en el mismo archivo, 94 no tienen base en
ninguno -legitimo- y **cinco estaban partidas**, que son tres selectores:

| Selector | Su `@media` | Su base |
| --- | --- | --- |
| `.task-subtask-form` | tres, en el index (1380px, 1040px, 760px) | `pendientes.css` |
| `.task-subtask-sync-toggle.is-synced` | `(hover: hover)`, en el index | `pendientes.css` |
| `.task-subtask-sync-toggle:focus-visible` | `(hover: hover)`, en el index | `pendientes.css` |

La base bajo a la hoja en una tanda anterior y el `@media` se quedo arriba. Quedan **declaradas** en
`PARTIDAS_DESDE_ANTES`, no arregladas: juntarlas obliga a partir tres `@media` compartidos del index,
que llevan ademas `.content`, `.metrics`, `.task-form` y una docena mas de reglas que no son de
pendientes. Eso es una tanda de movimiento, como fue la 78, y no la de escribir la guarda. La lista
lleva una segunda prueba que obliga a sacar de ella lo que se junte, para que no proteja a una partida
nueva que por casualidad lleve el mismo selector.

### Una mordida enseno que mi propio codigo sobraba

El extractor nuevo tiene que saber de que `@media` cuelga cada regla, cosa que el de `css-en-modulos.cjs`
no hace -aquel aplana-. Lo escribi con un `if` que comprobaba dos cosas al desapilar: la profundidad, y
si veniamos de una regla normal. La quinta mordida rompia la segunda comprobacion **y no saltaba nada**.

El motivo: sobraba. El `@media` se apila anotando el nivel que habia antes de entrar en el, asi que al
cerrar una regla de dentro el nivel todavia no ha vuelto a ese numero y no se desapila. La comparacion
de profundidad lo cubre entero. Fuera la variable, y el comentario que la explicaba reescrito para que
diga lo que de verdad protege. **Un comentario que explica un mecanismo que no existe es peor que no
tener comentario**: la proxima persona lo cree.

Con el `if` de mas fuera, la mordida correcta -romper la comparacion de profundidad- tumba dos pruebas.
Seis mordidas, seis saltan: el `@media` arriba con las bases abajo (el caso exacto de la 78), la base
arriba con el `@media` abajo, quitar una declarada sin juntarla, dejar declarada una que ya no existe,
romper la profundidad y hacer que `@supports` cuente como `@media`.

### Lo que esta guarda NO cierra

Cubre que una regla quede **partida**. No cubre que desaparezca: si alguien borra un `@media` entero de
una hoja, con sus reglas, no queda nada partido y ninguna prueba lo nota. Para eso hace falta comparar
con el estado anterior -git o un censo declarado-, y un censo se actualiza a mano en cada tanda hasta
que deja de proteger y se vuelve ritual. Hoy eso solo lo caza la huella del navegador, que es manual.

## Tanda 80 - Las tres partidas se juntan, y una resulta que no hacia nada

La guarda de la tanda 79 dejo anotadas tres reglas partidas entre el index y `pendientes.css`. Esta
tanda las junta y deja `PARTIDAS_DESDE_ANTES` **vacia**: de 311 reglas dentro de un `@media`, cero
partidas.

### La primera: un mecanismo cortado por la mitad

El boton de sincronizar una subtarea se esconde y solo aparece cuando hace falta. Son dos reglas:

| | Donde estaba | Que hace |
| --- | --- | --- |
| `.task-subtask-sync-toggle` | `pendientes.css`, dentro de `@media (hover: hover)` | `opacity: 0` -escondelo- |
| `.is-synced`, `:focus-visible`, `:hover` del item | el `<style>` del index, en otro `@media (hover: hover)` | `opacity: 1` -muestralo- |

**Las dos mitades del mismo mecanismo vivian en archivos distintos.** Funcionaba, porque el `<style>`
se carga despues y gana; pero quien copiara `pendientes.css` a su proyecto se llevaba solo el
«escondelo», y el boton le quedaba **invisible para siempre**. No descuadrado: invisible. Es el dano
concreto que la guarda de la 79 describia en abstracto.

Ahora el mecanismo entero esta en un solo bloque de la hoja. Los cuatro selectores que bajan pesan 200
o 300 y el de arriba 100, asi que ganan por peso y da igual el orden: bajar no les quita nada.

### La segunda: tres reglas que no hacian nada

`.task-subtask-form, .task-subtask-item` tenian un `grid-template-columns` en tres `@media`
-3 columnas a 1380px, 2 a 1040px, 1 a 760px-. Los dos elementos son **`display: flex`**, y en un
contenedor flex esa propiedad no coloca nada.

Comprobado de tres maneras antes de borrarlas: nadie declara `display` sobre ellos salvo ese `flex`
-medido contra las 2546 reglas con selector de la pagina-; apagandolas en el navegador a 1024px y a
700px, las posiciones y los tamanos de los hijos no se mueven ni un pixel; y comparando main con la
rama, **las cajas de los 28 elementos salen identicas** y lo unico que cambia en todo el volcado es el
propio `grid-template-columns`, que pasa de `1fr` a `none` donde no pinta nada. Borradas.

Asi que de las tres partidas, dos se juntaron bajando y la tercera se resolvio **borrandola**. Vale la
pena decirlo: una regla partida puede ser una regla que sobra.

### Una guarda ajena daba un aviso que no era cierto

Al bajar el `@media (hover: hover)`, `tests/css-pendientes.cjs` aviso de que
`.task-subtask-item:hover .task-subtask-sync-toggle` perdia contra
`.task-subtask-item[data-subtask-draggable].dragging` en `opacity`. Pesan lo mismo, pero **no caen sobre
el mismo elemento**: uno viste el boton de dentro y el otro la fila entera mientras se arrastra.

Esa guarda daba por enfrentados a dos selectores en cuanto compartian **una clase cualquiera**, sin
mirar donde caia. Ahora exige que la clase compartida este en el **sujeto** de los dos -lo que va
despues del ultimo combinador, que es el elemento al que de verdad le cae el estilo-. Compartirla en un
ancestro no enfrenta a nadie.

Que el afinado no abre un agujero se comprobo con cuatro mordidas: un choque real sin descendencia sigue
saltando, uno con descendencia en los dos y el mismo sujeto tambien, devolver la condicion vieja trae de
vuelta el aviso falso, y un `sujeto()` que devuelva el primer trozo en vez del ultimo lo trae tambien.

### Lo medido

Siete mordidas, siete saltan -tres del movimiento y cuatro de la guarda afinada-. Con el raton encima
de verdad, el boton pasa a `opacity: 1` igual en main que en la rama, y la regla que lo hace sale ahora
de `pendientes.css`. `?v=2` en la hoja, que ha cambiado.

## Tanda 81 - La campana baja, pero solo la mitad de su CSS

El index baja de 10.000 lineas por primera vez: 10.217 -> 9.967. Salen 43 reglas a
`src/modules/suite/avisos.css`, la hoja de los avisos de la Suite.

### Por que bajan 43 y no 82

El `<style>` tiene 82 reglas que nombran una clase «notif-». Bajarlas todas habria sido un error, y
vale la pena dejar escrito por que. El vocabulario «notif-» lo comparten cuatro sitios:

| Quien | Que clases escribe |
| --- | --- |
| `suite/avisos.js` | el grueso del panel |
| `alertas-gasto/gasto-panel.js` | `notif-item`, `notif-meta`, `notif-days` |
| `lista-pendientes/agente-guia.js` | `notif-head`, `notif-foot` |
| el propio index | un boton `notif-close` |

Y ademas `agente-guia.css` y `acrm-mensajes.css` ya visten `notif-panel`, `notif-tabs` y
`notif-toggle` por su cuenta. Mover una regla de las compartidas habria cambiado como se ve el panel
en los otros tres modulos.

Asi que el criterio fue: **baja la regla que se apoya en una clase que solo escribe `avisos.js`**. Eso
da 43. Las otras 39 se quedan arriba, donde el CSS compartido es su sitio. Entre ellas las cuatro de
«vejez», que la tanda 71 ya dejo escrito que son de dos modulos a la vez.

### Una mordida que no saltaba, y tenia razon en no saltar

Al quitarle el ancla a `.notif-pendientes .completed-card`, dejandola en `.completed-card`, la guarda
de «alcanza elementos de otro modulo» no dijo nada. Parecia un hueco. No lo era: **`completed-card` la
escribe `avisos.js`**, no Pendientes, pese al nombre. Lo mismo `completed-head`, `completed-task`,
`completed-list`, `completed-meta` y `task-overview`: todas son de la campana. Sin ancla siguen siendo
suyas, y la guarda acierta al callar.

Rehecha la mordida sobre `.notif-pendientes .empty` -«empty» la escriben once modulos-, salta.

Es la leccion de la tanda 76 otra vez, y conviene no olvidarla: una mordida que no salta merece
mirarse antes de darla por un hueco de la guarda. Aqui el fallo estaba en el ejemplo, no en la red.

### Queda anotado

Si `completed-*` y `task-overview` son de la campana, las reglas que el `<style>` les dedica tambien
podrian bajar. No se toca aqui para no mezclar dos vocabularios en una tanda; queda para la siguiente.

### Lo medido

Seis mordidas: cinco saltan -quitar el `<link>`, ponerlo detras del de pendientes, quitar un ancla de
verdad, bajar una regla compartida, dejar un `@media` arriba con su base abajo-. La sexta, una clase
propia que nadie escribe, no salta: es el hueco ya declarado de las clases muertas dentro de una hoja,
no uno nuevo.

Huella del panel entero -59 elementos, 32 propiedades y las cajas- identica a main a los tres anchos
que el bloque distingue: 1024, 850 y 700.

## Tanda 82 - El resto del panel, y una pestana que perdia su color

La tanda 81 bajo lo que se llamaba «notif-». Esto es el resto de lo que pinta `avisos.js` y seguia en
el index con otros nombres: el historial de tareas hechas, sus pestanas, el resumen de metricas, la
rejilla de presencia, la actividad en vivo y los avisos de asignacion. **31 reglas**, y el index baja
de 9.967 a 9.788 lineas.

El nombre no decia que fueran de la campana -«completed-task» suena a Pendientes y «task-overview»
tambien-, pero el unico que escribe esas clases es `avisos.js`. Es la misma leccion de la 81 vista
desde el otro lado: alli un nombre ajeno resulto propio, aqui tambien.

### Tres grupos se quedaron arriba, y por tres razones distintas

| Que | Por que |
| --- | --- |
| Siete ancladas en `.task-module` | Es clase de lista-pendientes. Dicen como se ve este panel CUANDO esta dentro del modulo de tareas: hablan de dos modulos, asi que su sitio es el CSS compartido |
| `.notif-panel.pendientes` y las dos de `.from-board` | Son modificadores de una base que se queda arriba. Bajar un modificador sin su base es partir un mecanismo, que es lo que la tanda 80 vino a arreglar |
| `notif-panel`, `notif-tabs`, `notif-toggle` | Otras hojas ya las visten por su cuenta |

Conviene ser honesto con el primero: **la guarda no lo exige**. Se comprobo con una mordida -bajar
`.task-module .presence-grid` a la hoja- y no salto ninguna prueba, porque `presence-grid` es clase
propia y por alcance no hay nada que objetar. Dejarlas arriba es un criterio mas estricto que el de
la red, por la misma razon que las de «vejez» en la tanda 71: una regla que nombra dos modulos no
viaja entera en la maleta de ninguno.

### La pestana que perdia su color

Al bajar el historial, la guarda de estados aviso de algo que no era de la mudanza:

La pestana activa lleva las tres clases a la vez (`class="btn history-tab active"`). `.history-tab.active`
y `.btn:hover` pesan lo mismo, asi que **al pasar el raton por encima la pestana elegida perdia su
borde azul de marca** y se quedaba con el azul palido del hover normal: justo en el momento en que
mas falta hace ver cual esta elegida.

Ya pasaba antes -en main `.btn:hover` estaba 1.383 lineas mas abajo, asi que ya ganaba por orden-, y
se midio con el raton encima de verdad en main y en la rama para estar seguro de que la mudanza no lo
causaba: las dos daban `rgb(191, 219, 254)`.

Se arreglo al pasar, como la tanda 74 hizo con otros cinco casos de color: poniendole en el selector
la otra clase que el elemento ya lleva, `.btn.history-tab.active`, que sube a 30 contra los 20 del
hover. Medido despues: la activa mantiene `rgb(37, 99, 235)` con el raton encima, y **la inactiva
conserva su hover normal sin cambios**, que era lo que habia que comprobar para no arreglar una cosa
rompiendo otra. La lista `PIERDEN_EN_UN_ESTADO` sigue vacia.

### Lo medido

Cinco mordidas, cuatro saltan. La quinta es la de `.task-module` explicada arriba. Huella del bloque
-35 elementos, 32 propiedades y las cajas- identica a main a los cuatro anchos que los tres @media
distinguen: 1200, 1024, 900 y 700.
