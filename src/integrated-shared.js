const spendingTypes=['Compra','Gasto operativo','Pago extraordinario'];
const purchaseCategories=['Alimentos y supermercado','Limpieza','Higiene personal','Farmacia e insumos clínicos','Mobiliario y equipamiento','Limpieza especializada','Otros'];
const serviceCategories=['Electricidad, agua, gas e internet','Mantenimiento y mejoras','Limpieza especializada','Honorarios y servicios externos','Viáticos','Remuneración pendiente','Otros'];
const attendanceTypes=['Día trabajado','Descanso programado','Día libre autorizado','Vacaciones','Permiso con goce de sueldo','Permiso sin goce de sueldo','Falta injustificada','Incapacidad','Otra incidencia'];
function moneyTotal(rs){return centsRound(rs.reduce((n,r)=>n+(r.voided?0:Number(r.amount)||0),0))}
function periodDates(month,half){const [y,m]=month.split('-').map(Number);return {start:month+(half===1?'-01':'-16'),end:month+'-'+(half===1?'15':new Date(Date.UTC(y,m,0)).getUTCDate()),key:month+' Q'+half}}
function formatDMY(d){if(!d)return 'Fecha por confirmar';const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(d);if(!m)return String(d);return m[3]+'/'+m[2]+'/'+(+m[1]>=1970&&+m[1]<=2069?m[1].slice(2):m[1])}
function shortDateText(value){return String(value??'').replace(/\b(\d{2})\/(\d{2})\/(\d{4})\b/g,(all,d,m,y)=>formatDMY(y+'-'+m+'-'+d)).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,(all,y,m,d)=>formatDMY(y+'-'+m+'-'+d))}
function periodTitle(p){const m=/^(\d{4}-\d{2}) Q([12])$/.exec(p||'');if(!m)return p||'';const dates=periodDates(m[1],+m[2]);return (m[2]==='1'?'Primera':'Segunda')+' quincena de '+new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m[1]+'-01T12:00:00Z'))+' ('+formatDMY(dates.start)+' al '+formatDMY(dates.end)+')'}
// Receipt periods run from the previous due date through the day before the next due date.
function receiptISO(value){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||'');if(!m)return '';const dt=new Date(value+'T12:00:00Z');return Number.isFinite(dt.getTime())&&dt.toISOString().slice(0,10)===value?value:''}
function receiptFullDate(value){const iso=receiptISO(value);return iso?iso.slice(8,10)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4):''}
function receiptMonthDay(month,offset,day){const [y,m]=month.split('-').map(Number),date=new Date(Date.UTC(y,m-1+offset,1)),last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();date.setUTCDate(Math.min(day,last));return date.toISOString().slice(0,10)}
function monthCoverage(start){return {start,end:receiptPreviousDay(receiptMonthDay(start.slice(0,7),1,+start.slice(8,10)))}}
function receiptPreviousDay(iso){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)}
function receiptIsMonthly(r){return r.kind==='Cobro'&&[r.category,...(r.concepts||[]).map(c=>c.category)].some(c=>['mensualidad','anticipo','recargo por mora'].includes(normalized(c)))}
function receiptStoredRange(r){
 if(receiptISO(r.coverageStart)&&receiptISO(r.coverageEnd)&&r.coverageStart<=r.coverageEnd)return {start:r.coverageStart,end:r.coverageEnd};
 const m=/^\s*(\d{2})\/(\d{2})\/(\d{2}|\d{4})\s*(?:al|a|[-–—])\s*(\d{2})\/(\d{2})\/(\d{2}|\d{4})\s*$/i.exec(typeof r.coverage==='string'?r.coverage:'');
 if(!m)return null;
 const parse=(d,m,y)=>receiptISO((y.length===2?'20'+y:y)+'-'+m+'-'+d),start=parse(m[1],m[2],m[3]),end=parse(m[4],m[5],m[6]);
 return start&&end&&start<=end?{start,end}:null;
}
function receiptMonthlyDefault(s,r){
 if(!receiptIsMonthly(r)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.period||''))return null;
 const resident=(s.residents||[]).find(x=>x.name===r.person);if(!resident)return null;
 // An already recorded billing range supplies a more specific anchor than a legacy day-1 profile.
 const previous=(s.records||[]).filter(x=>x.id!==r.id&&!x.voided&&x.person===r.person&&receiptIsMonthly(x)&&x.period<=r.period&&!x.coverageReason&&receiptStoredRange(x)).sort((a,b)=>String(b.period).localeCompare(String(a.period))||String(b.date||'').localeCompare(String(a.date||'')))[0];
 const prior=previous&&receiptStoredRange(previous), configured=Number(resident.day);
 const inferred=prior&&+prior.start.slice(8,10);
 const anchor=configured>=2&&configured<=31?configured:inferred||((configured===1)?1:0);
 if(anchor<1||anchor>31)return null;
 let start=receiptMonthDay(r.period,-1,anchor),end=receiptPreviousDay(receiptMonthDay(r.period,0,anchor));
 if(receiptISO(resident.start)&&resident.start>start&&resident.start<=end)start=resident.start;
 return {start,end};
}
function receiptCoverage(s,r){
 const stored=receiptStoredRange(r);
 if(!receiptIsMonthly(r))return stored;
 const automatic=receiptMonthlyDefault(s,r);
 if(stored){
  const computed=automatic&&automatic.start===stored.start?automatic:monthCoverage(stored.start);
  const next=receiptMonthDay(stored.start.slice(0,7),1,+stored.start.slice(8,10));
  // Correct only automatic ranges from the short-lived inclusive-end release.
  // Explicit exceptional periods remain unchanged, and no financial record is rewritten.
  if(!r.coverageReason&&(stored.end===superDateAdd(computed.end,1)||stored.end===next))return computed;
  return stored;
 }
 return automatic;
}
function receiptRangeText(range){return range?receiptFullDate(range.start)+' al '+receiptFullDate(range.end):''}

