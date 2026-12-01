const HOUSE='Casa Renara';
const rubros=['Alimentos y supermercado','Mantenimiento y mejoras','Manualidades y actividades','Mobiliario y equipamiento','Limpieza e higiene','Farmacia e insumos clínicos','Servicios','Papelería','Compra mixta','Concepto por aclarar','Otros','Limpieza especializada'];
const legacy={'Alimentos y agua':rubros[0],'Actividades y celebraciones':rubros[2],'Equipamiento e instalaciones':rubros[3],Mixto:rubros[8],Generales:rubros[9]};
const explicit={};
function normalized(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()}
function suggest(text){const t=normalized(text),groups=[[0,/huevo|aceite|leche|tortilla|verdura|pechuga|fruta|garrafon|azucar|alimento|despensa|pollo|carne/],[1,/cemento|pintura|tornillo|ferreter|policarbonato|broca|taquete|sellador|tubo/],[2,/manualidad|halloween|actividad|limpiapipas|decoracion|cumplea/],[3,/sillon|cama|silla|camara|equipo|mesa|cafetera/],[4,/limpieza|jabon|cloro|mechudo|fibra/],[5,/termometro|cubrebocas|gasas|enfermer/],[6,/internet|fumigacion|electricidad/],[7,/papeleria/]];const hits=groups.filter(g=>g[1].test(t));return hits.length>1?rubros[8]:hits.length?rubros[hits[0][0]]:rubros[9]}
// A single expense taxonomy for the live ledger and historical purchase records.
const expenseCategoryAliases=new Map();
function expenseCategoryKey(value){return normalized(value).replace(/\s*[/／]\s*/g,' / ').replace(/\s+/g,' ')}
for(const [name,aliases] of [
 ['Farmacia e insumos clínicos',['Farmacia','Medicamentos e insumos','Medicamentos','Material de enfermería','Material de enfermería e insumos','Insumos clínicos','Insumos de enfermería','Farmacia e insumos','Farmacia e insumos de enfermería']],
 ['Otros',['Otro','Artículos generales / Otros','Artículos generales y otros','Artículos generales','Generales']],
 ['Mantenimiento y mejoras',['Reparaciones y mantenimiento','Mantenimiento y reparaciones','Construcción y mejoras','Construcción y mantenimiento','Mantenimiento, reparaciones y mejoras','Reparaciones, mantenimiento y mejoras']],
 ['Limpieza especializada',['Lavado de colchones','Lavado de colchones y limpieza especializada']],
 // Equivalent legacy catalogue descriptions, not a new financial classification.
 ['Alimentos y supermercado',['Comida y agua potable','Alimentos y agua']],
 ['Mobiliario y equipamiento',['Mobiliario y equipo']],
])for(const value of [name,...aliases])expenseCategoryAliases.set(expenseCategoryKey(value),name);
function canonicalExpenseCategory(value){const raw=String(value??'').trim();return expenseCategoryAliases.get(expenseCategoryKey(raw))||raw}
function category(r){
 const raw=String(r.category??'').trim(),canonical=canonicalExpenseCategory(raw);
 if(r.spendingType||r.lines?.length)return canonical||'Otros';
 // Retain the more specific historical ticket classifications before resolving aliases.
 if(expenseCategoryKey(raw)==='generales'||legacy[raw])return canonicalExpenseCategory(explicit[r.id]||legacy[raw]||canonical);
 if(rubros.includes(canonical)||expenseCategoryAliases.has(expenseCategoryKey(raw)))return canonical;
 return canonicalExpenseCategory(explicit[r.id]||raw||suggest(r.note));
}
function expenseLines(r){return r.lines?.length?r.lines.map(l=>({...l,category:canonicalExpenseCategory(l.category)||'Otros'})):[{concept:r.note||r.beneficiary||r.merchant||'Compra / gasto',category:category(r),amount:r.amount}]}

function productRows(r){if(r.products?.length)return r.products;const t=normalized(r.note);for(const [name,regex] of [['Tortilla',/^(?:\d+ kilos de )?tortillas(?: [\d.]+kg)?$/],['Aceite',/^compra de 3 litros de aceite$/],['Azúcar',/^azucar 2k$/],['Agua de garrafón',/^(?:\d+ )?garrafones(?: de agua)?$|^agua potable \d+ garrafones$/],['Huevo',/^dos conos de huevo$/],['Pollo',/^pollo$/],['Verdura',/^verdura$/],['Fruta',/^fruta$/],['Queso',/^queso(?: rancher0)?$/],['Harina',/^harina selecta/]])if(regex.test(t))return [{name,amount:r.amount}];return []}
function financialParticipants(s){return [...new Set([...(s.renaraPrivate?.contributors||[]),...(s.opening||[]).map(x=>x.person),...(s.records||[]).filter(x=>x.account==='Personal').map(x=>x.person),s.capital?.person].filter(Boolean))]}
function debtTotals(s,omit){const balances={};const add=(p,n)=>balances[p]=(balances[p]||0)+n;for(const n of financialParticipants(s))add(n,0);
 for(const x of s.opening||[]){if(x.status!=='Pendiente según registro')continue;const cents=Math.round(x.amount*100)*(x.type==='Reembolso histórico'?-1:1);add(x.person,cents);add(HOUSE,-cents)}
 for(const r of s.records){if(r.id===omit||r.voided)continue;let a,b;const cents=Math.round(r.amount*100);
 if(r.kind==='Gasto'&&r.account==='Personal'&&r.reimbursable!==false){a=r.person;b=HOUSE}
 else if(r.kind==='Préstamo'||r.kind==='Liquidación'){a=r.from;b=r.toPerson}
 else if(r.kind==='Reembolso'){a=HOUSE;b=r.person||s.records.find(x=>x.id===r.link)?.person}
 else continue;if(!a||!b||!cents)continue;add(a,cents);add(b,-cents)}return balances}
function proposals(s){const bs=Object.entries(debtTotals(s)),debt=bs.filter(x=>x[1]<0),credit=bs.filter(x=>x[1]>0);const out=[];for(const d of debt)for(const c of credit){const n=Math.min(-d[1],c[1]);if(n>0){out.push({from:d[0],toPerson:c[0],amount:n/100});d[1]+=n;c[1]-=n}}return out}
function delta(r,account){if(r.voided)return 0;if(r.kind==='Traslado')return ((r.to===account?1:0)-(r.account===account?1:0))*r.amount;if(r.account!==account)return 0;if(['Liquidación','Préstamo'].includes(r.kind))return (r.toPerson===HOUSE?1:r.from===HOUSE?-1:0)*r.amount;return (['Cobro','Recuperación al personal'].includes(r.kind)?1:-1)*(r.amount||0)}
