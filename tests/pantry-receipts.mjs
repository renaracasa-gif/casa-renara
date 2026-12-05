import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
const owner='owner@example.test',manager='manager@example.test',care='care@example.test';
const food='Alimentos y supermercado';
const fixture={records:[{id:'protected-ledger',amount:999}],residents:[],staff:[],shifts:[],charges:[],superProducts:[{id:'rice',name:'Arroz',unit:'kg',category:food},{id:'milk',name:'Leche (envase)',unit:'pza',category:food}],superPurchases:[],superDepletions:[],shoppingLists:[{id:'list-1',name:'Lista abierta',planned:now.slice(0,10),items:[{id:'item1',name:'Arroz',unit:'kg',quantity:4,bought:false}]}],operations:{access:[{email:manager,role:'Encargada',active:true},{email:care,role:'Personal de farmacia',active:true}],pantry:[{id:'existing',name:'Arroz',unit:'kg',quantity:2,minimum:1,productId:'rice',at:now,updatedAt:'2026-01-01T00:00:00Z',history:[]}],requests:[
 {id:'rice-1',product:'Arroz',productId:'rice',pantryId:'existing',type:'Por agotarse',category:'Alimentos',unit:'kg',quantity:4,status:'Pendiente',at:now,listId:'list-1'},
 {id:'milk-1',product:'Leche (envase)',productId:'milk',type:'Solicitud',category:'Alimentos',unit:'pza',quantity:1,status:'Pendiente',at:now},
 {id:'rice-2',product:'Arroz',productId:'rice',type:'Solicitud',category:'Alimentos',unit:'kg',quantity:5,status:'Atendida',at:now,decision:'Se compró'},
 {id:'care-1',product:'Medicamento',category:'Farmacia e insumos de enfermería',type:'Solicitud',status:'Pendiente',unit:'pza',quantity:2,at:now},
 {id:'other',product:'Maseca',category:'Otros',type:'Solicitud',unit:'pza',quantity:2,status:'Atendida',at:now},
 {id:'close-only',product:'Harina',category:'Alimentos',type:'Solicitud',unit:'kg',quantity:2,status:'Pendiente',at:now}],menus:[],pharmacy:[],stockEvents:[],assets:[],audit:[]}};
