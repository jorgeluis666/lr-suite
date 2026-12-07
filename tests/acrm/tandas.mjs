// Las tandas de WhatsApp (migración 20261201120000) contra la base de verdad, en PGlite.
//
// Lo que se comprueba es lo que distingue esto de una hoja de cálculo: que aprobar deje huella y
// que editar después la borre, que el envío solo mire la base y no lo que le manden, que a quien
// escribió no le salga nada, que un contacto sin nombre no pueda aprobarse porque Meta no acepta
// una variable vacía, y que un mensaje que salió deje en el hilo el texto que recibió la persona.
//
// Además, el lado del navegador (acrm-tandas.js): leer la lista pegada desde una hoja o desde el
// CSV con comas dentro de las frases, y el reparto de estados que ve la pantalla.
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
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
CREATE TABLE public.lr_acrm_capturas(clave text PRIMARY KEY,canal text NOT NULL,nombre text NOT NULL,
 capturado_en timestamptz NOT NULL DEFAULT now(),consulta text NOT NULL DEFAULT '',telefono text NOT NULL DEFAULT '');
CREATE TABLE public.lr_acrm_mensajes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 captura text NOT NULL REFERENCES public.lr_acrm_capturas(clave) ON DELETE CASCADE,
 direccion text NOT NULL CHECK(direccion IN ('enviado','recibido')),
 texto text NOT NULL CHECK(length(texto) BETWEEN 1 AND 4000),
 enviado_en timestamptz NOT NULL,
 autor uuid REFERENCES public.lr_pros_colaboradores(usuario_id),
 origen text NOT NULL DEFAULT 'manual' CHECK(origen IN ('manual','agente','webhook')),
 creado_en timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.lr_acrm_capturas, public.lr_acrm_mensajes TO authenticated;
-- Dos leads que ya están en el CRM: uno por su teléfono y otro por la clave de su conversación.
INSERT INTO public.lr_acrm_capturas(clave,canal,nombre,telefono) VALUES
 ('li:https://www.linkedin.com/in/marisa','linkedin','Marisa','51933973844'),
 ('wa:51999000111:51947950555','meta_whatsapp','Brimali','');`);

await db.exec(readFileSync('../../supabase/migrations/20261201120000_acrm_tandas.sql', 'utf8'));

const comoJorge = () => db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
const comoServidor = () => db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false);`);
const tanda = async (accion, datos) =>
  (await db.query('SELECT public.lr_acrm_tanda($1,$2) AS r', [accion, JSON.stringify(datos)])).rows[0].r;
const destinos = async (id) =>
  (await db.query('SELECT id,telefono,nombre,frase,estado,huella,motivo,captura FROM public.lr_acrm_tanda_destinos WHERE tanda=$1 ORDER BY telefono', [id])).rows;

await comoJorge();

// ── Crear ────────────────────────────────────────────────────────────────
const creada = await tanda('crear', {
  nombre: 'Reactivación leads nuevos',
  segmento: 'wa_lead_nuevo',
  plantilla: 'lr_lead_nuevo_a',
  destinos: [
    {telefono: '+51 933 973 844', nombre: 'Marisa', frase: 'Nos consultaste por conexiones entre plataformas.'},
    {telefono: '947950555', nombre: 'Brimali', frase: 'Nos escribiste por campañas en Facebook.'},
    {telefono: '51912705631', nombre: '', frase: 'Escribiste a la agencia hace unos días.'},
    {telefono: '933973844', nombre: 'Marisa otra vez', frase: 'Repetida'},
    {telefono: 'no tiene', nombre: 'Sin número', frase: 'Nada'}
  ]
});
assert.equal(creada.creados, 3, 'entran los tres con número distinto');
assert.equal(creada.descartados, 2, 'el repetido y el que no trae número quedan fuera');

const filas = await destinos(creada.id);
assert.deepEqual(filas.map((f) => f.telefono), ['51912705631', '51933973844', '51947950555'],
  'los números se guardan en dígitos, con el 51 de los celulares peruanos');
