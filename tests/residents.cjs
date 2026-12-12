const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');const root=path.resolve(__dirname,'..');const ctx={console,crypto:require('crypto').webcrypto,structuredClone,Response};vm.createContext(ctx);vm.runInContext(['src/shared.js','src/planning.js','src/integrated-shared.js','src/roster-shared.js','src/payroll-v3.js','src/roster-server.js','src/november.js','src/integrated-server.js','src/planning-server.js','src/enhanced-server.js','src/server.mjs'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n').replace('export default','const worker='),ctx);const run=s=>vm.runInContext(s,ctx);run(`globalThis.s={residents:[],records:[],charges:[],staff:[],shifts:[],seq:19};globalThis.d={type:'resident',name:'Prueba',stayMode:'Mensual',fee:12000,dailyRate:400,day:1,start:'2026-11-15',active:true,enrollment:{mode:'Condonada',amount:0,parts:1,note:'Convenio'},payment:{amount:12000,date:'2026-11-18',period:'2026-11',account:'Banco',payer:'Familiar'}};apply(s,'residentProfile',d,'test')`);assert.equal(run('s.records.length'),1);assert.equal(run('s.residents[0].enrollment.mode'),'Condonada');assert.equal(run('s.residents[0].start'),'2026-11-15');assert.equal(run('s.records[0].date'),'2026-11-18');assert.throws(()=>run(`apply(s,'residentProfile',{...d,oldName:'Prueba'},'test')`));run(`apply(s,'residentProfile',{...d,oldName:'Prueba',payment:null},'test')`);assert.equal(run('s.records.length'),1);run(`apply(s,'residentProfile',{...d,name:'Sin fecha',payment:{...d.payment,date:''}},'test')`);assert.equal(run('s.records[1].paymentDatePending'),true);run(`apply(s,'residentProfile',{...d,name:'Pendiente',payment:null},'test')`);assert.equal(run('s.records.length'),2);
const app=fs.readFileSync(path.join(root,'dist/client/app.js'),'utf8');ctx.state=run('s');ctx.sum=rs=>rs.reduce((n,r)=>n+r.amount,0);ctx.today=()=> '2026-11-20';vm.runInContext(app.slice(app.indexOf('function due('),app.indexOf('const currentResidents')),ctx);assert.equal(run(`monthly(s.residents[0],'2026-11').status`),'Pagada');assert.equal(run(`monthly(s.residents[1],'2026-11').status`),'Pagada');assert.equal(run(`monthly(s.residents[2],'2026-11').status`),'En plazo');ctx.today=()=> '2026-11-21';assert.equal(run(`monthly(s.residents[2],'2026-11').status`),'Vencida');assert.equal(run(`monthly(s.residents[2],'2026-11').d`),'2026-11-15');console.log('PASS resident admission vs payment dates, pending/undated payments, paid status, waived enrollment, duplicate prevention');

