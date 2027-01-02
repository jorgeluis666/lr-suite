// Los agentes de IA y la etapa «No interesado». La etapa entró en la base y en la pantalla con la
// migración 20261229230000, pero quien la propone casi siempre es el agente del CRM.
//
// Lo que se puede romper sin ruido:
//   · Que la función acepte la etapa y la pantalla la rechace: el agente propone, la persona
//     aprueba y no pasa nada. Las dos listas tienen que ser la misma.
//   · Que se cuele «contactado» o «respondio» a mano, que los mueven los mensajes.
//   · Que el rótulo de la propuesta salga con la clave cruda («no_interesado») en vez del texto.
//   · Que la ficha siga ofreciendo solo las seis etapas viejas.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
const pantalla = leer('../../src/modules/prospeccion/pantalla.js');
const agente = leer('../../supabase/functions/acrm-agente/index.ts');
const ficha = leer('../../supabase/functions/acrm-ficha/index.ts');

// El panel vive con dos espacios de sangría: la función entera va de «  async function x(» a la
// primera línea que es exactamente «  }».
function fuente(nombre) {
  const inicio = pantalla.indexOf('  async function ' + nombre + '(');
  assert.ok(inicio >= 0, `no se encontró ${nombre}`);
  const fin = pantalla.indexOf('\n  }', inicio);
  assert.ok(fin > inicio, `no se encontró el final de ${nombre}`);
  return pantalla.slice(inicio, fin + 4);
}
const ejecutar = fuente('acrmAgenteEjecutar');
const etapasTexto = pantalla.match(/const ACRM_AGENTE_ETAPAS = \{[\s\S]*?\};/);
assert.ok(etapasTexto, 'no se encontró ACRM_AGENTE_ETAPAS');

// ── Las dos listas son la misma ──────────────────────────────────────────
const deLaPantalla = ejecutar.match(/if \(!\[([^\]]*)\]\.includes\(etapa\)\)/);
assert.ok(deLaPantalla, 'no se encontró la validación de etapa del agente en la pantalla');
const deLaFuncion = agente.match(/etapa: \{ type: "string", enum: \[([^\]]*)\] \}/);
assert.ok(deLaFuncion, 'no se encontró el enum de etapa de mover_etapa');
const claves = (txt) => txt.split(',').map((t) => t.trim().replace(/"/g, '')).filter(Boolean).sort();
assert.deepEqual(
  claves(deLaPantalla[1]),
  claves(deLaFuncion[1]),
  'mover_etapa y la pantalla admiten etapas distintas: lo que una acepte y la otra rechace nunca se aplica'
);
assert.ok(claves(deLaFuncion[1]).includes('no_interesado'), 'el agente tiene que poder marcar «No interesado»');
for (const quieta of ['nuevo', 'contactado', 'respondio']) {
  assert.ok(!claves(deLaFuncion[1]).includes(quieta), `${quieta} lo mueven los mensajes, no el agente`);
}

// ── La pantalla ejecuta la propuesta ─────────────────────────────────────
const hechas = [];
const foto = {
  abierto: true,
  cargado: true,
  acciones: [{captura: 'li:uno', nombre: 'Persona Uno', etapa_version: 3}],
  leads: []
};
const c = vm.createContext({
  window: {
    LRACRM: {
      snapshot: () => foto,
      agentRun: async (operacion, datos, nota) => {
        hechas.push({operacion, datos, nota});
        return {ok: true, nota};
      }
    }
  },
  acrmAgenteFoto: () => foto,
  agenteLimpio: (t, n) => String(t ?? '').trim().slice(0, n)
});
vm.runInContext(etapasTexto[0] + ';' + ejecutar, c);
const mover = (entrada) => vm.runInContext('acrmAgenteEjecutar("mover_etapa", ' + JSON.stringify(entrada) + ')', c);

const r = await mover({captura: 'li:uno', etapa: 'no_interesado', nota: 'Dijo que no está buscando esto'});
assert.equal(r.ok, true, 'la pantalla tiene que dejar pasar «no_interesado»');
assert.equal(hechas.length, 1);
assert.equal(hechas[0].operacion, 'etapa');
assert.equal(hechas[0].datos.etapa, 'no_interesado');
assert.equal(hechas[0].datos.version, 3, 'va con la versión de la fila, para no pisar otro cambio');
assert.equal(hechas[0].datos.nota, 'Dijo que no está buscando esto');
assert.equal(hechas[0].nota, 'Persona Uno queda como no interesado.', 'el rótulo usa el texto, no la clave');

// Una cotización y un monto siguen viajando igual.
await mover({captura: 'li:uno', etapa: 'cotizado', cotizacion: 'COT-1', monto: 900});
assert.deepEqual(
  [hechas[1].datos.etapa, hechas[1].datos.cotizacion, hechas[1].datos.monto],
  ['cotizado', 'COT-1', 900]
);

// ── Lo que sigue estando cerrado ─────────────────────────────────────────
for (const quieta of ['contactado', 'respondio', 'cualquier_cosa']) {
  const no = await mover({captura: 'li:uno', etapa: quieta});
  assert.equal(no.ok, false, `${quieta} no se marca a mano`);
  assert.match(no.motivo, /no interesado, cotizado, ganado o perdido/);
}
assert.equal(hechas.length, 2, 'una etapa rechazada no toca la base');

// Y la captura sigue teniendo que estar delante de la persona.
const fuera = await mover({captura: 'li:dos', etapa: 'no_interesado'});
assert.equal(fuera.ok, false);
assert.match(fuera.motivo, /no está en la cola/);

// ── El agente de la ficha también la ofrece ──────────────────────────────
const proponer = ficha.slice(ficha.indexOf('name: "proponer_cambio"'), ficha.indexOf('name: "registrar_contacto"'));
assert.ok(proponer.includes('no_interesado'), 'proponer_cambio tiene que ofrecer «no_interesado»');
assert.match(proponer, /no_interesado[\s\S]{0,400}volver a[\s\S]{0,40}respondio/, 'y decir que puede volver a «Respondió»');

// Y su prompt no puede decir lo contrario que su herramienta: quien dice que no va a «No
// interesado», nunca a «Perdido», que sumaría una venta caída que no existió.
const i = ficha.indexOf('si dijo que no');
assert.ok(i > 0, 'no se encontró la regla del hilo en el prompt de la ficha');
const regla = ficha.slice(i, ficha.indexOf('\n', i));
assert.ok(regla.includes('«no interesado»'), 'a quien dice que no se le propone «no interesado»: ' + regla);
const perdido = regla.indexOf('«perdido»');
assert.ok(perdido === -1 || perdido > regla.indexOf('«no interesado»'), 'y «perdido» no va primero: ' + regla);

console.log('PASS agente-no-interesado: la función y la pantalla admiten lo mismo, la propuesta se aplica y la ficha la ofrece.');
