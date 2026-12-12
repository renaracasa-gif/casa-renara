// Visual payment status is independent of the contractual grace and late-charge calculation.
function residentPaymentBadge(balance,asOf=today()){
 const paid=balance.owes===0&&!balance.lateUncertain;
 const tone=paid?'paid':asOf<balance.d?'partial':'unpaid';
 const label=paid?'Pagado':asOf<balance.d?'En plazo':'Pendiente';
 return '<span class="finance '+tone+'">'+label+'</span>';
}
const residentCommands=enhancedCommand;
enhancedCommand=function(cmd,id){
 if(cmd!=='resident')return residentCommands(cmd,id);
 const out=residentCommands(cmd,id),old=state.residents.find(x=>x.name===id),f=form.elements;
 f.day.closest('label').firstChild.textContent='Día de vencimiento de cada mes (no es fecha de pago)';
 const block=document.createElement('p');block.className='wide muted';block.textContent='Los pagos se registran y consultan desde Ver cuenta. Guardar esta ficha no genera ingresos ni comprobantes. Selecciona Pagada si la inscripción ya fue liquidada; En plazos si tiene abonos pendientes.';$('fields').append(block);calendarForStay();
 handle=d=>saveData('residentProfile',{type:'resident',oldName:old?.name,name:d.name,phone:d.phone,stayMode:d.stayMode,dailyRate:+d.dailyRate,fee:+d.fee,day:+d.day,start:d.start,active:d.active==='Activo',enrollment:enrollmentPayload(d),payment:null});return out;
};
// Additional balances use the existing category-level ledger, not monthly arrears.
function residentAdditionalBalances(s,person){
 const excluded=['Inscripción','Estancia por día','Mensualidad','Anticipo','Recargo por mora'];
 const charges=(s.charges||[]).filter(c=>c.person===person&&!c.voided&&!excluded.includes(c.category));
 const payments=(s.records||[]).filter(p=>p.kind==='Cobro'&&p.person===person&&!p.voided);
 return [...new Set(charges.map(c=>c.category))].map(category=>{
  const entries=charges.filter(c=>c.category===category),charged=moneyTotal(entries),paid=centsRound(payments.reduce((n,p)=>n+incomePart(p,category),0)),pending=Math.max(0,centsRound(charged-paid));
  return {category,charged,paid,pending,descriptions:[...new Set(entries.map(c=>String(c.note||'').trim()).filter(Boolean))]};
 });
}
function residentAdditionalNotice(s,person){
 const pending=residentAdditionalBalances(s,person).filter(g=>g.pending>0);if(!pending.length)return '<span class="muted">Sin cargos pendientes</span>';
 const total=centsRound(pending.reduce((n,g)=>n+g.pending,0));
 return '<span class="finance unpaid">'+esc(cash(total))+' pendiente</span><br>'+pending.map(g=>'<small>'+esc(g.category)+(g.descriptions.length?' · '+esc(g.descriptions.join('; ')):'')+': '+esc(cash(g.pending))+'</small>').join('<br>');
}
const residentRender=render;
render=function(){residentRender();if(tab!=='Residentes')return;content.innerHTML=actions(btn('Añadir residente','resident','',true),btn('Estancia por día y pago','dayStay'),btn('Agregar cargo','charge'))+sec('Mensualidades · '+month().split('-').reverse().join('/'),tbl(['Residente','Fecha de ingreso','Vencimiento de mensualidad','Fecha de pago recibido','Cuota mensual','Capital pendiente','Recargo pendiente','Total mensual pendiente','Cobros adicionales pendientes','Inscripción','Estado',''],currentResidents().map(r=>{const m=monthly(r,month()),payments=state.records.filter(x=>x.kind==='Cobro'&&x.person===r.name&&x.period===month()&&!x.voided&&residentPrincipalPart(x)>0),ins=enrollInfo(r);return [esc(r.name),fmt(r.start),fmt(m.d),payments.length?payments.map(p=>p.date?fmt(p.date):'Pago recibido · fecha por confirmar').join('<br>'):'Pendiente de pago',cash(m.fee),cash(m.capital),m.lateUncertain?'Por confirmar':cash(m.lateOwes),cash(m.owes),residentAdditionalNotice(state,r.name),enrollmentBadge(ins)+(ins.status==='En plazos'&&ins.remaining!==null?'<br><small class="muted">Pendiente '+cash(ins.remaining)+'</small>':''),residentPaymentBadge(m),actions(btn('Ver cuenta','account',r.name),btn('Editar ficha','resident',r.name))]})))+sec('Estancias por día · '+month().split('-').reverse().join('/'),dayStayTable())+sec('Directorio',state.residents.map(r=>btn(r.name+(r.active?'':' · Inactivo'),'resident',r.name)).join(' '));};
function residentChargeDetail(charges){const items=order(charges.filter(x=>!['Inscripción','Estancia por día'].includes(x.category)));return items.length?tbl(['Fecha','Mes','Concepto','Descripción','Importe',''],items.map(c=>[c.date?fmt(c.date):'Por confirmar',esc(c.period||'—'),esc(c.category),esc(c.note||'—'),cash(c.amount),actions(btn('Editar cargo','editCharge',c.id),...(c.history?.length?[btn('Historial','chargeHistory',c.id)]:[]))])):'<p class="muted">Sin cargos adicionales registrados.</p>'}
function paymentReceiptTable(rows){return tbl(['Fecha de pago','Concepto','Mes cubierto','Importe recibido','Folio','Comprobante'],order(rows).map(r=>[r.date?fmt(r.date):'Fecha por confirmar',esc(r.category),esc(r.period?r.period.split('-').reverse().join('/'):'—'),cash(r.amount),esc(r.folio||'Sin emitir'),r.folio?(r.receiptStatus==='Cancelado'?btn('Reemitir mismo folio','reissue',r.id):btn('Descargar PDF','pdf',r.id)):btn('Emitir comprobante','paymentReceipt',r.id,true)]))}
const accountReceiptCommands=enhancedCommand;
enhancedCommand=function(cmd,id){
 if(cmd==='account'){
  const r=state.residents.find(x=>x.name===id);if(!r)throw Error('Residente no encontrado.');
  const allPayments=state.records.filter(x=>x.kind==='Cobro'&&x.person===id),payments=allPayments.filter(x=>!x.voided),charges=state.charges.filter(x=>x.person===id),ins=enrollInfo(r);
  // Enrollment has its own balance; do not show contradictory historical charges as open.
  const rows=residentAdditionalBalances(state,id).map(g=>[esc(g.category),cash(g.charged),cash(g.paid),cash(g.pending)]);
  const m=monthly(r,month()),monthlySection=sec('Mensualidad · '+month().split('-').reverse().join('/'),'<p>Vencimiento: '+fmt(m.d)+' · Gracia hasta: '+fmt(m.graceEnd)+' · Recargo desde: '+fmt(m.lateDate)+'</p><div class="grid">'+card('Mensualidad',cash(m.fee))+card('Capital recibido',cash(m.paid))+card('Capital pendiente',cash(m.capital))+card('Recargo pendiente',m.lateUncertain?'Por confirmar':cash(m.lateOwes))+card('Total pendiente',cash(m.owes))+'</div><p>'+residentPaymentBadge(m)+' · '+(!m.enabled?'Sin recargo automático para periodos anteriores a diciembre de 2026.':m.lateUncertain?'Confirma las fechas de los pagos sin fecha antes de determinar el recargo.':today()<m.lateDate?'Cinco días naturales completos de gracia. Si queda capital sin cubrir, se genera al sexto día un recargo único del 10%.':'Capital insoluto al vencimiento del plazo de gracia: '+cash(m.base)+' · Recargo único: '+cash(m.lateCharge)+' · Recargo pagado: '+cash(m.latePaid)+'. No se vuelve a cobrar ni genera intereses.')+'</p>');
  return panel(r.name,'<p>Fecha de ingreso · '+fmt(r.start)+'</p>'+actions(btn('Registrar pago','accountPayment',id,true))+(r.stayMode==='Por día'?dayStayTable(id):monthlySection)+sec('Inscripción',enrollSummary(r)+(ins.status==='En plazos'&&ins.remaining>0?actions(btn('Registrar abono de inscripción','inscriptionPayment',id)):'') )+sec('Cargos adicionales acumulados',tbl(['Concepto','Cargado','Recibido','Pendiente'],rows))+sec('Detalle de cargos adicionales',residentChargeDetail(charges))+sec('Pagos recibidos y comprobantes',paymentReceiptTable(payments))+(allPayments.some(x=>x.voided)?sec('Registros anulados (no afectan saldos)',paymentReceiptTable(allPayments.filter(x=>x.voided))):'')+'<p>Emitir un comprobante de un pago existente no registra otro ingreso. Las inscripciones condonadas y los importes pendientes no generan comprobantes de pago.</p>');
 }
 if(cmd==='accountPayment'||cmd==='inscriptionPayment'){
  const r=state.residents.find(x=>x.name===id),m=r&&monthly(r,month()),category=cmd==='inscriptionPayment'?'Inscripción':m?.capital===0&&m.lateOwes>0?'Recargo por mora':'Mensualidad';
  record('Cobro',{person:id,category,period:month(),amount:category==='Mensualidad'&&m?.capital>0?m.capital:category==='Recargo por mora'?m.lateOwes:undefined});
  if(cmd==='accountPayment'&&residentAdditionalBalances(state,id).some(g=>g.pending>0))$('fields').insertAdjacentHTML('afterbegin','<div class="wide"><strong>Cobros adicionales pendientes (no incluidos automáticamente en este pago):</strong><br>'+residentAdditionalNotice(state,id)+'</div>');form.elements.issue.value='Emitir recibo consecutivo';$('save').textContent='Guardar pago';return;
 }
 if(cmd==='residentDuplicate'){
  const r=state.records.find(x=>x.id===id),keep=state.records.filter(x=>r&&residentPaymentTwin(r,x)&&x.date===r.date&&x.account===r.account).sort((a,b)=>Number(!!b.folio)-Number(!!a.folio))[0];
  if(!r||!keep)throw Error('Los registros cambiaron. Recarga la cuenta.');
  return openForm('Revisar cobro duplicado','<p class="wide">'+esc(r.person)+' · '+fmt(r.date)+' · '+cash(r.amount)+'. Se conserva el otro cobro'+(keep.folio?' con folio '+esc(keep.folio):' (todavía sin comprobante)')+' y se anula exclusivamente el otro registro sin folio. Solo confirma si fue un único pago real.</p>'+inp('Motivo de la anulación','reason','Cobro registrado dos veces'),async d=>{await saveData('voidDuplicateResidentPayment',{id:r.id,keepId:keep.id,reason:d.reason});toast('Duplicado anulado. El comprobante existente se conserva.');});
 }

 if(cmd==='paymentReceipt'){
  const r=state.records.find(x=>x.id===id);if(r.folio)return r.receiptStatus==='Cancelado'?accountReceiptCommands('reissue',id):receipt(r);
  openForm('Emitir comprobante de pago','<p class="wide">'+esc(r.person)+' · '+esc(r.category)+' · '+cash(r.amount)+'. Se asignará el siguiente folio al guardar. El importe y el residente se conservan.</p>'+inp('Fecha en que se recibió el pago','date',r.date||'','date')+inp('Quién realizó el pago','payer',r.payer||'')+sel('Cuenta donde se recibió','account',acct,r.account)+inp('Periodo o servicio cubierto','coverage',r.coverage||(r.period?r.category+' '+r.period.split('-').reverse().join('/'):r.category))+inp('Referencia del pago','ref',r.ref||'','text',false),async d=>{await saveData('issuePaymentReceipt',{...d,id});try{await receipt(state.records.find(x=>x.id===id))}catch{toast('Folio guardado. Puedes descargarlo nuevamente desde Ver cuenta.')}});$('save').textContent='Emitir y descargar PDF';return;
 }
 return accountReceiptCommands(cmd,id);
};
