-- Perfiles de LR Suite: quién entra, con qué rol y qué módulos ve.
--
-- Este archivo es a la vez el instalador del módulo y la migración: son el mismo archivo byte a
-- byte (src/modules/usuarios-claves/BBDD/perfiles.sql y
-- supabase/migrations/20261210090000_perfiles_permisos.sql) y
-- tests/usuarios-claves/permisos.test.cjs falla si dejan de serlo. Así reinstalar el módulo a mano
-- no deshace la migración ni al revés. Es idempotente: se puede volver a ejecutar entero sin
-- pisar los permisos que ya haya configurado el superadmin.
--
-- Hasta hoy «quién entra» era una lista escrita a mano en dos sitios —SUITE_SUPERADMIN_KEYS en
-- index.html y public.is_lr_suite_pending_user() aquí—, con los dos correos de la casa y los dos
-- como superadmin: Diego tenía los permisos de Jorge Luis porque la lista no distinguía roles, y
-- dar de alta a una tercera persona pedía tocar las dos listas y publicar. Ahora la lista es esta
-- tabla: el rol y los módulos de cada uno viven en su fila, y la puerta de la Suite pregunta por
-- la tabla.
--
-- Superadmin es una sola cuenta y lo sostiene una restricción de la tabla, no una convención: ni
-- un UPDATE a mano desde el editor de Supabase puede promover a nadie más.
--
-- Aquí viven las dos llaves que usan las políticas RLS de todos los módulos:
-- is_lr_suite_pending_user() («esta cuenta está dada de alta») y lr_suite_tiene_modulo(id) («y
-- tiene marcado ese módulo»). La segunda la estrena
-- supabase/migrations/20261210120000_permisos_por_modulo.sql, que es quien pasa las políticas y las
-- funciones de cada módulo a preguntar por ella.

begin;

create table if not exists public.lr_suite_perfiles (
  email text primary key,
  nombre text not null default '',
  rol text not null default 'usuario',
  -- Los ids son los del array `modules` de index.html (tasks, gasto, prospeccion…), que es lo que
  -- pregunta la barra lateral. No se validan contra una lista aquí a propósito: así añadir un
  -- módulo nuevo a la Suite no pide una migración, y un id que ya no exista simplemente no
  -- coincide con ningún módulo y no da acceso a nada.
  modulos text[] not null default '{}',
  -- El orden en el que sale la persona en los filtros y en el correo diario.
  orden integer not null default 99,
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now()
);

comment on table public.lr_suite_perfiles is
  'Quién entra a LR Suite, con qué rol y qué módulos ve. La puerta (is_lr_suite_pending_user) lee esta tabla.';

alter table public.lr_suite_perfiles drop constraint if exists lr_suite_perfiles_email_check;
alter table public.lr_suite_perfiles
  add constraint lr_suite_perfiles_email_check
  check (email = lower(email) and email ~ '^[^[:space:]@]+@limaretail\.com$');

alter table public.lr_suite_perfiles drop constraint if exists lr_suite_perfiles_rol_check;
alter table public.lr_suite_perfiles
  add constraint lr_suite_perfiles_rol_check
  check (rol in ('superadmin', 'usuario'));

-- Diego pudo quedar como superadmin de una instalación anterior de
-- src/modules/control-roas/BBDD/superadmin.sql, que promovía a las dos cuentas. Va antes de la
-- restricción de abajo, que si no rechazaría esa fila y abortaría el archivo entero.
update public.lr_suite_perfiles
set rol = 'usuario'
where rol = 'superadmin' and email <> 'jorgeluis@limaretail.com';

-- El superadmin es uno y es este correo. Cualquier otra fila con ese rol la rechaza la BBDD.
alter table public.lr_suite_perfiles drop constraint if exists lr_suite_perfiles_un_solo_superadmin;
alter table public.lr_suite_perfiles
  add constraint lr_suite_perfiles_un_solo_superadmin
  check (rol <> 'superadmin' or email = 'jorgeluis@limaretail.com');

create or replace function public.lr_suite_perfiles_fechar()
returns trigger
language plpgsql
set search_path = ''
as $fechar$
begin
  new.actualizado_at := now();
  return new;
end;
$fechar$;

