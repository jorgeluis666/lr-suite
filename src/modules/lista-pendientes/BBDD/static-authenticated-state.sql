-- Identidad: la define src/modules/usuarios-claves/BBDD/perfiles.sql, que la saca de la tabla de
-- perfiles en vez de llevar los correos de la casa escritos dentro. Este archivo ya no la
-- redefine: volver a ejecutarlo devolvía la puerta a los dos correos de siempre y deshacía los
-- roles y los permisos por módulo sin que nada avisara.
do $identidad$
begin
  if to_regprocedure('public.is_lr_suite_pending_user()') is null then
    raise exception 'Falta public.is_lr_suite_pending_user(). Ejecuta antes src/modules/usuarios-claves/BBDD/perfiles.sql';
  end if;
end $identidad$;


create table if not exists public.lr_suite_pending_state (
  app_id text primary key,
  tasks jsonb not null default '[]'::jsonb,
  completed_tasks jsonb not null default '[]'::jsonb,
  task_timer jsonb not null default '{"activeTaskId": null, "activeUserKey": null, "activeUserName": null, "activeById": {}, "activeByKey": {}, "dailyById": {}, "dailyByUser": {}, "startedAt": null, "elapsedById": {}}'::jsonb,
  presence jsonb not null default '{}'::jsonb,
  source_id text,
  actor_name text,
  state_version bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.lr_suite_pending_state
  add column if not exists actor_name text;

alter table public.lr_suite_pending_state
  add column if not exists state_version bigint not null default 0;

alter table public.lr_suite_pending_state enable row level security;

drop policy if exists "allowed users can read pending state" on public.lr_suite_pending_state;
drop policy if exists "allowed users can insert pending state" on public.lr_suite_pending_state;
drop policy if exists "allowed users can update pending state" on public.lr_suite_pending_state;

create policy "allowed users can read pending state"
  on public.lr_suite_pending_state for select
  using (
    app_id = 'lr-suite-pending'
    and public.is_lr_suite_pending_user()
  );

create policy "allowed users can insert pending state"
  on public.lr_suite_pending_state for insert
  with check (
    app_id = 'lr-suite-pending'
    and public.is_lr_suite_pending_user()
  );

create policy "allowed users can update pending state"
  on public.lr_suite_pending_state for update
  using (
    app_id = 'lr-suite-pending'
    and public.is_lr_suite_pending_user()
  )
  with check (
    app_id = 'lr-suite-pending'
    and public.is_lr_suite_pending_user()
  );

insert into public.lr_suite_pending_state (app_id)
values ('lr-suite-pending')
on conflict (app_id) do nothing;

do $$
begin
  begin
    alter publication supabase_realtime add table public.lr_suite_pending_state;
  exception
    when duplicate_object then null;
  end;
end $$;
