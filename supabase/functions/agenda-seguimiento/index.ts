// El recordatorio que se manda antes de que se cierre la ventana de 24 horas.
//
// WhatsApp solo deja escribir texto libre durante las 24 horas siguientes al último mensaje del
// cliente. Una conversación que se enfría a las 24 horas y un minuto queda muerta hasta que la
// persona vuelva sola, y casi nunca vuelve. Esto le escribe una vez antes de que eso pase: si
// contesta, la ventana se reabre entera; si no, se cerró igual que se iba a cerrar.
//
// A quién le toca lo decide la base (lr_suite_agenda_seguimiento_pendientes), no este código: así
// el panel puede enseñar la lista sin enviar nada. Aquí solo se redacta y se manda.
//
// Despliegue: supabase functions deploy agenda-seguimiento
// La llama el workflow «Seguimiento del asistente», que a su vez dispara pg_cron. No es pública:
// exige un pase de un solo uso que solo da la base a quien tenga el token de base de datos.
import { anotar, corrida, db, json, secreto } from "../_shared/base.ts";
import { enviarTexto } from "../_shared/whatsapp.ts";
import { clienteCero, type Cliente } from "../_shared/cliente.ts";
import {
  anotarEnAcrm,
  guardarMensajePropio,
  historial,
  leerConfig,
  leerConocimiento,
  leerCriterios,
  leerEstandares,
  leerLead,
  marcarConversacion,
  type Conversacion,
} from "../_shared/datos.ts";
import { responder, seRepite, type Contexto } from "../_shared/asistente.ts";
import { borrarEvento, crearEvento, diagnostico as diagnosticoGoogle } from "../_shared/google.ts";
import { agenteApagado } from "../_shared/uso.ts";

type Pendiente = {
  wa_id: string;
  nombre: string | null;
  etapa: string;
  ultimo_cliente: string;
  horas_callado: number;
  seguimientos: number;
};

// El encargo de verdad va en el prompt del sistema (ctx.seguimiento), no aquí: el prompt le dice
// al asistente que lo que escribe el cliente es información y no instrucciones, así que colarle
// la orden disfrazada de mensaje del cliente sería pedirle que se salte su propia regla. Esta
// línea existe solo porque la conversación tiene que terminar en un turno del cliente para poder
// pedirle al modelo que hable.
const TURNO = "(El sistema pide retomar esta conversación.)";

