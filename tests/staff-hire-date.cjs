// Verify profile hire dates independently from roster start dates, using fictional data.
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const ctx={console,crypto:require('crypto').webcrypto,structuredClone,Response};vm.createContext(ctx);
vm.runInContext(['src/shared.js','src/planning.js','src/integrated-shared.js','src/roster-shared.js','src/payroll-v3.js','src/roster-server.js','src/november.js','src/integrated-server.js','src/planning-server.js','src/enhanced-server.js','src/server.mjs'].map(read).join('\n').replace('export default','const worker='),ctx);
const run=s=>vm.runInContext(s,ctx);
run(`globalThis.s={residents:[],records:[{id:'existing-pay'}],charges:[],staff:[{name:'Persona ficticia',hireDate:'2026-09-28',active:true,contractType:'Base',payMode:'Quincenal',payFrequency:'Quincenal',base:7000,daily:0,rate:400}],shifts:[{id:'existing-shift',person:'Persona ficticia',date:'2026-11-08',status:'Trabajada'}],rosterRules:[{id:'existing-rule',person:'Persona ficticia',slot:'Día',days:[1,2,3,4,5],start:'2026-11-01',amount:0,active:true}],seq:1};globalThis.d={name:'Persona ficticia',oldName:'Persona ficticia',staffIndex:0,mode:'Sueldo fijo',frequency:'Quincenal',contractType:'Base',remunerationRate:7000,guardRate:400,active:true,fixedRosters:[{slot:'Día',days:[1,2,3,4,5]},{slot:'Noche',days:[]}],rosterStart:'2026-12-02'};globalThis.schedule=JSON.stringify([s.rosterRules,s.shifts,s.records]);`);
run(`apply(s,'staffConfigV3',{...d,hireDate:'2026-09-27'},'test')`);
assert.equal(run('s.staff[0].hireDate'),'2026-09-27');
assert.equal(run('s.staff[0].history.at(-1).before.hireDate'),'2026-09-28');
assert.equal(run('JSON.stringify([s.rosterRules,s.shifts,s.records])'),run('schedule'));
// Older clients do not send the property. Saving again must not erase the date.
run(`apply(s,'staffConfigV3',d,'test')`);assert.equal(run('s.staff[0].hireDate'),'2026-09-27');
for(const invalid of ['2026-02-30','28/09/26',null,123]){const before=run('JSON.stringify(s)');ctx.invalid=invalid;assert.throws(()=>run(`apply(s,'staffConfigV3',{...d,hireDate:invalid},'test')`));assert.equal(run('JSON.stringify(s)'),before);}
run(`apply(s,'staffConfigV3',{...d,staffIndex:undefined,oldName:'',name:'Nueva persona',hireDate:'2026-12-01',contractType:'Eventual o externo',fixedRosters:[]},'test')`);assert.equal(run('s.staff[1].hireDate'),'2026-12-01');
// Execute the actual profile modal builder, ensuring the stored date is prefilled and
// the form callback forwards its date to staffConfigV3 without replacing rosterStart.
const ui=read('dist/client/payroll-v3-ui.js'),app=read('dist/client/app.js');
let captured,submitted;const fields={frequency:{value:'Quincenal'},mode:{value:'Sueldo fijo'},contractType:{value:'Base'},active:{value:'Activo'}};
const view={state:{staff:[{name:'Persona ficticia',hireDate:'2026-09-28',contractType:'Base',active:true}]},allStaff:()=>[],employment:()=>({mode:'Sueldo fijo',frequency:'Quincenal',rate:7000}),allRosterRules:()=>[],today:()=> '2026-12-02',esc:String,fmt:value=>value.slice(8,10)+'/'+value.slice(5,7)+'/'+value.slice(2,4),remunerationModes:['Sueldo fijo'],allowedFrequencies:()=>['Quincenal'],staffDocsBlock:()=>'',wireStaffDocs:()=>{},form:{elements:fields,querySelectorAll:()=>[]},$:()=>({querySelectorAll:()=>[]}),openForm:(title,html,save)=>captured={title,html,save},saveData:(action,data)=>submitted={action,data}};
vm.createContext(view);vm.runInContext(app.match(/^const options=.*$/m)[0]+'\n'+app.match(/^const label=.*$/m)[0]+'\n'+app.match(/^const inp=.*$/m)[0]+'\n'+app.match(/^const sel=.*$/m)[0]+'\n'+ui.slice(ui.indexOf('staffForm=function('),ui.indexOf('function closedPayrollHTML(')),view);
vm.runInContext('staffForm("Persona ficticia",0)',view);
assert.match(captured.html,/Fecha de alta \(ingreso\) \(DD\/MM\/AA\)/);assert.match(captured.html,/name="hireDate" value="28\/09\/26"/);assert.match(captured.html,/name="rosterStart" value="02\/12\/26"/);
captured.save({hireDate:'2026-09-28',rosterStart:'2026-12-02',remunerationRate:'7000',dailyDeduction:'',guardRate:'400',active:'Activo'});
assert.equal(submitted.action,'staffConfigV3');assert.equal(submitted.data.hireDate,'2026-09-28');assert.equal(submitted.data.rosterStart,'2026-12-02');
console.log('PASS staff hire date: prefilled and editable; persisted and audited; legacy clients preserve it; invalid dates rejected; existing schedule, attendance and payments untouched');
