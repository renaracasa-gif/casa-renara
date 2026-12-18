import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
let row={rev:0,body:JSON.stringify({records:[{id:'secret-payment',amount:999}],residents:[],staff:[],shifts:[],charges:[],cut:null,seq:1,operations:{access:[{email:'manager@example.test',role:'Encargada',active:true},{email:'care@example.test',role:'Personal de farmacia',active:true}],requests:[],menus:[],pharmacy:[],stockEvents:[],audit:[]}})};
const DB={prepare(sql){let args=[];return{bind(...a){args=a;return this},async first(){return row},async run(){if(sql.startsWith('UPDATE')){if(row.rev!==args[1])return {meta:{changes:0}};row={rev:row.rev+1,body:args[0]};return {meta:{changes:1}}}return {meta:{changes:0}}}}}};
const env={DB,RENARA_ADMIN_EMAIL:'owner@example.test',ASSETS:{fetch(){return new Response('asset')}}};
const call=(email,path,method='GET',body)=>worker.fetch(new Request('https://renara.test'+path,{method,headers:{'oai-authenticated-user-id':'id-'+email,'oai-authenticated-user-email':email,origin:'https://renara.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
for(const email of ['manager@example.test','care@example.test']){
 for(const path of ['/api/state','/api/catalog','/api/archive','/api/original','/api/attachment/00000000-0000-0000-0000-000000000000','/api/ticket/00000000-0000-0000-0000-000000000000'])assert.equal((await call(email,path)).status,403,path);
 assert.equal((await call(email,'/api/save','POST',{rev:0,action:'spend',data:{}})).status,403);
 const html=await (await call(email,'/')).text();assert(html.includes('Portal operativo')&&!html.includes('app.js'));
 const {state}=await (await call(email,'/api/ops/state')).json();assert(!('records' in state));assert(!('access' in state));
}
assert.equal((await call('unknown@example.test','/api/ops/state')).status,403);
assert.equal((await call('manager@example.test','/api/ops/save','POST',{rev:0,action:'access',data:{requestId:'forged',email:'evil@example.test',role:'Encargada',active:true,name:'Evil'}})).status,400);
assert.equal(row.rev,0);
const ownerHtml=await (await call('owner@example.test','/')).text();assert(ownerHtml.includes('app.js')&&!ownerHtml.includes('Portal operativo'));
assert.equal((await call('owner@example.test','/operaciones')).status,200);
assert.equal((await call('owner@example.test','/api/ops/state')).status,200);
console.log('PASS HTTP access: role-specific root, protected finance routes and all attachments, denied unauthorized writes; no accounting leak.');

const asset={name:'Pelota de fisioterapia',category:'Fisioterapia',condition:'Bueno',quantity:2,location:'Sala',requestId:'asset-1',cost:27182};
for(const email of ['manager@example.test','care@example.test']){
 assert.equal((await call(email,'/api/ops/save','POST',{rev:0,action:'assetSave',data:asset})).status,400);
}
assert.equal(row.rev,0);
const saved=await call('owner@example.test','/api/ops/save','POST',{rev:0,action:'assetSave',data:asset});assert.equal(saved.status,200);
const {state:ownerState}=await (await call('owner@example.test','/api/ops/state')).json();
assert.equal(ownerState.assets[0].name,asset.name);
for(const email of ['manager@example.test','care@example.test']){
 const result=await (await call(email,'/api/ops/state')).json();
 assert(result.state.assets.some(a=>a.name===asset.name));
 assert(!JSON.stringify(result.state.assets).includes('27182'));
 assert.equal((await call(email,'/api/ops/save','POST',{rev:1,action:'assetArchive',data:{requestId:'forged-archive',id:ownerState.assets[0].id,reason:'Prueba'}})).status,400);
}
assert.equal(row.rev,1);assert.equal(JSON.parse(row.body).records[0].amount,999);
console.log('PASS HTTP Fisioterapia visible to both roles, cost and archive restricted');

// Document uploads and retrieval are protected independently of ordinary attachments.
const blobs=new Map();
env.BUCKET={async put(key,data,opts){blobs.set(key,{body:data,httpMetadata:opts.httpMetadata})},async get(key){return blobs.get(key)},async delete(key){blobs.delete(key)}};
const original=JSON.parse(row.body);original.staff=[{name:'Colaboradora A',active:true},{name:'Colaboradora A',active:true},{name:'Colaborador B',active:false,archived:true}];row.body=JSON.stringify(original);
const before=JSON.stringify({records:original.records,operations:original.operations,shifts:original.shifts});
const owner='owner@example.test',requestId=crypto.randomUUID(),pdf='%PDF-1.4\n% documento de prueba\n%%EOF';
const upload=(email,{index=0,name='Colaboradora A',revision=row.rev,type='INE',id=crypto.randomUUID(),bytes=pdf,filename='Identificación.pdf',contentType='application/pdf'}={})=>{
 const f=new FormData();for(const [k,v] of Object.entries({index,name,rev:revision,type,requestId:id,note:'Adjunto de prueba'}))f.append(k,String(v));f.append('file',new Blob([bytes],{type:contentType}),filename);
 return worker.fetch(new Request('https://renara.test/api/staff-documents',{method:'POST',headers:{'oai-authenticated-user-id':'id-'+email,'oai-authenticated-user-email':email,origin:'https://renara.test'},body:f}),env);
};
const startRev=row.rev;
for(const email of ['manager@example.test','care@example.test','unknown@example.test'])assert.equal((await upload(email)).status,403);
assert.equal((await upload(owner,{bytes:'<html>no es PDF</html>'})).status,400);
assert.equal((await upload(owner,{type:'invalido'})).status,400);
assert.equal((await upload(owner,{revision:-1})).status,409);
assert.equal((await upload(owner,{name:'Otra ficha'})).status,400);
assert.equal(row.rev,startRev);assert.equal(blobs.size,0);
const res=await upload(owner,{id:requestId});assert.equal(res.status,200);const savedDoc=await res.json(),doc=savedDoc.state.staffDocuments[0],path='/api/staff-documents/'+doc.id;
assert.equal(doc.profileId,savedDoc.state.staff[0].documentProfileId);assert.equal(doc.type,'INE');assert.equal(doc.filename,'Identificación.pdf');assert(!savedDoc.state.staff[1].documentProfileId);
assert.equal(blobs.size,1);assert.equal(row.rev,startRev+1);
assert.equal((await (await upload(owner,{id:requestId,revision:startRev})).json()).id,doc.id);assert.equal(blobs.size,1);assert.equal(row.rev,startRev+1);
const read=await call(owner,path);assert.equal(read.status,200);assert.equal(await read.text(),pdf);assert.match(read.headers.get('cache-control'),/no-store/);assert.match(read.headers.get('content-disposition'),/^attachment; filename\*=/);assert.equal(read.headers.get('x-content-type-options'),'nosniff');
assert.equal((await call(owner,'/api/attachment/'+doc.id)).status,404);
for(const email of ['manager@example.test','care@example.test','unknown@example.test']){
 assert.equal((await call(email,path)).status,403);
 assert.equal((await call(email,path,'POST',{action:'archive',index:0,name:'Colaboradora A',rev:row.rev})).status,403);
 const r=await call(email,'/api/ops/state');if(r.ok)assert(!JSON.stringify(await r.json()).includes(doc.filename));
}
assert.equal((await worker.fetch(new Request('https://renara.test'+path),env)).status,403);
assert.equal((await call(owner,path,'POST',{action:'archive',index:1,name:'Colaboradora A',rev:row.rev})).status,400);
assert.equal((await call(owner,path,'POST',{action:'archive',index:0,name:'Colaboradora A',rev:row.rev})).status,200);
assert.equal(JSON.parse(row.body).staffDocuments[0].archived,true);
assert.equal((await call(owner,path,'POST',{action:'restore',index:0,name:'Colaboradora A',rev:row.rev})).status,200);
assert.equal(JSON.parse(row.body).staffDocuments[0].history.length,2);
const second=await upload(owner,{index:1,type:'Contrato'});assert.equal(second.status,200);
const former=await upload(owner,{index:2,name:'Colaborador B',type:'Renuncia'});assert.equal(former.status,200);
let current=JSON.parse(row.body);
assert.equal(new Set(current.staff.map(p=>p.documentProfileId)).size,3);
current.staff[0].name='Colaboradora A corregida';current.staff[0].archived=true;current.staff[0].active=false;row.body=JSON.stringify(current);
assert.equal((await call(owner,path)).status,200);
assert.equal((await call(owner,path,'POST',{action:'archive',index:0,name:'Colaboradora A corregida',rev:row.rev})).status,200);
current=JSON.parse(row.body);
assert.equal(JSON.stringify({records:current.records,operations:current.operations,shifts:current.shifts}),before);
console.log('PASS private staff documents: upload, isolated storage, safe download, attachment namespace and permissions, per-profile identity, retries, validation, archived employees and no financial mutation');

// Initial authorized operational roles are materialized once from a server-side secret.
// Deactivation and later changes are never overwritten by the bootstrap.
const initialRev=row.rev;
env.RENARA_INITIAL_OPERATORS_JSON=JSON.stringify({batch:'test-initial-operators',people:[{name:'Encargada de prueba',email:'new-manager@example.test',role:'Encargada'},{name:'Enfermero de prueba',email:'new-care@example.test',role:'Personal de farmacia'}]});
assert.equal((await call('unrelated@example.test','/api/ops/state')).status,403);
assert.equal(row.rev,initialRev);
const setup=await call('new-manager@example.test','/api/ops/state');
assert.equal(setup.status,200);assert.equal((await setup.json()).state.role,'Encargada');assert.equal(row.rev,initialRev+1);
const newCare=await call('new-care@example.test','/api/ops/state');
assert.equal(newCare.status,200);assert.equal((await newCare.json()).state.role,'Personal de farmacia');
assert.equal(row.rev,initialRev+1);
assert.equal((await call('new-manager@example.test','/api/state')).status,403);
assert.equal((await call('new-care@example.test',path)).status,403);
const provisioned=(await (await call(owner,'/api/ops/state')).json()).state.access.filter(a=>a.email.startsWith('new-'));
assert.equal(provisioned.length,2);
assert.equal((await call(owner,'/api/ops/save','POST',{rev:row.rev,action:'access',data:{requestId:'turn-off-provisioned',...provisioned[0],active:false}})).status,200);
assert.equal((await call('new-manager@example.test','/api/ops/state')).status,403);
assert.equal((await call('new-care@example.test','/api/ops/state')).status,200);
assert.equal(JSON.parse(row.body).operations.access.filter(a=>a.email.startsWith('new-')).length,2);
console.log('PASS one-time access provisioning, private roles, no duplicate accounts, other users denied, manual deactivation persists');

// Both operational roles manage pharmacy stock without purchases, while scope and financial permissions remain enforced.
let operationalState=JSON.parse(row.body);operationalState.residents=[{name:'Residente de prueba',active:true,fee:12345,phone:'confidencial'}];row.body=JSON.stringify(operationalState);
const opSave=(email,action,data)=>call(email,'/api/ops/save','POST',{rev:row.rev,action,data:{requestId:crypto.randomUUID(),...data}});
const med=await (await opSave(owner,'pharmacySave',{scope:'General',category:'Insumos de enfermería',name:'Gasas',unit:'piezas',minimum:2})).json();
const stock={id:med.id,kind:'Entrada sin compra',quantity:4,at:'2026-11-22T08:00',reason:'Conteo'};
assert.equal((await opSave('care@example.test','stock',stock)).status,200);
assert.equal((await opSave('care@example.test','stock',{...stock,kind:'Entrada por compra',cost:100})).status,400);
const lotId=JSON.parse(row.body).operations.pharmacy.find(x=>x.id===med.id).lots[0].id;
assert.equal((await opSave('care@example.test','stock',{...stock,kind:'Salida',quantity:1,lotId})).status,200);
assert.equal((await opSave('care@example.test','stock',{...stock,kind:'Conteo físico',quantity:2,lotId})).status,200);
assert.equal((await opSave('manager@example.test','stock',stock)).status,200);
// A pharmacy-role user can document PRN without any fixed hours or daily use.
const prnData={scope:'Residente',resident:'Residente de prueba',category:'Medicamento',name:'PRN ficticio',unit:'piezas',minimum:1,administrationMode:'PRN',regimenStatus:'Vigente',dose:'Dosis documentada',route:'Vía documentada',indication:'Síntoma documentado',source:'Indicación profesional',dailyUse:0};
const prnRes=await opSave('care@example.test','pharmacySave',prnData);assert.equal(prnRes.status,200);const prnId=(await prnRes.json()).id;
assert.equal((await opSave('care@example.test','stock',{id:prnId,kind:'Entrada sin compra',quantity:6,at:'2026-11-22T08:00',reason:'Existencia registrada'})).status,200);
const prnLot=JSON.parse(row.body).operations.pharmacy.find(x=>x.id===prnId).lots[0].id;
const prnUse=await opSave('care@example.test','stock',{id:prnId,lotId:prnLot,kind:'Salida',use:'Consumo de medicamento',quantity:1,at:'2026-11-22T09:00',reason:'Consumo verificado'});assert.equal(prnUse.status,200);
const prnState=(await prnUse.json()).state.pharmacy.find(x=>x.id===prnId);assert.equal(prnState.regimen.administrationMode,'PRN');assert.equal(prnState.stock.available,5);assert.equal(prnState.stock.estimatedEnd,null);assert.equal(prnState.stock.nextScheduled,null);assert.equal(prnState.stock.dailyUse,null);
const belong={scope:'Residente',resident:'Residente de prueba',name:'Cepillo dental',category:'Higiene personal',condition:'Bueno',location:'Cajón',quantity:1,unit:'Piezas'};
const b=await opSave('care@example.test','assetSave',belong);assert.equal(b.status,200);const bid=(await b.json()).id;
assert.equal((await opSave('manager@example.test','assetSave',{...belong,id:bid,quantity:0,condition:'Agotado',reason:'Conteo real'})).status,200);
assert.equal((await opSave('care@example.test','assetSave',{...belong,id:bid,cost:4})).status,400);
assert.equal((await opSave('care@example.test','assetSave',{scope:'Renara',name:'Equipo no autorizado',category:'Electrónica',condition:'Bueno',location:'Oficina',quantity:1})).status,400);
const v=await (await call('care@example.test','/api/ops/state')).json();assert.equal(v.state.assets.find(x=>x.id===bid).condition,'Agotado');assert(!JSON.stringify(v.state).includes('12345'));assert(!JSON.stringify(v.state).includes('confidencial'));assert(!('staffDocuments' in v.state));
console.log('PASS HTTP authorized pharmacy movements and belongings inventory, purchases and resident financial data protected');

// Team-only access is separate from pharmacy and financial privileges.
let sharedState=JSON.parse(row.body);
sharedState.staff.push({name:'Operador prueba',active:true,rate:654321,daily:543210,payMode:'Por día o guardia'});
sharedState.shifts.push({id:'shared-shift',person:'Operador prueba',date:'2026-12-15',slot:'Noche',status:'Programada',attendance:'Programada',amount:876543,dailyAmount:876543,calendarManaged:true,note:'NOTA PRIVADA'});
sharedState.events=[{id:'e1',title:'Junta general',date:'2026-12-15',repeat:'Una vez',kind:'Fecha importante',note:'NOTA PRIVADA'}];
row.body=JSON.stringify(sharedState);
assert.equal((await opSave(owner,'access',{name:'Operador prueba',email:'team@example.test',role:'Colaborador',staffName:'Operador prueba',active:true})).status,200);
const shared=await (await call('team@example.test','/api/ops/state?week=2026-12-15')).json();
assert.equal(shared.state.role,'Colaborador');
assert.equal(shared.state.team.me.person,'Operador prueba');
assert.equal(shared.state.team.calendar.find(x=>x.date==='2026-12-15').night[0].person,'Operador prueba');
assert.equal(shared.state.team.calendar.find(x=>x.date==='2026-12-15').events[0].title,'Junta general');
for(const secret of ['654321','543210','876543','NOTA PRIVADA','Residente de prueba','Gasas'])assert(!JSON.stringify(shared.state).includes(secret),secret);
assert.equal(shared.state.pharmacy.length,0);
assert.equal((await call('team@example.test','/api/state')).status,403);
assert.equal((await call('team@example.test','/api/staff-documents')).status,403);
assert.equal((await opSave('team@example.test','stock',stock)).status,400);
const sharedTask=await opSave('team@example.test','teamActivity',{date:'2026-12-15',title:'Actividad de prueba',status:'Pendiente'});assert.equal(sharedTask.status,200);
const visibleTask=(await (await call('manager@example.test','/api/ops/state?week=2026-12-15')).json()).state.team.activities.find(x=>x.title==='Actividad de prueba');
assert.equal(visibleTask.person,'Operador prueba');
assert.equal(visibleTask.editable,false);
assert.equal((await opSave('manager@example.test','teamActivity',{id:visibleTask.id,date:'2026-12-15',title:'Una edición no autorizada',status:'Completada'})).status,400);
console.log('PASS HTTP team-only access, calendar projection and important dates, shared activity and private financial/clinical information');

// Additional authorized people can be provisioned independently without resetting earlier accounts.
const batchBefore=JSON.parse(row.body),beforeRecords=JSON.stringify(batchBefore.records);
env.RENARA_OPERATORS_BATCH_002=JSON.stringify({batch:'test-second-operator',people:[{name:'Fisioterapeuta de prueba',email:'new-physio@example.test',position:'Fisioterapeuta',role:'Personal de farmacia'}]});
const newPhysio=await call('new-physio@example.test','/api/ops/state');assert.equal(newPhysio.status,200);const physio=(await newPhysio.json()).state;assert.equal(physio.role,'Personal de farmacia');assert.equal(physio.team.me.position,'Fisioterapeuta');
assert.equal((await call('new-manager@example.test','/api/ops/state')).status,403); // must not reactivate prior deactivated account
assert.equal((await call('new-care@example.test','/api/ops/state')).status,200);
assert.equal((await call('new-physio@example.test','/api/state')).status,403);
assert.equal((await call('new-physio@example.test','/api/staff-documents')).status,403);
assert.equal((await opSave('new-physio@example.test','stock',{...stock,kind:'Conteo físico',lotId,quantity:2})).status,200);
const afterBatch=JSON.parse(row.body);assert.equal(afterBatch.operations.access.filter(a=>a.email==='new-physio@example.test').length,1);assert.equal(JSON.stringify(afterBatch.records),beforeRecords);
assert.equal(afterBatch.operations.access.find(a=>a.email==='new-physio@example.test').position,'Fisioterapeuta');
console.log('PASS independent additional provisioned access, same clinical permissions, professional title, previous access changes preserved');

// Multiple pending access batches in a single release remain independent and
// never expose administration or change financial history.
const pendingBefore=JSON.stringify(JSON.parse(row.body).records);
for(const [n,position] of [[3,'Pasante'],[4,'Enfermera']]){
 env['RENARA_OPERATORS_BATCH_00'+n]=JSON.stringify({batch:'test-operator-'+n,people:[{name:'Personal prueba '+n,email:'operator'+n+'@example.test',position,role:'Personal de farmacia'}]});
}
for(const [n,position] of [[3,'Pasante'],[4,'Enfermera']]){
 const email='operator'+n+'@example.test';
 const result=await call(email,'/api/ops/state');assert.equal(result.status,200);
 const state=(await result.json()).state;assert.equal(state.role,'Personal de farmacia');assert.equal(state.team.me.position,position);
 assert.equal((await call(email,'/api/state')).status,403);assert.equal((await call(email,'/api/staff-documents')).status,403);
}
const pendingAfter=JSON.parse(row.body);assert.equal(JSON.stringify(pendingAfter.records),pendingBefore);
assert.equal(pendingAfter.operations.access.filter(a=>/^operator[34]@example\.test$/.test(a.email)).length,2);
console.log('PASS two simultaneous pending staff batches, correct roles and preserved accounting');

// Monthly peer feedback: any authorized collaborator can evaluate another active
// person; only the original author or administration may change an evaluation.
{
assert.equal((await opSave(owner,'access',{name:'Colaboradora A',email:'peer@example.test',role:'Colaborador',staffName:'Colaboradora A',active:true})).status,200);
const financialBeforeFeedback=JSON.stringify(JSON.parse(row.body).records);
const feedback={person:'Colaboradora A',date:'2026-10-03',title:'Actividades grupales completadas durante el turno',unit:'actividades',target:5,actual:4,direction:'Al menos',note:'Completó 4 de 5. Preparar materiales antes del turno.',evaluator:'Identidad falsificada'};
const first=await opSave('team@example.test','teamIndicator',feedback);assert.equal(first.status,200);const feedbackId=(await first.json()).id;
const second=await opSave('peer@example.test','teamIndicator',{...feedback,person:'Operador prueba',date:'2026-10-25',actual:5,note:'Completó las cinco actividades.'});assert.equal(second.status,200);const secondId=(await second.json()).id;
const prior=await opSave('team@example.test','teamIndicator',{...feedback,date:'2026-09-30'});assert.equal(prior.status,200);
const monthState=async email=>(await (await call(email,'/api/ops/state?week=2026-12-15&indicatorMonth=2026-10')).json()).state.team;
for(const email of ['team@example.test','peer@example.test','manager@example.test','care@example.test','owner@example.test']){
 const t=await monthState(email);assert.equal(t.indicatorMonth,'2026-10');assert.equal(t.indicators.length,2);
 const x=t.indicators.find(x=>x.id===feedbackId);assert.equal(x.person,'Colaboradora A');assert.equal(x.evaluator,'Operador prueba');assert.equal(x.actual,4);assert.equal(x.editable,['team@example.test','owner@example.test'].includes(email));assert(!('owner' in x));assert(!('email' in x));
 assert.equal(t.indicators.find(x=>x.id===secondId).evaluator,'Colaboradora A');
}
assert.equal((await opSave('peer@example.test','teamIndicator',{...feedback,id:feedbackId,actual:5})).status,400);
assert.equal((await opSave('peer@example.test','teamIndicatorArchive',{id:feedbackId})).status,400);
assert.equal((await opSave('team@example.test','teamIndicator',{...feedback,person:'No existe'})).status,400);
assert.equal((await opSave('team@example.test','teamIndicator',{...feedback,actual:''})).status,400);
assert.equal((await opSave('team@example.test','teamIndicator',{...feedback,note:''})).status,400);
assert.equal((await opSave('team@example.test','teamIndicator',{...feedback,unit:'%',actual:150})).status,400);
assert.equal((await opSave('team@example.test','teamIndicator',{...feedback,id:feedbackId,actual:5})).status,200);
assert.equal((await monthState('peer@example.test')).indicators.find(x=>x.id===feedbackId).actual,5);
assert.equal(JSON.stringify(JSON.parse(row.body).records),financialBeforeFeedback);
assert.equal((await call('team@example.test','/api/ops/state?indicatorMonth=invalid')).status,400);
console.log('PASS monthly peer indicators: multiple authors, measurable outcomes, author-only editing, month filter, no finance changes');
}

// Inventory evidence: private, scoped to the asset, no financial changes.
// Fixtures are a small PNG and a WebP generated only for this isolated test.
{
const photoBase='/api/ops/asset-photos',png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jwZEAAAAASUVORK5CYII=','base64')),webp=Uint8Array.from(Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64'));
const office={scope:'Renara',name:'Carpetas de prueba',category:'Papelería',condition:'Bueno',location:'Oficina',quantity:3};
const fisio={scope:'Renara',name:'Equipo foto prueba',category:'Fisioterapia',condition:'Bueno',location:'Sala',quantity:1};
const bodyBefore=JSON.parse(row.body),finance=JSON.stringify(bodyBefore.records),bucketBefore=blobs.size;
const postPhotos=(email,d,{revision=row.rev,id=crypto.randomUUID(),files=[{bytes:png,name:'prueba.png',type:'image/png'}],origin='https://renara.test'}={})=>{
 const f=new FormData();f.append('data',JSON.stringify({...d,requestId:id}));f.append('rev',String(revision));
 for(const a of files)f.append('photo',new Blob([a.bytes],{type:a.type}),a.name);
 return worker.fetch(new Request('https://renara.test'+photoBase,{method:'POST',headers:{'oai-authenticated-user-id':'id-'+email,'oai-authenticated-user-email':email,origin},body:f}),env);
};
const originalRev=row.rev;
assert.equal((await postPhotos('team@example.test',fisio)).status,403);
assert.equal((await postPhotos('unknown@example.test',fisio)).status,403);
assert.equal((await postPhotos('care@example.test',office)).status,400);
assert.equal((await postPhotos(owner,office,{revision:originalRev-1})).status,409);
assert.equal((await postPhotos(owner,office,{origin:'https://other.test'})).status,403);
assert.equal((await postPhotos(owner,office,{files:[{bytes:'<svg/>',type:'image/png',name:'danger.png'}]})).status,400);
assert.equal((await postPhotos(owner,office,{files:[{bytes:pdf,type:'application/pdf',name:'document.pdf'}]})).status,400);
assert.equal((await postPhotos(owner,office,{files:Array(6).fill({bytes:png,name:'p.png',type:'image/png'})})).status,400);
assert.equal((await postPhotos(owner,office,{files:[{bytes:new Uint8Array(5_000_001),type:'image/png',name:'large.png'}]})).status,400);
assert.equal(row.rev,originalRev);assert.equal(blobs.size,bucketBefore);
const token=crypto.randomUUID(),create=await postPhotos(owner,office,{id:token,files:[{bytes:png,name:'foto.png',type:'image/png'},{bytes:webp,name:'foto.webp',type:'image/webp'}]});
assert.equal(create.status,200,await create.clone().text());const created=await create.json(),officeId=created.id,a=created.state.assets.find(x=>x.id===officeId);
assert.equal(a.category,'Papelería');assert.equal(a.photos.length,2);assert.equal(blobs.size,bucketBefore+2);
const firstPhoto=a.photos[0],url=photoBase+'/'+officeId+'/'+firstPhoto.id;
let image=await call(owner,url);assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png');assert.match(image.headers.get('cache-control'),/private, no-store/);assert.match(image.headers.get('content-disposition'),/^inline/);assert.deepEqual(new Uint8Array(await image.arrayBuffer()),png);
assert.match((await call(owner,url+'?download=1')).headers.get('content-disposition'),/^attachment/);
for(const email of ['care@example.test','manager@example.test','team@example.test','unknown@example.test'])assert([403,404].includes((await call(email,url)).status));
assert.equal((await worker.fetch(new Request('https://renara.test'+url),env)).status,403);
assert.equal((await call(owner,'/api/attachment/'+firstPhoto.id)).status,404);
const repeat=await postPhotos(owner,office,{id:token,revision:originalRev});assert.equal(repeat.status,200);assert.equal((await repeat.json()).id,officeId);assert.equal(blobs.size,bucketBefore+2);assert.equal(row.rev,originalRev+1);
const regularEdit=await opSave(owner,'assetSave',{...office,id:officeId,quantity:4});assert.equal(regularEdit.status,200);assert.equal((await regularEdit.json()).state.assets.find(x=>x.id===officeId).photos.length,2);
const additional=await postPhotos(owner,{...office,id:officeId,quantity:4});assert.equal(additional.status,200);assert.equal((await additional.json()).state.assets.find(x=>x.id===officeId).photos.length,3);
// Removing photos is admin-only and must not change other assets, quantities or financial records.
const beforeRemoval=JSON.parse(row.body).operations.assets.find(x=>x.id===officeId),keep=beforeRemoval.photos[1].id,remove=beforeRemoval.photos[0].id;
const badRemove=await opSave(owner,'assetSave',{...office,id:officeId,quantity:4,removedPhotoIds:['not-a-photo']});assert.equal(badRemove.status,400);
const removed=await opSave(owner,'assetSave',{...office,id:officeId,quantity:4,removedPhotoIds:[remove]});assert.equal(removed.status,200,await removed.clone().text());const afterRemoval=(await removed.json()).state.assets.find(x=>x.id===officeId);assert.equal(afterRemoval.quantity,4);assert.equal(afterRemoval.photos.length,2);assert(afterRemoval.photos.some(x=>x.id===keep));assert(!afterRemoval.photos.some(x=>x.id===remove));assert(afterRemoval.history.some(x=>x.kind==='Fotografías retiradas'));assert.equal((await call(owner,url)).status,404);
const replaceResult=await postPhotos(owner,{...office,id:officeId,quantity:4,removedPhotoIds:afterRemoval.photos.map(x=>x.id)});assert.equal(replaceResult.status,200,await replaceResult.clone().text());const replacement=(await replaceResult.json()).state.assets.find(x=>x.id===officeId);assert.equal(replacement.photos.length,1);assert.equal(replacement.quantity,4);assert.equal((await call(owner,photoBase+'/'+officeId+'/'+keep)).status,404);
const empty=await opSave(owner,'assetSave',{...office,id:officeId,quantity:4,removedPhotoIds:[replacement.photos[0].id]});assert.equal(empty.status,200);assert.equal((await empty.json()).state.assets.find(x=>x.id===officeId).photos.length,0);
const fisioResult=await postPhotos('care@example.test',fisio);assert.equal(fisioResult.status,200);const fis=await fisioResult.json(),fa=fis.state.assets.find(x=>x.id===fis.id);
assert.equal(fa.photos.length,1);assert.equal((await opSave('care@example.test','assetSave',{...fisio,id:fa.id,removedPhotoIds:[fa.photos[0].id]})).status,400);assert(!('by' in fa.photos[0]));assert(!('cost' in fa));const fisUrl=photoBase+'/'+fa.id+'/'+fa.photos[0].id;
assert.equal((await call('manager@example.test',fisUrl)).status,200);assert.equal((await call('team@example.test',fisUrl)).status,403);
for(const email of [owner,'care@example.test','manager@example.test']){
 const persisted=(await (await call(email,'/api/ops/state')).json()).state.assets.find(x=>x.id===fa.id);assert.equal(persisted.photos[0].id,fa.photos[0].id);
 const stored=await call(email,fisUrl);assert.equal(stored.status,200);assert.deepEqual(new Uint8Array(await stored.arrayBuffer()),png);
}
assert.equal((await call(owner,photoBase+'/'+fa.id+'/'+firstPhoto.id)).status,404);
const belongingResult=await postPhotos('manager@example.test',{...belong,name:'Pertenencia con evidencia'});assert.equal(belongingResult.status,200);const bp=await belongingResult.json(),ba=bp.state.assets.find(x=>x.id===bp.id);
assert.equal((await call('care@example.test',photoBase+'/'+ba.id+'/'+ba.photos[0].id)).status,200);
assert.equal((await opSave(owner,'assetArchive',{id:fa.id,reason:'Baja de prueba'})).status,200);
assert.equal((await call('care@example.test',fisUrl)).status,404);assert.equal((await call(owner,fisUrl)).status,200);
assert.equal((await postPhotos(owner,{...fisio,id:fa.id})).status,400);
// Storage failure on second upload must not create the new record or leave uploaded bytes.
const oldPut=env.BUCKET.put;let attempt=0;const failureRev=row.rev,failureSize=blobs.size;
env.BUCKET.put=async(key,data,opts)=>{if(++attempt===2)throw Error('simulated storage failure');return oldPut(key,data,opts)};
try{assert.equal((await postPhotos(owner,{...office,name:'Fallo simulado'},{files:[{bytes:png,name:'a.png',type:'image/png'},{bytes:png,name:'b.png',type:'image/png'}]})).status,503);assert.equal(row.rev,failureRev);assert.equal(blobs.size,failureSize);}finally{env.BUCKET.put=oldPut;}
// Concurrent save: known failed compare-and-swap removes only the just-uploaded object.
env.BUCKET.put=async(key,data,opts)=>{await oldPut(key,data,opts);row={...row,rev:row.rev+1}};
try{assert.equal((await postPhotos(owner,{...office,name:'Conflicto simulado'})).status,409);assert.equal(blobs.size,failureSize);assert(!JSON.parse(row.body).operations.assets.some(x=>x.name==='Conflicto simulado'));}finally{env.BUCKET.put=oldPut;}
assert.equal(JSON.stringify(JSON.parse(row.body).records),finance);
console.log('PASS inventory stationery, evidence creation and edits, protected scoped retrieval, retries, invalid file validation, archived permissions, storage failure and CAS rollback, no finance changes');
}

// Activity evidence is shared only with authenticated active staff; edits
// use the existing author/assignee/admin rules and reuse private storage.
{
 const base='/api/ops/activity-photos',week='2026-12-15',date=week,member='team@example.test',other='manager@example.test';
 const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jwZEAAAAASUVORK5CYII=','base64'));
 const payload={title:'Taller de prueba',date,objective:'Practicar asociaciones y favorecer la convivencia',status:'Pendiente',note:'Materiales preparados'};
 const finance=JSON.stringify(JSON.parse(row.body).records),revBefore=row.rev,sizeBefore=blobs.size;
 const upload=(email,d,{revision=row.rev,requestId=crypto.randomUUID(),files=[{bytes:png,name:'prueba.png',type:'image/png'}],origin='https://renara.test'}={})=>{
  const f=new FormData();f.append('data',JSON.stringify({...d,requestId}));f.append('rev',String(revision));
  for(const a of files)f.append('photo',new Blob([a.bytes],{type:a.type}),a.name);
  return worker.fetch(new Request('https://renara.test'+base+'?week='+week,{method:'POST',headers:{'oai-authenticated-user-id':'id-'+email,'oai-authenticated-user-email':email,origin},body:f}),env);
 };
 assert.equal((await upload('unknown@example.test',payload)).status,403);
 assert.equal((await upload(member,payload,{origin:'https://other.test'})).status,403);
 assert.equal((await upload(member,payload,{revision:revBefore-1})).status,409);
 assert.equal((await upload(member,payload,{files:[{bytes:'<svg/>',type:'image/png',name:'not.png'}]})).status,400);
 assert.equal((await upload(member,payload,{files:Array(6).fill({bytes:png,name:'p.png',type:'image/png'})})).status,400);
 assert.equal((await upload(member,payload,{files:[{bytes:new Uint8Array(5_000_001),type:'image/png',name:'large.png'}]})).status,400);
 assert.equal(row.rev,revBefore);assert.equal(blobs.size,sizeBefore);
 const requestId=crypto.randomUUID(),res=await upload(member,payload,{requestId});
 assert.equal(res.status,200,await res.clone().text());
 const created=await res.json(),id=created.id,a=created.state.team.activities.find(x=>x.id===id);
 assert.equal(a.objective,payload.objective);assert.equal(a.photos.length,1);assert(!('by' in a.photos[0]));
 const first=a.photos[0].id,url=base+'/'+id+'/'+first;
 for(const email of [owner,member,other,'care@example.test']){
  const view=(await (await call(email,'/api/ops/state?week='+week)).json()).state;
  const act=view.team.activities.find(x=>x.id===id);assert.equal(act.objective,payload.objective);assert.equal(act.photos[0].id,first);
  const image=await call(email,url);assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png');assert.match(image.headers.get('cache-control'),/private, no-store/);assert.deepEqual(new Uint8Array(await image.arrayBuffer()),png);
 }
 assert.equal((await call('unknown@example.test',url)).status,403);assert.equal((await worker.fetch(new Request('https://renara.test'+url),env)).status,403);
 assert.match((await call(member,url+'?download=1')).headers.get('content-disposition'),/^attachment/);
 assert.equal((await call(owner,'/api/ops/asset-photos/'+id+'/'+first)).status,404);
 const retry=await upload(member,payload,{requestId,revision:revBefore});assert.equal(retry.status,200);assert.equal((await retry.json()).id,id);assert.equal(blobs.size,sizeBefore+1);
 assert.equal((await upload(other,{...payload,id,objective:'Edición ajena'})).status,400);assert.equal(blobs.size,sizeBefore+1);
 // An old client that omits the new objective should not erase it.
 const {objective,...oldClient}=payload;
 assert.equal((await opSave(member,'teamActivity',{...oldClient,id,status:'Completada'})).status,200);
 let saved=JSON.parse(row.body).operations.teamActivities.find(x=>x.id===id);
 assert.equal(saved.objective,objective);assert.equal(saved.photos.length,1);
 const updated=await upload(member,{...payload,id,objective:'Objetivo actualizado',status:'Completada'});assert.equal(updated.status,200);
 saved=JSON.parse(row.body).operations.teamActivities.find(x=>x.id===id);assert.equal(saved.objective,'Objetivo actualizado');assert.equal(saved.photos.length,2);assert.equal(saved.photos[0].id,first);
 const oldRecord=JSON.parse(row.body).operations.teamActivities.find(x=>x.title==='Actividad de prueba');
 assert.equal((await upload(owner,{...payload,id:oldRecord.id,person:oldRecord.person})).status,200);
 const assigned=await opSave(owner,'teamActivity',{...payload,person:'Operador prueba'});assert.equal(assigned.status,200);
 const assignedId=(await assigned.json()).id;
 assert.equal((await upload(member,{...payload,id:assignedId})).status,200);
 const previousSize=blobs.size,previousRev=row.rev,oldPut=env.BUCKET.put;let attempts=0;
 env.BUCKET.put=async(...args)=>{if(++attempts===2)throw Error('simulated failure');return oldPut(...args)};
 try{assert.equal((await upload(member,{...payload,title:'Fallo simulado'},{files:Array(2).fill({bytes:png,name:'test.png',type:'image/png'})})).status,503);assert.equal(blobs.size,previousSize);assert.equal(row.rev,previousRev);}finally{env.BUCKET.put=oldPut}
 env.BUCKET.put=async(...args)=>{await oldPut(...args);row={...row,rev:row.rev+1}};
 try{assert.equal((await upload(member,{...payload,title:'Conflicto simulado'})).status,409);assert.equal(blobs.size,previousSize);assert(!JSON.parse(row.body).operations.teamActivities.some(x=>x.title==='Conflicto simulado'));}finally{env.BUCKET.put=oldPut}
 assert.equal((await opSave(member,'teamActivityArchive',{id})).status,200);assert.equal((await call(owner,url)).status,404);assert.equal((await call(member,url)).status,404);assert.equal((await upload(member,{...payload,id})).status,400);
 assert.equal(JSON.stringify(JSON.parse(row.body).records),finance);
 console.log('PASS shared activity objectives and private evidence, author/assignee/admin editing, backwards compatibility, retry and storage rollback, archived privacy, no finance changes');
}

// Physical pantry counts are independent of financial purchases and estimates.
{
 const manager='manager@example.test',care='care@example.test',member='pantry-colaborador@example.test',owner='owner@example.test';
 const fixture=JSON.parse(row.body);fixture.operations.access.push({email:member,role:'Colaborador',active:true,name:'Colaborador de prueba'});
 const food={id:'pantry-catalog-food-test',name:'Arroz de prueba',category:'Alimentos y supermercado',unit:'kg',price:987123};
 const wrong={id:'pantry-catalog-cleaning-test',name:'Limpieza de prueba',category:'Limpieza',unit:'L'};
 fixture.superProducts=[...(fixture.superProducts||[]),food,wrong];
 row.body=JSON.stringify(fixture);
 const safeBefore=JSON.stringify({records:fixture.records,superProducts:fixture.superProducts,superPurchases:fixture.superPurchases,superDepletions:fixture.superDepletions,shoppingLists:fixture.shoppingLists});
 const save=(email,action,data,requestId=crypto.randomUUID())=>call(email,'/api/ops/save','POST',{rev:row.rev,action,data:{...data,requestId}});
 const view=async email=>(await (await call(email,'/api/ops/state')).json()).state;
 const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
 const fields={productId:food.id,quantity:5.5,minimum:2,at:now,note:'Conteo inicial'};
 assert.equal((await view(manager)).pantry.length,0);
 for(const email of [care,member]){
  assert.equal((await save(email,'pantrySave',fields)).status,400);
  assert.deepEqual((await view(email)).pantry,[]);
 }
 for(const bad of [{...fields,quantity:-1},{...fields,minimum:-1},{...fields,quantity:''},{...fields,at:'2099-01-01T00:00'},{...fields,productId:wrong.id},{name:food.name,unit:'L',quantity:2,minimum:1,at:now},{name:'Huevos prueba',unit:'pza',quantity:2.5,minimum:1,at:now}])assert.equal((await save(manager,'pantrySave',bad)).status,400);
 const initial=await save(manager,'pantrySave',fields,'pantry-count-first');assert.equal(initial.status,200,await initial.clone().text());const result=await initial.json(),id=result.id,p=result.state.pantry[0];
 assert.equal(p.name,food.name);assert.equal(p.unit,'kg');assert.equal(p.quantity,5.5);assert.equal(p.minimum,2);assert.equal(p.status,'Disponible');assert.equal(p.productId,food.id);assert(!JSON.stringify(result.state).includes('987123'));
 assert.equal((await save(manager,'pantrySave',fields,'pantry-count-first')).status,200);assert.equal((await view(manager)).pantry.length,1);
 assert.equal((await save(owner,'pantrySave',fields)).status,400);
 assert.equal((await save(manager,'pantrySave',{name:food.name,unit:'kg',quantity:4,minimum:1,at:now})).status,400);
 assert.equal((await save(manager,'pantrySave',{id,unit:'L',quantity:1,minimum:1,at:now})).status,400);
 assert.equal((await save(manager,'pantrySave',{id,quantity:1,minimum:2,at:'2020-01-01T12:00'})).status,400);
 const custom=await save(manager,'pantrySave',{name:'Huevos pantry prueba',unit:'pza',quantity:12,minimum:4,at:now});assert.equal(custom.status,200);const customId=(await custom.json()).id;
 assert.equal((await save(manager,'pantryNotify',{id:customId,quantity:''})).status,400);
 const prevent=await save(manager,'pantryNotify',{id:customId,quantity:24,note:'Para siguiente menú'});assert.equal(prevent.status,200);const prev=await prevent.json();assert.equal(prev.state.requests.find(x=>x.id===prev.id).type,'Solicitud');
 const counted=await save(manager,'pantrySave',{id,quantity:2,minimum:2,at:now,note:'Quedan 2 kg'});assert.equal(counted.status,200);const low=(await counted.json()).state.pantry.find(x=>x.id===id);assert.equal(low.status,'Por agotarse');assert.equal(low.history[0].quantity,5.5);
 const notify=await save(manager,'pantryNotify',{id,quantity:3,note:'Comprar esta semana'},'pantry-notify-one');assert.equal(notify.status,200);const n=await notify.json(),r=n.state.requests.find(x=>x.id===n.id);assert.equal(r.type,'Por agotarse');assert.equal(r.quantity,3);assert.equal(r.pantryId,id);assert.equal(r.productId,food.id);assert.equal(r.depletionRecorded,false);assert.match(r.note,/Conteo físico: 2 kg/);
 assert.equal((await save(manager,'pantryNotify',{id,quantity:3},'pantry-notify-one')).status,200);assert.equal((await save(manager,'pantryNotify',{id,quantity:3})).status,400);
 for(const email of [care,member]){
  assert.equal((await save(email,'pantryNotify',{id,quantity:3})).status,400);
  const state=await view(email);assert.deepEqual(state.pantry,[]);assert(!state.requests.some(x=>x.pantryId===id));
 }
 assert.equal((await save(owner,'decision',{id:n.id,status:'Rechazada',note:'Revisado'})).status,200);
 const zero=await save(manager,'pantrySave',{id,quantity:0,minimum:2,at:now});assert.equal(zero.status,200);assert.equal((await zero.json()).state.pantry.find(x=>x.id===id).status,'Agotado');
 const empty=await save(manager,'pantryNotify',{id,quantity:5});assert.equal(empty.status,200);const e=await empty.json();assert.equal(e.state.requests.find(x=>x.id===e.id).type,'Agotado');assert.equal(e.state.requests.find(x=>x.id===e.id).depletionRecorded,false);
 const s=JSON.parse(row.body);assert.equal(JSON.stringify({records:s.records,superProducts:s.superProducts,superPurchases:s.superPurchases,superDepletions:s.superDepletions,shoppingLists:s.shoppingLists}),safeBefore);
 // An explicit approval can generate a shopping list using the existing flow.
 assert.equal((await save(owner,'decision',{id:e.id,status:'Aprobada',note:'Comprar'})).status,200);
 const list=await save(owner,'approvedList',{name:'Reposición despensa prueba',date:now.slice(0,10)});assert.equal(list.status,200,await list.clone().text());const listId=(await list.json()).id;
 const final=JSON.parse(row.body);assert(final.shoppingLists.find(x=>x.id===listId).items.some(x=>x.productId===food.id&&x.quantity===5));assert.deepEqual(final.records,fixture.records);assert.deepEqual(final.superPurchases||[],fixture.superPurchases||[]);assert.deepEqual(final.superDepletions||[],fixture.superDepletions||[]);
 assert.equal((await view(owner)).pantry.find(x=>x.id===id).quantity,0);
 console.log('PASS pantry HTTP: physical counts, minima/status, audit, exact units, independent inventory, deduplication, permission isolation, replenishment notices and approved list without accounting or consumption mutation');
}

// Exercise the pantry UI builder, including catalog linkage and replenishment dialog.
{
 const ui=readFileSync(new URL('../dist/client/operations-ui.js',import.meta.url),'utf8');
 let form,context={cur:()=>({products:[{id:'food',name:'Arroz',category:'Alimentos y supermercado',unit:'kg'},{id:'clean',name:'Jabón',category:'Limpieza',unit:'L'}],pantry:[{id:'a',name:'Arroz',unit:'kg',quantity:2,minimum:2,at:'2026-12-04T09:00',status:'Por agotarse',history:[]},{id:'b',name:'Leche',unit:'L',quantity:0,minimum:1,at:'2026-12-04T09:00',status:'Agotado',pendingNotice:{type:'Agotado',status:'Pendiente'},history:[]},{id:'c',name:'Huevo',unit:'pza',quantity:12,minimum:4,at:'2026-12-04T09:00',status:'Disponible',history:[]}]}),ctl:{pantrySearch:'',pantryFilter:'Todos'},dialog:(title,html,submit,setup)=>{form={title,html,submit,setup}},save:()=>{}};
 vm.createContext(context);vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' const pantryItems='),ui.indexOf(' function assetView(')),context);
 const all=vm.runInContext('pantryView("")',context);assert.match(all,/Inventario de despensa y cocina/);assert.match(all,/Arroz/);assert.match(all,/Leche/);assert.match(all,/Huevo/);assert.match(all,/Último conteo/);assert.match(all,/Aviso existente: Agotado · Pendiente/);assert(!all.includes('data-op="pantryNotify" data-value="b"'));
 context.ctl.pantryFilter='Por agotarse';const low=vm.runInContext('pantryRows()',context);assert.match(low,/Arroz/);assert(!low.includes('Leche'));assert(!low.includes('Huevo'));
 vm.runInContext('pantryForm("")',context);assert.match(form.html,/Existencias físicas actuales/);assert.match(form.html,/Mínimo para avisar reposición/);assert.match(form.html,/Arroz/);assert(!form.html.includes('Jabón'));
 const fields={productId:{value:'food'},name:{value:''},unit:{value:'pza'}};form.setup(fields);assert.equal(fields.name.value,'Arroz');assert.equal(fields.name.readOnly,true);assert.equal(fields.unit.value,'kg');assert.equal(fields.unit.disabled,true);
 vm.runInContext('pantryForm("a")',context);assert.match(form.html,/name="quantity" type="number" value="2"/);assert(!form.html.includes('name="productId"'));
 vm.runInContext('pantryNotify("a")',context);assert.match(form.html,/Cantidad que se necesita comprar/);assert.match(form.html,/No registra un gasto/);
 console.log('PASS pantry UI: physical availability and minima, status filter, catalog pick, existing count edit, pending notice and replenishment controls');
}

