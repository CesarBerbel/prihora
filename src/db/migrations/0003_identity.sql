-- Identidade, sessoes e OTP (doc 04, 4.1 · doc 05).

CREATE TABLE users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email             citext UNIQUE,
  phone             text UNIQUE,
  email_verified_at timestamptz,
  phone_verified_at timestamptz,
  name              text NOT NULL DEFAULT '',
  avatar_url        text,
  locale            text NOT NULL DEFAULT 'pt-PT',
  timezone          text NOT NULL DEFAULT 'Europe/Lisbon',
  -- RN-003: uma conta acumula papeis. Ser profissional nao impede reservar como cliente.
  roles             text[] NOT NULL DEFAULT ARRAY['client'],
  status            user_status NOT NULL DEFAULT 'active',
  -- RN-002: password e opcional e so para contas profissionais.
  password_hash     text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  -- RN-011: eliminacao anonimiza, nao apaga marcacoes concluidas.
  deleted_at        timestamptz,
  -- RN-001: identificado por email OU telemovel.
  CONSTRAINT users_identity_present CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE INDEX users_roles_idx ON users USING gin (roles);

-- RN-002: OTP de 6 digitos, valido 10 min, maximo 5 tentativas.
-- O codigo nunca e guardado em claro.
CREATE TABLE otp_codes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier    citext NOT NULL,
  channel       text NOT NULL CHECK (channel IN ('email', 'sms')),
  code_hash     text NOT NULL,
  expires_at    timestamptz NOT NULL,
  attempts      int NOT NULL DEFAULT 0,
  consumed_at   timestamptz,
  -- Bloqueio temporario apos 5 tentativas falhadas.
  locked_until  timestamptz,
  last_sent_at  timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX otp_codes_identifier_idx ON otp_codes (identifier, created_at DESC);
CREATE INDEX otp_codes_expiry_idx ON otp_codes (expires_at);

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  user_agent  text,
  ip          inet,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

-- Registo de seguranca (doc 05, retencao 3 anos).
CREATE TABLE audit_log (
  id            bigserial PRIMARY KEY,
  actor_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  action        text NOT NULL,
  target_type   text NOT NULL,
  target_id     text,
  before        jsonb,
  after         jsonb,
  ip            inet,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_target_idx ON audit_log (target_type, target_id, created_at DESC);
