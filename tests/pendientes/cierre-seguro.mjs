// Cerrar y deshacer debe conservar el tablero completo, incluso los hitos y enlaces.
//
// Cerrar ya no pregunta con un confirm(). Preguntaba de más: el aviso que sale al cerrar trae
// «Deshacer», restaura el tablero entero y no caduca, así que la Suite pedía permiso antes Y daba
// marcha atrás después. Lo que el cuadro del navegador sí aportaba era la cuenta de tareas
// internas sin completar —que no se ve si la tarjeta está plegada—, y eso es ahora lo que esta
// prueba exige en el texto del aviso. Si alguien la quita de ahí, esta prueba se pone roja: era el
// único sitio donde esa cuenta aparecía antes de que el tablero saliera de Pendientes.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {ponerTablero} from './tablero-de-prueba.mjs';
const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
// La tanda 56 se llevó deleteTask con la pantalla del tablero. Esta prueba no vigila en qué archivo
// vive cada función —eso cambia cada tanda— sino qué hacen al cerrar y deshacer, así que las busca
// donde estén. Si una no está en ninguno de los dos, sigue fallando, que es lo que debe hacer.
const tableroP=readFileSync(new URL('../../src/modules/lista-pendientes/tablero-pantalla.js',import.meta.url),'utf8');
// La tanda 59: el ciclo de completar y restaurar vive en el módulo del histórico.
const completadas=readFileSync(new URL('../../src/modules/lista-pendientes/completadas.js',import.meta.url),'utf8');
function extract(name){
 const fuente=[html,tableroP,completadas].find(t=>t.includes(`function ${name}(`));
 assert.ok(fuente,`no encuentro ${name} en el index, tablero-pantalla.js ni completadas.js`);
 let start=fuente.indexOf(`function ${name}(`);
 if(fuente.slice(start-6,start)==='async ')start-=6;
 let i=fuente.indexOf('{',start),depth=0;
 for(;i<fuente.length;i++){if(fuente[i]==='{')depth++;else if(fuente[i]==='}'&&--depth===0)break;}
 return fuente.slice(start,i+1);
}
const original=['Nexus','Jorge Luis','2026-11-25','En proceso','Alta','2026-11-21','nexus-id','2026-11-01T00:00:00Z',null,[{id:'internal',title:'Preparar lanzamiento',status:'Pendiente',links:[{id:'doc',url:'https://example.com'}],checklist:[{id:'step',title:'Validar',done:true}]}],'#2563eb',2,null,123,'proyectos',{id:'list-1',title:'Lanzamientos'}];
const clone=x=>JSON.parse(JSON.stringify(x));
function setup(){
 const tombstones={},alerts=[],saves=[],queries=[];let serial=0;
 const c={console,Set,Date,JSON,Array,Number,String,Boolean,Math,
 tasks:[clone(original)],completedTasks:[],closingTaskIds:new Set(),restoringTaskKeys:new Set(),cierreTarea:{ultimaTarea:'',aviso:''},collapsedSubtaskIds:new Set(),
 taskTimer:{elapsedById:{'nexus-id':47},durationById:{},presetById:{},dailyById:{'nexus-id':{'2026-11-21':{jorge:47}}}},
 editingState:{},state:{},TASK_UPDATED_AT_INDEX:13,TASK_MANUAL_ORDER_INDEX:11,SHARED_PENDING_BACKUP_TABLE:'lr_suite_pending_backups',SHARED_PENDING_APP_ID:'lr-suite-pending',
 window:{confirm:()=>false,alert:m=>alerts.push(m)},
 findPendingTaskById:id=>({task:c.tasks.find(t=>t[6]===id)}),pendingSubtasks:t=>t[9]||[],normalizeText:x=>String(x).toLowerCase(),taskId:t=>t[6],
 activeTimerEntry:()=>null,currentSuiteUserName:()=> 'Jorge Luis',suitePersonKey:x=>x,elapsedSecondsForTask:id=>c.taskTimer.elapsedById[id]||0,
 generatedTaskId:()=>`new-${++serial}`,taskCreatedAt:t=>t[7],subtasksDoneByUserMap:()=>({}),taskTombstones:()=>tombstones,
 mergeCompletedTaskHistory:(...lists)=>lists.flat(),saveTimerState:()=>{},saveTaskState:x=>saves.push(x),tasksModule:()=>{},archiveCompletedTask:async()=>true,
 completedTaskKey:r=>r.completedRecordId,tumbaDeCompletada:r=>`completed:${r.completedRecordId}`,nextTaskStamp:()=>999,topTaskManualOrder:()=>0,
 localMonthKey:x=>String(x).slice(0,7),refreshPendingSurfaces:()=>{},ensureSharedPendingConnection:async()=>true,
 sincro:{cliente:{from(table){queries.push(['from',table]);return this;},select(x){queries.push(['select',x]);return this;},eq(...a){queries.push(['eq',...a]);return this;},contains(...a){queries.push(['contains',...a]);return this;},lte(...a){queries.push(['lte',...a]);return this;},order(...a){queries.push(['order',...a]);return this;},async limit(n){queries.push(['limit',n]);return {data:[{tasks:[clone(original)]}],error:null};}}}
 };
 vm.createContext(c);

 ponerTablero(c);vm.runInContext(['completeTask','deleteTask','moveTaskToCompleted','completedTaskSnapshot','restoreCompletedTask'].map(extract).join('\n'),c);
 return {c,alerts,saves,queries};
}
let {c,alerts,saves}=setup();
// Dos clics seguidos en la papelera no cierran dos veces: mientras uno está en vuelo, el otro no
// toca nada ni guarda nada. Es la guarda que quedó cuando se fue el confirm().
c.closingTaskIds.add('nexus-id');
assert.equal(c.completeTask('nexus-id'),false);assert.deepEqual(clone(c.tasks),[original]);assert.equal(saves.length,0);assert.equal(c.taskTimer.elapsedById['nexus-id'],47);
c.closingTaskIds.delete('nexus-id');
assert.equal(c.completeTask('nexus-id'),true);assert.equal(c.tasks.length,0);assert.equal(c.completedTasks.length,1);
// La cuenta que antes decía el cuadro del navegador, ahora en el aviso que trae el «Deshacer».
assert.match(c.cierreTarea.aviso,/Nexus/);assert.match(c.cierreTarea.aviso,/1 tarea interna, 1 sin completar/);assert.match(c.cierreTarea.aviso,/se terminó/);
const record=c.completedTasks[0];assert.deepEqual(clone(record.taskSnapshot),original);assert.equal(record.totalSeconds,47);
const key=record.completedRecordId;
await Promise.all([c.restoreCompletedTask(key),c.restoreCompletedTask(key)]);
assert.equal(c.tasks.length,1,'double restore does not duplicate');assert.equal(c.completedTasks.length,0);
assert.deepEqual(clone(c.tasks[0][9]),original[9]);assert.deepEqual(clone(c.tasks[0][15]),original[15]);assert.equal(c.tasks[0][14],'proyectos');
assert.notEqual(c.tasks[0][6],original[6]);assert.equal(c.tasks[0][3],'Pendiente');assert.equal(c.taskTimer.elapsedById[c.tasks[0][6]],47);
assert.deepEqual(clone(c.taskTimer.dailyById[c.tasks[0][6]]),{'2026-11-21':{jorge:47}});assert.equal(c.taskTombstones()[`completed:${key}`].action,'regresada');assert.deepEqual(clone(record.taskSnapshot),original,'restore must not mutate the archive');
let ctx=setup();c=ctx.c;c.tasks=[];c.completedTasks=[{id:'nexus-id',title:'Nexus',completedRecordId:'old',completedAt:'2026-11-21T15:00:00Z'}];
await c.restoreCompletedTask('old');assert.deepEqual(clone(c.tasks[0][9]),original[9]);assert(ctx.queries.some(x=>x[0]==='contains'&&JSON.stringify(x[2])==='[["nexus-id"]]'));
assert(ctx.queries.some(x=>x[0]==='lte'&&x[1]==='created_at'&&x[2]==='2026-11-21T15:00:00Z'));
ctx=setup();c=ctx.c;c.tasks=[];c.completedTasks=[{id:'missing',title:'Nexus',completedRecordId:'old',completedAt:'2026-11-21T15:00:00Z'}];
assert.equal(await c.restoreCompletedTask('old'),false);assert.equal(c.tasks.length,0);assert.equal(c.completedTasks.length,1);assert.equal(ctx.saves.length,0);assert.match(ctx.alerts[0],/no se restauró una copia vacía/);
ctx=setup();c=ctx.c;assert.equal(c.deleteTask('de-otro-tablero'),false);assert.equal(c.tasks.length,1,'cerró un pendiente que no era el pedido');
assert.equal(c.deleteTask('nexus-id'),true);assert.equal(c.completedTasks[0].action,'eliminada');assert.deepEqual(clone(c.completedTasks[0].taskSnapshot),original);
assert.match(c.cierreTarea.aviso,/se eliminó/,'eliminar y terminar tienen que decirse distinto en el aviso');
assert.match(extract('openTaskBadgeSelect'),/completeTask\(idDeLaTarea\)/);
console.log('PASS cierre seguro: doble cierre, la cuenta en el aviso, snapshot completo, deshacer sin duplicados, recuperación antigua por id y fallo sin pérdida.');

