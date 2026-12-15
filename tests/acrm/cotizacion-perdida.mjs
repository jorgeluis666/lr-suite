// «Marcar como perdida»: la migración 20261215100000 y el puente acrm-cotizaciones.js contra la base
// de verdad (PGlite). Que el motivo sea obligatorio, que «Otro» pida detalle, que la pérdida cierre la
// cotización con su fecha, mueva el embudo y retire el siguiente toque, que una aprobada no se pueda
// perder, que reabrir borre el motivo y que solo el equipo pueda hacerlo.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${uid(1)}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES('${uid(1)}','Jorge Luis',true);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_pros_contactos_propios(usuario_id uuid,linkedin_url text,nombre text,apellido text,primera_carga_en timestamptz);
CREATE VIEW public.lr_pros_contactos_unificados AS SELECT DISTINCT linkedin_url FROM public.lr_pros_contactos_propios;
GRANT SELECT ON public.lr_pros_colaboradores,public.lr_pros_contactos_unificados TO authenticated,service_role;
CREATE PUBLICATION supabase_realtime;
CREATE TABLE public.lr_suite_private_data(key text primary key, payload jsonb);
INSERT INTO public.lr_suite_private_data VALUES('quotes', $q$[
 {"id":"cot-01","cliente":"Oskar Valle","servicio":"Google Ads","montoCotizado":650,"fechaEnvio":"2999-01-01","estado":"Enviada"},
 {"id":"cot-02","cliente":"Juris Group","servicio":"Auditoría","montoCotizado":450,"fechaEnvio":"2026-10-20","estado":"Aprobado"},
 {"id":"cot-03","cliente":"Otra","servicio":"Meta Ads","montoCotizado":900,"fechaEnvio":"2999-01-02","estado":"En revisión"}
]$q$::jsonb);`);
for (const name of [
  '20261109083029_acrm_contacto_compartido.sql', '20261109084815_acrm_pacing_acciones.sql',
  '20261109090317_acrm_atribucion_orden_eventos.sql', '20261109213000_acrm_embudo_mensajes.sql',
  '20261110010000_acrm_cotizaciones.sql', '20261110020000_acrm_cotizaciones_campos.sql',
  '20261110030000_acrm_cotizado_sigue_a_enviada.sql', '20261208030000_acrm_fecha_envio_en_hora_de_lima.sql', '20261212150000_acrm_cotizacion_proximo_seguimiento.sql',
  '20261215100000_acrm_cotizacion_perdida.sql'
]) await db.exec(readFileSync('../../supabase/migrations/' + name, 'utf8'));
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false);SET ROLE authenticated;`);

const fila = async (sql, p = []) => (await db.query(sql, p)).rows;
const cot = async (id) => (await fila('SELECT * FROM public.lr_acrm_cotizaciones WHERE id=$1', [id]))[0];
const pendientes = async (id) => (await fila("SELECT count(*)::int n FROM public.lr_acrm_acciones WHERE captura=$1 AND tipo='cotizacion' AND estado='pendiente'", ['co:' + id]))[0].n;

const client = {
  async rpc(name, args) {
    try {
      if (name === 'lr_acrm_cotizacion_perdida') {
        await db.query('SELECT public.lr_acrm_cotizacion_perdida($1,$2,$3)', [args.p_id, args.p_motivo, args.p_detalle]);
        return {data: null, error: null};
      }
      if (name === 'lr_acrm_cotizaciones_guardar') {
        const r = await db.query('SELECT public.lr_acrm_cotizaciones_guardar($1) AS r', [JSON.stringify(args.p_items)]);
        return {data: r.rows[0].r, error: null};
      }
    } catch (error) { return {data: null, error: {message: error.message}}; }
    throw new Error('rpc inesperada ' + name);
  },
  from() {
    const q = {select() { return q; }, eq() { return q; }, order() { return q; }, limit() { return q; }, maybeSingle() { return q; },
      then(resolve, reject) { db.query("SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]') AS d FROM public.lr_acrm_cotizaciones q").then((r) => resolve({data: r.rows[0].d, error: null}), reject); }};
    return q;
  }
};
const ctx = {window: {}};
vm.runInNewContext(readFileSync('../../src/modules/prospeccion/acrm-cotizaciones.js', 'utf8'), ctx);
const api = ctx.window.LRACRMCotizaciones;

// Sembrar: las tres entran por el puente, como en la pantalla.
for (const q of await api.cargar(client)) await api.guardar(client, q);
assert.equal(await pendientes('cot-01'), 1, 'una cotización viva tiene su siguiente toque en la cola');

