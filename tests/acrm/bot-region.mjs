// El webhook se atiende junto a la base, sin bucles y sin perder mensajes si la otra región falla.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {reenviarARegion} from '../../supabase/functions/_shared/region.mjs';

const llamadas = [];
const pedir = async (url, opciones) => { llamadas.push([url, opciones]); return {status: 200}; };
const base = {cuerpo: '{}', firma: 'sha256=x', regionActual: 'us-east-1', base: 'https://ejemplo.test', pedir};

assert.equal((await reenviarARegion(base)).status, 200);
assert.match(llamadas[0][0], /forceFunctionRegion=sa-east-1$/);
assert.equal(llamadas[0][1].headers['x-region'], 'sa-east-1');
assert.equal(llamadas[0][1].headers['x-hub-signature-256'], 'sha256=x');
for (const caso of [{regionActual: 'sa-east-1'}, {yaReenviado: true}, {regionDeseada: 'off'}, {regionActual: ''}]) {
  assert.equal(await reenviarARegion({...base, ...caso}), null);
}
assert.equal(llamadas.length, 1);
assert.equal(await reenviarARegion({...base, pedir: async () => ({status: 503})}), null);
assert.equal(await reenviarARegion({...base, pedir: async () => { throw new Error('sin red'); }}), null);

const webhook = readFileSync(new URL('../../supabase/functions/whatsapp/index.ts', import.meta.url), 'utf8');
assert.ok(webhook.indexOf('firmaValida(cuerpo') < webhook.indexOf('await reenviarARegion('), 'primero la firma');
console.log('✓ región: el mensaje se atiende junto a la base');
