require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const pool = require('./db');

const PORT = process.env.PORT || 3000;
const PIN = process.env.ADMIN_PIN || '';

// "Dia" da noite de karaokê: vira às 6h da manhã, então quem canta
// à 0h30 ainda conta como a mesma noite.
const DIA = 'DATE(NOW() - INTERVAL 6 HOUR)';

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.get('/', (req, res) => res.redirect('/painel'));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

// ---------- utilidades ----------
const h = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    console.error(e);
    res.status(500).json({ erro: 'Erro interno no servidor.' });
  });

function auth(req, res, next) {
  if (!PIN || req.get('x-admin-pin') === PIN) return next();
  res.status(401).json({ erro: 'PIN inválido.' });
}

const entidades = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decodificar = (s) => (s || '').replace(/&(amp|lt|gt|quot|#39);/g, (m) => entidades[m]);

// ---------- estado da fila ----------
async function estado() {
  const [rows] = await pool.query(
    `SELECT f.id, f.video_id, f.titulo, f.canal, f.thumb, f.status, f.posicao, p.nome
       FROM fila f JOIN pessoas p ON p.id = f.pessoa_id
      WHERE f.status IN ('cantando','aguardando')
      ORDER BY f.status = 'cantando' DESC, f.posicao ASC, f.id ASC`
  );
  return {
    atual: rows.find((r) => r.status === 'cantando') || null,
    fila: rows.filter((r) => r.status === 'aguardando'),
  };
}

async function emitir() {
  io.emit('estado', await estado());
}

// Se ninguém está cantando, a primeira da fila assume o palco.
async function promoverProxima() {
  const [[atual]] = await pool.query("SELECT id FROM fila WHERE status = 'cantando' LIMIT 1");
  if (atual) return;
  const [[prox]] = await pool.query(
    "SELECT id FROM fila WHERE status = 'aguardando' ORDER BY posicao, id LIMIT 1"
  );
  if (prox) {
    await pool.query("UPDATE fila SET status = 'cantando', iniciado_em = NOW() WHERE id = ?", [prox.id]);
  }
}

io.on('connection', async (socket) => {
  try {
    socket.emit('estado', await estado());
  } catch (e) {
    console.error(e);
  }
});

// ---------- rotas ----------
app.post('/api/login', auth, (req, res) => res.json({ ok: true }));

app.get('/api/fila', h(async (req, res) => res.json(await estado())));

app.get('/api/pessoas', auth, h(async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json([]);
  const like = q.replace(/[\\%_]/g, '\\$&') + '%';
  const [rows] = await pool.query('SELECT id, nome FROM pessoas WHERE nome LIKE ? ORDER BY nome LIMIT 8', [like]);
  res.json(rows);
}));

// Busca no YouTube: só entram vídeos de karaokê com boa chance de tocar na TV
const cache = new Map();
const SEIS_HORAS = 6 * 60 * 60 * 1000;
const REGIAO = (process.env.REGIAO || 'BR').toUpperCase();
const MAX_RESULTADOS = 15;

function podeTocar(v) {
  const st = v.status || {};
  const cd = v.contentDetails || {};
  if (st.embeddable !== true) return false;
  if (st.privacyStatus !== 'public') return false;
  const rr = cd.regionRestriction;
  if (rr) {
    if (rr.blocked && rr.blocked.includes(REGIAO)) return false;
    if (rr.allowed && !rr.allowed.includes(REGIAO)) return false;
  }
  const classif = (cd.contentRating && cd.contentRating.ytRating) || '';
  if (classif === 'ytAgeRestricted') return false;
  return true;
}

app.get('/api/busca', auth, h(async (req, res) => {
  const q = (req.query.q || '').trim();
  if (q.length < 2) return res.json([]);

  const chave = q.toLowerCase();
  const guardado = cache.get(chave);
  if (guardado && Date.now() - guardado.t < SEIS_HORAS) return res.json(guardado.dados);

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ erro: 'Falta configurar YOUTUBE_API_KEY no arquivo .env.' });
  }

  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: '30',
    q: /karaok/i.test(q) ? q : `${q} karaoke`,
    key: apiKey,
  });
  const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + params);
  const json = await r.json();

  if (!r.ok) {
    const motivo = json.error && json.error.errors && json.error.errors[0] && json.error.errors[0].reason;
    const erro = motivo === 'quotaExceeded'
      ? 'A cota diária de buscas do YouTube acabou. Ela volta amanhã.'
      : 'Erro ao buscar no YouTube: ' + ((json.error && json.error.message) || r.status);
    return res.status(502).json({ erro });
  }

  let candidatos = (json.items || [])
    .filter((i) => i.id && i.id.videoId)
    .map((i) => ({
      video_id: i.id.videoId,
      titulo: decodificar(i.snippet.title),
      canal: decodificar(i.snippet.channelTitle),
      thumb: (i.snippet.thumbnails && i.snippet.thumbnails.medium && i.snippet.thumbnails.medium.url) || '',
    }))
    .filter((v) => /karaok/i.test(v.titulo + ' ' + v.canal));
  if (!candidatos.length) return res.json([]);

  // vídeos que já falharam na TV antes
  try {
    const [bloq] = await pool.query(
      'SELECT video_id FROM videos_bloqueados WHERE video_id IN (?)',
      [candidatos.map((c) => c.video_id)]
    );
    const ruins = new Set(bloq.map((b) => b.video_id));
    candidatos = candidatos.filter((c) => !ruins.has(c.video_id));
  } catch (e) {
    console.error('Tabela videos_bloqueados indisponível:', e.message);
  }
  if (!candidatos.length) return res.json([]);

  // confere no YouTube se cada vídeo está liberado para tocar aqui (1 unidade de cota)
  const pv = new URLSearchParams({
    part: 'status,contentDetails',
    id: candidatos.map((c) => c.video_id).join(','),
    key: apiKey,
  });
  const rv = await fetch('https://www.googleapis.com/youtube/v3/videos?' + pv);
  const jv = await rv.json();
  if (rv.ok) {
    const info = new Map((jv.items || []).map((v) => [v.id, v]));
    candidatos = candidatos.filter((c) => info.has(c.video_id) && podeTocar(info.get(c.video_id)));
  } else {
    console.error('Falha ao checar os vídeos:', jv.error && jv.error.message);
  }

  const dados = candidatos.slice(0, MAX_RESULTADOS);
  if (dados.length) cache.set(chave, { t: Date.now(), dados });
  res.json(dados);
}));