function incomePart(r,category){if(r.voided)return 0;return r.concepts?.length?moneyTotal(r.concepts.filter(x=>x.category===category)):r.category===category?r.amount||0:0}

// Enrollment is a contract/status, separate from actual cash receipts.
// Existing stored modes remain compatible. Reading status never changes the ledger.
function residentEnrollment(s,r){
 const charges=(s.charges||[]).filter(x=>x.person===r?.name&&x.category==='Inscripción');
 const charged=centsRound(charges.reduce((n,x)=>n+(Number(x.amount)||0),0));
 const paid=centsRound((s.records||[]).filter(x=>x.kind==='Cobro'&&x.person===r?.name&&!x.voided).reduce((n,x)=>n+incomePart(x,'Inscripción'),0));
 const base=r?.enrollment||{mode:charges.length?(charged?'Cobrada en plazos':'Condonada'):'Sin definir',amount:charged,parts:charges[0]?.parts||1,note:charges[0]?.note||''};
 const mode=['Pagada','Cobrada en plazos','Condonada','Sin definir'].includes(base.mode)?base.mode:'Sin definir';
 const amount=mode==='Pagada'?Math.max(Number(base.amount)||charged,paid):mode==='Cobrada en plazos'?(Number(base.amount)||charged):0;
 const parts=mode==='Cobrada en plazos'?(Number(base.parts)||1):1;
 const remaining=mode==='Cobrada en plazos'&&amount>0?centsRound(Math.max(0,amount-paid)):mode==='Pagada'||mode==='Condonada'?0:null;
 const status=mode==='Pagada'||mode==='Cobrada en plazos'&&remaining===0?'Pagada':mode==='Cobrada en plazos'?'En plazos':mode==='Condonada'?'Condonada':'Por definir';
 return {mode,amount,parts,note:base.note||'',charged,paid,remaining,status};
}


