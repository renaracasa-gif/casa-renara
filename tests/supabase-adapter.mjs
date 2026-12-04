import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {makeDB,makeBucket} from '../src/supabase-adapter.mjs';
import {createWorker} from '../src/worker.mjs';
import {makeArchiveCodec} from '../src/attachment-transfer.mjs';
const env={SUPABASE_URL:'https://project.example.test',SUPABASE_SERVICE_ROLE_KEY:'test-key',SUPABASE_PUBLISHABLE_KEY:'test-public',RENARA_ADMIN_EMAIL:'owner@example.test',ASSETS:{fetch:async()=>new Response('asset')}};
let row={id:1,rev:5,body:JSON.stringify({records:[{id:'private-test',amount:20}],staff:[],residents:[],shifts:[],charges:[],seq:1,operations:{access:[{email:'care@example.test',name:'Test care',role:'Personal de farmacia',active:true}]}})};
const j=(v,status=200)=>Response.json(v,{status});
const objects=new Map();
let allRequests=[];
let recoveryUsed=false, updatedPassword=null, recoveryLogout=false, invitedPassword=null, refreshCalls=0, localLogout=false;
async function transport(input,init={}){
 const u=new URL(input);const method=init.method||'GET';const h=new Headers(init.headers);allRequests.push({path:u.pathname,method});
 if(u.pathname==='/auth/v1/verify'){
  assert.equal(method,'POST');assert.equal(h.get('apikey'),env.SUPABASE_PUBLISHABLE_KEY);
  const d=JSON.parse(init.body);assert.equal(d.type,'recovery');
  if(d.email!=='owner@example.test'||d.token!=='123456'||recoveryUsed)return j({},400);
  recoveryUsed=true;return j({access_token:'recovery-test-token',expires_in:3600});
 }
 if(u.pathname==='/auth/v1/logout'){
  assert.equal(method,'POST');assert(['Bearer recovery-test-token','Bearer invite-test-token','Bearer token-owner','Bearer token-care'].includes(h.get('authorization')));assert.equal(u.searchParams.get('scope'),'local');
  if(h.get('authorization')==='Bearer token-owner')localLogout=true;else recoveryLogout=true;return new Response(null,{status:204});
 }
 if(u.pathname==='/auth/v1/user'){
  const token=h.get('authorization');
  if(token==='Bearer recovery-test-token'){
   if(method==='PUT'){updatedPassword=JSON.parse(init.body).password;return j({id:'id-owner'});}
   return j({id:'id-owner',email:'owner@example.test',email_confirmed_at:'2000-01-01'});
  }
  if(token==='Bearer invite-test-token'){
   if(method==='PUT'){invitedPassword=JSON.parse(init.body).password;return j({id:'id-care'});}
   return j({id:'id-care',email:'care@example.test',email_confirmed_at:'2000-01-01'});
  }
  if(token==='Bearer token-owner')return j({id:'id-owner',email:'owner@example.test',email_confirmed_at:'2000-01-01'});
  if(token==='Bearer token-care')return j({id:'id-care',email:'care@example.test',email_confirmed_at:'2000-01-01'});
  if(token==='Bearer token-unknown')return j({id:'id-unknown',email:'unknown@example.test',email_confirmed_at:'2000-01-01'});
  return j({error:'invalid'},401);
 }
 if(u.pathname==='/auth/v1/token'){
  const d=JSON.parse(init.body);
  if(u.searchParams.get('grant_type')==='refresh_token'){
   refreshCalls++;
   if(d.refresh_token==='temporary-unavailable')return j({},503);
   if(d.refresh_token==='refresh-owner'||d.refresh_token==='rotated-owner')return j({access_token:'token-owner',refresh_token:'rotated-owner',expires_in:3600});
   if(d.refresh_token==='refresh-care')return j({access_token:'token-care',refresh_token:'rotated-care',expires_in:3600});
   return j({},400);
  }
  return d.email==='owner@example.test'&&d.password==='placeholder-password'?j({access_token:'token-owner',refresh_token:'refresh-owner',expires_in:3600}):j({},400);
 }
 assert.equal(h.get('apikey'),env.SUPABASE_SERVICE_ROLE_KEY);
 assert.equal(h.get('authorization'),'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY);
 if(u.pathname==='/rest/v1/caja'){
  assert.equal(u.searchParams.get('id'),'eq.1');
  if(method==='GET')return j(row?[{rev:row.rev,body:row.body}]:[]);
  if(method==='PATCH'){
   if(!row||u.searchParams.get('rev')!=='eq.'+row.rev)return j([]);
   const v=JSON.parse(init.body);assert.equal(v.rev,row.rev+1);row={...row,...v};return j([{rev:row.rev}]);
  }
 }
 if(u.pathname.startsWith('/storage/v1/object/')){
  const prefix='/storage/v1/object/',key=decodeURIComponent(u.pathname.slice(prefix.length).replace(/^authenticated\//,'').replace(/^renara-documents\/?/,''));
  if(method==='POST'){if(h.get('x-upsert')!=='true'&&objects.has(key))return j({error:'Asset Already Exists'},400);objects.set(key,{body:init.body,contentType:h.get('content-type')});return j({});}
  if(method==='GET'){const o=objects.get(key);return o?new Response(o.body,{headers:{'content-type':o.contentType}}):j({},404);}
  if(method==='DELETE'){for(const k of JSON.parse(init.body).prefixes)objects.delete(k);return j([]);}
 }
 return j({},404);
}
const db=makeDB(env,transport),bucket=makeBucket(env,transport);
assert.equal((await db.prepare('SELECT rev,body FROM caja WHERE id=1').first()).rev,5);
assert.equal((await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(row.body,4).run()).meta.changes,0);
assert.equal((await db.prepare('UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?').bind(row.body,5).run()).meta.changes,1);
await assert.rejects(db.prepare('DROP TABLE caja').run(),/no permitida/);
const bytes=new Uint8Array([1,2,3]);await bucket.put('staff-document/test',bytes,{httpMetadata:{contentType:'application/pdf'}});
const obj=await bucket.get('staff-document/test');assert.equal(obj.httpMetadata.contentType,'application/pdf');assert.deepEqual([...new Uint8Array(await new Response(obj.body).arrayBuffer())],[1,2,3]);
await bucket.delete('staff-document/test');assert.equal(await bucket.get('staff-document/test'),null);
await assert.rejects(bucket.get('../forbidden'),/inválida/);
const worker=createWorker({transport});
const call=(path,token,extra={},method='GET',body)=>worker.fetch(new Request('https://renara.example.test'+path,{method,headers:{...extra,...(token?{cookie:'__Host-renara_session='+token}:{})},body}),env);
assert.equal((await call('/')).status,303);
// Keep recovery navigation same-origin, with the restrictive session cookie unchanged.
const directRecovery=await call('/restaurar-adjuntos');assert.equal(directRecovery.status,303);
assert.equal(directRecovery.headers.get('location'),'/login?next=%2Frestaurar-adjuntos');
const recoveryLogin=await call('/login?next=%2Frestaurar-adjuntos');
assert.match(await recoveryLogin.text(),/name="next" value="\/restaurar-adjuntos"/);
const maliciousLogin=await call('/login?next=https%3A%2F%2Fevil.example.test');
assert.match(await maliciousLogin.text(),/name="next" value="\/"/);
const credentials={email:'owner@example.test',password:'placeholder-password'};
const originHeaders={origin:'https://renara.example.test'};
const recoveryRedirect=await call('/auth/login',null,originHeaders,'POST',new URLSearchParams({...credentials,next:'/restaurar-adjuntos'}));
assert.equal(recoveryRedirect.status,303);assert.equal(recoveryRedirect.headers.get('location'),'/restaurar-adjuntos');assert.match(recoveryRedirect.headers.get('set-cookie'),/SameSite=Strict/);
const maliciousRedirect=await call('/auth/login',null,originHeaders,'POST',new URLSearchParams({...credentials,next:'//evil.example.test'}));
assert.equal(maliciousRedirect.headers.get('location'),'/');
const retry=await call('/auth/login',null,originHeaders,'POST',new URLSearchParams({...credentials,password:'wrong',next:'/restaurar-adjuntos'}));
assert.equal(retry.headers.get('location'),'/login?error=1&next=%2Frestaurar-adjuntos');
const adminHtml=await (await call('/','token-owner')).text();assert.match(adminHtml,/href="\/restaurar-adjuntos">Recuperar adjuntos<\/a>/);
const careHtml=await (await call('/','token-care')).text();assert(!careHtml.includes('href="/restaurar-adjuntos"'));

const loginPage=await call('/login');
assert.equal(loginPage.status,200);
assert.equal(loginPage.headers.get('referrer-policy'),'same-origin');
assert.match(await loginPage.text(),/method="post" action="\/auth\/login"/);
for (const origin of [undefined,'null','https://evil.example.test']){
 const headers=origin===undefined?{}:{origin};
 assert.equal((await call('/auth/login',null,headers,'POST',new URLSearchParams({email:'owner@example.test',password:'placeholder-password'}))).status,403);
 assert.equal((await call('/auth/logout','token-owner',headers,'POST')).status,403);
}

assert.equal((await call('/api/state',null,{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'owner@example.test'})).status,401);
assert.equal((await call('/api/state','token-care',{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'owner@example.test'})).status,403);
assert.equal((await call('/api/state','token-unknown')).status,403);
const original=JSON.parse(row.body);
const owner=await call('/api/state','token-owner');assert.equal(owner.status,200);assert.deepEqual((await owner.json()).state.records,original.records);
const care=await call('/api/ops/state','token-care');assert.equal(care.status,200);const projected=await care.json();assert(!('records' in projected.state));assert(!JSON.stringify(projected).includes('private-test'));
const invalid=await call('/auth/login',null,{'origin':'https://evil.example.test'},'POST',new URLSearchParams({email:'owner@example.test',password:'placeholder-password'}));assert.equal(invalid.status,403);
const login=await call('/auth/login',null,{'origin':'https://renara.example.test'},'POST',new URLSearchParams({email:'owner@example.test',password:'placeholder-password'}));assert.equal(login.status,303);assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);assert.equal(login.headers.get('location'),'/');
assert.equal((await call('/auth/logout','token-owner',{'origin':'https://renara.example.test'},'POST')).headers.get('set-cookie').includes('Max-Age=0'),true);
// Administrative password management: old recovery routes must not contact Auth.
const noRecovery=await call('/reset-password');assert.equal(noRecovery.status,303);assert.equal(noRecovery.headers.get('location'),'/login');
const loginHtml=await (await call('/login')).text();assert(!loginHtml.includes('href="/reset-password"'));assert.match(loginHtml,/solicita ayuda a administración/);
const loginScript=loginHtml.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)[1];
for(const type of ['invite','recovery']){
 let cleared=false;vm.runInNewContext(loginScript,{location:{hash:'#type='+type+'&access_token=fictional',pathname:'/login',search:'',replace(){assert.fail('token forwarded')}},history:{replaceState(...a){assert.equal(a[2],'/login');cleared=true}}});assert(cleared);
}
// The login page resumes an existing session without exposing a credential.
for(const status of [204,401,503]){
 let destination=null,probes=0;
 await vm.runInNewContext(loginScript,{location:{hash:'',pathname:'/login',search:'',replace(path){destination=path}},history:{},fetch:async(path,opts)=>{assert.equal(path,'/auth/session');assert.equal(opts.credentials,'same-origin');probes++;return {status}}});
 assert.equal(probes,1);assert.equal(destination,status===204?'/':null);
}
const beforeRecovery=allRequests.length;
for(const token of [null,'token-owner','token-care','invite-test-token']){
 const f=new URLSearchParams({recovery_token:'recovery-test-token',password:'placeholder-new-password',confirm:'placeholder-new-password'});
 assert.equal((await call('/auth/recover',token,originHeaders,'POST',f)).status,403);
 assert.equal((await call('/reset-password',token,originHeaders,'POST',f)).status,403);
}
assert.equal(allRequests.length,beforeRecovery);
assert.equal(updatedPassword,null);assert.equal(invitedPassword,null);
assert.deepEqual(JSON.parse(row.body),original);
// Session renewal never persists passwords; it preserves authorization and handles
// a temporary Auth failure without destroying an otherwise recoverable session.
assert.match(login.headers.get('set-cookie'),/__Host-renara_refresh_v2=refresh-owner; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=34560000/);
assert(localLogout);
const refreshHeader=t=>({cookie:'__Host-renara_refresh_v2='+t});
const legacyHeader=t=>({cookie:'__Host-renara_refresh='+t});
const beforeRefresh=refreshCalls;
const validAccess=await call('/api/state','token-owner');assert.equal(validAccess.status,200);assert.equal(refreshCalls,beforeRefresh);
const renew=await call('/api/state',null,refreshHeader('refresh-owner'));
assert.equal(renew.status,200);assert.deepEqual((await renew.json()).state.records,original.records);
assert.match(renew.headers.get('set-cookie'),/__Host-renara_session=token-owner/);
assert.match(renew.headers.get('set-cookie'),/__Host-renara_refresh_v2=rotated-owner; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=34560000/);
const restricted=await call('/api/state',null,refreshHeader('refresh-care'));assert.equal(restricted.status,403);assert.match(restricted.headers.get('set-cookie'),/rotated-care/);
const expired=await call('/api/state',null,refreshHeader('expired'));assert.equal(expired.status,401);assert.match(expired.headers.get('set-cookie'),/__Host-renara_refresh_v2=;[^,]*Max-Age=0/);
const downtime=await call('/api/state',null,refreshHeader('temporary-unavailable'));assert.equal(downtime.status,503);assert(!downtime.headers.has('set-cookie'));
const beforeCrossOrigin=refreshCalls;
assert.equal((await call('/api/save',null,{...refreshHeader('refresh-owner'),origin:'https://third-party.test'},'POST','{}')).status,403);
assert.equal(refreshCalls,beforeCrossOrigin);
const logoutRenewed=await call('/auth/logout',null,{...refreshHeader('refresh-owner'),...originHeaders},'POST');assert.equal(logoutRenewed.status,303);assert.match(logoutRenewed.headers.get('set-cookie'),/__Host-renara_refresh_v2=;[^,]*Max-Age=0/);assert.match(logoutRenewed.headers.get('set-cookie'),/__Host-renara_refresh=;[^,]*Max-Age=0/);
assert.deepEqual(JSON.parse(row.body),original);
// A browser can be closed for months without expiring its renewal cookie.
// Simulate the browser jar using Max-Age, not the server's clock.
let now=0;const jar=new Map();
const remember=response=>{for(const value of response.headers.getSetCookie()){const m=/^([^=]+)=([^;]*);.*Max-Age=(\d+)$/.exec(value);assert(m);const [,name,token,ttl]=m;if(+ttl===0)jar.delete(name);else jar.set(name,{token,expires:now+Number(ttl)});}};
const browserCookies=()=>({cookie:[...jar].filter(([,x])=>x.expires>now).map(([name,x])=>name+'='+x.token).join('; ')});
remember(login);
assert.equal(jar.get('__Host-renara_session').expires,3600);
assert.equal(jar.get('__Host-renara_refresh_v2').expires,400*86400);
for(const days of [30,365,365]){
 now+=days*86400;
 assert(!browserCookies().cookie.includes('__Host-renara_session='));
 const reopened=await call('/auth/session',null,browserCookies());
 assert.equal(reopened.status,204);assert.equal(await reopened.text(),'');remember(reopened);
 assert.equal(jar.get('__Host-renara_refresh_v2').expires,now+400*86400);
 assert.equal((await call('/api/state',null,browserCookies())).status,200);
}
const closed=await call('/auth/logout',null,{...browserCookies(),...originHeaders},'POST');remember(closed);
assert.equal(jar.size,0);assert.equal((await call('/auth/session',null,browserCookies())).status,401);assert.equal((await call('/api/state',null,browserCookies())).status,401);
// Existing devices migrate without waiting for access expiration or requiring credentials.
const legacyUpgrade=await call('/api/state',null,{cookie:'__Host-renara_session=token-owner; __Host-renara_refresh=refresh-owner'});
assert.equal(legacyUpgrade.status,200);assert.match(legacyUpgrade.headers.get('set-cookie'),/__Host-renara_refresh_v2=rotated-owner;[^,]*Max-Age=34560000/);assert.match(legacyUpgrade.headers.get('set-cookie'),/__Host-renara_refresh=;[^,]*Max-Age=0/);
const legacyReopen=await call('/auth/session',null,legacyHeader('refresh-care'));assert.equal(legacyReopen.status,204);assert.match(legacyReopen.headers.get('set-cookie'),/__Host-renara_refresh_v2=rotated-care/);
const legacyLogout=await call('/auth/logout',null,{...legacyHeader('refresh-owner'),...originHeaders},'POST');assert.equal(legacyLogout.status,303);assert.match(legacyLogout.headers.get('set-cookie'),/__Host-renara_refresh=;[^,]*Max-Age=0/);
const temporary=await call('/auth/session',null,legacyHeader('temporary-unavailable'));assert.equal(temporary.status,503);assert(!temporary.headers.has('set-cookie'));
assert.equal((await call('/auth/session',null)).status,401);
const loginResume=await (await call('/login?next=%2Frestaurar-adjuntos')).text();assert.match(loginResume,/fetch\("\/auth\/session"/);assert.match(loginResume,/location.replace\("\/restaurar-adjuntos"\)/);
const failedLogin=await (await call('/login?error=1')).text();assert(!failedLogin.includes('fetch("/auth/session"'));
const inactive=JSON.parse(row.body);inactive.operations.access[0].active=false;const originalBody=row.body;row.body=JSON.stringify(inactive);
assert.equal((await call('/api/ops/state',null,refreshHeader('refresh-care'))).status,403);row.body=originalBody;
assert.deepEqual(JSON.parse(row.body),original);
console.log('PASS persistent sessions: 400-day sliding refresh, 24-hour cookie migration, return from external app, manual local logout, temporary outages and revoked staff access');
 // Historical receipts tested with fictional residents, including a missing migrated original.
const receiptBefore={...row};
const dummy=JSON.parse(row.body),fictional={id:'receipt-test-1',kind:'Cobro',folio:'REN-9999',person:'Residente de prueba',payer:'Familiar de prueba',category:'Mensualidad',date:'2026-12-01',period:'2026-12',amount:10500,account:'Banco',coverageStart:'2026-11-28',coverageEnd:'2026-12-27',concepts:[{category:'Mensualidad',amount:10500}],ref:'PRUEBA'};
dummy.records.push(fictional,{...fictional,id:'cancelled',folio:'REN-9998',receiptStatus:'Cancelado'},{...fictional,id:'without-folio',folio:''},{...fictional,id:'voided',voided:true});
dummy.renaraPrivate={legacyOriginalFolio:'REN-9999'};
row={...row,body:JSON.stringify(dummy)};
const receiptRoute='/api/resident-receipt/receipt-test-1',fixtureBody=row.body;
const view=await call(receiptRoute,'token-owner');
assert.equal(view.status,200);assert.equal(view.headers.get('content-type'),'application/pdf');assert.equal(view.headers.get('content-disposition'),'inline; filename="REN-9999.pdf"');
assert.equal(view.headers.get('cache-control'),'private, no-store');
const pdfLib=(await import('../dist/server/receipt-pdf-lib.js')).default;
assert.equal((await pdfLib.PDFDocument.load(new Uint8Array(await view.arrayBuffer()))).getPageCount(),1);
const downloadReceipt=await call(receiptRoute+'?download=1',null,refreshHeader('refresh-owner'));assert.equal(downloadReceipt.status,200);
assert.equal(downloadReceipt.headers.get('content-disposition'),'attachment; filename="REN-9999.pdf"');assert.match(downloadReceipt.headers.get('set-cookie'),/rotated-owner/);
assert.equal((await pdfLib.PDFDocument.load(new Uint8Array(await downloadReceipt.arrayBuffer()))).getPageCount(),1);
for(const path of ['cancelled','without-folio','voided','nonexistent'])assert.equal((await call('/api/resident-receipt/'+path,'token-owner')).status,404);
assert.equal((await call(receiptRoute,'token-care')).status,403);assert.equal((await call(receiptRoute,null)).status,401);
assert.equal(row.body,fixtureBody);assert.equal(row.rev,receiptBefore.rev);
row=receiptBefore;
console.log('PASS resident receipt HTTP: native view and download, expired access renewed, previous folio preserved, legacy fallback, permissions, no accounting mutation');
console.log('PASS secure refresh: two HttpOnly cookies, rotation, local logout, unavailable Auth retry, denied cross-origin updates');

// Isolated historical attachment migration: cryptographic validation, admin authorization,
 // preservation of database state, and no overwrite even with different valid bytes.
const codec=makeArchiveCodec();
const historicalId='11111111-1111-4111-8111-111111111111',missingId='22222222-2222-4222-8222-222222222222';
const pdf=new TextEncoder().encode('%PDF-1.5\nfictional document'),pdfOther=new TextEncoder().encode('%PDF-1.5\ndifferent fictional document');
const pass='test-only passphrase';
const backup=await codec.pack([{id:historicalId,bytes:pdf}],pass);
const raw=await backup.arrayBuffer();
assert.deepEqual([...((await codec.unpack(raw,pass))[0].bytes)],[...pdf]);
await assert.rejects(codec.unpack(raw,'wrong test passphrase'),/Clave incorrecta/);
const corrupt=new Uint8Array(raw.slice(0));corrupt[corrupt.length-1]^=1;
await assert.rejects(codec.unpack(corrupt.buffer,pass),/Clave incorrecta/);
const page=await call('/restaurar-adjuntos','token-owner');assert.equal(page.status,200);
const html=await page.text();assert.match(html,/Recuperar adjuntos históricos/);assert.match(html,/Recuperación directa \(sin favoritos\)/);assert.match(html,/Restaurar archivos identificados/);
assert.match(html,/script src="\/attachment-recovery-ui.js\?v=4"/);
const transferScript=readFileSync(new URL('../dist/client/attachment-recovery-ui.js',import.meta.url),'utf8');
const nodes=new Map();const getNode=id=>{if(!nodes.has(id))nodes.set(id,{addEventListener(){}});return nodes.get(id)};
vm.runInNewContext(transferScript,{TextEncoder,TextDecoder,URLSearchParams,document:{getElementById:getNode},fetch:async()=>j({total:0,present:0,missing:0})});
const href=getNode('bookmarklet').href;assert(href.startsWith('javascript:'));
new vm.Script(decodeURIComponent(href.slice('javascript:'.length)));
// Exercise the direct-download UI against a fictitious file in a minimal DOM.
function fakeNode(tag='div'){
 return {tag,children:[],textContent:'',files:[],append(...children){this.children.push(...children)},replaceChildren(...children){this.children=[...children]},setAttribute(){},addEventListener(event,handler){this[event]=handler}};
}
const directNodes=new Map(),directNode=id=>{if(!directNodes.has(id))directNodes.set(id,fakeNode());return directNodes.get(id)};
let directUploaded=false;
vm.runInNewContext(transferScript,{
 TextEncoder,TextDecoder,URLSearchParams,Uint8Array,crypto,confirm:()=>true,
 document:{getElementById:directNode,createElement:fakeNode},
 fetch:async(path,init)=>{
  if(path==='/api/migration-attachments/list')return j({items:[{id:historicalId,name:'fictional.pdf',type:'application/pdf',present:directUploaded}]});
  if(path==='/api/migration-attachments/status')return j({total:1,present:directUploaded?1:0,missing:directUploaded?0:1});
  assert.equal(path,'/api/migration-attachments/'+historicalId);assert.equal(init.method,'POST');assert.equal(init.headers['x-renara-sha256'],await codec.hash(pdf));directUploaded=true;return j({status:'restored'});
 }
});
await new Promise(resolve=>setImmediate(resolve));
const directRow=directNode('direct-list').children[0];
const download=directRow.children[2].children[0];
assert.equal(download.href,'https://casa-renara-administracion.fabled-swift-0604.chatgpt.site/api/attachment/'+historicalId+'?download=1');
const filePicker=directNode('direct-files');filePicker.files=[{name:historicalId+'.pdf',size:pdf.length,arrayBuffer:async()=>pdf.buffer}];
await directNode('direct-bulk').click();
assert(directUploaded);assert.match(directNode('direct-status').textContent,/Restaurados y verificados: 1/);

assert.equal((await call('/restaurar-adjuntos','token-care')).status,403);
assert.equal((await call('/api/migration-attachments/status',null)).status,401);
assert.equal((await call('/api/migration-attachments/status','token-care')).status,403);
assert.equal((await call('/api/migration-attachments/list',null)).status,401);
assert.equal((await call('/api/migration-attachments/list','token-care')).status,403);
const priorBody=row.body,priorRevision=row.rev;
const restoredState=JSON.parse(priorBody);
restoredState.records.push({id:'historical',attachment:{id:historicalId,name:'fictional.pdf',type:'application/pdf'}});
row={...row,body:JSON.stringify(restoredState)};const stateBefore=row.body;
const target='/api/migration-attachments/'+historicalId;
// Native HTML has the download link and an upload form even without executing any script.
const rendered=await (await call('/restaurar-adjuntos','token-owner')).text();
assert(rendered.includes('https://casa-renara-administracion.fabled-swift-0604.chatgpt.site/api/attachment/'+historicalId+'?download=1'));
assert.match(rendered,/Descargar original/);
assert(rendered.includes('/api/migration-attachments/form/'+historicalId));
assert.match(rendered,/enctype="multipart\/form-data"/);
const nativePath='/api/migration-attachments/form/'+historicalId;
const nativeForm=(bytes=pdf,filename=historicalId+'.pdf',confirmed=false)=>{
 const f=new FormData();f.append('file',new Blob([bytes],{type:'application/pdf'}),filename);if(confirmed)f.append('confirmed','yes');return f;
};
assert.equal((await call(nativePath,'token-care',{origin:'https://renara.example.test'},'POST',nativeForm())).status,403);
assert.equal((await call(nativePath,'token-owner',{origin:'https://evil.example.test'},'POST',nativeForm())).status,403);
assert.match((await call(nativePath,'token-owner',{origin:'https://renara.example.test'},'POST',nativeForm(pdf,'other.pdf'))).headers.get('location'),/resultado=filename$/);
const nativeResponse=await call(nativePath,'token-owner',{origin:'https://renara.example.test'},'POST',nativeForm());
assert.equal(nativeResponse.status,303);assert.match(nativeResponse.headers.get('location'),/resultado=restored$/);
assert.match((await call(nativePath,'token-owner',{origin:'https://renara.example.test'},'POST',nativeForm(pdfOther))).headers.get('location'),/resultado=conflict$/);
assert.deepEqual([...new Uint8Array(await new Response((await bucket.get('attachment/'+historicalId)).body).arrayBuffer())],[...pdf]);
assert.equal(row.body,stateBefore);assert.equal(row.rev,priorRevision);
await bucket.delete('attachment/'+historicalId); // fictitious test object only

const headers=async bytes=>({origin:'https://renara.example.test','content-type':'application/pdf','x-renara-sha256':await codec.hash(bytes)});
assert.equal((await call('/api/migration-attachments/'+missingId,'token-owner',await headers(pdf),'POST',pdf)).status,404);
assert.equal((await call(target,'token-care',await headers(pdf),'POST',pdf)).status,403);
assert.equal((await call(target,'token-owner',{...await headers(pdf),origin:'https://evil.example.test'},'POST',pdf)).status,403);
assert.equal((await call(target,'token-owner',await headers(pdfOther),'POST',pdf)).status,400);
const jpeg=new Uint8Array([255,216,255,217]);assert.equal((await call(target,'token-owner',await headers(jpeg),'POST',jpeg)).status,400);
assert.deepEqual(await (await call('/api/migration-attachments/status','token-owner')).json(),{total:1,present:0,missing:1});
assert.deepEqual(await (await call('/api/migration-attachments/list','token-owner')).json(),{items:[{id:historicalId,name:'fictional.pdf',type:'application/pdf',present:false}]});
assert.deepEqual(await (await call(target,'token-owner',await headers(pdf),'POST',pdf)).json(),{status:'restored'});
assert.deepEqual(await (await call(target,'token-owner',await headers(pdf),'POST',pdf)).json(),{status:'already'});
const conflict=await call(target,'token-owner',await headers(pdfOther),'POST',pdfOther);
assert.equal(conflict.status,409);assert.deepEqual(await conflict.json(),{status:'conflict'});
assert.deepEqual([...new Uint8Array(await new Response((await bucket.get('attachment/'+historicalId)).body).arrayBuffer())],[...pdf]);
assert.deepEqual(await (await call('/api/migration-attachments/status','token-owner')).json(),{total:1,present:1,missing:0});
assert.deepEqual(await (await call('/api/migration-attachments/list','token-owner')).json(),{items:[{id:historicalId,name:'fictional.pdf',type:'application/pdf',present:true}]});
assert.equal(row.body,stateBefore);assert.equal(row.rev,priorRevision);
row={...row,body:priorBody};
console.log('PASS authenticated historical attachment migration: encryption, corruption rejection, authorization, no overwrite, identity mapping and verified checksum.');
const oldRow=row;row=null;assert.equal((await call('/api/state','token-owner')).status,503);assert.equal(row,null);row=oldRow;
console.log('PASS Supabase adapter: CAS, private object IO, token verification, rejected identity spoofing, role projection, CSRF, no automatic seed.');

