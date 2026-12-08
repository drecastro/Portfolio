(() => {
 'use strict';

 const prefix='inventario:contagem:v1:';
 let running=false, timer=null;
 const feedback=new Map();
 const account=()=>me && profile && !profile.must_change_password ? String(me.id) : null;
 const ownerPrefix=owner=>prefix+owner+':';
 const storageError='Não foi possível guardar a contagem neste aparelho. O lançamento não foi enviado.';
 const hardFailures=new Set(['submission_conflict','inventory_not_found','product_not_in_inventory','product_discontinued','invalid_location','invalid_count','invalid_submission']);

 function pending(owner) {
  if (!owner) return [];
  const start=ownerPrefix(owner), records=[];
  for(let index=0;index<window.demoStorage.length;index++){
   const key=window.demoStorage.key(index);
   if(!key?.startsWith(start))continue;
   const value=window.demoStorage.getItem(key);
   if(value)records.push({key,...JSON.parse(value)});
  }
  return records.sort((a,b)=>a.created-b.created);
 }

 function render() {
  renderFeedback();
  const panel=document.getElementById('countDeliveryStatus');
  if(!panel)return;
  let items;
  try{items=pending(account())}catch{
   panel.hidden=false;
   panel.textContent='As contagens guardadas neste aparelho estão indisponíveis.';
   return;
  }
  panel.hidden=items.length===0;
  panel.replaceChildren();
  if(!items.length)return;
  const heading=document.createElement('strong');
  heading.textContent=items.length+' contagens aguardando confirmação';
  const list=document.createElement('ul');
  for(const item of items){
   const row=document.createElement('li');
   row.textContent='Inventário #'+item.payload.inventory_id+' · '+item.label+' · '+item.payload.quantity+' — '+(item.issue||'Pendente de envio');
   list.append(row);
  }
  const retry=document.createElement('button');
  retry.type='button';
  retry.className='secondary';
  retry.textContent='Tentar enviar';
  retry.disabled=running||!navigator.onLine||items.every(item=>item.hard);
  retry.onclick=resume;
  panel.append(heading,list,retry);
 }

 function renderFeedback(){
  const panel=document.getElementById('countDeliveryFeedback');
  if(!panel)return;
  const state=feedback.get(account());
  if(!state){panel.replaceChildren();return}
  if(panel.dataset.deliveryKey===state.id+':'+state.status)return;
  panel.dataset.deliveryKey=state.id+':'+state.status;
  panel.dataset.deliveryStatus=state.status;
  const title=document.createElement('strong');
  title.textContent=state.status==='confirmed'?'✓ Confirmada':state.status==='cancelled'?'Lançamento cancelado no servidor':'Guardada no aparelho';
  const context=document.createElement('small');context.className='cell-detail';
  context.textContent=state.label+(state.status==='pending'?' · Aguardando o servidor':'');
  panel.replaceChildren(title,context);
 }

 function enqueue(payload,label) {
  const owner=account();
  if(!owner)throw new Error('Entre na sua conta para guardar a contagem.');
  if(!Number.isSafeInteger(payload.location_id)||payload.location_id<1)throw new Error('Selecione o local da contagem.');
  const record={payload:{...payload,submission_id:Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')},label,created:Date.now()};
  try{
   const key=ownerPrefix(owner)+record.payload.submission_id;
   const saved=JSON.stringify(record);
   window.demoStorage.setItem(key,saved);
   if(window.demoStorage.getItem(key)!==saved)throw new Error(storageError);
  }catch{throw new Error(storageError);}
  feedback.set(owner,{id:record.payload.submission_id,label,status:'pending'});
  render();
 }

 async function resume() {
  render();
  const owner=account();
  if(running||!owner||!navigator.onLine)return;
  clearTimeout(timer);
  let items;
  try{items=pending(owner).filter(item=>!item.hard)}catch{return;}
  if(!items.length)return;
  running=true;
  render();
  let confirmed=0,cancelled=0,again=false;
  try{
   for(const item of items){
    if(account()!==owner||!navigator.onLine)break;
    if(!window.demoStorage.getItem(item.key))continue;
    try{
     const result=await apiRequest('create_count_entry',item.payload);
     if(!Number.isSafeInteger(Number(result.entry?.id))||Number(result.entry.id)<1)throw new Error('Confirmação inválida.');
     window.demoStorage.removeItem(item.key);
     const latest=feedback.get(owner);
     if(!latest||latest.id===item.payload.submission_id)
      feedback.set(owner,{id:item.payload.submission_id,label:item.label,status:result.entry.cancelled?'cancelled':'confirmed'});
     if(result.entry.cancelled)cancelled++;else confirmed++;
    }catch(error){
     if(!window.demoStorage.getItem(item.key))continue;
     const {key,...record}=item;
     record.hard=hardFailures.has(error.code);
     record.issue=error.code==='network_error'||error.code==='request_timeout'?'Pendente de envio':error.message;
     window.demoStorage.setItem(key,JSON.stringify(record));
     if(!record.hard)again=true;
     if(!error.status||error.status===401||error.status===403||error.status===429||error.status>=500)break;
    }
   }
  }catch{
   again=true;
  }finally{
   running=false;
   render();
   if(account()===owner&&navigator.onLine&&hasRetryable(owner))timer=setTimeout(resume,again?30000:0);
  }
  if(account()===owner&&(confirmed||cancelled)){
   msg=cancelled?'Envio conferido. Há lançamento já cancelado no servidor.':confirmed===1?'Contagem confirmada pelo servidor.':confirmed+' contagens confirmadas pelo servidor.';
   if(page==='contagem'&&!document.getElementById('qty')?.value&&document.activeElement?.id!=='productSearch'){
    await load().catch(()=>{});
   }
  }
 }

 function hasRetryable(owner, inventoryId=null) {
  try{return pending(owner).some(item=>!item.hard&&(inventoryId===null||Number(item.payload.inventory_id)===Number(inventoryId)))}
  catch{return false;}
 }

 window.countDelivery={enqueue,resume,render,hasPendingFor:inventoryId=>hasRetryable(account(),inventoryId)};
 window.addEventListener('pagehide',()=>{
  if(!me||preview)return;
  let entries=[];
  try{entries=pending(account()).filter(item=>!item.hard).slice(0,40).map(item=>item.payload)}catch{}
  const body=JSON.stringify({action:'leave_inventory_session',owner_id:String(me.id),pending:entries});
  if(navigator.sendBeacon?.('/api.php',new Blob([body],{type:'application/json'})))return;
  window.demoFetch('/api.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body,keepalive:true}).catch(()=>{});
 });
 window.addEventListener('pageshow',event=>{if(event.persisted&&!preview)load().catch(()=>{});});
 window.addEventListener('online',resume);
 window.addEventListener('offline',render);
 window.addEventListener('storage',event=>{if(event.key===null||event.key.startsWith(prefix))render();});
 resume();
})();

