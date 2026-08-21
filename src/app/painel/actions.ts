'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { db } from '@/db/client'
import { requireProfessional, requireUser } from '@/server/auth/current'
import { createBooking } from '@/server/booking/create'
import { transition, type AppointmentStatus } from '@/server/booking/lifecycle'
import { AvailabilityError } from '@/core/availability/errors'
import { addCivilDays, parseTimeToWallMinutes, startOfCivilDay } from '@/core/time/zone'
import { professionalTimezone } from '@/server/agenda/queries'
import { refreshCompleteness } from '@/server/profile/queries'
import { notifyAboutAppointment } from '@/server/notifications/send'
import type { NotificationTemplate } from '@/server/notifications/templates'

export interface ActionResult {
  ok: boolean
  message?: string
}

function failure(error: unknown): ActionResult {
  if (error instanceof AvailabilityError) return { ok: false, message: error.message }
  if (error instanceof z.ZodError) {
    return { ok: false, message: error.issues[0]?.message ?? 'Dados invalidos.' }
  }
  if (error instanceof Error && 'code' in error && error.code === 'INVALID_TRANSITION') {
    return { ok: false, message: 'Esta marcacao ja nao esta nesse estado.' }
  }
  throw error
}

/* ------------------------------------------------------------------ servicos */

// RN-021: duracao entre 5 min e 8 h, em multiplos de 5.
const serviceSchema = z.object({
  nome: z.string().min(2, 'Indique o nome do servico.').max(120),
  duracao: z.coerce
    .number()
    .int()
    .min(5, 'A duracao minima e 5 minutos.')
    .max(480, 'A duracao maxima e 8 horas.')
    .refine((v) => v % 5 === 0, 'A duracao tem de ser um multiplo de 5 minutos.'),
  // RN-022.
  tipo_preco: z.enum(['fixed', 'from', 'on_request']),
  preco: z.coerce.number().min(0).optional(),
  // RN-025.
  buffer_antes: z.coerce.number().int().min(0).max(120).optional(),
  buffer_depois: z.coerce.number().int().min(0).max(120).optional(),
  // RN-024: pelo menos uma modalidade.
  modalidades: z.array(z.enum(['at_venue', 'at_professional_home', 'at_client_home'])).min(1),
})

export async function createService(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  try {
    const input = serviceSchema.parse({
      nome: form.get('nome'),
      duracao: form.get('duracao'),
      tipo_preco: form.get('tipo_preco'),
      preco: form.get('preco') || undefined,
      buffer_antes: form.get('buffer_antes') || undefined,
      buffer_depois: form.get('buffer_depois') || undefined,
      modalidades: form.getAll('modalidades'),
    })

    if (input.tipo_preco !== 'on_request' && input.preco === undefined) {
      return { ok: false, message: 'Indique o preco ou escolha "a combinar".' }
    }

    const sql = db()
    await sql.begin(async (tx) => {
      const [service] = await tx<{ id: string }[]>`
        INSERT INTO services (owner_type, owner_id, name, duration_min,
                              buffer_before_min, buffer_after_min,
                              price_type, price_cents, modes)
        VALUES ('professional', ${professionalId}, ${input.nome}, ${input.duracao},
                ${input.buffer_antes ?? null}, ${input.buffer_depois ?? null},
                ${input.tipo_preco}::price_type,
                ${input.preco === undefined ? null : Math.round(input.preco * 100)},
                ${input.modalidades}::service_mode[])
        RETURNING id
      `
      await tx`
        INSERT INTO professional_services (professional_id, service_id)
        VALUES (${professionalId}, ${service!.id})
      `
      // RN-110: o score depende de quantos servicos ativos existem.
      await refreshCompleteness(tx, professionalId)
    })

    revalidatePath('/painel/servicos')
    return { ok: true, message: 'Servico criado. Ja gera disponibilidade.' }
  } catch (error) {
    return failure(error)
  }
}

