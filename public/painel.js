const $ = (s) => document.querySelector(s);
const socket = io();
let estado = { atual: null, fila: [] };

socket.on('estado', (e) => { estado = e; desenharFila(); });

// Pede o PIN já na abertura, se houver
api('/api/login', { method: 'POST' }).catch(() => {});

function avisar(msg, erro = false) {
  const a = $('#aviso');
  a.textContent = msg;
  a.className = erro ? 'erro' : 'ok';
}

// Sugestões de nomes já cadastrados (evita "João" e "Joao" virarem duas pessoas)
let tAuto;
$('#nome').addEventListener('input', () => {
  clearTimeout(tAuto);
  tAuto = setTimeout(async () => {
    const q = $('#nome').value.trim();
    if (!q) return;
    try {
      const lista = await api('/api/pessoas?q=' + encodeURIComponent(q));
      $('#sugestoes').innerHTML = lista.map((p) => `<option value="${esc(p.nome)}">`).join('');
    } catch (e) { /* sugestão é opcional */ }
  }, 250);
});

// A busca só roda ao enviar (cada busca gasta cota da API do YouTube)
$('#form-busca').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const q = $('#busca').value.trim();
  if (!q) return;
  avisar('Buscando…');
  $('#resultados').innerHTML = '';
  try {
    const videos = await api('/api/busca?q=' + encodeURIComponent(q));
    if (!videos.length) {
      avisar('Nenhum karaokê encontrado. Tente incluir o nome do artista.', true);
      return;
    }
    avisar('');
    desenharResultados(videos);
  } catch (e) {
    avisar(e.message, true);
  }
});

function desenharResultados(videos) {
  const ul = $('#resultados');
  ul.innerHTML = '';
  videos.forEach((v) => {
    const li = document.createElement('li');
    li.innerHTML = `
      <img src="${esc(v.thumb)}" alt="" loading="lazy">
      <div class="info">
        <strong>${esc(v.titulo)}</strong>
        <span>${esc(v.canal)}</span>
        <a href="https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}" target="_blank" rel="noopener">Ver no YouTube</a>
      </div>
      <button type="button">Colocar na fila</button>`;
    li.querySelector('button').addEventListener('click', () => adicionar(v));
    ul.appendChild(li);
  });
}

async function adicionar(v) {
  const nome = $('#nome').value.trim();
  if (!nome) {
    avisar('Digite o nome de quem vai cantar antes de escolher a música.', true);
    $('#nome').focus();
    return;
  }
  try {
    await api('/api/fila', { method: 'POST', body: { nome, ...v } });
    avisar(`${nome} entrou na fila com “${v.titulo}”.`);
    $('#resultados').innerHTML = '';
    $('#busca').value = '';
    $('#nome').value = '';
    $('#nome').focus();
  } catch (e) {
    avisar(e.message, true);
  }
}

function desenharFila() {
  const ag = $('#agora');
  if (estado.atual) {
    const a = estado.atual;
    ag.innerHTML = `
      <div class="atual">
        <div>
          <span class="rotulo">Cantando agora</span>
          <strong>${esc(a.nome)}</strong>
          <span>${esc(a.titulo)}</span>
        </div>
        <div class="acoes">
          <button data-a="concluir" data-id="${a.id}">Concluir</button>
          <button data-a="pular" data-id="${a.id}" class="sec">Pular</button>
        </div>
      </div>`;
  } else {
    ag.innerHTML = '<p class="vazio">Ninguém cantando. A música começa assim que alguém entrar na fila.</p>';
  }

  $('#fila').innerHTML = estado.fila.map((f) => `
    <li>
      <div>
        <div class="quem"><strong>${esc(f.nome)}</strong><span>${esc(f.titulo)}</span></div>
        <div class="acoes">
          <button data-a="subir" data-id="${f.id}" aria-label="Subir na fila" title="Subir">▲</button>
          <button data-a="descer" data-id="${f.id}" aria-label="Descer na fila" title="Descer">▼</button>
          <button data-a="remover" data-id="${f.id}" aria-label="Remover da fila" title="Remover">✕</button>
        </div>
      </div>
    </li>`).join('');
}

async function acao(ev) {
  const b = ev.target.closest('button[data-a]');
  if (!b) return;
  const { a, id } = b.dataset;
  try {
    if (a === 'concluir') await api(`/api/fila/${id}/concluir`, { method: 'POST' });
    if (a === 'pular') await api(`/api/fila/${id}/pular`, { method: 'POST' });
    if (a === 'subir') await api(`/api/fila/${id}/mover`, { method: 'POST', body: { dir: 'up' } });
    if (a === 'descer') await api(`/api/fila/${id}/mover`, { method: 'POST', body: { dir: 'down' } });
    if (a === 'remover') await api(`/api/fila/${id}`, { method: 'DELETE' });
  } catch (e) {
    avisar(e.message, true);
  }
}
$('#agora').addEventListener('click', acao);
$('#fila').addEventListener('click', acao);
desenharFila();