// Isolated fictional ledger: no production identifiers or data.
run(`globalThis.ledger={residents:[{name:'Ficticia',fee:11000,day:1,start:'2026-09-01',stayMode:'Mensual'}],records:[],charges:[],seq:0};globalThis.profile=ledger.residents[0];globalThis.pay={kind:'Cobro',person:profile.name,category:'Mensualidad',amount:10500,date:'2026-12-02',period:'2026-12',account:'Banco',payer:'Prueba'};globalThis.initial=apply(ledger,'record',{...pay,requestId:'first'},'test')`);
const monthlyAt=(date,prop)=>run(`residentMonthly(ledger,profile,'2026-12','${date}').${prop}`);
assert.equal(monthlyAt('2026-12-02','paid'),10500);
assert.equal(monthlyAt('2026-12-02','capital'),500);
assert.equal(monthlyAt('2026-12-02','lateDate'),'2026-12-07');
assert.equal(monthlyAt('2026-12-06','lateOwes'),0);
assert.equal(monthlyAt('2026-12-07','lateCharge'),50);
assert.equal(monthlyAt('2026-12-07','owes'),550);
assert.equal(monthlyAt('2026-12-30','lateCharge'),50);
assert.equal(run(`apply(ledger,'record',{...pay,requestId:'first'},'test')`),run('initial'));
assert.throws(()=>run(`apply(ledger,'record',{...pay,requestId:'different',concepts:[{category:'Mensualidad',amount:10500}]},'test')`),/Ya existe un cobro igual/);
assert.throws(()=>run(`apply(ledger,'residentProfile',{...d,oldName:'Ficticia',payment:{...d.payment,amount:2}},'test')`),/La ficha no registra pagos/);
assert.throws(()=>run(`apply(ledger,'record',{...pay,category:'Recargo por mora',amount:50,date:'2026-12-06'},'test')`),/recargo no está vencido/);
run(`globalThis.dupe={...ledger.records[0],id:'duplicate',requestId:'legacy'};ledger.records.push(dupe);ledger.records[0].folio='REN-0001';apply(ledger,'voidDuplicateResidentPayment',{id:dupe.id,keepId:initial,reason:'Pago único confirmado'},'test')`);
assert.equal(run('ledger.records.length'),2);
assert.equal(run('ledger.records[0].folio'),'REN-0001');
assert.equal(run('dupe.voided'),true);
assert.equal(run('dupe.history[0].before.amount'),10500);
assert.equal(monthlyAt('2026-12-02','owes'),500);
assert.throws(()=>run(`apply(ledger,'issuePaymentReceipt',{id:dupe.id},'test')`));
assert.throws(()=>run(`apply(ledger,'adjust',{...pay,id:dupe.id},'test')`));
run(`globalThis.latePay=apply(ledger,'record',{...pay,amount:550,date:'2026-12-07',concepts:[{category:'Mensualidad',amount:500},{category:'Recargo por mora',amount:50}]},'test')`);
assert.equal(monthlyAt('2026-12-07','capital'),0);
assert.equal(monthlyAt('2026-12-07','lateCharge'),50);
assert.equal(monthlyAt('2026-12-07','latePaid'),50);
assert.equal(monthlyAt('2026-12-07','owes'),0);
assert.equal(monthlyAt('2027-01-12','lateCharge'),50);
assert.equal(monthlyAt('2027-01-12','status'),'Pagada');
assert.throws(()=>run(`apply(ledger,'record',{...pay,category:'Recargo por mora',amount:50,date:'2026-12-08'},'test')`),/supera el saldo/);
run(`globalThis.graceLedger={...ledger,records:[{...pay,id:'full',amount:10000,date:'2026-12-06'},{...pay,id:'part',amount:1000,date:'2026-12-06'}]}`);
assert.equal(run(`residentMonthly(graceLedger,profile,'2026-12','2026-12-07').lateCharge`),0);
run(`graceLedger.records[1].date='';`);
assert.equal(run(`residentMonthly(graceLedger,profile,'2026-12','2026-12-07').lateUncertain`),true);
run(`graceLedger.records[1].date='2026-12-08';`);
assert.equal(run(`residentMonthly(graceLedger,profile,'2026-12','2026-12-12').lateCharge`),100);
assert.equal(run(`residentMonthly(graceLedger,{...profile,day:30},'2026-12','2027-01-05').lateDate`),'2027-01-05');
assert.equal(run(`residentMonthly(graceLedger,{...profile,day:31},'2027-02','2027-03-06').lateDate`),'2027-03-06');
assert.equal(run(`residentMonthly(graceLedger,profile,'2026-11','2026-12-07').lateCharge`),0);
run(`preserveResidentTerms(profile,'2026-12-07');profile.fee=12000;`);
assert.equal(monthlyAt('2026-12-12','fee'),11000);
assert.equal(monthlyAt('2026-12-12','lateCharge'),50);
assert.equal(run(`residentMonthly(ledger,profile,'2027-01','2027-01-01').fee`),12000);
console.log('PASS monthly partial balances, five full grace days, single 10% charge, mixed payments, idempotency, duplicate void/audit, undated payments, month rollovers, historical terms');

// The visual state becomes red on the due date, even while no late fee is charged.
const client=fs.readFileSync(path.join(root,'dist/client/residents.js'),'utf8');
vm.runInContext(client.slice(0,client.indexOf('const residentCommands=')),ctx);
const badge=(balance,date)=>run(`residentPaymentBadge(${JSON.stringify(balance)},'${date}')`);
const unpaid={owes:500,d:'2026-12-01',lateUncertain:false};
assert.equal(badge(unpaid,'2026-11-30'),'<span class="finance partial">En plazo</span>');
assert.equal(badge(unpaid,'2026-12-01'),'<span class="finance unpaid">Pendiente</span>');
assert.equal(badge(unpaid,'2026-12-06'),'<span class="finance unpaid">Pendiente</span>');
assert.equal(badge(unpaid,'2026-12-07'),'<span class="finance unpaid">Pendiente</span>');
assert.equal(badge({...unpaid,owes:0},'2026-12-07'),'<span class="finance paid">Pagado</span>');
assert.equal(badge({...unpaid,owes:0,lateUncertain:true},'2026-12-07'),'<span class="finance unpaid">Pendiente</span>');
assert.equal(badge({...unpaid,owes:0},'2026-11-30'),'<span class="finance paid">Pagado</span>');
assert.equal(badge({...unpaid,owes:50},'2026-12-08'),'<span class="finance unpaid">Pendiente</span>');
console.log('PASS resident payment colors: paid green, before due yellow, due and after red, unresolved surcharge remains pending');

