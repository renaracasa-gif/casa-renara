import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
const owner='owner@example.test',manager='manager@example.test',care='care@example.test';
const food='Alimentos y supermercado';
const fixture={records:[{id:'protected-ledger',amount:999}],residents:[],staff:[],shifts:[],charges:[],superProducts:[{id:'rice',name:'Arroz',unit:'kg',category:food},{id:'milk',name:'Leche (envase)',unit:'pza',category:food}],superPurchases:[],superDepletions:[],shoppingLists:[{id:'list-1',name:'Lista abierta',planned:now.slice(0,10),items:[{id:'item1',name:'Arroz',unit:'kg',quantity:4,bought:false}]}],operations:{access:[{email:manager,role:'Encargada',active:true},{email:care,role:'Personal de farmacia',active:true}],pantry:[{id:'existing',name:'Arroz',unit:'kg',quantity:2,minimum:1,productId:'rice',at:now,updatedAt:'2026-01-01T00:00:00Z',history:[]}],requests:[
 {id:'rice-1',product:'Arroz',productId:'rice',pantryId:'existing',type:'Por agotarse',category:'Alimentos',unit:'kg',quantity:4,status:'Aprobada',at:now,listId:'list-1'},
 {id:'milk-1',product:'Leche (envase)',productId:'milk',type:'Solicitud',category:'Alimentos',unit:'pza',quantity:1,status:'Pendiente',at:now},
 {id:'rice-2',product:'Arroz',productId:'rice',type:'Solicitud',category:'Alimentos',unit:'kg',quantity:5,status:'Atendida',at:now,decision:'Se compró',pantryReceipt:{pantryId:'existing',inventory:'Despensa',mode:'entrada',quantity:1,unit:'kg',before:1,after:2,at:now}},
 {id:'care-1',product:'Medicamento',category:'Farmacia e insumos de enfermería',type:'Solicitud',status:'Pendiente',unit:'pza',quantity:2,at:now},
 {id:'other',product:'Maseca',category:'Otros',type:'Solicitud',unit:'pza',quantity:2,status:'Atendida',at:now},
 {id:'close-only',product:'Harina',category:'Alimentos',type:'Solicitud',unit:'kg',quantity:2,status:'Pendiente',at:now}],menus:[],pharmacy:[],stockEvents:[],assets:[],audit:[]}};
