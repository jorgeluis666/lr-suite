// La migración del demo (20261128120000), corrida de principio a fin contra un Postgres de verdad.
//
// Se escribió después de que la migración no dejara nada en Supabase sin decir por qué: lo que una
// pantalla no cuenta, lo cuenta PGlite. Comprueba que el archivo entero se aplique sin errores,
// que sea repetible —correrla dos veces no puede romper nada— y que el alta del lead desde el demo
// deje la captura con sus datos y la conversación completa en el hilo del ACRM.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

// Lo mínimo que la migración se encuentra ya puesto en la base real.
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY, nombre text, activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES ('${uid(1)}','Jorge',true);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_acrm_capturas(
 clave text PRIMARY KEY,
 canal text NOT NULL CHECK(canal IN ('linkedin','meta_whatsapp','directo')),
 nombre text NOT NULL,
 capturado_en timestamptz NOT NULL,
 consulta text NOT NULL DEFAULT '',
 ultimo_mensaje_en timestamptz,
 anuncio_id text);
CREATE TABLE public.lr_acrm_mensajes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 captura text NOT NULL REFERENCES public.lr_acrm_capturas(clave) ON DELETE CASCADE,
 direccion text NOT NULL CHECK(direccion IN ('enviado','recibido')),
 texto text NOT NULL CHECK(length(texto) BETWEEN 1 AND 4000),
 enviado_en timestamptz NOT NULL,
 autor uuid REFERENCES public.lr_pros_colaboradores(usuario_id),
 origen text NOT NULL DEFAULT 'manual' CHECK(origen IN ('manual','agente','webhook')),
 creado_en timestamptz NOT NULL DEFAULT now(),
 CHECK((direccion='recibido' AND autor IS NULL) OR (direccion='enviado' AND (autor IS NOT NULL OR origen='agente'))));
