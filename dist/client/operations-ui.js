(()=>{'use strict';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
const dateNow=()=>now().slice(0,10);
const dateAdd=(d,n)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
const monday=d=>dateAdd(d,-(new Date(d+'T12:00:00Z').getUTCDay()+6)%7);
const fmt=d=>{if(!d)return 'Sin fecha';if(d.endsWith('Z'))d=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(d)).replace(' ','T');return d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(2,4)+(d.length>10?' · '+d.slice(11,16):'')};
const num=n=>n==null?'Sin dato':new Intl.NumberFormat('es-MX',{maximumFractionDigits:3}).format(n);
const fractionValue=v=>{const raw=String(v??'').trim(),m=/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(raw);return !raw?NaN:m?Number(m[3])>0?Number(m[1]||0)+Number(m[2])/Number(m[3]):NaN:Number(raw.replace(',','.'))};
const invalidPhUnit=u=>!u||/^\d+(?:[.,]\d+)?$/.test(String(u).trim());
const phUnit=u=>invalidPhUnit(u)?'unidad por confirmar':String(u);
function phQty(n,u){if(n==null)return 'Sin dato';const tablet=/^tabletas?$/i.test(u),whole=Math.floor(n),part=Math.round((n-whole)*1000),f=({250:'1/4',500:'1/2',750:'3/4'})[part];const value=tablet&&f?(whole?whole+' ':'')+f:num(n);return value+' '+(tablet?(n<=1?'tableta':'tabletas'):phUnit(u));}
const money=n=>n==null?'Sin precio':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n);
function iso(v){if(!v)return '';const m=/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(v.trim());if(!m)throw Error('Escribe fechas DD/MM/AA.');const d=(m[3].length===2?'20'+m[3]:m[3])+'-'+m[2]+'-'+m[1];if(Number.isNaN(Date.parse(d))||new Date(d+'T12:00:00Z').toISOString().slice(0,10)!==d)throw Error('Revisa la fecha.');return d}
const categories=['Alimentos','Limpieza','Farmacia e insumos de enfermería','Otros'],phCat=categories[2],phTypes=['Medicamento','Insumos de enfermería'],types=['Solicitud','Por agotarse','Agotado','Desperdicio'];
const assetCategories=['Fisioterapia','Mobiliario','Equipo médico','Cocina','Limpieza y equipo','Electrónica','Papelería','Otros'],assetConditions=['Por confirmar','Bueno','Regular','Requiere reparación','Fuera de servicio','No localizado'];
const belongingCategories=['Ropa y calzado','Higiene personal','Artículos personales','Equipo y ayudas personales','Otros'],belongingConditions=['Bueno','Regular','Dañado','No localizado','Agotado','Entregado a familia'],belongingUnits=['Piezas','Pares','Envases','Paquetes','Juegos','Otros'];
const button=(t,cmd,id='',primary=false)=>'<button type="button" class="'+(primary?'primary':'')+'" data-op="'+E(cmd)+'" data-value="'+E(id)+'">'+E(t)+'</button>';
const actions=(...v)=>'<div class="ops-actions">'+v.join('')+'</div>';
const card=(title,v)=>'<div class="ops-card"><span class="ops-muted">'+E(title)+'</span><strong class="ops-kpi">'+E(v)+'</strong></div>';
const section=(title,body)=>'<div class="ops-card"><h2>'+E(title)+'</h2>'+body+'</div>';
const message=(v,kind='')=>'<p class="ops-note '+kind+'">'+E(v)+'</p>';
const status=v=>'<span class="ops-badge '+(['Agotado','Rechazada','Cancelada','Eliminado','Fuera de servicio','Baja','No localizado','Dañado'].includes(v)?'ops-danger':['Pendiente','Por agotarse','Pospuesta','Por confirmar','Sin conteo','Registrar existencias','Revisar conteo','Unidad por confirmar','No administrado','Cambio registrado','Regular','Requiere reparación'].includes(v)?'ops-warn':'')+'">'+E(v)+'</span>';
const textField=(label,name,value='',type='text',required=true,extra='')=>'<label>'+E(label)+'<input name="'+E(name)+'" type="'+type+'" value="'+E(value)+'" '+(required?'required ':'')+extra+'></label>';
const numberField=(label,name,value='',required=true)=>textField(label,name,value,'number',required,'min="0" step="any"');
const fractionField=(label,name,value='',required=true,attrs='')=>textField(label,name,value,'text',required,'placeholder="Ej. 1, 1/2, 1/4, 3/4" autocomplete="off" '+attrs).replace('</label>','<span class="ops-actions" aria-label="Cantidades rápidas">'+[['1/4','¼'],['1/2','½'],['3/4','¾'],['1','1'],['2','2']].map(([v,t])=>'<button type="button" data-fraction-name="'+E(name)+'" data-fraction-value="'+v+'">'+t+'</button>').join('')+'</span></label>');
const dateField=(label,name,d='',required=true)=>textField(label+' (DD/MM/AA)',name,d?fmt(d):'','text',required,'placeholder="DD/MM/AA" inputmode="numeric" maxlength="10" data-op-date');
const textArea=(label,name,value='',required=false)=>'<label class="ops-wide">'+E(label)+'<textarea name="'+E(name)+'" rows="2" '+(required?'required':'')+'>'+E(value)+'</textarea></label>';
const select=(label,name,options,value='',required=true)=>'<label>'+E(label)+'<select name="'+E(name)+'" '+(required?'required':'')+'>'+options.map(o=>{let [v,t]=Array.isArray(o)?o:[o,o];return '<option value="'+E(v)+'" '+(String(v)===String(value)?'selected':'')+'>'+E(t)+'</option>'}).join('')+'</select></label>';
const atFields=v=>dateField('Fecha real','atDate',(v||now()).slice(0,10))+textField('Hora real','atTime',(v||now()).slice(11,16),'time');
const table=(headers,rows)=>'<div class="ops-table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+E(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(rows.length?'':'<p class="ops-muted">Sin registros todavía.</p>');
async function api(path,opts){
 let res;try{res=await fetch('/api/ops/'+path,{cache:'no-store',...opts})}catch{const e=Error('Se interrumpió la conexión. Conserva el formulario sin cambiar los datos y vuelve a guardar cuando tengas señal.');e.network=true;throw e;}
 let r;try{r=await res.json()}catch{const e=Error(res.status===401?'Tu sesión necesita renovarse. Conserva el formulario y vuelve a intentar.':'No se recibió una respuesta completa. Vuelve a guardar sin cerrar ni cambiar el formulario.');e.status=res.status;e.network=res.ok;throw e;}
 if(!res.ok){const e=Error(r.error||'No se pudo conectar.');e.status=res.status;throw e;}return r;
}
// Resize camera photos locally, one at a time, to avoid large uploads and mobile memory spikes.
// Never upload a file outside the existing server size limit.
async function prepareEvidencePhotos(files,remaining,progress=()=>{}){
 if(files.length>Math.min(5,remaining))throw Error('Selecciona hasta '+Math.min(5,remaining)+' fotografías por vez.');
 const prepared=[];
 for(const [i,file] of files.entries()){
  if(!file.size||file.size>25_000_000)throw Error('Cada foto original debe pesar hasta 25 MB.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)&&!(file.type===''&&/\.(jpe?g|png|webp)$/i.test(file.name)))throw Error('Usa fotos JPG, PNG o WEBP.');
  progress(i+1,files.length);
  if(file.size<=500_000){prepared.push(file);continue}
  let url='',image,canvas;
  try{
   url=URL.createObjectURL(file);image=new Image();
   await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('No se pudo abrir la imagen.'));image.src=url;});
   const w=image.naturalWidth,h=image.naturalHeight;if(!w||!h)throw Error('Imagen inválida.');
   canvas=document.createElement('canvas');const scale=Math.min(1,1600/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('No se pudo preparar la foto.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.82));
   if(!blob||!blob.size||blob.size>5_000_000)throw Error('No se pudo reducir el tamaño.');
   prepared.push(blob.size<file.size?new File([blob],(file.name.replace(/\.[^.]+$/,'')||'Foto')+'.jpg',{type:'image/jpeg'}):file);
  }catch{if(file.size>5_000_000)throw Error('No se pudo optimizar una foto. Selecciona una imagen JPG, PNG o WEBP más pequeña.');prepared.push(file)}
  finally{if(image){image.onload=null;image.onerror=null;image.removeAttribute('src');}if(canvas){canvas.width=1;canvas.height=1}if(url)URL.revokeObjectURL(url);}
 }
 return prepared;
}
async function evidenceRequest(path,opts){try{return await api(path,opts)}catch(e){if(!e.network&&e.status!==503)throw e;await new Promise(resolve=>setTimeout(resolve,700));return await api(path,opts)}}

