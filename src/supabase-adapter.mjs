// All requests in this module are server-side. Browser clients never receive the server key.
export function supabaseBase(env) {
  const url = new URL(env.SUPABASE_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Configuración de Supabase inválida.');
  return url.origin;
}
function serverHeaders(env) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Acceso a datos no configurado.');
  return {'apikey':key,'Authorization':'Bearer '+key};
}
async function checked(response) {
  if (!response.ok) throw new Error('No se pudo acceder al servicio de datos.');
  return response;
}
export function makeDB(env, transport=fetch) {
  const base=supabaseBase(env)+'/rest/v1/caja';
  const headers=serverHeaders(env);
  return {
    prepare(sql) {
      let args=[];
      return {
        bind(...values){args=values;return this;},
        async first(){
          if(sql!=='SELECT rev,body FROM caja WHERE id=1') throw new Error('Consulta no permitida.');
          const res=await checked(await transport(base+'?select=rev,body&id=eq.1',{headers}));
          const rows=await res.json();
          if(!Array.isArray(rows)||rows.length>1) throw new Error('Estado inválido.');
          if(!rows.length) return null;
          const row=rows[0];
          if(!Number.isSafeInteger(row.rev)||typeof row.body!=='string') throw new Error('Estado inválido.');
          return row;
        },
        async run(){
          if(sql!=='UPDATE caja SET rev=rev+1,body=? WHERE id=1 AND rev=?') throw new Error('Escritura no permitida.');
          const [body,rev]=args;
          if(typeof body!=='string'||!Number.isSafeInteger(rev)||rev<0||rev>=Number.MAX_SAFE_INTEGER) throw new Error('Revisión inválida.');
          JSON.parse(body);
          // Revision and record ID are compared in one atomic filtered Postgres PATCH.
          const r=await checked(await transport(base+'?id=eq.1&rev=eq.'+rev+'&select=rev',{
            method:'PATCH',headers:{...headers,'content-type':'application/json','prefer':'return=representation'},
            body:JSON.stringify({body,rev:rev+1})
          }));
          const rows=await r.json();
          if(!Array.isArray(rows)||rows.length>1||rows.some(x=>x.rev!==rev+1)) throw new Error('Respuesta de actualización inválida.');
          return {meta:{changes:rows.length}};
        }
      };
    }
  };
}
export function makeBucket(env, transport=fetch) {
  const base=supabaseBase(env)+'/storage/v1/object';
  const headers=serverHeaders(env);
  const bucket='renara-documents';
  function path(key){
    if(typeof key!=='string'||key.split('/').some(v=>!v||v==='.'||v==='..'||/[\\\x00-\x1f]/.test(v))) throw new Error('Ruta de almacenamiento inválida.');
    return bucket+'/'+key.split('/').map(encodeURIComponent).join('/');
  }
  return {
    async get(key){
      const r=await transport(base+'/authenticated/'+path(key),{headers});
      if(r.status===404)return null;
      // Some Storage versions report missing objects with HTTP 400 and a statusCode of 404.
      if(r.status===400){try{const x=await r.clone().json();if(String(x.statusCode)==='404')return null;}catch{}}
      await checked(r);
      return {body:r.body,httpMetadata:{contentType:r.headers.get('content-type')||'application/octet-stream'}};
    },
    async put(key,data,options={}){
      const contentType=options.httpMetadata?.contentType||'image/jpeg';
      await checked(await transport(base+'/'+path(key),{
        method:'POST',headers:{...headers,'content-type':contentType,'cache-control':'private, no-store','x-upsert':'true'},body:data
      }));
    },
    async putIfAbsent(key,data,options={}){
      const contentType=options.httpMetadata?.contentType||'application/octet-stream';
      await checked(await transport(base+'/'+path(key),{
        method:'POST',headers:{...headers,'content-type':contentType,'cache-control':'private, no-store','x-upsert':'false'},body:data
      }));
    },
    async delete(key){
      path(key);
      await checked(await transport(base+'/'+bucket,{method:'DELETE',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({prefixes:[key]})}));
    }
  };
}
