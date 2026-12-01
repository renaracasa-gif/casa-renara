// Calendar projections never write attendance or financial records.
const dayRosterNames=s=>Array.isArray(s.renaraPrivate?.defaultDayRoster)?s.renaraPrivate.defaultDayRoster:[];
function rosterDormant(s,x){return x.date>='2026-11-01'&&x.status==='Programada'&&!x.calendarManaged&&!x.history?.length&&!x.ruleId&&!x.actor&&shiftPaid(s,x)===0&&((x.slot||'Noche')==='Noche'?/^s[0-9]+$/.test(x.id):x.source==='Guardías · programación original'&&!dayRosterNames(s).some(n=>normalized(n)===normalized(x.person)))}
function rosterMode(s,sh){if(fixedNightGuard(s,sh))return 'Por día o guardia';const p=unifiedPeople(s).find(p=>normalized(p.name)===normalized(sh.person)),e=employment(p||{});if(sh.payMode==='Quincenal'&&p?.remunerationMode&&e.mode!=='Sueldo fijo'){
 const key=payrollPeriodForDate(sh.date),plan=(s.payrollPlans||[]).find(p=>sameEmployee(s,sh.person,p.person)&&p.period===key&&!p.excluded);
 if(!payrollPaid(s,plan||{person:sh.person,period:key})&&!shiftPaid(s,sh))return 'Por día o guardia';
 }return sh.payMode||((sh.slot||'Noche')==='Día'&&e.mode==='Sueldo fijo'?'Quincenal':'Por día o guardia')}
// The staff record is the authority for whether a recurring assignment is valid.
function rosterWorker(s,name){const key=normalized(name),matches=(s.staff||[]).filter(p=>normalized(p.name)===key||p.previousNames?.some(n=>normalized(n)===key));return matches.find(p=>!p.archived&&p.active!==false)||matches.find(p=>!p.archived)||matches[0]}
function rosterSamePerson(s,a,b){return normalized(a)===normalized(b)||normalized(rosterWorker(s,a)?.name||a)===normalized(rosterWorker(s,b)?.name||b)}
function rosterEligible(s,name,onDate){const p=rosterWorker(s,name);if(!p||!p.archived&&p.active!==false)return true;if(p.archived||!onDate)return false;const end=(s.terminations||[]).filter(t=>rosterSamePerson(s,t.person,p.name)).map(t=>t.end).filter(Boolean).sort().at(-1);return !!end&&onDate<=end}
function allRosterRules(s){const stored=s.rosterRules||[],defaults=dayRosterNames(s).map(person=>({id:'default:'+normalized(person),person,start:'2026-11-01',days:[0,1,2,3,4,5,6],slot:'Día',active:true}));return [...defaults.filter(r=>!stored.some(x=>x.slot===r.slot&&rosterSamePerson(s,x.person,r.person))),...stored]}
function effectiveRosterRules(s,onDate){return allRosterRules(s).filter(r=>rosterEligible(s,r.person,onDate)).map(r=>({...r,person:rosterWorker(s,r.person)?.name||r.person}))}
// Directory and roster use the same eligibility rule, including inherited schedules.
function activeStaffDirectory(s){const people=[];for(const p of unifiedPeople(s))if(p.active!==false&&rosterEligible(s,p.name)&&!people.some(other=>rosterSamePerson(s,other.name,p.name)))people.push(p);for(const r of effectiveRosterRules(s).filter(r=>r.active!==false)){if(!people.some(p=>rosterSamePerson(s,p.name,r.person)))people.push({name:r.person,needsConfiguration:true})}return people}
function nightCover(sh){return !sh.cancelled&&!sh.removedFromDay&&['Programada','Asistió y trabajó','Día trabajado'].includes(attendanceStatus(sh))}
function rosterRows(s,date,slot){
 const existing=s.shifts.filter(x=>x.date===date&&(x.slot||'Noche')===slot),rows=existing.filter(x=>!x.removedFromDay&&!x.cancelled&&!rosterDormant(s,x)&&(attendanceStatus(x)!=='Programada'||shiftPaid(s,x)>0||rosterEligible(s,x.person,date))).map(x=>({...x,...(fixedNightGuard(s,x)?{dailyAmount:nightGuardTariff(s,x)}:{}),payMode:rosterMode(s,x)}));
 const rules=effectiveRosterRules(s,date).filter(r=>r.active!==false&&r.slot===slot);
 for(const rule of rules){if(date<rule.start||(rule.end&&date>rule.end)||!rule.days.includes(new Date(date+'T12:00:00Z').getUTCDay()))continue;const person=rosterWorker(s,rule.person)||unifiedPeople(s).find(p=>normalized(p.name)===normalized(rule.person));const name=person?.name||rule.person;
 if(existing.some(x=>rosterSamePerson(s,x.person,name))||rows.some(x=>rosterSamePerson(s,x.person,name)))continue;
 rows.push({person:name,date,slot,virtual:true,ruleId:rule.id,attendance:'Programada',status:'Programada',payMode:slot==='Día'?(person?(employment(person).mode==='Sueldo fijo'?'Quincenal':'Por día o guardia'):'Por día o guardia'):'Por día o guardia',participation:slot==='Día'?'Base':'Eventual',dailyAmount:rule.amount??(slot==='Noche'?person?.rate:person?.daily)??(person&&employment(person).mode!=='Sueldo fijo'?employment(person).rate:0),amount:0,entry:slot==='Noche'?'19:00':'',exit:slot==='Noche'?'07:00':'',endDate:slot==='Noche'?tomorrow(date):date});
 }return rows;
}
function rosterTarget(s,sh){const settled=settlementForDay(s,sh);if(settled)return {type:'settled',id:settled.id,total:settled.gross||0.01,paid:settled.gross||0.01,label:'Nómina confirmada · '+formatDMY(settled.period.start)+' al '+formatDMY(settled.period.end)};if(rosterMode(s,sh)==='Quincenal'){const p=payrollPlanForDay(s,sh);return p?{type:'payroll',id:p.id,total:p.total,paid:payrollPaid(s,p),label:periodTitle(p.period)}:null}return sh.id?{type:'shift',id:sh.id,total:shiftEntitlement(s,sh),paid:shiftPaid(s,sh),label:'Guardia '+formatDMY(sh.date)+' · '+sh.slot}:null}
function rosterDayFinance(s,rows){
 const due=rows.filter(sh=>!sh.virtual&&!sh.cancelled&&!sh.removedFromDay&&sh.status!=='Programada'&&(payableAttendance(sh)||shiftPaid(s,sh)>0)).map(sh=>rosterTarget(s,sh)||(rosterMode(s,sh)==='Quincenal'?{total:null,paid:0}:null)).filter(t=>t&&(t.total===null||t.total>0));
 if(!due.length)return {tone:'neutral',label:'Sin pagos exigibles registrados'};
 if(due.every(t=>t.total!==null&&t.paid>=t.total))return {tone:'paid',label:'Todos pagados'};
 if(due.every(t=>t.paid===0))return {tone:'unpaid',label:'Todos pendientes de pago'};
 return {tone:'partial',label:'Pagos parcialmente cubiertos'};
}

