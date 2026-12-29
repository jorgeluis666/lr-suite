// La tabla maestra del ACRM: todos los leads —LinkedIn, Meta Ads / WhatsApp y directos— en una sola
// lista, con su etapa, su próxima acción y su cotización si la tiene. Este archivo solo trae y
// escribe datos; la pantalla vive en el index.html (acrmLeadsModule), al lado de Cotizaciones, cuyas
// celdas reutiliza.
//
// La lista se lee desde el embudo y no desde las capturas: cada captura tiene su fila de embudo
// (la crea un trigger), y el embudo sabe cuándo se movió cada lead por última vez. Ordenar por eso
// deja arriba lo que está vivo y abajo los miles de perfiles de LinkedIn sin tocar. Se pagina en el
// servidor: son más de cuatro mil filas.
(function(){
"use strict";
const ETAPAS=['nuevo','contactado','respondio','no_interesado','cotizado','ganado','perdido'];
const ETAPA_TEXTO={nuevo:'Sin tocar',contactado:'Contactado',respondio:'Respondió',no_interesado:'No interesado',cotizado:'Cotizado',ganado:'Ganado',perdido:'Perdido'};
const CANALES={linkedin:'LinkedIn',meta_whatsapp:'Meta Ads / WhatsApp',directo:'Directo',ads_library:'Ads Library',nexus_demo:'Demo de la agencia',nexus_auditoria:'Auditoría Google Ads',nexus_powerkpi:'PowerKpi'};
const POR_PAGINA=50;
const fallo=e=>Object.assign(new Error(String(e?.message||e)),{causa:e});

// A qué etapas se puede pasar desde una: hacia delante, nunca atrás (la base lo rechaza igual), y
// «perdido» desde cualquiera. Desde «perdido» se puede reabrir a cualquiera.
// «perdido» va último en ETAPAS, así que «de la actual en adelante» ya lo incluye.
function etapasPosibles(actual){
 if(actual==='perdido')return [...ETAPAS];
 // «No interesado» es una respuesta: quien cambia de opinión vuelve a «Respondió» o pasa a cotizar.
 if(actual==='no_interesado')return ETAPAS.slice(ETAPAS.indexOf('respondio'));
 return ETAPAS.slice(Math.max(0,ETAPAS.indexOf(actual)));
}

// El teléfono va dentro de la clave de un lead de WhatsApp (wa:<número del negocio>:<cliente>) y el
// perfil, dentro de la de LinkedIn (li:<url>).
const telefonoDe=clave=>(/^wa:[0-9]+:([0-9]{7,20})$/.exec(String(clave||''))||[])[1]||'';
const linkedinDe=clave=>String(clave||'').startsWith('li:')?String(clave).slice(3):'';
// Un perfil de LinkedIn pegado en el buscador (con o sin https, www, / final, ?parámetros o #ancla),
// normalizado igual que lo guarda la base (lr_acrm_contactar). '' si no es una URL de perfil.
function perfilLinkedin(texto){
 let u=String(texto||'').trim().split('#')[0].split('?')[0].replace(/\/+$/,'').toLowerCase();
 u=u.replace(/^(https?:\/\/)?([a-z]{2,3}\.|www\.)?linkedin\.com\//,'https://www.linkedin.com/');
 // Un perfil copiado en otro idioma trae el idioma detrás («…/in/renzo-ibanez/en»): es la misma
 // persona y la base lo guarda sin esa cola, así que se recorta en vez de darlo por inválido.
 u=u.replace(/^(https:\/\/www\.linkedin\.com\/in\/[^/]+)\/.*$/,'$1');
 // «…/in/ACoAAA…» no es la dirección pública de nadie: es el identificador interno de LinkedIn, que
 // sale al copiar el enlace desde Sales Navigator o desde la API. Distingue mayúsculas y acá todo se
 // guarda en minúsculas, así que el enlace nace roto (404). Cinco leads entraron así el 23/11/2026.
 if(/^https:\/\/www\.linkedin\.com\/in\/acoaa[a-z0-9_-]{20,}$/.test(u))return '';
 return /^https:\/\/www\.linkedin\.com\/in\/[a-z0-9][a-z0-9_.%-]{1,180}$/.test(u)?u:'';
}

function lead(fila){
 const c=fila.lr_acrm_capturas||{};
 return {captura:fila.captura,canal:c.canal||'',nombre:c.nombre||'',capturadoEn:c.capturado_en||'',consulta:c.consulta||'',
  rubro:c.rubro||'',empresa:c.empresa||'',web:c.web||'',subcanal:c.subcanal||'',contactadoPor:c.contactado_por||'',
  etapa:fila.etapa||'nuevo',version:fila.version,cotizacion:fila.cotizacion||'',monto:fila.monto==null?null:Number(fila.monto),
  // El teléfono guardado manda sobre el de la clave: el de la clave es el número desde el que
  // escribió, y el de la columna es el que alguien comprobó y escribió a mano.
  movidoEn:fila.actualizado_en||'',telefono:c.telefono||telefonoDe(fila.captura),correo:c.correo||'',
  linkedin:linkedinDe(fila.captura),proxima:null};
}

// Las columnas que la captura fue ganando con sus migraciones: rubro, empresa y web (20261111100000),
// contactado_por y el teléfono del lead (20261114110000), su correo (20261126120000). Si alguna no
// está aplicada, PostgREST contesta 42703 y la tabla entera se quedaría en blanco: se vuelve a pedir
// sin el grupo más nuevo, y así hasta las de siempre, igual que hacen los hitos con las suyas. Con
// todas aplicadas —lo normal— es una sola lectura.
const COLUMNAS_EMBUDO='captura,etapa,version,cotizacion,monto,actualizado_en';
const COLUMNAS_CAPTURA='clave,canal,nombre,capturado_en,consulta';
const EXTRAS=[',rubro,empresa,web',',contactado_por',',telefono',',correo',',subcanal'];
const seleccion=(n=EXTRAS.length)=>`${COLUMNAS_EMBUDO},lr_acrm_capturas!inner(${COLUMNAS_CAPTURA}${EXTRAS.slice(0,Math.max(0,n)).join('')})`;
const sinColumnaDato=e=>String(e?.code||'')==='42703'||/does not exist/i.test(String(e?.message||''));
// Pide con todas las columnas y va soltando grupos mientras la base diga que no los tiene.
async function conCascada(pedir){
 let r=await pedir(EXTRAS.length);
 for(let n=EXTRAS.length-1;n>=0&&r.error&&sinColumnaDato(r.error);n--)r=await pedir(n);
 return r;
}

// Quién importó cada perfil de LinkedIn. Un lead de LinkedIn existe porque alguien del equipo subió
// su Connections.csv: saber de quién es la agenda explica por qué está en la lista, y si los dos lo
// tienen, salen los dos. Se lee de la tabla de cargas y no de la vista unificada, porque filtrar por
// URL ahí es un índice y en la vista es recorrer los miles de filas para agregarlas. Si no se puede
// leer, la tabla se dibuja igual sin ese dato: es un extra, no la fila.
async function marcarImportadores(client,leads){
 leads.forEach(l=>{l.importadoPor=[];});
 const perfiles=leads.filter(l=>l.linkedin).map(l=>l.linkedin);
 if(!perfiles.length)return leads;
 const r=await client.from('lr_pros_contactos_propios').select('linkedin_url,usuario_id').in('linkedin_url',perfiles);
 if(r.error){console.warn('ACRM: no se pudo leer quién importó cada perfil',r.error);return leads;}
 const por=new Map();
 for(const x of r.data||[]){
  const lista=por.get(x.linkedin_url)||[];
  if(!lista.includes(x.usuario_id))lista.push(x.usuario_id);
  por.set(x.linkedin_url,lista);
 }
 leads.forEach(l=>{if(l.linkedin)l.importadoPor=por.get(l.linkedin)||[];});
 return leads;
}

// Una tarea cerrada por el bot no acredita un envío humano. La consulta devuelve
// una clave por lead con salida automática y sin ningún envío firmado por el equipo.
async function marcarAtencionBot(client,leads){
 const pendientes=leads.filter(l=>l.canal==='meta_whatsapp'&&!l.contactadoPor);
 if(!pendientes.length)return;
 const r=await client.from('lr_acrm_capturas')
  .select('clave,bot:lr_acrm_mensajes!inner(),humano:lr_acrm_mensajes()')
  .in('clave',pendientes.map(l=>l.captura))
  .eq('bot.direccion','enviado').eq('bot.origen','agente').is('bot.autor',null)
  .eq('humano.direccion','enviado').not('humano.autor','is',null).is('humano',null);
 if(r.error){
  console.warn('ACRM: no se pudo verificar la atención del bot',r.error);
  pendientes.forEach(l=>{l.atendidoPorBot=null;});
  return;
 }
 const claves=new Set((r.data||[]).map(c=>c.clave));
 pendientes.forEach(l=>{l.atendidoPorBot=claves.has(l.captura);});
}

// Un origen puede traer su etiqueta: «nexus_powerkpi:demo» es el canal PowerKpi, solo los del demo.
const SUBCANALES=['demo','tablero'];
function partirCanal(valor){
 const [base,sub]=String(valor||'').split(':');
 return {canal:CANALES[base]?base:'',sub:base==='nexus_powerkpi'&&SUBCANALES.includes(sub)?sub:''};
}

// filtro: 'todos' | una etapa | 'cotizados' (cotizado, ganado o perdido). canal: '' o uno de CANALES.
// porPagina: cuántas filas trae una página; es lo que elige la persona en la tabla (20, 50 o 100).
async function pagina(client,{filtro='todos',canal:origen='',busqueda='',pagina:n=0,porPagina=POR_PAGINA}={}){
 const {canal,sub}=partirCanal(origen);
 // Los comodines de ilike se escapan: un «%» escrito en el buscador no puede traer toda la tabla.
 const texto=String(busqueda||'').trim().replace(/[\\%_]/g,m=>'\\'+m);
 // Una URL de perfil busca ese lead exacto: así lo encuentra quien tiene LinkedIn abierto al lado.
 const perfil=perfilLinkedin(busqueda);
 const tam=Math.max(1,Math.min(200,Number(porPagina)||POR_PAGINA));
 const desde=Math.max(0,n)*tam;
 const pedir=n=>{
  let q=client.from('lr_acrm_embudo').select(seleccion(n),{count:'exact'});
  if(filtro==='cotizados')q=q.in('etapa',['cotizado','ganado','perdido']);
  else if(ETAPAS.includes(filtro))q=q.eq('etapa',filtro);
  if(canal)q=q.eq('lr_acrm_capturas.canal',canal);
  if(sub)q=q.eq('lr_acrm_capturas.subcanal',sub);
  if(perfil)q=q.eq('captura','li:'+perfil);
  else if(texto)q=q.ilike('lr_acrm_capturas.nombre',`%${texto}%`);
  return q.order('actualizado_en',{ascending:false}).order('captura').range(desde,desde+tam-1);
 };
 const r=await conCascada(pedir);
 if(r.error)throw fallo(r.error);
 const leads=(r.data||[]).map(lead);
 // La próxima acción de cada lead en pantalla: la primera pendiente por fecha.
 const claves=leads.map(l=>l.captura);
 if(claves.length){
  const a=await client.from('lr_acrm_acciones').select('id,captura,accion,vence_en,tipo,responsable')
   .eq('estado','pendiente').in('captura',claves).order('vence_en');
  if(a.error)throw fallo(a.error);
  const primera=new Map();
  for(const x of a.data||[])if(!primera.has(x.captura))primera.set(x.captura,x);
  leads.forEach(l=>{l.proxima=primera.get(l.captura)||null;});
 }
 // Quién importó cada perfil de LinkedIn. Un lead de LinkedIn existe porque alguien del equipo subió
 // su Connections.csv: saber de quién es la agenda explica por qué está en la lista, y si los dos lo
 // tienen, salen los dos. Se lee de la tabla de cargas, no de la vista unificada, porque filtrar por
 // URL ahí es un índice y en la vista es recorrer los cuatro mil para agregar. Si no se puede leer,
 // la tabla se dibuja igual sin ese dato: es un extra, no la fila.
 await Promise.all([marcarImportadores(client,leads),marcarAtencionBot(client,leads)]);
 return {leads,total:r.count??leads.length,pagina:n,porPagina:tam,desde,hayMas:desde+leads.length<(r.count??0)};
}

// Las cifras de arriba: cuántos leads hay por canal y cuántos siguen sin tocar. Son conteos sin
// filas (head), así que cuestan lo mismo con cuatro mil leads que con cuarenta.
async function resumen(client){
 const contar=async(tabla,filtrar=q=>q)=>{
  const r=await filtrar(client.from(tabla).select('*',{count:'exact',head:true}));
  if(r.error)throw fallo(r.error);
  return r.count||0;
 };
 const [total,linkedin,meta,directo,ads,demo,auditoria,powerkpi,sinTocar]=await Promise.all([
  contar('lr_acrm_capturas'),
  contar('lr_acrm_capturas',q=>q.eq('canal','linkedin')),
  contar('lr_acrm_capturas',q=>q.eq('canal','meta_whatsapp')),
  contar('lr_acrm_capturas',q=>q.eq('canal','directo')),
  contar('lr_acrm_capturas',q=>q.eq('canal','ads_library')),
  // Los dos que trae Nexus: el alta del tablero de demostración y la auditoría de Google Ads.
  contar('lr_acrm_capturas',q=>q.eq('canal','nexus_demo')),
  contar('lr_acrm_capturas',q=>q.eq('canal','nexus_auditoria')),
  // Los de la app de Power KPI: quien ve su demo y quien crea allí un tablero.
  contar('lr_acrm_capturas',q=>q.eq('canal','nexus_powerkpi')),
  contar('lr_acrm_embudo',q=>q.eq('etapa','nuevo'))
 ]);
 return {total,porCanal:{linkedin,meta_whatsapp:meta,directo,ads_library:ads,nexus_demo:demo,nexus_auditoria:auditoria,nexus_powerkpi:powerkpi},sinTocar,contactados:Math.max(0,total-sinTocar)};
}

// El número de leads de cada filtro de la Tabla Maestra: exactamente lo que trae ese botón si se
// pulsa, con el Origen y el buscador que estén puestos. Son conteos sin filas (head), uno por
// filtro, así que cuestan lo mismo con cuatro mil leads que con cuarenta y no bajan ninguna fila
// que nadie va a mirar. 'todos' va primero porque es el botón que está puesto al entrar.
const FILTROS_CONTEO=['todos','nuevo','contactado','respondio','no_interesado','cotizados','ganado','perdido'];
async function conteos(client,{canal:origen='',busqueda=''}={}){
 const {canal,sub}=partirCanal(origen);
 const texto=String(busqueda||'').trim().replace(/[\\%_]/g,m=>'\\'+m);
 const perfil=perfilLinkedin(busqueda);
 // El join con las capturas solo se pide cuando hay que filtrar por su canal o por su nombre:
 // contar con el join obliga a la base a recorrer las dos tablas.
 const conJoin=Boolean(canal||(!perfil&&texto));
 const contar=async filtro=>{
  let q=client.from('lr_acrm_embudo').select(conJoin?'captura,lr_acrm_capturas!inner(canal,nombre)':'*',{count:'exact',head:true});
  if(filtro==='cotizados')q=q.in('etapa',['cotizado','ganado','perdido']);
  else if(ETAPAS.includes(filtro))q=q.eq('etapa',filtro);
  if(canal)q=q.eq('lr_acrm_capturas.canal',canal);
  if(sub)q=q.eq('lr_acrm_capturas.subcanal',sub);
  if(perfil)q=q.eq('captura','li:'+perfil);
  else if(texto)q=q.ilike('lr_acrm_capturas.nombre',`%${texto}%`);
  const r=await q;
  if(r.error)throw fallo(r.error);
  return r.count||0;
 };
 const valores=await Promise.all(FILTROS_CONTEO.map(contar));
 return Object.fromEntries(FILTROS_CONTEO.map((filtro,i)=>[filtro,valores[i]]));
}

async function hilo(client,captura,limite=20){
 const r=await client.from('lr_acrm_mensajes').select('direccion,texto,enviado_en,autor,origen')
  .eq('captura',captura).order('enviado_en',{ascending:false}).limit(limite);
 if(r.error)throw fallo(r.error);
 return (r.data||[]).reverse();
}

// Todo lo que escribe pasa por lr_acrm_operar, la misma RPC que los botones de la cola.
const operar=async(client,accion,datos)=>{const r=await client.rpc('lr_acrm_operar',{p_accion:accion,p_datos:datos});if(r.error)throw fallo(r.error);return r.data;};
const cambiarEtapa=(client,l,etapa)=>operar(client,'etapa',{captura:l.captura,version:l.version,etapa});
// Un contacto hecho fuera (un mensaje por LinkedIn o una llamada) queda como mensaje enviado: es lo
// que mueve el embudo a «contactado» y lo que cuenta la racha del marcador.
const registrarContacto=(client,l,texto)=>operar(client,'mensaje',{captura:l.captura,direccion:'enviado',texto:String(texto||'').trim().slice(0,4000)});
const programar=(client,l,{accion,venceEn,responsable})=>operar(client,'crear',{captura:l.captura,accion:String(accion||'').trim().slice(0,240),vence_en:venceEn,responsable});

// Un lead suelto, para abrir su ficha aunque no esté en la página que se ve (desde la cola o el agente).
async function uno(client,captura){
 const r=await conCascada(n=>client.from('lr_acrm_embudo').select(seleccion(n)).eq('captura',captura).maybeSingle());
 if(r.error)throw fallo(r.error);
 if(!r.data)return null;
 const uno=lead(r.data);
 await Promise.all([marcarImportadores(client,[uno]),marcarAtencionBot(client,[uno])]);
 return uno;
}

// El lead de una conversación de WhatsApp, para enseñar su ficha desde la bandeja. Primero el que
// entró por WhatsApp (su clave lleva el número: wa:<número del negocio>:<cliente>) y, si no hay,
// el que tiene ese teléfono escrito en su ficha —un lead de LinkedIn al que se le sacó el número—.
// null si ese número no tiene lead en el CRM.
async function porWhatsapp(client,wa){
 const numero=waDe(wa);
 if(!numero)return null;
 const r=await client.from('lr_acrm_capturas').select('clave').like('clave',`wa:%:${numero}`).limit(1);
 if(r.error)throw fallo(r.error);
 let clave=r.data?.[0]?.clave||'';
 if(!clave){
  // La columna teléfono es de 20261114110000: sin ella, este número simplemente no tiene lead.
  const t=await client.from('lr_acrm_capturas').select('clave').eq('telefono',numero).limit(1);
  clave=t.error?'':t.data?.[0]?.clave||'';
 }
 return clave?uno(client,clave):null;
}

// Quién se queda con el lead, el mismo dato que el selector de la tabla.
async function guardarContactadoPor(client,l,usuario){
 const r=await client.rpc('lr_acrm_contactado_por',{p_captura:l.captura,p_usuario:usuario||null,p_anterior:l.contactadoPor||null});
 if(r.error)throw fallo(r.error);
 return r.data;
}
// Devolver a «Sin tocar» el lead que la ficha pasó a «Contactado» sola (migración 20261114060000).
// La base solo lo permite si no hay ningún mensaje enviado ni primer contacto cerrado en la
// reserva: lo que se deshace es la marca de la pantalla, nunca un contacto de verdad.
async function devolverSinTocar(client,l){
 const r=await client.rpc('lr_acrm_sin_tocar',{p_captura:l.captura,p_version:l.version});
 if(r.error&&sinFuncion(r.error))throw new Error('Volver a «Sin tocar» necesita la migración 20261114060000_acrm_sin_tocar.sql aplicada en Supabase');
 if(r.error)throw fallo(r.error);
 return r.data;
}
// Si el lead tiene algún mensaje enviado en el hilo, su contacto es real y no se deshace. Se mira
// con lo que la ficha ya leyó (hilo y reserva), sin pedirle nada más a la base.
function sePuedeDevolver(l,{hilo=[],reserva=null}={}){
 if(!l||l.etapa!=='contactado')return '';
 if((Array.isArray(hilo)?hilo:[]).some(m=>m.direccion==='enviado'))return '';
 if(l.linkedin&&reserva?.estado==='contactado')return '';
 return 'Volver a «Sin tocar»: no llegué a escribirle';
}
// Rubro, empresa, web, teléfono y correo: lo que hay que saber de un lead antes de escribirle. Van
// por su propia función y no por lr_acrm_operar, así que no hace falta reescribir la operación que
// ya mueve etapas, mensajes y cotizaciones. Se mandan los cinco juntos: la función los pisa.
async function guardarDatos(client,l,cambios={}){
 const campo=(clave,largo)=>String(cambios[clave]??l[clave]??'').trim().slice(0,largo);
 const r=await client.rpc('lr_acrm_datos',{p_datos:{captura:l.captura,
  rubro:campo('rubro',120),empresa:campo('empresa',200),web:campo('web',300),
  telefono:campo('telefono',40),correo:campo('correo',200)}});
 if(r.error&&sinFuncion(r.error))throw new Error('Rubro, empresa y web necesitan la migración 20261111100000_acrm_rubro_empresa_web.sql aplicada en Supabase');
 if(r.error)throw fallo(r.error);
 // La función anterior ignora las claves que no conoce: un teléfono mandado contra ella se perdería
 // en silencio. La nueva devuelve el número que guardó, así que si no viene, falta la migración.
 if(cambios.telefono!==undefined&&!(r.data&&'telefono' in r.data))
  throw new Error('El teléfono del lead necesita la migración 20261114110000_acrm_telefono.sql aplicada en Supabase');
 if(cambios.correo!==undefined&&!(r.data&&'correo' in r.data))
  throw new Error('El correo del lead necesita la migración 20261126120000_acrm_hoja_contacto.sql aplicada en Supabase');
 return r.data;
}

// Lo que la ficha muestra además de la fila: todas las acciones pendientes del lead (la tabla solo
// enseña la primera), quién es quién en el equipo y, si es de LinkedIn, la reserva del primer
// contacto, que es lo que impide que dos personas le escriban a la misma.
// Sin la migración 20261110070000 la tabla no tiene mensaje ni canal: se leen los hitos sin ellos
// en vez de dejar la ficha sin hitos.
const COLUMNAS_HITO='id,accion,vence_en,tipo,responsable,version,estado,completado_en';
const sinColumnasHito=e=>/mensaje|canal|42703|does not exist/i.test(String(e?.code||'')+' '+String(e?.message||''));
async function leerHitos(client,captura){
 const pedir=columnas=>client.from('lr_acrm_acciones').select(columnas).eq('captura',captura).in('estado',['pendiente','hecha']).order('vence_en').limit(60);
 const r=await pedir(COLUMNAS_HITO+',mensaje,canal');
 return r.error&&sinColumnasHito(r.error)?pedir(COLUMNAS_HITO):r;
}
async function detalle(client,l){
 const [acciones,equipo,reserva]=await Promise.all([
  // Los hitos: los pendientes y los últimos cumplidos, con su mensaje y su canal.
  leerHitos(client,l.captura),
  client.from('lr_pros_colaboradores').select('usuario_id,nombre').eq('activo',true),
  l.linkedin?client.from('lr_acrm_contactos').select('linkedin_url,responsable,estado,version,contactado_por,contactado_en').eq('linkedin_url',l.linkedin).maybeSingle():Promise.resolve({data:null})
 ]);
 for(const r of [acciones,equipo,reserva])if(r.error)throw fallo(r.error);
 return {acciones:acciones.data||[],equipo:equipo.data||[],reserva:reserva.data||null};
}

const completarAccion=(client,a)=>operar(client,'completar',{id:a.id,version:a.version});

// El bot de WhatsApp (migración 20261110090000): quién atiende la conversación de un lead que llegó
// por WhatsApp, y el botón para que el equipo la tome o la devuelva. Sin la migración, la ficha
// simplemente no muestra el bloque (null), en vez de romperse.
const esLeadWhatsapp=captura=>/^wa:[0-9]+:[0-9]{7,20}$/.test(String(captura||''));
const sinFuncion=e=>/PGRST202|could not find the function/i.test(String(e?.code||'')+' '+String(e?.message||''));
async function botEstado(client,captura){
 if(!esLeadWhatsapp(captura))return null;
 const r=await client.rpc('lr_acrm_bot_estado',{p_captura:captura});
 if(r.error&&sinFuncion(r.error))return null;
 if(r.error)throw fallo(r.error);
 return r.data||null;
}
// La tabla: si el bot está prendido, cuántas citas agendó hoy y en qué va con cada lead de WhatsApp.
async function botTablero(client,capturas){
 const wa=[...new Set((capturas||[]).filter(esLeadWhatsapp))].slice(0,200);
 const r=await client.rpc('lr_acrm_bot_tablero',{p_capturas:wa});
 if(r.error&&sinFuncion(r.error))return null;
 if(r.error)throw fallo(r.error);
 return r.data||null;
}
const BOT_FASE={respondiendo:'Respondiendo',buscando:'Buscando cita',agendada:'Cita agendada',humano:'Control humano',cerrada:'Conversación cerrada',sin_chat:'Sin chat'};
// El WhatsApp de cualquier lead con teléfono, no solo de los que escribieron por WhatsApp: un
// número de Perú de 9 dígitos que empieza en 9 se completa con el 51. '' si no hay número usable.
function waDe(telefono){
 let d=String(telefono||'').replace(/\D/g,'');
 if(/^9\d{8}$/.test(d))d='51'+d;
 return /^\d{7,20}$/.test(d)?d:'';
}
// La clave con la que el bot conoce la conversación. Los leads de WhatsApp ya la tienen; para los
// demás se arma con el número (el 0 de en medio no se usa: las funciones del bot solo leen el número).
function claveWhatsapp(captura,telefono){
 if(esLeadWhatsapp(captura))return captura;
 const wa=waDe(telefono);
 return wa?`wa:0:${wa}`:'';
}
// La conversación de WhatsApp que guarda la Agenda para ese número (cliente, asistente y equipo).
// null si la Agenda no está o la cuenta no la puede leer: la ficha muestra entonces solo el hilo.
async function chatWhatsapp(client,wa){
 if(!wa)return null;
 const r=await client.rpc('lr_suite_agenda_chat',{p_wa_id:wa,p_limite:60});
 if(r.error)return null;
 return Array.isArray(r.data?.mensajes)?r.data.mensajes:[];
}
async function botControl(client,captura,humano){
 const r=await client.rpc('lr_acrm_bot_control',{p_captura:captura,p_humano:!!humano});
 if(r.error&&sinFuncion(r.error))throw new Error('El bot necesita la migración 20261110090000_acrm_bot_whatsapp.sql aplicada en Supabase');
 if(r.error)throw fallo(r.error);
 return r.data;
}

// Los hitos: acciones con su mensaje y su canal (migración 20261110070000), por su propia operación.
const CANALES_HITO=['linkedin','whatsapp','llamada','correo','reunion'];
const hito=async(client,accion,datos)=>{
 const r=await client.rpc('lr_acrm_hito',{p_accion:accion,p_datos:datos});
 if(r.error&&/PGRST202|could not find the function/i.test(String(r.error.code||'')+' '+String(r.error.message||'')))
  throw new Error('Los hitos necesitan la migración 20261110070000_acrm_hitos.sql aplicada en Supabase');
 if(r.error)throw fallo(r.error);
 return r.data;
};
function crearHito(client,l,{accion,venceEn,mensaje='',canal='',responsable=null}){
 const datos={captura:l.captura,accion:String(accion||'').trim().slice(0,240),vence_en:venceEn,mensaje:String(mensaje||'').trim().slice(0,4000),canal:CANALES_HITO.includes(canal)?canal:''};
 if(responsable)datos.responsable=responsable;
 return hito(client,'crear',datos);
}
function editarHito(client,a,cambios){
 const datos={id:a.id,version:a.version};
 if(cambios.accion!==undefined)datos.accion=String(cambios.accion).trim().slice(0,240);
 if(cambios.venceEn!==undefined)datos.vence_en=cambios.venceEn;
 if(cambios.mensaje!==undefined)datos.mensaje=String(cambios.mensaje).trim().slice(0,4000);
 if(cambios.canal!==undefined)datos.canal=CANALES_HITO.includes(cambios.canal)?cambios.canal:'';
 return hito(client,'editar',datos);
}
// Cumplir un hito: su mensaje queda en el hilo como enviado (mueve el embudo y cuenta para la racha)
// y la acción se cierra. El primer contacto de LinkedIn no: ese se cierra con la reserva.
async function cumplirHito(client,l,a,texto=''){
 if(a.tipo==='primer_contacto')throw new Error('El primer contacto de LinkedIn se cierra con «Ya envié el mensaje»');
 const enviado=String(texto||a.mensaje||'').trim();
 if(enviado)await registrarContacto(client,l,enviado);
 return completarAccion(client,a);
}
const reprogramar=(client,a,{accion,venceEn})=>operar(client,'editar',{id:a.id,version:a.version,accion:String(accion||'').trim().slice(0,240),vence_en:venceEn});
// La reserva de LinkedIn: reservar antes de escribir, confirmar al enviar (eso cierra el primer
// contacto de la cola y mueve el embudo) o cancelar si no se envió.
async function contactar(client,l,accion,{responsable=null,version=0}={}){
 if(!['reservar','confirmar','cancelar','asignar'].includes(accion))throw new Error('Acción de reserva desconocida');
 const r=await client.rpc('lr_acrm_contactar',{p_url:l.linkedin,p_accion:accion,p_responsable:responsable,p_version:version});
 if(r.error)throw fallo(r.error);
 return r.data;
}

// ── Acompañar la navegación de LinkedIn ────────────────────────────────────
// Quien escribe por LinkedIn es la persona (LinkedIn no permite que un bot mande mensajes), pero
// quien lleva la cuenta puede ser Claude in Chrome mirando la pantalla. Para que eso funcione, el
// ACRM necesita una sola operación por mensaje —«a este perfil le envié este texto»— en vez de la
// secuencia de buscar, abrir la ficha, reservar y confirmar. Esto es esa operación.

// A quién me toca escribirle: mis primeros contactos pendientes de LinkedIn (los que reparte el
// marcador). Sin la migración de hitos no hay columna «mensaje»: se leen sin ella, igual que en la
// ficha.
//
// Se sugiere solo a quien NO tiene ningún mensaje enviado registrado. Un perfil entra al ACRM
// porque alguien del equipo subió su Connections.csv, no porque esté sin contactar: puede haberle
// escrito el otro (o uno mismo) antes de que existiera esta pantalla, y la tarea de primer contacto
// sigue abierta hasta que alguien cierra la reserva. Sugerirlo sería mandar el segundo «hola» de la
// agencia a la misma persona. Por eso se descartan también los perfiles reservados o ya contactados
// por otra persona: a esos no se les escribe, se los deja a quien los tiene.
// Devuelve la lista con `.descartados` (cuántos se filtraron), para poder decirlo en pantalla.
const COLUMNAS_COLA='id,captura,accion,vence_en';
async function colaLinkedin(client,{limite=20}={}){
 const sesion=await client.auth.getUser();
 const yo=sesion?.data?.user?.id||'';
 const vacia=Object.assign([],{descartados:0});
 if(!yo)return vacia;
 // Se piden más de los que se muestran: los que ya tienen mensajes se caen y hay que reponerlos.
 const tope=Math.max(1,Math.min(50,Number(limite)||20));
 const pedir=columnas=>client.from('lr_acrm_acciones').select(columnas)
  .eq('estado','pendiente').eq('tipo','primer_contacto').eq('responsable',yo)
  .order('vence_en').limit(Math.min(100,tope*3));
 let r=await pedir(COLUMNAS_COLA+',mensaje,lr_acrm_capturas!inner(nombre)');
 if(r.error&&sinColumnasHito(r.error))r=await pedir(COLUMNAS_COLA+',lr_acrm_capturas!inner(nombre)');
 if(r.error)throw fallo(r.error);
 const filas=(r.data||[]).filter(a=>String(a.captura||'').startsWith('li:'));
 if(!filas.length)return vacia;
 const capturas=filas.map(a=>a.captura);
 const [res,msg]=await Promise.all([
  client.from('lr_acrm_contactos').select('linkedin_url,estado,responsable').in('linkedin_url',capturas.map(c=>c.slice(3))),
  client.from('lr_acrm_mensajes').select('captura').eq('direccion','enviado').in('captura',capturas)
 ]);
 for(const x of [res,msg])if(x.error)throw fallo(x.error);
 const reservas=new Map((res.data||[]).map(x=>[x.linkedin_url,x]));
 const escritos=new Set((msg.data||[]).map(x=>x.captura));
 const cola=[];
 let descartados=0;
 for(const a of filas){
  const url=a.captura.slice(3);
  const reserva=reservas.get(url)||null;
  const ajeno=reserva?.responsable&&reserva.responsable!==yo;
  if(escritos.has(a.captura)||reserva?.estado==='contactado'||ajeno){descartados++;continue;}
  if(cola.length<tope)cola.push({captura:a.captura,url,nombre:a.lr_acrm_capturas?.nombre||'',accion:a.accion||'',
   venceEn:a.vence_en||'',mensaje:a.mensaje||'',estado:reserva?.estado||'',mia:true});
 }
 return Object.assign(cola,{descartados});
}

// «A este perfil le envié este mensaje», en una sola llamada: encuentra el lead por su URL, cierra
// la reserva del primer contacto si todavía estaba abierta (eso da la atribución y cierra el hito)
// y deja el texto en el hilo como mensaje enviado, que es lo que mueve el embudo y la
// contactabilidad. Si el perfil es de otra persona, no registra nada: avisa y se detiene.
async function registrarEnvioLinkedin(client,{url,mensaje}={}){
 const perfil=perfilLinkedin(url);
 if(!perfil)throw new Error('Esa no es la URL de un perfil de LinkedIn (linkedin.com/in/…). La de la conversación no sirve.');
 const texto=String(mensaje||'').trim();
 if(texto.length<2)throw new Error('Falta el texto del mensaje que se envió.');
 const captura='li:'+perfil;
 const [sesion,encontrado,reserva]=await Promise.all([
  client.auth.getUser(),
  uno(client,captura),
  client.from('lr_acrm_contactos').select('linkedin_url,responsable,estado,version,contactado_por,contactado_en').eq('linkedin_url',perfil).maybeSingle()
 ]);
 if(reserva.error)throw fallo(reserva.error);
 if(!encontrado)throw new Error('Ese perfil no está en el CRM: cárgalo con el Connections.csv antes de registrar su mensaje.');
 const yo=sesion?.data?.user?.id||'';
 const r=reserva.data;
 const lead={...encontrado,linkedin:perfil};
 let primerContacto=false;
 if(r?.estado!=='contactado'){
  if(r?.responsable&&r.responsable!==yo){
   throw new Error(r.estado==='reservado'
    ?'Otra persona tiene reservado este perfil: no se registra, para no cruzar mensajes.'
    :'Este perfil está asignado a otro compañero: que lo libere antes de escribirle.');
  }
  let version=Number(r?.version||0);
  if(r?.estado!=='reservado'){
   const reservado=await contactar(client,lead,'reservar',{version});
   version=Number(reservado?.version??version+1);
  }
  await contactar(client,lead,'confirmar',{version});
  primerContacto=true;
 }
 await registrarContacto(client,lead,texto);
 // Quién hizo el primer contacto viaja de vuelta: si fue otra persona, el seguimiento que se acaba
 // de registrar entra en una conversación que empezó alguien más y conviene decirlo en pantalla.
 return {captura,perfil,nombre:lead.nombre||'',etapaAnterior:lead.etapa||'',primerContacto,
  primeroDe:primerContacto?yo:(r?.contactado_por||''),primeroEn:primerContacto?'':(r?.contactado_en||'')};
}

// ── Prospectos de la hoja de prospección (origen «Ads Library») ────────────
// La prospección semanal vive en una hoja de Google: empresas que pautan en Perú (comprobadas en el
// Centro de Transparencia de Google y en la Biblioteca de Anuncios de Meta) y, por cada una, la
// persona responsable. Esto es la puerta de esa hoja al ACRM: se pegan las filas tal como se copian
// —con su fila de títulos— y cada una entra como lead de canal 'ads_library' en «Sin tocar».
//
// Se leen por el título de la columna y no por su posición: la hoja tiene once columnas, de las que
// solo seis dicen algo del prospecto, y el orden puede cambiar sin romper esto. Los títulos se
// comparan sin tildes ni mayúsculas y han de ser exactos: «Búsqueda LinkedIn» no es el perfil.
const PROS_CAMPOS=[
 ['empresa',['empresa','cuenta','marca']],
 ['web',['dominio clave','dominio','web','sitio']],
 ['nombre',['nombre publico','nombre','contacto','responsable','persona']],
 ['cargo',['cargo publicado','cargo','puesto']],
 ['linkedin',['url del perfil','perfil linkedin','perfil','linkedin']],
 ['rubro',['rubro','segmento','industria']],
 ['pregunta',['pregunta comercial','pregunta','consulta','nota']],
 // De dónde salió el contacto, y por dónde se le escribe. La hoja trae las dos listas en la misma
 // pestaña y lo dice por fila: «Ads Library» o «Directo» (migración 20261126120000). «Fuente del
 // cargo» no es el origen —es el enlace donde se leyó el cargo—, y por eso no está entre los alias.
 ['origen',['origen','fuente']],
 ['correo',['correo','email','e-mail','correo electronico','mail']],
 ['telefono',['telefono','celular','movil','whatsapp','numero']]
];
const sinTildes=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const TITULOS=PROS_CAMPOS.map(([campo])=>campo);

// Devuelve {campos, filas, avisos}. `campos` son los títulos reconocidos, para poder decir en
// pantalla qué se va a cargar; `filas`, un prospecto por línea.
function prospectosDeTexto(texto){
 const lineas=String(texto||'').replace(/\r/g,'').split('\n').filter(l=>l.trim()!=='');
 if(!lineas.length)return {campos:[],filas:[],avisos:[]};
 const cabecera=lineas[0].split('\t').map(sinTildes);
 const columnas=new Map();
 cabecera.forEach((titulo,i)=>{
  const campo=(PROS_CAMPOS.find(([,alias])=>alias.includes(titulo))||[])[0];
  if(!campo)return;
  const ya=[...columnas.entries()].find(([,c])=>c===campo);
  // La primera columna de cada campo manda, salvo «URL del perfil»: en la hoja va después de
  // «Perfil LinkedIn», pero el texto de aquella es «Abrir perfil» y esta trae el enlace.
  if(ya&&titulo!=='url del perfil')return;
  if(ya)columnas.delete(ya[0]);
  columnas.set(i,campo);
 });
 if(!columnas.size)return {campos:[],filas:[],
  avisos:['La primera línea tiene que ser la fila de títulos de la hoja: Empresa, Dominio clave, Nombre público, Cargo publicado, Perfil LinkedIn…']};
 const avisos=[];
 let sinPerfil=0;
 const filas=[];
 // Los títulos de las columnas que sí se leen: una línea que los repita (pasa al pegar dos trozos
 // de la hoja) no es un prospecto.
 const esTitulo=celdas=>[...columnas].every(([i,campo])=>PROS_CAMPOS.find(([c])=>c===campo)[1].includes(sinTildes(celdas[i])));
 for(const linea of lineas.slice(1)){
  const celdas=linea.split('\t');
  if(esTitulo(celdas))continue;
  const p={empresa:'',web:'',nombre:'',cargo:'',linkedin:'',rubro:'',pregunta:''};
  columnas.forEach((campo,i)=>{p[campo]=String(celdas[i]??'').trim();});
  if(!p.empresa&&!p.web&&!p.nombre){avisos.push(`Sin empresa ni dominio: «${linea.slice(0,60)}»`);continue;}
  // La hoja copia el texto del enlace («Abrir perfil»), no su URL: entonces el prospecto entra sin
  // perfil, que es lo que pasa igual con media hoja, y se avisa de cuántos.
  const perfil=perfilLinkedin(p.linkedin);
  if(p.linkedin&&!perfil)sinPerfil++;
  p.linkedin=perfil;
  p.consulta=[p.cargo,p.pregunta].filter(Boolean).join(' · ').slice(0,2000);
  filas.push(p);
 }
 if(sinPerfil)avisos.push(`${sinPerfil} ${sinPerfil===1?'fila trae':'filas traen'} el texto del enlace y no la URL del perfil: entran sin LinkedIn.`);
 return {campos:TITULOS.filter(c=>[...columnas.values()].includes(c)),filas,avisos};
}

// Buscador del formulario «Nueva cotización»: nombre, empresa, teléfono o URL de LinkedIn. Va
// contra la captura (que es la fila del lead) y no contra el embudo, así que no depende de la
// etapa. Si la base no tiene aún las columnas empresa o teléfono (42703), se busca con las que haya.
async function buscarParaCotizar(client,texto,{limite=8}={}){
 const t=String(texto||'').trim();
 if(t.length<2)return [];
 const perfil=perfilLinkedin(t);
 const digitos=t.replace(/\D/g,'');
 // Todo lo que va dentro de .or() se escapa: una coma o un paréntesis lo rompería.
 const lit=v=>String(v).replace(/[\\%_]/g,m=>'\\'+m).replace(/[,()"]/g,' ');
 const filtros=n=>{
  if(perfil)return [`clave.eq.li:${lit(perfil)}`];
  const f=[`nombre.ilike.%${lit(t)}%`];
  if(n>=1)f.push(`empresa.ilike.%${lit(t)}%`);
  if(n>=2&&digitos.length>=5)f.push(`telefono.ilike.%${digitos}%`,`clave.ilike.%${digitos}%`);
  return f;
 };
 let r;
 for(const n of [2,1,0]){
  const cols='clave,canal,nombre,capturado_en'+(n>=1?',empresa':'')+(n>=2?',telefono':'');
  r=await client.from('lr_acrm_capturas').select(cols).or(filtros(n).join(',')).order('capturado_en',{ascending:false}).limit(Math.max(1,Math.min(20,limite)));
  if(!r.error||!/42703|column/i.test(String(r.error.code||'')+' '+String(r.error.message||'')))break;
 }
 if(r.error)throw fallo(r.error);
 return (r.data||[]).map(c=>({captura:c.clave,canal:c.canal||'',nombre:c.nombre||'',empresa:c.empresa||'',telefono:c.telefono||telefonoDe(c.clave),linkedin:linkedinDe(c.clave)}));
}

// El alta de uno. La función de la base decide la clave: 'li:<perfil>' si se conoce su LinkedIn
// (así la ficha enseña el enlace y un Connections.csv posterior no lo duplica) y 'ads:<dominio>' si
// todavía no hay persona. Lo que ya existe conserva su canal y solo rellena sus huecos.
async function crearProspecto(client,p={}){
 const corto=(v,n)=>String(v??'').trim().slice(0,n);
 const r=await client.rpc('lr_acrm_prospecto',{p_datos:{
  nombre:corto(p.nombre,300),empresa:corto(p.empresa,200),web:corto(p.web,300),rubro:corto(p.rubro,120),
  consulta:corto(p.consulta??[p.cargo,p.pregunta].filter(Boolean).join(' · '),2000),
  linkedin:perfilLinkedin(p.linkedin),
  // El origen, el correo y el teléfono se mandan tal como vienen: la base los normaliza (el canal,
  // el 51 de los celulares peruanos) y descarta lo que no sirva sin tirar el contacto entero.
  origen:corto(p.origen,60),correo:corto(p.correo,200),telefono:corto(p.telefono,40)
 }});
 if(r.error&&sinFuncion(r.error))throw new Error('Añadir prospectos necesita la migración 20261119093000_acrm_ads_library.sql aplicada en Supabase');
 if(r.error)throw fallo(r.error);
 return r.data||{};
}

// La tanda: de una en una, para que una fila que la base rechace no detenga a las demás, y con
// `alAvanzar` para ir pintando el registro mientras corre.
async function importarProspectos(client,filas,{alAvanzar=null}={}){
 const hechos=[];
 for(const p of Array.isArray(filas)?filas:[]){
  let r;
  try{
   const dato=await crearProspecto(client,p);
   r={fila:p,ok:true,clave:dato.clave||'',nuevo:dato.nuevo!==false,error:''};
  }catch(e){r={fila:p,ok:false,clave:'',nuevo:false,error:String(e?.message||e)};}
  hechos.push(r);
  if(alAvanzar)alAvanzar(r,hechos.length);
 }
 return hechos;
}

// ── La hoja, sin pegar nada ────────────────────────────────────────────────
// La hoja de prospección pasó de trece filas a más de doscientas y crece cada lunes, así que pegarla
// a mano dejó de tener sentido. La base la descarga sola —pg_cron todos los días a las 12:30 de
// Lima— y compara el texto con el de la última vez: si cambió, da de alta las filas nuevas y rellena
// los huecos de las que ya estaban. Esto es lo que la pantalla usa para contarlo y para pedirlo al
// instante. El navegador nunca llama a Google: la descarga pasa en la base
// (src/modules/prospeccion/BBDD/prospeccion-hoja-sincronizar.sql).
const sinHoja=new Error('La sincronización con la hoja necesita prospeccion-hoja-sincronizar.sql aplicado en Supabase');
async function hojaEstado(client){
 const r=await client.rpc('lr_pros_hoja_estado');
 if(r.error&&sinFuncion(r.error))return null;
 if(r.error)throw fallo(r.error);
 return r.data||null;
}
// forzar: vuelve a dar de alta aunque el texto de la hoja no haya cambiado.
async function hojaSincronizar(client,{forzar=false}={}){
 const r=await client.rpc('lr_pros_hoja_sincronizar',{p_forzar:!!forzar});
 if(r.error&&sinFuncion(r.error))throw sinHoja;
 if(r.error)throw fallo(r.error);
 return r.data||{};
}

// Quién es quién en el equipo, para poder decir «lo contactó Diego» en vez de un uuid.
async function equipo(client){
 const r=await client.from('lr_pros_colaboradores').select('usuario_id,nombre').eq('activo',true);
 if(r.error)throw fallo(r.error);
 return r.data||[];
}

window.LRACRMLeads={buscarParaCotizar,pagina,resumen,conteos,uno,porWhatsapp,detalle,hilo,cambiarEtapa,guardarDatos,prospectosDeTexto,crearProspecto,importarProspectos,hojaEstado,hojaSincronizar,guardarContactadoPor,devolverSinTocar,sePuedeDevolver,registrarContacto,programar,completarAccion,reprogramar,contactar,colaLinkedin,registrarEnvioLinkedin,equipo,crearHito,editarHito,cumplirHito,CANALES_HITO,botEstado,botControl,botTablero,BOT_FASE,esLeadWhatsapp,perfilLinkedin,waDe,claveWhatsapp,chatWhatsapp,etapasPosibles,telefonoDe,linkedinDe,ETAPAS,ETAPA_TEXTO,CANALES,POR_PAGINA};
})();
