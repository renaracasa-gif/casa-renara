// Read-only estimates from existing records. Planning never adjusts physical counts or the ledger.
const foodSlots=[['breakfast','Desayuno'],['lunch','Comida'],['dinner','Cena'],['snacks','Colaciones']];
const foodIngredients={
 avena:['Avena','kg',/^(avena)(\b|$)/],leche:['Leche','L',/^leche(\b|$)/],platano:['Plátano','kg',/^(platano|banana)(\b|$)/],
 huevo:['Huevo','pza',/^huevos?(\b|$)/],tortilla:['Tortilla de maíz','kg',/^tortillas?(\b|$)/],jitomate:['Jitomate','kg',/^(jitomate|tomate rojo)(\b|$)/],
 frijol:['Frijol','kg',/^frijoles?(\b|$)/],arroz:['Arroz','kg',/^arroz(\b|$)/],pollo:['Pollo','kg',/^(pollo|pechuga de pollo|muslo de pollo)(\b|$)/],
 zanahoria:['Zanahoria','kg',/^zanahorias?(\b|$)/],calabaza:['Calabacita','kg',/^(calabacita|calabacin|calabaza italiana)s?(\b|$)/],
 papa:['Papa','kg',/^papas?(\b|$)/],lenteja:['Lenteja','kg',/^lentejas?(\b|$)/],pescado:['Pescado','kg',/^(pescado|filete de pescado|tilapia|merluza)(\b|$)/],
 pasta:['Pasta','kg',/^(pasta|espagueti|fideo)(\b|$)/],queso:['Queso fresco','kg',/^(queso fresco|queso panela|queso blanco)(\b|$)/],
 pan:['Pan integral','pza',/^(pan integral|pan de caja|pan blanco)(\b|$)/],manzana:['Manzana','kg',/^manzanas?(\b|$)/],
 yogurt:['Yogur natural','kg',/^(yogur|yogurt|yoghurt)(\b|$)/],papaya:['Papaya','kg',/^papayas?(\b|$)/],
 atun:['Atún','pza',/^atun(\b|$)/],res:['Carne de res','kg',/^(carne de res|res|bistec de res)(\b|$)/],chayote:['Chayote','kg',/^chayotes?(\b|$)/],
 aceite:['Aceite','L',/^aceite(\b|$)/],cebolla:['Cebolla','kg',/^cebollas?(\b|$)/],naranja:['Naranja','kg',/^naranjas?(\b|$)/]
};
// Amounts are editable kitchen-planning references per diner, not prescribed portions or diets.
const foodRecipes={
 breakfast:[
 ['Avena con leche y plátano',{avena:.05,leche:.22,platano:.12}],['Huevos con jitomate y tortilla',{huevo:2,jitomate:.08,tortilla:.06,aceite:.008}],['Frijoles con huevo y tortilla',{frijol:.05,huevo:1,tortilla:.06,aceite:.005}],['Yogur con avena y papaya',{yogurt:.18,avena:.045,papaya:.12}],['Quesadillas de queso fresco y jitomate',{queso:.07,tortilla:.08,jitomate:.07}],['Avena con manzana y leche',{avena:.05,manzana:.12,leche:.22}],['Huevos con calabacita y frijoles',{huevo:2,calabaza:.1,frijol:.045,aceite:.008}]],
 lunch:[
 ['Pollo con arroz y zanahoria',{pollo:.15,arroz:.06,zanahoria:.12,aceite:.01}],['Lentejas guisadas con papa, zanahoria y tortilla',{lenteja:.075,papa:.12,zanahoria:.1,tortilla:.05,aceite:.008}],['Pescado con papa y calabacita',{pescado:.15,papa:.15,calabaza:.13,aceite:.01}],['Res guisada con arroz y chayote',{res:.14,arroz:.06,chayote:.15,aceite:.01}],['Pollo en salsa de jitomate con pasta y verduras',{pollo:.15,jitomate:.09,pasta:.065,zanahoria:.1,aceite:.01}],['Frijoles guisados con queso, arroz y calabacita',{frijol:.075,queso:.06,arroz:.055,calabaza:.12,aceite:.008}],['Pescado con arroz y chayote',{pescado:.15,arroz:.06,chayote:.14,aceite:.01}],['Pollo con papa y zanahoria',{pollo:.15,papa:.16,zanahoria:.12,aceite:.01}]],
 dinner:[
 ['Sopa de verduras con pollo y tortilla',{pollo:.10,zanahoria:.1,calabaza:.1,tortilla:.06}],['Quesadillas con frijoles y jitomate',{queso:.07,tortilla:.08,frijol:.04,jitomate:.08}],['Sopa de lentejas con zanahoria y papa',{lenteja:.06,zanahoria:.09,papa:.12,aceite:.006}],['Huevos con calabacita y tortilla',{huevo:2,calabaza:.12,tortilla:.06,aceite:.008}],['Arroz con pollo y chayote',{arroz:.055,pollo:.11,chayote:.12,aceite:.008}],['Pasta con atún y jitomate',{pasta:.06,atun:1,jitomate:.10,aceite:.008}],['Frijoles con queso y tortilla',{frijol:.06,queso:.06,tortilla:.06}]],
 snacks:[
 ['Manzana y yogur natural',{manzana:.14,yogurt:.12}],['Papaya y leche',{papaya:.15,leche:.18}],['Plátano y yogur natural',{platano:.13,yogurt:.12}],['Naranja y queso fresco',{naranja:.16,queso:.04}],['Manzana y leche',{manzana:.14,leche:.18}]]
};
const foodKey=(n,u)=>normalized(n).replace(/\s+/g,' ')+'|'+u;
const foodRound=(q,u)=>Math.ceil(Math.max(0,q)*(u==='pza'?1:100)-1e-8)/(u==='pza'?1:100);
function foodDestination(v){const t=normalized(v);if(/mercado|tianguis|central de abastos|verduler|fruter|carnicer|polleria|pescader/.test(t))return 'Mercado';if(/super|walmart|bodega|aurrera|soriana|chedraui|costco|sam.s|chedraui|la comer|city market/.test(t))return 'Súper';return ''}
function foodDefaultDestination(row){return row.category===superCategories[0]&&/^(manzana|platano|banana|papaya|naranja|jitomate|tomate|zanahoria|calab|papa\b|chayote|cebolla|pollo|pechuga|muslo|pescado|filete|tilapia|merluza|carne|res\b|bistec|ejote|lechuga|aguacate|pepino|limon|mango|fresa|pera\b|verdura|fruta|brocoli|cilantro|espinaca|acelga|chile|apio|ajo|col\b|sandia|melon|pina|mandarina|guayaba|champinon|nopal)/.test(normalized(row.name))?'Mercado':'Súper'}
function foodOptions(s,d){const days=Number(d.days),start=opsDate(d.start||superNow().slice(0,10)),people=Number(d.people??Math.max(1,opsResidents(s).length));requireValue([7,15,30].includes(days),'Elige un periodo de 7, 15 o 30 días.');requireValue(Number.isInteger(people)&&people>=1&&people<=100,'Indica de 1 a 100 comensales.');return {days,start,people}}
function foodPlan(s,d,asOf=superNow()){
 const {days,start,people}=foodOptions(s,d),end=superDateAdd(start,days-1),o=s.operations||{},rows=new Map(),purchases=superPurchasesFor(s,null,asOf),lists=(s.shoppingLists||[]).filter(l=>!l.template),last={Súper:null,Mercado:null},warnings=[];
 const catalog=(s.superProducts||[]).filter(p=>!['Material de enfermería','Mobiliario y equipamiento'].includes(p.category));
 const touch=(name,unit,category=superCategories[0],productId='')=>{category=category==='Alimentos'?superCategories[0]:superCategories.includes(category)?category:'Otros';const key=foodKey(name,unit);if(!rows.has(key))rows.set(key,{key,name,unit,category,productId,pantry:null,requests:[],purchase:null,rate:null,referenceRate:null,estimatedStock:null,need:0,allocated:0,open:0,openUnknown:false,source:[],relevant:false});const r=rows.get(key);if(productId)r.productId=productId;return r};
 for(const p of catalog){if(!opsPantryUnits.includes(p.unit))continue;const r=touch(p.name,p.unit,p.category,p.id),stats=superStats(s,p,asOf);r.purchase=stats.rows.at(-1)||null;r.rate=stats.rate;r.estimatedStock=stats.stock;r.relevant=!!r.purchase&&r.category===superCategories[0]}
 for(const p of (o.pantry||[]).filter(p=>!p.archived&&p.at<=asOf)){
  const link=opsPantryLink(s,p),r=touch(link?.name||p.name,p.unit,superCategories[0],link?.id||'');r.pantry=p;r.relevant=true;
  // Count differences + actual intervening purchases; never infer after an unrecorded positive adjustment.
  const prev=(p.history||[]).filter(h=>h.at<p.at&&superDays(h.at,p.at)>=1).sort((a,b)=>b.at.localeCompare(a.at))[0];
  if(prev&&(!p.lastReceiptAt||p.lastReceiptAt!==p.updatedAt)){const incoming=r.productId?purchases.filter(x=>x.productId===r.productId&&x.at>prev.at&&x.at<=p.at).reduce((n,x)=>n+x.quantity,0):0,used=prev.quantity+incoming-p.quantity;if(used>0)r.rate=used/superDays(prev.at,p.at)}
 }
 for(const req of (o.requests||[]).filter(r=>opsRequestOpen(r)&&!r.listId&&!opsIsPharmacy(r)&&['Solicitud','Por agotarse','Agotado'].includes(r.type))){
  const u=superUnit(req.unit),same=catalog.find(p=>normalized(p.name)===normalized(req.product));const p=catalog.find(p=>p.id===req.productId)||(same?.unit===u?.[0]?same:null);if(!u){warnings.push('Revisar unidad de solicitud: '+req.product+' ('+req.unit+').');continue}
  if(!p&&same){warnings.push('Revisar presentación de '+req.product+': '+req.unit+' no coincide con '+same.unit+'.');continue}
  const linked=(o.pantry||[]).find(p=>!p.archived&&p.id===req.pantryId),name=p?.name||linked?.name||req.product,unit=p?.unit||linked?.unit||u[0];
  if(unit!==u[0]){warnings.push('Revisar unidad incompatible de '+name+'.');continue}
  const cat=p?.category||({Alimentos:superCategories[0],Limpieza:'Limpieza',Otros:'Otros'})[req.category]||'Otros';
  const alias=Object.values(foodIngredients).find(([,u,re])=>u===unit&&re.test(normalized(name)));const matches=alias?[...rows.values()].filter(x=>x.pantry&&x.unit===unit&&alias[2].test(normalized(x.name))):[];const r=(!p?.id&&cat===superCategories[0]&&matches.length===1?matches[0]:touch(name,unit,cat,p?.id||''));r.requests.push({id:req.id,status:req.status,type:req.type,quantity:req.quantity==null?null:req.quantity*u[1]});r.relevant=true;
 }
 for(const p of purchases){const l=lists.find(l=>l.id===p.listId),site=foodDestination(l?.store||'')||foodDestination(l?.name||'')||foodDestination(p.store);if(site&&(!last[site]||p.at>last[site].at))last[site]={at:p.at,source:'Adquisición registrada'};}
 for(const l of lists){
  const planned=l.planned||l.week;if(!planned)continue;
  const site=foodDestination(l.store)||foodDestination(l.name);
  if(site&&planned<=asOf.slice(0,10)&&(Number.isFinite(l.reportedTotal)||l.items?.some(i=>i.bought))&&(!last[site]||planned+'T00:00'>last[site].at))last[site]={at:planned+'T00:00',source:'Lista con compra registrada'};
  for(const i of l.items||[]){const u=superUnit(i.unit);if(!u)continue;const p=catalog.find(p=>p.id===i.productId),r=touch(p?.name||i.name,p?.unit||u[0],p?.category||i.category,p?.id||'');if(i.bought){const duration=Number(l.plannedDays);if(Number.isFinite(i.quantity)&&i.quantity>0&&duration>=1&&duration<=60&&planned<=asOf.slice(0,10)&&(!r.referenceAt||planned>=r.referenceAt)){r.referenceAt=planned;r.referenceRate=i.quantity*u[1]/duration;r.relevant=r.category===superCategories[0]||r.relevant;}if(site&&(!r.lastChannelAt||planned>=r.lastChannelAt)){r.lastChannel=site;r.lastChannelAt=planned}continue}
   // Only pending lists within the planning interval or recently overdue are considered; never as physical stock.
   if(planned>=superDateAdd(start,-15)&&planned<=end){if(Number.isFinite(i.quantity))r.open+=i.quantity*u[1];else r.openUnknown=true}
  }
 }
 for(const r of rows.values()){if(r.pantry){const p=r.pantry;const elapsed=Math.max(0,superDays(p.at,asOf));const incoming=r.productId?purchases.filter(x=>x.productId===r.productId&&x.at>p.at).reduce((n,x)=>n+x.quantity,0):0;r.stock=r.rate!=null?Math.max(0,p.quantity+incoming-r.rate*elapsed):p.quantity;r.stockBasis=r.rate!=null&&elapsed>=1?'Conteo físico proyectado':'Último conteo físico';r.stale=elapsed>=7;r.count=p.quantity;r.countAt=p.at;r.minimum=p.minimum;r.incoming=incoming;}else{r.stock=r.estimatedStock;r.stockBasis=r.stock==null?'Sin conteo':'Estimación de compras';r.minimum=0;r.count=null;r.countAt=null}}
 const present=(key)=>{const [name,unit,pattern]=foodIngredients[key];const options=[...rows.values()].filter(r=>r.category===superCategories[0]&&r.unit===unit&&pattern.test(normalized(r.name))).sort((a,b)=>(!!b.pantry-!!a.pantry)||((b.stock||0)-(a.stock||0))||a.name.localeCompare(b.name));if(options.length)return options[0];const conflict=[...catalog,...(o.pantry||[]).filter(p=>!p.archived)].find(p=>pattern.test(normalized(p.name))&&p.unit!==unit);if(conflict){warnings.push('Revisar presentación de '+name+': el catálogo usa '+conflict.unit+', el menú requiere '+unit+'.');return null}const r=touch(name,unit);r.stock=null;r.minimum=0;r.count=null;r.countAt=null;r.stockBasis='Sin conteo';return r;};
 const ingredients=Object.fromEntries(Object.keys(foodIngredients).map(k=>[k,present(k)])),usedRecipes=new Map(),menu=[],custom=[];
 const choose=(slot,existing,date)=>{
  const recipes=foodRecipes[slot];let choice=existing?recipes.find(x=>x[0]===existing):null;
  if(existing&&!choice){custom.push(date+' · '+foodSlots.find(x=>x[0]===slot)[1]);return {text:existing,existing:true,ingredients:[]}}
  if(!choice)choice=recipes.slice().sort((a,b)=>score(b)-score(a)||a[0].localeCompare(b[0]))[0];
  function score(recipe){let coverage=0,total=0;for(const [key,q] of Object.entries(recipe[1])){const r=ingredients[key],qty=q*people;coverage+=r?Math.min(1,Math.max(0,(r.stock??0)-r.allocated)/qty):0;total++}return coverage/total-(usedRecipes.get(recipe[0])||0)*.24}
  usedRecipes.set(choice[0],(usedRecipes.get(choice[0])||0)+1);
  const details=[];for(const [key,q] of Object.entries(choice[1])){const r=ingredients[key],qty=foodRound(q*people,foodIngredients[key][1]);if(!r){details.push({name:foodIngredients[key][0],quantity:qty,unit:foodIngredients[key][1],available:null,review:true});continue}
   const avail=r.stock==null?null:Math.max(0,r.stock-r.allocated);r.need+=qty;r.allocated+=qty;r.relevant=true;details.push({name:r.name,quantity:qty,unit:r.unit,available:avail});}
  return {text:choice[0],existing:!!existing,ingredients:details};
 };
 for(let i=0;i<days;i++){const date=superDateAdd(start,i),old=(o.menus||[]).flatMap(m=>m.days||[]).find(x=>x.date===date),day={date};for(const [slot] of foodSlots)day[slot]=choose(slot,old?.[slot],date);menu.push(day)}
 const result=[...rows.values()].filter(r=>r.relevant).map(r=>{
  const requested=r.requests.filter(x=>x.quantity!=null).reduce((n,x)=>Math.max(n,x.quantity),0),unknownRequest=r.requests.some(x=>x.quantity==null),count=r.pantry?r.pantry.quantity:null,at=r.pantry?.at||null;
  const min=r.minimum||0,stock=r.stock??null,rateNeed=(r.rate??r.referenceRate)==null?null:(r.rate??r.referenceRate)*days,need=Math.max(r.need||0,rateNeed||0,min),target=stock==null?need:Math.max(0,need-stock);
  let qty=foodRound(Math.max(target,requested)-r.open,r.unit),reason=[];
  if(r.need)reason.push('Ingredientes de menú');if(r.rate!=null)reason.push('Consumo observado');else if(r.referenceRate!=null)reason.push('Compra histórica / duración prevista');if(r.pantry&&count<=min)reason.push('Reposición de despensa');if(r.requests.length)reason.push('Solicitud / aviso');if(r.open||r.openUnknown)reason.push('Lista pendiente');
  const suggested=qty>0?qty:(!r.openUnknown&&(unknownRequest&&!r.open||r.pantry&&count<=min&&rateNeed===null&&!r.need&&!r.open)?null:0);
  const destination=foodDestination(r.purchase?.store)||r.lastChannel||foodDefaultDestination(r);
  return {key:r.key,name:r.name,unit:r.unit,category:r.category,productId:r.productId,destination,count,countAt:at,minimum:min,stock,stockBasis:r.stockBasis,stale:!!r.stale,menuNeed:foodRound(r.need,r.unit),rate:r.rate,referenceRate:r.referenceRate,requested:requested||null,unknownRequest,requests:r.requests,open:foodRound(r.open,r.unit),openUnknown:r.openUnknown,quantity:suggested,reason:reason.join(' · '),review:stock==null||!!r.stale||unknownRequest||r.openUnknown||!!r.incoming||r.rate==null&&r.referenceRate!=null};
 }).sort((a,b)=>a.destination.localeCompare(b.destination)||a.name.localeCompare(b.name,'es'));
 const schedule={};for(const [place,interval] of [['Súper',15],['Mercado',7]])schedule[place]={interval,next:last[place]?superDateAdd(last[place].at.slice(0,10),interval):null};
 return {days,start,end,people,menu,custom,rows:result,last,schedule,warnings:[...new Set(warnings)]};
}
function foodSaveMenu(s,d,actor,stamp){
 const {days,start}=foodOptions(s,d);requireValue(Array.isArray(d.menu)&&d.menu.length===days,'Revisa los días del menú.');
 const o=opsData(s),menu=o.menus??=[];let result='';
 for(let i=0;i<days;i++){const day=superDateAdd(start,i),week=superPeriod('Semanal',day).start,values=d.menu[i];requireValue(values?.date===day,'Las fechas del menú no coinciden.');let m=menu.find(x=>x.week===week);
  if(!m){m={id:crypto.randomUUID(),week,days:Array.from({length:7},(_,j)=>({date:superDateAdd(week,j),breakfast:'',lunch:'',dinner:'',snacks:''})),note:'',...stamp};menu.push(m)}
  const old=m.days.find(x=>x.date===day);requireValue(old,'No se encontró el día del menú.');for(const [slot] of foodSlots)if(values[slot]!==undefined)old[slot]=opsText(values[slot],300);m.updatedAt=stamp.createdAt;m.updatedBy=actor.email;result=m.id;
 }return result;
}
function foodSaveLists(s,d,actor,requestId){
 const plan=foodPlan(s,d);requireValue(Array.isArray(d.items)&&d.items.length>0&&d.items.length<=200,'Selecciona de 1 a 200 productos.');const selected=new Set(),groups={Súper:[],Mercado:[]},links={Súper:[],Mercado:[]};
 for(const i of d.items){const r=plan.rows.find(x=>x.key===i.key);requireValue(r&&!selected.has(i.key)&&['Súper','Mercado'].includes(i.destination),'Producto o destino inválido.');selected.add(i.key);
  const q=i.quantity===null?null:opsNumber(i.quantity,'Indica cantidad positiva o por confirmar.');requireValue(q===null||(r.unit==='pza'?Number.isInteger(q):Math.abs(q*100-Math.round(q*100))<1e-6),'Usa piezas enteras o hasta dos decimales en kg y L.');
  groups[i.destination].push({name:r.name,productId:r.productId||undefined,category:r.category,unit:r.unit,quantity:q,price:null,store:i.destination,note:r.reason||'Planeación de compras',bought:false});
  links[i.destination].push(...r.requests.map(x=>x.id));
 }
 const result={};
 for(const dest of ['Súper','Mercado'])if(groups[dest].length){
  const interval=dest==='Mercado'?7:15,batches=Array.from({length:Math.ceil(plan.days/interval)},(_,i)=>({date:superDateAdd(plan.start,i*interval),items:[]}));
  for(const item of groups[dest]){
   const r=plan.rows.find(x=>foodKey(item.name,item.unit)===x.key),scale=item.unit==='pza'?1:100;
   if(item.quantity===null){batches[0].items.push(item);continue}
   let remaining=Math.round(item.quantity*scale);
   for(let i=0;i<batches.length&&remaining>0;i++){const remainingDays=plan.days-i*interval,span=Math.min(interval,remainingDays);
    const urgent=i===0?Math.min(remaining,Math.ceil(Math.max(r?.requested||0,r?.count!=null?Math.max(0,r.minimum-r.count):0)*scale)):0;
    const part=i===batches.length-1?remaining:Math.min(remaining,Math.max(urgent,Math.ceil(remaining*span/remainingDays)));
    if(part){batches[i].items.push({...item,quantity:part/scale});remaining-=part}
   }
  }
  result[dest]=[];
  for(const [i,b] of batches.entries())if(b.items.length){const lid=superAction(s,'superListSave',{requestId:'food-'+requestId+'-'+dest+'-'+i,name:dest+' · '+plan.days+' días · '+b.date+(batches.length>1?' · tanda '+(i+1):''),planned:b.date,store:dest,items:b.items,template:false,note:'Propuesta revisada de despensa, solicitudes, historial y menú. Cantidades distribuidas por tandas de '+interval+' días; confirmar existencias antes de comprar. No es una compra realizada ni un gasto.'},actor.email);result[dest].push(lid);
   for(const r of (s.operations?.requests||[]))if(links[dest].includes(r.id)&&r.status==='Aprobada'&&!r.listId&&b.items.some(it=>foodKey(it.name,it.unit)===plan.rows.find(pr=>pr.requests.some(rq=>rq.id===r.id))?.key))r.listId=lid;
  }
 }
 return result;
}
