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
  ".agente-burbuja:focus-visible",  // «.agente-burbuja:focus-visible» pierde contra «.agente-burbuja:hover» en box-shadow
  ".agente-burbuja:hover",  // «.agente-burbuja:hover» pierde contra «.agente-burbuja.tono-gasto» en background
  // Las cinco de Agentes IA salieron en la tanda 76. Cuatro bajaron a agentes.css con la otra
  // clase del elemento en el selector, así que ya no dependen del orden y ganan por peso; se midió
  // antes que ninguna propiedad cambiara de dueño. La quinta, «.agentes-cola-rotulo», no bajó:
  // pedía el mismo «margin: 0» que «.small» ya le pone, así que se borró.
  // «.agentes-config .agentes-wa-filtro» se quedaba porque perdía contra «.agentes-config
  // .panel-head», que seguía en el <style>. En la tanda 75 las dos se fueron juntas a
  // agentes.css, en el mismo orden, así que la de abajo sigue ganando y el motivo desapareció.
  ".category-task-form",  // «.category-task-form» pierde contra «.category-task-form» en grid-template-columns
  ".pending-icon.agent",  // «.pending-icon.agent» pierde contra «.pending-icon.ok» en color
  ".pending-icon:hover",  // «.pending-icon:hover» pierde contra «.pending-icon.ok» en background
  ".pending-list-menu-item:hover",  // «.pending-list-menu-item:hover» pierde contra «.acrm-wa-item.nueva» en background
  ".pending-list-option:hover",  // «.pending-list-option:hover» pierde contra «.pending-list-option.checked» en border-color
  ".pending-sync-top-message",  // «.pending-sync-top-message» pierde contra «.pending-sync-message» en margin, color
  ".task-agente",  // «.task-agente» pierde contra «.task-copy» en color, opacity
  ".task-agente:hover",  // «.task-agente:hover» pierde contra «.task-copy:hover» en background, color
  ".task-list-send.has-list",  // «.task-list-send.has-list» pierde contra «.task-copy:hover» en color, opacity
  ".task-order-controls .critical-step-badge",  // «.task-order-controls .critical-step-badge» pierde contra «.task-module .task-order-controls» en width
  ".task-subtask-checklist-count:hover, .task-subtask-checklist-count:focus-visible",  // «.task-subtask-checklist-count:hover» pierde contra «.task-subtask-checklist-count.complete» en border-color
  ".task-subtask-checklist-form .form-field-error",  // «.task-subtask-checklist-form .form-field-error» pierde contra «.task-subtask-checklist-form .btn» en flex
  ".task-subtask-checklist-toggle:hover",  // «.task-subtask-checklist-toggle:hover» pierde contra «.task-subtask-checklist-toggle.has-items» en border-color, color
  ".task-subtask-daily-tag",  // «.task-subtask-daily-tag» pierde contra «.task-subtask-daily-tag» en font-weight
  ".task-subtask-date input[type=\"time\"]",  // «.task-subtask-date input[type="time"]» pierde contra «.task-subtask-form .task-subtask-date input» en min-width
  ".task-subtask-delete, .task-subtask-done",  // «.task-subtask-delete» pierde contra «.btn» en height, padding
  ".task-subtask-followup-add:hover",  // «.task-subtask-followup-add:hover» pierde contra «.task-subtask-followup-add.open» en border-color, color
  ".task-subtask-followup-form .form-field-error",  // «.task-subtask-followup-form .form-field-error» pierde contra «.task-subtask-followup-form .btn» en flex
  ".task-subtask-form .task-subtask-date input",  // «.task-subtask-form .task-subtask-date input» pierde contra «.task-module .task-subtask-form input» en height
  ".task-subtask-form input[name=\"title\"]",  // «.task-subtask-form input[name="title"]» pierde contra «.task-subtask-form .task-subtask-date input» en min-width
  ".task-subtask-link-add:hover",  // «.task-subtask-link-add:hover» pierde contra «.task-subtask-link-add.has-links» en border-color, color
  ".task-subtask-link-form .form-field-error",  // «.task-subtask-link-form .form-field-error» pierde contra «.task-subtask-link-form .btn» en flex
  ".task-subtask-progress-toggle:hover",  // «.task-subtask-progress-toggle:hover» pierde contra «.task-subtask-progress-toggle.has-progress» en border-color, color
  ".task-subtask-sync-select",  // «.task-subtask-sync-select» pierde contra «.badge-select» en height, min-width
  ".task-subtask-sync-tag",  // «.task-subtask-sync-tag» pierde contra «.task-subtask-sync-tag» en font-weight
  ".task-subtask-title[data-editable-subtask]:hover",  // «.task-subtask-title[data-editable-subtask]:hover» pierde contra «.task-subtask-item .task-subtask-title[contenteditable="true"]» en border-color, background
  ".task-title-field",  // «.task-title-field» pierde contra «.form-field» en min-width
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

