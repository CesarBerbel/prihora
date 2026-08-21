-- Enums de referencia (doc 05, 5.3). Os valores sao contrato: aparecem na API,
-- nos testes e nos criterios de aceite do doc 07.

CREATE TYPE user_status AS ENUM ('active', 'suspended', 'deleted');

CREATE TYPE professional_status AS ENUM ('draft', 'active', 'paused', 'suspended', 'dormant');

CREATE TYPE establishment_status AS ENUM ('draft', 'active', 'suspended');

CREATE TYPE owner_type AS ENUM ('professional', 'establishment');

CREATE TYPE member_role AS ENUM ('owner', 'manager', 'professional', 'receptionist');

CREATE TYPE member_status AS ENUM ('invited', 'active', 'removed');

CREATE TYPE service_mode AS ENUM ('at_venue', 'at_professional_home', 'at_client_home');

CREATE TYPE price_type AS ENUM ('fixed', 'from', 'on_request');

CREATE TYPE booking_mode AS ENUM ('auto', 'approval');

CREATE TYPE profile_visibility AS ENUM ('listed', 'link_only');

CREATE TYPE time_off_type AS ENUM ('block', 'vacation', 'break');

CREATE TYPE availability_window_end_reason AS ENUM ('filled', 'expired', 'manual');

-- RN-041: os tres primeiros sao estados bloqueantes; os restantes libertam a agenda.
CREATE TYPE appointment_status AS ENUM (
  'requested',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled_by_client',
  'cancelled_by_professional',
  'declined',
  'no_show',
  'expired'
);

-- RN-090: determinada pelo servidor, nunca pelo cliente.
CREATE TYPE appointment_source AS ENUM ('marketplace', 'direct_link', 'manual', 'repeat');

CREATE TYPE appointment_event_type AS ENUM (
  'created',
  'approved',
  'declined',
  'expired',
  'cancelled',
  'rescheduled',
  'started',
  'completed',
  'no_show',
  'note_added',
  'reminder_sent'
);

CREATE TYPE actor_type AS ENUM ('client', 'professional', 'staff', 'system');

CREATE TYPE client_record_source AS ENUM ('manual', 'import', 'booking');

CREATE TYPE moderation_status AS ENUM ('approved', 'pending', 'rejected');