// Monthly balances are computed from effective payment dates, not the date a
// receipt was emitted. The late charge is not a cash movement and is never
// charged again on a prior charge or on principal paid within the grace period.
// Do not retroactively assess penalties for months before this policy release.
const residentLateCategory='Recargo por mora',residentLateStart='2026-12';
function residentPaymentPart(r,categories){
 if(r.voided||r.kind!=='Cobro')return 0;
 const lines=r.concepts?.length?r.concepts:[{category:r.category,amount:r.amount}];
 return centsRound(lines.filter(x=>categories.includes(normalized(x.category||''))).reduce((n,x)=>n+(Number(x.amount)||0),0));
}
const residentPrincipalPart=r=>residentPaymentPart(r,['mensualidad','anticipo']);
const residentLatePart=r=>residentPaymentPart(r,['recargo por mora']);
function residentMonthly(s,r,m,asOf){
 const payments=(s.records||[]).filter(x=>!x.voided&&x.kind==='Cobro'&&x.person===r.name&&x.period===m);
 const historical=payments.filter(x=>/^c\d+$/.test(x.id)&&residentPrincipalPart(x)>0);
 const terms=r.monthlyTerms?.[m];
 const fee=centsRound(terms?.fee??(m<residentLateStart&&historical.length?historical.reduce((n,x)=>n+(x.history?.[0]?.before?.amount??residentPrincipalPart(x)),0):Number(r.fee)||0));
 const scheduled=receiptMonthDay(m,0,terms?.day??(+r.day||1)),start=terms?.start??r.start;
 const d=start?.slice(0,7)===m&&start>scheduled?start:scheduled;
 const graceEnd=superDateAdd(d,5),lateDate=superDateAdd(d,6);
 const received=payments.filter(x=>!receiptISO(x.date)||x.date<=asOf);
 const paid=centsRound(received.reduce((n,x)=>n+residentPrincipalPart(x),0));
 const capital=Math.max(0,centsRound(fee-paid));
 const beforeDeadline=received.filter(x=>receiptISO(x.date)&&x.date<=graceEnd).reduce((n,x)=>n+residentPrincipalPart(x),0);
 const undated=received.filter(x=>!receiptISO(x.date)).reduce((n,x)=>n+residentPrincipalPart(x),0);
 const base=Math.max(0,centsRound(fee-beforeDeadline));
 const enabled=m>=residentLateStart&&r.stayMode!=='Por día'&&(!start||start.slice(0,7)<=m);
 const lateUncertain=enabled&&asOf>=lateDate&&base>0&&undated>0;
 const lateCharge=enabled&&asOf>=lateDate&&!lateUncertain?centsRound(base*.10):0;
 const latePaid=centsRound(received.reduce((n,x)=>n+residentLatePart(x),0));
 const lateOwes=Math.max(0,centsRound(lateCharge-latePaid)),owes=centsRound(capital+lateOwes);
 const status=lateUncertain?'Recargo por confirmar':owes===0?'Pagada':asOf<d?'Próxima':asOf<=graceEnd?'En plazo':'Vencida';
 return {fee,d,graceEnd,lateDate,enabled,paid,capital,base,lateCharge,latePaid,lateOwes,lateUncertain,owes,status};
}
function residentPaymentSignature(r){
 const lines=r.concepts?.length?r.concepts:[{category:r.category,amount:r.amount}],by=Object.create(null);
 for(const l of lines){const k=normalized(l.category||'');by[k]=(by[k]||0)+Math.round((Number(l.amount)||0)*100)}
 return JSON.stringify(Object.entries(by).sort(([a],[b])=>a.localeCompare(b)));
}
function residentPaymentTwin(a,b){
 return a!==b&&a.id!==b.id&&!a.voided&&!b.voided&&a.kind==='Cobro'&&b.kind==='Cobro'&&a.person===b.person&&(a.date===b.date||!a.date||!b.date)&&(a.period||'')===(b.period||'')&&Math.round(a.amount*100)===Math.round(b.amount*100)&&residentPaymentSignature(a)===residentPaymentSignature(b)&&!(a.ref?.trim()&&b.ref?.trim()&&normalized(a.ref)!==normalized(b.ref));
}
function residentPaymentGuard(s,p,oldId){
 if(p.kind!=='Cobro')return;
 requireValue(!s.records.some(x=>x.id!==oldId&&residentPaymentTwin(x,p)),'Ya existe un cobro igual para ese residente, fecha, mes e importe. Consulta el pago existente y emite su comprobante. Si son pagos realmente distintos, registra referencias diferentes.');
 const late=residentLatePart(p);
 if(residentPrincipalPart(p)>0||late>0)requireValue(/^\d{4}-(0[1-9]|1[0-2])$/.test(p.period||''),'Indica el mes al que corresponde el pago.');
 if(late>0){
  const r=s.residents.find(x=>x.name===p.person);requireValue(r,'Elige el residente.');
  const balance=residentMonthly({...s,records:s.records.filter(x=>x.id!==oldId)},r,p.period,p.date);
  requireValue(!balance.lateUncertain&&p.date>=balance.lateDate&&late<=balance.lateOwes,'El recargo no está vencido, requiere confirmar fechas, o supera el saldo del recargo de esta mensualidad.');
 }
}
// Preserve terms of already elapsed periods when the profile is legitimately changed.
function preserveResidentTerms(r,asOf){
 if(!r||r.stayMode==='Por día'||!receiptISO(r.start))return;
 const first=r.start.slice(0,7)>residentLateStart?r.start.slice(0,7):residentLateStart;
 const last=asOf.slice(0,7);
 if(first>last)return;
 r.monthlyTerms??={};
 for(let m=first;m<=last;m=receiptMonthDay(m,1,1).slice(0,7)){
  if(m===last&&asOf<=superDateAdd(receiptMonthDay(m,0,+r.day||1),5))break;
  r.monthlyTerms[m]??={fee:Number(r.fee)||0,day:+r.day||1,start:r.start};
 }
}

