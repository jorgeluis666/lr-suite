alter table public.workspace_members
drop constraint if exists workspace_members_rol_check;

alter table public.workspace_members
add constraint workspace_members_rol_check
check (rol in ('superadmin', 'owner', 'admin', 'editor', 'viewer'));

-- Superadmin es una sola cuenta, y quien lo dice es
-- src/modules/usuarios-claves/BBDD/perfiles.sql. Antes este archivo promovía a las dos cuentas de
-- la casa y redefinía la puerta de la Suite con los dos correos escritos dentro: volver a
-- ejecutarlo deshacía en silencio los roles y los permisos por módulo de «Usuarios y Claves».
-- Ahora solo deja activa en el workspace a la gente que ya está en la Suite, y el rol lo trae su
-- perfil.
-- Los roles de workspace_members no son los de la Suite: aquí «usuario» es «editor».
update public.workspace_members m
set rol = case when p.rol = 'superadmin' then 'superadmin' else 'editor' end,
    estado = 'activo'
from public.lr_suite_perfiles p
where p.email = lower(m.email);

-- La puerta de la Suite (is_lr_suite_pending_user) y el rol (is_lr_superadmin) los define
-- perfiles.sql, que lee la tabla de perfiles en vez de llevar los correos escritos dentro. Si
-- faltan, ejecutar ese archivo antes que este.
do $requisitos$
begin
  if to_regprocedure('public.is_lr_superadmin()') is null then
    raise exception 'Falta public.is_lr_superadmin(). Ejecuta antes src/modules/usuarios-claves/BBDD/perfiles.sql';
  end if;
end $requisitos$;

drop policy if exists "superadmins can read all workspaces" on public.workspaces;
create policy "superadmins can read all workspaces"
on public.workspaces
for select
using (public.is_lr_superadmin());

drop policy if exists "superadmins can manage all workspace members" on public.workspace_members;
create policy "superadmins can manage all workspace members"
on public.workspace_members
for all
using (public.is_lr_superadmin())
with check (public.is_lr_superadmin());
