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
      await refresh();
    }catch(e){status.textContent=e?.message||'No se pudo abrir el respaldo.';}
    finally{button.disabled=false;}
  });
}
function page(){
  const nonce=crypto.randomUUID();
  const script='const exportInOriginalSource='+JSON.stringify(exportInOriginal.toString())+';const makeArchiveCodecSource='+JSON.stringify('('+makeArchiveCodec.toString()+')')+';('+initImport.toString()+')(('+makeArchiveCodec.toString()+')(),'+JSON.stringify(ORIGINAL_ORIGIN)+');';
  return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Casa Renara · Recuperación de adjuntos</title><style>body{margin:0;background:#f3f5f0;color:#20382e;font:16px/1.55 system-ui}main{max-width:760px;margin:32px auto;padding:24px}section{background:white;padding:24px;border:1px solid #cdd5cd;border-radius:16px;margin:18px 0}h1,h2{font-family:Georgia,serif;font-weight:400}button,.bookmark{display:inline-block;background:#2b513d;color:white;padding:12px 16px;border:0;border-radius:8px;font:inherit;text-decoration:none}button{cursor:pointer}button:disabled{opacity:.6}input{display:block;max-width:100%;padding:10px;margin:7px 0 18px;border:1px solid #b8c6bc;border-radius:6px;font:inherit;box-sizing:border-box}a{color:#28523f}#status,#count{padding:12px;background:#edf4ed;border-radius:8px;overflow-wrap:anywhere}li{margin-bottom:8px}</style><main><a href="/">Volver a administración</a><h1>Recuperar adjuntos históricos</h1><p id="count" role="status">Consultando estado de los adjuntos...</p><button type="button" id="refresh">Actualizar estado</button><section><h2>1. Descargar desde la aplicación original</h2><ol><li>En Chrome, muestra la barra de favoritos con Ctrl + Mayús + B (en Mac: ⌘ + Mayús + B).</li><li>Arrastra este botón a la barra de favoritos; no le des clic todavía.</li></ol><p><a class="bookmark" id="bookmarklet" href="#">Recuperar adjuntos Renara</a></p><ol start="3"><li>Abre en otra pestaña la <a href="'+ORIGINAL_ORIGIN+'/" target="_blank" rel="noopener">aplicación original</a>, donde ya tienes sesión.</li><li>En la aplicación original, pulsa el favorito <strong>Recuperar adjuntos Renara</strong>. Elige una clave de respaldo nueva de al menos 12 caracteres y descarga el archivo cifrado.</li></ol><p>La herramienta únicamente realiza consultas, sin escribir datos en el sitio anterior.</p></section><section><h2>2. Restaurar en la aplicación nueva</h2><label>Archivo cifrado<input type="file" id="file" accept=".renara,application/octet-stream"></label><label>Clave de respaldo<input type="password" id="password" autocomplete="off" minlength="12"></label><button type="button" id="import">Restaurar y verificar adjuntos</button><p id="status" role="status" aria-live="polite">No se sobrescribirán archivos existentes.</p></section><p>Conserva el archivo cifrado y su clave de forma segura. No envíes el archivo ni la clave por chat.</p></main><script nonce="'+nonce+'">'+script+'</script></html>',{headers:{'content-type':'text/html;charset=utf-8','cache-control':'private, no-store','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
}
const result=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
export async function attachmentTransfer(request,user,env,db,bucket) {
  if(!env.RENARA_ADMIN_EMAIL||user.email!==env.RENARA_ADMIN_EMAIL.trim().toLowerCase())return result({error:'Acceso reservado a administración.'},403);
  const url=new URL(request.url),path=url.pathname;
  if(path==='/restaurar-adjuntos'&&request.method==='GET')return page();
  if(path==='/api/migration-attachments/status'&&request.method==='GET'){
    const row=await db.prepare('SELECT rev,body FROM caja WHERE id=1').first();
    if(!row)return result({error:'No se pudo consultar el registro.'},503);
    const ids=attachmentIds(JSON.parse(row.body));let present=0;
    for(const id of ids){const obj=await bucket.get('attachment/'+id);if(obj){present++;try{await obj.body?.cancel();}catch{}}}
    return result({total:ids.length,present,missing:ids.length-present});
  }
  if(request.method!=='POST'||request.headers.get('origin')!==url.origin)return result({error:'Solicitud inválida.'},403);
  const id=path.slice('/api/migration-attachments/'.length);
  if(!uuid.test(id))return result({error:'Identificador inválido.'},400);
  const row=await db.prepare('SELECT rev,body FROM caja WHERE id=1').first();
  if(!row)return result({error:'No se pudo consultar el registro.'},503);
  if(!attachmentIds(JSON.parse(row.body)).includes(id))return result({status:'notReferenced'},404);
  const expected=request.headers.get('x-renara-sha256')||'';
  if(!/^[a-f0-9]{64}$/.test(expected)||Number(request.headers.get('content-length')||0)>maxFile)return result({error:'Archivo inválido.'},400);
  const data=new Uint8Array(await request.arrayBuffer()),codec=makeArchiveCodec();
  const contentType=codec.type(data);
  if(!data.length||data.length>maxFile||!contentType||expected!==await codec.hash(data))return result({error:'El archivo no coincide con su suma de verificación o formato.'},400);
  const key='attachment/'+id;
  const check=async()=>{
    const o=await bucket.get(key);
    if(!o)return null;
    const bytes=new Uint8Array(await new Response(o.body).arrayBuffer());
    return (bytes.length===data.length&&await codec.hash(bytes)===expected&&o.httpMetadata?.contentType===contentType)?'identical':'conflict';
  };
  let previous=await check();
  if(previous)return result({status:previous==='identical'?'already':'conflict'},previous==='identical'?200:409);
  try{await bucket.putIfAbsent(key,data,{httpMetadata:{contentType}});}
  catch{
    previous=await check();
    if(previous)return result({status:previous==='identical'?'already':'conflict'},previous==='identical'?200:409);
    return result({error:'No se pudo guardar el documento.'},503);
  }
  const verified=await check();
  return verified==='identical'?result({status:'restored'}):result({status:verified==='conflict'?'conflict':'notVerified'},verified==='conflict'?409:503);
}
