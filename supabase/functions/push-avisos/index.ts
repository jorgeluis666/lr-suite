// Los avisos push de LR Suite: lo que hace que un lead nuevo suene con la Suite cerrada.
//
// Despliegue: supabase functions deploy push-avisos
//
// Cuatro cosas, y cada una con su puerta:
//   clave   — devuelve la clave pública del sitio, y la crea la primera vez. Exige sesión de la
//             Suite, porque es el navegador de una persona el que la pide para suscribirse.
//   prueba  — manda un aviso de prueba a los navegadores de quien lo pide. Misma puerta.
//   avisar  — manda el aviso de verdad a todo el equipo. Esta la llama el webhook de WhatsApp con
//             la clave de servicio; no se abre a nadie con sesión, porque sería dejar que
//             cualquiera dispare avisos a los demás.
//   alerta  — aviso del sistema con su propio título (pago o bloqueo de la cuenta en Meta). Misma
//             puerta que avisar.
//
// Las suscripciones no se tocan desde aquí: el navegador las guarda y las borra él mismo contra la
// tabla, que tiene política para que cada quien solo alcance las suyas.
import { createClient } from "@supabase/supabase-js";
import { db, json, secreto } from "../_shared/base.ts";
import { enviarPush, generarVapid, type ParVapid, type Suscripcion } from "../_shared/webpush.ts";

const cors = () => ({
  "access-control-allow-origin": Deno.env.get("PANEL_ORIGEN") || "*",
  "access-control-allow-headers": "authorization, content-type, apikey",
  "access-control-allow-methods": "POST, OPTIONS",
});

function respuesta(data: unknown, status = 200) {
  const salida = json(data, status);
  for (const [clave, valor] of Object.entries(cors())) salida.headers.set(clave, valor);
  return salida;
}

// Igual que en agenda-panel: la autorización no se reimplementa, se le pregunta a la base. Si las
// políticas RLS dejan leer la configuración de la agenda, es alguien del equipo.
async function quien(peticion: Request): Promise<string | null> {
  const autorizacion = peticion.headers.get("authorization") ?? "";
  if (!autorizacion.toLowerCase().startsWith("bearer ")) return null;
  const cliente = createClient(secreto("SUPABASE_URL"), secreto("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: autorizacion } },
  });
  const { data: sesion } = await cliente.auth.getUser();
  const usuario = sesion?.user?.id ?? "";
  if (!usuario) return null;
  const { data, error } = await cliente
    .from("lr_suite_agenda_config")
    .select("app_id")
    .eq("app_id", "lr-suite-agenda")
    .maybeSingle();
  if (error || !data) return null;
  return usuario;
}

