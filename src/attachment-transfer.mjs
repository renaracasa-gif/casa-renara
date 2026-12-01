// Administrator-only historical attachment transfer. No secrets or production IDs in this source.
const ORIGINAL_ORIGIN='https://casa-renara-administracion.fabled-swift-0604.chatgpt.site';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const maxFile=10_000_000;
function attachmentIds(state) {
  if (!Array.isArray(state?.records)) throw new Error('No se pudo consultar el registro.');
  return [...new Set(state.records.map(r=>r?.attachment?.id).filter(id=>typeof id==='string'&&uuid.test(id)))];
}
function makeArchiveCodec() {
  const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
  const magic=enc.encode('RENARA-ATTACHMENTS-1\n');
  const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const limit=10_000_000,totalLimit=150_000_000;
  const fail=m=>{throw new Error(m)};
  function type(bytes) {
    if(bytes[0]===255&&bytes[1]===216)return 'image/jpeg';
    if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return 'image/png';
    if(String.fromCharCode(...bytes.slice(0,5))==='%PDF-')return 'application/pdf';
    return '';
  }
  async function hash(bytes) {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function key(password,salt,uses) {
    if(typeof password!=='string'||password.length<12)fail('Usa una clave de respaldo de al menos 12 caracteres.');
    const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,uses);
  }
  async function pack(items,password) {
    if(!items.length||items.length>500)fail('Número de adjuntos inválido.');
    const seen=new Set(), manifest=[],data=[];
    let total=0;
    for(const {id,bytes} of items){
      if(!idPattern.test(id)||seen.has(id)||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>limit||!type(bytes))fail('Adjunto inválido.');
      seen.add(id);total+=bytes.length;if(total>totalLimit)fail('El respaldo supera el tamaño permitido.');
      manifest.push({id,size:bytes.length,type:type(bytes),sha256:await hash(bytes)});data.push(bytes);
    }
    const meta=enc.encode(JSON.stringify({version:1,items:manifest}));
    const len=new Uint8Array(4);new DataView(len.buffer).setUint32(0,meta.length,true);
    const plaintext=await new Blob([len,meta,...data]).arrayBuffer();
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:magic},await key(password,salt,['encrypt']),plaintext);
    return new Blob([magic,salt,iv,cipher],{type:'application/octet-stream'});
  }
  async function unpack(buffer,password) {
    const all=new Uint8Array(buffer),n=magic.length;
    if(all.length<n+16+12+16||all.length>totalLimit+250000||!magic.every((v,i)=>all[i]===v))fail('No es un respaldo de adjuntos de Renara.');
    let plain;
    try {plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:all.slice(n+16,n+28),additionalData:magic},await key(password,all.slice(n,n+16),['decrypt']),all.subarray(n+28)));}
    catch{fail('Clave incorrecta o archivo dañado. No se cargó ningún documento.');}
    if(plain.length<4)fail('Respaldo inválido.');
    const length=new DataView(plain.buffer,plain.byteOffset,plain.byteLength).getUint32(0,true);
    if(!length||length>200000||4+length>plain.length)fail('Manifiesto inválido.');
    const meta=JSON.parse(dec.decode(plain.subarray(4,4+length)));
    if(meta.version!==1||!Array.isArray(meta.items)||!meta.items.length||meta.items.length>500)fail('Manifiesto inválido.');
    let offset=4+length,total=0;const seen=new Set(),items=[];
    for(const m of meta.items) {
      if(!m||!idPattern.test(m.id)||seen.has(m.id)||!Number.isInteger(m.size)||m.size<1||m.size>limit||offset+m.size>plain.length||!['image/jpeg','image/png','application/pdf'].includes(m.type)||!/^[a-f0-9]{64}$/.test(m.sha256))fail('Manifiesto inválido.');
      seen.add(m.id);total+=m.size;if(total>totalLimit)fail('Respaldo demasiado grande.');
      const bytes=plain.subarray(offset,offset+m.size);offset+=m.size;
      if(type(bytes)!==m.type||await hash(bytes)!==m.sha256)fail('Un adjunto no coincide con su suma de verificación. No se cargó ningún archivo.');
      items.push({id:m.id,bytes,type:m.type,sha256:m.sha256});
    }
    if(offset!==plain.length)fail('Respaldo inválido.');
    return items;
  }
  return {type,hash,pack,unpack};
}
export {makeArchiveCodec};
function exportInOriginal(codec,expectedOrigin) {
  if(location.origin!==expectedOrigin){alert('Abre la aplicación ORIGINAL de Casa Renara y vuelve a pulsar este marcador.');return;}
  if(document.getElementById('renara-transfer-dialog'))return;
  const dialog=document.createElement('dialog');dialog.id='renara-transfer-dialog';
  Object.assign(dialog.style,{maxWidth:'480px',padding:'24px',border:'1px solid #b6c5ba',borderRadius:'15px',color:'#20382e',background:'#fff',fontFamily:'system-ui',width:'calc(100% - 48px)'});
  dialog.innerHTML='<h2>Recuperar adjuntos de Casa Renara</h2><p>Esta herramienta solo consulta los adjuntos registrados. No modifica ningún dato ni envía información a terceros. Protege el respaldo con una clave nueva que tú elijas (no uses la contraseña de tu cuenta).</p><label>Clave del respaldo <input type="password" minlength="12" id="rpass" autocomplete="new-password"></label><br><label>Confirma la clave <input type="password" minlength="12" id="rpass2" autocomplete="new-password"></label><p id="rprogress" role="status" aria-live="polite">Listo para recuperar.</p><p><button id="rstart" type="button">Preparar respaldo cifrado</button> <button id="rclose" type="button">Cerrar</button></p><p id="rdownload"></p>';
  document.body.append(dialog);dialog.showModal();
  const $=id=>dialog.querySelector('#'+id);
  const status=$('rprogress'),start=$('rstart');
  let downloadURL;
  const dispose=()=>{if(downloadURL)URL.revokeObjectURL(downloadURL);dialog.remove()};
  $('rclose').onclick=()=>dialog.close();
  dialog.addEventListener('close',dispose,{once:true});
  start.onclick=async()=>{
    const password=$('rpass').value;
    if(password.length<12||password!==$('rpass2').value){status.textContent='La clave debe tener al menos 12 caracteres y coincidir en ambos campos.';return;}
    $('rpass').value=$('rpass2').value='';start.disabled=true;status.textContent='Consultando los adjuntos...';
    try{
      const response=await fetch('/api/state',{credentials:'same-origin',cache:'no-store',redirect:'error'});
      if(!response.ok)throw new Error('La aplicación original no permitió consultar los datos. Comprueba que estés dentro como administradora.');
      const state=(await response.json()).state;
      if(!Array.isArray(state?.records))throw new Error('No se encontró el registro de movimientos.');
      const ids=[...new Set(state.records.map(r=>r?.attachment?.id).filter(id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)))];
      if(!ids.length)throw new Error('No se encontraron referencias de adjuntos.');
      if(ids.length>500)throw new Error('Hay demasiados adjuntos para una sola recuperación.');
      const items=[];let total=0,failed=0;
      for(const [i,id] of ids.entries()){
        status.textContent='Recuperando adjunto '+(i+1)+' de '+ids.length+'...';
        try{
          const r=await fetch('/api/attachment/'+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store',redirect:'error'});
          if(!r.ok)throw Error('No disponible');
          const bytes=new Uint8Array(await r.arrayBuffer());
          if(!bytes.length||bytes.length>10_000_000||!codec.type(bytes))throw Error('Archivo inválido');
          if(total+bytes.length>150_000_000)throw Error('Límite de tamaño');
          total+=bytes.length;items.push({id,bytes});
        }catch{failed++;}
      }
      if(!items.length)throw new Error('No se pudo descargar ningún adjunto desde el sitio original.');
      status.textContent='Cifrando '+items.length+' adjuntos...';
      const blob=await codec.pack(items,password);
      downloadURL=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=downloadURL;link.download='Renara_Adjuntos_Cifrados.renara';link.textContent='Descargar respaldo cifrado';link.style.fontWeight='bold';
      if(!dialog.isConnected){URL.revokeObjectURL(downloadURL);return;}
      $('rdownload').replaceChildren(link);
      status.textContent='Recuperados: '+items.length+' de '+ids.length+'. No recuperados: '+failed+'. Pulsa Descargar respaldo cifrado.';
    }catch(e){status.textContent=e?.message||'No se completó la recuperación.';start.disabled=false;}
  };
}
function initImport(codec,originalOrigin) {
  const $=id=>document.getElementById(id),status=$('status'),button=$('import');
  $('bookmarklet').href='javascript:'+encodeURIComponent('('+exportInOriginalSource+')('+makeArchiveCodecSource+'(),'+JSON.stringify(originalOrigin)+');void 0');
  async function refresh(){
    try{
      const r=await fetch('/api/migration-attachments/status',{cache:'no-store'});
      if(!r.ok)throw Error('No se pudo consultar el estado.');
      const j=await r.json();$('count').textContent='Registros con adjuntos: '+j.total+' · Disponibles: '+j.present+' · Pendientes: '+j.missing;
    }catch{$('count').textContent='No se pudo consultar el estado. Si tu sesión expiró, inicia sesión otra vez.';}
  }
  $('refresh').addEventListener('click',refresh);refresh();
  button.addEventListener('click',async()=>{
    const file=$('file').files[0],password=$('password').value;
    if(!file||password.length<12){status.textContent='Selecciona el respaldo cifrado e introduce su clave.';return;}
    if(file.size>150250000){status.textContent='El archivo es demasiado grande.';return;}
    if(!confirm('Se restaurarán solamente adjuntos referenciados que no existan. No se modificarán los registros ni se sobrescribirán documentos. ¿Continuar?'))return;
    button.disabled=true;$('password').value='';status.textContent='Descifrando y verificando todas las sumas SHA-256...';
    try{
      const items=await codec.unpack(await file.arrayBuffer(),password);
      let imported=0,already=0,notReferenced=0,conflict=0,failed=0;
      for(const [i,item] of items.entries()){
        status.textContent='Restaurando '+(i+1)+' de '+items.length+'...';
        try{
          const r=await fetch('/api/migration-attachments/'+item.id,{method:'POST',headers:{'content-type':item.type,'x-renara-sha256':item.sha256},body:item.bytes,credentials:'same-origin'});
          if(r.status===401){failed+=items.length-i;break;}
          const v=await r.json();
          if(r.ok&&v.status==='restored')imported++;
          else if(r.ok&&v.status==='already')already++;
          else if(v.status==='notReferenced')notReferenced++;
          else if(v.status==='conflict')conflict++;
          else failed++;
        }catch{failed++;}
      }
      status.textContent='Verificación final: restaurados '+imported+'; ya idénticos '+already+'; sin referencia actual '+notReferenced+'; archivos distintos conservados '+conflict+'; errores '+failed+'.';
      await refresh();if(document.getElementById('direct-list')?.dataset?.serverRendered==='true')status.textContent+=' Actualiza estado para ver los cambios en la lista.';
    }catch(e){status.textContent=e?.message||'No se pudo abrir el respaldo.';}
    finally{button.disabled=false;}
  });
}
// Manual recovery is a fallback when browsers cannot save executable bookmarks.
function initDirect(codec,originalOrigin) {
  const $=id=>document.getElementById(id),list=$('direct-list'),status=$('direct-status'),bulk=$('direct-bulk');
  let rows=[],busy=false;
  function el(tag,txt){const e=document.createElement(tag);if(txt)e.textContent=txt;return e;}
  async function send(row,file){
    if(!file||!file.size||file.size>10000000)throw Error('El archivo debe ser JPG, PNG o PDF de hasta 10 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer()),type=codec.type(bytes);
    if(!type)throw Error('El archivo no es JPG, PNG ni PDF.');
    if(row.type&&['image/jpeg','image/png','application/pdf'].includes(row.type)&&row.type!==type)throw Error('El formato no coincide con el adjunto original.');
    const received=await fetch('/api/migration-attachments/'+row.id,{method:'POST',headers:{'content-type':type,'x-renara-sha256':await codec.hash(bytes)},body:bytes,credentials:'same-origin'});
    if(received.status===401)throw Error('Tu sesión expiró. Inicia sesión de nuevo desde esta misma página.');
    const v=await received.json();
    if(received.ok&&['restored','already'].includes(v.status))return;
    if(v.status==='conflict')throw Error('Ya existe un archivo diferente; no se reemplazó.');
    throw Error('No fue posible restaurar este archivo.');
  }
  function render(){
    if(list.dataset?.serverRendered==='true'){
      const present=rows.filter(r=>r.present===true).length,unknown=rows.filter(r=>r.present===null).length;
      $('count').textContent='Registros con adjuntos: '+rows.length+' · Disponibles: '+present+' · Pendientes: '+(rows.length-present-unknown)+(unknown?' · Sin verificar: '+unknown:'');
      bulk.disabled=rows.every(r=>r.present===true);
      return;
    }
    list.replaceChildren();
    for(const [i,row] of rows.entries()){
      const card=el('article');card.className='doc-row';
      const label=el('strong','Adjunto '+(i+1)+' · '+row.name);
      card.append(label,el('p',row.present?'Restaurado · disponible':'Pendiente de restaurar'));
      if(!row.present){
        const links=el('div');links.className='doc-actions';
        const url=originalOrigin+'/api/attachment/'+encodeURIComponent(row.id)+'?download=1';
        const download=el('a','Descargar original');download.href=url;download.target='_blank';download.rel='noopener noreferrer';download.className='download';
        const copy=el('button','Copiar enlace');copy.type='button';copy.className='secondary';
        copy.onclick=async()=>{try{await navigator.clipboard.writeText(url);status.textContent='Enlace copiado. Pégalo en la barra de direcciones de la pestaña de la aplicación original.';}catch{status.textContent='Usa el botón Descargar original; si se pide iniciar sesión, abre la aplicación original primero.';}};
        links.append(download,copy);
        const input=el('input');input.type='file';input.setAttribute('aria-label','Seleccionar archivo del adjunto '+(i+1));
        const upload=el('button','Restaurar este adjunto');upload.type='button';upload.disabled=true;
        input.onchange=()=>upload.disabled=!input.files?.length;
        upload.onclick=async()=>{
          if(busy||!input.files?.[0])return;
          const file=input.files[0],matched=file.name.toLowerCase().includes(row.id)||(file.name===row.name&&rows.filter(r=>r.name===row.name).length===1);
          const other=rows.find(r=>r.id!==row.id&&file.name.toLowerCase().includes(r.id));
          if(other){status.textContent='Este archivo pertenece a otro adjunto de la lista. Selecciónalo en la fila correcta.';return;}
          if(!matched&&!confirm('El nombre del archivo es diferente. Confirma que descargaste el documento correspondiente a este mismo adjunto.'))return;
          busy=true;upload.disabled=true;status.textContent='Comprobando y restaurando adjunto '+(i+1)+'…';
          try{await send(row,file);status.textContent='Adjunto '+(i+1)+' restaurado y verificado.';await refresh();}
          catch(e){status.textContent=e?.message||'No se pudo restaurar.';upload.disabled=false;}
          finally{busy=false;}
        };
        card.append(links,input,upload);
      }
      list.append(card);
    }
    if(!rows.length)list.append(el('p','No hay adjuntos registrados.'));
    const present=rows.filter(r=>r.present).length;$('count').textContent='Registros con adjuntos: '+rows.length+' · Disponibles: '+present+' · Pendientes: '+(rows.length-present);
    bulk.disabled=rows.every(r=>r.present);
  }
  async function refresh(){
    try{const r=await fetch('/api/migration-attachments/list',{cache:'no-store',credentials:'same-origin'});
      if(!r.ok)throw Error('No se pudo consultar la lista de adjuntos. Inicia sesión otra vez si es necesario.');
      const v=await r.json();if(!Array.isArray(v.items))throw Error('No se pudo consultar la lista.');
      rows=v.items;render();if(status.textContent.startsWith('Consultando'))status.textContent='Descarga los originales y selecciona los archivos en las filas correspondientes.';
    }catch(e){status.textContent=e?.message||'No se pudo consultar la lista.';}
  }
  $('refresh').addEventListener('click',refresh);
  bulk.addEventListener('click',async()=>{
    if(busy)return;
    const files=Array.from($('direct-files').files||[]);if(!files.length){status.textContent='Selecciona primero los archivos descargados.';return;}
    const pending=rows.filter(r=>!r.present),assigned=new Map();let unmatched=0;
    for(const file of files){
      const ids=pending.filter(r=>file.name.toLowerCase().includes(r.id));
      const names=rows.filter(r=>file.name===r.name);
      const row=ids.length===1?ids[0]:names.length===1&&!names[0].present?names[0]:null;
      if(!row||assigned.has(row.id)){unmatched++;continue;}
      assigned.set(row.id,{row,file});
    }
    if(!assigned.size){status.textContent='No encontré coincidencias inequívocas. Usa el selector individual de cada fila.';return;}
    if(!confirm('Se restaurarán '+assigned.size+' documentos identificados. No se sobrescribirán archivos existentes. ¿Continuar?'))return;
    busy=true;bulk.disabled=true;let done=0,failed=0;
    for(const {row,file} of assigned.values()){
      status.textContent='Restaurando '+(done+failed+1)+' de '+assigned.size+'…';
      try{await send(row,file);done++;}catch{failed++;}
    }
    status.textContent='Restaurados y verificados: '+done+' · Sin coincidencia: '+unmatched+' · Errores: '+failed+'.';
    $('direct-files').value='';busy=false;await refresh();if(list.dataset?.serverRendered==='true')status.textContent+=' Actualiza estado para ver los cambios en la lista.';
  });
  refresh();
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);}
function renderDocumentCard(row,i){
  const n=i+1, label='Adjunto '+n+' · '+escapeHtml(row.name);
  if(row.present)return '<article class="doc-row"><strong>'+label+'</strong><p>Restaurado · disponible</p></article>';
  const url=ORIGINAL_ORIGIN+'/api/attachment/'+encodeURIComponent(row.id)+'?download=1';
  return '<article class="doc-row"><strong>'+label+'</strong><p>'+ (row.present===null?'Existencia sin verificar':'Pendiente de restaurar') +'</p><p><a class="download" href="'+url+'" target="_blank" rel="noopener noreferrer">Descargar original</a></p><p class="muted">Si se pide iniciar sesión, haz clic derecho en el enlace, selecciona Copiar dirección del enlace y pégalo en la pestaña del sitio original.</p><form action="/api/migration-attachments/form/'+row.id+'" method="post" enctype="multipart/form-data"><label>Seleccionar archivo del adjunto '+n+'<input name="file" type="file" required></label><label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="confirmed" value="yes" style="width:auto;margin:0">Confirmo que seleccioné el documento correcto de esta fila (si el nombre del archivo es diferente).</label><p><button type="submit">Restaurar este adjunto</button></p></form></article>';
}
async function listAttachments(db,bucket){
  const record=await db.prepare('SELECT rev,body FROM caja WHERE id=1').first();
  if(!record)throw Error('No se pudo consultar el registro.');
  const state=JSON.parse(record.body),items=[];
  const refs=new Map(state.records.filter(r=>r?.attachment&&uuid.test(r.attachment.id)).map(r=>[r.attachment.id,r.attachment]));
  for(const id of attachmentIds(state)){
    const info=refs.get(id);let present=null;
    try{const obj=await bucket.get('attachment/'+id);present=!!obj;if(obj){try{await obj.body?.cancel();}catch{}}}catch{}
    items.push({id,name:typeof info?.name==='string'?info.name.slice(0,200):'Comprobante',type:typeof info?.type==='string'?info.type:'',present});
  }
  return items;
}
function page(items,outcome=''){
  const count=items.filter(r=>r.present===true).length,unknown=items.filter(r=>r.present===null).length, message=({__proto__:null,restored:'Documento restaurado y verificado.',already:'El documento ya existe y es idéntico.',conflict:'Existe un documento diferente. No se reemplazó.',format:'Selecciona el archivo correcto en JPG, PNG o PDF.',filename:'El nombre del archivo no coincide. Comprueba la fila y, si corresponde, confirma la selección.',error:'No se pudo restaurar. Intenta otra vez.'})[outcome]||'Descarga los originales y selecciona el archivo en la fila correspondiente.';
  const cards=items.map(renderDocumentCard).join('')||'<p>No hay adjuntos registrados.</p>';
  return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Casa Renara · Recuperación de adjuntos</title><style>body{margin:0;background:#f3f5f0;color:#20382e;font:16px/1.55 system-ui}main{max-width:760px;margin:32px auto;padding:24px}section{background:white;padding:24px;border:1px solid #cdd5cd;border-radius:16px;margin:18px 0}h1,h2{font-family:Georgia,serif;font-weight:400}button,.bookmark{display:inline-block;background:#2b513d;color:white;padding:12px 16px;border:0;border-radius:8px;font:inherit;text-decoration:none}button{cursor:pointer}button:disabled{opacity:.6}input{display:block;max-width:100%;padding:10px;margin:7px 0 18px;border:1px solid #b8c6bc;border-radius:6px;font:inherit;box-sizing:border-box}a{color:#28523f}#status,#count{padding:12px;background:#edf4ed;border-radius:8px;overflow-wrap:anywhere}li{margin-bottom:8px}.doc-row{border:1px solid #d5ddd5;border-radius:12px;padding:16px;margin:12px 0}.doc-row strong{overflow-wrap:anywhere}.doc-row p{margin:6px 0 12px}.doc-actions{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.download{display:inline-block;background:#e3eee6;color:#214331;border:1px solid #aac2af;padding:10px 14px;border-radius:8px;font-weight:600;text-decoration:none}.secondary{background:white;color:#264e37;border:1px solid #a9b8ad}details{margin-top:18px}summary{cursor:pointer;font-weight:600;color:#28523f}#direct-status{padding:12px;background:#edf4ed;border-radius:8px}</style><main><a href="/">Volver a administración</a><h1>Recuperar adjuntos históricos</h1><p id="count" role="status">Registros con adjuntos: '+items.length+' · Disponibles: '+count+' · Pendientes: '+(items.length-count-unknown)+(unknown?' · Sin verificar: '+unknown:'')+'</p><a href="/restaurar-adjuntos">Actualizar estado</a><button type="button" id="refresh" hidden>Actualizar estado</button><section><h2>Recuperación directa (sin favoritos)</h2><p>Abre primero la <a href="'+ORIGINAL_ORIGIN+'/" target="_blank" rel="noopener">aplicación original</a> en tu navegador habitual, donde ya tienes sesión. Después presiona <strong>Descargar original</strong> en cada documento pendiente. Si el enlace te pide iniciar sesión, usa Copiar enlace y pégalo en la pestaña del sitio original.</p><p>Luego selecciona todos los archivos descargados de una vez, o usa el selector de cada documento para restaurarlo en su registro exacto.</p><label>Seleccionar varios archivos descargados<input id="direct-files" type="file" multiple></label><button id="direct-bulk" type="button">Restaurar archivos identificados</button><p id="direct-status" role="status" aria-live="polite">'+escapeHtml(message)+'</p><div id="direct-list" data-server-rendered="true">'+cards+'</div><p>Los archivos se guardan en el almacenamiento privado de Renara. No subas documentos al chat ni los compartas con terceros. No se modifican los registros originales.</p></section><details><summary>Opción adicional: respaldo cifrado mediante favorito</summary><section><h2>1. Descargar desde la aplicación original</h2><ol><li>En Chrome, muestra la barra de favoritos con Ctrl + Mayús + B (en Mac: ⌘ + Mayús + B).</li><li>Arrastra este botón a la barra de favoritos; no le des clic todavía.</li></ol><p><a class="bookmark" id="bookmarklet" href="#">Recuperar adjuntos Renara</a></p><ol start="3"><li>Abre en otra pestaña la <a href="'+ORIGINAL_ORIGIN+'/" target="_blank" rel="noopener">aplicación original</a>, donde ya tienes sesión.</li><li>En la aplicación original, pulsa el favorito <strong>Recuperar adjuntos Renara</strong>. Elige una clave de respaldo nueva de al menos 12 caracteres y descarga el archivo cifrado.</li></ol><p>La herramienta únicamente realiza consultas, sin escribir datos en el sitio anterior.</p></section><section><h2>2. Restaurar en la aplicación nueva</h2><label>Archivo cifrado<input type="file" id="file" accept=".renara,application/octet-stream"></label><label>Clave de respaldo<input type="password" id="password" autocomplete="off" minlength="12"></label><button type="button" id="import">Restaurar y verificar adjuntos</button><p id="status" role="status" aria-live="polite">No se sobrescribirán archivos existentes.</p></section></details><p>Conserva el archivo cifrado y su clave de forma segura. No envíes el archivo ni la clave por chat.</p></main><script src="/attachment-recovery-ui.js?v=4" defer></script></html>',{headers:{'content-type':'text/html;charset=utf-8','cache-control':'private, no-store','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
}
const result=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
export async function attachmentTransfer(request,user,env,db,bucket) {
  if(!env.RENARA_ADMIN_EMAIL||user.email!==env.RENARA_ADMIN_EMAIL.trim().toLowerCase())return result({error:'Acceso reservado a administración.'},403);
  const url=new URL(request.url),path=url.pathname;
  if(path==='/restaurar-adjuntos'&&request.method==='GET')return page(await listAttachments(db,bucket),url.searchParams.get('resultado')||'');
  if(path==='/api/migration-attachments/list'&&request.method==='GET')return result({items:await listAttachments(db,bucket)});
  if(path==='/api/migration-attachments/status'&&request.method==='GET'){
    const items=await listAttachments(db,bucket),present=items.filter(r=>r.present).length;
    const unknown=items.filter(r=>r.present===null).length;return result({total:items.length,present,missing:items.length-present-unknown,...(unknown?{unknown}:{})});
  }
  if(request.method!=='POST'||request.headers.get('origin')!==url.origin)return result({error:'Solicitud inválida.'},403);
  const nativeForm=path.startsWith('/api/migration-attachments/form/');
  const id=path.slice((nativeForm?'/api/migration-attachments/form/':'/api/migration-attachments/').length);
  const respond=(data,status=200)=>nativeForm?new Response(null,{status:303,headers:{location:'/restaurar-adjuntos?resultado='+encodeURIComponent(data.status||'error'),'cache-control':'private, no-store'}}):result(data,status);
  if(!uuid.test(id))return result({error:'Identificador inválido.'},400);
  const row=await db.prepare('SELECT rev,body FROM caja WHERE id=1').first();
  if(!row)return result({error:'No se pudo consultar el registro.'},503);
  const state=JSON.parse(row.body);
  if(!attachmentIds(state).includes(id))return result({status:'notReferenced'},404);
  const reference=state.records.find(r=>r?.attachment?.id===id)?.attachment,originalType=reference?.type;
  const codec=makeArchiveCodec();let expected,data;
  if(nativeForm){
    if(!request.headers.get('content-type')?.startsWith('multipart/form-data')||Number(request.headers.get('content-length')||0)>maxFile+65536)return respond({status:'format'},400);
    let form;try{form=await request.formData();}catch{return respond({status:'format'},400);}
    const file=form.get('file');
    if(!file||typeof file==='string'||typeof file.arrayBuffer!=='function'||!file.size||file.size>maxFile)return respond({status:'format'},400);
    const filename=String(file.name||'').toLowerCase();
    if(attachmentIds(state).some(other=>other!==id&&filename.includes(other)))return respond({status:'filename'},400);
    const uniqueName=state.records.filter(r=>r?.attachment?.name===reference?.name).length===1;
    if(!filename.includes(id)&&!(uniqueName&&file.name===reference?.name)&&form.get('confirmed')!=='yes')return respond({status:'filename'},400);
    data=new Uint8Array(await file.arrayBuffer());expected=await codec.hash(data);
  }else{
    expected=request.headers.get('x-renara-sha256')||'';
    if(!/^[a-f0-9]{64}$/.test(expected)||Number(request.headers.get('content-length')||0)>maxFile)return result({error:'Archivo inválido.'},400);
    data=new Uint8Array(await request.arrayBuffer());
  }
  const contentType=codec.type(data);
  if(!data.length||data.length>maxFile||!contentType||(['image/jpeg','image/png','application/pdf'].includes(originalType)&&originalType!==contentType)||expected!==await codec.hash(data))return nativeForm?respond({status:'format'},400):result({error:'El archivo no coincide con su suma de verificación o formato.'},400);
  const key='attachment/'+id;
  const check=async()=>{
    const o=await bucket.get(key);
    if(!o)return null;
    const bytes=new Uint8Array(await new Response(o.body).arrayBuffer());
    return (bytes.length===data.length&&await codec.hash(bytes)===expected&&o.httpMetadata?.contentType===contentType)?'identical':'conflict';
  };
  let previous=await check();
  if(previous)return respond({status:previous==='identical'?'already':'conflict'},previous==='identical'?200:409);
  try{await bucket.putIfAbsent(key,data,{httpMetadata:{contentType}});}
  catch{
    previous=await check();
    if(previous)return respond({status:previous==='identical'?'already':'conflict'},previous==='identical'?200:409);
    return respond({error:'No se pudo guardar el documento.'},503);
  }
  const verified=await check();
  return verified==='identical'?respond({status:'restored'}):respond({status:verified==='conflict'?'conflict':'notVerified'},verified==='conflict'?409:503);
}
