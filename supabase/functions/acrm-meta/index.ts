import {createClient} from "npm:@supabase/supabase-js@2.105.3";
import {alertaDeCobro,estadosDeEntrega,fallosDeEntrega,parseEvents,validSignature} from "./payload.ts";
const AVISO_COBRO="aviso de cobro de Meta";
// Como mucho uno cada seis horas: Meta repite el fallo en cada mensaje. Solo se anota como avisado si
// llegó a algún navegador, para que el siguiente fallo lo reintente.
async function avisarCobro(db:any,alerta:{titulo:string,cuerpo:string}){
 const desde=new Date(Date.now()-6*3600*1000).toISOString();
 const previo=await db.from("lr_suite_agenda_log").select("creado_at").eq("evento",AVISO_COBRO).gte("creado_at",desde).limit(1);
 if(previo.data?.length)return;
 const r=await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/push-avisos`,{method:"POST",
  headers:{"content-type":"application/json",authorization:`Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`},
  body:JSON.stringify({accion:"alerta",...alerta}),signal:AbortSignal.timeout(20000)});
 const salida=r.ok?await r.json():null;
 if(!salida?.enviados){console.error("acrm-meta: el aviso de cobro no llegó a nadie",r.status);return;}
 const anotado=await db.from("lr_suite_agenda_log").insert({nivel:"info",origen:"webhook",evento:AVISO_COBRO,wa_id:null,detalle:{enviados:salida.enviados}});
 if(anotado.error)console.error("acrm-meta: no se pudo anotar el aviso de cobro",anotado.error.message);
}
Deno.serve(async req=>{
 const secret=Deno.env.get("META_APP_SECRET"),verify=Deno.env.get("WHATSAPP_VERIFY_TOKEN"),phone=Deno.env.get("WHATSAPP_PHONE_ID");
 if(!secret||!verify||!phone)return new Response("Webhook sin configurar",{status:503});
 if(req.method==="GET"){
  const q=new URL(req.url).searchParams;
  return q.get("hub.mode")==="subscribe"&&q.get("hub.verify_token")===verify?new Response(q.get("hub.challenge")||""):new Response("No autorizado",{status:403});
 }
 if(req.method!=="POST")return new Response("Método no permitido",{status:405});
 if(Number(req.headers.get("content-length"))>1000000)return new Response("Payload grande",{status:413});
 const body=await req.text();
 if(body.length>1000000)return new Response("Payload grande",{status:413});
 if(!await validSignature(body,req.headers.get("x-hub-signature-256"),secret))return new Response("Firma inválida",{status:403});
 let events;
 try{events=parseEvents(JSON.parse(body),phone);}catch{return new Response("Payload inválido",{status:400});}
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 // Avisos de estado: si Meta dice que un envío no se entregó, queda en la bitácora con el motivo.
 // Nunca puede tumbar la recepción de mensajes, así que va aparte y sin esperar.
 try{
  const fallos=fallosDeEntrega(JSON.parse(body),phone);
  if(fallos.length){
   const anotado=db.from("lr_suite_agenda_log").insert(fallos.map(f=>({nivel:"error",origen:"webhook",evento:"whatsapp no entregó un mensaje",wa_id:null,detalle:f})))
    .then(r=>{if(r.error)console.error("acrm-meta: no se pudo anotar el fallo de entrega",r.error.message);});
   const runtime=(globalThis as any).EdgeRuntime;
   if(runtime?.waitUntil)runtime.waitUntil(anotado);
   // Un problema de pago para todos los envíos sin que nadie se entere: además de la bitácora, suena.
   const alerta=alertaDeCobro(fallos);
   if(alerta){
    const avisado=avisarCobro(db,alerta).catch(x=>console.error("acrm-meta: no se pudo avisar del cobro",String(x)));
    if(runtime?.waitUntil)runtime.waitUntil(avisado);
   }
  }
 }catch(e){console.error("acrm-meta: estados ilegibles",String(e));}
 // Entregado / leído del primer contacto: solo toca la fila cuyo wa_message_id coincide. Leído implica
 // entregado, y un aviso tardío nunca borra una hora ya anotada.
 try{
  const vistos=estadosDeEntrega(JSON.parse(body),phone);
  if(vistos.length){
   const ahora=new Date().toISOString();
   const anotado=Promise.all(vistos.map(async e=>{try{
    const r1=await db.from("lr_acrm_tanda_destinos").update({entregado_en:ahora}).eq("wa_message_id",e.id).is("entregado_en",null);
    if(r1.error)console.error("acrm-meta: no se pudo anotar la entrega",r1.error.message);
    if(e.estado==="read"){
     const r2=await db.from("lr_acrm_tanda_destinos").update({leido_en:ahora}).eq("wa_message_id",e.id).is("leido_en",null);
     if(r2.error)console.error("acrm-meta: no se pudo anotar la lectura",r2.error.message);
    }
   }catch(x){console.error("acrm-meta: no se pudo anotar el estado de entrega",String(x));}}));
   const runtime=(globalThis as any).EdgeRuntime;
   if(runtime?.waitUntil)runtime.waitUntil(anotado);
  }
 }catch(e){console.error("acrm-meta: estados de entrega ilegibles",String(e));}
 // Only durable ingestion before 200; no model call or outbound message on this path.
 // If persistence fails, return 503 so Meta retries; message IDs make retries idempotent.
 const results=await Promise.all(events.map(e=>db.rpc("lr_acrm_recibir_meta",{p_evento:e}).abortSignal(AbortSignal.timeout(1800))));
 if(results.some(r=>r.error))return new Response("Reintentar",{status:503});
 // El bot. Meta permite una sola URL de webhook por app: esta. Con el lead ya guardado, el mismo
 // mensaje —cuerpo y firma intactos— se reenvía al asistente de WhatsApp (función whatsapp), que
 // comprueba la firma con el mismo App Secret, responde y anota su respuesta en el ACRM. Va en
 // segundo plano: Meta recibe su 200 sin esperar al modelo. ACRM_BOT=off lo apaga.
 if(events.length&&Deno.env.get("ACRM_BOT")!=="off"){
  const relay=fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/whatsapp`,{method:"POST",
   headers:{"content-type":"application/json","x-hub-signature-256":req.headers.get("x-hub-signature-256")||"",
    authorization:`Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,"x-lr-relay":"acrm-meta"},
   body,signal:AbortSignal.timeout(120000)})
   .then(r=>{if(!r.ok)console.error("acrm-meta: el bot respondió",r.status);})
   .catch(e=>console.error("acrm-meta: no se pudo pasar el mensaje al bot",String(e)));
  const runtime=(globalThis as any).EdgeRuntime;
  if(runtime?.waitUntil)runtime.waitUntil(relay);
 }
 // El aviso al equipo. Va aparte del bot y sin depender de ACRM_BOT: si el asistente está
 // apagado, que entre un lead importa más, no menos. En segundo plano, como el relay: Meta no
 // espera a que Google entregue nada.
 if(events.length){
  const runtime=(globalThis as any).EdgeRuntime;
  const avisos=Promise.all(events.map(e=>fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/push-avisos`,{method:"POST",
   headers:{"content-type":"application/json",authorization:`Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`},
   body:JSON.stringify({accion:"avisar",wa:e.telefono,phone_id:e.phone_id,nombre:e.nombre,texto:e.consulta}),
   signal:AbortSignal.timeout(20000)})
   .then(r=>{if(!r.ok)console.error("acrm-meta: el aviso push respondió",r.status);})
   .catch(x=>console.error("acrm-meta: no se pudo avisar",String(x)))));
  if(runtime?.waitUntil)runtime.waitUntil(avisos);
 }
 return new Response("ok");
});
