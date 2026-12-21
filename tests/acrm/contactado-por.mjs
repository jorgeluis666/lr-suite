import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const db=new PGlite();
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.lr_pros_colaboradores(usuario_id uuid PRIMARY KEY,nombre text,activo boolean);
INSERT INTO public.lr_pros_colaboradores VALUES ('${uid(1)}','Jorge',true),('${uid(2)}','Diego',true),('${uid(3)}','Inactivo',false);
CREATE FUNCTION public.lr_pros_usuario_habilitado() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.lr_pros_colaboradores WHERE usuario_id=auth.uid() AND activo) $$;
CREATE TABLE public.lr_acrm_capturas(clave text PRIMARY KEY);
CREATE TABLE public.lr_acrm_contactos(linkedin_url text,contactado_por uuid);
INSERT INTO public.lr_acrm_capturas VALUES ('li:perfil'),('directo:1');
INSERT INTO public.lr_acrm_contactos VALUES ('perfil','${uid(1)}');`);
await db.exec(readFileSync('../../supabase/migrations/20261112060618_acrm_contactado_por.sql','utf8'));
assert.equal((await db.query("SELECT contactado_por FROM lr_acrm_capturas WHERE clave='li:perfil'")).rows[0].contactado_por,uid(1));
const call=(value,previous=null)=>db.query('SELECT public.lr_acrm_contactado_por($1,$2,$3)', ['directo:1',value,previous]);
await db.exec(`SELECT set_config('request.jwt.claim.sub','${uid(1)}',false); SET ROLE authenticated;`);
await call(uid(2));
await assert.rejects(call(uid(1)),/cambió/);
await assert.rejects(call(uid(3),uid(2)),/activo/);
await call(null,uid(2));
await db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','${uid(3)}',false); SET ROLE authenticated;`);
await assert.rejects(call(uid(1)),/autorizada/);
await db.exec('RESET ROLE; SET ROLE anon;');
await assert.rejects(call(uid(1)),/permission denied/);
await db.close();
// El panel del ACRM se fue a su módulo; se pega re-sangrado a los seis espacios del index para que
// lo que esta prueba busca siga estando donde lo busca.
const html=readFileSync('../../index.html','utf8')
  + readFileSync('../../src/modules/prospeccion/pantalla.js','utf8').replace(/^  /gm,'      ');
const dom=new JSDOM('',{runScripts:'outside-only'});
dom.window.eval(`const acrmLeads={equipo:[{usuario_id:'a',nombre:'Jorge'},{usuario_id:'b',nombre:'Diego'}]}; const escapeHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'); const acrmMiembroNombre=id=>acrmLeads.equipo.find(m=>m.usuario_id===id)?.nombre||'otro usuario';`+html.slice(html.indexOf('      function acrmCompartidoHtml'),html.indexOf('      function acrmOrigenHtml')));
assert.equal(dom.window.acrmCompartidoHtml({importadoPor:['a','a']}),'');
dom.window.document.body.innerHTML=dom.window.acrmCompartidoHtml({importadoPor:['a','b']})+dom.window.acrmContactadoPorHtml({captura:'x',nombre:'Test',contactadoPor:'b'});
assert.equal(dom.window.document.querySelector('[role=tooltip]').textContent,'Compartido por: Jorge, Diego');
assert.equal(dom.window.document.querySelector('select').value,'b');
assert.equal(dom.window.document.querySelector('select').options.length,3);
for (const [estado, esperado] of [[true, 'Bot de WhatsApp'], [false, 'Sin asignar'], [null, 'Por verificar']]) {
  dom.window.document.body.innerHTML = dom.window.acrmContactadoPorHtml({captura:'wa:1:51999999999', nombre:'Consulta', atendidoPorBot:estado});
  const opcion = dom.window.document.querySelector('select').selectedOptions[0];
  assert.equal(opcion.value, '', 'una etiqueta informativa no se guarda como usuario');
  assert.equal(opcion.textContent, esperado);
}
console.log('PASS: persistent selection, clear, existing contact backfill, conflict, inactive and unauthorized rejection, shared icon and selected user.');
