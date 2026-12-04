// El cifrado de los avisos push, comprobado haciendo de navegador.
//
// Un push mal cifrado no falla con un error claro: el servidor de Google lo acepta, el navegador
// no lo puede abrir y el aviso simplemente no aparece. Así que aquí se genera una suscripción como
// la que haría Chrome, se cifra un aviso con el código de producción y se descifra siguiendo el
// RFC 8291 por el otro lado. También se comprueba que la firma VAPID la dé por buena WebCrypto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as esbuild from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'lr-webpush-'));
const salida = join(dir, 'webpush.js');
await esbuild.build({
  entryPoints: [fileURLToPath(new URL('../../supabase/functions/_shared/webpush.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'neutral', outfile: salida, logLevel: 'silent'
});
const W = await import(pathToFileURL(salida).href);

const texto = new TextEncoder();
const aBytes = (b64) => {
  const base = b64.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(base + '='.repeat((4 - (base.length % 4)) % 4), 'base64');
};
const juntar = (...p) => {
  const total = p.reduce((s, x) => s + x.length, 0);
  const out = new Uint8Array(total);
  let i = 0;
  for (const x of p) { out.set(x, i); i += x.length; }
  return out;
};
const hmac = async (clave, datos) => {
  const k = await crypto.subtle.importKey('raw', clave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, datos));
};

// Una suscripción como la que entrega el navegador: su par de claves y un secreto de 16 bytes.
async function navegadorFalso() {
  const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const secretoAuth = crypto.getRandomValues(new Uint8Array(16));
  return { par, publica, secretoAuth };
}

// El lado receptor del RFC 8291, escrito aquí a partir de la norma y no copiado del emisor.
async function descifrar(cuerpo, navegador) {
  const sal = cuerpo.slice(0, 16);
  const largoClave = cuerpo[20];
  const suPublica = cuerpo.slice(21, 21 + largoClave);
  const cifrado = cuerpo.slice(21 + largoClave);

  const emisor = await crypto.subtle.importKey('raw', suPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const compartido = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: emisor }, navegador.par.privateKey, 256)
  );
  const prkClave = await hmac(navegador.secretoAuth, compartido);
  const info = juntar(texto.encode('WebPush: info\0'), navegador.publica, suPublica, Uint8Array.of(1));
  const ikm = await hmac(prkClave, info);
  const prk = await hmac(sal, ikm);
  const cek = (await hmac(prk, juntar(texto.encode('Content-Encoding: aes128gcm\0'), Uint8Array.of(1)))).slice(0, 16);
  const nonce = (await hmac(prk, juntar(texto.encode('Content-Encoding: nonce\0'), Uint8Array.of(1)))).slice(0, 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const claro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes, cifrado));
  assert.equal(claro[claro.length - 1], 2, 'falta el delimitador de relleno');
  return new TextDecoder().decode(claro.slice(0, -1));
}

test('el navegador puede abrir el aviso que cifra la función', async () => {
  const navegador = await navegadorFalso();
  const vapid = await W.generarVapid();
  const aviso = { titulo: 'Lead nuevo: Gonzalo', cuerpo: 'Hola, quiero información', wa: '51999111222' };

  let enviado = null;
  globalThis.fetch = async (url, init) => {
    enviado = { url, init };
    return new Response('', { status: 201 });
  };

  const resultado = await W.enviarPush(
    { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', p256dh: W.aB64url(navegador.publica), secreto_auth: W.aB64url(navegador.secretoAuth) },
    aviso, vapid, 'mailto:alertas@limaretail.com'
  );

  assert.equal(resultado.ok, true);
  assert.equal(resultado.caducada, false);
  assert.equal(enviado.init.headers['content-encoding'], 'aes128gcm');
  assert.equal(enviado.init.headers.ttl, '86400');

  const cuerpo = new Uint8Array(enviado.init.body);
  // Cabecera del registro: 16 de sal, 4 de tamaño, 1 de longitud y la clave pública de 65.
  assert.equal(cuerpo[20], 65, 'la longitud de la clave no es la de un punto P-256 sin comprimir');
  assert.equal(new DataView(cuerpo.buffer, cuerpo.byteOffset).getUint32(16), 4096);

  assert.deepEqual(JSON.parse(await descifrar(cuerpo, navegador)), aviso);
});

test('la firma VAPID es un ES256 válido y va dirigida al servidor de push', async () => {
  const navegador = await navegadorFalso();
  const vapid = await W.generarVapid();
  let enviado = null;
  globalThis.fetch = async (url, init) => { enviado = { url, init }; return new Response('', { status: 201 }); };

  await W.enviarPush(
    { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/xyz', p256dh: W.aB64url(navegador.publica), secreto_auth: W.aB64url(navegador.secretoAuth) },
    { titulo: 'x' }, vapid, 'mailto:alertas@limaretail.com'
  );

  const cabecera = enviado.init.headers.authorization;
  const [, jwt, clave] = cabecera.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(clave, vapid.publica, 'la cabecera tiene que llevar la misma clave que firmó');

  const [cab, carga, firma] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(cab, 'base64url').toString()), { typ: 'JWT', alg: 'ES256' });
  const datos = JSON.parse(Buffer.from(carga, 'base64url').toString());
  // El destinatario es el origen del servidor de push, no la URL entera: un JWT con la ruta
  // dentro lo rechaza Mozilla.
  assert.equal(datos.aud, 'https://updates.push.services.mozilla.com');
  assert.ok(datos.exp > Math.floor(Date.now() / 1000) + 3600, 'caduca demasiado pronto');
  assert.ok(datos.exp <= Math.floor(Date.now() / 1000) + 24 * 3600, 'la norma no admite más de 24 horas');

  const publica = await crypto.subtle.importKey(
    'raw', aBytes(vapid.publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']
  );
  const vale = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' }, publica, aBytes(firma), texto.encode(`${cab}.${carga}`)
  );
  assert.ok(vale, 'la firma no la valida ni la propia clave pública');
});

test('una suscripción muerta se marca como caducada y no como error', async () => {
  const navegador = await navegadorFalso();
  const vapid = await W.generarVapid();
  globalThis.fetch = async () => new Response('', { status: 410 });
  const resultado = await W.enviarPush(
    { endpoint: 'https://fcm.googleapis.com/fcm/send/muerta', p256dh: W.aB64url(navegador.publica), secreto_auth: W.aB64url(navegador.secretoAuth) },
    { titulo: 'x' }, vapid, 'mailto:alertas@limaretail.com'
  );
  assert.equal(resultado.ok, false);
  assert.equal(resultado.caducada, true);
});
