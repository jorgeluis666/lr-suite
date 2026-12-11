-- Los permisos por módulo dejan de ser una decisión de pantalla y pasan a las políticas RLS.
--
-- ── El agujero que cierra ───────────────────────────────────────────────────────────────────────
-- public.lr_suite_perfiles.modulos decide desde el 10-12-2026 qué ve cada persona en la barra
-- lateral. La base no preguntaba por esa columna: la puerta de toda la Suite,
-- public.is_lr_suite_pending_user(), devuelve true para cualquier cuenta con fila y correo
-- confirmado, y las políticas RLS y las funciones de cada módulo preguntaban solo por ella. Con la
-- clave anónima —que es pública por diseño— una cuenta con modulos = '{tasks}', o incluso con
-- '{}', podía pedirle a PostgREST los datos de Pérdidas y Ganancias, del CRM, de Cobranzas o de
-- cualquier módulo que no tuviera marcado, y borrar leads. El permiso decidía lo que se dibuja, no
-- lo que se puede pedir.
--
-- ── Cómo lo cierra ──────────────────────────────────────────────────────────────────────────────
-- src/modules/usuarios-claves/BBDD/perfiles.sql (= supabase/migrations/20261210090000_perfiles_
-- permisos.sql) añade la segunda llave: public.lr_suite_tiene_modulo(id), que lee `modulos` de la
-- fila de auth.uid() y devuelve true siempre para el superadmin. **Ese archivo se aplica antes que
-- este**; es idempotente, así que volver a aplicarlo es lo normal.
--
-- Aquí se pasa lo que ya está vivo a preguntar también por ella. Las políticas no se reescriben a
-- mano una por una: se leen del catálogo y se les añade el conjunto `and
-- lr_suite_tiene_modulo('<id>')`. Las funciones security definer, igual: se saca su definición con
-- pg_get_functiondef() y se envuelve la llamada a la puerta. Es el mismo recurso que ya usa
-- src/modules/prospeccion/BBDD/prospeccion-contactos-equipo-unificados.sql, y tiene dos ventajas
-- sobre copiar aquí cuarenta cuerpos de función: no puede quedar desfasado respecto a lo que de
-- verdad hay en la base, y es idempotente (si la definición ya menciona lr_suite_tiene_modulo, se
-- salta). Lo que sí se escribe explícito es lo que no cabe en una regla uniforme: la tabla de clave
-- y valor que comparten seis módulos, la lista de correos de las alertas y la puerta propia del
-- CRM.
--
-- Los archivos de BBDD de cada módulo —los que se vuelven a ejecutar a mano al reinstalar— quedan
-- en este mismo commit diciendo lo mismo: crean sus políticas y sus funciones ya con la segunda
-- llave. Si solo estuviera aquí, reinstalar un módulo devolvería sus políticas a la puerta a secas
-- y nadie se enteraría hasta meses después.
--
-- ── Lo que se queda con la puerta a secas, y por qué ────────────────────────────────────────────
-- Recortar estas cosas por módulo dejaría a alguien sin poder trabajar, y ninguna es de un módulo:
--
--   · **Los pendientes compartidos** (lr_suite_pending_state, _history, _backups y el canal
--     Realtime lr-suite-pending-live). La fila compartida no lleva solo las tareas: lleva
--     `presence` y `task_timer`, que son la presencia y el cronómetro de toda la Suite, y el canal
--     los reparte en vivo. Quien no tenga «tasks» marcado seguiría necesitando aparecer conectado.
--   · **public.lr_suite_perfiles** y public.lr_suite_directorio(). Son la puerta misma: cada quien
--     lee su fila (y el superadmin todas), y los nombres y el orden del equipo hacen falta en todas
--     las pantallas.
--   · **Los avisos push** (lr_suite_push_suscripciones). Son de la cuenta, no de un módulo: la
--     política ya exige usuario = auth.uid().
--   · **El Control de automatización** (lr_suite_automation_components, _runs,
--     lr_suite_automation_status(), run_lr_suite_automation()). No es un módulo de la barra —no
--     tiene id— y lo que enseña son los workflows de todos los módulos a la vez. Acotarlo pide
--     antes decidir de quién es; lo natural sería del superadmin, y eso es otro cambio.
--   · **public.lr_agente_tenant_actual()**. No es una puerta, es quien resuelve la identidad: para
--     la casa devuelve null («no eres un cliente, ves todo») y para un cliente su tenant. Si
--     pasara a pedir el módulo, quien no tenga «agentes» dejaría de resolver a null y caería al
--     camino de cliente, que es otra cosa y no más seguro.
--   · **Control ROAS** (workspaces, workspace_members, empresas, costos, registros_roas) y las
--     tablas que ya se protegen con is_workspace_editor()/is_lr_superadmin(). No pasan por la
--     puerta de la Suite, así que esto no les toca nada.
--
-- Comprobación: tests/usuarios-claves/permisos-modulo-sql.mjs, que levanta PGlite, aplica
-- perfiles.sql y este archivo sobre tablas y funciones con la misma forma que las de verdad, y
-- pregunta con la sesión de una cuenta a la que le falta un módulo.

