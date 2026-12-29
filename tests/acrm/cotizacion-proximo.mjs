// «Próximo seguimiento» editable: la fecha puesta a mano manda sobre la cadencia, la cola la respeta,
// se borra sola al avanzar el toque o cerrar la cotización, y solo la cambia una cuenta del equipo.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
// ── Las fechas se cuentan desde hoy, no se escriben a mano ─────────────────
// Por lo mismo que en cotizaciones.mjs, que caducó el 27/12/2026: la ventana de seguimiento dura
// 56 días y una fecha de envío fija acaba saliéndose de ella sola. Aquí todas las fechas cuelgan de
// ENVIADA, porque lo que se prueba es el seguimiento puesto a mano RESPECTO AL ENVÍO: que se pueda
// fijar después, no antes, que sobreviva a un guardado y que al avanzar el toque vuelva la cadencia.
//
// Los 35 días pasan de 31 a propósito, igual que allí: así ENVIADA cae siempre en un mes anterior al
// de hoy y ningún caso depende de en qué día del mes se ejecute la prueba.
const dia = (n) => {
  const d = new Date(new Date().toLocaleDateString('en-CA', {timeZone: 'America/Lima'}) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const ENVIADA = dia(-35);
const OTRO_MES = dia(-75);
const VIEJA = dia(-200);

const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${uid(1)}'),('${uid(2)}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES('${uid(1)}','Jorge Luis',true),('${uid(2)}','Diego',true);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_pros_contactos_propios(usuario_id uuid,linkedin_url text,nombre text,apellido text,primera_carga_en timestamptz);
CREATE VIEW public.lr_pros_contactos_unificados AS SELECT DISTINCT linkedin_url FROM public.lr_pros_contactos_propios;
GRANT SELECT ON public.lr_pros_colaboradores,public.lr_pros_contactos_unificados TO authenticated,service_role;
CREATE PUBLICATION supabase_realtime;
-- La fila de cotizaciones que hoy vive en el bloque JSON, con tres casos distintos.
CREATE TABLE public.lr_suite_private_data(key text primary key, payload jsonb);
INSERT INTO public.lr_suite_private_data VALUES('quotes', $q$[
 {"id":"cot-01","cliente":"Oskar Valle","contacto":"Oskar","telefono":"+51 949 037 970","emailContacto":"",
  "servicio":"Gestión Google Ads","montoCotizado":650,"montoFacturado":0,"fechaEnvio":"${ENVIADA}",
  "estado":"Enviada","contactosRealizados":0},
 {"id":"cot-02","cliente":"Juris Group","servicio":"Auditoría Google","montoCotizado":450,
  "montoFacturado":450,"fechaEnvio":"${OTRO_MES}","estado":"Aprobado","contactosRealizados":3,"cantidadContactos":2,"servicioEstandar":"Auditoría Google",
  "contactos":[{"tipo":"correo","fecha":"${dia(-74)}","orden":1,"nota":"Llamada"},{"tipo":"otro","fecha":"${dia(-70)}","orden":2,"nota":""}]},
 {"id":"cot-03","cliente":"Sin fecha","servicio":"Meta Ads","montoCotizado":900,"fechaEnvio":"","estado":"En revisión"},
 {"id":"cot-99","cliente":"De Febrero","servicio":"Google Ads","montoCotizado":300,
  "fechaEnvio":"${VIEJA}","estado":"Enviada","contactosRealizados":0}
]$q$::jsonb);`);

for (const name of [
  '20261109083029_acrm_contacto_compartido.sql',
  '20261109084815_acrm_pacing_acciones.sql',
  '20261109090317_acrm_atribucion_orden_eventos.sql',
  '20261109213000_acrm_embudo_mensajes.sql',
  '20261110010000_acrm_cotizaciones.sql',
  '20261110020000_acrm_cotizaciones_campos.sql',
  // La fecha de envío se lee en hora de Lima: sin esto, una cotización del día 1 cae en el mes
  // anterior y el marcador de más abajo no cuadra.
  '20261208030000_acrm_fecha_envio_en_hora_de_lima.sql',
  '20261212150000_acrm_cotizacion_proximo_seguimiento.sql'
]) await db.exec(readFileSync('../../supabase/migrations/' + name, 'utf8'));

const user = async (n) => db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','${uid(n)}',false);SET ROLE authenticated;`);
const op = async (a, data = {}) => (await db.query('SELECT public.lr_acrm_operar($1,$2) AS r', [a, JSON.stringify(data)])).rows[0].r;
const fila = async (sql, params = []) => (await db.query(sql, params)).rows;
const cot = async (id) => (await fila('SELECT * FROM public.lr_acrm_cotizaciones WHERE id=$1', [id]))[0];
const emb = async (clave) => (await fila('SELECT * FROM public.lr_acrm_embudo WHERE captura=$1', [clave]))[0];
const pendientes = async (clave) =>
  fila("SELECT accion,vence_en::date::text AS dia FROM public.lr_acrm_acciones WHERE captura=$1 AND tipo='cotizacion' AND estado='pendiente'", [clave]);

await user(1);
const proximo = (id, f) => db.query('SELECT public.lr_acrm_cotizacion_proximo($1,$2)', [id, f]);

// cot-01 (recién enviada, 0 toques): la cadencia dice el día siguiente al envío.
await op('cotizacion_toque', { id: 'cot-01', hechos: 0 });
assert.equal((await pendientes('co:cot-01'))[0].dia, dia(-34));
await proximo('cot-01', dia(-26));
assert.equal((await cot('cot-01')).proximo_seguimiento.toISOString?.().slice(0, 10) ?? String((await cot('cot-01')).proximo_seguimiento).slice(0, 10), dia(-26));
assert.equal((await pendientes('co:cot-01'))[0].dia, dia(-26), 'la cola usa la fecha puesta a mano');
// Guardar la cotización por la RPC de siempre no la pisa.
await db.query('SELECT public.lr_acrm_cotizaciones_guardar($1)', [JSON.stringify([{ id: 'cot-01', captura: 'co:cot-01', cliente: 'Oskar Valle', monto: 700, estado: 'enviada', enviada: ENVIADA, contactos_hechos: 0 }])]);
assert.equal((await pendientes('co:cot-01'))[0].dia, dia(-26), 'editar otros campos no la borra');
// Antes del envío no se puede.
await assert.rejects(proximo('cot-01', dia(-66)), /anterior al envío/);
// Avanzar el toque la borra y vuelve la cadencia.
await op('cotizacion_toque', { id: 'cot-01', hechos: 1 });
assert.equal((await cot('cot-01')).proximo_seguimiento, null);
assert.equal((await pendientes('co:cot-01'))[0].dia, dia(-32), 'el segundo toque vuelve a la cadencia');
// Se puede fijar de nuevo y quitar con NULL.
await proximo('cot-01', dia(-16));
assert.equal((await pendientes('co:cot-01'))[0].dia, dia(-16));
await proximo('cot-01', null);
assert.equal((await pendientes('co:cot-01'))[0].dia, dia(-32));
// Cerrar la cotización la borra y retira el toque pendiente.
await proximo('cot-01', dia(-11));
await op('cotizacion', { id: 'cot-01', cliente: 'Oskar Valle', monto: 700, estado: 'aprobada', enviada: ENVIADA, captura: 'co:cot-01' });
assert.equal((await cot('cot-01')).proximo_seguimiento, null);
assert.equal((await pendientes('co:cot-01')).length, 0);
await assert.rejects(proximo('no-existe', dia(0)), /no existe/);
// Una cuenta fuera del equipo no la toca.
await db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','${uid(9)}',false);SET ROLE authenticated;`);
await assert.rejects(proximo('cot-04', dia(0)), /autorizada/);
console.log('PASS cotizacion-proximo: la fecha puesta a mano manda en la cola, sobrevive a editar otros campos, se borra al avanzar el toque o cerrar, no admite fechas anteriores al envío y solo la cambia el equipo.');