function rosterPaymentEntries(s,sh){
 if(rosterMode(s,sh)==='Quincenal'){const plan=payrollPlanForDay(s,sh);return plan?payrollPaymentEntries(s,plan):[]}
 return [...s.records.flatMap(r=>{if(r.voided||r.person!==sh.person)return [];const amount=r.allocations?moneyTotal(r.allocations.filter(a=>a.type==='shift'&&sh.id&&a.id===sh.id)):(sh.id&&r.shiftIds?.includes(sh.id)||sh.payment&&r.id===sh.payment)?sh.legacyPaidAmount??sh.amount??0:0;return amount>0?[{record:r,amount}]:[]}),...loanPayrollCreditEntries(s,'shift',sh.id)];
}
// Coverage is explicit and independent from the cash payment date.
function paymentCoverage(type,anchor,half){
 if(type==='Quincena'){const p=periodDates(anchor.slice(0,7),Number(half));return {type,start:p.start,end:p.end,period:p.key}}
 let end=anchor;if(type==='Semana')for(let i=0;i<6;i++)end=tomorrow(end);
 return {type,start:anchor,end};
}
function paymentCoverageLabel(c){return c?.type==='Quincena'?periodTitle(c.period):c?c.type+' · '+formatDMY(c.start)+(c.end!==c.start?' al '+formatDMY(c.end):''):''}
function periodPaymentOptions(s,person,c){
 const options=[];
 const configured=s.staff.find(p=>p.name===person);if(c.type==='Quincena'&&!closedFixedPayroll(s,person,c)&&(!configured?.remunerationMode||employment(configured).mode==='Sueldo fijo'&&employment(configured).frequency==='Quincenal')){
  const plan=(s.payrollPlans||[]).find(p=>p.person===person&&p.period===c.period&&!p.excluded);
  const employee=s.staff.find(p=>p.name===person);
  if(plan)options.push({type:'payroll',id:plan.id,label:periodTitle(plan.period),remaining:Math.max(0,centsRound(plan.total-payrollPaid(s,plan)))});
  else if(employee&&(employee.payMode==='Quincenal'||employee.base>0)){
   const calc=payrollCalc(s,{person,start:c.start,end:c.end});
   options.push({type:'payroll',id:'new:'+c.period,label:periodTitle(c.period),remaining:Math.max(0,centsRound(calc.total-payrollPaid(s,{person,period:c.period})))});
  }
 }
 for(const sh of s.shifts.filter(x=>x.person===person&&!x.cancelled&&!x.removedFromDay&&x.status!=='Programada'&&x.date>=c.start&&x.date<=c.end&&rosterMode(s,x)!=='Quincenal'))options.push({type:'shift',id:sh.id,label:formatDMY(sh.date)+' · '+(sh.slot||'Noche'),remaining:shiftFinance(s,sh).remaining});
 return options.filter(x=>x.remaining>0);
}