drop trigger if exists lr_suite_perfiles_fechar on public.lr_suite_perfiles;
create trigger lr_suite_perfiles_fechar
  before update on public.lr_suite_perfiles
  for each row execute function public.lr_suite_perfiles_fechar();

-- Las dos cuentas de la casa. `do nothing` y no `do update`: al reinstalar el módulo, lo que el
-- superadmin haya marcado desde «Usuarios y Claves» sigue en pie. Jorge Luis ve todo, módulo de
-- accesos incluido; Diego ve todo menos ese módulo, que es lo que cambia hoy.
insert into public.lr_suite_perfiles (email, nombre, rol, modulos, orden)
values
  (
    'jorgeluis@limaretail.com',
    'Jorge Luis',
    'superadmin',
    array['tasks', 'cobranzas', 'prospeccion', 'agenda', 'clientes', 'gasto', 'keywords', 'ads', 'financial', 'utm', 'agentes', 'access'],
    2
  ),
  (
    'diegomachuca@limaretail.com',
    'Diego',
    'usuario',
    array['tasks', 'cobranzas', 'prospeccion', 'agenda', 'clientes', 'gasto', 'keywords', 'ads', 'financial', 'utm', 'agentes'],
    1
  )
on conflict (email) do nothing;

-- La puerta de la Suite va a leer esta tabla: si quedara vacía o sin superadmin, nadie entraría y
-- nadie podría arreglarlo desde la aplicación. Antes de cambiarla, se comprueba.
do $hay_alguien$
begin
  if not exists (select 1 from public.lr_suite_perfiles where rol = 'superadmin') then
    raise exception 'lr_suite_perfiles no tiene superadmin: no se cambia la puerta de la Suite sin nadie que pueda administrarla';
  end if;
end $hay_alguien$;

-- La puerta de toda la Suite: la usan las políticas RLS y las funciones de cada módulo. Antes
-- llevaba los dos correos escritos dentro. Sigue exigiendo el correo confirmado en auth.users y no
-- fiarse del claim del JWT: si una cuenta se borrara y el registro estuviera abierto, recrearla sin
-- confirmar no da acceso.
create or replace function public.is_lr_suite_pending_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $puerta$
  select exists (
    select 1
    from auth.users u
    join public.lr_suite_perfiles p on p.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  );
$puerta$;

comment on function public.is_lr_suite_pending_user() is
  'Cuenta con sesión, correo confirmado y fila en lr_suite_perfiles. Puerta de toda la Suite.';

-- El rol, que es otra pregunta: estar en la Suite no es administrarla.
create or replace function public.lr_suite_es_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $rol$
  select exists (
    select 1
    from auth.users u
    join public.lr_suite_perfiles p on p.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and p.rol = 'superadmin'
  );
$rol$;

comment on function public.lr_suite_es_superadmin() is
  'Cuenta con sesión cuyo perfil tiene rol superadmin. Solo jorgeluis@limaretail.com puede tenerlo.';

-- Las políticas de abajo la llaman con la sesión de quien pregunta, así que «authenticated» la
-- necesita; «anon» no, y PUBLIC se la daría. Los permisos de is_lr_suite_pending_user() no se
-- tocan aquí a propósito: create or replace conserva los que ya tenga la base, y a esa función la
-- llaman las políticas de todos los módulos y las tareas de pg_cron. Quien los fija en una
-- instalación nueva es src/modules/lista-pendientes/BBDD/proyecto-nuevo-2026-09.sql.
revoke execute on function public.lr_suite_es_superadmin() from PUBLIC, anon;
grant execute on function public.lr_suite_es_superadmin() to authenticated, service_role;