begin;

-- Sin la segunda llave esto no se aplica a medias: pararía dejando unas políticas cambiadas y
-- otras no.
do $llaves$
begin
  if to_regprocedure('public.lr_suite_tiene_modulo(text)') is null
    or to_regprocedure('public.lr_suite_tiene_modulo(text[])') is null
    or to_regprocedure('public.lr_suite_private_data_modulos(text)') is null then
    raise exception
      'Falta public.lr_suite_tiene_modulo(text). Aplica antes supabase/migrations/20261210090000_perfiles_permisos.sql';
  end if;
end $llaves$;

-- ── 1. Las tablas de cada módulo ────────────────────────────────────────────────────────────────
-- Cada política de estas tablas pasa a pedir además el módulo. Se reconstruye tal cual estaba
-- —mismo nombre, mismo PERMISSIVE/RESTRICTIVE, mismo comando, mismos roles— con el conjunto
-- añadido al USING y al WITH CHECK que tuviera.
--
-- No están aquí las tablas del CRM que ya se protegen con public.lr_pros_usuario_habilitado()
-- (lr_acrm_*, lr_demo_*, lr_pros_colaboradores, lr_pros_contactos_propios, lr_pros_cargas_propias):
-- esa puerta se cambia una sola vez en el punto 4 y las cubre todas. Tampoco están las dos del
-- multicliente de Agentes, que van en el punto 6: sus políticas son un OR y añadir el módulo al
-- conjunto entero le quitaría a un cliente el acceso a su propia fila.
do $tablas$
declare
  v record;
  v_llave text;