/** RN-029: desativar remove da reserva de imediato; marcacoes futuras mantem-se validas. */
export async function toggleService(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()
  const id = String(form.get('id'))

  await db()`
    UPDATE services s SET active = NOT s.active, updated_at = now()
      FROM professional_services ps
     WHERE s.id = ${id} AND ps.service_id = s.id AND ps.professional_id = ${professionalId}
  `
  await refreshCompleteness(db(), professionalId)

  revalidatePath('/painel/servicos')
  return { ok: true }
}

/* ------------------------------------------------------------------ horarios */

const workingHourSchema = z
  .object({
    dia: z.coerce.number().int().min(0).max(6),
    inicio: z.string().regex(/^\d{2}:\d{2}$/, 'Hora invalida.'),
    fim: z.string().regex(/^\d{2}:\d{2}$/, 'Hora invalida.'),
  })
  .refine((v) => v.inicio !== v.fim, { message: 'O inicio e o fim nao podem coincidir.' })

export async function addWorkingHour(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  try {
    const input = workingHourSchema.parse({
      dia: form.get('dia'),
      inicio: form.get('inicio'),
      fim: form.get('fim'),
    })
    // Valida cedo: `fim <= inicio` e legitimo (turno noturno), mas a hora tem de existir.
    parseTimeToWallMinutes(input.inicio)
    parseTimeToWallMinutes(input.fim)

    await db()`
      INSERT INTO working_hours (professional_id, weekday, start_time, end_time)
      VALUES (${professionalId}, ${input.dia}, ${input.inicio}, ${input.fim})
    `
    // RN-110: o score conta os dias distintos com horario definido.
    await refreshCompleteness(db(), professionalId)

    revalidatePath('/painel/horarios')
    return { ok: true, message: 'Horario adicionado.' }
  } catch (error) {
    return failure(error)
  }
}

export async function removeWorkingHour(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  await db()`
    DELETE FROM working_hours
     WHERE id = ${String(form.get('id'))} AND professional_id = ${professionalId}
  `
  await refreshCompleteness(db(), professionalId)

  revalidatePath('/painel/horarios')
  return { ok: true }
}

/* ------------------------------------------------- bloqueios e antecedencia */

const blockSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data invalida.'),
  inicio: z.string().regex(/^\d{2}:\d{2}$/, 'Hora invalida.'),
  fim: z.string().regex(/^\d{2}:\d{2}$/, 'Hora invalida.'),
  motivo: z.string().max(200).optional(),
})

/**
 * US-052: bloquear tem de custar dois toques.
 *
 * RN-052: o bloqueio e sempre aceite, mesmo por cima de marcacao confirmada — a
 * marcacao nao e afetada e o profissional e avisado do conflito para decidir.
 */
export async function addBlock(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  try {
    const input = blockSchema.parse({
      data: form.get('data'),
      inicio: form.get('inicio'),
      fim: form.get('fim'),
      motivo: form.get('motivo') || undefined,
    })

    const sql = db()
    const timezone = await professionalTimezone(sql, professionalId)
    const dayStart = startOfCivilDay(input.data, timezone)
    const startsAt = dayStart + parseTimeToWallMinutes(input.inicio) * 60_000
    const endMinutes = parseTimeToWallMinutes(input.fim)
    const endsAt =
      dayStart + (endMinutes <= parseTimeToWallMinutes(input.inicio) ? endMinutes + 1440 : endMinutes) * 60_000

    const conflicts = await sql<{ code: string; starts_at: Date }[]>`
      SELECT code, starts_at FROM appointments
       WHERE professional_id = ${professionalId}
         AND status::text IN ('requested', 'confirmed', 'in_progress')
         AND tstzrange(blocked_starts_at, blocked_ends_at) && tstzrange(${new Date(startsAt)}, ${new Date(endsAt)})
    `

    await sql`
      INSERT INTO time_off (professional_id, type, starts_at, ends_at, reason)
      VALUES (${professionalId}, 'block', ${new Date(startsAt)}, ${new Date(endsAt)}, ${input.motivo ?? null})
    `

    revalidatePath('/painel')
    return {
      ok: true,
      message:
        conflicts.length === 0
          ? 'Horario bloqueado. Deixa de ser oferecido de imediato.'
          : `Horario bloqueado. Atencao: ${conflicts.length} marcacao(oes) confirmada(s) neste periodo mantem-se (${conflicts
              .map((c) => c.code)
              .join(', ')}). Cancele-as se for esse o caso.`,
    }
  } catch (error) {
    return failure(error)
  }
}