assert.equal(filas.find((f) => f.telefono === '51933973844').captura, 'li:https://www.linkedin.com/in/marisa',
  'un lead que ya está en el CRM por su teléfono se reconoce');
assert.equal(filas.find((f) => f.telefono === '51947950555').captura, 'wa:51999000111:51947950555',
  'y también el que está por la clave de su conversación de WhatsApp');
assert.equal(filas.find((f) => f.telefono === '51912705631').captura, null,
  'a quien todavía no es lead no se le abre ficha al armar la tanda');
assert.ok(filas.every((f) => f.estado === 'pendiente' && f.huella === ''), 'nada nace aprobado');

// ── Aprobar deja huella; editar la borra ─────────────────────────────────
const marisa = filas.find((f) => f.telefono === '51933973844');
await tanda('aprobar', {id: marisa.id});
let m = (await destinos(creada.id)).find((f) => f.id === marisa.id);
assert.equal(m.estado, 'aprobado');
assert.ok(m.huella.length === 32, 'la aprobación deja la huella de lo que se leyó');

const huellaPrimera = m.huella;
await tanda('frase', {id: marisa.id, frase: 'Otra frase que nadie ha leído.'});
m = (await destinos(creada.id)).find((f) => f.id === marisa.id);
assert.equal(m.estado, 'pendiente', 'editar la frase deshace la aprobación');
assert.equal(m.huella, '', 'y borra la huella');
assert.equal(m.frase, 'Otra frase que nadie ha leído.');

await tanda('aprobar', {id: marisa.id});
m = (await destinos(creada.id)).find((f) => f.id === marisa.id);
assert.notEqual(m.huella, huellaPrimera, 'la huella nueva es de lo nuevo, no de lo de antes');

// ── Sin nombre no se aprueba: Meta no acepta una variable vacía ──────────
const anonimo = filas.find((f) => f.telefono === '51912705631');
await assert.rejects(tanda('aprobar', {id: anonimo.id}), /no tiene nombre/,
  'un contacto sin nombre no puede aprobarse');
const enBloque = await tanda('aprobar_todos', {tanda: creada.id});
assert.equal(enBloque.aprobados, 1, 'aprobar en bloque alcanza a Brimali');
assert.equal(enBloque.sin_nombre, 1, 'y avisa del que se quedó fuera por no tener nombre');
assert.equal((await destinos(creada.id)).find((f) => f.id === anonimo.id).estado, 'pendiente');

await tanda('nombre', {id: anonimo.id, nombre: 'Luis'});
await tanda('aprobar', {id: anonimo.id});
assert.equal((await destinos(creada.id)).find((f) => f.id === anonimo.id).estado, 'aprobado',
  'con un nombre escrito a mano ya puede salir');

// ── Una cuenta que no es del equipo no toca nada ─────────────────────────
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(9)}',false);`);
await assert.rejects(tanda('aprobar', {id: anonimo.id}), /no autorizada/);
await assert.rejects(tanda('crear', {nombre: 'x', plantilla: 'y', destinos: [{telefono: '51999999999'}]}), /no autorizada/);
await comoJorge();

// ── El envío: solo la clave de servicio ──────────────────────────────────
await assert.rejects(
  db.query('SELECT public.lr_acrm_tanda_siguiente($1)', [creada.id]),
  /permission denied|no autorizada/i,
  'un navegador no puede pedir el siguiente destino');
await assert.rejects(
  db.query('SELECT public.lr_acrm_tanda_enviado($1,$2,$3)', [marisa.id, 'texto', 'wamid.1']),
  /permission denied/i,
  'ni marcar nada como enviado');

await comoServidor();
const siguiente = async () => (await db.query('SELECT public.lr_acrm_tanda_siguiente($1) AS r', [creada.id])).rows[0].r;

// El freno que no se apaga: Brimali escribe después de que aprobaran su mensaje.
await db.query(
  `INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en) VALUES($1,'recibido','¿Siguen con la promo?',now())`,
  ['wa:51999000111:51947950555']);

