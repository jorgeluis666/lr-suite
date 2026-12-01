// La segmentación dinámica (migración 20261201160000): la etiqueta que le toca a cada lead hoy.
//
// Una etiqueta no es un hecho fijo. «Lead nuevo» deja de serlo en cuanto se le escribe; quien
// contesta pasa a ser una conversación viva aunque lleve meses callado; quien no contesta tres
// veces sale de los envíos. Acá se comprueba que las reglas digan eso, que lo que puso una
// persona no lo mueva nada, que la historia guarde solo los cambios de verdad, y que lo que las
// fechas no pueden decidir quede marcado para que lo lea el agente en vez de adivinarlo.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const uid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES ('${uid(1)}','Jorge',true),('${uid(9)}','Fuera',false);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_acrm_capturas(clave text PRIMARY KEY,canal text NOT NULL DEFAULT 'meta_whatsapp',nombre text NOT NULL,
 capturado_en timestamptz NOT NULL DEFAULT now(),consulta text NOT NULL DEFAULT '',telefono text NOT NULL DEFAULT '',
 ultimo_mensaje_en timestamptz);
CREATE TABLE public.lr_acrm_mensajes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 captura text NOT NULL REFERENCES public.lr_acrm_capturas(clave) ON DELETE CASCADE,
 direccion text NOT NULL CHECK(direccion IN ('enviado','recibido')),
 texto text NOT NULL, enviado_en timestamptz NOT NULL,
 autor uuid, origen text NOT NULL DEFAULT 'manual');
CREATE TABLE public.lr_acrm_cotizaciones(id text PRIMARY KEY, captura text REFERENCES public.lr_acrm_capturas(clave),
 estado text NOT NULL DEFAULT 'enviada' CHECK(estado IN ('enviada','revision','aprobada','perdida')));
CREATE TABLE public.lr_acrm_acciones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 captura text NOT NULL REFERENCES public.lr_acrm_capturas(clave), accion text NOT NULL DEFAULT '',
 estado text NOT NULL DEFAULT 'pendiente', canal text);
GRANT SELECT ON public.lr_acrm_capturas, public.lr_acrm_mensajes TO authenticated;`);

await db.exec(readFileSync('../../supabase/migrations/20261201160000_acrm_etiquetas.sql', 'utf8'));
// La segunda afina la primera con lo que enseñaron los leads de verdad: acota la población y
// deja de contar la respuesta del bot como si fuera atención nuestra.
await db.exec(readFileSync('../../supabase/migrations/20261201180000_acrm_etiquetas_afinar.sql', 'utf8'));

const lead = async (clave, nombre) =>
  db.query('INSERT INTO public.lr_acrm_capturas(clave,nombre,ultimo_mensaje_en) VALUES($1,$2,now())', [clave, nombre]);
const msg = async (clave, dir, dias, texto = 'hola') =>
  db.query(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en)
            VALUES($1,$2,$3,now()-make_interval(days=>$4))`, [clave, dir, texto, dias]);
const regla = async (clave) =>
  (await db.query('SELECT * FROM private.lr_acrm_etiqueta_por_regla($1)', [clave])).rows[0] || null;
const etiquetaDe = async (clave) =>
  (await db.query('SELECT etiqueta,origen,fijada,motivo FROM public.lr_acrm_lead_etiqueta WHERE captura=$1', [clave])).rows[0] || null;

// ── El catálogo quedó sembrado ───────────────────────────────────────────
const cat = (await db.query('SELECT id,estado FROM public.lr_acrm_etiquetas ORDER BY orden')).rows;
assert.equal(cat.length, 10, 'las diez etiquetas que estaban escritas a mano');
assert.equal(cat[0].id, 'wa_conversacion_viva', 'la que se atiende a mano va primero');
assert.deepEqual(
  cat.filter((e) => e.estado === 'fuera').map((e) => e.id),
  ['wa_aparcado_sin_respuesta', 'wa_agotado_no_enviar', 'descartado_no_contactar'],
  'y las tres a las que no se les escribe siguen siendo esas');

// ── Las reglas, una por una ──────────────────────────────────────────────
await lead('wa:0:51900000001', 'Recién llegado');
assert.equal((await regla('wa:0:51900000001')).etiqueta, 'wa_lead_nuevo',
  'sin un solo mensaje enviado, es un lead nuevo');

