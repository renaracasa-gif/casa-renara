// Test the actual pharmacy logic and the PRN form without using real residents.
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const ctx={console,crypto:require('crypto').webcrypto,structuredClone,Response};vm.createContext(ctx);
vm.runInContext(['src/shared.js','src/planning.js','src/integrated-shared.js','src/roster-shared.js','src/payroll-v3.js','src/roster-server.js','src/november.js','src/integrated-server.js','src/operations-server.js','src/planning-server.js','src/enhanced-server.js','src/server.mjs'].map(read).join('\n').replace('export default','const worker='),ctx);
const run=s=>vm.runInContext(s,ctx),get=s=>JSON.parse(run(`JSON.stringify(${s})`));
run(`globalThis.s={residents:[{name:'Residente ficticio',active:true}],records:[{id:'contabilidad'}],staff:[],shifts:[],charges:[]};globalThis.actor={id:'person',email:'person@example.test',role:'Personal de farmacia'};globalThis.d={scope:'Residente',resident:'Residente ficticio',category:'Medicamento',name:'Medicamento ficticio',unit:'piezas',minimum:2,administrationMode:'PRN',regimenStatus:'Vigente',dose:'Dosis documentada',route:'Vía documentada',source:'Prescriptor de prueba',indication:'Síntoma documentado',schedule:'',start:'',end:'',dailyUse:0};globalThis.save=(action,data,requestId)=>opsApply(s,action,{...data,requestId},actor);globalThis.id=save('pharmacySave',d,'create');globalThis.p=s.operations.pharmacy[0];`);
assert.equal(run('p.regimen.administrationMode'),'PRN');assert.equal(run('p.dailyUse'),null);assert.equal(run('p.regimen.inventorySchedule'),undefined);assert.equal(run('p.regimen.schedule'),'');
// Even stale or crafted program fields must not enable automatic usage.
run(`save('pharmacySave',{...d,id,dailyUse:2,frequencyHours:12,unitsPerDose:1,firstDoseDate:'2026-11-01',firstDoseTime:'08:00'},'stale')`);assert.equal(run('p.dailyUse'),null);assert.equal(run('p.regimen.inventorySchedule'),undefined);
for(const key of ['dose','route','source','indication']){ctx.key=key;const before=run('JSON.stringify(s)');assert.throws(()=>run(`save('pharmacySave',{...d,id,[key]:''},'invalid-'+key)`),/PRN vigente/);assert.equal(run('JSON.stringify(s)'),before);}
run(`save('stock',{id,kind:'Entrada sin compra',quantity:10,at:superNow(),reason:'Conteo inicial'},'entry');globalThis.lotId=p.lots[0].id;`);
let st=get(`opsStock(p,'2027-01-01T10:00')`);assert.equal(st.available,10);for(const k of ['estimatedAvailable','estimatedEnd','nextScheduled','dailyUse','days'])assert.equal(st[k],null,k);assert.equal(run('p.projection'),undefined);
run(`globalThis.exit={id,lotId,kind:'Salida',quantity:2,at:superNow(),reason:'Uso ya verificado',use:'Consumo de medicamento'};save('stock',exit,'exit');save('stock',exit,'exit')`);assert.equal(run('p.lots[0].quantity'),8);assert.equal(run('s.operations.stockEvents.length'),2);assert.equal(run('s.operations.stockEvents[1].use'),'Consumo de medicamento');assert.equal(get(`opsStock(p,'2027-03-01T10:00')`).available,8);assert.equal(run('s.records.length'),1);assert.equal(run('s.records[0].id'),'contabilidad');
// Legacy client omitting the mode preserves existing PRN status.
run(`globalThis.legacyPRN={...d,id};delete legacyPRN.administrationMode;save('pharmacySave',legacyPRN,'legacy')`);assert.equal(run('p.regimen.administrationMode'),'PRN');
// Regular program is now a manual agenda; changing to PRN preserves physical counts without projections.
run(`globalThis.regular={...d,name:'Programado',administrationMode:'Regular',dailyUse:'',schedule:'Cada 24 horas',frequencyHours:24,unitsPerDose:1,firstDoseDate:'2026-11-01',firstDoseTime:'08:00'};globalThis.rid=save('pharmacySave',regular,'regular');globalThis.regularP=s.operations.pharmacy[1];save('stock',{id:rid,kind:'Entrada sin compra',quantity:100,at:'2026-11-01T07:00',reason:'Existencia inicial'},'regular-entry');`);
assert.equal(run('regularP.regimen.inventorySchedule.intervalHours'),24);assert.equal(run('regularP.dailyUse'),1);assert.equal(get(`opsStock(regularP,'2026-11-03T09:00')`).estimatedAvailable,null);assert.equal(get(`opsStock(regularP,'2026-11-03T09:00')`).available,100);
run(`save('pharmacySave',{...regular,id:rid,administrationMode:'PRN',schedule:'',dailyUse:0},'convert');`);
assert.equal(run('regularP.lots[0].quantity'),100);assert.equal(run('regularP.regimen.inventorySchedule'),undefined);assert.equal(run('regularP.history.at(-1).before.regimen.administrationMode'),'Regular');assert.equal(get(`opsStock(regularP,'2027-01-01T10:00')`).estimatedAvailable,null);assert.equal(get(`opsStock(regularP,'2027-01-01T10:00')`).projectionReview,false);
run(`save('stock',{id:rid,lotId:regularP.lots[0].id,kind:'Conteo físico',quantity:68,at:superNow(),reason:'Conteo físico verificado'},'real-count')`);assert.equal(run('regularP.lots[0].quantity'),68);assert.equal(get(`opsStock(regularP,'2027-02-01T10:00')`).projectionReview,false);
// Render the real modal builder; check its control behavior and the existing date/stock workflow.
const ui=read('dist/client/operations-ui.js'),fieldNames=['scope','resident','category','administrationMode','regimenStatus','frequencyHours','unitsPerDose','firstDoseDate','firstDoseTime','dailyUse','schedule','dose','route','indication','source','unit'];
const fields=Object.fromEntries(fieldNames.map(k=>{const label={hidden:false,firstChild:{nodeValue:''}};return [k,{value:'',disabled:false,required:false,closest:()=>label}]}));
Object.assign(fields.scope,{value:'Residente'});Object.assign(fields.category,{value:'Medicamento'});Object.assign(fields.administrationMode,{value:'PRN'});Object.assign(fields.regimenStatus,{value:'Vigente'});Object.assign(fields.frequencyHours,{value:'12'});Object.assign(fields.unitsPerDose,{value:'1'});Object.assign(fields.unit,{value:'piezas'});
const nodes={'[data-regimen]':{querySelectorAll:()=>fieldNames.slice(3).filter(k=>k!=='dailyUse'&&k!=='unit').map(k=>fields[k])},'[data-daily-preview]':{},'[data-scheduled-note]':{},'[data-prn-note]':{}};const f={...fields,querySelector:s=>nodes[s]};let captured;
const view={console,crypto:require('crypto').webcrypto,ctl:{scope:'Residente',resident:'Residente ficticio'},cur:()=>({residents:[{name:'Residente ficticio'}]}),findPh:()=>({scope:'Residente',category:'Medicamento',regimen:{administrationMode:'PRN'}}),dialog:(title,html,submit,setup)=>{captured={title,html,submit};setup(f)},save:()=>{}};vm.createContext(view);vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' function pharmacyForm('),ui.indexOf(' function stockForm(')),view);vm.runInContext('pharmacyForm("test")',view);
assert.match(captured.html,/Por razón necesaria \(PRN\)/);assert.match(captured.html,/<option value="PRN" selected>/);assert.equal(fields.dailyUse.disabled,true);assert.equal(fields.dailyUse.closest().hidden,true);assert.equal(fields.frequencyHours.disabled,true);assert.equal(fields.firstDoseTime.required,false);assert.equal(nodes['[data-scheduled-note]'].hidden,true);assert.equal(nodes['[data-prn-note]'].hidden,false);assert.equal(fields.dose.required,true);assert.equal(fields.route.required,true);assert.equal(fields.schedule.required,false);
fields.administrationMode.value='Regular';fields.administrationMode.onchange();assert.equal(fields.dailyUse.disabled,false);assert.equal(fields.dailyUse.value,2);assert.equal(fields.frequencyHours.disabled,false);assert.equal(fields.firstDoseTime.required,true);assert.equal(nodes['[data-scheduled-note]'].hidden,false);
console.log('PASS PRN: editable mode; no schedule/daily-use validation or forecast; prescribed details required if current; actual movement exactly once; legacy and regular behavior; conversion preserves physical quantities and audit; form controls');
// Own and borrowed PRN administration; no real records or financial mutations.
run(`s.residents.push({name:'Propietario ficticio',active:true});globalThis.recId=save('pharmacySave',{...d,name:'Prueba de fracciones',strength:'presentación de prueba',unit:'tabletas'},'recipient');globalThis.ownerId=save('pharmacySave',{...d,name:'Prueba de fracciones',strength:'presentación de prueba',unit:'tabletas',resident:'Propietario ficticio',administrationMode:'Regular',dailyUse:'',schedule:'Cada 24 horas'},'owner');globalThis.rec=s.operations.pharmacy.find(p=>p.id===recId);globalThis.owner=s.operations.pharmacy.find(p=>p.id===ownerId);save('stock',{id:recId,kind:'Entrada sin compra',quantity:1,at:superNow(),reason:'Prueba'},'recipient-entry');save('stock',{id:ownerId,kind:'Entrada sin compra',quantity:2,at:superNow(),reason:'Prueba'},'owner-entry');globalThis.own={id:recId,sourceId:recId,lotId:rec.lots[0].id,quantity:0.25,at:superNow(),reason:'Motivo confirmado',reference:'Profesional de prueba',verified:true};save('pharmacyPrnUse',own,'own-prn');globalThis.borrow={...own,sourceId:ownerId,lotId:owner.lots[0].id,quantity:0.5,authorized:true};`);
assert.equal(run('rec.lots[0].quantity'),0.75);
assert.throws(()=>run("save('pharmacyPrnUse',{...borrow,authorized:false},'unconfirmed')"),/autorización/);
assert.throws(()=>run("save('pharmacyPrnUse',{...borrow,quantity:3},'excess')"),/existencias/);
assert.equal(run('owner.lots[0].quantity'),2);
run(`globalThis.borrowEvent=save('pharmacyPrnUse',borrow,'borrow');save('pharmacyPrnUse',borrow,'borrow');globalThis.request=s.operations.requests.find(r=>r.replacement?.eventId===borrowEvent);`);
assert.equal(run('owner.lots[0].quantity'),1.5);assert.equal(run('rec.lots[0].quantity'),0.75);
assert.equal(run('request.replacement.quantity'),0.5);assert.equal(run('request.status'),'Pendiente');assert.equal(run('s.operations.requests.filter(r=>r.replacement).length'),1);
assert.equal(run("opsView(s,actor.role,actor).prnEvents.filter(e=>e.prn.borrowed).length"),1);
assert.equal(run("opsView(s,'Colaborador',{...actor,role:'Colaborador'}).prnEvents.length"),0);
run(`globalThis.replenish={id:request.id,quantity:0.25,at:superNow(),expiry:'2028-01-01',code:'Lote prueba',reference:'Recepción de prueba',verified:true};save('pharmacyReplacement',replenish,'part');save('pharmacyReplacement',replenish,'part');`);
assert.equal(run('request.replacement.received'),0.25);assert.equal(run('request.status'),'Pendiente');assert.equal(run('owner.lots[1].quantity'),0.25);
assert.throws(()=>run("save('pharmacyReplacement',{...replenish,quantity:0.5},'over')"),/superar/);
run(`save('pharmacyReplacement',{...replenish,lotId:owner.lots[1].id},'final');`);
assert.equal(run('request.status'),'Atendida');assert.equal(run('owner.lots[1].quantity'),0.5);assert.equal(run('rec.lots[0].quantity'),0.75);
assert.throws(()=>run("save('pharmacyReplacement',replenish,'duplicate')"),/completa/);
assert.equal(run('s.records.length'),1);
assert.match(ui,/Registrar toma PRN/);assert.match(ui,/Registrar reposición recibida/);
console.log('PASS PRN fractional own/borrowed consumption, consent verification, duplicate prevention, partial replacement, private views and no ledger changes');

