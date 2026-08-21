-- Profissionais, estabelecimentos, locais, categorias e servicos (doc 05, 5.2).
--
-- Nota sobre estabelecimentos (AD-06): as tabelas existem desde o inicio porque a
-- migracao sai cara depois; a interface de equipas fica para a fase 2.

CREATE TABLE categories (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES categories (id) ON DELETE SET NULL,
  slug      citext NOT NULL UNIQUE,
  name      text NOT NULL,
  icon      text,
  sort_order int NOT NULL DEFAULT 0,
  -- Alimentam a busca por intencao (doc 03, B4).
  synonyms  text[] NOT NULL DEFAULT '{}',
  active    boolean NOT NULL DEFAULT true
);

CREATE TABLE establishments (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id       uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  name                text NOT NULL,
  slug                citext NOT NULL UNIQUE,
  description         text,
  primary_location_id uuid,
  status              establishment_status NOT NULL DEFAULT 'draft',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE locations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_type        owner_type NOT NULL,
  owner_id          uuid NOT NULL,
  label             text NOT NULL,
  address_line1     text NOT NULL,
  address_line2     text,
  postal_code       text NOT NULL,
  city              text NOT NULL,
  municipality      text,
  country           text NOT NULL DEFAULT 'PT',
  geo               geography(Point, 4326),
  is_primary        boolean NOT NULL DEFAULT false,
  notes_for_client  text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX locations_owner_idx ON locations (owner_type, owner_id);
CREATE INDEX locations_geo_idx ON locations USING gist (geo);

CREATE TABLE professionals (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- RN-005: exatamente um utilizador dono.
  user_id                   uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  slug                      citext NOT NULL UNIQUE,
  display_name              text NOT NULL,
  headline                  text CHECK (headline IS NULL OR length(headline) <= 80),
  bio                       text,
  timezone                  text NOT NULL DEFAULT 'Europe/Lisbon',
  category_ids              uuid[] NOT NULL DEFAULT '{}',
  specialties               text[] NOT NULL DEFAULT '{}',
  primary_location_id       uuid REFERENCES locations (id) ON DELETE SET NULL,
  service_modes             service_mode[] NOT NULL DEFAULT ARRAY['at_venue']::service_mode[],
  -- RN-062.
  booking_mode              booking_mode NOT NULL DEFAULT 'auto',
  -- RN-046.
  min_notice_minutes        int NOT NULL DEFAULT 120 CHECK (min_notice_minutes >= 0),
  max_advance_days          int NOT NULL DEFAULT 90 CHECK (max_advance_days > 0),
  -- RN-045.
  slot_granularity_min      int NOT NULL DEFAULT 15 CHECK (slot_granularity_min IN (15, 30, 60)),
  default_buffer_before_min int NOT NULL DEFAULT 0 CHECK (default_buffer_before_min BETWEEN 0 AND 120),
  default_buffer_after_min  int NOT NULL DEFAULT 0 CHECK (default_buffer_after_min BETWEEN 0 AND 120),
  -- RN-080.
  cancellation_window_hours int NOT NULL DEFAULT 12 CHECK (cancellation_window_hours >= 0),
  cancellation_policy_text  text,
  -- RN-140.
  travel_radius_km          numeric(6, 2),
  travel_municipalities     text[],
  travel_fee_cents          int CHECK (travel_fee_cents IS NULL OR travel_fee_cents >= 0),
  travel_buffer_min         int NOT NULL DEFAULT 30 CHECK (travel_buffer_min BETWEEN 0 AND 240),
  -- RN-056: nao exposto no MVP, mas o campo existe desde ja.
  buffers_within_working_hours boolean NOT NULL DEFAULT false,
  -- Entra nas chaves de cache; versionar evita invalidacao incompleta (doc 12, 12.10).
  availability_version      int NOT NULL DEFAULT 1,
  visibility                profile_visibility NOT NULL DEFAULT 'link_only',
  -- RN-110, derivado.
  completeness_score        int NOT NULL DEFAULT 0 CHECK (completeness_score BETWEEN 0 AND 100),
  rating_avg                numeric(2, 1),
  rating_count              int NOT NULL DEFAULT 0,
  reliability_score         numeric(4, 2),
  status                    professional_status NOT NULL DEFAULT 'draft',
  -- doc 13, 13.7.
  onboarding_step           int NOT NULL DEFAULT 0 CHECK (onboarding_step BETWEEN 0 AND 9),
  onboarding_started_at     timestamptz,
  onboarding_skipped_steps  int[] NOT NULL DEFAULT '{}',
  published_at              timestamptz,
  last_seen_at              timestamptz,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX professionals_status_idx ON professionals (status);
CREATE INDEX professionals_categories_idx ON professionals USING gin (category_ids);
CREATE INDEX professionals_user_idx ON professionals (user_id);

ALTER TABLE establishments
  ADD CONSTRAINT establishments_primary_location_fk
  FOREIGN KEY (primary_location_id) REFERENCES locations (id) ON DELETE SET NULL;

-- RN-008.
CREATE TABLE establishment_members (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  establishment_id uuid NOT NULL REFERENCES establishments (id) ON DELETE CASCADE,
  professional_id  uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  role             member_role NOT NULL DEFAULT 'professional',
  status           member_status NOT NULL DEFAULT 'invited',
  joined_at        timestamptz,
  removed_at       timestamptz,
  UNIQUE (establishment_id, professional_id)
);

-- RN-020: um servico pertence a um profissional OU a um estabelecimento.
CREATE TABLE services (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_type           owner_type NOT NULL,
  owner_id             uuid NOT NULL,
  category_id          uuid REFERENCES categories (id) ON DELETE SET NULL,
  name                 text NOT NULL,
  description          text,
  -- RN-021: 5 min a 8 h, em multiplos de 5.
  duration_min         int NOT NULL CHECK (duration_min BETWEEN 5 AND 480 AND duration_min % 5 = 0),
  -- RN-025.
  buffer_before_min    int CHECK (buffer_before_min IS NULL OR buffer_before_min BETWEEN 0 AND 120),
  buffer_after_min     int CHECK (buffer_after_min IS NULL OR buffer_after_min BETWEEN 0 AND 120),
  -- RN-022.
  price_type           price_type NOT NULL DEFAULT 'fixed',
  price_cents          int CHECK (price_cents IS NULL OR price_cents >= 0),
  -- RN-024: pelo menos uma modalidade.
  modes                service_mode[] NOT NULL DEFAULT ARRAY['at_venue']::service_mode[],
  travel_fee_cents     int CHECK (travel_fee_cents IS NULL OR travel_fee_cents >= 0),
  -- RN-023.
  booking_mode_override booking_mode,
  active               boolean NOT NULL DEFAULT true,
  featured             boolean NOT NULL DEFAULT false,
  sort_order           int NOT NULL DEFAULT 0,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT services_modes_present CHECK (array_length(modes, 1) >= 1),
  -- RN-022: preco obrigatorio salvo quando e "a combinar".
  CONSTRAINT services_price_present CHECK (price_type = 'on_request' OR price_cents IS NOT NULL)
);

CREATE INDEX services_owner_idx ON services (owner_type, owner_id, active);

-- RN-028: habilitacao e sobreposicoes por profissional.
CREATE TABLE professional_services (
  professional_id       uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  service_id            uuid NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  price_cents_override  int CHECK (price_cents_override IS NULL OR price_cents_override >= 0),
  duration_min_override int CHECK (duration_min_override IS NULL OR (duration_min_override BETWEEN 5 AND 480 AND duration_min_override % 5 = 0)),
  active                boolean NOT NULL DEFAULT true,
  PRIMARY KEY (professional_id, service_id)
);

CREATE TABLE portfolio_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id   uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  image_url         text NOT NULL,
  variants          jsonb NOT NULL DEFAULT '{}',
  title             text,
  description       text,
  service_id        uuid REFERENCES services (id) ON DELETE SET NULL,
  category_id       uuid REFERENCES categories (id) ON DELETE SET NULL,
  taken_at          date,
  sort_order        int NOT NULL DEFAULT 0,
  is_cover          boolean NOT NULL DEFAULT false,
  moderation_status moderation_status NOT NULL DEFAULT 'pending',
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX portfolio_items_professional_idx ON portfolio_items (professional_id, sort_order);
