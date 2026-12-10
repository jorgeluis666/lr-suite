-- Dar de alta a un cliente sin que su token pase por ningún archivo.
--
-- Hasta aquí el multicliente estaba construido pero no se podía usar: dar de alta a un cliente era
-- insertar filas a mano con su token de WhatsApp dentro, y las dos formas de hacerlo a mano están
-- prohibidas por razones distintas y las dos buenas. Una migración no puede llevar el token porque
-- el repositorio es público. Y el SQL no se pega en el editor de Supabase, porque si el editor
-- ejecuta solo lo seleccionado falla en silencio.
--
-- Hay un tercer camino que parece la salida y es el peor: el campo de comprobación del workflow
-- «Aplicar una migración» acepta SQL escrito a mano, y los parámetros de un workflow quedan en el
-- historial de ejecuciones de Actions, que en un repositorio público lo ve cualquiera. Meter el
-- token ahí es publicarlo.
--
-- Así que el token viaja una sola vez, del navegador a la base, y lo escribe esta función. En el
-- archivo no hay ningún secreto: hay una puerta.
--
-- Quién puede abrirla: `is_lr_suite_pending_user()`, la misma lista de dos correos que protege el
-- resto de la Suite. La comprobación va DENTRO y no en el `grant`, porque `authenticated` es
-- cualquiera con sesión y el día que un cliente tenga cuenta en el panel el `grant` dejará de
-- distinguir. La de dentro no.
--
-- Lo que esta función NO hace, y es deliberado: no crea el usuario del cliente. Deja al cliente
-- atendido —su número contesta, su guion es el suyo— pero sin nadie que pueda entrar a su panel.
-- Eso es correcto porque el panel del cliente es una fase posterior; mientras no exista, las
-- conversaciones las atiende el equipo de Lima Retail desde el suyo, que ve todos los clientes. El
-- correo del admin se guarda aquí para que la fase de las invitaciones no tenga que volver a
-- pedirlo.
--
-- En transacción, como las otras. Un cliente a medias —tenant sí, número no— es un cliente que no
-- recibe mensajes y que nadie ve roto.
BEGIN;

-- El correo de la persona que contrató. No crea usuario: es a quién habrá que invitar cuando exista
-- el panel del cliente, y a quién avisar del tope mientras no exista.
alter table public.lr_agente_tenants
  add column if not exists admin_email text not null default '';

comment on column public.lr_agente_tenants.admin_email is
  'Correo de la persona del cliente que contrató. Es un dato personal: en la baja se borra con el resto.';