const timeOffSchema = z.object({
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Indique o primeiro dia.'),
  fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Indique o ultimo dia.'),
  motivo: z.string().max(200).optional(),
})

/**
 * Ferias e folgas: dias inteiros, de uma ponta a outra.
 *
 * Separado de `addBlock` porque a unidade e outra. Um bloqueio e um intervalo de horas
 * dentro de um dia; ferias sao dias completos, e ate aqui a unica forma de as marcar era
 * bloquear cada dia a mao, um por um. Duas semanas de descanso custavam catorze
 * formularios — e bastava esquecer um para a agenda oferecer esse dia.
 *
 * O ultimo dia esta INCLUIDO: quem escreve "de 1 a 15" quer o dia 15 de folga. O fim
 * guardado e o inicio do dia seguinte, porque os intervalos do motor sao semiabertos.
 */
export async function addTimeOff(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  try {
    const input = timeOffSchema.parse({
      inicio: form.get('inicio'),
      fim: form.get('fim'),
      motivo: form.get('motivo') || undefined,
    })

    if (input.fim < input.inicio) {
      return { ok: false, message: 'O ultimo dia nao pode ser anterior ao primeiro.' }
    }

    const sql = db()
    const timezone = await professionalTimezone(sql, professionalId)
    const startsAt = startOfCivilDay(input.inicio, timezone)
    const endsAt = startOfCivilDay(addCivilDays(input.fim, 1), timezone)

    const conflicts = await sql<{ code: string }[]>`
      SELECT code FROM appointments
       WHERE professional_id = ${professionalId}
         AND status::text IN ('requested', 'confirmed', 'in_progress')
         AND tstzrange(blocked_starts_at, blocked_ends_at) && tstzrange(${new Date(startsAt)}, ${new Date(endsAt)})
    `

    await sql`
      INSERT INTO time_off (professional_id, type, starts_at, ends_at, reason)
      VALUES (${professionalId}, 'vacation', ${new Date(startsAt)}, ${new Date(endsAt)}, ${input.motivo ?? null})
    `

    revalidatePath('/painel/ausencias')
    revalidatePath('/painel/agenda')
    return {
      ok: true,
      // As marcacoes ja feitas NAO sao canceladas: quem marcou ferias por cima de um
      // atendimento tem de decidir o que fazer com ele, e nao descobrir que desapareceu.
      message:
        conflicts.length === 0
          ? 'Ausencia marcada. Estes dias deixam de ser oferecidos.'
          : `Ausencia marcada. Atencao: ${conflicts.length} marcacao(oes) neste periodo mantem-se (${conflicts
              .map((c) => c.code)
              .join(', ')}). Cancele-as se for esse o caso.`,
    }
  } catch (error) {
    return failure(error)
  }
}

export async function removeBlock(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  await db()`
    DELETE FROM time_off
     WHERE id = ${String(form.get('id'))} AND professional_id = ${professionalId}
  `

  revalidatePath('/painel')
  return { ok: true }
}

/** US-053 / RN-046: antecedencia minima e janela maxima. */
const settingsSchema = z.object({
  antecedencia: z.coerce.number().int().min(0).max(43_200),
  janela: z.coerce.number().int().min(1).max(365),
  grelha: z.coerce.number().int().refine((v) => [15, 30, 60].includes(v), 'Grelha invalida.'),
  modo: z.enum(['auto', 'approval']),
  // RN-080: janela livre de cancelamento e texto da politica.
  janela_cancelamento: z.coerce.number().int().min(0).max(168),
  politica: z.string().max(1000).optional(),
})

