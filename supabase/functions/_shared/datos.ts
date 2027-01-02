// Lectura y escritura de lo que el asistente necesita saber y recordar.
import { anotar, db, lista } from "./base.ts";
import type { Cliente } from "./cliente.ts";

export type TipoReunion = {
  id: string;
  nombre: string;
  duracion_min: number;
  modalidad?: string;
  descripcion?: string;
  requisitos?: string[];
};

export type Config = {
  zona_horaria: string;
  horario: Record<string, [string, string][]>;
  tipos: TipoReunion[];
  duracion_default_min: number;
  granularidad_min: number;
  anticipacion_min: number;
  tope_dia: number;
  feriados: string[];
  calendar_id: string | null;
  bot_activo: boolean;
  // Con números dentro, el asistente solo contesta a esos. Vacío: contesta a todos.
  numeros_permitidos: string[];
  // Cuántas respuestas puede dar antes de dejar de informar y dedicarse a cerrar la reunión.
  // 0: sin tope, se comporta como siempre.
  tope_respuestas: number;
  // Respuesta gancho: contesta en corto, lo justo para que se vea que la agencia sabe del tema,
  // y propone la llamada. El detalle se ve en la reunión, no por WhatsApp.
  modo_gancho: boolean;
  largo_gancho: number;
  // Por qué la llamada le sirve más al cliente que seguir por chat. Sin esto, «eso lo vemos en la
  // reunión» suena a negativa: con el motivo, es una razón.
  motivo_reunion: string;
  // Quién dice ser el bot. Son las cuatro cosas que cambian de un cliente a otro, y vacías dejan
  // la frase que lleva el código, que es la de Lima Retail. Ver asistente.ts.
  negocio_nombre: string;
  negocio_servicios: string;
  asesor_nombre: string;
  cita_nombre: string;
  // El recordatorio antes de que caduque la ventana de 24 horas de WhatsApp.
  seguimiento_activo: boolean;
  seguimiento_horas: number;
  seguimiento_max: number;
  modelo_conversacion?: string;
  modelo_validacion?: string;
  // Qué módulos del prompt lleva esta cuenta. Ausente: los cuatro. Lista vacía: ninguno.
  modulos_activos?: Modulo[];
};

export type Estandares = {
  tono: string;
  idioma: string;
  largo_max: number;
  siempre: string[];
  nunca: string[];
  limites: Record<string, unknown>;
  derivar_si: string[];
  requisitos_cita: string[];
  respuesta_segura: string;
  // Lo que recibe el cliente al pasar la conversación a una persona. Vacío: la frase del código.
  mensaje_traspaso: string;
  // Cómo abre una conversación nueva y ejemplos de cómo responder. Vacíos: no van al prompt.
  saludo: string;
  ejemplos: string;
  // Las reglas «Siempre / Nunca» de cada módulo del bot. Viajan aquí porque todos los que leen los
  // estándares las necesitan y así se leen en el mismo sitio. Módulo sin reglas: lista vacía.
  modulos_reglas: ReglasModulos;
};

// Los módulos del bot de la Agenda. El orden es el de aparición en el prompt.
export const MODULOS = ["reserva", "humano", "seguimiento", "cierre"] as const;
export type Modulo = typeof MODULOS[number];
export const REGLAS_POR_MODULO = 10;

export type ReglasModulos = Record<Modulo, { siempre: string[]; nunca: string[] }>;

export function sinReglas(): ReglasModulos {
  return Object.fromEntries(MODULOS.map((m) => [m, { siempre: [], nunca: [] }])) as ReglasModulos;
}

export type Conocimiento = {
  tipo: string;
  titulo: string;
  contenido: string;
};

// Un ejemplo de la Afinación de criterio. La respuesta cruda no viaja: al prompt va la buena y la
// regla que la explica, nunca la que estuvo mal.
export type Criterio = {
  pregunta: string;
  respuesta_pulida: string;
  criterio: string;
};

// Verde: lista para cerrar. Amarillo: interesada. Gris: todavía no se sabe. Gris ES un valor y no
// un hueco, para que la bandeja no tenga que distinguirlo de «sin dato».
export type Semaforo = "verde" | "amarillo" | "gris";

