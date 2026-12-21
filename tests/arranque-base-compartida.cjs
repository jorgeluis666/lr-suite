// Pendientes no arranca cosas de otros módulos.
//
// Por qué existe: initSharedPendingDb llamaba en su finally a agenteResumenDiarioInstalar() y a
// acrmAvisosInstalar(). Ninguna de las dos es de Pendientes; estaban ahí porque es el sitio donde
// ya hay sesión y el historial está en memoria. Por esa sola atadura, Pendientes alcanzaba 115
// declaraciones del ACRM y 100 de Agenda; invirtiendo quién llama a quién bajaron a 35 y 20.
// Si alguien vuelve a escribir un nombre ajeno dentro de ese finally, el enredo vuelve en silencio.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');

// Desde la sexta tanda, agenteResumenDiarioInstalar ya no vive en el index.html sino en
// agente-nucleo.js. El apunte sí se queda en el index, al lado de la lista. Así que para leer un
// cuerpo hay que mirar donde está el código, no donde estaba.
// Y desde la vigesimoprimera, tampoco en lista-pendientes: acrmAvisosInstalar se fue a
// prospeccion/pantalla.js. Se recorren TODAS las carpetas de módulos, que es lo que la frase de
// arriba quería decir desde el principio.
const modulos = path.join(raiz, 'src', 'modules');
const FUENTES = [['index.html', html]];
for (const carpeta of fs.readdirSync(modulos)) {
  const d = path.join(modulos, carpeta);
  if (!fs.statSync(d).isDirectory()) continue;
  for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.js'))) {
    FUENTES.push([carpeta + '/' + f, fs.readFileSync(path.join(d, f), 'utf8')]);
  }
}

function dondeVive(nombre) {
  for (const [archivo, texto] of FUENTES) {
    const m = texto.match(new RegExp(`^( *)(?:async )?function ${nombre}\\([^]*?^\\1}`, 'm'));
    if (m) return {archivo, texto, cuerpo: m[0], inicio: m.index};
  }
  assert.fail(`No encuentro ${nombre} en el index.html ni en ningún módulo de Pendientes`);
}

function cuerpo(nombre) {
  return dondeVive(nombre).cuerpo;
}

const AJENAS = ['agenteResumenDiarioInstalar', 'acrmAvisosInstalar'];

test('initSharedPendingDb no nombra a ningún módulo ajeno', () => {
  const init = cuerpo('initSharedPendingDb');
  for (const fn of AJENAS) {
    assert.ok(!init.includes(fn), `initSharedPendingDb volvió a llamar a ${fn} por su nombre`);
  }
  assert.ok(
    init.includes('for (const arranque of alAbrirLaBaseCompartida)'),
    'initSharedPendingDb ya no recorre la lista de apuntados'
  );
});

test('cada módulo se apunta al lado de su propio código', () => {
  for (const fn of AJENAS) {
    const apunte = new RegExp(`alAbrirBaseCompartida\\(\\(\\) => ${fn}\\(\\)\\)`);
    assert.ok(apunte.test(html), `${fn} ya no se apunta a sí misma`);
    const vive = dondeVive(fn);
    if (vive.archivo === 'index.html') {
      // Y se apunta DESPUÉS de definirse, no antes, para que se lea donde vive.
      assert.ok(vive.inicio < html.search(apunte), `${fn} se apunta antes de estar definida`);
    } else {
      // Vive en un módulo: lo que importa es que el index la haya recuperado antes de apuntarla,
      // o el apunte guardaría una flecha hacia un nombre que todavía no existe.
      const recupera = html.indexOf(`  ${fn},`);
      assert.ok(recupera > 0, `${fn} vive en ${vive.archivo} y el index.html no la recupera`);
      assert.ok(recupera < html.search(apunte),
        `${fn} se apunta antes de que el index la recupere de ${vive.archivo}`);
    }
  }
});

test('la lista se declara antes de que nadie se apunte: es un const y no se iza', () => {
  const declaracion = html.indexOf('const alAbrirLaBaseCompartida = []');
  assert.ok(declaracion > 0, 'Falta la declaración de alAbrirLaBaseCompartida');
  const primerApunte = html.indexOf('alAbrirBaseCompartida(() =>');
  assert.ok(primerApunte > 0);
  assert.ok(
    declaracion < primerApunte,
    'Alguien se apunta antes de declarar la lista: eso da ReferenceError al cargar'
  );
});

test('no se apunta nadie dos veces', () => {
  const apuntes = [...html.matchAll(/alAbrirBaseCompartida\(\(\) => (\w+)\(\)\)/g)].map((m) => m[1]);
  assert.deepStrictEqual(apuntes, [...new Set(apuntes)], 'Hay un arranque apuntado dos veces');
  assert.deepStrictEqual(apuntes.sort(), [...AJENAS].sort());
});

test('las dos siguen existiendo y nadie más las llama suelta', () => {
  for (const fn of AJENAS) {
    assert.ok(cuerpo(fn).length > 0);
    // Las llamadas que quedan: la suya propia al reprogramarse, y el apunte. Ninguna de un tercero.
    const llamadas = [...html.matchAll(new RegExp(`(?<![\\w.])${fn}\\(\\)`, 'g'))].length;
    assert.ok(llamadas <= 3, `${fn} se llama ${llamadas} veces; alguien la volvió a enganchar`);
  }
});
