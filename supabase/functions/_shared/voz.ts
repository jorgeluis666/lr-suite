// Notas de voz a texto.
//
// Claude no oye: la Messages API acepta texto, imágenes y documentos, nada más. Para que el
// asistente pueda contestar una nota de voz hay que convertirla en texto antes, y eso lo hace otro
// proveedor. Es el único sitio del proyecto que llama a alguien que no sea Anthropic.
//
// Sin OPENAI_API_KEY cargada esto devuelve null y el webhook sigue derivando las notas de voz al
// equipo, exactamente como antes. O sea: desplegar esto no cambia nada hasta que exista la clave.
import { anotar } from "./base.ts";
import { extensionDe } from "./media.ts";

const PUNTA = "https://api.openai.com/v1/audio/transcriptions";

// gpt-transcribe reemplaza a whisper-1, que OpenAI retira en febrero de 2027. Va por variable de
// entorno para que cambiarlo sea tocar un secreto y no volver a desplegar.
const MODELO = () => Deno.env.get("OPENAI_TRANSCRIBE_MODEL") || "gpt-transcribe";
const CLAVE = () => Deno.env.get("OPENAI_API_KEY") || "";

/** Si está apagado, quien llame sabe que tiene que seguir por el camino de siempre. */
export const hayTranscripcion = () => !!CLAVE();

// El webhook de Meta tiene que contestar deprisa: si la transcripción se atasca, se abandona y la
// nota de voz se deriva al equipo, que es el comportamiento de toda la vida.
const TOPE_MS = 20000;
const TOPE_BYTES = 24 * 1024 * 1024;

// Los modelos de la familia Whisper se inventan frases cuando el audio es silencio o ruido, y
// siempre las mismas: son los subtítulos con los que se entrenaron. Si sale una de estas, lo que
// hay es ruido, no un mensaje, y contestarla sería contestar a nadie.
const INVENTADAS = [
  "subtitulos realizados por la comunidad de amara org",
  "subtitulado por la comunidad de amara org",
  "mas videos en",
  "gracias por ver el video",
  "suscribete al canal",
  "suscribete",
  "thanks for watching",
  "subtitles by the amara org community",
];

// Sin acentos, sin signos y con un solo espacio entre palabras: así «Subtítulos realizados por la
// comunidad de Amara.org» y «subtitulos realizados por la comunidad de amara org.» son lo mismo.
// Las dos partes de la comparación pasan por aquí, que es el detalle que importa.
const aplanar = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9ñ]+/g, " ").trim();

/** Lo que no da para contestar: demasiado corto, o una de las frases inventadas de arriba. */
export function sirveParaContestar(texto: string): boolean {
  const limpio = texto.trim();
  if (limpio.length < 12) return false;
  if (limpio.split(/\s+/).filter(Boolean).length < 3) return false;
  const plano = aplanar(limpio);
  return !INVENTADAS.some((f) => {
    const frase = aplanar(f);
    return plano === frase || plano.startsWith(frase);
  });
}

/**
 * Devuelve lo que dice la nota de voz, o null si no se puede o no sirve. Nunca lanza: quien la
 * llama tiene que poder seguir adelante pase lo que pase.
 */
export async function transcribir(
  bytes: Uint8Array,
  mime: string,
  waId = "",
): Promise<string | null> {
  const clave = CLAVE();
  if (!clave || !bytes.byteLength || bytes.byteLength > TOPE_BYTES) return null;

  const corte = AbortSignal.timeout(TOPE_MS);
  try {
    // El nombre del archivo es lo que mira OpenAI para saber qué formato es; WhatsApp manda
    // OGG/Opus, que acepta tal cual, sin convertir nada.
    const forma = new FormData();
    forma.append(
      "file",
      new Blob([bytes as BlobPart], { type: mime || "audio/ogg" }),
      `nota.${extensionDe(mime, "")}`,
    );
    forma.append("model", MODELO());
    // Decirle el idioma le ahorra adivinarlo y mejora bastante con audios cortos o con ruido.
    forma.append("language", "es");
    // Un apunte de contexto para que no destroce los nombres propios que más salen aquí.
    forma.append(
      "prompt",
      "Conversación con una agencia de marketing digital en Lima: Lima Retail, Google Ads, " +
        "Meta, Instagram, campañas, presupuesto, soles.",
    );

    const r = await fetch(PUNTA, {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}` },
      body: forma,
      signal: corte,
    });
    if (!r.ok) {
      await anotar("error", "voz", "el transcriptor respondió mal", {
        codigo: r.status,
        detalle: (await r.text()).slice(0, 300),
      }, waId);
      return null;
    }

    const datos = await r.json().catch(() => null);
    const texto = String(datos?.text ?? "").trim();
    if (!sirveParaContestar(texto)) {
      await anotar("info", "voz", "la nota de voz no da para contestar", {
        largo: texto.length,
      }, waId);
      return null;
    }
    return texto;
  } catch (e) {
    await anotar("error", "voz", "no se pudo transcribir la nota de voz", {
      error: String(e),
    }, waId);
    return null;
  }
}
