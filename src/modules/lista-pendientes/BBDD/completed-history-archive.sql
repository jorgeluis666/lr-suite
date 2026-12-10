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


create table if not exists public.lr_suite_pending_history (
  record_id text primary key,
  app_id text not null,
  completed_at timestamptz not null,
  payload jsonb not null,
  archived_at timestamptz not null default now()
);

create index if not exists lr_suite_pending_history_app_completed_idx
  on public.lr_suite_pending_history(app_id, completed_at desc);

alter table public.lr_suite_pending_history enable row level security;

drop policy if exists "allowed users can read pending history" on public.lr_suite_pending_history;
drop policy if exists "allowed users can insert pending history" on public.lr_suite_pending_history;

create policy "allowed users can read pending history"
  on public.lr_suite_pending_history for select
  using (
    app_id = 'lr-suite-pending'
    and public.is_lr_suite_pending_user()
  );

create policy "allowed users can insert pending history"
  on public.lr_suite_pending_history for insert
  with check (
    app_id = 'lr-suite-pending'
    and public.is_lr_suite_pending_user()
  );

do $$
begin
  begin
    alter publication supabase_realtime add table public.lr_suite_pending_history;
  exception
    when duplicate_object then null;
  end;
end $$;

-- Initial recovery: preserve any history still present in the shared snapshot.
-- The dynamic statement keeps this migration valid if the snapshot table has
-- not been installed yet.
do $$
begin
  if to_regclass('public.lr_suite_pending_state') is not null then
    execute $recovery$
      insert into public.lr_suite_pending_history (record_id, app_id, completed_at, payload)
      select
        coalesce(
          item->>'completedRecordId',
          concat(
            'recovered-',
            coalesce(item->>'id', 'task'),
            '-',
            md5(item::text)
          )
        ),
        state.app_id,
        coalesce((item->>'completedAt')::timestamptz, state.updated_at),
        item
      from public.lr_suite_pending_state state
      cross join lateral jsonb_array_elements(state.completed_tasks) item
      where state.app_id = 'lr-suite-pending'
      on conflict (record_id) do nothing
    $recovery$;
  end if;
end $$;