begin
  for v in
    select m.tabla, m.modulos, p.policyname, p.permissive, p.cmd,
           array_to_string(p.roles, ', ') as roles, p.qual, p.with_check
    from (values
      -- Cobranzas
      ('lr_suite_cobranzas', array['cobranzas']),
      ('lr_suite_cobranzas_envios', array['cobranzas']),
      ('lr_suite_cobranzas_mensaje', array['cobranzas']),
      -- Agenda (el agente de WhatsApp y sus citas)
      -- Estas tres las lee también la bandeja de WhatsApp del CRM, que además apaga y enciende el
      -- bot desde lr_suite_agenda_config: acotarlas a «agenda» dejaba esa bandeja vacía, sin un
      -- error que lo explicara, a quien tuviera el CRM y no la Agenda.
      ('lr_suite_agenda_config', array['agenda', 'prospeccion']),
      ('lr_suite_agenda_conversaciones', array['agenda', 'prospeccion']),
      ('lr_suite_agenda_mensajes', array['agenda', 'prospeccion']),
      ('lr_suite_agenda_estandares', array['agenda']),
      ('lr_suite_agenda_conocimiento', array['agenda']),
      ('lr_suite_agenda_citas', array['agenda']),
      ('lr_suite_agenda_revisiones', array['agenda']),
      ('lr_suite_agenda_solicitudes', array['agenda']),
      ('lr_suite_agenda_log', array['agenda']),
      ('lr_suite_agenda_google', array['agenda']),
      ('lr_suite_agenda_criterio', array['agenda']),
      ('lr_suite_agenda_criterio_revisado', array['agenda']),
      -- CRM: lo que todavía pregunta por la puerta de la Suite y no por la del CRM
      ('lr_suite_prospectos', array['prospeccion']),
      ('lr_pros_barridos', array['prospeccion']),
      ('lr_pros_lotes', array['prospeccion']),
      ('lr_pros_empresas', array['prospeccion']),
      ('lr_pros_personas', array['prospeccion']),
      ('lr_pros_vinculos', array['prospeccion']),
      ('lr_pros_candidatos', array['prospeccion']),
      ('lr_pros_evidencias', array['prospeccion']),
      ('lr_pros_eventos', array['prospeccion']),
      ('mc_leads', array['prospeccion'])
    ) as m(tabla, modulos)
    join pg_policies p on p.schemaname = 'public' and p.tablename = m.tabla
    order by m.tabla, p.policyname, p.cmd
  loop
    -- Ya pasada: volver a aplicar este archivo no la envuelve dos veces.
    if coalesce(v.qual, '') like '%lr_suite_tiene_modulo%'
      or coalesce(v.with_check, '') like '%lr_suite_tiene_modulo%' then
      continue;
    end if;
    -- Un módulo, la llave simple; varios, la que mira si se solapan.
    v_llave := case when cardinality(v.modulos) = 1
      then 'public.lr_suite_tiene_modulo(' || quote_literal(v.modulos[1]) || ')'
      else 'public.lr_suite_tiene_modulo(' || quote_literal(v.modulos::text) || '::text[])' end;
    execute format('drop policy %I on public.%I', v.policyname, v.tabla);
    execute format(
      'create policy %I on public.%I as %s for %s to %s %s %s',
      v.policyname, v.tabla, v.permissive, v.cmd, v.roles,
      case when v.qual is null then ''
           else 'using (' || v.qual || ' and (select ' || v_llave || '))' end,
      case when v.with_check is null then ''
           else 'with check (' || v.with_check || ' and (select ' || v_llave || '))' end
    );
    raise notice 'política %.% pasa a pedir %', v.tabla, v.policyname, v.modulos;
  end loop;
end $tablas$;

-- ── 2. Las funciones de cada módulo ─────────────────────────────────────────────────────────────
-- Son security definer y se llaman con la clave anónima desde el navegador, así que la puerta la
-- llevan dentro. Se envuelve esa llamada en vez de reescribir el cuerpo: `not puerta()` pasa a ser
-- `not (puerta() and tiene_modulo('x'))`, que es lo que dicen ya los archivos de cada módulo.
--
-- La guarda de existencia —to_regprocedure('public.is_lr_suite_pending_user()')— no es una
-- comprobación de acceso sino un «¿está instalada la identidad?»: se aparta antes de sustituir y se
-- devuelve después, porque envolverla rompería la cadena que busca.
do $funciones$
declare
  v record;
  v_def text;
  v_nuevo text;
  v_marca constant text := '/*@@guarda@@*/';
  v_guarda constant text := 'to_regprocedure(''public.is_lr_suite_pending_user()'')';
  v_cuantas integer := 0;
