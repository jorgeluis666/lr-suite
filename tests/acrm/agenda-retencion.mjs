// La retención de las dos tablas que crecían para siempre (migración 20261209093400).
//
// Lo que esta prueba cuida de verdad no es que el borrado borre —eso es un DELETE— sino el tope de
// días. La función se llama desde un cron con un número escrito a mano: el día que alguien escriba
// 0, o -1, o deje una variable vacía, el tope es lo único que impide que la tabla se vacíe entera.
// Por eso el patrón de la casa lo tiene, y por eso aquí se comprueba.
//
// Lo que NO cubre: el job de pg_cron, que vive en 20261209093500 porque PGlite no tiene pg_cron.
// Que esté programado se comprueba en la base, con `select jobname, schedule from cron.job`.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
INSERT INTO auth.users VALUES('${uid(1)}','jorgeluis@limaretail.com',now());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.is_lr_suite_pending_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
-- La segunda llave de los permisos (perfiles.sql): aquí el módulo está marcado, que es lo que
-- prueba este archivo. Quien deniega, cuando deniega, es la puerta de arriba.
CREATE FUNCTION public.lr_suite_tiene_modulo(text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION public.lr_suite_tiene_modulo(text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;`);

await db.exec(readFileSync('../../src/modules/agenda/BBDD/agenda.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261209093400_agenda_retencion.sql', 'utf8'));
await db.exec(`GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;`);

// Revisiones repartidas en el tiempo: una de hoy, una de hace 89 días, una de 91 y una de 400.
// 400 y no 365 a propósito: la comparación es `creado_at < now() - 365 días`, estricta, así que una
// fila sembrada exactamente en el límite sobrevive. Probar sobre el borde mide el redondeo de las
// fechas, no la retención.
const sembrar = async () => {
  await db.exec('TRUNCATE public.lr_suite_agenda_revisiones');
  for (const dias of [0, 89, 91, 400]) {
    await db.query(
      `INSERT INTO public.lr_suite_agenda_revisiones(wa_id, veredicto, creado_at)
       VALUES($1,'aprobado', now() - make_interval(days => $2))`,
      [`51${dias}`, dias],
    );
  }
};
const quedan = async () => (await q('SELECT count(*)::int n FROM public.lr_suite_agenda_revisiones'))[0].n;

// ── Noventa días: se va lo viejo y se queda lo de dentro ───────────────────
await sembrar();
assert.equal(await quedan(), 4, 'se sembraron cuatro');
const borradas = (await q('SELECT public.lr_suite_agenda_revisiones_limpiar(90) AS n'))[0].n;
assert.equal(borradas, 2, 'devuelve cuántas borró, que es lo que permite ver si funciona');
assert.equal(await quedan(), 2, 'quedan la de hoy y la de hace 89 días');
assert.deepEqual(
  (await q('SELECT wa_id FROM public.lr_suite_agenda_revisiones ORDER BY wa_id')).map((f) => f.wa_id),
  ['510', '5189'],
  'y son exactamente esas dos');

// ── El tope de días: lo que protege y lo que no ────────────────────────────
// Esto salió escribiendo la prueba, y conviene que esté dicho sin adornos porque es fácil leer el
// `least(greatest(…, 7), 365)` del patrón de la casa y suponer más de lo que hace:
//
//   · Un nulo sí cae en los 90 días, porque es lo que dice el `coalesce`. Una variable que llegue
//     vacía al cron, por tanto, no hace daño.
//   · Pero un **0 o un negativo NO se comportan como 90: se comportan como 7.** El tope impide que
//     la tabla se vacíe entera, y nada más. Un número mal escrito en el cron se lleva por delante
//     todo lo que tenga más de una semana, y eso no lo avisa nadie.
//
// O sea que el tope es una red contra el desastre total, no contra un número equivocado. Lo que de
// verdad protege los 90 días es que estén escritos en el job y que alguien los lea (093500).
await sembrar();
await db.query('SELECT public.lr_suite_agenda_revisiones_limpiar($1)', [null]);
assert.equal(await quedan(), 2, 'un nulo cae en los 90 días por el coalesce');

for (const dias of [0, -1, 3]) {
  await sembrar();
  await db.query('SELECT public.lr_suite_agenda_revisiones_limpiar($1)', [dias]);
  assert.equal(await quedan(), 1,
    `con ${dias} el tope lo sube a 7 días, no a 90: se queda solo lo de esta semana`);
}

// Y por arriba: 365 es el techo, así que un número enorme no es «no borres nada».
await sembrar();
await db.query('SELECT public.lr_suite_agenda_revisiones_limpiar(99999)');
assert.equal(await quedan(), 3, 'con 99999 se acota a 365 y se va la de hace 400 días');

// ── Quién puede ejecutarla ─────────────────────────────────────────────────
// Borra datos, así que no la puede llamar una sesión del navegador.
for (const rol of ['anon', 'authenticated']) {
  assert.equal(
    (await q(`SELECT count(*)::int n FROM information_schema.role_routine_grants
              WHERE routine_name='lr_suite_agenda_revisiones_limpiar' AND grantee=$1`, [rol]))[0].n,
    0, `${rol} no puede ejecutar el limpiador`);
}
assert.equal(
  (await q(`SELECT count(*)::int n FROM information_schema.role_routine_grants
            WHERE routine_name='lr_suite_agenda_revisiones_limpiar' AND grantee='service_role'`))[0].n,
  1, 'y la service_role sí, que es quien la llama desde el cron');

assert.equal(
  (await q(`SELECT prosecdef FROM pg_proc WHERE proname='lr_suite_agenda_revisiones_limpiar'`))[0].prosecdef,
  true, 'es security definer, como su gemela del log');

// ── Y lo que NO se borra, que es la promesa de la baja ─────────────────────
// «Las conversaciones te las llevas» vive en otras dos tablas. Si algún día alguien añade aquí un
// borrado de mensajes para ganar espacio, esta prueba lo caza.
await db.exec(`INSERT INTO public.lr_suite_agenda_conversaciones(wa_id) VALUES('51999');
INSERT INTO public.lr_suite_agenda_mensajes(wa_id, rol, texto, creado_at)
VALUES('51999','cliente','hola de hace dos años', now() - make_interval(days => 730));`);
await db.query('SELECT public.lr_suite_agenda_revisiones_limpiar(90)');
assert.equal((await q(`SELECT count(*)::int n FROM public.lr_suite_agenda_mensajes`))[0].n, 1,
  'un mensaje de hace dos años sigue ahí: la retención no toca lo que el cliente se lleva');
assert.equal((await q(`SELECT count(*)::int n FROM public.lr_suite_agenda_conversaciones`))[0].n, 1,
  'ni las conversaciones');

console.log('PASS retención: borra las revisiones de más de 90 días y deja las de dentro, devuelve ' +
  'cuántas borró, el tope de días impide que un 0 o un negativo vacíen la tabla, 365 es el techo, ' +
  'solo la service_role la ejecuta, y los mensajes y conversaciones del cliente no se tocan.');