function shiftPaid(s,shift){let total=0;for(const r of s.records){if(r.voided)continue;if(r.allocations)total+=moneyTotal(r.allocations.filter(a=>a.type==='shift'&&a.id===shift.id));else if(r.shiftIds?.includes(shift.id)||shift.payment===r.id)total+=shift.legacyPaidAmount??shift.amount??0}return centsRound(total+moneyTotal(loanPayrollCreditEntries(s,'shift',shift.id)))}
function shiftFinance(s,sh){const mode=rosterMode(s,sh),paid=shiftPaid(s,sh),total=shiftEntitlement(s,sh),status=attendanceStatus(sh);if(status==='Programada'||sh.cancelled||sh.removedFromDay)return {paid,remaining:0,status:status==='Programada'?'Pendiente de confirmar':'Cancelada',tone:'neutral'};if(mode==='Quincenal'){const label=calendarPaymentLabel(s,sh);return {paid,remaining:0,status:label,tone:label==='Nómina pagada'?'paid':label==='Nómina parcialmente pagada'?'partial':'unpaid'}}if(paid>total)return {paid,remaining:0,status:'Revisar diferencia de pago',tone:'partial'};if(settlementForDay(s,sh))return {paid,remaining:0,status:'Pagada',tone:'paid'};const remaining=Math.max(0,centsRound(total-paid));return {paid,remaining,status:total===0?'Sin importe pendiente':remaining===0?'Pagada':paid>0?'Parcialmente pagada':'Pendiente de pago',tone:total===0?'neutral':remaining===0?'paid':paid>0?'partial':'unpaid'}}
// A salary payment belongs to a person AND a quincena, never just a date range.
function payrollPeriodForDate(date){return periodDates(date.slice(0,7),Number(date.slice(8,10))<=15?1:2).key}
function payrollPlanForDay(s,sh){const settled=settlementForDay(s,sh);if(settled?.employment.mode==='Sueldo fijo')return {id:settled.id,person:sh.person,period:settled.period.key,total:settled.baseGross??settled.gross,settlement:true};const p=s.staff.find(p=>sameEmployee(s,p.name,sh.person)),e=employment(p||{});if(e.mode!=='Sueldo fijo')return null;const period=salaryPeriodForDate(p,sh.date),plan=(s.payrollPlans||[]).find(p=>!p.excluded&&sameEmployee(s,sh.person,p.person)&&p.period===period.key);if(plan)return plan;return {person:sh.person,period:period.key,start:period.start,end:period.end,total:Math.max(0,centsRound(fixedSalaryLines(s,sh.person,period,e).reduce((n,l)=>n+l.amount,0)))}}
function payrollPaymentEntries(s,p){
 if(p?.settlement){const st=s.payrollSettlements.find(x=>x.id===p.id),r=s.records.find(r=>r.id===st.recordId);return r?[{record:r,amount:st.baseGross??st.gross}]:[]}
 if(!p?.person)return [];
 const cashEntries=s.records.flatMap(r=>{
  if(r.voided||r.kind!=='Nómina'||(s.employeeLoans||[]).some(l=>activeLoan(l)&&l.paymentId===r.id)||!loanEmployeeMatches(s,r.person,p.person)||!r.date||!(Number(r.amount)>0||r.payrollPartial)||r.status&&!['Confirmado','Pagado','Pagada','Entregado'].includes(r.status))return [];
  if(r.payrollPartial)return r.period===p.period&&r.payrollBaseCoverage>0?[{record:r,amount:r.payrollBaseCoverage}]:[];
  if(!/^\d{4}-\d{2} Q[12]$/.test(p.period||''))return [];
  const amount=Array.isArray(r.allocations)?moneyTotal(r.allocations.filter(a=>a.type==='payroll'&&p.id&&a.id===p.id&&(!a.detail?.period||a.detail.period===p.period)&&(!a.detail?.person||loanEmployeeMatches(s,a.detail.person,p.person)))):r.period===p.period?Number(r.base)||0:0;
  return amount>0?[{record:r,amount:centsRound(Math.min(amount,Number(r.amount)))}]:[];
 });
 return [...cashEntries,...loanPayrollCreditEntries(s,'payroll',p.id)];
}
function payrollPaid(s,p){if(p?.settlement)return moneyTotal(payrollPaymentEntries(s,p));const settled=(s.payrollSettlements||[]).filter(x=>sameEmployee(s,p.person,x.person)&&x.period.key===p.period&&x.employment.mode==='Sueldo fijo');return centsRound(moneyTotal(payrollPaymentEntries(s,p))+settled.reduce((n,x)=>n+(x.baseGross??x.gross)-(x.basePrior??x.prior),0))}
function payrollCalc(s,d){const person=s.staff.find(x=>x.name===d.person)||{},basis=(d.period||d.start)&&attendancePayrollBasis(s,d.person,{key:d.period||payrollPeriodForDate(d.start)}),inc=(s.attendance||[]).filter(x=>!x.cancelled&&x.person===d.person&&x.date>=d.start&&x.date<=d.end),worked=basis?fixedAttendanceDays(s,d.person,{start:d.start,end:d.end}).length:inc.filter(x=>x.type==='Día trabajado'&&!x.excludeDailyBase).length,base=basis?centsRound(worked*basis.dailyRate):person.payMode==='Por día o guardia'?centsRound(worked*(person.daily||person.rate||0)):(person.base||0),incidence=centsRound(inc.reduce((n,x)=>n+(x.affects&&(!basis||x.impact>0)?x.impact||0:0),0));const calculated=centsRound(base+incidence+(d.bonus||0)-(d.deductions||0)+(d.carry||0));return {base,worked,incidence,calculated,total:d.override==null?calculated:d.override,incidents:inc.map(x=>({date:x.date,type:x.type,affects:x.affects,impact:x.impact||0}))}}
function unifiedPeople(s){const names=new Map(),archived=new Set(s.staff.filter(p=>p.archived).map(p=>normalized(p.name)));for(const p of s.staff)if(!p.archived){const key=normalized(p.name);if(!names.has(key)||names.get(key).active===false&&p.active!==false)names.set(key,p)}for(const sh of s.shifts)if(!names.has(normalized(sh.person))&&!archived.has(normalized(sh.person)))names.set(normalized(sh.person),{name:sh.person,base:0,rate:sh.amount||0,needsConfiguration:true});return [...names.values()]}
function receiptNext(s){return Math.max(s.seq||0,...s.records.map(x=>/^REN-\d+$/.test(x.folio||'')?Number(x.folio.slice(4)):0))+1}
const maintenanceCategory='Mantenimiento y mejoras';
function spendKind(r){
 const declared=r.spendingType||(['Servicios'].includes(r.category)?'Gasto operativo':'Compra');
 if(declared==='Compra'&&expenseLines(r).every(l=>l.category===maintenanceCategory))return 'Gasto operativo';
 return declared;
}
// Keep a mixed ticket as one physical payment. In the two module summaries,
// count only the portion of the ticket that belongs in that module.
function expenseLineModule(r,line){
 const base=spendKind(r);
 return base==='Compra'&&line.category===maintenanceCategory?'Gasto operativo':base;
}
function expenseLinesForModule(r,type){return expenseLines(r).filter(l=>expenseLineModule(r,l)===type)}
function expenseModuleRecord(r,type){
 const lines=expenseLinesForModule(r,type);
 if(!lines.length)return null;
 return {...r,displayModule:type,fullExpenseAmount:r.amount,lines,amount:moneyTotal(lines)};
}
function spendCategoryForModule(r,type){const current=category(r);return type==='Compra'&&current===maintenanceCategory?(expenseLinesForModule(r,type)[0]?.category||'Otros'):current}

