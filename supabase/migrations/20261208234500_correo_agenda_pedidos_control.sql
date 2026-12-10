-- El correo de pedidos de la Agenda, dentro del Control de Automatización.
--
-- El correo ya funciona (supabase/migrations/20261208220000_agenda_pedidos_correo.sql): pg_cron
-- dispara el workflow a las 8:45 a. m. de Lima y el script manda el aviso. Lo que faltaba es que
-- apareciera en el tablero donde el equipo ve lo que corre solo. Sin esto, si el correo dejara de
-- salir nadie se enteraría salvo entrando a GitHub Actions a mirar.
--
-- Es la tercera pieza de la etapa 'correos', junto a 'correo-gasto' y 'correo-pendientes'. Como
-- ellas, no lleva run_function: «Ejecutar ahora» mandaría un correo de verdad a todo el equipo con
-- un clic, y eso no es un botón que deba existir en un tablero. Para reenviar a mano están
-- Actions -> Run workflow y public.lr_suite_disparar_agenda_pedidos(true).
--
-- Comparte la clave 'alertas-gasto' (secreto LR_GASTO_CLAVE) con el correo de gasto, igual que ya
-- comparte la lista de destinatarios: es el mismo equipo y así no hay ningún secreto nuevo.
--
-- ESTE ARCHIVO ES EL MISMO SQL QUE
-- src/modules/control-automatizacion/BBDD/correos-automatizacion.sql, A PROPÓSITO.
-- lr_suite_correo_anotar() se define en ese archivo del módulo, que es el que se ejecuta a mano
-- cuando hay que reinstalar la etapa. Si esta migración hubiera añadido el mapeo de la pieza nueva
-- y el archivo del módulo se hubiera quedado con dos, volver a ejecutar el archivo habría
-- reescrito la función sin la tercera: la fila de la pieza seguiría ahí, el tablero la seguiría
-- dibujando, y el script se quedaría sin poder anotar sus corridas —en silencio, porque no tumba
-- el envío—. Teniendo los dos el mismo contenido el orden deja de importar: en cualquier orden, una
-- vez o diez, el estado final es el mismo (tres piezas, tres mapeos). Si mañana se añade un cuarto
-- correo, hay que tocar LOS DOS sitios en el mismo commit.
--
-- Requiere, ya instalados:
--   · src/modules/control-automatizacion/BBDD/control-automatizacion.sql
--   · src/modules/alertas-gasto/BBDD/alertas-gasto-correo.sql (la tabla de claves)
--
-- Se aplica con el workflow «Aplicar una migración», no pegándolo en el editor. Es idempotente.

BEGIN;

do $requisitos$
begin
  if to_regclass('public.lr_suite_automation_components') is null then
    raise exception 'Falta el Control de Automatización: ejecuta antes src/modules/control-automatizacion/BBDD/control-automatizacion.sql';
  end if;
  if to_regclass('public.lr_suite_notificaciones_claves') is null then
    raise exception 'Falta la tabla de claves: ejecuta antes src/modules/alertas-gasto/BBDD/alertas-gasto-correo.sql';
  end if;
end $requisitos$;

-- ── 1. Una etapa más: los correos ──────────────────────────────────────────
-- El check viene escrito en la columna, así que se reemplaza entero. Se busca por su definición y no
-- por su nombre: si Postgres le hubiera puesto otro, quedarían dos checks y el viejo seguiría
-- rechazando la etapa nueva.
do $etapa$
declare
  v_nombre text;
begin
  for v_nombre in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.lr_suite_automation_components'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%stage%'
  loop
    execute format('alter table public.lr_suite_automation_components drop constraint %I', v_nombre);
  end loop;

  alter table public.lr_suite_automation_components
    add constraint lr_suite_automation_components_stage_check
    check (stage in ('descarga', 'drive', 'carga', 'modulo', 'asistente', 'correos'));
end $etapa$;

-- ── 2. Las tres piezas ─────────────────────────────────────────────────────
-- Con cron_job: el módulo lee de cron.job si el job existe y está activo, y de cron.job_run_details
-- sus últimas corridas. Sin data_key (no dejan un dato en lr_suite_private_data): su antigüedad se
-- mide desde su última corrida correcta. Sin run_function, por lo dicho arriba.
--
-- Las dos primeras ya están desde correos-automatizacion.sql: el on conflict las deja como estén,
-- con su historial y con el status que el equipo les haya puesto.
insert into public.lr_suite_automation_components
  (id, stage, name, brand, source, description, status, cadence, cron_job, run_function, data_key, data_path, sort)
