-- RGPD: consentimentos, pedidos de titular e anonimizacao (E-15, doc 09 §9.5).

-- Finalidades cuja base de licitude e o consentimento (doc 09, "Bases de licitude").
-- Conta, marcacoes e notificacoes transacionais NAO entram aqui: a base e a execucao
-- do contrato, e pedir consentimento para elas seria pedir permissao para cumprir o
-- que foi contratado — alem de sugerir, falsamente, que podem ser recusadas.
CREATE TYPE consent_purpose AS ENUM (
  'marketing',
  'analytics',
  'precise_location'
);

CREATE TABLE consents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose      consent_purpose NOT NULL,
  granted      boolean NOT NULL,
  granted_at   timestamptz,
  revoked_at   timestamptz,
  -- Prova do que foi aceite: sem a versao do texto, um consentimento nao demonstra
  -- consentimento nenhum.
  policy_version text NOT NULL,
  source       text NOT NULL DEFAULT 'conta',
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, purpose)
);

CREATE INDEX consents_user_idx ON consents (user_id);

-- Pedidos de titular (doc 09, "Direitos dos titulares"). Prazo legal de 30 dias, alvo
-- interno de 72 h para a exportacao.
CREATE TYPE data_request_kind AS ENUM ('export', 'deletion');
CREATE TYPE data_request_status AS ENUM ('pending', 'completed', 'failed', 'cancelled');

CREATE TABLE data_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind         data_request_kind NOT NULL,
  status       data_request_status NOT NULL DEFAULT 'pending',
  -- Prazo legal. Existe para ser medivel: um direito sem prazo verificavel nao e um
  -- direito, e o backoffice tem de conseguir mostrar o que esta a aproximar-se dele.
  due_at       timestamptz NOT NULL,
  completed_at timestamptz,
  -- Resumo do que foi conservado e porque (US-110 exige informar por escrito).
  summary      jsonb,
  error        text,
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX data_requests_pending_idx ON data_requests (status, due_at)
  WHERE status = 'pending';
CREATE INDEX data_requests_user_idx ON data_requests (user_id, created_at DESC);

-- RN-011: eliminar anonimiza, nao apaga. O momento fica registado para que uma conta
-- anonimizada nunca seja confundida com uma conta ativa sem nome.
ALTER TABLE users ADD COLUMN anonymized_at timestamptz;

CREATE INDEX users_anonymized_idx ON users (anonymized_at) WHERE anonymized_at IS NOT NULL;

-- Os identificadores unicos deixam de valer depois da anonimizacao: dois utilizadores
-- eliminados nao podem colidir por terem ambos email nulo (ja e permitido), mas a
-- restricao de identidade exigia email OU telefone. Uma conta anonimizada nao tem
-- nenhum dos dois.
ALTER TABLE users DROP CONSTRAINT users_identity_present;
ALTER TABLE users ADD CONSTRAINT users_identity_present CHECK (
  anonymized_at IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL
);