// A stale Undo notice must explain a remote restore instead of failing silently.
ctx=setup();c=ctx.c;c.cierreTarea.ultimaTarea='missing';
assert.equal(await c.restoreCompletedTask('missing'),false);
assert.equal(c.cierreTarea.ultimaTarea,'');assert.match(c.cierreTarea.aviso,/ya no está en el historial/);

// The module handles history/undo before closing list menus and redrawing buttons.
class ClickTarget {
  constructor(button,selector){this.button=button;this.selector=selector;}
  closest(selector){return selector===this.selector?this.button:null;}
}
const actions=[];
const clicks={Element:ClickTarget,openPendingListMenuId:'open-list',
 document:{querySelectorAll:()=>[{remove:()=>actions.push('menu-removed')}]},
 openCompletedTaskHistory:()=>actions.push('history'),
 restorePendingTaskFromButton:(button,key)=>actions.push(`undo:${key}`)};
vm.createContext(clicks);

ponerTablero(clicks);vm.runInContext(extract('handleTaskModuleClick'),clicks);
for(const [selector,button,expected] of [
 ['[data-open-completed-history]',{},'history'],
 ['[data-undo-completed-task]',{dataset:{undoCompletedTask:'archived-id'}},'undo:archived-id']
]){
 actions.length=0;clicks.dialogoListas={abierto:false,borradorNombre:'',borradorIds:new Set(),menuAbiertoId:'open-list',borrarArmadoId:''};
 const stopped=[];
 clicks.handleTaskModuleClick({target:new ClickTarget(button,selector),preventDefault:()=>stopped.push('default'),stopPropagation:()=>stopped.push('bubble'),stopImmediatePropagation:()=>stopped.push('immediate')});
 assert.equal(clicks.dialogoListas.menuAbiertoId,'');assert.deepEqual(actions,['menu-removed',expected]);
 assert.deepEqual(stopped,['default','bubble','immediate']);
}
console.log('PASS avisos: acciones delegadas antes del redibujo y respuesta explícita para Deshacer obsoleto.');