// Mistaken low-stock notices can be cancelled without inventing a physical count.
{
 const manager='manager@example.test',care='care@example.test',member='pantry-colaborador@example.test',owner='owner@example.test';
 const save=(email,action,data,requestId=crypto.randomUUID())=>call(email,'/api/ops/save','POST',{rev:row.rev,action,data:{...data,requestId}});
 const view=async email=>(await (await call(email,'/api/ops/state')).json()).state;
 const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
 const fixture=JSON.parse(row.body);
 const financial=s=>JSON.stringify({records:s.records,superProducts:s.superProducts,superPurchases:s.superPurchases,superDepletions:s.superDepletions,shoppingLists:s.shoppingLists});
 const safe=financial(fixture);
 const fields={type:'Por agotarse',category:'Alimentos',product:'Pasta capturada por error',unit:'kg',quantity:5,at:now};
 const res=await save(manager,'request',fields);assert.equal(res.status,200);const created=await res.json(),id=created.id;
 assert.equal(created.state.requests.find(x=>x.id===id).canCancel,true);
 for(const email of [care,member])assert.equal((await save(email,'requestCancel',{id,reason:'No autorizado'})).status,400);
 assert.equal((await save(manager,'requestCancel',{id,reason:''})).status,400);
 const outsider=await save(owner,'request',{...fields,product:'Otro aviso'});assert.equal(outsider.status,200);const unrelated=(await outsider.json()).id;
 assert.equal((await save(manager,'requestCancel',{id:unrelated,reason:'Ajeno'})).status,400);
 assert.equal((await view(manager)).requests.find(x=>x.id===unrelated).canCancel,false);
 const cancelled=await save(manager,'requestCancel',{id,reason:'Era el conteo de cocina'},'cancel-mistaken-pantry-notice');assert.equal(cancelled.status,200);const n=(await cancelled.json()).state.requests.find(x=>x.id===id);
 assert.equal(n.status,'Cancelada');assert.equal(n.cancelReason,'Era el conteo de cocina');assert.equal(n.cancelledBy,manager);assert.equal(n.canCancel,false);
 assert.equal((await save(manager,'requestCancel',{id,reason:'Era el conteo de cocina'},'cancel-mistaken-pantry-notice')).status,200);
 assert.equal((await save(manager,'requestCancel',{id,reason:'Duplicada'})).status,400);
 assert.equal((await save(owner,'decision',{id,status:'Aprobada'})).status,400);
 assert.equal((await save(owner,'requestCancel',{id:unrelated,reason:'Capturado por error'})).status,200);
 assert.equal((await view(manager)).pantry.some(p=>p.name===fields.product),false);
 const linkedToList=fixture.operations.requests.find(r=>r.listId&&r.category==='Alimentos');assert(linkedToList);
 assert.equal((await save(owner,'requestCancel',{id:linkedToList.id,reason:'No borrar la lista'})).status,400);
 // Linked depletion records are protected even if a request has not yet been approved.
 const state=JSON.parse(row.body);state.operations.requests.push({id:'protected-depletion',type:'Agotado',category:'Alimentos',product:'Agotamiento vinculado',status:'Pendiente',depletionId:'historical-depletion',createdBy:{email:manager},at:now,unit:'kg'});row.body=JSON.stringify(state);
 assert.equal((await save(owner,'requestCancel',{id:'protected-depletion',reason:'No alterar consumo'})).status,400);
 assert.equal((await save(manager,'requestCancel',{id:'protected-depletion',reason:'No alterar consumo'})).status,400);
 // Pantry removal is reversible, preserves quantities and history, and rejects duplicate restoration.
 const item={name:'Pasta capturada por error',unit:'kg',quantity:5,minimum:1,at:now};
 const newCount=await save(manager,'pantrySave',item);assert.equal(newCount.status,200);const pid=(await newCount.json()).id;
 assert.equal((await save(manager,'pantrySave',{id:pid,quantity:4,minimum:1,at:now})).status,200);
 for(const email of [care,member])assert.equal((await save(email,'pantryArchive',{id:pid,reason:'No autorizado'})).status,400);
 assert.equal((await save(manager,'pantryArchive',{id:pid,reason:''})).status,400);
 const notice=await save(manager,'pantryNotify',{id:pid,quantity:1});assert.equal(notice.status,200);const nid=(await notice.json()).id;
 assert.equal((await save(manager,'pantryArchive',{id:pid,reason:'No borrar aviso'})).status,400);
 assert.equal((await save(manager,'requestCancel',{id:nid,reason:'Aviso equivocado'})).status,200);
 const remove=await save(manager,'pantryArchive',{id:pid,reason:'Capturado dos veces'},'pantry-delete-test');assert.equal(remove.status,200);const removed=(await remove.json()).state.pantry.find(p=>p.id===pid);
 assert.equal(removed.archived,true);assert.equal(removed.status,'Eliminado');assert.equal(removed.quantity,4);assert.equal(removed.history[0].quantity,5);assert.equal(removed.archiveReason,'Capturado dos veces');
 assert.equal((await save(manager,'pantryArchive',{id:pid,reason:'Capturado dos veces'},'pantry-delete-test')).status,200);
 assert.equal((await save(manager,'pantrySave',{id:pid,quantity:2,minimum:1,at:now})).status,400);
 assert.equal((await save(manager,'pantryNotify',{id:pid,quantity:1})).status,400);
 const replacement=await save(manager,'pantrySave',item);assert.equal(replacement.status,200);const replacementId=(await replacement.json()).id;
 assert.equal((await save(owner,'pantryRestore',{id:pid,reason:'Duplicado'})).status,400);
 assert.equal((await save(manager,'pantryArchive',{id:replacementId,reason:'Conservar ficha original'})).status,200);
 const restored=await save(owner,'pantryRestore',{id:pid,reason:'Restaurar ficha original'});assert.equal(restored.status,200);const p=(await restored.json()).state.pantry.find(p=>p.id===pid);
 assert.equal(p.archived,false);assert.equal(p.status,'Disponible');assert.equal(p.quantity,4);assert.equal(p.archiveHistory.length,2);
 assert.equal(financial(JSON.parse(row.body)),safe);
 console.log('PASS pantry corrections HTTP: mistaken notice cancellation; role and ownership checks; linked list/depletion protection; no implicit count; reversible removal, archive audit, duplicate guard, unchanged ledger/purchases');
}