// Enrollment status is not a payment; separately tracked charges and real receipts
// retain their IDs, amounts and folios, including historical liquidations.
run(`globalThis.enrollLedger={residents:[],records:[],charges:[],seq:33};globalThis.ep={...d,name:'Inscripción prueba',payment:null,enrollment:{mode:'Pagada',amount:0,parts:1,note:'Liquidada antes de registrar'}};apply(enrollLedger,'residentProfile',ep,'test');`);
const er=expr=>run(`residentEnrollment(enrollLedger,enrollLedger.residents[0]).${expr}`);
assert.equal(er('status'),'Pagada');assert.equal(er('remaining'),0);assert.equal(er('amount'),0);
assert.equal(run('enrollLedger.records.length'),0);assert.equal(run('enrollLedger.charges.length'),0);assert.equal(run('enrollLedger.seq'),33);
run(`globalThis.updateIns=(enrollment)=>apply(enrollLedger,'residentProfile',{...ep,oldName:ep.name,enrollment},'test');updateIns({mode:'Sin definir',amount:0,parts:1,note:''});`);
assert.equal(er('status'),'Por definir');assert.equal(er('remaining'),null);
assert.throws(()=>run(`updateIns({mode:'Cobrada en plazos',amount:0,parts:3,note:''})`),/importe/);
run(`updateIns({mode:'Cobrada en plazos',amount:1500,parts:3,note:''});globalThis.enrollCharge=enrollLedger.charges[0].id;`);
assert.equal(er('status'),'En plazos');assert.equal(er('remaining'),1500);assert.equal(run('enrollLedger.charges.length'),1);
run(`enrollLedger.records.push({id:'historical-installment',kind:'Cobro',person:ep.name,amount:1000,concepts:[{category:'Mensualidad',amount:500},{category:'Inscripción',amount:500}],folio:'REN-0033'},{id:'void',kind:'Cobro',person:ep.name,amount:500,category:'Inscripción',voided:true});`);
assert.equal(er('paid'),500);assert.equal(er('remaining'),1000);
const savedRecords=run('JSON.stringify(enrollLedger.records)');
run(`updateIns({mode:'Pagada',amount:0,parts:1,note:'Liquidada históricamente'});`);
assert.equal(er('status'),'Pagada');assert.equal(er('remaining'),0);assert.equal(er('amount'),1500);assert.equal(er('paid'),500);
assert.equal(run('JSON.stringify(enrollLedger.records)'),savedRecords);
assert.equal(run('enrollLedger.charges[0].id'),run('enrollCharge'));assert.equal(run('enrollLedger.charges[0].amount'),1500);assert.equal(run('enrollLedger.seq'),33);
run(`updateIns({mode:'Cobrada en plazos',amount:1500,parts:3,note:''});enrollLedger.records.push({id:'second',kind:'Cobro',person:ep.name,category:'Inscripción',amount:1000});`);
assert.equal(er('status'),'Pagada');assert.equal(er('mode'),'Cobrada en plazos');assert.equal(er('remaining'),0);
assert.equal(run('enrollLedger.charges.length'),1);assert.equal(run('enrollLedger.charges[0].id'),run('enrollCharge'));
const before=run('JSON.stringify(enrollLedger)');
assert.throws(()=>run(`updateIns({mode:'Cobrada en plazos',amount:1000,parts:2,note:''})`),/abonos registrados/);
assert.equal(run('JSON.stringify(enrollLedger)'),before);
run(`updateIns({mode:'Condonada',amount:0,parts:1,note:'Exención'});`);
assert.equal(er('status'),'Condonada');assert.equal(er('remaining'),0);assert.equal(run('enrollLedger.charges[0].amount'),1500);
assert.equal(run(`residentEnrollment({charges:[{person:'Anterior',category:'Inscripción',amount:1500,parts:3}],records:[]},{name:'Anterior'}).status`),'En plazos');
const enhanced=fs.readFileSync(path.join(root,'dist/client/enhanced.js'),'utf8');
ctx.esc=x=>String(x??'');ctx.cash=n=>'$'+n;ctx.label=(t,h)=>t+h;
vm.runInContext(enhanced.slice(enhanced.indexOf('function enrollInfo('),enhanced.indexOf('function renderEnhanced()')),ctx);
const options=run("enrollmentOptions('Pagada')");
for(const text of ['Por definir','Pagada','En plazos','Condonada'])assert(options.includes('>'+text+'</option>'));
assert(options.includes('value="Pagada" selected'));
assert.equal(run("JSON.stringify(enrollmentPayload({mode:'Pagada',amount:'',note:'Pago anterior'}))"),JSON.stringify({mode:'Pagada',amount:0,parts:1,note:'Pago anterior'}));
assert.equal(run("enrollmentBadge({status:'Pagada'})"),'<span class="finance paid">Pagada</span>');
assert.equal(run("enrollmentBadge({status:'En plazos'})"),'<span class="finance partial">En plazos</span>');
console.log('PASS enrollment status: paid, undefined, installments, waived; historical charges and receipts preserved; automatic completion, voided payments excluded, UI labels and safe folios');


 // Additional charges are corrected separately from real payments and receipts.
