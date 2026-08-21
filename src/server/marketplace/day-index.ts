/**
 * Manutencao de `availability_day_index` (doc 12, §12.9).
 *
 * **E um filtro, nunca uma fonte de exibicao.** Pode estar desatualizado alguns segundos;
 * o pior efeito possivel e um profissional aparecer nos candidatos e o calculo real
 * devolver zero slots, caso em que o cartao e omitido. O inverso — mostrar um horario
 * que nao existe — e impossivel por construcao, porque os horarios exibidos vem sempre
 * do calculo, nunca deste indice.
 *
 * Atualizado por evento e reconciliado por job noturno. **A divergencia entre os dois
 * indica um caminho de invalidacao em falta, que e sempre um bug** — por isso o job
 * alerta em vez de corrigir em silencio.
 */
import type { Db } from '@/db/client'
import { summarizeDay } from '@/core/availability/engine'
import { addCivilDays, civilDateOf, eachCivilDate, type CivilDate } from '@/core/time/zone'
import { loadScheduleSnapshot } from '@/server/availability/repository'

/** Horizonte que o marketplace consulta. */
export const INDEX_HORIZON_DAYS = 14

export interface DaySummary {
  date: CivilDate
  hasFreeSlot: boolean
  firstFreeAt: Date | null
  freeMinutes: number
  maxFreeBlockMin: number
}

export async function computeDayIndex(
  sql: Db,
  professionalId: string,
  from: CivilDate,
  days = INDEX_HORIZON_DAYS,
  now = Date.now(),
): Promise<DaySummary[]> {
  const to = addCivilDays(from, days - 1)
  const snapshot = await loadScheduleSnapshot(sql, professionalId, from, to)

  return eachCivilDate(from, to).map((date) => {
    const summary = summarizeDay(snapshot, date, { now })
    return {
      date,
      hasFreeSlot: summary.hasFreeSlot,
      firstFreeAt: summary.firstFreeAt === null ? null : new Date(summary.firstFreeAt),
      freeMinutes: summary.freeMinutes,
      maxFreeBlockMin: summary.maxFreeBlockMin,
    }
  })
}

export async function refreshDayIndex(
  sql: Db,
  professionalId: string,
  now = Date.now(),
): Promise<number> {
  const [row] = await sql<{ timezone: string }[]>`
    SELECT timezone FROM professionals WHERE id = ${professionalId}
  `
  if (!row) return 0

  const from = civilDateOf(now, row.timezone)
  const summaries = await computeDayIndex(sql, professionalId, from, INDEX_HORIZON_DAYS, now)

  for (const summary of summaries) {
    await sql`
      INSERT INTO availability_day_index
        (professional_id, date, has_free_slot, first_free_at, free_minutes, max_free_block_min, updated_at)
      VALUES (${professionalId}, ${summary.date}, ${summary.hasFreeSlot}, ${summary.firstFreeAt},
              ${summary.freeMinutes}, ${summary.maxFreeBlockMin}, now())
      ON CONFLICT (professional_id, date) DO UPDATE
        SET has_free_slot = EXCLUDED.has_free_slot,
            first_free_at = EXCLUDED.first_free_at,
            free_minutes = EXCLUDED.free_minutes,
            max_free_block_min = EXCLUDED.max_free_block_min,
            updated_at = now()
    `
  }

  // Dias fora do horizonte deixam de interessar e nao devem enganar uma busca futura.
  await sql`
    DELETE FROM availability_day_index
     WHERE professional_id = ${professionalId}
       AND (date < ${from}::date OR date > ${addCivilDays(from, INDEX_HORIZON_DAYS - 1)}::date)
  `

  return summaries.length
}

export interface ReconciliationReport {
  professionals: number
  days: number
  /** Divergencias encontradas. Qualquer valor acima de zero e um bug de invalidacao. */
  divergences: { professionalId: string; date: CivilDate; field: string }[]
}

/**
 * Job noturno de reconciliacao (doc 12, §12.9).
 *
 * Recalcula os proximos 14 dias de todos os profissionais ativos e ALERTA em caso de
 * divergencia. Corrige tambem — mas o alerta e o que importa: se o indice divergiu, ha
 * um caminho de escrita que nao esta a invalidar, e corrigir em silencio esconderia isso
 * ate ao dia em que alguem reparasse pela reclamacao de um cliente.
 */
export async function reconcileDayIndex(sql: Db, now = Date.now()): Promise<ReconciliationReport> {
  const professionals = await sql<{ id: string; timezone: string }[]>`
    SELECT id, timezone FROM professionals WHERE status = 'active'
  `

  const divergences: ReconciliationReport['divergences'] = []
  let days = 0

  for (const professional of professionals) {
    const from = civilDateOf(now, professional.timezone)
    const computed = await computeDayIndex(sql, professional.id, from, INDEX_HORIZON_DAYS, now)

    const stored = await sql<
      { date: Date; has_free_slot: boolean; free_minutes: number; max_free_block_min: number }[]
    >`
      SELECT date, has_free_slot, free_minutes, max_free_block_min
        FROM availability_day_index WHERE professional_id = ${professional.id}
    `

    for (const summary of computed) {
      days++
      const existing = stored.find((s) => s.date.toISOString().slice(0, 10) === summary.date)
      if (!existing) continue

      if (existing.has_free_slot !== summary.hasFreeSlot) {
        divergences.push({ professionalId: professional.id, date: summary.date, field: 'has_free_slot' })
      } else if (existing.max_free_block_min !== summary.maxFreeBlockMin) {
        divergences.push({
          professionalId: professional.id,
          date: summary.date,
          field: 'max_free_block_min',
        })
      }
    }

    await refreshDayIndex(sql, professional.id, now)
  }

  return { professionals: professionals.length, days, divergences }
}
