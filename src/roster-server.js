function syncStaffRoster(s,p,previous,d,actor){
 if(!Array.isArray(d.fixedRosters)||p.archived||p.active===false)return;
 const manage=p.contractType==='Base'||previous?.contractType==='Base';if(!manage)return;
 requireValue(d.fixedRosters.length<=2&&new Set(d.fixedRosters.map(r=>r.slot)).size===d.fixedRosters.length&&d.fixedRosters.every(r=>['Día','Noche'].includes(r.slot)&&Array.isArray(r.days)&&r.days.every(x=>Number.isInteger(x)&&x>=0&&x<=6)),'Revisa los días fijos de la programación.');
 const rules=allRosterRules(s).filter(r=>rosterSamePerson(s,r.person,p.name));const start=d.rosterStart||new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());date(start);
 for(const slot of ['Día','Noche']){
  const old=rules.find(r=>r.slot===slot&&r.active!==false)||rules.find(r=>r.slot===slot),days=p.contractType==='Base'?[...new Set(d.fixedRosters.find(r=>r.slot===slot)?.days||[])].sort((a,b)=>a-b):[];
  if(!days.length){if(old&&old.active!==false)rosterAction(s,'rosterRule',{...old,person:p.name,active:false,amount:old.amount??(slot==='Día'?p.daily:p.rate)??0,fromStaff:true,reason:'Se retiraron los días fijos al actualizar la ficha'},actor);continue}
  const unchanged=old&&previous?.active!==false&&!previous?.archived&&old.active!==false&&(!old.end||old.end>=start)&&JSON.stringify([...old.days].sort((a,b)=>a-b))===JSON.stringify(days);
  const tariff=slot==='Día'?(p.daily||0):(p.rate||0),amount=old&&!old.fromStaff&&old.amount!=null?old.amount:tariff;
  if(unchanged&&old.amount===amount)continue;
  rosterAction(s,'rosterRule',{id:old?.id,person:p.name,slot,days,start:unchanged?old.start:start,end:unchanged?old.end||'':'',amount,active:true,fromStaff:true,reason:'Programación habitual desde la ficha del colaborador'},actor);
 }
}
function rosterAction(s,action,d,actor){
 if(action==='periodPayment'||action==='correctPaymentPeriod'){
  const correction=action==='correctPaymentPeriod',original=correction?s.records.find(r=>r.id===d.id&&!r.voided&&r.kind==='Nómina'&&!r.terminationId):null;
  if(correction)requireValue(original&&d.reason?.trim(),'Selecciona el pago e indica el motivo de la corrección.');
  else {const existing=s.records.find(r=>r.requestId===d.requestId);if(existing)return existing.id;}
  const c=d.coverage;requireValue(c&&['Quincena','Semana','Día'].includes(c.type),'Selecciona qué periodo cubre el pago.');date(c.start);date(c.end);
  const expected=paymentCoverage(c.type,c.start,Number(c.start.slice(8))<=15?1:2);
  requireValue(c.start===expected.start&&c.end===expected.end&&(c.type!=='Quincena'||c.period===expected.period),'Las fechas no corresponden al periodo seleccionado.');
  if(correction&&c.type==='Quincena'&&d.periodOnly===true){
   const p=s.payrollPlans?.find(p=>p.person===original.person&&p.period===c.period&&!p.excluded);
   const before=structuredClone(original);delete before.history;
   const allocations=p?[{type:'payroll',id:p.id,amount:original.amount,detail:{...p,history:undefined}}]:undefined;
   Object.assign(original,{coverage:expected,period:c.period,base:original.amount,allocations,shiftIds:[],periodReviewRequired:!p,history:[...(original.history||[]),{before,reason:d.reason,actor,at:new Date().toISOString()}]});
   return original.id;
  }
  const next=structuredClone(s),person=original?.person||d.person;
  if(d.advance&&!correction){requireValue(['Quincena','Semana'].includes(c.type),'Selecciona el periodo del anticipo.');requireValue(!s.records.some(r=>!r.voided&&r.kind==='Nómina'&&r.person===person&&r.date===d.date&&r.amount===d.amount),'Ya hay un pago con esa persona, fecha e importe. Si es el anticipo existente, usa Aplicar a una quincena o Corregir periodo; no lo registres otra vez.');}

  if(correction)next.records=next.records.filter(r=>r.id!==original.id);
  const options=periodPaymentOptions(next,person,c);requireValue(Array.isArray(d.allocations)&&d.allocations.length,'Selecciona los conceptos del periodo y sus importes.');
  const allocations=d.allocations.map(input=>{const a={...input};if(a.type==='payroll'&&a.id==='new:'+c.period){const existing=next.payrollPlans?.find(p=>p.person===person&&p.period===c.period&&!p.excluded);if(existing)a.id=existing.id;}const option=options.find(o=>o.type===a.type&&o.id===a.id);requireValue(option&&a.amount>0&&a.amount<=option.remaining,'El concepto no corresponde al periodo o excede el saldo pendiente.');return {...a}});
  for(const a of allocations)if(a.type==='payroll'&&a.id==='new:'+c.period){
   requireValue(!next.payrollPlans?.some(p=>p.person===person&&p.period===c.period&&p.excluded),'Reincorpora primero la nómina excluida del periodo.');
   integratedAction(next,'payrollPlan',{person,period:c.period,start:c.start,end:c.end,bonus:0,deductions:0,carry:0,override:null},actor);
   a.id=next.payrollPlans.find(p=>p.person===person&&p.period===c.period).id;
  }
  const amount=original?.amount||d.amount;requireValue(moneyTotal(allocations)===amount,'Distribuye exactamente el importe entregado entre los conceptos del periodo.');
  if(correction){
   const snapshots=allocations.map(a=>({...a,detail:{...(a.type==='payroll'?next.payrollPlans.find(p=>p.id===a.id):next.shifts.find(sh=>sh.id===a.id)),history:undefined}}));
   const r=next.records;const updated={...original,allocations:snapshots,coverage:expected,period:expected.period||'',base:moneyTotal(allocations.filter(a=>a.type==='payroll')),shiftIds:allocations.filter(a=>a.type==='shift').map(a=>a.id),history:[...(original.history||[]),{before:{...original,history:undefined},reason:d.reason,actor,at:new Date().toISOString()}]};
   r.splice(s.records.findIndex(x=>x.id===original.id),0,updated);Object.assign(s,next);return original.id;
  }
  const id=integratedAction(next,'staffPayment',{...d,person,coverage:expected,period:expected.period||'',allocations,loanDeductions:undefined},actor);
  if(d.loanDeductions?.length){
   requireValue(!d.advance&&Array.isArray(d.loanDeductions)&&d.loanDeductions.length<=120,'Revisa los descuentos del pago.');
   const unique=new Set();for(const a of d.loanDeductions){const key=a.loanId+'|'+a.installmentId;requireValue(!unique.has(key),'Descuento repetido.');unique.add(key);integratedAction(next,'loanReconcilePayroll',{loanId:a.loanId,installmentId:a.installmentId,amount:a.amount,paymentId:id,requestId:d.requestId+':loan:'+key,reason:'Descuento confirmado al registrar el pago neto'},actor);}
  }
  if(d.advance){const payment=next.records.find(r=>r.id===id);payment.advance=true;payment.category='Anticipo de nómina';}Object.assign(s,next);return id;
 }

 if(action==='rosterRule'){
  date(d.start);if(d.end){date(d.end);requireValue(d.end>=d.start,'Revisa las fechas.')}requireValue(d.person?.trim()&&['Día','Noche'].includes(d.slot)&&Array.isArray(d.days)&&d.days.length&&d.days.every(x=>Number.isInteger(x)&&x>=0&&x<=6),'Selecciona persona, turno y días.');money(d.amount,true);
  requireValue(d.active===false||rosterEligible(s,d.person),'Este colaborador está de baja o inactivo. Reactiva su ficha antes de programar turnos.');
  s.rosterRules??=[];const old=s.rosterRules.find(x=>x.id===d.id);requireValue(!s.rosterRules.some(x=>x!==old&&x.active!==false&&rosterSamePerson(s,x.person,d.person)&&x.slot===d.slot),'Ya existe una programación para esa persona y turno. Edítala.');
  const v={person:rosterWorker(s,d.person)?.name||d.person.trim(),fromStaff:d.fromStaff??old?.fromStaff??false,slot:d.slot,start:d.start,end:d.end||'',days:[...new Set(d.days)],amount:d.amount,active:d.active!==false,entry:d.slot==='Noche'?'19:00':'',exit:d.slot==='Noche'?'07:00':'',actor,at:new Date().toISOString()};if(old){requireValue(d.reason?.trim(),'Indica el motivo.');Object.assign(old,v,{history:[...(old.history||[]),{before:{...old,history:undefined},reason:d.reason,actor,at:v.at}]})}else s.rosterRules.push({...v,id:crypto.randomUUID()});return true;
 }
 if(action!=='rosterSave')return false;
 requireValue(d.requestId&&['Día','Noche'].includes(d.slot),'Solicitud incompleta.');if(s.rosterSaves?.[d.requestId])return true;date(d.date);requireValue(Array.isArray(d.rows)&&d.rows.length<=100,'Revisa el personal.');const next=structuredClone(s),rows=[];
 for(const input of d.rows){const row={...input};if(!row.id){const previous=next.shifts.find(x=>rosterDormant(next,x)&&x.date===d.date&&(x.slot||'Noche')===d.slot&&normalized(x.person)===normalized(row.person));if(previous)row.id=previous.id;}requireValue(row.slot===d.slot,'El turno no coincide con el calendario.');const old=row.id?next.shifts.find(x=>x.id===row.id):null;requireValue(!row.id||old&&old.date===d.date&&(old.slot||'Noche')===d.slot,'Asignación incorrecta.');
  if(old){requireValue(normalized(old.person)===normalized(row.person),'La asignación corresponde a otra persona.');row.person=old.person;row.payMode=rosterMode(s,old);const worker=s.staff.find(p=>normalized(p.name)===normalized(old.person));if(worker?.payFrequency==='Semanal'&&worker.payMode==='Por día o guardia'&&calendarLinkedPaid(s,old)===0)row.payMode='Por día o guardia';}
  if(!row.remove&&fixedNightGuard(next,row))row.payMode='Por día o guardia';
  if(row.remove&&!old){next.shifts.push({id:crypto.randomUUID(),person:row.person,date:d.date,slot:d.slot,cancelled:true,removedFromDay:true,status:'Cancelada',amount:0,actor,at:new Date().toISOString(),note:'Asignación por error',history:[{reason:d.reason,actor,at:new Date().toISOString()}]});continue}
  if(!row.remove){if(d.attendanceV4&&(!old||attendanceStatus(old)==='Programada'))requireValue(rosterEligible(s,row.person,d.date),'Este colaborador está de baja en la fecha del turno. Reactiva su ficha si volvió a trabajar.');requireValue(['Programada','Asistió y trabajó','No asistió','Descanso programado','Vacaciones','Permiso con goce de sueldo','Permiso sin goce de sueldo'].includes(row.attendance),'Selecciona la asistencia.');if(row.attendance==='No asistió'&&row.affects)requireValue(row.impact<=0,'El descuento no puede aumentar el sueldo.');if(!['No asistió','Permiso sin goce de sueldo'].includes(row.attendance)){row.affects=false;row.impact=0}if(d.attendanceV4){const p=next.staff.find(p=>normalized(p.name)===normalized(row.person));if(d.date>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date()))requireValue(row.attendance!=='Asistió y trabajó','No puedes confirmar asistencia de una fecha futura.');if(unpaidAttendance(row.attendance)&&row.payMode==='Quincenal'){if(!old||attendanceStatus(old)!==row.attendance||row.recalculateDeduction===true){row.affects=true;row.impact=-dailyDeduction(p);}else{row.affects=!!old.affects;row.impact=old.impact||0;}}else{row.affects=false;row.impact=0}}

   if(!next.staff.some(p=>normalized(p.name)===normalized(row.person))){next.staff.push({name:row.person.trim(),active:true,base:0,rate:row.slot==='Noche'?row.dailyAmount:0,daily:row.slot==='Día'&&row.payMode!=='Quincenal'?row.dailyAmount:0,payMode:row.payMode,contractType:'Por configurar',needsConfiguration:true,actor})}
  }rows.push({...row,entry:row.entry||(d.slot==='Noche'?'19:00':''),exit:row.exit||(d.slot==='Noche'?'07:00':'')});
 }
 integratedAction(next,'calendarDay',{date:d.date,rows,reason:d.reason||'Confirmación de asistencia desde calendario',allowPaidCorrection:d.paidAcknowledged===true,attendanceV4:d.attendanceV4===true},actor);
 if(d.slot==='Noche'&&d.attendanceV4){const before=rosterRows(s,d.date,'Noche').filter(nightCover).map(x=>normalized(x.person)).sort(),after=rosterRows(next,d.date,'Noche').filter(nightCover).map(x=>normalized(x.person)).sort();requireValue(after.length<=1||JSON.stringify(before)===JSON.stringify(after),'Sólo puede cubrir la noche una persona. Marca al colaborador sustituido como falta, descanso o retira su programación.');}
 for(const pay of d.payments||[]){const sh=next.shifts.find(x=>x.date===d.date&&(x.slot||'Noche')===d.slot&&normalized(x.person)===normalized(pay.person)&&!x.cancelled&&!x.removedFromDay);requireValue(sh&&sh.status!=='Programada','Guarda una asistencia antes de pagar.');const target=rosterTarget(next,sh);requireValue(pay.coverage||target,'Configura y calcula la nómina antes de pagar.');integratedAction(next,pay.coverage?'periodPayment':'staffPayment',{requestId:d.requestId+':'+normalized(sh.person),person:sh.person,date:pay.date,account:pay.account,method:pay.method,amount:pay.amount,note:pay.note||'',emit:!!pay.emit,attachment:pay.attachment,coverage:pay.coverage,loanDeductions:pay.loanDeductions,allocations:pay.allocations?.map(a=>({...a,id:a.id==='draft:'+sh.person?sh.id:a.id}))||[{type:target.type,id:target.id,amount:pay.amount}]},actor);}
 next.rosterSaves??={};next.rosterSaves[d.requestId]={date:d.date,slot:d.slot,actor,at:new Date().toISOString()};Object.assign(s,next);return true;
}
