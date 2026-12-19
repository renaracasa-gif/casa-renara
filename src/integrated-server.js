function integratedAction(s,action,d,actor){
 const grocery=superAction(s,action,d,actor);if(grocery)return grocery;
 if(['cancelFinancial','correct','adjust','correctPaymentPeriod','periodPayment','assignAdvance','reissueReceipt'].includes(action)){const r=s.records.find(x=>x.id===d.id);requireValue(!r?.settlementId&&!r?.loanId&&!(s.employeeLoans||[]).some(l=>activeLoan(l)&&l.paymentId===r?.id)&&!loanRecoveryLinkedToPayment(s,r?.id),'Este movimiento tiene una conciliación de nómina o préstamo. Usa su historial y registra un ajuste posterior.');}
 const v3=payrollV3Action(s,action,d,actor);if(v3)return v3;
 const roster=rosterAction(s,action,d,actor);if(roster)return roster;
 const nov=novemberAction(s,action,d,actor);if(nov)return nov;
 const get=(list,id)=>{const r=list.find(x=>x.id===id);requireValue(r,'Registro no encontrado.');return r};
 const edit=(r,values,reason)=>{const before={...r};delete before.history;Object.assign(r,values,{history:[...(r.history||[]),{before,reason,actor,at:new Date().toISOString()}]})};
 const stamp=()=>({actor,at:new Date().toISOString()});
 const nonempty=x=>typeof x==='string'&&x.trim().length>0;
 const signed=n=>{requireValue(Number.isFinite(n)&&Math.abs(n)<=99999999&&Math.abs(n*100-Math.round(n*100))<.0001,'Revisa el ajuste.');};
 const attachment=a=>{if(a)requireValue(/^[a-f0-9-]{36}$/.test(a.id)&&['image/jpeg','image/png','application/pdf'].includes(a.type),'Adjunto inválido.')};
 const allocFolio=r=>{if(!r.folio){s.seq=receiptNext(s);r.folio='REN-'+String(s.seq).padStart(4,'0')}r.receiptStatus='Emitido';};
 const dedupe=()=>{requireValue(nonempty(d.requestId),'Falta identificador de operación.');return s.records.find(r=>r.requestId===d.requestId)||(s.pendingPayments||[]).find(r=>r.requestId===d.requestId)};
 if(action==='payrollReceipt'){
  const r=get(s.records,d.id);requireValue(r.kind==='Nómina'&&!r.voided&&!r.advance&&!r.terminationId&&r.date,'Selecciona un pago de nómina registrado con fecha.');date(r.date);money(r.amount,true);
  requireValue(typeof d.note==='string'&&d.note.length<=10000,'Revisa las observaciones.');
  if(r.folio&&r.receiptStatus==='Cancelado')requireValue(nonempty(d.reason),'Indica el motivo de reemisión.');
  const note=d.note.trim();if(r.folio&&r.receiptStatus!=='Cancelado'&&(r.receiptNote??r.note??'')===note)return r.id;
  edit(r,{receiptNote:note},d.reason||'Emisión o actualización de observaciones del comprobante de nómina');allocFolio(r);return r.id;
 }
 // Correct an existing payroll receipt without creating a second financial entry.
 if(action==='payrollReceiptCorrect'){
  const r=get(s.records,d.id);
  requireValue(isActualPayrollPayment(r)&&r.folio,'Selecciona un comprobante de nómina vigente o cancelado que corresponda a un pago real.');
  requireValue(nonempty(d.reason)&&d.reason.trim().length<=1000,'Explica el motivo de la corrección.');
  requireValue(nonempty(d.name)&&d.name.trim().length<=160&&typeof d.note==='string'&&d.note.length<=10000,'Revisa el nombre y las observaciones del comprobante.');
  date(d.date);requireValue(d.date<=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date()),'La fecha efectiva no puede ser futura.');
  requireValue(accounts.includes(d.account)||d.account===(r.account||''),'Selecciona la cuenta real del pago.');
  requireValue(['Efectivo','Transferencia','Tarjeta'].includes(d.method)||d.method===(r.method||''),'Selecciona el método real del pago.');
  const changedDate=d.date!==r.date,changedAccount=d.account!==(r.account||''),changedMethod=d.method!==(r.method||'');
  if(changedDate||changedAccount||changedMethod)requireValue(d.confirmPaymentData===true,'Confirma que la fecha, cuenta y método corresponden al pago realmente entregado.');
  // Never rewrite a cash movement that belongs to the closed opening balance.
  if((changedDate||changedAccount)&&s.cut?.date)requireValue(r.date>s.cut.date&&d.date>s.cut.date,'La fecha o cuenta pertenece a un corte de caja ya cerrado; corrige la conciliación histórica antes de modificarla.');
  const original=payrollReceiptModel(s,r,true);
  const labels=(rows,values)=>{requireValue(Array.isArray(values)&&values.length===rows.length,'Cambió el desglose. Reabre el comprobante antes de corregirlo.');return rows.flatMap((l,index)=>{const value=values[index];requireValue(nonempty(value)&&value.trim().length<=350,'Completa cada descripción sin exceder 350 caracteres.');return value.trim()===l.description?[]:[{index,original:l.description,amount:l.amount,paid:l.paid??0,description:value.trim()}]})};
  const presentation={name:d.name.trim(),lines:labels(original.lines,d.lines),deductions:labels(original.deductions,d.deductions)};
  const values={receiptPresentation:presentation,receiptNote:d.note.trim(),receiptStatus:'Emitido',...(changedDate?{date:d.date}:{}),...(changedAccount?{account:d.account}:{}),...(changedMethod?{method:d.method}:{})};
  const unchanged=Object.entries(values).every(([k,v])=>JSON.stringify(r[k])===JSON.stringify(v));if(unchanged)return r.id;
  if(changedDate){
   // The settlement and its loan recoveries describe the same payment date.
   const settlements=(s.payrollSettlements||[]).filter(x=>x.recordId===r.id||r.settlementId&&x.id===r.settlementId);
   for(const x of settlements)edit(x,{date:d.date},d.reason.trim());
   const settlementIds=new Set(settlements.map(x=>x.id));
   for(const x of (s.loanRecoveries||[]))if(!x.voided&&(settlementIds.has(x.settlementId)||x.source==='payrollPartial'&&x.paymentId===r.id||x.source==='payrollReconciliation'&&x.payrollPaymentId===r.id))edit(x,{date:d.date},d.reason.trim());
  }
  edit(r,values,d.reason.trim());return r.id;
 }
 if(action==='spendEdit'){
 const old=get(s.records,d.id);requireValue(old.kind==='Gasto'&&!old.voided,'Selecciona un egreso activo de este módulo.');requireValue(nonempty(d.reason),'Explica la corrección.');const linked=s.records.some(r=>!r.voided&&r.link===old.id);requireValue(!linked||(d.amount===old.amount&&d.account===old.account&&d.person===old.person&&(d.reimbursable!==false)===(old.reimbursable!==false)),'Esta compra ya tiene un reembolso vinculado. Puedes editar su concepto, categoría y observaciones; para cambiar importe u origen, corrige primero el reembolso.');const clone=structuredClone(s);const id=integratedAction(clone,'spend',{...d,id:undefined,requestId:crypto.randomUUID(),status:'Confirmado'},actor);const fresh=get(clone.records,id);const {id:unused,history,...values}=fresh;edit(old,{...values,requestId:old.requestId,attachment:d.attachment||old.attachment,folio:old.folio,receiptStatus:old.folio?'Cancelado':old.receiptStatus},d.reason);s.customCategories=clone.customCategories;return old.id;
 }
 if(action==='spend'){
  const existing=dedupe();if(existing)return existing.id;
  date(d.date);money(d.amount);requireValue(spendingTypes.includes(d.spendingType)&&nonempty(d.beneficiary)&&nonempty(d.category),'Completa beneficiario, tipo y categoría.');requireValue([...accounts,'Personal'].includes(d.account),'Selecciona origen del dinero.');
  requireValue(['Confirmado','Programado'].includes(d.status)&&['Efectivo','Tarjeta','Transferencia'].includes(d.method),'Selecciona estado y método.');
  if(d.account==='Personal')requireValue(nonempty(d.person),'Selecciona quién aportó el dinero.');if(d.account==='Personal'&&d.reimbursable===false)requireValue(typeof d.person==='string'&&d.person.trim().length>0,'Revisa la aportación a inversión.');
  requireValue(Array.isArray(d.lines)&&d.lines.length>0&&d.lines.length<=100,'Agrega conceptos.');for(const l of d.lines){money(l.amount);requireValue(nonempty(l.concept)&&nonempty(l.category),'Completa cada concepto y categoría.');}requireValue(moneyTotal(d.lines)===d.amount,'El desglose debe sumar exactamente el desembolso.');attachment(d.attachment);
  d={...d,category:canonicalExpenseCategory(d.category),lines:d.lines.map(l=>({...l,category:canonicalExpenseCategory(l.category)}))};
  if(d.shoppingId){const list=get(s.shoppingLists||[],d.shoppingId);requireValue((d.spendingType==='Compra'||d.spendingType==='Gasto operativo'&&d.lines.every(l=>l.category===maintenanceCategory))&&!list.template,'Solo las compras se vinculan con una lista de compra guardada.');for(const id of d.shoppingItems||[])get(list.items,id);}
  const row={...d,spendingType:spendKind(d),id:crypto.randomUUID(),kind:'Gasto',person:d.account==='Personal'?d.person:'',merchant:d.beneficiary,note:d.note||'',products:d.lines.map(l=>({name:l.concept,amount:l.amount})),...stamp()};
  if(d.status==='Confirmado')s.records.push(row);else{ s.pendingPayments??=[];s.pendingPayments.push(row)}
  s.customCategories??=[];for(const l of d.lines)if(!s.customCategories.includes(l.category))s.customCategories.push(l.category);return row.id;
 }
 if(action==='confirmPending'){const p=get(s.pendingPayments||[],d.id);requireValue(!p.confirmedId&&!p.cancelled,'El pago ya fue atendido.');date(d.date);attachment(d.attachment);const row={...p,id:crypto.randomUUID(),date:d.date,status:'Confirmado',attachment:d.attachment||p.attachment,...stamp()};s.records.push(row);edit(p,{confirmedId:row.id},'Pago confirmado');return row.id}
 if(action==='attachment'){const r=get(s.records,d.id);attachment(d.attachment);requireValue(nonempty(d.reason),'Indica el motivo de reemplazo.');edit(r,{attachment:d.attachment},d.reason);return true}
 if(action==='archiveGuardOnly'){
 requireValue(nonempty(d.name),'Selecciona un colaborador.');
 const existing=rosterWorker(s,d.name);
 if(existing){requireValue(existing.archived,'Ya tiene ficha. Elimínala desde la lista de colaboradores.');return true;}
 const person=activeStaffDirectory(s).find(p=>rosterSamePerson(s,p.name,d.name));requireValue(person,'Colaborador no encontrado.');
 s.staff.push({...person,contractType:'Por configurar',payMode:'Por día o guardia',active:false,archived:true,...stamp(),history:[{reason:'Eliminación de personal registrado en guardias o programación; historial conservado',...stamp()}]});return true;
 }
 if(action==='staffArchive'){
 const old=s.staff[d.index];requireValue(old&&old.name===d.name,'La ficha cambió. Abre nuevamente Colaboradores.');
 const archive=typeof d.archive==='boolean'?d.archive:!old.archived;if(!!old.archived===archive)return true;edit(old,{archived:archive,active:!archive},archive?'Eliminación de ficha de la lista activa; historial conservado':'Restauración de colaborador');return true;
 }
 if(action==='staffConfig'){
 requireValue(nonempty(d.name),'Falta nombre.');let old=Number.isInteger(d.staffIndex)?s.staff[d.staffIndex]:d.oldName?s.staff.find(x=>x.name===d.oldName):s.staff.find(x=>!x.archived&&normalized(x.name)===normalized(d.name));
 const projected=!old&&d.oldName?unifiedPeople(s).find(p=>p.name===d.oldName):null;if(projected)old={...projected};
 if(Number.isInteger(d.staffIndex))requireValue(old&&old.name===d.oldName,'La ficha cambió. Vuelve a abrirla.');
 requireValue(old&&d.name.trim()===old.name||!s.staff.some(x=>x!==old&&!x.archived&&normalized(x.name)===normalized(d.name)),'Ya existe ese nombre. Edita la ficha existente.');for(const k of ['base','rate','daily'])money(d[k],true);
 requireValue(['Por configurar','Base','Eventual o externo','Exclusivo para guardias'].includes(d.contractType)&&['Por día o guardia','Quincenal'].includes(d.payMode),'Configura contratación y pago.');
 // The hire date is an independent profile field; legacy clients may omit it.
 const hireDateProvided=Object.prototype.hasOwnProperty.call(d,'hireDate');
 if(hireDateProvided){requireValue(typeof d.hireDate==='string','Revisa la fecha de alta.');if(d.hireDate)date(d.hireDate);}
 const newName=d.name.trim();
 if(old&&old.name!==newName){
  requireValue(!s.staff.some(x=>x!==old&&!x.archived&&x.name===old.name),'Hay fichas con el mismo nombre. Retira primero la duplicada antes de cambiar el nombre compartido.');
  const previous=old.name;
  for(const key of ['shifts','attendance','payrollPlans','rosterRules','terminations'])for(const row of s[key]||[])if(row.person===previous)edit(row,{person:newName},'Corrección de nombre del colaborador: '+previous);
  for(const row of s.records)if(row.kind==='Nómina'&&row.person===previous){const allocations=row.allocations?.map(a=>({...a,detail:a.detail?{...a.detail,person:newName}:a.detail}));edit(row,{person:newName,...(allocations?{allocations}:{})},'Corrección de nombre del colaborador: '+previous);}
 }
 const values={payFrequency:['Semanal','Quincenal','Por día'].includes(d.payFrequency)?d.payFrequency:old?.payFrequency||'Quincenal',name:newName,previousNames:old&&old.name!==newName?[...new Set([...(old.previousNames||[]),old.name])]:old?.previousNames||[],contractType:d.contractType,payMode:d.payMode,base:d.base,rate:d.rate,daily:d.daily,phone:d.phone||'',note:d.note||'',legalConcepts:d.legalConcepts||'',active:d.active!==false,...(hireDateProvided?{hireDate:d.hireDate}:{})};if(old){edit(old,values,'Actualización de ficha');if(projected)s.staff.push(old);}else s.staff.push({...values,...stamp()});return true;
 }
 if(action==='calendarDay'){
  date(d.date);d={...d,reason:d.reason?.trim()||'Actualización de asistencia desde el calendario'};requireValue(Array.isArray(d.rows)&&d.rows.length<=100,'Revisa las asignaciones.');
  const next=structuredClone(s),affected=new Set(),seen=new Set();
  const auditDay=(r,v)=>{const before={...r};delete before.history;Object.assign(r,v,{history:[...(r.history||[]),{before,reason:d.reason,note:d.note||'',...stamp()}]})};
  for(const row of d.rows){
   const old=row.id?get(next.shifts,row.id):null;requireValue(!old||old.date===d.date,'La asignación no pertenece a este día.');if(old){requireValue(!seen.has(old.id),'Asignación repetida.');seen.add(old.id)}
   if(row.remove){requireValue(old&&!old.cancelled,'Selecciona una asignación vigente.');requireValue(calendarLinkedPaid(next,old)===0,'Hay pagos vinculados. Revisa y cancela o corrige primero la operación financiera.');auditDay(old,{cancelled:true,removedFromDay:true});affected.add(old.person);continue;}
   requireValue(nonempty(row.person)&&['Día','Noche'].includes(row.slot)&&calendarAttendance.includes(row.attendance),'Completa nombre, turno y asistencia.');
   requireValue(['Base','Eventual','Suplente','Guardia extraordinaria'].includes(row.participation)&&['Por día o guardia','Quincenal'].includes(row.payMode),'Completa participación y modalidad.');
   for(const t of [row.entry,row.exit])requireValue(!t||/^([01]\d|2[0-3]):[0-5]\d$/.test(t),'Revisa el horario de entrada y salida.');requireValue(Number.isFinite(row.dailyAmount)&&row.dailyAmount>=0,'Revisa la tarifa de '+row.person+': debe ser un número positivo o cero.');row.dailyAmount=centsRound(row.dailyAmount);money(row.dailyAmount,true);signed(row.impact||0);
   const known=unifiedPeople(next).find(p=>normalized(p.name)===normalized(row.person)),name=old&&normalized(old.person)===normalized(row.person)?old.person:known?.name||row.person.trim();
   const values={person:name,date:d.date,slot:row.slot,endDate:row.slot==='Noche'?tomorrow(d.date):d.date,entry:row.entry||'',exit:row.exit||'',participation:row.participation,payMode:row.payMode,attendance:row.attendance,dailyAmount:row.dailyAmount,affects:!!row.affects,impact:row.affects?row.impact||0:0,note:row.note||'',replacement:row.replacement||'',calendarManaged:true,removedFromDay:false};
   if(!d.attendanceV4&&known?.payFrequency==='Semanal'&&row.payMode==='Por día o guardia'&&row.slot==='Día'){values.dailyAmount=known.daily;values.amount=0;}
   values.status=row.attendance==='Programada'?'Programada':'Trabajada';values.cancelled=row.attendance==='Guardia cancelada';values.amount=values.cancelled||row.payMode==='Quincenal'||d.attendanceV4&&!payableAttendance(values)?0:Math.max(0,centsRound(values.dailyAmount+values.impact));values.adjustmentReviewRequired=row.payMode!=='Quincenal'&&row.dailyAmount+values.impact<0;if(known?.payFrequency==='Semanal'&&row.payMode==='Por día o guardia'&&row.slot==='Día'&&!(d.attendanceV4?payableAttendance(values):row.attendance==='Asistió y trabajó'))values.amount=0;money(values.amount,true);
   if(old){
    const unchanged=Object.keys(values).every(k=>(old[k]??'')===(values[k]??''));if(unchanged)continue;
    const paid=calendarLinkedPaid(next,old),directPaid=shiftPaid(next,old),settled=settlementForDay(next,old);
    const worked=x=>!x.cancelled&&!x.removedFromDay&&(x.attendance||(x.status==='Programada'?'Programada':'Asistió y trabajó'))==='Asistió y trabajó';
    // A fixed salary covers the period, not the individual attendance label.
    // Directly paid days/guards still require review if their entitlement changes.
    const directCorrection=(directPaid>0||settled&&settled.employment.mode!=='Sueldo fijo')&&(d.attendanceV4?shiftEntitlement(s,old)!==shiftEntitlement(next,values):(centsRound(old.amount||0)!==values.amount||worked(old)!==worked(values)));
    if(paid>0||settled){requireValue(old.person===name&&rosterMode(next,old)===row.payMode,'Con pagos vinculados conserva persona y modalidad.');}
    if(directCorrection){requireValue(d.allowPaidCorrection===true,calendarPaidCorrectionMessage);values.paymentReviewRequired=true;}
    if(directPaid>0)values.legacyPaidAmount=old.legacyPaidAmount??old.amount;
    affected.add(old.person);auditDay(old,values);
   }else next.shifts.push({...values,id:crypto.randomUUID(),...stamp()});affected.add(name);
   if(!next.staff.some(p=>normalized(p.name)===normalized(name))){requireValue(row.payMode!=='Quincenal','Configura primero el sueldo quincenal de esta persona, o utiliza pago por día o guardia.');next.staff.push({name,active:true,contractType:row.participation==='Base'?'Base':'Eventual o externo',payMode:row.payMode,base:0,daily:0,rate:row.dailyAmount,calendarCreated:true,...stamp()})}
  }
  const keys=new Set();for(const sh of next.shifts.filter(x=>x.date===d.date&&!x.cancelled)){const k=normalized(sh.person)+'|'+(sh.slot||'Noche');requireValue(!keys.has(k),'Una persona no puede tener dos asignaciones activas en el mismo turno.');keys.add(k)}
  next.attendance??=[];
  for(const name of affected){const shifts=next.shifts.filter(x=>x.date===d.date&&x.person===name&&x.calendarManaged&&!x.removedFromDay),active=shifts.filter(x=>!x.cancelled&&x.attendance!=='Programada'),old=next.attendance.find(x=>x.person===name&&x.date===d.date);const fixed=active.filter(x=>rosterMode(next,x)==='Quincenal'),worked=active.some(x=>x.attendance==='Asistió y trabajó'),impact=centsRound(d.attendanceV4?Math.min(0,...fixed.filter(x=>x.affects).map(x=>x.impact||0)):fixed.reduce((n,x)=>n+(x.affects?x.impact:0),0)),type=fixed.length?calendarIncidence((fixed.find(x=>x.affects&&x.impact<0)||fixed[0]).attendance):worked?'Día trabajado':calendarIncidence(active[0]?.attendance),values={person:name,date:d.date,type,affects:impact!==0,impact,note:shifts.map(x=>x.slot+': '+x.attendance+(x.note?' · '+x.note:'')).join('\n'),reason:d.reason,source:'calendar',shiftIds:shifts.map(x=>x.id),cancelled:!active.length,excludeDailyBase:true};if(old&&(active.length||old.source==='calendar'))auditDay(old,values);else if(!old&&active.length)next.attendance.push({...values,id:crypto.randomUUID(),...stamp()});
   const employee=next.staff.find(x=>x.name===name),dates=periodDates(d.date.slice(0,7),+d.date.slice(8)<=15?1:2);next.payrollPlans??=[];let plans=next.payrollPlans.filter(x=>x.person===name&&x.period===dates.key&&!x.excluded);
   // A confirmed fixed-salary settlement can cover any pay frequency, even with no legacy quincena plan.
   const priorPlan=(s.payrollPlans||[]).find(x=>x.person===name&&x.period===dates.key&&!x.excluded);
   const fixedSettlement=(s.payrollSettlements||[]).find(x=>sameEmployee(s,name,x.person)&&x.employment.mode==='Sueldo fijo'&&d.date>=x.period.start&&d.date<=x.period.end);
   const attendanceImpact=state=>centsRound((state.attendance||[]).filter(a=>a.person===name&&a.date===d.date&&!a.cancelled&&a.affects).reduce((n,a)=>n+(a.impact||0),0));
   const paidSalary=!!fixedSettlement||payrollPaid(s,priorPlan||{person:name,period:dates.key})>0||employee&&employment(employee).mode==='Sueldo fijo'&&payrollPaid(s,{person:name,period:salaryPeriodForDate(employee,d.date).key})>0;
   if(paidSalary&&attendanceImpact(s)!==attendanceImpact(next)){
    requireValue(d.allowPaidCorrection===true,calendarPaidCorrectionMessage);
    for(const sh of shifts)if(sh.payMode==='Quincenal'&&!sh.cancelled)sh.paymentReviewRequired=true;
   }
   if(!fixedSettlement&&!plans.length&&!next.payrollPlans.some(p=>p.person===name&&p.period===dates.key)&&employee&&(!d.attendanceV4||employment(employee).frequency==='Quincenal')&&(employee.payMode==='Quincenal'||employee.base>0)&&shifts.some(x=>x.payMode==='Quincenal')){const plan={id:crypto.randomUUID(),person:name,period:dates.key,start:dates.start,end:dates.end,bonus:0,deductions:0,carry:0,override:null,...stamp()};Object.assign(plan,payrollCalc(next,plan));next.payrollPlans.push(plan);plans=[plan]}
   for(const plan of plans){
    const calc=payrollCalc(next,plan),paid=payrollPaid(next,plan)>0||!!fixedSettlement;
    requireValue(Number.isFinite(calc.total),'Revisa la configuración del sueldo de '+name+'.');
    // Compare the effect of this save against the same calculation before the edit,
    // not against an historical total calculated under different employment conditions.
    const before=payrollCalc(s,plan),changedTotal=centsRound(calc.total)!==centsRound(before.total);
    if(paid&&!changedTotal)continue; // Never recalculate or rewrite an historical paid plan for a neutral edit.
    requireValue(!paid||d.allowPaidCorrection===true,calendarPaidCorrectionMessage);
    const adjustmentReviewRequired=calc.total<0;calc.total=Math.max(0,calc.total);money(calc.total,true);
    auditDay(plan,{...calc,adjustmentReviewRequired,needsReview:adjustmentReviewRequired||plan.override!=null||paid&&changedTotal,calendarUpdatedAt:new Date().toISOString()});
   }
  }
  Object.assign(s,next);return true;
 }
 if(action==='batchV2'){requireValue(Array.isArray(d.rows)&&d.rows.length<=100,'Revisa los colaboradores.');for(const row of d.rows){const old=s.shifts.find(x=>x.id===row.id);if(old&&old.person===row.person&&old.amount===row.amount&&(old.status==='Pagada'?'Trabajada':old.status)===row.status)continue;integratedAction(s,'shiftV2',{...row,date:d.date,slot:d.slot,reason:d.reason,note:d.note},actor)}return true}
 if(action==='shiftV2'){
 date(d.date);money(d.amount,true);requireValue(nonempty(d.person)&&['Día','Noche'].includes(d.slot)&&['Programada','Trabajada'].includes(d.status),'Completa el turno.');const p=unifiedPeople(s).find(x=>normalized(x.name)===normalized(d.person));if(p)d.person=p.name;
 const old=d.id?get(s.shifts,d.id):null;requireValue(!old?.calendarManaged,'Edita esta asignación desde el calendario para sincronizar nómina y asistencias.');requireValue(!s.shifts.some(x=>x.id!==d.id&&!x.cancelled&&x.person===d.person&&x.date===d.date&&(x.slot||'Noche')===d.slot),'Ya existe ese colaborador en este turno.');if(old){requireValue(nonempty(d.reason),'Indica el motivo de corrección.');const paid=shiftPaid(s,old);requireValue(paid<=d.amount,'El importe no puede ser menor a lo ya pagado.');if(paid)requireValue(old.person===d.person,'Revisa primero los pagos antes de cambiar colaborador.');edit(old,{date:d.date,person:d.person,slot:d.slot,amount:d.amount,status:d.status,note:d.note,legacyPaidAmount:old.legacyPaidAmount??(s.records.some(r=>!r.voided&&!r.allocations&&(r.shiftIds?.includes(old.id)||r.id===old.payment))?paid:undefined)},d.reason)}else s.shifts.push({...d,id:crypto.randomUUID(),...stamp()});return true;
 }
 if(action==='cancelShift'){const sh=get(s.shifts,d.id);requireValue(!sh.calendarManaged,'Retira esta asignación desde el calendario para actualizar asistencias y nómina.');requireValue(nonempty(d.reason),'Indica el motivo.');requireValue(shiftPaid(s,sh)===0,'La guardia tiene pagos vinculados. Revisa y corrige o cancela esos pagos primero.');edit(sh,{cancelled:true},d.reason);return true}
 if(action==='attendance'){date(d.date);requireValue(unifiedPeople(s).some(x=>x.name===d.person)&&attendanceTypes.includes(d.type),'Completa colaborador e incidencia.');signed(d.impact);if(d.affects&&d.impact)requireValue(nonempty(d.reason),'Justifica el efecto económico de la incidencia.');s.attendance??=[];const old=s.attendance.find(x=>x.person===d.person&&x.date===d.date);const row={...d,impact:d.affects?d.impact:0};if(old)edit(old,row,d.reason||'Corrección de asistencia');else s.attendance.push({...row,id:crypto.randomUUID(),...stamp()});return true}
 if(action==='payrollPlan'){
 requireValue(s.staff.some(x=>x.name===d.person),'Configura la ficha del colaborador antes de calcular nómina.');date(d.start);date(d.end);requireValue(d.start<=d.end,'Revisa el periodo.');requireValue(/^\d{4}-\d{2} Q[12]$/.test(d.period),'Selecciona una quincena.');const parts=d.period.split(' Q'),expected=periodDates(parts[0],+parts[1]);requireValue(d.start===expected.start&&d.end===expected.end,'Las fechas deben corresponder a la quincena.');money(d.bonus,true);money(d.deductions,true);signed(d.carry);if(d.override!=null)money(d.override,true);if(d.deductions||d.carry||d.override!=null)requireValue(nonempty(d.reason),'Justifica descuentos y ajustes.');
 const calc=payrollCalc(s,d);money(calc.total,true);s.payrollPlans??=[];const old=s.payrollPlans.find(x=>x.person===d.person&&x.period===d.period);if(old)requireValue(payrollPaid(s,old)<=calc.total,'El ajuste no puede ser menor a lo pagado.');const row={...d,...calc,excluded:false};if(old)edit(old,row,d.reason||'Recálculo con incidencias');else s.payrollPlans.push({...row,id:crypto.randomUUID(),...stamp()});return true;
 }
 if(action==='excludePayroll'){const p=get(s.payrollPlans||[],d.id);requireValue(payrollPaid(s,p)===0,'El periodo tiene pagos vinculados.');requireValue(nonempty(d.reason),'Indica motivo.');edit(p,{excluded:!p.excluded},d.reason);return true}
 if(action==='staffPayment'){
 const prev=dedupe();if(prev)return prev.id;date(d.date);requireValue(accounts.includes(d.account),'Selecciona una cuenta de salida válida.');requireValue(nonempty(d.person),'Falta el nombre del colaborador vinculado al pago.');money(d.amount);requireValue(Array.isArray(d.allocations)&&d.allocations.length>0,'Vincula el pago a guardias o nómina.');const unique=new Set();
 for(const a of d.allocations){money(a.amount);const key=a.type+a.id;requireValue(!unique.has(key),'Vínculo repetido.');unique.add(key);if(a.type==='shift'){const sh=get(s.shifts,a.id);requireValue(sh.person===d.person,'La guardia seleccionada corresponde a otro colaborador.');requireValue(!sh.cancelled&&!sh.removedFromDay&&payableAttendance(sh),'Selecciona una guardia realizada y vigente.');requireValue(a.amount<=shiftFinance(s,sh).remaining,'El pago excede la guardia pendiente.')}else{requireValue(a.type==='payroll','Vínculo inválido.');const p=get(s.payrollPlans||[],a.id);requireValue(p.person===d.person&&!p.excluded&&!closedFixedPayroll(s,p.person,p)&&a.amount<=centsRound(p.total-payrollPaid(s,p)),'El pago excede la nómina pendiente.')}}
 requireValue(moneyTotal(d.allocations)===d.amount,'Los importes aplicados deben sumar el pago.');attachment(d.attachment);
 requireValue(['Efectivo','Tarjeta','Transferencia'].includes(d.method),'Selecciona método.');requireValue(!s.records.some(r=>!r.voided&&r.person===d.person&&r.date===d.date&&r.amount===d.amount&&JSON.stringify((r.allocations||[]).map(a=>({type:a.type,id:a.id,amount:a.amount})))===JSON.stringify(d.allocations)),'Existe un pago idéntico para esta persona, fecha y conceptos. Revisa el historial.');const snapshots=d.allocations.map(a=>({...a,detail:a.type==='shift'?{...get(s.shifts,a.id),history:undefined}:{...get(s.payrollPlans,a.id),history:undefined}}));const r={...d,id:crypto.randomUUID(),kind:'Nómina',category:'Nómina y guardias',status:'Confirmado',allocations:snapshots,...stamp()};if(d.emit)allocFolio(r);s.records.push(r);return r.id;
 }
 if(action==='cancelFinancial'){const r=get(s.records,d.id);requireValue(nonempty(d.reason)&&!r.voided,'Indica el motivo de cancelación.');requireValue(!s.records.some(x=>!x.voided&&x.link===r.id),'Primero revisa el reembolso vinculado.');requireValue(r.allocations||r.spendingType,'Este movimiento histórico requiere revisión individual; no se cancela automáticamente.');edit(r,{voided:true,receiptStatus:r.folio?'Cancelado':r.receiptStatus},d.reason);return true}
 if(action==='shopping'){
 date(d.week);requireValue(new Date(d.week+'T12:00:00Z').getUTCDay()===1,'Selecciona el lunes de la semana.');requireValue(Array.isArray(d.items)&&d.items.length<=200,'Revisa la lista.');for(const i of d.items){requireValue(nonempty(i.name)&&nonempty(i.unit)&&nonempty(i.category),'Completa producto, unidad y categoría.');money(i.quantity,true);money(i.price,true);i.id||=crypto.randomUUID();}
 s.shoppingLists??=[];const old=d.id?get(s.shoppingLists,d.id):s.shoppingLists.find(x=>x.week===d.week);if(old)edit(old,{items:d.items,note:d.note||''},'Edición de lista semanal');else s.shoppingLists.push({...d,id:crypto.randomUUID(),...stamp()});if(d.recurring)s.shoppingTemplate=structuredClone(d.items);return true;
 }
 if(action==='receiptV2'){const fixed=s.records.find(r=>r.id===d.id);if(fixed?.settlementId||loanRecoveryLinkedToPayment(s,fixed?.id))requireValue(d.date===fixed.date&&(!d.account||d.account===fixed.account)&&(!d.coverageStart||d.coverageStart===fixed.coverage?.start)&&(!d.coverageEnd||d.coverageEnd===fixed.coverage?.end),'La nómina confirmada conserva fecha, cuenta y periodo. Registra un ajuste posterior si necesitas corregirla.');
 const r=get(s.records,d.id);requireValue(['Cobro','Nómina','Gasto'].includes(r.kind)&&!r.voided,'Selecciona un pago confirmado.');money(r.amount);date(d.date);requireValue(accounts.includes(d.account||r.account)||(d.account||r.account)==='Personal','Confirma la cuenta del pago.');requireValue(nonempty(d.payer),'Completa pagador o beneficiario.');
 if(r.folio)requireValue(nonempty(d.reason),'Indica el motivo de edición o reemisión.');
 const concepts=d.concepts||[];requireValue(concepts.length>0&&concepts.length<=30,'Agrega entre uno y treinta conceptos.');for(const c of concepts){money(c.amount);requireValue(nonempty(c.category),'Completa cada concepto.');}requireValue(moneyTotal(concepts)===r.amount,'Los conceptos deben sumar el pago registrado; no se creará otro cobro.');
 if(d.coverageStart||d.coverageEnd){date(d.coverageStart);date(d.coverageEnd);requireValue(d.coverageStart<=d.coverageEnd,'Revisa el periodo cubierto.');}
 if(r.kind==='Cobro')residentPaymentGuard(s,{...r,date:d.date,account:d.account||r.account,ref:d.ref||'',concepts},r.id);
 const expected=receiptMonthlyDefault(s,{...r,concepts,category:concepts[0]?.category||r.category});const automatic=d.coverageStart?monthCoverage(d.coverageStart).end:'';const custom=receiptIsMonthly({...r,concepts})&&d.coverageStart&&d.coverageEnd!==automatic&&!(expected&&d.coverageStart===expected.start&&d.coverageEnd===expected.end);if(custom)requireValue(nonempty(d.reason),'Justifica el ajuste del periodo automático.');
 edit(r,{date:d.date,account:d.account||r.account,payer:d.payer,coverageStart:d.coverageStart||'',coverageEnd:d.coverageEnd||'',coverage:d.coverageStart?receiptRangeText({start:d.coverageStart,end:d.coverageEnd}):d.coverage||r.coverage,coverageReason:custom?d.reason:(r.coverageReason||''),concepts,ref:d.ref||'',receiptNote:d.note||'',attachment:d.attachment||r.attachment,paymentDatePending:false},d.reason||'Primera emisión');allocFolio(r);return r.id;
 }
 return false;
}

