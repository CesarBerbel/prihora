-- Reserva pelo cliente, notificacoes e atribuicao de origem (E-05, E-11 parcial).

-- Rotas do cliente que nao podem ser tomadas como slug de perfil (RN-007).
INSERT INTO reserved_slugs (slug, reason) VALUES
  ('marcacoes', 'produto'), ('conta', 'produto'), ('favoritos', 'produto'),
  ('avaliar', 'produto'), ('notificacoes', 'produto')
ON CONFLICT (slug) DO NOTHING;

-- RN-135: toda notificacao enviada e registada, para suporte e auditoria.
-- E tambem a caixa de entrada in-app (RN-132): o mesmo registo serve os dois canais.
CREATE TABLE notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type            text NOT NULL,
  channel         text NOT NULL CHECK (channel IN ('email', 'in_app', 'sms', 'push')),
  template        text NOT NULL,
  payload         jsonb NOT NULL DEFAULT '{}',
  appointment_id  uuid REFERENCES appointments (id) ON DELETE SET NULL,
  -- Preenchido quando o envio e adiado (RN-134: nada entre as 22:00 e as 08:00).
  scheduled_for   timestamptz,
  sent_at         timestamptz,
  delivery_status text NOT NULL DEFAULT 'pending'
    CHECK (delivery_status IN ('pending', 'sent', 'failed', 'skipped')),
  error           text,
  read_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;
CREATE INDEX notifications_pending_idx ON notifications (scheduled_for)
  WHERE delivery_status = 'pending';
-- Um lembrete so e enviado uma vez por marcacao e tipo (RN-130).
CREATE UNIQUE INDEX notifications_reminder_uq
  ON notifications (appointment_id, type, user_id)
  WHERE appointment_id IS NOT NULL AND type LIKE 'reminder_%';

-- RN-092: registo imutavel de primeiro contacto por par (cliente, profissional).
--
-- E a base tecnica do modelo de comissao (doc 04, 4.5). Definir mal aqui compromete
-- o negocio, por isso o registo existe desde o inicio, mesmo antes de haver comissao.
CREATE TABLE attribution_touches (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  professional_id      uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  first_source         appointment_source NOT NULL,
  first_seen_at        timestamptz NOT NULL DEFAULT now(),
  first_appointment_id uuid REFERENCES appointments (id) ON DELETE SET NULL,
  -- RN-094: o profissional ja tinha este cliente na sua base antes do primeiro
  -- contacto pelo marketplace. Nesse caso o cliente e reconhecidamente dele.
  pre_existing_client  boolean NOT NULL DEFAULT false,
  UNIQUE (client_user_id, professional_id)
);

CREATE INDEX attribution_touches_professional_idx
  ON attribution_touches (professional_id, first_seen_at DESC);

-- Impede que uma correcao distraida reescreva a origem de um primeiro contacto.
CREATE OR REPLACE FUNCTION attribution_touches_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.first_source IS DISTINCT FROM OLD.first_source
     OR NEW.first_seen_at IS DISTINCT FROM OLD.first_seen_at
     OR NEW.client_user_id IS DISTINCT FROM OLD.client_user_id
     OR NEW.professional_id IS DISTINCT FROM OLD.professional_id THEN
    RAISE EXCEPTION 'O primeiro contacto e imutavel (RN-092)';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER attribution_touches_no_rewrite
  BEFORE UPDATE ON attribution_touches
  FOR EACH ROW EXECUTE FUNCTION attribution_touches_immutable();

-- M4.5: favoritos do cliente.
CREATE TABLE favorites (
  client_user_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_user_id, professional_id)
);
