# Karaokê

Fila de karaokê com busca no YouTube, tela para a TV e rankings. Node.js + MariaDB.

## Instalação

1. **Banco (no seu MariaDB):**
   ```sql
   -- como root:
   SOURCE schema.sql;
   CREATE USER 'karaoke'@'localhost' IDENTIFIED BY 'sua_senha';
   GRANT ALL ON karaoke.* TO 'karaoke'@'localhost';
   ```
2. **Chave do YouTube:** no Google Cloud Console, crie um projeto, ative a *YouTube Data API v3* e gere uma chave de API.
3. **Configuração:**
   ```bash
   cp .env.example .env     # edite com a senha do banco, a chave do YouTube e o PIN
   npm install
   npm start
   ```
4. Acesse:
   - `http://SERVIDOR:3000/painel` — organizador (computador ou tablet)
   - `http://SERVIDOR:3000/tv` — abrir na TV, tela cheia (F11) e clicar em "Iniciar a tela"
   - `http://SERVIDOR:3000/ranking` — rankings

## Como funciona

- O organizador digita o nome, busca a música e clica em **Colocar na fila**. A busca acrescenta "karaoke" ao termo, aceita só vídeos que podem ser tocados fora do YouTube e mostra só resultados com "karaoke" no título ou no canal.
- A primeira pessoa da fila vai direto para o palco. Quando o vídeo termina na TV, a fila avança sozinha. Se um vídeo não puder ser reproduzido, ele é pulado.
- **Ranking de visitas:** conta uma noite por pessoa. A "noite" vira às 6h da manhã, então quem canta depois da meia-noite continua na mesma noite.
- **Ranking de quem mais canta:** conta só músicas concluídas (músicas puladas não contam).

## Observações

- A busca do YouTube custa 100 unidades da cota diária (10.000 por padrão), cerca de 100 buscas por dia. Resultados ficam em cache por 6 horas.
- A TV fica sem som até o primeiro clique em "Iniciar a tela" (regra dos navegadores).
- O PIN fica salvo no navegador depois da primeira vez. Deixe `ADMIN_PIN` vazio para desativar.
- Para acessar de fora da sua rede, use um proxy reverso com HTTPS (Cloudflare Tunnel, Nginx).

## Próximos passos

- Cadastro pelo celular: QR code que abre uma página onde a pessoa informa nome e celular e escolhe a música. A coluna `pessoas.celular` já existe para identificar quem volta.
- Mostrar o ranking na TV quando a fila estiver vazia.