// Se le escribe: deja de ser nuevo el mismo día.
await msg('wa:0:51900000001', 'enviado', 0);
assert.equal((await regla('wa:0:51900000001')).etiqueta, 'wa_frio_sin_contexto',
  'escrito una vez y sin que haya dicho nada, es frío');

// Contesta: pasa a conversación viva, por encima de todo lo demás.
await msg('wa:0:51900000001', 'recibido', 0, '¿cuánto cuesta?');
assert.equal((await regla('wa:0:51900000001')).etiqueta, 'wa_conversacion_viva',
  'en cuanto contesta, la respuesta es nuestra');

// Tres intentos sin respuesta, sin recorrido: fuera.
await lead('wa:0:51900000002', 'No contesta');
for (const d of [9, 6, 3]) await msg('wa:0:51900000002', 'enviado', d);
const agotado = await regla('wa:0:51900000002');
assert.equal(agotado.etiqueta, 'wa_agotado_no_enviar');
assert.match(agotado.motivo, /3 intentos/);

// Tres mensajes el mismo día son un intento, no tres.
await lead('wa:0:51900000003', 'Insistido en un día');
for (const h of [0, 0, 0]) await msg('wa:0:51900000003', 'enviado', h);
assert.notEqual((await regla('wa:0:51900000003')).etiqueta, 'wa_agotado_no_enviar',
  'tres mensajes de un mismo día son un solo intento');

// Con cotización detrás, tres intentos no es lo mismo: queda aparcado, no agotado.
await lead('wa:0:51900000004', 'Cotizado y callado');
for (const d of [9, 6, 3]) await msg('wa:0:51900000004', 'enviado', d);
await db.query(`INSERT INTO public.lr_acrm_cotizaciones(id,captura,estado) VALUES('q1',$1,'enviada')`, ['wa:0:51900000004']);
assert.equal((await regla('wa:0:51900000004')).etiqueta, 'wa_aparcado_sin_respuesta',
  'con cotización, el que se agota queda aparcado');

// Con cotización y todavía con intentos, es de los que se reactivan.
await lead('wa:0:51900000005', 'Cotizado hace poco');
await msg('wa:0:51900000005', 'enviado', 2);
await db.query(`INSERT INTO public.lr_acrm_cotizaciones(id,captura,estado) VALUES('q2',$1,'revision')`, ['wa:0:51900000005']);
assert.equal((await regla('wa:0:51900000005')).etiqueta, 'wa_react_cotizacion_enviada');

// Una cotización ya cerrada no cuenta.
await lead('wa:0:51900000006', 'Ganado');
await msg('wa:0:51900000006', 'enviado', 2);
await db.query(`INSERT INTO public.lr_acrm_cotizaciones(id,captura,estado) VALUES('q3',$1,'aprobada')`, ['wa:0:51900000006']);
assert.notEqual((await regla('wa:0:51900000006')).etiqueta, 'wa_react_cotizacion_enviada',
  'una cotización aprobada ya no es algo pendiente');

// Una reunión que quedó por rehacer.
await lead('wa:0:51900000007', 'Reunión caída');
await msg('wa:0:51900000007', 'enviado', 2);
await db.query(`INSERT INTO public.lr_acrm_acciones(captura,canal) VALUES($1,'reunion')`, ['wa:0:51900000007']);
assert.equal((await regla('wa:0:51900000007')).etiqueta, 'wa_react_reunion_pendiente');

// Lo que las fechas no pueden decidir: habló, se le respondió y se calló. De qué habló —curso o
// consulta de precio— no lo dice ninguna cuenta.
await lead('wa:0:51900000008', 'Habló y se fue');
await msg('wa:0:51900000008', 'recibido', 20, 'me interesa el curso de Meta Ads');
await msg('wa:0:51900000008', 'recibido', 20, '¿y cuánto dura?');
await msg('wa:0:51900000008', 'enviado', 19);
assert.equal(await regla('wa:0:51900000008'), null, 'esa queda para el agente, no para una regla');

// ── Resegmentar ──────────────────────────────────────────────────────────
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);

const simulado = (await db.query('SELECT public.lr_acrm_resegmentar(true) AS r')).rows[0].r;
assert.equal(simulado.simulacion, true);
assert.ok(simulado.movidos >= 7, 'en simulación cuenta todo lo que movería');
assert.equal(simulado.dudosos, 1, 'y aparta el que necesita leerse');
assert.equal(await etiquetaDe('wa:0:51900000001'), null, 'pero no escribe nada');

