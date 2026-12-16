// Lo que el index.html pide tiene que viajar al sitio publicado.
//
// Por qué existe: el paso «Armar el sitio» de publicar.yml copia carpetas a mano. Decía solo
// «cp -r src/modules», y al aparecer src/core el sitio quedó pidiendo cinco archivos que no estaban
// allí. Daban 404, el arranque se quedaba esperándolos y la Suite entera mostraba «Cargando el
// proyecto…» a todo el mundo. Nada lo avisó: las pruebas leen el repo, donde los archivos sí
// existen, y el paso de publicar no corre en los PR. Estuvo roto tres horas.
//
// Esta prueba mira las dos listas: la de lo que la página carga y la de lo que el despliegue copia.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const flujo = fs.readFileSync(path.join(raiz, '.github', 'workflows', 'publicar.yml'), 'utf8');

// Lo que la página carga de su propio servidor: ./algo o /algo, sin http ni blob.
const pedidos = [...html.matchAll(/(?:src|href)="\.?\/([^"?]+)(?:\?[^"]*)?"/g)]
  .map((m) => m[1])
  .filter((ruta) => !ruta.startsWith('http') && !ruta.startsWith('//'));

const copiados = flujo.match(/^\s*(?:cp|mkdir)[^\n]*/gm).join('\n');

test('el index.html pide algo de src/core y de src/modules', () => {
  // Si esto falla, es que cambió la forma de cargar y hay que repensar la prueba, no borrarla.
  assert.ok(pedidos.some((r) => r.startsWith('src/core/')), 'Ya no se pide nada de src/core');
  assert.ok(pedidos.some((r) => r.startsWith('src/modules/')), 'Ya no se pide nada de src/modules');
});

test('cada carpeta de primer nivel que se pide la copia el despliegue', () => {
  const carpetas = new Set(
    pedidos.filter((r) => r.includes('/')).map((r) => r.split('/').slice(0, 2).join('/'))
  );
  const sueltos = new Set(pedidos.filter((r) => !r.includes('/')));
  for (const carpeta of carpetas) {
    const [primera] = carpeta.split('/');
    const copia = copiados.includes(`cp -r ${carpeta}`)
      || copiados.includes(` ${carpeta} `)
      || copiados.includes(`cp -r ${primera} `)
      || new RegExp(`cp -r [^\\n]*\\b${carpeta.replace('/', '\\/')}\\b`).test(copiados);
    assert.ok(copia, `El despliegue no copia ${carpeta}, que el index.html sí pide`);
  }
  for (const archivo of sueltos) {
    assert.ok(
      new RegExp(`cp [^\\n]*\\b${archivo.replace('.', '\\.')}\\b`).test(copiados),
      `El despliegue no copia ${archivo}, que el index.html sí pide`
    );
  }
});

test('todo lo que se pide existe también en el repo', () => {
  for (const ruta of new Set(pedidos)) {
    assert.ok(fs.existsSync(path.join(raiz, ruta)), `Falta ${ruta} en el repo`);
  }
});
