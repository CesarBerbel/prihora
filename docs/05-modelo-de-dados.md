# 05 — Modelo de dados

Notação: PK = chave primária, FK = chave estrangeira, `?` = anulável.
Referência de implementação: PostgreSQL (com PostGIS e `btree_gist` para a restrição anti-sobreposição).

## 5.1 Diagrama de relações

```text
users
  |
  +--< client_profiles
  +--< professionals ----< professional_services >---- services
  |         |    |                                        |
  |         |    +--< working_hours                        |
  |         |    +--< time_off                             |
  |         |    +--< portfolio_items                      |
  |         |    +--< client_records                       |
  |         |    +--< availability_windows                 |
  |         |                                              |
  |         +--< establishment_members >-- establishments --+
  |                                              |
  |                                              +--< locations
  |
  +--< appointments >-- services
  |        |
  |        +--< appointment_events
  |        +--- reviews (1:1)
  |
  +--< favorites
  +--< notifications
  +--< consents
  
categories --< services
attribution_touches (cliente x profissional)
subscriptions (profissional ou estabelecimento)
reports / audit_log
```

## 5.2 Entidades principais

### users

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| email? | citext unique | verificado ou não |
| phone? | text unique | E.164 |
| email_verified_at? | timestamptz | |
| phone_verified_at? | timestamptz | |
| name | text | |
| avatar_url? | text | |
| locale | text | pt-PT por omissão |
| timezone | text | Europe/Lisbon por omissão |
| roles | text[] | client, professional, staff, admin (RN-003) |
| status | enum | active, suspended, deleted |
| password_hash? | text | só contas profissionais (RN-002) |
| created_at / updated_at | timestamptz | |
| deleted_at? | timestamptz | soft delete + anonimização (RN-011) |

Restrição: pelo menos um de email/phone não nulo.

### professionals

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK users | owner (RN-005) |
| slug | citext unique | RN-006, RN-007 |
| display_name | text | |
| headline? | text | uma linha, <= 80 chars |
| bio? | text | |
| category_ids | uuid[] | categoria principal primeiro |
| specialties | text[] | |
| primary_location_id? | uuid FK locations | |
| service_modes | enum[] | at_venue, at_professional_home, at_client_home |
| booking_mode | enum | auto, approval (RN-062) |
| min_notice_minutes | int | 120 por omissão (RN-046) |
| max_advance_days | int | 90 por omissão |
| slot_granularity_min | int | 15 por omissão (RN-045) |
| default_buffer_before / after | int | minutos |
| cancellation_window_hours | int | 12 por omissão (RN-080) |
| cancellation_policy_text? | text | |
| travel_radius_km? | numeric | RN-140 |
| travel_municipalities? | text[] | |
| travel_fee_cents? | int | |
| travel_buffer_min | int | 30 por omissão; deslocação entre moradas (doc 12, §12.6) |
| buffers_within_working_hours | bool | false por omissão (RN-056); não exposto no MVP |
| availability_version | int | contador incrementado a cada alteração que afete disponibilidade; entra nas chaves de cache (doc 12, §12.10) |
| visibility | enum | listed, link_only (P7.6) |
| completeness_score | int | 0–100, derivado (RN-110) |
| rating_avg? | numeric(2,1) | derivado |
| rating_count | int | derivado |
| reliability_score? | numeric | derivado (RN-120) |
| status | enum | draft, active, paused, suspended, dormant (RN-113) |
| onboarding_step | int | 0–9, último passo concluído (doc 13, §13.7) |
| onboarding_started_at? | timestamptz | medição de tempo de onboarding |
| onboarding_skipped_steps | int[] | passos saltados, base dos lembretes |
| published_at? | timestamptz | |
| created_at / updated_at | timestamptz | |

Índices: `slug`, `status`, GiST sobre a geografia da localização primária, GIN sobre `category_ids`.

### establishments

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_user_id | uuid FK users | |
| name / slug | text / citext unique | |
| description? | text | |
| primary_location_id | uuid FK locations | |
| status | enum | draft, active, suspended |
| created_at / updated_at | timestamptz | |

### establishment_members

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| establishment_id | uuid FK | |
| professional_id | uuid FK | |
| role | enum | owner, manager, professional, receptionist (RN-008) |
| status | enum | invited, active, removed |
| joined_at / removed_at | timestamptz | |

Unique: (establishment_id, professional_id).

### locations

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_type / owner_id | enum / uuid | professional ou establishment |
| label | text | ex.: "Estúdio Alvalade" |
| address_line1 / line2? / postal_code / city / municipality / country | text | |
| geo | geography(Point,4326) | geocodificado |
| is_primary | bool | |
| notes_for_client? | text | instruções de chegada |