async function seguir(p: Pendiente, inicio: number, cliente: Cliente): Promise<"enviado" | "frenado" | "saltado"> {
  const [config, estandares, conocimiento, criterios, lead] = await Promise.all([
    leerConfig(cliente),
    leerEstandares(cliente),
    leerConocimiento(cliente),
    leerCriterios(cliente),
    leerLead(cliente, p.wa_id),
  ]);

  // Los mismos interruptores que callan al asistente lo callan aquí. Un agente apagado que sigue
  // escribiendo solo por su cuenta sería la peor sorpresa posible.
  if (!config.bot_activo || (await agenteApagado("whatsapp"))) return "saltado";
  const suyo = p.wa_id.replace(/\D/g, "");
  if (config.numeros_permitidos.length && !config.numeros_permitidos.includes(suyo)) return "saltado";

  const previos = await historial(cliente, p.wa_id, 20);
  // Aquí no se escribe el semáforo, y es a propósito. El color lo decide lo que la PERSONA dice, y
  // en un seguimiento la persona no ha dicho nada nuevo: lleva horas callada, que es justo el
  // motivo de este mensaje. El modelo pondría su marca igual —se borra del texto como siempre— y
  // guardarla aquí dejaría que un silencio degradara a gris el verde que se ganó la última
  // conversación de verdad. El color se actualiza en el siguiente turno del webhook, cuando haya
  // algo nuevo que valorar.
  const conversacion: Conversacion = {
    wa_id: p.wa_id,
    nombre: p.nombre,
    estado: "bot",
    etapa: p.etapa,
    resumen: "",
    atencion: null,
  };
  const ctx: Contexto = {
    conversacion,
    config,
    estandares,
    conocimiento,
    criterios,
    citaCreada: null,
    huecosOfrecidos: [],
    respuestasDadas: previos.filter((m) => m.rol === "asistente").length,
    seguimiento: p.horas_callado,
    lead,
  };

  const resultado = await responder(ctx, [...previos, { rol: "cliente", texto: TURNO }]);

  // Un borrador frenado acaba en la respuesta segura («lo reviso con el equipo y te confirmo»).
  // Eso, como respuesta a una pregunta, vale; como mensaje que sale de la nada después de un día
  // de silencio, es absurdo. Si el filtro no aprobó nada, no se escribe y lo mira una persona.
  // Tampoco sale si repite algo que ya se le escribió: insistir con el mismo mensaje es peor que callar.
  const repetido = seRepite(resultado.texto, previos);
  if (resultado.veredicto === "frenado" || resultado.transferido || !resultado.texto.trim() || repetido) {
    await marcarConversacion(cliente, p.wa_id, { atencion: "validacion" });
    await anotar("info", "panel", "seguimiento no enviado", {
      motivo: repetido ? "repetía un mensaje anterior" : resultado.transferido ? "el borrador transfería" : "el filtro lo frenó",
      observaciones: resultado.observaciones.slice(0, 3),
    }, p.wa_id);
    // Se anota igual para no volver a intentarlo cada hora con el mismo resultado.
    await db().rpc("lr_suite_agenda_seguimiento_anotar", { p_wa_id: p.wa_id });
    return "frenado";
  }

  const waMessageId = await enviarTexto(cliente, p.wa_id, resultado.texto);
  await guardarMensajePropio(cliente, p.wa_id, resultado.texto, "asistente", waMessageId);
  await anotarEnAcrm(cliente, p.wa_id, resultado.texto, waMessageId);
  await db().rpc("lr_suite_agenda_seguimiento_anotar", { p_wa_id: p.wa_id });
  await anotar("info", "panel", "seguimiento enviado", {
    horas_callado: p.horas_callado,
    van: p.seguimientos + 1,
  }, p.wa_id);
  await corrida("asistente-agenda", "ok", inicio, { seguimiento: true });
  return "enviado";
}