values
  ('correo-gasto', 'correos', 'Alertas de gasto (8:30 a. m.)', null, null,
   'Todos los días a las 8:30, pg_cron le pide a GitHub que mande por correo las mismas alertas que da la campana: pacing por marca y saltos del gasto diario.',
   'activo', 'diaria', 'lr-suite-alertas-gasto', null, null, null, 160),
  ('correo-pendientes', 'correos', 'Resumen personal de pendientes (1 y 5 p. m.)', null, null,
   'De lunes a viernes, a la 1 y a las 5, cada persona recibe su control: lo que cerró hoy, lo que lleva en el mes y lo que le queda abierto o vencido.',
   'activo', 'diaria', 'lr-suite-resumen-persona', null, null, null, 170),
  -- Este correo solo sale cuando hay algún pedido de más de un día, así que la mayoría de los días
  -- la corrida que anota el script dice «ok, 0 enviados»: el correo hizo lo que tenía que hacer. Si
  -- no fuera «ok», el módulo pintaría de rojo los días tranquilos, que son casi todos.
  ('correo-agenda-pedidos', 'correos', 'Pedidos de la Agenda sin atender (8:45 a. m.)', null, null,
   'Todos los días a las 8:45, pg_cron le pide a GitHub que avise por correo de los pedidos que el asistente de WhatsApp dejó en la bandeja de la Agenda y llevan más de un día esperando. Si no hay ninguno viejo, no manda correo.',
   'activo', 'diaria', 'lr-suite-agenda-pedidos', null, null, null, 180)
on conflict (id) do nothing;

-- ── 3. Lo que anota cada script al terminar ────────────────────────────────
-- La llaman scripts/correo/alertas-gasto.mjs, scripts/correo/resumen-persona.mjs y
-- scripts/correo/agenda-pedidos.mjs desde GitHub Actions, con la misma clave que ya usan para pedir
-- los datos: no hace falta ningún secreto nuevo ni la clave de servicio de Supabase. Cada clave
-- solo puede anotar las piezas que le corresponden.
create or replace function public.lr_suite_correo_anotar(
  p_clave text,
  p_pieza text,
  p_estado text,
  p_detalle jsonb default '{}'::jsonb,
  p_error text default null,
  p_desde timestamptz default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $anotar$
declare
  v_clave_id text;
begin
  -- Qué clave manda sobre qué pieza. Una clave no puede anotar la corrida de otra pieza que no sea
  -- suya. El correo de pedidos de la Agenda comparte la clave 'alertas-gasto' con el de gasto,
  -- igual que comparte la lista de destinatarios: es el mismo equipo y así no hay secreto nuevo.
  v_clave_id := case p_pieza
    when 'correo-gasto' then 'alertas-gasto'
    when 'correo-pendientes' then 'pendientes-persona'
    when 'correo-agenda-pedidos' then 'alertas-gasto'
  end;
  if v_clave_id is null then
    raise exception 'Esta función solo anota los correos automáticos: %', p_pieza using errcode = '22023';
  end if;

  if p_clave is null or not exists (
    select 1 from public.lr_suite_notificaciones_claves
    where id = v_clave_id and clave = p_clave
  ) then
    raise exception 'clave no válida' using errcode = '42501';
  end if;

  return public.lr_suite_automation_log_run(
    p_pieza,
    case when p_estado = 'ok' then 'ok' else 'error' end,
    coalesce(p_desde, now()),
    now(),
    null,
    coalesce(p_detalle, '{}'::jsonb),
    left(nullif(btrim(coalesce(p_error, '')), ''), 1000),
    'automatica',
    null
  );
end $anotar$;

-- La llaman los workflows con la clave publicable, que es la de anon.
revoke all on function public.lr_suite_correo_anotar(text, text, text, jsonb, text, timestamptz) from public;
grant execute on function public.lr_suite_correo_anotar(text, text, text, jsonb, text, timestamptz) to anon, authenticated;

-- ── 4. Avisar a la API ─────────────────────────────────────────────────────
notify pgrst, 'reload schema';

COMMIT;

-- Comprobación (el SELECT que se le puede pasar al workflow; no imprime ningún dato de cliente):
--   select c.id, c.name, c.status, c.cron_job,
--          exists (select 1 from cron.job j where j.jobname = c.cron_job) as job_instalado
--   from public.lr_suite_automation_components c
--   where c.stage = 'correos'
--   order by c.sort;
--
-- Las corridas que anotan los scripts (las de pg_cron están en cron.job_run_details):
--   select job, trigger, status, started_at, finished_at, detail, error_detail
--   from public.lr_suite_automation_runs where job like 'correo-%' order by requested_at desc limit 10;
-- Lo que ve el módulo (las tres piezas salen dentro de "components"):
--   select jsonb_pretty(public.lr_suite_automation_status(5));
-- Dejar de mostrar este correo sin borrar su historial:
--   update public.lr_suite_automation_components set status = 'pausado', updated_at = now()
--   where id = 'correo-agenda-pedidos';
