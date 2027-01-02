// Que ninguna llamada a la capa de datos se quede sin cliente.
//
// Esta prueba existe por una razón incómoda: en este repositorio **no hay Deno ni comprobación de
// tipos**, así que si alguien añade mañana un `marcarConversacion(waId, …)` sin el cliente, nada se
// queja. En el mejor caso es un error en producción; en el peor, una escritura con el tenant por
// defecto —el cliente cero— desde la conversación de otro cliente. Eso no se ve: se filtra.
//
// Lo que hace es leer el código de las Edge Functions, buscar cada llamada a las funciones de
// `_shared/datos.ts` y comprobar que el primer argumento es un cliente. Es una comprobación de
// texto, no un compilador, pero cubre exactamente el descuido que puede pasar.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Las funciones de datos.ts que llevan el cliente delante.
const CON_CLIENTE = [
  'leerConfig', 'leerEstandares', 'leerConocimiento', 'leerCriterios', 'abrirConversacion',
  'guardarMensajeCliente', 'guardarMensajePropio', 'historial', 'marcarConversacion',
  'anotarRevision', 'claveAcrm', 'asegurarLeadAcrm', 'anotarDelEquipoEnAcrm', 'leerLead', 'leerCitaVigente',
  'anotarEnAcrm',
  // Y el envío, que es la otra mitad: escribir desde el número equivocado es tan grave como
  // guardar en el cliente equivocado, y además lo ve el cliente final.
  'enviarTexto', 'enviarMedia', 'enviarPlantilla', 'subirMediaAMeta', 'descargarMediaBytes',
];

// Lo que vale como cliente en el primer argumento: la variable que viaja por la función, o
// pedírselo a clienteCero() en el sitio.
const ES_CLIENTE = /^(cliente|cli)\b|^await\s+clienteCero\(\)/;

const ARCHIVOS = [
  'whatsapp/index.ts',
  'agenda-panel/index.ts',
  'agenda-seguimiento/index.ts',
  'agente-demo/index.ts',
];

const problemas = [];
let revisadas = 0;

for (const nombre of ARCHIVOS) {
  const ruta = '../../supabase/functions/' + nombre;
  const codigo = readFileSync(new URL(ruta, import.meta.url), 'utf8');
  const lineas = codigo.split('\n');

  for (const fn of CON_CLIENTE) {
    // La llamada, no la importación ni la definición. El `[^.\w]` de delante evita que
    // `historial(` cace a `miHistorial(`.
    const re = new RegExp('(^|[^.\\w])' + fn + '\\s*\\(', 'g');
    let m;
    while ((m = re.exec(codigo)) !== null) {
      const abre = m.index + m[0].length;
      // Lo que viene después del paréntesis, saltándose espacios y saltos de línea: el primer
      // argumento se escribe a veces en la línea siguiente.
      const resto = codigo.slice(abre).replace(/^[\s\n]+/, '');
      // Una llamada sin argumentos es siempre un error aquí: todas llevan cliente.
      revisadas += 1;
      if (!ES_CLIENTE.test(resto)) {
        const linea = codigo.slice(0, m.index).split('\n').length;
        problemas.push(
          `${nombre}:${linea}  ${fn}(…) sin cliente → «${resto.slice(0, 40).split('\n')[0]}»\n` +
          `    ${(lineas[linea - 1] || '').trim()}`);
      }
    }
  }
}

assert.ok(revisadas > 40,
  `se esperaban decenas de llamadas que revisar y se encontraron ${revisadas}: ` +
  'si la capa de datos cambió de nombres, esta prueba dejó de vigilar nada');

assert.deepEqual(problemas, [],
  'hay llamadas a la capa de datos sin cliente, y escribirían al cliente por defecto:\n' +
  problemas.join('\n'));

// Y la otra mitad: que datos.ts no se haya dejado una consulta sin filtrar por cliente. Si alguna
// de estas tablas se lee o escribe sin tenant_id, el filtro lo pone la base por defecto —el cliente
// cero— y el dato acaba en el sitio equivocado.
const datos = readFileSync(new URL('../../supabase/functions/_shared/datos.ts', import.meta.url), 'utf8');
assert.equal(datos.includes('"lr-suite-agenda"'), false,
  'datos.ts ya no debe filtrar por app_id: la configuración y los estándares son por tenant_id');
for (const tabla of ['lr_suite_agenda_config', 'lr_suite_agenda_estandares',
  'lr_suite_agenda_conocimiento', 'lr_suite_agenda_criterio']) {
  const trozo = datos.slice(datos.indexOf(`"${tabla}"`));
  assert.ok(/\.eq\("tenant_id", cliente\.tenantId\)/.test(trozo.slice(0, 400)),
    `la lectura de ${tabla} tiene que filtrar por tenant_id`);
}

// Lo que escribe lleva el cliente dentro, no solo en el filtro.
for (const insercion of ['lr_suite_agenda_mensajes', 'lr_suite_agenda_revisiones']) {
  const trozo = datos.slice(datos.indexOf(`"${insercion}"`));
  assert.ok(/tenant_id: cliente\.tenantId/.test(trozo.slice(0, 400)),
    `lo que se inserta en ${insercion} tiene que llevar tenant_id`);
}

// ── Y el error que ya cometí una vez ───────────────────────────────────────
// Al pasar el envío a por cliente, un reemplazo global me dejó un `cliente.token` dentro de
// crearPlantilla(), que no recibe cliente. Eso no lo ve nadie —no hay comprobación de tipos— y
// habría reventado la primera vez que alguien creara una plantilla desde el panel. Esto lo caza:
// cada uso de `cliente.` tiene que estar dentro de una función que lo reciba.
for (const modulo of ['whatsapp.ts', 'datos.ts', 'cliente.ts']) {
  const codigo = readFileSync(
    new URL('../../supabase/functions/_shared/' + modulo, import.meta.url), 'utf8');
  // Se parte por declaración de función de primer nivel, que es como está escrito este código.
  const trozos = codigo.split(/\n(?=(?:export )?(?:async )?function |(?:export )?const \w+ = )/);
  const sueltos = [];
  for (const trozo of trozos) {
    const cabecera = trozo.split('\n').slice(0, 12).join('\n');
    const recibe = /cliente\s*:\s*Cliente|\(ctx: Contexto\)|cliente = await clienteCero\(\)|const cliente\b/
      .test(cabecera) || /const cliente\b|cliente\s*:\s*Cliente/.test(trozo);
    // El propio cliente.ts define el tipo y devuelve objetos: ahí `cliente` no es una variable.
    const usa = /\bcliente\.(tenantId|phoneNumberId|token)\b/.test(trozo);
    if (usa && !recibe) {
      sueltos.push(`${modulo}: ${trozo.split('\n')[0].slice(0, 90)}`);
    }
  }
  assert.deepEqual(sueltos, [],
    `usa cliente.* sin recibirlo, y eso revienta en cuanto se ejecute:\n${sueltos.join('\n')}`);
}

console.log(`PASS: ${revisadas} llamadas a la capa de datos, todas con su cliente; datos.ts filtra ` +
  'por tenant_id y no por app_id, lo que inserta lleva el cliente dentro, y ninguna función usa ' +
  'cliente.* sin recibirlo.');
