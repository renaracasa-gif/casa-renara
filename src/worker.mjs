import application from '../dist/server/index.js';
import {makeDB,makeBucket,supabaseBase} from './supabase-adapter.mjs';
import {attachmentTransfer} from './attachment-transfer.mjs';

const cookieName='__Host-renara_session',refreshName='__Host-renara_refresh_v2',legacyRefreshName='__Host-renara_refresh';
// The longest widely supported persistent cookie duration. Each successful
// refresh starts a new window; only the short-lived access token grants access.
const refreshLifetime=400*24*60*60;
function secureCookie(name,token,maxAge){return name+'='+encodeURIComponent(token)+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.max(0,Math.floor(maxAge||0));}
function sessionCookie(token,maxAge){return secureCookie(cookieName,token,Math.min(3600,maxAge||0));}
function refreshCookie(token){return secureCookie(refreshName,token,token?refreshLifetime:0);}
function withCookies(response,cookies){const headers=new Headers(response.headers);for(const value of cookies)headers.append('set-cookie',value);return new Response(response.body,{status:response.status,headers});}
const clearLegacyRefresh=()=>secureCookie(legacyRefreshName,'',0);
function tokenCookies(data){return [sessionCookie(data.access_token,data.expires_in),refreshCookie(data.refresh_token||''),clearLegacyRefresh()];}
const clearCookies=()=>[sessionCookie('',0),refreshCookie(''),clearLegacyRefresh()];
function cookie(req,name=cookieName){
  try{return decodeURIComponent((req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'');}
  catch{return '';}
}
const noStore={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','x-frame-options':'DENY'};
const error=(message,status)=>Response.json({error:message},{status,headers:noStore});
// Only a single explicitly authorized local destination may be retained through login.
const loginDestination=next=>next==='/restaurar-adjuntos'?next:'/';
const loginURL=(next,failed=false)=>'/login'+(failed?'?error=1':'')+(loginDestination(next)==='/'?'':(failed?'&':'?')+'next='+encodeURIComponent(loginDestination(next)));
function loginPage(failed=false,next='/'){
  const nonce=crypto.randomUUID();
  return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="renara-release" content="admin-managed-passwords-v5 resident-receipts-v1 monthly-peer-kpis-v2 inventory-photos-v1 activity-evidence-v1 resident-balances-v1 resident-status-colors-v1 resident-receipts-server-v2 session-renewal-v1 enrollment-status-v1 staff-hire-date-v1 monthly-reconciliation-v1 pharmacy-prn-v1 persistent-session-v2 pantry-stock-v1 pantry-corrections-v1 food-planning-v1 pantry-receipts-v1 market-only-planning-v1 weekly-payroll-cross-month-v1 payroll-receipt-corrections-v1 pharmacy-prn-replacement-v1 photo-mobile-reliability-v1 pharmacy-batch-receipt-v1 pharmacy-unified-ficha-v1 cleaning-inventory-v1 equipment-photo-gallery-v1 pharmacy-stock-reliability-v2 pharmacy-administration-daily-v4 requests-approval-only-v1"><title>Casa Renara · Acceso</title><style>body{margin:0;background:#f3f5f0;font-family:system-ui;color:#20382e;display:grid;min-height:100vh;place-items:center}main{background:white;padding:32px;border:1px solid #d2d9d2;border-radius:20px;max-width:420px;width:calc(100% - 80px)}h1{font-family:Georgia,serif;font-weight:400}label{display:block;margin:16px 0;font-weight:600}input,button{display:block;width:100%;box-sizing:border-box;padding:14px;border-radius:9px;border:1px solid #b5c1b7;font:inherit;margin-top:6px}button{background:#294c3b;color:white;border:0;cursor:pointer}.error{color:#9a342c}</style><main><h1>Casa Renara</h1><p>Portal privado. Acceso exclusivo a personal autorizado.</p>'+(failed?'<p class="error">No se pudo iniciar sesión. Revisa tus datos o contacta a administración.</p>':'')+'<form method="post" action="/auth/login"><input type="hidden" name="next" value="'+loginDestination(next)+'"><label>Correo electrónico<input type="email" name="email" autocomplete="username" maxlength="254" required></label><label>Contraseña<input type="password" name="password" autocomplete="current-password" maxlength="1024" required></label><button type="submit">Iniciar sesión</button></form><p>Si olvidaste tu contraseña, solicita ayuda a administración.</p></main><script nonce="'+nonce+'">if(location.hash)history.replaceState(null,"",location.pathname+location.search);'+(failed?'':'else fetch("/auth/session",{cache:"no-store",credentials:"same-origin"}).then(r=>{if(r.status===204)location.replace('+JSON.stringify(loginDestination(next))+')}).catch(()=>{});')+'</script></html>',{headers:{...noStore,'content-type':'text/html;charset=utf-8','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
function redirect(url,extra={}){
  return new Response(null,{status:303,headers:{...noStore,location:url,...extra}});
}
async function verifyUser(env,token,transport){
  if(!token||token.length>12000||!env.SUPABASE_PUBLISHABLE_KEY)return null;
  const res=await transport(supabaseBase(env)+'/auth/v1/user',{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,authorization:'Bearer '+token}});
  if(res.status===401||res.status===403)return null;
  if(!res.ok)throw Error('Verificación temporalmente no disponible.');
  const u=await res.json();
  if(!u?.id||typeof u.email!=='string'||!u.email_confirmed_at)return null;
  return {id:u.id,email:u.email.trim().toLowerCase()};
}
export function createWorker({transport=fetch,core=application}={}){
  // Each request uses its own Auth exchange. Supabase's refresh-token rotation
  // reuse window supports concurrent requests without sharing I/O across isolates.
  async function rotate(env,token){
    if(!token||token.length>4096||!env.SUPABASE_PUBLISHABLE_KEY)return null;
    const res=await transport(supabaseBase(env)+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:JSON.stringify({refresh_token:token})});
    if([400,401,403].includes(res.status))return null;
    if(!res.ok)throw Error('Renovación temporalmente no disponible.');
    const data=await res.json();
    if(typeof data.access_token!=='string'||typeof data.refresh_token!=='string'||!data.refresh_token||!(data.expires_in>0))throw Error('Respuesta de renovación inválida.');
    const user=await verifyUser(env,data.access_token,transport);
    if(!user)return null;
    return {data,user};
  }
  // Existing 24-hour renewal cookies are upgraded on the first authenticated
  // request, even when the access token is still valid. Never overwrite a
  // rotated refresh token with one copied from a parallel, older request.
  const refreshToken=request=>cookie(request,refreshName)||cookie(request,legacyRefreshName);
  async function authenticate(request,env){
    const access=cookie(request),current=cookie(request,refreshName),legacy=cookie(request,legacyRefreshName);
    let user=await verifyUser(env,access,transport),renewed=[];
    if((!user||!current&&legacy)&&(current||legacy)){
      const result=await rotate(env,current||legacy);
      user=result?.user||null;
      if(result)renewed=tokenCookies(result.data);
    }
    return {user,renewed,hasCookies:!!(access||current||legacy)};
  }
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
        return withCookies(redirect(next),tokenCookies(data));
      }
      if(path==='/auth/logout'&&request.method==='POST'){
        if(request.headers.get('origin')!==url.origin)return error('Origen inválido.',403);
        // Only revoke this device's session. Clear both cookies even if Auth is unavailable.
        try{
          let token=cookie(request);
          if(!await verifyUser(env,token,transport))token=(await rotate(env,refreshToken(request)))?.data.access_token;
          if(token)await transport(supabaseBase(env)+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,authorization:'Bearer '+token}});
        }catch{}
        return withCookies(redirect('/login'),clearCookies());
      }
      // A same-origin probe lets an existing session resume automatically when
      // a navigation from another app initially omitted Strict cookies.
      if(path==='/auth/session'&&request.method==='GET'){
        const {user,renewed,hasCookies}=await authenticate(request,env);
        return user?withCookies(new Response(null,{status:204,headers:noStore}),renewed):withCookies(error('No hay una sesión activa.',401),hasCookies?clearCookies():[]);
      }
      if(path.startsWith('/auth/'))return error('Ruta desconocida.',404);
      if(!['GET','HEAD'].includes(request.method)&&request.headers.get('origin')!==url.origin)return error('Origen inválido.',403);
      const {user,renewed,hasCookies}=await authenticate(request,env);
      if(!user)return withCookies(path.startsWith('/api/')?error('Tu sesión expiró. Vuelve a iniciar sesión.',401):redirect(loginURL(path)),hasCookies?clearCookies():[]);
      if(path==='/restaurar-adjuntos'||path.startsWith('/api/migration-attachments/'))return withCookies(await attachmentTransfer(request,user,env,makeDB(env,transport),makeBucket(env,transport)),renewed);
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
      return withCookies(new Response(response.body,{status:response.status,headers:responseHeaders}),renewed);
    }catch{return error('El servicio no está disponible. Contacta a administración.',503);}
  }};
}
export default createWorker();
