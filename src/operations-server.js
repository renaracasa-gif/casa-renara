// Operational workspace; the financial ledger is never changed by these actions.
const opsRoles=['Encargada','Personal de farmacia','Colaborador','Personal de cocina'];
const opsCategories=['Alimentos','Limpieza','Farmacia e insumos de enfermería','Otros'];
const opsTypes=['Solicitud','Por agotarse','Agotado','Desperdicio'];
const opsAssetCategories=['Fisioterapia','Mobiliario','Equipo médico','Cocina','Limpieza y equipo','Electrónica','Papelería','Otros'];
const opsAssetConditions=['Por confirmar','Bueno','Regular','Requiere reparación','Fuera de servicio','No localizado'];
const opsBelongingCategories=['Ropa y calzado','Higiene personal','Artículos personales','Equipo y ayudas personales','Otros'];
const opsBelongingConditions=['Bueno','Regular','Dañado','No localizado','Agotado','Entregado a familia'];
const opsBelongingUnits=['Piezas','Pares','Envases','Paquetes','Juegos','Otros'];
const opsMedicationCategories=['Medicamento','Insumos de enfermería'];
const opsMedicationCategory=v=>v==='Material de curación e insumos de enfermería'?'Insumos de enfermería':v;
const opsEmail=v=>String(v||'').trim().toLowerCase();
const opsText=(v,max=500)=>String(v??'').trim().slice(0,max);
function opsRequireText(v,message,max=200){const t=opsText(v,max);requireValue(t,message);return t}
function opsNumber(v,label,{optional=false,zero=false}={}){if(optional&&(v==null||v===''))return null;const n=Number(v);requireValue(v!==''&&v!=null&&Number.isFinite(n)&&(zero?n>=0:n>0)&&n<=1e7,label);return superRound(n)}
function opsDate(v,optional=false){if(optional&&!v)return '';date(v);return v}
function opsAt(v){requireValue(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)&&Number.isFinite(superTime(v))&&new Date(superTime(v)).toISOString().slice(0,16)===v&&v<=superNow(),'Indica fecha y hora reales, no futuras.');return v}
function opsData(s){return s.operations??={access:[],requests:[],menus:[],pharmacy:[],stockEvents:[],assets:[],audit:[]}}
// An owner-authorized, server-only batch is applied once. Later manual role changes
// and deactivation remain authoritative; no personal identifiers live in the source.
function opsProvisionConfiguredAccess(s,req,env){
 if(!env.RENARA_ADMIN_EMAIL)return false;
 const email=opsEmail(req.headers.get('oai-authenticated-user-email')),owner=opsEmail(env.RENARA_ADMIN_EMAIL);
 if(!email||!req.headers.get('oai-authenticated-user-id'))return false;
 const batches=[env.RENARA_INITIAL_OPERATORS_JSON,...Object.keys(env).filter(k=>/^RENARA_OPERATORS_BATCH_[0-9]+$/.test(k)).sort().map(k=>env[k])].filter(Boolean);
 let changed=false;
 for(const raw of batches){
  let config;try{config=JSON.parse(raw)}catch{throw Error('La configuración de acceso no es válida.')}
  requireValue(config&&typeof config.batch==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(config.batch)&&Array.isArray(config.people)&&config.people.length>0&&config.people.length<=20,'La configuración de acceso no es válida.');
  if((s.operations?.provisionedAccessBatches||[]).includes(config.batch))continue;
  const people=config.people.map(p=>({email:opsEmail(p?.email),name:opsText(p?.name,200),role:p?.role,active:true,...(p?.position?{position:opsText(p.position,100)}:{})}));
  requireValue(people.every(p=>p.name&&p.email!==owner&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)&&opsRoles.includes(p.role))&&new Set(people.map(p=>p.email)).size===people.length,'La configuración de acceso no es válida.');
  if(email!==owner&&!people.some(p=>p.email===email))continue;
  const actor={id:'site-access-provisioning',email:owner,role:'Administración'};
  people.forEach((p,i)=>opsApply(s,'access',{...p,requestId:'provision-'+config.batch+'-'+i},actor));
  (opsData(s).provisionedAccessBatches??=[]).push(config.batch);changed=true;
 }
 return changed;
}
function opsRole(s,req,env){
 const email=opsEmail(req.headers.get('oai-authenticated-user-email')),id=req.headers.get('oai-authenticated-user-id');
 if(!id||!email||!env.RENARA_ADMIN_EMAIL)return null;
 if(email===opsEmail(env.RENARA_ADMIN_EMAIL))return 'Administración';
 const role=s.operations?.access?.find(x=>x.active&&x.email===email)?.role;return opsRoles.includes(role)?role:null;
}
function opsActor(req,role){return {id:req.headers.get('oai-authenticated-user-id'),email:opsEmail(req.headers.get('oai-authenticated-user-email')),role}}
function opsResidents(s){return (s.residents||[]).filter(r=>r.active!==false&&(!r.end||r.end>=superNow().slice(0,10))&&(!r.exitDate||r.exitDate>=superNow().slice(0,10))).map(r=>({name:r.name})).filter(r=>r.name)}
const opsAssetScope=a=>a?.scope==='Residente'?'Residente':'Renara';
function opsAssetResident(s,a){return a.residentKey?(s.residents||[]).find(r=>r.assetInventoryId===a.residentKey):(s.residents||[]).find(r=>r.name===a.resident)}
function opsAssetResidentActive(s,a){const r=opsAssetResident(s,a);return !!r&&opsResidents(s).some(x=>x.name===r.name)}
function opsHouseholdAccess(s,actor){return actor?.role==='Administración'||['Encargada','Personal de farmacia'].includes(actor?.role)&&!!actor.email&&(s.operations?.access||[]).some(a=>a.active&&a.email===actor.email&&a.role===actor.role&&a.householdAssets===true)}
function opsAssetVisible(s,a,admin,household=false){return admin||!a.archived&&(opsAssetScope(a)==='Renara'?household||a.category==='Fisioterapia':opsAssetResidentActive(s,a))}
function opsAssetFields(a){const {name,category,quantity,unit,location,condition,code,maintenance,note,scope,resident,updatedAt,updatedBy,createdAt}=a||{};return {name,category,quantity,unit:unit||'Piezas',location,condition,code,maintenance,note,scope:opsAssetScope(a),resident,updatedAt,updatedBy,createdAt}}
function opsAssetView(s,a,admin){const scope=opsAssetScope(a),resident=scope==='Residente'?(opsAssetResident(s,a)?.name||a.resident||''):'',residentActive=scope==='Residente'&&opsAssetResidentActive(s,a);
 return admin?{...a,scope,resident,residentActive,unit:a.unit||'Piezas'}:{...opsAssetFields(a),id:a.id,resident,residentActive,archived:false,photos:(a.photos||[]).map(({id,filename,at,bytes,contentType})=>({id,filename,at,bytes,contentType})),history:(a.history||[]).map(h=>({kind:h.kind,at:h.at,by:h.by,reason:h.reason,before:opsAssetFields(h.before)}))};
}
const opsIsPharmacy=x=>x.category===opsCategories[2];
const opsVisiblePharmacy=(s,p,admin)=>admin||!p.archived&&(p.scope!=='Residente'||opsResidents(s).some(r=>r.name===p.resident));
const opsScheduleIntervals=[4,6,8,12,24,48];
// PRN is an explicit documented regimen, not a scheduled administration.
const opsIsPRN=r=>r?.administrationMode==='PRN';
const opsInventoryRule=r=>opsIsPRN(r)?null:r?.inventorySchedule;
function opsScheduleAt(d,t){
 const day=opsDate(d);requireValue(/^([01]\d|2[0-3]):[0-5]\d$/.test(t||''),'Indica la hora de la primera toma.');
 return day+'T'+t;
}
const opsStockAt=t=>t.length===10?t+'T00:00':t;
const opsLotOrder=(a,b)=>(a.expiry||'9999-12-31').localeCompare(b.expiry||'9999-12-31')||a.id.localeCompare(b.id);
const opsUsableLot=(l,at)=>!l.voided&&(!l.expiry||l.expiry>=at.slice(0,10));
function opsScheduledCount(r,from,to){
 const rule=opsInventoryRule(r);if(!rule||r.status!=='Vigente'||to<=from)return 0;
 const first=superTime(rule.firstAt),step=rule.intervalHours*3600000,end=r.end?superTime(r.end+'T23:59'):Infinity,start=r.start?superTime(r.start+'T00:00'):-Infinity;
 const count=t=>Math.max(0,Math.floor((Math.min(t,end)-first)/step)+1),lower=Math.max(superTime(from),start-1);
 return Math.max(0,count(superTime(to))-count(lower));
}
function opsNewProjection(p,at){return {at,startedAt:at,lots:Object.fromEntries((p.lots||[]).filter(l=>!l.voided).map(l=>[l.id,l.quantity])),reviewLots:[],credit:0}}
function opsProjectTo(p,asOf){
 const at=opsStockAt(asOf),base=p.projection||opsNewProjection(p,at);
 const next={...base,at:at<base.at?base.at:at,lots:{...base.lots},reviewLots:[...(base.reviewLots||[])]};
 let consumed=0;const rule=opsInventoryRule(p.regimen);
 const lots=(p.lots||[]).filter(l=>!l.voided).slice().sort(opsLotOrder);
 for(const l of lots){
  let quantity=Math.max(0,Math.min(l.quantity,next.lots[l.id]??l.quantity));
  if(rule&&at>base.at){
   const limit=l.expiry&&l.expiry+'T23:59'<at?l.expiry+'T23:59':at;
   const demand=Math.max(0,superRound(opsScheduledCount(p.regimen,base.at,limit)*rule.unitsPerDose-(base.credit||0)));
   const used=Math.min(quantity,Math.max(0,superRound(demand-consumed)));
   quantity=superRound(quantity-used);consumed=superRound(consumed+used);
  }
  next.lots[l.id]=quantity;
 }
 if(rule&&at>base.at)next.credit=Math.max(0,superRound((base.credit||0)-opsScheduledCount(p.regimen,base.at,at)*rule.unitsPerDose));
 return next;
}
// Reconcile real movements without ever fabricating an administration record.
// Scheduled treatment is an agenda, never evidence of administration.
// Preserve previous estimates for audit; old balances need a new physical count.
function opsManualize(p){
 if(p.manualAdministration||(!opsInventoryRule(p.regimen)&&!p.projection))return p;
 p.manualAdministration=true;
 if(p.projection){p.previousProjection=p.projection;delete p.projection;
  p.manualReviewLots=(p.lots||[]).filter(l=>!l.voided).map(l=>l.id);
 }
 return p;
}
function opsManualReview(p){return !!p.manualReviewLots?.length||!!p.manualUnknownCount}
function opsPharmacyDisplay(p){return opsManualize({...p})}
const opsInvalidPhUnit=u=>!u||/^\d+(?:[.,]\d+)?$/.test(String(u).trim());
function opsDoseQuantity(v,label,options={}){
 requireValue(v==null||typeof v==='string'||typeof v==='number',label);
 if(typeof v==='string'){
  const m=/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(v.trim());
  if(m){requireValue(Number(m[3])>0,label);v=Number(m[1]||0)+Number(m[2])/Number(m[3]);}
  else v=v.trim().replace(',','.');
 }
 return opsNumber(v,label,options);
}
function opsDailySlots(p,day){
 const r=p.regimen,rule=opsInventoryRule(r);
 if(p.archived||p.scope!=='Residente'||opsMedicationCategory(p.category)!=='Medicamento'||!rule||r.status!=='Vigente'||r.start&&r.start>day||r.end&&r.end<day)return [];
 const first=superTime(rule.firstAt),step=rule.intervalHours*3600000,start=superTime(day+'T00:00'),end=start+86400000;
 if(!Number.isFinite(first)||!Number.isFinite(step)||step<=0||rule.unitsPerDose<=0)return [];
 const slots=[];for(let t=first+Math.max(0,Math.ceil((start-first)/step))*step;t<end;t+=step)slots.push(new Date(t).toISOString().slice(0,16));
 return slots;
}
function opsCanAdminister(s,actor){
 return ['Administración','Encargada','Personal de farmacia'].includes(actor.role)||actor.role==='Colaborador'&&(s.operations?.access||[]).some(a=>a.active&&a.email===actor.email&&a.medicationAdministration===true);
}
function opsDailyView(s,actor,pharmacy){
 const day=superNow().slice(0,10),events=(s.operations?.administrations||[]).filter(e=>pharmacy.some(p=>p.id===e.productId));
 return {day,administrations:events,scheduled:pharmacy.flatMap(p=>opsDailySlots(p,day).map(scheduledAt=>({productId:p.id,scheduledAt})))};
}
function opsProjectionMovement(p,lot,delta,kind,use,at,quant){
 if(p.manualAdministration)return null;
 if(!p.projection&&!opsInventoryRule(p.regimen))return null;
 if(!p.projection&&p.regimen?.status!=='Vigente')return null;
 const late=!!p.projection&&at<p.projection.at,when=late?p.projection.at:at,projected=opsProjectTo(p,when),before=projected.lots[lot.id]??lot.quantity;
 const usable=(p.lots||[]).filter(l=>opsUsableLot(l,when));
 const availableBefore=superRound(usable.reduce((n,l)=>n+Math.min(l.quantity,projected.lots[l.id]??l.quantity),0));
 const rawBefore=superRound(usable.reduce((n,l)=>n+l.quantity,0)),rawAfter=superRound(lot.quantity+delta);
 let after;
 if(kind==='Conteo físico')after=quant;
 else if(kind.startsWith('Entrada'))after=superRound(before+delta);
 else after=Math.max(0,superRound(before+delta));
 projected.lots[lot.id]=Math.min(rawAfter,after);
 if(kind==='Salida'&&use==='Consumo de medicamento'&&!opsIsPRN(p.regimen)&&opsUsableLot(lot,when)){
  // Match a confirmed consumption against already expected use, even when a
  // different valid lot was actually used. Excess actual use decreases the estimate.
  const pending=Math.max(0,superRound(rawBefore-availableBefore));
  if(p.regimen?.status==='Vigente'&&p.regimen.inventorySchedule&&(!p.regimen.end||p.regimen.end>=when.slice(0,10)))projected.credit=superRound((projected.credit||0)+Math.max(0,quant-pending));
  const target=Math.max(0,Math.min(superRound(rawBefore+delta),superRound(availableBefore-Math.max(0,quant-pending))));
  let credit=superRound(target-usable.reduce((n,l)=>n+(projected.lots[l.id]??l.quantity),0));
  for(const l of usable.slice().sort(opsLotOrder)){
   if(credit<=0)break;
   const capacity=(l.id===lot.id?rawAfter:l.quantity)-(projected.lots[l.id]??l.quantity),restore=Math.max(0,Math.min(capacity,credit));
   projected.lots[l.id]=superRound((projected.lots[l.id]??l.quantity)+restore);credit=superRound(credit-restore);
  }
 }
 if(late){projected.credit=0;projected.reviewLots=[...new Set([...projected.reviewLots,...(p.lots||[]).filter(l=>!l.voided&&(l.quantity>0||l.id===lot.id)).map(l=>l.id)])];}
 else if(kind==='Conteo físico'){if(projected.reviewLots.length)projected.credit=0;projected.reviewLots=projected.reviewLots.filter(x=>x!==lot.id);}
 return projected;
}
function opsStock(p,asOf=superNow()){
 const dateAt=opsStockAt(asOf),day=dateAt.slice(0,10),lots=(p.lots||[]).filter(l=>!l.voided),valid=lots.filter(l=>opsUsableLot(l,dateAt)),available=superRound(valid.reduce((n,l)=>n+l.quantity,0)),expired=superRound(lots.filter(l=>l.expiry&&l.expiry<day).reduce((n,l)=>n+l.quantity,0)),expiring=lots.filter(l=>l.quantity>0&&l.expiry&&l.expiry>=day&&l.expiry<=superDateAdd(day,30)).length;
 if(p.manualAdministration){
  const r=p.regimen,rule=opsInventoryRule(r),active=r?.status==='Vigente'&&(!r.start||r.start<=day)&&(!r.end||r.end>=day),rate=active&&rule?superRound(rule.unitsPerDose*24/rule.intervalHours):null,review=opsManualReview(p),days=lots.length&&!review&&rate>0?available/rate:null;
  return {available,estimatedAvailable:null,expired,expiring,days,estimatedEnd:days!=null&&days<=3650?superDateAdd(day,Math.floor(days)):null,nextScheduled:null,dailyUse:rate,projectionAt:null,projectionReview:review,reviewLots:p.manualReviewLots||[],status:!lots.length?'Sin conteo':review?'Por confirmar':available<=0?'Agotado':available<=p.minimum?'Por agotarse':'Disponible'};
 }
 const r=p.regimen,prn=opsIsPRN(r),rule=opsInventoryRule(r),activeRegimen=!r||r.status==='Vigente'&&(!r.start||r.start<=day)&&(!r.end||r.end>=day),projection=p.projection?opsProjectTo(p,dateAt):null,review=!!projection?.reviewLots?.length,estimatedAvailable=!prn&&projection&&!review&&lots.length?superRound(valid.reduce((n,l)=>n+(projection.lots[l.id]??l.quantity),0)):null,effective=estimatedAvailable??available;
 const rate=prn?null:rule?superRound(rule.unitsPerDose*24/rule.intervalHours):p.dailyUse,days=lots.length&&!review&&rate>0&&activeRegimen?effective/rate:null;
 let estimatedEnd=days==null||days>3650?null:superDateAdd(day,Math.floor(days)),nextScheduled=null;
 if(rule&&r.status==='Vigente'&&(!r.end||r.end>=day)){
  const first=superTime(rule.firstAt),step=rule.intervalHours*3600000,next=first+Math.max(0,Math.floor((superTime(dateAt)-first)/step)+1)*step;
  if(Number.isFinite(next)&&next<superTime('9999-12-31T23:59')){
   nextScheduled=new Date(next).toISOString().slice(0,16);
   if(r.end&&nextScheduled.slice(0,10)>r.end)nextScheduled=null;
   if(projection&&!review&&lots.length){
    if(effective<=0)estimatedEnd=day;
    else if(nextScheduled){const count=Math.ceil((effective+(projection.credit||0))/rule.unitsPerDose),end=next+(count-1)*step;estimatedEnd=end-superTime(dateAt)>3650*86400000?null:new Date(end).toISOString().slice(0,10);if(r.end&&estimatedEnd&&estimatedEnd>r.end)estimatedEnd=null;}
    else estimatedEnd=null;
   }
  }
 }
 if(review||!lots.length||rule&&!projection)estimatedEnd=null;
 return {available,estimatedAvailable,expired,expiring,days,estimatedEnd,nextScheduled,dailyUse:rate??null,projectionAt:projection?.startedAt||null,projectionReview:review,reviewLots:projection?.reviewLots||[],status:!lots.length?'Sin conteo':review?'Por confirmar':effective<=0?'Agotado':effective<=p.minimum?'Por agotarse':'Disponible'};
}
// Physical pantry counts are distinct from purchase-based estimates. Only
// Administración and Encargada can see or change them; never copy prices.
const opsPantryUnits=['kg','L','pza'];
const opsCleaningCategories=['Limpieza','Higiene personal','Desechables'];
const opsInventoryKey=inventory=>{requireValue(!inventory||['Despensa','Limpieza'].includes(inventory),'Selecciona un inventario válido.');return inventory==='Limpieza'?'cleaning':'pantry'};
const opsPantryCatalog=(s,key='pantry')=>(s.superProducts||[]).filter(p=>(key==='cleaning'?opsCleaningCategories.includes(p.category):p.category===superCategories[0])&&opsPantryUnits.includes(p.unit));
function opsPantryLink(s,p,key='pantry'){
 const catalog=opsPantryCatalog(s,key);
 return catalog.find(x=>x.unit===p.unit&&(p.productId?x.id===p.productId:normalized(x.name)===normalized(p.name)))||null;
}
const opsPantryStatus=p=>p.quantity===0?'Agotado':p.quantity<=p.minimum?'Por agotarse':'Disponible';
const opsRequestOpen=r=>['Pendiente','Pospuesta','Aprobada'].includes(r.status);
// A linked list tracks the purchase, not the authorization. Once its exact
// item is marked bought, the approval stays in history but no longer blocks
// a new replenishment request. Do not guess whether an unrelated purchase
// satisfied a request or automatically add any stock.
function opsRequestAwaitingPurchase(s,r){
 if(!opsRequestOpen(r)||r.pantryReceipt)return false;
 if(!r.listId||r.status!=='Aprobada')return true;
 const list=(s.shoppingLists||[]).find(l=>l.id===r.listId&&!l.template);
 const item=list?.items?.find(i=>i.unit===r.unit&&(r.productId?i.productId===r.productId||!i.productId&&normalized(i.name)===normalized(r.product):normalized(i.name)===normalized(r.product)));
 return !item?.bought;
}
function opsCanCancelRequest(r,actor){
 if(!r||r.replacement||r.status==='Cancelada'||r.pantryReceipt||r.listId||r.depletionId||opsIsPharmacy(r)||!['Solicitud','Por agotarse','Agotado'].includes(r.type))return false;
 return actor.role==='Administración'||actor.role==='Encargada'&&opsRequestOpen(r)&&!!actor.email&&opsEmail(r.createdBy?.email||r.createdBy)===opsEmail(actor.email);
}
function opsPantryDuplicate(s,items,p,key='pantry'){
 const link=opsPantryLink(s,p,key),name=link?.name||p.name;
 return items.some(x=>x.id!==p.id&&!x.archived&&(link&&opsPantryLink(s,x,key)?.id===link.id||normalized(opsPantryLink(s,x,key)?.name||x.name)===normalized(name)));
}
const opsPantryLinkedPending=(s,p)=>(s.operations?.requests||[]).some(r=>r.pantryId===p.id&&opsRequestAwaitingPurchase(s,r));

