-- El plan de cada cliente y sus topes: lo que el freno de gasto mira antes de contestar.
--
-- ⚠️ ESTE ARCHIVO NO SE APLICA AL PROYECTO DE LA AGENCIA. ⚠️ Ver la cabecera de 00-portero.sql.
--
-- ── Qué hace y qué NO hace ─────────────────────────────────────────────────
-- Añade seis columnas a `lr_agente_tenants` y deja los permisos como ya estaban: `authenticated`
-- solo lee. El cliente ve su plan y sus topes —los necesita para entender qué compró— y no puede
-- tocar ni uno. Activar un plan es cosa del servidor, que corre como `service_role`.
--
-- Esto no cobra nada ni activa nada: solo deja dónde anotarlo.
--
-- ── Por qué `plan_activo` y no `activo` ────────────────────────────────────
-- `activo` YA EXISTE en esta tabla desde `20261209093000_agente_multicliente.sql`, con
-- `not null default true`, y significa otra cosa: «esta cuenta está habilitada». Lima Retail lo
-- tiene en true desde el primer día.
--
-- Reutilizarlo para «el plan está pagado» habría tenido dos efectos, y el segundo es grave: toda
-- cuenta que ya existe pasaría a parecer un plan pagado, y el panel le habilitaría conectar su
-- número sin haber cobrado nada. Son dos preguntas distintas —¿la cuenta está habilitada? ¿el plan
-- está al día?— y meterlas en la misma columna significa no poder volver a separarlas.
--
-- Así que son dos, y para usar el producto hacen falta las dos: una cuenta suspendida por Lima
-- Retail no trabaja aunque haya pagado, y una que no ha pagado no trabaja aunque esté habilitada.
--
-- ── Por qué el permiso y no solo la política ───────────────────────────────
-- La protección de verdad aquí es que `authenticated` **no tiene UPDATE** sobre la tabla. Una
-- política de UPDATE no habría bastado nunca: RLS filtra filas, no columnas, así que una política
-- que dejara al cliente cambiar «su» fila le dejaría cambiar `plan_activo` y `limite_leads` en esa
-- misma fila. Es decir, regalarse el plan Escala con una llamada desde el navegador.
--
-- El día que haga falta que el cliente cambie algo suyo —el nombre del negocio, por ejemplo—, el
-- UPDATE se concede **por columnas**: `grant update (nombre) on public.lr_agente_tenants to
-- authenticated`, y nunca a secas. Por eso al final hay una guarda que se niega a terminar si
-- alguien concede insert, update o delete a secas.
--
-- Se ejecuta DESPUÉS de 20-cuentas.sql.
begin;

do $planes$
begin
  if to_regclass('public.lr_agente_tenants') is null then
    raise exception 'Falta public.lr_agente_tenants. Ejecuta antes los pasos de producto/BBDD/INSTALAR.md';
  end if;

  -- `if not exists` en cada una: esto se puede correr dos veces sin romper nada, y `activo` no se
  -- toca —ni se redefine ni se le cambia el valor a nadie—, que es lo que pedía respetarla.
  execute $sql$
    alter table public.lr_agente_tenants
      add column if not exists plan             text        not null default 'sin_plan',
      add column if not exists plan_activo      boolean     not null default false,
      add column if not exists limite_leads     integer     not null default 0,
      add column if not exists limite_tokens    bigint      not null default 0,
      add column if not exists vigente_hasta    timestamptz,
      add column if not exists numero_conectado boolean     not null default false
  $sql$;
end $planes$;

-- Para quien abra la tabla en el panel de Supabase dentro de seis meses y no tenga este archivo
-- delante. Cuestan nada y evitan la pregunta.
comment on column public.lr_agente_tenants.plan is
  'Clave del plan contratado: sin_plan, emprendedor, negocio o escala. Los precios y los topes que ve el cliente están en lr-config.js del repositorio del producto, y tienen que coincidir con limite_leads y limite_tokens de esta fila.';
