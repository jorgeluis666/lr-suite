// La migración de los módulos del bot de la Agenda (20261218150000): reglas «Siempre / Nunca» por
// módulo y el interruptor modulos_activos.
//
// Corre el esquema de verdad —agenda.sql y la migración del multicliente— y encima la migración
// nueva, no una maqueta, y entra como un usuario con sesión: service_role se salta la RLS y no
// probaría nada. La puerta es la de la Suite (dos correos), no la del producto.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const aqui = (ruta) => new URL(ruta, import.meta.url);
const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const JORGE = uid(1), AJENO = uid(9);
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
INSERT INTO auth.users VALUES('${JORGE}','jorgeluis@limaretail.com',now()),('${AJENO}','ana@clinicasur.pe',now());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.is_lr_suite_pending_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL
    AND lower(u.email) IN ('jorgeluis@limaretail.com','diegomachuca@limaretail.com')) $$;
CREATE FUNCTION public.lr_suite_tiene_modulo(text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION public.lr_suite_tiene_modulo(text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;`);

await db.exec(readFileSync(aqui('../../src/modules/agenda/BBDD/agenda.sql'), 'utf8'));
await db.exec(readFileSync(aqui('../../supabase/migrations/20261209093000_agente_multicliente.sql'), 'utf8'));
const migracion = readFileSync(aqui('../../supabase/migrations/20261218150000_agenda_modulos_reglas.sql'), 'utf8');
await db.exec(migracion);
await db.exec(migracion); // se puede correr más de una vez
await db.exec(`GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;`);
await db.exec(`GRANT usage, select ON ALL SEQUENCES IN SCHEMA public TO authenticated;`);

const cero = (await q("SELECT id FROM public.lr_agente_tenants WHERE clave='lima-retail'"))[0].id;
const comoJorge = async (sql, p = []) => {
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${JORGE}';`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec(`reset role; reset request.jwt.claim.sub;`); }
};
const comoAjeno = async (sql, p = []) => {
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${AJENO}';`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec(`reset role; reset request.jwt.claim.sub;`); }
};

// ── La tabla cumple la regla de la Agenda: lleva su cliente ────────────────
assert.equal((await q(`select count(*)::int n from pg_attribute a join pg_class c on c.oid=a.attrelid
  where c.relname='lr_suite_agenda_modulos_reglas' and a.attname='tenant_id' and a.attnotnull`))[0].n, 1,
  'la tabla lleva tenant_id y no puede quedar vacío');

// ── El interruptor: los cuatro por defecto, y ninguna cuenta cambia ────────
assert.deepEqual((await q(`select modulos_activos from public.lr_suite_agenda_config where tenant_id=$1`, [cero]))[0].modulos_activos,
  ['reserva', 'humano', 'seguimiento', 'cierre'], 'la cuenta que ya existía queda con los cuatro módulos');
await assert.rejects(
  () => db.exec(`update public.lr_suite_agenda_config set modulos_activos = array['reserva','cobro']`),
  /check|violates/i, 'una clave que no es de este bot se rechaza (cobro es del Agente, no de aquí)');
await db.exec(`update public.lr_suite_agenda_config set modulos_activos = array['reserva','humano']`);
await db.exec(`update public.lr_suite_agenda_config set modulos_activos = array['reserva','humano','seguimiento','cierre']`);

// ── Las reglas: quien tiene la puerta las ve y las escribe; quien no, nada ─
await comoJorge(`insert into public.lr_suite_agenda_modulos_reglas(modulo, tipo, texto) values('reserva','siempre','Pregunta por la sede')`);
assert.equal((await comoJorge(`select count(*)::int n from public.lr_suite_agenda_modulos_reglas`))[0].n, 1, 'Jorge ve su regla');
assert.equal((await comoJorge(`select tenant_id from public.lr_suite_agenda_modulos_reglas`))[0].tenant_id, cero,
  'y queda a nombre del cliente cero, como el resto de la Agenda');
assert.equal((await comoAjeno(`select count(*)::int n from public.lr_suite_agenda_modulos_reglas`))[0].n, 0,
  'alguien fuera de la lista de la Suite no ve nada');
await assert.rejects(
  () => comoAjeno(`insert into public.lr_suite_agenda_modulos_reglas(modulo, tipo, texto) values('reserva','nunca','Una intrusa')`),
  /policy|política|row-level/i, 'ni puede escribir');
await assert.rejects(
  () => db.exec(`set role anon; insert into public.lr_suite_agenda_modulos_reglas(modulo, tipo, texto) values('reserva','nunca','Anónimo')`),
  /permission|permiso|denied/i, 'y anon no llega a la tabla');
await db.exec(`reset role`);

// ── El tope de 10 por módulo, en la base ───────────────────────────────────
for (let i = 1; i < 10; i++) {
  await comoJorge(`insert into public.lr_suite_agenda_modulos_reglas(modulo, tipo, texto, orden) values('reserva','nunca',$1,$2)`, [`Regla ${i}`, i]);
}
await assert.rejects(
  () => comoJorge(`insert into public.lr_suite_agenda_modulos_reglas(modulo, tipo, texto) values('reserva','siempre','La once')`),
  /10 reglas/, 'la regla 11 del mismo módulo se rechaza');
await comoJorge(`insert into public.lr_suite_agenda_modulos_reglas(modulo, tipo, texto) values('humano','siempre','Otro módulo, otro cupo')`);
assert.equal((await comoJorge(`update public.lr_suite_agenda_modulos_reglas set texto='Editada y vale' where texto='Regla 1' returning 1`)).length, 1,
  'editar el texto no cuenta contra el tope');

// ── Los límites que el panel no puede saltarse ─────────────────────────────
for (const [modulo, tipo, texto, por] of [
  ['cierre', 'siempre', 'ab', 'un texto de menos de 3 letras'],
  ['cierre', 'siempre', 'x'.repeat(301), 'un texto de más de 300'],
  ['cobro', 'siempre', 'Un módulo del Agente', 'un módulo que no es de este bot'],
  ['cierre', 'quizas', 'Un tipo que no existe', 'un tipo que no existe'],
]) {
  await assert.rejects(
    () => comoJorge(`insert into public.lr_suite_agenda_modulos_reglas(modulo, tipo, texto) values($1,$2,$3)`, [modulo, tipo, texto]),
    /check|violates/i, `se rechaza ${por}`);
}

console.log('PASS módulos del bot de la Agenda: la migración corre dos veces, el interruptor deja los cuatro por defecto y rechaza claves ajenas, las reglas siguen la puerta de la Suite, el tope de 10 está en la base y los límites del texto no se saltan.');