// Alguien cambia una frase por debajo después de aprobada, como haría una pantalla vieja o una
// edición directa en la tabla. Ese destino deja de estar aprobado aunque la columna lo diga.
await db.query(`UPDATE public.lr_acrm_tanda_destinos SET frase='Un texto que nadie aprobó' WHERE telefono='51933973844' AND tanda=$1`, [creada.id]);

// La vuelta de verdad del servidor: pedir el siguiente, mandarlo, volver a pedir.
const salieron = [];
for (let i = 0; i < 10; i += 1) {
  const d = await siguiente();
  if (!d) break;
  await db.query('SELECT public.lr_acrm_tanda_enviado($1,$2,$3)',
    [d.destino, `Hola ${d.nombre}, te escribo de Lima Retail.`, 'wamid.' + i]);
  salieron.push(d);
}

assert.deepEqual(salieron.map((d) => d.telefono), ['51912705631'],
  'de los tres aprobados sale uno solo: a los otros dos los para la base');

const brimali = (await destinos(creada.id)).find((f) => f.telefono === '51947950555');
assert.equal(brimali.estado, 'frenado', 'a quien acaba de escribir no se le manda la plantilla');
assert.match(brimali.motivo, /escribió después/, 'y queda dicho por qué');

const tocada = (await destinos(creada.id)).find((f) => f.telefono === '51933973844');
assert.equal(tocada.estado, 'frenado');
assert.match(tocada.motivo, /cambió después de aprobarse/, 'la huella es lo que lo impide, no la columna');

const yaSalio = (await destinos(creada.id)).find((f) => f.id === salieron[0].destino);
assert.equal(yaSalio.estado, 'enviado');
assert.equal(yaSalio.captura, 'wa:0:' + yaSalio.telefono, 'a quien no era lead se le abre su ficha al escribirle');

const hilo = (await db.query(
  `SELECT texto,direccion,origen,autor FROM public.lr_acrm_mensajes WHERE captura=$1`, [yaSalio.captura])).rows;
assert.equal(hilo.length, 1);
assert.equal(hilo[0].texto, 'Hola Luis, te escribo de Lima Retail.',
  'en el hilo queda el texto que recibió la persona, no el nombre de la plantilla');
assert.equal(hilo[0].autor, uid(1), 'firmado por quien lo aprobó');

assert.equal(await siguiente(), null, 'y ya no queda nadie');

// Repetir el envío del mismo destino no manda dos veces ni duplica el hilo.
const repetido = (await db.query('SELECT public.lr_acrm_tanda_enviado($1,$2,$3) AS r',
  [salieron[0].destino, 'otra vez', 'wamid.43'])).rows[0].r;
assert.equal(repetido.repetido, true);
assert.equal(Number((await db.query('SELECT count(*) n FROM public.lr_acrm_mensajes WHERE captura=$1', [yaSalio.captura])).rows[0].n), 1);

// ── Los frenos que sí se apagan ──────────────────────────────────────────
// Marisa lleva tres días distintos escribiéndosele sin contestar: con tope 3 no entra, con tope 0
// sí. Los mensajes se insertan con el rol de siempre, que es el que los escribiría de verdad.
for (const dias of [30, 29, 28]) {
  await db.query(
    `INSERT INTO public.lr_acrm_mensajes(captura,direccion,texto,enviado_en) VALUES($1,'enviado','intento',now()-make_interval(days=>$2))`,
    ['li:https://www.linkedin.com/in/marisa', dias]);
}

// Una tanda con mensajes fuera ya no se borra.
await comoJorge();
await assert.rejects(tanda('borrar', {tanda: creada.id}), /ya salieron mensajes/);