// Verify actual rendered controls and filtering for corrected records.
{
 const ui=readFileSync(new URL('../dist/client/operations-ui.js',import.meta.url),'utf8');
 let captured;
 const reqs=[{id:'err',product:'Arroz equivocado',type:'Por agotarse',category:'Alimentos',status:'Pendiente',canCancel:true,quantity:5,unit:'kg',at:'2026-12-04T10:00'},{id:'gone',product:'Leche cancelada',type:'Por agotarse',category:'Alimentos',status:'Cancelada',cancelReason:'Capturado por error',at:'2026-12-04T10:00',canCancel:false}];
 const pantry=[{id:'active',name:'Pasta',quantity:5,minimum:1,unit:'kg',status:'Disponible',at:'2026-12-04T10:00'},{id:'removed',name:'Leche retirada',quantity:2,minimum:1,unit:'L',archived:true,status:'Eliminado',archiveReason:'Duplicado',at:'2026-12-04T10:00'}];
 const context={cur:()=>({requests:reqs,pantry}),admin:()=>false,ctl:{filter:'Pendientes',pantrySearch:'',pantryFilter:'Todos'},findReq:id=>reqs.find(r=>r.id===id),dialog:(title,html,submit)=>{captured={title,html,submit}},save:()=>{}};
 vm.createContext(context);
 vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' function cancelRequest('),ui.indexOf(' function menuView('))+'\n'+ui.slice(ui.indexOf(' const pantryItems='),ui.indexOf(' function assetView(')),context);
 const pending=vm.runInContext('reqCards()',context);assert.match(pending,/Eliminar aviso/);assert.match(pending,/Arroz equivocado/);assert(!pending.includes('Leche cancelada'));
 context.ctl.filter='Canceladas';const cancels=vm.runInContext('reqCards()',context);assert.match(cancels,/Leche cancelada/);assert.match(cancels,/Capturado por error/);assert(!cancels.includes('data-op="requestCancel"'));
 vm.runInContext('cancelRequest("err")',context);assert.match(captured.html,/Capturado por error/);
 const active=vm.runInContext('pantryRows()',context);assert.match(active,/Eliminar producto/);assert(!active.includes('Leche retirada'));
 context.ctl.pantryFilter='Eliminados';const archived=vm.runInContext('pantryRows()',context);assert.match(archived,/Restaurar producto/);assert.match(archived,/Leche retirada/);assert(!archived.includes('Actualizar existencias'));
 vm.runInContext('pantryArchiveForm("active")',context);assert.match(captured.html,/conservará su historial/);
 console.log('PASS correction UI: hide cancelled/removed from active rows, cancel with reason, display history and restore archived pantry item');
}

