/* Loaded after the existing catalogue. A failed connection leaves the shareable list intact. */
(()=>{
 const form=document.querySelector('#request-form'), status=document.querySelector('#request-status'), eta=document.querySelector('#eta'), submit=document.querySelector('#request-submit');
 let variants=[],settings=null,remaining=0,connected=false,sending=false;
 const deadline=Date.parse('2026-12-17T00:00:00+01:00');
 const closed=()=>Date.now()>=deadline;
 const lines=()=>basket.map(x=>({sku:x.id+':'+x.size,color:x.color,qty:x.qty}));
 function refreshEta(){const rows=lines();submit.disabled=closed()||sending||!connected||!settings?.accepting||!rows.length||rows.some(x=>!variants.some(v=>v.id===x.sku&&v.enabled&&v.colors.includes(x.color)));eta.textContent=closed()?'Beställningstiden har gått ut (16 december). Planerad leverans 18–20 december.':'Beställ senast 16 december · Planerad leverans 18–20 december 2026. Vi bekräftar din leverans personligen.'}
 const previousRender=render;render=function(){previousRender();refreshEta()};refreshEta();
 async function load(){if(!VV.configured){status.textContent='Digital beställning är inte aktiverad. Dela önskelistan istället.';return}
 try{const [v,s,q]=await Promise.all([VV.read('vv_variants','select=*'),VV.read('vv_settings','id=eq.1'),VV.rpc('vv_queue')]);variants=v;settings=s[0];remaining=Number(q.remaining_minutes);if(!settings)throw Error('Inställningar saknas');connected=true;
 for(const p of products)for(let i=0;i<p.sizes.length;i++){const a=variants.find(v=>v.id===p.id+':'+i);if(a)p.sizes[i][1]=a.price}
 document.querySelectorAll('#products select').forEach(el=>el.dispatchEvent(new Event('change')));render();
 status.textContent=closed()?'Beställningstiden har gått ut.':settings.accepting?'Förfrågan är inte bindande. Betala via Swish efter bekräftelse.':'Beställningar är pausade. Du kan fortfarande dela önskelistan.';
 }catch(e){connected=false;status.textContent='Kunde inte hämta aktuell leveranstid. Dela önskelistan istället.';refreshEta()}}
 form.addEventListener('submit',async e=>{e.preventDefault();refreshEta();if(submit.disabled)return;sending=true;submit.disabled=true;const data=new FormData(form);try{const id=await VV.rpc('vv_submit',{p_customer:String(data.get('customer')),p_contact:String(data.get('contact')),p_note:String(data.get('note')||''),p_lines:lines()});basket=[];sending=false;render();form.reset();status.textContent='Förfrågan mottagen! Referens: '+id.slice(0,8)+'. Vi bekräftar pris och leverans 18–20 december personligen.'}catch(err){sending=false;status.textContent='Förfrågan skickades inte: '+err.message;refreshEta()}});
 load();setInterval(()=>{refreshEta();if(!sending&&VV.configured)load()},60000);
})();
