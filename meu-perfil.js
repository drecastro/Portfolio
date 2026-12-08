const profileDefaults = Object.freeze({
  theme:'light', font:'normal', density:'normal', collapsed:true, contrast:false,
  motion:false, sound:false, vibrate:false, autofocus:false, clearSearch:true,
  pageSize:150, exportFormat:'both', searchPriority:'default', rememberFilters:false,
  rememberLocation:false, startPage:'default'
});
let preferences = {...profileDefaults};
let preferencesOwner = null;
let sidebarOverride = null;
const isSidebarCollapsed = () => sidebarOverride ?? preferences.collapsed;
let preferenceQueue = Promise.resolve();
let preferenceStatus = '';
let lastCountQuery = '';
let profileSection = 'preferencias';
let feedbackContext;
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const profileRole = role => ({admin:'Administrador',manager:'Gestor',operator:'Operador'})[role] || role;
const profileInitials = () => (profile?.display_name || '').trim().split(/\s+/).filter(Boolean)
  .slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR') || '?';
const profileStarts = () => [
  ['default','Padrão do perfil'], ['contagem','Contagem'], ['inicio','Início'],
  ...(canManage() ? [['consolidado','Estoque Consolidado'],['historico','Histórico']] : [])
];

function clearProfilePreferences() {
  preferencesOwner = null;
  sidebarOverride = null;
  preferences = {...profileDefaults};
  profileSection = 'preferencias';
  lastCountQuery = '';
  showArchived = showDeleted = false;
  preferenceStatus = '';
}

async function loadProfilePreferences() {
  const owner = me.id;
  if (preferencesOwner === owner) return;
  clearProfilePreferences();
  preferencesOwner = owner;
  try {
    const result = await apiRequest('get_profile_preferences');
    if (preferencesOwner !== owner || me?.id !== owner) return;
    preferences = {...profileDefaults,...result.settings};
  } catch (error) {
    if (preferencesOwner === owner) preferenceStatus = error.message;
  }
  if (preferencesOwner !== owner || me?.id !== owner) return;
  page = profileStarts().some(([value])=>value===preferences.startPage && value!=='default')
    ? preferences.startPage : canManage() ? 'inicio' : 'contagem';
  showArchived = preferences.rememberFilters && preferences.historyArchived === true;
  showDeleted = canAdmin() && preferences.rememberFilters && preferences.historyDeleted === true;
}

function applyProfileAppearance() {
  const style = me && profile ? preferences : profileDefaults;
  const root = document.documentElement;
  let theme='system';
  try{
    if(me&&profile){theme=style.theme;window.demoStorage.setItem('inventory-login-theme',theme);}
    else theme=window.demoStorage.getItem('inventory-login-theme')||'system';
  }catch{if(me&&profile)theme=style.theme;}
  root.dataset.profileTheme = theme==='system' ? systemTheme.matches?'dark':'light' : theme;
  root.dataset.profileFont = style.font;
  root.dataset.profileDensity = style.density;
  root.dataset.profileContrast = String(style.contrast);
  root.dataset.profileMotion = String(style.motion || reducedMotion.matches);
  root.dataset.profileCollapsed = String(me && profile ? isSidebarCollapsed() : style.collapsed);
}
systemTheme.addEventListener('change',applyProfileAppearance);
reducedMotion.addEventListener('change',applyProfileAppearance);

function saveProfilePreferences(settings, reset=false) {
  const owner = preferencesOwner;
  const write = preferenceQueue.then(async()=>{
    if (owner === null || preferencesOwner !== owner || me?.id !== owner) return;
    const result = await apiRequest('save_profile_preferences',reset?{reset:true}:{settings});
    if (preferencesOwner !== owner || me?.id !== owner) return;
    preferences = {...profileDefaults,...result.settings};
    if(reset || Object.hasOwn(settings,'collapsed'))sidebarOverride=null;
    if (!preferences.rememberFilters) showArchived = showDeleted = false;
    preferenceStatus = '';
    applyProfileAppearance();
  });
  preferenceQueue = write.catch(()=>{});
  return write;
}

function rememberProfileSetting(settings) {
  saveProfilePreferences(settings).catch(error=>notify('Preferência não salva. '+error.message));
}

function primeCountFeedback() {
  if (!preferences.sound) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    feedbackContext ||= new Audio();
    feedbackContext.resume().catch(()=>{});
  } catch {}
}

