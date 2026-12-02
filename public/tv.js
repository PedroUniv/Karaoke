const $ = (s) => document.querySelector(s);

const PERIODO_RANKING = 'mes'; // 'mes' = últimos 30 dias | 'geral' = desde o começo
const TOP_RANKING = 5;         // quantas pessoas aparecem em cada ranking

let estado = { atual: null, fila: [] };
let player = null;
let pronto = false;
let iniciado = false;
let tocandoId = null;
let ultimoAtual = null;

// API do player do YouTube (a função precisa existir antes do script carregar)
window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player('player', {
    width: '100%',
    height: '100%',
    playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady: () => { pronto = true; aplicar(); },
      onStateChange: (e) => { if (e.data === YT.PlayerState.ENDED) acabou('concluir'); },
      // 101/150: o dono do vídeo bloqueou a reprodução fora do YouTube
      onError: (e) => acabou([100, 101, 150].includes(e.data) ? 'erro' : 'pular'),
    },
  });
};
const yt = document.createElement('script');
yt.src = 'https://www.youtube.com/iframe_api';
document.head.appendChild(yt);

function acabou(oQue) {
  const id = tocandoId;
  if (!id) return;
  api(`/api/fila/${id}/${oQue}`, { method: 'POST' }).catch((e) => console.error(e));
}

function desenhar() {
  const a = estado.atual;
  $('#quem').textContent = a ? a.nome : 'Ninguém ainda';
  $('#musica').textContent = a ? a.titulo : '';
  $('#proximos').innerHTML = estado.fila.slice(0, 8).map((f) =>
    `<li><strong>${esc(f.nome)}</strong><span>${esc(f.titulo)}</span></li>`
  ).join('') || '<li class="vazio">Ninguém na fila</li>';
  document.body.classList.toggle('tocando', !!a);
}

function aplicar() {
  if (!pronto || !iniciado) return;
  const a = estado.atual;
  if (!a) {
    if (tocandoId !== null) { player.stopVideo(); tocandoId = null; }
    return;
  }
  if (a.id !== tocandoId) {
    tocandoId = a.id;
    player.loadVideoById(a.video_id);
  }
}

// ---------- ranking fixo na lateral ----------
function linhasRanking(itens) {
  return itens.slice(0, TOP_RANKING).map((i) =>
    `<li><div><div class="rn">${esc(i.nome)}</div><div class="rt">${i.total}</div></div></li>`
  ).join('') || '<li class="vazio">Sem dados</li>';
}

async function carregarRanking() {
  try {
    const r = await api('/api/ranking?periodo=' + PERIODO_RANKING);
    $('#rk-cantores').innerHTML = linhasRanking(r.cantores);
    $('#rk-visitas').innerHTML = linhasRanking(r.visitas);
  } catch (e) {
    console.error(e);
  }
}
$('#rk-periodo').textContent = PERIODO_RANKING === 'mes' ? 'Últimos 30 dias' : 'Desde o começo';
carregarRanking();
setInterval(carregarRanking, 60000);

io().on('estado', (e) => {
  estado = e;
  desenhar();
  aplicar();
  // quando entra outra música no palco, o ranking pode ter mudado
  const idAtual = e.atual ? e.atual.id : null;
  if (idAtual !== ultimoAtual) {
    ultimoAtual = idAtual;
    carregarRanking();
  }
});

$('#btn-inicio').addEventListener('click', async () => {
  try {
    await api('/api/login', { method: 'POST' });
  } catch (e) {
    return;
  }
  iniciado = true;
  $('#inicio').remove();
  aplicar();
});
desenhar();