// Camera image preparation, retry of a lost response using exactly the same
// multipart operation, and no hidden-gallery downloads.
{
 const ui=readFileSync(new URL('../dist/client/operations-ui.js',import.meta.url),'utf8');
 let released=0,attempts=0,seen=[],canvas;
 const context={File,Blob,setTimeout:fn=>fn(),URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>released++},Image:class{naturalWidth=4032;naturalHeight=3024;set src(v){if(v)this.onload()}removeAttribute(){}},document:{createElement:()=>canvas={width:0,height:0,getContext:()=>({fillRect(){},drawImage(){assert.equal(canvas.width,1600);assert.equal(canvas.height,1200)}}),toBlob:fn=>fn(new Blob([new Uint8Array(100_000)],{type:'image/jpeg'}))}},fetch:async(path,opts)=>{attempts++;seen.push(opts.body);if(attempts===1)throw TypeError('Load failed');return new Response(JSON.stringify({id:'saved'}),{status:200})}};
 vm.createContext(context);vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('function mount(')),context);
 context.big=new File([new Uint8Array(6_000_000)],'camera.jpg',{type:'image/jpeg'});
 const output=await vm.runInContext('prepareEvidencePhotos([big],20)',context);assert.equal(output[0].size,100_000);assert.equal(released,1);
 context.small=new File([new Uint8Array(400)],'small.png',{type:'image/png'});assert.equal((await vm.runInContext('prepareEvidencePhotos([small],20)',context))[0],context.small);
 await assert.rejects(vm.runInContext('prepareEvidencePhotos([big,big],1)',context),/Selecciona hasta 1/);
 context.body=new FormData();context.body.append('data','same-operation');assert.equal((await vm.runInContext("evidenceRequest('asset-photos',{method:'POST',body})",context)).id,'saved');assert.equal(attempts,2);assert.equal(seen[0],seen[1]);
 assert.match(ui,/img data-evidence-src=/);assert.match(ui,/addEventListener\('toggle'/);assert.match(ui,/Quitar fotos seleccionadas/);
 console.log('PASS mobile evidence: sequential resize, size and count limits, retry same multipart ID, collapsed galleries defer downloads.');
}