function opsPantryPending(s,p,key='pantry'){
 const link=opsPantryLink(s,p,key);
 return (s.operations?.requests||[]).find(r=>r.category===(key==='cleaning'?'Limpieza':'Alimentos')&&['Solicitud','Por agotarse','Agotado'].includes(r.type)&&opsRequestAwaitingPurchase(s,r)&&(r.pantryId===p.id||link&&r.productId===link.id||(!r.productId&&r.unit===p.unit&&normalized(r.product)===normalized(link?.name||p.name))));
}

function opsAutoPantryNotice(s,p,key,previous,actor,stamp){
 const type=opsPantryStatus(p);
 if(type==='Disponible'){delete p.replenishmentEpisode;return}
 const pending=opsPantryPending(s,p,key);
 if(pending){
  if(pending.status==='Pendiente'&&pending.type==='Por agotarse'&&type==='Agotado'){pending.type=type;pending.note=(pending.note||'')+' · Conteo actualizado: agotado.'}
  p.replenishmentEpisode=type;return
 }
 if(p.replenishmentEpisode===type||p.replenishmentEpisode==='Agotado')return;
 const closed=(s.operations?.requests||[]).some(r=>r.pantryId===p.id&&['Rechazada','Cancelada'].includes(r.status)&&r.at>=(previous?.at||p.at)&&r.type===type);
 if(closed&&previous&&opsPantryStatus(previous)===type){p.replenishmentEpisode=type;return}
 const link=opsPantryLink(s,p,key),id=crypto.randomUUID(),quantity=p.minimum>p.quantity?superRound(p.minimum-p.quantity):null;
 s.operations.requests.push({id,pantryId:p.id,type,category:key==='cleaning'?'Limpieza':'Alimentos',product:link?.name||p.name,productId:link?.id||'',pharmacyId:'',quantity,unit:p.unit,at:p.at,reason:'Reposición automática de '+(key==='cleaning'?'limpieza':'despensa'),note:'Conteo físico: '+p.quantity+' '+p.unit+'; mínimo: '+p.minimum+' '+p.unit+'. '+(quantity==null?'Cantidad de compra por definir.':'Cantidad mínima para reponer.'),status:'Pendiente',autoReplenishment:true,...stamp});
 p.replenishmentEpisode=type;
 s.operations.audit.push({id:crypto.randomUUID(),requestId:'auto-'+id,action:'pantryNotify',result:id,actor,at:stamp.createdAt});
}
// Only an explicitly linked acquisition can change stock; newer counts and receipts take precedence.
function opsLinkPantryPurchase(s,buy,actor){
 if(!buy?.listId||!buy.itemId||buy.voided||buy.inventoryReceipt)return;
 const o=s.operations;if(!o)return;
 const list=s.shoppingLists.find(l=>l.id===buy.listId&&!l.template),item=list?.items?.find(i=>i.id===buy.itemId),product=s.superProducts.find(p=>p.id===buy.productId);
 if(!item||!product)return;
 const category=product.category===superCategories[0]?'Alimentos':opsCleaningCategories.includes(product.category)?'Limpieza':'';
 if(!category)return;const key=category==='Alimentos'?'pantry':'cleaning';
 const matched=(o.requests||[]).filter(r=>r.status==='Aprobada'&&r.listId===list.id&&r.category===category&&r.unit===product.unit&&(r.productId?r.productId===product.id:normalized(r.product)===normalized(product.name)));
 if(matched.length!==1)return;
 const r=matched[0];if(r.pantryReceipt)return;
 const candidates=(o[key]||[]).filter(p=>!p.archived&&p.unit===product.unit&&(r.pantryId?p.id===r.pantryId:opsPantryLink(s,p,key)?.id===product.id));
 if(candidates.length!==1)return;
 const p=candidates[0];if(!p.at||!Number.isFinite(p.quantity))return;
 const at=new Date().toISOString(),before=p.quantity,apply=buy.at>p.at,a={id:'purchase-'+buy.id,email:actor,role:'Administración'};
 if(apply){
  (p.history??=[]).push({quantity:p.quantity,minimum:p.minimum,at:p.at,note:p.note,by:p.updatedBy,recordedAt:p.updatedAt});
  p.quantity=superRound(p.quantity+buy.quantity);p.at=buy.at;p.updatedAt=at;p.updatedBy=actor;p.lastReceiptAt=at;
  p.note='Entrada ligada a compra '+buy.id+' · '+buy.quantity+' '+p.unit+'. Saldo calculado, confirmar mediante conteo físico.';
  delete p.replenishmentEpisode;
 }
 const receipt={purchaseId:buy.id,pantryId:p.id,inventory:key==='pantry'?'Despensa':'Limpieza',mode:apply?'entrada':'total',quantity:apply?buy.quantity:p.quantity,purchasedQuantity:buy.quantity,unit:p.unit,before,after:p.quantity,at,actor:a,note:apply?'Entrada por compra vinculada':'Conteo físico igual o posterior; no se vuelve a sumar.'};
 buy.inventoryReceipt=receipt;r.pantryReceipt=receipt;r.pantryId=p.id;
 (o.audit??=[]).push({id:crypto.randomUUID(),requestId:'purchase-receipt-'+buy.id,action:'pantryReceipt',result:r.id,actor:a,at});
}

