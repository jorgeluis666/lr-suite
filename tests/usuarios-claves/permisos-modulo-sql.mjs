// Los permisos por módulo, vistos desde la base y no desde la pantalla.
//
// Lo que esto cuida: que a una cuenta a la que le falta un módulo la base no le devuelva nada de
// ese módulo y le rechace sus funciones, mientras el módulo que sí tiene sigue funcionando. La
// clave anónima es pública por diseño: quien quiera puede pedirle a PostgREST cualquier tabla, así
// que lo único que separa Pérdidas y Ganancias del CRM son estas políticas.
//
//   cd tests/acrm && npm ci && node --test ../usuarios-claves/permisos-modulo-sql.mjs
//
// El PGlite vive en tests/acrm, igual que para perfiles-sql.mjs: de ahí la ruta del import y de ahí
// que esta prueba se corra desde esa carpeta y no entre en el glob del job «verificar».
//
// Las tablas de aquí son maquetas, pero las políticas y las funciones NO: se sacan con una regex
// de los archivos de BBDD de verdad. Si mañana alguien quita el módulo de una política de
// Cobranzas, esta prueba se pone roja; si se probara contra una copia escrita aquí, no.
import { readFileSync } from 'node:fs';
import { PGlite } from '../acrm/node_modules/@electric-sql/pglite/dist/index.js';

const raiz = new URL('../../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

const perfiles = leer('src/modules/usuarios-claves/BBDD/perfiles.sql');
const migracion = leer('supabase/migrations/20261210120000_permisos_por_modulo.sql');

// Lo que se saca de los archivos de verdad: cada política tal cual la escribe su módulo.
const sacar = (texto, expresion, nombre) => {
  const trozos = [...texto.matchAll(expresion)].map((m) => m[0]);
  if (!trozos.length) throw new Error(`no se encontró ${nombre}`);
  return trozos.join('\n');
};

const politicasCobranzas = sacar(
  leer('src/modules/cobranzas/BBDD/cobranzas.sql'),
  /create policy cobranzas_(?:lectura|alta|cambio) on public\.lr_suite_cobranzas[^;]*;/g,
  'las políticas de Cobranzas'
);
const politicasProspectos = sacar(
  leer('src/modules/prospeccion/BBDD/prospeccion.sql'),
  /create policy "prospectos [^"]+"[^;]*;/g,
  'las políticas de prospectos'
);
const politicasPrivadas = sacar(
  leer('src/modules/lista-pendientes/BBDD/proyecto-nuevo-2026-09.sql'),
  /create policy "lr suite users can (?:read|insert|update) private data"[^;]*;/g,
  'las políticas de los datos privados'
);
const politicasNotificaciones = sacar(
  leer('src/modules/alertas-gasto/BBDD/alertas-gasto-correo.sql'),
  /create policy "notificaciones (?:lee|inserta|actualiza)" on public\.lr_suite_notificaciones[^;]*;/g,
  'las políticas de notificaciones'
);
const puertaCrm = sacar(
  leer('src/modules/prospeccion/BBDD/prospeccion-contactos-equipo-unificados.sql'),
  /CREATE OR REPLACE FUNCTION public\.lr_pros_usuario_habilitado\(\)[^]*?\$fn\$;/g,
  'la puerta del CRM'
);

const db = new PGlite();

// Lo que Supabase pone y PGlite no tiene (igual que en perfiles-sql.mjs).
await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create table public.quien (id uuid);
  create function auth.uid() returns uuid language sql stable as $$ select id from public.quien limit 1 $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object('email', (select u.email from auth.users u join public.quien q on q.id = u.id))
  $$;
  grant usage on schema auth to authenticated, anon;
  grant select on auth.users to authenticated, anon;
  grant select on public.quien to authenticated, anon;
