const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
// La tanda 55 se llevó agentesEscribir al módulo, con el resto de lo que carga y guarda. Esta
// prueba lee de donde viva la función, no de donde vivía: el index ya no la tiene.
// Antes cortaba hasta «// ── La lista», que se fue a agentes-pantalla.js con el resto del dibujo
// y dejaba el trozo abierto hasta el final del archivo: «Unexpected token '<'», el HTML de
// después. Ahora se corta la función por su propio cuerpo, que es lo que esta prueba quiere.
const html = fs.readFileSync(require('node:path').join(
 __dirname,'..','src','modules','lista-pendientes','agentes-pantalla.js'),'utf8');
const cuerpo = html.match(/^( *)async function agentesEscribir\([^]*?^\1}/m);
assert.ok(cuerpo, 'no encuentro agentesEscribir en agentes-pantalla.js');
const start = cuerpo.index;
const end = start + cuerpo[0].length;
function context() {
 // La pantalla guarda su estado en un objeto, igual que en el index: ocupado y aviso son suyos.
 const state = {panelAgentes:{ocupado:'',aviso:''},field:'claude-sonnet-5-5',
  ensureSharedPendingClient:()=>({}),render(){state.field='';},
  agentesCargarFicha:async()=>{},agentesCargar:async()=>{},
  agentesMotivo:()=> 'No se pudo guardar'};
 vm.createContext(state);vm.runInContext(html.slice(start,end),state);return state;
}
test('agent save reads edited model before rerender and blocks duplicate submission',async()=>{
 const c=context(); let sent,finish,calls=0;
 const first=c.agentesEscribir('alta',()=>{calls++;sent=c.field;return new Promise(r=>finish=r);},'Guardado');
 await c.agentesEscribir('alta',()=>{calls++;return Promise.resolve({});},'Duplicado');
 assert.equal(sent,'claude-sonnet-5-5');assert.equal(c.field,'');assert.equal(calls,1);
 finish({});await first;assert.equal(c.panelAgentes.aviso,'Guardado');assert.equal(c.panelAgentes.ocupado,'');
});
test('agent save reports transport failure and releases busy state',async()=>{
 const c=context();await c.agentesEscribir('ficha',async()=>{throw Error('network');},'Guardado');
 assert.equal(c.panelAgentes.aviso,'No se pudo guardar');assert.equal(c.panelAgentes.ocupado,'');
});
