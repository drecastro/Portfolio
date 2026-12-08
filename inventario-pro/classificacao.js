(() => {
 'use strict';
 const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR').trim();
 const scope = (sector, category) => (catalogSectors[sector]||'Sem setor') + ' → ' + (categoryLabel(category)||'Sem categoria');

 function mount() {
  const selected=new Set();
  const card = document.createElement('section');
  card.className = 'card classification-demo';
  card.innerHTML = `<h2>Setores e categorias</h2>
   <form data-panel="organizar">
    <div class="grid form-grid">
     <label class="field">Ação<select name="kind"><option value="move">Editar ou mover categoria</option><option value="category">Criar categoria</option><option value="rename">Renomear setor</option><option value="sector">Criar setor</option></select></label>
     <label class="field">Setor atual<select name="source"></select></label>
     <label class="field">Categoria atual<select name="previous"></select></label>
     <label class="field">Setor de destino<select name="target"></select></label>
     <label class="field">Nome<input name="name" maxlength="70"></label>
    </div>
    <button data-impact>Revisar alteração</button>
   </form>
   <form data-panel="lote" hidden>
    <label class="field">Pesquisar descrição ou código<input name="search" type="search" placeholder="Ex.: Chapinha União"></label>
    <label class="field">Setor atual<select name="sourceFilter"></select></label><p class="muted">Marque a primeira linha e clique na última com Shift para selecionar o intervalo.</p><div class="classification-actions"><button class="secondary" type="button" data-select>Selecionar resultados</button><button class="secondary" type="button" data-clear>Limpar seleção</button></div>
    <p class="muted" data-selection role="status"></p>
    <div class="tablewrap compact-entries compact-products"><table class="audit-table"><thead><tr><th scope="col">Seleção</th><th scope="col">Produto</th><th scope="col">Classificação</th></tr></thead><tbody></tbody></table></div>
    <div class="grid form-grid">
     <label class="field">Setor de destino<select name="target" required></select></label>
     <label class="field">Categoria de destino<select name="category"></select></label>
    </div>
    <button data-review data-impact>Revisar reclassificação</button>
   </form>
   <p class="muted" data-result role="status" hidden></p>`;
  const [organize,bulk] = card.querySelectorAll('form');
  const tabs = document.createElement('div');
  tabs.className = 'segment product-edit-tabs';
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','Classificação de produtos');
  tabs.innerHTML = '<button type="button" class="segment-btn active" data-mode="organizar" aria-pressed="true">Organizar</button><button type="button" class="segment-btn" data-mode="lote" aria-pressed="false">Editar em lote</button>';
  organize.before(tabs);
  document.getElementById('productClassificationPanel').append(card);
  const fields = organize.elements;
  const batch = bulk.elements;
  const result = card.querySelector('[data-result]');
  function notice(message) { result.hidden = !message; result.textContent = message; }
  function setOptions(control, placeholder, values) {
   const previous = control.value;
   control.replaceChildren(new Option(placeholder,''), ...values.map(value => new Option(value.label,value.id)));
   if (values.some(value=>String(value.id)===previous)) control.value = previous;
  }
  const sectorList=()=>Object.entries(catalogSectors).map(([id,label])=>({id,label}));
  const categoryList=sector=>catalogCategories.filter(c=>c.sector_code===sector).map(c=>({id:c.id,label:c.name}));
  function refresh() {
   for (const control of [fields.source,fields.target,batch.target]) setOptions(control,'Selecione um setor',sectorList());
   setOptions(batch.sourceFilter,'Todos os setores',sectorList());
   setOptions(fields.previous,'Selecione uma categoria',categoryList(fields.source.value));
   setOptions(batch.category,'Sem categoria',categoryList(batch.target.value));
   draw();
  }
  function updateFields() {
   const kind = fields.kind.value;
   for (const [control,visible] of [[fields.source,kind==='move'||kind==='rename'],[fields.previous,kind==='move'],[fields.target,kind==='move'||kind==='category']]) {
    control.closest('label').hidden = !visible;
    control.disabled = !visible;
    control.required = visible;
   }
   fields.name.required = kind!=='move';
   fields.name.placeholder = kind==='move' ? 'Manter nome da categoria' : '';
  }
  function confirm(title, detail, payload) {
   const dialog = document.createElement('dialog');
   dialog.className = 'pix-dialog';
   dialog.setAttribute('aria-label',title);
   dialog.innerHTML = '<h2></h2><p></p><form method="dialog" class="classification-actions"><button class="secondary" value="cancel" autofocus>Cancelar</button><button value="yes" data-impact>Confirmar atualização</button></form>';
   dialog.querySelector('h2').textContent = title;
   dialog.querySelector('p').textContent = detail;
   dialog.onclose = async () => {
    const accepted = dialog.returnValue === 'yes';
    dialog.remove();
    if (!accepted) return;
    const buttons=[...card.querySelectorAll('button')];
    for(const button of buttons)button.disabled=true;
    try{await apiRequest('update_catalog_classification',payload);msg='Classificação atualizada.';await load();}
    catch(error){await showError(error);for(const button of buttons)button.disabled=false;draw();}
   };
   document.body.append(dialog);
   dialog.showModal();
  }
  const matches = () => products.filter(product => (!batch.sourceFilter.value||product.catalog_sector===batch.sourceFilter.value)&&normalize(product.code + ' ' + product.name).includes(normalize(batch.search.value)));
  let lastChecked=null;
  function draw() {
   lastChecked=null;
   const visible = matches(), tbody = bulk.querySelector('tbody');
   tbody.replaceChildren();
   const checks=[];
   for (const [index,product] of visible.entries()) {
    const row = tbody.insertRow(), check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = selected.has(product.code);
    check.setAttribute('aria-label','Selecionar ' + product.name);
    const toggle=(position,value)=>{checks[position].checked=value;const code=visible[position].code;if(value)selected.add(code);else selected.delete(code);};
    checks.push(check);
    check.onclick=event=>{
     if(event.shiftKey&&lastChecked!==null){for(let i=Math.min(lastChecked,index);i<=Math.max(lastChecked,index);i++)toggle(i,check.checked);}
     else toggle(index,check.checked);
     lastChecked=index;updateSelection(visible.length);
    };
    const cells = [row.insertCell(),row.insertCell(),row.insertCell()];
    cells[0].dataset.label = 'Seleção'; const target=document.createElement('label');target.className='touch-checkbox';target.append(check);cells[0].append(target);
    cells[1].dataset.label = 'Produto'; cells[1].textContent = product.name;
    const code = document.createElement('small');code.className='cell-detail';code.textContent=product.code;cells[1].append(code);
    cells[2].dataset.label = 'Classificação'; cells[2].textContent = scope(product.catalog_sector, product.catalog_category_id);
   }
   updateSelection(visible.length);
  }
  function updateSelection(count) {
   bulk.querySelector('[data-selection]').textContent = count + ' resultados · ' + selected.size + ' selecionados';
   bulk.querySelector('[data-select]').disabled = count===0;
   bulk.querySelector('[data-clear]').disabled = selected.size===0;
   bulk.querySelector('[data-review]').disabled = selected.size===0;
  }
  function selectMode(mode) {
   for (const tab of tabs.querySelectorAll('[data-mode]')) {
    const active = tab.dataset.mode === mode;
    tab.setAttribute('aria-pressed',String(active));
    tab.classList.toggle('active',active);
   }
   organize.hidden = mode!=='organizar';
   bulk.hidden = mode!=='lote';
  }
  tabs.onclick = event => {
   const button = event.target.closest('[data-mode]');
   if (button) selectMode(button.dataset.mode);
  };
  fields.kind.onchange = updateFields;
  fields.source.onchange = () => setOptions(fields.previous,'Selecione uma categoria',categoryList(fields.source.value));
  batch.target.onchange = () => setOptions(batch.category,'Sem categoria',categoryList(batch.target.value));
  batch.search.oninput = draw;
  batch.sourceFilter.onchange=draw;
  bulk.querySelector('[data-select]').onclick = () => { for (const product of matches()) selected.add(product.code); draw(); };
  bulk.querySelector('[data-clear]').onclick = () => { selected.clear(); draw(); };
  organize.onsubmit = event => {
   event.preventDefault();
   const kind = fields.kind.value, source = fields.source.value, target = fields.target.value, previous = fields.previous.value;
   const name = fields.name.value.trim() || (kind==='move' ? categoryLabel(previous) : '');
   if (!name) return notice('Informe um nome.');
   const affected = products.filter(product => product.catalog_sector===source && (kind==='rename'||String(product.catalog_category_id)===previous));
   let detail = '';
   if(kind==='move')detail=scope(source,previous)+' → '+catalogSectors[target]+' / '+name+' · '+affected.length+' produtos no catálogo carregado.';
   if(kind==='rename')detail=catalogSectors[source]+' → '+name;
   if(kind==='sector'||kind==='category')detail=name+(kind==='category'?' · '+catalogSectors[target]:'');
   confirm('Confirmar classificação',detail,{kind,source,target,category_id:previous||null,name});
  };
  bulk.onsubmit = event => {
   event.preventDefault();
   const affected = products.filter(product => selected.has(product.code));
   const sector = batch.target.value, category = batch.category.value;
   if (!affected.length) return;
   confirm('Reclassificar produtos',affected.length+' produtos para '+scope(sector,category)+'.',{kind:'bulk',target:sector,category_id:category||null,product_ids:affected.map(product=>product.id)});
  };
  refresh(); updateFields();
 }
 const content = document.getElementById('app');
 const sync = () => {
  if (document.querySelector('#productClassificationPanel') && !document.querySelector('.classification-demo')) mount();
 };
 new MutationObserver(sync).observe(content,{childList:true,subtree:true});
 sync();
})();

