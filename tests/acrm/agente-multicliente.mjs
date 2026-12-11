// El Agente de WhatsApp, por cliente (migración 20261209093000).
//
// Esta prueba es la red de seguridad del multicliente, y comprueba sobre todo una cosa que no
// necesita ningún fallo de permisos para ocurrir: que el mismo consumidor escribiéndole a dos
// negocios distintos deje **dos conversaciones**, y no una compartida. Antes de la migración,
// `wa_id` era la clave primaria y eran la misma fila.
//
// Corre el esquema de verdad —src/modules/agenda/BBDD/agenda.sql— y encima la migración, no una
// maqueta: lo que se quiere saber es si esos dos archivos, tal como están, dejan los datos
// separados.
//
// Lo que esta prueba NO puede cubrir: la restricción anti-choque por cliente
// (20261209093100) necesita la extensión `btree_gist`, que PGlite no tiene. Queda comprobado aquí
// que la migración grande no la necesita, y esa otra se revisa leyéndola.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

// Lo que Supabase ya trae y la Suite da por hecho.
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
INSERT INTO auth.users VALUES('${uid(1)}','jorgeluis@limaretail.com',now()),('${uid(9)}','ana@clinicasur.pe',now());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
-- La puerta del resto de la Suite, igual que en producción: la lista de dos correos.
CREATE FUNCTION public.is_lr_suite_pending_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL
    AND lower(u.email) IN ('jorgeluis@limaretail.com','diegomachuca@limaretail.com')) $$;
