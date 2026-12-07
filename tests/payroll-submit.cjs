// Exercise the actual modal submit and payroll handler without touching live data.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=path.resolve(__dirname,'..'),app=fs.readFileSync(path.join(root,'dist/client/app.js'),'utf8'),ui=fs.readFileSync(path.join(root,'dist/client/payroll-v3-ui.js'),'utf8');
const funcs=app.match(/function fechaISO\(valor\)\{[\s\S]*?\n\}/)[0]+'\n'+app.match(/^function showFormError\(.*$/m)[0]+'\n'+app.match(/^function openForm\(.*$/m)[0]+'\n'+ui.slice(ui.indexOf('function payrollPaymentProblem('),ui.indexOf('function v3LoanForm('));
const dateInput={name:'paymentDate',value:'30/11/26'},periodInput={name:'payAnchor',value:'30/11/26'},nodes=Object.fromEntries(['save','fields','mt','error','v3Period','v3Guards','v3Quote','v4Partial','v4Ack','v4PartialTotal','v4AttendanceAck','v4PaymentStatus'].map(id=>[id,{querySelectorAll:()=>[],checked:false}]));
nodes.fields.append=(...els)=>{nodes.fields.lastFields=els};
const values={person:'Colaborador de prueba',account:'Efectivo',method:'Efectivo',payType:'Pago completo',manualAmount:'',manualReason:'',receiptDownload:'Sí',payAnchor:'30/11/26',paymentDate:'30/11/26',note:''};
const fields=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{value:v}]));
const actionBar={style:{}},form={elements:fields,querySelector:q=>q==='#v4AttendanceAck'?nodes.v4AttendanceAck:actionBar,querySelectorAll:q=>q==='[data-fecha]'?[dateInput,periodInput]:[]};
const modal={open:false,showModal(){this.open=true},close(){this.open=false}},calls=[],timers=[],notices=[];
let pending=0,blocked=false,resolveSave,receiptCalls=0,lastAnchor,explicitAnchor='';
const period={frequency:'Quincenal',start:'2026-11-16',end:'2026-11-30',key:'2026-11-Q2'},record={id:'test-payment',folio:'TEST-1'};
const ctx={Date,console,$:id=>nodes[id],form,modal,FormData:class{constructor(){return Object.entries(values)}},crypto:{randomUUID:()=> 'request-test'},calendarForStay:()=>{},render:()=>{},toast:m=>notices.push(m),state:{staff:[{name:values.person}],shifts:[],records:[record]},acct:['Efectivo','Banco'],today:()=> '2026-11-30',month:()=> '2026-11',payrollReferenceDate:()=> '2026-11-30',payrollExplicitAnchor:()=>explicitAnchor,defaultPayrollAnchor:()=> '2026-12-06',activeStaff:()=>[values.person],sel:()=>'',inp:()=>'',label:()=>'',esc:String,cash:String,tbl:()=>'',fmt:String,shortDateText:String,v3PeriodFields:(prefix,frequency,anchor)=>{lastAnchor=anchor;return ''},v3PeriodLabel:()=>'',v3ReadPeriod:()=>period,employment:()=>({frequency:'Quincenal'}),attendancePayrollBasis:()=>null,overdueLoanInstallments:()=>[],payrollNightReview:()=>[],pendingAttendance:()=>pending,payrollQuote:()=>({person:values.person,period,lines:[{description:'Sueldo',amount:5000}],gross:5000,prior:0,deductions:[],net:5000,manual:{amount:0,reason:''},blocked}),centsRound:n=>n,moneyTotal:xs=>xs.reduce((s,x)=>s+x.amount,0),saveData:(action,data)=>{calls.push({action,data});return new Promise(r=>resolveSave=r)},setTimeout:fn=>timers.push(fn),receipt:()=>{receiptCalls++;return new Promise(()=>{})}};
vm.createContext(ctx);vm.runInContext('let busy=false,handle;\n'+funcs,ctx);
const open=()=>vm.runInContext("v3Payroll('Colaborador de prueba','2026-11-30')",ctx);
const submit=()=>{let result;const orig=form.onsubmit;form.onsubmit=e=>result=orig(e);nodes.save.onclick({preventDefault(){}});form.onsubmit=orig;return result};
(async()=>{
 vm.runInContext('v3Payroll()',ctx);assert.equal(lastAnchor,'2026-12-06','Generic form suggests completed unpaid week');explicitAnchor='2026-11-30';vm.runInContext('v3Payroll()',ctx);assert.equal(lastAnchor,'2026-11-30','Generic form honors selected dashboard date');explicitAnchor='';
 open();assert.equal(lastAnchor,'2026-11-30');assert.equal(form.noValidate,true);assert.equal(nodes.save.disabled,false);assert.deepEqual(nodes.fields.lastFields,[nodes.v4Ack,nodes.v4PaymentStatus]);assert.match(nodes.v4PaymentStatus.textContent,/Listo para registrar/);
 dateInput.value='';await submit();assert.match(nodes.error.textContent,/fecha efectiva/);assert.equal(calls.length,0);assert.equal(modal.open,true);
 dateInput.value='31/11/26';await submit();assert.match(nodes.error.textContent,/día y el mes/);assert.equal(calls.length,0);
 dateInput.value='30/11/26';values.account='';await submit();assert.match(nodes.error.textContent,/cuenta de salida/);assert.equal(calls.length,0);
 values.account='Efectivo';pending=1;open();assert.equal(nodes.save.disabled,false,'An attendance warning must not leave the green button inert');assert.match(nodes.v4PaymentStatus.textContent,/1 turno/);await submit();assert.match(nodes.error.textContent,/casilla de revisión/);assert.equal(calls.length,0);
 nodes.v4AttendanceAck.checked=true;nodes.fields.onchange({target:{id:'v4AttendanceAck',closest:()=>false}});assert.equal(nodes.save.disabled,false);assert.match(nodes.v4PaymentStatus.textContent,/Listo para registrar/);
 const payment=submit();assert.equal(calls.length,1);assert.equal(nodes.save.disabled,true);assert.equal(calls[0].action,'payrollConfirmV3');assert.equal(calls[0].data.date,'2026-11-30');assert.equal(calls[0].data.account,'Efectivo');assert.equal(calls[0].data.person,values.person);assert.equal(calls[0].data.requestId,'request-test');
 await submit();assert.equal(calls.length,1);assert.match(nodes.error.textContent,/guardado en curso/);
 resolveSave(record.id);await payment;assert.equal(modal.open,false);assert.equal(nodes.save.disabled,false);assert.equal(vm.runInContext('busy',ctx),false);assert.equal(receiptCalls,0);assert.equal(timers.length,1);
 timers[0]();await Promise.resolve();assert.equal(receiptCalls,1);assert.equal(modal.open,false);
 pending=0;blocked=true;open();assert.equal(nodes.save.disabled,false);assert.match(nodes.v4PaymentStatus.textContent,/cobertura histórica/);await submit();assert.match(nodes.error.textContent,/cobertura histórica/);assert.equal(calls.length,1);
 // A blocked or partial calculation must explain its exact reason and never send blindly.
 const message=(q,type='Pago completo',cash='',ded=[])=>vm.runInContext('payrollPaymentProblem(__q,0,false,"2026-11-30",__type,__cash,__ded)',Object.assign(ctx,{__q:q,__type:type,__cash:cash,__ded:ded}));
 const basic={period,lines:[{amount:5000}],gross:5000,prior:0,net:5000,manual:{amount:0}};
 assert.match(message({...basic,alreadyCovered:true}),/No queda saldo/);
 assert.match(message({...basic,duplicateLoans:true}),/préstamo posiblemente duplicado/);
 assert.match(message(basic,'Abono parcial','5000'),/menor que el saldo/);
 assert.match(message(basic,'Abono parcial','100',[{amount:600,max:500}]),/no puede superar/);
 assert.equal(message(basic,'Abono parcial','100',[{amount:200,max:500}]),'');
 console.log('PASS payroll submit: explicit date/account/attendance validation; one payment request on double click; saved modal releases before pending PDF; covered payment blocked with an actionable reason');
})().catch(e=>{console.error(e);process.exitCode=1});
