// De quién es un mensaje.
//
// Es el dato del que depende todo lo demás. Antes no existía porque solo había un negocio: el
// webhook guardaba la conversación y ya se sabía de quién era. Con dos, si esto se equivoca, la
// conversación de un negocio se guarda encima de la de otro, y eso no es un error que se note: es
// una fuga.
//
// Nada de guardar el cliente en una variable del módulo. Un isolate de Deno atiende varias
// peticiones a la vez, así que un «cliente actual» global se mezclaría entre dos mensajes de dos
// negocios distintos. El cliente viaja como argumento, siempre, aunque cueste quince firmas.
import { anotar, db, secreto } from "./base.ts";

export type Cliente = {
  tenantId: string;
  // El número del negocio en Meta. Es también la mitad de la clave del lead en el ACRM.
  phoneNumberId: string;
  // El token con el que se le escribe por WhatsApp.
  token: string;
};

// El id de Lima Retail no cambia nunca, así que se lee una vez por isolate.
let idCero: string | null = null;

async function tenantCero(): Promise<string> {
  if (idCero) return idCero;
  const { data, error } = await db().rpc("lr_agente_tenant_cero");
  if (error || !data) {
    // Si esto falla, lo más probable con diferencia es que las funciones se hayan desplegado antes
    // de aplicar la migración. Se dice con esas palabras porque el síntoma —el bot mudo para
    // todos— no se parece en nada a la causa, y en la bitácora es lo único que se va a leer.
    throw new Error(
      "No se pudo resolver el cliente cero: " +
        (error?.message ?? "lr_agente_tenants está vacía") +
        ". ¿Se aplicó la migración 20261209093000_agente_multicliente.sql? Las funciones de la " +
        "Agenda la necesitan: primero la migración, después el despliegue.",
    );
  }
  idCero = String(data);
  return idCero;
}

// Lima Retail con los secretos de entorno: exactamente como funcionaba antes de que hubiera
// clientes. Es el respaldo que hace que el día del despliegue no pase nada, y es también lo que
// usan el panel, el seguimiento y la demo mientras solo haya un cliente.
export async function clienteCero(): Promise<Cliente> {
  return {
    tenantId: await tenantCero(),
    phoneNumberId: secreto("WHATSAPP_PHONE_ID", false),
    token: secreto("WHATSAPP_TOKEN", false),
  };
}

// De qué cliente es el mensaje que acaba de llegar, según el número al que llegó.
//
// Tres caminos, y el orden importa:
//
//   1. El número está dado de alta en `lr_agente_numeros`: ese cliente. Si resulta ser Lima
//      Retail, se le ponen los secretos de entorno igual, porque son los que funcionan hoy: una
//      fila con un token mal copiado no puede dejar mudo al cliente cero.
//   2. El aviso no trae número, o es el de Lima Retail: el cliente cero. Comportamiento de
//      siempre, letra por letra. También es el camino cuando la tabla todavía no existe, porque
//      las migraciones se aplican aparte del despliegue de las funciones.
//   3. Es otro número que nadie dio de alta: **no se atiende**, y queda anotado. Hoy eso no puede
//      ocurrir —una app, un número—, así que no cambia nada. El día que ocurra será porque alguien
//      conectó un número sin registrarlo, y atenderlo como si fuera de Lima Retail le mezclaría
//      las conversaciones a los dos. Callarse es lo correcto y además se ve en la bitácora.
export async function clienteDelMensaje(phoneNumberId: string): Promise<Cliente | null> {
  const propio = secreto("WHATSAPP_PHONE_ID", false);

  if (phoneNumberId) {
    const { data, error } = await db()
      .from("lr_agente_numeros")
      .select("tenant_id, token, activo")
      .eq("phone_number_id", phoneNumberId)
      .maybeSingle();

    if (!error && data) {
      if (data.activo === false) {
        await anotar("info", "webhook", "mensaje a un número desactivado, no se atiende", {
          phone_number_id: phoneNumberId,
        });
        return null;
      }
      const tenantId = String(data.tenant_id);
      const esCero = tenantId === (await tenantCero());
      return {
        tenantId,
        phoneNumberId,
        token: esCero ? secreto("WHATSAPP_TOKEN", false) : String(data.token || ""),
      };
    }

    // Un número que no es el nuestro y que no está dado de alta: camino 3.
    if (phoneNumberId !== propio) {
      await anotar("error", "webhook", "mensaje a un número que no está dado de alta", {
        phone_number_id: phoneNumberId,
        ...(error ? { error: error.message } : {}),
      });
      return null;
    }
  }

  return await clienteCero();
}
