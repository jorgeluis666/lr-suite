// Lo que el módulo «Agenda» del index.html necesita del servidor: enviar mensajes por WhatsApp,
// tocar Google Calendar y probar los estándares sin enviar nada.
//
// Despliegue: supabase functions deploy agenda-panel
// (aquí sí se exige JWT: solo Jorge Luis y Diego, comprobado contra las políticas RLS).
import { anotar, db, json, secreto } from "../_shared/base.ts";
import { createClient } from "@supabase/supabase-js";
import {
  CLASE_TEXTO,
  comprobarNumeroEnMeta,
  crearPlantilla,
  enviarMedia,
  enviarPlantilla,
  enviarTexto,
  estadoCanal,
  plantillaRellenada,
  plantillas,
  plantillasTodas,
  subirMediaAMeta,
} from "../_shared/whatsapp.ts";
import { claseDeMime, firmarMedia, guardarMedia, MEDIA_MAX, nombreLimpio } from "../_shared/media.ts";
import {
  anotarDelEquipoEnAcrm,
  guardarMensajePropio,
  historial,
  leerConfig,
  leerConocimiento,
  leerCriterios,
  leerEstandares,
  marcarConversacion,
} from "../_shared/datos.ts";
// El panel lo usa hoy el equipo de Lima Retail, así que todo lo que lee y escribe es del cliente
// cero. El día que entre aquí el panel del cliente, esto tiene que salir de la pertenencia de su
// sesión (lr_agente_tenant_actual()) y no de una constante: es el sitio donde un filtro mal puesto
// le enseñaría a un cliente las conversaciones de otro.
import { clienteCero } from "../_shared/cliente.ts";
import { borrarEvento, crearEvento, moverEvento, ocupado, pisa } from "../_shared/google.ts";
import { responder, type Contexto } from "../_shared/asistente.ts";
import { aplicarMejora, MejoraError, proponerMejora } from "../_shared/mejora.ts";
import { hayTranscripcion, transcribir } from "../_shared/voz.ts";

import { sincronizarCalendarios } from "../_shared/agenda-calendarios.ts";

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

// La autorización no se repite aquí: se pregunta a la base. Si las políticas RLS dejan leer la
// configuración de la agenda, es uno de los dos usuarios de la Suite.
async function quien(peticion: Request): Promise<string | null> {
  const autorizacion = peticion.headers.get("authorization") ?? "";
  if (!autorizacion.toLowerCase().startsWith("bearer ")) return null;

  const cliente = createClient(secreto("SUPABASE_URL"), secreto("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: autorizacion } },
  });

  const { data: sesion } = await cliente.auth.getUser();
  const correo = sesion?.user?.email ?? "";
  if (!correo) return null;

  const { data, error } = await cliente
    .from("lr_suite_agenda_config")
    .select("app_id")
    .eq("app_id", "lr-suite-agenda")
    .maybeSingle();
  if (error || !data) return null;
  return correo;
}

// El mismo cliente de arriba, pero devuelto para poder llamar a una función SQL **como quien
// llama** y no como la service_role. Importa para el alta de un cliente: la comprobación de quién
// da de alta vive dentro de `lr_agente_alta_cliente()` y se apoya en `auth.uid()`. Si se llamara
// con la service_role, `auth.uid()` sería nulo, la guarda de la base no comprobaría nada y la
// autorización quedaría solo en esta función. Así la comprueban las dos, y la de la base es la que
// sigue en pie el día que alguien se equivoque aquí.
function comoQuienLlama(peticion: Request) {
  const autorizacion = peticion.headers.get("authorization") ?? "";
  return createClient(secreto("SUPABASE_URL"), secreto("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: autorizacion } },
  });
}

async function contexto(waId: string, nombre: string | null = null): Promise<Contexto> {
  const cliente = await clienteCero();
  const [config, estandares, conocimiento, criterios] = await Promise.all([
    leerConfig(cliente),
    leerEstandares(cliente),
    leerConocimiento(cliente),
    leerCriterios(cliente),
  ]);
  return {
    conversacion: {
      wa_id: waId,
      nombre,
      estado: "bot",
      etapa: "nuevo",
      resumen: "",
      atencion: null,
    },
    config,
    estandares,
    conocimiento,
    criterios,
    citaCreada: null,
    huecosOfrecidos: [],
  };
}

// El botón «Probar» de la vista Estándares: el asistente redacta y se valida igual que en
// producción, pero sin reservar, sin dejar solicitudes y sin escribirle a nadie.