let row={rev:0,body:JSON.stringify(fixture)};
const env={RENARA_ADMIN_EMAIL:owner,DB:{prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){return row},async run(){if(!sql.startsWith('UPDATE')||args[1]!==row.rev)return {meta:{changes:0}};row={rev:row.rev+1,body:args[0]};return {meta:{changes:1}}}}}}};
const call=(email,path,method='GET',body)=>worker.fetch(new Request('https://renara.test'+path,{method,headers:{origin:'https://renara.test','content-type':'application/json','oai-authenticated-user-id':email,'oai-authenticated-user-email':email},...(body?{body:JSON.stringify(body)}:{})}),env);
const save=(email,action,data,requestId=crypto.randomUUID(),rev=row.rev)=>call(email,'/api/ops/save','POST',{rev,action,data:{...data,requestId}});
const get=()=>JSON.parse(row.body),receipt={mode:'entrada',pantryId:'existing',quantity:'1.25'},decision={id:'rice-1',status:'Atendida',note:'Recibido 1.25 kg',receipt};
for(const user of [manager,care, 'unknown@example.test'])assert([400,403].includes((await save(user,'decision',decision)).status));
assert.equal(row.rev,0);
assert.equal((await save(owner,'decision',{...decision,status:'Aprobada'})).status,400);
assert.equal((await save(owner,'decision',{...decision,receipt:{...receipt,quantity:''}})).status,400);
assert.equal((await save(owner,'decision',{...decision,receipt:{...receipt,quantity:0}})).status,400);
assert.equal((await save(owner,'decision',{...decision,receipt:{...receipt,pantryId:''}})).status,400);
assert.equal((await save(owner,'decision',decision,'add-rice',-1)).status,409);
const saved=await save(owner,'decision',decision,'add-rice');assert.equal(saved.status,200,await saved.clone().text());
let state=(await saved.json()).state,rr=state.requests.find(r=>r.id==='rice-1');assert.equal(rr.status,'Atendida');assert.equal(rr.pantryReceipt.quantity,1.25);assert.equal(rr.pantryReceipt.after,3.25);assert.equal(state.pantry[0].quantity,3.25);assert.equal(state.pantry[0].history[0].quantity,2);assert.equal(rr.canCancel,false);
assert.equal((await save(owner,'decision',decision,'add-rice')).status,200);assert.equal(get().operations.pantry[0].quantity,3.25);
assert.equal((await save(owner,'pantryReceipt',{id:'rice-1',receipt})).status,400);assert.equal((await save(owner,'decision',{id:'rice-1',status:'Pospuesta'})).status,400);
assert.equal((await save(owner,'decision',{id:'care-1',status:'Atendida',receipt})).status,400);
assert.equal((await save(owner,'decision',{id:'milk-1',status:'Atendida',receipt:{mode:'total',name:'Leche (envase)',unit:'L',quantity:13}})).status,400);
const milk=await save(owner,'decision',{id:'milk-1',status:'Atendida',note:'13 litros',receipt:{mode:'total',name:'Leche (litros)',unit:'L',quantity:13}});
assert.equal(milk.status,200,await milk.clone().text());assert.equal(get().operations.pantry.find(p=>p.name==='Leche (litros)').quantity,13);
assert.equal((await save(owner,'pantryReceipt',{id:'rice-2',receipt:{mode:'total',name:'Arroz',unit:'kg',quantity:4}})).status,400);
const total=await save(owner,'pantryReceipt',{id:'rice-2',receipt:{mode:'total',pantryId:'existing',quantity:4}});assert.equal(total.status,200,await total.clone().text());assert.equal(get().operations.pantry[0].quantity,4);
assert.equal((await save(owner,'pantryReceipt',{id:'other',receipt:{mode:'total',name:'Maseca',unit:'pza',quantity:1.5}})).status,400);
assert.equal((await save(owner,'pantryReceipt',{id:'other',receipt:{mode:'total',name:'Maseca',unit:'pza',quantity:2}})).status,200);
assert.equal((await save(owner,'decision',{id:'close-only',status:'Atendida',note:'Solo cerrada'})).status,200);assert(!get().operations.pantry.some(p=>p.name==='Harina'));
assert.equal((await save(owner,'pantryReceipt',{id:'close-only',receipt:{mode:'total',name:'Harina',unit:'kg',quantity:2}})).status,200);
const s=get();assert.deepEqual(s.records,fixture.records);assert.deepEqual(s.shoppingLists,fixture.shoppingLists);assert.deepEqual(s.superPurchases,fixture.superPurchases);assert.deepEqual(s.superDepletions,fixture.superDepletions);
assert.equal(s.operations.pantry.length,4);assert.equal(s.operations.pantry.find(p=>p.name==='Arroz').quantity,4);assert.equal(s.operations.pantry.find(p=>p.name==='Maseca').quantity,2);
const ops=(await (await call(manager,'/api/ops/state')).json()).state;assert.equal(ops.requests.find(r=>r.id==='rice-1').pantryReceipt.after,3.25);
const plan=await (await call(owner,'/api/ops/food-plan?days=7&people=2&start='+now.slice(0,10))).json();assert.equal(plan.plan.rows.find(r=>r.name==='Arroz').count,4);
console.log('PASS pantry receipt HTTP: real quantity, sum or total, create with correct units, reject duplicate and pharmacy, recover legacy attended, no implicit movement or finance changes, plan reflects new physical count.');
// Verify actual HTML exposes explicit controls and a path for historical attended requests.
const ui=readFileSync(new URL('../dist/client/operations-ui.js',import.meta.url),'utf8');
let captured;
const reqs=[{id:'old',type:'Por agotarse',category:'Alimentos',product:'Arroz',unit:'kg',quantity:5,status:'Atendida',at:now},{id:'done',type:'Solicitud',category:'Alimentos',product:'Leche',unit:'L',status:'Atendida',at:now,pantryReceipt:{mode:'total',quantity:13,unit:'L',after:13}}],pantry=[{id:'rice',name:'Arroz',quantity:2,unit:'kg'}];
const context={cur:()=>({requests:reqs,pantry}),admin:()=>true,ctl:{filter:'Atendidas'},findReq:id=>reqs.find(r=>r.id===id),pantryUnit:u=>u,dialog:(title,html,submit,setup)=>captured={title,html,submit,setup},save:()=>{}};
vm.createContext(context);vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' function decisionForm('),ui.indexOf('  function foodPlanView(')),context);
const html=vm.runInContext('reqCards()',context);assert.match(html,/Registrar recepción en despensa/);assert.match(html,/Despensa actualizada/);
vm.runInContext('receiptForm("old")',context);assert.match(captured.html,/Entrada recibida/);assert.match(captured.html,/Existencia física total/);assert.match(captured.html,/Cantidad real/);assert(!captured.html.includes('value="5"'));assert.match(captured.html,/Arroz · 2 kg/);
console.log('PASS pantry receipt UI: actual received vs total, no implicit requested quantity, explicit old-request action and linked receipt status.');