export async function updateSettings(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  try {
    const input = settingsSchema.parse({
      antecedencia: form.get('antecedencia'),
      janela: form.get('janela'),
      grelha: form.get('grelha'),
      modo: form.get('modo'),
      janela_cancelamento: form.get('janela_cancelamento'),
      politica: form.get('politica') || undefined,
    })

    const sql = db()
    await sql`
      UPDATE professionals
         SET min_notice_minutes = ${input.antecedencia},
             max_advance_days = ${input.janela},
             slot_granularity_min = ${input.grelha},
             booking_mode = ${input.modo}::booking_mode,
             cancellation_window_hours = ${input.janela_cancelamento},
             cancellation_policy_text = ${input.politica ?? null}
       WHERE id = ${professionalId}
    `
    await refreshCompleteness(sql, professionalId)

    revalidatePath('/painel/horarios')
    return { ok: true, message: 'Definicoes guardadas.' }
  } catch (error) {
    return failure(error)
  }
}

/* ------------------------------------------------------- marcacoes (agenda) */

const manualBookingSchema = z.object({
  servico: z.string().uuid('Escolha um servico.'),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hora: z.string().regex(/^\d{2}:\d{2}$/),
  cliente_id: z.string().uuid().optional(),
  cliente_nome: z.string().max(120).optional(),
  cliente_telefone: z.string().max(30).optional(),
  notas: z.string().max(1000).optional(),
  encaixe: z.coerce.boolean().optional(),
})

/** US-061: marcacao manual, com cliente novo criado em linha se preciso. */
export async function createManualBooking(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { user, professionalId } = await requireProfessional()

  try {
    const input = manualBookingSchema.parse({
      servico: form.get('servico'),
      data: form.get('data'),
      hora: form.get('hora'),
      cliente_id: form.get('cliente_id') || undefined,
      cliente_nome: form.get('cliente_nome') || undefined,
      cliente_telefone: form.get('cliente_telefone') || undefined,
      notas: form.get('notas') || undefined,
      encaixe: form.get('encaixe') === 'on' || undefined,
    })

    if (!input.cliente_id && !input.cliente_nome) {
      return { ok: false, message: 'Escolha um cliente ou escreva o nome de um novo.' }
    }

    const sql = db()
    const timezone = await professionalTimezone(sql, professionalId)
    const startsAt = startOfCivilDay(input.data, timezone) + parseTimeToWallMinutes(input.hora) * 60_000

    const created = await createBooking(sql, {
      professionalId,
      serviceId: input.servico,
      startsAt,
      mode: 'at_venue',
      source: 'manual',
      requestKey: `manual-${professionalId}-${startsAt}-${Date.now()}`,
      actor: { type: 'professional', userId: user.id },
      client: {
        recordId: input.cliente_id ?? null,
        name: input.cliente_nome,
        phone: input.cliente_telefone ?? null,
      },
      notesProfessional: input.notas ?? null,
      validation: 'manual',
      force: input.encaixe ?? false,
    })

    revalidatePath('/painel')
    return {
      ok: true,
      message:
        created.status === 'completed'
          ? `Atendimento registado (${created.code}). Entra ja como concluido.`
          : `Marcacao criada (${created.code}).`,
    }
  } catch (error) {
    return failure(error)
  }
}

interface TransitionSpec {
  to: AppointmentStatus
  event: Parameters<typeof transition>[1]['eventType']
  /** RN-130: o que o cliente recebe. Nem toda transicao gera notificacao. */
  notifyClient?: NotificationTemplate
}