run(`globalThis.chargeLedger={residents:[{name:'Cargo prueba'}],charges:[{id:'extra',person:'Cargo prueba',category:'Laboratorio',amount:600,date:'2026-12-01',period:'2026-12',note:'Inicial'},{id:'ins',person:'Cargo prueba',category:'Inscripción',amount:1000,date:'2026-12-01'}],records:[{id:'payment',kind:'Cobro',person:'Cargo prueba',category:'Laboratorio',amount:300,folio:'REN-1234'}]};globalThis.patch={id:'extra',person:'Cargo prueba',category:'Laboratorio',amount:500,date:'2026-12-02',period:'2026-12',note:'Corregido',reason:'Importe real'};globalThis.beforeRecords=JSON.stringify(chargeLedger.records);apply(chargeLedger,'chargeEdit',patch,'test')`);
assert.equal(run('chargeLedger.charges[0].amount'),500);assert.equal(run('chargeLedger.charges[0].history[0].before.amount'),600);assert.equal(run('chargeLedger.charges[0].history[0].reason'),'Importe real');assert.equal(run('JSON.stringify(chargeLedger.records)'),run('beforeRecords'));
for(const change of [{amount:200},{category:'Otro'},{person:'Otro'},{reason:''},{period:'2026-13'},{id:'ins'}])assert.throws(()=>run(`apply(chargeLedger,'chargeEdit',{...patch,...${JSON.stringify(change)}},'test')`));
assert.equal(run('chargeLedger.charges[0].amount'),500);assert.equal(run('JSON.stringify(chargeLedger.records)'),run('beforeRecords'));
const chargeUI=fs.readFileSync(path.join(root,'dist/client/residents.js'),'utf8');assert.match(chargeUI,/Detalle de cargos adicionales/);assert.match(chargeUI,/btn\('Editar cargo','editCharge',c.id\)/);
console.log('PASS additional charge correction, audit trail and receipt protection');


 // Outstanding additional charges remain visible independently of monthly and enrollment balances.
vm.runInContext(chargeUI.slice(chargeUI.indexOf('function residentAdditionalBalances('),chargeUI.indexOf('const residentRender=')),ctx);
run(`globalThis.extraLedger={charges:[{person:'A',category:'Otro',amount:200,note:'Evento Navidad',period:'2026-12'},{person:'A',category:'Laboratorio',amount:400,period:'2026-11'},{person:'A',category:'Inscripción',amount:1000},{person:'A',category:'Estancia por día',amount:500},{person:'A',category:'Otro',amount:900,voided:true},{person:'B',category:'Otro',amount:400}],records:[{kind:'Cobro',person:'A',category:'Mensualidad',amount:10100},{kind:'Cobro',person:'A',category:'Otro',amount:900,voided:true},{kind:'Cobro',person:'A',category:'Mensualidad',amount:10200,concepts:[{category:'Mensualidad',amount:10000},{category:'Laboratorio',amount:200}]}]};globalThis.extras=()=>residentAdditionalBalances(extraLedger,'A')`);
assert.equal(run('extras().length'),2);assert.equal(run('extras().find(g=>g.category==="Otro").pending'),200);assert.equal(run('extras().find(g=>g.category==="Laboratorio").pending'),200);
assert.equal(run('extras().find(g=>g.category==="Otro").descriptions[0]'),'Evento Navidad');
run(`extraLedger.records.push({kind:'Cobro',person:'A',category:'Otro',amount:200})`);assert.equal(run('extras().find(g=>g.category==="Otro").pending'),0);
assert.match(chargeUI,/Cobros adicionales pendientes/);assert.match(chargeUI,/residentAdditionalNotice\(state,r.name\)/);
console.log('PASS additional-charge notices, mixed payments, historical balances, voids and separation from monthly tuition');
