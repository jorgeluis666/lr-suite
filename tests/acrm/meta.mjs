import assert from 'node:assert/strict';import {alertaDeCobro,estadosDeEntrega,fallosDeEntrega,parseEvents,validSignature} from '../../supabase/functions/acrm-meta/payload.ts';
const msg={from:'51999888777',id:'wamid.test',timestamp:'1793509200',type:'text',text:{body:'Quiero cotizar'},referral:{source_type:'ad',source_id:'ad-1'}};
const payload={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'123456789'},contacts:[{wa_id:'51999888777',profile:{name:'Prueba'}}],messages:[msg]}}]}]};
const [event]=parseEvents(payload,'123456789');assert.equal(event.anuncio_id,'ad-1');assert.equal(event.nombre,'Prueba');assert.equal(parseEvents(payload,'999').length,0);
// El referral entero viaja al RPC, que lo archiva en lr_acrm_meta_recibidos. De él se guardaba solo
// source_id, y así no había forma de auditar después por qué un lead quedó sin anuncio ni de ver qué
// más manda Meta ahí. Si alguien vuelve a quedarse solo con el id, esto se pone rojo.
msg.referral.ctwa_clid='clid-xyz';msg.referral.headline='Auditoría de cuenta';
const [conReferral]=parseEvents(payload,'123456789');
assert.deepEqual(conReferral.referral,{source_type:'ad',source_id:'ad-1',ctwa_clid:'clid-xyz',headline:'Auditoría de cuenta'},
  'el referral tiene que llegar completo, no solo el source_id');
assert.equal(conReferral.anuncio_id,'ad-1','y el anuncio_id sigue saliendo de ahí igual que antes');
delete msg.referral;const [sinReferral]=parseEvents(payload,'123456789');
assert.equal(sinReferral.anuncio_id,null);
assert.equal(sinReferral.referral,null,'quien escribe por su cuenta no trae referral: null, no un objeto vacío');
const body=JSON.stringify(payload),secret='test-only';const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(body)));const signature='sha256='+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
assert.equal(await validSignature(body,signature,secret),true);assert.equal(await validSignature(body+'x',signature,secret),false);assert.equal(await validSignature(body,null,secret),false);
// Fallos de entrega: solo código y título, sin teléfono ni id de mensaje.
const estados={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'123456789'},statuses:[
  {id:'wamid.x',recipient_id:'51999888777',status:'delivered'},
  {id:'wamid.y',recipient_id:'51999888777',status:'failed',errors:[{code:131049,title:'Message undeliverable',message:'texto largo'}]}]}}]}]};
assert.deepEqual(fallosDeEntrega(estados,'123456789'),[{codigo:131049,titulo:'Message undeliverable'}]);
assert.equal(JSON.stringify(fallosDeEntrega(estados,'123456789')).includes('51999888777'),false,'el teléfono no puede salir en lo que se anota');
assert.equal(fallosDeEntrega(estados,'999').length,0,'solo los avisos de nuestro número');
assert.equal(fallosDeEntrega({object:'otra'},'123456789').length,0);
// Entregado y leído: id y estado, nada más.
const vistos={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'123456789'},statuses:[
  {id:'wamid.a',recipient_id:'51999888777',status:'sent'},
  {id:'wamid.b',recipient_id:'51999888777',status:'delivered'},
  {id:'wamid.c',recipient_id:'51999888777',status:'read'},
  {id:'otro',recipient_id:'51999888777',status:'read'},
  {id:'wamid.d',recipient_id:'51999888777',status:'failed'}]}}]}]};
assert.deepEqual(estadosDeEntrega(vistos,'123456789'),[{id:'wamid.b',estado:'delivered'},{id:'wamid.c',estado:'read'}]);
assert.equal(JSON.stringify(estadosDeEntrega(vistos,'123456789')).includes('51999888777'),false,'el teléfono no sale');
assert.equal(estadosDeEntrega(vistos,'999').length,0);
assert.equal(estadosDeEntrega({object:'otra'},'123456789').length,0);
// Solo el pago y el bloqueo hacen sonar el aviso; un fallo de un número concreto, no.
assert.equal(alertaDeCobro([{codigo:131049,titulo:'x'}]),null);
assert.equal(alertaDeCobro([]),null);
assert.match(alertaDeCobro([{codigo:131049,titulo:'x'},{codigo:131042,titulo:'y'}]).titulo,/pago/);
assert.match(alertaDeCobro([{codigo:131031,titulo:'y'}]).titulo,/bloqueó/);
console.log('PASS Meta: signed payload, tamper rejection, destination phone scoping, named contact matching, ad attribution and organic distinction.');
