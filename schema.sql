CREATE DATABASE IF NOT EXISTS karaoke CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE karaoke;

CREATE TABLE IF NOT EXISTS pessoas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(80) NOT NULL,
  celular VARCHAR(20) NULL UNIQUE,          -- usado no cadastro pelo celular (fase 2)
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_nome (nome)
);

-- Uma linha por pessoa por noite: alimenta o ranking de visitas
CREATE TABLE IF NOT EXISTS visitas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pessoa_id INT NOT NULL,
  data DATE NOT NULL,
  UNIQUE KEY uq_pessoa_dia (pessoa_id, data),
  FOREIGN KEY (pessoa_id) REFERENCES pessoas(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS fila (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pessoa_id INT NOT NULL,
  video_id VARCHAR(20) NOT NULL,
  titulo VARCHAR(255) NOT NULL,
  canal VARCHAR(120) NOT NULL DEFAULT '',
  thumb VARCHAR(255) NOT NULL DEFAULT '',
  status ENUM('aguardando','cantando','concluida','pulada') NOT NULL DEFAULT 'aguardando',
  posicao INT NOT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  iniciado_em DATETIME NULL,
  concluido_em DATETIME NULL,
  INDEX idx_status_pos (status, posicao),
  FOREIGN KEY (pessoa_id) REFERENCES pessoas(id) ON DELETE CASCADE
);