export type Conversacion = {
  wa_id: string;
  nombre: string | null;
  estado: "bot" | "humano";
  etapa: string;
  resumen: string;
  atencion: string | null;
  // El semáforo de ventas. Lo pone el asistente con una marca al final de su texto, que el sistema
  // quita antes de enviar: no es algo que se pueda deducir de la etapa ni del número de mensajes.
  //
  // Opcional, y no por comodidad: abrirConversacion() hace «select("*")» y castea lo que venga, así
  // que contra una base sin la migración esto llega sin definir. Prometer aquí que siempre hay un
  // color sería mentir en el tipo, y la mentira la pagaría quien lo leyera sin comprobar.
  semaforo?: Semaforo;
  // Reserva propuesta y aún sin confirmar; vacío cuando no hay ninguna.
  reserva_pendiente?: Record<string, unknown>;
};

export type Mensaje = {
  rol: "cliente" | "asistente" | "equipo";
  texto: string;
  wa_message_id?: string | null;
};

export async function leerConfig(cliente: Cliente): Promise<Config> {
  const { data, error } = await db()
    .from("lr_suite_agenda_config")
    .select("*")
    .eq("tenant_id", cliente.tenantId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer la configuración: ${error.message}`);

  const fila = data ?? {};
  return {
    zona_horaria: fila.zona_horaria || "America/Lima",
    horario: (fila.horario ?? {}) as Config["horario"],
    tipos: Array.isArray(fila.tipos) ? (fila.tipos as TipoReunion[]) : [],
    duracion_default_min: Number(fila.duracion_default_min ?? 30),
    granularidad_min: Number(fila.granularidad_min ?? 30),
    anticipacion_min: Number(fila.anticipacion_min ?? 120),
    tope_dia: Number(fila.tope_dia ?? 4),
    feriados: lista(fila.feriados),
    calendar_id: fila.calendar_id || Deno.env.get("GOOGLE_CALENDAR_ID") || null,
    bot_activo: fila.bot_activo !== false,
    // Se normalizan a dígitos: en el panel se escriben como vengan y aquí se comparan igual que
    // los manda Meta, sin «+», espacios ni guiones.
    numeros_permitidos: lista(fila.numeros_permitidos).map((n) => n.replace(/\D/g, "")).filter(Boolean),
    tope_respuestas: Math.max(0, Number(fila.tope_respuestas ?? 0)),
    modo_gancho: fila.modo_gancho === true,
    // 320 caracteres son dos o tres frases de WhatsApp: suficiente para responder y proponer,
    // corto para que no quepa una explicación entera.
    largo_gancho: Math.max(80, Number(fila.largo_gancho ?? 320)),
    motivo_reunion: String(fila.motivo_reunion || "").trim(),
    negocio_nombre: String(fila.negocio_nombre || "").trim(),
    negocio_servicios: String(fila.negocio_servicios || "").trim(),
    asesor_nombre: String(fila.asesor_nombre || "").trim(),
    cita_nombre: String(fila.cita_nombre || "").trim(),
    seguimiento_activo: fila.seguimiento_activo === true,
    seguimiento_horas: Math.min(20, Math.max(1, Number(fila.seguimiento_horas ?? 4))),
    seguimiento_max: Math.min(5, Math.max(0, Number(fila.seguimiento_max ?? 1))),
    // El panel puede cambiar de modelo sin desplegar: Haiku para conversar, Sonnet si hace
    // falta más criterio. Si la fila no trae nada, mandan estos.
    modelo_conversacion: fila.modelo_conversacion || "claude-haiku-5-5",
    modelo_validacion: fila.modelo_validacion || "claude-haiku-5-5",
    modulos_activos: modulosActivos(fila),
  };
}

export async function leerEstandares(cliente: Cliente): Promise<Estandares> {
  const { data, error } = await db()
    .from("lr_suite_agenda_estandares")
    .select("*")
    .eq("tenant_id", cliente.tenantId)
    .maybeSingle();
  if (error) throw new Error(`No se pudieron leer los estándares: ${error.message}`);

  const fila = data ?? {};
  return {
    tono: fila.tono || "",
    idioma: fila.idioma || "es-PE",
    largo_max: Number(fila.largo_max ?? 700),
    siempre: lista(fila.siempre),
    nunca: lista(fila.nunca),
    limites: (fila.limites ?? {}) as Record<string, unknown>,
    derivar_si: lista(fila.derivar_si),
    requisitos_cita: lista(fila.requisitos_cita),
    respuesta_segura: fila.respuesta_segura || "Lo reviso con el equipo y te confirmo en un momento.",
    mensaje_traspaso: String(fila.mensaje_traspaso || "").trim(),
    saludo: String(fila.saludo || "").trim(),
    ejemplos: String(fila.ejemplos || "").trim(),
    modulos_reglas: await leerReglasModulos(cliente),
  };
}

// Las reglas por módulo de esta cuenta. Si la tabla aún no existe (la migración no se ha aplicado) o
// la lectura falla, el bot sigue con lo que tenía: sin reglas de módulo, igual que antes. Una regla
// que no se pudo leer no debe tumbar una respuesta a un cliente.
export async function leerReglasModulos(cliente: Cliente): Promise<ReglasModulos> {
  const reglas = sinReglas();
  const { data, error } = await db()
    .from("lr_suite_agenda_modulos_reglas")
    .select("modulo, tipo, texto")
    .eq("tenant_id", cliente.tenantId)
    .order("orden", { ascending: true })
    .order("creado_at", { ascending: true });
  if (error) return reglas;
  for (const fila of data ?? []) {
    const modulo = String(fila.modulo) as Modulo;
    const texto = String(fila.texto ?? "").trim();
    if (!(MODULOS as readonly string[]).includes(modulo) || !texto) continue;
    const destino = fila.tipo === "siempre" ? reglas[modulo].siempre : fila.tipo === "nunca" ? reglas[modulo].nunca : null;
    if (destino && destino.length < REGLAS_POR_MODULO) destino.push(texto);
  }
  return reglas;
}

// Qué módulos lleva esta cuenta. Sin la columna (migración sin aplicar) o con un valor roto: los
// cuatro. Una lista vacía sí se respeta: es quien apagó los cuatro.
export function modulosActivos(config: { modulos_activos?: unknown }): Modulo[] {
  const v = config.modulos_activos;
  if (!Array.isArray(v)) return [...MODULOS];
  return MODULOS.filter((m) => v.includes(m));
}

export async function leerConocimiento(cliente: Cliente): Promise<Conocimiento[]> {
  const { data, error } = await db()
    .from("lr_suite_agenda_conocimiento")
    .select("tipo, titulo, contenido")
    .eq("tenant_id", cliente.tenantId)
    .eq("activo", true)
    .order("tipo", { ascending: true })
    .order("orden", { ascending: true });
  if (error) throw new Error(`No se pudo leer el conocimiento: ${error.message}`);
  return (data ?? []) as Conocimiento[];
}

// Los ejemplos de la Afinación de criterio, en el orden en que los puso el equipo.
//
// Se topa en 12: cada ejemplo son tres párrafos dentro del prompt de cada mensaje, y una lista
// que crece sin freno encarecería todas las conversaciones por una corrección de hace meses. Si
// hay más, los primeros doce son los que el equipo dejó arriba.
export type Origen = { clave: string; nombre: string; codigo: string; instrucciones: string; activo: boolean };

// Las instrucciones por origen del contacto (Meta, Google, Power KPI web/plugin, demo). Como los
// ejemplos de criterio, no tumban la conversación: si la tabla falta o falla, el asistente usa los
// guiones de respaldo del código (Meta y demo) y atiende el resto como a cualquier contacto.
export async function leerOrigenes(cliente: Cliente): Promise<Origen[]> {
  try {
    const { data, error } = await db()
      .from("lr_suite_agenda_origenes")
      .select("clave, nombre, codigo, instrucciones, activo")
      .eq("tenant_id", cliente.tenantId)
      .order("orden", { ascending: true });
    if (error) {
      await anotar("error", "datos", "no se pudieron leer los orígenes", { error: error.message });
      return [];
    }
    return (data ?? []) as Origen[];
  } catch {
    return [];
  }
}

export async function leerCriterios(cliente: Cliente): Promise<Criterio[]> {
  const { data, error } = await db()
    .from("lr_suite_agenda_criterio")
    .select("pregunta, respuesta_pulida, criterio")
    .eq("tenant_id", cliente.tenantId)
    .eq("activo", true)
    .order("orden", { ascending: true })
    .limit(12);
  // A diferencia del conocimiento, esto no tumba la conversación: son ejemplos, no datos. Si la
  // tabla falla, el asistente contesta como antes de tenerlos.
  if (error) {
    await anotar("error", "datos", "no se pudieron leer los ejemplos de criterio", {
      error: error.message,
    });
    return [];
  }
  return (data ?? []) as Criterio[];
}

// Crea la conversación la primera vez que escribe un número.
export async function abrirConversacion(
  cliente: Cliente,
  waId: string,
  nombre: string | null,
): Promise<Conversacion> {
  const { data, error } = await db()
    .from("lr_suite_agenda_conversaciones")
    .upsert(
      {
        tenant_id: cliente.tenantId,
        wa_id: waId,
        ...(nombre ? { nombre } : {}),
        ultimo_mensaje_at: new Date().toISOString(),
      },
      // La clave es la de la tabla desde la migración del multicliente: la misma persona
      // escribiéndole a dos negocios son dos conversaciones, no una.
      { onConflict: "tenant_id,wa_id", ignoreDuplicates: false },
    )
    .select("*")
    .single();
  if (error) throw new Error(`No se pudo abrir la conversación: ${error.message}`);
  return data as Conversacion;
}

// La reunión confirmada que esta persona tiene por delante, o null. Sin esto el asistente no sabe cuál es:
// a «¿a qué hora es mi reunión?» ofrecía otros horarios (01-01-2027).
export async function leerCitaVigente(cliente: Cliente, waId: string): Promise<{ inicio: string; meet: string | null } | null> {
  try {
    const { data, error } = await db()
      .from("lr_suite_agenda_citas")
      .select("inicio, meet_url")
      .eq("tenant_id", cliente.tenantId)
      .eq("wa_id", waId)
      .eq("estado", "confirmada")
      .gte("inicio", new Date().toISOString())
      .order("inicio")
      .limit(1);
    if (error || !data?.length) return null;
    return { inicio: data[0].inicio, meet: data[0].meet_url ?? null };
  } catch {
    return null;
  }
}

// El adjunto de un mensaje, cuando no es solo texto. ruta es la del bucket privado «wa-media»;
// null significa «llegó pero no se pudo guardar», y el hilo lo dirá en vez de ofrecer un enlace
// roto. Ver _shared/media.ts.
export type Adjunto = {
  clase: string;
  ruta: string | null;
  mime?: string;
  archivo?: string;
  bytes?: number;
};

const columnasMedia = (media?: Adjunto | null) =>
  media
    ? {
      media_clase: media.clase,
      media_ruta: media.ruta,
      media_mime: media.mime || null,
      media_archivo: media.archivo || null,
      media_bytes: media.bytes ?? null,
    }
    : {};

// Idempotencia: si el wa_message_id ya estaba, Meta está reintentando el mismo webhook.
export async function guardarMensajeCliente(
  cliente: Cliente,
  waId: string,
  texto: string,
  waMessageId: string,
  media?: Adjunto | null,
): Promise<boolean> {
  const { error } = await db().from("lr_suite_agenda_mensajes").insert({
    tenant_id: cliente.tenantId,
    wa_id: waId,
    rol: "cliente",
    texto,
    wa_message_id: waMessageId,
    ...columnasMedia(media),
  });
  if (!error) return true;
  if (error.code === "23505") return false; // unique_violation: ya lo habíamos contestado
  throw new Error(`No se pudo guardar el mensaje: ${error.message}`);
}

export async function guardarMensajePropio(
  cliente: Cliente,
  waId: string,
  texto: string,
  rol: "asistente" | "equipo",
  waMessageId: string | null = null,
  enviadoPor: string | null = null,
  media?: Adjunto | null,
) {
  await db().from("lr_suite_agenda_mensajes").insert({
    tenant_id: cliente.tenantId,
    wa_id: waId,
    rol,
    texto,
    wa_message_id: waMessageId,
    enviado_por: enviadoPor,
    ...columnasMedia(media),
  });
  await db()
    .from("lr_suite_agenda_conversaciones")
    .update({ ultimo_mensaje_at: new Date().toISOString() })
    .eq("tenant_id", cliente.tenantId)
    .eq("wa_id", waId);
}

export async function historial(cliente: Cliente, waId: string, limite = 20): Promise<Mensaje[]> {
  const { data, error } = await db()
    .from("lr_suite_agenda_mensajes")
    .select("rol, texto, wa_message_id")
    .eq("tenant_id", cliente.tenantId)
    .eq("wa_id", waId)
    .order("creado_at", { ascending: false })
    .limit(limite);
  if (error) throw new Error(`No se pudo leer el historial: ${error.message}`);
  return ((data ?? []) as Mensaje[]).reverse();
}

export async function marcarConversacion(
  cliente: Cliente,
  waId: string,
  // semaforo_at no está en Conversacion porque nadie lo lee: se escribe junto al color y solo se
  // mira desde el panel, para saber si un «verde» ya está rancio.
  cambios: Partial<Pick<Conversacion, "etapa" | "resumen" | "atencion" | "estado" | "nombre" | "semaforo">>
    & { semaforo_at?: string },
) {
  await db()
    .from("lr_suite_agenda_conversaciones")
    .update(cambios)
    .eq("tenant_id", cliente.tenantId)
    .eq("wa_id", waId);
}

export async function anotarRevision(
  cliente: Cliente,
  waId: string,
  borrador: string,
  enviado: string,
  veredicto: "aprobado" | "corregido" | "frenado",
  observaciones: string[],
  intentos: number,
  modelo: string,
) {
  await db().from("lr_suite_agenda_revisiones").insert({
    tenant_id: cliente.tenantId,
    wa_id: waId,
    borrador,
    enviado,
    veredicto,
    observaciones,
    intentos,
    modelo,
  });
}

// ── El ACRM ────────────────────────────────────────────────────────────────
// La clave del lead en el ACRM es la misma que arma acrm-meta al recibirlo: wa:<número del negocio>:<cliente>.
export function claveAcrm(cliente: Cliente, waId: string): string {
  return `wa:${cliente.phoneNumberId}:${waId}`;
}

// Quien escribe por WhatsApp es un lead del CRM, venga o no de un anuncio.
//
// Antes solo entraban los de pauta, que los da de alta acrm-meta: a quien pulsaba el botón
// flotante de la web se le guardaba la conversación en la Agenda y en el CRM no aparecía. Las dos
// puertas de la landing —el demo y ese botón— tienen que acabar en el mismo sitio.
//
// Si ya existe la captura no se toca: su anuncio y su atribución se quedan como estaban. Y
// después se mira si la misma persona había dejado sus datos en el demo, para no tenerla dos
// veces. Si algo de esto falla, la conversación sigue: el CRM es registro, no atención.
export async function asegurarLeadAcrm(
  cliente: Cliente,
  waId: string,
  nombre: string | null,
  consulta: string,
): Promise<void> {
  try {
    const { error } = await db().rpc("lr_acrm_wa_captura", {
      p_clave: claveAcrm(cliente, waId),
      p_telefono: waId,
      p_nombre: nombre ?? "",
      p_consulta: consulta.slice(0, 2000),
    });
    if (error) {
      await anotar("error", "webhook", "no se pudo crear el lead en el ACRM", { error: error.message }, waId);
      return;
    }
    const { error: fallo } = await db().rpc("lr_acrm_unir_demo", { p_telefono: waId });
    if (fallo) await anotar("error", "webhook", "no se pudo unir el lead del demo", { error: fallo.message }, waId);
  } catch (error) {
    await anotar("error", "webhook", "no se pudo crear el lead en el ACRM", { error: String(error) }, waId);
  }
}

// Lo que escribe una persona del equipo desde la bandeja, en el hilo del lead.
//
// Va aparte de anotarEnAcrm porque aquella escribe sin autor y con origen «agente», que es como
// se marca lo del bot. Un mensaje de una persona tiene que llevar su nombre: de ahí salen el
// marcador del mes y las rachas del equipo.
export async function anotarDelEquipoEnAcrm(
  cliente: Cliente,
  waId: string,
  texto: string,
  correo: string,
): Promise<void> {
  try {
    const { data, error } = await db().rpc("lr_acrm_equipo_respondio", {
      p_clave: claveAcrm(cliente, waId),
      p_texto: texto,
      p_correo: correo,
    });
    if (error) {
      await anotar("error", "panel", "no se pudo anotar el mensaje del equipo en el ACRM", {
        error: error.message,
      }, waId);
    } else if (data && data.ok === false) {
      await anotar("info", "panel", "el ACRM no aceptó el mensaje del equipo", {
        motivo: data.motivo,
      }, waId);
    }
  } catch (error) {
    await anotar("error", "panel", "no se pudo anotar el mensaje del equipo en el ACRM", {
      error: String(error),
    }, waId);
  }
}

// Lo que el ACRM sabe del contacto, si es un lead. Sin la migración del ACRM o sin captura,
// null: el asistente atiende como siempre.
// Si el primer mensaje fue nuestro —la plantilla del primer contacto—, el asistente tiene que saberlo.
// Ese texto vive en el hilo del ACRM y no en el historial de la Agenda, y sin él contesta «¿en qué te
// puedo ayudar?» a quien acaba de recibir una pregunta nuestra. Se busca por el teléfono del destino y
// no por la clave de WhatsApp: el hilo suele estar en la ficha que vino del formulario web, y la
// respuesta de la persona abre otra ficha distinta (wa:…).
async function leerPrimerContacto(waId: string): Promise<string | null> {
  const tel = waId.replace(/\D/g, "");
  if (!tel) return null;
  // El número de WhatsApp es el de toda la agencia: solo cuenta lo que salió de la tanda del primer
  // contacto del demo (la de la configuración) y hace poco. A quien le escribimos por otra campaña,
  // o hace meses, se le atiende como a cualquiera.
  const config = await db().from("lr_acrm_primer_contacto_config").select("tanda").maybeSingle();
  if (config.error || !config.data?.tanda) return null;
  const desde = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
  const destino = await db().from("lr_acrm_tanda_destinos").select("captura").eq("tanda", config.data.tanda)
    .eq("telefono", tel).eq("estado", "enviado").gte("enviado_en", desde)
    .order("enviado_en", { ascending: false }).limit(1).maybeSingle();
  if (destino.error || !destino.data?.captura) return null;
  const mensaje = await db().from("lr_acrm_mensajes").select("texto").eq("captura", destino.data.captura)
    .eq("direccion", "enviado").eq("origen", "agente").order("enviado_en", { ascending: true }).limit(1).maybeSingle();
  return mensaje.error ? null : (mensaje.data?.texto ?? null);
}

export async function leerLead(
  cliente: Cliente,
  waId: string,
): Promise<{ anuncio: string | null; consulta: string; etapa: string; primerContacto?: string | null } | null> {
  try {
    const clave = claveAcrm(cliente, waId);
    const [captura, embudo] = await Promise.all([
      db().from("lr_acrm_capturas").select("anuncio_id,consulta").eq("clave", clave).maybeSingle(),
      db().from("lr_acrm_embudo").select("etapa").eq("captura", clave).maybeSingle(),
    ]);
    if (captura.error || !captura.data) return null;
    return {
      anuncio: captura.data.anuncio_id ?? null,
      consulta: captura.data.consulta ?? "",
      etapa: embudo.data?.etapa ?? "nuevo",
      primerContacto: await leerPrimerContacto(waId),
    };
  } catch {
    return null;
  }
}

// Lo que respondió el bot, en el hilo del lead del ACRM (migración 20261110090000). Si no hay
// captura o falta la migración, no pasa nada: la Agenda ya lo guardó en sus propias tablas.
export async function anotarEnAcrm(cliente: Cliente, waId: string, texto: string, waMessageId: string | null,
  reunion: { inicio: string; etiqueta: string } | null = null, transferido = false): Promise<void> {
  const { data, error } = await db().rpc("lr_acrm_bot_respondio", {
    p_clave: claveAcrm(cliente, waId),
    p_texto: texto,
    p_wa_message_id: waMessageId,
    p_reunion: reunion?.inicio ?? null,
    p_reunion_texto: reunion?.etiqueta ?? null,
    p_transferido: transferido,
  });
  if (error) await anotar("error", "webhook", "no se pudo anotar la respuesta en el ACRM", { error: error.message }, waId);
  else if (data && data.ok === false && data.motivo !== "sin_captura") {
    await anotar("error", "webhook", "el ACRM no aceptó la respuesta", { motivo: data.motivo }, waId);
  }
}
