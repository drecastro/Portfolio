'use strict';

const catalog = [
  { code: '000101', name: 'Trama Bruma', stock: 32, active: true },
  { code: '000102', name: 'Lona Horizonte', stock: 4, active: true },
  { code: '000103', name: 'Sarja Aurora', stock: 24, active: true },
  { code: '000104', name: 'Canvas Âmbar', stock: 9, active: false }
];
const counts = [
  { code: '000101', amount: 29.5, location: 'Reserva', author: 'Operador' },
  { code: '000102', amount: 0, location: 'Expositor', author: 'Operador' }
];
const pages = ['Visão geral', 'Contagem', 'Consolidado', 'Catálogo', 'Acessos'];
const byId = id => document.getElementById(id);
const format = value => value.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
let page = 'Visão geral';
let status = 'Aberto';
let snapshot;

function table(headers, rows) {
  return '<article><table><thead><tr>' + headers.map(text => '<th scope="col">' + text + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(text => '<td>' + text + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></article>';
}

function consolidate() {
  return catalog.map(product => {
    const entries = counts.filter(entry => entry.code === product.code);
    const physical = entries.length ? entries.reduce((sum, entry) => sum + entry.amount, 0) : null;
    return { ...product, physical };
  });
}

function render(message = '') {
  const role = byId('role').value;
  const admin = role === 'Administrador';
  const visible = pages.filter(name => (name !== 'Acessos' || admin) && (name !== 'Catálogo' || role !== 'Operador'));
  if (!visible.includes(page)) page = 'Visão geral';
  byId('navigation').innerHTML = visible.map(name => '<button type="button" data-page="' + name + '"' +
    (page === name ? ' aria-current="page"' : '') + '>' + name + '</button>').join('');
  byId('status').textContent = status;
  byId('notice').textContent = message;
  const products = snapshot ?? consolidate();
  const active = products.filter(product => product.active);
  const counted = active.filter(product => product.physical !== null).length;
  let content = '';

  if (page === 'Visão geral') {
    content = '<p>Acompanhe um inventário de tecidos, registre metragens e compare o saldo físico com o saldo do sistema.</p>' +
      '<div class="grid"><div class="card"><strong>' + active.length + '</strong>Itens ativos</div><div class="card"><strong>' +
      counted + '</strong>Itens contados</div><div class="card"><strong>' + (active.length - counted) + '</strong>Pendências</div></div>';
    if (admin && status !== 'Finalizado') {
      content += status === 'Aberto' ? '<button id="toggle">Bloquear contagem</button>' :
        '<div class="actions"><button id="toggle">Reabrir contagem</button><button id="finish">Revisar finalização</button></div>' +
        '<dialog id="confirm"><h2>Finalizar ciclo DEMO-01?</h2><p>' + (active.length - counted) +
        ' item(ns) pendente(s). O consolidado manterá essas pendências após o fechamento.</p>' +
        '<div class="actions"><button id="back">Voltar</button><button id="approve">Confirmar finalização</button></div></dialog>';
    }
  }

  if (page === 'Contagem') {
    const permitted = role !== 'Consulta' && status === 'Aberto';
    const ownCounts = role === 'Operador' ? counts.filter(entry => entry.author === role) : counts;
    content = permitted ? '<form id="count-form"><label>Produto<select id="product">' + active.map(product =>
      '<option value="' + product.code + '">' + product.code + ' · ' + product.name + '</option>').join('') +
      '</select></label><label>Local<select id="location"><option>Reserva</option><option>Expositor</option></select></label>' +
      '<label>Metragem<input id="amount" type="number" min="0" max="10000" step="0.001" required></label><button>Registrar</button></form>' :
      '<p>' + (role === 'Consulta' ? 'Perfil com acesso de leitura.' : 'A contagem está indisponível neste estado.') + '</p>';
    content += '<h2>Lançamentos</h2>' + table(['Código', 'Local', 'Metros', 'Perfil'], ownCounts.map(entry =>
      [entry.code, entry.location, format(entry.amount), entry.author]));
  }

  if (page === 'Consolidado') {
    content = '<p>As metragens de um mesmo item são somadas. Uma contagem registrada com zero aparece como saldo físico zero.</p>' +
      table(['Produto', 'Sistema', 'Físico', 'Diferença'], products.map(product => [
        product.name, format(product.stock), product.active ? product.physical === null ? 'Pendente' : format(product.physical) : 'Fora de linha',
        product.physical === null ? '—' : format(product.physical - product.stock)
      ]));
  }

  if (page === 'Catálogo') {
    content = '<p>O código é tratado como texto para preservar zeros à esquerda.</p>' +
      table(['Código', 'Descrição', 'Situação'], products.map(product =>
        [product.code, product.name, product.active ? 'Ativo' : 'Fora de linha']));
  }

  if (page === 'Acessos') {
    content = '<p>Selecione outro perfil no cabeçalho para experimentar sua navegação. A troca de perfil é uma simulação, sem login.</p>' +
      table(['Perfil', 'Permissões na demo'], [
        ['Administrador', 'Consultar, lançar, bloquear, reabrir e finalizar'],
        ['Operador', 'Lançar com o ciclo aberto e ver seus registros na contagem'],
        ['Consulta', 'Acompanhar lançamentos, catálogo e consolidado em leitura']
      ]);
  }
  byId('screen').innerHTML = '<h1 id="title" tabindex="-1">' + page + '</h1>' + content;
}

byId('navigation').addEventListener('click', event => {
  if (!event.target.dataset.page) return;
  page = event.target.dataset.page;
  render();
  byId('title').focus();
});
byId('role').addEventListener('change', () => render('Perfil atualizado.'));
byId('screen').addEventListener('click', event => {
  if (byId('role').value !== 'Administrador') return;
  switch (event.target.id) {
    case 'toggle':
      if (status === 'Finalizado') return;
      status = status === 'Aberto' ? 'Bloqueado' : 'Aberto';
      render('Estado do ciclo atualizado.');
      byId('toggle').focus();
      break;
    case 'finish': byId('confirm').showModal(); break;
    case 'back': byId('confirm').close(); break;
    case 'approve':
      if (status !== 'Bloqueado') return;
      snapshot = consolidate();
      status = 'Finalizado';
      render('Ciclo finalizado. Consulte o consolidado.');
      byId('title').focus();
      break;
  }
});
byId('screen').addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id !== 'count-form' || status !== 'Aberto' || byId('role').value === 'Consulta') return;
  if (!event.target.reportValidity()) return;
  counts.push({ code: byId('product').value, location: byId('location').value,
    amount: byId('amount').valueAsNumber, author: byId('role').value });
  render('Lançamento registrado.');
  byId('product').focus();
});
render();