`);

// Primero las llaves: perfiles.sql es el primer archivo de cualquier instalación.
await db.exec(perfiles);

// Y la migración no se aplica sin ellas: se comprueba al revés, borrándola de una base aparte,
// más abajo.

// ── Las maquetas: la forma de las tablas de verdad, con las políticas de verdad ────────────────
await db.exec(`
  create table public.lr_suite_cobranzas (id serial primary key, nombre text);
  create table public.lr_suite_prospectos (id serial primary key, empresa text);
  create table public.lr_suite_private_data (key text primary key, payload jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
  create table public.lr_suite_notificaciones (id text primary key, destinatarios jsonb not null default '[]'::jsonb);
  create table public.lr_pros_colaboradores (usuario_id uuid primary key, nombre text, activo boolean not null default true);
  create table public.lr_acrm_contactos (id serial primary key, telefono text);
  create table public.lr_agente_tenants (id uuid primary key, nombre text);
  create table public.lr_agente_miembros (user_id uuid, tenant_id uuid, created_at timestamptz default now(), primary key (user_id, tenant_id));

  alter table public.lr_suite_cobranzas enable row level security;
  alter table public.lr_suite_prospectos enable row level security;
  alter table public.lr_suite_private_data enable row level security;
  alter table public.lr_suite_notificaciones enable row level security;
  alter table public.lr_pros_colaboradores enable row level security;
  alter table public.lr_acrm_contactos enable row level security;
  alter table public.lr_agente_tenants enable row level security;
  alter table public.lr_agente_miembros enable row level security;

  grant select, insert, update on public.lr_suite_cobranzas, public.lr_suite_prospectos,
    public.lr_suite_private_data, public.lr_suite_notificaciones, public.lr_pros_colaboradores,
    public.lr_acrm_contactos, public.lr_agente_tenants, public.lr_agente_miembros to authenticated;

  insert into public.lr_suite_cobranzas (nombre) values ('una deuda');
  insert into public.lr_suite_prospectos (empresa) values ('un prospecto');
  insert into public.lr_suite_private_data (key) values ('financial'), ('keywords-status'), ('gasto-alertas'), ('acrm-plantillas'), ('algo-sin-dueno');
  insert into public.lr_suite_notificaciones (id) values ('alertas-gasto'), ('otro-aviso');
  insert into public.lr_acrm_contactos (telefono) values ('+51999999999');

  -- mc_leads se queda con la política TAL COMO ERA antes del cambio, a propósito: es la que
  -- ejercita el bloque de la migración que lee las políticas del catálogo y les añade el módulo,
  -- que es el que va a correr sobre las tablas de verdad del proyecto en marcha.
  create table public.mc_leads (id serial primary key, nombre text);
  alter table public.mc_leads enable row level security;
  grant select on public.mc_leads to authenticated;
  insert into public.mc_leads (nombre) values ('un lead');
  create policy "lr suite users can read leads" on public.mc_leads for select to authenticated
    using (public.is_lr_suite_pending_user());

  -- Las conversaciones de WhatsApp, también con la política de antes. Son de la Agenda y son de la
  -- bandeja del CRM: aquí se comprueba que la migración las deja en las dos manos y no en una.
  create table public.lr_suite_agenda_conversaciones (wa_id text primary key, nombre text);
  alter table public.lr_suite_agenda_conversaciones enable row level security;
  grant select, update on public.lr_suite_agenda_conversaciones to authenticated;
  insert into public.lr_suite_agenda_conversaciones (wa_id, nombre) values ('51999', 'Alguien');
  create policy "agenda lee" on public.lr_suite_agenda_conversaciones for select to authenticated
    using (public.is_lr_suite_pending_user());
`);

await db.exec(politicasCobranzas);
await db.exec(politicasProspectos);
await db.exec(politicasPrivadas);
await db.exec(politicasNotificaciones);

// La puerta del CRM y una tabla suya, tal como las crea el módulo.
await db.exec(puertaCrm);
await db.exec(`
  create policy equipo_lectura on public.lr_acrm_contactos for select to authenticated
    using ((select public.lr_pros_usuario_habilitado()));
  create policy lr_pros_colaboradores_lectura on public.lr_pros_colaboradores for select to authenticated
    using ((select public.lr_pros_usuario_habilitado()));
`);

// El multicliente de Agentes, con sus políticas como estaban ANTES de la migración: aquí lo que se
// prueba es que la migración las cambia bien, y sobre todo que no le quita al cliente su fila.
await db.exec(`
  create or replace function public.lr_agente_tenant_actual()
  returns uuid language sql stable security definer set search_path = public, auth
  as $actual$
    select case
      when public.is_lr_suite_pending_user() then null
      else (select m.tenant_id from public.lr_agente_miembros m
            where m.user_id = auth.uid() order by m.created_at, m.tenant_id limit 1)
    end
  $actual$;
  create policy "tenants lee" on public.lr_agente_tenants for select to authenticated
    using (public.is_lr_suite_pending_user() or id = public.lr_agente_tenant_actual());
  create policy "miembros lee" on public.lr_agente_miembros for select to authenticated
    using (public.is_lr_suite_pending_user() or tenant_id = public.lr_agente_tenant_actual());
`);

// Y una función de módulo con la puerta a secas, como estaba antes: la migración la envuelve
// leyendo su definición del catálogo, así que esto prueba ese mecanismo, que es el que va a correr
// sobre las cuarenta funciones de verdad.
await db.exec(`
  create or replace function public.sync_lr_suite_financial()
  returns jsonb language plpgsql security definer set search_path = ''
  as $sync$
  begin
    if not public.is_lr_suite_pending_user() then
      raise exception 'No autorizado' using errcode = '42501';
    end if;
    return jsonb_build_object('ok', true);
  end $sync$;
  revoke all on function public.sync_lr_suite_financial() from public, anon;
  grant execute on function public.sync_lr_suite_financial() to authenticated;
`);

const fallos = [];
const comprobar = (nombre, condicion, detalle = '') => {
  if (condicion) console.log(`ok   ${nombre}`);
  else { fallos.push(nombre); console.log(`FALLO ${nombre} ${detalle}`); }
};

// ── La migración ───────────────────────────────────────────────────────────────────────────────
await db.exec(migracion);
console.log('ok   la migración se aplica');
await db.exec(migracion);
console.log('ok   se puede volver a aplicar');

// Volver a aplicarla no envuelve dos veces: si lo hiciera, cada relectura de la tabla costaría dos
// llamadas más y el día que alguien la aplique cinco veces, diez.
// Se cuenta por expresión y no por política: una política de UPDATE lleva su USING y su WITH
// CHECK, y cada uno pregunta por el módulo una vez.
const dobles = (await db.query(`
  select tablename, policyname, qual, with_check from pg_policies
  where schemaname = 'public'
    and (
      (length(coalesce(qual, '')) - length(replace(coalesce(qual, ''), 'tiene_modulo(', ''))) / 13 > 1
      or (length(coalesce(with_check, '')) - length(replace(coalesce(with_check, ''), 'tiene_modulo(', ''))) / 13 > 1
    )
`)).rows;
comprobar('aplicarla dos veces no duplica el conjunto', dobles.length === 0, JSON.stringify(dobles));

// ── Quién pregunta ─────────────────────────────────────────────────────────────────────────────
const CLIENTE = '33333333-3333-3333-3333-333333333333';
const TENANT = '44444444-4444-4444-4444-444444444444';
await db.query('insert into public.lr_agente_tenants (id, nombre) values ($1, $2)', [TENANT, 'Un cliente']);
await db.query('insert into public.lr_agente_miembros (user_id, tenant_id) values ($1, $2)', [CLIENTE, TENANT]);

let siguiente = 0;
const entrar = async (email, id = null) => {
  await db.exec('delete from public.quien; delete from auth.users;');
  const uuid = id || `1111111${(siguiente += 1) % 10}-1111-1111-1111-111111111111`;
  await db.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [uuid, email]);
  await db.query('insert into public.quien (id) values ($1)', [uuid]);
  return uuid;
};

const comoUsuario = async (consulta) => {
  await db.exec('set role authenticated');
  try { return { rows: (await db.query(consulta)).rows }; }
  catch (error) { return { error: error.message }; }
  finally { await db.exec('reset role'); }
};

// Diego pasa a tener solo Pendientes y Cobranzas.
await db.query(
  "update public.lr_suite_perfiles set modulos = array['tasks','cobranzas'] where email = 'diegomachuca@limaretail.com'"
);

// ── Una cuenta a la que le falta el módulo ─────────────────────────────────────────────────────
await entrar('diegomachuca@limaretail.com');

let r = await db.query("select public.is_lr_suite_pending_user() as puerta, public.lr_suite_tiene_modulo('cobranzas') as tiene, public.lr_suite_tiene_modulo('prospeccion') as no_tiene");
comprobar(
  'la puerta sigue abierta y la segunda llave distingue',
  r.rows[0].puerta === true && r.rows[0].tiene === true && r.rows[0].no_tiene === false,
  JSON.stringify(r.rows[0])
);

let visto = await comoUsuario('select * from public.lr_suite_cobranzas');
comprobar('el módulo que tiene sigue funcionando', !visto.error && visto.rows.length === 1, JSON.stringify(visto));

visto = await comoUsuario('select * from public.lr_suite_prospectos');
comprobar('el módulo que no tiene no devuelve nada', !visto.error && visto.rows.length === 0, JSON.stringify(visto));

// Esta es la que entró con la política vieja: lo que se prueba aquí es el mecanismo de la
// migración, no el texto de un archivo.
visto = await comoUsuario('select * from public.mc_leads');
comprobar(
  'la migración acota también las políticas que ya estaban puestas',
  !visto.error && visto.rows.length === 0,
  JSON.stringify(visto)
);

visto = await comoUsuario("insert into public.lr_suite_prospectos (empresa) values ('a mano') returning id");
comprobar('ni deja escribir en él', Boolean(visto.error), JSON.stringify(visto));

visto = await comoUsuario('select key from public.lr_suite_private_data order by key');
comprobar(
  'de los datos comerciales solo ve las filas sin módulo',
  !visto.error && visto.rows.map((f) => f.key).join(',') === 'algo-sin-dueno',
  JSON.stringify(visto)
);

visto = await comoUsuario(
  "update public.lr_suite_private_data set payload = '{\"tocado\":true}'::jsonb where key = 'financial' returning key"
);
comprobar(
  'ni puede reescribir la hoja de Pérdidas y Ganancias',
  Boolean(visto.error) || visto.rows.length === 0,
  JSON.stringify(visto)
);

visto = await comoUsuario('select id from public.lr_suite_notificaciones order by id');
comprobar(
  'ni la lista de correos de las alertas de gasto, pero sí los otros avisos',
  !visto.error && visto.rows.map((f) => f.id).join(',') === 'otro-aviso',
  JSON.stringify(visto)
);

visto = await comoUsuario('select public.sync_lr_suite_financial()');
comprobar('la función del módulo ajeno la rechaza', Boolean(visto.error), JSON.stringify(visto));

visto = await comoUsuario('select * from public.lr_agente_tenants');
comprobar('sin «agentes» no ve el catálogo de clientes', !visto.error && visto.rows.length === 0, JSON.stringify(visto));

visto = await comoUsuario('select * from public.lr_suite_agenda_conversaciones');
comprobar(
  'ni las conversaciones de WhatsApp, que no son de Cobranzas',
  !visto.error && visto.rows.length === 0,
  JSON.stringify(visto)
);

// ── La misma cuenta, con el módulo del CRM puesto y quitado ────────────────────────────────────
const uid = await entrar('diegomachuca@limaretail.com');
await db.query('insert into public.lr_pros_colaboradores (usuario_id, nombre) values ($1, $2) on conflict do nothing', [uid, 'Diego']);

visto = await comoUsuario('select * from public.lr_acrm_contactos');
comprobar(
  'estar en el equipo del CRM no basta: hace falta el módulo',
  !visto.error && visto.rows.length === 0,
  JSON.stringify(visto)
);

await db.query(
  "update public.lr_suite_perfiles set modulos = array['tasks','cobranzas','prospeccion'] where email = 'diegomachuca@limaretail.com'"
);
visto = await comoUsuario('select * from public.lr_acrm_contactos');
comprobar(
  'con el módulo puesto, el CRM vuelve a contestar',
  !visto.error && visto.rows.length === 1,
  JSON.stringify(visto)
);

// Y con el CRM puesto ve las conversaciones aunque no tenga la Agenda: la bandeja de WhatsApp del
// CRM las lee directamente, así que acotarlas a «agenda» la dejaba vacía y sin un error que lo
// explicara. Es lo que encontró la revisión de este PR.
visto = await comoUsuario('select * from public.lr_suite_agenda_conversaciones');
comprobar(
  'con el CRM, la bandeja de WhatsApp sigue llena sin tener la Agenda',
  !visto.error && visto.rows.length === 1,
  JSON.stringify(visto)
);

// ── Pérdidas y Ganancias y lo que lee de otros módulos ─────────────────────────────────────────
// El informe financiero se alimenta de los informes de Nexus (del panel de Gasto) y de los de
// palabras clave. Si fueran exclusivos de esos módulos, el informe saldría sin la inversión del mes
// a quien tuviera «financial» y no los otros dos, y tampoco con un error que lo explicara.
await db.query(
  "insert into public.lr_suite_perfiles (email, nombre, rol, modulos, orden) values ('conta@limaretail.com','Conta','usuario',array['financial'],4) on conflict (email) do update set modulos = array['financial']"
);
await entrar('conta@limaretail.com');
visto = await comoUsuario('select key from public.lr_suite_private_data order by key');
comprobar(
  'con «financial» entran también los informes de Nexus y de palabras clave',
  !visto.error
    && visto.rows.map((fila) => fila.key).join(',') === 'algo-sin-dueno,financial,gasto-alertas,keywords-status',
  JSON.stringify(visto)
);

// Al revés también: quien tiene Gasto ve lo suyo y no la hoja de P&G.
await db.query(
  "update public.lr_suite_perfiles set modulos = array['gasto'] where email = 'conta@limaretail.com'"
);
visto = await comoUsuario('select key from public.lr_suite_private_data order by key');
comprobar(
  'y al contrario: con «gasto» están sus informes pero no la hoja de Pérdidas y Ganancias',
  !visto.error && visto.rows.map((fila) => fila.key).join(',') === 'algo-sin-dueno,gasto-alertas',
  JSON.stringify(visto)
);

// ── El cliente del multicliente, que no tiene fila en perfiles ─────────────────────────────────
await entrar('contacto@uncliente.com', CLIENTE);
r = await db.query('select public.is_lr_suite_pending_user() as puerta');
comprobar('un cliente no pasa la puerta de la Suite', r.rows[0].puerta === false);
visto = await comoUsuario('select id from public.lr_agente_tenants');
comprobar(
  'y sigue viendo su propia fila, que es lo que el OR protege',
  !visto.error && visto.rows.length === 1 && visto.rows[0].id === TENANT,
  JSON.stringify(visto)
);

// ── El superadmin ──────────────────────────────────────────────────────────────────────────────
await entrar('jorgeluis@limaretail.com');
r = await db.query("select public.lr_suite_tiene_modulo('prospeccion') as tiene, public.lr_suite_tiene_modulo('inventado') as inventado");
comprobar('el superadmin tiene todos los módulos, incluso uno que no existe', r.rows[0].tiene === true && r.rows[0].inventado === true);

await db.query("update public.lr_suite_perfiles set modulos = '{}' where email = 'jorgeluis@limaretail.com'");
visto = await comoUsuario('select key from public.lr_suite_private_data order by key');
comprobar(
  'y ni con la lista vacía se queda fuera: manda el rol',
  !visto.error && visto.rows.length === 5,
  JSON.stringify(visto)
);
visto = await comoUsuario('select public.sync_lr_suite_financial()');
comprobar('y las funciones le contestan', !visto.error, JSON.stringify(visto));

// ── Una cuenta sin ningún módulo ───────────────────────────────────────────────────────────────
await db.query(
  "insert into public.lr_suite_perfiles (email, nombre, rol, modulos, orden) values ('nueva@limaretail.com','Nueva','usuario','{}',3) on conflict (email) do update set modulos = '{}'"
);
await entrar('nueva@limaretail.com');
for (const tabla of ['lr_suite_cobranzas', 'lr_suite_prospectos', 'lr_acrm_contactos', 'lr_agente_tenants',
  'mc_leads', 'lr_suite_agenda_conversaciones']) {
  visto = await comoUsuario(`select * from public.${tabla}`);
  comprobar(`con modulos = '{}' no ve ${tabla}`, !visto.error && visto.rows.length === 0, JSON.stringify(visto));
}
visto = await comoUsuario('select key from public.lr_suite_private_data order by key');
comprobar(
  "con modulos = '{}' solo le quedan las filas compartidas",
  !visto.error && visto.rows.map((f) => f.key).join(',') === 'algo-sin-dueno',
  JSON.stringify(visto)
);

await db.close();

// ── Sin las llaves, la migración para ──────────────────────────────────────────────────────────
// Lo contrario de lo que hace falta: que no se aplique a medias dejando unas políticas cambiadas y
// otras no.
const vacia = new PGlite();
let paro = '';
try { await vacia.exec(migracion); } catch (error) { paro = error.message; }
comprobar('sin lr_suite_tiene_modulo la migración para y dice qué aplicar antes', /perfiles_permisos|lr_suite_tiene_modulo/.test(paro), paro);
await vacia.close();

console.log(fallos.length ? `\n${fallos.length} FALLOS: ${fallos.join(' · ')}` : '\nTodo en orden.');
process.exit(fallos.length ? 1 : 0);
