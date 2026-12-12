// El primer mensaje de WhatsApp a quien se registra en el demo de Power KPI y marcó la casilla.
//
// Quién está en la cola, y si hoy toca, lo decide la base (migración 20261212120000): el
// interruptor, la caducidad de 48 horas, el tope diario y el freno de «ya me escribió». Aquí solo
// se manda la plantilla —la aprobada por Meta, con el primer nombre como única variable— y se deja
// en el hilo del lead lo que recibió. Nada de texto escrito por un modelo: lo que sale es lo que
// alguien revisó cuando se creó la plantilla.
//
// Lo que conteste la persona lo atiende el agente de siempre, que ya entra con la ventana de 24
// horas abierta y con la ficha del lead (canal PowerKpi) delante.
//
// Despliegue: con el workflow «Desplegar funciones». La llama el workflow «Primer contacto de
// Power KPI», que dispara pg_cron. No es pública: exige un pase de un solo uso que solo da la base
// a quien tenga el token de base de datos.
import { anotar, db, json, secreto } from "../_shared/base.ts";
import { enviarPlantilla, plantillaRellenada, plantillas } from "../_shared/whatsapp.ts";
import { clienteCero } from "../_shared/cliente.ts";
import { leerConfig } from "../_shared/datos.ts";
import { agenteApagado } from "../_shared/uso.ts";

Deno.serve(async (peticion) => {
  if (peticion.method !== "POST") return json({ error: "método no permitido" }, 405);

  // Servidor a servidor, igual que agenda-seguimiento: un pase de un solo uso, o la service_role
  // key para una llamada a mano desde dentro.
  const clave = (peticion.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  let permitido = clave !== "" && clave === secreto("SUPABASE_SERVICE_ROLE_KEY");
  if (!permitido) {
    const pase = (peticion.headers.get("x-lr-pase") || "").trim();
    if (pase) {
      const { data, error } = await db().rpc("lr_suite_agenda_pase_usar", { p_pase: pase });
      permitido = !error && data === true;
    }
  }
  if (!permitido) return json({ error: "sin permiso" }, 401);

  let cuerpo: Record<string, unknown> = {};
  try {
    cuerpo = await peticion.json();
  } catch {
    cuerpo = {};
  }

  try {
    // Cifras, nunca teléfonos: el registro del workflow es público.
    const { data: estado, error: fallo } = await db().rpc("lr_acrm_primer_contacto_pendientes");
    if (fallo) throw new Error(fallo.message);
    if (cuerpo.simulacion === true) return json({ ok: true, simulacion: true, ...(estado ?? {}) });
    if (!estado?.activo) return json({ ok: true, enviados: 0, motivo: "apagado" });
    if (!estado.esperando) return json({ ok: true, enviados: 0, motivo: "nadie esperando" });

    // Los mismos interruptores que callan al agente lo callan aquí: un agente apagado que sigue
    // escribiendo solo por su cuenta sería la peor sorpresa posible.
    const cliente = await clienteCero();
    const config = await leerConfig(cliente);
    if (!config.bot_activo || (await agenteApagado("whatsapp"))) {
      return json({ ok: true, enviados: 0, motivo: "agente apagado" });
    }

    const catalogo = await plantillas();
    if (!catalogo.ok) throw new Error(catalogo.motivo || "No se pudo leer la lista de plantillas");

    // De a pocos y con pausa: un número que de pronto suelta una tanda es la forma más rápida de que
    // WhatsApp lo limite. Lo que no entre ahora entra en la vuelta siguiente.
    const tope = Math.min(Math.max(Number(cuerpo.tope ?? 8) || 8, 1), 15);
    let enviados = 0, fallos = 0;
    let motivo = "";

    for (let i = 0; i < tope; i++) {
      const { data, error } = await db().rpc("lr_acrm_primer_contacto_siguiente");
      if (error) throw new Error(error.message);
      if (!data) { motivo = "sin más por hoy"; break; }

      const destino = String(data.destino);
      const telefono = String(data.telefono);

      // Una lista de números permitidos es una prueba en curso: solo salen los de la lista. Se para
      // aquí en vez de saltar el destino, porque la base lo volvería a entregar en la misma vuelta.
      // Lo que no sale caduca solo a las 48 horas.
      if (config.numeros_permitidos.length && !config.numeros_permitidos.includes(telefono.replace(/\D/g, ""))) {
        motivo = "el siguiente no está en la lista de números permitidos";
        break;
      }

      const elegida = catalogo.lista.find((p) => p.nombre === data.plantilla);
      if (!elegida) {
        // Pausada, rechazada o sin crear: con las demás pasaría lo mismo, así que se para.
        await db().rpc("lr_acrm_tanda_fallo", {
          p_destino: destino,
          p_motivo: `La plantilla «${data.plantilla}» no está aprobada en Meta.`,
        });
        fallos += 1;
        motivo = "plantilla no aprobada";
        break;
      }

      const variables = [String(data.nombre || "")].slice(0, elegida.variables);
      if (variables.some((v) => v.trim() === "")) {
        await db().rpc("lr_acrm_tanda_fallo", {
          p_destino: destino,
          p_motivo: `La plantilla necesita ${elegida.variables} dato(s) y este contacto no los tiene.`,
        });
        fallos += 1;
        continue;
      }

      let waMessageId: string | null = null;
      try {
        if (i > 0) await new Promise((listo) => setTimeout(listo, 1500));
        waMessageId = await enviarPlantilla(cliente, telefono, elegida.nombre, elegida.idioma, variables);
      } catch (e) {
        await db().rpc("lr_acrm_tanda_fallo", {
          p_destino: destino,
          p_motivo: String((e as Error)?.message || e).slice(0, 300),
        });
        fallos += 1;
        continue;
      }

      // Ya salió. Si ahora no se pudiera anotar, el destino seguiría «aprobado» y la vuelta
      // siguiente le mandaría la plantilla otra vez: se reintenta una vez y, si tampoco, se le
      // saca de la cola con el motivo a la vista. Duplicar un mensaje a una persona es peor que
      // dejar uno sin anotar.
      const texto = plantillaRellenada(elegida, variables);
      let anotado = false;
      for (let intento = 0; intento < 2 && !anotado; intento++) {
        const r = await db().rpc("lr_acrm_primer_contacto_enviado", {
          p_destino: destino,
          p_texto: texto,
          p_wa: waMessageId,
        });
        anotado = !r.error && r.data?.ok === true;
      }
      if (!anotado) {
        await db().rpc("lr_acrm_tanda_fallo", {
          p_destino: destino,
          p_motivo: "Salió, pero no se pudo anotar en el hilo. No se reenvía.",
        });
        await anotar("error", "panel", "primer contacto enviado sin anotar", { destino }, telefono);
        fallos += 1;
        continue;
      }
      enviados += 1;
    }

    await anotar("info", "panel", "primer contacto", { enviados, fallos, motivo });
    return json({ ok: true, enviados, fallos, motivo });
  } catch (error) {
    await anotar("error", "panel", "el primer contacto falló entero", { error: String(error) });
    return json({ error: String(error) }, 500);
  }
});
