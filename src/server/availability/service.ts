/**
 * Camada de leitura da disponibilidade, com cache versionada (doc 12, 12.10).
 *
 * O que e guardado em cache e o RETRATO lido da base, nunca os slots calculados: os
 * slots dependem de `now` (antecedencia minima, janela maxima) e guardar um resultado
 * que depende do relogio produz erros exatamente nas fronteiras — que sao os momentos
 * em que o cliente esta a olhar para o ecra.
 *
 * A chave inclui `availability_version`, incrementado por trigger em qualquer alteracao
 * que afete a agenda. Nao e preciso enumerar e apagar chaves: as antigas expiram
 * sozinhas. Elimina toda uma classe de bugs de invalidacao incompleta.
 *
 * TTL de 60 s e um compromisso deliberado: aceita-se uma janela em que a agenda mudou
 * e a cache ainda nao expirou. O custo e uma colisao SLOT_TAKEN ocasional na reserva —
 * recuperavel e visivel. Se a taxa de SLOT_TAKEN passar de 2%, o TTL e o primeiro
 * suspeito (doc 10).
 */
import type { Db } from '@/db/client'
import { getDayGrid, getSlots, type GridSlot } from '@/core/availability/engine'
import type {
  AvailabilityContext,
  AvailabilitySnapshot,
  DateRange,
  ServiceMode,
  SlotsResult,
} from '@/core/availability/types'
import type { CivilDate } from '@/core/time/zone'
import { loadAvailabilitySnapshot, loadProfessional } from './repository'

const TTL_MS = 60_000
const MAX_ENTRIES = 2_000

interface CacheEntry {
  snapshot: AvailabilitySnapshot
  expiresAt: number
}

const cache = new Map<string, CacheEntry>()

/** Desligar a cache tem de produzir exatamente o mesmo resultado (doc 12, 12.15, passo 7). */
export const availabilityCache = {
  clear(): void {
    cache.clear()
  },
  get size(): number {
    return cache.size
  },
}

function evictIfNeeded(): void {
  if (cache.size <= MAX_ENTRIES) return
  // Estrategia simples e suficiente: as entradas vivem 60 s de qualquer forma.
  const oldest = cache.keys().next()
  if (!oldest.done) cache.delete(oldest.value)
}

export interface SlotsOptions {
  useCache?: boolean
  now?: number
}

export async function getSlotsFor(
  sql: Db,
  professionalId: string,
  serviceId: string,
  range: DateRange,
  mode: ServiceMode,
  ctx: Omit<AvailabilityContext, 'now'> & { now?: number },
  options: SlotsOptions = {},
): Promise<SlotsResult> {
  const now = options.now ?? ctx.now ?? Date.now()
  const snapshot = await loadSnapshotCached(sql, professionalId, serviceId, range, {
    useCache: options.useCache ?? true,
    now,
  })
  return getSlots(snapshot, range, mode, { ...ctx, now })
}

/**
 * A grelha completa de um dia — livres e ocupados — para o ecra de escolha de hora.
 *
 * Partilha o retrato em cache com `getSlotsFor`: pedir os catorze dias e depois a grelha
 * de um deles nao volta a base.
 */
export async function getDayGridFor(
  sql: Db,
  professionalId: string,
  serviceId: string,
  date: CivilDate,
  mode: ServiceMode,
  ctx: Omit<AvailabilityContext, 'now'> & { now?: number },
  options: SlotsOptions = {},
): Promise<GridSlot[]> {
  const now = options.now ?? ctx.now ?? Date.now()
  const snapshot = await loadSnapshotCached(sql, professionalId, serviceId, { from: date, to: date }, {
    useCache: options.useCache ?? true,
    now,
  })
  return getDayGrid(snapshot, date, mode, { ...ctx, now })
}

async function loadSnapshotCached(
  sql: Db,
  professionalId: string,
  serviceId: string,
  range: DateRange,
  options: { useCache: boolean; now: number },
): Promise<AvailabilitySnapshot> {
  if (!options.useCache) {
    return loadAvailabilitySnapshot(sql, professionalId, serviceId, range.from, range.to)
  }

  // A versao vem sempre da base: e uma leitura barata e indexada, e e o que garante
  // que uma alteracao a agenda nunca fica escondida atras de uma entrada valida.
  const { availabilityVersion } = await loadProfessional(sql, professionalId)
  const key = cacheKey(professionalId, serviceId, range, availabilityVersion)

  const hit = cache.get(key)
  if (hit && hit.expiresAt > options.now) return hit.snapshot

  const snapshot = await loadAvailabilitySnapshot(sql, professionalId, serviceId, range.from, range.to)
  cache.set(key, { snapshot, expiresAt: options.now + TTL_MS })
  evictIfNeeded()
  return snapshot
}

function cacheKey(
  professionalId: string,
  serviceId: string,
  range: DateRange,
  version: number,
): string {
  return `avail:${professionalId}:${serviceId}:${range.from}:${range.to}:v${version}`
}

/** Datas civis de um intervalo de N dias a partir de uma data. */
export function rangeOf(from: CivilDate, days: number): DateRange {
  const start = new Date(`${from}T00:00:00Z`)
  const end = new Date(start.getTime() + (days - 1) * 86_400_000)
  return { from, to: end.toISOString().slice(0, 10) }
}
