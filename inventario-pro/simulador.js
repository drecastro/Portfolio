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
  const products = ['Trama Bruma','Lona Horizonte','Sarja Aurora','Canvas Âmbar',...Array.from({length:236},(_,i)=>['Linho','Veludo','Trama','Sarja'][i%4]+' Coleção '+String(i+1).padStart(3,'0'))].map((name,i)=>({
    id:i+1,name,code:String(101+i).padStart(6,'0'),unit:'mt',system_balance:[32,4,24,9][i]??(12+(i*17)%160),catalog_sector:'M',discontinued:Number(i===3)
  }));
  const locations = [{id:1,floor:'Térreo',sector:'Estante A',active:true},{id:2,floor:'Térreo',sector:'Estante B',active:true}];
  const now=()=>new Date().toISOString();
  const inventory={id:1,title:'Inventário demonstrativo',status:'open',created_at:now()};
  const entries=[];
  const makeEntry=(product,quantity)=>({id:entries.length+1, inventory_id:1,product_id:product,quantity,location_id:1,user_id:account.id,created_by:account.id,actor_id:account.id,actor_name_snapshot:account.display_name,created_at:now(),cancelled_at:null});
  entries.push(makeEntry(1,29.5));
  entries.push(makeEntry(2,0));
  profiles.push({id:'demo-auditor',display_name:'Conferência Demo',email:'conferencia@demo.example',role:'manager',active:1});
  for(let i=0;i<318;i++){
    const product=5+(i*19)%210;
    const actor=profiles[(i%7<4)?0:(i%2?1:2)];
    entries.push({...makeEntry(product,1.5+(i*13)%44/4),actor_id:actor.id,actor_name_snapshot:actor.display_name,location_id:1+i%2,created_at:new Date(Date.now()-(320-i)*60000).toISOString()});
  }
  const archivedAt=new Date(Date.now()-86400000).toISOString();
  const signatures=[{profile_id:'demo-archive-admin',actor_id:'demo-archive-admin',role:'admin',display_name:'Administração Demo',signer_name:'Administração Demo',signed_at:archivedAt},{profile_id:'demo-auditor',actor_id:'demo-auditor',role:'manager',display_name:'Conferência Demo',signer_name:'Conferência Demo',signed_at:archivedAt}];
  const archivedEntries=entries.slice(0,84).map(e=>({...e,created_at:archivedAt}));
  function snapshots(source,id){
    const quantities=new Map();
    for(const e of source)quantities.set(e.product_id,(quantities.get(e.product_id)??0)+e.quantity);
    const rows={
      entries:source.map(e=>{const p=products[e.product_id-1],l=locations.find(item=>item.id===e.location_id);return {date:new Date(e.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),code:p.code,name:p.name,floor:l.floor,sector:l.sector,quantity:e.quantity,actor:e.actor_name_snapshot};}),
      consolidated:products.map(p=>{const physical=quantities.get(p.id)??null;return {code:p.code,name:p.name,system_stock:p.system_balance,physical_stock:physical,difference:physical===null?null:physical-p.system_balance,has_count:physical!==null,discontinued:!!p.discontinued};})
    };
    return Object.fromEntries(Object.entries(rows).map(([type,list])=>[type,{document_id:'DEMO-'+id+'-'+(type==='entries'?'L':'C'),content_hash:'Simulação',snapshot:{inventory:{id},place:'Unidade de demonstração',generated_at:id===101?archivedAt:now(),rows:list}}]));
  }
  const issuer={display_name:'Administração Demo'};
  const saved=snapshots(archivedEntries,101);
  const history={inventory_id:101,title:'Inventário Moveleiro • demonstração',created_at:archivedAt,finalized_at:archivedAt,closed_at:archivedAt,status:'finalized',finalized:true,reports_ready:true,signature_progress:'complete',bundle:{entries_report_id:1,consolidated_report_id:2},bundle_signatures:signatures,reports:Object.entries(saved).map(([type,report],i)=>({report_type:type,report_id:i+1,revision:1,generated_at:archivedAt,files:['pdf','xlsx'].map((format,j)=>({available:true,format,report_file_id:101+i*2+j,filename:report.document_id+'.'+format,live:{report,type,issuer,signatures,status:'Encerrado'}}))}))};
  const topics=[
    {section:'Estoque e integração',title:'Como a sincronização funciona?',steps:['O Inventário Pro usa uma API para receber pedidos autorizados, validar o recorte e apresentar uma prévia dos saldos.','No ambiente operacional, o conector autorizado consulta a origem Walleg. O administrador confere a prévia e confirma quais saldos entram na base.','A demo simula a consulta com produtos e quantidades fictícios.']},
    {section:'Inventário e contagem',title:'Como abrir e acompanhar a contagem?',steps:['Selecione setor e categoria a partir da base atualizada. Abra o inventário e libere os operadores.','Pesquise o produto, confira andar e setor e informe a quantidade. Registros repetidos podem representar locais distintos.','Compare saldo em sistema e saldo físico. Zero registrado e item pendente são estados diferentes.']},
    {section:'Conferência e relatórios',title:'Como conferir, assinar e finalizar?',steps:['Bloqueie novos lançamentos para revisar o consolidado e os registros da equipe.','Confira a prévia dos documentos e reúna as assinaturas internas antes de finalizar. Consulte o exemplo encerrado no Histórico.','Exporte Lançamentos e Estoque Consolidado em PDF ou Excel. Em Exportar para Walleg, a segunda leitura ajuda a conferir o saldo antes da atualização do ERP.']}
  ];
  let signedIn=false;
  const themeKey='inventario-pro-demo-theme';
  const validThemes=['light','dark','system'];
  let settings={};
  try {
    const theme=localStorage.getItem(themeKey);
    if(validThemes.includes(theme)){settings.theme=theme;window.demoStorage.setItem('inventory-login-theme',theme);}
  } catch {}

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
        const counted=new Set(entries.filter(e=>!e.cancelled_at).map(e=>e.product_id)).size,total=products.filter(p=>!p.discontinued).length;
        return reply({active:inventory,latest:null,reports_ready:false,progress:{counted,total,percent:Math.round(counted/total*100)}});
      }
      case 'list_catalog_classifications':return reply({sectors:[{code:'M',name:'Moveleiro'}],categories:[]});
      case 'get_profile_preferences':return reply({settings});
      case 'save_profile_preferences': {
        const theme=q.settings?.theme;
        settings=q.reset?{}:{...settings,...q.settings};
        if(!validThemes.includes(settings.theme))delete settings.theme;
        try {
          if(q.reset)localStorage.removeItem(themeKey);
          else if(validThemes.includes(theme))localStorage.setItem(themeKey,theme);
        } catch {}
        return reply({settings});
      }
      case 'list_inventory_history':return reply({inventories:[history]});
      case 'walleg_devices_list':return reply({devices:[{id:'demo',name:'Conector simulado'}]});
      case 'walleg_export_preview':return reply({catalog_sector:'M',catalog_category_id:null,sector:'Moveleiro',rows:products.slice(0,3).map((p,i)=>({code:p.code,reference:'DEMO-'+p.id,description:p.name,base:p.system_balance,physical:[29.5,0,24][i]}))});
      case 'walleg_job_request':return reply({job_id:'demo-leitura'});
      case 'walleg_job_status':return reply({status:'ready'});
      case 'walleg_preview_latest':return reply({synced_today:true,preview:{job_id:'demo-leitura',generated_at:now(),rows:products.slice(0,3).map(p=>({code:p.code,walleg_balance:p.system_balance-(p.id===1?2:0)}))}});
      case 'get_finalization_signature_policy':return reply({policy:'both'});
      case 'list_access_requests':return reply({enabled:false});
      case 'get_help_guide':return reply({topics});
      case 'get_home_activity':{
        const rank=(key,label)=>{const counts=new Map();for(const e of entries){const id=e[key];counts.set(id,(counts.get(id)??0)+1);}return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([id,total])=>({...label(id),total}));};
        return reply({people:rank('actor_id',id=>({label:profiles.find(p=>p.id===id).display_name})),products:rank('product_id',id=>({label:products[id-1].name,code:products[id-1].code}))});
      }
      case 'read_live_reports':return reply({reports:snapshots(entries,1),signatures:[],issuer,paused:inventory.status==='blocked',fingerprint:'demo'});
      case 'inventory_review_status':return reply({ready:true});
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
      default:return /^(get|list|read)_/.test(q.action)?reply({}):reply('Ações não permitidas na demo',403);
    }
  };
})();