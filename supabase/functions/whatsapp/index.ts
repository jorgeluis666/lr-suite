// Webhook de WhatsApp: lo que Meta llama cada vez que alguien escribe al número de la agencia.
//
// Desde que el ACRM recibe los leads de la pauta, Meta llama a acrm-meta (una sola URL por app),
// que guarda el lead y reenvía aquí el mismo mensaje con su firma. Esta función sigue aceptando
// también la llamada directa de Meta.
//
// Despliegue: supabase functions deploy whatsapp --no-verify-jwt
// (tiene que ser pública: la llama Meta, no un usuario con sesión; la autenticidad se comprueba
// con la firma del App Secret, no con JWT).
//
// ORDEN DE DESPLIEGUE, y no es un detalle: **primero la migración, después las funciones.** Desde
// el multicliente, esta función y las otras tres de la Agenda leen y escriben por `tenant_id` y
// resuelven el cliente con `lr_agente_tenant_cero()`. Si se despliegan antes de aplicar
// `20261209093000_agente_multicliente.sql`, nada de eso existe y **el bot se queda mudo para
// todos**: los mensajes se guardan sin responder y el Control de Automatización pone la pieza en
// rojo. El error de la bitácora lo dice con esas palabras, pero más vale no llegar ahí.
import { anotar, corrida, db, erroresDesde, secreto } from "../_shared/base.ts";
import {
  aBase64,
  CLASE_TEXTO,
  descargarMediaBytes,
  elModeloLoPuedeVer,
  firmaValida,
  enviarTexto,
  guardarWaba,
  mensajesEntrantes,
  wabaDeWebhook,
  type Entrante,
} from "../_shared/whatsapp.ts";
import { clienteDelMensaje, type Cliente } from "../_shared/cliente.ts";
import { guardarMedia } from "../_shared/media.ts";
import { hayTranscripcion, transcribir } from "../_shared/voz.ts";
import {
  abrirConversacion,
  type Adjunto,
  anotarEnAcrm,
  anotarRevision,
  asegurarLeadAcrm,
  leerLead,
  leerOrigenes,
  leerCitaVigente,
  guardarMensajeCliente,
  guardarMensajePropio,
  historial,
  leerConfig,
  leerConocimiento,
  leerCriterios,
  leerEstandares,
  marcarConversacion,
} from "../_shared/datos.ts";
import { hiloDelDemo, responder, type Contexto } from "../_shared/asistente.ts";
import { agenteApagado } from "../_shared/uso.ts";
import { reenviarARegion } from "../_shared/region.mjs";

// Lo que se responde a lo que no se puede leer. Dice qué llegó, para que no parezca que el
// mensaje se perdió, y qué hacer para avanzar igual.
const sinLeer = (que: string) =>
  `Recibí ${que}, pero todavía no puedo abrirlo. Si me lo cuentas en un mensaje avanzamos ahora ` +
  `mismo; si hace falta verlo, lo revisa alguien del equipo.`;

// inicio: el reloj de esta atención. Con él se miden las corridas que ve el Control de
// Automatización y se sabe qué errores de la bitácora son de este mensaje y no de otro.
// Cuánto se espera por si la persona sigue escribiendo antes de contestar.
const ESPERA_TANDA_MS = 2000;

// ¿Hay un mensaje de texto suyo posterior a este? Los adjuntos que no se leen («(audio)») no
// cuentan: esos solo contestan que no se pueden leer y dejarían el texto sin respuesta.
async function llegoOtroDespues(cliente: Cliente, waId: string, waMessageId: string): Promise<boolean> {
  const { data, error } = await db()
    .from("lr_suite_agenda_mensajes")
    .select("wa_message_id, texto")
    .eq("tenant_id", cliente.tenantId)
    .eq("wa_id", waId)
    .eq("rol", "cliente")
    .order("creado_at", { ascending: false })
    .limit(5);
  if (error) return false;
  const ultimo = (data ?? []).find((m) => !/^\((audio|video|documento|document|ubicacion|location|contacts?)\)$/i.test(m.texto));
  return Boolean(ultimo && ultimo.wa_message_id !== waMessageId);
}