-- La segunda llave de los permisos (perfiles.sql): aquí el módulo está marcado, que es lo que
-- prueba este archivo. Quien deniega, cuando deniega, es la puerta de arriba.
CREATE FUNCTION public.lr_suite_tiene_modulo(text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION public.lr_suite_tiene_modulo(text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;`);

// El módulo tal cual se instala, y después la migración. Si cualquiera de los dos no corre, la
// prueba falla aquí, que es exactamente lo que se quiere: son los archivos que alguien va a aplicar.
await db.exec(readFileSync('../../src/modules/agenda/BBDD/agenda.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261209093000_agente_multicliente.sql', 'utf8'));
// Supabase concede esto solo a la service_role; PGlite no, así que se imita para que el rol con el
// que escribe la Edge Function pueda escribir.
await db.exec(`GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;`);

// ── El cliente cero existe y todo lo de antes es suyo ──────────────────────
const cero = (await q("SELECT id FROM public.lr_agente_tenants WHERE clave='lima-retail'"))[0].id;
assert.ok(cero, 'Lima Retail queda dado de alta como cliente cero');
assert.equal(
  (await q('SELECT tenant_id FROM public.lr_suite_agenda_config'))[0].tenant_id, cero,
  'la configuración que ya existía queda a nombre de Lima Retail');

// ── Ninguna tabla de la Agenda sin cliente ─────────────────────────────────
// Esta es la que evita que el próximo módulo nazca sin cliente: si alguien añade una tabla
// lr_suite_agenda_* y se olvida del tenant_id, esto falla y dice cuál.
const sinTenant = await q(`
  SELECT c.relname FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'lr_suite_agenda_%'
    AND NOT EXISTS (SELECT 1 FROM pg_attribute a
      WHERE a.attrelid=c.oid AND a.attname='tenant_id' AND NOT a.attisdropped)`);
assert.deepEqual(sinTenant, [], 'toda tabla de la Agenda tiene tenant_id');

const sinNotNull = await q(`
  SELECT c.relname FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace
  JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='tenant_id' AND NOT a.attisdropped
  WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'lr_suite_agenda_%'
    AND NOT a.attnotnull`);
assert.deepEqual(sinNotNull, [], 'y tenant_id no puede quedar vacío en ninguna');

// ── Dos clientes, el mismo consumidor, dos conversaciones ──────────────────
// El error de verdad que cerró la migración. Antes esto era imposible: wa_id era la clave.
const sur = (await q(
  "INSERT INTO public.lr_agente_tenants(clave,nombre) VALUES('clinica-sur','Clínica Sur') RETURNING id"))[0].id;
await db.exec('RESET ROLE;SET ROLE service_role;');

const persona = '51987654321';
for (const [tenant, nombre] of [[cero, 'Ana (Lima Retail)'], [sur, 'Ana (Clínica Sur)']]) {
  await q('INSERT INTO public.lr_suite_agenda_conversaciones(tenant_id,wa_id,nombre) VALUES($1,$2,$3)',
    [tenant, persona, nombre]);
}
assert.equal(
  (await q('SELECT count(*)::int n FROM public.lr_suite_agenda_conversaciones WHERE wa_id=$1', [persona]))[0].n,
  2, 'el mismo número deja una conversación por cliente, no una compartida');

// Y el historial no se mezcla: cada mensaje cuelga de la conversación de su cliente.
await q(`INSERT INTO public.lr_suite_agenda_mensajes(tenant_id,wa_id,rol,texto,wa_message_id)
  VALUES($1,$2,'cliente','¿cuánto cuesta Meta Ads?','wamid.lr'),($3,$2,'cliente','¿atienden el sábado?','wamid.sur')`,
  [cero, persona, sur]);
assert.deepEqual(
  (await q(`SELECT texto FROM public.lr_suite_agenda_mensajes WHERE tenant_id=$1 AND wa_id=$2`, [sur, persona]))
    .map((r) => r.texto),
  ['¿atienden el sábado?'],
  'el historial de un cliente no arrastra los mensajes del otro');

// La referencia es compuesta: un mensaje no puede colgar de una conversación de otro cliente.
await assert.rejects(
  q(`INSERT INTO public.lr_suite_agenda_mensajes(tenant_id,wa_id,rol,texto)
     VALUES($1,'51000000000','cliente','suelto')`, [sur]),
  /foreign key|llave externa/i,
  'un mensaje sin conversación de su propio cliente se rechaza');

// ── Los roles son tres y ninguno se pone solo ──────────────────────────────
// De esta columna van a salir permisos: quién compra créditos, quién recibe el aviso del tope y
// quién solo atiende. Así que se comprueba que admite exactamente los tres valores que significan
// algo, que no admite el cuarto que parece razonable —'cliente', que sería «alguien del cliente,
// rango desconocido»— y que **no tiene valor por defecto**: un insert distraído no puede acabar
// regalando la cuenta ni dejando al primer usuario sin poder comprar.
for (const rol of ['admin', 'miembro', 'agencia']) {
  await db.exec(`INSERT INTO public.lr_agente_miembros(user_id, tenant_id, rol)
    VALUES('${uid(rol === 'admin' ? 21 : rol === 'miembro' ? 22 : 23)}', $$${sur}$$, '${rol}')`);
}
assert.equal((await q('SELECT count(*)::int n FROM public.lr_agente_miembros'))[0].n, 3,
  'los tres roles que significan algo entran');

await assert.rejects(
  () => db.query(`INSERT INTO public.lr_agente_miembros(user_id, tenant_id, rol)
    VALUES($1,$2,'cliente')`, [uid(24), sur]),
  /check|restricción/i,
  "'cliente' no es un rol: sería el conjunto de admin y miembro, y la pregunta «¿puede comprar?» no tendría respuesta");

await assert.rejects(
  () => db.query(`INSERT INTO public.lr_agente_miembros(user_id, tenant_id) VALUES($1,$2)`,
    [uid(25), sur]),
  /null|not-null|nulo/i,
  'sin decir el rol no se entra: la columna de permisos no se rellena en silencio');

// ── Cada cliente tiene su propia configuración ─────────────────────────────
// El CHECK que fijaba app_id a un único valor era «una sola agenda» escrito en el esquema.
await q(`INSERT INTO public.lr_suite_agenda_config(app_id,tenant_id,zona_horaria,tope_dia)
  VALUES('clinica-sur',$1,'America/Lima',8)`, [sur]);
assert.equal((await q('SELECT count(*)::int n FROM public.lr_suite_agenda_config'))[0].n, 2,
  'dos clientes, dos configuraciones');
await assert.rejects(
  q('INSERT INTO public.lr_suite_agenda_config(app_id,tenant_id) VALUES($1,$2)', ['otra', sur]),
  /duplicate key|clave duplicada/i,
  'pero nunca dos configuraciones del mismo cliente');

// ── Los huecos y el tope del día son de cada cliente ───────────────────────
// Lunes a viernes de 9 a 18, los dos clientes, para que la única diferencia sea el cliente.
const horario = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [['09:00', '18:00']]])));
await q(`UPDATE public.lr_suite_agenda_config SET horario=$1::jsonb, anticipacion_min=0, tope_dia=1`,
  [horario]);

// Una cita confirmada de Lima Retail no puede gastarle el cupo del día a Clínica Sur.
const lunes = (await q(
  `SELECT (date_trunc('week', now() AT TIME ZONE 'America/Lima')::date + 7) AS d`))[0].d;
await q(`INSERT INTO public.lr_suite_agenda_citas(tenant_id,inicio,fin,nombre)
  VALUES($1, ($2::date || ' 10:00')::timestamp AT TIME ZONE 'America/Lima',
             ($2::date || ' 10:30')::timestamp AT TIME ZONE 'America/Lima', 'Cita de Lima Retail')`,
  [cero, lunes]);

const huecosDe = async (tenant) => (await q(
  'SELECT count(*)::int n FROM public.lr_suite_agenda_huecos($1::date, 1, 30, $2)', [lunes, tenant]))[0].n;
assert.equal(await huecosDe(cero), 0, 'Lima Retail gastó su tope del día y no le quedan huecos');
assert.ok(await huecosDe(sur) > 0, 'y a Clínica Sur le queda el día entero libre');

// Sin p_tenant, el respaldo: el cliente cero. Es lo que hace que la Edge Function y el panel,
// que todavía llaman con tres argumentos, se comporten exactamente como antes.
assert.equal(
  (await q('SELECT count(*)::int n FROM public.lr_suite_agenda_huecos($1::date, 1, 30)', [lunes]))[0].n,
  0, 'una llamada sin cliente sigue siendo la de Lima Retail');

// ── La reserva también ─────────────────────────────────────────────────────
await q('UPDATE public.lr_suite_agenda_config SET tope_dia=4');
const reservar = async (tenant, hora) => (await q(
  `SELECT public.lr_suite_agenda_reservar(($1::date || ' ' || $2)::timestamp AT TIME ZONE 'America/Lima',
     30,'reunion','Ana',null,$3,null,null,null,'{}'::jsonb,'asistente',false,$4) AS r`,
  [lunes, hora, persona, tenant]))[0].r;

const r1 = await reservar(sur, '11:00');
assert.equal(r1.ok, true, 'Clínica Sur reserva en su propio horario');
assert.equal(r1.cita.tenant_id, sur, 'y la cita nace a nombre suyo');
assert.equal(
  (await q('SELECT etapa FROM public.lr_suite_agenda_conversaciones WHERE tenant_id=$1 AND wa_id=$2',
    [sur, persona]))[0].etapa,
  'agendado', 'la reserva mueve la conversación de ese cliente');
assert.equal(
  (await q('SELECT etapa FROM public.lr_suite_agenda_conversaciones WHERE tenant_id=$1 AND wa_id=$2',
    [cero, persona]))[0].etapa,
  'nuevo', 'y no la del otro, aunque sea el mismo número');

// La misma hora, otro cliente: tiene que poder. En PGlite no hay btree_gist, así que aquí la
// restricción anti-choque sigue siendo la global de agenda.sql y esto lo demuestra: por eso la
// migración 20261209093100 existe. Si algún día PGlite trae la extensión, este bloque es el que
// hay que convertir en una comprobación de que sí se puede.
const r2 = await reservar(cero, '11:00');
assert.equal(r2.ok, false, 'sin btree_gist la restricción es global: el segundo cliente choca');
assert.equal(r2.motivo, 'ocupado',
  'y por eso 20261209093100 lleva tenant_id dentro de la restricción (no se puede probar aquí)');

// ── Reinstalar el módulo no deshace el multicliente ────────────────────────
// Esta es la trampa de la casa: agenda.sql es lo que alguien ejecuta a mano cuando hay que
// reinstalar, así que tiene que apartarse de lo que pusieron las migraciones. Sin los guardas,
// esto volvería a dejar la restricción anti-choque global y dos versiones de cada función, y el
// multicliente quedaría roto sin que nadie lo notara.
await db.exec('RESET ROLE;');

// Para que la comprobación de la restricción sirva de algo hay que dejar la base como la deja
// 20261209093100, y aquí no se puede: sin btree_gist no hay restricción por cliente que crear. Lo
// que sí se puede es dejarla con el nombre que esa migración le pone, que es lo único que mira
// agenda.sql antes de decidir si se aparta. Sin el guarda, el reinstalar de abajo volvería a
// añadir la global y la comprobación lo vería.
await db.exec(`ALTER TABLE public.lr_suite_agenda_citas
  RENAME CONSTRAINT lr_suite_agenda_citas_sin_choque TO lr_suite_agenda_citas_sin_choque_por_cliente;`);

await db.exec(readFileSync('../../src/modules/agenda/BBDD/agenda.sql', 'utf8'));

const firmas = async (nombre) => (await q(
  `SELECT count(*)::int n FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
   WHERE s.nspname='public' AND p.proname=$1`, [nombre]))[0].n;
assert.equal(await firmas('lr_suite_agenda_huecos'), 1,
  'después de reinstalar sigue habiendo una sola lr_suite_agenda_huecos');
assert.equal(await firmas('lr_suite_agenda_reservar'), 1,
  'y una sola lr_suite_agenda_reservar: con dos, la llamada de tres argumentos sería ambigua');
assert.ok(
  (await q(`SELECT pg_get_function_arguments(p.oid) AS args FROM pg_proc p
    JOIN pg_namespace s ON s.oid=p.pronamespace
    WHERE s.nspname='public' AND p.proname='lr_suite_agenda_huecos'`))[0].args.includes('p_tenant'),
  'y la que queda es la que sabe de clientes, no la que reinstaló el módulo');

// Y la que de verdad dolería: que agenda.sql vuelva a poner la restricción global.
assert.deepEqual(
  (await q(`SELECT conname FROM pg_constraint
    WHERE conrelid='public.lr_suite_agenda_citas'::regclass AND conname LIKE '%sin_choque%'`))
    .map((r) => r.conname),
  ['lr_suite_agenda_citas_sin_choque_por_cliente'],
  'agenda.sql no volvió a añadir la restricción global encima de la que es por cliente');

// Y la configuración de Clínica Sur sigue ahí: reinstalar no se lleva por delante a un cliente.
assert.equal((await q('SELECT count(*)::int n FROM public.lr_suite_agenda_config'))[0].n, 2,
  'reinstalar el módulo no borra la configuración de los demás clientes');

console.log('PASS: cliente cero, ninguna tabla sin tenant_id, dos conversaciones para el mismo ' +
  'número, historial separado, referencia compuesta, una configuración por cliente, tres roles y ' +
  'ninguno por defecto, huecos y tope ' +
  'por cliente, respaldo al cliente cero, reserva a nombre del cliente y reinstalar el módulo sin ' +
  'deshacer nada.');
await db.close();
