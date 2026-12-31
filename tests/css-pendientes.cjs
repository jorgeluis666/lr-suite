// El CSS de Pendientes vive en su módulo, no en el <style> del index.
//
// La tanda 63 sacó 379 reglas (2.577 líneas): las que nombran SOLO clases que ningún otro
// archivo usa. Estas guardas impiden que vuelvan a entrar y vigilan las dos cosas que podrían
// romperse en silencio: el ORDEN del <link> y las catorce reglas que se quedaron a propósito.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const {parsear} = require('./lib/css.cjs');

const RAIZ = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const RUTA = './src/modules/lista-pendientes/pendientes.css';
const estilo = () => {
  const a = index.indexOf('<style>'), b = index.indexOf('</style>', a);
  return index.slice(a + 7, b);
};

// Las que NO se movieron, y por qué. Dos reglas pelean cuando pueden caer sobre el mismo
// elemento con la misma especificidad y tocan la misma propiedad; la que se va al <link> pierde,
// porque el <link> carga antes que el <style>. Detectarlas pidiendo que compartieran una clase
// no bastaba: .task-agente y .task-copy no se parecen, pero viven en el mismo botón, y mover
// .task-agente lo dejó gris en vez del azul de la marca. El criterio bueno mira qué clases
// aparecen juntas en un class="..." del código.
//
// Mover cualquiera de estas exige comprobar en un navegador que el aspecto no cambia.
const SE_QUEDAN = [
  ".agente-burbuja:hover",  // choca con .agente-burbuja.tono-gasto (background)
  ".agentes-area-larga",  // choca con .agenda-area (min-height)
  ".agentes-borrar",  // choca con .btn (color)
  ".agentes-borrar-si",  // choca con .btn (background, color)
  ".agentes-borrar:hover",  // choca con .btn:hover (border-color, background)
  ".agentes-cola-rotulo",  // choca con .small (margin)
  ".agentes-config .agentes-wa-filtro",  // choca con .agentes-config .panel-head (padding)
  ".pending-icon.agent",  // choca con .pending-icon.ok (color)
  ".pending-icon:hover",  // choca con .pending-icon.ok (background)
  ".pending-list-menu-item:hover",  // choca con .pending-list-menu-item.current (background, color)
  ".pending-list-option:hover",  // choca con .pending-list-option.checked (border-color)
  ".pending-sync-top-message",  // choca con .pending-sync-message (margin, color)
  ".task-agente",  // choca con .task-copy (color, opacity)
  ".task-agente:hover",  // choca con .task-copy:hover (background, color)
  ".task-order-controls .critical-step-badge",  // choca con .task-module .task-order-controls (width)
  ".task-owner-heading .route-heading-meta",  // choca con .route-heading-title, .route-heading-meta (text-transform)
  ".task-subtask-checklist-form .form-field-error",  // choca con .task-subtask-checklist-form .btn (flex)
  ".task-subtask-followup-add:hover",  // choca con .task-subtask-followup-add.open (border-color, color)
  ".task-subtask-followup-form .form-field-error",  // choca con .task-subtask-followup-form .btn (flex)
  ".task-subtask-link-form .form-field-error",  // choca con .task-subtask-link-form .btn (flex)
  ".task-subtask-progress-toggle:hover",  // choca con .task-subtask-progress-toggle.has-progress (border-color, color)
  ".task-subtask-sync-select",  // choca con .badge-select (height, min-width)
  ".task-subtask-title[data-editable-subtask]:hover",  // choca con .task-subtask-item .task-subtask-title[contenteditable="true"] (border-color, background)
  ".task-title-field",  // choca con .form-field (min-width)
];

test('el index carga el CSS de Pendientes', () => {
  assert.ok(index.includes(`<link rel="stylesheet" href="${RUTA}`),
    'falta el <link> de pendientes.css en el index');
  assert.ok(fs.existsSync(path.join(RAIZ, 'src/modules/lista-pendientes/pendientes.css')),
    'falta el archivo pendientes.css');
});