async function atender(entrante: Entrante, inicio: number, cliente: Cliente) {
  const conversacion = await abrirConversacion(cliente, entrante.waId, entrante.nombre);

  // Lo que vino sin ser texto. Una imagen o un sticker los mira el modelo; lo demás —una nota de
  // voz, un video, un PDF— se reconoce, se dice qué llegó y lo ve una persona.
  //
  // Esto importa más de lo que parece: un prospecto que manda la captura de su cuenta de
  // anuncios está enseñando justo lo que hay que mirar, y hasta ahora recibía «solo puedo leer
  // mensajes de texto».
  let imagen: { base64: string; mime: string } | undefined;
  // Y además se guarda una copia en el bucket privado, sea lo que sea: así la bandeja puede
  // enseñar la foto, poner a sonar la nota de voz o dar el documento a descargar. Antes los bytes
  // de una imagen se tiraban en cuanto el modelo la había mirado, y en el hilo quedaba «(imagen)».
  let adjunto: Adjunto | undefined;
  // Una nota de voz que sí se pudo pasar a texto deja de ser «algo que no leo» y sigue el camino
  // normal, el mismo que un mensaje escrito.
  let transcrito = false;
  if (entrante.media) {
    const nombre = entrante.media.archivo || "";
    const bajada = await descargarMediaBytes(cliente, entrante.media.id);
    if (bajada) {
      const mime = bajada.mime || entrante.media.mime;
      adjunto = {
        clase: entrante.media.clase,
        ruta: await guardarMedia(entrante.waId, entrante.waMessageId, bajada.bytes, mime, nombre),
        mime,
        archivo: nombre,
        bytes: bajada.bytes.byteLength,
      };
      if (elModeloLoPuedeVer(entrante.media)) {
        imagen = { base64: aBase64(bajada.bytes), mime };
        // Lo que se guarda como texto del mensaje es el pie de foto, o una marca: el hilo se lee
        // como una conversación y el adjunto va en sus propias columnas.
        entrante.texto = entrante.media.pie ||
          (entrante.media.clase === "sticker" ? "(sticker)" : "(imagen)");
      } else if (entrante.media.clase === "audio" && hayTranscripcion()) {
        // Claude no oye, así que la nota de voz pasa antes por un transcriptor y lo que sale ocupa
        // el lugar del texto del mensaje: de ahí en adelante es una conversación normal. El audio
        // se queda igual en el hilo, con su reproductor, para que una persona pueda contrastar.
        //
        // Si no sale nada, o sale algo que no da para contestar —silencio, ruido, dos palabras—,
        // esto se queda en null y la nota de voz se deriva al equipo como siempre. Callarse es
        // mejor que contestar a lo que no se entendió.
        const dicho = await transcribir(bajada.bytes, mime, entrante.waId);
        if (dicho) {
          entrante.texto = dicho;
          transcrito = true;
        }
      }
    } else {
      // Demasiado grande o Meta no lo dio. Queda constancia de que llegó algo.
      adjunto = { clase: entrante.media.clase, ruta: null, mime: entrante.media.mime, archivo: nombre };
    }

    if (!imagen && !transcrito) {
      const que = entrante.media.archivo
        ? `${CLASE_TEXTO[entrante.media.clase]} («${entrante.media.archivo}»)`
        : CLASE_TEXTO[entrante.media.clase];
      const aviso = sinLeer(que);
      const nuevo = await guardarMensajeCliente(
        cliente,
        entrante.waId,
        entrante.media.pie || `(${entrante.media.clase})`,
        entrante.waMessageId,
        adjunto,
      );
      if (!nuevo) return;
      await corrida("asistente-webhook", "ok", inicio, { mensaje: entrante.media.clase });
      await db().from("lr_suite_agenda_solicitudes").insert({
        tenant_id: cliente.tenantId,
        wa_id: entrante.waId,
        tipo: "otro",
        detalle: `Envió ${que} y el asistente no lo lee.`,
      });
      await marcarConversacion(cliente, entrante.waId, { atencion: "solicitud" });
      const id = await enviarTexto(cliente, entrante.waId, aviso);
      await guardarMensajePropio(cliente, entrante.waId, aviso, "asistente", id);
      await anotarEnAcrm(cliente, entrante.waId, aviso, id);
      return;
    }
  }

  if (!entrante.texto) return;

  // Idempotencia: Meta reintenta el mismo webhook y no se contesta dos veces lo mismo.
  const nuevo = await guardarMensajeCliente(
    cliente,
    entrante.waId,
    entrante.texto,
    entrante.waMessageId,
    adjunto,
  );
  if (!nuevo) {
    await anotar("info", "webhook", "mensaje repetido, ignorado", {
      wa_message_id: entrante.waMessageId,
    }, entrante.waId);
    return;
  }
  await corrida("asistente-webhook", "ok", inicio, { mensaje: "texto" });

  // La gente escribe en varios mensajes seguidos y cada uno llega como un aviso aparte: se
  // contestaban por separado y salían respuestas dobles (30-12-2026). Se espera un momento y, si ya
  // escribió algo más, responde el aviso del último, que ve todos en el historial.
  //
  // Mientras tanto se asegura el lead en el CRM: así su alta no le suma tiempo a la respuesta. Se
  // hace aquí y no al final para que esté también cuando el asistente esté apagado o el número no
  // sea de la lista de prueba: el lead no depende de que le contestemos.
  const antesDeEsperar = Date.now();
  await Promise.all([
    asegurarLeadAcrm(cliente, entrante.waId, entrante.nombre, entrante.texto),
    new Promise((listo) => setTimeout(listo, ESPERA_TANDA_MS)),
  ]);
  if (await llegoOtroDespues(cliente, entrante.waId, entrante.waMessageId)) return;
  const trasEspera = Date.now();

  const [config, estandares, conocimiento, criterios, lead, origenes, cita] = await Promise.all([
    leerConfig(cliente),
    leerEstandares(cliente),
    leerConocimiento(cliente),
    leerCriterios(cliente),
    leerLead(cliente, entrante.waId),
    leerOrigenes(cliente),
    leerCitaVigente(cliente, entrante.waId),
  ]);

  // El asistente calla si lo apagaron —en la Agenda o con el interruptor de su fila en Agentes
  // IA— o si alguien tomó la conversación. Los dos interruptores valen: el de la Agenda es el de
  // este asistente, y el de Agentes IA es el mismo que apaga a cualquier otro agente.
  const apagadoEnCatalogo = await agenteApagado("whatsapp");
  if (!config.bot_activo || apagadoEnCatalogo || conversacion.estado === "humano") {
    await marcarConversacion(cliente, entrante.waId, { atencion: "solicitud" });
    await anotar("info", "webhook", "mensaje guardado sin responder", {
      motivo: conversacion.estado === "humano"
        ? "conversacion_humana"
        : apagadoEnCatalogo && config.bot_activo
          ? "apagado_en_agentes_ia"
          : "bot_apagado",
    }, entrante.waId);
    return;
  }

  // Prueba controlada. Con números en la lista, el asistente solo contesta a esos; a los demás
  // les guarda el mensaje y marca la conversación para que la vea una persona. Es el escalón que
  // faltaba entre «apagado para todos» y «abierto a todos», y el que permite probar con gente
  // avisada sin que el número quede expuesto.
  const suyo = entrante.waId.replace(/\D/g, "");
  if (config.numeros_permitidos.length && !config.numeros_permitidos.includes(suyo)) {
    await marcarConversacion(cliente, entrante.waId, { atencion: "solicitud" });
    await anotar("info", "webhook", "mensaje guardado sin responder", {
      motivo: "fuera_de_la_lista_de_prueba",
    }, entrante.waId);
    return;
  }

  const ctx: Contexto = {
    conversacion: { ...conversacion, nombre: entrante.nombre ?? conversacion.nombre },
    config,
    estandares,
    conocimiento,
    criterios,
    citaCreada: null,
    huecosOfrecidos: [],
    cita,
    // El id de este mensaje identifica el turno: una reserva propuesta aquí solo puede
    // confirmarse en otro mensaje, nunca en este.
    turno: entrante.waMessageId,
    imagen,
    lead,
    origenes,
  };

  const previos = await historial(cliente, entrante.waId, 20);
  // Cuántas veces ha contestado ya el asistente aquí. Se cuenta sobre los últimos 20 mensajes y
  // no sobre la conversación entera: con un tope de tres o cuatro, que es para lo que sirve, los
  // veinte últimos lo cubren de sobra, y en una conversación más larga la cuenta se queda corta
  // por arriba —sigue por encima del tope—, que es el lado seguro.
  ctx.respuestasDadas = previos.filter((m) => m.rol === "asistente").length;

  const { origen, plantillaEnHistorial, hilo } = hiloDelDemo(lead, origenes, previos);
  const antesDeResponder = Date.now();
  const resultado = await responder(ctx, hilo);
  const trasResponder = Date.now();

  // Sin texto es que el asistente decidió callar (ya había dicho la frase segura): no se envía nada.
  if (resultado.texto) {
    const waMessageId = await enviarTexto(cliente, entrante.waId, resultado.texto);
    await guardarMensajePropio(cliente, entrante.waId, resultado.texto, "asistente", waMessageId);
    // En el hilo del lead del ACRM, con la reunión como hito si la agendó.
    // Si lo transfirió a una persona, la tarea de responder queda abierta para el equipo.
    await anotarEnAcrm(cliente, entrante.waId, resultado.texto, waMessageId, resultado.citaCreada, resultado.transferido);
  }
  // Lo que esperó la persona, desde que entró su mensaje hasta que salió la respuesta.
  const trasEnviar = Date.now();
  const tiempos = {
    total: trasEnviar - inicio,
    recibir: antesDeEsperar - inicio,
    espera: trasEspera - antesDeEsperar,
    datos: antesDeResponder - trasEspera,
    envio: trasEnviar - trasResponder,
    ...(ctx.ms ?? {}),
  };

  await anotarRevision(
    cliente,
    entrante.waId,
    resultado.borrador,
    resultado.texto,
    resultado.veredicto,
    resultado.observaciones,
    resultado.intentos,
    config.modelo_validacion!,
  );

  await marcarConversacion(cliente, entrante.waId, {
    ...(resultado.citaCreada ? { etapa: "agendado" } : {}),
    // El semáforo solo se escribe cuando el modelo lo dijo en este turno. Si calló, la
    // conversación conserva el color que tenía: un turno de «¿me repites la dirección?» no
    // debería borrar el verde que se ganó el anterior.
    ...(ctx.semaforo ? { semaforo: ctx.semaforo, semaforo_at: new Date().toISOString() } : {}),
    // Frenado: salió la respuesta segura. Con reparos: salió el mensaje del asistente pero el
    // revisor seguía objetando. Los dos casos los mira una persona, por motivos distintos.
    ...(resultado.veredicto === "frenado" || resultado.reparos ? { atencion: "validacion" } : {}),
    ...(entrante.nombre ? { nombre: entrante.nombre } : {}),
  });

  // Qué objetó el revisor, cuando objetó algo. Sin esto en la bitácora queda que hubo corrección
  // pero no por qué, que es justo el dato con el que se afina el asistente: si siempre objeta lo
  // mismo, el arreglo está en el prompt y no en seguir corrigiendo uno a uno. Solo va cuando hay
  // algo que decir, para no engordar cada fila con una lista vacía. Se recorta porque es una
  // bitácora, no un archivo: con las tres primeras y su punta se ve el patrón.
  const observaciones = (resultado.observaciones ?? []).slice(0, 3).map((o) => o.slice(0, 200));

  await anotar("info", "webhook", "respondido", {
    ...(resultado.texto ? { ms: tiempos } : {}),
    veredicto: resultado.veredicto,
    intentos: resultado.intentos,
    // Qué origen reconoció y si el primer contacto entró al hilo: sin esto, una respuesta genérica no dice por qué.
    origen,
    plantilla_en_historial: plantillaEnHistorial,
    cita: resultado.citaCreada?.etiqueta ?? null,
    ...(observaciones.length ? { observaciones } : {}),
    // Salió con el revisor todavía objetando: la conversación ya quedó marcada para que alguien
    // la mire, y aquí queda dicho para poder contarlas.
    ...(resultado.reparos ? { reparos: true } : {}),
  }, entrante.waId);

  // Lo que el Control de Automatización verá de esta atención. El asistente y el calendario
  // anotan sus fallos en la bitácora y siguen contestando, así que se leen de ahí. Un borrador
  // frenado por el filtro no es un error: el filtro hizo su trabajo y queda en el detalle.
  const fallos = await erroresDesde(inicio, ["claude", "validacion", "calendar"]);
  const falloCalendar = fallos.find((fallo) => fallo.origen === "calendar") ?? null;
  const falloAsistente = fallos.find((fallo) => fallo.origen !== "calendar") ?? null;
  await corrida(
    "asistente-agenda",
    falloAsistente ? "error" : "ok",
    inicio,
    { veredicto: resultado.veredicto, intentos: resultado.intentos },
    falloAsistente?.evento ?? null,
  );
  if (falloCalendar || resultado.citaCreada) {
    await corrida(
      "asistente-calendar",
      falloCalendar ? "error" : "ok",
      inicio,
      { cita: resultado.citaCreada?.etiqueta ?? null },
      falloCalendar?.evento ?? null,
    );
  }

  // Limpieza de la bitácora de vez en cuando, para no necesitar otro pg_cron.
  if (Math.random() < 0.05) await db().rpc("lr_suite_agenda_log_limpiar", { p_dias: 30 });
}

