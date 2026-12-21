// La sincronización de Pendientes no cierra la sesión de toda la Suite.
//
// Por qué existe: recoverSharedSession, que es código de sincronización de Pendientes, llamaba a
// signOutSuite por su nombre cuando Supabase daba el token por definitivamente perdido. Ahí solo
// se sabe que el token caducó; echar a la persona de la aplicación entera es cosa del marco. Era
// el cuarto puente de Pendientes, y el único que podía sacar a alguien de la Suite desde un módulo.
//
// Lo que fija esta prueba son los dos eslabones de la cadena nueva: que la recuperación avise por
// el registro en vez de nombrar a signOutSuite, y que la Suite se apunte a él. Si falta cualquiera
// de los dos, la sesión caducada deja de cerrarse o el enredo vuelve en silencio.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function cuerpo(nombre) {
  const m = html.match(new RegExp(`^( *)(?:async )?function ${nombre}\\([^]*?^\\1}`, 'm'));
  assert.ok(m, `No encuentro ${nombre} en el index.html`);
  return m[0];
}

test('recoverSharedSession no nombra a signOutSuite', () => {
  assert.ok(
    !cuerpo('recoverSharedSession').includes('signOutSuite'),
    'La sincronización de Pendientes volvió a cerrar la sesión de la Suite por su nombre',
  );
});

test('recoverSharedSession avisa por el registro', () => {
  assert.ok(
    /await panelSuite\.cerrarSesion\(\)/.test(cuerpo('recoverSharedSession')),
    'La sesión caducada ya no avisa a nadie: nadie cerrará la sesión',
  );
});

test('la Suite se apunta al registro', () => {
  assert.ok(
    /registrarCierreDeSesion\(\(\) => signOutSuite\(\)\)/.test(html),
    'Nadie se apuntó al registro: la sesión caducada quedaría abierta sin poder sincronizar',
  );
});

test('el registro se declara antes de quien se apunta', () => {
  // El registro vive en panelSuite desde la vigesimosexta tanda, y panelSuite es un const: tampoco
  // se iza. Si la llamada de registro queda por encima de la declaración, el index.html revienta al
  // cargar con un ReferenceError y ninguna prueba de texto lo vería. Ya pasó una vez con el registro
  // de la campana.
  const declara = html.indexOf('const panelSuite = {');
  const apunta = html.indexOf('registrarCierreDeSesion(() => signOutSuite())');
  assert.ok(declara !== -1 && apunta !== -1, 'Falta la declaración o el registro');
  assert.ok(
    declara < apunta,
    'El registro corre antes de declararse: el index.html no cargaría (ReferenceError)',
  );
});

test('el registro empieza sin hacer nada', () => {
  // Hasta que la Suite se apunte, una sesión caducada no debe reventar la sincronización.
  assert.ok(
    /^ {8}cerrarSesion: async \(\) => \{\},/m.test(html),
    'El valor inicial del registro ya no es una función vacía',
  );
});
