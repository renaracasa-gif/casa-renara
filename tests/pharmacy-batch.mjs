import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';

const residents=[{name:'Residente A',active:true},{name:'Residente B',active:true}];
const records=[{id:'finanzas',amount:100}];
let row={rev:0,body:JSON.stringify({records,residents,staff:[],shifts:[],charges:[],cut:null,seq:1,operations:{access:[{email:'care@example.test',role:'Personal de farmacia',active:true},{email:'manager@example.test',role:'Encargada',active:true},{email:'team@example.test',role:'Colaborador',active:true}],requests:[],menus:[],pharmacy:[],stockEvents:[],audit:[]}})};
const DB={prepare(sql){let args=[];return{bind(...a){args=a;return this},async first(){return row},async run(){if(sql.startsWith('UPDATE')&&row.rev===args[1]){row={rev:row.rev+1,body:args[0]};return {meta:{changes:1}}}return {meta:{changes:0}}}}}};
const env={DB,RENARA_ADMIN_EMAIL:'owner@example.test',ASSETS:{fetch(){return new Response('asset')}}};
const call=(email,path,body)=>worker.fetch(new Request('https://renara.test'+path,{method:body?'POST':'GET',headers:{'oai-authenticated-user-id':'id-'+email,'oai-authenticated-user-email':email,origin:'https://renara.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
const save=(email,action,data,rev=row.rev)=>call(email,'/api/ops/save',{rev,action,data:{requestId:crypto.randomUUID(),...data}});
const care='care@example.test',manager='manager@example.test',team='team@example.test';
const med={scope:'Residente',resident:'Residente A',category:'Medicamento',name:'PRN ficticio',strength:'10 unidad',unit:'tabletas',minimum:1,administrationMode:'PRN',regimenStatus:'Vigente',dose:'0.5 tableta',route:'Vía registrada',source:'Profesional registrado',indication:'Indicación registrada'};
const a=await save(care,'pharmacySave',med);assert.equal(a.status,200);const existingId=(await a.json()).id;
const b=await save(care,'pharmacySave',{...med,resident:'Residente B'});assert.equal(b.status,200);const otherId=(await b.json()).id;
const at='2026-11-22T08:00',expiry='2028-11-22';
const entry=await save(care,'stock',{id:existingId,kind:'Entrada sin compra',quantity:3,at,reason:'Inventario anterior',code:'L1',expiry});assert.equal(entry.status,200);
const beforeState=JSON.parse(row.body),beforeMed=beforeState.operations.pharmacy.find(p=>p.id===existingId);
const fresh=(name,quantity,extra={})=>({name,unit:'tabletas',strength:'presentación registrada',quantity,minimum:0,code:'L2',expiry,...extra});
const request={requestId:'batch-five',resident:'Residente A',at,reason:'Entrega familiar de prueba',items:[
 {existingId,quantity:2.5,code:'L1',expiry,regimenStatus:'Suspendido',name:'No modificar'},
 fresh('Regular ficticio',14,{regimenStatus:'Vigente',administrationMode:'Regular',dose:'Media tableta',route:'Oral',indication:'Según documento',source:'Prescriptor ficticio',frequencyHours:12,unitsPerDose:0.5,firstDoseDate:'2026-11-22',firstDoseTime:'18:00'}),
 fresh('Nuevo sin indicación',7),
 fresh('Nuevo PRN',3,{regimenStatus:'Vigente',administrationMode:'PRN',dose:'0.25 tableta',route:'Oral',indication:'Indicación ficticia',source:'Prescriptor ficticio'}),
 fresh('Nuevo adicional',4,{expiry:'',code:''})
]};
const beforeRev=row.rev;
const denied=await save(team,'pharmacyReceiveBatch',request);assert.equal(denied.status,400);assert.equal(row.rev,beforeRev);
for(const items of [[request.items[1],{existingId:otherId,quantity:1}], [request.items[1],fresh('Falla última fila',0)], [request.items[1],{...request.items[1]}], [fresh('Sin indicación vigente',5,{regimenStatus:'Vigente',administrationMode:'PRN'})], []]){
 const prior=row.body;const r=await save(care,'pharmacyReceiveBatch',{...request,requestId:crypto.randomUUID(),items});assert.equal(r.status,400,await r.text());assert.equal(row.body,prior);assert.equal(row.rev,beforeRev);
}
const successful=await save(care,'pharmacyReceiveBatch',request);assert.equal(successful.status,200,await successful.clone().text());const response=await successful.json(),state=JSON.parse(row.body);
assert.equal(row.rev,beforeRev+1);assert.equal(state.operations.pharmacy.length,6);assert.deepEqual(state.records,records);
const receipt=state.operations.pharmacyReceipts[0];assert.equal(receipt.id,response.id);assert.equal(receipt.items.length,5);assert.equal(receipt.resident,'Residente A');assert.equal(response.state.pharmacyReceipts.length,1);
const existing=state.operations.pharmacy.find(p=>p.id===existingId);assert.equal(existing.lots.length,1);assert.equal(existing.lots[0].quantity,5.5);assert.deepEqual(existing.regimen,beforeMed.regimen);assert.equal(existing.name,beforeMed.name);assert.equal(existing.lots[0].id,beforeMed.lots[0].id);
assert.equal(state.operations.pharmacy.find(p=>p.id===otherId).lots.length,0);
for(const item of receipt.items){const event=state.operations.stockEvents.find(e=>e.id===item.eventId);assert.equal(event.receiptBatchId,receipt.id);assert.equal(event.kind,'Entrada sin compra');assert.equal(event.quantity,item.quantity);assert.equal(event.cost,undefined);assert.equal(state.operations.pharmacy.find(p=>p.id===item.productId).resident,'Residente A')}
const regular=state.operations.pharmacy.find(p=>p.name==='Regular ficticio');assert.equal(regular.regimen.inventorySchedule.unitsPerDose,0.5);assert.equal(regular.dailyUse,1);
const unconfirmed=state.operations.pharmacy.find(p=>p.name==='Nuevo sin indicación');assert.equal(unconfirmed.regimen.status,'Por confirmar');assert.equal(unconfirmed.dailyUse,null);assert.equal(unconfirmed.projection,undefined);
const prn=state.operations.pharmacy.find(p=>p.name==='Nuevo PRN');assert.equal(prn.regimen.administrationMode,'PRN');assert.equal(prn.dailyUse,null);assert.equal(prn.lots[0].quantity,3);
const repeated=await save(care,'pharmacyReceiveBatch',request);assert.equal(repeated.status,200);assert.equal((await repeated.json()).id,receipt.id);assert.deepEqual(JSON.parse(row.body),state);
const newLot=await save(manager,'pharmacyReceiveBatch',{resident:'Residente A',at,reason:'Otro lote',items:[{existingId,quantity:4,code:'L3',expiry}]});assert.equal(newLot.status,200);assert.equal(JSON.parse(row.body).operations.pharmacy.find(p=>p.id===existingId).lots.length,2);
const teamView=(await (await call(team,'/api/ops/state')).json()).state;assert.equal(teamView.pharmacyReceipts.length,0);assert.equal(teamView.pharmacy.length,0);
const careView=(await (await call(care,'/api/ops/state')).json()).state;assert.equal(careView.pharmacyReceipts.length,2);assert.equal(careView.pharmacyReceipts[0].items.length,5);
console.log('PASS medication receipt batch: five products, existing and new fichas, exact individual lots, clinical safeguards, fractional inventory, grouped audit, atomic rejection, roles and idempotent retry; no ledger mutation');

// The unified Añadir ficha form must also preserve the old standalone creation
// flow: institutional medications/insumos, optional stock, and no resident.
const generalBefore=JSON.parse(row.body);
const general=await save(care,'pharmacyReceiveBatch',{scope:'General',resident:'',at,reason:'Recepción general ficticia',items:[
 {name:'Material institucional',category:'Insumos de enfermería',unit:'piezas',minimum:2},
 {name:'Medicamento institucional',category:'Medicamento',unit:'tabletas',minimum:1,quantity:5,code:'GENERAL',expiry}
]});
assert.equal(general.status,200,await general.clone().text());
let afterGeneral=JSON.parse(row.body);
const material=afterGeneral.operations.pharmacy.find(p=>p.name==='Material institucional');assert.equal(material.scope,'General');assert.equal(material.resident,'');assert.equal(material.category,'Insumos de enfermería');assert.equal(material.lots.length,0);assert.equal(material.regimen,null);
const inst=afterGeneral.operations.pharmacy.find(p=>p.name==='Medicamento institucional');assert.equal(inst.lots[0].quantity,5);assert.equal(inst.regimen,null);
assert.equal(afterGeneral.operations.stockEvents.length,generalBefore.operations.stockEvents.length+1);
assert.equal(afterGeneral.operations.pharmacyReceipts.at(-1).scope,'General');assert.equal(afterGeneral.operations.pharmacyReceipts.at(-1).items.length,1);
assert.equal((await general.json()).state.pharmacyReceipts.at(-1).scope,'General');
const single=await save(manager,'pharmacyReceiveBatch',{scope:'Residente',resident:'Residente A',at,reason:'Registro nuevo',items:[{name:'Ficha sin stock',category:'Medicamento',unit:'tabletas',minimum:0,quantity:''}]});
assert.equal(single.status,200);const afterSingle=JSON.parse(row.body);assert.equal(afterSingle.operations.pharmacy.find(p=>p.name==='Ficha sin stock').lots.length,0);assert.equal(afterSingle.operations.pharmacyReceipts.length,afterGeneral.operations.pharmacyReceipts.length);
const noPartial=row.body;
assert.equal((await save(care,'pharmacyReceiveBatch',{scope:'General',at,reason:'Inválido',items:[{existingId,quantity:3}]})).status,400);assert.equal(row.body,noPartial);
assert.equal((await save(care,'pharmacyReceiveBatch',{scope:'General',at,reason:'Inválido',items:[{existingId:inst.id}]})).status,400);assert.equal(row.body,noPartial);
assert.equal((await save(care,'pharmacyReceiveBatch',{scope:'General',at,reason:'Inválido',items:[{name:'Lote sin cantidad',unit:'piezas',quantity:'',code:'L1'}]})).status,400);assert.equal(row.body,noPartial);
console.log('PASS unified Añadir ficha: General and resident inventories, single or batch registration, new fichas without stock, actual receipt history only, ownership checks');
