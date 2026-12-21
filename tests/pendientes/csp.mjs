// Lote 19: la Content-Security-Policy mínima.
//
// No impide un XSS: con 'unsafe-inline' un onerror inyectado sigue ejecutándose. Lo que impide es
// que lo robado salga a otro servidor. Por eso lo que hay que vigilar no es que la política
// exista, sino que no le falte ningún origen que la app usa de verdad —si falta uno, se rompe en
// silencio y solo se ve en la consola— y que no le sobre ninguno.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const raiz = new URL('../../', import.meta.url);
// El <video> de Anuncios ya no esta en el index.html sino en su modulo, que la pagina carga:
// para lo que comprueba este archivo cuenta igual, asi que se lee a continuacion.
const html = readFileSync(new URL('index.html', raiz), 'utf8')
  + readFileSync(new URL('src/modules/anuncios/anuncios.js', raiz), 'utf8')
  // Los avisos push del ACRM (acrmPush*) se fueron a prospeccion/pantalla.js: sin leerlo, esta
  // prueba creería que ya no hay service worker y daría worker-src por sobrante.
  + readFileSync(new URL('src/modules/prospeccion/pantalla.js', raiz), 'utf8');

const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/);
assert.ok(meta, 'no hay meta de CSP');
const politica = Object.fromEntries(
  meta[1].split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const [nombre, ...valores] = d.split(/\s+/);
    return [nombre, valores];
  })
);

// Va antes de cualquier script: una CSP declarada después del primer <script> no lo cubre.
assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'),
  'la CSP tiene que ir antes del primer script');

// ── Los orígenes que la app usa de verdad ─────────────────────────────────
// Cada uno sale de una línea concreta del código; si alguien la cambia y no toca la CSP, esto
// falla aquí en vez de romperse en producción.
const supabase = (readFileSync(new URL('lr-suite-config.js', raiz), 'utf8').match(/url:\s*"([^"]+)"/) || [])[1];
assert.ok(supabase, 'no se pudo leer el host de Supabase de lr-suite-config.js');
const host = supabase.replace(/^https:\/\//, '');

assert.ok(politica['connect-src'].includes(supabase), 'falta el host de Supabase en connect-src: no habría login');
assert.ok(politica['connect-src'].includes(`wss://${host}`), 'falta el wss: se cae el tiempo real');
assert.ok(politica['img-src'].includes(supabase), 'las cotizaciones guardan archivos con URL firmada de Supabase');

// La librería de Supabase y el xlsx que se baja solo al exportar.
assert.ok(html.includes('https://cdn.jsdelivr.net'), 'cambió el CDN de la librería');
assert.ok(politica['script-src'].includes('https://cdn.jsdelivr.net'));
assert.ok(html.includes('https://cdnjs.cloudflare.com/ajax/libs/xlsx'), 'cambió el CDN de xlsx');
assert.ok(politica['script-src'].includes('https://cdnjs.cloudflare.com'), 'sin esto, exportar a XLS deja de funcionar');

// Palabras clave baja los informes de Drive; Anuncios pinta miniaturas y un reproductor.
assert.ok(politica['connect-src'].includes('https://docs.google.com'));
assert.ok(politica['connect-src'].includes('https://drive.google.com'));
assert.ok(politica['connect-src'].includes('https://drive.usercontent.google.com'), 'Drive redirige ahí al descargar');
assert.ok(politica['img-src'].includes('https://drive.google.com'), 'las miniaturas de Anuncios son de Drive');
// Ya no hay ningún iframe: el reproductor de Anuncios baja el archivo de Drive y lo pone en un
// <video> desde un blob, así que frame-src vuelve a estar cerrado y media-src abre blob:.
assert.equal(html.includes('<iframe'), false, 'si vuelve un iframe, hay que abrir frame-src a su origen');
assert.deepEqual(politica['frame-src'], ["'none'"]);
assert.ok(html.includes('<video src='), 'el vídeo de Anuncios se reproduce en la propia página');
assert.ok(politica['media-src'].includes('blob:'), 'y lo hace desde un blob: sin esto no se ve nada');

// ── Lo que sí tiene que estar cerrado ─────────────────────────────────────
assert.deepEqual(politica['default-src'], ["'self'"]);
assert.deepEqual(politica['object-src'], ["'none'"]);
assert.deepEqual(politica['base-uri'], ["'self'"]);
assert.deepEqual(politica['form-action'], ["'self'"]);
assert.deepEqual(politica['font-src'], ["'self'"], 'no hay @font-face: no hace falta abrirlo');
assert.equal(html.includes('@font-face'), false);
// worker-src dejó de estar cerrado al llegar los avisos push (93d3fe1): el service worker es el
// que hace sonar un lead nuevo con la Suite cerrada. Así que aquí no se vigila que esté cerrado
// —cerrarlo apagaría los avisos— sino que siga abierto solo al propio origen: un worker de un
// tercero vería todo lo que pasa por la página.
assert.deepEqual(politica['worker-src'], ["'self'"]);
assert.ok(html.includes('navigator.serviceWorker'), 'si se fueran los avisos push, worker-src vuelve a none');
assert.equal(html.includes('new Worker'), false, 'un worker suelto no hace falta: si aparece, hay que saber por qué');

// Un comodín suelto dejaría salir los datos a cualquier parte: es justo lo que esto evita.
for (const [nombre, valores] of Object.entries(politica)) {
  assert.equal(valores.includes('*'), false, `${nombre} tiene un comodín suelto`);
  assert.equal(valores.some((v) => v === 'https:' || v === 'http:'), false, `${nombre} abre un esquema entero`);
}
// unsafe-eval nunca: no hay eval ni new Function en el archivo.
assert.equal(meta[1].includes("'unsafe-eval'"), false);
assert.equal(/[^.\w]eval\(|new Function/.test(html), false);

// Si se cambia de proyecto de Supabase hay que tocar dos sitios, y el aviso tiene que estar.
assert.match(html, /SI SE CAMBIA EL PROYECTO DE SUPABASE/);

console.log('PASS CSP: la política va antes del primer script, cubre Supabase (https y wss), los dos CDN, Drive para informes y miniaturas, el vídeo desde blob, y deja cerrado frame-src y también cerrados default, object, base, form, font y worker, sin comodines ni unsafe-eval.');
