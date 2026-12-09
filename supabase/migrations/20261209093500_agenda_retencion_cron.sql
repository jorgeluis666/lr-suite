-- El job que ejecuta la retención: a las 3 de la mañana de Lima, las dos tablas.
--
-- Va en su propio archivo por la misma razón que 20261209093100: `pg_cron` no existe en PGlite, así
-- que si el job estuviera en el mismo archivo que la función, la función no se podría probar con el
-- archivo de verdad. **Se aplica después de 20261209093400**, que es la que crea
-- `lr_suite_agenda_revisiones_limpiar`.
--
-- Y de paso separa lo comprobable de lo que no lo es: la función se puede aplicar y verificar sola,
-- y solo cuando se sabe que borra lo que debe se programa para que corra sin nadie delante.
--
-- Uno solo para las dos tablas: son el mismo trabajo, a la misma hora, y dos jobs que borran filas
-- a medianoche son dos cosas que vigilar en vez de una.
--
-- Para el log esto es un **respaldo, no un arreglo**: ya lo limpia el webhook, uno de cada veinte
-- mensajes entrantes (`whatsapp/index.ts`, «para no necesitar otro pg_cron»). Lo que el webhook no
-- cubre es el día sin tráfico, porque su 5 % solo corre si entra algún mensaje. Los dos conviven a
-- propósito: **no quites la línea del webhook creyendo que este job la sustituye**, ni este job
-- creyendo que la del webhook basta.
--
-- A las 3 de la mañana de Lima (UTC-5 todo el año: Perú no cambia la hora), que es cuando no hay
-- nadie escribiéndole al bot. Si el borrado tomara más de lo previsto, no le quita tiempo a nadie.
--
-- `cron.schedule` con un nombre que ya existe reemplaza el job: repetir esto no lo duplica.
--
-- Los días van escritos aquí y no por defecto a propósito: así se lee en el job qué retención tiene
-- cada tabla, sin ir a buscar la firma de la función. 90 días para las revisiones —lo que pide el
-- plan— y 30 para la bitácora, que es el mismo valor con el que la llama el webhook: dos mecanismos
-- que borran lo mismo no deben discrepar en los días, o el resultado depende de cuál corrió último.
BEGIN;

select cron.schedule(
  'lr-suite-agenda-retencion',
  '0 8 * * *',
  $cron$select public.lr_suite_agenda_revisiones_limpiar(90), public.lr_suite_agenda_log_limpiar(30)$cron$
);

-- Desinstalar: select cron.unschedule('lr-suite-agenda-retencion');

COMMIT;