let row={rev:0,body:JSON.stringify(fixture)};
const env={RENARA_ADMIN_EMAIL:owner,DB:{prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){return row},async run(){if(!sql.startsWith('UPDATE')||args[1]!==row.rev)return {meta:{changes:0}};row={rev:row.rev+1,body:args[0]};return {meta:{changes:1}}}}}}};
const call=(email,path,method='GET',body)=>worker.fetch(new Request('https://renara.test'+path,{method,headers:{origin:'https://renara.test','content-type':'application/json','oai-authenticated-user-id':email,'oai-authenticated-user-email':email},...(body?{body:JSON.stringify(body)}:{})}),env);
const save=(email,action,data,requestId=crypto.randomUUID(),rev=row.rev)=>call(email,'/api/ops/save','POST',{rev,action,data:{...data,requestId}});
const get=()=>JSON.parse(row.body),receipt={mode:'entrada',pantryId:'existing',quantity:'1.25'},decision={id:'milk-1',status:'Aprobada'};
const snapshot=JSON.stringify({pantry:fixture.operations.pantry,records:fixture.records,lists:fixture.shoppingLists,purchases:fixture.superPurchases,depletions:fixture.superDepletions,products:fixture.superProducts});
const independent=()=>{const s=get();assert.equal(JSON.stringify({pantry:s.operations.pantry,records:s.records,lists:s.shoppingLists,purchases:s.superPurchases,depletions:s.superDepletions,products:s.superProducts}),snapshot)};
for(const user of [manager,care,'unknown@example.test'])assert([400,403].includes((await save(user,'decision',decision)).status));
assert.equal(row.rev,0);
for(const d of [{...decision,receipt},{...decision,status:'Atendida',receipt},{...decision,status:'Atendida'},{...decision,status:'Pospuesta'},{id:'rice-1',status:'Rechazada'},{id:'rice-2',status:'Aprobada'}])assert.equal((await save(owner,'decision',d)).status,400);
assert.equal((await save(owner,'pantryReceipt',{id:'rice-2',receipt})).status,400);
assert.equal((await save(owner,'pantryReceipt',{id:'other',receipt})).status,400);
assert.equal(row.rev,0);independent();
assert.equal((await save(owner,'decision',decision,'approve-milk',-1)).status,409);
const approved=await save(owner,'decision',decision,'approve-milk');assert.equal(approved.status,200,await approved.clone().text());assert.equal((await approved.json()).state.requests.find(r=>r.id==='milk-1').status,'Aprobada');
assert.equal((await save(owner,'decision',decision,'approve-milk')).status,200);independent();
const reject=await save(owner,'decision',{id:'milk-1',status:'Rechazada'});assert.equal(reject.status,200,await reject.clone().text());assert.equal((await reject.json()).state.requests.find(r=>r.id==='milk-1').status,'Rechazada');assert.equal(get().operations.requests.find(r=>r.id==='milk-1').decisionHistory[0].status,'Aprobada');
assert.equal((await save(owner,'decision',{id:'close-only',status:'Rechazada'})).status,200);assert.equal((await save(owner,'decision',{id:'care-1',status:'Aprobada'})).status,200);
independent();assert.equal(get().operations.requests.find(r=>r.id==='rice-2').pantryReceipt.after,2);
const ops=(await (await call(manager,'/api/ops/state')).json()).state;assert.equal(ops.requests.find(r=>r.id==='rice-2').pantryReceipt.after,2);
assert.equal(ops.pantry[0].pendingNotice.id,'rice-1');
const preBought=row,marked=get();
marked.shoppingLists[0].items[0].bought=true;
row={rev:row.rev,body:JSON.stringify(marked)};
const purchasedView=(await (await call(manager,'/api/ops/state')).json()).state;
assert.equal(purchasedView.pantry[0].pendingNotice,null);assert.equal(purchasedView.pantry[0].hasLinkedNotice,false);
assert.equal(purchasedView.pantry[0].quantity,2);assert.equal(purchasedView.requests.find(r=>r.id==='rice-1').status,'Aprobada');
row=preBought;independent();