const aplicado = (await db.query('SELECT public.lr_acrm_resegmentar(false) AS r')).rows[0].r;
assert.equal(aplicado.movidos, simulado.movidos, 'aplicar mueve lo mismo que simuló');
assert.equal((await etiquetaDe('wa:0:51900000001')).etiqueta, 'wa_conversacion_viva');
assert.equal((await etiquetaDe('wa:0:51900000002')).etiqueta, 'wa_agotado_no_enviar');

// Volver a correrlo el mismo día no mueve nada ni ensucia la historia.
const otraVez = (await db.query('SELECT public.lr_acrm_resegmentar(false) AS r')).rows[0].r;
assert.equal(otraVez.movidos, 0, 'nada que mover si nada cambió');
assert.equal(otraVez.sin_cambio, aplicado.movidos);
const historia = (await db.query('SELECT count(*) n FROM public.lr_acrm_etiqueta_historia')).rows[0].n;
assert.equal(Number(historia), aplicado.movidos, 'la historia guarda los cambios, no las pasadas');

// ── Los días pasan y la etiqueta se mueve sola ───────────────────────────
// Al de la conversación viva se le responde: deja de estar pendiente de nosotros.
await db.exec(`RESET ROLE;`);
await msg('wa:0:51900000001', 'enviado', 0, 'te paso precios');
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
await db.query('SELECT public.lr_acrm_resegmentar(false)');
assert.notEqual((await etiquetaDe('wa:0:51900000001')).etiqueta, 'wa_conversacion_viva',
  'respondida, la conversación deja de estar viva');
const linea = (await db.query(
  'SELECT de,a FROM public.lr_acrm_etiqueta_historia WHERE captura=$1 ORDER BY cuando DESC LIMIT 1',
  ['wa:0:51900000001'])).rows[0];
assert.equal(linea.de, 'wa_conversacion_viva', 'y queda escrito de dónde venía');

// ── Lo que puso una persona no lo mueve nada ─────────────────────────────
await db.query(`SELECT private.lr_acrm_etiquetar($1,'descartado_no_contactar','Pidió la baja','persona')`, ['wa:0:51900000002']);
assert.equal((await etiquetaDe('wa:0:51900000002')).fijada, true);
const conFijado = (await db.query('SELECT public.lr_acrm_resegmentar(false) AS r')).rows[0].r;
assert.ok(conFijado.fijados >= 1);
assert.equal((await etiquetaDe('wa:0:51900000002')).etiqueta, 'descartado_no_contactar',
  'una regla no deshace lo que decidió una persona');

// Ni el agente.
await db.query(`SELECT private.lr_acrm_etiquetar($1,'wa_lead_nuevo','me pareció','agente')`, ['wa:0:51900000002']);
assert.equal((await etiquetaDe('wa:0:51900000002')).etiqueta, 'descartado_no_contactar');

// Una etiqueta inventada se rechaza: el catálogo es cerrado.
await assert.rejects(
  db.query(`SELECT private.lr_acrm_etiquetar($1,'wa_inventada','porque sí','agente')`, ['wa:0:51900000005']),
  /Esa etiqueta no existe/);

// ── Lo que se le da a leer al agente ─────────────────────────────────────
const dudosas = (await db.query('SELECT public.lr_acrm_etiquetas_dudosas(40) AS r')).rows[0].r;
assert.equal(dudosas.leads.length, 1, 'solo los que una cuenta no resuelve');
assert.equal(dudosas.leads[0].captura, 'wa:0:51900000008');
assert.ok(dudosas.leads[0].conversacion.length >= 3, 'y van con su conversación para poder leerla');
assert.match(JSON.stringify(dudosas.leads[0].conversacion), /curso de Meta Ads/);

// ── El bot contesta, pero eso no es atender ─────────────────────────────
// Lo que destapó la primera pasada sobre los leads de verdad: cero «conversación viva», porque
// el bot responde siempre y al instante, así que el último mensaje nunca es del cliente.
await db.exec('RESET ROLE;');
const conBot = 'wa:0:51900000010';
await lead(conBot, 'Le contestó el bot');
await db.query(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen)
                VALUES($1,'recibido','¿cuánto cuesta la web?',now()-make_interval(days=>1),'webhook')`, [conBot]);
await db.query(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen)
                VALUES($1,'enviado','Hola, te cuento en qué consiste',now()-make_interval(hours=>20),'agente')`, [conBot]);