const conTope = await tanda('crear', {
  nombre: 'Con tope', plantilla: 'lr_aparcado_cierre', tope_intentos: 3, espera_dias: 21,
  destinos: [{telefono: '51933973844', nombre: 'Marisa', frase: 'Quedó pendiente el siguiente paso.'}]
});
await tanda('aprobar_todos', {tanda: conTope.id});
await comoServidor();
assert.equal((await db.query('SELECT public.lr_acrm_tanda_siguiente($1) AS r', [conTope.id])).rows[0].r, null,
  'con tope de 3 intentos no se le vuelve a escribir');
assert.match((await destinos(conTope.id))[0].motivo, /3 intentos/);

await comoJorge();
const sinTope = await tanda('crear', {
  nombre: 'Aparcados, última', plantilla: 'lr_aparcado_cierre', tope_intentos: 0, espera_dias: 21,
  destinos: [{telefono: '51933973844', nombre: 'Marisa', frase: 'Quedó pendiente el siguiente paso.'}]
});
await tanda('aprobar_todos', {tanda: sinTope.id});
await comoServidor();
assert.ok((await db.query('SELECT public.lr_acrm_tanda_siguiente($1) AS r', [sinTope.id])).rows[0].r,
  'con el tope en cero sí sale: la tanda de aparcados existe justo para eso');

// Pero la espera entre tandas sigue puesta: se le escribió hace 28 días, así que con 40 no sale.
await comoJorge();
const conEspera = await tanda('crear', {
  nombre: 'Demasiado pronto', plantilla: 'lr_aparcado_cierre', tope_intentos: 0, espera_dias: 40,
  destinos: [{telefono: '51933973844', nombre: 'Marisa', frase: 'Otra vez'}]
});
await tanda('aprobar_todos', {tanda: conEspera.id});
await comoServidor();
assert.equal((await db.query('SELECT public.lr_acrm_tanda_siguiente($1) AS r', [conEspera.id])).rows[0].r, null);
assert.match((await destinos(conEspera.id))[0].motivo, /menos de 40 días/);

// ── El lado del navegador ────────────────────────────────────────────────
const dom = new JSDOM('<!doctype html><div id="r"></div>');
global.window = dom.window;
global.document = dom.window.document;
new Function(readFileSync('../../src/modules/prospeccion/acrm-tandas.js', 'utf8'))();
const T = dom.window.LRACRMTandas;

// Pegado desde una hoja: tabulaciones, con títulos y en otro orden.
const deHoja = T.destinosDeTexto(
  'Nombre\tTeléfono\tFrase\nMarisa\t+51 933 973 844\tNos consultaste por conexiones, y quedó pendiente.\n');
assert.deepEqual(deHoja.destinos, [
  {telefono: '51933973844', nombre: 'Marisa', frase: 'Nos consultaste por conexiones, y quedó pendiente.'}
], 'las columnas se leen por su título, no por su posición');

// Pegado desde el CSV que ya se genera: comas dentro de las frases, entre comillas.
const deCsv = T.destinosDeTexto(
  'telefono,nombre,mensaje personalizado\r\n"+51947950555","Brimali","Nos escribiste por campañas, contenido y la web."\r\n');
assert.equal(deCsv.destinos.length, 1);
assert.equal(deCsv.destinos[0].frase, 'Nos escribiste por campañas, contenido y la web.',
  'una coma dentro de comillas es parte de la frase, no un separador');

// Sin títulos se leen por posición, y lo repetido o sin número se cuenta aparte.
const crudo = T.destinosDeTexto('51933973844\tMarisa\tUna\n933973844\tMarisa\tOtra\nhola\tX\tY');
assert.equal(crudo.destinos.length, 1);
assert.equal(crudo.sinNumero, 2, 'el mismo número escrito de dos maneras es uno solo');

assert.equal(T.rellenar({cuerpo: 'Hola {{1}}, {{2}} Gracias.', pie: 'limaretail.com'}, ['Marisa', 'Lo tuyo.']),
  'Hola Marisa, Lo tuyo. Gracias.\n\nlimaretail.com',
  'la muestra se arma igual que el texto que guarda el servidor');

