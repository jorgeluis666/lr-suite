// Meta entrega los mensajes desde Estados Unidos y Supabase corre la función cerca de quien llama, lejos
// de la base (São Paulo): cada consulta hacía el viaje entero. Meta no deja poner cabeceras y
// `?forceFunctionRegion=` no vale solo en los POST, así que la función se vuelve a llamar a sí misma
// pidiendo la región de la base con `x-region`, y esa segunda llamada es la que hace el trabajo.
export const REGION_BASE = "sa-east-1";

/** Devuelve la respuesta de la función regional, o null si el mensaje hay que atenderlo aquí. */
export async function reenviarARegion({ cuerpo, firma, regionActual, regionDeseada, base, yaReenviado, pedir = fetch }) {
  const region = regionDeseada || REGION_BASE;
  // «off» es el interruptor; sin saber dónde se está corriendo no se reenvía.
  if (region === "off" || yaReenviado || !regionActual || regionActual === region || !base) return null;
  try {
    const respuesta = await pedir(`${base}/functions/v1/whatsapp?forceFunctionRegion=${region}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": firma ?? "",
        "x-region": region,
        "x-lr-regional": "1", // corta el bucle: la segunda llamada no se reenvía otra vez
      },
      body: cuerpo,
      signal: AbortSignal.timeout(8000),
    });
    // Un 5xx es de la plataforma (la región no arrancó): se atiende aquí. Cualquier otra respuesta es la de
    // la función regional, que ya tomó el mensaje.
    return respuesta.status >= 500 ? null : respuesta;
  } catch {
    // Sin respuesta: mejor lento que perdido. Si la otra sí lo tomó, el id del mensaje evita contestar dos veces.
    return null;
  }
}