const plan=await (await call(owner,'/api/ops/food-plan?days=7&people=2&start='+now.slice(0,10))).json();assert.equal(plan.plan.rows.find(r=>r.name==='Arroz').count,2);
console.log('PASS approval only: no stock, catalog, ledger or purchase mutation; old receipt writes rejected; idempotence, audit, roles and historic receipts preserved.');
// Verify actual rendered controls and the direct action payload.
const ui=readFileSync(new URL('../dist/client/operations-ui.js',import.meta.url),'utf8');let captured;
const reqs=[{id:'pending',type:'Solicitud',category:'Alimentos',product:'Vainilla',unit:'pza',quantity:1,status:'Pendiente',at:now},{id:'old',type:'Por agotarse',category:'Alimentos',product:'Arroz',unit:'kg',quantity:5,status:'Atendida',at:now},{id:'done',type:'Solicitud',category:'Alimentos',product:'Leche',unit:'L',status:'Atendida',at:now,pantryReceipt:{mode:'total',quantity:13,unit:'L',after:13}},{id:'linked',product:'Otro',type:'Solicitud',category:'Alimentos',status:'Aprobada',addedToList:true,at:now},{id:'rejected',product:'Otro producto',type:'Solicitud',category:'Alimentos',status:'Rechazada',at:now}];
const context={cur:()=>({requests:reqs}),admin:()=>true,ctl:{filter:'Pendientes',busy:false},findReq:id=>reqs.find(r=>r.id===id),pantryUnit:u=>u,dialog:(title,html,submit,setup)=>captured={title,html,submit,setup},save:(action,data)=>{captured={action,data}},render:()=>{}};
vm.createContext(context);vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' async function decideRequest('),ui.indexOf('  function foodPlanView(')),context);
const html=vm.runInContext('reqCards()',context);assert.match(html,/Vainilla/);assert.match(html,/data-op="approveRequest"/);assert.match(html,/data-op="rejectRequest"/);assert.doesNotMatch(html,/Registrar recepción|Marcar atendida|receiptQuantity/);
await vm.runInContext('decideRequest("pending","Aprobada")',context);assert.equal(captured.action,'decision');assert.deepEqual(JSON.parse(JSON.stringify(captured.data)),{id:'pending',status:'Aprobada'});
await vm.runInContext('decideRequest("pending","Rechazada")',context);assert.deepEqual(JSON.parse(JSON.stringify(captured.data)),{id:'pending',status:'Rechazada'});
context.ctl.filter='Historial';const legacy=vm.runInContext('reqCards()',context);assert.match(legacy,/Atendida \(historial\)/);assert.match(legacy,/Despensa actualizada/);assert.doesNotMatch(legacy,/data-op="approveRequest"|data-op="rejectRequest"|Registrar recepción/);
context.ctl.filter='Aprobadas';assert.match(vm.runInContext('reqCards()',context),/Incorporada a lista de compras/);assert.doesNotMatch(vm.runInContext('reqCards()',context),/data-op="approveRequest"|data-op="rejectRequest"/);
context.ctl.filter='Desaprobadas';assert.match(vm.runInContext('reqCards()',context),/Desaprobada/);
console.log('PASS request UI: direct approve/disapprove, no quantity or receipt dialog, historical receipt visible, linked approvals preserved.');
// Cleaning and hygiene stock is a separate physical inventory with the same
// audited count/replenishment workflow, without touching food or accounting.
const beforeCleaning=get();
const seeded=structuredClone(beforeCleaning);
seeded.superProducts.push({id:'soap',name:'Jabón líquido',category:'Limpieza',unit:'L'},{id:'bags',name:'Bolsas de basura',category:'Desechables',unit:'pza'});
row={rev:row.rev,body:JSON.stringify(seeded)};
const cleaning={inventory:'Limpieza',productId:'soap',quantity:2.5,minimum:1,at:now,note:'Conteo de aseo'};
assert.equal((await save(care,'pantrySave',cleaning)).status,400);
assert.equal((await save(manager,'pantrySave',{...cleaning,inventory:'Despensa'})).status,400);
assert.equal((await save(manager,'pantrySave',{...cleaning,productId:'rice'})).status,400);
assert.equal((await save(manager,'pantrySave',{...cleaning,inventory:'Otra'})).status,400);
const created=await save(manager,'pantrySave',cleaning);assert.equal(created.status,200,await created.clone().text());
const cr=await created.json(),cid=cr.id;assert.equal(cr.state.cleaning[0].quantity,2.5);assert.equal(cr.state.cleaning[0].productId,'soap');assert.equal(cr.state.cleaning[0].status,'Disponible');assert.equal(cr.state.pantry.length,beforeCleaning.operations.pantry.length);
assert.equal((await save(manager,'pantrySave',cleaning)).status,400);
assert.equal((await save(manager,'pantrySave',{id:cid,quantity:0,minimum:1,at:now})).status,400);
const low=await save(manager,'pantrySave',{inventory:'Limpieza',id:cid,quantity:0.5,minimum:1,at:now});assert.equal(low.status,200);assert.equal((await low.json()).state.cleaning[0].status,'Por agotarse');
assert.equal((await save(manager,'pantryNotify',{id:cid,quantity:3})).status,400);
const nt=await (await call(owner,'/api/ops/state')).json(),rid=nt.state.cleaning[0].pendingNotice.id;
assert.equal(nt.state.requests.find(r=>r.id===rid).type,'Por agotarse');
assert.equal((await save(manager,'pantrySave',{inventory:'Limpieza',id:cid,quantity:0.5,minimum:1,at:now})).status,200);
assert.equal(get().operations.requests.filter(r=>r.pantryId===cid&&r.status==='Pendiente').length,1);assert.equal(nt.state.requests.find(r=>r.id===rid).category,'Limpieza');
assert.equal(nt.state.cleaning[0].pendingNotice.id,rid);
assert.equal((await save(manager,'pantryNotify',{inventory:'Limpieza',id:cid,quantity:3})).status,400);
assert.equal((await save(manager,'pantryArchive',{inventory:'Limpieza',id:cid,reason:'Pendiente'})).status,400);
assert.equal((await save(owner,'decision',{id:rid,status:'Atendida',receipt:{mode:'entrada',pantryId:'existing',quantity:3}})).status,400);
assert.equal((await save(owner,'decision',{id:rid,status:'Aprobada'})).status,200);
assert.equal(get().operations.cleaning[0].quantity,0.5);
assert.equal((await save(owner,'decision',{id:rid,status:'Rechazada'})).status,200);
assert.equal((await save(manager,'pantrySave',{inventory:'Limpieza',id:cid,quantity:2.75,minimum:1,at:now})).status,200);
const removed=await save(manager,'pantryArchive',{inventory:'Limpieza',id:cid,reason:'Prueba de eliminación'});assert.equal(removed.status,200);assert.equal((await removed.json()).state.cleaning[0].archived,true);
assert.equal((await save(manager,'pantryRestore',{inventory:'Limpieza',id:cid,reason:'Restauración'})).status,200);
const generalReq=await save(manager,'request',{type:'Solicitud',category:'Limpieza',productId:'bags',quantity:4,at:now});assert.equal(generalReq.status,200,await generalReq.clone().text());
const bagReq=(await generalReq.json()).id;
assert.equal((await save(owner,'decision',{id:bagReq,status:'Aprobada'})).status,200);
const bagList=await save(owner,'approvedList',{name:'Limpieza semanal',date:now.slice(0,10)});assert.equal(bagList.status,200,await bagList.clone().text());
assert(get().shoppingLists.find(l=>l.name==='Limpieza semanal').items.some(i=>i.productId==='bags'&&i.quantity===4&&i.category==='Desechables'));
assert.equal((await save(owner,'decision',{id:bagReq,status:'Atendida',receipt:{mode:'total',name:'Bolsas de basura',unit:'pza',quantity:4}})).status,400);assert.equal((await save(manager,'pantrySave',{inventory:'Limpieza',productId:'bags',quantity:4,minimum:1,at:now})).status,200);
assert.deepEqual(get().operations.pantry,beforeCleaning.operations.pantry);assert.deepEqual(get().records,beforeCleaning.records);assert.deepEqual(get().superPurchases,beforeCleaning.superPurchases);assert.deepEqual(get().superDepletions,beforeCleaning.superDepletions);
const careView=(await (await call(care,'/api/ops/state')).json()).state;assert.deepEqual(careView.cleaning,[]);assert(!careView.requests.some(r=>r.id===rid));
const planAfter=(await (await call(owner,'/api/ops/food-plan?days=7&people=2&start='+now.slice(0,10))).json()).plan;
assert.equal(planAfter.rows.find(r=>r.name==='Arroz').count,2);assert(!JSON.stringify(planAfter.menu||[]).includes('Jabón líquido'));
console.log('PASS cleaning inventory: separate catalog and counts, permissions, status/history, linked approved request and independent count, archives, food and ledger preserved.');

