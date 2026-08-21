'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { Route } from 'next'
import { z } from 'zod'
import { db, type Queryable } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { completeStep, loadOnboardingProfile } from '@/server/onboarding/queries'
import { isSlugAvailable, refreshCompleteness } from '@/server/profile/queries'
import { lunchRule } from '@/core/onboarding/schedule'
import { canPublish } from '@/core/onboarding/steps'
import { finalSlug, SLUG_FORMAT_MESSAGE, suggestSlug, validateSlugFormat } from '@/core/profile/slug'
import { parseTimeToWallMinutes, startOfCivilDay } from '@/core/time/zone'

export interface StepResult {
  ok: boolean
  message?: string
}

function failure(error: unknown): StepResult {
  if (error instanceof z.ZodError) {
    return { ok: false, message: error.issues[0]?.message ?? 'Faltam dados.' }
  }
  throw error
}

/** Cada passo termina no seguinte; o guarda de `canEnter` trata do resto. */
function goTo(slug: string): never {
  redirect(`/onboarding/${slug}` as Route)
}

async function requireOnboarding() {
  const user = await requireUser('/onboarding')
  if (!user.professionalId) redirect('/onboarding/registo' as Route)
  return { user, professionalId: user.professionalId }
}

/* ------------------------------------------------------- passo 1 · registo */

const registoSchema = z.object({
  nome: z.string().min(2, 'Diz-nos como te chamas.').max(120),
})

/**
 * Cria o perfil em rascunho, com um slug provisorio ja reservado.
 *
 * O-07: o slug fica reservado desde ja, mas o perfil devolve 404 ate ao passo 9 — o
 * perfil publico so serve `status = 'active'`. O link definitivo escolhe-se no fim,
 * quando a pessoa ja tem contexto para decidir.
 */
export async function submitRegisto(_prev: StepResult, form: FormData): Promise<StepResult> {
  const user = await requireUser('/onboarding')
  const sql = db()

  try {
    const input = registoSchema.parse({ nome: form.get('nome') })

    if (user.professionalId) {
      await sql`
        UPDATE professionals SET display_name = ${input.nome}, updated_at = now()
         WHERE id = ${user.professionalId}
      `
      await completeStep(sql, user.professionalId, 1)
    } else {
      await sql.begin(async (tx) => {
        const slug = await reserveSlug(tx, input.nome)
        const [created] = await tx<{ id: string }[]>`
          INSERT INTO professionals (user_id, slug, display_name, status,
                                     onboarding_step, onboarding_started_at)
          VALUES (${user.id}, ${slug}, ${input.nome}, 'draft', 1, now())
          RETURNING id
        `
        await tx`
          UPDATE users
             SET roles = (SELECT array_agg(DISTINCT r) FROM unnest(roles || ARRAY['professional']) r),
                 name = CASE WHEN name = '' THEN ${input.nome} ELSE name END
           WHERE id = ${user.id}
        `
        await refreshCompleteness(tx, created!.id)
      })
    }
  } catch (error) {
    return failure(error)
  }

  goTo('atividade')
}