app.post('/api/fila', auth, h(async (req, res) => {
  const { nome, video_id, titulo, canal, thumb } = req.body || {};
  if (!nome || !nome.trim() || !video_id || !titulo) {
    return res.status(400).json({ erro: 'Informe o nome e escolha uma música.' });
  }
  const n = nome.trim().slice(0, 80);

  const [[existente]] = await pool.query('SELECT id FROM pessoas WHERE nome = ? ORDER BY id LIMIT 1', [n]);
  let pessoaId;
  if (existente) {
    pessoaId = existente.id;
  } else {
    const [r] = await pool.query('INSERT INTO pessoas (nome) VALUES (?)', [n]);
    pessoaId = r.insertId;
  }

  await pool.query(`INSERT IGNORE INTO visitas (pessoa_id, data) VALUES (?, ${DIA})`, [pessoaId]);

  const [[m]] = await pool.query('SELECT COALESCE(MAX(posicao), 0) + 1 AS prox FROM fila');
  await pool.query(
    'INSERT INTO fila (pessoa_id, video_id, titulo, canal, thumb, posicao) VALUES (?, ?, ?, ?, ?, ?)',
    [pessoaId, String(video_id).slice(0, 20), String(titulo).slice(0, 255),
     String(canal || '').slice(0, 120), String(thumb || '').slice(0, 255), m.prox]
  );

  await promoverProxima();
  await emitir();
  res.json({ ok: true });
}));

