// «Mejora con IA» del asistente de WhatsApp: lee la configuración, le pide la propuesta al modelo y
// la escribe cuando el equipo la aplica. Qué se puede cambiar y cómo se valida está en mejora-ia.mjs.
//
// Se escribe con el cliente de quien llama, no con la service_role: manda la seguridad por filas,
// igual que cuando se guarda a mano en el panel.
import Anthropic from "@anthropic-ai/sdk";
import { secreto } from "./base.ts";
import { registrarUso } from "./uso.ts";
import type { Cliente } from "./cliente.ts";
import {
  contextoActual,
  HERRAMIENTA,
  INSTRUCCIONES,
  MAX_MENSAJE,
  MAX_TURNOS,
  MOMENTOS,
  revisarCambios,
} from "./mejora-ia.mjs";

const MODELO = "claude-sonnet-5-5";
const MAX_VUELTAS = 3;

export class MejoraError extends Error {}

type Turno = { rol: "usuario" | "asistente"; texto: string };

async function leerActual(db: any, cliente: Cliente) {
  const t = cliente.tenantId;
  const [config, estandares, reglas, conocimiento, criterios] = await Promise.all([
    db.from("lr_suite_agenda_config").select("*").eq("tenant_id", t).maybeSingle(),
    db.from("lr_suite_agenda_estandares").select("*").eq("tenant_id", t).maybeSingle(),
    db.from("lr_suite_agenda_modulos_reglas").select("modulo, tipo, texto, orden").eq("tenant_id", t).order("orden"),
    db.from("lr_suite_agenda_conocimiento").select("id, tipo, titulo, contenido, activo").eq("tenant_id", t).order("tipo").order("orden"),
    db.from("lr_suite_agenda_criterio").select("id, pregunta, respuesta_pulida, criterio, activo").eq("tenant_id", t).order("orden"),
  ]);
  // Una lectura fallida no puede pasar por «no hay nada»: al aplicar se reescribiría encima.
  const mal = [config, estandares, reglas, conocimiento, criterios].find((r) => r.error);
  if (mal) throw new MejoraError(`No se pudo leer la configuración: ${mal.error.message}`);
  if (!config.data || !estandares.data) throw new MejoraError("Falta la configuración del asistente.");

  const porMomento: Record<string, { siempre: string[]; nunca: string[] }> = {};
  for (const m of Object.keys(MOMENTOS)) porMomento[m] = { siempre: [], nunca: [] };
  for (const f of reglas.data ?? []) porMomento[f.modulo]?.[f.tipo as "siempre" | "nunca"]?.push(f.texto);

  return {
    config: config.data,
    estandares: estandares.data,
    reglas: porMomento,
    conocimiento: conocimiento.data ?? [],
    criterios: criterios.data ?? [],
  };
}

const textoDelEquipo = (turnos: Turno[]) => turnos.filter((t) => t.rol === "usuario").map((t) => t.texto).join("\n");

function limpiarTurnos(entrada: unknown): Turno[] {
  if (!Array.isArray(entrada)) return [];
  return entrada
    .filter((t) => t && (t.rol === "usuario" || t.rol === "asistente") && typeof t.texto === "string" && t.texto.trim())
    .slice(-MAX_TURNOS)
    .map((t) => ({ rol: t.rol, texto: String(t.texto).slice(0, MAX_MENSAJE) }));
}

export async function proponerMejora(
  db: any,
  cliente: Cliente,
  cuerpo: Record<string, unknown>,
  correo: string,
) {
  const mensaje = String(cuerpo.mensaje ?? "").trim();
  if (!mensaje) throw new MejoraError("Escribe lo que quieres cambiar.");
  if (mensaje.length > MAX_MENSAJE) throw new MejoraError("El mensaje es muy largo. Cuéntamelo en partes.");

  const actual = await leerActual(db, cliente);
  const turnos = [...limpiarTurnos(cuerpo.turnos), { rol: "usuario" as const, texto: mensaje }];
  const mensajes: any[] = turnos.map((t) => ({ role: t.rol === "usuario" ? "user" : "assistant", content: t.texto }));
  while (mensajes.length && mensajes[0].role !== "user") mensajes.shift();

  // Lo propuesto en un turno anterior y sin aplicar: para que «cámbialo un poco» tenga a qué referirse.
  const pendiente = Array.isArray(cuerpo.pendiente) && cuerpo.pendiente.length
    ? `\n\nPROPUESTA AÚN SIN APLICAR (si la ajustan, vuelve a proponerla entera):\n${JSON.stringify(cuerpo.pendiente).slice(0, 12000)}`
    : "";
  const sistema = [
    { type: "text", text: INSTRUCCIONES, cache_control: { type: "ephemeral" } },
    { type: "text", text: contextoActual(actual) + pendiente },
  ];

  const anthropic = new Anthropic({ apiKey: secreto("ANTHROPIC_API_KEY") });
  const uso = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  let texto = "";
  let propuesta: { cambios: unknown[]; vista: unknown[] } | null = null;
  let errores: string[] = [];

  try {
    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      const r = await anthropic.messages.create({
        model: MODELO,
        max_tokens: 4000,
        system: sistema,
        messages: mensajes,
        tools: [HERRAMIENTA],
      } as any) as Anthropic.Message;
      const u = (r as any).usage ?? {};
      for (const k of Object.keys(uso) as (keyof typeof uso)[]) uso[k] += u[k] ?? 0;

      texto = r.content.filter((x): x is Anthropic.TextBlock => x.type === "text").map((x) => x.text.trim()).filter(Boolean).join("\n\n");
      const usos = r.content.filter((x): x is Anthropic.ToolUseBlock => x.type === "tool_use");
      if (r.stop_reason !== "tool_use" || !usos.length) break;

      mensajes.push({ role: "assistant", content: r.content });
      mensajes.push({
        role: "user",
        content: usos.map((llamada) => {
          const v = revisarCambios((llamada.input as any)?.cambios, actual, { textoEquipo: textoDelEquipo(turnos) });
          if (v.ok) {
            propuesta = { cambios: v.cambios!, vista: v.vista! };
            errores = [];
            return { type: "tool_result", tool_use_id: llamada.id, content: "Propuesta lista. Cuenta en pocas líneas qué cambiará." };
          }
          errores = v.errores!;
          return { type: "tool_result", tool_use_id: llamada.id, is_error: true, content: v.errores!.join(" ") };
        }),
      });
    }
  } finally {
    // Lo gastado se anota aunque una vuelta falle.
    if (uso.input_tokens || uso.output_tokens) {
      await registrarUso("whatsapp", { modelo: MODELO, usage: uso as any, usuario: correo, llamada: "mejora" });
    }
  }

  if (!texto) {
    texto = propuesta
      ? "Te dejé la propuesta abajo. Revísala y pulsa «Aplicar cambios» si está bien."
      : errores.length
      ? `No pude dejar listos los cambios: ${errores.slice(0, 3).join(" ")}`
      : "No logré entender bien. ¿Me lo cuentas de otra forma?";
  }
  return { texto, propuesta };
}