begin
  for v in
    select m.modulos, p.oid::regprocedure::text as firma, p.oid as oid
    from (values
      ('sync_lr_suite_financial', array['financial']),
      ('sync_lr_suite_meta_ads', array['financial']),
      ('sync_lr_suite_ads', array['ads']),
      ('ads_image', array['ads']),
      ('ads_video', array['ads']),
      ('ads_video_chunk', array['ads']),
      ('list_lr_suite_keyword_files', array['keywords']),
      ('sync_lr_suite_clientes_carpetas', array['clientes']),
      ('lr_suite_gasto_set_presupuesto', array['gasto']),
      ('lr_suite_gasto_set_marca', array['gasto']),
      ('lr_suite_agenda_resumen', array['agenda']),
      ('lr_suite_agenda_chat', array['agenda']),
      -- Asignar una conversación se hace desde la Agenda y desde la bandeja del CRM.
      ('lr_suite_agenda_asignar', array['agenda', 'prospeccion']),
      ('lr_suite_agenda_criterio_revisar', array['agenda']),
      ('lr_suite_agente_uso_resumen', array['agentes']),
      ('lr_suite_agentes_panel', array['agentes']),
      ('lr_suite_agente_ficha', array['agentes']),
      ('lr_suite_agente_guardar', array['agentes']),
      ('lr_suite_agente_recurso_op', array['agentes']),
      ('lr_suite_agente_borrar', array['agentes']),
      ('lr_suite_agente_encender', array['agentes']),
      ('lr_agente_alta_cliente', array['agentes']),
      ('lr_agente_rotar_token', array['agentes']),
      ('lr_pros_barrido_estado', array['prospeccion']),
      ('lr_pros_barrido_avanzar', array['prospeccion']),
      ('lr_pros_importar', array['prospeccion']),
      ('lr_pros_revisar', array['prospeccion']),
      ('lr_pros_promover', array['prospeccion']),
      ('lr_pros_confirmar_responsable', array['prospeccion']),
      ('lr_pros_registrar_linkedin_peru', array['prospeccion']),
      ('lr_acrm_lead_borrar', array['prospeccion'])
    ) as m(nombre, modulos)
    join pg_proc p on p.proname = m.nombre
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'lr_suite_internal')
    order by 2
  loop
    v_def := pg_get_functiondef(v.oid);
    if v_def like '%lr_suite_tiene_modulo%' then
      continue;
    end if;
    -- Si una función dejó de preguntar por la puerta, algo cambió debajo: mejor parar que envolver
    -- a ciegas lo que ya no está.
    if position('public.is_lr_suite_pending_user()' in v_def) = 0 then
      raise exception
        'La función % ya no pregunta por public.is_lr_suite_pending_user(): revísala antes de acotarla por módulo',
        v.firma;
    end if;
    v_nuevo := replace(v_def, v_guarda, v_marca);
    v_nuevo := replace(
      v_nuevo,
      'public.is_lr_suite_pending_user()',
      '(public.is_lr_suite_pending_user() and ' || case when cardinality(v.modulos) = 1
        then 'public.lr_suite_tiene_modulo(' || quote_literal(v.modulos[1]) || ')'
        else 'public.lr_suite_tiene_modulo(' || quote_literal(v.modulos::text) || '::text[])' end || ')'
    );
    v_nuevo := replace(v_nuevo, v_marca, v_guarda);
    execute v_nuevo;
    v_cuantas := v_cuantas + 1;
    raise notice 'función % pasa a pedir %', v.firma, v.modulos;
  end loop;
  raise notice '% funciones acotadas por módulo', v_cuantas;
end $funciones$;

-- Las que están en el mapa y no existen en esta base: en el proyecto de la agencia están todas,
-- pero en una instalación nueva los archivos de BBDD de cada módulo se ejecutan a mano y puede que
-- este archivo llegue antes. Se avisa en vez de parar; esos archivos ya crean sus funciones con la
-- segunda llave puesta.
do $faltan$
declare
  v_nombre text;
begin
  for v_nombre in
    select nombre from (values
      ('sync_lr_suite_financial'), ('sync_lr_suite_meta_ads'), ('sync_lr_suite_ads'),
      ('ads_image'), ('ads_video'), ('ads_video_chunk'), ('list_lr_suite_keyword_files'),
      ('sync_lr_suite_clientes_carpetas'), ('lr_suite_gasto_set_presupuesto'),
      ('lr_suite_gasto_set_marca'), ('lr_suite_agenda_resumen'), ('lr_suite_agenda_chat'),
      ('lr_suite_agenda_asignar'), ('lr_suite_agenda_criterio_revisar'),
      ('lr_suite_agente_uso_resumen'), ('lr_suite_agentes_panel'), ('lr_suite_agente_ficha'),
      ('lr_suite_agente_guardar'), ('lr_suite_agente_recurso_op'), ('lr_suite_agente_borrar'),
      ('lr_suite_agente_encender'), ('lr_agente_alta_cliente'), ('lr_agente_rotar_token'),
      ('lr_pros_barrido_estado'), ('lr_pros_barrido_avanzar'), ('lr_pros_importar'),
      ('lr_pros_revisar'), ('lr_pros_promover'), ('lr_pros_confirmar_responsable'),
      ('lr_pros_registrar_linkedin_peru'), ('lr_acrm_lead_borrar')
    ) as m(nombre)
    where not exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.proname = m.nombre and n.nspname in ('public', 'lr_suite_internal')
    )
  loop
    raise notice 'no está instalada en esta base: %()', v_nombre;
  end loop;