// Existing equipment images are discoverable from both the inventory card and
// the edit form. Viewing an already-saved image does not submit or edit a record.
{
 const ui=readFileSync(new URL('../dist/client/operations-ui.js',import.meta.url),'utf8');
 const equipment={id:'fixture-equipment',name:'Bloque de yoga',category:'Fisioterapia',scope:'Renara',quantity:2,location:'Stand',condition:'Bueno',photos:[{id:'previous-photo',at:'2026-12-05T18:00:00Z'}],history:[]};
 const unrelated={...equipment,id:'different-equipment',name:'Bicicleta',photos:[{id:'unrelated-photo'}]};
 let opened;const context={cur:()=>({assets:[equipment,unrelated],assetResidents:[]}),ctl:{assetScope:'Renara',assetCategory:'Fisioterapia',assetCondition:'',assetArchived:'Activos',assetSearch:'Bloque de yoga',assetResident:''},admin:()=>false,dialog:(title,fields,submit,setup)=>{opened={title,fields,submit,setup}},crypto};
 vm.createContext(context);
 vm.runInContext(ui.slice(ui.indexOf('const E='),ui.indexOf('async function api('))+'\n'+ui.slice(ui.indexOf(' const assetPersonal='),ui.indexOf(' const pantryItems=')),context);
 const cards=vm.runInContext('assetRows()',context);assert.match(cards,/Ver fotografías guardadas \(1\)/);assert.match(cards,/data-evidence-src="\/api\/ops\/asset-photos\/fixture-equipment\/previous-photo"/);assert(!cards.includes('unrelated-photo'));assert(!cards.includes('<img src='));
 vm.runInContext('assetForm("fixture-equipment")',context);assert.match(opened.fields,/Ya guardadas: 1/);assert.match(opened.fields,/Ver fotografías guardadas \(1\)/);assert.match(opened.fields,/fixture-equipment\/previous-photo/);assert(!opened.fields.includes('unrelated-photo'));assert.match(opened.fields,/type="button" data-evidence-retry/);
 assert(!opened.fields.includes('data-remove-photo'));context.admin=()=>true;vm.runInContext('assetForm("fixture-equipment")',context);assert.match(opened.fields,/data-remove-photo="previous-photo"/);assert.match(opened.fields,/Quitar foto/);context.admin=()=>false;
 vm.runInContext('assetForm("")',context);assert(!opened.fields.includes('previous-photo'));
 const missing=vm.runInContext('assetPhotoGallery({photos:[]})',context);assert.match(missing,/Sin fotografías guardadas/);
 const feedback={hidden:true};context.img={dataset:{evidenceSrc:'/api/ops/asset-photos/fixture-equipment/previous-photo'},closest:()=>({querySelector:()=>feedback}),removeAttribute(name){if(name==='data-evidence-src')delete this.dataset.evidenceSrc}};
 vm.runInContext('loadEvidenceImage(img)',context);assert.equal(context.img.src,'/api/ops/asset-photos/fixture-equipment/previous-photo');assert.equal(context.img.dataset.evidenceUrl,context.img.src);assert.equal(context.img.dataset.evidenceSrc,undefined);
 context.img.onerror();assert.equal(feedback.hidden,false);context.img.onload();assert.equal(feedback.hidden,true);
 assert.match(ui,/data-evidence-retry/);
 console.log('PASS equipment photo gallery: visible saved-photo count on equipment card and edit form, scoped pre-existing photo URLs, deferred downloads, load/error feedback and no additional upload.');
}


 // Individual household permission: no financial or archive privileges.
{
 const backup=row;
 try{
  const state=JSON.parse(row.body);
  state.operations.access=[{email:'manager@example.test',name:'Manager',role:'Encargada',active:true,householdAssets:true},{email:'care@example.test',name:'Care',role:'Personal de farmacia',active:true,householdAssets:true},{email:'other@example.test',name:'Other',role:'Personal de farmacia',active:true}];
  row={...row,body:JSON.stringify(state)};
  const item={scope:'Renara',category:'Cocina',name:'Utensilios de prueba individual',quantity:6,location:'Cocina',condition:'Bueno'};
  const created=await opSave('manager@example.test','assetSave',item);assert.equal(created.status,200);const id=(await created.json()).id;
  assert.equal((await opSave('care@example.test','assetSave',{...item,id,quantity:7,reason:'Conteo'})).status,200);
  for(const email of ['manager@example.test','care@example.test']){
   const {state}=await (await call(email,'/api/ops/state')).json();assert.equal(state.householdAssets,true);assert(state.assets.some(a=>a.id===id&&a.quantity===7));assert(!('cost' in state.assets.find(a=>a.id===id)));
   assert.equal((await opSave(email,'assetSave',{...item,id,cost:100})).status,400);
   assert.equal((await opSave(email,'assetArchive',{id,reason:'Test'})).status,400);
  }
  const {state:other}=await (await call('other@example.test','/api/ops/state')).json();assert.equal(other.householdAssets,false);assert(!other.assets.some(a=>a.id===id));
  assert.equal((await opSave('other@example.test','assetSave',item)).status,400);
  assert.equal((await opSave('other@example.test','assetSave',{...item,id})).status,400);
 }finally{row=backup}
 console.log('PASS individual household asset access, isolated from costs and archive');
}


