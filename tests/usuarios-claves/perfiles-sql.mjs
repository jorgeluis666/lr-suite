// El SQL de los roles y permisos de LR Suite, ejecutado en un Postgres de verdad.
//
// Lo que las regexes de permisos.test.cjs no pueden ver: que el archivo se aplique sin errores y
// se pueda volver a aplicar, que las restricciones y el trigger rechacen de verdad lo que dicen
// rechazar, y —lo que más importa— que las políticas RLS contesten lo mismo que la pantalla
// cuando quien pregunta es Diego y no Jorge Luis. La clave anónima es pública por diseño: quien
// quiera puede pedirle a PostgREST la tabla entera, así que lo que protege los permisos es esto.
//
//   cd tests/acrm && npm ci && node --test ../usuarios-claves/perfiles-sql.mjs
//
// El PGlite vive en tests/acrm, una de las tres carpetas de pruebas con su propio package.json
// (no hay ninguno en la raíz): de ahí la ruta del import, explícita a propósito. Una cuarta isla
// de npm para un solo archivo no se sostiene, así que esta prueba se corre desde ahí y por eso no
// entra en el glob del job «verificar», que corre sin instalar nada.
import { readFileSync } from 'node:fs';
import { PGlite } from '../acrm/node_modules/@electric-sql/pglite/dist/index.js';

const sql = readFileSync(new URL('../../src/modules/usuarios-claves/BBDD/perfiles.sql', import.meta.url), 'utf8');
const db = new PGlite();

// Lo que Supabase pone y PGlite no tiene.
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
  -- En Supabase de verdad, auth.uid() y auth.jwt() las puede llamar «authenticated».
  grant usage on schema auth to authenticated, anon;
  grant select on auth.users to authenticated, anon;
  grant select on public.quien to authenticated, anon;
`);

// La guarda con la que los demás archivos de BBDD dejaron de redefinir la identidad: la misma en
// los seis, así que se prueba una vez contra una base donde la función todavía no existe.
const GUARDA = `do $identidad$
begin
  if to_regprocedure('public.is_lr_suite_pending_user()') is null then
    raise exception 'Falta public.is_lr_suite_pending_user(). Ejecuta antes src/modules/usuarios-claves/BBDD/perfiles.sql';
  end if;