function countFeedback(ok) {
  if (preferences.vibrate) navigator.vibrate?.(ok?45:[40,40,65]);
  if (!preferences.sound || feedbackContext?.state!=='running') return;
  const tone = feedbackContext.createOscillator(), gain = feedbackContext.createGain();
  tone.frequency.value = ok?660:280;
  gain.gain.setValueAtTime(.08,feedbackContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001,feedbackContext.currentTime+.17);
  tone.connect(gain).connect(feedbackContext.destination);
  tone.start();
  tone.stop(feedbackContext.currentTime+.17);
}

function prioritizeCountResults(items, query) {
  const key = preferences.searchPriority;
  if (key==='default') return items;
  const rank = item => {
    const value = String(item[key] || '').toLocaleLowerCase('pt-BR');
    return value===query ? 0 : value.startsWith(query) ? 1 : value.includes(query) ? 2 : 3;
  };
  return items.sort((a,b)=>rank(a)-rank(b));
}

function paginateProfileRows(id, rows, index, onPage) {
  const target = $(id);
  const size = preferences.pageSize;
  const pages = Math.max(1,Math.ceil(rows.length/size));
  const current = Math.min(index,pages-1);
  target.innerHTML = pages>1 ? `<button type="button" class="secondary" ${current===0?'disabled':''}>Anterior</button>
    <span aria-live="polite">Página ${current+1} de ${pages}</span>
    <button type="button" class="secondary" ${current+1===pages?'disabled':''}>Próxima</button>` : '';
  target.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>onPage(current+(i===0?-1:1)));
  return rows.slice(current*size,(current+1)*size);
}

