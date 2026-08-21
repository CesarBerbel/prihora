-- Versionamento da disponibilidade (doc 12, 12.10).
--
-- Cada profissional tem um contador incrementado em qualquer alteracao que afete a
-- disponibilidade; as chaves de cache incluem-no. Nao e preciso enumerar e apagar
-- chaves de dias — as antigas expiram sozinhas. Elimina toda uma classe de bugs de
-- invalidacao incompleta.
--
-- A logica vive na base de dados de proposito: sobrevive a qualquer caminho de escrita
-- que a aplicacao venha a esquecer.

CREATE OR REPLACE FUNCTION bump_availability_version(target uuid) RETURNS void AS $$
BEGIN
  UPDATE professionals
     SET availability_version = availability_version + 1,
         updated_at = now()
   WHERE id = target;
END;
$$ LANGUAGE plpgsql;

-- Para tabelas que referenciam professional_id diretamente.
CREATE OR REPLACE FUNCTION bump_from_professional_id() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM bump_availability_version(OLD.professional_id);
    RETURN OLD;
  END IF;

  PERFORM bump_availability_version(NEW.professional_id);
  -- Numa remarcacao entre profissionais, ambos os calendarios mudam.
  IF TG_OP = 'UPDATE' AND OLD.professional_id IS DISTINCT FROM NEW.professional_id THEN
    PERFORM bump_availability_version(OLD.professional_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER appointments_bump_version
  AFTER INSERT OR UPDATE OR DELETE ON appointments
  FOR EACH ROW EXECUTE FUNCTION bump_from_professional_id();

CREATE TRIGGER time_off_bump_version
  AFTER INSERT OR UPDATE OR DELETE ON time_off
  FOR EACH ROW EXECUTE FUNCTION bump_from_professional_id();

CREATE TRIGGER working_hours_bump_version
  AFTER INSERT OR UPDATE OR DELETE ON working_hours
  FOR EACH ROW EXECUTE FUNCTION bump_from_professional_id();

CREATE TRIGGER schedule_exceptions_bump_version
  AFTER INSERT OR UPDATE OR DELETE ON schedule_exceptions
  FOR EACH ROW EXECUTE FUNCTION bump_from_professional_id();

CREATE TRIGGER professional_services_bump_version
  AFTER INSERT OR UPDATE OR DELETE ON professional_services
  FOR EACH ROW EXECUTE FUNCTION bump_from_professional_id();

-- Um servico afeta todos os profissionais habilitados a executa-lo.
CREATE OR REPLACE FUNCTION bump_from_service() RETURNS trigger AS $$
DECLARE
  target_service uuid := COALESCE(NEW.id, OLD.id);
  affected uuid;
BEGIN
  FOR affected IN
    SELECT professional_id FROM professional_services WHERE service_id = target_service
  LOOP
    PERFORM bump_availability_version(affected);
  END LOOP;

  IF COALESCE(NEW.owner_type, OLD.owner_type) = 'professional' THEN
    PERFORM bump_availability_version(COALESCE(NEW.owner_id, OLD.owner_id));
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- So o que afeta disponibilidade: nome e descricao nao mexem na agenda.
CREATE TRIGGER services_bump_version
  AFTER INSERT OR DELETE ON services
  FOR EACH ROW EXECUTE FUNCTION bump_from_service();

CREATE TRIGGER services_bump_version_update
  AFTER UPDATE OF active, duration_min, buffer_before_min, buffer_after_min, modes, price_type, price_cents
  ON services
  FOR EACH ROW EXECUTE FUNCTION bump_from_service();

-- Alteracoes as definicoes do proprio profissional. BEFORE UPDATE para evitar
-- recursao: o incremento entra na mesma escrita, sem disparar outro trigger.
CREATE OR REPLACE FUNCTION professionals_bump_own_version() RETURNS trigger AS $$
BEGIN
  NEW.availability_version := OLD.availability_version + 1;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER professionals_bump_version
  BEFORE UPDATE OF
    status, timezone, min_notice_minutes, max_advance_days, slot_granularity_min,
    default_buffer_before_min, default_buffer_after_min, travel_radius_km,
    travel_buffer_min, buffers_within_working_hours, booking_mode, primary_location_id
  ON professionals
  FOR EACH ROW EXECUTE FUNCTION professionals_bump_own_version();
