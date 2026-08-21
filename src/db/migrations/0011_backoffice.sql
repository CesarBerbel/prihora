-- Backoffice (E-13, doc 03, 3.4).

-- AD-08: para o MVP, telefone verificado + revisao manual do perfil antes da primeira
-- listagem. Escala mal, mas com poucas centenas de profissionais e viavel, e evita o
-- pior risco reputacional numa plataforma que envia pessoas a moradas privadas.
CREATE TYPE verification_status AS ENUM ('pending', 'in_review', 'verified', 'rejected');

ALTER TABLE professionals
  ADD COLUMN verification_status verification_status NOT NULL DEFAULT 'pending',
  ADD COLUMN verified_at timestamptz,
  ADD COLUMN verified_by uuid REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN verification_notes text,
  -- B2: destaque manual. Entra no ranking como fator explicito e auditavel; RN-124
  -- proibe influencia por pagamento fora do slot patrocinado, e isto nao e pago.
  ADD COLUMN manual_boost numeric(4, 2) NOT NULL DEFAULT 0,
  -- RN-010: a suspensao tem sempre motivo, porque o profissional e notificado dele.
  ADD COLUMN suspension_reason text,
  ADD COLUMN suspended_at timestamptz;

CREATE INDEX professionals_verification_idx ON professionals (verification_status)
  WHERE verification_status IN ('pending', 'in_review');

ALTER TABLE users
  ADD COLUMN suspension_reason text,
  ADD COLUMN suspended_at timestamptz;

-- B6: denuncias (doc 05).
CREATE TYPE report_status AS ENUM ('open', 'in_review', 'resolved', 'dismissed');

CREATE TABLE reports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  target_type      text NOT NULL CHECK (target_type IN ('professional', 'user', 'review', 'portfolio_item', 'appointment')),
  target_id        uuid NOT NULL,
  reason           text NOT NULL,
  description      text,
  status           report_status NOT NULL DEFAULT 'open',
  resolution       text,
  resolved_by      uuid REFERENCES users (id) ON DELETE SET NULL,
  resolved_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reports_open_idx ON reports (status, created_at)
  WHERE status IN ('open', 'in_review');
CREATE INDEX reports_target_idx ON reports (target_type, target_id);

-- B10: feature flags.
--
-- O gate de densidade por zona do marco 3 depende disto: o marketplace fica desligado
-- por zona ate haver oferta suficiente (doc 08, 8.3). Uma zona a menos numa lista e
-- uma decisao de negocio, nao um deploy.
CREATE TABLE feature_flags (
  key         text PRIMARY KEY,
  enabled     boolean NOT NULL DEFAULT false,
  description text NOT NULL DEFAULT '',
  -- Ativacao seletiva: `{"zones": ["Lisboa"]}` liga so nessas zonas.
  payload     jsonb NOT NULL DEFAULT '{}',
  updated_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO feature_flags (key, enabled, description, payload) VALUES
  ('marketplace', false,
   'Busca e descoberta publica. Ligar por zona apenas acima do gate de densidade (doc 08).',
   '{"zones": []}'),
  ('available_now', false, 'Janelas de "Disponivel agora" (RN-051).', '{}'),
  ('reviews', false, 'Avaliacoes verificadas (RN-100).', '{}'),
  ('home_service_booking', false,
   'Reserva online ao domicilio. Exige geocodificacao de moradas (RN-141).', '{}');

-- B7: procura sem oferta.
--
-- A tabela existe antes do marketplace de proposito: quando a busca abrir, ja tem onde
-- escrever, e o doc 06 (6.8) exige registar cada busca sem resultados desde o primeiro dia.
CREATE TABLE demand_signals (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('search_no_results', 'out_of_radius', 'no_availability')),
  category_id  uuid REFERENCES categories (id) ON DELETE SET NULL,
  query        text,
  municipality text,
  postal_code  text,
  geo          geography(Point, 4326),
  user_id      uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX demand_signals_lookup_idx ON demand_signals (kind, municipality, created_at DESC);

-- B1: impersonacao de suporte.
--
-- Doc 09, 9.4: exige justificacao escrita, e sempre registada e o utilizador e informado.
-- A sessao criada e curta e sabe de quem veio — sem isso, um registo de auditoria
-- diria apenas que "alguem" fez alguma coisa.
ALTER TABLE sessions
  ADD COLUMN impersonated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN impersonation_reason text;

CREATE INDEX sessions_impersonation_idx ON sessions (impersonated_by)
  WHERE impersonated_by IS NOT NULL;