// No hay propuesta guardada: lo que llega del navegador se vuelve a validar contra lo de AHORA.
export async function aplicarMejora(db: any, cliente: Cliente, cuerpo: Record<string, unknown>) {
  const actual = await leerActual(db, cliente);
  const v = revisarCambios(cuerpo.cambios, actual, {
    textoEquipo: textoDelEquipo(limpiarTurnos(cuerpo.turnos)),
    aplicando: true,
  });
  if (!v.ok) throw new MejoraError(v.errores!.join(" "));
  const plan = v.plan!;
  const t = cliente.tenantId;
  const ahora = new Date().toISOString();
  const hechos: string[] = [];

  const exigir = (r: { data?: unknown; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message);
    if (Array.isArray(r.data) && !r.data.length) throw new Error("No tienes permiso para cambiar eso.");
  };

  try {
    for (const [campos, tabla, nombre] of [
      [plan.config, "lr_suite_agenda_config", "los ajustes"],
      [plan.estandares, "lr_suite_agenda_estandares", "las instrucciones"],
    ] as const) {
      if (!Object.keys(campos).length) continue;
      exigir(await db.from(tabla).update({ ...campos, updated_at: ahora }).eq("tenant_id", t).select("tenant_id"));
      hechos.push(nombre);
    }

    for (const [modulo, r] of Object.entries(plan.momentos) as [string, { siempre: string[]; nunca: string[] }][]) {
      const filas = (["siempre", "nunca"] as const).flatMap((tipo) =>
        r[tipo].map((texto, orden) => ({ tenant_id: t, modulo, tipo, texto, orden }))
      );
      const antes = (["siempre", "nunca"] as const).flatMap((tipo) =>
        actual.reglas[modulo][tipo].map((texto, orden) => ({ tenant_id: t, modulo, tipo, texto, orden }))
      );
      exigir(await db.from("lr_suite_agenda_modulos_reglas").delete().eq("tenant_id", t).eq("modulo", modulo));
      if (filas.length) {
        const puestas = await db.from("lr_suite_agenda_modulos_reglas").insert(filas);
        if (puestas.error) {
          // Que un fallo a medias no deje el momento sin reglas.
          if (antes.length) await db.from("lr_suite_agenda_modulos_reglas").insert(antes);
          throw new Error(puestas.error.message);
        }
      }
      hechos.push("las reglas por momento");
    }

    for (const f of plan.filas as { tabla: "conocimiento" | "criterio"; op: "insertar" | "editar"; id?: string; datos: Record<string, unknown> }[]) {
      const tabla = db.from(`lr_suite_agenda_${f.tabla}`);
      exigir(
        f.op === "insertar"
          ? await tabla.insert({ ...f.datos, tenant_id: t }).select("id")
          : await tabla.update({ ...f.datos, updated_at: ahora }).eq("tenant_id", t).eq("id", f.id).select("id"),
      );
      hechos.push(f.tabla === "conocimiento" ? "el conocimiento" : "los ejemplos");
    }
  } catch (e) {
    console.error("[mejora] aplicar", e);
    const quedo = hechos.length ? ` Alcancé a guardar: ${[...new Set(hechos)].join(", ")}.` : "";
    throw new MejoraError(`No se pudo guardar todo.${quedo} Pulsa «Aplicar cambios» otra vez para terminar.`);
  }

  return { aplicado: v.vista!.map((x: { etiqueta: string }) => x.etiqueta) };
}
