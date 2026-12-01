const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=path.resolve(__dirname,'..'),c={Blob,console,Date,Intl,TextEncoder,TextDecoder,URL,setTimeout,clearTimeout,structuredClone};
vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(root,'dist/client/vendor/pdf-lib.min.js'),'utf8'),c);
vm.runInContext(['src/shared.js','src/planning.js','src/integrated-shared.js','src/roster-shared.js','src/payroll-v3.js','dist/client/payroll-receipt.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n'),c);
vm.runInContext(`const cash=v=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(v),fmt=formatDMY,script=async()=>{};const rec={id:'p1',kind:'Nómina',person:'Colaboradora de prueba',folio:'REN-TEST',date:'2026-11-30',amount:2913.33,account:'Banco',method:'Transferencia',settlementId:'s1',note:'Guardias y descuento de préstamo.'};const state={records:[rec],staff:[],shifts:[],payrollSettlements:[{id:'s1',recordId:'p1',period:{frequency:'Quincenal',start:'2026-11-16',end:'2026-11-30'},gross:5413.33,prior:0,deduction:2500,lines:[{description:'Sueldo fijo del periodo',amount:7000},...Array.from({length:7},(_,i)=>({description:(16+i)+'/11/26 · Permiso sin goce de sueldo',amount:-(Math.round((i+1)*700000/15)-Math.round(i*700000/15))/100})),...[[16,480],[22,400],[24,400],[26,400]].map(([d,amount])=>({description:d+'/11/26 · Noche',amount}))],deductions:[{type:'Préstamo',amount:2500}]}]};`,c);
(async()=>{
 for(const kind of ['normal','correction','long']){
  if(kind==='correction')vm.runInContext(`state.payrollSettlements[0].basisCorrection={lines:state.payrollSettlements[0].lines,gross:5413.33,expectedNet:2913.33,incidenceTotal:3266.67};rec.amount=3380`,c);
  if(kind==='long')vm.runInContext(`state.payrollSettlements[0].lines.push(...Array.from({length:35},(_,i)=>({description:'Concepto de prueba largo '+i+' y detalle de asistencia',amount:0,paid:0})));rec.note='Observación extensa '.repeat(250)`,c);
  const blob=await vm.runInContext('payrollReceiptBlob(rec)',c);assert.equal(blob.type,'application/pdf');assert(blob.size>1000);
  c.pdfBuffer=Array.from(new Uint8Array(await blob.arrayBuffer()));const count=await vm.runInContext('PDFLib.PDFDocument.load(new Uint8Array(pdfBuffer)).then(d=>d.getPageCount())',c);assert.equal(count,1,kind);
 }
 console.log('PASS payroll PDF: normal, corrected, and long receipt all one A4 page');
})().catch(e=>{console.error(e);process.exitCode=1});
