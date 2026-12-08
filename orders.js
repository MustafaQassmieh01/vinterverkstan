/* Loaded after the existing catalogue. A failed connection leaves the shareable list intact. */
(()=>{
 const form=document.querySelector('#request-form'), status=document.querySelector('#request-status'), eta=document.querySelector('#eta'), submit=document.querySelector('#request-submit');
 let variants=[],settings=null,remaining=0,connected=false,sending=false,lastReceipt='';
 const deadline=Date.parse('2026-12-17T00:00:00+01:00');
 const closed=()=>Date.now()>=deadline;
 const lines=()=>basket.map(x=>({sku:x.id+':'+x.size,color:x.color,qty:x.qty}));
 function refreshEta(){const rows=lines();submit.disabled=closed()||sending||!rows.length||(connected&&rows.some(x=>!variants.some(v=>v.id===x.sku&&v.enabled&&v.colors.includes(x.color))));eta.textContent=closed()?'Beställningstiden har gått ut (16 december). Planerad leverans 18–20 december.':'Beställ senast 16 december · Planerad leverans 18–20 december 2026. Vi bekräftar din leverans personligen.'}
 const previousRender=render;render=function(){previousRender();refreshEta()};refreshEta();
 async function load(){if(!VV.configured){status.textContent='Du kan skicka din förfrågan direkt via e-post.';return}
 try{const [v,s,q]=await Promise.all([VV.read('vv_variants','select=*'),VV.read('vv_settings','id=eq.1'),VV.rpc('vv_queue')]);variants=v;settings=s[0];remaining=Number(q.remaining_minutes);if(!settings)throw Error('Inställningar saknas');connected=true;
 for(const p of products)for(let i=0;i<p.sizes.length;i++){const a=variants.find(v=>v.id===p.id+':'+i);if(a)p.sizes[i][1]=a.price}
 document.querySelectorAll('#products select').forEach(el=>el.dispatchEvent(new Event('change')));render();
 if(!lastReceipt)status.textContent=closed()?'Beställningstiden har gått ut.':settings.accepting?'Förfrågan är inte bindande. Betala via Swish efter bekräftelse.':'Digital orderregistrering är pausad. Du kan skicka en icke-bindande förfrågan via e-post.';
 }catch(e){connected=false;status.textContent='Ordersystemet är inte tillgängligt just nu. Du kan skicka en förfrågan via e-post.';refreshEta()}}
 function showReceipt(ref,customer,contact,note,summary,total){
  const amount=money(total);
  const paymentText=['Hej Mustafa!','','Här är min order från Vinterverkstan.','Orderreferens: '+ref,'Namn: '+customer,'Kontakt: '+contact,'',summary,'','Preliminärt totalbelopp: '+amount,'Planerad leverans: 18–20 december 2026','Önskemål: '+(note||'Inga'),'','Swish: 0720243934','Betalning efter bekräftelse. Jag bifogar mitt betalningskvitto när betalningen är gjord.',''].join('\n');
  document.querySelector('#receipt-ref').textContent=ref;
  document.querySelector('#receipt-items').textContent=summary;
  document.querySelector('#receipt-total').textContent=amount;
  document.querySelector('#receipt-email').href='mailto:mustafa.qassmieh@gmail.com?subject='+encodeURIComponent('Vinterverkstan – Order '+ref)+'&body='+encodeURIComponent(paymentText);
  async function copyText(value){try{await navigator.clipboard.writeText(value);toast('Kopierat')}catch{window.prompt('Kopiera:',value)}}
  document.querySelector('#copy-swish').onclick=()=>copyText('0720243934');
  document.querySelector('#copy-receipt').onclick=()=>copyText(paymentText);
  const panel=document.querySelector('#payment-receipt');panel.hidden=false;panel.scrollIntoView({block:'nearest',behavior:'smooth'});
  return document.querySelector('#receipt-email').href;
 }
 async function notify(fields){const body=new URLSearchParams({'form-name':'order-request','bot-field':'',...fields});const response=await fetch('/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:body.toString(),signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Notification HTTP '+response.status);}
 form.addEventListener('submit',async e=>{
  e.preventDefault();refreshEta();if(submit.disabled)return;sending=true;submit.disabled=true;lastReceipt='';
  const data=new FormData(form),customer=String(data.get('customer')).trim(),contact=String(data.get('contact')).trim(),note=String(data.get('note')||''),items=lines();
  const lotta=document.querySelector('#lotta-discount').checked;
  const localRows=items.map(x=>{const [key,index]=x.sku.split(':');const p=products.find(p=>p.id===key);return {...x,name:p.name,size:p.sizes[+index][0],unit_price:p.sizes[+index][1]}});
  const subtotal=localRows.reduce((n,x)=>n+x.unit_price*x.qty,0);
  const count=localRows.reduce((n,x)=>n+x.qty,0);
  if(!customer||!contact||count>100||items.length>30){sending=false;status.textContent='Ange namn och kontaktuppgifter. Max 100 produkter och 30 rader.';refreshEta();return}
  const format=(rows,discount)=>rows.map(x=>x.qty+' × Nr '+productNumbers[x.sku.split(':')[0]]+' '+x.name+' · '+x.size+' · '+colors[x.color][0]+' · '+money(x.unit_price*x.qty)).join('\n')+(discount>0?'\nLotta-rabatt (10 %): −'+money(discount):'');
  let discount=lotta&&count>=2?Math.round(subtotal*10)/100:0,total=Math.round((subtotal-discount)*100)/100,summary=format(localRows,discount);
  let ref='MAIL-'+(typeof crypto.randomUUID==='function'?crypto.randomUUID().toUpperCase():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()),saved=false;
  if(connected&&settings?.accepting){
   try{const result=await VV.rpc('vv_submit_lotta',{p_customer:customer,p_contact:contact,p_note:note,p_lines:items,p_lotta:lotta});ref=result.order_number||result.id.slice(0,8).toUpperCase();total=Number(result.total);summary=format(result.lines,Number(result.discount));saved=true;}
   catch(err){sending=false;status.textContent='Kunde inte spara ordern: '+err.message+'. Försök igen eller kopiera listan och kontakta oss via e-post.';refreshEta();return}
  }
  const email=showReceipt(ref,customer,contact,note,summary,total);
  lastReceipt=saved?'Förfrågan sparad! Ordernummer: '+ref+'. Skicka det förifyllda mejlet.':'E-postförfrågan '+ref+' är förberedd. Den skickas först när du trycker på Skicka i ditt e-postprogram.';
  status.textContent=lastReceipt;
  // Do not empty the local basket until a database order has actually been saved.
  if(saved){basket=[];document.querySelector('#lotta-discount').checked=false;render();form.reset();}
  sending=false;refreshEta();
  window.location.href=email;
  if(saved)notify({reference:ref,customer,contact,email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)?contact:'',products:summary,total:money(total),note,delivery:'18–20 december 2026'}).catch(err=>console.warn('Order saved; email notification submission failed:',err.message));

 });

 load();setInterval(()=>{refreshEta();if(!sending&&VV.configured)load()},60000);
})();
