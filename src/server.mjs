const kinds=['Cobro','Gasto','Traslado','Nómina','Reembolso'];
const accounts=['Efectivo','Banco'];
const requireValue=(ok,message)=>{if(!ok)throw Error(message)};
function money(v,zero=false){requireValue(typeof v==='number'&&Number.isFinite(v)&&(zero?v>=0:v>0)&&v<=99999999&&Math.abs(v*100-Math.round(v*100))<0.00001,'Revisa el importe.')}
function date(v){requireValue(/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v,'Revisa la fecha.')}
function apply(s,action,d,actor){
 const integrated=integratedAction(s,action,d,actor);if(integrated)return integrated;
 const planned=planningAction(s,action,d,actor);if(planned)return planned;
 const handled=upgraded(s,action,d,actor);if(handled)return handled;
 const find=(arr,id)=>{const v=arr.find(x=>x.id===id);requireValue(v,'No se encontró el registro.');return v};
 if(action==='record'||action==='correct'){
 if(d.kind==='Gasto')d={...d,category:canonicalExpenseCategory(d.category)||'Otros'};
 if(d.kind==='Gasto'&&d.account==='Personal'&&d.reimbursable===false)requireValue(typeof d.person==='string'&&d.person.trim().length>0,'Selecciona un participante de inversión.');
 const old=action==='correct'?find(s.records,d.id):null;
 requireValue(kinds.includes(d.kind),'Tipo desconocido.');money(d.amount);date(d.date);
 requireValue(accounts.includes(d.account)||d.kind==='Gasto'&&d.account==='Personal','Selecciona la cuenta.');
 if(d.kind==='Traslado')requireValue(accounts.includes(d.to)&&d.to!==d.account,'Elige dos cuentas distintas.');
 if(d.kind==='Cobro'){requireValue(s.residents.some(r=>r.name===d.person),'Elige el residente.');requireValue(d.category,'Selecciona concepto.');if(['Mensualidad','Anticipo'].includes(d.category))requireValue(/^\d{4}-\d{2}$/.test(d.period),'Indica el mes que cubre el pago.');}
 if(d.kind==='Gasto'&&d.account==='Personal')requireValue(d.person,'Indica quién puso el dinero.');
 if(d.products){requireValue(Array.isArray(d.products),'Revisa productos.');for(const p of d.products){money(p.amount);requireValue(p.name,'Falta producto.')}requireValue(d.products.reduce((a,p)=>a+p.amount,0)<=d.amount+0.001,'Los productos exceden el ticket.');}
 if(d.kind==='Cobro'&&d.concepts){requireValue(Array.isArray(d.concepts)&&d.concepts.length>0&&d.concepts.length<=30,'Revisa los conceptos.');for(const c of d.concepts){money(c.amount);requireValue(c.category?.trim(),'Falta concepto.')}requireValue(moneyTotal(d.concepts)===d.amount,'El desglose debe sumar el pago.');}
 if(d.kind==='Cobro'){const expected=receiptMonthlyDefault(s,d);if(expected&&!d.coverageStart&&!d.coverageEnd)Object.assign(d,{coverageStart:expected.start,coverageEnd:expected.end});if(d.coverageStart||d.coverageEnd){date(d.coverageStart);date(d.coverageEnd);requireValue(d.coverageStart<=d.coverageEnd,'Revisa el periodo.');if(receiptIsMonthly(d)&&d.coverageEnd!==monthCoverage(d.coverageStart).end&&!(expected&&d.coverageStart===expected.start&&d.coverageEnd===expected.end))requireValue(d.coverageReason?.trim(),'Justifica el ajuste del periodo.');d.coverage=receiptRangeText({start:d.coverageStart,end:d.coverageEnd});}}
 if(d.requestId){const existing=s.records.find(r=>r.requestId===d.requestId);if(existing)return existing.id;}
 if(d.kind==='Cobro')residentPaymentGuard(s,d,old?.id);
 const r={...d,id:old?.id||crypto.randomUUID(),actor,folio:old?.folio||''};delete r.emit;
 if(d.emit&&!r.folio){requireValue(d.kind==='Cobro'&&d.payer&&d.coverage,'Indica quién pagó y el periodo para emitir el recibo.');r.folio='REN-'+String(s.seq=receiptNext(s)).padStart(4,'0');}
 if(old){requireValue(!old.voided&&!old.folio&&d.kind===old.kind,'Este registro ya tiene un recibo emitido.');Object.assign(old,r);}
 else{if(d.kind==='Reembolso'){const orig=find(s.records,d.link);requireValue(orig.account==='Personal'&&orig.reimbursable!==false&&!s.records.some(x=>x.kind==='Reembolso'&&x.link===d.link)&&orig.amount===d.amount,'Revisa el gasto por reembolsar.');}
 if(d.kind==='Nómina'){requireValue(d.person,'Elige al colaborador.');const ids=d.shiftIds||[];let total=0;for(const id of new Set(ids)){const shift=find(s.shifts,id);requireValue(shift.person===d.person&&shift.status==='Trabajada','La guardia debe estar confirmada y pendiente.');total+=shift.amount;shift.status='Pagada';shift.payment=r.id;}money(d.base||0,true);requireValue(Math.abs(d.amount-total-(d.base||0))<0.001,'El total de nómina cambió.');if(d.base)requireValue(d.period&&!s.records.some(x=>x.kind==='Nómina'&&x.person===d.person&&x.base&&x.period===d.period),'Ya existe pago de base para ese periodo.');}
 s.records.push(r);}return r.id;
 }
 if(action==='resident'||action==='staff'){const list=action==='resident'?s.residents:s.staff;requireValue(d.name?.trim(),'Falta nombre.');if(action==='resident'){money(d.fee,true);requireValue(Number.isInteger(d.day)&&d.day>=1&&d.day<=31,'Día inválido.');date(d.start);}else{money(d.base,true);money(d.rate,true);}
 const existing=list.find(x=>x.name===d.name);if(existing)Object.assign(existing,d);else list.push(d);return;}
 if(action==='charge'){date(d.date);money(d.amount);requireValue(s.residents.some(r=>r.name===d.person)&&d.category,'Revisa el residente y concepto.');s.charges.push({...d,id:crypto.randomUUID()});return;}
 if(action==='cut'){date(d.date);for(const a of accounts)money(d[a],true);s.cut=d;return;}
 if(action==='shift'){date(d.date);money(d.amount,d.status==='Programada'||d.slot==='Día');requireValue(d.person&&['Trabajada','Programada'].includes(d.status),'Revisa la guardia.');const old=d.id?find(s.shifts,d.id):null;requireValue(old?.status!=='Pagada','La guardia ya está pagada.');if(old)Object.assign(old,d);else s.shifts.push({...d,id:crypto.randomUUID()});return;}
 throw Error('Operación desconocida.');
}
const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store'}});
const staffDocumentTypes=['INE','Título','Cédula profesional','CV','Comprobante de domicilio','Contrato','Renuncia','Otros'];
const staffDocUUID=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function staffDocFileType(b){
 if(b.length>=5&&String.fromCharCode(...b.slice(0,5))==='%PDF-')return 'application/pdf';
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))return 'image/png';
 return '';
}
async function staffDocumentRoute(req,env,s,row,db,u){
 const path=u.pathname,collection=path==='/api/staff-documents',docs=s.staffDocuments||[],docId=collection?'':path.slice('/api/staff-documents/'.length),actor=req.headers.get('oai-authenticated-user-email');
 const missing=()=>json({error:'Documento no encontrado.'},404);
 if(!env.BUCKET)return json({error:'Almacenamiento de documentos no disponible.'},503);
 if(!collection&&!staffDocUUID(docId))return missing();
 if(req.method==='GET'&&!collection){
  const doc=docs.find(x=>x.id===docId&&s.staff.some(p=>p.documentProfileId===x.profileId));if(!doc)return missing();
  const obj=await env.BUCKET.get('staff-document/'+doc.id);if(!obj)return missing();
  const ext={'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png'}[doc.contentType],filename=doc.filename||('Documento'+ext);
  return new Response(obj.body,{headers:{'content-type':doc.contentType,'content-disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(filename).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()),'cache-control':'private, no-store, max-age=0','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",'referrer-policy':'no-referrer'}});
 }
 if(req.method!=='POST')return json({error:'Operación no permitida.'},405);
 let uploadedKey=null,result;
 if(collection){
  requireValue(Number(req.headers.get('content-length')||0)<=10_500_000,'Adjunta un archivo de hasta 10 MB.');
  const f=await req.formData(),index=Number(f.get('index')),p=s.staff[index],name=f.get('name'),requestId=f.get('requestId'),type=f.get('type'),file=f.get('file');
  requireValue(f.get('index')!==null&&Number.isInteger(index)&&index>=0&&p&&p.name===name,'La ficha cambió. Vuelve a abrirla.');
  requireValue(staffDocUUID(requestId),'No se pudo identificar la carga.');
  const prior=docs.find(x=>x.requestId===requestId);
  if(prior){requireValue(prior.profileId===p.documentProfileId,'La carga corresponde a otra ficha.');return json({id:prior.id,state:s,rev:row.rev});}
  if(f.get('rev')===null||Number(f.get('rev'))!==row.rev)return json({error:'Los datos cambiaron. Recarga la aplicación antes de adjuntar.'},409);
  requireValue(staffDocumentTypes.includes(type),'Selecciona el tipo de documento.');
  requireValue(file&&typeof file.arrayBuffer==='function'&&file.size>0&&file.size<=10_000_000,'Adjunta un archivo PDF, JPG o PNG de hasta 10 MB.');
  const data=await file.arrayBuffer(),contentType=staffDocFileType(new Uint8Array(data));requireValue(contentType,'Formato no compatible. Utiliza PDF, JPG o PNG.');
  const extension={'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png'}[contentType];
  // File names are display metadata only, never storage paths or executable content.
  const cleaned=String(file.name||'Documento').split(/[\\/]/).pop().replace(/[\x00-\x1F\x7F]/g,'').trim().slice(0,180);
  const filename=(cleaned.replace(/\.[^.]+$/,'')||'Documento')+extension;
  const profileId=p.documentProfileId||(p.documentProfileId=crypto.randomUUID()),id=crypto.randomUUID(),doc={id,profileId,requestId,type,filename,contentType,bytes:file.size,note:String(f.get('note')||'').trim().slice(0,500),at:new Date().toISOString(),by:actor,archived:false,history:[]};
  uploadedKey='staff-document/'+id;
  await env.BUCKET.put(uploadedKey,data,{httpMetadata:{contentType,cacheControl:'private, no-store'}});
  (s.staffDocuments??=[]).push(doc);result=id;
 }else{
  const d=await req.json(),doc=docs.find(x=>x.id===docId),p=doc&&s.staff[d.index];
  if(!doc)return missing();
  requireValue(Number.isInteger(d.index)&&p&&p.name===d.name&&p.documentProfileId===doc.profileId,'El documento no corresponde a esta ficha.');
  if(d.rev!==row.rev)return json({error:'Los datos cambiaron. Recarga la aplicación antes de modificar el expediente.'},409);
  requireValue(['archive','restore'].includes(d.action),'Operación no permitida.');
  const archived=d.action==='archive';
  if(!!doc.archived===archived)return json({id:doc.id,state:s,rev:row.rev});
  (doc.history??=[]).push({action:d.action,at:new Date().toISOString(),by:actor});doc.archived=archived;result=doc.id;
 }
 const saved=await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(JSON.stringify(s),row.rev).run();
 if(!saved.meta.changes){if(uploadedKey)try{await env.BUCKET.delete(uploadedKey)}catch{}return json({error:'Los datos cambiaron. Recarga la aplicación y vuelve a intentar.'},409)}
 return json({id:result,state:s,rev:row.rev+1});
}
// The photo namespace is independent of financial and employee attachments.
// A photo is served only when it belongs to a visible, authorized inventory or activity record.
const assetPhotoLimit=5_000_000,assetPhotoMax=20,assetPhotosPerSave=5;
function assetPhotoType(b){
 const type=staffDocFileType(b);if(type==='image/jpeg'||type==='image/png')return type;
 if(b.length>=12&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP')return 'image/webp';
 return '';
}
async function evidencePhotoRoute(req,env,s,row,db,u,role,activity=false){
 if(role==='Personal de cocina')return json({error:'Acceso restringido a fotografías.'},403);
 if(!activity&&role==='Colaborador')return json({error:'No tienes acceso al inventario.'},403);
 const actor=opsActor(req,role),admin=role==='Administración',base=activity?'/api/ops/activity-photos':'/api/ops/asset-photos',collection=u.pathname===base;
 const action=activity?'teamActivity':'assetSave',prefix=activity?'activity-photo/':'asset-photo/';
 const records=()=>activity?(s.operations?.teamActivities||[]):(s.operations?.assets||[]);
 const visible=a=>activity?!a.archived:opsAssetVisible(s,a,admin,opsHouseholdAccess(s,actor));
 const missing=()=>json({error:'Fotografía no encontrada.'},404);
 if(!env.BUCKET)return json({error:'Almacenamiento de fotografías no disponible.'},503);
 if(!collection&&req.method==='GET'){
  const ids=u.pathname.slice(base.length+1).split('/');if(ids.length!==2||!ids.every(staffDocUUID))return missing();
  const [assetId,photoId]=ids,a=records().find(x=>x.id===assetId);
  if(!a||!visible(a))return missing();
  const photo=(a.photos||[]).find(x=>x.id===photoId);if(!photo)return missing();
  const obj=await env.BUCKET.get(prefix+assetId+'/'+photoId);if(!obj)return missing();
  return new Response(obj.body,{headers:{'content-type':photo.contentType,'content-disposition':(u.searchParams.has('download')?'attachment':'inline')+"; filename*=UTF-8''"+encodeURIComponent(photo.filename).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()),'cache-control':'private, no-store, max-age=0','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",'referrer-policy':'no-referrer'}});
 }
 if(!collection||req.method!=='POST')return json({error:'Operación no permitida.'},405);
 requireValue(Number(req.headers.get('content-length')||0)<=25_500_000,'Selecciona hasta 5 fotos de 5 MB cada una.');
 let form;try{form=await req.formData()}catch{return json({error:'La carga de fotografías se interrumpió o llegó incompleta. Conserva el formulario y vuelve a guardar.'},503)}
 const d=JSON.parse(String(form.get('data')||'null')),rev=Number(form.get('rev')),files=form.getAll('photo');
 requireValue(d&&typeof d==='object'&&staffDocUUID(d.requestId),'No se pudo identificar la operación.');
 const prior=(s.operations?.audit||[]).find(x=>x.requestId===d.requestId&&x.actor.id===actor.id);
 const week=teamWeek(u.searchParams.get('week')),indicatorMonth=u.searchParams.get('indicatorMonth');if(indicatorMonth)teamIndicatorMonth(indicatorMonth);
 const reply=(id,revision)=>json({id,rev:revision,state:opsView(s,role,actor,week,indicatorMonth)});
 // Repeated requests after a lost response must not create duplicate assets or photos.
 if(prior){
  const old=records().find(x=>x.id===prior.result);
  requireValue(prior.action===action&&old&&(!d.id||d.id===old.id)&&visible(old),'La operación no corresponde a esta ficha.');
  return reply(old.id,row.rev);
 }
 if(form.get('rev')===null||!Number.isSafeInteger(rev)||rev!==row.rev)return json({error:'Los datos cambiaron. Actualiza y vuelve a intentar.'},409);
 requireValue(files.length>=1&&files.length<=assetPhotosPerSave,'Selecciona de 1 a 5 fotografías.');
 const prepared=[];
 for(const file of files){
  requireValue(file&&typeof file.arrayBuffer==='function'&&file.size>0&&file.size<=assetPhotoLimit,'Cada fotografía debe pesar hasta 5 MB.');
  const bytes=await file.arrayBuffer(),contentType=assetPhotoType(new Uint8Array(bytes));requireValue(contentType,'Formato de fotografía no compatible. Usa JPG, PNG o WEBP.');
  const ext={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}[contentType];
  const name=String(file.name||'Fotografía').split(/[\\/]/).pop().replace(/[\x00-\x1F\x7F]/g,'').trim().slice(0,150);
  prepared.push({bytes,photo:{id:crypto.randomUUID(),filename:(name.replace(/\.[^.]+$/,'')||'Fotografía')+ext,contentType,bytes:file.size,at:new Date().toISOString(),by:actor.email}});
 }
 // Apply the same permissions, field validation, and history as an ordinary asset edit.
 // No storage writes occur until asset validation and the total photo count pass.
 const id=opsApply(s,action,d,actor),a=records().find(x=>x.id===id);
 requireValue(a&&visible(a)&&!a.archived,'No tienes permiso para modificar esta ficha.');
 requireValue((a.photos||[]).length+prepared.length<=assetPhotoMax,'Cada ficha admite hasta 20 fotografías.');
 const uploaded=[];
 const cleanup=async()=>{for(const key of uploaded){try{await env.BUCKET.delete(key)}catch{}}};
 try{
  for(const {bytes,photo} of prepared){
   const key=prefix+id+'/'+photo.id;
   // Record the unique new key before the put so a partial storage failure can be cleaned up.
   uploaded.push(key);
   await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:photo.contentType,cacheControl:'private, no-store'}});
  }
 }catch{await cleanup();return json({error:'No se pudieron cargar las fotografías. No se guardó la ficha; vuelve a intentar.'},503)}
 (a.photos??=[]).push(...prepared.map(x=>x.photo));
 // If the DB request itself throws, its outcome may be unknown: do not delete possibly
 // committed photos. A retry with the same operation id resolves a successful commit.
 const saved=await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(JSON.stringify(s),rev).run();
 if(!saved.meta.changes){await cleanup();return json({error:'Los datos cambiaron. Actualiza y vuelve a intentar.'},409)}
 return reply(id,rev+1);
}
export default {async fetch(req,env){
 const u=new URL(req.url), path=u.pathname;
 if(!req.headers.get('oai-authenticated-user-id'))return new Response('Inicia sesión para abrir Casa Renara.',{status:403});
 if(!['/','/index.html','/operaciones'].includes(path)&&!path.startsWith('/api/'))return req.method==='GET'&&env.ASSETS?env.ASSETS.fetch(req):new Response('No encontrado',{status:404});
 try{
 if(!env.DB)return json({error:'Base de datos no conectada.'},503);
 if(req.method!=='GET'&&req.headers.get('origin')!==u.origin)return json({error:'Origen inválido.'},403);
 const db=env.DB;
 let row=await db.prepare('SELECT rev,body FROM caja WHERE id=1').first();
 if(!row)return json({error:'Datos pendientes de restauración. La aplicación no inicializa ni sustituye datos automáticamente.'},503);
 let s=JSON.parse(row.body);
 // Provision only the authorized batch from a secret, using the same CAS as manual
 // access settings. A retry cannot re-enable a previously deactivated operator.
 for(let attempt=0;opsProvisionConfiguredAccess(s,req,env);attempt++){
  const saved=await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(JSON.stringify(s),row.rev).run();
  if(saved.meta.changes){row.rev++;break}
  if(attempt>=2)return json({error:'El acceso está siendo actualizado. Vuelve a intentar.'},409);
  row=await db.prepare('SELECT rev,body FROM caja WHERE id=1').first();s=JSON.parse(row.body);
 }
 const role=opsRole(s,req,env);
 if(!role)return path.startsWith('/api/')?json({error:'No tienes permiso para acceder a Casa Renara.'},403):new Response('Acceso restringido. Contacta a administración para que habilite tu cuenta.',{status:403,headers:{'cache-control':'no-store'}});
 if(path==='/'||path==='/index.html'||path==='/operaciones')return new Response(role==='Administración'&&path!=='/operaciones'?HTML:OPS_HTML,{headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-store'}});
 if(path==='/api/ops/food-plan'&&req.method==='GET'){
  if(!['Administración','Encargada'].includes(role))return json({error:'Acceso restringido a cocina.'},403);
  return json({plan:foodPlan(s,Object.fromEntries(u.searchParams)),rev:row.rev});
 }
 if(path==='/api/ops/state'&&req.method==='GET')return json({state:opsView(s,role,opsActor(req,role),u.searchParams.get('week'),u.searchParams.get('indicatorMonth')),rev:row.rev});
 if(path==='/api/ops/save'&&req.method==='POST'){
  const week=teamWeek(u.searchParams.get('week')),indicatorMonth=u.searchParams.get('indicatorMonth');if(indicatorMonth)teamIndicatorMonth(indicatorMonth);const {action,data,rev}=await req.json();const actor=opsActor(req,role);
  // A retry after a lost connection must return the original committed operation
  // even with an old revision. No second movement or revision is created.
  const pharmacyAction=action==='pharmacyAdministration'&&opsCanAdminister(s,actor)||['pharmacySave','pharmacyReceiveBatch','stock','pharmacyPrnUse','pharmacyReplacement'].includes(action)&&['Administración','Encargada','Personal de farmacia'].includes(role);
  const previous=pharmacyAction&&typeof data?.requestId==='string'&&(s.operations?.audit||[]).find(a=>a.requestId===data.requestId&&a.actor?.id===actor.id&&a.action===action);
  if(previous){const summary=previous.summary;const visibleSummary=summary&&(role==='Administración'||summary.scope==='General'||opsResidents(s).some(r=>r.name===summary.resident));return json({id:previous.result,rev:row.rev,state:opsView(s,role,actor,week,indicatorMonth),summary:visibleSummary?summary:null,replayed:true});}
  if(rev!==row.rev)return json({error:'Los datos cambiaron. Actualiza y vuelve a intentar.'},409);
  const result=opsApply(s,action,data,actor);
  const saved=await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(JSON.stringify(s),rev).run();
  if(!saved.meta.changes)return json({error:'Los datos cambiaron. Actualiza y vuelve a intentar.'},409);
  return json({id:result,rev:rev+1,state:opsView(s,role,actor,week,indicatorMonth),...(pharmacyAction?{summary:(s.operations?.audit||[]).find(a=>a.requestId===data.requestId&&a.actor?.id===actor.id&&a.action===action)?.summary||null}:{})});
 }
 if(path==='/api/ops/asset-photos'||path.startsWith('/api/ops/asset-photos/'))return await evidencePhotoRoute(req,env,s,row,db,u,role);
 if(path==='/api/ops/activity-photos'||path.startsWith('/api/ops/activity-photos/'))return await evidencePhotoRoute(req,env,s,row,db,u,role,true);
 if(role!=='Administración')return json({error:'Acceso reservado a administración.'},403);
 // Read-only, authenticated PDF delivery; no folio allocation, payment write or storage dependency.
 if(path.startsWith('/api/resident-receipt/')&&req.method==='GET'){
  const id=decodeURIComponent(path.slice('/api/resident-receipt/'.length));
  const r=(s.records||[]).find(x=>String(x.id)===id&&x.kind==='Cobro'&&x.folio&&!x.voided&&x.receiptStatus!=='Cancelado');
  if(!r)return json({error:'Comprobante no disponible o cancelado.'},404);
  const filename=String(r.folio).replace(/[^a-zA-Z0-9_-]/g,'-')+'.pdf';
  try{
   let blob;
   if(r.folio===s.renaraPrivate?.legacyOriginalFolio&&!r.history?.length&&env.BUCKET){
    const old=await env.BUCKET.get('legacy/original.pdf');
    if(old){const bytes=await new Response(old.body).arrayBuffer();if(new TextDecoder().decode(bytes.slice(0,5))==='%PDF-')blob=bytes;}
   }
   if(!blob)blob=await residentPaymentReceiptBlob(r,s,{pdfLib:receiptPDFLib,logo:receiptLogoBytes()});
   return new Response(blob,{headers:{'content-type':'application/pdf','content-disposition':(u.searchParams.has('download')?'attachment':'inline')+'; filename="'+filename+'"','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch{return json({error:'No se pudo generar el comprobante. El pago registrado no ha cambiado.'},503);}
 }
 if(path==='/api/staff-documents'||path.startsWith('/api/staff-documents/'))return await staffDocumentRoute(req,env,s,row,db,u);
 if(path==='/api/archive'||path==='/api/original'){const key=path==='/api/archive'?'legacy/archive.json':'legacy/original.pdf';const obj=await env.BUCKET.get(key);return obj?new Response(obj.body,{headers:{'content-type':path==='/api/archive'?'application/json':'application/pdf','cache-control':'private, no-store','x-content-type-options':'nosniff'}}):json({error:'Archivo histórico pendiente de restauración.'},404);}
 if(path.startsWith('/api/attachment/')){const id=path.split('/').pop();requireValue(/^[a-f0-9-]{36}$/.test(id),'Adjunto inválido.');if(req.method==='POST'){const data=await req.arrayBuffer(),b=new Uint8Array(data);requireValue(data.byteLength>0&&data.byteLength<=10e6,'Adjunta JPG, PNG o PDF de hasta 10 MB.');const type=b[0]===255&&b[1]===216?'image/jpeg':b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71?'image/png':String.fromCharCode(...b.slice(0,5))==='%PDF-'?'application/pdf':'';requireValue(type,'Formato no compatible. Usa JPG, PNG o PDF.');await env.BUCKET.put('attachment/'+id,data,{httpMetadata:{contentType:type}});return json({id,type});}const obj=await env.BUCKET.get('attachment/'+id);return obj?new Response(obj.body,{headers:{'content-type':obj.httpMetadata?.contentType||'application/octet-stream','cache-control':'private','x-content-type-options':'nosniff','content-disposition':u.searchParams.has('download')?'attachment':'inline'}}):json({error:'Archivo no encontrado'},404);}
 if(path.startsWith('/api/ticket/')){const id=path.split('/').pop();requireValue(/^[a-f0-9-]{36}$/.test(id),'Ticket inválido.');if(req.method==='POST'){const data=await req.arrayBuffer();requireValue(data.byteLength<=4e6&&new Uint8Array(data)[0]===255,'Adjunta una foto JPEG de hasta 4 MB.');await env.BUCKET.put(id,data);return json({id});}const obj=await env.BUCKET.get(id);return obj?new Response(obj.body,{headers:{'content-type':'image/jpeg','cache-control':'private'}}):json({error:'Ticket inexistente'},404);}

 // Historical data corrections are never run implicitly in the independent runtime.
 if(path==='/api/catalog')return json(s.renaraPrivate?.catalog||[]);
 if(path==='/api/state'&&req.method==='GET'){const m=u.searchParams.get('month');if(m&&/^\d{4}-\d{2}$/.test(m)&&extendRecurring(s,m)){const saved=await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(JSON.stringify(s),row.rev).run();if(!saved.meta.changes)return json({error:'Los datos cambiaron. Recarga para consultar la programación.'},409);row.rev++;}return json({state:s,rev:row.rev});}
 if(path!=='/api/save'||req.method!=='POST')return json({error:'Ruta desconocida'},404);
 const {action,data,rev}=await req.json();if(rev!==row.rev)return json({error:'Otra persona actualizó los datos. Recarga y revisa antes de guardar.'},409);
 const result=apply(s,action,data,req.headers.get('oai-authenticated-user-email')||'Administración');
 const saved=await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(JSON.stringify(s),rev).run();
 if(!saved.meta.changes)return json({error:'Los datos cambiaron. Recarga y revisa.'},409);
 return json({id:result,rev:rev+1,state:s});
 }catch(e){return json({error:String(e.message||e)},400);}
}};
