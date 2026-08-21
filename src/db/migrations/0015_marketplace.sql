-- Marco 3: avaliacoes, portfolio, geocodificacao, ranking e "disponivel agora".

-- ── E-10 · Avaliacoes verificadas (RN-100 a RN-108) ─────────────────────────
--
-- A verificacao e ESTRUTURAL, nao heuristica: so existe avaliacao onde existe uma
-- marcacao concluida, e uma por marcacao. E o que torna impossivel a fabrica de
-- avaliacoes falsas que o doc 09 lista como ameaca especifica deste produto.
CREATE TYPE review_status AS ENUM ('published', 'pending_moderation', 'hidden');

CREATE TABLE reviews (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id  uuid NOT NULL UNIQUE REFERENCES appointments (id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  client_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
  -- RN-102: qualidade, atendimento, pontualidade, ambiente (so at_venue) e resultado.
  ratings         jsonb NOT NULL,
  overall         numeric(2, 1) NOT NULL CHECK (overall BETWEEN 1 AND 5),
  comment         text CHECK (comment IS NULL OR length(comment) <= 1000),
  status          review_status NOT NULL DEFAULT 'published',
  -- RN-104: uma resposta publica por avaliacao. O profissional nao pode eliminar.
  reply_text      text CHECK (reply_text IS NULL OR length(reply_text) <= 1000),
  replied_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reviews_professional_idx ON reviews (professional_id, created_at DESC)
  WHERE status = 'published';

-- ── E-07 · Portfolio ────────────────────────────────────────────────────────
--
-- `portfolio_items` ja existe desde 0004. Falta o armazenamento dos ficheiros.
CREATE TABLE media_files (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Formato normalizado no servidor; o original nunca e servido.
  content_type  text NOT NULL,
  byte_size     int NOT NULL,
  width         int NOT NULL,
  height        int NOT NULL,
  -- Guardado como bytes na base: para poucas centenas de profissionais e simples e
  -- consistente com o resto. Passar para armazenamento de objetos e uma troca de
  -- implementacao deste modulo, nao uma migracao de modelo.
  data          bytea NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX media_files_owner_idx ON media_files (owner_user_id, created_at DESC);

ALTER TABLE portfolio_items
  ADD COLUMN media_file_id uuid REFERENCES media_files (id) ON DELETE SET NULL,
  ADD COLUMN width int,
  ADD COLUMN height int;

-- ── S4 · Geocodificacao ─────────────────────────────────────────────────────
--
-- Cache persistente: o servico externo tem limite de pedidos e a mesma morada nao muda
-- de coordenadas. Doc 12 §12.6 proibe chamar servicos externos no caminho critico do
-- calculo — isto so e usado ao gravar uma morada.
CREATE TABLE geocode_cache (
  query      text PRIMARY KEY,
  lat        double precision,
  lng        double precision,
  city       text,
  municipality text,
  postal_code text,
  provider   text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── E-17 · Disponivel agora ─────────────────────────────────────────────────
--
-- A tabela `availability_windows` ja existe desde 0005. Falta contar as ativacoes por
-- semana para o limite de plano (RN-055).
CREATE INDEX availability_windows_week_idx
  ON availability_windows (professional_id, created_at DESC);

-- ── RN-120 a RN-125 · Ranking ───────────────────────────────────────────────
--
-- Os pesos sao configuraveis em backoffice, VERSIONADOS e auditaveis (RN-121). Uma
-- alteracao de pesos muda quem aparece primeiro no pais inteiro: tem de deixar rasto.
CREATE TABLE ranking_weights (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version     int NOT NULL UNIQUE,
  weights     jsonb NOT NULL,
  active      boolean NOT NULL DEFAULT false,
  note        text,
  created_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ranking_weights_active_idx ON ranking_weights (active) WHERE active;

INSERT INTO ranking_weights (version, weights, active, note) VALUES (
  1,
  '{
    "match": 3.0,
    "proximity": 2.0,
    "availability": 2.5,
    "quality": 1.5,
    "reliability": 1.0,
    "responsiveness": 0.5,
    "completeness": 0.5,
    "recurrence": 0.5,
    "dormancyPenalty": 2.0,
    "availableNowBoost": 1.5,
    "newcomerBoost": 0.8
  }'::jsonb,
  true,
  'Pesos iniciais. Por calibrar com dados reais de busca (RN-121).'
);

-- Derivados que o ranking le (doc 05 §5.4): recalculados por job, nunca a mao.
ALTER TABLE professionals
  ADD COLUMN median_response_minutes int;