const viva = await regla(conBot);
assert.equal(viva.etiqueta, 'wa_conversacion_viva', 'si solo le contestó el bot, sigue esperando a una persona');
assert.match(viva.motivo, /solo le contest/, 'y el motivo lo dice');

// La respuesta del bot tampoco gasta un intento: contestar no es salir a buscar a alguien.
const soloBot = 'wa:0:51900000011';
await lead(soloBot, 'Tres respuestas del bot');
await db.query(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen)
                VALUES($1,'recibido','hola',now()-make_interval(days=>10),'webhook')`, [soloBot]);
for (const d of [9, 8, 7]) {
  await db.query(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen)
                  VALUES($1,'enviado','respuesta automática',now()-make_interval(days=>$2),'agente')`, [soloBot, d]);
}
const pulso = (await db.query('SELECT * FROM private.lr_acrm_pulso($1)', [soloBot])).rows[0];
assert.equal(pulso.intentos, 0, 'tres respuestas del bot son cero intentos');
assert.equal(pulso.ultimo_saliente_humano, null, 'y nadie del equipo le ha escrito');
assert.equal((await regla(soloBot)).etiqueta, 'wa_lead_nuevo',
  'que el bot le haya contestado no lo deja contactado');

// Una conversación de hace tres semanas ya no está viva: cae a las reglas de reactivación.
const vieja = 'wa:0:51900000012';
await lead(vieja, 'Escribió hace tres semanas');
await db.query(`INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en,origen)
                VALUES($1,'recibido','me interesa',now()-make_interval(days=>21),'webhook')`, [vieja]);
assert.notEqual((await regla(vieja)).etiqueta, 'wa_conversacion_viva',
  'lo de hace tres semanas no es algo que atender hoy');

// ── Quién entra en la segmentación ──────────────────────────────────────
await db.query(`INSERT INTO public.lr_acrm_capturas(clave,canal,nombre) VALUES($1,'linkedin','Contacto de un CSV ajeno')`,
  ['li:https://www.linkedin.com/in/importado']);
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
const acotado = (await db.query('SELECT public.lr_acrm_resegmentar(false) AS r')).rows[0].r;
assert.equal(await etiquetaDe('li:https://www.linkedin.com/in/importado'), null,
  'un contacto importado de LinkedIn, sin teléfono ni conversación, no se segmenta');
assert.ok(acotado.mirados >= 10 && acotado.mirados < 100, 'y la pasada dice a cuántos miró');

// ── Una tanda que nace de una etiqueta ──────────────────────────────────
// Es lo que hace que la segmentación dinámica sirva de algo: si la etiqueta se mueve con los
// días, la tanda que sale de ella también.
await db.exec('RESET ROLE;');
await db.exec(readFileSync('../../supabase/migrations/20261201120000_acrm_tandas.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261201200000_acrm_tanda_de_etiqueta.sql', 'utf8'));
await db.exec(readFileSync('../../supabase/migrations/20261201220000_acrm_etiqueta_mensaje.sql', 'utf8'));
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);

const alcance = (await db.query(`SELECT public.lr_acrm_etiqueta_alcance('wa_lead_nuevo') AS r`)).rows[0].r;
assert.ok(alcance.leads > 0, 'la etiqueta tiene gente');
assert.equal(alcance.con_telefono, alcance.leads,
  'y a todos se les puede escribir: el número sale de la clave de su conversación');

// Sin mensaje aprobado no se puede armar nada: es el enganche entre etiqueta y mensaje.
await assert.rejects(
  db.query(`SELECT public.lr_acrm_tanda('crear_de_etiqueta', $1)`, [JSON.stringify({etiqueta: 'wa_lead_nuevo'})]),
  /todavía no está aprobado/);
await assert.rejects(
  db.query(`SELECT public.lr_acrm_etiqueta_mensaje('aprobar', $1)`, [JSON.stringify({etiqueta: 'wa_lead_nuevo'})]),
  /Elige primero qué mensaje/, 'y no se aprueba un mensaje que no se ha elegido');

await db.query(`SELECT public.lr_acrm_tanda('plantilla_de_etiqueta', $1)`,
  [JSON.stringify({etiqueta: 'wa_lead_nuevo', plantilla: 'lr_lead_nuevo_b'})]);