// Las claves del sitio. Se crean solas la primera vez que alguien enciende los avisos, y la
// privada nace y se queda dentro de Supabase: nadie la copia de ningún sitio.
async function vapid(): Promise<ParVapid> {
  const { data } = await db()
    .from("lr_suite_push_vapid")
    .select("publica, privada")
    .eq("id", "lr-suite")
    .maybeSingle();
  if (data?.publica && data?.privada) {
    return { publica: data.publica, privada: data.privada as JsonWebKey };
  }
  const par = await generarVapid();
  // ignoreDuplicates: si dos navegadores encienden los avisos a la vez, gana el primero y el
  // segundo se queda con esas claves. Dos pares distintos invalidarían las suscripciones del otro.
  const { error } = await db()
    .from("lr_suite_push_vapid")
    .upsert({ id: "lr-suite", publica: par.publica, privada: par.privada }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error(`No se pudieron guardar las claves: ${error.message}`);
  const { data: guardada } = await db()
    .from("lr_suite_push_vapid")
    .select("publica, privada")
    .eq("id", "lr-suite")
    .maybeSingle();
  return guardada?.publica
    ? { publica: guardada.publica, privada: guardada.privada as JsonWebKey }
    : par;
}

const CORREO = `mailto:${Deno.env.get("PUSH_CONTACTO") || "alertas@limaretail.com"}`;

// Reparte el aviso y limpia lo que ya no existe. Un navegador desinstalado contesta 410 para
// siempre: dejarlo en la tabla es mandarle un aviso inútil a cada lead que entre.
async function repartir(carga: Record<string, unknown>, usuario?: string) {
  const consulta = db()
    .from("lr_suite_push_suscripciones")
    .select("endpoint, p256dh, secreto_auth, usuario");
  if (usuario) consulta.eq("usuario", usuario);
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  const suscripciones = (data ?? []) as (Suscripcion & { usuario: string })[];
  if (!suscripciones.length) return { enviados: 0, caducados: 0, fallidos: 0 };

  const claves = await vapid();
  let enviados = 0, caducados = 0, fallidos = 0;
  const caducas: string[] = [];

  await Promise.all(suscripciones.map(async (suscripcion) => {
    try {
      const salida = await enviarPush(suscripcion, carga, claves, CORREO);
      if (salida.ok) {
        enviados += 1;
        await db().from("lr_suite_push_suscripciones")
          .update({ usado_at: new Date().toISOString(), fallos: 0 })
          .eq("endpoint", suscripcion.endpoint);
        return;
      }
      if (salida.caducada) {
        caducados += 1;
        caducas.push(suscripcion.endpoint);
        return;
      }
      fallidos += 1;
      console.error("push-avisos: el servidor del navegador respondió", salida.estado);
    } catch (fallo) {
      fallidos += 1;
      console.error("push-avisos: no se pudo enviar", String(fallo));
    }
  }));

  if (caducas.length) {
    await db().from("lr_suite_push_suscripciones").delete().in("endpoint", caducas);
  }
  return { enviados, caducados, fallidos };
}

Deno.serve(async (peticion) => {
  if (peticion.method === "OPTIONS") return new Response("ok", { headers: cors() });
  if (peticion.method !== "POST") return respuesta({ error: "método no permitido" }, 405);

  let cuerpo: Record<string, unknown> = {};
  try {
    cuerpo = await peticion.json();
  } catch {
    cuerpo = {};
  }
  const accion = String(cuerpo.accion || "");

  try {
    // Servidor a servidor y nada más: con la clave de servicio en la cabecera.
    if (accion === "avisar" || accion === "alerta") {
      const clave = (peticion.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
      if (!clave || clave !== secreto("SUPABASE_SERVICE_ROLE_KEY")) {
        return respuesta({ error: "sin permiso" }, 401);
      }
    }

    // Avisos del sistema (un problema de pago en Meta): llevan su propio título, no son de un lead.
    if (accion === "alerta") {
      const salida = await repartir({
        titulo: String(cuerpo.titulo || "Aviso de LR Suite").slice(0, 80),
        cuerpo: String(cuerpo.cuerpo || "").slice(0, 180),
        tag: "lr-alerta",
        url: "./",
        wa: "",
      });
      return respuesta({ ok: true, ...salida });
    }

    if (accion === "avisar") {
      const wa = String(cuerpo.wa || "");
      const nombre = String(cuerpo.nombre || "").trim() || (wa ? `+${wa}` : "Alguien");
      // Que se distinga de un mensaje más: el primero de un número es un lead que no existía.
      let primero = false;
      if (wa && cuerpo.phone_id) {
        const { data } = await db()
          .from("lr_acrm_capturas")
          .select("capturado_en, ultimo_mensaje_en")
          .eq("clave", `wa:${cuerpo.phone_id}:${wa}`)
          .maybeSingle();
        primero = Boolean(data && data.capturado_en === data.ultimo_mensaje_en);
      }
      const salida = await repartir({
        titulo: primero ? `Lead nuevo: ${nombre}` : `${nombre} escribió por WhatsApp`,
        cuerpo: String(cuerpo.texto || "").slice(0, 180) || "Mensaje nuevo en la bandeja.",
        tag: wa ? `acrm-wa-${wa}` : "lr-suite",
        url: "./",
        wa,
      });
      return respuesta({ ok: true, primero, ...salida });
    }

    const usuario = await quien(peticion);
    if (!usuario) return respuesta({ error: "sin permiso" }, 401);

    if (accion === "clave") {
      const claves = await vapid();
      return respuesta({ ok: true, clave: claves.publica });
    }

    if (accion === "prueba") {
      const salida = await repartir({
        titulo: "Aviso de prueba",
        cuerpo: "Si ves esto, los avisos de LR Suite funcionan con la Suite cerrada.",
        tag: "lr-suite-prueba",
        url: "./",
        wa: "",
      }, usuario);
      return respuesta({ ok: true, ...salida });
    }

    return respuesta({ error: "acción desconocida" }, 400);
  } catch (fallo) {
    console.error("push-avisos:", String(fallo));
    return respuesta({ error: String(fallo) }, 500);
  }
});
