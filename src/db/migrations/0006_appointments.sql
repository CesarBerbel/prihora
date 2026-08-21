-- Clientes, marcacoes e o log imutavel de eventos (doc 04, 4.4 · doc 05).

-- CRM leve do profissional (P5).
CREATE TABLE client_records (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id  uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  establishment_id uuid REFERENCES establishments (id) ON DELETE SET NULL,
  user_id          uuid REFERENCES users (id) ON DELETE SET NULL,
  name             text NOT NULL,
  phone            text,
  email            citext,
  -- Notas privadas do profissional: nunca visiveis para o cliente (US-070).
  notes            text,
  tags             text[] NOT NULL DEFAULT '{}',
  -- Derivado, recalculado em cada transicao terminal de marcacao (doc 05, 5.4).
  stats            jsonb NOT NULL DEFAULT '{}',
  source           client_record_source NOT NULL DEFAULT 'manual',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX client_records_phone_uq
  ON client_records (professional_id, phone) WHERE phone IS NOT NULL;
CREATE UNIQUE INDEX client_records_email_uq
  ON client_records (professional_id, email) WHERE email IS NOT NULL;
CREATE INDEX client_records_user_idx ON client_records (user_id);

-- Idempotencia da reserva (doc 12, 12.11). Retencao 30 dias.
CREATE TABLE booking_requests (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key    text NOT NULL UNIQUE,
  client_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  appointment_id uuid,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE appointments (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- RN-067: codigo publico curto para suporte.
  code                  text NOT NULL UNIQUE,
  professional_id       uuid NOT NULL REFERENCES professionals (id) ON DELETE RESTRICT,
  establishment_id      uuid REFERENCES establishments (id) ON DELETE SET NULL,
  location_id           uuid REFERENCES locations (id) ON DELETE SET NULL,
  -- Referencia; quem manda e o snapshot (RN-027, RN-066).
  service_id            uuid REFERENCES services (id) ON DELETE SET NULL,
  client_user_id        uuid REFERENCES users (id) ON DELETE SET NULL,
  client_record_id      uuid NOT NULL REFERENCES client_records (id) ON DELETE RESTRICT,

  -- Intervalo EXIBIDO ao cliente.
  starts_at             timestamptz NOT NULL,
  ends_at               timestamptz NOT NULL,
  -- Intervalo OCUPADO, com buffers (RN-026). E este que a restricao de exclusao verifica.
  blocked_starts_at     timestamptz NOT NULL,
  blocked_ends_at       timestamptz NOT NULL,

  status                appointment_status NOT NULL,
  source                appointment_source NOT NULL,
  mode                  service_mode NOT NULL DEFAULT 'at_venue',
  -- RN-142: a morada completa so e revelada apos confirmacao.
  client_address        jsonb,
  client_geo            geography(Point, 4326),
  -- RN-066: nome, duracao, preco, taxa, politica e moeda no momento da criacao.
  snapshot              jsonb NOT NULL,
  price_cents           int NOT NULL DEFAULT 0,
  travel_fee_cents      int NOT NULL DEFAULT 0,
  total_cents           int NOT NULL DEFAULT 0,
  notes_client          text,
  notes_professional    text,
  -- RN-063.
  approval_deadline_at  timestamptz,
  -- RN-082, RN-083.
  rescheduled_from_id   uuid REFERENCES appointments (id) ON DELETE SET NULL,
  reschedule_count      int NOT NULL DEFAULT 0 CHECK (reschedule_count <= 2),
  cancelled_at          timestamptz,
  cancelled_by          actor_type,
  cancellation_reason   text,
  completed_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),

  -- Coerencia temporal: a ocupacao envolve sempre o servico.
  CONSTRAINT appointments_time_coherence CHECK (
    ends_at > starts_at
    AND blocked_ends_at >= ends_at
    AND blocked_starts_at <= starts_at
  )
);

-- RN-070: a ultima linha de defesa contra a dupla marcacao.
--
-- Sobrevive a qualquer caminho de escrita que esqueca a chave de idempotencia e o
-- bloqueio consultivo — incluindo migracoes, scripts de suporte e codigo futuro.
-- Cobre apenas os estados bloqueantes de RN-041.
ALTER TABLE appointments ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(blocked_starts_at, blocked_ends_at) WITH &&
  ) WHERE (status IN ('requested', 'confirmed', 'in_progress'));

CREATE INDEX appointments_professional_start_idx ON appointments (professional_id, starts_at);
CREATE INDEX appointments_client_start_idx ON appointments (client_user_id, starts_at);
-- Serve o job de expiracao de pedidos (RN-063).
CREATE INDEX appointments_expiry_idx ON appointments (status, approval_deadline_at)
  WHERE status = 'requested';
-- Serve o job de auto-conclusao (RN-087).
CREATE INDEX appointments_autocomplete_idx ON appointments (status, ends_at)
  WHERE status IN ('confirmed', 'in_progress');
CREATE INDEX appointments_client_record_idx ON appointments (client_record_id, starts_at DESC);

ALTER TABLE booking_requests
  ADD CONSTRAINT booking_requests_appointment_fk
  FOREIGN KEY (appointment_id) REFERENCES appointments (id) ON DELETE SET NULL;

-- Log imutavel: toda transicao de estado gera um registo (doc 04, convencoes globais).
-- Permite reconstituir qualquer caso em suporte (doc 11, R-04).
CREATE TABLE appointment_events (
  id             bigserial PRIMARY KEY,
  appointment_id uuid NOT NULL REFERENCES appointments (id) ON DELETE CASCADE,
  type           appointment_event_type NOT NULL,
  from_status    appointment_status,
  to_status      appointment_status,
  actor_type     actor_type NOT NULL,
  actor_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
  payload        jsonb NOT NULL DEFAULT '{}',
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX appointment_events_appointment_idx ON appointment_events (appointment_id, created_at);

-- Sem UPDATE nem DELETE: apenas INSERT (doc 05).
CREATE OR REPLACE FUNCTION appointment_events_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'appointment_events e imutavel: apenas INSERT e permitido';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER appointment_events_no_update
  BEFORE UPDATE OR DELETE ON appointment_events
  FOR EACH ROW EXECUTE FUNCTION appointment_events_immutable();