// Terminou de cantar (chamado pela TV quando o vídeo acaba, ou pelo organizador)
app.post('/api/fila/:id/concluir', auth, h(async (req, res) => {
  await pool.query(
    "UPDATE fila SET status = 'concluida', concluido_em = NOW() WHERE id = ? AND status = 'cantando'",
    [req.params.id]
  );
  await promoverProxima();
  await emitir();
  res.json({ ok: true });
}));

// A TV não conseguiu tocar o vídeo: pula e lembra dele para não aparecer mais nas buscas
app.post('/api/fila/:id/erro', auth, h(async (req, res) => {
  const [[item]] = await pool.query(
    "SELECT video_id FROM fila WHERE id = ? AND status = 'cantando'",
    [req.params.id]
  );
  if (item) {
    await pool.query('INSERT IGNORE INTO videos_bloqueados (video_id) VALUES (?)', [item.video_id]);
    cache.clear();
  }
  await pool.query(
    "UPDATE fila SET status = 'pulada', concluido_em = NOW() WHERE id = ? AND status = 'cantando'",
    [req.params.id]
  );
  await promoverProxima();
  await emitir();
  res.json({ ok: true });
}));

app.post('/api/fila/:id/pular', auth, h(async (req, res) => {
  await pool.query(
    "UPDATE fila SET status = 'pulada', concluido_em = NOW() WHERE id = ? AND status IN ('cantando','aguardando')",
    [req.params.id]
  );
  await promoverProxima();
  await emitir();
  res.json({ ok: true });
}));

app.delete('/api/fila/:id', auth, h(async (req, res) => {
  await pool.query("DELETE FROM fila WHERE id = ? AND status = 'aguardando'", [req.params.id]);
  await emitir();
  res.json({ ok: true });
}));

app.post('/api/fila/:id/mover', auth, h(async (req, res) => {
  const dir = req.body && req.body.dir === 'up' ? -1 : 1;
  const [rows] = await pool.query(
    "SELECT id, posicao FROM fila WHERE status = 'aguardando' ORDER BY posicao, id"
  );
  const i = rows.findIndex((r) => String(r.id) === String(req.params.id));
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return res.json({ ok: true });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('UPDATE fila SET posicao = ? WHERE id = ?', [rows[j].posicao, rows[i].id]);
    await conn.query('UPDATE fila SET posicao = ? WHERE id = ?', [rows[i].posicao, rows[j].id]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  await emitir();
  res.json({ ok: true });
}));

// Rankings (públicos, a TV e o painel podem mostrar)
app.get('/api/ranking', h(async (req, res) => {
  const mes = req.query.periodo === 'mes';
  const [visitas] = await pool.query(
    `SELECT p.nome, COUNT(*) AS total
       FROM visitas v JOIN pessoas p ON p.id = v.pessoa_id
       ${mes ? `WHERE v.data >= ${DIA} - INTERVAL 30 DAY` : ''}
      GROUP BY p.id, p.nome ORDER BY total DESC, p.nome LIMIT 10`
  );
  const [cantores] = await pool.query(
    `SELECT p.nome, COUNT(*) AS total
       FROM fila f JOIN pessoas p ON p.id = f.pessoa_id
      WHERE f.status = 'concluida'
        ${mes ? 'AND f.concluido_em >= NOW() - INTERVAL 30 DAY' : ''}
      GROUP BY p.id, p.nome ORDER BY total DESC, p.nome LIMIT 10`
  );
  res.json({ visitas, cantores });
}));

server.listen(PORT, async () => {
  console.log(`Karaokê rodando em http://localhost:${PORT}`);
  try {
    await pool.query('SELECT 1');
    console.log('Banco de dados conectado.');
  } catch (e) {
    console.error('Não consegui conectar no banco:', e.message);
  }
});