comment on column public.lr_agente_tenants.plan_activo is
  'El plan está pagado y al día. Lo pone el servidor al confirmarse el pago, nunca el navegador. Distinto de activo, que dice si la cuenta está habilitada: para trabajar hacen falta las dos.';
comment on column public.lr_agente_tenants.activo is
  'La cuenta está habilitada por Lima Retail. No dice nada sobre el pago: eso es plan_activo.';
comment on column public.lr_agente_tenants.limite_leads is
  'Leads nuevos al mes antes de que el freno corte. 0 significa cortar siempre.';
comment on column public.lr_agente_tenants.limite_tokens is
  'Tokens al mes antes de que el freno corte. 0 significa cortar siempre.';
comment on column public.lr_agente_tenants.vigente_hasta is
  'Hasta cuándo vale el plan. Nulo es sin caducidad. Un plan vencido no está al día aunque plan_activo diga true, y la app lo trata así.';
comment on column public.lr_agente_tenants.numero_conectado is
  'Si el cliente ya conectó su número. Vive aquí y no se deduce de lr_agente_numeros porque esa tabla guarda el token y está cerrada al cliente: sin esta columna el panel no puede saber si ya terminó ese paso.';

-- Dos incoherencias que la base no debe poder guardar, porque las dos acaban igual —un cliente que
-- paga y no puede usar nada— y ninguna daría error en su momento.
alter table public.lr_agente_tenants drop constraint if exists lr_agente_tenants_plan_valido;
alter table public.lr_agente_tenants add constraint lr_agente_tenants_plan_valido
  check (plan in ('sin_plan', 'emprendedor', 'negocio', 'escala'));

alter table public.lr_agente_tenants drop constraint if exists lr_agente_tenants_plan_coherente;
alter table public.lr_agente_tenants add constraint lr_agente_tenants_plan_coherente
  check (
    not plan_activo
    or (plan <> 'sin_plan' and limite_leads > 0 and limite_tokens > 0)
  );

-- Los permisos, otra vez y a propósito. 20-cuentas.sql ya los deja así; repetirlo aquí es lo que
-- hace que este archivo sea seguro de correr solo, sin depender de que el otro se ejecutara antes
-- ni de que nadie haya tocado nada por el panel desde entonces.
revoke insert, update, delete, truncate on public.lr_agente_tenants from anon, authenticated;
grant select on public.lr_agente_tenants to authenticated;

-- Y la comprobación. Igual que en 20-cuentas.sql: corre contra la base de verdad, así que si
-- alguien concede escritura sobre esta tabla, este archivo se niega a terminar la próxima vez.
do $comprobar$
declare
  v_escrituras text;
  v_faltan     text;
begin
  select string_agg(distinct privilege_type, ', ')
    into v_escrituras
    from information_schema.role_table_grants
   where table_schema = 'public'
     and table_name = 'lr_agente_tenants'
     and grantee in ('anon', 'authenticated')
     and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');

  if v_escrituras is not null then
    raise exception
      'lr_agente_tenants tiene permisos de escritura para anon/authenticated (%): con eso un cliente se pone plan_activo = true y el plan que quiera desde el navegador. Si hace falta que edite algo suyo, concede UPDATE por columnas, nunca a secas.',
      v_escrituras;
  end if;

  if not exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'lr_agente_tenants'
       and grantee = 'authenticated' and privilege_type = 'SELECT'
  ) then
    raise exception 'authenticated no puede leer lr_agente_tenants: el panel no podría saber qué plan tiene nadie.';
  end if;

  select string_agg(c, ', ')
    into v_faltan
    from unnest(array['plan', 'plan_activo', 'limite_leads', 'limite_tokens', 'vigente_hasta', 'numero_conectado']) as c
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'lr_agente_tenants' and column_name = c
   );

  if v_faltan is not null then
    raise exception 'Faltan columnas en lr_agente_tenants: %', v_faltan;
  end if;

  raise notice 'lr_agente_tenants lista: seis columnas de plan, lectura para authenticated y ninguna escritura.';
end $comprobar$;

commit;
