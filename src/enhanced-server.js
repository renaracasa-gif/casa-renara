function upgraded(s,action,d,actor){
 const old=(list,id)=>{const r=list.find(x=>x.id===id);requireValue(r,'Registro no encontrado.');return r};
 const change=(r,newData)=>{const history=r.history||[];const before={...r};delete before.history;Object.assign(r,newData,{history:[...history,{before,actor,at:new Date().toISOString()}]})};
 if(action==='dayStay'){
  d.person=String(d.newName||d.person||'').trim();
  requireValue(d.person&&d.person.length<=160,'Escribe el nombre completo.');
  const resident=s.residents.find(x=>normalized(x.name)===normalized(d.person));
  requireValue(resident||d.newName&&!d.visitId,'Selecciona residente o añade un nombre nuevo.');
  if(resident)d.person=resident.name;date(d.stayDate);money(d.tariff);money(d.paid,true);
  const stayDates=d.visitId?(s.charges.find(x=>x.id===d.visitId)?.stayDates||[d.stayDate]):(d.stayDates||[d.stayDate]);
  requireValue(Array.isArray(stayDates)&&stayDates.length>0&&stayDates.length<=366,'Selecciona entre 1 y 366 fechas.');
  for(const value of stayDates)date(value);
  requireValue(new Set(stayDates).size===stayDates.length&&stayDates[0]===d.stayDate,'Revisa las fechas seleccionadas.');
  const total=d.visitId?d.tariff:Math.round(d.tariff*stayDates.length*100)/100;money(total);
  const visit=d.visitId?old(s.charges,d.visitId):null;
  if(visit)requireValue(visit.category==='Estancia por día'&&visit.person===d.person&&visit.date===d.stayDate&&visit.amount===d.tariff,'La estancia cambió. Vuelve a abrirla.');
  else requireValue(!s.charges.some(x=>x.category==='Estancia por día'&&x.person===d.person&&(x.stayDates||[x.date]).some(day=>stayDates.includes(day))),'Ya existe una estancia de esa persona para ese día.');
  const received=visit?s.records.filter(x=>x.visitId===visit.id).reduce((a,x)=>a+x.amount,0):0;
  requireValue(d.paid<=total-received+0.001,'El pago supera el saldo de la estancia.');
  if(d.paid){date(d.date);requireValue(accounts.includes(d.account)&&d.payer?.trim(),'Indica quién pagó y la cuenta.');}
  const charge=visit||{id:crypto.randomUUID(),person:d.person,category:'Estancia por día',amount:total,dailyRate:d.tariff,stayDates,phone:d.phone||'',date:d.stayDate,period:d.stayDate.slice(0,7),note:d.note||''};
  if(!resident)s.residents.push({name:d.person,stayMode:'Por día',dailyRate:d.tariff,phone:d.phone||'',fee:0,day:1,start:d.stayDate,active:true,enrollment:{mode:'Sin definir',amount:0,parts:1,note:''}});
  if(resident&&d.phone!==undefined)resident.phone=d.phone;
  if(!visit)s.charges.push(charge);
  if(d.paid){const id=crypto.randomUUID(),coverage=stayDates.map(formatDMY).join(', ');s.records.push({id,kind:'Cobro',person:d.person,category:'Estancia por día',visitId:charge.id,amount:d.paid,date:d.date,account:d.account,payer:d.payer,coverage,period:charge.period,ref:d.ref||'',note:d.note||'',actor,attachment:d.attachment,folio:d.emit?'REN-'+String(s.seq=receiptNext(s)).padStart(4,'0'):''});return id;}
  return true;
 }
 if(action==='editStay'){
  const v=old(s.charges,d.id);requireValue(v.category==='Estancia por día','Estancia inválida.');
  money(d.tariff);const days=d.stayDates;requireValue(Array.isArray(days)&&days.length>0&&days.length<=366&&new Set(days).size===days.length,'Selecciona fechas distintas.');days.forEach(date);
  requireValue(!s.charges.some(x=>x.id!==v.id&&x.category===v.category&&x.person===v.person&&(x.stayDates||[x.date]).some(day=>days.includes(day))),'Hay otra estancia en esas fechas.');
  const payments=s.records.filter(x=>x.visitId===v.id),amount=Math.round(d.tariff*days.length*100)/100;money(amount);
  requireValue(amount>=payments.reduce((n,x)=>n+x.amount,0),'El total debe cubrir los pagos ya recibidos.');
  change(v,{stayDates:days,date:days[0],period:days[0].slice(0,7),dailyRate:d.tariff,amount,phone:d.phone||'',note:d.note||''});
  const person=s.residents.find(x=>x.name===v.person);if(person)person.phone=d.phone||'';
  for(const p of payments)change(p,{coverage:days.map(formatDMY).join(', '),period:v.period});
  return true;
 }
 if(action==='cancelReceipt'||action==='reissueReceipt'){
  const r=old(s.records,d.id);requireValue(!r.voided&&r.folio&&['Cobro','Nómina','Gasto'].includes(r.kind),'Selecciona un recibo emitido.');
 if(action==='cancelReceipt'){
   requireValue(r.receiptStatus!=='Cancelado','El recibo ya está cancelado.');
   change(r,{receiptStatus:'Cancelado',receiptReason:d.reason||''});return true;
  }
  date(d.date);money(d.amount);
  requireValue(accounts.includes(d.account)&&s.residents.some(x=>x.name===d.person)&&d.payer?.trim()&&d.coverage?.trim()&&d.category,'Completa los datos del recibo.');
  if(['Mensualidad','Anticipo'].includes(d.category))requireValue(/^\d{4}-(0[1-9]|1[012])$/.test(d.period),'Revisa el mes que cubre.');
  const values={receiptStatus:'Emitido',receiptReason:''};
  for(const key of ['date','amount','account','person','payer','category','coverage','period','ref','note'])values[key]=d[key]??'';
  change(r,values);return true;
 }
 if(action==='openingEdit'){const x=old(s.opening,d.id);requireValue(x.status!=='Ya incluido en movimientos','Edita el movimiento vinculado.');money(d.amount);if(d.date)date(d.date);requireValue(['Pendiente según registro','Por confirmar','Ya repuesto','Fondo de inversión'].includes(d.status),'Estado inválido.');change(x,{amount:d.amount,date:d.date,status:d.status,note:d.note});return true;}
 if(action==='cover'){date(d.start);date(d.end);requireValue(d.start<=d.end&&d.person?.trim()&&d.previous&&d.previous!==d.person,'Revisa las fechas y los nombres.');const shifts=s.shifts.filter(x=>x.status==='Programada'&&(!d.slot||(x.slot||'Noche')===d.slot)&&x.person===d.previous&&x.date>=d.start&&x.date<=d.end);requireValue(shifts.length,'No hay guardias programadas en ese periodo.');for(const x of shifts)change(x,{person:d.person.trim()});return true;}
 if(action==='pastPocket'){const ref=(s.renaraPrivate?.catalog||[]).find(x=>x.id===d.sourceId&&x.id.startsWith('ep'));requireValue(ref&&!s.records.some(x=>x.sourceId===d.sourceId),'Compra ya conciliada.');requireValue(['Pendiente','Ya repuesto'].includes(d.status),'Selecciona estado.');s.pocketReviewed??={};requireValue(!s.pocketReviewed[d.sourceId],'Compra ya conciliada.');s.pocketReviewed[d.sourceId]=d.status;if(d.status==='Pendiente'){const src={...ref,...s.purchaseChanges?.[ref.id]};s.records.push({...src,category:category(src),id:crypto.randomUUID(),kind:'Gasto',account:'Personal',person:ref.person||s.renaraPrivate?.legacyPocketOwner||'',sourceId:ref.id,actor});}return true;}
 if(action==='debt'){const before=d.id?old(s.records,d.id):null;requireValue(!before||before.kind===d.kind&&!before.staffLoanFunding,'Este préstamo financiado con dinero personal se administra en Nómina y guardias.');requireValue(['Préstamo','Liquidación'].includes(d.kind)&&d.from?.trim()&&d.toPerson?.trim()&&d.from!==d.toPerson,'Elige dos participantes distintos.');money(d.amount);date(d.date);
 if(d.from===HOUSE||d.toPerson===HOUSE)requireValue(accounts.includes(d.account),'Elige la cuenta de Casa Renara.');else d.account='Personal';
 if(d.kind==='Liquidación'){const b=debtTotals(s,d.id);requireValue(Math.round(d.amount*100)<=Math.min(-(b[d.from]||0),b[d.toPerson]||0),'El importe excede el saldo por liquidar.')}
 if(before)change(before,d);else s.records.push({...d,id:crypto.randomUUID(),actor});return true;}
 if(action==='profile'){
 const resident=d.type==='resident',list=resident?s.residents:s.staff,name=d.name?.trim();requireValue(name,'Indica el nombre.');
 const item=list.find(x=>x.name===d.oldName);requireValue(!d.oldName||item,'La ficha cambió.');requireValue(!list.some(x=>x!==item&&normalized(x.name)===normalized(name)),'Ya existe ese nombre.');
 if(resident){if(item&&(Number(item.fee)!==Number(d.fee)||item.day!==d.day||item.start!==d.start||item.stayMode!==d.stayMode))preserveResidentTerms(item,new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date()));requireValue(['Mensual','Por día'].includes(d.stayMode||'Mensual'),'Modalidad inválida.');money(d.dailyRate||0,true);money(d.fee,true);date(d.start);requireValue(Number.isInteger(d.day)&&d.day>=1&&d.day<=31,'Revisa el día de pago.');const raw=d.enrollment;requireValue(raw&&['Pagada','Cobrada en plazos','Condonada','Sin definir'].includes(raw.mode),'Revisa inscripción.');
 money(raw.amount,raw.mode!=='Cobrada en plazos');requireValue(Number.isInteger(raw.parts)&&raw.parts>=1&&raw.parts<=120,'Revisa los plazos.');
 const prior=residentEnrollment(s,item||{name}),charges=s.charges.filter(x=>x.person===(item?.name||name)&&x.category==='Inscripción');
 const ins={mode:raw.mode,amount:raw.mode==='Cobrada en plazos'?raw.amount:raw.mode==='Pagada'?(raw.amount||Math.max(prior.amount,prior.paid,prior.charged)):0,parts:raw.mode==='Cobrada en plazos'?raw.parts:1,note:String(raw.note||'').trim()};
 if(ins.mode==='Pagada')requireValue(ins.amount>=prior.paid,'El importe de inscripción no puede ser menor que los abonos registrados.');
 // Marking an enrollment paid is a historical status, not a new receipt.
 // Do not remove or zero historical charges or receipts when the status changes.
 if(ins.mode==='Cobrada en plazos'){
  requireValue(ins.amount>=prior.paid,'El importe de inscripción no puede ser menor que los abonos registrados.');
  if(charges.length===1){const c=charges[0];if(c.amount!==ins.amount||c.note!==ins.note||c.parts!==ins.parts)change(c,{amount:ins.amount,note:ins.note,parts:ins.parts});}
  else if(!charges.length)s.charges.push({id:crypto.randomUUID(),person:name,category:'Inscripción',period:'',date:d.start,amount:ins.amount,note:ins.note,parts:ins.parts});
 }else if(ins.mode==='Condonada'&&!charges.length)s.charges.push({id:crypto.randomUUID(),person:name,category:'Inscripción',period:'',date:d.start,amount:0,note:ins.note,parts:1});
 if(item&&JSON.stringify(item.enrollment||{mode:prior.mode,amount:prior.amount,parts:prior.parts,note:prior.note})!==JSON.stringify(ins)){
  item.enrollmentHistory=[...(item.enrollmentHistory||[]),{before:{mode:prior.mode,amount:prior.amount,parts:prior.parts,note:prior.note},actor,at:new Date().toISOString()}];
 }
 d={...d,enrollment:ins};
 }else{money(d.base,true);money(d.rate,true);}
 if(item&&item.name!==name){const previous=item.name;
 for(const r of s.records)if((resident?r.kind==='Cobro':r.kind==='Nómina')&&r.person===previous)r.person=name;
 for(const x of resident?s.charges:s.shifts)if(x.person===previous)x.person=name;}
 const obj=resident?{name,stayMode:d.stayMode||'Mensual',dailyRate:d.stayMode==='Por día'?(d.dailyRate||0):Math.round(d.fee/30*100)/100,phone:d.phone||'',fee:d.fee,day:d.day,start:d.start,active:d.active,enrollment:d.enrollment}:{name,base:d.base,rate:d.rate};if(item)Object.assign(item,obj);else list.push(obj);return true;}
 if(action==='archiveEdit'){d={...d,category:canonicalExpenseCategory(d.category)};requireValue((s.renaraPrivate?.catalog||[]).some(x=>x.id===d.id),'Compra desconocida.');money(d.amount);requireValue(rubros.includes(d.category),'Rubro inválido.');if(d.date)date(d.date);s.purchaseChanges??={};s.purchaseChanges[d.id]={date:d.date,category:d.category,amount:d.amount,note:d.note,merchant:d.merchant};return true;}
 if(action==='purchaseEdit'){d={...d,category:canonicalExpenseCategory(d.category)};const r=old(s.records,d.id);requireValue(r.kind==='Gasto'&&rubros.includes(d.category),'Compra inválida.');change(r,{category:d.category,note:d.note,merchant:d.merchant});return true;}
 if(action==='chargeEdit'){
  const r=old(s.charges,d.id),reserved=['Inscripción','Estancia por día','Mensualidad','Anticipo','Recargo por mora'];
  requireValue(!reserved.includes(r.category)&&!r.voided,'Este cargo se corrige desde su módulo de origen.');money(d.amount);date(d.date);
  requireValue(d.person===r.person&&s.residents.some(x=>x.name===r.person),'No se puede cambiar el residente de este cargo.');
  requireValue(typeof d.category==='string'&&!reserved.includes(d.category)&&[r.category,'Laboratorio','Barandales','Otro'].includes(d.category),'Selecciona un concepto adicional válido.');
  requireValue(typeof d.period==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(d.period),'Selecciona el mes del cargo.');
  requireValue(typeof d.reason==='string'&&d.reason.trim().length>0,'Indica el motivo de la corrección.');
  const paid=centsRound(s.records.filter(x=>x.kind==='Cobro'&&x.person===r.person&&!x.voided).reduce((n,x)=>n+incomePart(x,r.category),0));
  const total=centsRound(s.charges.filter(x=>!x.voided&&x.person===r.person&&x.category===r.category).reduce((n,x)=>n+x.amount,0));
  const next=centsRound(total-r.amount+(d.category===r.category?d.amount:0));
  requireValue(d.category===r.category||paid===0,'Ya hay pagos registrados para este concepto. Conserva la categoría o concilia primero los pagos.');
  requireValue(next>=Math.min(total,paid),'La corrección dejaría cargos inferiores a los pagos ya registrados.');
  change(r,{category:d.category,amount:d.amount,date:d.date,period:d.period,note:String(d.note||'').trim().slice(0,1000)});r.history[r.history.length-1].reason=d.reason.trim().slice(0,500);return true;
 }
 if(action==='adjust'){const r=old(s.records,d.id);requireValue(!r.voided&&!r.allocations&&!r.spendingType,'Corrige este pago desde su módulo de origen para conservar los vínculos.');requireValue(!r.terminationId,'Los pagos de baja conservan su desglose. Revisa su expediente.');requireValue(r.kind===d.kind,'Tipo inválido.');if(d.date)date(d.date);if(d.amount!==null)money(d.amount);else requireValue(r.amount==null,'Falta importe.');
 requireValue([...accounts,'Por identificar','Personal'].includes(d.account),'Cuenta inválida.');
 if(d.kind==='Traslado')requireValue(accounts.includes(d.to)&&accounts.includes(d.account)&&d.account!==d.to,'Elige cuentas distintas.');
 if(d.kind==='Nómina'&&r.shiftIds?.length){const sh=s.shifts.filter(x=>r.shiftIds.includes(x.id));requireValue(sh.every(x=>x.person===d.person)&&d.amount>=sh.reduce((a,x)=>a+x.amount,0),'Revisa las guardias vinculadas.');d.base=Math.round((d.amount-sh.reduce((a,x)=>a+x.amount,0))*100)/100;}
 if(d.kind==='Gasto'&&d.account==='Personal'&&d.reimbursable===false)requireValue(typeof d.person==='string'&&d.person.trim().length>0,'Elige un participante de inversión.');
 if(d.kind==='Gasto'&&d.account==='Personal')requireValue(d.person?.trim(),'Falta pagador.');
 if(d.kind==='Cobro'){requireValue(s.residents.some(x=>x.name===d.person),'Selecciona residente.');const candidate={...r,...d};if(candidate.concepts?.length)requireValue(moneyTotal(candidate.concepts)===candidate.amount,'Modifica el desglose de conceptos desde el comprobante.');residentPaymentGuard(s,candidate,r.id);}
 if(d.kind==='Reembolso'&&r.link){const g=old(s.records,r.link);requireValue(d.amount===g.amount&&d.person===g.person,'El reembolso está vinculado al gasto original.');}
 if(d.kind==='Gasto'&&s.records.some(x=>x.link===r.id))requireValue(d.amount===r.amount&&d.account===r.account&&d.person===r.person,'Conserva la relación con el reembolso ya pagado.');
 if(d.products){for(const p of d.products)money(p.amount);requireValue(d.products.reduce((a,x)=>a+x.amount,0)<=d.amount+.001,'El desglose supera el ticket.');}
 if(d.emit&&!r.folio){requireValue(d.kind==='Cobro'&&d.payer&&d.coverage&&d.amount&&d.date&&accounts.includes(d.account),'Completa los datos del recibo.');r.folio='REN-'+String(s.seq=receiptNext(s)).padStart(4,'0');}
 delete d.emit;delete d.folio;change(r,d);return true;}
 if(action==='paidShift'){const sh=old(s.shifts,d.id);requireValue(sh.status==='Pagada','Estado inválido.');date(d.date);money(d.amount);const p=old(s.records,sh.payment);requireValue(!loanRecoveryLinkedToPayment(s,p.id)&&!p.settlementId,'El pago ya tiene una conciliación de nómina. Revisa primero los descuentos vinculados.');requireValue(d.person===p.person,'La persona debe coincidir con la nómina pagada.');change(p,{amount:Math.round((p.amount-sh.amount+d.amount)*100)/100});change(sh,{date:d.date,amount:d.amount});return true;}
 return false;
}