function expenseCategoryLabel(r){return [...new Set(expenseLines(r).map(l=>l.category))].join(' · ')}
function expenseCategoryGroups(records){
 const by=new Map();
 for(const r of records)if(!r.voided)for(const l of expenseLines(r)){const g=by.get(l.category)||{amount:0,ids:new Set()};g.amount=centsRound(g.amount+Number(l.amount||0));g.ids.add(r.id);by.set(l.category,g)}
 return [...by.entries()].sort((a,b)=>b[1].amount-a[1].amount||a[0].localeCompare(b[0],'es'));
}
function spendCategoryOptions(s,type,current=''){
 const defaults=type==='Compra'?purchaseCategories:serviceCategories,known=new Set([...purchaseCategories,...serviceCategories]);
 const custom=(s.customCategories||[]).map(canonicalExpenseCategory).filter(c=>c&&!known.has(c));
 const used=[...(s.records||[]),...(s.pendingPayments||[])].filter(r=>r.kind==='Gasto'&&r.spendingType&&spendKind(r)===type).flatMap(r=>expenseLines(r).map(l=>l.category));
 return [...new Set([...defaults,...custom,...used,canonicalExpenseCategory(current)].filter(c=>c&&c!=='Otros'&&!(type==='Compra'&&c===maintenanceCategory))),'Otros'];
}
// Change labels only; preserve the original descriptions, line items, amounts, IDs,
// payment states, account and prior audit history. Running this twice is a no-op.
function migrateExpenseCategories(s){
 let changed=false;
 const relabel=(o,canonical)=>{if(o&&typeof o.category==='string'&&canonical&&o.category!==canonical){o.originalExpenseCategory??=o.category;o.category=canonical;changed=true}};
 for(const r of [...(s.records||[]),...(s.pendingPayments||[])])if(r.kind==='Gasto'){
  // Legacy 'Generales' and Equipamiento records can have explicit ticket-level classification.
  const raw=r.category,legacyTicket=!r.spendingType&&!r.lines?.length&&legacy[raw];
  relabel(r,legacyTicket?category(r):canonicalExpenseCategory(raw));
  for(const l of r.lines||[])relabel(l,canonicalExpenseCategory(l.category));
 }
 for(const x of Object.values(s.purchaseChanges||{}))relabel(x,canonicalExpenseCategory(x.category));
 if(Array.isArray(s.customCategories)){const next=[...new Set(s.customCategories.map(canonicalExpenseCategory).filter(Boolean))];if(JSON.stringify(next)!==JSON.stringify(s.customCategories)){s.customCategories=next;changed=true}}
 return changed;
}