// Approvals are separate from acquisition and physical inventory. Historical
// pantryReceipt metadata remains readable; it is never re-applied.
function opsPantryView(s,p,actor,key='pantry'){
 const link=opsPantryLink(s,p,key),pending=p.archived?null:opsPantryPending(s,p,key);
 return {id:p.id,productId:link?.id||'',name:link?.name||p.name,unit:p.unit,quantity:p.quantity,minimum:p.minimum,at:p.at,note:p.note,updatedBy:p.updatedBy,updatedAt:p.updatedAt,status:p.archived?'Eliminado':opsPantryStatus(p),archived:!!p.archived,archivedAt:p.archivedAt||'',archivedBy:p.archivedBy||'',archiveReason:p.archiveReason||'',archiveHistory:(p.archiveHistory||[]).map(h=>({kind:h.kind,reason:h.reason,at:h.at,by:h.by})),hasLinkedNotice:opsPantryLinkedPending(s,p),pendingNotice:pending?{id:pending.id,status:pending.status,type:pending.type,canCancel:opsCanCancelRequest(pending,actor)}:null,history:(p.history||[]).map(h=>({quantity:h.quantity,minimum:h.minimum,at:h.at,note:h.note,by:h.by,recordedAt:h.recordedAt}))};
}
function opsView(s,role,actor={role},week,indicatorMonth){
 const o=s.operations||{},admin=role==='Administración',manager=role==='Encargada',full=admin||manager;
 if(role==='Personal de cocina')return {role,team:{me:{position:'Cocina'}},requests:[],menus:[],products:opsPantryCatalog(s).map(p=>({id:p.id,name:p.name,category:p.category,unit:p.unit})),residents:[],pharmacy:[],pharmacyReceipts:[],assets:[],assetResidents:[],stockEvents:[],prnEvents:[],pantry:(o.pantry||[]).filter(p=>!p.archived).map(p=>opsPantryView(s,p,actor)),cleaning:[]};
 const team=teamView(s,actor,week,indicatorMonth),canAdminister=opsCanAdminister(s,actor);
 const visiblePharmacy=(o.pharmacy||[]).filter(p=>opsVisiblePharmacy(s,p,admin)).map(opsPharmacyDisplay);
 const dailyPharmacy=visiblePharmacy.filter(p=>p.scope==='Residente'&&!p.archived&&opsMedicationCategory(p.category)==='Medicamento'&&opsResidents(s).some(r=>r.name===p.resident));
 const safePharmacy=p=>({id:p.id,scope:p.scope,resident:p.resident,category:opsMedicationCategory(p.category),name:p.name,strength:p.strength,unit:p.unit,minimum:p.minimum,dailyUse:p.dailyUse,regimen:p.regimen,note:p.note,lots:p.lots,stock:opsStock(p),updatedAt:p.updatedAt||''});
 if(role==='Colaborador')return {role,team,canAdminister,requests:[],menus:[],products:[],residents:canAdminister?opsResidents(s):[],pharmacy:canAdminister?dailyPharmacy.map(p=>{const {note,...view}=safePharmacy(p);return view;}):[],...(canAdminister?opsDailyView(s,actor,dailyPharmacy):{}),pharmacyReceipts:[],assets:[],assetResidents:[],stockEvents:[],prnEvents:[],pantry:[],cleaning:[]};
 const requests=(o.requests||[]).filter(r=>(full||opsIsPharmacy(r))&&(admin||!r.pharmacyId||visiblePharmacy.some(p=>p.id===r.pharmacyId))).map(r=>{
  const v={id:r.id,type:r.type,category:r.category,product:r.product,productId:r.productId,pharmacyId:r.pharmacyId,pantryId:r.pantryId,quantity:r.quantity,unit:r.unit,replacement:r.replacement,at:r.at,reason:r.reason,note:r.note,status:r.status,createdBy:r.createdBy?.email,createdAt:r.createdAt,decision:r.decision,decidedAt:r.decidedAt,pantryReceipt:r.pantryReceipt?{pantryId:r.pantryReceipt.pantryId,inventory:r.pantryReceipt.inventory||'Despensa',mode:r.pantryReceipt.mode,quantity:r.pantryReceipt.quantity,unit:r.pantryReceipt.unit,before:r.pantryReceipt.before,after:r.pantryReceipt.after,at:r.pantryReceipt.at}:null,addedToList:!!r.listId,depletionRecorded:!!r.depletionId,canCancel:opsCanCancelRequest(r,actor),cancelReason:r.cancelReason,cancelledAt:r.cancelledAt,cancelledBy:r.cancelledBy};
  if(admin&&r.type==='Desperdicio'&&r.productId&&r.quantity!=null){const p=(s.superProducts||[]).find(p=>p.id===r.productId),st=p&&superStats(s,p);if(st?.price!=null&&p.unit===r.unit)v.estimatedCost=centsRound(st.price*r.quantity)}return v;
 });
 return {role,team,canAdminister,...opsDailyView(s,actor,dailyPharmacy),householdAssets:opsHouseholdAccess(s,actor),requests,pantry:full?(o.pantry||[]).map(p=>opsPantryView(s,p,actor)):[],cleaning:full?(o.cleaning||[]).map(p=>opsPantryView(s,p,actor,'cleaning')):[],menus:full?(o.menus||[]):[],products:full?(s.superProducts||[]).filter(p=>!['Material de enfermería','Mobiliario y equipamiento'].includes(p.category)).map(p=>({id:p.id,name:p.name,category:p.category,unit:p.unit})):[],residents:opsResidents(s),
 pharmacy:visiblePharmacy.map(p=>admin?{...p,category:opsMedicationCategory(p.category),stock:opsStock(p)}:safePharmacy(p)),
 pharmacyReceipts:(o.pharmacyReceipts||[]).filter(r=>admin||r.scope==='General'||opsResidents(s).some(p=>p.name===r.resident)).slice(-100).map(r=>({id:r.id,scope:r.scope||'Residente',resident:r.resident,at:r.at,reason:r.reason,items:r.items,createdAt:r.createdAt,createdBy:r.createdBy?.email})),
 assets:(o.assets||[]).filter(a=>opsAssetVisible(s,a,admin,opsHouseholdAccess(s,actor))).map(a=>opsAssetView(s,a,admin)),assetResidents:(admin?(s.residents||[]):opsResidents(s)).map(r=>({name:r.name,active:opsResidents(s).some(x=>x.name===r.name)})),
 prnEvents:(o.stockEvents||[]).filter(e=>e.prn&&visiblePharmacy.some(p=>p.id===e.prn.recipientId)&&visiblePharmacy.some(p=>p.id===e.productId)).map(({cost,store,...e})=>e),
 stockEvents:(full||role==='Personal de farmacia')?(o.stockEvents||[]).filter(e=>admin||visiblePharmacy.some(p=>p.id===e.productId)).map(e=>{const {cost,store,...rest}=e;if(admin)return e;if(full)return rest;const {id,productId,lotId,kind,quantity,after,at}=rest;return {id,productId,lotId,kind,quantity,after,at}}):[],
 ...(admin?{access:o.access||[],audit:(o.audit||[]).slice(-100).reverse(),lists:(s.shoppingLists||[]).filter(l=>!l.template).map(l=>({id:l.id,name:superListTitle(l)}))}:{})};
}
function opsApply(s,action,d,actor){
 const role=actor.role,admin=role==='Administración',full=admin||role==='Encargada';requireValue(admin||opsRoles.includes(role),'No tienes acceso operativo.');
 requireValue(d&&typeof d==='object','Datos inválidos.');
 const kitchen=role==='Personal de cocina';if(kitchen)requireValue(['pantrySave','pantryNotify'].includes(action)&&opsInventoryKey(d.inventory)==='pantry','Personal de cocina solo gestiona despensa y avisos de reposición.');
 const o=opsData(s),find=(arr,id)=>{const x=arr.find(x=>x.id===id);requireValue(x,'Registro no encontrado.');return x};
 const requestId=opsRequireText(d.requestId,'Falta el identificador de la operación.',100);
 const existing=o.audit.find(a=>a.requestId===requestId&&a.actor.id===actor.id);
 if(existing)return existing.result;
 const stamp={createdAt:new Date().toISOString(),createdBy:actor},id=crypto.randomUUID();
 let result=id;
 if(teamActions.includes(action)){
  result=teamApply(s,action,d,actor,id,stamp);
  // A roster approval may replace the state via an atomic clone.
  const current=opsData(s);current.audit.push({id:crypto.randomUUID(),requestId,action,result,actor,at:stamp.createdAt});return result;
 }
 requireValue(role!=='Colaborador'||action==='pharmacyAdministration'&&opsCanAdminister(s,actor),'Acceso restringido al espacio de equipo.');
 if(['pharmacySave','pharmacyReceiveBatch','stock','pharmacyPrnUse','pharmacyReplacement','pharmacyAdministration'].includes(action))for(const p of o.pharmacy||[])opsManualize(p);
 if(action==='pantrySave'){
  requireValue(full||kitchen,'Acceso restringido a inventario.');
  const key=opsInventoryKey(d.inventory),pantry=o[key]||[],old=d.id?find(pantry,d.id):null;
  requireValue(!old?.archived,'Restaura el producto antes de actualizarlo.');
  const chosen=!old&&d.productId?opsPantryCatalog(s,key).find(p=>p.id===d.productId):null;
  requireValue(old||!d.productId||chosen,'Selecciona un producto del catálogo correspondiente.');
  const name=old?.name||chosen?.name||opsRequireText(d.name,'Indica el producto.',150);
  const unit=old?.unit||chosen?.unit||d.unit;requireValue(opsPantryUnits.includes(unit),'Selecciona kg, L o piezas.');
  // A count never changes the meaning of previous quantities.
  requireValue(!old||(!d.unit||d.unit===old.unit)&&(!d.productId||d.productId===old.productId),'No cambies la unidad ni el producto de un conteo existente.');
  const link=opsPantryLink(s,{name,unit,productId:old?.productId||chosen?.id||''},key);
  requireValue(old||link||!(s.superProducts||[]).some(p=>normalized(p.name)===normalized(name)),'El producto ya está en el catálogo con otra categoría o unidad. Revisa el catálogo.');
  requireValue(!opsPantryDuplicate(s,pantry,{id:old?.id||id,name,unit,productId:link?.id||old?.productId||''},key),'Ese producto ya tiene una ficha en este inventario. Actualiza sus existencias.');
  const quantity=opsNumber(d.quantity,'Indica la cantidad física actual (puede ser cero).',{zero:true}),minimum=opsNumber(d.minimum,'Indica un mínimo válido (puede ser cero).',{zero:true}),at=opsAt(d.at);
  requireValue(unit!=='pza'||Number.isInteger(quantity)&&Number.isInteger(minimum),'Para piezas, indica números enteros.');
  requireValue(!old||at>=old.at,'El conteo no puede ser anterior al último registro.');
  const note=opsText(d.note),values={name,unit,productId:link?.id||old?.productId||'',quantity,minimum,at,note,updatedAt:stamp.createdAt,updatedBy:actor.email};
  const previous=old?{...old}:null;
  if(old){(old.history??=[]).push({quantity:old.quantity,minimum:old.minimum,at:old.at,note:old.note,by:old.updatedBy,recordedAt:old.updatedAt});Object.assign(old,values);result=old.id}
  else (o[key]??=[]).push({id,...values,history:[],...stamp});
  opsAutoPantryNotice(s,(o[key]||[]).find(p=>p.id===result),key,previous,actor,stamp);
 }else if(action==='pantryNotify'){
  requireValue(full||kitchen,'Acceso restringido a avisos de inventario.');
  const key=opsInventoryKey(d.inventory),p=find(o[key]||[],d.id),existing=opsPantryPending(s,p,key);
  requireValue(!p.archived,'El producto se eliminó del inventario.');
  requireValue(!existing,'Ya hay una solicitud o aviso abierto de este producto. Revisa Solicitudes.');
  const link=opsPantryLink(s,p,key),type=opsPantryStatus(p)==='Disponible'?'Solicitud':opsPantryStatus(p);
  const quantity=opsNumber(d.quantity,'Indica la cantidad que se solicita.',{optional:type!=='Solicitud'});
  requireValue(p.unit!=='pza'||quantity==null||Number.isInteger(quantity),'Para piezas, indica una cantidad entera.');
  requireValue(link||!(s.superProducts||[]).some(x=>normalized(x.name)===normalized(p.name)),'Revisa la unidad y categoría de este producto del catálogo antes de solicitarlo.');
  o.requests.push({id,pantryId:p.id,type,category:key==='cleaning'?'Limpieza':'Alimentos',product:link?.name||p.name,productId:link?.id||'',pharmacyId:'',quantity,unit:p.unit,at:superNow(),reason:key==='cleaning'?'Reposición de limpieza':'Reposición de despensa',note:'Conteo físico: '+p.quantity+' '+p.unit+' ('+p.at.replace('T',' ')+'); mínimo: '+p.minimum+' '+p.unit+'. '+opsText(d.note,300),status:'Pendiente',...stamp});
  // Neither a count nor a replenishment notice proves when a product ran out.
  // No consumption cycle, acquisition or financial movement is created here.
 }else if(action==='pantryArchive'||action==='pantryRestore'){
  requireValue(full,'Solo Administración y Encargada gestionan estos inventarios.');
  const key=opsInventoryKey(d.inventory),items=o[key]||[],p=find(items,d.id),archiving=action==='pantryArchive';
  requireValue(!!p.archived!==archiving,archiving?'El producto ya está eliminado.':'El producto ya está activo.');
  requireValue(!archiving||!opsPantryLinkedPending(s,p),'Cancela o atiende primero el aviso de reposición vinculado.');
  requireValue(archiving||!opsPantryDuplicate(s,items,p,key),'Ya hay una ficha activa de este producto. No se puede restaurar un duplicado.');
  const reason=opsRequireText(d.reason,'Indica el motivo.',300);
  (p.archiveHistory??=[]).push({kind:archiving?'Eliminación':'Restauración',reason,at:stamp.createdAt,by:actor.email});
  p.archived=archiving;p.archivedAt=archiving?stamp.createdAt:'';p.archivedBy=archiving?actor.email:'';p.archiveReason=archiving?reason:'';result=p.id;
 }else if(action==='requestCancel'){
  const r=find(o.requests,d.id);
  requireValue(opsCanCancelRequest(r,actor),'No puedes eliminar este aviso. Si ya tiene una compra, un agotamiento o una lista vinculada, revisa ese registro con Administración.');
  const reason=opsRequireText(d.reason,'Indica el motivo de eliminación.',300);
  r.previousStatus=r.status;r.status='Cancelada';r.cancelReason=reason;r.cancelledAt=stamp.createdAt;r.cancelledBy=actor.email;result=r.id;
 }else if(action==='request'){
  requireValue(opsTypes.includes(d.type)&&opsCategories.includes(d.category),'Elige tipo y categoría.');
  requireValue(full||d.category===opsCategories[2]&&['Solicitud','Por agotarse','Agotado'].includes(d.type),'Solo puedes notificar farmacia.');
  requireValue(d.type!=='Desperdicio'||full&&d.category!==opsCategories[2],'Utiliza las salidas de farmacia para medicamentos e insumos.');
  const p=d.productId?(s.superProducts||[]).find(p=>p.id===d.productId):null,ph=d.pharmacyId?find(o.pharmacy,d.pharmacyId):null;
  requireValue(!d.productId||p&&full&&d.category!==opsCategories[2]&&!['Material de enfermería','Mobiliario y equipamiento'].includes(p.category),'Producto no disponible.');
  if(p)requireValue(d.category===(p.category===superCategories[0]?'Alimentos':['Limpieza','Higiene personal','Desechables'].includes(p.category)?'Limpieza':'Otros'),'La categoría no corresponde al producto.');
  requireValue(!d.pharmacyId||d.category===opsCategories[2]&&ph&&!ph.archived,'Producto de farmacia no disponible.');
  const product=p?.name||(ph?[ph.name,ph.strength,ph.scope==='Residente'?'Residente: '+ph.resident:'Inventario general'].filter(Boolean).join(' · '):opsRequireText(d.product,'Indica el producto.')),unit=p?.unit||ph?.unit||opsRequireText(d.unit||'pza','Indica la unidad.',40),at=opsAt(d.at);
  const quantity=opsNumber(d.quantity,'Indica una cantidad válida.',{optional:!['Solicitud','Desperdicio'].includes(d.type)});
  requireValue(!ph||quantity==null||Number.isFinite(quantity),'Revisa cantidad.');
  if(p&&d.type==='Desperdicio')requireValue(quantity>0,'Indica cuánto se desperdició.');
  const reason=opsText(d.reason,300);if(d.type==='Desperdicio')requireValue(reason,'Indica motivo del desperdicio.');
  if(['Alimentos','Limpieza'].includes(d.category)&&['Solicitud','Por agotarse','Agotado'].includes(d.type))requireValue(!o.requests.some(r=>r.category===d.category&&r.unit===unit&&opsRequestAwaitingPurchase(s,r)&&(p&&r.productId===p.id||normalized(r.product)===normalized(product))),'Ya existe una solicitud abierta para este producto.');
  const r={id,type:d.type,category:d.category,product,productId:p?.id||'',pharmacyId:ph?.id||'',quantity,unit,at,reason,note:opsText(d.note),status:'Pendiente',...stamp};
  // A confirmed depletion contributes to the shopping module only if a valid open acquisition exists.
  if(d.type==='Agotado'&&p){
   const c=superCycles(s,p.id,at),prior=(s.superDepletions||[]).find(x=>!x.voided&&x.productId===p.id&&x.at===at);
   if(prior)r.depletionId=prior.id;
   else if(c.open.length&&superDays(c.open[0].at,at)>0){
    const candidate={id:crypto.randomUUID(),productId:p.id,at,note:'Agotamiento notificado en Operaciones · '+opsText(d.note),requestId:'ops-'+requestId,actor:actor.email,updatedAt:stamp.createdAt};
    const test={...s,superDepletions:[...(s.superDepletions||[]),candidate]};
    if(!superCycles(test,p.id).invalid.length){(s.superDepletions??=[]).push(candidate);r.depletionId=candidate.id}
   }
  }
  o.requests.push(r);
 }else if(action==='pantryReceipt'){
  throw Error('La recepción desde solicitudes ya no está disponible. Registra la compra por separado y confirma existencias físicas desde Inventario.');
 }else if(action==='decision'){
  requireValue(admin,'Solo administración autoriza solicitudes.');const r=find(o.requests,d.id);
  requireValue(!r.replacement,'Registra la reposición física desde la solicitud vinculada.');
  requireValue(['Pendiente','Pospuesta','Aprobada','Rechazada'].includes(r.status),'Esta solicitud está cerrada y se conserva en el historial.');
  requireValue(['Aprobada','Rechazada'].includes(d.status),'Solo puedes aprobar o desaprobar. Actualiza la aplicación.');
  requireValue(!r.listId,'La solicitud ya se incorporó a una lista de compras. Revisa esa lista.');
  requireValue(!r.pantryReceipt,'La solicitud ya actualizó el inventario. Su registro histórico se conserva.');
  requireValue(d.receipt==null,'La decisión no puede actualizar inventario. Registra la compra y el conteo físico por separado.');
  if(r.status!==d.status){
   if(r.decidedAt)(r.decisionHistory??=[]).push({status:r.status,decision:r.decision,decidedAt:r.decidedAt,decidedBy:r.decidedBy});
   r.status=d.status;r.decision=opsText(d.note);r.decidedAt=stamp.createdAt;r.decidedBy=actor.email;
  }
  result=r.id;
 }else if(action==='approvedList'){
  requireValue(admin,'Solo administración crea las listas de compras.');
  const eligible=o.requests.filter(r=>r.status==='Aprobada'&&!r.listId&&!r.pantryReceipt&&!opsIsPharmacy(r)&&r.type!=='Desperdicio');
  requireValue(eligible.length,'No hay solicitudes de supermercado aprobadas sin lista.');
  const planned=opsDate(d.date),items=[];
  for(const r of eligible){const current=(s.superProducts||[]).find(p=>p.id===r.productId)|| (s.superProducts||[]).find(p=>normalized(p.name)===normalized(r.product)&&p.unit===r.unit);
   const unit=current?.unit||(['kg','L','pza'].includes(r.unit)?r.unit:'pza'),name=current?.name||r.product,cat=current?.category||({Alimentos:superCategories[0],Limpieza:'Limpieza',Otros:'Otros'})[r.category];
   const key=normalized(name)+'|'+unit,match=items.find(i=>i.key===key);
   if(match){if(r.quantity!=null)match.quantity=(match.quantity||0)+r.quantity;match.note+=' · '+r.note;continue}
   items.push({key,productId:current?.id,name,unit,category:cat,quantity:r.quantity??null,price:null,note:r.note||r.reason,bought:false,store:''})
  }
  result=superAction(s,'superListSave',{requestId:'ops-'+requestId,name:opsRequireText(d.name,'Indica nombre de la lista.'),planned,items,template:false,note:'Solicitudes aprobadas en Operaciones; no son pagos.'},actor.email);
  for(const r of eligible)r.listId=result;
 }else if(action==='foodMenuSave'){
  requireValue(full,'Acceso restringido a cocina.');result=foodSaveMenu(s,d,actor,stamp);
 }else if(action==='foodListSave'){
  requireValue(admin,'Solo Administración puede crear las listas de compra.');result=foodSaveLists(s,d,actor,requestId);
 }else if(action==='menu'){
  requireValue(full,'Acceso restringido.');const week=opsDate(d.week);requireValue(superPeriod('Semanal',week).start===week,'Elige el lunes de la semana.');
  requireValue(Array.isArray(d.days)&&d.days.length===7,'Completa los siete días.');
  const days=d.days.map((v,i)=>({date:superDateAdd(week,i),breakfast:opsText(v.breakfast,300),lunch:opsText(v.lunch,300),dinner:opsText(v.dinner,300),snacks:opsText(v.snacks,300)}));
  const old=o.menus.find(m=>m.week===week),values={week,days,note:opsText(d.note),updatedAt:stamp.createdAt,updatedBy:actor.email};
  if(old){Object.assign(old,values);result=old.id}else o.menus.push({id,...values,...stamp});
 }else if(action==='pharmacyReceiveBatch'){
  requireValue(admin||role==='Encargada'||role==='Personal de farmacia','Acceso restringido a farmacia.');
  const scope=d.scope??'Residente';requireValue(['General','Residente'].includes(scope),'Selecciona inventario.');
  const resident=scope==='Residente'?opsRequireText(d.resident,'Selecciona residente.'):'';
  requireValue(scope==='General'||opsResidents(s).some(r=>r.name===resident),'Residente no disponible.');
  const at=opsAt(d.at),reason=opsRequireText(d.reason,'Indica quién entrega o el motivo de la recepción.',300);
  requireValue(Array.isArray(d.items)&&d.items.length>=1&&d.items.length<=20,'Registra de 1 a 20 medicamentos por recepción.');
  // Validate and apply to a private snapshot. No partial receipts or orphan
  // fichas survive a failed row; the enclosing HTTP write remains revision-checked.
  const draft={...s,operations:structuredClone(o)},op=draft.operations,items=[],summary={scope,resident,created:0,received:0,counted:0,deferred:0,lines:[]};
  for(const [index,line] of d.items.entries()){
   try{
    requireValue(line&&typeof line==='object'&&!Array.isArray(line),'Datos inválidos.');
    // A blank quantity must never masquerade as a verified stock count.
    // Older clients with a positive quantity still represent a real receipt.
    const mode=line.stockMode??'entry';
    requireValue(['entry','count','defer'].includes(mode),'Selecciona cómo registrar las existencias.');
    requireValue(!line.existingId||mode==='entry','Para una ficha existente registra una entrada o utiliza Actualizar existencias.');
    requireValue(line.quantity==null||typeof line.quantity==='number'||typeof line.quantity==='string'&&(line.quantity===''||line.quantity.trim()!==''),'Indica una cantidad numérica válida.');
    const quantity=opsDoseQuantity(line.quantity,mode==='count'?'Indica las existencias físicas (pueden ser cero).':'Indica la cantidad realmente recibida (mayor que cero).',{optional:mode==='defer',zero:mode==='count'});
    const code=opsText(line.code,100),expiry=opsDate(line.expiry,true);
    requireValue(mode!=='defer'||quantity===null&&!code&&!expiry,'Para guardar sin conteo elimina la cantidad y los datos del lote.');
    requireValue(mode!=='entry'||quantity>0,'La cantidad recibida debe ser mayor que cero.');
    let med;
    if(line.existingId){
     med=op.pharmacy.find(p=>p.id===line.existingId);
     requireValue(med&&!med.archived&&med.scope===scope&&(scope==='General'||med.resident===resident)&&opsMedicationCategories.includes(opsMedicationCategory(med.category)),'Selecciona un medicamento o insumo activo del inventario elegido.');
    }else{
     // New fichas use the same clinical validation as individual creation.
     // Never inherit an indication from another medication or resident.
     const fields=Object.fromEntries(['name','strength','unit','minimum','dailyUse','note','administrationMode','regimenStatus','dose','route','schedule','indication','source','start','end','frequencyHours','unitsPerDose','firstDoseDate','firstDoseTime'].filter(k=>Object.hasOwn(line,k)).map(k=>[k,line[k]]));
     const productId=opsApply(draft,'pharmacySave',{...fields,scope,resident,category:line.category??'Medicamento',requestId:crypto.randomUUID()},actor);
     med=op.pharmacy.find(p=>p.id===productId);summary.created++;
    }
    summary.lines.push({productId:med.id,name:med.name,unit:med.unit,mode,quantity});
    if(mode==='defer'){summary.deferred++;continue;}
    if(mode==='count'){opsApply(draft,'stock',{id:med.id,kind:'Conteo físico',quantity,at,reason,code,expiry,requestId:crypto.randomUUID()},actor);summary.counted++;continue;}
    // Only combine positively identified, matching lots. Unknown lot numbers
    // remain separate even if their expiration date happens to match.
    const lot=code&&(med.lots||[]).find(l=>!l.voided&&l.code===code&&l.expiry===expiry);
    const eventId=opsApply(draft,'stock',{id:med.id,kind:'Entrada sin compra',quantity,at,reason,code,expiry,lotId:lot?.id||'',requestId:crypto.randomUUID()},actor);
    const event=op.stockEvents.find(e=>e.id===eventId);
    event.receiptBatchId=id;
    items.push({productId:med.id,eventId,lotId:event.lotId,name:med.name,strength:med.strength,unit:med.unit,quantity,code,expiry});summary.received++;
   }catch(e){throw Error('Medicamento '+(index+1)+': '+e.message);}
  }
  if(items.length)(op.pharmacyReceipts??=[]).push({id,scope,resident,at,reason,items,...stamp});
  op.audit.push({id:crypto.randomUUID(),requestId,action,result:id,actor,at:stamp.createdAt,summary});
  s.operations=op;return id;
 }else if(action==='pharmacySave'){
  const old=d.id?find(o.pharmacy,d.id):null;
  requireValue(!old||!old.archived&&opsVisiblePharmacy(s,old,admin),'Ficha no disponible.');
  const scope=d.scope,category=opsMedicationCategory(d.category);requireValue(['General','Residente'].includes(scope)&&opsMedicationCategories.includes(category),'Selecciona inventario y categoría.');
  const resident=scope==='Residente'?opsRequireText(d.resident,'Selecciona residente.'):'';requireValue(scope==='General'||opsResidents(s).some(r=>r.name===resident)||old?.resident===resident,'Residente no disponible.');
  const name=opsRequireText(d.name,'Escribe el medicamento o insumo.'),unit=opsRequireText(d.unit,'Indica unidad de inventario.',40);
  requireValue(!opsInvalidPhUnit(unit)||old?.unit===unit,'Indica una unidad de inventario (tabletas, cápsulas, ml, piezas), no un número.');
  if(old&&(o.requests||[]).some(x=>x.replacement&&x.status!=='Atendida'&&(x.replacement.ownerId===old.id||x.replacement.recipientId===old.id)))requireValue(old.scope===scope&&old.resident===resident&&old.unit===unit&&old.name===name&&old.strength===opsText(d.strength,100),'Hay una reposición pendiente: no cambies la identidad del medicamento.');
  if(old&&old.lots?.length)requireValue(old.scope===scope&&old.resident===resident&&(old.unit===unit||opsInvalidPhUnit(old.unit)&&!opsInvalidPhUnit(unit)),'No cambies propietario o unidad de un producto con existencias. Crea su ficha correcta.');
  requireValue(!o.pharmacy.some(p=>p!==old&&!p.archived&&p.scope===scope&&p.resident===resident&&normalized(p.name)===normalized(name)&&normalized(p.strength)===normalized(d.strength)),'Ya existe este producto en el inventario seleccionado.');
  const residentMedication=scope==='Residente'&&category==='Medicamento',administrationMode=residentMedication?(d.administrationMode??old?.regimen?.administrationMode??'Regular'):null;
  requireValue(!residentMedication||['Regular','PRN'].includes(administrationMode),'Selecciona la modalidad de administración.');
  const values={scope,resident,category,name,strength:opsText(d.strength,100),unit,minimum:opsNumber(d.minimum??0,'Existencia mínima inválida.',{zero:true}),dailyUse:administrationMode==='PRN'?null:opsNumber(d.dailyUse,'Consumo diario inválido.',{optional:true,zero:true}),note:opsText(d.note),updatedAt:stamp.createdAt,updatedBy:actor.email};
  if(residentMedication){
   const regimen={administrationMode,indication:opsText(d.indication,500),dose:opsText(d.dose,200),route:opsText(d.route,100),schedule:opsText(d.schedule,300),source:opsText(d.source,200),start:opsDate(d.start,true),end:opsDate(d.end,true),status:d.regimenStatus||'Por confirmar'};
   requireValue(['Vigente','Suspendido','Por confirmar','Finalizado'].includes(regimen.status),'Revisa estado del tratamiento.');
   if(regimen.start&&regimen.end)requireValue(regimen.end>=regimen.start,'Fechas de tratamiento inválidas.');
   const frequency=d.frequencyHours===undefined?old?.regimen?.inventorySchedule?.intervalHours:d.frequencyHours;
   if(administrationMode!=='PRN'&&frequency!==undefined&&frequency!==null&&frequency!==''){
    const intervalHours=Number(frequency);requireValue(opsScheduleIntervals.includes(intervalHours),'Selecciona una frecuencia programada válida.');
    const unitsPerDose=opsDoseQuantity(d.unitsPerDose??old?.regimen?.inventorySchedule?.unitsPerDose,'Indica la cantidad de unidades por toma.');requireValue(unitsPerDose>0,'La cantidad por toma debe ser mayor que cero.');
    const firstAt=d.firstDoseDate!==undefined||d.firstDoseTime!==undefined?opsScheduleAt(d.firstDoseDate,d.firstDoseTime):old?.regimen?.inventorySchedule?.firstAt;
    requireValue(firstAt&&(!regimen.start||firstAt.slice(0,10)>=regimen.start)&&(!regimen.end||firstAt.slice(0,10)<=regimen.end),'La primera toma debe estar dentro de la vigencia del tratamiento.');
    regimen.inventorySchedule={intervalHours,unitsPerDose,firstAt};
    if(!regimen.schedule)regimen.schedule='Cada '+intervalHours+' horas';
    if(!regimen.dose)regimen.dose=unitsPerDose+' '+unit;
    values.dailyUse=superRound(unitsPerDose*24/intervalHours);
   }

   if(regimen.status==='Vigente'){
    if(administrationMode==='PRN')requireValue(regimen.dose&&regimen.route&&regimen.source&&regimen.indication,'Para marcar PRN vigente documenta la dosis por toma, vía, motivo y fuente de la indicación clínica; no se requiere horario.');
    else requireValue(regimen.dose&&regimen.schedule&&regimen.source&&regimen.indication,'Para marcar vigente indica dosis, horario, motivo y fuente de la indicación clínica.');
   }
   if(regimen.status!=='Vigente')values.dailyUse=null;
   values.regimen=regimen;
  }else values.regimen=null;
  // A new plan only changes future agenda entries. Existing administration history is immutable.
  if(opsInventoryRule(values.regimen)||old?.manualAdministration)values.manualAdministration=true;
  if(old&&opsInvalidPhUnit(old.unit)&&!opsInvalidPhUnit(unit)&&(old.lots||[]).some(l=>!l.voided)){values.manualAdministration=true;values.manualReviewLots=old.lots.filter(l=>!l.voided).map(l=>l.id);}
  if(old){old.history??=[];old.history.push({before:{...old,history:undefined,lots:undefined},at:stamp.createdAt,by:actor.email});Object.assign(old,values);result=old.id}
  else o.pharmacy.push({id,...values,lots:[],...stamp});
 }else if(action==='pharmacyAdministration'){
  requireValue(opsCanAdminister(s,actor),'No tienes permiso para registrar tomas.');
  const p=find(o.pharmacy,d.id),r=p.regimen,rule=opsInventoryRule(r),day=superNow().slice(0,10);
  requireValue(opsResidents(s).some(x=>x.name===p.resident)&&opsDailySlots(p,day).includes(d.scheduledAt),'La toma no corresponde a la agenda vigente de hoy.');
  requireValue((p.updatedAt||'')===(d.expectedVersion||''),'La indicación cambió. Cierra el formulario y verifica el tratamiento vigente.');
  const history=o.administrations??=[];
  requireValue(!history.some(e=>e.productId===p.id&&e.scheduledAt===d.scheduledAt),'Esta toma ya se registró. Revisa el historial antes de administrar otra dosis.');
  requireValue(['given','omitted','changed'].includes(d.outcome),'Selecciona el resultado de la toma.');
  const at=opsAt(d.at),reason=opsText(d.reason,500),reference=opsText(d.reference,300),given=d.outcome!=='omitted';
  requireValue(at.slice(0,10)===day,'La administración debe corresponder al día de hoy.');
  requireValue(d.outcome!=='omitted'||d.scheduledAt<=at,'No marques una toma como omitida antes de su hora programada.');
  requireValue(d.outcome==='given'||reason,'Indica qué ocurrió o por qué no se administró.');
  requireValue(d.outcome!=='changed'||reference,'Documenta la indicación clínica autorizada para el cambio de dosis.');
  const quantity=given?(d.outcome==='changed'?opsDoseQuantity(d.quantity,'Indica la cantidad efectivamente administrada.'):rule.unitsPerDose):0;
  const lots=(p.lots||[]).filter(l=>!l.voided),lot=given?lots.find(l=>l.id===d.lotId):null;
  let inventory='Sin movimiento',stockEventId='';
  if(given){
   if(lot){
    requireValue(!opsInvalidPhUnit(p.unit)&&!opsManualReview(p)&&opsUsableLot(lot,at)&&quantity<=lot.quantity,'No se puede descontar del lote. Verifica el conteo físico o registra la toma con existencias por conciliar.');
    lot.quantity=superRound(lot.quantity-quantity);stockEventId=crypto.randomUUID();inventory='Descontado';
    o.stockEvents.push({id:stockEventId,productId:p.id,lotId:lot.id,kind:'Salida',delta:-quantity,quantity,at,reason:'Administración programada confirmada',after:lot.quantity,use:'Consumo de medicamento',administrationId:id,...stamp});
   }else{
    requireValue(d.reconcile===true,'Selecciona el lote utilizado o confirma que hay que revisar existencias.');
    p.manualReviewLots=lots.map(l=>l.id);p.manualUnknownCount=!lots.length;inventory='Pendiente de conteo';
   }
  }
  history.push({id,productId:p.id,resident:p.resident,medication:p.name,strength:p.strength,unit:p.unit,scheduledAt:d.scheduledAt,at,outcome:d.outcome,quantity,plannedQuantity:rule.unitsPerDose,dose:r.dose,route:r.route,reason,reference,inventory,stockEventId,by:actor.email,byName:teamIdentity(s,actor).name,...stamp});
 }else if(action==='pharmacyPrnUse'){
  const recipient=find(o.pharmacy,d.id),source=find(o.pharmacy,d.sourceId||d.id),r=recipient.regimen;
  const eligible=p=>!p.archived&&p.scope==='Residente'&&opsMedicationCategory(p.category)==='Medicamento'&&opsResidents(s).some(x=>x.name===p.resident);
  requireValue(eligible(recipient)&&eligible(source)&&opsIsPRN(r)&&r.status==='Vigente','Selecciona un tratamiento PRN vigente del residente receptor.');
  const at=opsAt(d.at),day=at.slice(0,10),qty=opsDoseQuantity(d.quantity,'Indica la cantidad efectivamente administrada.');
  requireValue(qty>0&&(!r.start||day>=r.start)&&(!r.end||day<=r.end),'La toma no corresponde a la vigencia documentada.');
  requireValue(r.dose&&r.route&&r.source&&r.indication&&d.verified===true,'Confirma una toma ya administrada, verificada contra la indicación clínica vigente.');
  const reason=opsRequireText(d.reason,'Documenta el motivo de la toma.',300),reference=opsRequireText(d.reference,'Indica quién verificó la toma y su referencia clínica.',300);
  requireValue(!opsInvalidPhUnit(source.unit)&&!opsInvalidPhUnit(recipient.unit),'Corrige la unidad de existencias antes de registrar esta salida.');
  const borrowed=source.id!==recipient.id;
  if(borrowed){
   requireValue(source.resident!==recipient.resident&&normalized(source.name)===normalized(recipient.name)&&source.strength&&normalized(source.strength)===normalized(recipient.strength)&&normalized(source.unit)===normalized(recipient.unit),'El medicamento, presentación y unidad documentados deben coincidir exactamente.');
   requireValue(d.authorized===true,'Confirma autorización clínica, consentimiento correspondiente y que la operación está permitida por el protocolo de farmacia.');
  }
  const lot=find(source.lots||[],d.lotId);requireValue(opsUsableLot(lot,at)&&qty<=lot.quantity,'El lote no está disponible, está caducado o la cantidad excede las existencias registradas.');
  const use=borrowed?'Otra salida':'Consumo de medicamento',delta=-qty,projection=opsProjectionMovement(source,lot,delta,'Salida',use,at,qty);
  const replacementId=borrowed?crypto.randomUUID():'',prn={recipientId:recipient.id,recipient:recipient.resident,ownerId:source.id,owner:source.resident,medication:recipient.name,strength:recipient.strength,unit:recipient.unit,dose:r.dose,route:r.route,reference,borrowed,replacementId};
  const after=superRound(lot.quantity+delta);lot.quantity=after;if(projection)source.projection=projection;
  o.stockEvents.push({id,productId:source.id,lotId:lot.id,kind:'Salida',delta,quantity:qty,at,reason,after,use,prn,...stamp});
  if(borrowed)o.requests.push({id:replacementId,type:'Solicitud',category:opsCategories[2],product:[source.name,source.strength,'Reposición a '+source.resident].filter(Boolean).join(' · '),productId:'',pharmacyId:source.id,quantity:qty,unit:source.unit,at,reason:'Reposición por consumo PRN registrado de '+recipient.resident,note:'Solicitar a la familia responsable de '+recipient.resident+' la reposición al propietario '+source.resident+'.',status:'Pendiente',replacement:{ownerId:source.id,owner:source.resident,recipientId:recipient.id,recipient:recipient.resident,medication:source.name,strength:source.strength,unit:source.unit,quantity:qty,received:0,eventId:id,receipts:[]},...stamp});
 }else if(action==='pharmacyReplacement'){
  requireValue(admin||role==='Encargada'||role==='Personal de farmacia','Acceso restringido a farmacia.');
  const req=find(o.requests,d.id),rep=req.replacement;requireValue(rep&&req.status!=='Atendida','La reposición ya está completa o no existe.');
  const owner=find(o.pharmacy,rep.ownerId);
  requireValue(!owner.archived&&opsVisiblePharmacy(s,owner,admin)&&owner.scope==='Residente'&&owner.resident===rep.owner&&owner.name===rep.medication&&owner.strength===rep.strength&&owner.unit===rep.unit,'La ficha propietaria cambió; revisa con administración.');
  const at=opsAt(d.at),qty=opsDoseQuantity(d.quantity,'Indica la cantidad real recibida.'),remaining=superRound(rep.quantity-rep.received);
  requireValue(at>=req.at&&qty>0&&qty<=remaining&&d.verified===true,'Confirma la recepción real de la presentación correspondiente, sin superar lo pendiente ni registrar una fecha anterior al consumo.');
  const reference=opsRequireText(d.reference,'Indica quién entregó y verificó la reposición.',300),expiry=opsDate(d.expiry,true),code=opsText(d.code,100);
  requireValue(expiry&&expiry>=at.slice(0,10),'Registra una caducidad vigente del medicamento recibido.');
  let lot=d.lotId?find(owner.lots||[],d.lotId):null;
  if(lot)requireValue(!lot.voided&&lot.code===code&&lot.expiry===expiry,'El lote o la caducidad no coinciden.');
  else lot={id:crypto.randomUUID(),code,expiry,quantity:0};
  if(!d.lotId)(owner.lots??=[]).push(lot);
  const projection=opsProjectionMovement(owner,lot,qty,'Entrada sin compra','Otra salida',at,qty);
  lot.quantity=superRound(lot.quantity+qty);if(projection)owner.projection=projection;
  o.stockEvents.push({id,productId:owner.id,lotId:lot.id,kind:'Entrada sin compra',delta:qty,quantity:qty,at,reason:'Reposición PRN · '+reference,after:lot.quantity,replacementId:req.id,...stamp});
  rep.received=superRound(rep.received+qty);rep.receipts.push({eventId:id,quantity:qty,at,reference,by:actor.email});req.status=rep.received===rep.quantity?'Atendida':'Pendiente';req.decision='Recibido '+rep.received+' de '+rep.quantity+' '+rep.unit;req.decidedAt=stamp.createdAt;req.decidedBy=actor.email;result=req.id;
 }else if(action==='stock'){
  const p=find(o.pharmacy,d.id);requireValue(!p.archived&&opsVisiblePharmacy(s,p,admin),'Ficha no disponible.');
  requireValue(!opsInvalidPhUnit(p.unit),'Corrige la unidad de existencias de la ficha antes de registrar un movimiento. El número anterior no se considera un conteo.');
  requireValue(['Entrada por compra','Entrada sin compra','Salida','Conteo físico'].includes(d.kind),'Selecciona tipo de movimiento.');
  requireValue(admin||d.kind!=='Entrada por compra','Solo administración registra compras.');
  requireValue(typeof d.quantity==='number'||typeof d.quantity==='string'&&d.quantity.trim()!=='','Indica una cantidad numérica válida.');
  const at=opsAt(d.at),quant=opsDoseQuantity(d.quantity,'Revisa la cantidad.',{zero:d.kind==='Conteo físico'}),reason=opsRequireText(d.reason,'Indica el motivo del movimiento.',300);
  requireValue(d.kind==='Conteo físico'||quant>0,'La cantidad debe ser mayor que cero.');
  let lot=d.lotId?find(p.lots||[],d.lotId):null,delta;
  requireValue(!lot||!lot.voided,'Selecciona un lote activo.');
  const firstCount=d.kind==='Conteo físico'&&!lot&&!(p.lots||[]).some(l=>!l.voided);
  if(d.kind.startsWith('Entrada')||firstCount){
   const expiry=opsDate(d.expiry,true),code=opsText(d.code,100);
   if(lot)requireValue(lot.expiry===expiry&&lot.code===code,'Para otro lote o caducidad crea un lote nuevo.');
   else{lot={id:crypto.randomUUID(),code,expiry,quantity:0};(p.lots??=[]).push(lot)}
   delta=quant;
  }else{requireValue(lot,'Selecciona un lote existente. Si es una entrada nueva, utiliza Entrada sin compra.');delta=d.kind==='Conteo físico'?quant-lot.quantity:-quant;requireValue(lot.quantity+delta>=0,'La salida supera las existencias del lote.')}
  const use=d.kind==='Salida'&&opsMedicationCategory(p.category)==='Medicamento'&&d.use==='Consumo de medicamento'?'Consumo de medicamento':'Otra salida';
  const projected=opsProjectionMovement(p,lot,delta,d.kind,use,at,quant);
  lot.quantity=superRound(lot.quantity+delta);
  if(projected)p.projection=projected;
  if(p.manualAdministration&&d.kind==='Conteo físico'){p.manualReviewLots=(p.manualReviewLots||[]).filter(l=>l!==lot.id);if(!(p.manualReviewLots||[]).length)p.manualUnknownCount=false;}
  const event={id,productId:p.id,lotId:lot.id,kind:d.kind,delta,quantity:quant,at,reason,after:lot.quantity,...(d.kind==='Salida'?{use}:{}),...stamp};
  if(admin&&d.kind==='Entrada por compra'){event.cost=opsNumber(d.cost,'Importe inválido.',{optional:true,zero:true});event.store=opsText(d.store,200)}
  o.stockEvents.push(event);
 }else if(action==='access'){
  requireValue(admin,'Solo administración gestiona permisos.');const email=opsEmail(d.email);
  requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email!==actor.email,'Indica un correo válido diferente al de administración.');
  requireValue(opsRoles.includes(d.role),'Rol inválido.');const old=o.access.find(x=>x.email===email),values={email,name:opsRequireText(d.name,'Indica el nombre.'),role:d.role,active:d.active===true,updatedAt:stamp.createdAt,updatedBy:actor.email};
  if(d.position!==undefined)values.position=opsText(d.position,100);
  if(d.medicationAdministration!==undefined){requireValue(typeof d.medicationAdministration==='boolean','Permiso de tomas inválido.');values.medicationAdministration=d.medicationAdministration;}
  if(d.householdAssets!==undefined){requireValue(typeof d.householdAssets==='boolean','Permiso de bienes inválido.');values.householdAssets=d.householdAssets;}
  if(d.staffName!==undefined){const selected=opsText(d.staffName,200);if(selected==='__auto__'){if(old)delete old.staffName;}else{requireValue(!selected||teamStaff(s).some(p=>rosterSamePerson(s,p,selected)),'Selecciona un colaborador activo.');requireValue(!selected||!o.access.some(a=>a!==old&&a.active&&a.staffName&&rosterSamePerson(s,a.staffName,selected)),'Esa ficha ya está vinculada a otra cuenta.');values.staffName=selected;}}
  if(old){Object.assign(old,values);result=old.id}else o.access.push({id,...values,...stamp});
 }else if(action==='assetSave'){
  const assets=o.assets??=[],old=d.id?find(assets,d.id):null;
  requireValue(!old||!old.archived,'Reactiva el bien antes de editarlo.');
  const removedPhotoIds=d.removedPhotoIds===undefined?[]:d.removedPhotoIds;
  requireValue(Array.isArray(removedPhotoIds)&&removedPhotoIds.length<=20&&new Set(removedPhotoIds).size===removedPhotoIds.length,'Selección de fotografías inválida.');
  requireValue(!removedPhotoIds.length||admin&&old&&removedPhotoIds.every(pid=>typeof pid==='string'&&(old.photos||[]).some(photo=>photo.id===pid)),'Solo administración puede quitar fotografías de esta ficha; revisa la selección.');
  requireValue(!old||opsAssetVisible(s,old,admin,opsHouseholdAccess(s,actor)),'No tienes permiso para modificar este inventario.');
  const scope=d.scope||opsAssetScope(old),personal=scope==='Residente';
  requireValue(['Renara','Residente'].includes(scope)&&(!old||opsAssetScope(old)===scope),'No cambies el propietario del bien. Registra una ficha separada.');
  requireValue((personal?opsBelongingCategories:opsAssetCategories).includes(d.category)&&(personal?opsBelongingConditions:opsAssetConditions).includes(d.condition),'Selecciona categoría y estado.');
  requireValue(admin||personal||d.category==='Fisioterapia'||opsHouseholdAccess(s,actor),'Solo puedes registrar equipo de fisioterapia o pertenencias de residentes.');
  requireValue(admin||(!Object.hasOwn(d,'cost')&&!Object.hasOwn(d,'acquired')),'Solo administración registra costos o datos de adquisición.');
  let resident=null,residentKey='',residentName='';
  if(personal){
   resident=old?opsAssetResident(s,old):(s.residents||[]).find(r=>r.name===d.resident);
   requireValue(resident&&(!old||!d.resident||d.resident===resident.name),'No cambies el residente propietario de la ficha.');
   requireValue(admin||opsResidents(s).some(r=>r.name===resident.name),'El residente no está activo.');
   residentName=resident.name;residentKey=resident.assetInventoryId||crypto.randomUUID();
  }
  const name=opsRequireText(d.name,'Indica el nombre del bien.'),location=opsRequireText(d.location,'Indica dónde se encuentra.',150),quantity=opsNumber(d.quantity,'Indica una cantidad válida.',{zero:personal});
  requireValue(Number.isInteger(Number(d.quantity))&&(personal||quantity>=1),'Indica una cantidad entera válida.');
  requireValue(quantity>0||['No localizado','Agotado','Entregado a familia'].includes(d.condition),'Una cantidad de cero requiere indicar que está agotado, entregado o no localizado.');
  const unit=personal?(d.unit||old?.unit||'Piezas'):'Piezas';requireValue((personal?opsBelongingUnits:['Piezas']).includes(unit),'Selecciona la unidad de inventario.');
  const code=opsText(d.code,100);
  if(code)requireValue(!assets.some(a=>a!==old&&!a.archived&&opsAssetScope(a)===scope&&(!personal||opsAssetResident(s,a)===resident)&&a.code&&normalized(a.code)===normalized(code)),'Ese identificador ya se utiliza en otra ficha activa de este inventario.');
  const reason=opsText(d.reason,300);
  if(!admin&&old&&(old.quantity!==quantity||old.condition!==d.condition||old.location!==location||(old.unit||'Piezas')!==unit))requireValue(reason,'Indica el motivo del cambio de cantidad, ubicación o estado.');
  const values={scope,resident:residentName,residentKey,name,category:d.category,condition:d.condition,quantity,unit,location,code,maintenance:personal?'':opsDate(d.maintenance,true),note:opsText(d.note),updatedAt:stamp.createdAt,updatedBy:actor.email};
  if(admin){values.acquired=opsDate(d.acquired,true);values.cost=opsNumber(d.cost,'Revisa el costo total.',{optional:true,zero:true})}
  if(resident&&!resident.assetInventoryId)resident.assetInventoryId=residentKey;
  if(old){const {history,photos,...before}=old;(old.history??=[]).push({kind:'Actualización',at:stamp.createdAt,by:actor.email,reason,before});if(removedPhotoIds.length){old.photos=photos.filter(photo=>!removedPhotoIds.includes(photo.id));old.history.push({kind:'Fotografías retiradas',at:stamp.createdAt,by:actor.email,reason:'Fotografías retiradas: '+removedPhotoIds.length,before,removedPhotoIds:[...removedPhotoIds]});}Object.assign(old,values);result=old.id}
  else assets.push({id,...values,archived:false,history:[],...stamp});
 }else if(action==='assetArchive'||action==='assetRestore'){
  requireValue(admin,'Solo administración gestiona el inventario de equipo.');
  const assets=o.assets??=[],a=find(assets,d.id),archiving=action==='assetArchive';
  requireValue(!!a.archived!==archiving,archiving?'El bien ya está dado de baja.':'El bien ya está activo.');
  const reason=opsRequireText(d.reason,'Indica el motivo.',300);
  if(!archiving&&a.code)requireValue(!assets.some(x=>x!==a&&!x.archived&&opsAssetScope(x)===opsAssetScope(a)&&(opsAssetScope(a)!=='Residente'||opsAssetResident(s,x)===opsAssetResident(s,a))&&x.code&&normalized(x.code)===normalized(a.code)),'Ese identificador ya está en uso. Corrige la ficha activa antes de reactivar.');
  const {history,photos,...before}=a;(a.history??=[]).push({kind:archiving?'Baja':'Reactivación',at:stamp.createdAt,by:actor.email,reason,before});
  a.archived=archiving;a.archiveReason=archiving?reason:'';a.archivedAt=archiving?stamp.createdAt:'';a.updatedAt=stamp.createdAt;a.updatedBy=actor.email;result=a.id;
 }else if(action==='archivePharmacy'){
  requireValue(admin,'Solo administración archiva fichas.');const p=find(o.pharmacy,d.id);requireValue(!(o.requests||[]).some(r=>r.replacement&&r.status!=='Atendida'&&(r.replacement.ownerId===p.id||r.replacement.recipientId===p.id)),'Hay una reposición PRN pendiente.');requireValue(p.lots.every(l=>l.quantity===0),'Registra la salida o el conteo de existencias antes de archivar.');p.archived=true;p.archiveReason=opsRequireText(d.reason,'Indica motivo.');p.archivedAt=stamp.createdAt;result=p.id;
 }else throw Error('Operación no permitida.');
 o.audit.push({id:crypto.randomUUID(),requestId,action,result,actor,at:stamp.createdAt});
 return result;
}
// Shared work planning: explicit allowlists, no payroll fields or private notes.
const teamActions=['teamActivity','teamActivityArchive','teamIndicator','teamIndicatorArchive','teamShiftRequest','teamShiftOffer','teamShiftDecision','teamShiftWithdraw'];
function teamWeek(v){const d=v||superNow().slice(0,10);opsDate(d);return superPeriod('Semanal',d).start}
function teamStaff(s){const safe={...s,staff:s.staff||[],shifts:s.shifts||[],records:s.records||[]};return activeStaffDirectory(safe).map(p=>p.name).filter(Boolean).sort((a,b)=>a.localeCompare(b,'es'))}
function teamIdentity(s,actor){
 if(actor?.role==='Administración')return {name:'Administración',person:'',admin:true};
 const a=(s.operations?.access||[]).find(x=>x.active&&x.email===actor?.email),name=a?.name||'Colaborador',position=a?.position||'',staff=teamStaff(s);
 if(a&&Object.hasOwn(a,'staffName'))return {name,position,person:staff.find(p=>rosterSamePerson(s,p,a.staffName))||'',admin:false};
 // The existing authorized accounts use full names and the roster uses short names.
 const n=normalized(name),alias=normalized(s.renaraPrivate?.rosterAliases?.[n]||n);
 const matches=staff.filter(p=>normalized(p)===alias||n.startsWith(normalized(p)+' '));
 return {name,position,person:matches.length===1?matches[0]:'',admin:false};
}
function teamRosterState(s,days){
 const copy={...s,staff:s.staff||[],records:s.records||[],shifts:[...(s.shifts||[])]};
 for(const m of new Set(days.map(d=>d.slice(0,7))))extendRecurring(copy,m);
 return copy;
}
function teamShiftRows(s,day,slot){return rosterRows(s,day,slot).filter(sh=>nightCover(sh))}
function teamSafeShift(s,sh){
 return {person:rosterWorker(s,sh.person)?.name||sh.person,entry:sh.entry||(sh.slot==='Noche'?'19:00':''),exit:sh.exit||(sh.slot==='Noche'?'07:00':''),status:attendanceStatus(sh)==='Programada'?'Programada':'Asistió'};
}
function teamIndicatorMonth(value){
 if(value==null||value==='')return superNow().slice(0,7);
 requireValue(typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value),'Selecciona un mes válido.');
 return value;
}
function teamView(s,actor,week,indicatorMonth){
 const start=teamWeek(week),end=superDateAdd(start,6),days=Array.from({length:7},(_,i)=>superDateAdd(start,i)),source=teamRosterState(s,days),o=s.operations||{},me=teamIdentity(s,actor),staff=teamStaff(s);
 const calendar=days.map(day=>{
  const events=(s.events||birthdaySeed).filter(e=>!e.hidden&&!e.deleted&&eventDate(e,+day.slice(0,4))===day).map(e=>({title:e.title,kind:e.kind}));
  const holiday=holidays(+day.slice(0,4))[day];if(holiday&&!events.some(e=>e.title===holiday))events.push({title:holiday,kind:'Festivo'});
  return {date:day,day:teamShiftRows(source,day,'Día').map(sh=>teamSafeShift(source,sh)),night:teamShiftRows(source,day,'Noche').map(sh=>teamSafeShift(source,sh)),events};
 });
 const owns=x=>me.admin||x.owner===actor?.id;
 const activity=(o.teamActivities||[]).filter(x=>!x.archived&&x.date>=start&&x.date<=end).map(x=>({id:x.id,title:x.title,date:x.date,start:x.start,end:x.end,person:x.person,note:x.note,objective:x.objective||'',photos:(x.photos||[]).map(({id,filename,at,bytes,contentType})=>({id,filename,at,bytes,contentType})),status:x.status,editable:owns(x)||!!me.person&&rosterSamePerson(s,me.person,x.person),canArchive:owns(x)}));
 const month=teamIndicatorMonth(indicatorMonth);
 const evaluator=x=>{
  if(x.evaluator)return x.evaluator;
  if(x.owner===actor?.id)return me.name;
  const log=(o.audit||[]).find(a=>a.action==='teamIndicator'&&a.result===x.id&&a.actor?.id===x.owner);
  if(log?.actor?.role==='Administración')return 'Administración';
  return (o.access||[]).find(a=>a.email===log?.actor?.email)?.name||'Registro anterior';
 };
 const indicators=(o.teamIndicators||[]).filter(x=>!x.archived&&(indicatorMonth?x.date?.slice(0,7)===month:x.date>=start&&x.date<=end)).map(x=>({id:x.id,date:x.date,person:x.person,title:x.title,unit:x.unit,target:x.target,actual:x.actual,direction:x.direction,note:x.note,evaluator:evaluator(x),editable:owns(x),canArchive:owns(x)}));
 const requests=(o.teamShiftRequests||[]).filter(r=>['Pendiente','Ofrecida'].includes(r.status)||r.date>=superDateAdd(start,-30)).map(r=>({id:r.id,type:r.type,date:r.date,slot:r.slot,person:r.person,proposed:r.proposed,reason:r.reason,status:r.status,offers:r.offers||[],approvedPerson:r.approvedPerson||'',decision:r.decision||'',own:owns(r),canOffer:!me.admin&&!!me.person&&!rosterSamePerson(s,me.person,r.person)&&r.type==='Cobertura'&&['Pendiente','Ofrecida'].includes(r.status)&&(!r.proposed||rosterSamePerson(s,r.proposed,me.person))&&!r.offers?.some(p=>rosterSamePerson(s,p,me.person))&&r.date>=superNow().slice(0,10)}));
 return {me,staff,week:start,end,calendar,activities:activity,indicators,indicatorMonth:month,requests};
}
function teamApply(s,action,d,actor,id,stamp){
 const o=opsData(s),me=teamIdentity(s,actor),admin=me.admin,staff=teamStaff(s),today=superNow().slice(0,10);
 const personNamed=v=>{const p=staff.find(x=>rosterSamePerson(s,x,v));requireValue(p,'Selecciona un colaborador activo.');return p};
 const owner=x=>admin||x.owner===actor.id,assigned=x=>me.person&&rosterSamePerson(s,x.person,me.person);
 const get=(arr,id)=>{const x=arr.find(r=>r.id===id);requireValue(x,'Registro no encontrado.');return x};
 const taskPerson=()=>admin?(d.person==='Administración'?'Administración':personNamed(d.person)):(me.person||me.name);
 const time=(v,optional=false)=>{if(!v&&optional)return '';requireValue(/^([01]\d|2[0-3]):[0-5]\d$/.test(v||''),'Revisa la hora.');return v};
 if(action==='teamActivity'||action==='teamIndicator'){
  const arr=action==='teamActivity'?(o.teamActivities??=[]):(o.teamIndicators??=[]),old=d.id?get(arr,d.id):null;
  requireValue(!old||!old.archived&&(owner(old)||(action==='teamActivity'&&assigned(old))),action==='teamIndicator'?'Solo quien registró el indicador o Administración puede editarlo.':'No puedes editar esta ficha.');
  const date=opsDate(d.date),person=action==='teamIndicator'?(d.person===old?.person&&old?old.person:d.person==='Administración'?'Administración':personNamed(d.person)):(old&&!owner(old)?old.person:taskPerson()),title=opsRequireText(d.title,action==='teamActivity'?'Escribe la actividad.':'Escribe el indicador.',180);
  let values={title,date,person,note:opsText(d.note,500)};
  if(action==='teamActivity'){
   const start=time(d.start,true),end=time(d.end,true);requireValue(!end||start&&end>=start,'La hora final debe ser posterior al inicio.');
   requireValue(['Pendiente','En curso','Completada'].includes(d.status),'Selecciona el estado.');
   Object.assign(values,{start,end,status:d.status,objective:d.objective===undefined?(old?.objective||''):opsText(d.objective,500)});
  }else{
   requireValue(date<=today||old?.date===date,'La fecha de observación no puede ser futura.');
   const target=opsNumber(d.target,'Indica cuánto se esperaba (meta numérica).',{zero:true}),actual=opsNumber(d.actual,'Indica cuánto sucedió realmente (resultado numérico).',{optional:!!old&&old.actual==null,zero:true});
   const unit=opsRequireText(d.unit,'Indica cómo se mide el indicador.',40);
   if(['%','porcentaje'].includes(normalized(unit)))requireValue(target<=100&&(actual==null||actual<=100),'El porcentaje debe estar entre 0 y 100.');
   if(!old)values.note=opsRequireText(d.note,'Describe el hecho observado y un reconocimiento o una sugerencia concreta.',500);
   requireValue(['Al menos','Como máximo'].includes(d.direction),'Selecciona el criterio de cumplimiento.');
   Object.assign(values,{unit,target,actual,direction:d.direction});
   if(!old)values.evaluator=me.name;
  }
  if(old){Object.assign(old,values,{updatedAt:stamp.createdAt});return old.id}
  arr.push({id,...values,owner:actor.id,createdAt:stamp.createdAt});return id;
 }
 if(action==='teamActivityArchive'||action==='teamIndicatorArchive'){
  const arr=action==='teamActivityArchive'?(o.teamActivities||[]):(o.teamIndicators||[]),x=get(arr,d.id);requireValue(owner(x)&&!x.archived,'No puedes retirar esta ficha.');x.archived=true;x.archivedAt=stamp.createdAt;return x.id;
 }
 const arr=o.teamShiftRequests??=[];
 if(action==='teamShiftRequest'){
  const person=admin?personNamed(d.person):personNamed(me.person);
  const day=opsDate(d.date),slot=d.slot;requireValue(day>=today,'Solicita turnos de hoy en adelante.');requireValue(['Día','Noche'].includes(slot)&&['Guardia','Cobertura'].includes(d.type),'Selecciona el tipo y turno.');
  const roster=teamRosterState(s,[day]),rows=teamShiftRows(roster,day,slot),own=rows.find(x=>rosterSamePerson(s,person,x.person));
  if(d.type==='Cobertura')requireValue(own&&attendanceStatus(own)==='Programada','Solo puedes solicitar cobertura de un turno tuyo pendiente de confirmar.');
  else requireValue(!own,'Ya estás programado en ese turno.');
  const proposed=d.type==='Cobertura'&&d.proposed?personNamed(d.proposed):'';requireValue(!proposed||!rosterSamePerson(s,proposed,person),'Selecciona a otra persona.');
  requireValue(!arr.some(x=>x.date===day&&x.slot===slot&&rosterSamePerson(s,x.person,person)&&['Pendiente','Ofrecida'].includes(x.status)),'Ya existe una solicitud pendiente para ese turno.');
  arr.push({id,type:d.type,date:day,slot,person,proposed,reason:opsText(d.reason,300),status:'Pendiente',offers:[],owner:actor.id,createdAt:stamp.createdAt});return id;
 }
 const r=get(arr,d.id);requireValue(['Pendiente','Ofrecida'].includes(r.status),'La solicitud ya fue resuelta.');
 if(action==='teamShiftWithdraw'){requireValue(owner(r),'Solo la persona solicitante o administración puede cancelar.');r.status='Cancelada';return r.id}
 if(action==='teamShiftOffer'){
  requireValue(!admin&&r.type==='Cobertura'&&r.date>=today,'Esta cobertura no está disponible.');const p=personNamed(me.person);
  requireValue(!rosterSamePerson(s,p,r.person)&&(!r.proposed||rosterSamePerson(s,p,r.proposed)),'Esta solicitud está dirigida a otra persona.');
  const rows=teamShiftRows(teamRosterState(s,[r.date]),r.date,r.slot);requireValue(!rows.some(x=>rosterSamePerson(s,p,x.person)),'Ya tienes ese turno asignado.');
  requireValue(!r.offers.some(n=>rosterSamePerson(s,n,p)),'Ya ofreciste cubrir este turno.');r.offers.push(p);r.status='Ofrecida';return r.id;
 }
 requireValue(action==='teamShiftDecision'&&admin,'Solo administración puede autorizar cambios de programación.');
 requireValue(['Aprobada','Rechazada'].includes(d.status),'Selecciona una decisión.');const decision=opsText(d.note,300);
 if(d.status==='Aprobada'){
  requireValue(r.date>=today,'La fecha ya pasó. Revisa la asistencia en Nómina y guardias.');
  const target=personNamed(r.type==='Guardia'?r.person:d.person),source=teamRosterState(s,[r.date]),rows=rosterRows(source,r.date,r.slot),occupied=rows.filter(nightCover);
  const previous=r.type==='Cobertura'?occupied.find(x=>rosterSamePerson(s,x.person,r.person)):null;
  requireValue(r.type!=='Cobertura'||previous&&attendanceStatus(previous)==='Programada'&&!calendarLinkedPaid(source,previous)&&!settlementForDay(source,previous),'La guardia original cambió o tiene pagos vinculados. Revísala en Nómina y guardias.');
  requireValue(!rows.some(x=>rosterSamePerson(s,x.person,target)),'La persona elegida ya tiene un registro en ese turno. Revisa el calendario.');
  requireValue(r.slot!=='Noche'||occupied.filter(x=>x!==previous).length===0,'Ya hay una persona programada para esa noche. Revisa primero el calendario.');
  const p=rosterWorker(s,target);requireValue(p&&!p.archived&&p.active!==false,'Configura primero la ficha del colaborador en Personal y horarios.');
  // Approval only alters the planned assignment using the existing payroll guardrails.
  const working=structuredClone(s);extendRecurring(working,r.date.slice(0,7));
  const shiftMode=r.slot==='Día'&&employment(p).mode==='Sueldo fijo'?'Quincenal':'Por día o guardia';
  const amount=r.slot==='Noche'?Number(p.rate||(employment(p).mode==='Pago por guardia realizada'?employment(p).rate:0)||0):shiftMode==='Quincenal'?0:Number(p.daily||employment(p).rate||0);
  requireValue(!settlementForDay(source,{person:target,date:r.date,slot:r.slot,payMode:shiftMode}), 'El periodo de la persona elegida ya está liquidado. Revisa la programación en Nómina y guardias.');
  const changes=[];if(previous)changes.push({id:previous.id,person:previous.person,date:r.date,slot:r.slot,remove:true});
  changes.push({person:target,date:r.date,slot:r.slot,attendance:'Programada',payMode:shiftMode,participation:r.type==='Cobertura'?'Suplente':'Eventual',dailyAmount:amount,entry:previous?.entry||(r.slot==='Noche'?'19:00':''),exit:previous?.exit||(r.slot==='Noche'?'07:00':''),affects:false,impact:0,note:'Solicitud de equipo autorizada'});
  rosterAction(working,'rosterSave',{requestId:'team-'+r.id,date:r.date,slot:r.slot,attendanceV4:true,rows:changes,reason:'Solicitud de equipo autorizada'},actor.email);
  // rosterSave replaces the state; keep only the roster changes plus our request update.
  Object.assign(s,working);const saved=s.operations.teamShiftRequests.find(x=>x.id===r.id);saved.approvedPerson=target;saved.status=d.status;saved.decision=decision;saved.decidedAt=stamp.createdAt;return saved.id;
 }
 r.status=d.status;r.decision=decision;r.decidedAt=stamp.createdAt;return r.id;
}
