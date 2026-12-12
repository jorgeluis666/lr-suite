// El primer mensaje de WhatsApp a quien se registra en el demo de Power KPI
// (20261212120000_acrm_primer_contacto.sql). Corre contra las migraciones reales en PGlite.
//
// Lo que se comprueba es lo que no se puede equivocar en un envío automático a personas: que sin la
// casilla marcada no entre nada en la cola, que el interruptor de fábrica esté apagado, que lo que
// lleva días esperando caduque, que a quien ya escribió no le salga una plantilla encima, que el tope
// diario frene, que el lead de Power KPI use la clave que luego usará el webhook de WhatsApp y que
// un lead que ya estaba en el ACRM no cambie de canal.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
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
CREATE TABLE public.lr_suite_notificaciones_claves(id text primary key, clave text NOT NULL);`);
for (const name of [
  '20261109083029_acrm_contacto_compartido.sql', '20261109084815_acrm_pacing_acciones.sql',
  '20261109090317_acrm_atribucion_orden_eventos.sql', '20261109213000_acrm_embudo_mensajes.sql', '20261110090000_acrm_bot_whatsapp.sql',
  '20261110010000_acrm_cotizaciones.sql', '20261110020000_acrm_cotizaciones_campos.sql',
  '20261110070000_acrm_hitos.sql', '20261111100000_acrm_rubro_empresa_web.sql',
  '20261114110000_acrm_telefono.sql',
  '20261119093000_acrm_ads_library.sql', '20261123090000_acrm_hoja_texto.sql',
  '20261124150000_acrm_hoja_origen.sql', '20261124180000_acrm_perfil_publico.sql',
  '20261126120000_acrm_hoja_contacto.sql', '20261127090000_acrm_nexus.sql',
  '20261201120000_acrm_tandas.sql', '20261211120000_acrm_powerkpi.sql'
]) await db.exec(readFileSync('../../supabase/migrations/' + name, 'utf8'));
// La migración de las tandas pone el esquema `private`; el servicio tiene que poder entrar.
await db.exec('GRANT USAGE ON SCHEMA private TO service_role;');
// Dos veces: se instala desde un workflow y nadie se acuerda de si ya corrió.
for (let i = 0; i < 2; i++) await db.exec(readFileSync('../../supabase/migrations/20261212120000_acrm_primer_contacto.sql', 'utf8'));

const clave = (await db.query(`SELECT clave FROM public.lr_suite_notificaciones_claves WHERE id='acrm-ingesta'`)).rows[0].clave;
const PID = '1356623830876662';

const q = async (sql, params = []) => { await db.exec('RESET ROLE;'); return (await db.query(sql, params)).rows; };
const comoAnon = () => db.exec('RESET ROLE; SET ROLE anon;');
const comoServicio = () => db.exec('RESET ROLE; SET ROLE service_role;');
// Nexus llama con la clave publicable: el rol es anon.
const registrar = async (datos) => {
  await comoAnon();
  const r = (await db.query('SELECT public.lr_acrm_captura_externa($1,$2) AS r', [clave, JSON.stringify(datos)])).rows[0].r;
  await db.exec('RESET ROLE;');
  return r;
};
const cola = async () => q(`SELECT d.telefono,d.nombre,d.estado,d.captura,d.huella,d.motivo,d.consentimiento_en,d.consentimiento_fuente
  FROM public.lr_acrm_tanda_destinos d JOIN public.lr_acrm_primer_contacto_config c ON c.tanda=d.tanda ORDER BY d.telefono`);
const siguiente = async () => {
  await comoServicio();
  const r = (await db.query('SELECT public.lr_acrm_primer_contacto_siguiente() AS r')).rows[0].r;
  await db.exec('RESET ROLE;');
  return r;
};
const config = async (set) => q(`UPDATE public.lr_acrm_primer_contacto_config SET ${set} RETURNING *`);

// ── De fábrica ─────────────────────────────────────────────────────────────
const c0 = (await q('SELECT * FROM public.lr_acrm_primer_contacto_config'))[0];
assert.equal(c0.activo, false, 'el interruptor viene APAGADO: nada sale hasta que alguien lo encienda');
assert.equal((await q('SELECT count(*)::int AS n FROM public.lr_acrm_primer_contacto_config'))[0].n, 1,
  'repetir la migración no abre una segunda configuración');
assert.equal((await q(`SELECT count(*)::int AS n FROM public.lr_acrm_tandas WHERE nombre='Power KPI · primer contacto'`))[0].n, 1,
  'ni una segunda tanda');
assert.equal(c0.tope_diario, 30);
assert.equal(c0.vigencia_horas, 48);

// ── Sin la casilla, el lead entra y el mensaje no ─────────────────────────
// Todavía no hay ningún lead de WhatsApp: no se sabe el número del negocio y la clave es la de siempre.
let r = await registrar({origen: 'powerkpi', nombre: 'Ana Pérez', correo: 'ana@example.test', telefono: '987 654 321'});
assert.equal(r.clave, 'nx:ana@example.test', 'sin número del negocio, la clave de siempre');
assert.equal(r.primer_contacto, false, 'sin la casilla no entra en la cola');
assert.equal((await q(`SELECT telefono FROM public.lr_acrm_capturas WHERE clave='nx:ana@example.test'`))[0].telefono, '51987654321',
  'pero el teléfono se guarda, normalizado, con el 51 de los celulares de nueve');
assert.equal((await cola()).length, 0);

// ── Con la casilla: la clave es la que usará el webhook de WhatsApp ───────
// Aparece un lead de WhatsApp real: de él se deduce el número del negocio.
await q(`INSERT INTO public.lr_acrm_capturas(clave,canal,nombre,capturado_en,telefono) VALUES
  ('wa:${PID}:51900000001','directo','Otro',now(),'51900000001'),
  ('wa:0:51911111111','meta_whatsapp','Inventado por una tanda',now(),'51911111111')`);
r = await registrar({origen: 'powerkpi', nombre: 'Luis Gómez Ruiz', correo: 'luis@example.test',
  telefono: '+51 912 345 678', consentimiento_whatsapp: true, empresa: 'Tienda Luis'});
assert.equal(r.clave, `wa:${PID}:51912345678`, 'la clave del lead es la que reconstruye el webhook cuando escriba');
assert.equal(r.canal, 'nexus_powerkpi', 'y sigue en el canal PowerKpi');
assert.equal(r.primer_contacto, true);
const luis = (await q(`SELECT canal,nombre,correo,telefono,empresa FROM public.lr_acrm_capturas WHERE clave=$1`, [r.clave]))[0];
assert.deepEqual(luis, {canal: 'nexus_powerkpi', nombre: 'Luis Gómez Ruiz', correo: 'luis@example.test', telefono: '51912345678', empresa: 'Tienda Luis'});
assert.equal((await q(`SELECT count(*)::int AS n FROM public.lr_acrm_capturas WHERE correo='luis@example.test'`))[0].n, 1,
  'una persona, un lead');
let fila = (await cola())[0];
assert.equal(fila.telefono, '51912345678');
assert.equal(fila.nombre, 'Luis', 'se le saluda por el primer nombre, no por el nombre completo');
assert.equal(fila.estado, 'aprobado', 'nace aprobado: la aprobación es su consentimiento');
assert.equal(fila.huella.length, 32, 'con la huella de lo que se le va a mandar');
assert.equal(fila.captura, r.clave);
assert.ok(fila.consentimiento_en, 'queda dicho cuándo lo dio');
assert.equal(fila.consentimiento_fuente, 'formulario del demo de Power KPI', 'y dónde');

// La misma persona otra vez no entra dos veces en la cola, ni abre otra ficha.
const otra = await registrar({origen: 'powerkpi', nombre: 'Luis Gómez Ruiz', correo: 'luis@example.test',
  telefono: '912345678', consentimiento_whatsapp: true});
assert.equal(otra.clave, r.clave);
assert.equal(otra.primer_contacto, false, 'una persona, un mensaje');
assert.equal((await cola()).length, 1);
// Y el mismo teléfono con otro correo: es la misma ficha, no una nueva.
const mismoTel = await registrar({origen: 'powerkpi', nombre: 'Luis', correo: 'luis.otro@example.test',
  telefono: '912345678', consentimiento_whatsapp: true});
assert.equal(mismoTel.clave, r.clave, 'el teléfono ya estaba en el ACRM: es ese lead');
assert.equal((await cola()).length, 1);

// ── Lo que NO entra en la cola ────────────────────────────────────────────
assert.equal((await registrar({origen: 'powerkpi', nombre: '', correo: 'sinnombre@example.test',
  telefono: '913000001', consentimiento_whatsapp: true})).primer_contacto, false,
  'sin nombre al que saludar no entra: Meta no acepta una variable vacía y un correo no es un nombre');
assert.equal((await registrar({origen: 'demo', nombre: 'Del Demo', correo: 'demo@example.test',
  telefono: '913000002', consentimiento_whatsapp: true})).primer_contacto, false, 'solo el origen Power KPI');
assert.equal((await registrar({origen: 'powerkpi', nombre: 'Sin Teléfono', correo: 'sintel@example.test',
  consentimiento_whatsapp: true})).primer_contacto, false, 'sin teléfono no hay a quién escribirle');
assert.equal((await registrar({origen: 'powerkpi', nombre: 'Número Malo', correo: 'malo@example.test',
  telefono: 'no tengo', consentimiento_whatsapp: true})).primer_contacto, false, 'un teléfono que no es un número tampoco');
for (const valor of ['false', 'no', '', '0', 'null']) {
  assert.equal((await registrar({origen: 'powerkpi', nombre: 'Dice ' + valor, correo: `dice${valor || 'vacio'}@example.test`,
    telefono: '913000003', consentimiento_whatsapp: valor})).primer_contacto, false,
    `la casilla «${valor}» no es un sí`);
}
assert.equal((await cola()).length, 1, 'de todos esos, ninguno entró');

// Un lead que ya estaba en el ACRM por otro canal conserva su ficha y su canal.
await q(`INSERT INTO public.lr_acrm_capturas(clave,canal,nombre,capturado_en,correo) VALUES
  ('li:https://www.linkedin.com/in/marta','linkedin','Marta Díaz',now()-interval '30 days','marta@example.test')`);
r = await registrar({origen: 'powerkpi', nombre: 'Marta Díaz', correo: 'marta@example.test',
  telefono: '914111222', consentimiento_whatsapp: true});
assert.equal(r.clave, 'li:https://www.linkedin.com/in/marta');
assert.equal(r.canal, 'linkedin', 'quien ya estaba por LinkedIn sigue siendo de LinkedIn');
assert.equal((await cola()).find((d) => d.telefono === '51914111222').captura, 'li:https://www.linkedin.com/in/marta');
assert.equal((await q(`SELECT telefono FROM public.lr_acrm_capturas WHERE clave='li:https://www.linkedin.com/in/marta'`))[0].telefono,
  '51914111222', 'pero ahora tiene teléfono');

// ── El interruptor ────────────────────────────────────────────────────────
assert.equal(await siguiente(), null, 'apagado, no sale nadie aunque haya cola');
await config('activo = true');
let s = await siguiente();
assert.ok(s, 'encendido, sale el primero');
assert.equal(s.plantilla, 'pk_primer_contacto');
assert.equal(s.nombre, 'Luis');
assert.equal(s.telefono, '51912345678');
assert.equal(s.frase, '', 'la plantilla no lleva frase de un modelo: solo el nombre del propio lead');

// Salió: queda en el hilo del lead, con el texto que recibió.
await comoServicio();
await db.query('SELECT public.lr_acrm_primer_contacto_enviado($1,$2,$3)', [s.destino, 'Hola Luis, te escribimos de Power KPI.', 'wamid.1']);
await db.exec('RESET ROLE;');
assert.equal((await q(`SELECT estado FROM public.lr_acrm_tanda_destinos WHERE id=$1`, [s.destino]))[0].estado, 'enviado');
const hilo = await q(`SELECT direccion,texto,origen,autor FROM public.lr_acrm_mensajes WHERE captura=$1`, [`wa:${PID}:51912345678`]);
assert.deepEqual(hilo.map((m) => m.direccion), ['enviado']);
assert.equal(hilo[0].origen, 'agente', 'queda como un mensaje del agente');
assert.equal(hilo[0].autor, null, 'sin autor: no lo escribió nadie del equipo');
assert.equal(hilo[0].texto, 'Hola Luis, te escribimos de Power KPI.', 'el hilo guarda lo que recibió la persona');

// ── Caducidad ─────────────────────────────────────────────────────────────
await q(`UPDATE public.lr_acrm_tanda_destinos SET aprobado_en = now() - interval '3 days' WHERE telefono='51914111222'`);
s = await siguiente();
assert.equal(s, null, 'lo que lleva más de 48 horas esperando ya no sale');
const cad = (await cola()).find((d) => d.telefono === '51914111222');
assert.equal(cad.estado, 'frenado');
assert.match(cad.motivo, /más de 48 horas/, 'y queda dicho por qué');

// ── Ventana abierta: si ya le escribió al agente, no se le manda una plantilla encima ──
await registrar({origen: 'powerkpi', nombre: 'Rosa Vega', correo: 'rosa@example.test',
  telefono: '915333444', consentimiento_whatsapp: true});
const rosa = `wa:${PID}:51915333444`;
await q(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen) VALUES($1,'recibido','Hola, ¿cuánto cuesta?',now(),'webhook')`, [rosa]);
assert.equal(await siguiente(), null);
const ros = (await cola()).find((d) => d.telefono === '51915333444');
assert.equal(ros.estado, 'frenado');
assert.match(ros.motivo, /ventana está abierta/);

