const remunerationModes=['Sueldo fijo','Pago por día trabajado','Pago por guardia realizada'];
function employment(p){return {mode:p.remunerationMode||((p.payMode==='Quincenal'||!p.payMode&&p.base>0)?'Sueldo fijo':p.daily>0?'Pago por día trabajado':'Pago por guardia realizada'),frequency:p.paymentFrequency||({Semanal:'Semanal',Quincenal:'Quincenal','Por día':'Diaria'}[p.payFrequency])||((p.payMode==='Quincenal'||!p.payMode&&p.base>0)?'Quincenal':'Por guardia realizada'),rate:p.remunerationRate??(((p.payMode==='Quincenal'||!p.payMode&&p.base>0)?p.base:p.daily||p.rate)||0)}}
// Attendance, entitlement and cash coverage are distinct concepts.
function attendanceStatus(sh){return sh.cancelled||sh.removedFromDay?'Guardia cancelada':sh.attendance||(sh.status==='Programada'?'Programada':'Asistió y trabajó')}
function payableAttendance(sh){return ['Asistió y trabajó','Día trabajado','Permiso con goce de sueldo'].includes(attendanceStatus(sh))}
function unpaidAttendance(status){return ['No asistió','Permiso sin goce de sueldo','Falta injustificada'].includes(status)}
function dailyDeduction(p){const e=employment(p||{});return centsRound(p?.dailyDeduction??e.rate/({Diaria:1,Semanal:7,Quincenal:15,Mensual:30}[e.frequency]||1))}
// A confirmed night shift earns its own tariff, not a second fixed salary.
function fixedNightGuard(s,sh){const p=rosterWorker(s,sh.person);return !!p&&employment(p).mode==='Sueldo fijo'&&(sh.slot==='Noche'||!sh.slot&&sh.payMode!=='Quincenal')}
function nightGuardTariff(s,sh){const p=rosterWorker(s,sh.person);const daily=Number(sh.dailyAmount),amount=Number(sh.amount);if(daily>0)return daily;if(amount>0&&(sh.dailyAmount==null||sh.payMode==='Quincenal'||!sh.calendarManaged))return amount;return sh.dailyAmount==null||sh.payMode==='Quincenal'?Math.max(0,Number(p?.rate)||0):0}
function shiftEntitlement(s,sh){if(!payableAttendance(sh)||rosterMode(s,sh)==='Quincenal')return 0;const p=s.staff.find(p=>sameEmployee(s,p.name,sh.person)),e=employment(p||{});if(fixedNightGuard(s,sh))return Math.max(0,centsRound(nightGuardTariff(s,sh)+(sh.dailyAmount!=null&&sh.affects?Number(sh.impact||0):0)));const raw=sh.dailyAmount??sh.amount??e.rate,rate=(!sh.calendarManaged||sh.payMode==='Quincenal')&&e.mode==='Pago por día trabajado'&&(sh.slot||'Noche')==='Día'&&raw===0?e.rate:raw;return Math.max(0,centsRound(Number(rate)+(sh.dailyAmount!=null&&sh.affects?Number(sh.impact||0):0)))}
function salaryPeriodForDate(p,date){const f=employment(p).frequency;return payPeriod(f,date,+date.slice(8)>15?2:1)}
function attendancePayrollBasis(s,person,period){return (s.attendancePayrollBases||[]).find(b=>sameEmployee(s,person,b.person)&&b.period===period.key)}
function fixedAttendanceDays(s,person,period){
 const result=new Map(),dayShifts=(s.shifts||[]).filter(sh=>sameEmployee(s,person,sh.person)&&sh.date>=period.start&&sh.date<=period.end&&sh.slot==='Día'&&!sh.cancelled&&!sh.removedFromDay);
 for(const sh of dayShifts)if(rosterMode(s,sh)==='Quincenal'&&payableAttendance(sh))result.set(sh.date,{date:sh.date,label:attendanceStatus(sh)==='Permiso con goce de sueldo'?'Permiso con goce de sueldo':'Día trabajado'});
 // Legacy/manual attendance without a daytime shift is accepted only when it
 // does not merely mirror a night guard. A stored day shift is authoritative.
 for(const a of (s.attendance||[]).filter(a=>sameEmployee(s,person,a.person)&&a.date>=period.start&&a.date<=period.end&&!a.cancelled&&['Día trabajado','Permiso con goce de sueldo'].includes(a.type))){
  if(dayShifts.some(sh=>sh.date===a.date))continue;
  const linked=(s.shifts||[]).filter(sh=>sameEmployee(s,person,sh.person)&&sh.date===a.date&&!sh.cancelled&&!sh.removedFromDay);
  if(a.source==='calendar'||a.shiftIds?.length||linked.some(sh=>(sh.slot||'Noche')==='Noche'))continue;
  result.set(a.date,{date:a.date,label:a.type});
 }
 return [...result.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function fixedSalaryLines(s,person,period,e){
 const plan=(s.payrollPlans||[]).find(p=>loanEmployeeMatches(s,p.person,person)&&p.period===period.key&&!p.excluded),partial=(s.records||[]).find(r=>!r.voided&&r.payrollPartial&&r.payrollBaseRate!=null&&sameEmployee(s,person,r.person)&&r.period===period.key),basis=attendancePayrollBasis(s,person,period);
 const days=basis?fixedAttendanceDays(s,person,period):[],lines=basis?(days.length?days.map(d=>({id:'fixed-day:'+d.date,description:formatDMY(d.date)+' · '+d.label+' · Día',amount:basis.dailyRate})): [{id:'fixed:'+period.key,description:'Sin días de asistencia confirmada',amount:0}]):[{id:'fixed:'+period.key,description:'Sueldo fijo del periodo',amount:partial?.payrollBaseRate??e.rate}];
 const incidents=(s.attendance||[]).filter(a=>sameEmployee(s,person,a.person)&&!a.cancelled&&a.date>=period.start&&a.date<=period.end&&a.affects&&(!basis||a.impact>0));
 for(const a of incidents){let type=a.type;const day=s.shifts.find(sh=>sameEmployee(s,person,sh.person)&&sh.date===a.date&&sh.slot==='Día'&&!sh.cancelled&&!sh.removedFromDay&&rosterMode(s,sh)==='Quincenal');if(a.impact<0&&a.type==='Día trabajado'){type=day&&unpaidAttendance(attendanceStatus(day))?attendanceStatus(day)+' · Día':'Descuento registrado · revisar asistencia de día';}lines.push({id:'incident:'+a.id,description:formatDMY(a.date)+' · '+type,amount:a.impact||0})}
 if(plan){const prior=payrollPaid(s,plan);if(prior>0&&!basis){const amount=centsRound(plan.total-lines.reduce((n,l)=>n+l.amount,0));if(amount)lines.push({id:'adjustment:historical',description:'Importe histórico conservado del periodo',amount});}else{const extra=(plan.bonus||0)-(plan.deductions||0)+(plan.carry||0);if(extra)lines.push({id:'adjustment:legacy',description:'Bonificaciones y ajustes anteriores',amount:extra});if(plan.override!=null)lines.push({id:'adjustment:override',description:'Ajuste anterior: '+(plan.reason||''),amount:centsRound(plan.override-lines.reduce((n,l)=>n+l.amount,0))});}}
 return lines;
}
function payrollNightReview(s,person,period,q,asOf){const out=[];for(let date=period.start;date<=period.end&&date<=asOf;date=tomorrow(date)){for(const sh of rosterRows(s,date,'Noche').filter(x=>sameEmployee(s,person,x.person))){const line=q.lines.find(l=>l.id===sh.id),amount=sh.virtual?Number(sh.dailyAmount||0):shiftEntitlement(s,sh),paid=sh.id?shiftPaid(s,sh):0,settled=sh.id&&settlementForDay(s,sh);let status;if(settled||amount>0&&paid>=amount)status='Ya cubierta';else if(attendanceStatus(sh)==='Programada')status='Por confirmar · no incluida';else if(!payableAttendance(sh))status=attendanceStatus(sh)+' · no incluida';else if(amount<=0)status='Sin tarifa de guardia · revisar';else if(line)status=paid>0?'Incluida · abono previo':'Incluida en esta nómina';else status='Sin incluir · revisar selección';out.push({date,amount,paid: settled?amount:paid,status})}}return out}
function pendingAttendance(s,person,period,asOf){let count=0;for(let date=period.start;date<=period.end&&date<=asOf;date=tomorrow(date))for(const slot of ['Día','Noche'])count+=rosterRows(s,date,slot).filter(sh=>sameEmployee(s,person,sh.person)&&attendanceStatus(sh)==='Programada').length;return count}
function overdueLoanInstallments(s,person,period){return (s.employeeLoans||[]).filter(l=>activeLoan(l)&&loanEmployeeMatches(s,person,l.person)).flatMap(l=>(l.schedule||[]).filter(i=>i.period.end<period.start&&installmentDue(s,l,i)>0).map(i=>({loanId:l.id,amount:installmentDue(s,l,i),period:i.period})))}
function allowedFrequencies(mode){return mode==='Pago por guardia realizada'?['Por guardia realizada','Diaria','Semanal','Quincenal','Mensual']:['Diaria','Semanal','Quincenal','Mensual']}
function payPeriod(frequency,anchor,half=1){let start=anchor,end=anchor,key;if(frequency==='Semanal'){const dow=new Date(anchor+'T12:00:00Z').getUTCDay(),d=new Date(anchor+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(dow+6)%7);start=d.toISOString().slice(0,10);end=start;for(let i=0;i<6;i++)end=tomorrow(end)}else if(frequency==='Quincenal'){const p=periodDates(anchor.slice(0,7),Number(half));start=p.start;end=p.end;key=p.key}else if(frequency==='Mensual'){start=anchor.slice(0,7)+'-01';end=periodDates(anchor.slice(0,7),2).end}return {frequency,start,end,key:key||frequency+':'+start}}
// A weekly variable-pay worker is paid for the complete Monday–Sunday period,
 // including shifts in the adjoining calendar month. On an automatic selection,
 // prefer the oldest completed week with an outstanding amount in the view month
 // rather than jumping to an empty/new week on Monday. Explicit dates bypass this.
function defaultPayrollAnchor(s,employee,reference,asOf){
 const e=employment(employee||{});
 if(!employee||e.frequency!=='Semanal'||e.mode==='Sueldo fijo')return reference;
 const month=reference.slice(0,7),first=month+'-01',last=periodDates(month,2).end;
 const candidates=new Map();
 for(const sh of s.shifts||[]){
  if(!sameEmployee(s,employee.name,sh.person)||!payableAttendance(sh)||!sh.date||sh.date>asOf)continue;
  const p=payPeriod('Semanal',sh.date);
  if(p.end<=asOf&&p.end>=first&&p.start<=last)candidates.set(p.key,p);
 }
 for(const p of [...candidates.values()].sort((a,b)=>a.start.localeCompare(b.start))){
  const q=payrollQuote(s,employee.name,p);
  if(q.gross>q.prior||q.net>0)return p.end;
 }
 return reference;
}
function guardPayPeriod(s,person,ids){const dates=s.shifts.filter(sh=>sh.person===person&&ids.includes(sh.id)).map(sh=>sh.date).sort();if(!(dates.length&&new Set(ids).size===ids.length&&dates.length===ids.length))throw Error('Selecciona guardias válidas, sin repetir.');return {frequency:'Por guardia realizada',start:dates[0],end:dates.at(-1),key:'Guardias:'+ids.slice().sort().join(',')}}
function nextPayPeriod(p){return payPeriod(p.frequency,tomorrow(p.end),p.frequency==='Quincenal'&&p.start.endsWith('-01')?2:1)}
// Loan principal, cash movements and payroll coverage are separate ledgers.
// A scheduled installment is NOT a deduction until it has a confirmed recovery.
function activeLoan(l){return !!l&&!l.cancelled&&!l.voided}
function loanEmployeeMatches(s,a,b){return a===b||sameEmployee(s,a,b)||sameEmployee(s,b,a)}
function isActualPayrollPayment(r){return !!r&&!r.voided&&r.kind==='Nómina'&&!r.advance&&!r.terminationId&&!r.loanId&&!!r.date&&(Number(r.amount)>0||(r.settlementId||r.payrollPartial)&&Number(r.amount)===0)&&(!r.status||['Confirmado','Pagado','Pagada','Entregado'].includes(r.status))}
function historicalRecoveryActive(s,r){return !r.voided&&r.source==='payrollReconciliation'&&isActualPayrollPayment(s.records.find(x=>x.id===r.payrollPaymentId))&&activeLoan((s.employeeLoans||[]).find(l=>l.id===r.loanId))}
function loanRecoveryActive(s,r){return !r.voided&&(r.source!=='payrollReconciliation'||historicalRecoveryActive(s,r))}
function loanRecovered(s,l){return centsRound((s.loanRecoveries||[]).filter(r=>r.loanId===l.id&&loanRecoveryActive(s,r)).reduce((n,r)=>n+r.amount,0))}
function loanBalance(s,l){return activeLoan(l)?Math.max(0,centsRound(l.amount-loanRecovered(s,l))):0}
function installmentDue(s,l,i){return activeLoan(l)?Math.max(0,centsRound(i.amount-(s.loanRecoveries||[]).filter(r=>r.loanId===l.id&&r.installmentId===i.id&&loanRecoveryActive(s,r)).reduce((n,r)=>n+r.amount,0))):0}
function loanPayrollCreditEntries(s,type,id){return !id?[]:(s.loanRecoveries||[]).filter(r=>historicalRecoveryActive(s,r)&&r.targetType===type&&r.targetId===id).map(r=>({record:s.records.find(x=>x.id===r.payrollPaymentId),amount:r.amount,payrollCredit:true,recovery:r}))}
function loanRecoveryLinkedToPayment(s,id){return !!id&&((s.loanRecoveries||[]).some(r=>r.payrollPaymentId===id&&historicalRecoveryActive(s,r)||r.paymentId===id&&r.source==='payrollPartial'&&!r.voided)||s.records.some(r=>r.id===id&&r.payrollPartial))}
function sameLoanSignature(s,a,b){return loanEmployeeMatches(s,a.person,b.person)&&a.date===b.date&&centsRound(a.amount)===centsRound(b.amount)}
function duplicateLoan(s,l){return activeLoan(l)&&!l.distinctPaymentConfirmed&&(s.employeeLoans||[]).some(x=>x.id!==l.id&&activeLoan(x)&&!x.distinctPaymentConfirmed&&sameLoanSignature(s,l,x))}
function samePayrollPeriod(a,b){return !!a&&!!b&&a.start===b.start&&a.end===b.end}
function closedFixedPayroll(s,person,period){return (s.payrollSettlements||[]).find(x=>loanEmployeeMatches(s,person,x.person)&&x.employment.mode==='Sueldo fijo'&&x.period.start<=period.end&&x.period.end>=period.start)}
function loanInstallmentsForPeriod(s,person,period){const result=[];for(const l of s.employeeLoans||[])if(activeLoan(l)&&loanEmployeeMatches(s,person,l.person))for(const i of l.schedule||[]){const amount=installmentDue(s,l,i);if(amount&&(samePayrollPeriod(i.period,period)||period.frequency==='Por guardia realizada'&&i.period.frequency==='Por guardia realizada'&&i.period.start>=period.start&&i.period.end<=period.end))result.push({loanId:l.id,installmentId:i.id,amount,type:l.funder?l.type+' financiado por '+l.funder:l.type,loanDate:l.date,duplicate:duplicateLoan(s,l)});}return result}
function historicalPayrollTargets(s,l,i,r){
 if(!activeLoan(l)||!isActualPayrollPayment(r)||!loanEmployeeMatches(s,l.person,r.person)||r.id===l.paymentId)return [];
 const p=i.period,settled=(s.payrollSettlements||[]).filter(x=>loanEmployeeMatches(s,l.person,x.person)&&x.period.start<=p.end&&x.period.end>=p.start);
 // A manual discount already in a confirmed snapshot can be classified as a loan recovery,
 // but must NEVER be counted a second time as payroll coverage.
 if(r.settlementId){
  const st=settled.find(x=>x.id===r.settlementId&&samePayrollPeriod(x.period,p));
  if(!st)return [];
  const recorded=Math.max(0,-Number(st.manual?.amount||0)),used=moneyTotal((s.loanRecoveries||[]).filter(x=>historicalRecoveryActive(s,x)&&x.targetType==='settlement'&&x.targetId===st.id));
  return recorded>used?[{type:'settlement',id:st.id,remaining:centsRound(recorded-used),label:'Descuento manual de nómina ya confirmada'}]:[];
 }
 if(settled.some(x=>x.employment.mode==='Sueldo fijo'))return [];
 const targets=[],employee=s.staff.find(x=>loanEmployeeMatches(s,x.name,l.person)&&!x.archived),person=employee?.name||r.person;
 if(p.frequency==='Quincenal'){
  let plan=(s.payrollPlans||[]).find(x=>!x.excluded&&loanEmployeeMatches(s,x.person,person)&&x.period===p.key);
  if(!plan&&employee&&employment(employee).mode==='Sueldo fijo'&&!s.payrollPlans?.some(x=>loanEmployeeMatches(s,x.person,person)&&x.period===p.key)){
   const calc=payrollCalc(s,{person,start:p.start,end:p.end});
   plan={id:'new:'+p.key,person,period:p.key,start:p.start,end:p.end,total:calc.total};
  }
  if(plan&&payrollPaymentEntries(s,plan).some(x=>x.record.id===r.id&&!x.payrollCredit)){
   const remaining=Math.max(0,centsRound(plan.total-payrollPaid(s,plan)));
   if(remaining)targets.push({type:'payroll',id:plan.id,remaining,person,label:periodTitle(p.key)});
   // This is a salary payment, not a payment for individual guards.
   return targets;
  }
 }
 const paidShifts=s.shifts.filter(sh=>!sh.cancelled&&!sh.removedFromDay&&sh.status!=='Programada'&&loanEmployeeMatches(s,sh.person,l.person)&&sh.date>=p.start&&sh.date<=p.end&&(r.allocations?.some(a=>a.type==='shift'&&a.id===sh.id&&a.amount>0)||!r.allocations&&(r.shiftIds?.includes(sh.id)||sh.payment===r.id)));
 if(!paidShifts.length)return [];
 const exactCoverage=samePayrollPeriod(r.coverage,p);
 for(const sh of s.shifts.filter(sh=>!sh.cancelled&&!sh.removedFromDay&&sh.status!=='Programada'&&loanEmployeeMatches(s,sh.person,l.person)&&sh.date>=p.start&&sh.date<=p.end&&rosterMode(s,sh)!=='Quincenal'&&(exactCoverage||paidShifts.some(x=>x.id===sh.id))).sort((a,b)=>a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id)))){
  const remaining=shiftFinance(s,sh).remaining;if(remaining>0)targets.push({type:'shift',id:sh.id,remaining,label:formatDMY(sh.date)+' · '+(sh.slot||'Noche')});
 }
 return targets;
}
function loanHistoricalOptions(s,l,i){return s.records.flatMap(r=>{const targets=historicalPayrollTargets(s,l,i,r),available=Math.min(installmentDue(s,l,i),loanBalance(s,l),moneyTotal(targets.map(t=>({amount:t.remaining}))));return available>0?[{record:r,targets,available}]:[]}).sort((a,b)=>b.record.date.localeCompare(a.record.date))}
function loanSchedule(amount,count,frequency,anchor,half,monthlyHalf){let p=payPeriod(frequency,anchor,half),left=Math.round(amount*100),each=Math.floor(left/count),out=[];for(let i=0;i<count;i++){const cents=i===count-1?left:each;let target=p;if(frequency==='Mensual'&&monthlyHalf)target=payPeriod('Quincenal',p.start,monthlyHalf);out.push({period:target,amount:cents/100});left-=cents;p=nextPayPeriod(p)}return out}
function sameEmployee(s,current,historic){return rosterSamePerson(s,current,historic)}
function settlementForDay(s,sh){return (s.payrollSettlements||[]).find(x=>sameEmployee(s,sh.person,x.person)&&(x.sourceIds.includes(sh.id)||x.employment.mode==='Sueldo fijo'&&rosterMode(s,sh)==='Quincenal'&&sh.date>=x.period.start&&sh.date<=x.period.end))}
function payrollQuote(s,person,period,selected=[],manual={amount:0,reason:''}){
 const employee=s.staff.find(p=>p.name===person&&!p.archived);if(!employee)throw Error('Configura primero la ficha del colaborador.');const e=employment(employee),claims=(s.payrollSettlements||[]).filter(x=>sameEmployee(s,person,x.person)),overlap=claims.filter(x=>x.period.start<=period.end&&x.period.end>=period.start),lines=[];
 const legacyPlan=(s.payrollPlans||[]).find(p=>sameEmployee(s,person,p.person)&&p.period===period.key&&!p.excluded),exactClosed=overlap.find(x=>x.employment.mode==='Sueldo fijo'&&x.period.key===period.key);
 if(e.mode==='Sueldo fijo'&&!exactClosed)lines.push(...fixedSalaryLines(s,person,period,e));
 const days=new Set();for(const sh of s.shifts.filter(sh=>sameEmployee(s,person,sh.person)&&payableAttendance(sh)&&sh.date>=period.start&&sh.date<=period.end&&(period.frequency!=='Por guardia realizada'||selected.includes(sh.id)))){
 if(e.mode==='Sueldo fijo'&&rosterMode(s,sh)==='Quincenal')continue;
 if(e.mode==='Pago por día trabajado'&&(sh.slot||'Noche')==='Día'){if(days.has(sh.date))continue;days.add(sh.date)}
 const claimed=claims.some(x=>x.sourceIds.includes(sh.id)||e.mode==='Pago por día trabajado'&&(sh.slot||'Noche')==='Día'&&x.lines.some(l=>l.date===sh.date&&l.slot==='Día'));if(claimed)continue;
 // Older daily shifts sometimes have no explicit rate; retain their actual amount or use the configured tariff.
 const amount=rosterMode(s,sh)==='Quincenal'?e.rate:shiftEntitlement(s,sh);
 if(amount>0||shiftPaid(s,sh)>0)lines.push({id:sh.id,description:formatDMY(sh.date)+' · '+(sh.slot||'Noche')+(attendanceStatus(sh)==='Asistió y trabajó'?'':' · '+attendanceStatus(sh)),date:sh.date,slot:sh.slot||'Noche',amount,paid:shiftPaid(s,sh)});
 }
 for(const a of s.payrollAdjustments||[])if(sameEmployee(s,person,a.person)&&!a.settlementId&&a.period.key===period.key)lines.push({id:'adjustment:'+a.id,description:'Ajuste: '+a.reason,amount:a.amount});
 const calculatedBeforeAdjustment=centsRound(lines.reduce((n,l)=>n+l.amount,0));if(manual.amount){if(!Number.isFinite(manual.amount)||Math.abs(manual.amount)>99999999||!manual.reason?.trim())throw Error('Especifica el importe y el motivo del ajuste manual.');lines.push({id:'adjustment:manual',description:'Ajuste manual: '+manual.reason,amount:centsRound(manual.amount)})}
 const legacyDays=lines.filter(l=>s.shifts.some(sh=>sh.id===l.id&&rosterMode(s,sh)==='Quincenal'&&calendarLinkedPaid(s,sh)>0));
 const baseGross=centsRound(lines.filter(l=>!l.date).reduce((n,l)=>n+l.amount,0)),basePrior=e.mode==='Sueldo fijo'&&!exactClosed?payrollPaid(s,legacyPlan||{person,period:period.key}):0;
 const partialOverlap=e.mode==='Sueldo fijo'&&s.records.some(r=>!r.voided&&r.payrollPartial&&r.payrollBaseCoverage>0&&sameEmployee(s,person,r.person)&&r.period!==period.key&&r.coverage?.start<=period.end&&r.coverage?.end>=period.start);
 const gross=centsRound(lines.reduce((n,l)=>n+l.amount,0)),prior=centsRound(basePrior+lines.reduce((n,l)=>n+(l.paid||0),0));
 const scheduled=loanInstallmentsForPeriod(s,person,period),duplicateLoans=scheduled.some(a=>a.duplicate);
 const deductions=scheduled.map(({loanId,installmentId,amount,type})=>({loanId,installmentId,amount,type}));
 const deduction=centsRound(deductions.reduce((n,d)=>n+d.amount,0)),net=centsRound(gross-prior-deduction),alreadyCovered=(gross===prior&&deduction===0),needsHistoricalReconciliation=prior>0&&deduction>0&&net===0,blocked=partialOverlap||(e.mode==='Sueldo fijo'&&overlap.some(x=>x.employment.mode==='Sueldo fijo'&&x.period.key!==period.key))||net<0||gross<0||legacyDays.length>0||duplicateLoans||alreadyCovered||needsHistoricalReconciliation;
 return {person,period,employment:e,calculatedBeforeAdjustment,manual,lines,sourceIds:lines.filter(l=>l.date).map(l=>l.id),baseGross,basePrior,gross,prior,deductions,deduction,net,blocked,duplicateLoans,alreadyCovered,needsHistoricalReconciliation,overlap:overlap.map(x=>x.id),extraOnly:!!exactClosed,partialOverlap};

}
function payrollV3Action(s,action,d,actor){
 if(!['employmentV3','loanCreate','loanReschedule','loanRepay','payrollConfirmV3','payrollPartialV4','payrollAdjustmentV3','staffConfigV3','loanAdopt','loanCancel','loanConfirmDistinct','loanReconcilePayroll','loanReconciliationCancel'].includes(action))return false;
 if(d.attachment)requireValue(/^[a-f0-9-]{36}$/.test(d.attachment.id)&&['image/jpeg','image/png','application/pdf'].includes(d.attachment.type),'Adjunto inválido.');
 const stamp=()=>({actor,at:new Date().toISOString()}),audit=(r,values,reason)=>{const before=structuredClone(r);delete before.history;Object.assign(r,values,{history:[...(r.history||[]),{before,reason,...stamp()}]})};
 const prior=s.records.find(r=>d.requestId&&r.requestId===d.requestId);if(prior)return action==='loanCreate'?prior.loanId||prior.id:prior.id;
 if(action==='staffConfigV3'){
 requireValue(remunerationModes.includes(d.mode)&&allowedFrequencies(d.mode).includes(d.frequency),'Revisa modalidad y frecuencia.');money(d.remunerationRate,true);if(d.guardRate!=null)money(d.guardRate,true);
 const previous=Number.isInteger(d.staffIndex)?s.staff[d.staffIndex]:s.staff.find(p=>!p.archived&&p.name===(d.oldName||d.name));const next=structuredClone(s);integratedAction(next,'staffConfig',{...d,payMode:d.mode==='Sueldo fijo'?'Quincenal':'Por día o guardia',base:d.mode==='Sueldo fijo'?d.remunerationRate:0,daily:d.mode==='Pago por día trabajado'?d.remunerationRate:0,rate:d.mode==='Pago por guardia realizada'?d.remunerationRate:(d.guardRate??s.staff.find(p=>p.name===d.oldName)?.rate??0)},actor);
 const p=Number.isInteger(d.staffIndex)?next.staff[d.staffIndex]:next.staff.find(p=>p.name===d.name.trim()&&!p.archived);requireValue(p&&!p.archived,'No se encontró la ficha activa.');Object.assign(p,{remunerationMode:d.mode,paymentFrequency:d.frequency,remunerationRate:d.remunerationRate,payFrequency:d.frequency});if(d.dailyDeduction!=null){money(d.dailyDeduction,true);p.dailyDeduction=d.dailyDeduction;}else if(d.dailyDeduction===null)delete p.dailyDeduction;if(d.contractType!=='Por configurar')p.needsConfiguration=false;syncStaffRoster(next,p,previous,d,actor);Object.assign(s,next);return true;
 }
 if(action==='payrollAdjustmentV3'){
 requireValue(d.requestId,'Falta identificador de ajuste.');const existing=(s.payrollAdjustments||[]).find(x=>x.requestId===d.requestId);if(existing)return existing.id;
 const original=s.payrollSettlements?.find(x=>x.id===d.settlementId);requireValue(original&&d.reason?.trim(),'Selecciona nómina y explica la corrección.');requireValue(Number.isFinite(d.amount)&&d.amount!==0,'Indica un ajuste distinto de cero.');money(Math.abs(d.amount));date(d.period.start);date(d.period.end);requireValue(!(s.payrollSettlements||[]).some(x=>sameEmployee(s,original.person,x.person)&&x.period.start<=d.period.end&&x.period.end>=d.period.start),'El periodo de destino ya está confirmado.');s.payrollAdjustments??=[];s.payrollAdjustments.push({id:crypto.randomUUID(),person:original.person,requestId:d.requestId,originalSettlementId:original.id,period:d.period,amount:d.amount,reason:d.reason,...stamp()});return true;
 }
 if(action==='employmentV3'){const p=s.staff[d.index];requireValue(p&&p.name===d.person,'Reabre la ficha.');requireValue(remunerationModes.includes(d.mode)&&allowedFrequencies(d.mode).includes(d.frequency),'Revisa modalidad y frecuencia.');money(d.rate,true);audit(p,{remunerationMode:d.mode,paymentFrequency:d.frequency,remunerationRate:d.rate,payMode:d.mode==='Sueldo fijo'?'Quincenal':'Por día o guardia',payFrequency:d.frequency,base:d.mode==='Sueldo fijo'?d.rate:0,daily:d.mode==='Pago por día trabajado'?d.rate:0,rate:d.mode==='Pago por guardia realizada'?d.rate:0},'Configuración de remuneración y frecuencia');return true}
 function validateSchedule(rows,amount){requireValue(Array.isArray(rows)&&rows.length>0&&rows.length<=120,'Agrega entre 1 y 120 descuentos.');const keys=new Set();for(const r of rows){money(r.amount);date(r.period.start);date(r.period.end);requireValue(r.period.start<=r.period.end,'Revisa el periodo de descuento.');requireValue(['Diaria','Semanal','Quincenal','Mensual','Por guardia realizada'].includes(r.period.frequency),'Frecuencia de descuento inválida.');const canonical=payPeriod(r.period.frequency,r.period.start,+r.period.start.slice(8)>15?2:1);requireValue(canonical.start===r.period.start&&canonical.end===r.period.end&&canonical.key===r.period.key,'Revisa los límites del periodo de descuento.');const who=d.person||s.employeeLoans?.find(l=>l.id===d.loanId)?.person||s.records.find(x=>x.id===d.recordId)?.person;const overlapping=(s.payrollSettlements||[]).filter(x=>loanEmployeeMatches(s,who,x.person)&&x.period.start<=r.period.end&&x.period.end>=r.period.start);
 const eligible=overlapping.find(x=>samePayrollPeriod(x.period,r.period)&&Math.max(0,-Number(x.manual?.amount||0))-moneyTotal((s.loanRecoveries||[]).filter(c=>historicalRecoveryActive(s,c)&&c.targetType==='settlement'&&c.targetId===x.id))>=r.amount);
 requireValue(!overlapping.length||eligible,'No programes nuevos descuentos en una nómina confirmada, salvo un descuento manual ya registrado que pueda conciliarse.');const key=r.period.start+'|'+r.period.end;keys.add(key)}requireValue(centsRound(rows.reduce((n,r)=>n+r.amount,0))===amount,'La suma de descuentos debe coincidir con el saldo.');return rows.map(r=>({...r,id:crypto.randomUUID()}))}
 if(action==='loanAdopt'){
 const retry=d.requestId&&(s.employeeLoans||[]).find(l=>l.requestId===d.requestId);if(retry)return retry.id;
 const r=s.records.find(r=>r.id===d.recordId&&!r.voided&&r.advance&&!r.allocations?.length&&!r.shiftIds?.length);requireValue(r&&!(s.employeeLoans||[]).some(l=>activeLoan(l)&&l.paymentId===r.id),'Este anticipo ya fue vinculado o conciliado.');requireValue(['Anticipo de nómina','Préstamo'].includes(d.type),'Selecciona tipo.');requireValue(!(s.employeeLoans||[]).some(l=>activeLoan(l)&&sameLoanSignature(s,l,r)),'Ya existe un préstamo activo con la misma persona, fecha e importe. Revisa el registro antes de programar otro.');money(r.amount);date(r.date);const schedule=validateSchedule(d.schedule,r.amount);s.employeeLoans??=[];const id=crypto.randomUUID();s.employeeLoans.push({id,person:r.person,type:d.type,amount:r.amount,date:r.date,paymentId:r.id,requestId:d.requestId,schedule,note:d.note||r.note,legacy:true,...stamp()});return id;
 }
 if(action==='loanCreate'){
  money(d.amount);date(d.date);const external=d.account==='Personal',rawFunder=String(d.funder||'').trim(),funder=external?Object.keys(debtTotals(s)).find(n=>normalized(n)===normalized(rawFunder))||rawFunder:'';
  requireValue(s.staff.some(p=>p.name===d.person)&&['Anticipo de nómina','Préstamo'].includes(d.type)&&(accounts.includes(d.account)||external&&funder&&normalized(funder)!==normalized(HOUSE)&&normalized(funder)!==normalized(d.person)),'Completa trabajador, tipo y cuenta; si se usó dinero personal, indica quién lo entregó.');requireValue(d.requestId,'Falta identificador.');
  if(external&&d.deliveredAt)date(d.deliveredAt);
  const retry=(s.employeeLoans||[]).find(l=>l.requestId===d.requestId);if(retry)return retry.id;
  const duplicate=(s.employeeLoans||[]).some(l=>activeLoan(l)&&(sameLoanSignature(s,l,d)||external&&l.funder&&normalized(l.funder)===normalized(funder)&&sameEmployee(s,d.person,l.person)&&l.amount===d.amount&&(l.recognizedAt===d.date||l.date===(d.deliveredAt||null))))||s.records.some(r=>!r.voided&&(r.advance||['Préstamo al personal','Anticipo al personal'].includes(r.kind))&&sameLoanSignature(s,r,d));
  requireValue(!duplicate||d.distinctPaymentConfirmed===true&&d.distinctPaymentReason?.trim(),'Ya existe un anticipo o préstamo de esta persona con la misma fecha e importe. Revisa el historial; no se registró otro egreso.');
  const schedule=validateSchedule(d.schedule,d.amount),id=crypto.randomUUID(),paymentId=crypto.randomUUID();s.employeeLoans??=[];
  s.employeeLoans.push({id,person:d.person,type:d.type,amount:d.amount,date:external?(d.deliveredAt||null):d.date,note:d.note||'',schedule,paymentId,requestId:d.requestId,...(external?{funder,recognizedAt:d.date}:{}),distinctPaymentConfirmed:duplicate&&d.distinctPaymentConfirmed===true,distinctPaymentReason:duplicate?d.distinctPaymentReason:undefined,...stamp()});
  if(external){
   // Money was delivered directly by a third party, not received/spent by Renara.
   // The single linked entry recognizes what Renara owes the funder; no cash.
   s.records.push({id:paymentId,requestId:d.requestId,person:d.person,kind:'Préstamo',from:funder,toPerson:HOUSE,category:'Préstamo al personal financiado con dinero personal',account:'Personal',amount:d.amount,date:d.date,note:(d.note||'')+' · Financiado por '+funder+' para '+d.person+'. Fecha de entrega: '+(d.deliveredAt?formatDMY(d.deliveredAt):'por confirmar')+'.',loanId:id,staffLoanFunding:true,...stamp()});
  }else s.records.push({id:paymentId,requestId:d.requestId,person:d.person,kind:d.type==='Préstamo'?'Préstamo al personal':'Anticipo al personal',category:d.type,amount:d.amount,date:d.date,account:d.account,method:d.method,note:d.note,attachment:d.attachment,loanId:id,...stamp()});return id;
 }
 const loan=s.employeeLoans?.find(l=>l.id===d.loanId);
 if(action==='loanConfirmDistinct'){
  requireValue(activeLoan(loan)&&d.confirmed===true&&d.reason?.trim()&&duplicateLoan(s,loan),'Confirma que el registro corresponde a otro desembolso real.');
  audit(loan,{distinctPaymentConfirmed:true,distinctPaymentReason:d.reason},d.reason);return loan.id;
 }
 if(action==='loanCancel'){
  requireValue(loan&&d.reason?.trim()&&d.confirmed===true,'Confirma el motivo de anulación.');if(!activeLoan(loan))return loan.id;
  requireValue(!(s.loanRecoveries||[]).some(r=>r.loanId===loan.id&&loanRecoveryActive(s,r)),'El préstamo tiene recuperaciones confirmadas. Corrige primero las conciliaciones incorrectas; si son válidas, conserva este préstamo y anula el duplicado sin recuperaciones.');
  const record=s.records.find(r=>r.id===loan.paymentId),shared=(s.employeeLoans||[]).some(l=>l.id!==loan.id&&activeLoan(l)&&l.paymentId===loan.paymentId);
  requireValue(record,'No se encontró el desembolso original. Revisa el historial.');
  if(loan.funder)requireValue(!s.records.some(r=>!r.voided&&r.kind==='Liquidación'&&r.from===HOUSE&&normalized(r.toPerson)===normalized(loan.funder)&&r.date>=loan.recognizedAt),'Ya hay liquidaciones a quien financió este préstamo. Revisa la deuda antes de anularlo.');
  const voidCash=!shared&&(!loan.legacy||d.voidOriginal===true);
  if(d.voidOriginal===true&&loan.legacy)requireValue(!shared&&record.advance&&!record.allocations?.length&&!record.shiftIds?.length&&!record.settlementId&&!loanRecoveryLinkedToPayment(s,record.id),'El desembolso histórico tiene vínculos. Sólo se puede anular la programación.');
  if(voidCash&&!record.voided){requireValue(loan.legacy||record.loanId===loan.id,'El desembolso está vinculado a otro préstamo.');audit(record,{voided:true,receiptStatus:record.folio?'Cancelado':record.receiptStatus},d.reason);}
  audit(loan,{cancelled:true,cancelReason:d.reason,cancelledAt:new Date().toISOString(),cancelledBy:actor,cashVoided:!!record.voided},d.reason);return loan.id;
 }
 if(action==='loanReconcilePayroll'){
  requireValue(d.requestId,'Falta identificador de conciliación.');const previous=(s.loanRecoveries||[]).find(r=>r.source==='payrollReconciliation'&&r.requestId===d.requestId);if(previous)return previous.groupId;
  requireValue(activeLoan(loan)&&d.reason?.trim(),'Selecciona el préstamo activo y confirma el descuento que realmente se practicó.');
  requireValue(!duplicateLoan(s,loan),'Hay préstamos posiblemente duplicados. Anula el duplicado antes de conciliar otro descuento.');
  const installment=loan.schedule.find(i=>i.id===d.installmentId),record=s.records.find(r=>r.id===d.paymentId);requireValue(installment&&isActualPayrollPayment(record),'Selecciona un descuento programado y un pago de nómina confirmado.');
  money(d.amount);requireValue(d.amount<=installmentDue(s,loan,installment)&&d.amount<=loanBalance(s,loan),'El descuento supera el saldo de la cuota o del préstamo.');
  const targets=historicalPayrollTargets(s,loan,installment,record);requireValue(d.amount<=moneyTotal(targets.map(t=>({amount:t.remaining}))), 'El pago no corresponde al periodo seleccionado o el descuento supera el saldo de nómina por conciliar.');
  const next=structuredClone(s),groupId=crypto.randomUUID();next.loanRecoveries??=[];let left=d.amount;
  for(const t of targets){
   if(left<=0)break;let targetId=t.id;const amount=Math.min(left,t.remaining);
   if(t.type==='payroll'&&t.id.startsWith('new:')){const p=installment.period;integratedAction(next,'payrollPlan',{person:t.person||record.person,period:p.key,start:p.start,end:p.end,bonus:0,deductions:0,carry:0,override:null},actor);targetId=next.payrollPlans.find(x=>x.person===(t.person||record.person)&&x.period===p.key).id;}
   next.loanRecoveries.push({id:crypto.randomUUID(),groupId,requestId:d.requestId,loanId:loan.id,installmentId:installment.id,amount,date:record.date,source:'payrollReconciliation',payrollPaymentId:record.id,payrollPeriod:structuredClone(installment.period),targetType:t.type,targetId,reason:d.reason,...stamp()});left=centsRound(left-amount);
  }
  requireValue(left===0,'No se pudo distribuir el descuento.');Object.assign(s,next);return groupId;
 }
 if(action==='loanReconciliationCancel'){
  const recoveries=(s.loanRecoveries||[]).filter(r=>r.groupId===d.groupId&&historicalRecoveryActive(s,r));requireValue(recoveries.length&&d.reason?.trim()&&d.confirmed===true,'Selecciona la conciliación y confirma el motivo.');
  for(const r of recoveries){const l=(s.employeeLoans||[]).find(x=>x.id===r.loanId);requireValue(r.targetType==='settlement'||!(s.payrollSettlements||[]).some(x=>loanEmployeeMatches(s,l.person,x.person)&&x.period.start<=r.payrollPeriod.end&&x.period.end>=r.payrollPeriod.start),'La conciliación ya forma parte de una nómina confirmada. Usa un ajuste posterior para conservar su historia.');}
  for(const r of recoveries)audit(r,{voided:true},d.reason);return true;
 }
 if(action==='loanReschedule'){requireValue(activeLoan(loan)&&d.reason?.trim(),'Selecciona préstamo activo y motivo.');const remaining=centsRound(loan.amount-loanRecovered(s,loan)),pending=validateSchedule(d.schedule,remaining),paid=loan.schedule.map(i=>({...i,amount:centsRound(i.amount-installmentDue(s,loan,i))})).filter(i=>i.amount>0);audit(loan,{schedule:[...paid,...pending]},d.reason);return true}
 if(action==='loanRepay'){requireValue(d.requestId,'Falta identificador.');requireValue(activeLoan(loan)&&accounts.includes(d.account),'Selecciona préstamo activo y cuenta receptora.');requireValue(!duplicateLoan(s,loan),'Hay préstamos posiblemente duplicados. Revisa el registro antes de aplicar un abono.');money(d.amount);date(d.date);requireValue(d.amount<=centsRound(loan.amount-loanRecovered(s,loan)),'El abono supera el saldo.');const id=crypto.randomUUID();s.loanRecoveries??=[];let left=d.amount;for(const i of loan.schedule){const amount=Math.min(left,installmentDue(s,loan,i));if(amount>0){s.loanRecoveries.push({id:crypto.randomUUID(),loanId:loan.id,installmentId:i.id,amount,date:d.date,recordId:id,...stamp()});left=centsRound(left-amount)}}s.records.push({id,requestId:d.requestId,person:loan.person,kind:'Recuperación al personal',category:'Abono extraordinario',loanId:loan.id,amount:d.amount,date:d.date,account:d.account,note:d.note,attachment:d.attachment,...stamp()});return id}
 if(action==='payrollConfirmV3'||action==='payrollPartialV4'){
 requireValue(d.requestId,'Falta identificador.');date(d.date);const canonical=d.period.frequency==='Por guardia realizada'?guardPayPeriod(s,d.person,d.selected||[]):payPeriod(d.period.frequency,d.period.start,d.period.start.endsWith('-01')?1:2);requireValue(canonical.start===d.period.start&&canonical.end===d.period.end&&canonical.key===d.period.key,'Periodo inválido.');
 requireValue(employment(s.staff.find(p=>p.name===d.person)||{}).frequency===d.period.frequency,'El periodo no coincide con la frecuencia configurada.');const q=payrollQuote(s,d.person,d.period,d.selected,d.manual);requireValue(q.lines.length&&(action==='payrollPartialV4'?(!q.partialOverlap&&!q.duplicateLoans&&!q.alreadyCovered&&q.gross>q.prior&&!q.overlap.some(id=>s.payrollSettlements.find(x=>x.id===id)?.employment.mode==='Sueldo fijo'&&s.payrollSettlements.find(x=>x.id===id)?.period.key!==q.period.key)):(!q.blocked&&q.net>=0)),'Revisa periodos ya pagados o descuentos superiores a la nómina.');requireValue(JSON.stringify(q)===d.quote,'Cambió la asistencia, el sueldo o los descuentos. Recalcula antes de confirmar.');requireValue(accounts.includes(d.account),'Selecciona cuenta.');
 if(action==='payrollPartialV4'){
  requireValue(!q.manual.amount&&!q.lines.some(l=>l.id.startsWith('adjustment:')&&!['adjustment:historical','adjustment:legacy','adjustment:override'].includes(l.id)),'Finaliza el periodo para aplicar ajustes manuales.');
  money(d.cash,true);requireValue(Array.isArray(d.partialDeductions),'Confirma los descuentos realmente retenidos.');const seen=new Set(),deductions=d.partialDeductions.map(a=>{const key=a.loanId+'|'+a.installmentId,scheduled=q.deductions.find(x=>x.loanId===a.loanId&&x.installmentId===a.installmentId);requireValue(!seen.has(key)&&scheduled&&a.amount>0&&a.amount<=scheduled.amount,'Descuento parcial inválido o duplicado.');seen.add(key);money(a.amount);return {...scheduled,amount:a.amount}});
  const amount=centsRound(d.cash+moneyTotal(deductions)),available=centsRound(q.gross-q.prior);requireValue(amount>0&&amount<available,'El abono debe ser menor al saldo total; para liquidarlo usa pago completo.');
  requireValue(['Efectivo','Transferencia','Tarjeta'].includes(d.method),'Selecciona método de pago.');
  let remainder=amount;const base=Math.min(remainder,Math.max(0,centsRound(q.baseGross-q.basePrior)));remainder=centsRound(remainder-base);const allocations=[];for(const l of q.lines.filter(l=>l.date)){const applied=Math.min(remainder,Math.max(0,centsRound(l.amount-(l.paid||0))));if(applied){allocations.push({type:'shift',id:l.id,amount:applied,detail:{...s.shifts.find(sh=>sh.id===l.id),history:undefined}});remainder=centsRound(remainder-applied)}}
  requireValue(remainder===0,'No se pudo distribuir el abono entre los conceptos pendientes.');const id=crypto.randomUUID();s.loanRecoveries??=[];for(const a of deductions)s.loanRecoveries.push({id:crypto.randomUUID(),...a,paymentId:id,source:'payrollPartial',date:d.date,...stamp()});
  s.records.push({id,requestId:d.requestId,kind:'Nómina',person:d.person,category:'Abono de nómina',amount:d.cash,payrollPartial:true,payrollBaseCoverage:base,payrollBaseRate:q.employment.mode==='Sueldo fijo'&&!q.extraOnly?(q.lines.find(l=>l.id.startsWith('fixed:'))?.amount??q.employment.rate):undefined,payrollGross:amount,payrollDeductions:moneyTotal(deductions),period:q.period.key,coverage:{type:q.period.frequency,start:q.period.start,end:q.period.end,period:q.period.key},date:d.date,account:d.account,method:d.method,status:'Confirmado',allocations,note:d.note||'',attachment:d.attachment,folio:d.cash>0?'REN-'+String(s.seq=receiptNext(s)).padStart(4,'0'):undefined,...stamp()});return id;
 }
 const id=crypto.randomUUID(),settlementId=crypto.randomUUID();s.payrollSettlements??=[];s.loanRecoveries??=[];
 for(const a of q.deductions)s.loanRecoveries.push({id:crypto.randomUUID(),...a,settlementId,date:d.date,...stamp()});
 s.payrollSettlements.push({...q,employment:q.extraOnly?{...q.employment,mode:'Pago por guardia realizada'}:q.employment,id:settlementId,date:d.date,recordId:id,confirmed:true,...stamp()});
 for(const a of s.payrollAdjustments||[])if(q.lines.some(l=>l.id==='adjustment:'+a.id))a.settlementId=settlementId;
 const allocations=q.lines.filter(l=>q.sourceIds.includes(l.id)).map(l=>({type:'shift',id:l.id,amount:Math.max(0,l.amount-(l.paid||0)),detail:{...s.shifts.find(sh=>sh.id===l.id),history:undefined}}));
 s.records.push({id,requestId:d.requestId,kind:'Nómina',person:d.person,category:'Nómina confirmada',amount:q.net,payrollGross:q.gross,payrollDeductions:q.deduction,period:d.period.key,coverage:{type:d.period.frequency,start:d.period.start,end:d.period.end,period:d.period.key},date:d.date,account:d.account,method:d.method,status:'Confirmado',settlementId,allocations,note:d.note||'',attachment:d.attachment,folio:'REN-'+String(s.seq=receiptNext(s)).padStart(4,'0'),...stamp()});return id;
 }
}