test('el <link> de Pendientes es el último, justo antes del <style>', () => {
  // Importa: cargado antes que otro CSS de módulo, Pendientes perdería los empates que ganaba
  // cuando vivía en el <style>. Y después del <style> ganaría los que hoy pierde.
  const links = [...index.matchAll(/<link rel="stylesheet"[^>]*href="([^"?]+)/g)];
  const mio = links.findIndex((m) => m[1] === RUTA);
  assert.notStrictEqual(mio, -1, 'no encuentro el <link> de Pendientes');
  assert.strictEqual(mio, links.length - 1,
    `el <link> de Pendientes debe ser el último; hay ${links.length - 1 - mio} después`);
  assert.ok(index.indexOf(RUTA) < index.indexOf('<style>'),
    'el <link> de Pendientes tiene que ir ANTES del <style>');
});

test('las veinticuatro reglas que se quedaron siguen en el index', () => {
  // Solo se comprueba que estén. Lo contrario —que no haya ninguna regla de Pendientes sin
  // anotar— se intentó y se quitó: distinguir «se queda porque perdería la pelea» de «se queda
  // porque su clase la usa alguien más» pide rehacer aquí todo el reparto de dueños, y la
  // primera versión marcaba como olvidadas reglas que están en el index con razón. Una guarda
  // que hay que desactivar a mano cada vez no vigila: estorba.
  //
  // Lo que de verdad protege es la última prueba de este archivo: impide moverlas.
  const dentro = new Set(parsear(estilo()).filter((r) => r.tipo === 'regla').map((r) => r.selector));
  const idas = SE_QUEDAN.filter((s) => !dentro.has(s));
  assert.deepStrictEqual(idas, [],
    `la lista nombra reglas que ya no están en el <style>: ${idas.join(', ')}`);
});

test('ninguna regla movida ha vuelto al <style>', () => {
  const css = fs.readFileSync(path.join(RAIZ, 'src/modules/lista-pendientes/pendientes.css'), 'utf8');
  // Solo reglas: un @media con el mismo ancho vive en los dos sitios con razón, cada uno
  // con sus propias reglas dentro.
  const fuera = new Set(parsear(css).filter((r) => r.tipo === 'regla').map((r) => r.selector));
  const repes = parsear(estilo()).filter((r) => r.tipo === 'regla')
    .map((r) => r.selector).filter((s) => fuera.has(s));
  assert.deepStrictEqual(repes, [],
    `estos selectores están en los dos sitios, y el index gana: ${repes.slice(0, 5).join(', ')}`);
});

test('el CSS del módulo solo nombra clases de Pendientes', () => {
  // Si una regla de aquí empieza a usar una clase que otro módulo o el index también usan,
  // deja de ser privada y el reparto se vuelve discutible.
  const css = fs.readFileSync(path.join(RAIZ, 'src/modules/lista-pendientes/pendientes.css'), 'utf8');
  const clases = new Set();
  for (const r of parsear(css)) {
    if (r.tipo === 'at') continue;
    for (const m of r.selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) clases.add(m[1]);
  }
  const fuentes = [];
  (function anda(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) { anda(p); continue; }
      if (!/\.(js|css)$/.test(f)) continue;
      const rel = path.relative(path.join(RAIZ, 'src'), p).replace(/\\/g, '/');
      if (rel.startsWith('modules/lista-pendientes/')) continue;
      fuentes.push({rel, texto: fs.readFileSync(p, 'utf8')});
    }
  })(path.join(RAIZ, 'src'));
  const a = index.indexOf('<style>'), b = index.indexOf('</style>', a);
  fuentes.push({rel: '(index, fuera del <style>)', texto: index.slice(0, a) + index.slice(b)});

  const intrusas = [];
  for (const c of clases) {
    const re = new RegExp(`(?:^|[\\s"'\`.=\\[>+~(,])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[\\s"'\`.:,)\\]{>+~]|$)`, 'm');
    const quien = fuentes.filter((f) => re.test(f.texto)).map((f) => f.rel);
    if (quien.length) intrusas.push(`.${c} la usa también ${quien[0]}`);
  }
  assert.deepStrictEqual(intrusas, [],
    `el CSS de Pendientes dejó de ser privado:\n  ${intrusas.slice(0, 6).join('\n  ')}`);
});

