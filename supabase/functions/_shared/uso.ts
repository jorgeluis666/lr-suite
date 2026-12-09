// Lo que cuesta cada llamada al modelo, anotado en el momento de hacerla.
//
// Las funciones que hablan con Anthropic pasan por aquí después de recibir la respuesta. Una fila
// por llamada en lr_suite_agente_uso, y de ahí sale el módulo «Agentes IA» de la Suite.
// (acrm-priorizar es la excepción: tiene su propio deno.json sin mapa de importaciones, así que no
// puede importar este archivo y escribe su fila a mano con la misma tabla de precios.)
//
// Por qué el costo se calcula aquí y no al leer el tablero: los precios cambian. Si se calculara al
// mirar, el gasto de marzo se recalcularía con los precios de agosto y las cifras de un mes cerrado
// cambiarían solas. Aquí queda congelado.
//
// Como la bitácora: si esto falla, la conversación sigue. Un agente que deja de contestar porque no
// pudo anotar su costo es peor que un registro con un agujero.
import { db } from "./base.ts";
// La tabla de precios vive en precios.ts, sin importaciones de nadie, para que también la pueda
// usar acrm-priorizar, que no puede importar este archivo.
import { costoDe, entero, type Usage } from "./precios.ts";

export { costoDe };

// El interruptor de la fila del agente, en el módulo Agentes IA.
//
// Hasta ahora «activo» era una marca del catálogo que solo el supervisor de Clientes miraba: se
// podía apagar un agente y seguía corriendo igual. Un interruptor que no apaga nada es peor que
// no tenerlo, así que todas las funciones que llaman al modelo preguntan esto antes de empezar.
//
// Dos decisiones a propósito: un agente que no está en el catálogo NO se bloquea —si no, una
// ficha borrada por error dejaría mudo a algo que funciona—, y si la consulta falla tampoco
// —antes dejarlo contestar que tumbarlo por un problema de la base—.
export async function agenteApagado(agente: Agente): Promise<boolean> {
  try {
    const { data, error } = await db()
      .from("lr_suite_agente")
      .select("activo")
      .eq("clave", agente)
      .maybeSingle();
    if (error || !data) return false;
    return data.activo === false;
  } catch {
    return false;
  }
}

// Los siete sitios desde los que la Suite llama al modelo. «whatsapp» es el asistente comercial;
// «ficha», «priorizar» y «reglas» no conversan con nadie, se disparan solos, y por eso mismo
// conviene verlos en el tablero. La lista es la misma que el catálogo de public.lr_suite_agente.
export type Agente =
  | "pendientes"
  | "gasto"
  | "prospeccion"
  | "whatsapp"
  // Pasar las notas de voz a texto. Es el único que no habla con Anthropic: llama a Gemini, cuya
  // tarifa está también en la tabla de precios desde el 9/12/2026. Hasta entonces anotaba un costo
  // de cero a propósito, para no inventar uno con el precio de Claude.
  | "voz"
  // El demo público de la landing de agentes: el único que atiende a desconocidos.
  | "demo"
  | "ficha"
  | "reglas"
  | "priorizar"
  | "supervisor";
// The supervisor shares this receipt; no second token/cost ledger.

export async function registrarUso(
  agente: Agente,
  datos: {
    modelo: string;
    usage: Usage | null | undefined;
    usuario?: string | null;
    esfuerzo?: string | null;
    // «chat» para la conversación normal. El asistente de WhatsApp usa además «revision» para el
    // segundo pase, el que comprueba los estándares antes de enviar.
    llamada?: string;
    // La conversación de WhatsApp que provocó la llamada. Sin esto solo se puede saber lo que costó
    // el mes; con esto se sabe lo que costó una conversación, que es el número que hace falta para
    // ponerle un tope. Nulo en los agentes que no conversan con nadie de fuera.
    waId?: string | null;
    // Los bytes del audio, solo en la transcripción.
    audioBytes?: number;
    // El costo ya calculado, para quien no esté en la tabla de precios de Anthropic. Si no se pasa,
    // sale de costoDe(). OJO: costoDe() cae en el precio por defecto —Claude— cuando no conoce el
    // modelo, así que un modelo de otro proveedor SIN este campo se anotaría con un costo falso.
    costoUsd?: number;
  },
) {
  const usage = datos.usage ?? {};
  try {
    const { error } = await db().from("lr_suite_agente_uso").insert({
      agente,
      llamada: (datos.llamada || "chat").slice(0, 40),
      wa_id: datos.waId ? String(datos.waId).slice(0, 40) : null,
      audio_bytes: entero(datos.audioBytes),
      usuario: datos.usuario ? String(datos.usuario).slice(0, 200) : null,
      modelo: String(datos.modelo || "desconocido").slice(0, 80),
      esfuerzo: datos.esfuerzo ? String(datos.esfuerzo).slice(0, 20) : null,
      entrada: entero(usage.input_tokens),
      salida: entero(usage.output_tokens),
      cache_lee: entero(usage.cache_read_input_tokens),
      cache_escribe: entero(usage.cache_creation_input_tokens),
      busquedas: entero(usage.server_tool_use?.web_search_requests),
      codigo: entero(usage.server_tool_use?.code_execution_requests),
      costo_usd: Number(
        (datos.costoUsd ?? costoDe(datos.modelo, usage)).toFixed(6),
      ),
    });
    if (error) console.error(`No se pudo anotar el uso de ${agente}:`, error.message);
    return !error;
  } catch (fallo) {
    console.error(`No se pudo anotar el uso de ${agente}:`, fallo);
    return false;
  }
}