end $faltan$;

-- ── 3. lr_suite_private_data: una tabla, seis módulos ───────────────────────────────────────────
-- Es la tabla de clave y valor donde viven los datos comerciales privados: la hoja de Pérdidas y
-- Ganancias y sus indicadores, las cotizaciones y la inversión del mes, el corte de Anuncios, el
-- estado de Palabras Clave, las alertas de gasto, las carpetas y las fichas de Clientes y las
-- plantillas del CRM. No es de un módulo: la fila lo es, y lo dice su clave.
-- public.lr_suite_private_data_modulos() es ese mapa, y vive en perfiles.sql porque las políticas de
-- esta tabla se crean en dos archivos distintos y un mapa escrito dos veces acaba diciendo dos
-- cosas.
--
-- Una clave que no esté en el mapa devuelve null y se queda con la puerta a secas: así una fila que
-- no hayamos visto sigue funcionando como hasta hoy en vez de quedarse sin dueño.
drop policy if exists "lr suite users can read private data" on public.lr_suite_private_data;
drop policy if exists "lr suite users can insert private data" on public.lr_suite_private_data;
drop policy if exists "lr suite users can update private data" on public.lr_suite_private_data;

create policy "lr suite users can read private data"
  on public.lr_suite_private_data for select to authenticated
  using (
    public.is_lr_suite_pending_user()
    and (
      public.lr_suite_private_data_modulos(key) is null
      or public.lr_suite_tiene_modulo(public.lr_suite_private_data_modulos(key))
    )
  );

create policy "lr suite users can insert private data"
  on public.lr_suite_private_data for insert to authenticated
  with check (
    public.is_lr_suite_pending_user()
    and (
      public.lr_suite_private_data_modulos(key) is null
      or public.lr_suite_tiene_modulo(public.lr_suite_private_data_modulos(key))
    )
  );

create policy "lr suite users can update private data"
  on public.lr_suite_private_data for update to authenticated
  using (
    public.is_lr_suite_pending_user()
    and (
      public.lr_suite_private_data_modulos(key) is null
      or public.lr_suite_tiene_modulo(public.lr_suite_private_data_modulos(key))
    )
  )
  with check (
    public.is_lr_suite_pending_user()
    and (
      public.lr_suite_private_data_modulos(key) is null
      or public.lr_suite_tiene_modulo(public.lr_suite_private_data_modulos(key))
    )
  );

-- ── 4. La puerta propia del CRM ─────────────────────────────────────────────────────────────────
-- public.lr_pros_usuario_habilitado() es la segunda lista del CRM: quien está activo en
-- lr_pros_colaboradores con el correo confirmado. La usan las políticas de lr_acrm_*, lr_demo_* y
-- los contactos propios, y veintitrés migraciones más. Cambiarla una vez acota todo eso de golpe,
-- y es más correcto que acotar tabla por tabla: estar en el equipo del CRM no es tener el módulo
-- marcado. El cuerpo es el mismo que en
-- src/modules/prospeccion/BBDD/prospeccion-contactos-equipo-unificados.sql, que es su único sitio.
do $puerta_crm$
begin
  if to_regprocedure('public.lr_pros_usuario_habilitado()') is null then
    raise notice 'no está instalado el CRM en esta base: se omite lr_pros_usuario_habilitado()';
    return;
  end if;
  execute $fn$
    create or replace function public.lr_pros_usuario_habilitado()
    returns boolean language sql stable security definer
    set search_path to 'pg_catalog','public','auth'
    as $cuerpo$
      select exists (
        select 1 from public.lr_pros_colaboradores m
        join auth.users u on u.id = m.usuario_id
        where m.usuario_id = (select auth.uid()) and m.activo
          and u.email_confirmed_at is not null
      ) and public.lr_suite_tiene_modulo('prospeccion');
    $cuerpo$
  $fn$;
  execute 'revoke all on function public.lr_pros_usuario_habilitado() from PUBLIC, anon';
  execute 'grant execute on function public.lr_pros_usuario_habilitado() to authenticated';
