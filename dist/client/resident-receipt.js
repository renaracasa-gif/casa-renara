// Casa Renara's administrative receipt: vector layout, original brand asset,
// and live payment values. No image of another resident's receipt is used.
async function residentPaymentReceiptBlob(r,s,resources={}){
 const PDFLib=resources.pdfLib||(await script('/vendor/pdf-lib.min.js'),globalThis.PDFLib);
 const pdf=await PDFLib.PDFDocument.create(),font=await pdf.embedFont(PDFLib.StandardFonts.Helvetica),bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold),italic=await pdf.embedFont(PDFLib.StandardFonts.HelveticaOblique);
 let logoBytes=resources.logo;
 if(!logoBytes){const logoResponse=await fetch('/logo.png');if(!logoResponse.ok)throw Error('No se pudo cargar el logotipo del comprobante.');logoBytes=await logoResponse.arrayBuffer();}
 const logo=await pdf.embedPng(logoBytes);
 const W=842,H=595.28,M=60, R=W-M, ink=PDFLib.rgb(.07,.07,.06),cream=PDFLib.rgb(253/255,253/255,246/255),olive=PDFLib.rgb(.46,.47,.32),sage=PDFLib.rgb(.65,.65,.51);
 const safe=v=>Array.from(String(v??'').replace(/[\r\n\t]+/g,' ').trim()).map(ch=>{try{font.encodeText(ch);return ch}catch{return '-'}}).join('');
 const conceptRows=(r.concepts?.length?r.concepts:[{category:r.category,amount:r.amount}]).map(c=>safe(c.category||'Concepto')+' · '+cash(c.amount));
 const note=safe(r.receiptNote??r.note??'');
 const range=receiptCoverage(s,r);
 const coverage=receiptRangeText(range)||(typeof r.coverage==='string'?r.coverage.replace(/\b(\d{2})\/(\d{2})\/(\d{2})\b/g,'$1/$2/20$3'): '')||'—';
 const currencyWords=n=>{const cents=Math.round(n*100),whole=Math.floor(cents/100);let w=words(whole).replace(/veintiuno$/,'veintiún').replace(/uno$/,'un');return w.toUpperCase()+(whole>=1000000&&whole%1000000===0?' DE':'')+(whole===1?' PESO ':' PESOS ')+String(cents%100).padStart(2,'0')+'/100 M.N.'};
 const dateText=receiptISO(r.date)?new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(r.date+'T12:00:00Z')).toUpperCase():'FECHA POR CONFIRMAR';
 let page=pdf.addPage([W,H]);
 const rect=(x,top,w,h,opts={})=>page.drawRectangle({x,y:H-top-h,width:w,height:h,...opts});
 const line=(x1,x2,top,thickness=.65,color=ink)=>page.drawLine({start:{x:x1,y:H-top},end:{x:x2,y:H-top},thickness,color});
 function text(value,x,top,size=14,face=font,max=Infinity,align='left',color=ink){
  const t=safe(value)||'—',fs=Math.min(size,max/Math.max(.01,face.widthOfTextAtSize(t,1))),width=face.widthOfTextAtSize(t,fs);
  page.drawText(t,{x:align==='center'?x-width/2:x,y:H-top-fs,size:fs,font:face,color});
 }
 function box(value,x,top,w,h=26,size=14){rect(x,top,w,h,{borderColor:ink,borderWidth:.65});text(value,x+w/2,top+(h-size)/2-1,size,font,w-12,'center');}
 function check(x,top,label,checked){rect(x,top,15,15,{borderColor:ink,borderWidth:.65});if(checked)text('X',x+7.5,top+1,12,bold,13,'center');text(label,x+24,top,14);}
 function base(){rect(0,0,W,H,{color:cream});}
 function footer(){
  page.drawSvgPath('M 0 487 C 270 622 572 612 842 467 L 842 595.28 L 0 595.28 Z',{x:0,y:H,color:sage});
  page.drawSvgPath('M 0 492 C 252 600 508 637 842 526 L 842 595.28 L 0 595.28 Z',{x:0,y:H,color:olive});
  text('ESTE DOCUMENTO CONSTITUYE UN COMPROBANTE ADMINISTRATIVO DE PAGO.',W/2,477,10.4,italic,710,'center');
  text('PARA CUALQUIER DUDA O ACLARACIÓN COMUNICARSE CON:',W/2,490,10.4,italic,710,'center');
  text('ELIZA HUERTA',W/2,511,11,font,500,'center');
  text('ADMINISTRACIÓN Y PAGOS',W/2,527,10.4,font,500,'center');
  text('22 21 55 26 64',W/2,557,11,font,300,'center');
 }
 base();
 text('COMPROBANTE',217,41,33,bold,400,'center');text('DE PAGO',217,74,33,bold,400,'center');
 const lw=126,lh=logo.height*lw/logo.width;page.drawImage(logo,{x:R-lw,y:H-24-lh,width:lw,height:lh});
 rect(M,140,R-M,6,{color:sage});
 text('FOLIO',M+7,158,14);box(r.folio,121,152,250);
 text('FECHA',434,158,14);box(dateText,487,152,295);
 text('NOMBRE DEL RESIDENTE',M+7,205,14);text('NOMBRE DE QUIEN REALIZA EL PAGO',434,205,14,font,348);
 box(r.person,67,230,344);box(r.payer,434,230,348);
 text('CONCEPTO',67,276,14);
 const rows=[...conceptRows]; if(note)rows.push('OBSERVACIONES: '+note);
 const visible=rows.length>4?[...rows.slice(0,3),'Ver desglose completo en la página siguiente']:rows;
 const count=Math.max(2,visible.length),start=268,rowH=count>2?16:26;
 for(let i=0;i<count;i++)box(visible[i]||' ',165,start+i*(rowH+3),617,rowH,count>2?11:14);
 const amountTop=start+count*(rowH+3)+6;
 text('IMPORTE',67,amountTop+6,14);
 box(cash(r.amount)+' ('+currencyWords(r.amount)+')',165,amountTop,617,26,14);
 const methodTop=amountTop+36;
 text('FORMA DE PAGO',67,methodTop,14);
 check(217,methodTop,'EFECTIVO',r.account==='Efectivo');
 check(339,methodTop,'TRANSFERENCIA BANCARIA',r.account==='Banco');
 const rangeTop=methodTop+29;
 text('PERIODO QUE CUBRE',67,rangeTop+8,13,font,160);
 box(coverage,229,rangeTop,190,32,12);
 text('REFERENCIA / NO.',434,rangeTop+1,13);text('OPERACIÓN',434,rangeTop+16,13);
 box(r.ref||'—',575,rangeTop,207,32,13);
 footer();
 // Preserve all data if a receipt has an unusually long breakdown.
 if(rows.length>4||rows.some(t=>t.length>155)){
  page=pdf.addPage([W,H]);base();text('DESGLOSE DE COMPROBANTE '+r.folio,M,32,19,bold,R-M);let top=70;
  for(const row of rows){const chunks=[];let current='';for(const word of row.split(' ')){if(current&&font.widthOfTextAtSize(current+' '+word,12)>R-M){chunks.push(current);current=word}else current+=(current?' ':'')+word}if(current)chunks.push(current);
   for(const chunk of chunks){if(top>H-48){page=pdf.addPage([W,H]);base();top=40;}text(chunk,M,top,12,font,R-M);top+=20;}
  }
 }
 return new Blob([await pdf.save()],{type:'application/pdf'});
}
