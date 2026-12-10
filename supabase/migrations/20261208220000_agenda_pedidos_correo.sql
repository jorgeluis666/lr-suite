-- El aviso por correo de los pedidos de la Agenda que llevan días abiertos.
--
-- Cuando el asistente de WhatsApp no puede resolver algo —reprogramar, cancelar, una consulta que
-- se le escapa— deja un pedido en lr_suite_agenda_solicitudes y el panel de la Agenda lo muestra
-- arriba de los chats, en «Pendiente de una persona». Ese panel solo avisa a quien lo abre: un
-- pedido podía quedarse ahí días sin que nadie lo viera, y de hecho pasó —el 8 de diciembre de 2026
-- había cuatro abiertos, uno del día 1—.
--
-- Esto pone el aviso donde sí se ve: todos los días a las 8:45 a. m. de Lima, pg_cron le pide a
-- GitHub que corra .github/workflows/agenda-pedidos.yml, que manda un correo con los pedidos que
-- llevan más de un día esperando. Si no hay ninguno, no sale correo: un aviso diario que casi
-- siempre dice «nada» se deja de leer, y entonces no avisa.
--
-- Por qué a las 8:45 y no a las 8:30: a las 8:30 sale el correo de alertas de gasto. Separados, no
-- se tapan en la bandeja.
--
-- LA LISTA DE CORREOS Y LA CLAVE SON LAS DE LAS ALERTAS DE GASTO, a propósito:
--   · Destinatarios: la fila 'alertas-gasto' de lr_suite_notificaciones, la que se edita con la
--     ruedita del panel de Notificaciones. Es la lista del equipo, y el equipo es el mismo.
--   · Clave: la fila 'alertas-gasto' de lr_suite_notificaciones_claves, que ya vive en el secreto
--     LR_GASTO_CLAVE del repositorio. Así este correo no necesita ningún secreto nuevo cargado a
--     mano. El precio es que si algún día se rota esa clave, hay que acordarse de los dos correos.
--
-- Ningún teléfono, nombre ni texto de un pedido vive en el repositorio, que es público: todo sale
-- de Supabase en el momento del envío.
--
-- Requiere, ya instalados: src/modules/agenda/BBDD/agenda.sql (la tabla de pedidos),
-- src/modules/alertas-gasto/BBDD/alertas-gasto-correo.sql (las dos tablas de notificaciones, con la
-- llave de GitHub ya guardada en lr_suite_notificaciones_claves id='github-actions') y las
-- extensiones http y pg_cron.
--
-- Se aplica con el workflow «Aplicar una migración», no pegándolo en el editor.

BEGIN;

do $requisitos$
begin
  if to_regclass('public.lr_suite_agenda_solicitudes') is null then
    raise exception 'Falta lr_suite_agenda_solicitudes: aplica antes src/modules/agenda/BBDD/agenda.sql';
  end if;
  if to_regclass('public.lr_suite_notificaciones_claves') is null then
    raise exception 'Falta lr_suite_notificaciones_claves: aplica antes src/modules/alertas-gasto/BBDD/alertas-gasto-correo.sql';
  end if;
end $requisitos$;

-- ── 1. Lo que el workflow pide ─────────────────────────────────────────────
-- Devuelve TODOS los pedidos abiertos, no solo los viejos: cuántos días son demasiados lo decide el
-- script (DIAS_AVISO en scripts/correo/agenda-pedidos.mjs), que es donde se puede cambiar sin tocar
-- la base. Son un puñado de filas, así que no es egress que importe.
--
-- Va el nombre del chat y su estado para que el correo diga quién espera y si ya lo está atendiendo
-- una persona. Nada de esto se imprime en el registro del workflow, que es público.
create or replace function public.lr_suite_agenda_pedidos(p_clave text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_clave is null or not exists (
    select 1 from public.lr_suite_notificaciones_claves
    where id = 'alertas-gasto' and clave = p_clave
  ) then
    raise exception 'clave no válida' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'destinatarios', coalesce(
      (select destinatarios from public.lr_suite_notificaciones where id = 'alertas-gasto'),
      '[]'::jsonb
    ),
    'pedidos', coalesce((
      select jsonb_agg(fila order by fila.creado_at)
      from (
        select s.id, s.tipo, s.detalle, s.creado_at, s.wa_id,
               c.nombre, c.estado as chat, c.etapa, c.ultimo_mensaje_at
        from public.lr_suite_agenda_solicitudes s
        left join public.lr_suite_agenda_conversaciones c on c.wa_id = s.wa_id
        where s.estado = 'abierta'
      ) fila
    ), '[]'::jsonb),
    'ahora', now()
  );