// Exercise the real initial-count dialog builder and its control logic without
// a live browser, medication records or credentials.
const stockFields=Object.fromEntries(['kind','lotId','quantity','expiry','use'].map(k=>{const label={firstChild:{nodeValue:''},hidden:false};return [k,{value:'',disabled:false,required:false,closest:()=>label}]}));
const stockF={...stockFields,querySelector:()=>null};
stockF.kind.value='Conteo físico';stockF.quantity.value='0';
let stockCapture,stockSaves=[];
const stockVM={console,crypto:require('crypto').webcrypto,ctl:{},admin:()=>false,cur:()=>({stockEvents:[{id:'event',kind:'Conteo físico',quantity:0,after:0}]}),findPh:()=>({id:'legacy',name:'Ficha anterior ficticia',scope:'Residente',resident:'Residente ficticio',category:'Medicamento',unit:'tabletas',lots:[]}),phName:p=>p.name,dialog:(title,html,submit,setup)=>{stockCapture={title,html,submit};setup(stockF)},save:async(action,data,photos,requestId)=>{stockSaves.push({action,data,requestId});return 'event'}};
vm.createContext(stockVM);vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' function stockForm('),ui.indexOf(' function pharmacyNewForm(')),stockVM);vm.runInContext('stockForm("legacy")',stockVM);
assert.match(stockCapture.title,/Registrar existencias/);assert.equal(stockF.lotId.disabled,true);assert.equal(stockF.lotId.required,false);assert.equal(stockF.quantity.min,'0');assert.equal(stockF.expiry.disabled,false);assert.doesNotMatch(stockCapture.html,/name="code"/);assert.match(stockCapture.html,/Confirma las unidades físicas/);
stockF.kind.value='Entrada sin compra';stockF.kind.onchange();assert.equal(stockF.lotId.disabled,false);assert.equal(stockF.quantity.min,'0.000001');
stockF.kind.value='Conteo físico';stockF.kind.onchange();
(async()=>{await stockCapture.submit({quantity:'0',kind:'Conteo físico'});await stockCapture.submit({quantity:'0',kind:'Conteo físico'});assert.equal(stockSaves[0].requestId,stockSaves[1].requestId);assert.equal(stockSaves[0].data.code,'');assert.match(stockVM.ctl.pharmacyNotice,/Movimiento confirmado/);
const oldEntry={id:'old-entry',code:'REF-ANTERIOR',quantity:4,expiry:'2028-01-01'};
stockVM.findPh=()=>({id:'legacy',name:'Ficha anterior ficticia',scope:'Residente',resident:'Residente ficticio',category:'Medicamento',unit:'tabletas',lots:[oldEntry]});
stockF.kind.value='Entrada sin compra';stockF.lotId.value='old-entry';vm.runInContext('stockForm("legacy")',stockVM);
assert.doesNotMatch(stockCapture.html,/name="code"/);assert.match(stockCapture.html,/Cad. 01\/01\/28/);assert.equal(stockF.expiry.readOnly,true);
await stockCapture.submit({kind:'Entrada sin compra',quantity:'1/2',lotId:'old-entry',expiry:'2028-01-01'});assert.equal(stockSaves.at(-1).data.code,'REF-ANTERIOR');
stockF.lotId.value='';stockF.lotId.onchange();assert.equal(stockF.expiry.readOnly,false);
await stockCapture.submit({kind:'Entrada sin compra',quantity:'1/2',lotId:'',expiry:'2028-09-01'});assert.equal(stockSaves.at(-1).data.code,'');
console.log('PASS initial and existing stock without manual reference input; existing identity preserved, new entry can omit code')})().catch(e=>{console.error(e);process.exitCode=1});

assert.match(ui,/data-fraction-name/);assert.match(ui,/Registrar existencias/);assert.doesNotMatch(ui,/Ejemplo de registro para colaboradores/);

assert.doesNotMatch(ui,/textField\('(?:Número de lote|Lote \(si consta\))/);assert.match(ui,/stockGroupLabel/);