async function procesar(payload: unknown) {
  // Cada aviso de Meta trae en entry[].id la cuenta de WhatsApp a la que pertenece el número. Es
  // el dato que hace falta para pedirle a Meta la lista de plantillas, y así se aprende solo, sin
  // que nadie tenga que ir a buscarlo. Solo se escribe si la columna estaba vacía.
  await guardarWaba(wabaDeWebhook(payload)).catch(() => {});

  for (const entrante of mensajesEntrantes(payload)) {
    const inicio = Date.now();

    // De quién es este mensaje. Si el número al que llegó no está dado de alta, no se atiende:
    // ver _shared/cliente.ts. Con un solo número esto resuelve siempre a Lima Retail y el
    // comportamiento es el de siempre.
    let cliente: Cliente | null = null;
    try {
      cliente = await clienteDelMensaje(entrante.phoneNumberId);
    } catch (error) {
      await anotar("error", "webhook", "no se pudo resolver de quién es el mensaje", {
        error: String(error),
        phone_number_id: entrante.phoneNumberId,
      }, entrante.waId);
    }
    if (!cliente) {
      await corrida("asistente-webhook", "error", inicio, {
        phone_number_id: entrante.phoneNumberId,
      }, "el número no está dado de alta");
      continue;
    }

    try {
      await atender(entrante, inicio, cliente);
    } catch (error) {
      await anotar("error", "webhook", "no se pudo atender el mensaje", {
        error: String(error),
      }, entrante.waId);
      // En rojo la pieza que de verdad falló, según lo que alcanzó a quedar en la bitácora.
      const fallos = await erroresDesde(inicio, ["claude", "validacion", "calendar"]);
      const pieza = fallos.some((fallo) => fallo.origen === "calendar")
        ? "asistente-calendar"
        : fallos.length
          ? "asistente-agenda"
          : "asistente-webhook";
      await corrida(pieza, "error", inicio, {}, String(error).slice(0, 300));
      // Al cliente no se le manda nada. Antes salía «Tuve un problema técnico…», que además de
      // delatar a una máquina prometía algo —que el equipo ya estaba avisado— que nadie
      // garantizaba. Lo que se hace es dejar la conversación a la vista del equipo: el mensaje
      // del cliente ya está guardado y el lead ya existe en el CRM (se hace antes de llamar al
      // modelo), y con la marca «error» el chat cae en «sin responder» de la bandeja, donde una
      // persona lo contesta como contestaría cualquier otro.
      //
      // Vale igual para un fallo cualquiera y para quedarse sin saldo en el modelo: sin tokens no
      // hay agente, pero sí hay chat.
      try {
        await marcarConversacion(cliente, entrante.waId, { atencion: "error" });
      } catch (fallo) {
        await anotar("error", "webhook", "no se pudo dejar la conversación al equipo", {
          error: String(fallo),
        }, entrante.waId);
      }
    }
  }
}

