-- Los respaldos de la Lista de Pendientes se guardan de 20 en 20, no de 50 en 50.
--
-- Qué hace: reescribe backup_lr_suite_pending_state() —el disparador que copia el estado de
-- Pendientes en cada guardado— con el tope en 20, y hace una vez el borrado que la función hará a
-- partir de ahora, para que el efecto no espere al próximo guardado de alguien.
--
-- ── Lo que este archivo NO hace, y conviene saberlo antes de medir el resultado ──────────────
-- **No libera espacio en disco.** Se midió antes de escribirlo: de los 42 MB que ocupa
-- lr_suite_pending_backups, la tabla en sí son 208 kB y los otros 42 MB son su TOAST, donde van
-- los JSON grandes. Las 50 copias vivas pesan 14 MB en texto y 3,8 MB comprimidas, así que los
-- 38 MB restantes son espacio muerto de las 2 458 filas que el propio disparador ya ha borrado
-- desde que la tabla existe (frente a 2 403 insertadas). Postgres marca ese espacio como
-- reutilizable —por eso la tabla está estable en 42 MB en vez de creciendo— pero no se lo
-- devuelve al sistema de archivos. Borrar más filas AÑADE a ese espacio; no encoge el archivo.
-- Devolverlo pide reescribir la tabla, y eso es un VACUUM FULL, que no admite ir en transacción y
-- por tanto no cabe aquí: va en su propio archivo, después de este.
--
-- ── Por qué 20 no debilita el respaldo ──────────────────────────────────────────────────────
-- La regla tiene dos condiciones y la que protege es la primera: solo borra lo que tiene **más de
-- 7 días** Y no está entre las N más nuevas. Los últimos 7 días se conservan siempre, con N=50 o
-- con N=20. Lo único que cambia es cuánto historial se guarda más allá de esa semana. Hoy eso son
-- 22 copias del 1 y 2 de diciembre.
--
-- Comprobación: 50 filas antes, 28 después, y el tope de la función en 20.

BEGIN;

CREATE OR REPLACE FUNCTION public.backup_lr_suite_pending_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'UPDATE'
    and new.tasks = old.tasks
    and new.completed_tasks = old.completed_tasks
    and new.task_timer = old.task_timer then
    return new;
  end if;

  insert into public.lr_suite_pending_backups (
    backup_key, app_id, state_version, tasks, completed_tasks, task_timer, actor_name, reason
  )
  values (
    concat(
      new.app_id, '-', new.state_version, '-', extract(epoch from clock_timestamp())::bigint, '-',
      substr(md5(new.tasks::text || new.completed_tasks::text || new.task_timer::text), 1, 12)
    ),
    new.app_id, new.state_version, new.tasks, new.completed_tasks, new.task_timer, new.actor_name,
    'trigger-bbdd'
  )
  on conflict (backup_key) do nothing;

  -- 20, antes 50. Los últimos 7 días quedan fuera de este borrado en cualquier caso.
  delete from public.lr_suite_pending_backups b
  where b.app_id = new.app_id
    and b.created_at < now() - interval '7 days'
    and b.backup_key not in (
      select recent.backup_key
      from public.lr_suite_pending_backups recent
      where recent.app_id = new.app_id
      order by recent.created_at desc
      limit 20
    );

  return new;
end;
$function$;

-- El mismo borrado, una vez, con el tope nuevo. Sin esto las 22 copias viejas se quedarían hasta
-- que alguien guardara su lista, y la migración parecería no haber hecho nada.
DELETE FROM public.lr_suite_pending_backups b
WHERE b.created_at < now() - interval '7 days'
  AND b.backup_key NOT IN (
    SELECT recent.backup_key
    FROM public.lr_suite_pending_backups recent
    WHERE recent.app_id = b.app_id
    ORDER BY recent.created_at DESC
    LIMIT 20
  );

COMMIT;