// ── Tope diario ───────────────────────────────────────────────────────────
for (const [n, nombre] of [[6, 'Uno'], [7, 'Dos']]) {
  await registrar({origen: 'powerkpi', nombre, correo: `tope${n}@example.test`, telefono: `91600000${n}`, consentimiento_whatsapp: true});
}
await config('tope_diario = 2');
// Ya hay un enviado hoy (Luis): queda sitio para uno.
s = await siguiente();
assert.equal(s.nombre, 'Uno');
await comoServicio();
await db.query('SELECT public.lr_acrm_primer_contacto_enviado($1,$2,$3)', [s.destino, 'Hola Uno', 'wamid.2']);
await db.exec('RESET ROLE;');
assert.equal(await siguiente(), null, 'con dos enviados hoy y tope de dos, el tercero espera a mañana');
assert.equal((await cola()).find((d) => d.nombre === 'Dos').estado, 'aprobado', 'y sigue aprobado, no se pierde');
const pend = await (async () => { await comoServicio(); const x = (await db.query('SELECT public.lr_acrm_primer_contacto_pendientes() AS r')).rows[0].r; await db.exec('RESET ROLE;'); return x; })();
assert.deepEqual(pend, {activo: true, esperando: 1, enviados_hoy: 2, tope_diario: 2}, 'las cifras, sin teléfonos');