### categories

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| parent_id? | uuid FK categories | 2 níveis |
| slug / name | citext unique / text | |
| icon? / order | text / int | |
| synonyms | text[] | para a busca (B4) |
| active | bool | |

### services

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_type / owner_id | enum / uuid | professional ou establishment (RN-020) |
| category_id | uuid FK | |
| name / description? | text | |
| duration_min | int | RN-021 |
| buffer_before_min? / buffer_after_min? | int | RN-025 |
| price_type | enum | fixed, from, on_request (RN-022) |
| price_cents? | int | |
| modes | enum[] | RN-024 |
| travel_fee_cents? | int | sobrepõe o do profissional |
| booking_mode_override? | enum | RN-023 |
| active / featured / sort_order | bool / bool / int | |
| created_at / updated_at | timestamptz | |

### professional_services

| Campo | Tipo | Notas |
|---|---|---|
| professional_id / service_id | uuid FK | PK composta |
| price_cents_override? / duration_min_override? | int | RN-028 |
| active | bool | |

### working_hours

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| professional_id / location_id | uuid FK | |
| weekday | int | 0=domingo .. 6=sábado |
| start_time / end_time | time | múltiplos registos por dia (RN-043) |
| effective_from? / effective_to? | date | horários sazonais (fase 2) |

### schedule_exceptions

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| professional_id | uuid FK | |
| date | date | |
| is_closed | bool | |
| start_time? / end_time? | time | horário especial (RN-044) |
| reason? | text | |

### time_off

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| professional_id | uuid FK | |
| type | enum | block, vacation, break |
| starts_at / ends_at | timestamptz | |
| recurrence_rule? | text | RRULE (P4.4) |
| reason? | text | |

### availability_windows ("Disponível agora")

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| professional_id | uuid FK | |
| starts_at / ends_at | timestamptz | RN-051 |
| ended_reason? | enum | filled, expired, manual |
| created_at | timestamptz | |

### appointments

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| code | text unique | PRI-XXXXX (RN-067) |
| professional_id | uuid FK | |
| establishment_id? | uuid FK | |
| location_id? | uuid FK | |
| service_id | uuid FK | referência; o snapshot manda |
| client_user_id? | uuid FK users | nulo em marcação manual de cliente sem conta |
| client_record_id | uuid FK client_records | sempre presente |
| starts_at / ends_at | timestamptz | intervalo **exibido** ao cliente |
| blocked_starts_at / blocked_ends_at | timestamptz | intervalo **ocupado** com buffers (RN-026) |
| status | enum | requested, confirmed, in_progress, completed, cancelled_by_client, cancelled_by_professional, declined, no_show, expired |
| source | enum | marketplace, direct_link, manual, repeat (RN-090) |
| mode | enum | at_venue, at_professional_home, at_client_home |
| client_address? / client_geo? | jsonb / geography | RN-141, RN-142 |
| snapshot | jsonb | nome, duração, preço, taxa, política, moeda (RN-066) |
| price_cents / travel_fee_cents / total_cents | int | |
| notes_client? / notes_professional? | text | |
| approval_deadline_at? | timestamptz | RN-063 |
| rescheduled_from_id? | uuid FK appointments | RN-082 |
| reschedule_count | int | RN-083 |
| cancelled_at? / cancelled_by? / cancellation_reason? | timestamptz / enum / text | |
| completed_at? | timestamptz | |
| created_at / updated_at | timestamptz | |

**Restrições críticas**

```sql
-- RN-070: impede sobreposicao do mesmo profissional em estados bloqueantes
ALTER TABLE appointments ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(blocked_starts_at, blocked_ends_at) WITH &&
  ) WHERE (status IN ('requested','confirmed','in_progress'));

-- coerencia temporal
CHECK (ends_at > starts_at AND blocked_ends_at >= ends_at AND blocked_starts_at <= starts_at);
```

Índices: (professional_id, starts_at), (client_user_id, starts_at), (status, approval_deadline_at) para o job de expiração.

### appointment_events (log imutável)

| Campo | Tipo | Notas |
|---|---|---|
| id | bigserial PK | |
| appointment_id | uuid FK | |
| type | enum | created, approved, declined, expired, cancelled, rescheduled, started, completed, no_show, note_added, reminder_sent |
| from_status? / to_status? | enum | |
| actor_type | enum | client, professional, staff, system |
| actor_user_id? | uuid FK | |
| payload | jsonb | |
| created_at | timestamptz | |

Sem UPDATE nem DELETE (apenas INSERT).

### client_records (CRM do profissional)

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| professional_id | uuid FK | |
| establishment_id? | uuid FK | partilhado na equipa (Business) |
| user_id? | uuid FK users | ligação a conta Prihora quando existe |
| name / phone? / email? | text | |
| notes? | text | privadas do profissional |
| tags | text[] | fase 2 |
| stats | jsonb | derivado: total, gasto, último, próximo, cancelamentos, no-shows |
| source | enum | manual, import, booking |
| created_at / updated_at | timestamptz | |