// Additive, idempotent migration of current conditions. Financial history is untouched.
function migratePayrollV3(s){
 if(s.payrollSchemaVersion>=3)return false;
 for(const p of s.staff){if(p.archived||p.remunerationMode)continue;const before=structuredClone(p);delete before.history;const e=employment(p);Object.assign(p,{remunerationMode:e.mode,paymentFrequency:e.frequency,remunerationRate:e.rate,history:[...(p.history||[]),{before,reason:'Separación de remuneración y frecuencia.',actor:'Migración compatible v3',at:new Date().toISOString()}]});}
 s.employeeLoans??=[];s.loanRecoveries??=[];s.payrollSettlements??=[];s.payrollAdjustments??=[];s.payrollSchemaVersion=3;return true;
}

function closedPayrollRecords(s,person,period){return (s.payrollSettlements||[]).filter(x=>sameEmployee(s,person,x.person)&&x.period.key===period.key).flatMap(x=>{const r=(s.records||[]).find(r=>!r.voided&&r.kind==='Nómina'&&(r.id===x.recordId||r.settlementId===x.id));return r?[r]:[]})}

// Receipt model uses the confirmed payment's own snapshots, never today's calculated payroll.
function payrollReceiptModel(s,r,original=false){
 const settlement=(s.payrollSettlements||[]).find(x=>x.id===r.settlementId||x.recordId===r.id);
 const period=settlement?.period||r.coverage||null;
 const periodLabel=period?.start&&period?.end?formatDMY(period.start)+(period.end!==period.start?' al '+formatDMY(period.end):''):shortDateText(r.period?periodTitle(r.period):r.coverage||'Periodo no especificado');
 const lines=[],deductions=[];
 let gross,prior=0,retained=0,unallocated=0,correctedExpectedNet=null,correctionReason='',incidenceTotal=null;
 const add=(description,amount,paid=0)=>lines.push({description:shortDateText(description),amount:centsRound(Number(amount)||0),paid:centsRound(Number(paid)||0)});
 if(settlement){
  const correction=settlement.basisCorrection;for(const l of correction?.lines||settlement.lines||[])add(l.description,l.amount,l.paid);
  gross=correction?.gross??settlement.gross;prior=settlement.prior||0;retained=settlement.deduction||0;if(correction){correctedExpectedNet=correction.expectedNet;correctionReason=correction.reason;incidenceTotal=correction.incidenceTotal;}
  for(const a of settlement.deductions||[])deductions.push({description:(a.type||'Préstamo / anticipo')+' · descuento aplicado',amount:a.amount});
 }else if(r.payrollPartial){
  gross=r.payrollGross??centsRound(r.amount+(r.payrollDeductions||0));retained=r.payrollDeductions||0;
  if(r.payrollBaseCoverage>0)add('Abono aplicado al sueldo fijo',r.payrollBaseCoverage);
  for(const a of r.allocations||[])add(a.type==='shift'?(a.detail?.date?formatDMY(a.detail.date)+' · '+(a.detail.slot||'Guardia'):'Guardia registrada'):'Abono aplicado a nómina',a.amount);
  for(const a of (s.loanRecoveries||[]).filter(x=>!x.voided&&x.paymentId===r.id&&x.source==='payrollPartial'))deductions.push({description:((s.employeeLoans||[]).find(l=>l.id===a.loanId)?.type||'Préstamo / anticipo')+' · descuento aplicado',amount:a.amount});
 }else{
  // Legacy records can have incomplete detail; never construct a new payroll from current settings.
  for(const a of r.allocations||[]){const d=a.detail||{};if(a.type==='payroll'&&Number.isFinite(d.base)&&Number.isFinite(d.total)&&a.amount===d.total){
   add('Sueldo del periodo'+(d.period?' · '+periodTitle(d.period):''),d.base);
   for(const [label,amount] of [['Incidencias registradas',d.incidence||0],['Bonificaciones',d.bonus||0],['Descuentos registrados',-(d.deductions||0)],['Ajustes anteriores',d.carry||0]])if(amount)add(label,amount);
   const adjustment=centsRound(d.total-d.base-(d.incidence||0)-(d.bonus||0)+(d.deductions||0)-(d.carry||0));if(adjustment)add('Ajuste registrado'+(d.reason?' · '+d.reason:''),adjustment);
  }else add(a.type==='shift'?(d.date?formatDMY(d.date)+' · '+(d.slot||'Guardia'):'Guardia registrada'):(d.period?periodTitle(d.period):'Importe aplicado a sueldo del periodo'),a.amount);}
  if(!lines.length)add(r.category||'Pago de nómina registrado',r.amount);
  const recoveries=(s.loanRecoveries||[]).filter(x=>x.payrollPaymentId===r.id&&historicalRecoveryActive(s,x));
  for(const a of recoveries)deductions.push({description:((s.employeeLoans||[]).find(l=>l.id===a.loanId)?.type||'Préstamo / anticipo')+' · descuento conciliado',amount:a.amount});
  retained=moneyTotal(deductions);gross=centsRound(r.amount+retained);
 }
 const listed=moneyTotal(deductions);if(retained>listed)deductions.push({description:'Otros descuentos registrados de préstamos / anticipos',amount:centsRound(retained-listed)});
 const sumLines=centsRound(lines.reduce((n,l)=>n+l.amount,0));if(!settlement&&gross!==sumLines)unallocated=centsRound(gross-sumLines);
 // Presentation-only corrections are tied to the original line and values;
 // stale labels cannot overwrite a subsequent financial reconciliation.
 const presentation=original?null:r.receiptPresentation;
 const applyLabels=(rows,changes)=>{for(const [i,l] of rows.entries()){const c=changes?.find(x=>x.index===i&&x.original===l.description&&x.amount===l.amount&&(x.paid??0)===(l.paid??0));if(c)l.description=c.description}};
 applyLabels(lines,presentation?.lines);applyLabels(deductions,presentation?.deductions);
 return {person:presentation?.name||r.person||r.beneficiary||'Colaborador',folio:r.folio||'',date:r.date,periodLabel,frequency:period?.frequency||period?.type||'',partial:!!r.payrollPartial,legacy:!settlement&&!r.payrollPartial,lines,deductions,gross:centsRound(gross),prior:centsRound(prior),retained:centsRound(retained),net:centsRound(r.amount),correctedExpectedNet,correctionReason,incidenceTotal,correctionDifference:correctedExpectedNet==null?null:centsRound(r.amount-correctedExpectedNet),unallocated,method:r.method||r.account||'Sin especificar',account:r.account||'',note:r.receiptNote??r.note??''};
}
function payrollPeriodRecords(s,person,period,anchor){
 const month=anchor.slice(0,7);
 return s.records.filter(r=>{
  if(r.kind!=='Nómina'||!r.date||r.voided||r.advance||r.terminationId||!sameEmployee(s,person,r.person))return false;
  const x=(s.payrollSettlements||[]).find(x=>x.id===r.settlementId||x.recordId===r.id),c=x?.period||r.coverage;
  if(period&&period.frequency!=='Por guardia realizada'){
   if(r.period===period.key||x?.period?.key===period.key)return true;
   if(c?.start&&c?.end&&c.start<=period.end&&c.end>=period.start)return true;
   if(r.allocations?.some(a=>a.detail?.date>=period.start&&a.detail?.date<=period.end))return true;
   return false;
  }
  return c?.start&&c?.end?c.start.slice(0,7)<=month&&c.end.slice(0,7)>=month:r.allocations?.some(a=>a.detail?.date?.startsWith(month))||r.date?.startsWith(month);
 }).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||String(b.folio||'').localeCompare(String(a.folio||'')));
}
