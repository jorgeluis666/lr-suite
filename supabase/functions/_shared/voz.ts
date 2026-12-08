// Notas de voz a texto.
//
// Claude no oye: la Messages API acepta texto, imágenes y documentos, nada más. Para que el
// asistente pueda contestar una nota de voz hay que convertirla en texto antes, y eso lo hace
// Gemini. Es el único sitio del proyecto que llama a alguien que no sea Anthropic, y hace una sola
// cosa: bytes de audio dentro, palabras fuera. No sabe nada del negocio ni habla con nadie.
//
// Sin GEMINI_API_KEY cargada esto devuelve null y el webhook sigue derivando las notas de voz al
// equipo, exactamente como antes. O sea: desplegar esto no cambia nada hasta que exista la clave.
import { anotar } from "./base.ts";
import { aBase64 } from "./whatsapp.ts";

const PUNTA = "https://generativelanguage.googleapis.com/v1beta/interactions";

// La revisión de la API va fijada: así un cambio de formato al otro lado no nos cambia la forma de
// la respuesta sin avisar.
const REVISION = "2026-05-20";

// gemini-3.5-transcribe está hecho para esto, no es el modelo de conversar. Va por variable de
// entorno porque Google renombra sus modelos a menudo: cambiarlo es tocar un secreto, no desplegar.
const MODELO = () => Deno.env.get("GEMINI_TRANSCRIBE_MODEL") || "gemini-3.5-transcribe";
const CLAVE = () => Deno.env.get("GEMINI_API_KEY") || "";

/** Si está apagado, quien llame sabe que tiene que seguir por el camino de siempre. */
export const hayTranscripcion = () => !!CLAVE();

// El webhook de Meta tiene que contestar deprisa: si la transcripción se atasca, se abandona y la
// nota de voz se deriva al equipo, que es el comportamiento de toda la vida.
const TOPE_MS = 20000;
// El audio va dentro del JSON en base64, y ahí el límite es el tamaño de la petición. Una nota de
// voz de WhatsApp pesa kilobytes; esto es un seguro, no un caso real.
const TOPE_BYTES = 14 * 1024 * 1024;

// Los nombres que un transcriptor genérico destroza y que aquí salen a diario. Hasta mil, pero
// rinde mejor con pocos: solo las marcas y los términos que de verdad se dicen por teléfono.
const VOCABULARIO = [
  "Lima Retail",
  "Royal Baby",
  "Tierra Films",
  "Google Ads",
  "Meta Ads",
  "Instagram",
  "Facebook",
  "WhatsApp",
  "Google Meet",
  "landing",
  "pauta",
  "remarketing",
  "soles",
  "Diego Machuca",
];

// Los modelos de transcripción se inventan frases cuando el audio es silencio o ruido, y suelen ser
// siempre las mismas: los subtítulos con los que se entrenaron. Si sale una de estas, lo que hay es
// ruido y no un mensaje, y contestarla sería contestar a nadie.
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

/** El texto está en output_text; en REST crudo puede venir dentro de steps. Se miran los dos. */
function textoDe(datos: unknown): string {
  const d = datos as {
    output_text?: unknown;
    steps?: Array<{ content?: Array<{ text?: unknown }> }>;
  } | null;
  const directo = String(d?.output_text ?? "").trim();
  if (directo) return directo;
  const partes: string[] = [];
  for (const paso of d?.steps ?? []) {
    for (const trozo of paso?.content ?? []) {
      const t = String(trozo?.text ?? "").trim();
      if (t) partes.push(t);
    }
  }
  return partes.join(" ").trim();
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

  try {
    const r = await fetch(PUNTA, {
      method: "POST",
      headers: {
        "x-goog-api-key": clave,
        "Content-Type": "application/json",
        "Api-Revision": REVISION,
      },
      // El audio va en línea, en base64, dentro de la misma petición: una sola llamada. Subirlo
      // antes por la Files API serían dos o tres idas y venidas más, y esto cuelga de un webhook
      // que tiene que contestar deprisa.
      body: JSON.stringify({
        model: MODELO(),
        input: [{
          type: "audio",
          data: aBase64(bytes),
          mime_type: mime || "audio/ogg",
        }],
        generation_config: {
          transcription_config: {
            // Español de Perú. Decirle el idioma le ahorra adivinarlo y mejora con audios cortos.
            language_codes: ["es-PE"],
            custom_vocabulary: VOCABULARIO,
            // «smart» quita las muletillas, resuelve las correcciones habladas («el martes, no,
            // mejor el miércoles») y puntúa. Lo que llega al asistente se parece a un mensaje
            // escrito, que es lo que sabe leer.
            mode: "smart",
          },
        },
      }),
      signal: AbortSignal.timeout(TOPE_MS),
    });
    if (!r.ok) {
      await anotar("error", "voz", "el transcriptor respondió mal", {
        codigo: r.status,
        detalle: (await r.text()).slice(0, 300),
      }, waId);
      return null;
    }

    const texto = textoDe(await r.json().catch(() => null));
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