test('las veintinueve reglas que se quedaron siguen en el index', () => {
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
  // El SUJETO de un selector es el elemento al que de verdad le cae el estilo: lo que va despues del
  // ultimo combinador. En «.task-subtask-item:hover .task-subtask-sync-toggle» el sujeto es el boton,
  // no la fila; la fila solo es la condicion. Hace falta porque dos selectores que comparten una clase
  // pueden hablar de elementos distintos, y entonces no pelean por nada: uno pone opacidad a la fila
  // mientras se arrastra y el otro al boton de dentro. Sin esto, la tanda 80 no podia bajar el
  // «@media (hover: hover)» de las subtareas a la hoja sin un aviso que no era cierto.
  const sujeto = (s) => s.split(/[\s>+~]+/).filter(Boolean).pop() || s;
  const espec = (s0) => { const s = s0.replace(/::[\w-]+/g, ' ');
    return [(s.match(/#[\w-]+/g) || []).length,
      (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+(\([^)]*\))?/g) || []).length,
      (s.match(/(?:^|[\s>+~,])([a-zA-Z][\w-]*)/g) || []).length].join('-'); };
  const cola = (s) => s.replace(/\.(-?[_a-zA-Z][\w-]*)/g, '.§').replace(/:(?!:)[\w-]+(\([^)]*\))?/g, ':¶');
  const props = (texto, r) => new Set(texto.slice(r.ini, r.fin).replace(/^[^{]*\{/, '').replace(/\}\s*$/, '')
    .split(';').map((d) => d.split(':')[0].trim().toLowerCase()).filter((p) => /^[-a-z]+$/.test(p)));

  // Por partes: una regla puede llevar varios selectores, y medir la especificidad de la cadena
  // entera da un número que no es de nadie. Por eso se escapó el foco de los contadores de lista
  // terminados: «.x:hover, .x:focus-visible» salía 0-4-0 y no empataba con «.x.complete».
  const partes = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
  const mias = parsear(css).filter((r) => r.tipo === 'regla');
  const suyas = parsear(estiloTexto).filter((r) => r.tipo === 'regla');
  const choques = [];
  for (const r of mias) {
    const pr = props(css, r);
    let hecho = false;
    for (const pa of partes(r.selector)) {
      const ca = clasesDe(pa), ea = espec(pa), fa = cola(pa);
      for (const o of suyas) {
        for (const pb of partes(o.selector)) {
          if (espec(pb) !== ea) continue;
          const cb = clasesDe(pb);
          const mismaForma = cola(pb) === fa || cola(pb).replace(/:¶/g, '.§') === fa.replace(/:¶/g, '.§');
          // La clase que comparten tiene que caer sobre el MISMO elemento, o sea estar en el sujeto de los
          // dos. Compartirla en un ancestro no enfrenta a nadie.
          const sa = clasesDe(sujeto(pa)), sb = clasesDe(sujeto(pb));
          if (!sa.some((x) => sb.includes(x)) && !(mismaForma && coinciden(ca, cb))) continue;
          const com = [...props(estiloTexto, o)].filter((p) => pr.has(p));
          if (com.length) { choques.push(`«${pa}» pierde contra «${pb}» en ${com.join(', ')}`); hecho = true; break; }
        }
        if (hecho) break;
      }
      if (hecho) break;
    }
  }
  assert.deepStrictEqual(choques, [],
    `estas reglas del módulo las pisa el index, que carga después:\n  ${choques.slice(0, 8).join('\n  ')}`);
});