Deno.serve(async (peticion) => {
  if (peticion.method === "OPTIONS") return new Response("ok", { headers: cors() });
  if (peticion.method !== "POST") return respuesta({ error: "método no permitido" }, 405);

  const correo = await quien(peticion);
  if (!correo) return respuesta({ error: "sin permiso" }, 401);

  let cuerpo: Record<string, any> = {};
  try {
    cuerpo = await peticion.json();
  } catch {
    return respuesta({ error: "json inválido" }, 400);
  }

  const accion = String(cuerpo.accion || "");

  try {
    // ── Mejora con IA ─────────────────────────────────────────────────────
    // Proponer no escribe nada; aplicar escribe como quien llama. Ver _shared/mejora.ts.
    if (accion === "mejora_proponer" || accion === "mejora_aplicar") {
      try {
        const cliente = await clienteCero();
        const salida = accion === "mejora_proponer"
          ? await proponerMejora(comoQuienLlama(peticion), cliente, cuerpo, correo)
          : await aplicarMejora(comoQuienLlama(peticion), cliente, cuerpo);
        if (accion === "mejora_aplicar") await anotar("info", "panel", "mejora con IA aplicada", { por: correo });
        return respuesta({ ok: true, ...salida });
      } catch (error) {
        if (error instanceof MejoraError) return respuesta({ error: error.message }, 422);
        throw error;
      }
    }

    // ── Dictar al chat de Mejora ──────────────────────────────────────────
    // Solo pasa el audio a texto: lo escrito vuelve al cuadro y nada se guarda.
    if (accion === "mejora_dictar") {
      if (!hayTranscripcion()) return respuesta({ error: "El dictado no está configurado todavía." }, 422);
      const audio = String(cuerpo.audio || "");
      const mime = String(cuerpo.mime || "");
      if (!audio || audio.length > 11_500_000 || !/^audio\/[a-z0-9.+-]+$/i.test(mime)) {
        return respuesta({ error: "Manda un audio de hasta 8 MB." }, 422);
      }
      const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
      const texto = await transcribir(bytes, mime);
      if (!texto) return respuesta({ error: "No se entendió el audio. Prueba grabarlo otra vez." }, 422);
      return respuesta({ ok: true, texto });
    }

    // ── Dar de alta a un cliente ──────────────────────────────────────────
    // El orden importa y es el motivo de que esto viva en una Edge Function y no en la pantalla:
    // primero se le pregunta a Meta si el número y el token existen y van juntos, y solo si
    // contesta que sí se escribe la fila. Al revés —guardar y ya veremos— produce un cliente cuyo
    // bot nace muerto, y eso no se descubre hasta que un consumidor escribe y nadie le contesta.
    //
    // El token llega aquí desde el navegador por HTTPS, se usa dos veces —preguntar a Meta y
    // escribirlo— y no se anota en ninguna parte. Lo que va a la bitácora es el motivo que devuelve
    // Meta, que no lo contiene.
    if (accion === "alta_cliente") {
      const campos = {
        clave: String(cuerpo.clave || "").trim(),
        nombre: String(cuerpo.nombre || "").trim(),
        phone_number_id: String(cuerpo.phone_number_id || "").trim(),
        waba_id: String(cuerpo.waba_id || "").trim(),
        numero: String(cuerpo.numero || "").trim(),
        negocio_nombre: String(cuerpo.negocio_nombre || "").trim(),
        negocio_servicios: String(cuerpo.negocio_servicios || "").trim(),
        asesor_nombre: String(cuerpo.asesor_nombre || "").trim(),
        cita_nombre: String(cuerpo.cita_nombre || "").trim(),
        admin_email: String(cuerpo.admin_email || "").trim(),
      };
      const token = String(cuerpo.token || "").trim();

      if (!campos.clave || !campos.phone_number_id || !token) {
        return respuesta({ error: "Faltan la clave del cliente, el número o el token." }, 400);
      }

      const enMeta = await comprobarNumeroEnMeta(campos.phone_number_id, token);
      if (!enMeta.ok) {
        // No se guarda nada. El motivo se devuelve para que la pantalla lo muestre tal cual: es el
        // que distingue «token vencido» de «ese token es de otro número».
        await anotar("info", "panel", "el alta no pasó la comprobación de Meta", {
          phone_number_id: campos.phone_number_id,
          motivo: enMeta.motivo,
          por: correo,
        });
        return respuesta({ error: `Meta no acepta ese número con ese token: ${enMeta.motivo}` }, 400);
      }

      // Como quien llama, no como la service_role: ver comoQuienLlama().
      const { data, error } = await comoQuienLlama(peticion).rpc("lr_agente_alta_cliente", {
        p_clave: campos.clave,
        p_nombre: campos.nombre || campos.clave,
        p_phone_number_id: campos.phone_number_id,
        p_waba_id: campos.waba_id,
        p_numero: campos.numero || enMeta.numero || "",
        p_token: token,
        p_negocio_nombre: campos.negocio_nombre,
        p_negocio_servicios: campos.negocio_servicios,
        p_asesor_nombre: campos.asesor_nombre,
        p_cita_nombre: campos.cita_nombre,
        p_admin_email: campos.admin_email,
      });
      if (error) return respuesta({ error: error.message }, 400);

      await anotar("info", "panel", "cliente dado de alta", {
        clave: campos.clave,
        phone_number_id: campos.phone_number_id,
        numero_en_meta: enMeta.numero ?? null,
        por: correo,
      });
      return respuesta({
        ok: true,
        tenant_id: data,
        numero: enMeta.numero ?? null,
        nombre_en_meta: enMeta.nombre ?? null,
      });
    }

    // Cambiar el token de un número ya dado de alta. Se comprueba contra Meta igual que en el alta:
    // escribir un token que no sirve encima de uno que sí servía deja al cliente mudo.
    if (accion === "rotar_token") {
      const phoneNumberId = String(cuerpo.phone_number_id || "").trim();
      const token = String(cuerpo.token || "").trim();
      if (!phoneNumberId || !token) return respuesta({ error: "Falta el número o el token." }, 400);

      const enMeta = await comprobarNumeroEnMeta(phoneNumberId, token);
      if (!enMeta.ok) {
        return respuesta({ error: `Meta no acepta ese número con ese token: ${enMeta.motivo}` }, 400);
      }

      const { error } = await comoQuienLlama(peticion).rpc("lr_agente_rotar_token", {
        p_phone_number_id: phoneNumberId,
        p_token: token,
      });
      if (error) return respuesta({ error: error.message }, 400);

      await anotar("info", "panel", "token cambiado", { phone_number_id: phoneNumberId, por: correo });
      return respuesta({ ok: true });
    }

    if (accion === "sincronizar_agenda") {
      const desde = cuerpo.desde == null ? null : String(cuerpo.desde);
      if (desde && !/^\d{4}-\d{2}-\d{2}$/.test(desde)) return respuesta({error:"Fecha inválida"},400);
      const client = createClient(secreto("SUPABASE_URL"),secreto("SUPABASE_ANON_KEY"),{
        global:{headers:{Authorization:peticion.headers.get("authorization")!}},auth:{persistSession:false}
      });
      const {data,error}=await client.rpc("lr_suite_agenda_resumen",{p_desde:desde,p_dias:Math.min(60,Math.max(1,Number(cuerpo.dias)||7)),p_chats:40});
      if(error) throw new Error(error.message);
      const config=await leerConfig(await clienteCero());
      return respuesta({ok:true,resumen:await sincronizarCalendarios(data,config.calendar_id)});
    }

    // ── Conocimiento: traer el texto de una página ────────────────────────
    // El navegador no puede hacerlo: su CSP solo le deja hablar con Supabase. Lo trae el
    // servidor, le quita el HTML y devuelve texto plano para que la persona lo revise antes
    // de guardarlo. No guarda nada: eso lo hace el panel si el texto convence.
    if (accion === "leer_url") {
      let url: URL;
      try {
        url = new URL(String(cuerpo.url || "").trim());
      } catch {
        return respuesta({ error: "Esa dirección no es válida." }, 400);
      }
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        return respuesta({ error: "Solo se admiten direcciones http o https." }, 400);
      }
      // Nada de direcciones internas: esto lo dispara un usuario y sale desde nuestro servidor.
      const host = url.hostname.toLowerCase();
      const privada = host === "localhost" || host.endsWith(".local") || !host.includes(".") ||
        /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === "[::1]";
      if (privada) return respuesta({ error: "Esa dirección no se puede consultar." }, 400);

      let pagina: Response;
      try {
        pagina = await fetch(url, {
          signal: AbortSignal.timeout(15000),
          redirect: "follow",
          headers: { "user-agent": "LR-Suite-Agenda/1.0", accept: "text/html,text/plain;q=0.9" },
        });
      } catch {
        return respuesta({ error: "No se pudo abrir esa dirección." }, 502);
      }
      if (!pagina.ok) return respuesta({ error: `La página respondió ${pagina.status}.` }, 502);

      const tipo = pagina.headers.get("content-type") || "";
      if (!/text\/html|text\/plain|application\/xhtml/i.test(tipo)) {
        return respuesta(
          { error: "Esa dirección no devuelve texto. Descarga el archivo y súbelo." },
          415,
        );
      }

      const crudo = (await pagina.text()).slice(0, 400_000);
      const titulo = (crudo.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || url.hostname)
        .replace(/\s+/g, " ").trim().slice(0, 120);
      // Del <body> para abajo: así se va de una vez la cabecera entera, con sus hojas de estilo.
      // Ojo con el nombre: «cuerpo» ya es el de la petición, y repetirlo aquí lo dejaba en zona
      // muerta y hacía fallar el new URL() de arriba con «dirección no válida».
      const html = crudo.replace(/^[\s\S]*?<body[^>]*>/i, "");
      const texto = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<\/(p|div|li|h[1-6]|tr|section|article)\s*>/gi, "\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        // Algunas páginas sueltan CSS fuera de <style>. Lo que tenga forma de regla —un selector
        // y sus llaves— se va: en el conocimiento del agente solo es ruido que se paga por token.
        .replace(/[^{}\n]{0,200}\{[^{}]{0,2000}\}/g, " ")
        // Las anidadas (media queries) sobreviven a la pasada de arriba: cae la línea entera.
        .split("\n")
        .filter((linea) => !/[{}]/.test(linea))
        .join("\n")
        .replace(/[ \t ]+/g, " ")
        .replace(/\n\s*\n\s*\n+/g, "\n\n")
        .trim()
        .slice(0, 20_000);

      if (!texto) return respuesta({ error: "No se encontró texto en esa página." }, 422);
      return respuesta({ ok: true, titulo, texto, url: url.href });
    }

    // ── Conversaciones ────────────────────────────────────────────────────
    if (accion === "enviar") {
      const waId = String(cuerpo.wa_id || "");
      const texto = String(cuerpo.texto || "").trim();
      if (!waId || !texto) return respuesta({ error: "faltan wa_id o texto" }, 400);

      const id = await enviarTexto(await clienteCero(), waId, texto);
      await guardarMensajePropio(await clienteCero(), waId, texto, "equipo", id, correo);
      // Y en el hilo del lead, con el nombre de quien lo escribió: si no, en el CRM parece que
      // nadie le contestó.
      await anotarDelEquipoEnAcrm(await clienteCero(), waId, texto, correo);
      await marcarConversacion(await clienteCero(), waId, { atencion: null });
      await anotar("info", "panel", "mensaje enviado a mano", { por: correo }, waId);
      return respuesta({ ok: true, wa_message_id: id });
    }

    // ── Adjuntos ──────────────────────────────────────────────────────────
    // Las URL con las que la bandeja enseña lo que hay en el bucket. Se piden al abrir la
    // conversación, todas de una vez: una llamada por imagen serían diez idas y vueltas para
    // pintar un hilo. Caducan en una hora y no se guardan en ninguna tabla.
    if (accion === "media_urls") {
      const rutas = Array.isArray(cuerpo.rutas) ? cuerpo.rutas.map((r: unknown) => String(r ?? "")) : [];
      return respuesta({ ok: true, urls: await firmarMedia(rutas) });
    }

    // Mandar un archivo desde la bandeja. Llega en base64 porque el panel habla con esta función
    // en JSON; 4 MB es el tope del bucket y también lo que aguanta este camino sin incomodidad.
    //
    // El orden importa: primero a Meta, que es lo que puede fallar y lo que el cliente recibe, y
    // solo si salió se guarda la copia y se anota en el hilo. Al revés quedaría en la bandeja un
    // mensaje que el cliente nunca vio.
    if (accion === "enviar_media") {
      const waId = String(cuerpo.wa_id || "");
      const nombre = nombreLimpio(String(cuerpo.nombre || "")) || "archivo";
      const mime = String(cuerpo.mime || "").split(";")[0].trim();
      const pie = String(cuerpo.pie || "").trim();
      if (!waId || !cuerpo.base64) return respuesta({ error: "faltan wa_id o archivo" }, 400);

      let bytes: Uint8Array;
      try {
        const crudo = atob(String(cuerpo.base64));
        bytes = new Uint8Array(crudo.length);
        for (let i = 0; i < crudo.length; i++) bytes[i] = crudo.charCodeAt(i);
      } catch {
        return respuesta({ error: "El archivo no llegó completo. Vuelve a elegirlo." }, 400);
      }
      if (!bytes.byteLength) return respuesta({ error: "El archivo está vacío." }, 400);
      if (bytes.byteLength > MEDIA_MAX) {
        return respuesta({ error: "El archivo pasa de 4 MB. Comprímelo o manda un enlace." }, 413);
      }

      const clase = claseDeMime(mime, nombre);
      const mediaId = await subirMediaAMeta(await clienteCero(), bytes, mime || "application/octet-stream", nombre);
      const id = await enviarMedia(await clienteCero(), waId, clase, mediaId, pie, nombre);

      const ruta = await guardarMedia(waId, id || crypto.randomUUID(), bytes, mime, nombre, "panel");
      const texto = pie || `(${clase})`;
      const adjunto = { clase, ruta, mime, archivo: nombre, bytes: bytes.byteLength };
      await guardarMensajePropio(await clienteCero(), waId, texto, "equipo", id, correo, adjunto);
      // En el hilo del lead del CRM va contado con palabras: ahí no se pintan adjuntos.
      await anotarDelEquipoEnAcrm(await clienteCero(), waId, pie ? `${pie} (${clase})` : `Le envió ${CLASE_TEXTO[clase]}`, correo);
      await marcarConversacion(await clienteCero(), waId, { atencion: null });
      await anotar("info", "panel", "archivo enviado a mano", { por: correo, clase }, waId);
      return respuesta({ ok: true, wa_message_id: id, clase, ruta });
    }

    // Las plantillas aprobadas de la cuenta, tal como las ve Meta hoy. No se guardan en ninguna
    // tabla nuestra: una aprobada ayer puede estar pausada por calidad esta mañana, y una copia
    // nuestra ofrecería como disponible algo que el envío rechaza.
    if (accion === "plantillas") {
      const resultado = await plantillas();
      if (!resultado.ok) return respuesta({ error: resultado.motivo || "No se pudo leer la lista" }, 502);
      return respuesta({ ok: true, plantillas: resultado.lista });
    }

    // Enviar una plantilla es lo único que WhatsApp deja hacer pasadas 24 horas desde el último
    // mensaje del cliente. Se comprueba contra la lista de Meta antes de enviar: así un nombre
    // viejo o una plantilla pausada dan un aviso claro en vez del error de Graph.
    if (accion === "enviar_plantilla") {
      const waId = String(cuerpo.wa_id || "");
      const nombre = String(cuerpo.plantilla || "").trim();
      const variables = Array.isArray(cuerpo.variables)
        ? cuerpo.variables.map((v: unknown) => String(v ?? "").trim())
        : [];
      if (!waId || !nombre) return respuesta({ error: "faltan wa_id o plantilla" }, 400);

      const catalogo = await plantillas();
      if (!catalogo.ok) return respuesta({ error: catalogo.motivo || "No se pudo leer la lista" }, 502);
      const elegida = catalogo.lista.find((p) => p.nombre === nombre);
      if (!elegida) {
        return respuesta({ error: "Esa plantilla ya no está aprobada en Meta." }, 422);
      }
      if (variables.filter(Boolean).length < elegida.variables) {
        return respuesta(
          { error: `Esa plantilla necesita ${elegida.variables} dato(s) y llegaron ${variables.filter(Boolean).length}.` },
          400,
        );
      }

      const id = await enviarPlantilla(await clienteCero(), waId, elegida.nombre, elegida.idioma, variables.slice(0, elegida.variables));
      // En el hilo se guarda el texto que recibió el cliente, no el nombre técnico: quien abra la
      // conversación mañana tiene que poder leer lo que se envió.
      const texto = plantillaRellenada(elegida, variables);
      await guardarMensajePropio(await clienteCero(), waId, texto, "equipo", id, correo);
      await anotarDelEquipoEnAcrm(await clienteCero(), waId, texto, correo);
      await marcarConversacion(await clienteCero(), waId, { atencion: null });
      await anotar("info", "panel", "plantilla enviada", { por: correo, plantilla: elegida.nombre }, waId);
      return respuesta({ ok: true, wa_message_id: id, texto });
    }

    // La lista con su estado, sin filtrar por aprobadas: para saber si una que falta está en
    // revisión o es que no existe.
    if (accion === "plantillas_todas") {
      const r = await plantillasTodas();
      if (!r.ok) return respuesta({ error: r.motivo || "No se pudo leer la lista" }, 502);
      return respuesta({ ok: true, plantillas: r.lista });
    }

    // Subir una plantilla a Meta. Es lo que faltaba para que el ciclo se cierre dentro de la
    // Suite: etiqueta nueva → mensaje → aprobación de Meta → tanda. Meta tarda de minutos a
    // horas en aprobarla, así que lo que se devuelve es el estado con el que nació, no un
    // permiso para enviar: eso lo dice la lista de aprobadas, que se consulta aparte.
    if (accion === "crear_plantilla") {
      const nombre = String(cuerpo.nombre || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,60}$/.test(nombre)) {
        return respuesta({ error: "El nombre técnico solo admite minúsculas, números y guion bajo." }, 400);
      }
      const texto = String(cuerpo.cuerpo || "").trim();
      if (texto.length < 10) return respuesta({ error: "Falta el cuerpo del mensaje." }, 400);

      const hecho = await crearPlantilla({
        nombre,
        idioma: String(cuerpo.idioma || "es"),
        categoria: String(cuerpo.categoria || "MARKETING"),
        cuerpo: texto,
        pie: String(cuerpo.pie || "").trim() || undefined,
        botones: Array.isArray(cuerpo.botones) ? cuerpo.botones.map((b: unknown) => String(b ?? "")) : [],
        ejemplo: Array.isArray(cuerpo.ejemplo) ? cuerpo.ejemplo.map((b: unknown) => String(b ?? "")) : [],
      });
      if (!hecho.ok) return respuesta({ error: hecho.motivo || "Meta la rechazó" }, 422);
      await anotar("info", "panel", "plantilla creada en Meta", { por: correo, plantilla: nombre, estado: hecho.estado });
      return respuesta({ ok: true, nombre, id: hecho.id, estado: hecho.estado });
    }

    // Una tanda del CRM: la misma plantilla a varios contactos, con la frase de cada uno. Lo que
    // decide a quién se le manda no llega en la petición —llegaría lo que el navegador quiera—,
    // sino de lr_acrm_tanda_siguiente, que solo devuelve destinos aprobados cuyo texto no cambió
    // desde que alguien los leyó y a los que ningún freno alcanza.
    //
    // Se envía de a pocos y con pausa: un número que nunca mandó plantillas y de pronto suelta
    // doscientas es la forma más rápida de que WhatsApp lo limite. La pantalla vuelve a llamar
    // mientras queden, así que una tanda larga son varias vueltas y no una función colgada.
    if (accion === "tanda_enviar") {
      const tanda = String(cuerpo.tanda || "");
      const tope = Math.min(Math.max(Number(cuerpo.tope ?? 20) || 20, 1), 40);
      if (!tanda) return respuesta({ error: "falta tanda" }, 400);

      const catalogo = await plantillas();
      if (!catalogo.ok) return respuesta({ error: catalogo.motivo || "No se pudo leer la lista" }, 502);

      let enviados = 0;
      let fallos = 0;
      let quedan = false;
      for (let i = 0; i < tope; i++) {
        const { data, error } = await db().rpc("lr_acrm_tanda_siguiente", { p_tanda: tanda });
        if (error) throw new Error(error.message);
        if (!data) break;

        const destino = String(data.destino);
        const elegida = catalogo.lista.find((p) => p.nombre === data.plantilla);
        if (!elegida) {
          // Pausada o retirada en Meta a mitad de la tanda. No tiene sentido seguir intentando
          // con las demás: fallarían todas igual.
          await db().rpc("lr_acrm_tanda_fallo", {
            p_destino: destino,
            p_motivo: `La plantilla «${data.plantilla}» ya no está aprobada en Meta.`,
          });
          fallos += 1;
          quedan = true;
          break;
        }

        const variables = [String(data.nombre || ""), String(data.frase || "")].slice(0, elegida.variables);
        if (variables.some((v) => v.trim() === "")) {
          await db().rpc("lr_acrm_tanda_fallo", {
            p_destino: destino,
            p_motivo: `La plantilla necesita ${elegida.variables} dato(s) y este contacto no los tiene.`,
          });
          fallos += 1;
          continue;
        }

        try {
          if (i > 0) await new Promise((listo) => setTimeout(listo, 1200));
          const waMessageId = await enviarPlantilla(
            await clienteCero(),
            String(data.telefono),
            elegida.nombre,
            elegida.idioma,
            variables,
          );
          const texto = plantillaRellenada(elegida, variables);
          await db().rpc("lr_acrm_tanda_enviado", {
            p_destino: destino,
            p_texto: texto,
            p_wa: waMessageId,
          });
          enviados += 1;
        } catch (e) {
          await db().rpc("lr_acrm_tanda_fallo", {
            p_destino: destino,
            p_motivo: String((e as Error)?.message || e).slice(0, 300),
          });
          fallos += 1;
        }
      }

      if (!quedan) {
        const { data } = await db().rpc("lr_acrm_tanda_siguiente", { p_tanda: tanda });
        quedan = Boolean(data);
      }
      await anotar("info", "panel", "tanda enviada", { por: correo, tanda, enviados, fallos });
      return respuesta({ ok: true, enviados, fallos, quedan });
    }

    if (accion === "tomar") {
      const waId = String(cuerpo.wa_id || "");
      const estado = cuerpo.estado === "humano" ? "humano" : "bot";
      if (!waId) return respuesta({ error: "falta wa_id" }, 400);
      await marcarConversacion(await clienteCero(), waId, { estado, ...(estado === "bot" ? { atencion: null } : {}) });
      await anotar("info", "panel", `conversación en modo ${estado}`, { por: correo }, waId);
      return respuesta({ ok: true, estado });
    }

    // La nota del equipo sobre una conversación: el asistente la lee en cada respuesta de ese chat
    // (va como «resumen» de la conversación). Sirve para decirle lo que pasó fuera de WhatsApp.
    if (accion === "nota") {
      const waId = String(cuerpo.wa_id || "");
      if (!waId) return respuesta({ error: "falta wa_id" }, 400);
      const texto = String(cuerpo.texto ?? "").trim().slice(0, 600);
      await marcarConversacion(await clienteCero(), waId, { resumen: texto });
      await anotar("info", "panel", texto ? "nota del equipo guardada" : "nota del equipo borrada", { por: correo }, waId);
      return respuesta({ ok: true, texto });
    }

    if (accion === "resolver_solicitud") {
      const id = Number(cuerpo.id ?? 0);
      if (!id) return respuesta({ error: "falta id" }, 400);
      await db()
        .from("lr_suite_agenda_solicitudes")
        .update({ estado: "resuelta", resuelta_at: new Date().toISOString(), resuelta_por: correo })
        .eq("id", id);
      return respuesta({ ok: true });
    }

    // ── Huecos (para el selector del panel) ───────────────────────────────
    if (accion === "huecos") {
      const config = await leerConfig(await clienteCero());
      const duracion = Number(cuerpo.duracion_min ?? config.duracion_default_min);
      const { data, error } = await db().rpc("lr_suite_agenda_huecos", {
        p_desde: cuerpo.desde ?? null,
        p_dias: Number(cuerpo.dias ?? 7),
        p_duracion_min: duracion,
      });
      if (error) throw new Error(error.message);

      let libres = (data ?? []) as { inicio: string; fin: string }[];
      if (config.calendar_id && libres.length) {
        const franjas = await ocupado(
          new Date(libres[0].inicio),
          new Date(libres[libres.length - 1].fin),
          config.calendar_id,
        );
        libres = libres.filter((h) => !pisa(h.inicio, h.fin, franjas));
      }
      return respuesta({ ok: true, huecos: libres, duracion_min: duracion });
    }

    // ── Citas: la base manda y Google Calendar refleja ────────────────────
    if (accion === "crear_cita") {
      const config = await leerConfig(await clienteCero());
      const duracion = Number(cuerpo.duracion_min ?? config.duracion_default_min);
      const inicio = String(cuerpo.inicio || "");
      if (!Date.parse(inicio)) return respuesta({ error: "inicio inválido" }, 400);

      const { data, error } = await db().rpc("lr_suite_agenda_reservar", {
        p_inicio: inicio,
        p_duracion_min: duracion,
        p_tipo: cuerpo.tipo || "reunion",
        p_nombre: String(cuerpo.nombre || "").trim(),
        p_marca: cuerpo.marca ?? null,
        p_wa_id: cuerpo.wa_id ?? null,
        p_telefono: cuerpo.telefono ?? cuerpo.wa_id ?? null,
        p_correo: cuerpo.correo ?? null,
        p_motivo: cuerpo.motivo ?? null,
        p_diagnostico: {...(cuerpo.diagnostico ?? {}), responsable:(cuerpo.responsable || correo) === "diegomachuca@limaretail.com" ? "Diego" : "Jorge Luis", creado_por:correo},
        p_origen: "equipo",
        // El equipo puede anotar algo fuera del horario de atención a propósito; pisar otra cita
        // confirmada sigue siendo imposible.
        p_forzar: cuerpo.forzar !== false,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) return respuesta({ ok: false, motivo: data?.motivo ?? "no_se_pudo" });

      const cita = data.cita;
      const fin = new Date(Date.parse(inicio) + duracion * 60_000).toISOString();
      let googleSync = false;
      try {
      if (config.calendar_id) {
        const evento = await crearEvento({
          calendarId: config.calendar_id,
          inicio,
          fin,
          titulo: `${cuerpo.marca ? `${cuerpo.marca} · ` : ""}${cuerpo.nombre || "Reunión"}`,
          descripcion: [
            cuerpo.motivo ? `Motivo: ${cuerpo.motivo}` : "",
            cuerpo.wa_id ? `WhatsApp: +${cuerpo.wa_id}` : "",
            `Anotada desde LR Suite por ${correo}.`,
          ].filter(Boolean).join("\n"),
          zonaHoraria: config.zona_horaria,
          correo: cuerpo.correo ?? null,
          conMeet: cuerpo.con_meet !== false,
        });
        await db()
          .from("lr_suite_agenda_citas")
          .update({ google_event_id: evento.id, meet_url: evento.meet })
          .eq("id", cita.id);
        cita.google_event_id = evento.id;
        cita.meet_url = evento.meet;
        googleSync = true;
      }
      } catch (error) {
        await anotar("error","calendar","Cita guardada; falta crear el evento de Google",{cita:cita.id,error:String(error)});
      }
      return respuesta({ ok: true, cita, google_sync:googleSync });
    }

    if (accion === "mover_cita") {
      const config = await leerConfig(await clienteCero());
      const inicio = String(cuerpo.inicio || "");
      if (!cuerpo.cita_id || !Date.parse(inicio)) {
        return respuesta({ error: "faltan cita_id o inicio" }, 400);
      }
      const { data, error } = await db().rpc("lr_suite_agenda_mover", {
        p_cita_id: cuerpo.cita_id,
        p_inicio: inicio,
        p_duracion_min: cuerpo.duracion_min ?? null,
        p_forzar: cuerpo.forzar !== false,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) return respuesta({ ok: false, motivo: data?.motivo ?? "no_se_pudo" });

      const cita = data.cita;
      if (config.calendar_id && cita.google_event_id) {
        await moverEvento(
          config.calendar_id,
          cita.google_event_id,
          cita.inicio,
          cita.fin,
          config.zona_horaria,
        );
      }
      return respuesta({ ok: true, cita });
    }

    if (accion === "cancelar_cita") {
      const config = await leerConfig(await clienteCero());
      if (!cuerpo.cita_id) return respuesta({ error: "falta cita_id" }, 400);

      const { data, error } = await db().rpc("lr_suite_agenda_cancelar", {
        p_cita_id: cuerpo.cita_id,
        p_motivo: cuerpo.motivo ?? `Cancelada desde LR Suite por ${correo}`,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) return respuesta({ ok: false, motivo: data?.motivo ?? "no_se_pudo" });

      const cita = data.cita;
      if (config.calendar_id && cita.google_event_id) {
        await borrarEvento(config.calendar_id, cita.google_event_id);
      }
      return respuesta({ ok: true, cita });
    }

    // ── Probar los estándares sin enviar nada ─────────────────────────────
    // Cómo está el número en Meta. Se pide a mano desde la ficha del agente y no se guarda:
    // es un estado que cambia del lado de Meta y una copia nuestra solo serviría para mentir.
    if (accion === "canal") {
      return respuesta({ ok: true, canal: await estadoCanal() });
    }

    if (accion === "probar") {
      const mensaje = String(cuerpo.mensaje || "").trim();
      if (!mensaje) return respuesta({ error: "falta mensaje" }, 400);

      // Con wa_id se prueba sobre la conversación real (sin escribirle); sin él, en seco.
      const waId = String(cuerpo.wa_id || "prueba");
      const ctx = { ...(await contexto(waId)), prueba: true };
      const previos = cuerpo.wa_id ? await historial(await clienteCero(), waId, 10) : [];
      // Con qué número de respuesta se prueba. Sirve para ver qué diría pasado el tope sin tener
      // que mantener una conversación de cuatro mensajes: en una conversación real se cuenta
      // sola, aquí se dice. Sobre la conversación real manda lo que haya en el hilo.
      ctx.respuestasDadas = cuerpo.wa_id
        ? previos.filter((m) => m.rol === "asistente").length
        : Math.max(0, Number(cuerpo.respuestas ?? 0));

      // Se prueba por responder(), el mismo camino que recorre un mensaje de WhatsApp de verdad.
      // Antes la prueba redactaba y filtraba por su cuenta, y por eso enseñaba otra cosa que la que
      // saldría: una transferencia no pasa por el filtro —la frase es de la agencia—, así que la
      // prueba la daba por frenada cuando en WhatsApp habría salido tal cual; y un borrador
      // corregido en el segundo intento aparecía como frenado. Lo que se devuelve ahora es el
      // mensaje que se enviaría (`texto`) junto al primer borrador, para poder comparar.
      const salida = await responder(ctx, [...previos, { rol: "cliente", texto: mensaje }]);

      return respuesta({
        ok: true,
        texto: salida.texto,
        borrador: salida.borrador,
        veredicto: salida.veredicto,
        observaciones: salida.observaciones,
        intentos: salida.intentos,
        transferido: salida.transferido,
        reservo: ctx.citaCreada,
      });
    }

    return respuesta({ error: `acción desconocida: ${accion}` }, 400);
  } catch (error) {
    await anotar("error", "panel", `acción ${accion} falló`, { error: String(error), por: correo });
    return respuesta({ error: String(error) }, 500);
  }
});