{
 const backup=row;
 try{
  const fixture=JSON.parse(row.body),email='kitchen@example.test';
  fixture.operations.access=[{email,name:'Kitchen',role:'Personal de cocina',active:true}];fixture.operations.pantry=[];fixture.operations.cleaning=[{id:'hidden-cleaning',name:'Cloro'}];fixture.operations.pharmacy=[{id:'hidden-pharmacy',name:'Medicamento'}];fixture.operations.assets=[{id:'hidden-asset',name:'Equipo'}];fixture.superProducts=[];
  row={...row,body:JSON.stringify(fixture)};
  const view=async()=> (await (await call(email,'/api/ops/state')).json()).state;
  const v=await view();assert.equal(v.role,'Personal de cocina');for(const k of ['pharmacy','cleaning','residents','assets','requests'])assert.equal(v[k].length,0,k);assert(!('records' in v));assert(!('access' in v));
  const item={inventory:'Despensa',name:'Arroz cocina prueba',unit:'kg',quantity:2,minimum:1,at:'2026-12-01T08:00'};
  const created=await opSave(email,'pantrySave',item);assert.equal(created.status,200,await created.clone().text());const id=(await created.json()).id;
  assert.equal((await opSave(email,'pantrySave',{...item,id,quantity:0})).status,200);assert.equal((await view()).pantry.find(p=>p.id===id).quantity,0);
  assert.equal((await opSave(email,'pantryNotify',{inventory:'Despensa',id,quantity:2})).status,200);
  for(const [action,data] of [['pantrySave',{...item,inventory:'Limpieza'}],['pantryNotify',{id,inventory:'Limpieza'}],['pantryArchive',{id,reason:'Test'}],['assetSave',{}],['pharmacySave',{}],['access',{}],['teamActivity',{}],['decision',{}]])assert.equal((await opSave(email,action,data)).status,400,action);
  for(const url of ['/api/state','/api/ops/food-plan','/api/ops/asset-photos','/api/ops/activity-photos'])assert.equal((await call(email,url)).status,403,url);
  assert.deepEqual(JSON.parse(row.body).records,fixture.records);
 }finally{row=backup}
 console.log('PASS kitchen role: pantry-only counts and notices, denied clinical, finance and team operations');
}
