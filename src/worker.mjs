import application from '../dist/server/index.js';
import {makeDB,makeBucket,supabaseBase} from './supabase-adapter.mjs';
import {attachmentTransfer} from './attachment-transfer.mjs';

const cookieName='__Host-renara_session';
function sessionCookie(token,maxAge){
  return cookieName+'='+encodeURIComponent(token)+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.max(0,Math.min(3600,Math.floor(maxAge||0)));
}
function cookie(req){
  try{return decodeURIComponent((req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'');}
  catch{return '';}
}
const noStore={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','x-frame-options':'DENY'};
const error=(message,status)=>Response.json({error:message},{status,headers:noStore});
// Only a single explicitly authorized local destination may be retained through login.
const loginDestination=next=>next==='/restaurar-adjuntos'?next:'/';
const loginURL=(next,failed=false)=>'/login'+(failed?'?error=1':'')+(loginDestination(next)==='/'?'':(failed?'&':'?')+'next='+encodeURIComponent(loginDestination(next)));
function loginPage(failed=false,next='/'){
  const nonce=crypto.randomUUID();
  return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="renara-release" content="admin-managed-passwords-v5 resident-receipts-v1 monthly-peer-kpis-v2 inventory-photos-v1 activity-evidence-v1 resident-balances-v1 resident-status-colors-v1"><title>Casa Renara · Acceso</title><style>body{margin:0;background:#f3f5f0;font-family:system-ui;color:#20382e;display:grid;min-height:100vh;place-items:center}main{background:white;padding:32px;border:1px solid #d2d9d2;border-radius:20px;max-width:420px;width:calc(100% - 80px)}h1{font-family:Georgia,serif;font-weight:400}label{display:block;margin:16px 0;font-weight:600}input,button{display:block;width:100%;box-sizing:border-box;padding:14px;border-radius:9px;border:1px solid #b5c1b7;font:inherit;margin-top:6px}button{background:#294c3b;color:white;border:0;cursor:pointer}.error{color:#9a342c}</style><main><h1>Casa Renara</h1><p>Portal privado. Acceso exclusivo a personal autorizado.</p>'+(failed?'<p class="error">No se pudo iniciar sesión. Revisa tus datos o contacta a administración.</p>':'')+'<form method="post" action="/auth/login"><input type="hidden" name="next" value="'+loginDestination(next)+'"><label>Correo electrónico<input type="email" name="email" autocomplete="username" maxlength="254" required></label><label>Contraseña<input type="password" name="password" autocomplete="current-password" maxlength="1024" required></label><button type="submit">Iniciar sesión</button></form><p>Si olvidaste tu contraseña, solicita ayuda a administración.</p></main><script nonce="'+nonce+'">if(location.hash)history.replaceState(null,"",location.pathname+location.search)</script></html>',{headers:{...noStore,'content-type':'text/html;charset=utf-8','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
function redirect(url,extra={}){
  return new Response(null,{status:303,headers:{...noStore,location:url,...extra}});
}
async function verifyUser(env,token,transport){
  if(!token||token.length>12000||!env.SUPABASE_PUBLISHABLE_KEY)return null;
  const res=await transport(supabaseBase(env)+'/auth/v1/user',{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,authorization:'Bearer '+token}});
  if(!res.ok)return null;
  const u=await res.json();
  if(!u?.id||typeof u.email!=='string'||!u.email_confirmed_at)return null;
  return {id:u.id,email:u.email.trim().toLowerCase()};
}
export function createWorker({transport=fetch,core=application}={}){
  return {async fetch(request,env){
    try{
      const url=new URL(request.url),path=url.pathname;
      if(url.protocol!=='https:'&&url.hostname!=='localhost')return error('Se requiere una conexión segura.',400);
      if(path==='/login'&&request.method==='GET')return loginPage(url.searchParams.has('error'),loginDestination(url.searchParams.get('next')));
      // Password management is performed only by administration in Supabase.
      // Never accept or exchange invitation/recovery tokens at the Renara portal.
      if(path==='/reset-password'&&request.method==='GET')return redirect('/login');
      if(path==='/reset-password'||path==='/auth/recover')return error('Contacta a administración para gestionar tu contraseña.',403);
      if(path==='/auth/login'&&request.method==='POST'){
        if(request.headers.get('origin')!==url.origin)return error('Origen inválido.',403);
        if(!env.SUPABASE_PUBLISHABLE_KEY||!env.RENARA_ADMIN_EMAIL)return error('Autenticación pendiente de configurar.',503);
        if(Number(request.headers.get('content-length')||0)>12000)return error('Solicitud inválida.',400);
        const form=await request.formData(),email=String(form.get('email')||'').trim().toLowerCase(),password=String(form.get('password')||'');
        const next=loginDestination(form.get('next'));
        if(!email||email.length>254||!password||password.length>1024)return redirect(loginURL(next,true));
        const r=await transport(supabaseBase(env)+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:JSON.stringify({email,password})});
        if(!r.ok)return redirect(loginURL(next,true));
        const data=await r.json(),user=await verifyUser(env,data.access_token,transport);
        if(!user)return redirect(loginURL(next,true));
        return redirect(next,{'set-cookie':sessionCookie(data.access_token,data.expires_in)});
      }
      if(path==='/auth/logout'&&request.method==='POST'){
        if(request.headers.get('origin')!==url.origin)return error('Origen inválido.',403);
        // No refresh token is persisted. Delete the browser's short-lived access token.
        return redirect('/login',{'set-cookie':sessionCookie('',0)});
      }
      if(path.startsWith('/auth/'))return error('Ruta desconocida.',404);
      const user=await verifyUser(env,cookie(request),transport);
      if(!user)return path.startsWith('/api/')?error('Tu sesión expiró. Vuelve a iniciar sesión.',401):redirect(loginURL(path));
      if(path==='/restaurar-adjuntos'||path.startsWith('/api/migration-attachments/'))return await attachmentTransfer(request,user,env,makeDB(env,transport),makeBucket(env,transport));
      // Ignore all identity headers supplied by the browser. Only a validated Supabase session
      // can create the trusted identity consumed by the existing server role checks.
      const headers=new Headers(request.headers);
      headers.delete('oai-authenticated-user-id');
      headers.delete('oai-authenticated-user-email');
      headers.delete('authorization');
      headers.delete('cookie');
      headers.set('oai-authenticated-user-id',String(user.id));
      headers.set('oai-authenticated-user-email',user.email);
      // Explicitly disable legacy secret batches: restored operations.access is authoritative.
      const safeEnv={ASSETS:env.ASSETS,RENARA_ADMIN_EMAIL:env.RENARA_ADMIN_EMAIL,DB:makeDB(env,transport),BUCKET:makeBucket(env,transport)};
      const response=await core.fetch(new Request(request,{headers}),safeEnv);
      const responseHeaders=new Headers(response.headers);
      for(const [k,v] of Object.entries(noStore))responseHeaders.set(k,v);
      // Never expose upstream service errors, tokens, or caches.
      return new Response(response.body,{status:response.status,headers:responseHeaders});
    }catch{return error('El servicio no está disponible. Contacta a administración.',503);}
  }};
}
export default createWorker();
