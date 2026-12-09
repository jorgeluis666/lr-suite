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
-- A las 3 de la mañana de Lima (UTC-5 todo el año: Perú no cambia la hora), que es cuando no hay
-- nadie escribiéndole al bot. Si el borrado tomara más de lo previsto, no le quita tiempo a nadie.
--
-- `cron.schedule` con un nombre que ya existe reemplaza el job: repetir esto no lo duplica.
--
-- Los días van escritos aquí y no por defecto a propósito: así se lee en el job qué retención tiene
-- cada tabla, sin ir a buscar la firma de la función. 90 días para las revisiones —lo que pide el
-- plan— y 30 para la bitácora, que es el valor con el que se escribió su limpiador, y que lleva
-- desde que existe el módulo sin que nadie lo ejecutara (ver 20261209093400).
BEGIN;

select cron.schedule(
  'lr-suite-agenda-retencion',
  '0 8 * * *',
  $cron$select public.lr_suite_agenda_revisiones_limpiar(90), public.lr_suite_agenda_log_limpiar(30)$cron$
);

-- Desinstalar: select cron.unschedule('lr-suite-agenda-retencion');

COMMIT;