// Use the same UI builders to verify the selected inventory and receipt routing.
const cleanContext={cur:()=>({products:seeded.superProducts,pantry:[{id:'rice',name:'Arroz',unit:'kg',quantity:4,minimum:1,status:'Disponible',at:now}],cleaning:[{id:'soap',name:'Jabón líquido',unit:'L',quantity:2.75,minimum:1,status:'Disponible',at:now}]}),ctl:{assetScope:'Limpieza',pantrySearch:'',pantryFilter:'Todos'},dialog:(title,html,submit,setup)=>captured={title,html,submit,setup},save:(action,data)=>({action,data})};
vm.createContext(cleanContext);
vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' const pantryItems='),ui.indexOf(' function assetView(')),cleanContext);
const cleanHtml=vm.runInContext('pantryView("")',cleanContext);assert.match(cleanHtml,/Inventario de limpieza e higiene/);assert.match(cleanHtml,/Jabón líquido/);assert(!cleanHtml.includes('Arroz'));assert(!cleanHtml.includes('Planear compras y menús'));
vm.runInContext('pantryForm("")',cleanContext);assert.match(captured.html,/Jabón líquido/);assert.match(captured.html,/Bolsas de basura/);assert(!captured.html.includes('Arroz'));assert.equal(captured.submit({name:'Desengrasante'}).data.inventory,'Limpieza');
assert.match(ui,/button\('Limpieza e higiene','assetScope','Limpieza'/);
console.log('PASS cleaning inventory UI: dedicated navigation, filtered rows/catalog, correct form scope and catalog.');