// Validación en el navegador y en la base.
assert.match(api.validarPerdida('', ''), /motivo/);
assert.match(api.validarPerdida('otro', '  '), /detalle/);
assert.equal(api.validarPerdida('precio', ''), '');
await assert.rejects(api.marcarPerdida(client, 'cot-01', '', ''), /motivo/);
await assert.rejects(api.marcarPerdida(client, 'cot-01', 'otro', ''), /detalle/);
const cruda = await client.rpc('lr_acrm_cotizacion_perdida', {p_id: 'cot-01', p_motivo: 'inventado', p_detalle: null});
assert.match(cruda.error.message, /motivo/, 'la base rechaza un motivo que no está en la lista');
assert.equal((await cot('cot-01')).estado, 'enviada', 'un intento fallido no cambia nada');

// Marcar como perdida.
await api.marcarPerdida(client, 'cot-01', 'precio', '  Pidieron 20% menos  ');
let c = await cot('cot-01');
assert.equal(c.estado, 'perdida');
assert.equal(c.motivo_perdida, 'precio');
assert.equal(c.detalle_perdida, 'Pidieron 20% menos', 'el detalle se guarda sin espacios sobrantes');
assert.ok(c.perdida_en, 'queda la fecha y hora de cierre');
assert.equal((await fila("SELECT etapa FROM public.lr_acrm_embudo WHERE captura='co:cot-01'"))[0].etapa, 'perdido', 'el embudo la ve perdida');
assert.equal(await pendientes('cot-01'), 0, 'sin siguiente toque en la cola');

// Vuelve a leerse en la pantalla con sus campos.
const leida = (await api.cargar(client)).find((q) => q.id === 'cot-01');
assert.equal(leida.estado, 'Perdido');
assert.equal(leida.motivoPerdida, 'precio');
assert.equal(api.textoMotivo(leida.motivoPerdida), 'Precio muy alto');
assert.ok(leida.perdidaEn);

// Guardar la ficha de una perdida no le borra el motivo ni mueve la fecha.
const antes = c.perdida_en;
await api.guardar(client, {...leida, gastos: 10});
c = await cot('cot-01');
assert.equal(c.motivo_perdida, 'precio');
assert.equal(c.perdida_en.toISOString(), antes.toISOString());

// «Otro» con detalle; el motivo se puede corregir sin mover la fecha de cierre.
await api.marcarPerdida(client, 'cot-01', 'otro', 'Cerró la empresa');
c = await cot('cot-01');
assert.equal(c.motivo_perdida, 'otro');
assert.equal(c.perdida_en.toISOString(), antes.toISOString());

// Una aprobada no se pierde.
await assert.rejects(api.marcarPerdida(client, 'cot-02', 'precio', ''), /aprobada/);
assert.equal((await cot('cot-02')).estado, 'aprobada');
await assert.rejects(api.marcarPerdida(client, 'no-existe', 'precio', ''), /no existe/);

// Perdida por la ficha (sin pasar por el botón) también sella la fecha; reabrirla borra el motivo.
const tres = (await api.cargar(client)).find((q) => q.id === 'cot-03');
await api.guardar(client, {...tres, estado: 'Perdido'});
c = await cot('cot-03');
assert.equal(c.estado, 'perdida');
assert.ok(c.perdida_en, 'perdida desde la ficha también lleva fecha');
assert.equal(c.motivo_perdida, null);
await api.marcarPerdida(client, 'cot-03', 'competencia', '');
await api.guardar(client, {...(await api.cargar(client)).find((q) => q.id === 'cot-03'), estado: 'En revisión'});
c = await cot('cot-03');
assert.deepEqual([c.estado, c.motivo_perdida, c.detalle_perdida, c.perdida_en], ['revision', null, null, null], 'reabrirla borra el motivo y la fecha');

// Sin permisos.
await db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','${uid(9)}',false);SET ROLE authenticated;`);
await assert.rejects(api.marcarPerdida(client, 'cot-03', 'precio', ''), /autorizada/);

// Sin la migración, el mensaje dice qué aplicar.
const sinMigracion = {rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function public.lr_acrm_cotizacion_perdida'}})};
await assert.rejects(api.marcarPerdida(sinMigracion, 'cot-03', 'precio', ''), /20261215100000/);

console.log('PASS cotizacion-perdida: el motivo es obligatorio (y «Otro» pide detalle), la pérdida cierra con fecha, mueve el embudo y saca el toque de la cola, una aprobada no se pierde, perderla desde la ficha también sella la fecha, reabrirla borra el motivo y solo el equipo puede hacerlo.');