/** Um slug livre a partir do nome, com sufixo numerico se preciso. */
async function reserveSlug(tx: Queryable, name: string): Promise<string> {
  const base = suggestSlug(name) || 'profissional'

  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`
    if (validateSlugFormat(candidate)) continue
    if ((await isSlugAvailable(tx, candidate)).available) return candidate
  }

  // Improvavel, mas melhor do que falhar o registo por causa de um nome comum.
  return `${base}-${Date.now().toString(36).slice(-5)}`
}

/* ----------------------------------------------------- passo 2 · atividade */

export async function submitAtividade(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { professionalId } = await requireOnboarding()
  const categoryId = String(form.get('categoria') ?? '')
  if (!categoryId) return { ok: false, message: 'Escolhe a tua atividade principal.' }

  const specialties = form
    .getAll('especialidades')
    .map((value) => String(value).trim())
    .filter(Boolean)
    .slice(0, 6)

  const sql = db()
  const [category] = await sql<{ id: string }[]>`
    SELECT id FROM categories WHERE id = ${categoryId} AND active
  `
  if (!category) return { ok: false, message: 'Categoria desconhecida.' }

  await sql.begin(async (tx) => {
    await tx`
      UPDATE professionals
         SET category_ids = ARRAY[${categoryId}]::uuid[], specialties = ${specialties},
             updated_at = now()
       WHERE id = ${professionalId}
    `
    await completeStep(tx, professionalId, 2)
    await refreshCompleteness(tx, professionalId)
  })

  goTo('onde')
}

/* --------------------------------------------------------- passo 3 · onde */

const ondeSchema = z.object({
  morada: z.string().max(200).optional(),
  codigo_postal: z.string().max(12).optional(),
  cidade: z.string().max(120).optional(),
  raio: z.coerce.number().min(1).max(30).optional(),
  taxa: z.coerce.number().min(0).max(200).optional(),
})

export async function submitOnde(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { professionalId } = await requireOnboarding()

  try {
    const input = ondeSchema.parse({
      morada: form.get('morada') || undefined,
      codigo_postal: form.get('codigo_postal') || undefined,
      cidade: form.get('cidade') || undefined,
      raio: form.get('raio') || undefined,
      taxa: form.get('taxa') || undefined,
    })

    const modes = form
      .getAll('modalidades')
      .map(String)
      .filter((m) => ['at_venue', 'at_professional_home', 'at_client_home'].includes(m))

    if (modes.length === 0) return { ok: false, message: 'Escolhe pelo menos uma modalidade.' }

    const sql = db()
    await sql.begin(async (tx) => {
      await tx`
        UPDATE professionals
           SET service_modes = ${modes}::service_mode[],
               travel_radius_km = ${input.raio ?? null},
               travel_fee_cents = ${input.taxa === undefined ? null : Math.round(input.taxa * 100)},
               updated_at = now()
         WHERE id = ${professionalId}
      `

      // Sem morada nao ha localizacao a criar: o perfil fica publicavel apenas por link
      // direto, o que a interface diz sem drama e sem bloquear (§13.4, passo 3).
      if (input.morada && input.cidade) {
        const [existing] = await tx<{ primary_location_id: string | null }[]>`
          SELECT primary_location_id FROM professionals WHERE id = ${professionalId}
        `
        if (existing?.primary_location_id) {
          await tx`
            UPDATE locations
               SET address_line1 = ${input.morada}, postal_code = ${input.codigo_postal ?? ''},
                   city = ${input.cidade}, updated_at = now()
             WHERE id = ${existing.primary_location_id}
          `
        } else {
          const [created] = await tx<{ id: string }[]>`
            INSERT INTO locations (owner_type, owner_id, label, address_line1, postal_code, city, is_primary)
            VALUES ('professional', ${professionalId}, 'Onde atendo', ${input.morada},
                    ${input.codigo_postal ?? ''}, ${input.cidade}, true)
            RETURNING id
          `
          await tx`
            UPDATE professionals SET primary_location_id = ${created!.id} WHERE id = ${professionalId}
          `
        }
      }

      await completeStep(tx, professionalId, 3, { skipped: !input.morada })
      await refreshCompleteness(tx, professionalId)
    })
  } catch (error) {
    return failure(error)
  }

  goTo('servicos')
}

export async function skipOnde(): Promise<void> {
  const { professionalId } = await requireOnboarding()
  await completeStep(db(), professionalId, 3, { skipped: true })
  goTo('servicos')
}

/* ----------------------------------------------------- passo 4 · servicos */

/**
 * O passo decisivo (§13.4).
 *
 * A lista chega pre-preenchida do catalogo da categoria; a pessoa corrige em vez de
 * criar. Minimo para avancar: um servico com duracao e preco.
 */
export async function submitServicos(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { professionalId } = await requireOnboarding()
  const chosen = form.getAll('servico').map(String)

  if (chosen.length === 0) {
    return { ok: false, message: 'Escolhe pelo menos um servico — sem isso nao ha o que marcar.' }
  }

  const sql = db()

  try {
    await sql.begin(async (tx) => {
      const [professional] = await tx<{ category_id: string | null }[]>`
        SELECT category_ids[1] AS category_id FROM professionals WHERE id = ${professionalId}
      `

      for (const catalogId of chosen) {
        const [item] = await tx<
          {
            name: string
            duration_min: number
            price_cents: number
            price_type: string
            buffer_after_min: number
          }[]
        >`
          SELECT name, duration_min, price_cents, price_type::text AS price_type, buffer_after_min
            FROM catalog_services WHERE id = ${catalogId}
        `
        if (!item) continue

        // Os valores editados em linha vencem sobre os do catalogo.
        const duration = Number(form.get(`duracao-${catalogId}`) ?? item.duration_min)
        const price = Number(form.get(`preco-${catalogId}`) ?? item.price_cents / 100)

        if (!Number.isFinite(duration) || duration < 5 || duration > 480 || duration % 5 !== 0) {
          return failWith(`A duracao de "${item.name}" tem de ser entre 5 e 480 minutos, em multiplos de 5.`)
        }
        if (!Number.isFinite(price) || price < 0) {
          return failWith(`Preco invalido em "${item.name}".`)
        }

        // Refazer o passo nao duplica: o mesmo nome atualiza o que ja existe.
        const [existing] = await tx<{ id: string }[]>`
          SELECT s.id FROM services s
            JOIN professional_services ps ON ps.service_id = s.id
           WHERE ps.professional_id = ${professionalId} AND s.name = ${item.name}
           LIMIT 1
        `

        if (existing) {
          await tx`
            UPDATE services
               SET duration_min = ${duration}, price_cents = ${Math.round(price * 100)},
                   active = true, updated_at = now()
             WHERE id = ${existing.id}
          `
          continue
        }

        const [service] = await tx<{ id: string }[]>`
          INSERT INTO services (owner_type, owner_id, category_id, name, duration_min,
                                buffer_after_min, price_type, price_cents, modes)
          VALUES ('professional', ${professionalId}, ${professional?.category_id ?? null},
                  ${item.name}, ${duration}, ${item.buffer_after_min},
                  ${item.price_type}::price_type, ${Math.round(price * 100)},
                  ARRAY['at_venue']::service_mode[])
          RETURNING id
        `
        await tx`
          INSERT INTO professional_services (professional_id, service_id)
          VALUES (${professionalId}, ${service!.id})
          ON CONFLICT DO NOTHING
        `
      }

      await completeStep(tx, professionalId, 4)
      await refreshCompleteness(tx, professionalId)
    })
  } catch (error) {
    if (error instanceof StepError) return { ok: false, message: error.message }
    return failure(error)
  }

  goTo('horarios')
}

class StepError extends Error {}
function failWith(message: string): never {
  throw new StepError(message)
}

/* ----------------------------------------------------- passo 5 · horarios */

export async function submitHorarios(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { professionalId } = await requireOnboarding()

  const days: { weekday: number; start: string; end: string }[] = []
  for (let weekday = 0; weekday <= 6; weekday++) {
    if (form.get(`ativo-${weekday}`) !== 'on') continue
    const start = String(form.get(`inicio-${weekday}`) ?? '')
    const end = String(form.get(`fim-${weekday}`) ?? '')
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
      return { ok: false, message: 'Ha horas mal preenchidas.' }
    }
    if (start === end) return { ok: false, message: 'O inicio e o fim nao podem coincidir.' }
    days.push({ weekday, start, end })
  }

  if (days.length === 0) {
    return { ok: false, message: 'Liga pelo menos um dia — sem horario nao ha disponibilidade.' }
  }

  const lunchStart = String(form.get('almoco_inicio') ?? '')
  const lunchEnd = String(form.get('almoco_fim') ?? '')
  const wantsLunch =
    form.get('almoco') === 'on' &&
    /^\d{2}:\d{2}$/.test(lunchStart) &&
    /^\d{2}:\d{2}$/.test(lunchEnd)

  const sql = db()

  await sql.begin(async (tx) => {
    const [professional] = await tx<{ timezone: string }[]>`
      SELECT timezone FROM professionals WHERE id = ${professionalId}
    `
    const timezone = professional?.timezone ?? 'Europe/Lisbon'

    await tx`DELETE FROM working_hours WHERE professional_id = ${professionalId}`
    for (const day of days) {
      await tx`
        INSERT INTO working_hours (professional_id, weekday, start_time, end_time)
        VALUES (${professionalId}, ${day.weekday}, ${day.start}, ${day.end})
      `
    }

    // A pausa e um bloqueio recorrente, nao duas janelas de trabalho (§13.5): mais
    // facil de alterar depois e nao fragmenta o horario no motor.
    await tx`
      DELETE FROM time_off
       WHERE professional_id = ${professionalId} AND type = 'break' AND recurrence_rule IS NOT NULL
    `
    if (wantsLunch) {
      // A primeira ocorrencia ancora a hora local; a regra trata do resto.
      const anchorDate = new Date().toISOString().slice(0, 10)
      const dayStart = startOfCivilDay(anchorDate, timezone)
      await tx`
        INSERT INTO time_off (professional_id, type, starts_at, ends_at, recurrence_rule, reason)
        VALUES (
          ${professionalId}, 'break',
          ${new Date(dayStart + parseTimeToWallMinutes(lunchStart) * 60_000)},
          ${new Date(dayStart + parseTimeToWallMinutes(lunchEnd) * 60_000)},
          ${lunchRule({ start: lunchStart, end: lunchEnd, weekdays: days.map((d) => d.weekday) })},
          'Pausa de almoco'
        )
      `
    }

    await completeStep(tx, professionalId, 5)
    await refreshCompleteness(tx, professionalId)
  })

  goTo('perfil')
}

/* ------------------------------------------------------- passo 6 · perfil */

export async function submitPerfil(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { user, professionalId } = await requireOnboarding()

  const headline = String(form.get('headline') ?? '').slice(0, 80) || null
  const bio = String(form.get('bio') ?? '').slice(0, 500) || null
  const avatar = String(form.get('avatar') ?? '').trim() || null

  const sql = db()
  await sql.begin(async (tx) => {
    await tx`
      UPDATE professionals SET headline = ${headline}, bio = ${bio}, updated_at = now()
       WHERE id = ${professionalId}
    `
    await tx`UPDATE users SET avatar_url = ${avatar} WHERE id = ${user.id}`
    await completeStep(tx, professionalId, 6)
    await refreshCompleteness(tx, professionalId)
  })

  goTo('politicas')
}

export async function skipPerfil(): Promise<void> {
  const { professionalId } = await requireOnboarding()
  await completeStep(db(), professionalId, 6, { skipped: true })
  goTo('politicas')
}

/* ---------------------------------------------------- passo 8 · politicas */

/**
 * Predefinicoes deliberadas (§13.4, passo 8): confirmacao automatica, 2 h de
 * antecedencia, 12 h para cancelar. A confirmacao automatica converte muito melhor e
 * cria o habito de confiar na agenda; a maioria nunca altera o predefinido, e o
 * predefinido deve ser o que funciona melhor para ambos os lados.
 */
export async function submitPoliticas(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { professionalId } = await requireOnboarding()

  const mode = form.get('modo') === 'approval' ? 'approval' : 'auto'
  const notice = Number(form.get('antecedencia') ?? 120)
  const cancel = Number(form.get('cancelamento') ?? 12)

  await db()`
    UPDATE professionals
       SET booking_mode = ${mode}::booking_mode,
           min_notice_minutes = ${Number.isFinite(notice) ? Math.min(Math.max(notice, 0), 43_200) : 120},
           cancellation_window_hours = ${Number.isFinite(cancel) ? Math.min(Math.max(cancel, 0), 168) : 12},
           updated_at = now()
     WHERE id = ${professionalId}
  `
  await completeStep(db(), professionalId, 8)

  goTo('publicar')
}

export async function skipPoliticas(): Promise<void> {
  const { professionalId } = await requireOnboarding()
  await completeStep(db(), professionalId, 8, { skipped: true })
  goTo('publicar')
}

/* ----------------------------------------------------- passo 9 · publicar */

/**
 * O momento "aha" (§13.2, principio 1).
 *
 * Publicar cedo e melhorar depois: bloquear ate 100% completo impede o "aha" e mata a
 * ativacao (§13.13). So se exige o minimo que torna o perfil util — atividade, um
 * servico e horario.
 */
export async function publishProfile(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { professionalId } = await requireOnboarding()
  const sql = db()
  const slug = finalSlug(String(form.get('slug') ?? ''))

  const profile = await loadOnboardingProfile(sql, professionalId)
  if (!profile) return { ok: false, message: 'Perfil nao encontrado.' }
  if (!canPublish(profile.blockers)) return { ok: false, message: 'Ainda falta o minimo para publicar.' }

  if (slug && slug !== profile.slug) {
    const formatError = validateSlugFormat(slug)
    if (formatError) return { ok: false, message: SLUG_FORMAT_MESSAGE[formatError] }
    if (!(await isSlugAvailable(sql, slug, professionalId)).available) {
      return { ok: false, message: 'Esse link nao esta disponivel.' }
    }
  }

  try {
    await sql.begin(async (tx) => {
      await tx`
        UPDATE professionals
           SET slug = ${slug || profile.slug},
               status = 'active',
               published_at = COALESCE(published_at, now()),
               onboarding_step = 9,
               updated_at = now()
         WHERE id = ${professionalId}
      `
      await refreshCompleteness(tx, professionalId)
    })
  } catch (error) {
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505') {
      return { ok: false, message: 'Esse link acabou de ser ocupado. Escolhe outro.' }
    }
    throw error
  }

  revalidatePath('/onboarding/publicar')
  revalidatePath('/painel')
  return { ok: true, message: 'O teu perfil esta no ar.' }
}

/** §13.12: verificacao em tempo real, com alternativas em vez de adivinhacao. */
export async function checkOnboardingSlug(_prev: StepResult, form: FormData): Promise<StepResult> {
  const { professionalId } = await requireOnboarding()
  const slug = finalSlug(String(form.get('slug') ?? ''))

  const formatError = validateSlugFormat(slug)
  if (formatError) return { ok: false, message: SLUG_FORMAT_MESSAGE[formatError] }

  const sql = db()
  if ((await isSlugAvailable(sql, slug, professionalId)).available) {
    return { ok: true, message: `prihora.pt/${slug} esta livre.` }
  }

  const free: string[] = []
  for (const candidate of [`${slug}-pt`, `${slug}2`, `${slug}-studio`]) {
    if (validateSlugFormat(candidate)) continue
    if ((await isSlugAvailable(sql, candidate, professionalId)).available) free.push(candidate)
  }

  return {
    ok: false,
    message: free.length
      ? `Esse link nao esta livre. Disponiveis: ${free.join(', ')}.`
      : 'Esse link nao esta livre.',
  }
}