async function renderProfileHelp(target){
  const owner=me.id;
  target.classList.add('profile-help');
  target.innerHTML='<h3>Guia de procedimentos</h3><p role="status">Carregando guia…</p>';
  try{
    const {topics}=await apiRequest('get_help_guide');
    if(!target.isConnected||me?.id!==owner)return;
    target.querySelector('p').remove();
    if(canAdmin()){
      const quickGuide=document.createElement('section');
      quickGuide.className='help-section';
      quickGuide.innerHTML=`
        <h4>Roteiro do inventário</h4>
        <div class="help-list">
          <details open>
            <summary>Do saldo inicial à planilha Walleg</summary>
            <ol>
              <li><strong>Atualize a base.</strong> Sem inventário aberto ou pausado, vá a Produtos → Sincronização e Importação. Selecione setor e categoria, use Buscar saldos e confira a prévia. Clique em Confirmar atualização de estoque. Para cadastrar produtos ou atualizar a base por arquivo, use Importar planilhas e confirme após revisar.</li>
              <li><strong>Abra o inventário.</strong> Em Início → Iniciar inventário, selecione o mesmo recorte com saldo atualizado no dia e libere a equipe para contar.</li>
              <li><strong>Conte por local.</strong> Em Contagem, selecione o produto, confira o local e registre a quantidade na unidade do item, como metragem para tecidos. Informe zero só após confirmar que o saldo físico é zero.</li>
              <li><strong>Confira e finalize.</strong> Em Início, use Bloquear contagens, revise os relatórios, reúna as assinaturas exigidas e clique em Finalizar inventário. Consulte os relatórios em Inventário → Histórico.</li>
              <li><strong>Prepare a planilha.</strong> Em Inventário → Exportar para Walleg, selecione o inventário finalizado e clique em Consultar prévia. O conector faz a segunda leitura antes de gerar o Excel. A prévia deduz a redução entre as leituras dos itens contados e preserva o saldo da segunda leitura dos não contados. Use Gerar Planilha. A aplicação do arquivo na Walleg é manual e só deve seguir uma rotina já validada na loja.</li>
            </ol>
          </details>
          <details>
            <summary>O que posso fazer pelo celular?</summary>
            <ol>
              <li><strong>No navegador do celular:</strong> com acesso de administrador, você pode pedir a leitura, revisar a prévia, confirmar a atualização da base e importar planilhas que estejam acessíveis no aparelho.</li>
              <li><strong>No computador da loja:</strong> o ConectorWalleg precisa estar pareado, em execução e com acesso à base. Ele consulta os pedidos enquanto está aberto.</li>
              <li><strong>Para salvar a exportação:</strong> use Chrome ou Edge no computador para escolher a pasta mensal. A prévia e a planilha não enviam saldos à Walleg. A atualização dos arquivos do SaaS é feita separadamente no painel da hospedagem.</li>
            </ol>
          </details>
        </div>`;
      target.append(quickGuide);
    }
    const sections=new Map();
    for(const topic of topics){
      if(!sections.has(topic.section)){
        const group=document.createElement('section');
        group.className='help-section';
        const heading=document.createElement('h4');
        heading.textContent=topic.section;
        const list=document.createElement('div');list.className='help-list';
        group.append(heading,list);target.append(group);sections.set(topic.section,list);
      }
      const details=document.createElement('details'),summary=document.createElement('summary'),steps=document.createElement('ol');
      summary.textContent=topic.title;
      for(const step of topic.steps){
        const item=document.createElement('li');
        item.textContent=step;steps.append(item);
      }
      details.append(summary,steps);sections.get(topic.section).append(details);
    }
    const heading=document.createElement('h3'),news=document.createElement('p');
    heading.textContent='Novidades';
    news.textContent='Agora você pode recuperar o acesso pelo e-mail alternativo depois de confirmá-lo em Conta e segurança.';
    const update=document.createElement('section');update.className='help-news';
    update.append(heading,news);target.append(update);
  }catch(error){
    if(target.isConnected&&me?.id===owner)target.querySelector('[role=status]').textContent=error.message;
  }
}
function profilePage() {
  document.querySelectorAll('[data-sidebar-profile]').forEach(button=>{
    if(button.dataset.sidebarProfile===profileSection)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  const sections = [['preferencias','Preferências'],['conta','Conta e segurança'],...(canAdmin()?[['configuracao','Configuração']]:[]),['ajuda','Ajuda e novidades']];
  $('content').innerHTML = `<div class="card profile-heading"><span class="avatar-icon" aria-hidden="true">${esc(profileInitials())}</span>
    <div><h2>Meu Perfil</h2><span class="muted">${esc(profile.display_name)} · ${esc(profileRole(profile.role))}</span></div></div>
    <nav class="profile-sections" aria-label="Meu Perfil">${sections.map(([key,label])=>`<button type="button" class="secondary" data-profile-section="${key}" aria-pressed="${key===profileSection}">${label}</button>`).join('')}</nav>
    <div id="profilePanel" class="card"></div>`;
  document.querySelectorAll('[data-profile-section]').forEach(button=>button.onclick=()=>{
    profileSection = button.dataset.profileSection;
    profilePage();
    document.querySelector('[aria-pressed=true][data-profile-section]')?.focus();
  });
  const target = $('profilePanel');
  if(profileSection==='configuracao'&&canAdmin()){configurationPage(target);return}
  if (profileSection==='ajuda') {
    renderProfileHelp(target);
    return;
  }
  if (profileSection==='conta') {
    target.innerHTML = `<h3>Dados da conta</h3><dl><dt>E-mail de acesso</dt><dd>${esc(profile.email)}</dd>
      <dt>Perfil de acesso</dt><dd>${esc(profileRole(profile.role))}</dd><dt>Situação</dt><dd>Ativa</dd>
      ${profile.created_at?`<dt>Cadastro</dt><dd>${esc(dateSP(profile.created_at))}</dd>`:''}</dl>
      <form id="profileNameForm"><label class="field">Nome de exibição<input name="display_name" required maxlength="190" value="${esc(profile.display_name)}"></label><button data-impact>Salvar nome</button></form>
      <form id="profilePasswordForm"><h3>Alterar senha</h3><div class="grid form-grid">
      <label class="field">Senha atual<input name="current_password" type="password" autocomplete="current-password" required></label>
      <label class="field">Nova senha<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
      <label class="field">Confirmar nova senha<input name="confirmation" type="password" autocomplete="new-password" minlength="12" maxlength="72" required></label>
      </div><button data-impact>Atualizar senha</button></form><p id="profileResult" role="status"></p>`;
    const verifyRecovery=document.createElement('button');verifyRecovery.type='button';verifyRecovery.className='secondary';verifyRecovery.textContent='Confirmar e-mail de recuperação';verifyRecovery.onclick=openRecoveryEmailVerification;target.append(verifyRecovery);
    bindProfileForm('profileNameForm',async ({display_name})=>{
      const owner = me.id;
      const updated = await apiRequest('update_display_name',{display_name});
      if(me?.id!==owner) return;
      const visible = $('profileNameForm')?.isConnected && page==='perfil' && profileSection==='conta';
      profile = {...profile,...updated};
      if (visible) {
        render();
        $('profileResult').textContent = 'Nome de exibição salvo.';
        $('profileNameForm').elements.display_name.focus();
      }
    });
    bindProfileForm('profilePasswordForm',async ({current_password,password,confirmation},form)=>{
      if (password!==confirmation) throw new Error('As senhas não coincidem.');
      await apiRequest('change_password',{current_password,password});
      form.reset();
      if (form.isConnected) $('profileResult').textContent = 'Senha atualizada.';
    });
    return;
  }
  const select = (key,label,options) => `<label class="field">${label}<select name="${key}">${options.map(([value,title])=>`<option value="${value}" ${String(preferences[key])===String(value)?'selected':''}>${title}</option>`).join('')}</select></label>`;
  const toggle = (key,label) => `<label class="profile-toggle"><input type="checkbox" name="${key}" ${preferences[key]?'checked':''}> ${label}</label>`;
  target.innerHTML = `<form id="profilePreferencesForm">
    <h3>Aparência</h3><div class="grid form-grid">
    ${select('theme','Tema',[['light','Claro'],['dark','Escuro'],['system','Do sistema']])}
    ${select('font','Tamanho do texto',[['normal','Padrão'],['large','Grande'],['extra','Maior']])}
    ${select('density','Densidade de tabelas',[['normal','Padrão'],['compact','Compacta']])}</div>
    ${toggle('collapsed','Iniciar com o menu lateral recolhido')}${toggle('contrast','Aumentar contraste')}${toggle('motion','Reduzir animações')}
    <h3>Contagem</h3>
    ${toggle('sound','Sinal sonoro de confirmação e erro')}${toggle('vibrate','Vibrar em dispositivos compatíveis')}
    ${toggle('autofocus','Focar a pesquisa de produto ao abrir Contagem')}${toggle('clearSearch','Limpar pesquisa após salvar uma contagem')}
    ${toggle('rememberLocation','Lembrar o local da última contagem')}
    <h3>Navegação e relatórios</h3><div class="grid form-grid">
    ${select('startPage','Tela inicial',profileStarts())}
    ${select('pageSize','Linhas por página em Produtos e Lançamentos',[25,50,100,150].map(n=>[n,n]))}
    ${select('exportFormat','Formato preselecionado no Histórico',[['both','PDF e Excel'],['pdf','PDF'],['xlsx','Excel']])}
    ${select('searchPriority','Prioridade na pesquisa de contagem',[['default','Padrão'],['code','Código'],['name','Descrição']])}</div>
    ${toggle('rememberFilters','Lembrar filtros e ordenação de Lançamentos e Histórico')}
    <div class="profile-actions"><button data-impact>Salvar preferências</button><button type="button" class="secondary" id="profileReset">Restaurar padrões</button></div>
    </form><p id="profileResult" role="status">${esc(preferenceStatus)}</p>`;
  bindProfileForm('profilePreferencesForm',async (data,form)=>{
    for (const input of form.querySelectorAll('input[type=checkbox]')) data[input.name] = input.checked;
    data.pageSize = Number(data.pageSize);
    if (!data.rememberLocation) data.lastLocation = null;
    if (!data.rememberFilters) Object.assign(data,{auditSort:null,auditOrder:null,auditColumns:null,historyArchived:null,historyDeleted:null});
    await saveProfilePreferences(data);
    if (form.isConnected) $('profileResult').textContent = 'Preferências salvas.';
  });
  $('profileReset').onclick = async event=>{
    const button = event.currentTarget;
    const form = button.form;
    [...form.elements].forEach(control=>control.disabled=true);
    try {
      await saveProfilePreferences({},true);
      if (button.isConnected) {
        profilePage();
        $('profileResult').textContent = 'Preferências restauradas.';
        $('profileReset').focus();
      }
    } catch (error) {
      if (button.isConnected) $('profileResult').textContent = error.message;
    } finally {
      [...form.elements].forEach(control=>control.disabled=false);
    }
  };
}

function bindProfileForm(id, submit) {
  const form = $(id);
  form.onsubmit = async event=>{
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const controls = [...form.elements];
    controls.forEach(control=>control.disabled=true);
    try { await submit(values,form); }
    catch (error) { if (form.isConnected) $('profileResult').textContent = error.message; }
    finally { controls.forEach(control=>control.disabled=false); }
  };
}