GRANT SELECT ON public.lr_acrm_capturas, public.lr_acrm_mensajes TO authenticated;`);

// Las dos migraciones de las que depende: rubro/empresa/web estrena lr_acrm_datos y el teléfono la
// amplía. La del demo la vuelve a reemplazar para sumarle el correo.
await db.exec(readFileSync('../../supabase/migrations/20261111100000_acrm_rubro_empresa_web.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261114110000_acrm_telefono.sql', 'utf8'));

const migracion = readFileSync('../../supabase/migrations/20261128120000_agente_demo.sql', 'utf8');
await db.exec(migracion);

// Lo primero que había que comprobar: que después de correrla, las tablas estén.
const hay = async (nombre) => (await db.query(`SELECT to_regclass('public.${nombre}') AS t`)).rows[0].t;
assert.equal(await hay('lr_demo_sesiones'), 'lr_demo_sesiones');
assert.equal(await hay('lr_demo_mensajes'), 'lr_demo_mensajes');
assert.equal((await db.query(
  `SELECT count(*)::int n FROM information_schema.columns WHERE table_name='lr_acrm_capturas' AND column_name='email'`)).rows[0].n, 1);

// Y que sea repetible: si alguien la vuelve a pegar, no puede romper nada.
await db.exec(migracion);
assert.equal(await hay('lr_demo_sesiones'), 'lr_demo_sesiones');

// ── El correo en la captura, por la misma función que el teléfono ─────────
await db.exec(`INSERT INTO public.lr_acrm_capturas(clave,canal,nombre,capturado_en)
 VALUES ('li:https://www.linkedin.com/in/sofia','linkedin','Sofía',now());`);
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
await db.query(`SELECT public.lr_acrm_datos($1)`, [JSON.stringify({captura: 'li:https://www.linkedin.com/in/sofia', email: ' Sofia@Clinica.PE '})]);
assert.equal((await db.query(`SELECT email FROM lr_acrm_capturas WHERE clave='li:https://www.linkedin.com/in/sofia'`)).rows[0].email,
  'sofia@clinica.pe', 'el correo se guarda en minúsculas y sin espacios');
await assert.rejects(db.query(`SELECT public.lr_acrm_datos($1)`, [JSON.stringify({captura: 'li:https://www.linkedin.com/in/sofia', email: 'no-es-un-correo'})]),
  /Correo inválido/, 'lo que no parece un correo no se guarda');
// Y el teléfono sigue funcionando igual después de reemplazar la función.
await db.query(`SELECT public.lr_acrm_datos($1)`, [JSON.stringify({captura: 'li:https://www.linkedin.com/in/sofia', telefono: '987 654 321'})]);
assert.equal((await db.query(`SELECT telefono,email FROM lr_acrm_capturas WHERE clave='li:https://www.linkedin.com/in/sofia'`)).rows[0].telefono, '51987654321');
assert.equal((await db.query(`SELECT email FROM lr_acrm_capturas WHERE clave='li:https://www.linkedin.com/in/sofia'`)).rows[0].email,
  'sofia@clinica.pe', 'guardar el teléfono no borra el correo');

// ── Del demo al ACRM ───────────────────────────────────────────────────────
await db.exec('RESET ROLE;');
const sesion = (await db.query(`INSERT INTO public.lr_demo_sesiones(ip_hash,origen) VALUES ('abc','landing') RETURNING id`)).rows[0].id;
await db.query(`INSERT INTO public.lr_demo_mensajes(sesion,rol,texto) VALUES ($1,'cliente','Tengo una clínica dental con dos sedes'),($1,'agente','Te puedo ayudar con eso. ¿Cuántos mensajes recibes al día?'),($1,'cliente','Unos treinta')`, [sesion]);
const r = (await db.query(`SELECT public.lr_demo_lead($1,$2) AS r`, [sesion,
  JSON.stringify({nombre: 'Sofía Ramos', telefono: '+51 987 111 222', email: 'sofia@clinica.pe', empresa: 'Clínica Dental Surco'})])).rows[0].r;
assert.equal(r.ok, true);
const captura = (await db.query(`SELECT * FROM lr_acrm_capturas WHERE clave=$1`, [r.captura])).rows[0];
assert.deepEqual(
  {canal: captura.canal, nombre: captura.nombre, empresa: captura.empresa, telefono: captura.telefono, email: captura.email, consulta: captura.consulta},
  {canal: 'directo', nombre: 'Sofía Ramos', empresa: 'Clínica Dental Surco', telefono: '51987111222', email: 'sofia@clinica.pe',
   consulta: 'Tengo una clínica dental con dos sedes'},
  'el lead entra con sus datos y con lo primero que preguntó como consulta');
const hilo = (await db.query(`SELECT direccion,texto,autor,origen FROM lr_acrm_mensajes WHERE captura=$1 ORDER BY enviado_en`, [r.captura])).rows;
assert.equal(hilo.length, 3, 'la conversación entera queda en el hilo');
assert.deepEqual([hilo[0].direccion, hilo[1].direccion], ['recibido', 'enviado']);
assert.equal(hilo[1].autor, null, 'lo del agente va sin autor del equipo');
assert.equal(hilo[1].origen, 'agente', 'y con origen agente, como el bot de WhatsApp');
// Volver a llamarla con los datos corregidos actualiza el lead en vez de estrenar otro.
await db.query(`SELECT public.lr_demo_lead($1,$2)`, [sesion, JSON.stringify({nombre: 'Sofía Ramos', telefono: '987111222', email: 'sofia@clinica.pe', empresa: 'Clínica Dental Surco SAC'})]);
assert.equal((await db.query(`SELECT count(*)::int n FROM lr_acrm_capturas WHERE clave=$1`, [r.captura])).rows[0].n, 1, 'no duplica la captura');

// Un número o un correo que no sirven no impiden el alta: el lead entra igual y el dato queda vacío.
const sesion2 = (await db.query(`INSERT INTO public.lr_demo_sesiones(ip_hash) VALUES ('def') RETURNING id`)).rows[0].id;
await db.query(`INSERT INTO public.lr_demo_mensajes(sesion,rol,texto) VALUES ($1,'cliente','Hola')`, [sesion2]);
const r2 = (await db.query(`SELECT public.lr_demo_lead($1,$2) AS r`, [sesion2, JSON.stringify({nombre: '', telefono: '12', email: 'ninguno'})])).rows[0].r;
const c2 = (await db.query(`SELECT nombre,telefono,email FROM lr_acrm_capturas WHERE clave=$1`, [r2.captura])).rows[0];
assert.deepEqual(c2, {nombre: 'Visitante del demo', telefono: '', email: ''});

// La limpieza se lleva las sesiones viejas sin lead y respeta las que sí lo tienen.
await db.query(`UPDATE public.lr_demo_sesiones SET creada_en = now() - interval '200 days'`);
const borradas = (await db.query(`SELECT public.lr_demo_limpiar(90) AS n`)).rows[0].n;
assert.equal(borradas, 0, 'las dos sesiones tienen lead: no se borran');
const sesion3 = (await db.query(`INSERT INTO public.lr_demo_sesiones(ip_hash,creada_en) VALUES ('ghi', now() - interval '200 days') RETURNING id`)).rows[0].id;
assert.equal((await db.query(`SELECT public.lr_demo_limpiar(90) AS n`)).rows[0].n, 1, 'la vieja sin lead sí');
assert.equal((await db.query(`SELECT count(*)::int n FROM lr_demo_sesiones WHERE id=$1`, [sesion3])).rows[0].n, 0);

await db.close();
console.log('PASS demo: la migración se aplica entera y se puede repetir, el correo entra en la captura con la misma vara que el teléfono, y el alta desde el demo deja el lead con sus datos y la conversación completa en el hilo, sin duplicar capturas.');
