(() => {
 const quantity = value => value == null ? '—' : Number(value).toLocaleString('pt-BR');
 const filenamePart = value => String(value).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim().replace(/[. ]+$/, '').slice(0, 72);
 const headers = ['Código', 'Referência', 'Descrição', 'Estoque Atual'];

 function directoryPreference() { return Promise.resolve(); }

 function wallegFileTime(date = new Date()) {
  const format = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo', year:'numeric',
   month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit',
   fractionalSecondDigits:3, hourCycle:'h23'});
  const parts = Object.fromEntries(format.formatToParts(date).map(part => [part.type, part.value]));
  const month = parts.year + '-' + parts.month;
  return {month, stamp: month + '-' + parts.day + '_' + [parts.hour, parts.minute, parts.second, parts.fractionalSecond].join('-')};
 }

 function compareBalances(report, reading) {
  const byCode = new Map(reading.map(row => [String(row.code), row]));
  const expectedCodes = new Set(report.rows.map(row => String(row.code)));
  if (byCode.size !== reading.length || byCode.size !== expectedCodes.size ||
      [...byCode.keys()].some(code => !expectedCodes.has(code)))
   throw new Error('Os produtos da segunda leitura não correspondem ao recorte finalizado.');
  return report.rows.map(row => {
   const match = byCode.get(String(row.code));
   const latest = match?.walleg_balance;
   if (!Number.isFinite(latest) || match.alerts?.some(alert => ['missing','invalid','default_stock','ambiguous'].includes(alert)))
    throw new Error('Saldo não confirmado na segunda leitura para o código ' + row.code + '.');
   const reduction = Math.max(0, Number(row.base) - latest);
   const balance = row.physical == null ? latest : Math.round((Number(row.physical) - reduction) * 10000) / 10000;
   if (!Number.isFinite(balance))
    throw new Error('Saldo final inválido para o código ' + row.code + '.');
   return {...row, latest, balance};
  });
 }

 async function secondReading(report, device, status) {
  if (!report.catalog_sector) throw new Error('Selecione um inventário finalizado com setor definido.');
  const scope = {catalog_sector:report.catalog_sector, catalog_category_id:report.catalog_category_id};
  const {job_id} = await apiRequest('walleg_job_request', {...scope, device_id:device});
  status.textContent = 'Aguardando o conector da loja…';
  for (let attempt=0; attempt<102; attempt++) {
   await new Promise(resolve => setTimeout(resolve, 150));
   if (!status.isConnected) return null;
   const job = await apiRequest('walleg_job_status', {job_id});
   if (job.status === 'ready') {
    const result = await apiRequest('walleg_preview_latest', scope);
    if (result.review_blocked || !result.synced_today || result.preview?.job_id !== job_id)
     throw new Error(result.review_blocked || 'A leitura recebida não corresponde a esta consulta. Consulte novamente.');
    return result.preview;
   }
   if (job.status === 'running') status.textContent = 'Lendo os saldos da Walleg…';
   if (job.status === 'error') throw new Error('O conector não concluiu a leitura. Confira a janela do conector.');
   if (['expired','unavailable'].includes(job.status)) break;
  }
  throw new Error('A segunda leitura expirou. Verifique se o conector está aberto.');
 }

 function buildWallegWorkbook(rows) {
  const xml = '<?xml version="1.0" encoding="utf-8"?>';
  const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const documentRel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageRel = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const contentTypes = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const sheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const textCell = value => '<x:c t="inlineStr"><x:is><x:t>'+String(value ?? '')
   .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'')
   .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</x:t></x:is></x:c>';
  const columns = [9,38,60,23].map((width,i) =>
   '<x:col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1" />').join('');
  const data = rows.map(row => {
   if (!Number.isFinite(row.balance)) throw new Error('Saldo inválido para o código '+row.code+'.');
   return '<x:row>'+[row.code,row.reference,row.description].map(textCell).join('')+
    '<x:c t="n"><x:v>'+row.balance.toFixed(4)+'</x:v></x:c></x:row>';
  }).join('');
  const parts = {
   'xl/workbook.xml': xml+'<x:workbook xmlns:x="'+sheetNs+'"><x:sheets><x:sheet name="Estoque" sheetId="1" r:id="R856de6d2f5b7496f" xmlns:r="'+documentRel+'" /></x:sheets></x:workbook>',
   '_rels/.rels': xml+'<Relationships xmlns="'+packageRel+'"><Relationship Type="'+documentRel+'/officeDocument" Target="/xl/workbook.xml" Id="Raf08c26b62674bf1" /></Relationships>',
   'xl/worksheets/sheet1.xml': xml+'<x:worksheet xmlns:x="'+sheetNs+'"><x:cols>'+columns+'</x:cols><x:sheetData><x:row>'+headers.map(textCell).join('')+'</x:row>'+data+'</x:sheetData></x:worksheet>',
   'xl/_rels/workbook.xml.rels': xml+'<Relationships xmlns="'+packageRel+'"><Relationship Type="'+documentRel+'/worksheet" Target="/xl/worksheets/sheet1.xml" Id="R856de6d2f5b7496f" /></Relationships>',
   '[Content_Types].xml': xml+'<Types xmlns="'+contentTypes+'"><Default Extension="xml" ContentType="'+sheetType+'.sheet.main+xml" /><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" /><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+sheetType+'.worksheet+xml" /></Types>'
  };
  const archive = XLSX.CFB.utils.cfb_new();
  const encode = new TextEncoder();
  for (const [name,content] of Object.entries(parts))
   XLSX.CFB.utils.cfb_add(archive,name,encode.encode(content));
  return XLSX.CFB.write(archive,{type:'array',fileType:'zip',compression:true});
 }

 window.wallegWorkbookFolder = async () => {
  const directoryOptions={id:'walleg-export',mode:'readwrite'};
  let directory;
  try { directory=await directoryPreference('readonly'); } catch {}
  async function change() {
   if (!window.showDirectoryPicker) throw new Error('Para salvar na pasta mensal, use Chrome ou Edge para computador.');
   directory=await window.showDirectoryPicker(directoryOptions);
   directoryPreference('readwrite',directory).catch(()=>{});
   return directory.name;
  }
  async function save(report, rows) {
   if (!directory) await change();
   if (await directory.queryPermission(directoryOptions)!=='granted' && await directory.requestPermission(directoryOptions)!=='granted')
    throw new Error('Autorize a pasta de exportação para salvar o arquivo.');
   const {month,stamp}=wallegFileTime();
   const name=[report.sector||'Setor',report.category||'Todas as categorias',stamp].map(filenamePart).join('_')+'.xlsx';
   const folder=await directory.getDirectoryHandle(month,{create:true});
   const bytes=buildWallegWorkbook(rows);
   const handle=await folder.getFileHandle(name,{create:true});
   const writable=await handle.createWritable();
   try {await writable.write(bytes);await writable.close();}
   catch(error){await writable.abort().catch(()=>{});throw error;}
   return directory.name+' / '+month+' / '+name;
  }
  return {change,save};
 };

 window.wallegPreviewTable = rows => {
  return `<div class="tablewrap compact-entries walleg-fit"><table class="audit-table"><thead><tr><th scope="col">Código</th><th scope="col">Descrição</th><th scope="col">1ª leitura</th><th scope="col">2ª leitura</th><th scope="col">Contagem</th><th scope="col">Saldo atual</th></tr></thead>
     <tbody>${rows.map(row=>`<tr><td>${esc(row.code)}</td><td>${esc(row.description)}<small class="cell-detail">${esc(row.reference||'—')}</small></td><td>${quantity(row.base)}</td><td>${quantity(row.latest)}${stockDifferenceWarning(row.latest-row.base)}</td><td>${row.physical==null?'Não contado':quantity(row.physical)}</td><td>${quantity(row.balance)}</td></tr>`).join('')}</tbody></table></div>`;
 };

 window.wallegExportPage = async () => {
  if (!canAdmin()) return;
  const panel = document.createElement('section');
  panel.className = 'card';
  panel.innerHTML = `<h2>Exportar para Walleg</h2>
   <label class="field">Inventário finalizado<select data-inventory disabled><option value="">Carregando…</option></select></label>
   <label class="field" data-computer-field hidden>Computador da loja<select data-computer></select></label>
   <button type="button" class="secondary" data-consult disabled>Consultar prévia</button>
   <p role="status" data-status></p><div data-preview></div>
   <div class="walleg-export-toolbar" data-toolbar hidden style="display:none">
    <button type="button" data-impact data-save>Gerar Planilha</button>
    <button type="button" class="secondary history-action" data-directory aria-label="Alterar pasta de exportação" title="Alterar pasta de exportação"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V5h6l2 2h10v12H3V7zm8 6h7m-3-3 3 3-3 3"/></svg></button>
   </div>`;
  document.getElementById('content').replaceChildren(panel);
  const get = selector => panel.querySelector(selector);
  const list=get('[data-inventory]'), computer=get('[data-computer]'), consult=get('[data-consult]');
  const status=get('[data-status]'), preview=get('[data-preview]'), toolbar=get('[data-toolbar]');
  const save=get('[data-save]'), directoryButton=get('[data-directory]');
  let directory, batch, busy=false;
  const directoryOptions={id:'walleg-export',mode:'readwrite'};
  directoryPreference('readonly').then(saved => { if (!directory) directory=saved; }).catch(()=>{});
  function sync() {
   list.disabled=busy || list.options.length<2;
   computer.disabled=busy;
   consult.disabled=busy || !list.value || !computer.value;
   save.disabled=busy || !batch;
   directoryButton.disabled=busy;
   toolbar.hidden=!batch;
   toolbar.style.display=batch?'':'none';
  }
  function reset() {batch=null;preview.replaceChildren();status.textContent='';sync();}
  list.onchange=computer.onchange=reset;
  async function pickDirectory() {
   directory=await window.showDirectoryPicker(directoryOptions);
   directoryPreference('readwrite',directory).catch(()=>{});
  }
  directoryButton.onclick=()=>{status.textContent='Nesta demonstração, nenhuma pasta é acessada.';};
  consult.onclick=async()=>{
   reset();busy=true;sync();status.textContent='Consultando o inventário finalizado…';
   try {
    const report=await apiRequest('walleg_export_preview',{inventory_id:Number(list.value)});
    const reading=await secondReading(report,computer.value,status);
    if (!reading) return;
    const rows=compareBalances(report,reading.rows);
    preview.innerHTML=window.wallegPreviewTable(rows);
    batch={report,rows};
    status.textContent='Leitura simulada em '+dateSP(reading.generated_at)+'.';
    if(!window.showDirectoryPicker) status.textContent+=' Para salvar na pasta mensal, use Chrome ou Edge para computador.';
   } catch(error){status.textContent=error.message;}
   finally{busy=false;sync();}
  };
  save.onclick=()=>{status.textContent='Exportação simulada. Dados fictícios, sem comunicação com a Walleg.';};
  try {
   const [{inventories},{devices}]=await Promise.all([
    apiRequest('list_inventory_history',{quick:true}),apiRequest('walleg_devices_list')
   ]);
   const finalized=inventories.filter(item=>item.finalized&&!item.deleted_at);
   list.replaceChildren(new Option('Selecione',''),...finalized.map(item=>new Option('#'+item.inventory_id+' · '+item.title,item.inventory_id)));
   computer.replaceChildren(...(devices.length===1?[]:[new Option('Selecione','')]),...devices.map(device=>new Option(device.name,device.id)));
   get('[data-computer-field]').hidden=devices.length<=1;
   if (!devices.length) status.textContent='Pareie o computador em Produtos → Sincronização e Importação.';
   else if (!finalized.length) status.textContent='Nenhum inventário finalizado disponível.';
  } catch(error){status.textContent=error.message;}
  sync();
 };
})();
