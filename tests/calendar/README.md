# Prueba del cambio de año

Ejecutar desde la raíz: `node --test tests/calendar/month-selectors.cjs`.
Para comprobar también la versión que está publicada: `node tests/calendar/month-selectors.cjs ruta/al/index.html`
—se le pasa la ruta de un `index.html` descargado del sitio.

Saca del `index.html` las funciones reales del selector de meses y las corre con el reloj fijado.
No inicia sesión, no consulta Supabase y no guarda datos de nadie.

Cubre el 31 de diciembre de 2026 a las 23:59, la medianoche de Lima del 1 de enero de 2027 y el
15 de enero: que el mes en curso siga estando disponible, que enero aparezca desde diciembre, que
se pueda volver a diciembre, y que una tarea vencida de diciembre siga apareciendo en enero. Es
decir, lo que se rompe solo una vez al año y siempre en el peor momento.

## Lo que esta prueba ya no cubre

Hasta el 9/12/2026 medía además el selector de Cotizaciones y el histórico de Pendientes de la
copia Next del repositorio (`src/app/cotizaciones/page.tsx`, `months.ts`,
`lista-pendientes-module.tsx`). Esa copia se retiró el 10/11/2026 en `6d67ecb` y quedó guardada en
el tag `archivo-next-2026-10`, así que la prueba llevaba un mes fallando por pedir archivos que ya
no están —y no se notaba porque no corría en CI—. Esa parte se quitó: si la copia Next vuelve
alguna vez, las comprobaciones están en el tag.