Deno.serve(async (peticion) => {
  const url = new URL(peticion.url);

  // Verificación del webhook: Meta pide el challenge una sola vez, al configurarlo.
  if (peticion.method === "GET") {
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    if (url.searchParams.get("hub.mode") === "subscribe" && token === secreto("WHATSAPP_VERIFY_TOKEN")) {
      return new Response(challenge, { status: 200 });
    }
    return new Response("no", { status: 403 });
  }

  if (peticion.method !== "POST") return new Response("método no permitido", { status: 405 });

  const cuerpo = await peticion.text();
  if (!(await firmaValida(cuerpo, peticion.headers.get("x-hub-signature-256")))) {
    await anotar("error", "webhook", "firma inválida: petición descartada", {
      origen: peticion.headers.get("x-forwarded-for") ?? "",
    });
    return new Response("firma inválida", { status: 403 });
  }

  // Con la firma ya comprobada, el trabajo se hace en la región de la base. Ver _shared/region.mjs.
  const regional = await reenviarARegion({
    cuerpo,
    firma: peticion.headers.get("x-hub-signature-256"),
    regionActual: Deno.env.get("SB_REGION"),
    regionDeseada: secreto("REGION_WEBHOOK", false),
    base: Deno.env.get("SUPABASE_URL"),
    yaReenviado: peticion.headers.has("x-lr-regional"),
  });
  if (regional) return regional;

  let payload: unknown = {};
  try {
    payload = JSON.parse(cuerpo);
  } catch {
    return new Response("json inválido", { status: 400 });
  }

  // Meta espera el 200 rápido o reintenta: la conversación sigue en segundo plano.
  const trabajo = procesar(payload);
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(trabajo);
  else await trabajo;

  return new Response("ok", { status: 200 });
});
