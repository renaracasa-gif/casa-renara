// Pure reconciliation of fictional principal balances, separately from cash flow.
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const app=read('dist/client/app.js'),shared=['src/shared.js','src/planning.js','src/integrated-shared.js'].map(read).join('\n');
const ctx={console,Date,cash:v=>'$'+v.toFixed(2),esc:String,sec:(t,b)=>'<section>'+t+b+'</section>',card:(t,v)=>t+': '+v};vm.createContext(ctx);
vm.runInContext(shared+'\n'+app.slice(app.indexOf('function monthlyReconciliation('),app.indexOf('function render(){')),ctx);
const residents=[10500,12000,12000,13500,10500,10500,12000,12000,10500,14000].map((fee,i)=>({name:'Resident '+i,fee,active:true,stayMode:'Mensual',start:'2026-09-28',day:1}));
const pay=(i,amount,date,period='2026-12',extra={})=>({id:'p-'+i+'-'+date,person:residents[i].name,kind:'Cobro',category:'Mensualidad',amount,date,period,...extra});
const s={residents,records:[pay(2,12000,'2026-11-27'),pay(3,10000,'2026-12-01'),pay(3,3500,'2026-12-02'),pay(4,10500,'2026-12-01'),pay(5,10500,'2026-12-01'),pay(8,10500,'2026-12-01'),pay(0,10500,'2026-12-02'),pay(0,10500,'2026-12-02','2026-12',{voided:true})]};
function calc(state,people=residents,m='2026-12',asOf='2026-12-02'){Object.assign(ctx,{state,people,m,asOf});return JSON.parse(vm.runInContext('JSON.stringify(monthlyReconciliation(state,people,m,asOf))',ctx));}
const before=JSON.stringify(s),t=calc(s);assert.deepEqual(t,{expected:117500,early:12000,during:55500,later:0,undated:0,pending:50000,surplus:0,lateOwes:0,lateUncertain:0});assert.equal(JSON.stringify(s),before);
const html=vm.runInContext('monthlyReconciliationSection(state,people,m,asOf)',ctx);for(const text of ['Mensualidades esperadas: $117500.00','Cobrado anticipadamente: $12000.00','Cobrado durante el mes: $55500.00','Mensualidades pendientes: $50000.00','Total de mensualidades cubiertas del periodo: <strong>$67500.00'])assert(html.includes(text),text);
// A mixed receipt is allocated only to its monthly principal, not enrollment or a late fee.
const ex={residents,records:[pay(1,13000,'2026-12-01','2026-12',{concepts:[{category:'Mensualidad',amount:12000},{category:'Inscripción',amount:500},{category:'Recargo por mora',amount:500}]}),pay(2,5000,'2026-12-01','2026-11'),pay(2,9000,'2027-01-02'),pay(2,1200,'','2026-12'),pay(0,11000,'2026-11-30')]};
const t2=calc(ex,residents,'2026-12','2027-01-03');assert.equal(t2.expected,117500);assert.equal(t2.early,10500);assert.equal(t2.during,12000);assert.equal(t2.later,9000);assert.equal(t2.undated,1200);assert.equal(t2.surplus,500);assert.equal(t2.pending,84800);assert.equal(t2.early+t2.during+t2.later+t2.undated+t2.pending,t2.expected);assert(t2.lateOwes>0);
const t3=calc(ex,residents,'2026-12','2026-12-02');assert.equal(t3.later,0);assert.equal(t3.pending,93800);
const custom={...residents[0],monthlyTerms:{'2026-12':{fee:8000}}};const t4=calc({residents:[custom],records:[]},[custom]);assert.equal(t4.expected,8000);assert.equal(t4.pending,8000);
console.log('PASS monthly reconciliation: 117500 expected, 12000 early, 55500 during, 50000 pending; mixed receipts, historic period/late payment, undated, overpayment, voided and future payments, fees and recargos kept distinct');