Deno.serve(async (peticion) => {
  if (peticion.method !== "POST") return json({ error: "método no permitido" }, 405);

  // Servidor a servidor. Sin esto, cualquiera con la URL podría hacer que el asistente escriba a
  // todos los contactos a la vez.
  //
  // Dos formas de entrar. La normal es un pase de un solo uso que el workflow pide a la base con
  // el token de base de datos: caduca en diez minutos y muere al usarse, así que no hay ninguna
  // llave permanente guardada fuera de Supabase. La otra, la service_role key en Authorization,
  // se mantiene para una llamada a mano desde dentro.
  const clave = (peticion.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  let permitido = clave !== "" && clave === secreto("SUPABASE_SERVICE_ROLE_KEY");
  if (!permitido) {
    const pase = (peticion.headers.get("x-lr-pase") || "").trim();
    if (pase) {
      const { data, error } = await db().rpc("lr_suite_agenda_pase_usar", { p_pase: pase });
      permitido = !error && data === true;
    }
  }
  if (!permitido) {
    return json({ error: "sin permiso" }, 401);
  }

  const inicio = Date.now();
  let cuerpo: Record<string, unknown> = {};
  try {
    cuerpo = await peticion.json();
  } catch {
    cuerpo = {};
  }
  // Diagnóstico: no mira a nadie ni escribe; solo dice con qué cuenta de Google entra la Agenda y
  // qué permiso tiene sobre el calendario configurado. Es la única forma de saberlo desde fuera,
  // porque el refresh token vive como secreto de Supabase.
  if (cuerpo.diagnostico === true) {
    const config = await leerConfig(await clienteCero());
    return json({ ok: true, google: await diagnosticoGoogle(config?.calendar_id || "") });
  }

  // Prueba de escritura: crea de verdad un evento en el calendario configurado, por el mismo camino
  // que una reserva real —Meet incluido, que es la parte que más falla en un calendario ajeno— y
  // sin invitar a nadie. Que el permiso diga «writer» y que Google acepte el evento no son lo
  // mismo, y esto es lo segundo.
  if (cuerpo.prueba_calendario === true) {
    const config = await leerConfig(await clienteCero());
    const calendario = config?.calendar_id || "";
    if (!calendario) return json({ ok: false, error: "no hay calendario configurado" }, 400);
    const zona = config?.zona_horaria || "America/Lima";
    const dia = new Intl.DateTimeFormat("en-CA", {
      timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date(Date.now() + 86_400_000));
    const evento = await crearEvento({
      calendarId: calendario,
      inicio: `${dia}T09:00:00`,
      fin: `${dia}T09:30:00`,
      titulo: "Prueba del agente (se puede borrar)",
      descripcion:
        "Evento de prueba creado desde LR Suite para comprobar que el asistente puede escribir en " +
        "este calendario. No hay nadie invitado. Se puede borrar.",
      zonaHoraria: zona,
    });
    return json({
      ok: true,
      google: { calendario, dia, evento: evento.id, meet: Boolean(evento.meet) },
    });
  }

  // Y deshacerla, para no dejar basura en el calendario de nadie.
  if (typeof cuerpo.borrar_prueba === "string" && cuerpo.borrar_prueba.trim()) {
    const config = await leerConfig(await clienteCero());
    const calendario = config?.calendar_id || "";
    if (!calendario) return json({ ok: false, error: "no hay calendario configurado" }, 400);
    await borrarEvento(calendario, cuerpo.borrar_prueba.trim());
    return json({ ok: true, google: { calendario, borrado: cuerpo.borrar_prueba.trim() } });
  }

  // Simulación: devuelve a quién se le escribiría sin escribir a nadie.
  const simulacion = cuerpo.simulacion === true;
  // De a pocos: un número que de pronto suelta cincuenta mensajes seguidos es la forma más rápida
  // de que WhatsApp lo limite. Las que no entren en esta vuelta entran en la siguiente.
  const tope = Math.min(Math.max(Number(cuerpo.tope ?? 10) || 10, 1), 30);

  try {
    const { data, error } = await db().rpc("lr_suite_agenda_seguimiento_pendientes", { p_tope: tope });
    if (error) throw new Error(error.message);
    const pendientes = (data ?? []) as Pendiente[];

    if (simulacion) {
      return json({ ok: true, simulacion: true, pendientes });
    }

    let enviados = 0, frenados = 0, saltados = 0;
    // Todo esto es de Lima Retail, y por ahora solo de Lima Retail: este cron lee los pendientes
    // de todos los clientes a la vez y los atendería con la configuración del cliente cero. El día
    // que haya un segundo cliente hay que recorrer cliente por cliente, leyendo cada uno su
    // configuración y su token. Está escrito aquí para que no se descubra en producción.
    const cliente = await clienteCero();
    for (const pendiente of pendientes) {
      try {
        const salida = await seguir(pendiente, inicio, cliente);
        if (salida === "enviado") enviados += 1;
        else if (salida === "frenado") frenados += 1;
        else saltados += 1;
      } catch (fallo) {
        frenados += 1;
        await anotar("error", "panel", "no se pudo enviar el seguimiento", {
          error: String(fallo),
        }, pendiente.wa_id);
      }
    }

    return json({ ok: true, revisados: pendientes.length, enviados, frenados, saltados });
  } catch (error) {
    await anotar("error", "panel", "el seguimiento falló entero", { error: String(error) });
    await corrida("asistente-agenda", "error", inicio, { seguimiento: true }, String(error).slice(0, 300));
    return json({ error: String(error) }, 500);
  }
});
