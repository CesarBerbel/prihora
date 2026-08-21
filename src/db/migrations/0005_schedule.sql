-- Horarios, excecoes, ausencias e janelas de "disponivel agora" (doc 04, 4.3).

-- RN-043: multiplos intervalos por (profissional, local, dia da semana).
CREATE TABLE working_hours (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  location_id     uuid REFERENCES locations (id) ON DELETE SET NULL,
  -- 0 = domingo .. 6 = sabado.
  weekday         int NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  -- Hora LOCAL, nunca UTC: "a Ana abre as 09:00" continua verdade depois da
  -- mudanca de hora; "a Ana abre as 08:00 UTC" deixa de ser (doc 12, 12.7).
  start_time      time NOT NULL,
  -- end_time <= start_time significa que o turno termina no dia seguinte (doc 12, 12.8).
  end_time        time NOT NULL,
  -- Horarios sazonais: fase 2.
  effective_from  date,
  effective_to    date,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX working_hours_professional_idx ON working_hours (professional_id, weekday);

-- RN-044: prevalece sobre o horario semanal.
CREATE TABLE schedule_exceptions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  date            date NOT NULL,
  is_closed       boolean NOT NULL DEFAULT true,
  start_time      time,
  end_time        time,
  reason          text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (professional_id, date),
  CONSTRAINT schedule_exceptions_hours_present
    CHECK (is_closed OR (start_time IS NOT NULL AND end_time IS NOT NULL))
);

CREATE TABLE time_off (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  type            time_off_type NOT NULL DEFAULT 'block',
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  -- RRULE para ausencias recorrentes (P4.4): expandida na fase 2.
  recurrence_rule text,
  reason          text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT time_off_range CHECK (ends_at > starts_at)
);

CREATE INDEX time_off_professional_idx ON time_off (professional_id, starts_at);
CREATE INDEX time_off_range_idx ON time_off USING gist (tstzrange(starts_at, ends_at));

-- RN-051 a RN-055.
CREATE TABLE availability_windows (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  ended_reason    availability_window_end_reason,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT availability_windows_range CHECK (ends_at > starts_at)
);

CREATE INDEX availability_windows_professional_idx ON availability_windows (professional_id, ends_at DESC);

-- Filtro do marketplace, NUNCA fonte de exibicao (doc 12, 12.9).
CREATE TABLE availability_day_index (
  professional_id   uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  date              date NOT NULL,
  has_free_slot     boolean NOT NULL DEFAULT false,
  first_free_at     timestamptz,
  free_minutes      int NOT NULL DEFAULT 0,
  max_free_block_min int NOT NULL DEFAULT 0,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (professional_id, date)
);

CREATE INDEX availability_day_index_lookup_idx
  ON availability_day_index (date, has_free_slot, max_free_block_min);