const r = T.resumenDe([
  {estado: 'pendiente', nombre: 'Ana'}, {estado: 'pendiente', nombre: '  '},
  {estado: 'aprobado', nombre: 'Luis'}, {estado: 'enviado', nombre: 'Eva'}, {estado: 'frenado', nombre: 'Ola'}
]);
assert.deepEqual(r, {total: 5, pendiente: 2, aprobado: 1, excluido: 0, frenado: 1, enviado: 1, fallo: 0, sinNombre: 1});
assert.equal(T.costoDe(21).toFixed(2), '1.04', 'el costo que se enseña antes de enviar');

// ── Los reenganches salen un lunes o un viernes ──────────────────────────
// El día es el de Lima, no el del navegador: un domingo a las 20:00 en Lima ya es lunes en UTC.
const lima = (iso) => T.proximoEnvio(new Date(iso));
let px = lima('2026-12-09T17:00:00Z');                      // miércoles 12:00 en Lima
assert.equal(px.hoyEsDeEnvio, false);
assert.match(px.texto, /^viernes 11 de diciembre$/, 'un miércoles, el próximo es el viernes');
px = lima('2026-12-07T17:00:00Z');                          // lunes
assert.equal(px.hoyEsDeEnvio, true);
assert.match(px.texto, /^hoy, lunes 7 de diciembre$/, 'un lunes cuenta hoy');
px = lima('2026-12-12T17:00:00Z');                          // sábado
assert.match(px.texto, /^lunes 14 de diciembre$/, 'un sábado, el lunes');
px = lima('2026-12-07T01:00:00Z');                          // domingo 20:00 en Lima, lunes en UTC
assert.equal(px.hoyEsDeEnvio, false, 'domingo por la noche en Lima todavía no es lunes');
assert.match(px.texto, /^lunes 7 de diciembre$/, 'y el próximo es el lunes, sin «hoy»');
px = lima('2026-12-12T04:30:00Z');                          // viernes 23:30 en Lima, sábado en UTC
assert.equal(px.hoyEsDeEnvio, true, 'viernes por la noche en Lima sigue siendo viernes');

// ── Al abrir la sección, la tabla de segmentos se llena sola ─────────────
// Se quedó una semana en «Leyendo las etiquetas…» porque solo cargaba al pulsar «Nueva». Una
// prueba que monta el panel entero es la única que lo habría visto.
{
  const pedidos = [];
  const consulta = (tabla) => {
    const q = {select: () => q, eq: () => q, order: () => q, limit: () => q,
      then: (ok) => ok({error: null, data: tabla === 'lr_acrm_etiquetas'
        ? [{id: 'wa_caliente', nombre: 'Caliente', que: 'Hasta 7 días', estado: 'envio', plantilla: 'lr_lead_nuevo_b',
            plantilla_aprobada: '', aprobada_en: null, nota: ''}]
        : []})};
    pedidos.push('from:' + tabla);
    return q;
  };
  const falso = {
    from: consulta,
    rpc: (nombre) => { pedidos.push('rpc:' + nombre); return Promise.resolve({error: null,
      data: nombre === 'lr_acrm_alcance_todas' ? {wa_caliente: {leads: 6, con_telefono: 6, pendientes: 6}} : {}}); }
  };
  const raiz = document.createElement('div');
  document.body.appendChild(raiz);
  T.mount(raiz, falso, {llamar: async () => ({plantillas: []})});
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(pedidos.includes('rpc:lr_acrm_alcance_todas'), 'al montar pide cuántos hay en cada segmento');
  assert.ok(!raiz.textContent.includes('Leyendo las etiquetas'), 'y la tabla deja de decir «Leyendo»');
  assert.match(raiz.textContent, /Caliente/, 'con el segmento a la vista');
  assert.match(raiz.textContent, /6 pendientes de este reenganche/, 'y cuántos están pendientes de su reenganche');
  assert.match(raiz.textContent, /Los reenganches salen un lunes o un viernes/, 'con el próximo día de envío');
  T.unmount();
}

console.log('tandas.mjs: todo en orden');
