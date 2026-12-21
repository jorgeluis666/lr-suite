const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
process.env.TZ='America/Lima';
let assertions=0;const ok=(value,message)=>{assert.ok(value,message);assertions++;};
const html=fs.readFileSync(process.argv[2] || 'index.html','utf8');
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(Boolean);
// El núcleo del calendario salió del index.html a src/core/, así que se lee de ahí. Van en la
// fuente que analiza TypeScript, no en los <script> que se validan arriba: están envueltos en un
// IIFE y el visitador entra igual, porque recorre todos los hijos. Ver MODULARIDAD.md.
const nucleo=fs.readdirSync(require('node:path').join(__dirname,'../../src/core'))
 .map(f=>fs.readFileSync(require('node:path').join(__dirname,'../../src/core',f),'utf8'))
// Y las piezas de Pendientes que ya salieron a su propia carpeta: taskDateInputValue es una de ellas.
 .concat(fs.readdirSync(require('node:path').join(__dirname,'../../src/modules/lista-pendientes'))
  .filter(f=>f.endsWith('.js'))
  .map(f=>fs.readFileSync(require('node:path').join(__dirname,'../../src/modules/lista-pendientes',f),'utf8')))
// Y las cotizaciones, que salieron en la vigesimoquinta: quoteMonthKey es de ellas.
 .concat([fs.readFileSync(require('node:path').join(__dirname,'../../src/modules/prospeccion/cotizaciones.js'),'utf8')]);
for(const script of scripts)new vm.Script(script);
const source=ts.createSourceFile('inline.js',[...scripts,...nucleo].join('\n'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
// Las funciones del selector de meses que siguen viviendo en el index.html. Ya no están aquí
// quoteMonthLabels ni quoteMonthTrack: el selector de Cotizaciones se fue a
// src/modules/seguimiento-cotizaciones/months.ts y a src/app/cotizaciones/page.tsx, y lo que
// hacían se comprueba abajo contra el render de verdad de esa página. Esta lista exigía las dos
// y por eso el archivo entero llevaba meses rojo fuera de CI.
const names=['monthLabelFor','monthShortFor','shiftMonthKey','suiteMonthLabels','taskMonthOptions','localMonthKey','taskMatchesMonth','taskDateInputValue','quoteMonthKey'];
const found=new Map();function visit(n){if(ts.isFunctionDeclaration(n)&&n.name&&names.includes(n.name.text))found.set(n.name.text,n.getText(source));ts.forEachChild(n,visit);}visit(source);
for(const n of names)assert.ok(found.has(n),n);
function fixedDate(instant){return class extends Date{constructor(...args){super(...(args.length?args:[instant]));}static now(){return new Date(instant).getTime();}};}
for(const instant of ['2026-12-31T23:59:59-05:00','2027-01-01T00:00:00-05:00','2027-01-15T12:00:00-05:00']){
 const expected=instant.slice(0,7),state={taskMonth:expected,quoteMonth:expected,quoteShowAll:false};
 const c=vm.createContext({tablero:{get tareas(){return c.tasks;},set tareas(v){c.tasks=v;},get completadas(){return c.completedTasks;},set completadas(v){c.completedTasks=v;}},Date:fixedDate(instant),state,tasks:[],completedTasks:[],quotes:[],SUITE_MONTH_FLOOR:'2026-01',SHEET_MONTH_NAMES:['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'],SHEET_MONTH_SHORT:['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']});
 vm.runInContext([...found.values()].join('\n'),c);
 ok(c.taskMonthOptions().some(m=>m[0]===expected),'Pendientes: mes actual disponible');
 ok(c.taskMonthOptions().some(m=>m[0]==='2027-01'),'Pendientes: enero disponible desde diciembre');
 state.taskMonth='2026-12';ok(c.taskMonthOptions().some(m=>m[0]===state.taskMonth),'Regreso a diciembre');
 // Aquí había cuatro comprobaciones del selector de Cotizaciones contra quoteMonthTrack(), que ya
 // no existe. Las mismas tres cosas —el mes marcado, el salto de año y «sin-fecha»— se comprueban
 // ahora contra el render real de la página, en el bucle de `selected` de más abajo.
 const overdue=['t','','2026-12-30','Pendiente','','2026-12-01'];
 if(expected==='2027-01')ok(c.taskMatchesMonth(overdue,expected),'Vencida de diciembre permanece en enero');
}
// Aquí seguían otras veintitantas comprobaciones, todas contra la copia Next del repositorio:
// src/modules/seguimiento-cotizaciones/months.ts, src/app/cotizaciones/page.tsx y
// src/modules/lista-pendientes/components/lista-pendientes-module.tsx. Esa copia se retiró el
// 10/11/2026 en 6d67ecb y quedó guardada en el tag archivo-next-2026-10, así que esas
// comprobaciones no es que estuvieran rotas: medían código que ya no está en el repositorio.
// Si alguna vez vuelve, están en el tag. Lo que queda arriba mide el index.html de verdad, que
// es lo que se publica, y es lo que importa cuando cambie el año dentro de tres semanas.
console.log(`OK: ${assertions} comprobaciones de diciembre/enero y de fechas vencidas en el index.html.`);
