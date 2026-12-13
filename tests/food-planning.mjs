import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
const add=(d,n)=>{const t=new Date(d.slice(0,10)+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
const start=now.slice(0,10),week=add(start,-(new Date(start+'T12:00:00Z').getUTCDay()+6)%7),at=n=>add(start,n)+'T00:00';
const food='Alimentos y supermercado';
const props=(id,name,unit,category=food)=>({id,name,unit,category});
const item=(id,name,unit,quantity,minimum,extra={})=>({id,name,unit,quantity,minimum,at:now,...extra});
const req=(id,name,quantity,extra={})=>({id,product:name,unit:'kg',quantity,category:'Alimentos',type:'Solicitud',status:'Pendiente',at:now,...extra});
const fixture={records:[{id:'financial-secret',amount:12345}],residents:[{name:'Uno',active:true},{name:'Dos',active:true}],staff:[],shifts:[],charges:[],seq:1,
 superProducts:[props('harina','Harina integral','kg'),props('azucar','Azúcar','kg'),props('arroz','Arroz','kg'),props('huevo','Huevo','pza'),props('jitomate','Jitomate','kg'),props('cafe','Café','kg'),props('det','Detergente','L','Limpieza')],
 superPurchases:[{id:'p1',productId:'harina',at:at(-14),quantity:4,amount:80,store:'Walmart',listId:'past-super'},{id:'p2',productId:'jitomate',at:at(-7),quantity:3,amount:90,store:'Mercado local',listId:'past-market'}],superDepletions:[],
 shoppingLists:[{id:'past-super',name:'Súper histórico',planned:add(start,-14),plannedDays:15,store:'Walmart',reportedTotal:80,items:[{id:'i1',productId:'harina',name:'Harina integral',category:food,unit:'kg',quantity:4,bought:true},{id:'i2',productId:'cafe',name:'Café',category:food,unit:'kg',quantity:1.5,bought:true}]},{id:'past-market',name:'Mercado histórico',planned:add(start,-7),plannedDays:7,store:'Mercado local',reportedTotal:90,items:[{id:'i3',productId:'jitomate',name:'Jitomate',category:food,unit:'kg',quantity:3,bought:true}]},{id:'already',name:'Lista abierta',planned:start,items:[{id:'i4',productId:'harina',name:'Harina integral',category:food,unit:'kg',quantity:2,bought:false}]}],
 operations:{access:[{email:'manager@example.test',role:'Encargada',active:true},{email:'care@example.test',role:'Personal de farmacia',active:true},{email:'member@example.test',role:'Colaborador',active:true}],requests:[req('r1','Harina integral',5,{status:'Aprobada',productId:'harina'}),req('r2','Harina integral',3),req('r3','Azúcar',10,{status:'Cancelada'}),req('r4','Detergente',2,{unit:'L',category:'Limpieza',productId:'det'}),req('r5','Sal',null,{type:'Por agotarse'}),req('r6','Fármaco',5,{category:'Farmacia e insumos de enfermería'})],
 pantry:[item('pa','Harina integral','kg',4,2,{productId:'harina',history:[{quantity:6,at:at(-7)}]}),item('pb','Azúcar','kg',10,1,{productId:'azucar'}),item('pc','Arroz','kg',2,1,{productId:'arroz'}),item('pd','Huevo','pza',36,10,{productId:'huevo'}),item('pe','Jitomate','kg',4,1,{productId:'jitomate'}),item('pf','Sal','kg',0,0),item('px','Registro retirado','kg',0,10,{archived:true})],
 menus:[{id:'existing',week,note:'Conservar nota',days:Array.from({length:7},(_,i)=>({date:add(week,i),breakfast:add(week,i)===start?'Desayuno personalizado':'Preexistente',lunch:'',dinner:'',snacks:''}))}],pharmacy:[],stockEvents:[],audit:[]}};
let row={rev:0,body:JSON.stringify(fixture)};
const env={RENARA_ADMIN_EMAIL:'owner@example.test',DB:{prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){return row},async run(){if(!sql.startsWith('UPDATE')||args[1]!==row.rev)return {meta:{changes:0}};row={rev:row.rev+1,body:args[0]};return {meta:{changes:1}}}}}}};
const owner='owner@example.test',manager='manager@example.test',care='care@example.test',member='member@example.test';
const call=(email,path,method='GET',body)=>worker.fetch(new Request('https://renara.test'+path,{method,headers:{origin:'https://renara.test','content-type':'application/json','oai-authenticated-user-id':email,'oai-authenticated-user-email':email},...(body?{body:JSON.stringify(body)}:{})}),env);
const opts={days:15,start,people:2},url=(opt=opts)=>'/api/ops/food-plan?'+new URLSearchParams(opt),save=(email,action,data,requestId=crypto.randomUUID(),rev=row.rev)=>call(email,'/api/ops/save','POST',{rev,action,data:{...data,requestId}});
for(const email of [care,member,'unknown@example.test'])assert.equal((await call(email,url())).status,403);
assert.equal((await call(manager,url({...opts,days:8}))).status,400);
assert.equal((await call(owner,url({...opts,people:0}))).status,400);
for(const days of [7,15,21,30]){const response=await call(manager,url({...opts,days}));assert.equal(response.status,200,await response.clone().text());const {plan}=await response.json();assert.equal(plan.menu.length,days);assert.equal(plan.end,add(start,days-1));assert.equal(plan.menu[0].breakfast.text,'Desayuno personalizado');assert(plan.menu.some(d=>d.lunch.ingredients.length));assert(!JSON.stringify(plan).includes('financial-secret'));assert(!JSON.stringify(plan).includes('12345'));assert(!JSON.stringify(plan).includes('Registro retirado'));assert(!JSON.stringify(plan).includes('Fármaco'));}
const {plan}=await (await call(owner,url())).json();const find=name=>plan.rows.find(r=>r.name===name);
assert.equal(find('Harina integral').count,4);assert.equal(find('Harina integral').quantity,3);assert.equal(find('Harina integral').open,2);assert.equal(find('Harina integral').requests.length,2);assert.equal(find('Azúcar').quantity,0);assert.equal(find('Sal').quantity,null);assert.equal(find('Detergente').quantity,2);assert.equal(find('Jitomate').destination,'Mercado');assert.equal(find('Café').referenceRate,.1);assert.equal(plan.last.Súper.at.slice(0,10),add(start,-14));assert.equal(plan.last.Mercado.at.slice(0,10),add(start,-7));assert.equal(row.rev,0);
// Market only: keep supermarket rows deferred and reject them on the server, even
// if a client changes the destination. Recipes remain feasible with market goods.
const marketOpts={...opts,purchaseMode:'market'};
const marketPlan=(await (await call(owner,url(marketOpts))).json()).plan;
assert.equal(marketPlan.purchaseMode,'market');
assert(marketPlan.rows.filter(r=>r.quantity!==0&&!r.deferred).every(r=>r.destination==='Mercado'));
assert(marketPlan.rows.find(r=>r.name==='Harina integral').deferred);
assert(marketPlan.menu.every(d=>d.lunch.ingredients.length>0));
assert(marketPlan.menu.every(d=>d.snacks.ingredients.length>0));
assert(marketPlan.rows.filter(r=>r.menuNeed>0&&r.quantity!==0).every(r=>!r.deferred));
assert(marketPlan.rows.some(r=>r.name==='Frijol'&&r.destination==='Mercado'));
assert(marketPlan.rows.some(r=>r.name==='Nopal'&&r.destination==='Mercado'));
assert.equal((await save(owner,'foodListSave',{...marketOpts,items:[{key:find('Harina integral').key,quantity:3,destination:'Mercado'}]})).status,400);
assert.equal((await save(owner,'foodListSave',{...marketOpts,items:[{key:find('Harina integral').key,quantity:3,destination:'Súper'}]})).status,400);
assert.equal(row.rev,0);
assert.equal((await call(owner,url({...opts,purchaseMode:'invalid'}))).status,400);
const superOpts={...opts,days:21,purchaseMode:'super'};
const superPlan=(await (await call(owner,url(superOpts))).json()).plan;
assert.equal(superPlan.menu.length,21);
assert.equal(superPlan.schedule.Súper.interval,21);
assert(superPlan.rows.filter(r=>r.quantity!==0&&!r.deferred).every(r=>r.destination==='Súper'));
const deferredMarket=superPlan.rows.find(r=>r.destination==='Mercado'&&r.deferred);
assert(deferredMarket);
assert.equal((await save(owner,'foodListSave',{...superOpts,items:[{key:deferredMarket.key,quantity:1,destination:'Súper'}]})).status,400);
assert.equal((await save(owner,'foodListSave',{...superOpts,items:[{key:deferredMarket.key,quantity:1,destination:'Mercado'}]})).status,400);
assert.equal(row.rev,0);
const selections=[{key:find('Harina integral').key,quantity:3,destination:'Súper'},{key:find('Jitomate').key,quantity:15,destination:'Mercado'},{key:find('Sal').key,quantity:null,destination:'Súper'}];
assert.equal((await save(manager,'foodListSave',{...opts,items:selections})).status,400);
assert.equal((await save(owner,'foodListSave',{...opts,items:[{...selections[0],quantity:0}]})).status,400);
assert.equal((await save(owner,'foodListSave',{...opts,items:selections},'list-save',-1)).status,409);
const saved=await save(owner,'foodListSave',{...opts,items:selections},'list-save');assert.equal(saved.status,200,await saved.clone().text());let s=JSON.parse(row.body);
const created=s.shoppingLists.filter(l=>l.requestId?.startsWith('food-list-save'));assert.equal(created.length,4);assert.equal(created.filter(l=>l.store==='Mercado').flatMap(l=>l.items).reduce((q,i)=>q+i.quantity,0),15);assert.deepEqual(created.filter(l=>l.store==='Mercado').map(l=>l.planned),[start,add(start,7),add(start,14)]);assert(s.operations.requests.find(r=>r.id==='r1').listId);assert.equal(s.operations.requests.find(r=>r.id==='r2').status,'Pendiente');assert(!s.operations.requests.find(r=>r.id==='r2').listId);
assert.equal((await save(owner,'foodListSave',{...opts,items:selections},'list-save')).status,200);assert.equal(JSON.parse(row.body).shoppingLists.length,s.shoppingLists.length);
const recalculated=(await (await call(owner,url())).json()).plan;assert.equal(recalculated.rows.find(r=>r.name==='Harina integral').quantity,0);assert.equal(recalculated.rows.find(r=>r.name==='Sal').quantity,0);
const menu=plan.menu.map(d=>({date:d.date,breakfast:d.breakfast.text,lunch:d.lunch.text,dinner:d.dinner.text,snacks:d.snacks.text}));menu[0].breakfast='Edición del menú';
assert.equal((await save(care,'foodMenuSave',{...opts,menu})).status,400);
assert.equal((await save(manager,'foodMenuSave',{...opts,menu})).status,200);
s=JSON.parse(row.body);assert.equal(s.operations.menus.find(m=>m.week===week).note,'Conservar nota');assert.equal(s.operations.menus.flatMap(m=>m.days).find(d=>d.date===start).breakfast,'Edición del menú');assert.equal(s.operations.menus.flatMap(m=>m.days).find(d=>d.date===add(start,14)).dinner,menu[14].dinner);
if(week<start)assert.equal(s.operations.menus[0].days[0].breakfast,'Preexistente');
assert.deepEqual(s.records,fixture.records);assert.deepEqual(s.superPurchases,fixture.superPurchases);assert.deepEqual(s.operations.pantry,fixture.operations.pantry);
console.log('PASS food planning: 7/15/30 days, physical counts and pending orders, requests and historical cadence, recipe drafts, market batches, approval and private permissions, no financial or stock mutation.');
