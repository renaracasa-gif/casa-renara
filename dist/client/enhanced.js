let purchaseCatalog=[],purchaseRange='Mes seleccionado';
function allPurchases(){return [...state.records.filter(x=>x.kind==='Gasto'),...purchaseCatalog.filter(x=>!state.records.some(r=>r.sourceId===x.id)).map(x=>({...x,...state.purchaseChanges?.[x.id]}))]}
function grouped(rs){return expenseCategoryGroups(rs).map(([c,g])=>[c,{total:g.amount,n:g.ids.size}])}
function accountLabel(s){return s==='Por identificar'?'Cuenta sin confirmar':s||'Cuenta sin confirmar'}
function flowCards(){const rs=activeRecords(),unknown=state.records.filter(r=>r.account==='Por identificar');return sec('Flujo del mes por cuenta','<p class="muted">Entradas menos salidas con fecha y cuenta conocidas.</p><div class="grid">'+acct.map(a=>card(a,cash(rs.reduce((n,r)=>n+delta(r,a),0)))).join('')+'</div>'+actions(btn('Cuenta sin confirmar · '+unknown.length,'unknown')))}
function enrollInfo(r){return residentEnrollment(state,r)}
function enrollmentBadge(i){const tone=i.status==='Pagada'?'finance paid':i.status==='En plazos'?'finance partial':'tag';return '<span class="'+tone+'">'+esc(i.status)+'</span>'}
function enrollmentOptions(mode){const options=[['Sin definir','Por definir'],['Pagada','Pagada'],['Cobrada en plazos','En plazos'],['Condonada','Condonada']];return label('Estado de inscripción','<select name="mode">'+options.map(([v,t])=>'<option value="'+esc(v)+'"'+(mode===v?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>')}
function enrollmentPayload(d){return {mode:d.mode,amount:['Pagada','Cobrada en plazos'].includes(d.mode)?Number(d.amount||0):0,parts:d.mode==='Cobrada en plazos'?Number(d.parts):1,note:d.note||''}}
function enrollSummary(r){
 const i=enrollInfo(r);
 let summary=enrollmentBadge(i);
 if(i.mode==='Cobrada en plazos')summary+=' · Importe total: '+cash(i.amount)+' en '+i.parts+' plazo(s) · Recibido registrado: '+cash(i.paid)+' · Pendiente: '+(i.remaining==null?'Por definir':cash(i.remaining));
 else if(i.mode==='Pagada')summary+=(i.amount>0?' · Importe: '+cash(i.amount):'')+' · Saldo pendiente: '+cash(0)+(i.paid>0?' · Recibido registrado: '+cash(i.paid):'')+(i.amount===0||i.paid<i.amount?'<br><span class="muted">Inscripción liquidada según la ficha. No se genera otro ingreso ni comprobante.</span>':'');
 else{if(i.mode==='Sin definir'&&i.charged>0)summary+=' · Cargo registrado: '+cash(i.charged)+' · Saldo por definir';if(i.paid>0)summary+=' · Recibido registrado: '+cash(i.paid);}
 return '<p>'+summary+(i.note?' · '+esc(i.note):'')+'</p>';
}
function renderEnhanced(){
 if(tab==='Compras'){const all=allPurchases(),rs=all.filter(r=>purchaseRange==='Todo el histórico'||r.date?.startsWith(month())),total=sum(rs),groups=grouped(rs),products={};
 for(const r of rs)for(const p of productRows(r)){const n=normalized(p.name);products[n]??={n:0,total:0};products[n].n++;products[n].total+=p.amount}
 content.innerHTML=actions(btn('Registrar compra','expense','',true),btn(purchaseRange==='Mes seleccionado'?'Ver todo el histórico':'Ver mes seleccionado','purchaseRange'))+sec(purchaseRange==='Mes seleccionado'?'Distribución del gasto · '+month():'Distribución del gasto histórico','<div class="grid">'+card('Gasto clasificado',cash(total))+card('Compras analizadas',rs.length)+card('Promedio por compra',cash(rs.length?total/rs.length:0))+'</div>'+tbl(['Rubro','Compras','Gasto','% del gasto','Promedio por compra'],groups.map(([k,v])=>[btn(k,'rubro',k),v.n,cash(v.total),(100*v.total/total).toFixed(1)+'%',cash(v.total/v.n)])))+
 sec('Productos con importe identificable',tbl(['Producto','Registros','Costo total','Costo promedio por registro'],Object.entries(products).sort((a,b)=>b[1].total-a[1].total).map(([k,v])=>[esc(k),v.n,cash(v.total),cash(v.total/v.n)]))+'<p class="muted">Un ticket mixto cuenta una vez. Solo se atribuye gasto a un producto si tiene un importe propio o es el único producto de la compra.</p>')+
 sec('Compras y clasificación',tbl(['Fecha','Descripción','Rubro','Importe','Origen',''],order(rs).map(r=>[fmt(r.date),esc(r.note||r.merchant),esc(category(r)),cash(r.amount),esc(r.source||'Movimientos'),btn('Editar','classify',r.id)])));
 return true;}
 if(tab==='Reembolsos'){const b=debtTotals(state),suggestions=proposals(state),entries=state.records.filter(x=>x.kind==='Gasto'&&x.account==='Personal'||['Préstamo','Liquidación','Reembolso'].includes(x.kind));
 content.innerHTML=actions(btn('Registrar préstamo','loan','',true),btn('Registrar gasto de bolsillo','pocket'))+sec('Saldos entre participantes',Object.keys(b).length?tbl(['Participante','Situación','Importe'],Object.entries(b).map(([n,v])=>[esc(n),v>0?'Por recibir':v<0?'Por pagar':(state.opening||[]).some(x=>x.person===n&&x.status==='Por confirmar')?'Sin saldo confirmado · revisar':n===state.capital?.person?'Capital por devolver con utilidades':'Saldado',(n===state.capital?.person&&!v?cash(state.capital?.amount||0):cash(Math.abs(v)/100))])):'<p>Aún no hay deudas registradas. Agrega un préstamo o una compra pagada con dinero personal.</p>')+
 sec('Pagos sugeridos',suggestions.length?tbl(['Quién paga','Quién recibe','Pendiente',''],suggestions.map((p,i)=>[esc(p.from),esc(p.toPerson),cash(p.amount),btn('Liquidar o abonar','settle',i)])):'<p>Sin pagos pendientes en los registros conciliados.</p>')+
 openingViews()+sec('Historial de deudas y abonos',tbl(['Fecha','Movimiento','Quién aportó o pagó','Destino','Importe',''],[...(state.opening||[]).filter(x=>x.type==='Reembolso histórico'&&x.status==='Pendiente según registro').map(x=>['Fecha sin precisar',esc(x.type),HOUSE,esc(x.person),cash(x.amount),btn('Ver detalle','opening',x.id)]),...order(entries).map(r=>[fmt(r.date),esc((r.staffLoanFunding?'Financiación de préstamo al personal · '+r.person:r.kind)+(r.voided?' · Anulado':'')),esc(r.from||(r.kind==='Reembolso'?HOUSE:r.person)),esc(r.toPerson||(r.kind==='Reembolso'?r.person:HOUSE)),cash(r.amount),r.staffLoanFunding?btn('Ver préstamo','v3Loan',r.loanId):btn('Editar','adjust',r.id)])]));
 return true;}return false;
}
function participant(labelText,name,value){const names=[HOUSE,...financialParticipants(state),...Object.keys(debtTotals(state))];return inp(labelText,name,value).replace('<input ','<input list="parties" ')+(name==='from'?'<datalist id="parties">'+[...new Set(names)].map(x=>'<option value="'+esc(x)+'">').join('')+'</datalist>':'')}
function debtForm(r,settle){const kind=settle?'Liquidación':'Préstamo';openForm(settle?'Registrar abono o liquidación':'Registrar préstamo',participant(settle?'Quién paga':'Quién presta','from',r.from||'')+participant(settle?'Quién recibe':'Quién recibe el préstamo','toPerson',r.toPerson||HOUSE)+inp('Importe','amount',r.amount||'','number')+inp('Fecha','date',r.date||today(),'date')+sel('Cuenta si participa Casa Renara','account',acct,r.account)+inp('Concepto u observaciones','note',r.note||'','text',false),d=>saveData('debt',{...d,id:r.id,kind,amount:+d.amount,from:d.from.trim(),toPerson:d.toPerson.trim()}))}
function enhancedCommand(cmd,id){
 if(cmd==='editStay'){
  const v=state.charges.find(x=>x.id===id),days=v.stayDates||[v.date];
  openForm('Editar estancia de '+v.person,inp('Fecha de estancia','stayDate',days[0],'date')+scheduleFields()+inp('Tarifa por día','tariff',v.dailyRate||v.amount/days.length,'number')+inp('Teléfono de contacto','phone',v.phone||state.residents.find(x=>x.name===v.person)?.phone||'','tel',false)+inp('Observaciones','note',v.note,'text',false),d=>saveData('editStay',{id,stayDates:selectedStayDates(),tariff:+d.tariff,phone:d.phone,note:d.note}));
  setupSchedule(days);return;
 }

 if(cmd==='dayStay'||cmd==='visitPay'){
  const visit=cmd==='visitPay'?state.charges.find(x=>x.id===id):null;
  const people=state.residents.map(x=>x.name),person=visit?.person||id||'Añadir nombre nuevo',resident=state.residents.find(x=>x.name===person),balance=visit?visitBalance(visit):resident?.dailyRate||0;
  openForm(visit?'Pagar estancia por día':'Registrar estancia por día',sel('Residente','person',visit?people:['Añadir nombre nuevo',...people],person)+inp('Nombre completo de la persona','newName','','text',false)+inp('Teléfono de contacto','phone',resident?.phone||visit?.phone||'','tel',false)+inp('Fecha de estancia','stayDate',visit?.date||today(),'date')+(visit?'':scheduleFields())+inp('Tarifa de la estancia','tariff',visit?.amount||resident?.dailyRate||'','number')+inp('Pago recibido','paid',balance,'number')+inp('Fecha del pago','date',today(),'date')+sel('Cuenta','account',acct)+inp('Quién pagó','payer','','text',false)+inp('Referencia','ref','','text',false)+inp('Observaciones','note','','text',false)+sel('Comprobante','issue',['Emitir comprobante','Guardar sin comprobante']),async d=>{
   const result=await saveData('dayStay',{...d,newName:!visit&&d.person==='Añadir nombre nuevo'?d.newName:'',visitId:visit?.id,person:visit?.person||d.person,stayDate:visit?.date||selectedStayDates()[0],stayDates:visit?undefined:selectedStayDates(),tariff:visit?.amount||+d.tariff,paid:+d.paid,emit:d.issue==='Emitir comprobante'});
   const payment=state.records.find(x=>x.id===result);if(payment?.folio)await receipt(payment);
  });
  const showName=()=>{const isNew=!visit&&form.elements.person.value==='Añadir nombre nuevo';form.elements.newName.closest('label').hidden=!isNew;form.elements.newName.required=isNew;form.elements.newName.disabled=!isNew;};
  showName();if(!visit)setupSchedule();
  if(visit){for(const n of ['person','stayDate','tariff'])form.elements[n].disabled=true;}
  else form.elements.person.onchange=()=>{showName();const r=state.residents.find(x=>x.name===form.elements.person.value);form.elements.phone.value=r?.phone||'';form.elements.tariff.value=r?.dailyRate||'';form.elements.paid.value=r?.dailyRate||0};
  return;
 }
 if((cmd==='account'||cmd==='residentpay')&&state.residents.find(x=>x.name===id)?.stayMode==='Por día'){
  if(cmd==='residentpay')return enhancedCommand('dayStay',id);
  return panel(id,actions(btn('Registrar estancia y pago','dayStay',id))+dayStayTable(id));
 }

 if(cmd==='cancelReceipt'||cmd==='reissue'){
  const r=state.records.find(x=>x.id===id);
  if(cmd==='cancelReceipt'){
   openForm('Eliminar recibo '+r.folio,'<p class="wide">El recibo quedará cancelado. El pago seguirá registrado y podrás volver a emitir el mismo folio.</p>'+inp('Motivo (opcional)','reason','','text',false),d=>saveData('cancelReceipt',{id,reason:d.reason}));
   $('save').textContent='Confirmar cancelación';return;
  }
  openForm('Editar y reemitir '+r.folio,'<p class="wide">Los cambios también actualizan el cobro registrado. El PDF conservará el folio '+esc(r.folio)+'.</p>'+sel('Residente','person',res(),r.person)+inp('Quién pagó','payer',r.payer)+inp('Fecha','date',r.date,'date')+inp('Importe','amount',r.amount,'number')+sel('Cuenta','account',acct,r.account)+sel('Concepto','category',[...new Set([r.category,'Mensualidad','Inscripción','Laboratorio','Barandales','Anticipo','Otro'])],r.category)+inp('Mes aplicado','period',r.period,'month',false)+inp('Periodo o servicio cubierto','coverage',r.coverage)+inp('Referencia','ref',r.ref,'text',false)+inp('Observaciones','note',r.note,'text',false),async d=>{
   await saveData('reissueReceipt',{...d,id,amount:+d.amount});await receipt(state.records.find(x=>x.id===id));
  });$('save').textContent='Guardar y descargar PDF';return;
 }

 if(cmd==='rubro'){const rs=order(allPurchases().filter(x=>category(x)===id&&(purchaseRange==='Todo el histórico'||x.date?.startsWith(month()))));return panel(id,'<p>'+rs.length+' compras · '+cash(sum(rs))+' · '+esc(purchaseRange==='Todo el histórico'?purchaseRange:month())+'</p>'+tbl(['Fecha','Comercio','Descripción','Importe',''],rs.map(x=>[fmt(x.date),esc(x.merchant),esc(x.note),cash(x.amount),btn('Reclasificar','classify',x.id)])))}
 if(cmd==='opening'){const x=state.opening.find(r=>r.id===id);return openForm('Revisar histórico de '+x.person,'<p class="wide">'+esc(x.source)+'</p>'+sel('Tratamiento','status',x.type==='Reembolso histórico'?['Pendiente según registro','Por confirmar']:['Pendiente según registro','Por confirmar','Ya repuesto','Fondo de inversión'],x.status)+inp('Importe','amount',x.amount,'number')+inp('Fecha exacta, si consta','date',x.date,'date',false)+inp('Detalle','note',x.note),d=>saveData('openingEdit',{...d,id,amount:+d.amount}))}
 if(cmd==='calday'){const [date,slot]=id.split('|');const shifts=state.shifts.filter(x=>x.date===date&&(x.slot||'Noche')===slot);return panel(slot+' · '+fmt(date),actions(btn('Agregar turno','newCalShift',id))+tbl(['Persona','Estado','Tarifa',''],shifts.map(x=>[esc(x.person),esc(x.status),x.amount?cash(x.amount):'—',btn('Editar','shift',x.id)])))}
 if(cmd==='newCalShift'){const [date,slot]=id.split('|');dispatch('shift','');form.elements.date.value=fmt(date);form.elements.slot.value=slot;form.elements.status.value='Programada';return}
 if(cmd==='purchaseRange'){purchaseRange=purchaseRange==='Mes seleccionado'?'Todo el histórico':'Mes seleccionado';render();return}
 if(cmd==='unknown')return panel('Cuenta sin confirmar','<p>El movimiento está registrado, pero falta indicar si se pagó o recibió en efectivo, banco o, para compras, con dinero personal. Corrige el mismo registro.</p>'+movements(order(state.records.filter(x=>x.account==='Por identificar'))));
 if(cmd==='classify'){const r=allPurchases().find(x=>x.id===id);if(state.records.some(x=>x.id===id))return record('Gasto',r);return openForm('Editar compra histórica',sel('Rubro','category',rubros,category(r))+inp('Descripción','note',r.note)+inp('Importe','amount',r.amount,'number')+inp('Fecha','date',r.date,'date',false)+inp('Comercio','merchant',r.merchant,'text',false),d=>saveData('archiveEdit',{...d,id,amount:+d.amount}))}
 if(cmd==='bulk'){const names=[...new Set(state.shifts.filter(s=>s.status==='Programada').map(s=>s.person))];return openForm('Cambiar guardias programadas',sel('Turno','slot',['Noche','Día'])+sel('Sustituir a','previous',names)+inp('Ahora las cubre','person')+inp('Desde','start',today(),'date')+inp('Hasta','end',today(),'date')+'<p class="wide">Se actualizarán solo los turnos programados de esa persona dentro del periodo.</p>',d=>saveData('cover',d))}
 if(cmd==='oldPocket'){const x=purchaseCatalog.find(x=>x.id===id);return openForm('Conciliar compra histórica','<p class="wide">'+esc(x.note)+' · '+cash(x.amount)+'</p>'+sel('¿Se devolvió el dinero?','status',['Pendiente','Ya repuesto']),d=>saveData('pastPocket',{sourceId:id,status:d.status}))}
 if(cmd==='loan')return debtForm({},false);
 if(cmd==='settle')return debtForm(proposals(state)[Number(id)],true);
 if(cmd==='pocket'){record('Gasto');form.elements.account.value='Personal';form.elements.person.value='';return}
 if(cmd==='resident'||cmd==='staff'){const resident=cmd==='resident',r=(resident?state.residents:state.staff).find(x=>x.name===id)||{},ins=enrollInfo(r);
 const fields=inp('Nombre','name',r.name||'')+(resident?sel('Modalidad de estancia','stayMode',['Mensual','Por día'],r.stayMode||'Mensual')+inp('Teléfono de contacto','phone',r.phone||'','tel',false)+inp('Tarifa por día','dailyRate',r.dailyRate??0,'number')+inp('Fecha de ingreso','start',r.start||today(),'date')+inp('Mensualidad','fee',r.fee??'','number')+inp('Día de pago','day',r.day||1,'number')+sel('Estado','active',['Activo','Inactivo'],r.active===false?'Inactivo':'Activo')+enrollmentOptions(ins.mode)+inp('Importe total de inscripción','amount',ins.amount||'','number',false)+inp('Número de plazos','parts',ins.parts,'number')+inp('Observaciones de inscripción','note',ins.note,'text',false):inp('Base quincenal','base',r.base??0,'number')+inp('Tarifa habitual de guardia','rate',r.rate??0,'number'));
 openForm(resident?'Ficha del residente':'Ficha del colaborador',fields,d=>saveData('profile',resident?{type:cmd,oldName:r.name,name:d.name,phone:d.phone,stayMode:d.stayMode,dailyRate:+d.dailyRate,fee:+d.fee,day:+d.day,start:d.start,active:d.active==='Activo',enrollment:enrollmentPayload(d)}:{type:cmd,oldName:r.name,name:d.name,base:+d.base,rate:+d.rate}));
 if(resident){const sync=()=>{const daily=form.elements.stayMode.value==='Por día';form.elements.fee.required=!daily;form.elements.fee.closest('label').hidden=daily;form.elements.day.closest('label').hidden=daily;form.elements.dailyRate.readOnly=!daily;if(!daily)form.elements.dailyRate.value=((+form.elements.fee.value||0)/30).toFixed(2);form.elements.dailyRate.closest('label').firstChild.textContent=daily?'Tarifa por día':'Referencia diaria interna (mensualidad ÷ 30)';const mode=form.elements.mode.value,plan=mode==='Cobrada en plazos',known=plan||mode==='Pagada';form.elements.amount.disabled=!known;form.elements.amount.required=plan;form.elements.amount.closest('label').hidden=!known;form.elements.parts.disabled=!plan;form.elements.parts.closest('label').hidden=!plan;form.elements.amount.closest('label').firstChild.textContent=plan?'Importe total de inscripción':'Importe de inscripción (opcional)'};form.elements.mode.onchange=sync;form.elements.stayMode.onchange=sync;form.elements.fee.oninput=sync;sync()}return}
 if(cmd==='chargeHistory'){const r=state.charges.find(x=>x.id===id);if(!r)throw Error('Cargo no encontrado.');return panel('Historial del cargo',tbl(['Fecha de corrección','Concepto anterior','Importe anterior','Descripción anterior','Motivo'],(r.history||[]).slice().reverse().map(h=>[esc(h.at||'—'),esc(h.before?.category||'—'),cash(h.before?.amount),esc(h.before?.note||'—'),esc(h.reason||'Corrección anterior')])))}
 if(cmd==='editCharge'){const r=state.charges.find(x=>x.id===id);if(!r)throw Error('Cargo no encontrado.');if(r.category==='Inscripción')return enhancedCommand('resident',r.person);if(r.category==='Estancia por día')return enhancedCommand('editStay',id);return openForm('Editar cargo adicional','<p class="wide"><strong>'+esc(r.person)+'</strong> · Corrige el cargo, no el pago recibido. Los comprobantes existentes se conservan.</p>'+sel('Concepto','category',[...new Set(['Laboratorio','Barandales','Otro',r.category])],r.category)+inp('Importe','amount',r.amount,'number')+inp('Fecha','date',r.date||today(),'date')+inp('Mes al que corresponde','period',r.period||r.date?.slice(0,7)||month(),'month')+inp('Descripción','note',r.note||'','text',false)+inp('Motivo de corrección','reason'),d=>saveData('chargeEdit',{...d,id,person:r.person,amount:+d.amount}))}
 if(cmd==='shift'&&id){const r=state.shifts.find(x=>x.id===id);if(r.status==='Pagada')return openForm('Corregir guardia pagada',inp('Fecha','date',r.date,'date')+inp('Importe','amount',r.amount,'number')+'<p class="wide">El cambio de importe también corrige el pago vinculado.</p>',d=>saveData('paidShift',{...d,id,person:r.person,amount:+d.amount}))}
 if(cmd==='adjust'){const r=state.records.find(x=>x.id===id);if(['Préstamo','Liquidación'].includes(r.kind))return debtForm(r,r.kind==='Liquidación');if(['Cobro','Gasto','Traslado'].includes(r.kind))return record(r.kind,r);return openForm('Corregir '+r.kind,inp('Persona','person',r.person)+inp('Fecha','date',r.date,'date')+sel('Cuenta','account',['Por identificar',...acct],r.account)+inp('Importe','amount',r.amount,'number')+inp('Observaciones','note',r.note,'text',false),d=>saveData('adjust',{...d,id,kind:r.kind,amount:+d.amount}))}
 return false;
}
function openingViews(){
 const lines=state.opening||[],pending=lines.filter(x=>x.status==='Por confirmar');
 const cells=x=>[esc(x.person),esc(x.type),fmt(x.date),esc(x.note),cash(x.amount),esc(x.source),esc(x.type==='Reembolso histórico'&&x.status==='Pendiente según registro'?'Abono aplicado':x.status),x.status==='Ya incluido en movimientos'?'':btn('Revisar','opening',x.id)];
 const head=['Persona','Movimiento','Fecha','Detalle','Importe','Fuente','Tratamiento',''];
 return sec('Inversión registrada',state.capital?'<p>'+esc(state.capital.person)+' · '+cash(state.capital.amount)+' · '+esc(state.capital.condition||'')+'</p>':'<p>Consulta las aportaciones registradas.</p>')+
 sec('Importes por confirmar',tbl(head,pending.map(cells)))+
 sec('Historial de aportes personales y abonos',tbl(head,[...lines].sort((a,b)=>Number(b.type==='Reembolso histórico')-Number(a.type==='Reembolso histórico')||(b.date||'').localeCompare(a.date||'')).map(cells)));
}
function calendars(){return ['Día','Noche'].map(slot=>{
 const [y,m]=month().split('-').map(Number),days=new Date(y,m,0).getDate(),offset=(new Date(y,m-1,1).getDay()+6)%7;
 const cells=Array.from({length:days},(_,i)=>{const date=month()+'-'+String(i+1).padStart(2,'0');const shifts=state.shifts.filter(x=>x.date===date&&(x.slot||'Noche')===slot);return '<button type="button" class="calcell" data-cmd="calday" data-id="'+date+'|'+slot+'"><b>'+(i+1)+'</b><span>'+esc(shifts.map(x=>x.person).join(', ')||'Libre')+'</span></button>'}).join('');
 return sec('Calendario de '+(slot==='Día'?'día':'noche'),'<div class="calgrid">'+['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(x=>'<strong>'+x+'</strong>').join('')+'<i></i>'.repeat(offset)+cells+'</div>')}).join('')}

function visitBalance(v){return Math.max(0,v.amount-sum(state.records.filter(r=>r.visitId===v.id)))}
function dayStayTable(person){
 const visits=state.charges.filter(x=>x.category==='Estancia por día'&&(!person||x.person===person)&&x.date.startsWith(month()));
 return tbl(['Fecha de estancia','Residente','Tarifa','Falta por pagar',''],order(visits).map(v=>[(v.stayDates||[v.date]).map(fmt).join(', '),esc(v.person),cash(v.amount),cash(visitBalance(v)),actions(visitBalance(v)?btn('Registrar pago','visitPay',v.id):'Pagada',btn('Editar','editStay',v.id))]));
}
function scheduleFields(){
 return sel('Asistencia','schedule',['Un día','5 días a la semana','Más días / elegir días','Fechas específicas'])+inp('Hasta','until',today(),'date',false)+
 '<div class="wide" id="weekdays">'+['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'].map((n,i)=>'<label style="display:inline-block;margin:5px"><input style="width:auto" type="checkbox" name="weekday" value="'+i+'" '+(i>0&&i<6?'checked':'')+'> '+n+'</label>').join('')+'</div>'+
 label('Fechas específicas (DD/MM/AA, separadas por comas)','<textarea name="datesText"></textarea>',true)+'<p class="wide" id="staySummary"></p>';
}
function selectedStayDates(){
 const f=form.elements,start=fechaISO(f.stayDate.value),mode=f.schedule.value;
 if(mode==='Un día')return [start];
 if(mode==='Fechas específicas')return [...new Set(f.datesText.value.split(',').map(x=>fechaISO(x.trim())))].sort();
 const end=fechaISO(f.until.value);if(end<start)throw Error('La fecha final debe ser posterior o igual al inicio.');
 const wanted=mode==='5 días a la semana'?[1,2,3,4,5]:new FormData(form).getAll('weekday').map(Number),out=[];
 const d=new Date(start+'T12:00:00Z');
 for(let i=0;i<366&&d.toISOString().slice(0,10)<=end;i++,d.setUTCDate(d.getUTCDate()+1))if(wanted.includes(d.getUTCDay()))out.push(d.toISOString().slice(0,10));
 if(!out.length)throw Error('Selecciona al menos un día de asistencia.');
 if(end>new Date(new Date(start+'T12:00:00Z').getTime()+365*86400000).toISOString().slice(0,10))throw Error('Selecciona un periodo de hasta un año.');
 return out;
}
function setupSchedule(existing){
 const f=form.elements;if(existing?.length>1){f.schedule.value='Fechas específicas';f.datesText.value=existing.map(fmt).join(', ');}
 const refresh=()=>{
 const m=f.schedule.value;f.until.closest('label').hidden=['Un día','Fechas específicas'].includes(m);$('weekdays').hidden=m!=='Más días / elegir días';f.datesText.closest('label').hidden=m!=='Fechas específicas';
 try{const dates=selectedStayDates();$('staySummary').textContent=dates.length+' día(s) · Total '+cash(dates.length*(+f.tariff.value||0));}catch(e){$('staySummary').textContent=e.message}
 };
 $('fields').oninput=refresh;f.schedule.onchange=refresh;refresh();
}
function calendarForStay(){
 const input=form.elements.stayDate;if(!input)return;
 const picker=document.createElement('input');picker.type='date';picker.setAttribute('aria-label','Calendario de estancia');picker.style.marginTop='6px';picker.value=input.value?fechaISO(input.value):today();
 const day=document.createElement('small');
 const update=()=>{try{picker.value=fechaISO(input.value);day.textContent=new Intl.DateTimeFormat('es-MX',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(picker.value+'T12:00:00Z'));}catch{day.textContent=''}};
 picker.onchange=()=>{input.value=fmt(picker.value);input.dispatchEvent(new Event('input',{bubbles:true}));update()};
 input.addEventListener('input',update);input.addEventListener('click',()=>{try{picker.showPicker()}catch{picker.focus()}});input.after(picker,day);update();
}