const calendarPaidCorrectionMessage='La incidencia cambia una nómina ya pagada parcialmente o totalmente. Revisa el pago antes de ajustar el periodo.';
const calendarAttendance=['Programada','Asistió y trabajó','No asistió','Descanso programado','Día libre autorizado','Vacaciones','Permiso con goce de sueldo','Permiso sin goce de sueldo','Incapacidad','Guardia cancelada','Sustituido por otro colaborador'];
function calendarIncidence(v){return v==='Asistió y trabajó'?'Día trabajado':v==='No asistió'?'Otra incidencia':attendanceTypes.includes(v)?v:'Otra incidencia'}

function calendarLinkedPaid(s,sh){const direct=shiftPaid(s,sh),mode=rosterMode(s,sh);if(mode!=='Quincenal')return direct;const plan=payrollPlanForDay(s,sh)||{person:sh.person,period:payrollPeriodForDate(sh.date)};return direct+payrollPaid(s,plan)}
function calendarPaymentLabel(s,sh){if(settlementForDay(s,sh))return 'Nómina pagada';if(sh.cancelled)return 'Cancelada';if(sh.payMode==='Quincenal'){const plan=payrollPlanForDay(s,sh),paid=plan?payrollPaid(s,plan):0;return !paid?'Nómina pendiente de pago':!(Number(plan.total)>0)||paid<Number(plan.total)?'Nómina parcialmente pagada':'Nómina pagada'}if(!shiftEntitlement(s,sh))return 'Sin importe pendiente';return shiftFinance(s,sh).status}

