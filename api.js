/* Shared browser API; admin token stays in sessionStorage. */
const VV=(()=>{
 const c=window.VV_CONFIG||{}, url=(c.url||'').replace(/\/$/,'');
 const configured=/^https:\/\/[a-z0-9.-]+$/.test(url)&&typeof c.key==='string'&&c.key.startsWith('sb_publishable_');
 let token='';try{token=sessionStorage.getItem('vv-admin-token')||''}catch{}
 async function req(path,method='GET',body,auth=false){
  if(!configured)throw Error('Supabase är inte konfigurerat.');
  const headers={apikey:c.key,'Content-Type':'application/json'};
  if(auth&&token)headers.Authorization='Bearer '+token;
  if(method==='PATCH'||method==='DELETE')headers.Prefer='return=representation';
  const r=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const t=await r.text();let data;try{data=JSON.parse(t)}catch{data=t}
  if(!r.ok)throw Error(data?.message||data?.msg||data?.error_description||('HTTP '+r.status));return data;
 }
 return {configured,hasSession:()=>!!token,async login(email,password){const r=await req('/auth/v1/token?grant_type=password','POST',{email,password});token=r.access_token;sessionStorage.setItem('vv-admin-token',token)},logout(){token='';sessionStorage.removeItem('vv-admin-token')},read:(table,query='',auth=false)=>req('/rest/v1/'+table+'?'+query,'GET',undefined,auth),patch:(table,query,body)=>req('/rest/v1/'+table+'?'+query,'PATCH',body,true),remove:(table,query)=>req('/rest/v1/'+table+'?'+query,'DELETE',undefined,true),rpc:(name,body={},auth=false)=>req('/rest/v1/rpc/'+name,'POST',body,auth),
 estimate(lines,variants,settings,remaining){let minutes=0;for(const x of lines){const v=variants.find(v=>v.id===x.sku);if(!v||!v.enabled||v.minutes==null)return null;minutes+=x.qty*v.minutes}const days=Math.ceil((remaining+minutes*(1+settings.buffer_pct/100))/(settings.daily_hours*60))+settings.extra_days;return {minutes,days};}};
})();