end $puerta_crm$;

-- ── 5. La lista de correos de las alertas de gasto ──────────────────────────────────────────────
-- lr_suite_notificaciones está pensada para más de un aviso: la fila la identifica un `id`, y hoy
-- el único es 'alertas-gasto', que es lo que edita la ruedita del panel de Notificaciones. Se acota
-- por fila y no la tabla entera, para que el día que haya otro aviso no se quede escondido detrás
-- del módulo de Gasto sin que nadie lo note.
do $notificaciones$
begin
  if to_regclass('public.lr_suite_notificaciones') is null then
    raise notice 'no existe public.lr_suite_notificaciones: se omite';
    return;
  end if;
  execute 'drop policy if exists "notificaciones lee" on public.lr_suite_notificaciones';
  execute 'drop policy if exists "notificaciones inserta" on public.lr_suite_notificaciones';
  execute 'drop policy if exists "notificaciones actualiza" on public.lr_suite_notificaciones';
  execute $p$
    create policy "notificaciones lee" on public.lr_suite_notificaciones
      for select to authenticated
      using (
        public.is_lr_suite_pending_user()
        and (id <> 'alertas-gasto' or (select public.lr_suite_tiene_modulo('gasto')))
      )
  $p$;
  execute $p$
    create policy "notificaciones inserta" on public.lr_suite_notificaciones
      for insert to authenticated
      with check (
        public.is_lr_suite_pending_user()
        and (id <> 'alertas-gasto' or (select public.lr_suite_tiene_modulo('gasto')))
      )
  $p$;
  execute $p$
    create policy "notificaciones actualiza" on public.lr_suite_notificaciones
      for update to authenticated
      using (
        public.is_lr_suite_pending_user()
        and (id <> 'alertas-gasto' or (select public.lr_suite_tiene_modulo('gasto')))
      )
      with check (
        public.is_lr_suite_pending_user()
        and (id <> 'alertas-gasto' or (select public.lr_suite_tiene_modulo('gasto')))
      )
  $p$;
end $notificaciones$;

-- ── 6. El multicliente de Agentes IA ────────────────────────────────────────────────────────────
-- «Lima Retail lo ve todo, o el cliente ve lo suyo»: las dos políticas son un OR, así que el
-- módulo entra en la primera rama y no en el conjunto. Si se añadiera al final —`(casa or cliente)
-- and tiene_modulo('agentes')`— un cliente dejaría de ver su propia fila, porque un cliente no
-- tiene fila en lr_suite_perfiles y por tanto no tiene ningún módulo.
do $multicliente$
begin
  if to_regclass('public.lr_agente_tenants') is null then
    raise notice 'no está instalado el multicliente de Agentes: se omite';
    return;
  end if;
  execute 'drop policy if exists "tenants lee" on public.lr_agente_tenants';
  execute $p$
    create policy "tenants lee" on public.lr_agente_tenants for select to authenticated
      using (
        (public.is_lr_suite_pending_user() and (select public.lr_suite_tiene_modulo('agentes')))
        or id = public.lr_agente_tenant_actual()
      )
  $p$;
  execute 'drop policy if exists "miembros lee" on public.lr_agente_miembros';
  execute $p$
    create policy "miembros lee" on public.lr_agente_miembros for select to authenticated
      using (
        (public.is_lr_suite_pending_user() and (select public.lr_suite_tiene_modulo('agentes')))
        or tenant_id = public.lr_agente_tenant_actual()
      )
  $p$;
end $multicliente$;

commit;

notify pgrst, 'reload schema';

-- Para ver qué quedó, en el campo «comprobación» del workflow «Aplicar una migración»:
--   select tablename, policyname from pg_policies
--    where schemaname = 'public' and (qual like '%tiene_modulo%' or with_check like '%tiene_modulo%')
--    order by tablename, policyname;