-- El permiso por módulo, que hasta hoy no preguntaba nadie. La puerta de arriba solo dice «esta
-- cuenta está dada de alta»: con ella sola, alguien con modulos = '{tasks}' —o con '{}'— podía
-- pedirle a PostgREST con la clave anónima los datos de Pérdidas y Ganancias o del CRM, porque las
-- políticas RLS de cada módulo preguntaban únicamente por la puerta. La columna `modulos` decidía
-- lo que se dibuja, no lo que se puede pedir. Esta función es la segunda llave: las políticas y las
-- funciones de cada módulo preguntan además por ella con el id de su módulo.
--
-- El superadmin pasa siempre, con la lista que tenga: el rol manda sobre `modulos`, igual que en la
-- barra lateral. Un id que no esté en la fila no coincide con nada y no da acceso, así que un
-- módulo nuevo en la Suite no pide migración; lo que sí pide es que sus políticas llamen a esto.
create or replace function public.lr_suite_tiene_modulo(p_modulo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $modulo$
  select exists (
    select 1
    from auth.users u
    join public.lr_suite_perfiles p on p.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and (p.rol = 'superadmin' or p_modulo = any (p.modulos))
  );
$modulo$;

comment on function public.lr_suite_tiene_modulo(text) is
  'Cuenta que pasa la puerta y tiene ese id en modulos (el superadmin, siempre). Segunda llave de las políticas de cada módulo.';

revoke execute on function public.lr_suite_tiene_modulo(text) from PUBLIC, anon;
grant execute on function public.lr_suite_tiene_modulo(text) to authenticated, service_role;

-- Y la misma pregunta con una lista, para lo que es de dos módulos a la vez. No es un adorno: hay
-- datos que dos pantallas distintas necesitan de verdad, y acotarlos a uno solo los hacía
-- desaparecer de la otra sin dar error, que es la peor forma de romper algo. Los dos casos de hoy:
--
--   · Las conversaciones de WhatsApp (lr_suite_agenda_conversaciones, _mensajes y _config) las lee
--     la Agenda y las lee la bandeja del CRM, que además apaga y enciende el bot.
--   · Los informes de Nexus (gasto-alertas, gasto-status) y los de palabras clave entran en el
--     modelo de Pérdidas y Ganancias: sin ellos, el informe sale sin la inversión del mes.
--
-- `&&` es «se solapan»: basta tener uno de la lista.
create or replace function public.lr_suite_tiene_modulo(p_modulos text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $modulos$
  select exists (
    select 1
    from auth.users u
    join public.lr_suite_perfiles p on p.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and (p.rol = 'superadmin' or p.modulos && p_modulos)
  );
$modulos$;

comment on function public.lr_suite_tiene_modulo(text[]) is
  'Como la de arriba, pero basta tener uno de la lista: para lo que es de dos módulos a la vez.';

revoke execute on function public.lr_suite_tiene_modulo(text[]) from PUBLIC, anon;
grant execute on function public.lr_suite_tiene_modulo(text[]) to authenticated, service_role;

-- lr_suite_private_data es una tabla de clave y valor que comparten seis módulos: la clave dice de
-- quién es cada fila. Vive aquí, y no en el archivo de la tabla, porque ese archivo está en dos
-- sitios (security-hardening-2026-09.sql y proyecto-nuevo-2026-09.sql) y un mapa de permisos
-- escrito dos veces es un mapa que algún día dirá dos cosas distintas.
--
-- Devuelve una lista porque hay filas que dos pantallas necesitan de verdad, y null para la clave
-- que no es de ningún módulo: entonces la política se queda con la puerta a secas. Eso último es a
-- propósito, para que una clave que no esté en esta lista siga funcionando como hasta hoy en vez de
-- quedarse sin dueño y sin acceso.
create or replace function public.lr_suite_private_data_modulos(p_clave text)
returns text[]
language sql
immutable
set search_path = ''
as $clave$
  select case
    -- Pérdidas y Ganancias: la hoja, sus fuentes, la plantilla de indicadores comerciales que se
    -- sube en Excel y lo que sincroniza Meta Ads hacia el estado de resultados.
    when p_clave in ('financial', 'financial-sources', 'commercial-indicators', 'meta-ads')
      then array['financial']
    when p_clave = 'ads' then array['ads']
    -- Los informes de palabras clave son de su módulo y además entran en el modelo de Pérdidas y
    -- Ganancias (la inversión y las conversiones de Google del mes), así que los ven los dos.
    when p_clave = 'keywords' or p_clave like 'keywords:%' or p_clave like 'keywords-%'
      then array['keywords', 'financial']
    -- Lo mismo con los informes de Nexus: son del panel de Gasto y son la inversión del mes en
    -- Pérdidas y Ganancias. Acotarlos a «gasto» dejaba el informe financiero sin esas cifras y sin
    -- un error que lo explicara.
    when p_clave like 'gasto-%' then array['gasto', 'financial']
    when p_clave like 'clientes-%' or p_clave like 'cliente-ingreso:%' then array['clientes']
    -- El CRM: sus plantillas, sus rubros, y las cotizaciones con la inversión del mes. Esa
    -- inversión parece de Pérdidas y Ganancias por el nombre, pero quien la lee y la escribe es la
    -- pantalla de cotizaciones del CRM (acrm-cotizaciones.js y los KPIs de leads).
    when p_clave like 'acrm-%' or p_clave in ('quote-investments', 'quotes') then array['prospeccion']
    else null
  end;
$clave$;

comment on function public.lr_suite_private_data_modulos(text) is
  'De qué módulos es cada clave de lr_suite_private_data; null si no es de ninguno y basta la puerta.';

revoke execute on function public.lr_suite_private_data_modulos(text) from PUBLIC, anon;
grant execute on function public.lr_suite_private_data_modulos(text) to authenticated, service_role;

-- is_lr_superadmin() nació en src/modules/control-roas/BBDD/superadmin.sql y era un alias de la
-- puerta de la Suite, así que devolvía true para las dos cuentas. Queda apuntando al rol de verdad:
-- dos funciones con ese nombre contestando cosas distintas es una trampa.
create or replace function public.is_lr_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $alias$
  select public.lr_suite_es_superadmin();
$alias$;

revoke execute on function public.is_lr_superadmin() from PUBLIC, anon;
grant execute on function public.is_lr_superadmin() to authenticated, service_role;

-- Los nombres y el orden de las personas los necesita toda la Suite: el responsable de un
-- pendiente, los filtros del tablero, el correo diario. El rol y los módulos de otra persona, no.
-- Por eso el directorio va por función y devuelve solo esas tres columnas, mientras la tabla deja
-- leer la fila propia (y todas, al superadmin).
create or replace function public.lr_suite_directorio()
returns table (email text, nombre text, orden integer)
language sql
stable
security definer
set search_path = ''
as $directorio$
  select p.email, p.nombre, p.orden
  from public.lr_suite_perfiles p
  where public.is_lr_suite_pending_user()
  order by p.orden, p.email;
$directorio$;

revoke all on function public.lr_suite_directorio() from PUBLIC, anon;
grant execute on function public.lr_suite_directorio() to authenticated;

-- Quedarse sin superadmin dejaría la tabla sin quien la administre y la Suite sin quien dé de alta
-- a nadie. Un trigger de restricción lo impide, también si el UPDATE o el DELETE llega desde el
-- editor de Supabase.
create or replace function public.lr_suite_perfiles_guardar_superadmin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $guardar$
begin
  if not exists (select 1 from public.lr_suite_perfiles where rol = 'superadmin') then
    raise exception 'LR Suite se queda sin superadmin: no se puede degradar ni borrar la última cuenta con ese rol';
  end if;
  return null;
end;
$guardar$;

drop trigger if exists lr_suite_perfiles_guardar_superadmin on public.lr_suite_perfiles;
create constraint trigger lr_suite_perfiles_guardar_superadmin
  after update or delete on public.lr_suite_perfiles
  deferrable initially immediate
  for each row execute function public.lr_suite_perfiles_guardar_superadmin();

alter table public.lr_suite_perfiles enable row level security;
revoke all on public.lr_suite_perfiles from anon;
grant select, insert, update, delete on public.lr_suite_perfiles to authenticated;

-- Cada uno lee su propia fila; el superadmin lee todas. Lo que protege de verdad los permisos es
-- esto y no la pantalla: con la clave anónima, que es pública por diseño, cualquiera podría pedir
-- la tabla entera.
drop policy if exists lr_suite_perfiles_lectura on public.lr_suite_perfiles;
create policy lr_suite_perfiles_lectura on public.lr_suite_perfiles
  for select to authenticated
  using (
    email = lower(auth.jwt() ->> 'email')
    or (select public.lr_suite_es_superadmin())
  );

-- Y solo el superadmin escribe: el rol y los módulos de cualquier fila, la propia incluida.
drop policy if exists lr_suite_perfiles_escritura on public.lr_suite_perfiles;
create policy lr_suite_perfiles_escritura on public.lr_suite_perfiles
  for all to authenticated
  using ((select public.lr_suite_es_superadmin()))
  with check ((select public.lr_suite_es_superadmin()));

commit;

notify pgrst, 'reload schema';
