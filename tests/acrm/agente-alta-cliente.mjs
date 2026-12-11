// El alta de un cliente (migración 20261209093300).
//
// Esta prueba existe porque el alta es la única pieza del multicliente que concede permisos y
// escribe un secreto, y las dos cosas se comprueban mal a ojo. Corre el esquema de verdad, las
// migraciones de verdad y llama a la función como la llamaría el panel.
//
// Lo que NO cubre, dicho aquí para que nadie lo dé por cubierto: la comprobación contra Meta vive
// en la Edge Function (`comprobarNumeroEnMeta`, probada aparte en agente-alta-meta.mjs) y no en
// esta función SQL. Desde aquí un token de veinte caracteres cualquiera pasa, porque lo único que
// la base puede saber es que no está vacío.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

// La Suite tal cual: dos correos con permiso y uno que no lo tiene.
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
INSERT INTO auth.users VALUES
  ('${uid(1)}','jorgeluis@limaretail.com',now()),
  ('${uid(9)}','ana@clinicasur.pe',now());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.is_lr_suite_pending_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL
    AND lower(u.email) IN ('jorgeluis@limaretail.com','diegomachuca@limaretail.com')) $$;
-- La segunda llave de los permisos (perfiles.sql): aquí el módulo está marcado, que es lo que
-- prueba este archivo. Quien deniega, cuando deniega, es la puerta de arriba.
CREATE FUNCTION public.lr_suite_tiene_modulo(text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION public.lr_suite_tiene_modulo(text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;`);

await db.exec(readFileSync('../../src/modules/agenda/BBDD/agenda.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261209093000_agente_multicliente.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261209093200_agente_identidad_del_negocio.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261209093300_agente_alta_cliente.sql', 'utf8'));
await db.exec(`GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;`);

const TOKEN = 'EAAG' + 'x'.repeat(40);
const alta = (args = {}) => {
  const p = {
    clave: 'clinica-sur', nombre: 'Clínica Sur', phone_number_id: '777000777',
    waba_id: 'waba-sur', numero: '+51 999 000 777', token: TOKEN,
    negocio_nombre: 'Clínica Sur', negocio_servicios: 'Odontología, Ortodoncia',
    asesor_nombre: 'Ana', cita_nombre: 'cita de evaluación',
    admin_email: 'ana@clinicasur.pe', ...args,
  };
  return db.query(
    `SELECT public.lr_agente_alta_cliente($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS id`,
    [p.clave, p.nombre, p.phone_number_id, p.waba_id, p.numero, p.token,
     p.negocio_nombre, p.negocio_servicios, p.asesor_nombre, p.cita_nombre, p.admin_email],
  );
};

const comoUsuario = (n) => db.exec(`SET request.jwt.claim.sub='${uid(n)}'`);

// ── Quien no es del equipo no da de alta a nadie ───────────────────────────
// Y no se entera de nada por el camino: el mensaje no dice si ese número ya existía.
await comoUsuario(9);
await assert.rejects(() => alta(), /Solo el equipo de Lima Retail/,
  'una clienta con sesión no puede dar de alta clientes');
assert.equal((await q('SELECT count(*)::int n FROM public.lr_agente_tenants'))[0].n, 1,
  'y no dejó ni el tenant a medias: sigue existiendo solo el cliente cero');

// ── Las cuatro frases de la identidad son obligatorias ─────────────────────
// Es el punto de todo esto: las columnas nacen vacías para que el cliente cero no note el
// despliegue, pero un cliente NUEVO sin ellas tiene un bot que se presenta como Lima Retail ante
// los consumidores de otro negocio. El respaldo es correcto para la fila vieja y un error para un
// alta, así que el alta las exige.
await comoUsuario(1);
for (const [campo, patron] of [
  ['negocio_nombre', /nombre del negocio/i],
  ['negocio_servicios', /servicios del negocio/i],
  ['asesor_nombre', /a quién pasa/i],
  ['cita_nombre', /cómo se llama la cita/i],
]) {
  await assert.rejects(() => alta({[campo]: '   '}), patron,
    `sin ${campo} no hay alta`);
}
assert.equal((await q('SELECT count(*)::int n FROM public.lr_agente_tenants'))[0].n, 1,
  'ninguno de esos cuatro intentos dejó un cliente a medias');

// ── Un token vacío o recortado no entra ────────────────────────────────────
await assert.rejects(() => alta({token: 'EAAG-corto'}), /no parece un token/i,
  'un token cortado al pegarlo se rechaza');

// ── El alta que sí ─────────────────────────────────────────────────────────
const creado = (await alta()).rows[0].id;
assert.ok(creado, 'devuelve el id del cliente nuevo');

const fila = (await q(`SELECT clave, nombre, admin_email FROM public.lr_agente_tenants WHERE id=$1`, [creado]))[0];
assert.equal(fila.clave, 'clinica-sur');
assert.equal(fila.admin_email, 'ana@clinicasur.pe', 'el correo del admin queda guardado en minúsculas');

const numero = (await q(`SELECT tenant_id, token, activo FROM public.lr_agente_numeros WHERE phone_number_id='777000777'`))[0];
assert.equal(numero.tenant_id, creado, 'el número es de ese cliente');
assert.equal(numero.token, TOKEN, 'y lleva su token');
assert.equal(numero.activo, true, 'y nace activo');

const config = (await q(`SELECT app_id, negocio_nombre, asesor_nombre FROM public.lr_suite_agenda_config WHERE tenant_id=$1`, [creado]))[0];
assert.equal(config.app_id, 'clinica-sur', 'la configuración lleva la clave del cliente en app_id');
assert.equal(config.negocio_nombre, 'Clínica Sur');
assert.equal(config.asesor_nombre, 'Ana');
assert.equal(
  (await q(`SELECT count(*)::int n FROM public.lr_suite_agenda_estandares WHERE tenant_id=$1`, [creado]))[0].n, 1,
  'y sus estándares, para que su panel tenga algo que editar');

// La fila de Lima Retail sigue intacta y vacía: su guion sale del código, no de la base.
const cero = (await q(`SELECT negocio_nombre, asesor_nombre FROM public.lr_suite_agenda_config WHERE app_id='lr-suite-agenda'`))[0];
assert.equal(cero.negocio_nombre, '', 'el alta de otro cliente no tocó la identidad del cliente cero');
assert.equal(cero.asesor_nombre, '');

// ── El mismo número dos veces dice de quién es ─────────────────────────────
// Sin esto, el panel mostraría «duplicate key value violates unique constraint», que no le dice a
// nadie qué hacer. `phone_number_id` es la clave primaria de la tabla.
await assert.rejects(
  () => alta({clave: 'otro-cliente'}),
  /ya está dado de alta y es del cliente «clinica-sur»/,
  'el número repetido se contesta con una frase que nombra al dueño');
assert.equal((await q(`SELECT count(*)::int n FROM public.lr_agente_tenants WHERE clave='otro-cliente'`))[0].n, 0,
  'y no dejó el segundo cliente creado sin número, porque el aviso va antes de escribir nada');

// ── Las dos claves que alguien va a escribir ───────────────────────────────
// `lima-retail` es la clave del cliente cero y `lr-suite-agenda` es el app_id histórico de su
// configuración. La segunda es la interesante: el choque no ocurre al crear el cliente sino dos
// pasos después, al crear su configuración, así que sin el aviso de antes el formulario mostraría
// un error de clave primaria que quien lo rellenó no ha visto nunca.
await comoUsuario(1);
await assert.rejects(() => alta({clave: 'lima-retail', phone_number_id: '111'}),
  /Ya hay un cliente con la clave «lima-retail»/, 'la clave del cliente cero se avisa por su nombre');
await assert.rejects(() => alta({clave: 'lr-suite-agenda', phone_number_id: '222'}),
  /ya la usa una configuración de la Agenda/, 'y el app_id histórico también, antes de escribir nada');
assert.equal((await q(`SELECT count(*)::int n FROM public.lr_agente_tenants`))[0].n, 2,
  'ninguno de los dos intentos dejó un cliente suelto: siguen el cero y la Clínica Sur');

// ── Cambiar el token ───────────────────────────────────────────────────────
const NUEVO = 'EAAG' + 'y'.repeat(40);
await db.query(`SELECT public.lr_agente_rotar_token('777000777', $1)`, [NUEVO]);
assert.equal(
  (await q(`SELECT token FROM public.lr_agente_numeros WHERE phone_number_id='777000777'`))[0].token,
  NUEVO, 'el token nuevo queda escrito');

await assert.rejects(
  () => db.query(`SELECT public.lr_agente_rotar_token('no-existe', $1)`, [NUEVO]),
  /no está dado de alta/, 'rotar el token de un número que no existe avisa en vez de no hacer nada');

await comoUsuario(9);
await assert.rejects(
  () => db.query(`SELECT public.lr_agente_rotar_token('777000777', $1)`, ['EAAG' + 'z'.repeat(40)]),
  /Solo el equipo de Lima Retail/, 'una clienta no puede cambiar el token de nadie');

// ── Y lo que protege el token: nadie con sesión puede leerlo ───────────────
// Esta es la propiedad de la que depende todo el diseño de la pantalla. Si algún día alguien añade
// un `grant select` a esta tabla «para que el panel muestre el token», esta prueba lo caza.
assert.equal(
  (await q(`SELECT count(*)::int n FROM information_schema.role_table_grants
            WHERE table_name='lr_agente_numeros' AND grantee IN ('anon','authenticated')`))[0].n,
  0, 'ni anon ni authenticated tienen ningún permiso sobre la tabla de los números');

await db.exec('RESET ROLE;SET ROLE authenticated;');
await assert.rejects(
  () => db.query('SELECT token FROM public.lr_agente_numeros'),
  /permission denied|permiso denegado/i,
  'con sesión de usuario, el token no se puede leer de ninguna forma');
await db.exec('RESET ROLE;');

console.log('PASS: el alta rechaza a quien no es del equipo, exige las cuatro frases de la ' +
  'identidad, rechaza un token cortado, crea cliente + número + configuración + estándares de una ' +
  'pieza, nombra al dueño si el número ya existe, no toca al cliente cero, y el token se escribe ' +
  'pero no se puede leer con sesión de usuario.');
