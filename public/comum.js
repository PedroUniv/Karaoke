// Funções compartilhadas pelas telas
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

async function api(url, opts = {}) {
  const r = await fetch(url, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-pin': localStorage.getItem('pin') || '',
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 401) {
    const novo = prompt('PIN do organizador:');
    if (!novo) throw new Error('É preciso informar o PIN.');
    localStorage.setItem('pin', novo);
    return api(url, opts);
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.erro || 'Algo deu errado.');
  return dados;
}