// Shopping operations are independent of the accounts ledger. Commit only after validation.
function superAction(s,action,d,actor){
 if(!['superProductSave','superPurchaseSave','superDepletionSave','superPurchaseVoid','superDepletionVoid','superListSave','superListToggle'].includes(action))return false;
 const work={superProducts:structuredClone(s.superProducts||[]),superPurchases:structuredClone(s.superPurchases||[]),superDepletions:structuredClone(s.superDepletions||[]),shoppingLists:structuredClone(s.shoppingLists||[])};
 const required=(v,label)=>{requireValue(typeof v==='string'&&v.trim().length>0&&v.trim().length<=200,label);return v.trim()};
 const opt=v=>String(v||'').trim().slice(0,1000);
 const positive=(v,label)=>{requireValue(Number.isFinite(v)&&v>0&&v<=100000000,label);return v};
 const timestamp=v=>{requireValue(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)&&Number.isFinite(superTime(v))&&new Date(superTime(v)).toISOString().slice(0,16)===v&&v<=superNow(),'Selecciona una fecha y hora válidas, no futuras.');return v};
 const find=(rows,id)=>{const x=rows.find(x=>x.id===id);requireValue(x,'Registro no encontrado.');return x};
 const stamp=()=>({actor,updatedAt:new Date().toISOString()});
 const update=(row,values,reason='Actualización')=>{const before={...row};delete before.history;Object.assign(row,values,stamp(),{history:[...(row.history||[]),{before,reason,...stamp()}]});return row.id};
 const add=(rows,values)=>{const id=crypto.randomUUID();rows.push({id,...values,...stamp()});return id};
 const product=(name,category,unit,id)=>{
  name=required(name,'Escribe el nombre del producto.');requireValue(superCategories.includes(category),'Selecciona una categoría de supermercado.');requireValue(['kg','L','pza'].includes(unit),'Selecciona la unidad base kg, L o piezas.');const old=id?find(work.superProducts,id):work.superProducts.find(x=>normalized(x.name)===normalized(name));
  requireValue(!work.superProducts.some(x=>x!==old&&normalized(x.name)===normalized(name)),'Ya existe un producto con ese nombre.');
  if(old){if(id){requireValue(old.unit===unit||!work.superPurchases.some(x=>x.productId===id)&&!work.shoppingLists.some(l=>l.items.some(i=>i.productId===id)),'No puedes cambiar la unidad base de un producto con historial.');update(old,{name,category,unit});for(const l of work.shoppingLists)for(const i of l.items)if(i.productId===id){i.name=name;i.category=category}}else requireValue(old.unit===unit,'La unidad del producto no coincide con el catálogo.');return old}
  const idNew=add(work.superProducts,{name,category,unit});return find(work.superProducts,idNew)
 };
 let result;
 if(action==='superProductSave'){result=product(d.name,d.category,d.unit,d.id).id;}
 if(action==='superPurchaseSave'||action==='superDepletionSave'){
  const isPurchase=action==='superPurchaseSave',rows=isPurchase?work.superPurchases:work.superDepletions;
  const requestId=required(d.requestId,'Falta el identificador de la operación.');const duplicate=rows.find(x=>x.requestId===requestId);if(duplicate)return duplicate.id;
  const p=find(work.superProducts,d.productId),at=timestamp(d.at);let values={productId:p.id,at,note:opt(d.note),requestId};
  if(isPurchase){const unit=superUnit(d.unit);requireValue(unit&&unit[0]===p.unit,'La presentación debe ser compatible con la unidad base del producto.');const packages=positive(d.packages,'Indica cuántas presentaciones adquiriste.'),size=positive(d.size,'Indica el contenido de cada presentación.');if(d.amount!==null)money(d.amount,true);const quantity=superRound(packages*size*unit[1]);positive(quantity,'Revisa la cantidad total.');let listId='',itemId='';if(d.listId){const l=find(work.shoppingLists,d.listId);requireValue(!l.template,'Selecciona una lista de compra, no una plantilla.');listId=l.id;if(d.itemId){const item=find(l.items,d.itemId);requireValue(item.productId===p.id||(!item.productId&&normalized(item.name)===normalized(p.name)),'El producto no corresponde al elemento de la lista.');itemId=item.id;item.bought=true}}
   values={...values,store:required(d.store,'Indica la tienda.'),brand:opt(d.brand),packages,size,unit:d.unit,quantity,amount:d.amount,listId,itemId};
  }
  if(d.id){const old=find(rows,d.id);requireValue(!old.voided,'Ese registro está cancelado.');requireValue(old.productId===p.id,'Corrige el registro sin cambiar su producto.');result=update(old,values,required(d.reason,'Explica la corrección.'))}else result=add(rows,values)
 }
 if(action==='superPurchaseVoid'||action==='superDepletionVoid'){const row=find(action==='superPurchaseVoid'?work.superPurchases:work.superDepletions,d.id);requireValue(!row.voided,'El registro ya fue cancelado.');result=update(row,{voided:true},required(d.reason,'Indica el motivo de cancelación.'))}
 if(action==='superListSave'){
  const requestId=required(d.requestId,'Falta el identificador de la operación.');const repeated=work.shoppingLists.find(l=>l.requestId===requestId);if(repeated)return repeated.id;
  const name=required(d.name,'Escribe el nombre de la lista.'),planned=d.planned;date(planned);const monday=superPeriod('Semanal',planned).start;requireValue(Array.isArray(d.items)&&d.items.length>0&&d.items.length<=200,'Agrega de 1 a 200 productos.');const old=d.id?find(work.shoppingLists,d.id):null;
  requireValue(!old||!d.template||old.template||!(s.records||[]).some(r=>r.shoppingId===old.id)&&!(s.pendingPayments||[]).some(r=>r.shoppingId===old.id)&&!work.superPurchases.some(r=>r.listId===old.id),'La lista ya tiene registros asociados y no puede convertirse en plantilla.');
  const items=d.items.map(i=>{const existing=old?.items.find(x=>x.id===i.id),unit=superUnit(i.unit);let p;
   // Preserve historical unclassified rows until the user explicitly configures the unit/category.
   if(!unit||!superCategories.includes(i.category)){requireValue(existing&&existing.name===i.name&&existing.unit===i.unit&&existing.category===i.category,'Configura la categoría y una unidad de medida válida.');p=null}else p=i.productId?find(work.superProducts,i.productId):product(i.name,i.category,unit[0]);
   if(p)requireValue(unit[0]===p.unit&&normalized(i.name)===normalized(p.name),'Revisa el producto y su unidad.');
   const qty=i.quantity===null?null:positive(i.quantity,'Revisa la cantidad de cada producto.');if(i.price!==null)money(i.price,true);return {id:existing?.id||crypto.randomUUID(),productId:p?.id||null,name:p?.name||i.name,category:p?.category||i.category,quantity:qty,unit:i.unit,price:i.price,store:opt(i.store),note:opt(i.note),bought:!d.template&&!!i.bought}
  });
  requireValue(new Set(items.map(i=>i.id)).size===items.length,'Hay elementos repetidos.');if(old){const referenced=new Set([...(s.records||[]),...(s.pendingPayments||[])].filter(r=>r.shoppingId===old.id).flatMap(r=>r.shoppingItems||[]).concat(work.superPurchases.filter(r=>r.listId===old.id&&!r.voided).map(r=>r.itemId).filter(Boolean)));requireValue([...referenced].every(id=>items.some(i=>i.id===id&&normalized(i.name)===normalized(old.items.find(x=>x.id===id)?.name))),'No puedes retirar o sustituir un producto con un registro asociado.');}
  const values={name,requestId,planned,week:monday,store:opt(d.store),template:!!d.template,items,note:opt(d.note)};result=old?update(old,values):add(work.shoppingLists,values);
 }
 if(action==='superListToggle'){const l=find(work.shoppingLists,d.id);requireValue(!l.template,'Usa la plantilla para crear una lista.');const i=find(l.items,d.itemId);i.bought=!!d.bought;result=l.id}
 for(const p of work.superProducts)requireValue(!superCycles(work,p.id).invalid.length,'El cambio dejaría un agotamiento sin adquisiciones previas o sin duración positiva. Corrige primero el registro de agotamiento.');
 Object.assign(s,work);
 if(action==='superPurchaseSave'&&!d.id&&typeof opsLinkPantryPurchase==='function')opsLinkPantryPurchase(s,s.superPurchases.find(p=>p.id===result),actor);
 return result;
}

// User-provided historical shopping observations; never create financial movements.
