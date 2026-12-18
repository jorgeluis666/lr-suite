// La bitácora del asistente acepta lo que el motor le escribe.
//
// El fallo que cierra esta prueba: el CHECK de `lr_suite_agenda_log.origen` admitía cinco
// orígenes y el motor escribía siete. `voz` y `datos` violaban la restricción, el catch de
// anotar() se comía el error —a propósito, para no cortar la conversación— y esos cinco apuntes
// no se escribieron nunca. Nada avisó: `supabase functions deploy` empaqueta con esbuild, que
// borra los tipos sin comprobarlos, así que las llamadas que contradecían el tipo `Origen` se
// desplegaron sin una queja.
//
// Por eso aquí se comparan **tres** listas que tienen que decir lo mismo:
//   1. el CHECK, leído de la base después de aplicar el SQL de verdad;
//   2. el tipo `Origen` de supabase/functions/_shared/base.ts;
//   3. los orígenes que las Edge Functions pasan de verdad a anotar().
//
// Si alguien añade un origen en el código y se olvida del SQL (o al revés), esto falla y dice
// cuál. Eso es lo que no existía.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const db = new PGlite();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const FUNCIONES = '../../supabase/functions';

// Lo que Supabase ya trae y la Agenda da por hecho.
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.is_lr_suite_pending_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION public.lr_suite_tiene_modulo(text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION public.lr_suite_tiene_modulo(text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT true $$;`);

// El módulo tal cual se instala. Si no corre, la prueba falla aquí: es el archivo que alguien
// va a ejecutar en Supabase.
const AGENDA = readFileSync('../../src/modules/agenda/BBDD/agenda.sql', 'utf8');
await db.exec(AGENDA);

const literales = (texto) => [...texto.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
const delCheck = async () => {
  const filas = await q(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conname = 'lr_suite_agenda_log_origen_check'`);
  assert.equal(filas.length, 1, 'el CHECK de origen existe y se llama igual en todas partes');
  return literales(filas[0].def).sort();
};

const ESPERADOS = ['agenda', 'calendar', 'claude', 'datos', 'panel', 'push', 'validacion', 'voz', 'webhook'];

// ── 1. El CHECK, tal como queda instalado ──────────────────────────────────
assert.deepEqual(await delCheck(), ESPERADOS,
  'el CHECK de la bitácora admite los nueve orígenes del motor');

// ── 2. Idempotencia, en los dos órdenes ────────────────────────────────────
// La migración puede correr antes o después del archivo del módulo —quien reinstala el módulo
// vuelve a pasar agenda.sql—, y las dos cosas tienen que dejar lo mismo.
// Las migraciones van en orden: la de `datos`/`voz` estrecha el CHECK a siete y la de
// `agenda`/`push` lo deja en nueve.
await db.exec(readFileSync('../../supabase/migrations/20261211070000_agenda_log_origenes.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261218120000_agenda_log_origenes_agenda_push.sql', 'utf8'));
assert.deepEqual(await delCheck(), ESPERADOS, 'aplicar las migraciones encima no cambia nada');
await db.exec(AGENDA);
assert.deepEqual(await delCheck(), ESPERADOS, 'y reinstalar el módulo encima tampoco');

// ── 3. Los nueve entran de verdad, y lo que no es un origen no ─────────────
// Lo que de verdad importaba: que el insert pase. Antes, estos dos reventaban en silencio.
for (const origen of ESPERADOS) {
  await q('INSERT INTO public.lr_suite_agenda_log(nivel,origen,evento) VALUES($1,$2,$3)',
    ['info', origen, `prueba de ${origen}`]);
}
assert.equal(Number((await q('SELECT count(*) AS n FROM public.lr_suite_agenda_log'))[0].n), ESPERADOS.length,
  'los nueve apuntes quedan escritos');

await assert.rejects(
  () => q('INSERT INTO public.lr_suite_agenda_log(nivel,origen,evento) VALUES($1,$2,$3)',
    ['info', 'inventado', 'esto no debe entrar']),
  /lr_suite_agenda_log_origen_check/,
  'y el CHECK sigue cerrando: un origen que nadie escribe no entra');

// ── 4. El tipo de TypeScript dice lo mismo que el SQL ──────────────────────
const base = readFileSync(join(FUNCIONES, '_shared/base.ts'), 'utf8');
const tipo = base.match(/export type Origen =([\s\S]*?);/);
assert.ok(tipo, 'el tipo Origen sigue estando en _shared/base.ts');
assert.deepEqual([...tipo[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort(), ESPERADOS,
  'el tipo Origen y el CHECK dicen lo mismo');

// ── 5. Y lo que las Edge Functions escriben de verdad ──────────────────────
// Esta es la que habría cazado el fallo: no mira los tipos, mira las llamadas.
const ts = [];
const recorrer = (dir) => {
  for (const entrada of readdirSync(dir, {withFileTypes: true})) {
    if (entrada.name.startsWith('.') || entrada.name === 'node_modules') continue;
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) recorrer(ruta);
    else if (entrada.name.endsWith('.ts')) ts.push(ruta);
  }
};
recorrer(FUNCIONES);
assert.ok(ts.length > 10, `se leyeron las Edge Functions (${ts.length} archivos .ts)`);

// Un origen pasado en una variable no se puede leer aquí. El único es guardarMedia(), cuyo
// parámetro ya está acotado por tipo a 'webhook' | 'panel', los dos en el CHECK. Si aparece otro,
// esta prueba falla y hay que ir a mirarlo: puede ser el mismo fallo otra vez.
const CON_VARIABLE = ['_shared/media.ts'];
const escritos = new Set();
const sinLeer = [];

for (const ruta of ts) {
  const texto = readFileSync(ruta, 'utf8');
  const relativa = ruta.slice(FUNCIONES.length + 1).replace(/\\/g, '/');
  // El segundo argumento de anotar(nivel, origen, …), con o sin saltos de línea.
  for (const llamada of texto.matchAll(/\banotar\(\s*(?:"[a-z]+"|\w+)\s*,\s*([^,]+?)\s*,/g)) {
    const argumento = llamada[1].trim();
    const literal = argumento.match(/^"([a-z_]+)"$/);
    if (literal) escritos.add(literal[1]);
    else if (!CON_VARIABLE.includes(relativa)) sinLeer.push(`${relativa}: anotar(…, ${argumento}, …)`);
  }
}

assert.deepEqual(sinLeer, [],
  'todo origen que se escribe es un literal, salvo los sitios ya revisados');
assert.ok(escritos.size >= 7, `se leyeron los orígenes de las llamadas (${escritos.size})`);

const fuera = [...escritos].filter((origen) => !ESPERADOS.includes(origen)).sort();
assert.deepEqual(fuera, [],
  `el motor escribe orígenes que la base rechaza: ${fuera.join(', ')}. ` +
  'Hay que añadirlos al CHECK de lr_suite_agenda_log y al tipo Origen, o dejar de escribirlos.');

console.log(`Todo en orden: ${ESPERADOS.length} orígenes, los mismos en el SQL, en el tipo y en las ${escritos.size} llamadas.`);
