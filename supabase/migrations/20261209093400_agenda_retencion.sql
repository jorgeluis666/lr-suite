-- `lr_suite_agenda_revisiones` deja de crecer para siempre.
--
-- Esa tabla guarda, por cada respuesta del bot, el borrador y lo que se envió: dos textos completos
-- por mensaje, desde que existe el módulo. **Hasta aquí no caducaba nunca:** lo único que la vaciaba
-- era borrar un lead, que borra sus filas por `wa_id` (20261201170000 y 20261201210000), o sea que
-- un lead que se queda borra cero. Es la pared más cercana de las cuatro del plan gratuito —500 MB
-- de base— y con el multicliente crece por cada cliente que entre. A 90 días.
--
-- ── Y sobre el log, que es lo que este archivo NO está arreglando ──────────
-- La primera versión de esta cabecera decía que `lr_suite_agenda_log_limpiar()` no la llamaba nadie
-- y que la bitácora llevaba meses creciendo. **Es falso, y queda escrito aquí porque el error es
-- fácil de repetir:** la llama el webhook, en `whatsapp/index.ts`, uno de cada veinte mensajes
-- entrantes, con 30 días. El comentario de esa línea dice literalmente que se hizo así «para no
-- necesitar otro pg_cron». Buscar jobs de `pg_cron` y no encontrar ninguno no demuestra que no se
-- limpie: la llamada estaba en TypeScript, no en SQL.
--
-- Así que el job de 20261209093500 **no arregla el log, le pone un respaldo**, y como respaldo tiene
-- sentido: el 5 % del webhook solo corre si entran mensajes, de modo que un cliente parado —o un día
-- sin tráfico— no limpia nada. Los dos mecanismos conviven a propósito.
--
-- **Que nadie quite el `Math.random()` del webhook creyendo que ahora sobra.** Si se quita, los días
-- que el cron falle no limpia nadie; y si se quitara el cron, un cliente sin tráfico no limpia
-- nunca. Son dos redes para dos agujeros distintos.
--
-- Este archivo crea el limpiador de las revisiones, y nada más. El job de `pg_cron` va en
-- **20261209093500**, aparte y después, porque `pg_cron` no existe en PGlite y con el job dentro
-- esta función no se podría probar con el archivo de verdad. Separarlos tiene además una ventaja de
-- orden: la función se aplica y se verifica sola, y solo cuando se sabe que borra lo que debe se
-- programa para que corra sin nadie delante.
--
-- ── Lo que esto NO hace, y hay que saberlo antes de aplicarlo ──────────────
-- **Borrar filas no devuelve espacio al disco.** Postgres marca las filas como muertas y el
-- autovacuum deja ese espacio disponible para filas nuevas DENTRO de la misma tabla; el archivo no
-- se encoge. Para el límite de 500 MB, que Supabase mide sobre el disco, eso significa que esta
-- migración **frena el crecimiento y no recupera lo ya ocupado**. Quien la aplique esperando que el
-- número baje al día siguiente se va a llevar una sorpresa.
--
-- Recuperar lo ocupado una vez, si hiciera falta, es `vacuum full public.lr_suite_agenda_revisiones`
-- ejecutado a mano y con la tabla bloqueada unos segundos. No va aquí ni en el cron: un VACUUM FULL
-- programado es una forma de bloquear la Agenda a medianoche sin que nadie sepa por qué.
--
-- ── Lo que no se pierde ────────────────────────────────────────────────────
-- La promesa de la baja —«las conversaciones te las llevas»— no la toca esto: las conversaciones y
-- los mensajes de los clientes están en `lr_suite_agenda_conversaciones` y
-- `lr_suite_agenda_mensajes`, que no se limpian. Lo que se borra a los 90 días es el borrador del
-- revisor y su veredicto, que es control de calidad nuestro y no le sirve a nadie más.
--
-- Primera ejecución: borrará de un golpe todo lo que tenga más de 90 días (y más de 30 en el log),
-- que es casi todo lo que hay. En este tamaño es un borrado de segundos; el índice por `creado_at`
-- que necesita ya existe en las dos tablas.
BEGIN;

-- ── El limpiador que faltaba ───────────────────────────────────────────────
-- Copia exacta del patrón de `lr_suite_agenda_log_limpiar`: `security definer` para que la pueda
-- llamar el cron, el número de días acotado entre 7 y 365, y ejecutable solo por `service_role`.
-- Devuelve cuántas borró, que es lo que hace que un día se pueda ver si está funcionando.
--
-- Sobre ese tope, que es fácil leerlo y suponer más de lo que hace —salió comprobándolo en la
-- prueba—: un **nulo** sí cae en los 90 días, por el `coalesce`, así que una variable que llegue
-- vacía al cron no hace daño. Pero un **0 o un negativo no se comportan como 90, se comportan como
-- 7**: el tope impide que la tabla se vacíe entera, y nada más. Un número mal escrito en el job se
-- lleva por delante todo lo que tenga más de una semana y no lo avisa nadie. O sea que el tope es
-- una red contra el desastre total; lo que de verdad protege los 90 días es que estén escritos en
-- el job y que alguien los lea.
create or replace function public.lr_suite_agenda_revisiones_limpiar(p_dias integer default 90)
returns integer
language plpgsql
security definer
set search_path = public
as $limpiar$
declare
  v_borradas integer;
begin
  delete from public.lr_suite_agenda_revisiones
  where creado_at < now() - make_interval(days => least(greatest(coalesce(p_dias, 90), 7), 365));
  get diagnostics v_borradas = row_count;
  return v_borradas;
end $limpiar$;

revoke all on function public.lr_suite_agenda_revisiones_limpiar(integer)
  from public, anon, authenticated;
grant execute on function public.lr_suite_agenda_revisiones_limpiar(integer) to service_role;

comment on function public.lr_suite_agenda_revisiones_limpiar(integer) is
  'Borra revisiones del bot más viejas que p_dias (90 por defecto, acotado 7-365). La llama el cron lr-suite-agenda-retencion.';

COMMIT;