function mount(root,initial){
 if(!root)return;
 const ctl={root,initial,view:initial||'Inicio',s:null,rev:null,week:monday(dateNow()),scope:'Residente',resident:'',search:'',filter:'Pendientes',assetScope:'Renara',assetResident:'',assetSearch:'',assetCategory:'',assetCondition:'',assetArchived:'Activos',pantrySearch:'',pantryFilter:'Todos',foodOptions:{days:'7',start:dateNow(),people:null,purchaseMode:'market'},foodPlan:null,foodRev:null,teamWeek:monday(dateNow()),teamTab:'Calendario',teamFilter:'',teamIndicatorMonth:dateNow().slice(0,7),teamIndicatorPerson:'',teamRequestFilter:'Pendientes',busy:false};
 root.innerHTML='<div class="ops">Cargando los registros operativos…</div>';
 const cur=()=>ctl.s,admin=()=>cur()?.role==='Administración',manager=()=>admin()||cur()?.role==='Encargada',pharmacyEditor=()=>manager()||cur()?.role==='Personal de farmacia';
 const teamQuery=(week=ctl.teamWeek,month=ctl.teamIndicatorMonth)=>'week='+encodeURIComponent(week)+'&indicatorMonth='+encodeURIComponent(month);
 const data=async()=>{const r=await api('state?'+teamQuery());if(ctl.rev!==r.rev)ctl.foodPlan=null;ctl.s=r.state;ctl.rev=r.rev;if(cur().role==='Personal de cocina'){ctl.view='Inventario';ctl.assetScope='Despensa'}else if(cur().role==='Colaborador'&&!cur().canAdminister)ctl.view='Equipo';else if(!manager()&&!['Equipo','Farmacia','Administración diaria','Solicitudes','Inventario'].includes(ctl.view))ctl.view='Equipo';render()};
 const save=async(action,d,photos=[],requestId=crypto.randomUUID())=>{const week=action==='teamActivity'&&d.date?monday(d.date):ctl.teamWeek,indicatorMonth=action==='teamIndicator'&&d.date?d.date.slice(0,7):ctl.teamIndicatorMonth;try{let path='save',opts={method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,data:{...d,requestId},rev:ctl.rev})};if(['assetSave','teamActivity'].includes(action)&&photos.length){path=action==='teamActivity'?'activity-photos':'asset-photos';const form=new FormData();form.append('data',JSON.stringify({...d,requestId}));form.append('rev',String(ctl.rev));for(const file of photos)form.append('photo',file);opts={method:'POST',body:form};}const r=await (photos.length?evidenceRequest:api)(path+'?'+teamQuery(week,indicatorMonth),opts);ctl.rev=r.rev;ctl.s=r.state;ctl.lastSave=r;ctl.teamWeek=week;ctl.teamIndicatorMonth=indicatorMonth;if(action==='teamIndicator'&&ctl.teamIndicatorPerson&&ctl.teamIndicatorPerson!==d.person)ctl.teamIndicatorPerson='';return r.id}catch(e){if(e.status===409){const latest=await api('state?'+teamQuery());ctl.s=latest.state;ctl.rev=latest.rev;throw Error('Otra persona actualizó los registros. Se conservó tu formulario; revisa los datos y vuelve a guardar o cancela para actualizar la vista.')}throw e}};

 const findReq=id=>cur().requests.find(x=>x.id===id),findPh=id=>cur().pharmacy.find(x=>x.id===id),phName=p=>p.name+(p.strength?' · '+p.strength:'')+(p.scope==='Residente'?' · '+p.resident:'');
 function dialog(title,fields,submit,setup){
  root.querySelector('dialog')?.remove();
  const el=document.createElement('dialog');el.innerHTML='<form><div class="ops-head"><h2>'+E(title)+'</h2><button type="button" data-close>✕</button></div><div class="ops-fields">'+fields+'</div><p class="ops-error" role="alert"></p><div class="ops-actions"><button class="primary" type="submit">Guardar</button><button type="button" data-close>Cancelar</button></div></form>';
  root.querySelector('.ops').append(el);el.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{if(!ctl.busy)el.close()});el.oncancel=e=>{if(ctl.busy)e.preventDefault()};el.onclose=()=>el.remove();
  const f=el.querySelector('form');f.noValidate=true;for(const b of f.querySelectorAll('[data-clear-evidence]'))b.onclick=()=>{if(!ctl.busy){const input=b.parentElement.querySelector('input[type=file]');if(input)input.value='';}};if(setup)setup(f);
  f.addEventListener('click',e=>{const b=e.target.closest('[data-fraction-name]');if(!b||ctl.busy)return;const input=f.elements.namedItem(b.dataset.fractionName);if(!input||input.disabled||input.readOnly)return;input.value=b.dataset.fractionValue;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));});
  el.showModal();f.onsubmit=async ev=>{ev.preventDefault();if(ctl.busy)return;const error=el.querySelector('.ops-error');error.textContent='';
   // Open collapsed sections before highlighting a missing/invalid field, including mobile browsers.
   const invalid=f.querySelector('input:invalid,select:invalid,textarea:invalid');
   if(invalid){for(let parent=invalid.parentElement;parent&&parent!==f;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;const label=invalid.closest('label')?.firstChild?.textContent?.trim()||'campo';error.textContent='Revisa '+label+': '+(invalid.validationMessage||'completa este campo.');invalid.focus();invalid.scrollIntoView({block:'center'});invalid.reportValidity();return;}
   ctl.busy=true;const sb=f.querySelector('[type=submit]'),originalText=sb.textContent;sb.disabled=true;sb.textContent='Guardando…';try{
    const d=Object.fromEntries(new FormData(f));for(const input of f.querySelectorAll('[data-op-date]'))if(!input.disabled&&input.name in d){try{d[input.name]=iso(d[input.name])}catch(e){throw Error((input.closest('label')?.firstChild?.textContent?.trim()||'Fecha')+': '+e.message)}}
    if(d.atDate)d.at=d.atDate+'T'+d.atTime;await submit(d,f);el.close();render();
   }catch(e){error.textContent=e.message;error.scrollIntoView({block:'center'});}finally{ctl.busy=false;sb.disabled=false;sb.textContent=originalText}};
 }
 function reqForm(type='Solicitud',phId=''){
  const ph=phId&&findPh(phId),c=ph||!manager()?phCat:'Alimentos';
  dialog(type==='Solicitud'?'Solicitar producto':type==='Desperdicio'?'Registrar desperdicio':'Notificar '+type.toLowerCase(),
   select('Tipo de registro','type',manager()?types:types.slice(0,3),type)+select('Categoría','category',manager()?categories:[phCat],c)+
   select('Producto del catálogo','choice',[['','Escribir producto'],...cur().products.map(p=>['p:'+p.id,p.name+' · '+p.unit]),...cur().pharmacy.filter(p=>!p.archived).map(p=>['f:'+p.id,phName(p)])],ph?'f:'+ph.id:'',false)+
   textField('Producto (si no está en catálogo)','product',ph?.name||'','text',false)+numberField('Cantidad','quantity','',false)+textField('Unidad','unit',ph?.unit||'pza')+
   atFields()+textArea('Motivo','reason',type==='Desperdicio'?'':'')+textArea('Observaciones','note')+message('No se registrará ningún pago. Solo administración autoriza las compras.'),
   async d=>{const [prefix,id]=d.choice.split(':');await save('request',{...d,productId:prefix==='p'?id:'',pharmacyId:prefix==='f'?id:''})},
   f=>{const filter=()=>{const c=f.category.value,chosen=f.choice.value;const ps=c===phCat?cur().pharmacy.filter(p=>!p.archived).map(p=>['f:'+p.id,phName(p)]):cur().products.filter(p=>c==='Alimentos'?p.category==='Alimentos y supermercado':c==='Limpieza'?['Limpieza','Desechables','Higiene personal'].includes(p.category):!['Alimentos y supermercado','Limpieza','Desechables','Higiene personal'].includes(p.category)).map(p=>['p:'+p.id,p.name+' · '+p.unit]);
    f.choice.innerHTML='<option value="">Escribir producto</option>'+ps.map(([v,t])=>'<option value="'+E(v)+'">'+E(t)+'</option>').join('');f.choice.value=ps.some(([v])=>v===chosen)?chosen:'';sync()};
   const sync=()=>{const [prefix,id]=f.choice.value.split(':');const p=prefix==='p'?cur().products.find(p=>p.id===id):prefix==='f'?findPh(id):null;f.product.disabled=!!p;f.unit.readOnly=!!p;if(p){f.product.value=p.name;f.unit.value=p.unit}f.quantity.required=['Solicitud','Desperdicio'].includes(f.type.value);f.reason.required=f.type.value==='Desperdicio';};
   f.category.onchange=filter;f.choice.onchange=sync;f.type.onchange=()=>{if(f.type.value==='Desperdicio'&&f.category.value===phCat){f.category.value='Alimentos';filter()}sync()};filter();
  });
 }
 function decisionForm(id){const r=findReq(id);dialog('Revisar '+r.product,select('Decisión','status',['Aprobada','Rechazada','Pospuesta','Atendida'],r.addedToList||r.type!=='Solicitud'?'Atendida':'Aprobada')+textArea('Respuesta o instrucción','note',r.decision||'')+receiptFields(r),d=>save('decision',{id,status:d.status,note:d.note,receipt:d.status==='Atendida'?receiptData(d):undefined}),f=>receiptSetup(r,f))}
 function cancelRequest(id){
  const r=findReq(id);if(!r?.canCancel)return;
  dialog('Eliminar aviso de '+r.product,message('El registro dejará de aparecer en las solicitudes pendientes. Se conservará como cancelado en el historial; no cambia existencias, compras ni gastos.')+textArea('Motivo de eliminación','reason','Capturado por error',true),d=>save('requestCancel',{...d,id}));
 }
 function receiptEligible(r){return r&&!r.pharmacyId&&r.category!==phCat&&['Solicitud','Por agotarse','Agotado'].includes(r.type)}
 const receiptInventory=r=>r.category==='Limpieza'?'limpieza':'despensa';
 const receiptItems=r=>(r.category==='Limpieza'?cur().cleaning:cur().pantry)||[];
 function receiptMatch(r){const ps=receiptItems(r);return ps.find(p=>!p.archived&&p.id===r.pantryId)||ps.find(p=>!p.archived&&(r.productId&&p.productId===r.productId||p.name.trim().toLocaleLowerCase('es')===r.product.trim().toLocaleLowerCase('es')))}
 function receiptFields(r,standalone=false){
  if(!receiptEligible(r)||r.pantryReceipt)return '';
  const kind=receiptInventory(r),p=receiptMatch(r),ps=receiptItems(r).filter(p=>!p.archived).slice().sort((a,b)=>a.name.localeCompare(b.name,'es')),linked=!!r.pantryId,mode=p?'entrada':['Alimentos','Limpieza'].includes(r.category)||standalone?'total':'sin';
  return '<div class="ops-wide ops-note" data-receipt-panel><h3>Actualizar inventario de '+kind+'</h3><p>Registra lo que realmente llegó, no la cantidad que se solicitó. También puedes confirmar el total físico después de la compra.</p><div class="ops-fields">'+
   select('Qué registrar','receiptMode',[['entrada','Entrada recibida (sumar al inventario)'],['total','Existencia física total (actualizar)'],...(!standalone?[['sin','Solo atender, sin cambiar el inventario']]:[])],mode)+
   select('Ficha de '+kind,'receiptPantry',[...(!linked?[['','Crear producto de '+kind]]:[]),...ps.filter(x=>!linked||x.id===r.pantryId).map(x=>[x.id,x.name+' · '+num(x.quantity)+' '+pantryUnit(x.unit)])],p?.id||'',false)+
   '<div data-receipt-new>'+textField('Nombre de producto nuevo','receiptName',r.product||'')+'</div><div data-receipt-new>'+select('Unidad de existencias','receiptUnit',[['kg','Kilogramos (kg)'],['L','Litros (L)'],['pza','Piezas']],[ 'kg','L','pza'].includes(r.unit)?r.unit:'pza')+'</div>'+
   '<div data-receipt-qty>'+numberField('Cantidad real (no solicitada)','receiptQuantity','',true)+'</div><p class="ops-wide" data-receipt-preview aria-live="polite"></p></div>'+message('No se generará un gasto ni se duplicará una recepción. Si solo cierras el aviso, podrás registrar la recepción más tarde. Si hay una lista de súper vinculada, revisa por separado si corresponde marcarla comprada.')+'</div>';
 }
 function receiptSetup(r,f,standalone=false){
  const panel=f.querySelector('[data-receipt-panel]');if(!panel)return;const el=n=>f.elements[n],mode=el('receiptMode'),target=el('receiptPantry'),q=el('receiptQuantity'),name=el('receiptName'),unit=el('receiptUnit'),preview=panel.querySelector('[data-receipt-preview]');
  function sync(){
   const attending=standalone||el('status')?.value==='Atendida',active=attending&&mode.value!=='sin',p=receiptItems(r).find(x=>x.id===target.value&&!x.archived),u=p?.unit||unit.value;
   panel.hidden=!attending;mode.disabled=!attending;target.disabled=!active;name.disabled=unit.disabled=!active||!!p;q.disabled=!active;q.required=active;name.required=active&&!p;
   for(const el of panel.querySelectorAll('[data-receipt-new]'))el.hidden=!active||!!p;panel.querySelector('[data-receipt-qty]').hidden=!active;
   q.min=mode.value==='entrada'?(u==='pza'?'1':'0.000001'):'0';q.step=u==='pza'?'1':'any';
   const v=q.value===''?null:Number(q.value),after=v==null?null:mode.value==='entrada'?(p?.quantity||0)+v:v;
   preview.textContent=!active?'':(p?'Existencia actual: '+num(p.quantity)+' '+pantryUnit(p.unit)+'. ':'Sin conteo previo. ')+(after==null?'Indica la cantidad real.':'Existencia resultante: '+num(after)+' '+pantryUnit(u)+'.')+(!p&&mode.value==='entrada'?' Si había un remanente, confirma el total físico.':'');
  }
  for(const e of [mode,target,unit,el('status')].filter(Boolean))e.onchange=sync;q.oninput=sync;sync();
 }
 function receiptData(d){return ['entrada','total'].includes(d.receiptMode)?{mode:d.receiptMode,pantryId:d.receiptPantry||'',name:d.receiptName,unit:d.receiptUnit,quantity:d.receiptQuantity,note:d.note||''}:undefined}
 function receiptForm(id){const r=findReq(id);if(!r||r.status!=='Atendida'||r.pantryReceipt||!receiptEligible(r))return;dialog('Registrar recepción · '+r.product,receiptFields(r,true),d=>save('pantryReceipt',{id,receipt:receiptData(d)}),f=>receiptSetup(r,f,true))}

 function createList(){dialog('Preparar lista de compras',textField('Nombre de la lista','name','Solicitudes aprobadas · '+fmt(dateNow()))+dateField('Fecha prevista','date',dateNow())+message('Se crearán los productos aprobados pendientes en Lista del súper; no se registrará una compra ni un gasto.'),d=>save('approvedList',d))}
 function reqCards(){
  let rows=cur().requests.slice().reverse();if(ctl.filter==='Pendientes')rows=rows.filter(r=>['Pendiente','Pospuesta'].includes(r.status));if(ctl.filter==='Aprobadas')rows=rows.filter(r=>r.status==='Aprobada'&&!r.addedToList);if(ctl.filter==='Atendidas')rows=rows.filter(r=>r.status==='Atendida');if(ctl.filter==='Canceladas')rows=rows.filter(r=>r.status==='Cancelada');
  return (admin()?actions(button('Crear lista de solicitudes aprobadas','buildList','',true)): '')+select('Mostrar','reqFilter',['Pendientes','Aprobadas','Atendidas','Canceladas','Todas'],ctl.filter)+
   '<div class="ops-list" style="margin-top:12px">'+(rows.length?rows.map(r=>'<article class="ops-item"><div class="ops-row"><strong>'+E(r.product)+'</strong>'+status(r.status)+'</div><p>'+E(r.type+' · '+r.category)+(r.quantity!=null?' · '+E(num(r.quantity)+' '+r.unit):'')+'</p><p class="ops-muted">'+E(fmt(r.at)+' · '+(r.createdBy||''))+'</p>'+(r.reason?'<p>'+E(r.reason)+'</p>':'')+(r.note?'<p>'+E(r.note)+'</p>':'')+(r.replacement?message('Reposición PRN · responsable: '+r.replacement.recipient+' · propietario: '+r.replacement.owner+' · pendiente: '+num(Math.round((r.replacement.quantity-r.replacement.received)*1e6)/1e6)+' '+r.replacement.unit):'')+(r.decision?'<p class="ops-note">'+E(r.decision)+'</p>':'')+(r.depletionRecorded?'<p class="ops-muted">Agotamiento vinculado al historial de consumo.</p>':r.pantryId?'<p class="ops-muted">Aviso de conteo físico de '+receiptInventory(r)+'; no registra una compra ni un ciclo de consumo.</p>':r.type==='Agotado'&&r.productId?'<p class="ops-muted">Notificación registrada; sin ciclo de consumo válido para calcular.</p>':'')+(r.addedToList?'<p class="ops-muted">Incorporada a lista de compras.</p>':'')+(r.pantryReceipt?message((r.pantryReceipt.inventory==='Limpieza'?'Limpieza':'Despensa')+' actualizada · '+(r.pantryReceipt.mode==='entrada'?'Entrada recibida':'Existencia confirmada')+': '+num(r.pantryReceipt.quantity)+' '+pantryUnit(r.pantryReceipt.unit)+' · Total al registrar: '+num(r.pantryReceipt.after)+' '+pantryUnit(r.pantryReceipt.unit)):admin()&&r.status==='Atendida'&&receiptEligible(r)?message('Atendida sin actualización de '+receiptInventory(r)+'. Si se recibió el producto, registra la cantidad real.','ops-warn'):'')+(admin()&&r.estimatedCost!=null?'<p>Valor estimado del desperdicio: <strong>'+money(r.estimatedCost)+'</strong></p>':'')+(r.status==='Cancelada'?message('Motivo de eliminación: '+(r.cancelReason||'')+' · '+fmt(r.cancelledAt||'')+' · '+(r.cancelledBy||'')):actions(...(r.replacement&&r.status!=='Atendida'&&pharmacyEditor()?[button('Registrar reposición recibida','phReplacement',r.id,true)]:[]),...(admin()&&!r.replacement&&r.status!=='Atendida'&&!r.addedToList?[button('Revisar','decision',r.id,true)]:admin()&&r.addedToList&&r.status!=='Atendida'?[button('Marcar atendida','decision',r.id)]:[]),...(r.canCancel?[button('Eliminar aviso','requestCancel',r.id)]:[]),...(admin()&&r.status==='Atendida'&&!r.pantryReceipt&&receiptEligible(r)?[button('Registrar recepción en '+receiptInventory(r),'pantryReceipt',r.id,true)]:[])))+'</article>').join(''):'<p class="ops-muted">No hay registros en esta vista.</p>')+'</div>';
 }
  function foodPlanView(){
  const p=ctl.foodPlan,qty=(n,u)=>n==null?'Por confirmar':num(n)+' '+pantryUnit(u),last=(v)=>v?fmt(v.at)+' · '+v.source:'Sin compra fechada registrada',opts=ctl.foodOptions;
  const controls='<div class="ops-fields">'+select('Periodo de planeación','foodDays',[['7','Semanal · 7 días'],['15','Quincenal · 15 días'],['21','Tres semanas · 21 días'],['30','Mensual · 30 días']],opts.days)+select('Compras pendientes','foodPurchaseMode',[['market','Solo mercado · súper ya realizado'],['super','Solo súper · mercado ya realizado'],['both','Súper y mercado']],opts.purchaseMode)+dateField('Inicio del periodo','foodStart',opts.start)+numberField('Comensales (ajustable)','foodPeople',opts.people||Math.max(1,cur().residents.length))+'</div>'+actions(button('Generar propuesta','foodGenerate','',true),button('Revisar despensa','pantryOpen'));
  if(!p)return section('Planeación de compras y menús',message('Integra las existencias físicas, solicitudes y compras registradas. Genera un menú con despensa y alimentos frescos. Elige Solo mercado si ya hiciste el súper, o Solo súper si ya hiciste el mercado. Las compras del otro destino se muestran por separado, sin guardarlas en las listas seleccionadas.')+controls);
  const marketOnly=p.purchaseMode==='market',superOnly=p.purchaseMode==='super',buy=p.rows.filter(r=>r.quantity!==0&&!r.deferred),deferred=p.rows.filter(r=>r.deferred),covered=p.rows.filter(r=>r.quantity===0),groups=marketOnly?['Mercado']:superOnly?['Súper']:['Súper','Mercado'];
  const cells=(r,i,editable=true)=>[editable&&admin()?'<input type="checkbox" class="food-check" data-food-check="'+i+'" checked aria-label="Incluir '+E(r.name)+'">':'', '<strong>'+E(r.name)+'</strong><p class="ops-muted">'+E(r.reason||r.category)+'</p>'+((r.requests||[]).length?'<p class="ops-muted">'+E(r.requests.map(x=>x.type+' · '+x.status).join(', '))+'</p>':''),
   E(qty(r.count,r.unit))+(r.countAt?'<p class="ops-muted">'+E(fmt(r.countAt))+'</p>':'')+(r.stale?status('Por confirmar'):''),
   E(qty(r.stock,r.unit))+'<p class="ops-muted">'+E(r.stockBasis||'Sin conteo')+'</p>',
   E(qty(r.menuNeed,r.unit))+(r.rate!=null?'<p class="ops-muted">Consumo: '+E(qty(r.rate,r.unit))+'/día</p>':r.referenceRate!=null?'<p class="ops-muted">Referencia histórica: '+E(qty(r.referenceRate,r.unit))+'/día</p>':''),
   E(r.requested!=null?qty(r.requested,r.unit):r.unknownRequest?'Sin cantidad':'—')+(r.open||r.openUnknown?'<p class="ops-muted">En lista: '+E(qty(r.open||null,r.unit))+'</p>':''),
   editable&&admin()?'<input data-food-qty="'+i+'" type="number" min="'+(r.unit==='pza'?'1':'0.01')+'" step="'+(r.unit==='pza'?'1':'0.01')+'" value="'+E(r.quantity??'')+'" placeholder="Confirmar" aria-label="Cantidad sugerida de '+E(r.name)+'"><small>'+E(pantryUnit(r.unit))+'</small>':E(qty(r.quantity,r.unit)),
   editable&&admin()?'<select data-food-dest="'+i+'" aria-label="Lugar de compra de '+E(r.name)+'">'+groups.map(g=>'<option '+(g===r.destination?'selected':'')+'>'+E(g)+'</option>').join('')+'</select>':E(r.destination)];
  const headers=['Incluir','Producto','Conteo físico','Existencia para plan','Menú / consumo','Solicitud / lista','Comprar','Lugar'];
  const shop=groups.map(g=>{const rs=buy.filter(r=>r.destination===g);return '<h3>'+E(g)+' · '+rs.length+' productos</h3>'+message(g==='Mercado'?'Compra alimentos frescos por tandas semanales (7 días); las cantidades son el total del periodo.':'Compra de reposición de despensa; referencia habitual de 21 días, ajustable al periodo seleccionado.')+table(headers,rs.map(r=>cells(r,p.rows.indexOf(r))))}).join('');
  const pending=deferred.length?'<details><summary>Pendientes para '+(superOnly?'próximo mercado':'próximo súper')+' · no incluidos ('+deferred.length+')</summary>'+table(headers,deferred.map(r=>cells(r,p.rows.indexOf(r),false)))+'</details>':'';
  const stock=covered.length?'<details><summary>Existencias suficientes o ya contempladas en otra lista ('+covered.length+')</summary>'+table(headers,covered.map(r=>cells(r,p.rows.indexOf(r),false)))+'</details>':'';
  const slots=[['breakfast','Desayuno'],['lunch','Comida'],['dinner','Cena'],['snacks','Colaciones']];
  const menu=p.menu.map((d,i)=>'<article class="ops-menu-day"><h3>'+E(new Intl.DateTimeFormat('es-MX',{weekday:'long',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'))+' · '+fmt(d.date))+'</h3><div class="ops-fields">'+slots.map(([slot,label])=>{const x=d[slot];return '<div><label>'+E(label)+'<input data-food-meal="'+i+'|'+slot+'" value="'+E(x.text)+'" maxlength="300"></label><p class="ops-muted">'+(x.existing?'Menú guardado · ':'')+(x.ingredients.length?E(x.ingredients.map(v=>v.name+' '+qty(v.quantity,v.unit)+(v.available===null?' (sin conteo)':v.available<v.quantity?' (falta)':'')).join(' · ')):'Ingredientes a revisar manualmente')+'</p></div>'}).join('')+'</div></article>').join('');
  return section('Planeación de compras y menús',controls+'<p class="ops-muted">Propuesta del '+E(fmt(p.start))+' al '+E(fmt(p.end))+' · '+p.people+' comensales · '+(marketOnly?'Solo mercado':superOnly?'Solo súper':'Súper y mercado')+'</p><div class="ops-grid">'+card('Productos sugeridos',buy.length)+card(marketOnly?'Súper no incluido':'Súper',buy.filter(r=>r.destination==='Súper').length)+card(superOnly?'Mercado no incluido':'Mercado',buy.filter(r=>r.destination==='Mercado').length)+card('Por comprobar',buy.filter(r=>r.review).length)+'</div>'+message('Último súper: '+last(p.last.Súper)+(p.schedule.Súper.next?' · Reposición habitual: '+fmt(p.schedule.Súper.next):''))+message('Último mercado: '+last(p.last.Mercado)+(p.schedule.Mercado.next?' · Reposición habitual: '+fmt(p.schedule.Mercado.next):''))+message('Las cantidades de solicitudes se comparan con la necesidad prevista; no se suman dos veces. Se descuentan las listas pendientes sin tratarlas como existencias físicas. Si no hay conteo o consumo fiable, la cifra es una propuesta a confirmar, no stock comprobado.'))+
   section('Lista de compras recomendada',message('Revisa las cantidades, las existencias y el destino antes de guardar. Las compras de mercado se programan por tandas de 7 días y, si se habilita, el súper cada 21 días. Confirma disponibilidad y cadena de frío con el proveedor antes de pedir. Si el campo de cantidad está vacío, quedará por confirmar. Los avisos pendientes siguen sujetos a autorización. No se genera ningún gasto.')+shop+pending+stock+(p.warnings.length?message(p.warnings.join(' '),'ops-warn'):'')+(admin()?actions(button('Guardar listas seleccionadas','foodSaveLists','',true)):message('Administración puede guardar estas propuestas en la Lista del súper.')))+
   section('Menú propuesto',message('Se prioriza despensa y variedad. En Solo mercado se ofrecen alternativas si una receta requiere insumos no disponibles y se usan verduras, frutas, leguminosas, cereales y proteínas variadas, siguiendo el Plato del Bien Comer Saludable y Sostenible (Guías Alimentarias de México, edición 2025). Agua simple durante el día. Puedes editar cada comida; el menú registrado no cambia hasta guardar. Las cantidades son referencias de cocina: validar alergias, texturas, prescripción dietética, porciones y necesidades de cada residente antes de servir.')+(p.custom.length?message('Hay '+p.custom.length+' comidas ya registradas sin receta cuantificada: revisa manualmente sus ingredientes; no se inventó su consumo.','ops-warn'):'')+menu+actions(button('Guardar menú del periodo','foodSaveMenu','',true))+message('Si cambias platillos, guarda el menú y vuelve a generar la propuesta; los platillos personalizados requieren revisar sus ingredientes manualmente.'));
 }
 async function foodGenerate(){
  const f=(n)=>root.querySelector('[name="'+n+'"]'),days=f('foodDays').value,start=iso(f('foodStart').value),people=Number(f('foodPeople').value),purchaseMode=f('foodPurchaseMode').value;
  if(!Number.isInteger(people)||people<1||people>100)throw Error('Indica de 1 a 100 comensales.');
  ctl.foodOptions={days,start,people,purchaseMode};const result=await api('food-plan?'+new URLSearchParams(ctl.foodOptions));if(result.rev!==ctl.rev){await data();const latest=await api('food-plan?'+new URLSearchParams(ctl.foodOptions));ctl.foodPlan=latest.plan;ctl.foodRev=latest.rev;}else{ctl.foodPlan=result.plan;ctl.foodRev=result.rev;}render();
 }
 async function foodPersist(kind){
  if(!ctl.foodPlan||ctl.busy)return;const p=ctl.foodPlan;if(ctl.foodRev!==ctl.rev)throw Error('Actualiza la propuesta antes de guardar.');
  kind=kind==='foodSaveMenu'?'foodMenuSave':'foodListSave';const options={days:p.days,start:p.start,people:p.people,purchaseMode:p.purchaseMode},fields={...options};
  if(kind==='foodMenuSave'){fields.menu=p.menu.map((d,i)=>({date:d.date,...Object.fromEntries(['breakfast','lunch','dinner','snacks'].map(k=>[k,root.querySelector('[data-food-meal="'+i+'|'+k+'"]').value]))}));}
  else {fields.items=[...root.querySelectorAll('[data-food-check]:checked')].map(e=>{const i=Number(e.dataset.foodCheck),input=root.querySelector('[data-food-qty="'+i+'"]'),v=input.value;if(v!==''&&!input.checkValidity())throw Error('Revisa la cantidad de '+p.rows[i].name+'.');return {key:p.rows[i].key,quantity:v===''?null:Number(v),destination:root.querySelector('[data-food-dest="'+i+'"]').value}});if(!fields.items.length)throw Error('Selecciona al menos un producto.');}
  ctl.busy=true;try{await save(kind,fields);ctl.foodPlan=null;render();root.querySelector('.ops').insertAdjacentHTML('afterbegin',message(kind==='foodMenuSave'?'Menú guardado. Los días fuera del periodo no se modificaron. Genera de nuevo la propuesta para recalcular.':'Listas guardadas en Lista del súper. No se registraron compras ni gastos. Genera otra propuesta para consultar lo que sigue pendiente.'));}finally{ctl.busy=false}
 }

 function menuView(){const m=cur().menus.find(m=>m.week===ctl.week),names=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];return section('Menú semanal',actions(button('Planear menús y compras','view','Planeación de cocina',true))+'<div class="ops-row"><strong>'+fmt(ctl.week)+' al '+fmt(dateAdd(ctl.week,6))+'</strong>'+actions(button('Anterior','menuPrev'),button('Siguiente','menuNext'),button(m?'Editar menú':'Registrar menú','menuEdit','',true))+'</div>'+
  (m?m.days.map((d,i)=>'<div class="ops-menu-day"><h3>'+E(names[i]+' · '+fmt(d.date))+'</h3>'+[['Desayuno',d.breakfast],['Comida',d.lunch],['Cena',d.dinner],['Colaciones',d.snacks]].map(([k,v])=>'<p><strong>'+E(k)+':</strong> '+E(v||'Por definir')+'</p>').join('')+'</div>').join('')+(m.note?message(m.note):'')+'<p class="ops-muted">Última actualización: '+E(m.updatedBy)+' · '+E(fmt(m.updatedAt||''))+'</p>':message('Aún no se ha capturado el menú de esta semana.')));
 }
 function menuForm(){const m=cur().menus.find(m=>m.week===ctl.week),names=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];const fields=names.map((n,i)=>'<div class="ops-wide ops-menu-day"><h3>'+E(n+' · '+fmt(dateAdd(ctl.week,i)))+'</h3><div class="ops-fields">'+[['Desayuno','breakfast'],['Comida','lunch'],['Cena','dinner'],['Colaciones','snacks']].map(([label,key])=>textField(label,i+'_'+key,m?.days[i]?.[key]||'','text',false)).join('')+'</div></div>').join('');
 dialog('Menú de '+fmt(ctl.week),fields+textArea('Observaciones','note',m?.note||''),d=>save('menu',{week:ctl.week,days:names.map((_,i)=>Object.fromEntries(['breakfast','lunch','dinner','snacks'].map(key=>[key,d[i+'_'+key]]))),note:d.note}))}
 function pharmacyForm(id){
  const p=id?findPh(id):{},r=p.regimen||{},schedule=r.inventorySchedule||{},requestId=crypto.randomUUID();
  dialog(id?'Editar ficha de farmacia':'Nueva ficha de farmacia',
  select('Inventario','scope',['General','Residente'],p.scope||ctl.scope)+select('Residente','resident',[['','Selecciona'],...cur().residents.map(r=>r.name),...(p.resident&&!cur().residents.some(r=>r.name===p.resident)?[p.resident]:[])],p.resident||ctl.resident,false)+
  select('Categoría','category',phTypes,p.category||phTypes[0])+textField('Nombre del producto','name',p.name||'')+textField('Concentración o presentación','strength',p.strength||'','text',false)+textField('Unidad de existencias (tabletas, ml, piezas…)','unit',invalidPhUnit(p.unit)?'':p.unit)+(id&&invalidPhUnit(p.unit)?'<div class="ops-wide">'+message('La unidad anterior era «'+p.unit+'». Escribe la unidad correcta, no la cantidad de existencias. Después, cuenta físicamente el producto.','ops-warn')+'</div>':'')+
  numberField('Mínimo para aviso de reposición','minimum',p.minimum??0)+numberField('Uso diario promedio (en unidad de inventario)','dailyUse',p.dailyUse??'',false)+
  '<div class="ops-wide ops-card" data-regimen><h3>Indicación clínica documentada</h3>'+message('Captura exclusivamente la indicación vigente de un profesional. No se prescribe ni se confirma una administración desde este formulario.')+'<div class="ops-fields">'+
  select('Estado del tratamiento','regimenStatus',['Por confirmar','Vigente','Suspendido','Finalizado'],r.status||'Por confirmar')+
  select('Modalidad de administración','administrationMode',[['Regular','Regular / programada'],['PRN','Por razón necesaria (PRN)']],r.administrationMode||'Regular')+
  textField('Dosis indicada por toma (según prescripción)','dose',r.dose||'','text',false)+textField('Vía','route',r.route||'','text',false)+textField('Horario / indicaciones adicionales','schedule',r.schedule||'','text',false)+
  '<div class="ops-wide ops-note" data-prn-note hidden><strong>Por razón necesaria (PRN)</strong><p>No requiere horario fijo ni consumo diario. Documenta el motivo, la dosis por toma y las instrucciones del prescriptor (incluidos límites o intervalo mínimo si constan). Las existencias solo cambian mediante movimientos reales registrados.</p></div>'+
  '<div class="ops-wide ops-note" data-scheduled-note><strong>Horario de administración diaria</strong><p>Si el medicamento tiene horario fijo, indica cuántas unidades de inventario se utilizan por toma y cada cuántas horas, según la prescripción. No conviertas mg a tabletas sin verificar la presentación.</p><div class="ops-fields">'+
  select('Frecuencia programada','frequencyHours',[['','Sin agenda programada (completar horario)'],...[4,6,8,12,24,48].map(n=>[String(n),'Cada '+n+' horas'])],schedule.intervalHours||'',false)+fractionField('Cantidad por toma (ej. 1/4, 1/2, 1 tableta)','unitsPerDose',schedule.unitsPerDose!=null?({0.25:'1/4',0.5:'1/2',0.75:'3/4'}[schedule.unitsPerDose]||schedule.unitsPerDose):'',false)+
  dateField('Fecha de la primera toma programada','firstDoseDate',schedule.firstAt?.slice(0,10)||r.start||dateNow(),false)+textField('Hora de la primera toma','firstDoseTime',schedule.firstAt?.slice(11,16)||'','time',false)+'</div><p data-daily-preview class="ops-muted"></p><p class="ops-muted">El horario solo crea tomas pendientes. Las existencias se descuentan al confirmar cada toma administrada.</p></div>'+
  textArea('Motivo / para qué se indicó','indication',r.indication||'')+textField('Fuente de la indicación / prescriptor','source',r.source||'','text',false)+dateField('Inicio del tratamiento','start',r.start||'',false)+dateField('Fin (si corresponde)','end',r.end||'',false)+'</div></div>'+
  textArea('Observaciones','note',p.note||'')+message('Editar la ficha no cambia las cantidades. Para registrar existencias, utiliza Actualizar existencias.'),async d=>{const savedId=await save('pharmacySave',{...d,id},[],requestId);const saved=findPh(savedId);if(saved){ctl.scope=saved.scope;ctl.resident=saved.scope==='Residente'?saved.resident:'';ctl.search='';ctl.pharmacyNotice='Ficha actualizada: '+phName(saved)+'. Las existencias no se modificaron.';}},f=>{
   const rg=f.querySelector('[data-regimen]'),preview=f.querySelector('[data-daily-preview]'),scheduledNote=f.querySelector('[data-scheduled-note]'),prnNote=f.querySelector('[data-prn-note]');
   const sync=()=>{
    const resident=f.scope.value==='Residente',med=resident&&f.category.value==='Medicamento',prn=med&&f.administrationMode.value==='PRN',scheduled=med&&!prn&&!!f.frequencyHours.value;
    f.resident.disabled=!resident;f.resident.required=resident;rg.hidden=!med;rg.querySelectorAll('input,select,textarea').forEach(e=>e.disabled=!med);
    scheduledNote.hidden=prn;prnNote.hidden=!prn;f.frequencyHours.disabled=!med||prn;f.dailyUse.disabled=prn;f.dailyUse.closest('label').hidden=prn;
    f.schedule.closest('label').firstChild.nodeValue=prn?'Indicaciones adicionales / límites prescritos (si constan)':'Horario / indicaciones adicionales';
    for(const k of ['unitsPerDose','firstDoseDate','firstDoseTime']){f[k].disabled=!scheduled;f[k].required=scheduled}
    f.unitsPerDose.min='0.000001';f.dailyUse.readOnly=scheduled;
    const confirmed=med&&f.regimenStatus.value==='Vigente';for(const k of ['dose','route','indication','source','schedule'])f[k].required=confirmed&&(k==='schedule'?!prn&&!scheduled:k==='route'?prn:k==='dose'?!scheduled:true);
    if(scheduled){const per=fractionValue(f.unitsPerDose.value),hours=Number(f.frequencyHours.value);if(per>0&&hours>0){const total=Math.round(per*24/hours*1e6)/1e6;f.dailyUse.value=total;preview.textContent='Consumo diario promedio: '+phQty(total,f.unit.value||'unidades')+'. '+(24/hours>=1?num(24/hours)+' toma(s) al día.':'Una toma cada '+hours+' horas.')}else{f.dailyUse.value='';preview.textContent='Indica cantidad por toma y hora inicial.'}}
    else preview.textContent='Sin descuento automático por horario. Puedes mantener un consumo diario orientativo.';
   };
   f.scope.onchange=sync;f.category.onchange=sync;f.administrationMode.onchange=sync;f.regimenStatus.onchange=sync;f.frequencyHours.onchange=sync;f.unitsPerDose.oninput=sync;f.unit.oninput=sync;sync();
  });
 }
 function prnForm(id){
  const requestId=crypto.randomUUID(),p=findPh(id),r=p.regimen,matching=cur().pharmacy.filter(x=>!x.archived&&x.scope==='Residente'&&x.category==='Medicamento'&&(x.id===id||x.resident!==p.resident&&p.strength&&x.strength===p.strength&&x.name.trim().toLowerCase()===p.name.trim().toLowerCase()&&x.unit.trim().toLowerCase()===p.unit.trim().toLowerCase())&&x.lots.some(l=>!l.voided&&l.quantity>0));
  dialog('Registrar toma PRN · '+phName(p),message('Solo registra una toma ya administrada conforme a la indicación vigente. No es una orden de administración ni una autorización para compartir medicamentos.')+message('Indicación registrada: '+r.dose+' · '+r.route+' · '+r.indication)+
   select('Inventario de origen (propietario)','sourceId',[['','Selecciona'],...matching.map(x=>[x.id,x.resident+(x.id===id?' (propio)':' (otro residente)')])],matching.some(x=>x.id===id)?id:'')+
   select('Lote de origen','lotId',[['','Selecciona']],'')+fractionField('Cantidad real administrada en '+phUnit(p.unit),'quantity','')+atFields()+textArea('Motivo de la toma','reason','',true)+textArea('Profesional que verificó la toma y referencia clínica','reference','',true)+
   select('¿Toma realizada y verificada contra la indicación vigente?','verified',[['','Selecciona'],['yes','Sí, ya administrada y verificada']],'')+
   '<div class="ops-wide ops-note" data-owner-confirm hidden><p>El medicamento saldrá del inventario del propietario y se creará una solicitud de reposición a cargo de la familia del receptor. Solo documenta operaciones permitidas por el protocolo de farmacia y con autorización clínica y consentimiento correspondiente.</p>'+select('¿Constan autorización, consentimiento y permiso del protocolo?','authorized',[['','Selecciona'],['yes','Sí, constan y el movimiento está permitido']],'')+'</div>',
   d=>save('pharmacyPrnUse',{...d,id,verified:d.verified==='yes',authorized:d.authorized==='yes'},[],requestId),f=>{
    const sync=()=>{const source=matching.find(x=>x.id===f.sourceId.value),borrowed=!!source&&source.id!==id,box=f.querySelector('[data-owner-confirm]');box.hidden=!borrowed;f.authorized.disabled=!borrowed;f.authorized.required=borrowed;f.authorized.value='';f.lotId.innerHTML='<option value="">Selecciona</option>'+((source?.lots||[]).filter(l=>!l.voided&&l.quantity>0).map(l=>'<option value="'+E(l.id)+'">'+E((l.code||'Sin número')+' · '+num(l.quantity)+' '+source.unit+' · cad. '+fmt(l.expiry))+'</option>').join(''));};
    f.quantity.min='0.000001';f.sourceId.onchange=sync;sync();
   });
 }
 function replacementForm(id){
  const requestId=crypto.randomUUID(),req=findReq(id),r=req.replacement,p=findPh(r.ownerId),remaining=Math.round((r.quantity-r.received)*1e6)/1e6;
  if(!p)return;
  dialog('Registrar reposición PRN · '+r.medication,message('Familia responsable: '+r.recipient+' · Reponer al propietario: '+r.owner+' · Pendiente: '+num(remaining)+' '+r.unit+' · Presentación: '+r.strength)+
   fractionField('Cantidad real recibida en '+phUnit(r.unit),'quantity',remaining)+select('Lote de destino','lotId',[['','Nuevo lote'],...p.lots.filter(l=>!l.voided).map(l=>[l.id,(l.code||'Sin número')+' · '+fmt(l.expiry)])],'',false)+
   textField('Número de lote','code','','text',false)+dateField('Caducidad','expiry','')+atFields()+textArea('Quién entregó y quién verificó la reposición','reference','',true)+
   select('¿Recepción real y presentación verificada?','verified',[['','Selecciona'],['yes','Sí, coinciden medicamento y presentación']],'')+message('Se incorpora al inventario del propietario; no registra un gasto. Se admiten reposiciones parciales.'),
   d=>save('pharmacyReplacement',{...d,id,verified:d.verified==='yes'},[],requestId),f=>{f.quantity.min='0.000001';f.quantity.max=String(remaining);const sync=()=>{const lot=p.lots.find(l=>l.id===f.lotId.value);f.code.readOnly=!!lot;f.expiry.readOnly=!!lot;f.code.value=lot?.code||'';f.expiry.value=lot?.expiry?fmt(lot.expiry):''};f.lotId.onchange=sync;sync()});
 }
 function stockForm(id,prnConsumption=false){
  const p=findPh(id),prn=p.regimen?.administrationMode==='PRN',lots=(p.lots||[]).filter(l=>!l.voided),initial=!lots.length,requestId=crypto.randomUUID();
  const kinds=[...(admin()?['Entrada por compra']:[]),'Entrada sin compra','Conteo físico',...(!initial?['Salida']:[])];
  dialog((initial?'Registrar existencias · ':'Existencias · ')+phName(p),
   (initial?message('Confirma las unidades físicas que realmente hay (escribe 0 si no queda ninguna). Si recibiste una entrega, selecciona Entrada sin compra.'): '')+
   select('Movimiento','kind',kinds,prnConsumption&&!initial?'Salida':'Conteo físico')+
   select('Lote','lotId',[['','Nuevo lote / sin lote registrado'],...lots.map(l=>[l.id,(l.code||'Sin número')+' · '+phQty(l.quantity,p.unit)+' · cad. '+fmt(l.expiry)])],lots.length===1?lots[0].id:'',false)+fractionField('Cantidad en '+phUnit(p.unit),'quantity','')+
   textField('Número de lote (si consta)','code','','text',false)+dateField('Caducidad del lote','expiry','',false)+atFields()+(p.category==='Medicamento'?select('Motivo de salida','use',['Consumo de medicamento','Otra salida'],'Consumo de medicamento',false):'')+textArea('Motivo / referencia del movimiento','reason',initial?'Conteo físico inicial':'',true)+
   (admin()?'<div class="ops-wide ops-fields" data-cost>'+numberField('Costo total de la entrada (opcional)','cost','',false)+textField('Proveedor o tienda','store','','text',false)+'</div>':'')+
   message(prn?'Registra un movimiento real de existencias; no equivale a una orden de administración. No hay descuento automático por horario.':'El conteo físico fija la cantidad real del lote; una entrada suma unidades. Solo registra un consumo cuando esté verificado. No se confirma ninguna dosis automáticamente.'),
   async d=>{const eventId=await save('stock',{...d,id},[],requestId);const event=cur().stockEvents?.find(e=>e.id===eventId);const saved=findPh(id);ctl.pharmacyNotice=event?'Movimiento confirmado: '+event.kind+' · '+num(event.quantity)+' '+p.unit+'. Lote: '+num(event.after)+' '+p.unit+' registrados después del movimiento.':'Movimiento confirmado. Revisa las existencias actualizadas de la ficha.';if(saved){ctl.scope=saved.scope;ctl.resident=saved.scope==='Residente'?saved.resident:'';ctl.search='';}},
   f=>{
    const sync=()=>{const entry=f.kind.value.startsWith('Entrada'),count=f.kind.value==='Conteo físico',newCount=count&&initial,lot=lots.find(l=>l.id===f.lotId.value),metadata=entry||newCount;
     if(f.use){f.use.disabled=f.kind.value!=='Salida';f.use.closest('label').hidden=f.use.disabled;}
     f.lotId.required=!entry&&!newCount;f.lotId.disabled=newCount;f.lotId.closest('label').hidden=newCount;
     f.code.disabled=!metadata;f.expiry.disabled=!metadata;f.code.closest('label').hidden=!metadata;f.expiry.closest('label').hidden=!metadata;
     if(entry&&lot){f.code.value=lot.code||'';f.expiry.value=lot.expiry?fmt(lot.expiry):'';f.code.readOnly=true;f.expiry.readOnly=true}else{f.code.readOnly=false;f.expiry.readOnly=false;}
     const cost=f.querySelector('[data-cost]');if(cost){cost.hidden=f.kind.value!=='Entrada por compra';cost.querySelectorAll('input').forEach(i=>i.disabled=cost.hidden)}
     f.quantity.min=count?'0':'0.000001';f.quantity.closest('label').firstChild.nodeValue=(count?'Existencia física total':entry?'Cantidad recibida':'Cantidad de salida')+' en '+p.unit;
    };f.kind.onchange=sync;f.lotId.onchange=sync;sync();
   });
 }
 function pharmacyNewForm(){
  const requestId=crypto.randomUUID(),prefixes=[];
  let serial=0;
  const keys=['existingId','category','name','strength','unit','minimum','dailyUse','note','administrationMode','regimenStatus','dose','route','schedule','indication','source','start','end','frequencyHours','unitsPerDose','firstDoseDate','firstDoseTime','stockMode','quantity','code','expiry'];
  const eligible=(scope,resident)=>cur().pharmacy.filter(p=>!p.archived&&p.scope===scope&&(scope==='General'||p.resident===resident)&&phTypes.includes(p.category));
  dialog('Nueva ficha de farmacia',
   select('Inventario','scope',['General','Residente'],ctl.scope||'Residente')+select('Residente propietario','resident',[['','Selecciona residente'],...cur().residents.map(r=>r.name)],ctl.resident||'')+
   message('Elige el residente o el inventario institucional. Si el medicamento ya existe, selecciona su ficha para sumar una recepción; para contar lo que ya hay, utiliza Actualizar existencias.')+
   '<div class="ops-wide" data-batch-list></div><div class="ops-wide ops-row"><button type="button" class="primary" data-add-med>+ Añadir otro medicamento</button><span class="ops-muted" data-batch-count></span></div>'+
   '<div class="ops-wide ops-fields" data-receipt-meta>'+atFields()+textArea('Motivo / quién entrega o verifica','reason','Registro de existencias de farmacia',true)+'</div>'+
   message('La cantidad disponible actual indica lo que queda; una recepción suma unidades. Si no conoces la cantidad, selecciona Guardar sin indicar cantidad. No se registra ningún gasto ni se confirma una dosis.'),
   async d=>{
    const items=prefixes.map(prefix=>Object.fromEntries(keys.filter(k=>Object.hasOwn(d,prefix+k)).map(k=>[k,d[prefix+k]])));
    await save('pharmacyReceiveBatch',{scope:d.scope,resident:d.resident||'',at:d.at,reason:d.reason,items},[],requestId);
    const summary=ctl.lastSave?.summary;
    ctl.scope=summary?.scope||d.scope;ctl.resident=ctl.scope==='Residente'?(summary?.resident||d.resident):'';ctl.search='';
    ctl.pharmacyNotice=summary?'Guardado confirmado: '+summary.created+' ficha(s) nueva(s), '+summary.counted+' conteo(s), '+summary.received+' entrada(s), '+summary.deferred+' sin cantidad registrada. '+summary.lines.map(l=>l.name+': '+(l.mode==='defer'?'existencias no registradas':num(l.quantity)+' '+l.unit+(l.mode==='count'?' contadas':' recibidas'))).join(' · '):'Registro confirmado. Revisa las existencias guardadas en el inventario.';
   },f=>{
    const list=f.querySelector('[data-batch-list]'),add=f.querySelector('[data-add-med]'),count=f.querySelector('[data-batch-count]');
    const refreshCount=()=>{
     [...list.children].forEach((row,index)=>{row.querySelector('[data-med-title]').textContent='Medicamento '+(index+1);row.querySelector('[data-remove-med]').disabled=prefixes.length===1});
     count.textContent=prefixes.length+' de 20';add.disabled=prefixes.length>=20;
     f.querySelector('[type=submit]').textContent=prefixes.length===1?'Guardar':'Guardar todos';
    };
    const refreshRow=(row,updateOptions=false)=>{
     const prefix=row.dataset.batchRow,field=k=>row.querySelector('[name="'+prefix+k+'"]'),choice=field('existingId');
     if(updateOptions){
      const selected=choice.value,options=eligible(f.scope.value,f.resident.value);
      choice.innerHTML='<option value="">Nuevo medicamento o insumo</option>'+options.map(p=>'<option value="'+E(p.id)+'">'+E(p.name+(p.strength?' · '+p.strength:'')+' · '+p.unit)+'</option>').join('');
      choice.value=options.some(p=>p.id===selected)?selected:'';
     }
     const p=eligible(f.scope.value,f.resident.value).find(p=>p.id===choice.value),newFields=row.querySelector('[data-new-med]'),info=row.querySelector('[data-existing-info]');
     newFields.hidden=!!p;newFields.querySelectorAll('input,select,textarea').forEach(el=>el.disabled=!!p);
     info.hidden=!p;info.textContent=p?'Ficha existente: '+p.name+' · '+(p.strength||'Sin presentación registrada')+' · '+(p.stock?.status==='Sin conteo'?'Existencias no registradas':num(p.stock?.available)+' '+p.unit+' registrados')+'. Se conserva la indicación actual.':'';
     const mode=field('stockMode'),modeBefore=mode.dataset.existing==='yes';
     if(p){mode.value='entry';mode.dataset.existing='yes';}else if(modeBefore){mode.value='count';delete mode.dataset.existing;}
     // Keep the selector in the form so its selected value is sent, but hide it
     // when the existing-item workflow always represents a receipt.
     mode.closest('label').hidden=!!p;
     const deferred=!p&&mode.value==='defer',counting=!p&&mode.value==='count',q=field('quantity');
     q.disabled=deferred;q.required=!deferred;q.min=counting?'0':'0.000001';q.closest('label').hidden=deferred;
     for(const k of ['code','expiry']){field(k).disabled=deferred;field(k).closest('label').hidden=deferred;}
     row.querySelector('[data-qty-label]').firstChild.nodeValue=(counting?'Cantidad disponible actual (puede ser 0)':'Cantidad recibida')+' en '+(p?.unit||field('unit').value||'la unidad de existencias');
     if(p)return;
     const reg=row.querySelector('[data-batch-regimen]'),med=f.scope.value==='Residente'&&field('category').value==='Medicamento';
     reg.hidden=!med;reg.querySelectorAll('input,select,textarea').forEach(el=>el.disabled=!med);
     const prn=med&&field('administrationMode').value==='PRN',scheduled=med&&!prn&&!!field('frequencyHours').value;
     field('dailyUse').disabled=prn;field('dailyUse').closest('label').hidden=prn;field('dailyUse').readOnly=scheduled;
     field('frequencyHours').disabled=!med||prn;field('frequencyHours').closest('label').hidden=prn;
     for(const k of ['unitsPerDose','firstDoseDate','firstDoseTime']){const el=field(k);el.disabled=!scheduled;el.required=scheduled;el.closest('label').hidden=!scheduled}
     field('unitsPerDose').min='0.000001';
     const preview=row.querySelector('[data-batch-daily-preview]');
     if(scheduled){const per=fractionValue(field('unitsPerDose').value),hours=Number(field('frequencyHours').value);field('dailyUse').value=per>0?Math.round(per*24/hours*1e6)/1e6:'';preview.textContent=per>0?'Consumo diario promedio: '+phQty(Number(field('dailyUse').value),field('unit').value||'unidades')+'.':'Indica cantidad por toma y hora inicial.';}
     else preview.textContent=prn?'Sin descuento automático por horario.':'Sin descuento automático por horario; puedes indicar consumo diario orientativo.';
     field('schedule').closest('label').firstChild.nodeValue=prn?'Instrucciones y límites prescritos':'Horario / instrucciones prescritas';
     const confirmed=med&&field('regimenStatus').value==='Vigente';
     for(const k of ['dose','route','source','indication','schedule'])field(k).required=confirmed&&(k==='schedule'?!prn&&!scheduled:k==='route'?prn:k==='dose'?!scheduled:true);
    };
    const append=()=>{
     if(ctl.busy||prefixes.length>=20)return;
     const prefix='batch'+serial+++'_';prefixes.push(prefix);
     const n=k=>prefix+k;
     const row=document.createElement('section');row.dataset.batchRow=prefix;row.className='ops-card';
     row.innerHTML='<div class="ops-row"><h3 data-med-title>Medicamento</h3><button type="button" data-remove-med>Quitar</button></div><div class="ops-fields">'+
      '<div class="ops-wide">'+select('Medicamento o insumo',n('existingId'),[['','Nuevo medicamento o insumo']],'',false)+'</div><p class="ops-wide ops-note" data-existing-info hidden></p>'+
      '<div class="ops-wide ops-fields" data-new-med>'+select('Categoría',n('category'),phTypes,phTypes[0])+textField('Nombre del producto',n('name'))+textField('Concentración o presentación',n('strength'),'','text',false)+textField('Unidad de existencias (tabletas, ml, piezas…)',n('unit'))+numberField('Mínimo para aviso de reposición',n('minimum'),0)+numberField('Uso diario promedio (en unidad de inventario)',n('dailyUse'),'',false)+
      '<details class="ops-wide ops-note" data-batch-regimen><summary>Indicación clínica documentada (opcional)</summary>'+message('Si aún no se ha confirmado el tratamiento, conserva el estado Por confirmar. Captura solamente lo indicado por el profesional.')+'<div class="ops-fields">'+
      select('Estado',n('regimenStatus'),['Por confirmar','Vigente','Suspendido','Finalizado'],'Por confirmar')+select('Modalidad',n('administrationMode'),[['Regular','Regular / programada'],['PRN','Por razón necesaria (PRN)']],'Regular')+
      textField('Dosis prescrita',n('dose'),'','text',false)+textField('Vía prescrita',n('route'),'','text',false)+textArea('Horario / instrucciones prescritas',n('schedule'))+textArea('Motivo de indicación',n('indication'))+textField('Profesional / fuente de indicación',n('source'),'','text',false)+
      dateField('Inicio del tratamiento',n('start'),'',false)+dateField('Fin del tratamiento',n('end'),'',false)+
      select('Frecuencia programada',n('frequencyHours'),[['','Sin agenda programada (completar horario)'],...[4,6,8,12,24,48].map(h=>[String(h),'Cada '+h+' horas'])],'',false)+fractionField('Cantidad por toma (ej. 1/4, 1/2, 3/4)',n('unitsPerDose'),'',false)+dateField('Fecha de primera toma programada',n('firstDoseDate'),dateNow(),false)+textField('Hora de primera toma',n('firstDoseTime'),'','time',false)+
      '</div><p class="ops-muted" data-batch-daily-preview></p></details>'+textArea('Observaciones de la ficha',n('note'))+'</div>'+
      select('¿Qué deseas registrar?',n('stockMode'),[['count','Cantidad disponible actual'],['entry','Entrada recibida'],['defer','Guardar sin indicar cantidad']],'count')+fractionField('Cantidad disponible',n('quantity'),'',false).replace('<label>','<label data-qty-label>')+textField('Lote (si consta)',n('code'),'','text',false)+dateField('Caducidad (si consta)',n('expiry'),'',false)+'</div>';
     list.append(row);
     const field=k=>row.querySelector('[name="'+n(k)+'"]');
     row.querySelector('[data-remove-med]').onclick=()=>{if(ctl.busy||prefixes.length===1)return;prefixes.splice(prefixes.indexOf(prefix),1);row.remove();refreshCount()};
     for(const k of ['existingId','category','regimenStatus','administrationMode','frequencyHours','stockMode'])field(k).onchange=()=>refreshRow(row);
     field('unit').oninput=()=>refreshRow(row);field('unitsPerDose').oninput=()=>refreshRow(row);
     refreshRow(row,true);refreshCount();
     if(prefixes.length>1)row.scrollIntoView({block:'nearest',behavior:'smooth'});
    };
    const syncInventory=()=>{const resident=f.scope.value==='Residente';f.resident.disabled=!resident;f.resident.required=resident;f.resident.closest('label').hidden=!resident;[...list.children].forEach(row=>refreshRow(row,true));};
    f.scope.onchange=syncInventory;f.resident.onchange=syncInventory;syncInventory();
    add.onclick=append;append();
   });
 }
 function pharmacyReceiptsView(){
  const receipts=(cur().pharmacyReceipts||[]).filter(r=>(r.scope||'Residente')===ctl.scope&&(ctl.scope==='General'||!ctl.resident||r.resident===ctl.resident)).slice().reverse().slice(0,20);
  if(!receipts.length)return '';
  return section('Recepciones de medicamentos',receipts.map(r=>'<details class="ops-item"><summary>'+E((r.scope==='General'?'Renara':r.resident)+' · '+fmt(r.at)+' · '+r.items.length+' producto(s)')+'</summary><p>'+E(r.reason)+'</p>'+
   table(['Medicamento','Cantidad recibida','Lote','Caducidad'],r.items.map(i=>[E(i.name+(i.strength?' · '+i.strength:'')),E(num(i.quantity)+' '+i.unit),E(i.code||'Sin número'),E(fmt(i.expiry))]))+
   '<p class="ops-muted">Registrado por '+E(r.createdBy||'')+'</p></details>').join(''));
 }
 function dailyAdministrationView(){
  const day=cur().day||dateNow(),person=ctl.dailyResident||'',all=(cur().administrations||[]).filter(e=>!person||e.resident===person),events=all.filter(e=>e.scheduledAt.slice(0,10)===day),rows=(cur().scheduled||[]).filter(x=>!person||findPh(x.productId).resident===person).slice().sort((a,b)=>a.scheduledAt.localeCompare(b.scheduledAt)||findPh(a.productId).resident.localeCompare(findPh(b.productId).resident,'es'));
  const pending=rows.filter(x=>!events.some(e=>e.productId===x.productId&&e.scheduledAt===x.scheduledAt));
  const recorded=events.slice().sort((a,b)=>a.scheduledAt.localeCompare(b.scheduledAt));
  const noSchedule=cur().pharmacy.filter(p=>!p.archived&&p.scope==='Residente'&&p.category==='Medicamento'&&p.regimen?.status==='Vigente'&&p.regimen.administrationMode!=='PRN'&&!p.regimen.inventorySchedule&&(!person||p.resident===person));
  const prnList=pharmacyEditor()?cur().pharmacy.filter(p=>!p.archived&&p.scope==='Residente'&&p.regimen?.administrationMode==='PRN'&&p.regimen.status==='Vigente'&&!invalidPhUnit(p.unit)&&(!person||p.resident===person)):[];
  const history=all.filter(e=>e.scheduledAt.slice(0,10)!==day).slice().reverse().slice(0,100);
  const eventRow=e=>[E(fmt(e.scheduledAt)),E(e.resident+' · '+e.medication),E(e.outcome==='omitted'?'No administrado':e.outcome==='changed'?'Cambio registrado':'Administrado'),E(e.outcome==='omitted'?'—':phQty(e.quantity,e.unit)),E(fmt(e.at)+' · '+(e.byName||e.by)),E(e.reason||'—')+(e.reference?'<br>'+E(e.reference):''),E(e.inventory)];
  return section('Tomas de hoy · '+fmt(day),select('Residente','dailyResident',[['','Todos los residentes'],...cur().residents.map(r=>r.name)],person,false)+message('Registra cada toma inmediatamente después de comprobar lo que ocurrió. El horario no descuenta medicamentos ni confirma dosis automáticamente.')+
   '<div class="ops-grid">'+card('Pendientes',pending.length)+card('Administradas',events.filter(e=>e.outcome!=='omitted').length)+card('No administradas',events.filter(e=>e.outcome==='omitted').length)+'</div>'+
   (noSchedule.length?message('Por completar horario y cantidad prescrita: '+noSchedule.map(phName).join('; ')+'. Solicita a farmacia revisar estas fichas.','ops-warn'):'')+
   '<div class="ops-list">'+(pending.length?pending.map(x=>{const p=findPh(x.productId),r=p.regimen,slot=JSON.stringify([p.id,x.scheduledAt]);return '<article class="ops-item"><div class="ops-row"><strong>'+E(x.scheduledAt.slice(11,16)+' · '+p.resident)+'</strong>'+status(x.scheduledAt<=now()?'Pendiente':'Programada')+'</div><h3>'+E(p.name+(p.strength?' · '+p.strength:''))+'</h3><p><strong>Dosis prescrita:</strong> '+E(r.dose)+' · '+E(phQty(r.inventorySchedule.unitsPerDose,p.unit))+' · '+E(r.route||'Vía por verificar')+'</p>'+
     (p.stock.status==='Sin conteo'||p.stock.projectionReview||invalidPhUnit(p.unit)?message('Existencias por confirmar. Puedes documentar la toma real; revisa el conteo con farmacia.','ops-warn'):'')+
     actions(button('Sí se administró','dailyGiven',slot,true),...(x.scheduledAt<=now()?[button('No se administró','dailyOmitted',slot)]:[]),button('Registrar cambio','dailyChanged',slot))+'</article>'}).join(''):'<p class="ops-muted">No hay tomas programadas pendientes para hoy.</p>')+'</div>')+
   (prnList.length?section('Medicamentos por razón necesaria (PRN)',message('Registra solo las tomas efectivamente administradas, conforme a la indicación vigente.')+prnList.map(p=>'<div class="ops-row"><strong>'+E(phName(p))+'</strong>'+button('Registrar toma PRN','phPrn',p.id)+'</div>').join('')):'')+
   section('Registro de hoy',table(['Hora programada','Residente / medicamento','Resultado','Cantidad real','Fecha / responsable','Observaciones','Inventario'],recorded.map(eventRow)))+
   section('Historial de días anteriores',table(['Hora programada','Residente / medicamento','Resultado','Cantidad real','Fecha / responsable','Observaciones','Inventario'],history.map(eventRow)));
 }
 function dailyAdministrationForm(value,outcome){
  const [id,scheduledAt]=JSON.parse(value),p=findPh(id),r=p.regimen,rule=r.inventorySchedule,qty=rule.unitsPerDose,requestId=crypto.randomUUID(),given=outcome!=='omitted',changed=outcome==='changed';
  const eligible=(p.lots||[]).filter(l=>!l.voided&&l.quantity>0&&(!l.expiry||l.expiry>=dateNow())),known=p.stock.status!=='Sin conteo'&&!p.stock.projectionReview&&!invalidPhUnit(p.unit),selected=known&&eligible.length===1&&eligible[0].quantity>=qty&&!changed?eligible[0].id:'';
  const title=outcome==='omitted'?'No administrado':changed?'Registrar cambio de dosis':'Confirmar administración';
  dialog(title+' · '+p.resident,message(p.name+' · '+(p.strength||'')+' · '+r.dose+' · '+phQty(qty,p.unit)+' · '+scheduledAt.slice(11,16))+
    atFields()+(changed?fractionField('Cantidad realmente administrada (en '+phUnit(p.unit)+')','quantity','',true):'')+
    (given&&known?select('Lote realmente utilizado','lotId',[['','Sin lote seleccionado'],...eligible.map(l=>[l.id,(l.code||'Sin número')+' · '+phQty(l.quantity,p.unit)+' · cad. '+fmt(l.expiry)])],selected,false):'')+
    (given?'<label class="ops-wide" data-reconcile><input type="checkbox" name="reconcile" value="yes"> No puedo confirmar existencias / lote: registrar la toma y avisar a farmacia para conciliar el conteo.</label>':'')+
    textArea(changed?'Qué cambió y por qué':given?'Observaciones (opcional)':'Motivo de no administración','reason','',outcome!=='given')+
    (changed?textField('Profesional / referencia de la indicación autorizada','reference'):'')+
    message('Confirma solo lo ocurrido y verificado. No es una orden médica. '+(changed?'El registro no cambia la prescripción vigente.':'')),
    async d=>{if(given&&!d.lotId&&d.reconcile!=='yes')throw Error('Selecciona el lote usado o marca que las existencias necesitan conciliación.');await save('pharmacyAdministration',{...d,id,scheduledAt,outcome,expectedVersion:p.updatedAt||'',reconcile:d.reconcile==='yes'},[],requestId);},
    f=>{const box=f.querySelector('[data-reconcile]');if(box&&f.lotId){const sync=()=>{box.hidden=!!f.lotId.value;f.reconcile.disabled=!!f.lotId.value;if(f.lotId.value)f.reconcile.checked=false};f.lotId.onchange=sync;sync()}});
 }
 function pharmacyView(){
  const resident=ctl.scope==='Residente',all=cur().pharmacy.filter(p=>!p.archived&&p.scope===ctl.scope),rows=all.filter(p=>(!resident||!ctl.resident||p.resident===ctl.resident)&&[p.name,p.strength,p.resident,p.category].join(' ').toLowerCase().includes(ctl.search.toLowerCase()));
  const nav=actions(button('Administración diaria','view','Administración diaria',true),button('Inventario de Renara ('+cur().pharmacy.filter(p=>!p.archived&&p.scope==='General').length+')','scope','General',!resident),button('Por residente ('+cur().pharmacy.filter(p=>!p.archived&&p.scope==='Residente').length+')','scope','Residente',resident));
  return section('Farmacia e insumos',nav+(!manager()?message('Puedes consultar y actualizar las fichas, registrar entradas sin compra, salidas y conteos físicos, y enviar avisos de reposición. Solo Administración registra compras y costos.'):'')+message('Inventario independiente de la despensa. El stock institucional y el de cada residente se mantienen separados. Las fechas de agotamiento son orientativas. Las existencias solo cambian con movimientos reales. Usa Administración diaria para confirmar cada toma.')+
   '<div class="ops-grid">'+card('Fichas visibles',rows.length)+card('Por registrar',rows.filter(p=>p.stock.status==='Sin conteo').length)+card('Agotados',rows.filter(p=>p.stock.status==='Agotado').length)+card('Otras revisiones',rows.filter(p=>invalidPhUnit(p.unit)||!['Disponible','Sin conteo','Agotado'].includes(p.stock.status)||p.stock.expiring>0||p.stock.expired>0).length)+'</div>'+
   (resident?select('Residente','opsResident',[['','Todos los residentes'],...cur().residents.map(r=>r.name)],ctl.resident,false):'')+
   '<div class="ops-search">'+textField('Buscar producto o residente','opsSearch',ctl.search,'text',false)+'</div>'+ (pharmacyEditor()?actions(button('Añadir ficha','newPh','',true)):'')+
   (ctl.pharmacyNotice?message(ctl.pharmacyNotice):'')+
   '<div class="ops-list">'+(rows.length?rows.map(p=>{
    const r=p.regimen,st=p.stock,prn=r?.administrationMode==='PRN',automatic=!prn&&!!r?.inventorySchedule,projected=st.estimatedAvailable!=null,uncounted=st.status==='Sin conteo';return '<article class="ops-item"><div class="ops-row"><strong>'+E(phName(p))+'</strong>'+status(invalidPhUnit(p.unit)?'Unidad por confirmar':st.status==='Sin conteo'?'Registrar existencias':st.status==='Por confirmar'?'Revisar conteo':st.status)+'</div><p class="ops-muted">'+E(p.category+' · '+(p.scope==='General'?'Propiedad de Renara':'Propiedad del residente'))+'</p>'+
    '<div class="ops-grid" style="margin-top:10px">'+card(projected?'Existencias estimadas':'Existencias registradas',uncounted?'No registradas':phQty(projected?st.estimatedAvailable:st.available,p.unit))+(projected?card('Existencias registradas',num(st.available)+' '+p.unit):'')+(automatic?card('Consumo previsto / día',phQty(st.dailyUse,p.unit)):'')+card('Mínimo',phQty(p.minimum,p.unit))+card('Agotamiento estimado',prn?'Según consumo real':st.estimatedEnd?fmt(st.estimatedEnd):'Sin estimación')+'</div>'+
    (uncounted?message('Registra cuántas unidades quedan. Si no queda ninguna, escribe 0.','ops-warn'):'')+(st.projectionReview?message('Revisa las existencias físicas: hubo estimaciones antiguas o tomas sin descuento conciliado. Confirma cada lote antes de descontar nuevas tomas.','ops-warn'):projected?message((automatic&&r.status==='Vigente'?'Descuento automático estimado desde ':'Estimación conservada desde ')+fmt(st.projectionAt)+'. No acredita que se hayan administrado las dosis. Verifica el stock real al contar.',''):'')+
    (st.expired>0?message(num(st.expired)+' '+p.unit+' caducados; no cuentan en existencias utilizables.','ops-danger'):'')+(st.expiring>0?message(st.expiring+' lote(s) vencen dentro de 30 días.','ops-warn'):'')+
    (r?'<div class="ops-note"><div class="ops-row"><strong>Tratamiento registrado</strong>'+status(r.status)+'</div><p><strong>Modalidad:</strong> '+E(prn?'Por razón necesaria (PRN)':'Regular / programada')+'</p><p><strong>Dosis:</strong> '+E(r.dose||'Por confirmar')+' · <strong>Vía:</strong> '+E(r.route||'Por confirmar')+'</p><p><strong>'+(prn?'Indicaciones adicionales':'Horario')+':</strong> '+E(r.schedule||(prn?'Sin horario fijo':'Por confirmar'))+'</p>'+(automatic?'<p><strong>Cantidad programada:</strong> '+E(phQty(r.inventorySchedule.unitsPerDose,p.unit)+' cada '+r.inventorySchedule.intervalHours+' h')+' · <strong>Primera toma programada:</strong> '+E(fmt(r.inventorySchedule.firstAt))+'</p>':'')+'<p><strong>Motivo:</strong> '+E(r.indication||'Por confirmar')+'</p><p><strong>Fuente:</strong> '+E(r.source||'Por confirmar')+'</p><p><strong>Vigencia:</strong> '+E(fmt(r.start)+' a '+(r.end?fmt(r.end):'sin fecha final registrada'))+'</p></div>':'')+
    (invalidPhUnit(p.unit)?message('La unidad de existencias registrada no es válida. Corrige la unidad en Editar ficha antes de descontar tomas.','ops-warn'):'')+(p.note?'<p>'+E(p.note)+'</p>':'')+
    ((cur().prnEvents||[]).some(e=>e.prn.recipientId===p.id||e.productId===p.id)?'<h4>Tomas PRN registradas / salidas a otro residente</h4>'+table(['Fecha','Receptor','Propietario','Cantidad','Motivo / verificación'],(cur().prnEvents||[]).filter(e=>e.prn.recipientId===p.id||e.productId===p.id).slice().reverse().slice(0,20).map(e=>[E(fmt(e.at)),E(e.prn.recipient),E(e.prn.owner),E(num(e.quantity)+' '+e.prn.unit),E(e.reason+' · '+e.prn.reference)])):'')+
    table(['Lote','Cantidad registrada','Caducidad'],p.lots.filter(l=>!l.voided).map(l=>[E(l.code||'Sin número')+(st.reviewLots?.includes(l.id)?'<br><span class="ops-warn">Requiere conteo</span>':''),E(phQty(l.quantity,p.unit)),E(fmt(l.expiry))]))+
    ((cur().stockEvents||[]).some(e=>e.productId===p.id)?'<details class="ops-note"><summary>Últimos movimientos registrados</summary>'+table(['Fecha','Movimiento','Cantidad','Cantidad posterior del lote'],(cur().stockEvents||[]).filter(e=>e.productId===p.id).slice().reverse().slice(0,5).map(e=>[E(fmt(e.at)),E(e.kind),E(phQty(e.quantity,p.unit)),E(phQty(e.after,p.unit))]))+'</details>':'')+actions(button('Solicitar reposición','phRequest',p.id,true),...(!uncounted?[button('Notificar bajo','phLow',p.id)]:[]),...(pharmacyEditor()&&prn&&r.status==='Vigente'&&!invalidPhUnit(p.unit)?[button('Registrar toma PRN','phPrn',p.id,true)]:[]),...(pharmacyEditor()&&!invalidPhUnit(p.unit)?[button(uncounted?'Registrar existencias':'Actualizar existencias','phStock',p.id,uncounted)]:[]),...(pharmacyEditor()?[button('Editar ficha','phEdit',p.id)]:[]),...(admin()&&p.lots.every(l=>l.quantity===0)?[button('Archivar','phArchive',p.id)]:[]))+'</article>';
   }).join(''):'<p class="ops-muted">No hay fichas en este inventario. '+(pharmacyEditor()?'Agrega únicamente productos y tratamientos confirmados.':'Solicita a la encargada que capture los datos.')+'</p>')+'</div>')+
   pharmacyReceiptsView()+
   (manager()?section('Historial de existencias',table(['Fecha','Producto','Movimiento','Cantidad','Motivo',...(admin()?['Costo','Proveedor']:[])],cur().stockEvents.filter(e=>all.some(p=>p.id===e.productId)).slice().reverse().slice(0,80).map(e=>[E(fmt(e.at)),E(phName(findPh(e.productId))),E(e.kind+(e.kind==='Salida'&&e.use?' · '+e.use:'')),E(num(e.delta)),E(e.reason||''),...(admin()?[money(e.cost),E(e.store||'')]:[])]))):'');
 }
 const assetPersonal=()=>ctl.assetScope==='Residente';
 const householdAccess=()=>admin()||cur()?.householdAssets===true;
 const availableAssetCategories=personal=>personal?belongingCategories:householdAccess()?assetCategories:['Fisioterapia'];
 const assetCategoryLabel=category=>({'Mobiliario':'Mobiliario y muebles','Cocina':'Utensilios y equipo de cocina','Limpieza y equipo':'Herramientas y equipo de limpieza','Electrónica':'Electrodomésticos y electrónica'})[category]||category;
 const assetCategoryOptions=(cats,personal)=>cats.map(c=>[c,personal?c:assetCategoryLabel(c)]);
 const attentionStates=['Requiere reparación','Fuera de servicio','Dañado','No localizado','Agotado'];
 const inventoryAssets=()=> (cur().assets||[]).filter(p=>(p.scope||'Renara')===ctl.assetScope&&(!assetPersonal()||!ctl.assetResident||p.resident===ctl.assetResident));
 function assetForm(id){
  const p=(cur().assets||[]).find(x=>x.id===id)||{},scope=p.scope||ctl.assetScope,personal=scope==='Residente',cats=availableAssetCategories(personal),conditions=personal?belongingConditions:assetConditions;
  const requestId=crypto.randomUUID(),remaining=Math.max(0,20-(p.photos||[]).length);
  const residentOptions=(cur().assetResidents||[]).filter(r=>r.active||p.resident===r.name||(admin()&&id)).map(r=>[r.name,r.name+(r.active?'':' · Inactivo')]);
  dialog(id?'Editar '+(personal?'pertenencia':'equipo'):'Registrar '+(personal?'pertenencia':'bien o equipo'),
  (personal?(id?'<p class="ops-wide"><strong>Residente:</strong> '+E(p.resident)+'</p>':select('Residente propietario','resident',[['','Elige residente'],...residentOptions],ctl.assetResident)): '')+
  textField(personal?'Nombre de la pertenencia':'Nombre del bien o artículo','name',p.name||'')+select('Categoría','category',assetCategoryOptions(cats,personal),p.category||((cats.includes(ctl.assetCategory)&&ctl.assetCategory)||cats[0]))+
  textField(personal?'Cantidad actual':'Cantidad de piezas','quantity',p.quantity??1,'number',true,'min="'+(personal?'0':'1')+'" step="1"')+
  (personal?select('Unidad','unit',belongingUnits,p.unit||'Piezas'):'')+textField('Ubicación','location',p.location||'')+select('Estado','condition',conditions,p.condition||'Bueno')+
  textField('Identificador / descripción distintiva (opcional)','code',p.code||'','text',false)+
  (admin()?dateField('Fecha de adquisición (opcional)','acquired',p.acquired||'',false)+numberField('Costo total (opcional)','cost',p.cost??'',false):'')+
  (personal?'':dateField('Próximo mantenimiento (opcional)','maintenance',p.maintenance||'',false))+textArea('Observaciones','note',p.note||'')+
  '<div class="ops-wide ops-asset-photo-field"><strong>Fotografías de evidencia (opcional)</strong><p class="ops-muted">'+E(p.photos?.length?'Ya guardadas: '+p.photos.length+'. Puedes consultarlas aquí, añadir otras'+(admin()?' o quitar las que ya no necesites':'')+'.':'Adjunta fotos del bien, su ubicación o su estado.')+'</p>'+(p.photos?.length?assetPhotoGallery(p,false,admin()):'')+((remaining||admin())?'<label>Seleccionar fotos<input name="assetPhotoInput" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><button type="button" data-clear-evidence>Quitar fotos seleccionadas</button><p class="ops-muted">JPG, PNG o WEBP · Hasta '+(admin()?5:Math.min(5,remaining))+' fotos por vez, hasta 25 MB originales. Se optimizan automáticamente. Máximo 20 por ficha, contando las fotos que conserves.</p>':'<p class="ops-muted">Esta ficha ya tiene 20 fotografías.</p>')+'<p class="ops-muted">Evita incluir personas o datos personales en las fotografías.</p></div>'+
  (id?textArea('Motivo del cambio (si cambia cantidad, ubicación o estado)','reason','',false):'')+
  message(personal?'Cada pertenencia se vincula a un solo residente. Registra objetos iguales con la misma unidad, ubicación y estado; no mezcles pertenencias de distintos residentes.': 'Registra muebles (camas, sillas), utensilios (platos, vasos, cubiertos, ollas), herramientas de limpieza (escobas, trapeadores, cubetas) y otros bienes. Agrupa solo piezas iguales con la misma ubicación y estado. Si una pieza tiene otro estado o ubicación, regístrala por separado.')+
  (admin()?message('El costo es informativo: no genera un gasto ni un pago.'):''),
  async(d,f)=>{const originalPhotos=Array.from(f.querySelector('[name=assetPhotoInput]')?.files||[]);delete d.assetPhotoInput;
   const removedPhotoIds=Array.from(f.querySelectorAll('[data-remove-photo][aria-pressed="true"]'),b=>b.dataset.removePhoto);if(removedPhotoIds.length&&!window.confirm('¿Quitar '+removedPhotoIds.length+' fotografía(s) de esta ficha? Los demás datos se conservarán.'))throw Error('No se guardaron los cambios. Puedes desmarcar las fotografías o volver a guardar.');
   
   const submit=f.querySelector('[type=submit]'),close=f.querySelectorAll('[data-close]');if(originalPhotos.length){submit.textContent='Preparando fotos…';close.forEach(b=>b.disabled=true);}
   try{const photos=await prepareEvidencePhotos(originalPhotos,remaining+removedPhotoIds.length,(i,n)=>{submit.textContent='Preparando foto '+i+' de '+n+'…'});if(photos.length)submit.textContent='Guardando fotos…';await save('assetSave',{...d,id,scope,resident:p.resident||d.resident||'',removedPhotoIds},photos,requestId);if(personal&&d.resident)ctl.assetResident=d.resident;}
   finally{submit.textContent='Guardar';close.forEach(b=>b.disabled=false);}
  },f=>{f.closest('dialog').addEventListener('cancel',e=>{if(ctl.busy)e.preventDefault()});for(const b of f.querySelectorAll('[data-remove-photo]'))b.onclick=()=>{if(ctl.busy)return;const marked=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(marked));b.textContent=marked?'Deshacer · se quitará al guardar':'Quitar foto';};});
 }
 function assetPhotoGallery(p,activity=false,canRemove=false){
  const photos=p.photos||[];
  if(!photos.length)return activity?'':'<p class="ops-muted ops-photo-empty">Sin fotografías guardadas en esta ficha.</p>';
  const label=activity?'Fotografías de evidencia':'Ver fotografías guardadas';
  return '<details class="ops-asset-photos'+(activity?'':' ops-equipment-photos')+'"><summary><span>'+label+' ('+photos.length+')</span></summary><div class="ops-asset-photo-grid">'+photos.map((photo,i)=>{const url='/api/ops/'+(activity?'activity-photos':'asset-photos')+'/'+encodeURIComponent(p.id)+'/'+encodeURIComponent(photo.id);return '<figure><a href="'+E(url)+'" target="_blank" rel="noopener noreferrer" title="Abrir fotografía '+(i+1)+' en tamaño completo"><img data-evidence-src="'+E(url)+'" loading="lazy" decoding="async" alt="'+E('Evidencia '+(i+1)+' de '+(activity?p.title:p.name))+'"></a><div class="ops-photo-feedback" hidden><span role="status">No se pudo cargar la fotografía.</span><button type="button" data-evidence-retry>Reintentar</button></div><figcaption><a href="'+E(url)+'" target="_blank" rel="noopener noreferrer">Ver foto '+(i+1)+' en tamaño completo</a> · '+E(fmt(photo.at||''))+'<br><a href="'+E(url+'?download=1')+'">Descargar</a>'+(!activity&&canRemove?'<br><button type="button" data-remove-photo="'+E(photo.id)+'" aria-pressed="false">Quitar foto</button>':'')+'</figcaption></figure>'}).join('')+'</div></details>';
 }
 function loadEvidenceImage(img){
  const feedback=img.closest('figure')?.querySelector('.ops-photo-feedback'),src=img.dataset.evidenceSrc;
  if(!src)return;
  if(feedback)feedback.hidden=true;
  img.onload=()=>{if(feedback)feedback.hidden=true;};
  img.onerror=()=>{if(feedback)feedback.hidden=false;};
  img.removeAttribute('data-evidence-src');img.dataset.evidenceUrl=src;img.src=src;
 }
 function assetRows(){
  const q=ctl.assetSearch.trim().toLowerCase(),personal=assetPersonal(),rows=inventoryAssets().filter(p=>(ctl.assetArchived==='Bajas'?p.archived:!p.archived)&&(!ctl.assetCategory||p.category===ctl.assetCategory)&&(!ctl.assetCondition||p.condition===ctl.assetCondition)&&[p.name,p.resident,p.location,p.category,p.code,p.note].join(' ').toLowerCase().includes(q)).sort((a,b)=>(a.resident||'').localeCompare(b.resident||'','es')||a.category.localeCompare(b.category,'es')||a.name.localeCompare(b.name,'es'));
  if(!rows.length)return '<p class="ops-muted">'+(ctl.assetArchived==='Bajas'?'No hay bajas en esta vista.':'No hay registros en esta vista. Registra '+(personal?'una pertenencia':'un equipo')+' o ajusta los filtros.')+'</p>';
  return rows.map(p=>'<article class="ops-item"><div class="ops-row"><strong>'+E(p.name)+'</strong>'+status(p.archived?'Baja':p.condition)+'</div>'+
  (personal?'<p><strong>'+E(p.resident)+(p.residentActive?'':' · Inactivo')+'</strong></p>':'')+'<p class="ops-muted">'+E((personal?p.category:assetCategoryLabel(p.category))+' · '+p.location)+'</p><p><strong>'+E(num(p.quantity))+'</strong> '+E((p.unit||'Piezas').toLowerCase())+(p.code?' · '+E(p.code):'')+'</p>'+
  (p.maintenance?message('Próximo mantenimiento: '+fmt(p.maintenance)+(p.maintenance<dateNow()?' · Vencido':p.maintenance===dateNow()?' · Hoy':''),p.maintenance<=dateNow()?'ops-warn':''):'')+
  (admin()&&(p.acquired||p.cost!=null)?'<p class="ops-muted">'+E([p.acquired?'Adquisición: '+fmt(p.acquired):'',p.cost!=null?'Costo registrado: '+money(p.cost):''].filter(Boolean).join(' · '))+'</p>':'')+
  (p.note?'<p>'+E(p.note)+'</p>':'')+assetPhotoGallery(p)+(p.archived?'<p>Motivo de baja: '+E(p.archiveReason||'')+' · '+E(fmt(p.archivedAt||''))+'</p>':'')+
  '<details><summary>Historial y última actualización</summary><p class="ops-muted">'+E(fmt(p.updatedAt||p.createdAt||'')+' · '+(p.updatedBy||p.createdBy?.email||''))+'</p>'+ (p.history?.length?table(['Fecha','Cambio','Datos anteriores'],p.history.slice().reverse().map(h=>[E(fmt(h.at)),E(h.kind+(h.reason?' · '+h.reason:'')+(h.by?' · '+h.by:'')),E([h.before?.name,h.before?.category,h.before?.quantity!=null?num(h.before.quantity)+' '+(h.before.unit||'Piezas').toLowerCase():'',h.before?.location,h.before?.condition,h.before?.code,admin()&&h.before?.acquired?'Adquisición: '+fmt(h.before.acquired):'',admin()&&h.before?.cost!=null?'Costo: '+money(h.before.cost):'',h.before?.maintenance?'Mantenimiento: '+fmt(h.before.maintenance):'',h.before?.note].filter(Boolean).join(' · '))])):'<p class="ops-muted">Sin cambios anteriores.</p>')+'</details>'+
  (p.archived?admin()?actions(button('Reactivar','assetRestore',p.id,true)):'':actions(button('Editar','assetEdit',p.id,true),...(admin()?[button('Dar de baja','assetArchive',p.id)]:[])))+'</article>').join('');
 }
 const pantryItems=()=>(inventoryScope()==='Limpieza'?cur().cleaning:cur().pantry)||[];
 const inventoryScope=()=>ctl.assetScope==='Limpieza'?'Limpieza':'Despensa';
 const cleaningInventory=()=>inventoryScope()==='Limpieza';
 const pantryUnit=u=>u==='pza'?'piezas':u;
 function pantryForm(id){
  const p=pantryItems().find(x=>x.id===id),catalog=cur().products.filter(x=>(cleaningInventory()?['Limpieza','Higiene personal','Desechables'].includes(x.category):x.category==='Alimentos y supermercado')&&['kg','L','pza'].includes(x.unit));
  dialog(p?'Actualizar existencias físicas':cleaningInventory()?'Registrar producto de limpieza':'Registrar alimento o producto de despensa',
   (p?'<p class="ops-wide"><strong>'+E(p.name)+' · '+E(pantryUnit(p.unit))+'</strong></p>':
   select('Producto del catálogo','productId',[['','Escribir un producto nuevo'],...catalog.map(x=>[x.id,x.name+' · '+pantryUnit(x.unit)])],'',false)+textField('Nombre del producto','name','')+(cleaningInventory()?message('Ejemplos: jabón de manos, desengrasante, detergente, cloro, bolsas de basura o servitoallas. Para paquetes o envases, indica la presentación en el nombre.'): '')+select('Unidad de medida','unit',[['kg','Kilogramos (kg)'],['L','Litros (L)'],['pza','Piezas']],'pza'))+
   numberField('Existencias físicas actuales','quantity',p?.quantity??'')+numberField('Mínimo para avisar reposición','minimum',p?.minimum??0)+atFields()+textArea('Observaciones (opcional)','note','')+
   message('Cuenta todo lo disponible, incluso envases cerrados y abiertos, con la misma unidad. Si no queda nada, registra 0. El mínimo es el punto para solicitar reposición; este conteo no registra compras ni gastos.'),
   d=>save('pantrySave',{...d,id:p?.id,inventory:inventoryScope()}),f=>{if(!p){const sync=()=>{const chosen=catalog.find(x=>x.id===f.productId.value);f.name.value=chosen?.name||f.name.value;f.name.readOnly=!!chosen;f.unit.disabled=!!chosen;if(chosen)f.unit.value=chosen.unit;};f.productId.onchange=sync;sync();}});
 }
 function pantryNotify(id){
  const p=pantryItems().find(x=>x.id===id);if(!p||p.archived||p.pendingNotice)return;
  dialog(p.status==='Disponible'?'Solicitar compra preventiva':'Avisar reposición',
   '<p class="ops-wide"><strong>'+E(p.name)+'</strong> · '+E(num(p.quantity)+' '+pantryUnit(p.unit))+' · '+status(p.status)+'</p>'+
   numberField('Cantidad que se necesita comprar ('+pantryUnit(p.unit)+')','quantity','',p.status==='Disponible')+textArea('Observaciones para Administración','note','')+
   message('El aviso se enviará a Solicitudes y notificaciones para revisión. No registra un gasto, una compra ni el momento de agotamiento.'),
   d=>save('pantryNotify',{...d,id,inventory:inventoryScope()}));
 }
 function pantryArchiveForm(id,restore=false){
  const p=pantryItems().find(x=>x.id===id);if(!p||!!p.archived!==restore)return;
  dialog((restore?'Restaurar ':'Eliminar ')+p.name,message(restore?'El producto volverá al inventario activo con su último conteo. Revisa y actualiza la cantidad física.':'El producto se retirará del inventario activo, pero conservará su historial y podrá restaurarse. No se registrará una salida, compra ni gasto.')+textArea('Motivo','reason',restore?'':'Capturado por error',true),d=>save(restore?'pantryRestore':'pantryArchive',{...d,id,inventory:inventoryScope()}));
 }
 function pantryRows(){
  const q=ctl.pantrySearch.trim().toLowerCase(),items=pantryItems().filter(p=>(ctl.pantryFilter==='Eliminados'?p.archived:!p.archived&&(ctl.pantryFilter==='Todos'||p.status===ctl.pantryFilter))&&p.name.toLowerCase().includes(q)).slice().sort((a,b)=>a.name.localeCompare(b.name,'es'));
  return items.length?items.map(p=>'<article class="ops-item"><div class="ops-row"><strong>'+E(p.name)+'</strong>'+status(p.status)+'</div>'+
   '<div class="ops-grid" style="margin-top:10px">'+card('Existencia física',num(p.quantity)+' '+pantryUnit(p.unit))+card('Mínimo de reposición',num(p.minimum)+' '+pantryUnit(p.unit))+'</div>'+
   '<p class="ops-muted">Último conteo: '+E(fmt(p.at))+' · '+E(p.updatedBy||'')+'</p>'+(p.note?'<p>'+E(p.note)+'</p>':'')+
   (p.pendingNotice?message('Aviso existente: '+p.pendingNotice.type+' · '+p.pendingNotice.status):'')+
   (p.archived?message('Eliminado: '+(p.archiveReason||'')+' · '+fmt(p.archivedAt||'')+' · '+(p.archivedBy||''))+actions(button('Restaurar producto','pantryRestore',p.id,true)):
   (p.hasLinkedNotice?message('Para eliminar este producto, primero cancela o atiende el aviso vinculado.'):'')+
   actions(button('Actualizar existencias','pantryEdit',p.id,true),...(!p.pendingNotice?[button(p.status==='Disponible'?'Solicitar compra':'Avisar reposición','pantryNotify',p.id)]:p.pendingNotice.canCancel?[button('Eliminar aviso','requestCancel',p.pendingNotice.id)]:[]),...(!p.hasLinkedNotice&&cur()?.role!=='Personal de cocina'?[button('Eliminar producto','pantryArchive',p.id)]:[])))+
   '<details><summary>Historial de conteos</summary>'+table(['Fecha y hora','Existencias','Mínimo','Registró','Observaciones'],(p.history||[]).slice().reverse().map(h=>[E(fmt(h.at)),E(num(h.quantity)+' '+pantryUnit(p.unit)),E(num(h.minimum)),E(h.by||''),E(h.note||'')]))+(p.archiveHistory?.length?table(['Fecha','Cambio','Registró','Motivo'],p.archiveHistory.slice().reverse().map(h=>[E(fmt(h.at)),E(h.kind),E(h.by),E(h.reason)])):'')+'</details></article>').join(''):'<p class="ops-muted">No hay productos en esta vista. Registra un conteo físico o ajusta los filtros.</p>';
 }
 function pantryView(nav){
  const ps=pantryItems().filter(p=>!p.archived);
  return section(cleaningInventory()?'Inventario de limpieza e higiene':'Inventario de despensa y cocina',nav+message((cleaningInventory()?'Existencias físicas de jabones, detergentes, desengrasantes, desinfectantes y consumibles de limpieza e higiene de Renara.':'Existencias físicas de alimentos e ingredientes que alimentan la planeación de compras y menús.')+' El conteo no es una adquisición. Disponible: por encima del mínimo. Por agotarse: en el mínimo o por debajo. Agotado: cero.')+
   '<div class="ops-grid">'+card('Productos registrados',ps.length)+card('Disponibles',ps.filter(p=>p.status==='Disponible').length)+card('Por agotarse',ps.filter(p=>p.status==='Por agotarse').length)+card('Agotados',ps.filter(p=>p.status==='Agotado').length)+'</div>'+
   actions(button('Registrar producto','pantryAdd','',true),...(cur()?.role==='Personal de cocina'?[]:[button('Ver solicitudes','view','Solicitudes'),...(!cleaningInventory()?[button('Planear compras y menús','view','Planeación de cocina',true)]:[])]))+
   '<div class="ops-fields ops-search">'+textField('Buscar producto','pantrySearch',ctl.pantrySearch,'text',false)+select('Estado','pantryFilter',['Todos','Disponible','Por agotarse','Agotado',...(cur()?.role==='Personal de cocina'?[]:['Eliminados'])],ctl.pantryFilter)+'</div><div class="ops-list" data-pantry-list>'+pantryRows()+'</div>');
 }
 function assetView(){
  if(cur()?.role==='Personal de cocina'){ctl.assetScope='Despensa';return pantryView('')}
  const personal=assetPersonal(),active=inventoryAssets().filter(p=>!p.archived),count=items=>items.reduce((n,p)=>n+p.quantity,0),cats=availableAssetCategories(personal),conditions=personal?belongingConditions:assetConditions;
  const nav=actions(button(householdAccess()?'Bienes de la casa':'Fisioterapia','assetScope','Renara',ctl.assetScope==='Renara'),button('Pertenencias por residente','assetScope','Residente',personal),...(manager()?[button('Despensa y cocina','assetScope','Despensa',ctl.assetScope==='Despensa'),button('Limpieza e higiene','assetScope','Limpieza',ctl.assetScope==='Limpieza')]:[]));
  if(manager()&&['Despensa','Limpieza'].includes(ctl.assetScope))return pantryView(nav);
  const residents=(cur().assetResidents||[]).map(r=>[r.name,r.name+(r.active?'':' · Inactivo')]);
  return section(personal?'Pertenencias por residente':householdAccess()?'Inventario de bienes y equipo de Casa Renara':'Inventario de fisioterapia',nav+
  message(personal?'Ropa, higiene, objetos personales y ayudas propias de cada residente. Registra su cantidad, ubicación y estado; los cambios quedan en el historial.':householdAccess()?'Registra los muebles de la casa, utensilios de cocina, escobas, trapeadores, electrodomésticos, equipo médico y demás bienes reutilizables. Los alimentos se consultan en Despensa y cocina, los consumibles (cloro, jabón, detergente) en Limpieza e higiene y los medicamentos e insumos en Farmacia.':'Consulta y actualiza el equipo de fisioterapia: cantidad, ubicación, estado y mantenimiento.')+
  (personal?select('Residente','assetResident',[['','Todos los residentes'],...residents],ctl.assetResident,false):'')+
  '<div class="ops-grid">'+(personal?card('Pertenencias registradas',num(active.length))+card('Residentes con inventario',num(new Set(active.map(p=>p.resident)).size))+card('Fichas por revisar',num(active.filter(p=>attentionStates.includes(p.condition)).length)):card('Piezas activas',num(count(active)))+card('Fichas de bienes y equipo',num(active.length))+card('Piezas por revisar',num(count(active.filter(p=>attentionStates.includes(p.condition)))))+card('Mantenimientos por atender',num(active.filter(p=>p.maintenance&&p.maintenance<=dateNow()).length)))+'</div>'+
  actions(button(personal?'Registrar pertenencia':'Registrar bien o artículo','assetAdd','',true))+'<div class="ops-fields ops-search">'+textField('Buscar nombre, ubicación o identificador','assetSearch',ctl.assetSearch,'text',false)+select('Categoría','assetCategory',[['','Todas'],...assetCategoryOptions(cats,personal)],ctl.assetCategory,false)+select('Estado','assetCondition',[['','Todos'],...conditions],ctl.assetCondition,false)+(admin()?select('Mostrar','assetArchived',['Activos','Bajas'],ctl.assetArchived,false):'')+'</div><div class="ops-list" data-asset-list>'+assetRows()+'</div>');
 }
  function staffChoices(includeAdmin=false){return [...(includeAdmin?['Administración']:[]),...cur().team.staff]}
 const teamSubnav=()=>actions(...['Calendario','Actividades','Indicadores','Solicitudes de guardia'].map(v=>button(v,'teamTab',v,ctl.teamTab===v)));
 function teamWeekNav(){const t=cur().team;return '<div class="ops-row ops-week"><strong>'+E(fmt(t.week)+' – '+fmt(t.end))+'</strong>'+actions(button('‹ Anterior','teamPrev'),button('Hoy','teamToday'),button('Siguiente ›','teamNext'))+'</div>'}
 function teamPersonPicker(value){const me=cur().team.me;return admin()?select('Responsable','person',staffChoices(true),value||'Administración'):'<p class="ops-wide"><strong>Responsable:</strong> '+E(value||me.person||me.name)+'</p>'}
 function teamActivityForm(id,date){
  const t=cur().team,x=t.activities.find(r=>r.id===id)||{},remaining=Math.max(0,20-(x.photos?.length||0)),requestId=crypto.randomUUID();
  dialog(id?'Editar actividad':'Nueva actividad',
   teamPersonPicker(x.person)+textField('Actividad','title',x.title||'')+dateField('Fecha','date',x.date||date||(dateNow()>=t.week&&dateNow()<=t.end?dateNow():t.week))+
   textField('Hora de inicio','start',x.start||'','time',false)+textField('Hora de término','end',x.end||'','time',false)+
   select('Estado','status',['Pendiente','En curso','Completada'],x.status||'Pendiente')+
   textArea('Objetivo de la actividad (opcional)','objective',x.objective||'')+
   textArea('Descripción / observaciones compartidas','note',x.note||'')+
   '<div class="ops-wide ops-asset-photo-field"><strong>Fotografías de evidencia (opcional)</strong><p class="ops-muted">'+E(x.photos?.length?'Ya guardadas: '+x.photos.length+'. Puedes añadir otras.':'Adjunta imágenes de los materiales, la actividad o sus resultados.')+'</p>'+(remaining?'<label>Seleccionar fotos<input name="activityPhotoInput" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><button type="button" data-clear-evidence>Quitar fotos seleccionadas</button><p class="ops-muted">JPG, PNG o WEBP · Hasta '+Math.min(5,remaining)+' fotos por vez, hasta 25 MB originales. Se optimizan automáticamente. Máximo 20 por actividad.</p>':'<p class="ops-muted">Esta actividad ya tiene 20 fotografías.</p>')+'</div>'+
   message('El equipo verá esta actividad y sus fotografías. Adjunta imágenes de residentes solo con la autorización correspondiente. No incluyas datos médicos confidenciales ni importes.'),
   async(d,f)=>{
    const originalPhotos=Array.from(f.querySelector('[name=activityPhotoInput]')?.files||[]);delete d.activityPhotoInput;
    
    const submit=f.querySelector('[type=submit]'),close=f.querySelectorAll('[data-close]');if(originalPhotos.length){submit.textContent='Preparando fotos…';close.forEach(b=>b.disabled=true)}
    try{const photos=await prepareEvidencePhotos(originalPhotos,remaining,(i,n)=>{submit.textContent='Preparando foto '+i+' de '+n+'…'});if(photos.length)submit.textContent='Guardando fotos…';await save('teamActivity',{...d,id},photos,requestId);}
    finally{submit.textContent='Guardar';close.forEach(b=>b.disabled=false)}
   },f=>{
    f.objective.placeholder='Ej. Estimular la memoria y favorecer la convivencia mediante juegos de asociación.';
    f.objective.maxLength=500;
    f.closest('dialog').addEventListener('cancel',e=>{if(ctl.busy)e.preventDefault()});
   });
 }
 function teamIndicatorForm(id){
  const t=cur().team,x=t.indicators.find(r=>r.id===id)||{},people=[...new Set([...staffChoices(true),...(x.person?[x.person]:[])])],initialPerson=x.person||(people.includes(ctl.teamIndicatorPerson)?ctl.teamIndicatorPerson:'');
  const observationDate=x.date||(ctl.teamIndicatorMonth===dateNow().slice(0,7)?dateNow():ctl.teamIndicatorMonth+'-01');
  dialog(id?'Actualizar indicador':'Registrar indicador de desempeño',
   '<div class="ops-note ops-wide"><strong>Ejemplo práctico</strong><p>En un turno se acordaron 5 actividades grupales y se completaron 4. Indicador: actividades grupales completadas durante el turno. Unidad: actividades. Meta: 5. Resultado: 4. Criterio: al menos 5.</p><p><strong>Oportunidad de mejora:</strong> organizar los materiales con anticipación para completar la actividad restante. Si se completan las 5, también es importante reconocerlo.</p></div>'+
   select('¿A quién quieres evaluar?','person',[['','Selecciona una persona'],...people],initialPerson)+
   '<p class="ops-wide ops-muted">Registrado por: <strong>'+E(x.evaluator||t.me.name)+'</strong></p>'+
   dateField('¿Cuándo ocurrió lo que observaste?','date',observationDate)+
   textField('¿Qué quieres medir?','title',x.title||'','text',true,'placeholder="Ej. actividades grupales completadas en el turno" maxlength="180"')+
   textField('¿En qué unidad lo mides?','unit',x.unit||'','text',true,'placeholder="Ej. actividades, registros, %, minutos" maxlength="40"')+
   select('¿Cómo se alcanza la meta?','direction',[['Al menos','Al menos (más es mejor)'],['Como máximo','Como máximo (menos es mejor)']],x.direction||'Al menos')+
   textField('¿Cuánto se esperaba? (Meta)','target',x.target??'','number',true,'min="0" step="any" placeholder="Ej. 5"')+
   textField('¿Cuánto se logró realmente? (Resultado)','actual',x.actual??'','number',!id||x.actual!=null,'min="0" step="any" placeholder="Ej. 4"')+
   '<p class="ops-note ops-wide" data-indicator-preview>Escribe la meta y el resultado para ver la comparación.</p>'+
   textArea('¿Qué hizo bien o qué podría mejorar?','note',x.note||'',!id)+
   message('Describe hechos observables y una sugerencia o reconocimiento. Evita juicios personales y datos confidenciales de residentes. Los indicadores son compartidos con el equipo y no afectan la nómina.'),
   d=>save('teamIndicator',{...d,id}),f=>{
    f.note.placeholder='Ej. Completó 4 de 5 actividades. Preparar los materiales antes del turno ayudará a realizar la última.';
    f.note.maxLength=500;
    const preview=f.querySelector('[data-indicator-preview]'),sync=()=>{
     const target=Number(f.target.value),actual=Number(f.actual.value),unit=f.unit.value.trim();
     if(f.target.value===''||f.actual.value===''||!Number.isFinite(target)||!Number.isFinite(actual)||target<0||actual<0){preview.textContent='Escribe la meta y el resultado para ver la comparación.';return;}
     const met=f.direction.value==='Como máximo'?actual<=target:actual>=target;
     preview.textContent=(met?'Meta alcanzada: ':'Oportunidad de mejora: ')+num(actual)+(unit?' '+unit:'')+' de '+f.direction.value.toLowerCase()+' '+num(target)+(unit?' '+unit:'')+'. '+(met?'Reconoce el logro.':'Propón una forma concreta de mejorar.');
    };for(const el of [f.target,f.actual,f.unit,f.direction]){el.addEventListener('input',sync);el.addEventListener('change',sync)}sync();
   });
 }

 function teamShiftForm(type='Guardia',date='',slot='Noche'){const t=cur().team;if(!admin()&&!t.me.person)return dialog('Vinculación pendiente',message('Tu cuenta aún no está vinculada a una ficha de colaborador activa. Pide a Administración que haga la vinculación en Accesos. De momento puedes consultar el calendario y registrar actividades e indicadores.'),()=>Promise.resolve());
  dialog(type==='Cobertura'?'Solicitar cobertura':'Solicitar guardia',select('Tipo de solicitud','type',[['Guardia','Solicitar guardia'],['Cobertura','Pedir que cubran mi turno']],type)+(admin()?select('Colaborador solicitante','person',[['','Selecciona'],...t.staff],''):'<p class="ops-wide"><strong>Solicitante:</strong> '+E(t.me.person)+'</p>')+dateField('Fecha del turno','date',date||dateNow())+select('Turno','slot',['Día','Noche'],slot)+select('Persona propuesta (opcional)','proposed',[['','Cualquier persona disponible'],...t.staff.filter(p=>p!==t.me.person)],'',false)+textArea('Motivo operativo (visible al equipo)','reason','')+message('La solicitud no cambia tu turno. Una cobertura puede recibir ofertas de compañeros y requiere autorización de Administración para modificar la programación.'),d=>save('teamShiftRequest',d),f=>{const sync=()=>{f.proposed.disabled=f.type.value!=='Cobertura';f.proposed.closest('label').hidden=f.proposed.disabled};f.type.onchange=sync;sync()});
 }
 function teamDecisionForm(id){const t=cur().team,r=t.requests.find(x=>x.id===id);dialog('Autorizar solicitud · '+r.person, message(r.type+' · '+fmt(r.date)+' · '+r.slot)+select('Decisión','status',['Aprobada','Rechazada'],'Aprobada')+(r.type==='Cobertura'?select('Persona que cubrirá la guardia','person',[['','Selecciona'],...t.staff.filter(p=>p!==r.person).map(p=>[p,p+(r.offers.includes(p)?' · Se ofreció':p===r.proposed?' · Propuesta':'')])],r.offers[0]||r.proposed||''):'')+textArea('Respuesta para el equipo','note',r.decision||'')+message('Al aprobar se actualiza únicamente la programación del turno si es válido y no está confirmado ni pagado. No se confirma asistencia ni se registra pago.'),d=>save('teamShiftDecision',{...d,id}),f=>{if(f.person){const sync=()=>{f.person.disabled=f.status.value==='Rechazada';f.person.required=!f.person.disabled};f.status.onchange=sync;sync()}})}
 function teamCalendar(){const t=cur().team,dayNames=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];return teamWeekNav()+message('Calendario compartido de programación. No contiene salarios, importes, estados de pago ni incidencias privadas.')+'<div class="ops-team-calendar">'+t.calendar.map((d,i)=>'<article class="ops-team-day '+(d.date===dateNow()?'ops-today':'')+'"><div class="ops-row"><h3>'+E(dayNames[i]+' · '+fmt(d.date))+'</h3>'+(d.date===dateNow()?status('Hoy'):'')+'</div>'+d.events.map(e=>'<div class="ops-event"><span>'+E(e.kind)+'</span> '+E(e.title)+'</div>').join('')+[['Día','day'],['Noche','night']].map(([label,key])=>'<div class="ops-team-slot"><strong>'+label+(key==='night'?' · 19:00–07:00':'')+'</strong>'+(d[key].length?d[key].map(s=>'<p>'+E(s.person)+(s.entry&&s.exit&&key==='day'?' · '+E(s.entry+'–'+s.exit):'')+' <span class="ops-muted">'+E(s.status)+'</span></p>').join(''):'<p class="ops-muted">Sin personal programado</p>')+'</div>').join('')+ (t.activities.some(a=>a.date===d.date)?'<div class="ops-team-slot"><strong>Actividades</strong>'+t.activities.filter(a=>a.date===d.date).sort((a,b)=>a.start.localeCompare(b.start)).map(a=>'<p>'+E((a.start?a.start+' · ':'')+a.title)+' <span class="ops-muted">· '+E(a.person)+'</span></p>').join('')+'</div>':'')+actions(button('Añadir actividad','teamActivityDay',d.date),...(d.date>=dateNow()&&(admin()||t.me.person)?[button('Solicitar turno','teamRequestDay',d.date)]:[]))+'</article>').join('')+'</div>'}
 function teamActivities(){const t=cur().team,rows=t.activities.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)),done=rows.filter(x=>x.status==='Completada').length;
 return teamWeekNav()+'<div class="ops-grid">'+card('Actividades esta semana',rows.length)+card('Completadas',done)+card('Pendientes / en curso',rows.length-done)+'</div>'+actions(button('Nueva actividad','teamActivity','',true))+select('Responsable','teamFilter',[['','Todos'],...new Set(rows.map(a=>a.person))],ctl.teamFilter,false)+'<div class="ops-list">'+(rows.filter(a=>!ctl.teamFilter||a.person===ctl.teamFilter).map(a=>'<article class="ops-item"><div class="ops-row"><strong>'+E(a.title)+'</strong>'+status(a.status)+'</div><p class="ops-muted">'+E(fmt(a.date)+(a.start?' · '+a.start+(a.end?'–'+a.end:''):'')+' · '+a.person)+'</p>'+(a.objective?'<p><strong>Objetivo:</strong> '+E(a.objective)+'</p>':'')+(a.note?'<p>'+E(a.note)+'</p>':'')+assetPhotoGallery(a,true)+actions(...(a.editable?[button('Editar / actualizar','teamActivity',a.id,true)]:[]),...(a.canArchive?[button('Retirar','teamActivityArchive',a.id)]:[]))+'</article>').join('')||'<p class="ops-muted">Sin actividades para esta selección.</p>')+'</div>'}
 const indicatorMet=x=>x.actual!=null&&(x.direction==='Como máximo'?x.actual<=x.target:x.actual>=x.target);
 function indicatorMonthNav(){
  const m=ctl.teamIndicatorMonth,label=new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T12:00:00Z'));
  return '<div class="ops-row ops-week"><strong class="ops-month-label">'+E(label)+'</strong>'+actions(button('‹ Mes anterior','indicatorPrev'),button('Este mes','indicatorToday'),button('Mes siguiente ›','indicatorNext'))+'</div>';
 }
 function indicatorCard(a){
  const kind=a.actual==null?'Sin resultado':indicatorMet(a)?'Meta alcanzada':'Oportunidad de mejora';
  return '<article class="ops-item ops-indicator-card"><div class="ops-row"><strong>'+E(a.title)+'</strong><span class="ops-badge '+(kind==='Meta alcanzada'?'': 'ops-warn')+'">'+E(kind)+'</span></div><p class="ops-muted">'+E(fmt(a.date)+' · Registrado por '+(a.evaluator||'Registro anterior'))+'</p><div class="ops-indicator"><span>Meta esperada: <strong>'+E(a.direction+' '+num(a.target)+' '+a.unit)+'</strong></span><span>Resultado observado: <strong>'+E(a.actual==null?'Sin registrar':num(a.actual)+' '+a.unit)+'</strong></span></div>'+(a.note?'<p class="ops-feedback"><strong>Retroalimentación:</strong> '+E(a.note)+'</p>':'')+actions(...(a.editable?[button('Editar indicador','teamIndicator',a.id)]:[]),...(a.canArchive?[button('Retirar','teamIndicatorArchive',a.id)]:[]))+'</article>';
 }
 function teamIndicators(){
  const t=cur().team,all=t.indicators.slice().sort((a,b)=>b.date.localeCompare(a.date)),people=[...new Set(['Administración',...t.staff,...all.map(a=>a.person)])].sort((a,b)=>a.localeCompare(b,'es')),rows=all.filter(a=>!ctl.teamIndicatorPerson||a.person===ctl.teamIndicatorPerson),measured=rows.filter(x=>x.actual!=null),met=measured.filter(indicatorMet).length;
  const groups=[...new Set(rows.map(x=>x.person))].sort((a,b)=>a.localeCompare(b,'es'));
  return '<div class="ops-note ops-kpi-intro"><strong>Crecer juntos, cuidar mejor</strong><p>Un indicador (KPI) es una medida específica y cuantificable que nos permite reconocer lo que hacemos bien y detectar oportunidades para mejorar. Aquí nos ayudamos entre todos, con respeto y evidencia, no para señalar o castigar.</p><p>Comparte observaciones de cualquier compañero y, al final del mes, revisemos los logros y las áreas de oportunidad de cada persona. No afecta la nómina.</p></div>'+
  indicatorMonthNav()+actions(button('Registrar indicador','teamIndicator','',true))+
  select('Revisión mensual por persona','teamIndicatorPerson',[['','Todo el equipo'],...people.map(p=>[p,p+(p===t.me.person||p==='Administración'&&admin()?' (yo)':'')])],ctl.teamIndicatorPerson,false)+
  '<div class="ops-grid ops-kpi-summary">'+card('Indicadores registrados',rows.length)+card('Metas alcanzadas',met)+card('Oportunidades de mejora',measured.length-met)+(rows.length>measured.length?card('Sin resultado',rows.length-measured.length):'')+'</div>'+
  '<div class="ops-list">'+(groups.map(person=>{const records=rows.filter(a=>a.person===person),good=records.filter(indicatorMet),improve=records.filter(a=>a.actual!=null&&!indicatorMet(a)),pending=records.filter(a=>a.actual==null);return '<section class="ops-kpi-person"><h3>'+E(person)+'</h3><p class="ops-muted">'+good.length+' metas alcanzadas · '+improve.length+' oportunidades'+(pending.length?' · '+pending.length+' sin resultado':'')+'</p>'+(good.length?'<h4>Logros y fortalezas</h4>'+good.map(indicatorCard).join(''):'')+(improve.length?'<h4>Áreas de oportunidad</h4>'+improve.map(indicatorCard).join(''):'')+(pending.length?'<h4>Resultados pendientes</h4>'+pending.map(indicatorCard).join(''):'')+'</section>'}).join('')||'<div class="ops-note">Todavía no hay indicadores en este mes para la selección. Puedes comenzar reconociendo un logro concreto o proponiendo una mejora.</div>')+'</div>';
 }

 function teamRequests(){const t=cur().team,rows=t.requests.slice().sort((a,b)=>b.date.localeCompare(a.date)),pending=rows.filter(r=>['Pendiente','Ofrecida'].includes(r.status));return '<div class="ops-grid">'+card('Solicitudes por resolver',pending.length)+card('Con ofertas de cobertura',pending.filter(r=>r.offers.length).length)+'</div>'+actions(button('Solicitar guardia','teamRequest','Guardia',true),button('Pedir cobertura','teamRequest','Cobertura'))+message('Las solicitudes estarán visibles para el equipo. Solo Administración puede aprobar y cambiar la programación. No se registra asistencia ni pago.')+select('Mostrar','teamRequestFilter',['Pendientes','Todas'],ctl.teamRequestFilter,false)+'<div class="ops-list">'+((ctl.teamRequestFilter==='Pendientes'?pending:rows).map(r=>'<article class="ops-item"><div class="ops-row"><strong>'+E(r.type==='Cobertura'?'Cobertura solicitada':'Solicitud de guardia')+' · '+E(r.person)+'</strong>'+status(r.status)+'</div><p>'+E(fmt(r.date)+' · '+r.slot)+'</p>'+(r.proposed?'<p>Persona propuesta: '+E(r.proposed)+'</p>':'')+(r.reason?'<p>'+E(r.reason)+'</p>':'')+(r.offers.length?'<p><strong>Se ofrecieron:</strong> '+E(r.offers.join(', '))+'</p>':'')+(r.approvedPerson?'<p><strong>Asignada a:</strong> '+E(r.approvedPerson)+'</p>':'')+(r.decision?'<p class="ops-note">'+E(r.decision)+'</p>':'')+(['Pendiente','Ofrecida'].includes(r.status)?actions(...(r.canOffer?[button('Puedo cubrir','teamOffer',r.id,true)]:[]),...(admin()?[button('Revisar y autorizar','teamDecision',r.id,true)]:[]),...(r.own?[button('Cancelar solicitud','teamWithdraw',r.id)]:[])):'')+'</article>').join('')||'<p class="ops-muted">No hay solicitudes en esta vista.</p>')+'</div>'}
 function teamViewUI(){return section('Equipo de Casa Renara',teamSubnav()+(ctl.teamTab==='Actividades'?teamActivities():ctl.teamTab==='Indicadores'?teamIndicators():ctl.teamTab==='Solicitudes de guardia'?teamRequests():teamCalendar()))}

 function accessView(){return section('Accesos autorizados',message('Registra aquí el correo de la cuenta ChatGPT de cada persona y su rol. El acceso del sitio sigue siendo privado: también debes conceder acceso a ese correo en la configuración de publicación. Nunca compartas tu cuenta ni contraseña.')+actions(button('Habilitar persona','accessAdd','',true))+table(['Nombre','Puesto','Correo','Permiso','Bienes de la casa','Estado',''],cur().access.map(a=>[E(a.name),E(a.position||''),E(a.email),E(a.role+(a.medicationAdministration?' · Registro de tomas':'') ),E(a.householdAssets===true?'Autorizado':'No autorizado'),status(a.active?'Activo':'Desactivado'),button('Editar','accessEdit',a.id)])))+section('Trazabilidad de operaciones',table(['Fecha','Usuario','Acción'],(cur().audit||[]).map(e=>[E(fmt(e.at)),E(e.actor?.email||''),E(({request:'Solicitud / aviso',decision:'Decisión de solicitud',approvedList:'Creación de lista',menu:'Menú semanal',pharmacySave:'Ficha de farmacia',pharmacyReceiveBatch:'Recepción conjunta de medicamentos',stock:'Movimiento de existencias',pharmacyAdministration:'Toma programada registrada',pharmacyPrnUse:'Toma PRN registrada',pharmacyReplacement:'Reposición PRN recibida',access:'Cambio de permisos',archivePharmacy:'Archivo de ficha',assetSave:'Registro o edición de equipo',assetArchive:'Baja de equipo',assetRestore:'Reactivación de equipo',pantrySave:'Conteo físico de despensa',pantryNotify:'Aviso de reposición de despensa',requestCancel:'Eliminación de aviso',pantryReceipt:'Recepción de solicitud en despensa',foodMenuSave:'Menú del periodo',foodListSave:'Listas de compras por planeación',pantryArchive:'Eliminación de producto de despensa',pantryRestore:'Restauración de producto de despensa'})[e.action]||e.action)])))}
 function accessForm(id){const a=cur().access.find(a=>a.id===id)||{};dialog('Permisos de acceso',textField('Nombre','name',a.name||'')+textField('Puesto o profesión (opcional)','position',a.position||'','text',false)+textField('Correo de la cuenta ChatGPT','email',a.email||'','email')+select('Rol','role',['Encargada','Personal de farmacia','Colaborador','Personal de cocina'],a.role||'Colaborador')+select('Vincular ficha del calendario','staffName',[['__auto__','Automático (si el nombre coincide)'],['','Sin vincular'],...cur().team.staff],a.staffName??'__auto__',false)+select('Inventario de bienes de la casa','householdAssets',[['no','Sin permiso adicional'],['yes','Consultar y registrar bienes (Encargada o Personal de farmacia)']],a.householdAssets===true?'yes':'no')+select('Registro de tomas (si el rol es Colaborador)','medicationAdministration',[['no','Sin permiso adicional'],['yes','Permitir registro diario de tomas']],a.medicationAdministration?'yes':'no')+select('Acceso','active',['Activo','Desactivado'],a.active===false?'Desactivado':'Activo')+message('Encargada: solicitudes, menús, conteos físicos y reposición de despensa, fichas y movimientos de existencias de Farmacia. Personal de farmacia: consulta y edición de fichas, entradas sin compra, salidas, conteos físicos y avisos de reposición, sin compras ni costos. Personal de cocina: únicamente conteos físicos de despensa y avisos de reposición, sin compras, bajas ni acceso clínico. Colaborador: espacio Equipo; administración diaria solo con autorización individual explícita. Encargada y Personal de farmacia: además, fisioterapia y pertenencias por residente, sin costos ni bajas de bienes. Ninguno puede abrir contabilidad, compras, nóminas, tickets ni listas del súper.'),d=>{return save('access',{...d,active:d.active==='Activo',householdAssets:d.householdAssets==='yes',medicationAdministration:d.medicationAdministration==='yes'})})}
 function home(){const requests=cur().requests,ph=cur().pharmacy.filter(p=>!p.archived);return '<div class="ops-grid">'+card('Solicitudes pendientes',requests.filter(r=>r.type==='Solicitud'&&r.status==='Pendiente').length)+card('Avisos por agotarse',requests.filter(r=>r.type==='Por agotarse'&&r.status==='Pendiente').length)+card('Agotamientos pendientes',requests.filter(r=>r.type==='Agotado'&&r.status==='Pendiente').length)+card('Farmacia por revisar',ph.filter(p=>p.stock.status!=='Disponible').length)+'</div>'+section('Acciones rápidas',actions(button('Solicitar producto','request','Solicitud',true),button('Por agotarse','request','Por agotarse'),button('Producto agotado','request','Agotado'),button('Registrar desperdicio','request','Desperdicio'),button('Menú semanal','view','Menús'),button('Planeación de cocina','view','Planeación de cocina',true),button('Ver farmacia','view','Farmacia'),button('Inventarios','view','Inventario'),button('Despensa y cocina','pantryOpen'),button('Equipo','view','Equipo')))+section('Avisos recientes',reqCards())}
 function render(){if(!root.isConnected)return;const views=cur()?.role==='Personal de cocina'?['Inventario']:manager()?['Inicio','Equipo','Solicitudes','Menús','Planeación de cocina','Administración diaria','Farmacia','Inventario',...(admin()?['Accesos']:[])]:cur().role==='Colaborador'?['Equipo',...(cur().canAdminister?['Administración diaria']:[])]:['Equipo','Administración diaria','Farmacia','Solicitudes','Inventario'];if(!views.includes(ctl.view))ctl.view=views[0];
  root.innerHTML='<div class="ops"><div class="ops-head"><div><h2>'+(ctl.view==='Administración diaria'?'Farmacia · Administración diaria':ctl.view==='Farmacia'?'Farmacia de Casa Renara':ctl.view==='Inventario'?'Inventarios de Casa Renara':'Centro operativo')+'</h2><p class="ops-muted">'+E(cur().team?.me?.position||cur().role)+' · '+E(fmt(dateNow()))+'</p></div>'+actions(button('Actualizar','refresh'),...(admin()&&document.body.classList.contains('ops-standalone')?['<a class="ops-link" href="/">Administración</a>']:[]))+'</div><div class="ops-nav">'+views.map(v=>'<button type="button" data-op="view" data-value="'+E(v)+'" class="'+(ctl.view===v?'active':'')+'">'+E(v)+'</button>').join('')+'</div>'+
   (ctl.view==='Inicio'?home():ctl.view==='Equipo'?teamViewUI():ctl.view==='Solicitudes'?section('Solicitudes y notificaciones',actions(button('Solicitar producto','request','Solicitud',true),button('Por agotarse','request','Por agotarse'),button('Agotado','request','Agotado'),...(manager()?[button('Desperdicio','request','Desperdicio')]:[]))+reqCards()):ctl.view==='Menús'?menuView():ctl.view==='Planeación de cocina'?foodPlanView():ctl.view==='Administración diaria'?dailyAdministrationView():ctl.view==='Farmacia'?pharmacyView():ctl.view==='Inventario'?assetView():accessView())+'</div>';
  const teamFilter=root.querySelector('[name=teamFilter]');if(teamFilter)teamFilter.onchange=()=>{ctl.teamFilter=teamFilter.value;render()};const indFilter=root.querySelector('[name=teamIndicatorPerson]');if(indFilter)indFilter.onchange=()=>{ctl.teamIndicatorPerson=indFilter.value;render()};const trf=root.querySelector('[name=teamRequestFilter]');if(trf)trf.onchange=()=>{ctl.teamRequestFilter=trf.value;render()};
  const dailyResident=root.querySelector('[name=dailyResident]');if(dailyResident)dailyResident.onchange=()=>{ctl.dailyResident=dailyResident.value;render()};
  const f=root.querySelector('[name=reqFilter]');if(f)f.onchange=()=>{ctl.filter=f.value;render()};const resident=root.querySelector('[name=opsResident]');if(resident)resident.onchange=()=>{ctl.resident=resident.value;render()};const search=root.querySelector('[name=opsSearch]');if(search)search.onchange=()=>{ctl.search=search.value;render()};
  const assetResident=root.querySelector('[name=assetResident]');if(assetResident)assetResident.onchange=()=>{ctl.assetResident=assetResident.value;render()};
  const pantryList=root.querySelector('[data-pantry-list]');if(pantryList){for(const key of ['pantrySearch','pantryFilter']){const input=root.querySelector('[name='+key+']');if(input)input[key==='pantrySearch'?'oninput':'onchange']=()=>{ctl[key]=input.value;pantryList.innerHTML=pantryRows()}}}
  const assetList=root.querySelector('[data-asset-list]');if(assetList){for(const key of ['assetCategory','assetCondition','assetArchived','assetSearch']){const input=root.querySelector('[name='+key+']');if(input)input[key==='assetSearch'?'oninput':'onchange']=()=>{ctl[key]=input.value;assetList.innerHTML=assetRows()}}}

 }
 root.addEventListener('toggle',e=>{const details=e.target;if(!details.open||!details.classList.contains('ops-asset-photos'))return;for(const img of details.querySelectorAll('img[data-evidence-src]'))loadEvidenceImage(img)},true);
 root.addEventListener('click',e=>{const retry=e.target.closest('[data-evidence-retry]');if(!retry||!root.contains(retry))return;const img=retry.closest('figure')?.querySelector('img[data-evidence-url]');if(!img)return;img.dataset.evidenceSrc=img.dataset.evidenceUrl;img.removeAttribute('src');loadEvidenceImage(img);});
 root.onclick=async e=>{const b=e.target.closest('[data-op]');if(!b||!root.contains(b))return;const cmd=b.dataset.op,id=b.dataset.value;try{
  if(cmd==='view'){ctl.view=id;render()}else if(cmd==='refresh')await data();else if(cmd==='request')reqForm(id);else if(cmd==='decision')decisionForm(id);else if(cmd==='requestCancel')cancelRequest(id);else if(cmd==='pantryReceipt'&&admin())receiptForm(id);else if(cmd==='buildList')createList();else if(cmd==='menuPrev'||cmd==='menuNext'){ctl.week=dateAdd(ctl.week,cmd==='menuPrev'?-7:7);render()}else if(cmd==='menuEdit')menuForm();else if(cmd==='foodGenerate')await foodGenerate();else if(cmd==='foodSaveLists'||cmd==='foodSaveMenu')await foodPersist(cmd);else if(cmd==='scope'){ctl.scope=id;ctl.resident='';ctl.search='';ctl.pharmacyNotice='';render()}else if(['dailyGiven','dailyOmitted','dailyChanged'].includes(cmd)&&cur().canAdminister)dailyAdministrationForm(id,({dailyGiven:'given',dailyOmitted:'omitted',dailyChanged:'changed'})[cmd]);else if(cmd==='newPh'&&pharmacyEditor())pharmacyNewForm();else if(cmd==='phEdit'&&pharmacyEditor())pharmacyForm(id);else if(cmd==='phPrn'&&pharmacyEditor())prnForm(id);else if(cmd==='phReplacement'&&pharmacyEditor())replacementForm(id);else if(cmd==='phStock'&&pharmacyEditor())stockForm(id);else if(cmd==='phRequest'||cmd==='phLow')reqForm(cmd==='phRequest'?'Solicitud':'Por agotarse',id);else if(cmd==='phArchive')dialog('Archivar ficha',textArea('Motivo','reason','',true),d=>save('archivePharmacy',{...d,id}));else if(cmd==='pantryOpen'&&manager()){ctl.view='Inventario';ctl.assetScope='Despensa';ctl.pantrySearch='';ctl.pantryFilter='Todos';render()}else if((cmd==='pantryAdd'||cmd==='pantryEdit')&&(manager()||cur()?.role==='Personal de cocina'))pantryForm(id);else if(cmd==='pantryNotify'&&(manager()||cur()?.role==='Personal de cocina'))pantryNotify(id);else if((cmd==='pantryArchive'||cmd==='pantryRestore')&&manager())pantryArchiveForm(id,cmd==='pantryRestore');else if(cmd==='assetScope'&&(!['Despensa','Limpieza'].includes(id)||manager())){ctl.assetScope=id;ctl.pantrySearch='';ctl.pantryFilter='Todos';ctl.assetResident='';ctl.assetCategory='';ctl.assetCondition='';ctl.assetSearch='';ctl.assetArchived='Activos';render()}else if(cmd==='assetAdd'||cmd==='assetEdit')assetForm(id);else if(admin()&&(cmd==='assetArchive'||cmd==='assetRestore'))dialog(cmd==='assetArchive'?'Dar de baja equipo':'Reactivar equipo',message(cmd==='assetArchive'?'El bien dejará de aparecer en el inventario activo. Su historial se conservará; no se modifica la contabilidad.':'La ficha volverá al inventario activo, conservando su historial.')+textArea('Motivo','reason','',true),d=>save(cmd,{...d,id}));else if(cmd==='accessAdd'||cmd==='accessEdit')accessForm(id);
  else if(cmd==='teamTab'){ctl.teamTab=id;ctl.teamFilter='';render()}
  else if(['teamPrev','teamNext','teamToday'].includes(cmd)){ctl.teamWeek=cmd==='teamToday'?monday(dateNow()):dateAdd(ctl.teamWeek,cmd==='teamPrev'?-7:7);await data()}
  else if(cmd==='teamActivity'||cmd==='teamActivityDay')teamActivityForm(cmd==='teamActivity'?id:'',cmd==='teamActivityDay'?id:'')
  else if(['indicatorPrev','indicatorNext','indicatorToday'].includes(cmd)){const d=new Date(ctl.teamIndicatorMonth+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+(cmd==='indicatorPrev'?-1:1));ctl.teamIndicatorMonth=cmd==='indicatorToday'?dateNow().slice(0,7):d.toISOString().slice(0,7);await data()}
  else if(cmd==='teamIndicator')teamIndicatorForm(id)
  else if(cmd==='teamRequest'||cmd==='teamRequestDay')teamShiftForm(cmd==='teamRequest'?id:'Guardia',cmd==='teamRequestDay'?id:'')
  else if(cmd==='teamDecision')teamDecisionForm(id)
  else if(['teamActivityArchive','teamIndicatorArchive','teamWithdraw','teamOffer'].includes(cmd)){dialog(cmd==='teamOffer'?'Ofrecer cobertura':cmd==='teamWithdraw'?'Cancelar solicitud':'Retirar registro',message(cmd==='teamOffer'?'Tu oferta aparecerá en la solicitud y quedará pendiente de autorización.':'Se conservará el historial. ¿Confirmas esta acción?'),()=>save(cmd==='teamWithdraw'?'teamShiftWithdraw':cmd==='teamOffer'?'teamShiftOffer':cmd,{id}))}

 }catch(e){root.querySelector('.ops')?.insertAdjacentHTML('afterbegin',message(e.message,'ops-danger'))}};
 data().catch(e=>{if(root.isConnected)root.innerHTML='<div class="ops">'+message(e.message,'ops-danger')+button('Reintentar','refresh')+'</div>'});
}
const stand=document.getElementById('ops-root');
if(stand)mount(stand,new URLSearchParams(location.search).get('vista')==='cocina'?'Planeación de cocina':'Equipo');
else if(typeof pages!=='undefined'){
 pages.splice(pages.indexOf('Lista del súper')+1,0,'Operaciones','Equipo','Farmacia','Inventario','Planeación de cocina');
 const oldRender=render;let wasOps=false;const counternav=n=>{const b=document.querySelector('#nav [data-id=Operaciones]');if(b&&n)b.textContent='Operaciones · '+n;const t=document.querySelector('#nav [data-id=Equipo]'),pending=(state?.operations?.teamShiftRequests||[]).filter(r=>['Pendiente','Ofrecida'].includes(r.status)).length;if(t&&pending)t.textContent='Equipo · '+pending;};
 render=function(){
  const ops=tab==='Operaciones'||tab==='Equipo'||tab==='Farmacia'||tab==='Inventario'||tab==='Planeación de cocina';
  if(!ops){if(wasOps){wasOps=false;document.getElementById('period').hidden=false;load().catch(e=>toast(e.message));}const v=oldRender();const n=(state?.operations?.requests||[]).filter(r=>r.status==='Pendiente').length;counternav(n);return v}
  wasOps=true;document.getElementById('period').hidden=true;
  const navScroll=document.getElementById('nav').scrollTop;
  document.getElementById('nav').innerHTML=pages.map(t=>'<button data-cmd="page" data-id="'+E(t)+'" class="'+(t===tab?'active':'')+'">'+E(t)+'</button>').join('');
  document.getElementById('nav').scrollTop=navScroll;
  document.getElementById('title').textContent=tab;
  content.innerHTML='<div id="renara-ops-panel"></div>';mount(document.getElementById('renara-ops-panel'),tab==='Equipo'?'Equipo':tab==='Farmacia'?'Farmacia':tab==='Inventario'?'Inventario':tab==='Planeación de cocina'?'Planeación de cocina':'Inicio');
 };if(typeof state!=='undefined'&&state)render();
}
})();
