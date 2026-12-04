// Enviar avisos push a un navegador, aunque la Suite no esté abierta.
//
// Por qué está escrito a mano y no con una librería: las de Node (web-push) no corren aquí —usan
// crypto.createECDH, que el runtime de las Edge Functions no tiene—, y las de Deno habría que
// confiarlas a ciegas para algo que maneja la clave privada del sitio. Son dos normas cortas y
// WebCrypto las cubre enteras:
//
//   RFC 8292 (VAPID): un JWT firmado con ES256 que le dice al servidor de push quién envía.
//   RFC 8291: el cuerpo va cifrado de extremo a extremo con una clave que solo conoce el
//             navegador que se suscribió. Ni Google ni Mozilla pueden leer el aviso.
//
// Nada de esto es opcional: un push sin firmar o sin cifrar lo rechaza el servidor del navegador.

const texto = new TextEncoder();

export function deB64url(valor: string): Uint8Array {
  const base = valor.replace(/-/g, "+").replace(/_/g, "/");
  const binario = atob(base + "=".repeat((4 - (base.length % 4)) % 4));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

export function aB64url(bytes: Uint8Array): string {
  let binario = "";
  for (const byte of bytes) binario += String.fromCharCode(byte);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function juntar(...partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((suma, parte) => suma + parte.length, 0);
  const salida = new Uint8Array(total);
  let desde = 0;
  for (const parte of partes) {
    salida.set(parte, desde);
    desde += parte.length;
  }
  return salida;
}

async function hmac(clave: Uint8Array, datos: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", clave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, datos));
}

export type ParVapid = { publica: string; privada: JsonWebKey };

// Las claves VAPID identifican al sitio ante el servidor de push. Se generan una vez y la privada
// no sale nunca de Supabase: por eso se crean aquí dentro y no en el equipo de nadie.
export async function generarVapid(): Promise<ParVapid> {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const privada = await crypto.subtle.exportKey("jwk", par.privateKey);
  return { publica: aB64url(publica), privada };
}

async function jwtVapid(origen: string, privada: JsonWebKey, correo: string): Promise<string> {
  const clave = await crypto.subtle.importKey(
    "jwk",
    { ...privada, key_ops: ["sign"] },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const cabecera = aB64url(texto.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  // Doce horas: el máximo que admite la norma es 24, y la mitad evita discusiones de reloj.
  const cuerpo = aB64url(texto.encode(JSON.stringify({
    aud: origen,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: correo,
  })));
  const firma = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    clave,
    texto.encode(`${cabecera}.${cuerpo}`),
  ));
  // WebCrypto ya devuelve la firma como r||s de 64 bytes, que es justo lo que pide ES256.
  return `${cabecera}.${cuerpo}.${aB64url(firma)}`;
}

// Cifrado aes128gcm del RFC 8291. El navegador dio dos valores al suscribirse: su clave pública
// (p256dh) y un secreto de autenticación (auth). De ahí sale la clave del mensaje.
async function cifrar(carga: Uint8Array, p256dh: Uint8Array, secretoAuth: Uint8Array): Promise<Uint8Array> {
  const efimero = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const miPublica = new Uint8Array(await crypto.subtle.exportKey("raw", efimero.publicKey));
  const suPublica = await crypto.subtle.importKey("raw", p256dh, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const compartido = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: suPublica }, efimero.privateKey, 256),
  );

  // Primera derivación: mezcla el secreto compartido con el de autenticación y con las dos claves
  // públicas, para que el material solo valga para este par de interlocutores.
  const prkClave = await hmac(secretoAuth, compartido);
  const info = juntar(texto.encode("WebPush: info\0"), p256dh, miPublica, Uint8Array.of(1));
  const ikm = await hmac(prkClave, info);

  // Segunda: de ahí salen la clave AES y el nonce, como manda el RFC 8188.
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(sal, ikm);
  const cek = (await hmac(prk, juntar(texto.encode("Content-Encoding: aes128gcm\0"), Uint8Array.of(1)))).slice(0, 16);
  const nonce = (await hmac(prk, juntar(texto.encode("Content-Encoding: nonce\0"), Uint8Array.of(1)))).slice(0, 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // El 0x02 marca el final del texto: es el delimitador de relleno de un único registro.
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, juntar(carga, Uint8Array.of(2))),
  );

  // Cabecera del registro: sal, tamaño, y la clave pública efímera con la que el navegador
  // deshace la cuenta.
  const tamano = new Uint8Array(4);
  new DataView(tamano.buffer).setUint32(0, 4096);
  return juntar(sal, tamano, Uint8Array.of(miPublica.length), miPublica, cifrado);
}

export type Suscripcion = { endpoint: string; p256dh: string; secreto_auth: string };

export type ResultadoPush = { ok: boolean; estado: number; caducada: boolean };

export async function enviarPush(
  suscripcion: Suscripcion,
  carga: unknown,
  vapid: ParVapid,
  correo: string,
): Promise<ResultadoPush> {
  const origen = new URL(suscripcion.endpoint).origin;
  const cuerpo = await cifrar(
    texto.encode(JSON.stringify(carga)),
    deB64url(suscripcion.p256dh),
    deB64url(suscripcion.secreto_auth),
  );
  const jwt = await jwtVapid(origen, vapid.privada, correo);

  const respuesta = await fetch(suscripcion.endpoint, {
    method: "POST",
    headers: {
      authorization: `vapid t=${jwt}, k=${vapid.publica}`,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      // Un día: si la computadora está apagada, el aviso espera a que vuelva.
      ttl: "86400",
      urgency: "high",
    },
    body: cuerpo,
  });

  // 404 y 410 significan que esa suscripción ya no existe —el navegador se desinstaló, el usuario
  // limpió los permisos—. No es un error que haya que reintentar: hay que borrarla.
  return {
    ok: respuesta.status >= 200 && respuesta.status < 300,
    estado: respuesta.status,
    caducada: respuesta.status === 404 || respuesta.status === 410,
  };
}
