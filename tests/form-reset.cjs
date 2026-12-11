// Regression: a disabled save button in a previously opened payroll must not
// leak into the next independent form.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=path.resolve(__dirname,'..'),app=fs.readFileSync(path.join(root,'dist/client/app.js'),'utf8'),planning=fs.readFileSync(path.join(root,'dist/client/planning-ui.js'),'utf8');
const funcs=app.match(/function fechaISO\(valor\)\{[\s\S]*?\n\}/)[0]+'\n'+app.match(/^function showFormError\(.*$/m)[0]+'\n'+app.match(/^function openForm\(.*$/m)[0]+'\n'+planning.match(/^function eventForm\(.*$/m)[0];
const elements={save:{disabled:false,textContent:''},fields:{},mt:{},error:{textContent:''}},actions={style:{display:'none'}},input={name:'date',value:'18/11/26'},form={querySelector:()=>actions,querySelectorAll:q=>q==='[data-fecha]'?[input]:[],values:{title:'Nombre de prueba',date:'18/11/26',kind:'Cumpleaños',repeat:'Anual',visible:'Sí',note:''}},modal={open:false,showModal(){this.open=true},close(){this.open=false}};
const calls=[],c={Date,console,$:id=>elements[id],form,modal,FormData:class{constructor(f){return Object.entries(f.values)}},calendarForStay:()=>{},render:()=>{},toast:()=>{},state:{events:[]},birthdaySeed:[],today:()=> '2026-11-30',inp:()=>'',sel:()=>'',saveData:async(action,data)=>{calls.push({action,data});return true}};
vm.createContext(c);vm.runInContext('let busy=false,handle;\n'+funcs,c);
(async()=>{
 vm.runInContext("openForm('Calcular y pagar nómina','',()=>{});$('save').disabled=true;$('save').onclick=()=>{};modal.close()",c);
 assert.equal(elements.save.disabled,true);
 vm.runInContext("eventForm('')",c);
 assert.equal(elements.save.disabled,false,'Guardado de fecha no debe heredar el bloqueo de nómina');assert.equal(elements.save.onclick,null,'No debe heredar el manejador de clic de nómina');
 assert.equal(actions.style.display,'flex');
 await form.onsubmit({preventDefault(){}});
 assert.equal(calls.length,1);
 assert.equal(calls[0].action,'event');assert.equal(calls[0].data.date,'2026-11-18');
 assert.equal(calls[0].data.hidden,false);
 assert.equal(elements.error.textContent,'');assert.equal(modal.open,false);
 // Invalid date must stay open and explain the problem instead of saving.
 input.value='31/11/26';vm.runInContext("eventForm('')",c);
 await form.onsubmit({preventDefault(){}});
 assert.equal(calls.length,1);assert.match(elements.error.textContent,/Revisa el día/);assert.equal(modal.open,true);assert.equal(elements.save.disabled,false);
 console.log('PASS form reset: blocked payroll → enabled event save, DD/MM/AA parsed, invalid date stays editable');
})().catch(e=>{console.error(e);process.exitCode=1});


// Expense breakdown: exact cents, decimal comma, clear row errors, invalid amounts.
{
 const ui=fs.readFileSync(path.join(root,'dist/client/integrated-ui.js'),'utf8');
 const ctx={canonicalExpenseCategory:v=>String(v||'').trim()};
 vm.createContext(ctx);vm.runInContext(ui.slice(ui.indexOf('function spendingLineAmount('),ui.indexOf('function spendForm(')),ctx);
 const rows=[{concept:'Jamaica',category:'Alimentos',amount:'65'},{concept:'Azúcar',category:'Alimentos',amount:'13,25'},{concept:'Pendiente',category:'Alimentos',amount:'33.10'}];
 ctx.rows=rows;assert.equal(vm.runInContext('spendingRowsTotal(rows)',ctx),111.35);
 assert.equal(vm.runInContext('spendingLinesFromRows(rows)[1].amount',ctx),13.25);
 for(const invalid of ['','0','-2','1.234','1e3','NaN']){ctx.bad=invalid;assert.throws(()=>vm.runInContext('spendingLinesFromRows([{concept:"X",category:"Alimentos",amount:bad}])',ctx),/concepto 1/)}
 assert.throws(()=>vm.runInContext('spendingLinesFromRows([{concept:"",category:"Alimentos",amount:"12"}])',ctx),/concepto 1/);
 assert.match(ui,/data-spending-row/);assert.match(ui,/f.amount.readOnly=split/);
 console.log('PASS expense breakdown: exact cents and decimal comma, row validation and automatic total');
}
