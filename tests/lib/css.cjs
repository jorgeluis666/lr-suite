// Parser de CSS por caracteres: respeta comillas, paréntesis y comentarios, y cuenta las llaves
// de verdad. Un parseo por líneas o por regex no vale aquí: hay reglas escritas varias en la
// misma línea, y un `content: "}"` dentro de un cuerpo engaña a cualquier contador ingenuo.
//
// Devuelve, por regla: su selector, su tipo, sus líneas (a, b) y sus offsets (ini, fin). Los
// offsets son lo único seguro para mover una regla, por lo de las líneas compartidas.
const fs = require('fs');
function parsear(css) {
  const reglas = [];
  let i = 0, n = css.length;
  const linea = (p) => css.slice(0, p).split('\n').length - 1;   // 0-based
  function saltarRuido() {
    for (;;) {
      if (css.startsWith('/*', i)) { const f = css.indexOf('*/', i + 2); i = f < 0 ? n : f + 2; continue; }
      if (/\s/.test(css[i])) { i += 1; continue; }
      return;
    }
  }
  function leerHasta(cortes, dentro) {
    // avanza respetando comillas, paréntesis y comentarios
    let par = 0;
    while (i < n) {
      const c = css[i];
      if (css.startsWith('/*', i)) { const f = css.indexOf('*/', i + 2); i = f < 0 ? n : f + 2; continue; }
      if (c === '"' || c === "'") { const q = c; i += 1; while (i < n && css[i] !== q) { if (css[i] === '\\') i += 1; i += 1; } i += 1; continue; }
      if (c === '(') { par += 1; i += 1; continue; }
      if (c === ')') { par -= 1; i += 1; continue; }
      if (!par && cortes.includes(c)) return c;
      i += 1;
    }
    return null;
  }
  function bloque(nivel, padre) {
    for (;;) {
      saltarRuido();
      if (i >= n) return;
      if (css[i] === '}') { i += 1; return; }
      const inicio = i;
      const corte = leerHasta(['{', '}', ';'], true);
      if (corte === null) return;
      const cabeza = css.slice(inicio, i).trim().replace(/\s+/g, ' ');
      if (corte === ';') { i += 1; continue; }                       // @import, @charset…
      if (corte === '}') { i += 1; return; }
      i += 1;                                                        // nos comemos la {
      const esAt = /^@/.test(cabeza);
      const conHijos = esAt && /^@(media|supports|container|layer|scope)\b/.test(cabeza);
      const l0 = linea(inicio);
      if (conHijos) {
        bloque(nivel + 1, cabeza);
        reglas.push({tipo: 'at', selector: cabeza, a: l0, b: linea(i - 1), ini: inicio, fin: i, padre, nivel});
      } else {
        // regla normal o at-rule sin hijos (@keyframes, @font-face): cuerpo plano, pero
        // @keyframes lleva sub-bloques, así que contamos llaves
        let prof = 1;
        while (i < n && prof > 0) {
          const c = leerHasta(['{', '}'], true);
          if (c === null) break;
          prof += c === '{' ? 1 : -1;
          i += 1;
        }
        reglas.push({tipo: esAt ? 'at-plano' : 'regla', selector: cabeza, a: l0, b: linea(i - 1), ini: inicio, fin: i, padre, nivel});
      }
    }
  }
  bloque(0, null);
  return reglas;
}
module.exports = {parsear};