// Elegir el mensaje no es aprobarlo: sin aprobación no hay tanda.
await assert.rejects(
  db.query(`SELECT public.lr_acrm_tanda('crear_de_etiqueta', $1)`, [JSON.stringify({etiqueta: 'wa_lead_nuevo'})]),
  /todavía no está aprobado/);

const mensaje = async (accion, datos) =>
  (await db.query('SELECT public.lr_acrm_etiqueta_mensaje($1,$2) AS r', [accion, JSON.stringify(datos)])).rows[0].r;
assert.equal((await mensaje('aprobar', {etiqueta: 'wa_lead_nuevo'})).aprobada, true);

// Y cambiarlo después la deshace: aprobar y luego cambiar el texto no puede colar nada.
await mensaje('proponer', {etiqueta: 'wa_lead_nuevo', plantilla: 'lr_lead_nuevo_a'});
assert.equal((await db.query(
  `SELECT private.lr_acrm_etiqueta_lista('wa_lead_nuevo') AS l`)).rows[0].l, false,
  'cambiar el mensaje deja la etiqueta sin aprobar');
await assert.rejects(
  db.query(`SELECT public.lr_acrm_tanda('crear_de_etiqueta', $1)`, [JSON.stringify({etiqueta: 'wa_lead_nuevo'})]),
  /todavía no está aprobado/);

// El cambio propuesto se guarda sin tocar la aprobación, que es su sentido: anotar qué habría
// que cambiar antes de decidir.
await mensaje('proponer', {etiqueta: 'wa_lead_nuevo', plantilla: 'lr_lead_nuevo_b'});
await mensaje('aprobar', {etiqueta: 'wa_lead_nuevo'});
await mensaje('nota', {etiqueta: 'wa_lead_nuevo', nota: 'Quitarle el «hace unos días»'});
const conNota = (await db.query(
  `SELECT nota, private.lr_acrm_etiqueta_lista(id) AS lista FROM public.lr_acrm_etiquetas WHERE id='wa_lead_nuevo'`)).rows[0];
assert.match(conNota.nota, /hace unos días/);
assert.equal(conNota.lista, true, 'anotar un cambio no desaprueba el mensaje');

const deEtiqueta = (await db.query(`SELECT public.lr_acrm_tanda('crear_de_etiqueta', $1) AS r`,
  [JSON.stringify({etiqueta: 'wa_lead_nuevo'})])).rows[0].r;
assert.ok(deEtiqueta.creados > 0, 'los destinos salen de quién está hoy en la etiqueta');

const armada = (await db.query(
  `SELECT t.segmento, t.plantilla, count(d.id) AS n
   FROM public.lr_acrm_tandas t JOIN public.lr_acrm_tanda_destinos d ON d.tanda=t.id
   WHERE t.id=$1 GROUP BY 1,2`, [deEtiqueta.id])).rows[0];
assert.equal(armada.segmento, 'wa_lead_nuevo', 'la tanda queda marcada con su etiqueta');
assert.equal(armada.plantilla, 'lr_lead_nuevo_b', 'y con el mensaje que la etiqueta tenía asignado');
assert.equal(Number(armada.n), deEtiqueta.creados);
assert.ok((await db.query(
  'SELECT count(*) n FROM public.lr_acrm_tanda_destinos WHERE tanda=$1 AND captura IS NOT NULL',
  [deEtiqueta.id])).rows[0].n > 0, 'cada destino sabe de qué lead salió');

// A una etiqueta marcada «fuera» no se le escribe, y la base no deja intentarlo.
await db.query(`SELECT public.lr_acrm_tanda('plantilla_de_etiqueta', $1)`,
  [JSON.stringify({etiqueta: 'wa_agotado_no_enviar', plantilla: 'lr_frio_a'})]);
await assert.rejects(
  db.query(`SELECT public.lr_acrm_tanda('crear_de_etiqueta', $1)`, [JSON.stringify({etiqueta: 'wa_agotado_no_enviar'})]),
  /fuera de los env/);

// Una cuenta de fuera del equipo no resegmenta nada.
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(9)}',false);`);
await assert.rejects(db.query('SELECT public.lr_acrm_resegmentar(false)'), /no autorizada/);

console.log('etiquetas.mjs: todo en orden');