function tomorrow(date){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10)}
function recurringDates(rule,month){const result=[];for(let date=month+'-01';date.startsWith(month);date=tomorrow(date))if(date>=rule.start&&(!rule.end||date<=rule.end)&&rule.days.includes(new Date(date+'T12:00:00Z').getUTCDay()))result.push(date);return result}

// Observational shopping ledger. No calculations here read or create financial movements.
const superCategories=['Alimentos y supermercado','Limpieza','Higiene personal','Material de enfermería','Desechables','Mobiliario y equipamiento','Otros'];
const superUnits=['kg','g','L','ml','pza'];
function superUnit(u){const k=String(u||'').trim().toLowerCase();return ({kg:['kg',1],kilo:['kg',1],kilos:['kg',1],kilogramo:['kg',1],g:['kg',.001],gramo:['kg',.001],l:['L',1],litro:['L',1],litros:['L',1],ml:['L',.001],pza:['pza',1],pieza:['pza',1],piezas:['pza',1],unidad:['pza',1],unidades:['pza',1],rollo:['pza',1]})[k]||null}
function superNow(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T')}
function superTime(v){return Date.parse(v+'Z')}
function superDays(a,b){return (superTime(b)-superTime(a))/86400000}
function superRound(n){return Math.round(n*1000000)/1000000}
function superListTitle(l){return l?.name||('Semana del '+formatDMY(l?.week||''))}
function superPurchasesFor(s,id,asOf=superNow()){return (s.superPurchases||[]).filter(x=>!x.voided&&(!id||x.productId===id)&&x.at<=asOf).sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id))}
function superCycles(s,id,asOf=superNow()){
 const purchases=superPurchasesFor(s,id,asOf),ends=(s.superDepletions||[]).filter(x=>!x.voided&&x.productId===id&&x.at<=asOf).sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id));
 let open=purchases.slice(),closed=[],invalid=[];
 for(const end of ends){const used=open.filter(x=>x.at<=end.at);const days=used.length?superDays(used[0].at,end.at):0;if(!used.length||!(days>0)){invalid.push(end);continue}closed.push({start:used[0].at,end:end.at,days,quantity:used.reduce((n,x)=>n+x.quantity,0),amount:used.reduce((n,x)=>n+x.amount,0),id:end.id});open=open.filter(x=>x.at>end.at)}
 return {closed,open,invalid}
}
function superStats(s,p,asOf=superNow()){
 const c=superCycles(s,p.id,asOf),rows=superPurchasesFor(s,p.id,asOf),quantity=rows.reduce((n,x)=>n+x.quantity,0),amount=rows.reduce((n,x)=>n+x.amount,0),days=c.closed.reduce((n,x)=>n+x.days,0),used=c.closed.reduce((n,x)=>n+x.quantity,0),rate=days>0?used/days:null,pricedQuantity=rows.filter(x=>x.amount!=null).reduce((n,x)=>n+x.quantity,0),price=pricedQuantity>0?amount/pricedQuantity:null;
 let stock=c.open.length?c.open.reduce((n,x)=>n+x.quantity,0):0;
 // Only infer remaining stock when a measured consumption rate exists.
 if(c.open.length&&rate!==null){stock=0;let last=c.open[0].at;for(const x of c.open){stock=Math.max(0,stock-rate*superDays(last,x.at))+x.quantity;last=x.at}stock=Math.max(0,stock-rate*superDays(last,asOf))}
 const stores=new Map();for(const x of rows){if(x.amount==null)continue;const key=normalized(x.store);const prev=stores.get(key);stores.set(key,{...x,unitPrice:x.amount/x.quantity,previous:prev?.unitPrice})}
 return {...c,rows,rate,price,stock:(!rows.length||c.open.length&&rate===null)?null:stock,daysLeft:rate>0?stock/rate:null,averageDays:c.closed.length?days/c.closed.length:null,stores:[...stores.values()].sort((a,b)=>a.unitPrice-b.unitPrice)}
}
function superDateAdd(d,n){const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)}
function superPeriod(mode,anchor){if(mode==='Semanal'){const weekday=new Date(anchor+'T12:00:00Z').getUTCDay();const start=superDateAdd(anchor,-(weekday+6)%7);return {start,end:superDateAdd(start,6)}}if(mode==='Quincenal')return periodDates(anchor.slice(0,7),+anchor.slice(8)<=15?1:2);return {start:anchor.slice(0,7)+'-01',end:anchor.slice(0,7)+'-'+new Date(Date.UTC(+anchor.slice(0,4),+anchor.slice(5,7),0)).getUTCDate()}}
function superResidentDays(s,start,end){let days=0;for(let d=start;d<=end;d=superDateAdd(d,1)){days+=(s.residents||[]).filter(r=>r.start&&r.start<=d&&(r.active!==false?(!r.end||d<=r.end):!!(r.end||r.exitDate)&&d<=(r.end||r.exitDate))).length}return days}
// A stated list total covers its acquisitions; do not add their item prices again.
function superReportedSpend(l){return Number.isFinite(l?.reportedTotal)?l.reportedTotal:null}
function superSummary(s,period,asOf=superNow()){
 const rows=superPurchasesFor(s,null,asOf).filter(x=>x.at.slice(0,10)>=period.start&&x.at.slice(0,10)<=period.end),products=s.superProducts||[],amount=rows.reduce((n,x)=>n+x.amount,0),categories={},units={},consumption={},rates={},foodRates={};let projected=0,foodProjected=0,known=0,food=0;
 for(const x of rows){const p=products.find(p=>p.id===x.productId);if(!p)continue;categories[p.category]=(categories[p.category]||0)+x.amount;units[p.unit]=(units[p.unit]||0)+x.quantity;if(p.category===superCategories[0])food+=x.amount}
 const reportedLists=(s.shoppingLists||[]).filter(l=>!l.template&&superReportedSpend(l)!==null),ticketIds=new Set(reportedLists.map(l=>l.id));
 const periodTickets=reportedLists.filter(l=>l.planned>=period.start&&l.planned<=period.end&&l.planned<=asOf.slice(0,10));
 const ticketTotal=periodTickets.reduce((n,l)=>n+superReportedSpend(l),0),rawTicketPrices=rows.filter(r=>ticketIds.has(r.listId)).reduce((n,r)=>n+(r.amount||0),0),reportedAmount=amount-rawTicketPrices+ticketTotal;
 // The difference stays unallocated; never assign unknown ticket costs to a product or category.
 const unallocatedAmount=reportedAmount-amount;
 const end=period.end<asOf.slice(0,10)?period.end:asOf.slice(0,10),from=period.start+'T00:00',to=period.end<asOf.slice(0,10)?superDateAdd(period.end,1)+'T00:00':asOf;
 for(const p of products){const st=superStats(s,p,asOf);if(st.rate!==null){known++;rates[p.unit]=(rates[p.unit]||0)+st.rate;if(p.category===superCategories[0])foodRates[p.unit]=(foodRates[p.unit]||0)+st.rate;if(st.price!==null){projected+=st.rate*st.price;if(p.category===superCategories[0])foodProjected+=st.rate*st.price}}for(const c of st.closed){const overlap=Math.max(0,superDays(c.start>from?c.start:from,c.end<to?c.end:to));if(overlap>0)consumption[p.unit]=(consumption[p.unit]||0)+c.quantity*overlap/c.days}}
 const residentDays=superResidentDays(s,period.start,end),elapsed=period.start<=end?superDays(period.start+'T00:00',superDateAdd(end,1)+'T00:00'):0;
 return {rows,amount,reportedAmount,ticketTotal,unallocatedAmount,periodTickets,unknownPriceCount:rows.filter(x=>x.amount==null).length,categories,units,consumption,rates,foodRates,projected,foodProjected,known,food,residentDays,averageResidents:elapsed?residentDays/elapsed:0}
}
