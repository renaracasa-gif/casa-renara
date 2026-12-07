// Internal payment receipt. No payroll is recalculated or posted on download.
async function payrollReceiptBlob(r){
 if(!r||r.voided||r.receiptStatus==='Cancelado'||!r.folio)throw Error('Primero emite un comprobante del pago registrado.');
 await script('/vendor/pdf-lib.min.js');
 const model=payrollReceiptModel(state,r),doc=await PDFLib.PDFDocument.create(),font=await doc.embedFont(PDFLib.StandardFonts.Helvetica),bold=await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
 const W=595.28,H=841.89,M=35,R=W-M,green=PDFLib.rgb(.13,.27,.20),sage=PDFLib.rgb(.92,.96,.93),ink=PDFLib.rgb(.12,.17,.14),muted=PDFLib.rgb(.36,.42,.38),rule=PDFLib.rgb(.84,.88,.85),red=PDFLib.rgb(.60,.19,.17),white=PDFLib.rgb(1,1,1);
 const clean=t=>String(t??'').replace(/[^\x20-\xff\n]/g,ch=>ch==='−'?'-':ch==='–'||ch==='—'?'-':' ').replace(/\r/g,'');
 const page=doc.addPage([W,H]),top=H-89,bodyBottom=47,ops=[];let y=top;
 const text=(v,x,yy,size=9.5,f=font,color=ink)=>ops.push({type:'text',v:clean(v),x,y:yy,size,font:f,color});
 const right=(v,yy,size=9.5,f=font,color=ink)=>{const t=clean(v);text(t,R-f.widthOfTextAtSize(t,size),yy,size,f,color)};
 const rect=(x,yy,width,height,color)=>ops.push({type:'rect',x,y:yy,width,height,color});
 const line=(x1,y1,x2,y2,color=rule,thickness=.6)=>ops.push({type:'line',x1,y1,x2,y2,color,thickness});
 function wrap(v,f,size,width){const out=[];for(const paragraph of clean(v).split('\n')){let row='';for(let word of paragraph.split(/\s+/)){while(f.widthOfTextAtSize(word,size)>width){let cut=1;while(cut<word.length&&f.widthOfTextAtSize(word.slice(0,cut+1),size)<=width)cut++;if(row)out.push(row);row='';out.push(word.slice(0,cut));word=word.slice(cut)}const next=row?row+' '+word:word;if(f.widthOfTextAtSize(next,size)>width&&row){out.push(row);row=word}else row=next}out.push(row||' ')}return out}
 function heading(t){text(t,M,y,11,bold,green);y-=15}
 function paragraph(t,size=9.5,color=ink){for(const row of wrap(t,font,size,W-2*M)){text(row,M,y,size,font,color);y-=size+3}}
 function moneyRow(label,amount,heavy=false,color=ink){const f=heavy?bold:font,ls=wrap(label,f,9.5,385);ls.forEach((l,i)=>text(l,M,y-i*11,9.5,f,color));right(cash(amount),y,9.5,f,color);y-=ls.length*11+4}
 // Keep the header and footer at a fixed readable size, then lay out the whole body.
 page.drawRectangle({x:0,y:H-65,width:W,height:65,color:green});
 const header=(v,x,yy,size,f=font)=>page.drawText(clean(v),{x,y:yy,size,font:f,color:white});
 header('CASA RENARA',M,H-26,16,bold);header('COMPROBANTE DE PAGO DE NÓMINA',M,H-46,9,bold);
 header(model.folio,R-bold.widthOfTextAtSize(clean(model.folio),12),H-26,12,bold);header('MXN',R-font.widthOfTextAtSize('MXN',9),H-46,9);
 heading(model.partial?'Abono parcial registrado':'Pago registrado');
 paragraph('Colaborador: '+model.person,11);if(r.person&&model.person!==r.person)paragraph('Nombre en el registro de nómina: '+r.person,8.5,muted);paragraph('Fecha efectiva: '+fmt(model.date)+'   |   Periodo: '+model.periodLabel);paragraph('Método: '+model.method+(model.account&&model.account!==model.method?'   |   Cuenta: '+model.account:''));y-=6;
 heading(model.correctedExpectedNet==null?'Desglose de conceptos':'Desglose de conceptos · corregido');
 const showCoverage=!model.partial&&!model.legacy&&model.lines.some(l=>l.paid>0),conceptSize=9.5,colWidth=showCoverage?310:395;
 rect(M,y-6,W-2*M,18,sage);text('Concepto',M+5,y,9.5,bold,green);if(showCoverage)text('Devengado',R-172,y,9,bold,green);right(showCoverage?'Cubierto antes':'Importe',y,9.5,bold,green);y-=19;
 for(const l of model.lines){
  const ls=wrap(l.description,font,conceptSize,colWidth),height=ls.length*11+4;
  ls.forEach((row,i)=>text(row,M+5,y-i*11,conceptSize,font,ink));
  const value=clean(cash(l.amount));if(showCoverage){text(value,R-90-bold.widthOfTextAtSize(value,9.5),y,9.5,bold,l.amount<0?red:ink);right(cash(l.paid),y,9.5,font,muted)}else right(value,y,9.5,bold,l.amount<0?red:ink);
  y-=height;line(M,y+9,R,y+9);
 }
 if(model.unallocated)moneyRow('Diferencia de cobertura histórica no desglosada',model.unallocated);
 y-=8;heading('Resumen del pago');
 moneyRow(model.partial?'Total aplicado con este abono':model.legacy?'Importe cubierto en este pago':'Devengado del periodo',model.gross,true);
 if(!model.partial&&!model.legacy)moneyRow('Cubierto previamente',model.prior?-model.prior:0,false,muted);
 for(const d of model.deductions)moneyRow(d.description,-d.amount,false,red);
 if(model.correctedExpectedNet!=null){moneyRow('Total de incidencias (incluido en el devengado)',-model.incidenceTotal,false,muted);moneyRow('Neto calculado tras la corrección',model.correctedExpectedNet,true,green);if(model.correctionDifference!==0)moneyRow('Diferencia entre pago registrado y neto corregido',model.correctionDifference,true,red);}
 rect(M,y-27,W-2*M,39,sage);text(model.correctedExpectedNet==null?'NETO EFECTIVAMENTE ENTREGADO':'IMPORTE REGISTRADO COMO PAGADO',M+8,y-3,9.5,bold,green);right(cash(model.net),y-12,17,bold,green);y-=43;
 if(model.correctedExpectedNet!=null){paragraph('Corrección de incidencias del 16 al 22/11/26: 7 días, salario diario de $466.6667. Se conserva el pago original y el folio, sin crear un nuevo movimiento financiero.',8.5,muted);if(model.correctionDifference!==0)paragraph('La diferencia se muestra para conciliar el importe registrado con lo efectivamente entregado; no constituye un nuevo pago ni un descuento automático.',8.5,muted);y-=4}
 if(model.legacy){paragraph('Registro histórico: se muestran únicamente los conceptos conservados en el pago original. No se recalcula el sueldo.',8.5,muted);y-=4}
 if(model.partial){paragraph('Este comprobante acredita únicamente el abono registrado, no la liquidación total del periodo.',8.5,muted);y-=4}
 heading('Observaciones');paragraph(model.note||'Sin observaciones.');y-=17;
 line(M+15,y-13,W/2-15,y-13,muted,.7);line(W/2+15,y-13,R-15,y-13,muted,.7);
 text('Firma del colaborador',M+15,y-25,9,font,muted);text('Firma de administración',W/2+15,y-25,9,font,muted);y-=30;
 // Fit every concept, note and signature on the SAME A4 sheet, shrinking the
 // body only when needed. No truncated notes, dropped rows, or additional pages.
 const scale=Math.min(1,(top-bodyBottom)/(top-y)),offset=(W-(W-2*M)*scale)/2,xx=x=>offset+(x-M)*scale,yy=v=>top-(top-v)*scale;
 for(const o of ops){if(o.type==='text')page.drawText(o.v,{x:xx(o.x),y:yy(o.y),size:o.size*scale,font:o.font,color:o.color});else if(o.type==='rect')page.drawRectangle({x:xx(o.x),y:yy(o.y),width:o.width*scale,height:o.height*scale,color:o.color});else page.drawLine({start:{x:xx(o.x1),y:yy(o.y1)},end:{x:xx(o.x2),y:yy(o.y2)},thickness:o.thickness*scale,color:o.color});}
 page.drawText('Comprobante interno administrativo · Casa Renara',{x:M,y:27,size:8,font,color:muted});const footer='Página 1 / 1';page.drawText(footer,{x:R-font.widthOfTextAtSize(footer,8),y:27,size:8,font,color:muted});
 return new Blob([await doc.save()],{type:'application/pdf'});
}
function payrollReceiptCorrectionForm(r){
 if(!r||!isActualPayrollPayment(r)||!r.folio)return toast('Selecciona un comprobante emitido de un pago de nómina vigente.');
 const model=payrollReceiptModel(state,r),account=r.account||'',method=r.method||'';
 const oldOptions=(values,old)=>values.includes(old)?values:[old,...values];
 const concepts=model.lines.map((l,i)=>inp('Concepto '+(i+1)+' · '+cash(l.amount)+(l.paid?' · cubierto '+cash(l.paid):''),'receiptLine'+i,l.description)).join('');
 const deductions=model.deductions.map((l,i)=>inp('Descuento '+(i+1)+' · '+cash(l.amount),'receiptDeduction'+i,l.description)).join('');
 const history=(r.history||[]).map(h=>[fmt(h.at?.slice(0,10)),esc(h.reason||'Edición'),esc(h.actor||'')]);
 openForm('Corregir comprobante '+r.folio,'<p class="wide payroll-callout"><strong>'+esc(r.person)+' · '+cash(r.amount)+'</strong><br>Periodo: '+esc(model.periodLabel)+'<br>El folio, importe, periodo y guardias cubiertas se conservan. Corrige los datos impresos o los datos reales del pago; no se generará otro egreso.</p>'+
 inp('Nombre completo en el comprobante','receiptName',model.person)+inp('Fecha efectiva del pago','date',r.date,'date')+
 sel('Cuenta de salida (si no consta, dejar igual)','account',oldOptions(acct,account),account)+sel('Método de pago (si no consta, dejar igual)','method',oldOptions(['Efectivo','Transferencia','Tarjeta'],method),method)+
 '<label class="wide"><input type="checkbox" name="confirmPaymentData" value="yes"> Si modifiqué fecha, cuenta o método, confirmo que corresponden al dinero realmente entregado. Se actualizará también el movimiento contable existente.</label>'+
 '<div class="wide payroll-callout"><strong>Desglose del comprobante</strong><p>Puedes corregir los nombres de los conceptos y descuentos. Los importes se conservan; para cambiar el cálculo usa el apartado de ajustes de nómina.</p></div>'+concepts+deductions+
 label('Observaciones del comprobante','<textarea name="note" rows="4">'+esc(model.note)+'</textarea>',true)+
 label('Motivo de la corrección','<textarea name="reason" rows="2" required maxlength="1000"></textarea>',true)+sel('Descargar comprobante corregido','receiptDownload',['Sí','No'],'Sí')+
 (history.length?'<details class="wide"><summary>Historial de cambios</summary>'+tbl(['Fecha','Motivo','Usuario'],history)+'</details>':''),async d=>{
  const id=await saveData('payrollReceiptCorrect',{id:r.id,name:d.receiptName,date:d.date,account:d.account||'',method:d.method||'',confirmPaymentData:d.confirmPaymentData==='yes',lines:model.lines.map((_,i)=>d['receiptLine'+i]),deductions:model.deductions.map((_,i)=>d['receiptDeduction'+i]),note:d.note||'',reason:d.reason});
  if(d.receiptDownload==='Sí')setTimeout(()=>Promise.resolve().then(()=>receipt(state.records.find(x=>x.id===id))).catch(()=>toast('Corrección guardada. Descarga el comprobante desde Historial.')),0);
 });
}
function payrollReceiptForm(r){
 if(r?.folio&&isActualPayrollPayment(r))return payrollReceiptCorrectionForm(r);
 const cancelled=r.receiptStatus==='Cancelado',title=cancelled?'Reemitir comprobante':r.folio?'Editar observaciones del comprobante':'Emitir comprobante de nómina';
 openForm(title,'<p class="wide payroll-callout">'+esc(r.person)+' · '+fmt(r.date)+' · '+cash(r.amount)+'<br>Se conserva el pago original, su fecha y su importe. No se registra un nuevo egreso.</p>'+label('Observaciones del comprobante','<textarea name="note" rows="4">'+esc(r.receiptNote??r.note??'')+'</textarea>',true)+(cancelled?inp('Motivo de reemisión','reason'):''),
 async d=>{await saveData('payrollReceipt',{id:r.id,note:d.note,reason:d.reason});try{await receipt(state.records.find(x=>x.id===r.id))}catch{toast('Comprobante emitido. Descárgalo desde Historial.')}});
}
function payrollReceiptOpen(id){
 const r=state.records.find(r=>r.id===id);
 if(!r||r.voided||!r.date)return toast('No se encontró un pago vigente con fecha.');
 if(!r.folio||r.receiptStatus==='Cancelado')return payrollReceiptForm(r);
 return viewReceipt(r).catch(err=>toast(err.message));
}
function payrollPeriodReceiptPanel(person,anchor){
 const p=state.staff.find(x=>x.name===person),e=employment(p||{}),period=e.frequency==='Por guardia realizada'?null:salaryPeriodForDate(p||{},anchor),rows=payrollPeriodRecords(state,person,period,anchor);
 if(rows.length===1)return payrollReceiptOpen(rows[0].id);
 panel('Comprobantes · '+person,'<p>Elige un pago registrado. Cada comprobante corresponde al importe realmente entregado, sin duplicar egresos.</p>'+tbl(['Fecha de pago','Periodo','Importe','Folio',''],rows.map(r=>[fmt(r.date),esc(payrollReceiptModel(state,r).periodLabel),cash(r.amount),esc(r.folio||'Sin emitir'),actions(btn('Comprobante','payrollReceipt',r.id),r.folio&&isActualPayrollPayment(r)?btn('Corregir comprobante','payrollReceiptCorrect',r.id):'')])));
}