end;
$$;

-- La llama el workflow con la clave publicable, que es la de anon.
revoke all on function public.lr_suite_agenda_pedidos(text) from public;
grant execute on function public.lr_suite_agenda_pedidos(text) to anon, authenticated;

-- ── 2. Pedirle a GitHub que mande el correo ────────────────────────────────
-- p_simulacion = true arma el correo sin enviarlo (para probar).
create or replace function public.lr_suite_disparar_agenda_pedidos(p_simulacion boolean default false)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text;
  v_response extensions.http_response;
begin
  select clave into v_token from public.lr_suite_notificaciones_claves where id = 'github-actions';
  if coalesce(v_token, '') = '' then
    raise exception 'Falta la llave de GitHub (lr_suite_notificaciones_claves id=github-actions): mírala en src/modules/alertas-gasto/BBDD/alertas-gasto-hora-exacta.sql';
  end if;

  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
  exception when others then
    null; -- versión de la extensión sin esta opción: se usa su timeout por defecto
  end;

  v_response := extensions.http((
    'POST',
    'https://api.github.com/repos/jorgeluis666/lr-suite/actions/workflows/agenda-pedidos.yml/dispatches',
    array[
      extensions.http_header('Authorization', 'Bearer ' || v_token),
      extensions.http_header('Accept', 'application/vnd.github+json'),
      extensions.http_header('X-GitHub-Api-Version', '2022-11-28'),
      extensions.http_header('User-Agent', 'lr-suite-pg-cron')
    ],
    'application/json',
    json_build_object('ref', 'main', 'inputs', json_build_object('dry_run', case when p_simulacion then 'true' else 'false' end))::text
  )::extensions.http_request);

  -- GitHub responde 204 si aceptó la corrida. Con otro código el cron queda en error y se ve en
  -- cron.job_run_details (llave vencida o sin permiso: 401/403/404).
  if v_response.status <> 204 then
    raise exception 'GitHub respondió % al pedir el aviso de pedidos: %', v_response.status, left(coalesce(v_response.content, ''), 200);
  end if;
  return v_response.status;
end;
$$;

revoke execute on function public.lr_suite_disparar_agenda_pedidos(boolean) from public, anon, authenticated;

-- ── 3. Todos los días a las 8:45 a. m. de Lima (13:45 UTC) ─────────────────
-- Lima es UTC-5 todo el año. cron.schedule con un nombre que ya existe reemplaza el job, así que
-- repetir esto no lo duplica.
select cron.schedule(
  'lr-suite-agenda-pedidos',
  '45 13 * * *',
  $cron$select public.lr_suite_disparar_agenda_pedidos()$cron$
);

-- ── 4. Avisar a la API ─────────────────────────────────────────────────────
notify pgrst, 'reload schema';

COMMIT;

-- Comprobación (el SELECT que se le puede pasar al workflow):
--   select (select count(*) from public.lr_suite_agenda_solicitudes where estado = 'abierta') as abiertos,
--          (select jobname from cron.job where jobname = 'lr-suite-agenda-pedidos') as job;
--
-- Probar sin enviar el correo (en GitHub > Actions sale una corrida «Pedidos de la Agenda sin atender»):
--   select public.lr_suite_disparar_agenda_pedidos(true);
-- Últimas pasadas del cron:
--   select status, return_message, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'lr-suite-agenda-pedidos')
--   order by start_time desc limit 5;
-- Cambiar la hora (ej. 9:00 de Lima = 14:00 UTC):
--   select cron.schedule('lr-suite-agenda-pedidos', '0 14 * * *',
--     $cron$select public.lr_suite_disparar_agenda_pedidos()$cron$);
-- Desinstalar: select cron.unschedule('lr-suite-agenda-pedidos');
