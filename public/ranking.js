const $ = (s) => document.querySelector(s);
let periodo = 'mes';

function lista(el, itens, unidade) {
  el.innerHTML = itens.map((i) =>
    `<li><div><span>${esc(i.nome)}</span><span class="n">${i.total} ${i.total === 1 ? unidade[0] : unidade[1]}</span></div></li>`
  ).join('') || '<li class="vazio" style="list-style:none;margin-left:-2rem">Ainda sem dados.</li>';
}

async function carregar() {
  try {
    const r = await api('/api/ranking?periodo=' + periodo);
    lista($('#cantores'), r.cantores, ['música', 'músicas']);
    lista($('#visitas'), r.visitas, ['noite', 'noites']);
  } catch (e) { console.error(e); }
}

document.querySelectorAll('.periodo button').forEach((b) => {
  b.addEventListener('click', () => {
    periodo = b.dataset.p;
    document.querySelectorAll('.periodo button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    carregar();
  });
});

carregar();
setInterval(carregar, 30000);