Unique parcial: (professional_id, phone) e (professional_id, email) quando não nulos.

### reviews

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| appointment_id | uuid FK unique | RN-100 |
| professional_id / client_user_id | uuid FK | |
| ratings | jsonb | quality, service, punctuality, ambience?, result |
| overall | numeric(2,1) | derivado |
| comment? | text | <= 1000 chars |
| status | enum | published, pending_moderation, hidden |
| reply_text? / replied_at? | text / timestamptz | RN-104 |
| created_at | timestamptz | |

### portfolio_items

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| professional_id | uuid FK | |
| image_url / variants | text / jsonb | original + tamanhos derivados |
| title? / description? | text | |
| service_id? / category_id? | uuid FK | |
| taken_at? | date | |
| sort_order / is_cover | int / bool | |
| moderation_status | enum | approved, pending, rejected |
| created_at | timestamptz | |

### attribution_touches

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| client_user_id / professional_id | uuid FK | unique composta (RN-092) |
| first_source | enum | marketplace, direct_link, manual |
| first_seen_at | timestamptz | imutável |
| first_appointment_id? | uuid FK | |
| pre_existing_client | bool | RN-094 |

### availability_day_index (índice de filtro do marketplace)

| Campo | Tipo | Notas |
|---|---|---|
| professional_id / date | uuid / date | PK composta |
| has_free_slot | bool | |
| first_free_at? | timestamptz | ordenação por "mais cedo disponível" |
| free_minutes | int | total livre no dia |
| max_free_block_min | int | maior bloco contíguo; descarta serviços longos sem calcular |
| updated_at | timestamptz | |

Atualizado por evento, na mesma transação que altera o estado, e reconciliado por job noturno.
**É um filtro, nunca uma fonte de exibição** — os horários mostrados são sempre recalculados (doc 12, §12.9).

### booking_requests (idempotência)

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| request_key | text unique | gerada pelo cliente, uma por tentativa de reserva |
| client_user_id? | uuid FK | |
| appointment_id? | uuid FK | preenchida ao criar com sucesso |
| created_at | timestamptz | retenção 30 dias |

Impede que duplo clique, retentativa de rede ou reenvio de formulário criem duas marcações (doc 12, §12.11).

### favorites / notifications / consents / subscriptions / reports / audit_log

| Tabela | Campos essenciais |
|---|---|
| favorites | client_user_id, professional_id, created_at — unique composta |
| notifications | user_id, type, channel, template, payload, scheduled_for, sent_at, delivery_status, read_at (RN-135) |
| consents | user_id, purpose (marketing, analytics, ...), granted, granted_at, revoked_at, source, ip, texto da versão aceite |
| subscriptions | owner_type, owner_id, plan_code, status, current_period_start/end, provider, provider_ref, trial_ends_at |
| reports | reporter_user_id, target_type, target_id, reason, description, status, resolution, resolved_by, resolved_at |
| audit_log | actor_user_id, action, target_type, target_id, before, after, ip, user_agent, created_at |

## 5.3 Enums de referência

```text
appointment_status : requested | confirmed | in_progress | completed
                   | cancelled_by_client | cancelled_by_professional
                   | declined | no_show | expired
appointment_source : marketplace | direct_link | manual | repeat
service_mode       : at_venue | at_professional_home | at_client_home
price_type         : fixed | from | on_request
booking_mode       : auto | approval
professional_status: draft | active | paused | suspended | dormant
member_role        : owner | manager | professional | receptionist
plan_code          : free | pro | business
```

## 5.4 Dados derivados

Calculados por trigger ou job, nunca introduzidos manualmente:

- `professionals.completeness_score` (RN-110) — recalcula ao alterar perfil, serviços, horários ou portfólio.
- `professionals.rating_avg` / `rating_count` — recalcula ao publicar/ocultar avaliação.
- `professionals.reliability_score` — job diário sobre marcações dos últimos 90 dias.
- `client_records.stats` — recalcula em cada transição terminal de marcação.
- `professionals.status = dormant` — job diário (RN-113).

## 5.5 Retenção

| Dado | Retenção | Base |
|---|---|---|
| Marcações | 5 anos (pseudonimizadas após eliminação da conta) | obrigação contabilística do profissional |
| appointment_events | 5 anos | auditoria |
| Notificações enviadas | 12 meses | suporte |
| OTP e sessões | 30 dias | segurança |
| audit_log | 3 anos | segurança |
| Eventos de analytics | 24 meses, agregados depois | produto |
| Imagens de portfólio | até eliminação pelo profissional + 30 dias | operação |

Detalhe legal em [09](09-nao-funcionais-e-rgpd.md).
