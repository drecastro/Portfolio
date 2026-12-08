const demoValues = new Map();
window.demoStorage = {
  get length(){return demoValues.size;},
  key:index=>Array.from(demoValues.keys())[index] ?? null,
  getItem:key=>demoValues.get(String(key)) ?? null,
  setItem:(key,value)=>demoValues.set(String(key),String(value)),
  removeItem:key=>demoValues.delete(String(key))
};
(() => {
  const account = {id: 'demo-admin', display_name:'Administração Demo', email:'admin@demo.example', role:'admin', active:1};
  const profiles = [account,{id:'demo-operator',display_name:'Operador Demo',email:'operador@demo.example',role:'operator',active:1}];
  const products = ['Trama Bruma','Lona Horizonte','Sarja Aurora','Canvas Âmbar'].map((name,i)=>({
    id:i+1,name,code:'00010'+(i+1),unit:'mt',system_balance:[32,4,24,9][i],catalog_sector:'M',discontinued:Number(i===3)
  }));
  const locations = [{id:1,floor:'Térreo',sector:'Estante A',active:true},{id:2,floor:'Térreo',sector:'Estante B',active:true}];
  const now=()=>new Date().toISOString();
  const inventory={id:1,title:'Inventário demonstrativo',status:'open',created_at:now()};
  const entries=[];
  const makeEntry=(product,quantity)=>({id:entries.length+1, inventory_id:1,product_id:product,quantity,location_id:1,user_id:account.id,created_by:account.id,created_at:now(),cancelled_at:null});
  entries.push(makeEntry(1,29.5));
  entries.push(makeEntry(2,0));
  let signedIn=true;
  const reply=(data,status=200)=>Promise.resolve(new Response(JSON.stringify(status===200?{data}:{error:{code:'demo_unavailable',message:data}}),{status,headers:{'Content-Type':'application/json'}}));
  window.demoFetch = (_url,options={})=>{
    const q=JSON.parse(options.body||'{}');
    switch(q.action){
      case 'getUser': return reply(signedIn?account:null);
      case 'login': signedIn=true;return reply(account);
      case 'logout': signedIn=false;return reply(null);
      case 'query': {
        const table={profiles,products,locations,count_entries:entries,inventory_items:[]}[q.table];
        if(q.query_action!=='select'||!table)return reply('Alteração de cadastro indisponível nesta demo.',403);
        let rows=table.filter(row=>(q.filters||[]).every(({k,v})=>String(row[k])===String(v)));
        for(const {k,ascending} of [...(q.order||[])].reverse())rows.sort((a,b)=>String(a[k]).localeCompare(String(b[k]))*(ascending?1:-1));
        return reply(rows.slice(q.offset||0,(q.offset||0)+(q.limit??rows.length)));
      }
      case 'get_inventory_state':{
        const counted=new Set(entries.filter(e=>!e.cancelled_at).map(e=>e.product_id)).size,total=3;
        return reply({active:inventory,latest:null,reports_ready:false,progress:{counted,total,percent:Math.round(counted/total*100)}});
      }
      case 'list_catalog_classifications':return reply({sectors:[{code:'M',name:'Moveleiro'}],categories:[]});
      case 'get_profile_preferences':return reply({settings:{}});
      case 'list_reports':return reply([]);
      case 'set_inventory_status':inventory.status=q.status;return reply(inventory);
      case 'create_count_entry':{
        const quantity=Number(q.quantity), product=Number(q.product_id),location=Number(q.location_id);
        if(inventory.status!=='open'||!products.some(p=>p.id===product&&!p.discontinued)||!locations.some(l=>l.id===location)||!Number.isFinite(quantity)||quantity<0){
          return reply('Confira o estado da contagem, o produto, o local e a quantidade.',422);
        }
        let entry=entries.find(e=>q.submission_id&&e.submission_id===q.submission_id);
        if(!entry){entry={...makeEntry(product,quantity),location_id:location,submission_id:q.submission_id};entries.push(entry);}
        return reply({entry});
      }
      case 'leave_inventory_session':return reply(null);
      default:return reply('Esta operação está disponível no sistema completo.',403);
    }
  };
})();