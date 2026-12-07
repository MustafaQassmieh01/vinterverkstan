/* Loaded after the existing catalogue. A failed connection leaves the shareable list intact. */
(()=>{
 const form=document.querySelector('#request-form'), status=document.querySelector('#request-status'), eta=document.querySelector('#eta'), submit=document.querySelector('#request-submit');
 let variants=[],settings=null,remaining=0,connected=false,sending=false,lastReceipt='';
 const deadline=Date.parse('2026-12-17T00:00:00+01:00');
 const closed=()=>Date.now()>=deadline;
 const lines=()=>basket.map(x=>({sku:x.id+':'+x.size,color:x.color,qty:x.qty}));
 function refreshEta(){const rows=lines();submit.disabled=closed()||sending||!connected||!settings?.accepting||!rows.length||rows.some(x=>!variants.some(v=>v.id===x.sku&&v.enabled&&v.colors.includes(x.color)));eta.textContent=closed()?'Beställningstiden har gått ut (16 december). Planerad leverans 18–20 december.':'Beställ senast 16 december · Planerad leverans 18–20 december 2026. Vi bekräftar din leverans personligen.'}
 const previousRender=render;render=function(){previousRender();refreshEta()};refreshEta();
 async function load(){if(!VV.configured){status.textContent='Digital beställning är inte aktiverad. Dela önskelistan istället.';return}
 try{const [v,s,q]=await Promise.all([VV.read('vv_variants','select=*'),VV.read('vv_settings','id=eq.1'),VV.rpc('vv_queue')]);variants=v;settings=s[0];remaining=Number(q.remaining_minutes);if(!settings)throw Error('Inställningar saknas');connected=true;
 for(const p of products)for(let i=0;i<p.sizes.length;i++){const a=variants.find(v=>v.id===p.id+':'+i);if(a)p.sizes[i][1]=a.price}
 document.querySelectorAll('#products select').forEach(el=>el.dispatchEvent(new Event('change')));render();
 if(!lastReceipt)status.textContent=closed()?'Beställningstiden har gått ut.':settings.accepting?'Förfrågan är inte bindande. Betala via Swish efter bekräftelse.':'Beställningar är pausade. Du kan fortfarande dela önskelistan.';
 }catch(e){connected=false;status.textContent='Kunde inte hämta aktuell leveranstid. Dela önskelistan istället.';refreshEta()}}
 function showReceipt(id,customer,contact,note,summary,total){
  const ref=id.slice(0,8).toUpperCase(), amount=money(total);
  const paymentText=['Hej Mustafa!','','Här är min order från Vinterverkstan.','Orderreferens: '+ref,'Namn: '+customer,'Kontakt: '+contact,'',summary,'','Preliminärt totalbelopp: '+amount,'Planerad leverans: 18–20 december 2026','Önskemål: '+(note||'Inga'),'','Swish: 0720243934','Betalning efter bekräftelse. Jag bifogar mitt betalningskvitto när betalningen är gjord.',''].join('\n');
  document.querySelector('#receipt-ref').textContent=ref;
  document.querySelector('#receipt-items').textContent=summary;
  document.querySelector('#receipt-total').textContent=amount;
  document.querySelector('#receipt-email').href='mailto:mustafa.qassmieh@gmail.com?subject='+encodeURIComponent('Vinterverkstan – Order '+ref)+'&body='+encodeURIComponent(paymentText);
  async function copyText(value){try{await navigator.clipboard.writeText(value);toast('Kopierat')}catch{window.prompt('Kopiera:',value)}}
  document.querySelector('#copy-swish').onclick=()=>copyText('0720243934');
  document.querySelector('#copy-receipt').onclick=()=>copyText(paymentText);
  const panel=document.querySelector('#payment-receipt');panel.hidden=false;panel.scrollIntoView({block:'nearest',behavior:'smooth'});
 }
 async function notify(fields){const body=new URLSearchParams({'form-name':'order-request','bot-field':'',...fields});const response=await fetch('/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:body.toString(),signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Notification HTTP '+response.status);}
 form.addEventListener('submit',async e=>{
  e.preventDefault();refreshEta();if(submit.disabled)return;sending=true;submit.disabled=true;lastReceipt='';
  const data=new FormData(form),customer=String(data.get('customer')).trim(),contact=String(data.get('contact')).trim(),note=String(data.get('note')||''),items=lines();
  let summary=items.map(x=>{const v=variants.find(v=>v.id===x.sku);return x.qty+' × Nr '+productNumbers[x.sku.split(':')[0]]+' '+v.name+' · '+v.size_label+' · '+colors[x.color][0]+' · '+money(v.price*x.qty)}).join('\n');
  let total; const lotta=document.querySelector('#lotta-discount').checked;
  let id;
  try{const result=await VV.rpc('vv_submit_lotta',{p_customer:customer,p_contact:contact,p_note:note,p_lines:items,p_lotta:lotta});id=result.id;total=Number(result.total);summary=result.lines.map(x=>x.qty+' × Nr '+productNumbers[x.sku.split(':')[0]]+' '+x.name+' · '+x.size+' · '+colors[x.color][0]+' · '+money(x.unit_price*x.qty)).join('\n');if(Number(result.discount)>0)summary+='\nLotta-rabatt (10 %): −'+money(Number(result.discount));}
  catch(err){sending=false;status.textContent='Förfrågan skickades inte: '+err.message;refreshEta();return}
  // The database is the source of truth. Never resubmit the order if its email alert fails.
  basket=[];document.querySelector('#lotta-discount').checked=false;render();form.reset();
  lastReceipt='Förfrågan mottagen! Referens: '+id.slice(0,8).toUpperCase()+'. Vi bekräftar pris och leverans 18–20 december personligen.';
  status.textContent=lastReceipt;
  showReceipt(id,customer,contact,note,summary,total);
  try{await notify({reference:id,customer,contact,email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)?contact:'',products:summary,total:money(total),note,delivery:'18–20 december 2026'})}
  catch(err){console.warn('Order saved; email notification submission failed:',err.message)}
  finally{sending=false;refreshEta()}
 });

 load();setInterval(()=>{refreshEta();if(!sending&&VV.configured)load()},60000);
})();