-- ── El alta ────────────────────────────────────────────────────────────────
create or replace function public.lr_agente_alta_cliente(
  p_clave text,
  p_nombre text,
  p_phone_number_id text,
  p_waba_id text,
  p_numero text,
  p_token text,
  p_negocio_nombre text,
  p_negocio_servicios text,
  p_asesor_nombre text,
  p_cita_nombre text,
  p_admin_email text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $alta$
declare
  v_tenant uuid;
  v_duenio text;
begin
  -- 1. Quién llama. Antes que cualquier validación: a quien no es del equipo no se le cuenta
  -- siquiera si un número ya está dado de alta.
  if not public.is_lr_suite_pending_user() then
    raise exception 'Solo el equipo de Lima Retail puede dar de alta clientes.';
  end if;

  -- 2. El número repetido se contesta con una frase, no con un error de Postgres. `phone_number_id`
  -- es la clave primaria de la tabla, así que sin esto el panel mostraría «duplicate key value
  -- violates unique constraint», que no le dice a nadie de quién es ese número.
  select t.clave into v_duenio
  from public.lr_agente_numeros n
  join public.lr_agente_tenants t on t.id = n.tenant_id
  where n.phone_number_id = trim(p_phone_number_id);

  if v_duenio is not null then
    raise exception 'Ese número de WhatsApp ya está dado de alta y es del cliente «%».', v_duenio;
  end if;

  -- 3. Las cuatro frases de la identidad son obligatorias AQUÍ, y esto es el motivo de que la
  -- validación no esté solo en la pantalla: las columnas de 20261209093200 nacen vacías a propósito,
  -- porque con la fila vacía el código cae en el guion de Lima Retail y así el despliegue no se nota
  -- para el cliente cero. Pero ese respaldo, aplicado a un cliente NUEVO, le da un bot que se
  -- presenta como «Agencia Lima Retail» a los consumidores de otro negocio. El respaldo es correcto
  -- para la fila que ya existía y es un error para cualquier alta, así que el alta las exige.
  if coalesce(trim(p_negocio_nombre), '') = '' then
    raise exception 'Falta el nombre del negocio: sin él el bot se presentaría como Lima Retail.';
  end if;
  if coalesce(trim(p_negocio_servicios), '') = '' then
    raise exception 'Faltan los servicios del negocio: sin ellos el bot ofrecería los de Lima Retail.';
  end if;
  if coalesce(trim(p_asesor_nombre), '') = '' then
    raise exception 'Falta a quién pasa la conversación: sin él el bot diría que pasa con Diego.';
  end if;
  if coalesce(trim(p_cita_nombre), '') = '' then
    raise exception 'Falta cómo se llama la cita: sin eso el bot ofrecería una llamada de exploración.';
  end if;

  -- 4. Lo demás que no puede ir vacío. El token se comprueba contra Meta antes de llegar aquí
  -- (agenda-panel, acción «alta_cliente»); esto es la última red para quien llame a la función
  -- directamente por RPC, donde esa comprobación no ocurrió. No valida que el token SIRVA —eso solo
  -- lo sabe Meta—, solo que no esté vacío ni recortado a la mitad de un pegado.
  if coalesce(trim(p_phone_number_id), '') = '' then
    raise exception 'Falta el identificador del número en Meta (phone_number_id).';
  end if;
  if length(coalesce(trim(p_token), '')) < 20 then
    raise exception 'Ese token no parece un token de WhatsApp: está vacío o quedó cortado al pegarlo.';
  end if;

  -- 5. La clave, con dos choques que alguien va a provocar y que sin esto fallarían con un
  -- «duplicate key value violates unique constraint» que no le dice nada a nadie:
  --   · `lima-retail`, que es la clave del cliente cero.
  --   · `lr-suite-agenda`, que es el `app_id` histórico de la configuración de Lima Retail. Esta
  --     es la peor de las dos, porque el choque no ocurre al crear el cliente sino dos pasos más
  --     tarde, al crear su configuración: la función se desharía entera —plpgsql deshace lo suyo
  --     cuando levanta una excepción— pero el mensaje hablaría de una clave primaria que el que
  --     rellenó el formulario no ha visto nunca.
  if exists (select 1 from public.lr_agente_tenants where clave = trim(p_clave)) then
    raise exception 'Ya hay un cliente con la clave «%». Elige otra.', trim(p_clave);
  end if;
  if exists (select 1 from public.lr_suite_agenda_config where app_id = trim(p_clave)) then
    raise exception 'La clave «%» ya la usa una configuración de la Agenda. Elige otra.', trim(p_clave);
  end if;

  -- 6. El cliente. La `clave` lleva su propio check en la tabla (minúsculas, números y guiones),
  -- así que un nombre con espacios o acentos falla aquí con el mensaje de la restricción.
  insert into public.lr_agente_tenants (clave, nombre, admin_email)
  values (trim(p_clave), trim(p_nombre), lower(trim(coalesce(p_admin_email, ''))))
  returning id into v_tenant;

  -- 7. Su número. Esta tabla no da lectura a nadie —ni anon ni authenticated, y con RLS activada
  -- desde 20261209093000—, así que el token se escribe y no se puede volver a leer desde el
  -- navegador. Solo la service_role lo ve, que es lo que necesita la Edge Function para escribirle.
  insert into public.lr_agente_numeros (phone_number_id, tenant_id, waba_id, numero, token, activo)
  values (trim(p_phone_number_id), v_tenant, trim(coalesce(p_waba_id, '')), trim(coalesce(p_numero, '')),
          trim(p_token), true);

  -- 8. Su configuración y sus estándares. `app_id` sigue siendo la clave primaria de esas dos tablas
  -- y lleva la clave del cliente; lo que identifica la fila es `tenant_id`, que es único. Se crean
  -- las dos aunque el código tolere su ausencia: un cliente sin ellas es un cliente cuyo panel no
  -- tiene nada que editar.
  insert into public.lr_suite_agenda_config (
    app_id, tenant_id, negocio_nombre, negocio_servicios, asesor_nombre, cita_nombre
  ) values (
    trim(p_clave), v_tenant, trim(p_negocio_nombre), trim(p_negocio_servicios),
    trim(p_asesor_nombre), trim(p_cita_nombre)
  );

  insert into public.lr_suite_agenda_estandares (app_id, tenant_id)
  values (trim(p_clave), v_tenant);

  return v_tenant;
end
$alta$;

revoke all on function public.lr_agente_alta_cliente(
  text, text, text, text, text, text, text, text, text, text, text
) from public, anon;
grant execute on function public.lr_agente_alta_cliente(
  text, text, text, text, text, text, text, text, text, text, text
) to authenticated, service_role;

comment on function public.lr_agente_alta_cliente(
  text, text, text, text, text, text, text, text, text, text, text
) is 'Da de alta un cliente con su número y su guion. Solo personal de Lima Retail. No crea usuario.';

-- ── Cambiar el token ───────────────────────────────────────────────────────
-- Existe porque el token no se puede leer: si hay que cambiarlo, se escribe otro. No hay forma de
-- «ver el que hay» ni falta, y un formulario que lo mostrara sería una forma de sacarlo de la base.
create or replace function public.lr_agente_rotar_token(
  p_phone_number_id text,
  p_token text
) returns void
language plpgsql
security definer
set search_path = ''
as $rotar$
begin
  if not public.is_lr_suite_pending_user() then
    raise exception 'Solo el equipo de Lima Retail puede cambiar el token de un número.';
  end if;
  if length(coalesce(trim(p_token), '')) < 20 then
    raise exception 'Ese token no parece un token de WhatsApp: está vacío o quedó cortado al pegarlo.';
  end if;

  update public.lr_agente_numeros
  set token = trim(p_token)
  where phone_number_id = trim(p_phone_number_id);

  if not found then
    raise exception 'Ese número no está dado de alta.';
  end if;
end
$rotar$;

revoke all on function public.lr_agente_rotar_token(text, text) from public, anon;
grant execute on function public.lr_agente_rotar_token(text, text) to authenticated, service_role;

comment on function public.lr_agente_rotar_token(text, text) is
  'Escribe un token nuevo para un número ya dado de alta. El anterior no se puede leer ni recuperar.';

COMMIT;