test('el módulo no se ha quedado vacío ni a medias', () => {
  const css = fs.readFileSync(path.join(RAIZ, 'src/modules/lista-pendientes/pendientes.css'), 'utf8');
  const rs = parsear(css).filter((r) => r.tipo !== 'at');
  assert.ok(rs.length > 300, `esperaba más de 300 reglas en pendientes.css, hay ${rs.length}`);
  assert.strictEqual((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length,
    'las llaves de pendientes.css no cuadran');
});

test('ninguna regla del módulo pierde una pelea que ganaba en el index', () => {
  // Esta es la guarda que faltaba cuando se hizo la tanda, y por no tenerla el botón del agente
  // salió gris en vez del azul de la marca.
  //
  // El <link> carga antes que el <style>, así que ante un empate gana el index. Dos reglas
  // empatan cuando tienen la misma especificidad, tocan la misma propiedad y pueden caer sobre
  // el mismo elemento. Lo último no se deduce del selector: .task-agente y .task-copy no se
  // parecen en nada, pero el mismo botón lleva las dos clases. Hay que mirar qué clases van
  // juntas en el código.
  const css = fs.readFileSync(path.join(RAIZ, 'src/modules/lista-pendientes/pendientes.css'), 'utf8');
  const a = index.indexOf('<style>'), b = index.indexOf('</style>', a);
  const estiloTexto = index.slice(a + 7, b);

  const juntas = new Map();
  const anota = (lista) => {
    const cs = lista.split(/\s+/).map((x) => x.trim()).filter((x) => /^-?[_a-zA-Z][\w-]*$/.test(x));
    for (const c of cs) {
      if (!juntas.has(c)) juntas.set(c, new Set());
      for (const o of cs) juntas.get(c).add(o);
    }
  };
  const textos = [index];
  (function anda(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) { anda(p); continue; }
      if (/\.(js|html)$/.test(f)) textos.push(fs.readFileSync(p, 'utf8'));
    }
  })(path.join(RAIZ, 'src'));
  for (const t of textos) {
    for (const m of t.matchAll(/class\s*=\s*["'`]([^"'`$<>]{0,200})["'`]/g)) anota(m[1]);
    for (const m of t.matchAll(/className\s*=\s*["'`]([^"'`$<>]{0,200})["'`]/g)) anota(m[1]);
    for (const m of t.matchAll(/class="([^"]*?)\$\{/g)) anota(m[1]);
    for (const m of t.matchAll(/classList\.(?:add|toggle|remove)\(([^)]{0,120})\)/g)) anota(m[1].replace(/["'`,]/g, ' '));
  }
  const coinciden = (xs, ys) => {
    for (const x of xs) { const c = juntas.get(x); if (c && ys.every((y) => c.has(y))) return true; }
    for (const y of ys) { const c = juntas.get(y); if (c && xs.every((x) => c.has(x))) return true; }
    return false;
  };
  const clasesDe = (s) => [...new Set([...s.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]))];
  const espec = (s0) => { const s = s0.replace(/::[\w-]+/g, ' ');
    return [(s.match(/#[\w-]+/g) || []).length,
      (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+(\([^)]*\))?/g) || []).length,
      (s.match(/(?:^|[\s>+~,])([a-zA-Z][\w-]*)/g) || []).length].join('-'); };
  const cola = (s) => s.replace(/\.(-?[_a-zA-Z][\w-]*)/g, '.§');
  const props = (texto, r) => new Set(texto.slice(r.ini, r.fin).replace(/^[^{]*\{/, '').replace(/\}\s*$/, '')
    .split(';').map((d) => d.split(':')[0].trim().toLowerCase()).filter((p) => /^[-a-z]+$/.test(p)));

  const mias = parsear(css).filter((r) => r.tipo === 'regla');
  const suyas = parsear(estiloTexto).filter((r) => r.tipo === 'regla');
  const choques = [];
  for (const r of mias) {
    const cr = clasesDe(r.selector), er = espec(r.selector), fr = cola(r.selector), pr = props(css, r);
    for (const o of suyas) {
      if (espec(o.selector) !== er || cola(o.selector) !== fr) continue;
      if (!coinciden(cr, clasesDe(o.selector))) continue;
      const com = [...props(estiloTexto, o)].filter((p) => pr.has(p));
      if (com.length) { choques.push(`«${r.selector}» pierde contra «${o.selector}» en ${com.join(', ')}`); break; }
    }
  }
  assert.deepStrictEqual(choques, [],
    `estas reglas del módulo las pisa el index, que carga después:\n  ${choques.slice(0, 8).join('\n  ')}`);
});
