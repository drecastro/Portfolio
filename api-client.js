(()=>{
  const request=async body=>{
    try{const r=await window.demoFetch('/api.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return await r.json()}
    catch(e){return {data:null,error:{message:'Falha de comunicação com o servidor.'}}}
  };
  class Query{
    constructor(table){this.q={action:'query',query_action:'select',table,filters:[],order:[],offset:0};this.singleMode=false}
    select(){if(!['insert','upsert','update'].includes(this.q.query_action))this.q.query_action='select';return this}
    insert(rows){this.q.query_action='insert';this.q.rows=Array.isArray(rows)?rows:[rows];return this}
    upsert(rows){this.q.query_action='upsert';this.q.rows=Array.isArray(rows)?rows:[rows];return this}
    update(row){this.q.query_action='update';this.q.rows=[row];return this}
    eq(k,v){this.q.filters.push({k,op:'eq',v});return this}
    is(k,v){this.q.filters.push({k,op:'is',v});return this}
    order(k,opt={}){this.q.order.push({k,ascending:opt.ascending!==false});return this}
    limit(n){this.q.limit=n;return this}
    range(a,b){this.q.offset=a;this.q.limit=b-a+1;return this}
    single(){this.singleMode=true;return this}
    then(resolve,reject){return request(this.q).then(x=>{if(this.singleMode&&!x.error){x.data=Array.isArray(x.data)?(x.data[0]||null):x.data;if(!x.data)x.error={message:'Registro não encontrado.'}}return x}).then(resolve,reject)}
  }
  const auth={
    getUser:async()=>{const x=await request({action:'getUser'});return {data:{user:x.data||null},error:x.error||null}},
    signInWithPassword:async({email,password})=>{const x=await request({action:'login',email,password});window.dispatchEvent(new CustomEvent('homehost-auth',{detail:'SIGNED_IN'}));return {data:{user:x.data||null},error:x.error||null}},
    signOut:async()=>{const x=await request({action:'logout'});window.dispatchEvent(new CustomEvent('homehost-auth',{detail:'SIGNED_OUT'}));return {error:x.error||null}},
    resetPasswordForEmail:async(email)=>{const x=await request({action:'reset',email});return {error:x.error||null}},
    updateUser:async({password})=>{const x=await request({action:'change_password',password});return {data:x.data,error:x.error||null}},
    onAuthStateChange:cb=>{window.addEventListener('homehost-auth',e=>cb(e.detail,null));return {data:{subscription:{unsubscribe(){}}}}}
  };
  window.supabase={createClient:()=>({auth,from:t=>new Query(t),importProducts:(products,out_of_line_codes,catalog_sector,default_unit,catalog_category_id)=>request({action:'import_products',products,out_of_line_codes,catalog_sector,default_unit,catalog_category_id}),channel:()=>({on(){return this},subscribe(){return this}})})};
})();
