export async function validSignature(body:string,header:string|null,secret:string){
 if(!/^sha256=[a-f0-9]{64}$/.test(header||""))return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const bytes=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body)));
 const expected="sha256="+Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
 let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^header!.charCodeAt(i);
 return diff===0;
}
// Cómo se llama en el CRM lo que llegó sin texto. Antes se escribía el tipo tal cual lo manda
// Meta —«Mensaje image»—, y eso es lo que acaba leyéndose en el hilo del lead y en el aviso del
// sistema. El archivo en sí lo guarda el asistente (_shared/media.ts) y se ve en la bandeja.
const ADJUNTO:Record<string,string>={image:"Envió una imagen",sticker:"Envió un sticker",audio:"Envió una nota de voz",video:"Envió un video",document:"Envió un documento",location:"Envió su ubicación",contacts:"Envió un contacto"};

// `referral` solo viaja en el PRIMER mensaje de quien llegó haciendo clic en un anuncio de
// Click-to-WhatsApp; quien escribe al número por su cuenta no lo trae, y ahí es correcto que la
// captura se quede sin anuncio. De ese objeto se guardaba solo source_id, y eso dejaba la
// atribución sin forma de auditarse después: 4 de 12 leads con anuncio y ningún sitio donde mirar
// por qué los otros 8 no. Ahora se manda entero y `lr_acrm_meta_recibidos` lo archiva.
//
// Entero, y no el evento completo: el payload repite el nombre, el teléfono y el texto del mensaje,
// que ya están en lr_acrm_capturas y en lr_acrm_mensajes. Guardar el referral añade los datos del
// anuncio y ningún dato personal nuevo.
export function parseEvents(payload:any,phoneId:string){
 const events:Array<{id:string,phone_id:string,telefono:string,nombre:string,fecha:string,consulta:string,anuncio_id:string|null,referral:unknown|null}>=[];
 if(payload?.object!=="whatsapp_business_account")return events;
 for(const entry of payload.entry||[])for(const change of entry.changes||[]){
  const v=change.value;
  if(change.field!=="messages"||String(v?.metadata?.phone_number_id)!==phoneId)continue;
  for(const m of v.messages||[]){
   if(!/^\d{7,20}$/.test(String(m.from))||typeof m.id!=="string"||!Number.isFinite(Number(m.timestamp)))throw Error("Mensaje inválido");
   const name=(v.contacts||[]).find((c:any)=>c.wa_id===m.from)?.profile?.name||"Lead WhatsApp";
   events.push({id:m.id,phone_id:phoneId,telefono:String(m.from),nombre:String(name).slice(0,300),
    fecha:new Date(Number(m.timestamp)*1000).toISOString(),consulta:String(m.text?.body||m.button?.text||m.interactive?.button_reply?.title||m.interactive?.list_reply?.title||m.image?.caption||m.video?.caption||m.document?.caption||ADJUNTO[String(m.type)]||"Envió un archivo").slice(0,2000),
    anuncio_id:m.referral?.source_type==="ad"?String(m.referral.source_id||""):null,
    referral:m.referral&&typeof m.referral==="object"?m.referral:null});
  }
 }
 if(events.length>100)throw Error("Demasiados eventos");
 return events;
}

// Lo que Meta cuenta DESPUÉS de aceptar un envío. La API contesta 200 con un id aunque luego no
// entregue —número sin WhatsApp, límite de mensajes de marketing, usuario que bloqueó—, y ese motivo
// solo viaja aquí, en `statuses`. Se anotan solo los fallos y solo el código y el título del error:
// ni teléfono ni id de mensaje, porque lo que sale en la bitácora no debe permitir identificar a nadie.
export function fallosDeEntrega(payload:any,phoneId:string){
 const fallos:Array<{codigo:number|null,titulo:string}>=[];
 if(payload?.object!=="whatsapp_business_account")return fallos;
 for(const entry of payload.entry||[])for(const change of entry.changes||[]){
  const v=change.value;
  if(change.field!=="messages"||String(v?.metadata?.phone_number_id)!==phoneId)continue;
  for(const s of v.statuses||[]){
   if(s?.status!=="failed")continue;
   for(const e of (Array.isArray(s.errors)&&s.errors.length?s.errors:[{}])){
    fallos.push({codigo:Number.isFinite(Number(e?.code))?Number(e.code):null,
     titulo:String(e?.title||e?.message||"sin detalle").slice(0,200)});
   }
  }
 }
 return fallos.slice(0,20);
}

// De todos los fallos, los que no se arreglan solos y cortan TODOS los envíos: el pago de la cuenta
// (131042) y la cuenta bloqueada (131031). El resto son de un número concreto y quedan en la bitácora.
export function alertaDeCobro(fallos:Array<{codigo:number|null,titulo:string}>){
 if(fallos.some(f=>f.codigo===131042))return {titulo:"Meta no está entregando: problema de pago",
  cuerpo:"Los mensajes de WhatsApp no salen. Revisa el método de pago de la cuenta de WhatsApp en Meta (error 131042)."};
 if(fallos.some(f=>f.codigo===131031))return {titulo:"Meta bloqueó la cuenta de WhatsApp",
  cuerpo:"Los mensajes de WhatsApp no salen. Revisa el estado de la cuenta en Meta (error 131031)."};
 return null;
}

// Entregado y leído: solo el id del mensaje y el estado, sin teléfono. El que llama lo cruza con
// lr_acrm_tanda_destinos.wa_message_id, así que los avisos de las conversaciones normales no hacen nada.
export function estadosDeEntrega(payload:any,phoneId:string){
 const estados:Array<{id:string,estado:"delivered"|"read"}>=[];
 if(payload?.object!=="whatsapp_business_account")return estados;
 for(const entry of payload.entry||[])for(const change of entry.changes||[]){
  const v=change.value;
  if(change.field!=="messages"||String(v?.metadata?.phone_number_id)!==phoneId)continue;
  for(const s of v.statuses||[]){
   if(s?.status!=="delivered"&&s?.status!=="read")continue;
   const id=String(s.id||"");
   if(!id.startsWith("wamid.")||id.length>200)continue;
   estados.push({id,estado:s.status});
  }
 }
 return estados.slice(0,50);
}