const TRANSITIONS: Record<string, TransitionSpec> = {
  aprovar: { to: 'confirmed', event: 'approved', notifyClient: 'client_booking_approved' },
  recusar: { to: 'declined', event: 'declined', notifyClient: 'client_booking_declined' },
  iniciar: { to: 'in_progress', event: 'started' },
  concluir: { to: 'completed', event: 'completed' },
  faltou: { to: 'no_show', event: 'no_show' },
  cancelar: {
    to: 'cancelled_by_professional',
    event: 'cancelled',
    notifyClient: 'client_booking_cancelled',
  },
}

/** US-062 e US-063: aprovar, recusar e marcar estados — cada um em um toque. */
export async function changeAppointmentStatus(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { user, professionalId } = await requireProfessional()
  const action = String(form.get('accao'))
  const target = TRANSITIONS[action]
  if (!target) return { ok: false, message: 'Accao desconhecida.' }

  const appointmentId = String(form.get('id'))
  const sql = db()

  // A marcacao tem de ser mesmo desta agenda: nunca confiar no identificador do pedido.
  const [owned] = await sql<{ id: string }[]>`
    SELECT id FROM appointments WHERE id = ${appointmentId} AND professional_id = ${professionalId}
  `
  if (!owned) return { ok: false, message: 'Marcacao nao encontrada.' }

  const reason = (form.get('motivo') as string) || null

  try {
    await transition(sql, {
      appointmentId,
      to: target.to,
      eventType: target.event,
      actor: { type: 'professional', userId: user.id },
      reason,
    })
  } catch (error) {
    return failure(error)
  }

  // Depois do commit e sem poder desfazer o que ja aconteceu: uma falha de email nao
  // pode reverter uma marcacao aceite (RN-135).
  if (target.notifyClient) {
    await notifyAboutAppointment(sql, {
      appointmentId,
      template: target.notifyClient,
      audience: 'client',
      reason,
    })
  }

  revalidatePath('/painel')
  return { ok: true }
}

/* -------------------------------------------------------------- clientes */

export async function saveClientNotes(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional()

  await db()`
    UPDATE client_records SET notes = ${String(form.get('notas') ?? '')}, updated_at = now()
     WHERE id = ${String(form.get('id'))} AND professional_id = ${professionalId}
  `

  revalidatePath('/painel/clientes')
  return { ok: true, message: 'Notas guardadas. Nunca sao visiveis para a cliente.' }
}

/* --------------------------------------------------------- perfil e sessao */

const profileSchema = z.object({
  nome: z.string().min(2, 'Indique o nome que quer mostrar.').max(120),
  slug: z
    .string()
    .regex(/^[a-z0-9-]{3,60}$/, 'O link so pode ter minusculas, numeros e hifens.'),
})

// RN-007: nomes reservados nunca podem ser atribuidos como slug publico.
const RESERVED_SLUGS = new Set([
  'admin', 'api', 'app', 'pro', 'ajuda', 'sobre', 'blog', 'entrar', 'painel', 'precos', 'termos',
])

export async function createProfessionalProfile(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  if (user.professionalId) redirect('/painel')

  try {
    const input = profileSchema.parse({ nome: form.get('nome'), slug: form.get('slug') })
    if (RESERVED_SLUGS.has(input.slug)) {
      return { ok: false, message: 'Esse link esta reservado. Escolha outro.' }
    }

    const sql = db()
    const [taken] = await sql<{ id: string }[]>`SELECT id FROM professionals WHERE slug = ${input.slug}`
    if (taken) return { ok: false, message: 'Esse link ja esta a ser usado.' }

    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO professionals (user_id, slug, display_name, status, onboarding_started_at)
        VALUES (${user.id}, ${input.slug}, ${input.nome}, 'active', now())
      `
      await tx`
        UPDATE users
           SET roles = (SELECT array_agg(DISTINCT r) FROM unnest(roles || ARRAY['professional']) r),
               name = CASE WHEN name = '' THEN ${input.nome} ELSE name END
         WHERE id = ${user.id}
      `
    })
  } catch (error) {
    return failure(error)
  }

  redirect('/painel')
}