end $identidad$;`;

const fallos = [];
const comprobar = (nombre, condicion, detalle = '') => {
  if (condicion) console.log(`ok   ${nombre}`);
  else { fallos.push(nombre); console.log(`FALLO ${nombre} ${detalle}`); }
};

// Antes de nada: con la identidad sin definir, la guarda de los demás archivos para la ejecución
// en vez de dejar un módulo instalado a medias sin políticas.
let paro = '';
try { await db.exec(GUARDA); } catch (error) { paro = error.message; }
comprobar('sin perfiles.sql, la guarda de los demás archivos para y dice qué ejecutar', /perfiles\.sql/.test(paro), paro);

// Y la llevan de verdad los seis que la definían.
const conGuarda = [
  'src/modules/lista-pendientes/BBDD/security-hardening-2026-09.sql',
  'src/modules/lista-pendientes/BBDD/completed-history-archive.sql',
  'src/modules/lista-pendientes/BBDD/pending-state-backups.sql',
  'src/modules/lista-pendientes/BBDD/static-authenticated-state.sql',
  'src/modules/lista-pendientes/BBDD/proyecto-nuevo-2026-09.sql',
  'src/modules/control-roas/BBDD/superadmin.sql'
].filter((relativo) => {
  const texto = readFileSync(new URL(`../../${relativo}`, import.meta.url), 'utf8');
  return /to_regprocedure\('public\.is_lr_su(ite_pending_user|peradmin)\(\)'\)/.test(texto);
});
comprobar('los seis archivos que la definían llevan la guarda', conGuarda.length === 6, conGuarda.join(' · '));

await db.exec(sql);
console.log('ok   el archivo se aplica');

try { await db.exec(GUARDA); paro = ''; } catch (error) { paro = error.message; }
comprobar('con perfiles.sql aplicado, la guarda deja pasar', paro === '', paro);
await db.exec(sql);
console.log('ok   se puede volver a aplicar');

const uno = async (q, p) => (await db.query(q, p)).rows[0];
const rechaza = async (q, p) => {
  try { await db.query(q, p); return ''; } catch (error) { return error.message; }
};

const filas = (await db.query('select email, rol, orden, cardinality(modulos) as cuantos from public.lr_suite_perfiles order by email')).rows;
comprobar('siembra las dos cuentas', filas.length === 2, JSON.stringify(filas));
comprobar(
  'Jorge Luis es superadmin y ve los 12 modulos',
  filas.some((f) => f.email === 'jorgeluis@limaretail.com' && f.rol === 'superadmin' && f.cuantos === 12),
  JSON.stringify(filas)
);
comprobar(
  'Diego es usuario y no tiene el modulo de accesos',
  filas.some((f) => f.email === 'diegomachuca@limaretail.com' && f.rol === 'usuario' && f.cuantos === 11),
  JSON.stringify(filas)
);

comprobar('no se puede promover a otra cuenta', Boolean(
  await rechaza("update public.lr_suite_perfiles set rol = 'superadmin' where email = 'diegomachuca@limaretail.com'")
));
comprobar('no se puede dar de alta a otro superadmin', Boolean(
  await rechaza("insert into public.lr_suite_perfiles (email, rol) values ('otro@limaretail.com', 'superadmin')")
));
comprobar('el correo tiene que ser de la agencia y en minusculas', Boolean(
  await rechaza("insert into public.lr_suite_perfiles (email) values ('alguien@gmail.com')")
) && Boolean(
  await rechaza("insert into public.lr_suite_perfiles (email) values ('Alguien@limaretail.com')")
));
comprobar('un rol inventado se rechaza', Boolean(
  await rechaza("insert into public.lr_suite_perfiles (email, rol) values ('otro@limaretail.com', 'jefe')")
));
comprobar('no se puede borrar al ultimo superadmin', Boolean(
  await rechaza("delete from public.lr_suite_perfiles where email = 'jorgeluis@limaretail.com'")
));
comprobar('no se puede degradar al ultimo superadmin', Boolean(
  await rechaza("update public.lr_suite_perfiles set rol = 'usuario' where email = 'jorgeluis@limaretail.com'")
));

// Quién pregunta.
const entrar = async (email, confirmado = true) => {
  await db.exec('delete from public.quien; delete from auth.users;');
  if (!email) return;
  await db.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)', [
    '11111111-1111-1111-1111-111111111111', email, confirmado ? new Date().toISOString() : null
  ]);
  await db.query('insert into public.quien (id) values ($1)', ['11111111-1111-1111-1111-111111111111']);
};

await entrar('jorgeluis@limaretail.com');
let r = await uno('select public.is_lr_suite_pending_user() as puerta, public.lr_suite_es_superadmin() as admin, public.is_lr_superadmin() as alias');
comprobar('Jorge Luis pasa la puerta y es superadmin', r.puerta === true && r.admin === true && r.alias === true, JSON.stringify(r));

await entrar('diegomachuca@limaretail.com');
r = await uno('select public.is_lr_suite_pending_user() as puerta, public.lr_suite_es_superadmin() as admin');
comprobar('Diego pasa la puerta y NO es superadmin', r.puerta === true && r.admin === false, JSON.stringify(r));

await entrar('ajeno@limaretail.com');
r = await uno('select public.is_lr_suite_pending_user() as puerta');
comprobar('una cuenta sin fila no pasa la puerta', r.puerta === false, JSON.stringify(r));

await entrar('diegomachuca@limaretail.com', false);
r = await uno('select public.is_lr_suite_pending_user() as puerta');
comprobar('sin correo confirmado no pasa la puerta', r.puerta === false, JSON.stringify(r));

// El directorio: nombres y orden de todos, sin roles ni modulos.
await entrar('diegomachuca@limaretail.com');
const directorio = (await db.query('select * from public.lr_suite_directorio()')).rows;
comprobar('el directorio da los nombres de todo el equipo', directorio.length === 2, JSON.stringify(directorio));
comprobar(
  'el directorio no reparte roles ni modulos',
  directorio.every((fila) => Object.keys(fila).sort().join(',') === 'email,nombre,orden'),
  JSON.stringify(Object.keys(directorio[0] || {}))
);
comprobar('el directorio sale ordenado', directorio[0].email === 'diegomachuca@limaretail.com');

await entrar('ajeno@limaretail.com');
comprobar(
  'el directorio no contesta a quien no esta en la Suite',
  (await db.query('select * from public.lr_suite_directorio()')).rows.length === 0
);

// Las politicas, vistas de verdad desde la sesion de cada quien.
const comoUsuario = async (email, consulta) => {
  await entrar(email);
  await db.exec('set role authenticated');
  try { return { rows: (await db.query(consulta)).rows }; }
  catch (error) { return { error: error.message }; }
  finally { await db.exec('reset role'); }
};

let visto = await comoUsuario('diegomachuca@limaretail.com', 'select email from public.lr_suite_perfiles order by email');
comprobar(
  'Diego solo lee su propia fila',
  !visto.error && visto.rows.length === 1 && visto.rows[0].email === 'diegomachuca@limaretail.com',
  JSON.stringify(visto)
);

visto = await comoUsuario('jorgeluis@limaretail.com', 'select email from public.lr_suite_perfiles order by email');
comprobar('Jorge Luis lee todas', !visto.error && visto.rows.length === 2, JSON.stringify(visto));

visto = await comoUsuario(
  'diegomachuca@limaretail.com',
  "update public.lr_suite_perfiles set modulos = array['tasks','access'] where email = 'diegomachuca@limaretail.com' returning email"
);
comprobar(
  'Diego no puede cambiarse sus propios modulos',
  Boolean(visto.error) || visto.rows.length === 0,
  JSON.stringify(visto)
);

visto = await comoUsuario(
  'jorgeluis@limaretail.com',
  "update public.lr_suite_perfiles set modulos = array['tasks'] where email = 'diegomachuca@limaretail.com' returning cardinality(modulos) as cuantos"
);
comprobar('Jorge Luis si puede', !visto.error && visto.rows[0]?.cuantos === 1, JSON.stringify(visto));

visto = await comoUsuario(
  'jorgeluis@limaretail.com',
  "insert into public.lr_suite_perfiles (email, nombre, rol, modulos, orden) values ('nueva@limaretail.com','Nueva','usuario',array['tasks'],3) returning email"
);
comprobar('Jorge Luis puede dar de alta', !visto.error, JSON.stringify(visto));

visto = await comoUsuario(
  'diegomachuca@limaretail.com',
  "insert into public.lr_suite_perfiles (email, nombre) values ('otra@limaretail.com','Otra') returning email"
);
comprobar('Diego no puede dar de alta', Boolean(visto.error), JSON.stringify(visto));

// La fila nueva ya pasa la puerta: dar de alta es insertar.
await entrar('nueva@limaretail.com');
r = await uno('select public.is_lr_suite_pending_user() as puerta');
comprobar('una fila nueva abre la puerta de la Suite', r.puerta === true, JSON.stringify(r));

// actualizado_at se mueve al cambiar.
const antes = await uno("select actualizado_at from public.lr_suite_perfiles where email = 'nueva@limaretail.com'");
await db.query("update public.lr_suite_perfiles set nombre = 'Nueva 2' where email = 'nueva@limaretail.com'");
const despues = await uno("select actualizado_at from public.lr_suite_perfiles where email = 'nueva@limaretail.com'");
comprobar('actualizado_at se mueve', new Date(despues.actualizado_at) >= new Date(antes.actualizado_at));

await db.close();
console.log(fallos.length ? `\n${fallos.length} FALLOS: ${fallos.join(' · ')}` : '\nTodo en orden.');
process.exit(fallos.length ? 1 : 0);