// ── La etiqueta de origen: demo o tablero, dentro del canal PowerKpi ──────
const sub = async (c) => (await q(`SELECT canal,subcanal FROM public.lr_acrm_capturas WHERE clave=$1`, [c]))[0];
assert.deepEqual(await sub('nx:ana@example.test'), {canal: 'nexus_powerkpi', subcanal: ''}, 'sin etiqueta no se inventa una');
let t = await registrar({origen: 'powerkpi', nombre: 'Tina Demo', correo: 'tina@example.test', etiqueta: 'demo'});
assert.equal((await sub(t.clave)).subcanal, 'demo', 'quien vio el demo queda como «demo»');
t = await registrar({origen: 'powerkpi', nombre: 'Tina Demo', correo: 'tina@example.test', etiqueta: 'tablero', empresa: 'Tina SAC'});
assert.equal((await sub(t.clave)).subcanal, 'tablero', 'al crear su tablero pasa a «tablero»');
t = await registrar({origen: 'powerkpi', nombre: 'Tina Demo', correo: 'tina@example.test', etiqueta: 'demo'});
assert.equal((await sub(t.clave)).subcanal, 'tablero', 'y no vuelve a «demo» aunque reaparezca por el formulario');
t = await registrar({origen: 'powerkpi', nombre: 'Raro', correo: 'raro@example.test', etiqueta: 'inventada'});
assert.equal((await sub(t.clave)).subcanal, '', 'una etiqueta que no es de las dos se ignora');
t = await registrar({origen: 'powerkpi', nombre: 'Marta Díaz', correo: 'marta@example.test', etiqueta: 'tablero'});
assert.deepEqual(await sub(t.clave), {canal: 'linkedin', subcanal: ''}, 'quien es de otro canal no se etiqueta como PowerKpi');
t = await registrar({origen: 'demo', nombre: 'Del Demo 2', correo: 'demo2@example.test', etiqueta: 'demo'});
assert.equal((await sub(t.clave)).subcanal, '', 'fuera del canal PowerKpi la etiqueta no se guarda');
await comoAnon();
await assert.rejects(db.query(`UPDATE public.lr_acrm_capturas SET subcanal='demo'`), /permission denied/i);
await db.exec('RESET ROLE;');
await assert.rejects(q(`UPDATE public.lr_acrm_capturas SET subcanal='otra'`), /subcanal_check/, 'la base solo admite las dos');

// ── Quién puede qué ───────────────────────────────────────────────────────
await comoAnon();
await assert.rejects(db.query('SELECT public.lr_acrm_primer_contacto_siguiente()'), /permission denied/i,
  'anon no puede pedir a quién escribirle');
await assert.rejects(db.query('SELECT public.lr_acrm_primer_contacto_pendientes()'), /permission denied/i);
await assert.rejects(db.query(`UPDATE public.lr_acrm_primer_contacto_config SET activo = true`), /permission denied/i,
  'ni encender el interruptor: eso es de quien aplica migraciones');
await db.exec('RESET ROLE; SET ROLE authenticated;');
await assert.rejects(db.query('SELECT public.lr_acrm_primer_contacto_siguiente()'), /permission denied/i,
  'y una persona con sesión tampoco: el envío lo decide la base, no el navegador');
await db.exec('RESET ROLE;');

console.log('primer-contacto.mjs: todo en orden');
