/**
 * Motor de disponibilidade — o componente sobre o qual assenta a promessa do produto.
 *
 * Quatro operacoes publicas e mais nenhuma (doc 12, 12.1). Agenda, perfil publico,
 * marketplace e API sao consumidores; nunca reimplementam nada do que esta aqui.
 *
 * REGRA DE OURO (doc 12, 12.15): `getSlots` e `checkSlot` partilham `evaluateSlot`.
 * Se fossem duas implementacoes da mesma regra divergiriam, e a divergencia aparece
 * ao utilizador como "reservei e depois disseram que nao havia vaga" — precisamente
 * o problema que este produto existe para eliminar.
 */
import {
  clampTo,
  contains,
  expand as expandInterval,
  longestMinutes,
  merge,
  overlaps,
  subtract,
  totalMinutes,
  type Instant,
  type Interval,
} from '../time/interval'
import {
  addCivilDays,
  ceilToGrid,
  civilDateOf,
  eachCivilDate,
  formatWallTime,
  isOnGrid,
  startOfCivilDay,
  type CivilDate,
} from '../time/zone'
import { AvailabilityError } from './errors'
import { assertPreconditions, resolveEffectiveParams } from './params'
import { civilDatesOf, expandTimeOff } from './recurrence'
import { expandWorkingWindows } from './schedule'
import type {
  AvailabilityContext,
  AvailabilitySnapshot,
  ClosedReason,
  DateRange,
  EffectiveParams,
  OccupancyRow,
  ScheduleSnapshot,
  ServiceMode,
  Slot,
  SlotsDay,
  SlotsResult,
} from './types'

const MS_PER_MINUTE = 60_000
const MS_PER_DAY = 86_400_000

/** Motivo pelo qual um instante nao pode ser inicio de servico. `null` = pode. */
export type SlotRejection =
  | 'MIN_NOTICE_VIOLATION'
  | 'MAX_ADVANCE_VIOLATION'
  | 'SLOT_INVALID'
  | 'SLOT_TAKEN'

/**
 * Tudo o que o predicado precisa, ja resolvido. Montado uma vez por pedido e
 * partilhado por todos os candidatos — nenhuma consulta acontece por dia (fase 3).
 */
export interface SlotEvaluation {
  readonly params: EffectiveParams
  readonly workingWindows: readonly Interval[]
  readonly obstacles: readonly Interval[]
  /** `now + min_notice` (RN-040, condicao 8). */
  readonly noticeFloor: Instant
  /** `now + max_advance_days` (RN-040, condicao 9). */
  readonly advanceCeil: Instant
  readonly buffersWithinWorkingHours: boolean
}

function previousDate(date: CivilDate): CivilDate {
  return addCivilDays(date, -1)
}

export function serviceInterval(t: Instant, params: EffectiveParams): Interval {
  return { from: t, to: t + params.durationMin * MS_PER_MINUTE }
}

/**
 * Intervalo efetivamente ocupado: servico mais buffers (RN-026).
 *
 * E este — nao o intervalo de servico — que a restricao de exclusao da base de dados
 * verifica e que bloqueia a agenda.
 */
export function occupancyInterval(t: Instant, params: EffectiveParams): Interval {
  return expandInterval(serviceInterval(t, params), params.bufferBeforeMin, params.bufferAfterMin)
}

/**
 * O predicado unico de RN-040. Devolve `null` se `t` e um inicio de servico valido.
 *
 * A ordem das verificacoes e deliberada: produz o erro mais explicativo possivel
 * para `checkSlot` (doc 12, 12.12).
 */
export function evaluateSlot(t: Instant, ev: SlotEvaluation): SlotRejection | null {
  const service = serviceInterval(t, ev.params)
  const occupancy = occupancyInterval(t, ev.params)

  // Condicao 8.
  if (t < ev.noticeFloor) return 'MIN_NOTICE_VIOLATION'
  // Condicao 9.
  if (t > ev.advanceCeil) return 'MAX_ADVANCE_VIOLATION'

  // Condicao 10: a grelha conta-se desde a meia-noite local do dia do proprio slot.
  const dayStart = startOfCivilDay(civilDateOf(t, ev.params.timezone), ev.params.timezone)
  if (!isOnGrid(t, dayStart, ev.params.granularityMin)) return 'SLOT_INVALID'

  // Condicao 5 (RN-056): o intervalo de SERVICO tem de caber numa janela de trabalho.
  // A ocupacao pode transbordar as fronteiras do horario — o buffer e tempo do proprio
  // profissional, e exigir que caiba impediria a primeira marcacao do dia de comecar
  // a hora de abertura.
  const host = ev.workingWindows.find((w) => contains(w, service))
  if (!host) return 'SLOT_INVALID'
  if (ev.buffersWithinWorkingHours && !contains(host, occupancy)) return 'SLOT_INVALID'

  // Condicoes 6 e 7: a ocupacao nao pode tocar em marcacao bloqueante, bloqueio ou ausencia.
  for (const obstacle of ev.obstacles) {
    if (overlaps(obstacle, occupancy)) return 'SLOT_TAKEN'
  }

  return null
}

/**
 * Fase 3: obstaculos do intervalo pedido, ja normalizados.
 *
 * Uma unica passagem sobre marcacoes e ausencias — nunca por dia. Inclui o
 * alargamento por deslocacao do doc 12, 12.6.
 */
export function buildObstacles(
  snapshot: ScheduleSnapshot,
  span: Interval,
  mode: ServiceMode | null,
  ctx: AvailabilityContext,
): Interval[] {
  const travelBufferMin = snapshot.professional.travelBufferMin
  const candidateAddressKey = mode === 'at_client_home' ? (ctx.clientAddressKey ?? null) : null
  const obstacles: Interval[] = []

  for (const row of snapshot.occupancy) {
    if (ctx.ignoreAppointmentId && row.appointmentId === ctx.ignoreAppointmentId) continue
    if (!overlaps(row.blocked, span)) continue
    obstacles.push(applyTravelBuffer(row, mode, candidateAddressKey, travelBufferMin))
  }

  // As ausencias recorrentes sao expandidas para as datas do intervalo pedido: uma
  // regra guardada que o calculo ignorasse produziria disponibilidade errada.
  const dates = civilDatesOf(span, snapshot.professional.timezone)
  for (const off of expandTimeOff(snapshot.timeOff, dates, snapshot.professional.timezone)) {
    if (overlaps(off, span)) obstacles.push(off)
  }

  return merge(obstacles)
}

/**
 * Alarga a ocupacao de uma marcacao vizinha quando e preciso tempo de deslocacao.
 *
 * MVP: buffer fixo definido pelo profissional, aplicado quando um dos dois lados e
 * ao domicilio e as moradas diferem. Na duvida, ser conservador: e preferivel nao
 * oferecer um slot que talvez desse do que oferecer um que faz o profissional chegar
 * atrasado — o custo dos dois erros nao e simetrico (doc 12, 12.6).
 */
function applyTravelBuffer(
  row: OccupancyRow,
  candidateMode: ServiceMode | null,
  candidateAddressKey: string | null,
  travelBufferMin: number,
): Interval {
  if (travelBufferMin <= 0) return row.blocked
  const involvesTravel = row.mode === 'at_client_home' || candidateMode === 'at_client_home'
  if (!involvesTravel) return row.blocked
  // Moradas conhecidas e iguais: nao ha deslocacao entre os dois atendimentos.
  if (row.addressKey !== null && candidateAddressKey !== null && row.addressKey === candidateAddressKey) {
    return row.blocked
  }
  return expandInterval(row.blocked, travelBufferMin, travelBufferMin)
}

function spanOfRange(range: DateRange, timezone: string): Interval {
  const from = startOfCivilDay(range.from, timezone)
  // Ate ao fim do ultimo dia civil, mais uma folga de 24 h para turnos noturnos
  // que comecam no ultimo dia e terminam no seguinte (doc 12, 12.8).
  const to = startOfCivilDay(range.to, timezone) + 2 * MS_PER_DAY
  return { from, to }
}

/**
 * `getFreeIntervals` — agenda do profissional, encaixes e validacao de bloqueios.
 *
 * Independente de servico: devolve o tempo livre bruto, sem buffers nem grelha.
 */
export function getFreeIntervals(
  snapshot: ScheduleSnapshot,
  range: DateRange,
  ctx: AvailabilityContext,
): Interval[] {
  const timezone = snapshot.professional.timezone
  const span = spanOfRange(range, timezone)
  const working: Interval[] = []

  for (const date of eachCivilDate(range.from, range.to)) {
    const day = expandWorkingWindows(date, timezone, snapshot.workingHours, snapshot.exceptions)
    working.push(...day.windows)
  }

  const obstacles = buildObstacles(snapshot, span, null, ctx)
  return clampTo(subtract(merge(working), obstacles), span)
}

/**
 * `getSlots` — perfil publico, selecao de hora e agenda.
 *
 * Uma sugestao, nunca uma reserva (RN-050). A autoridade final e `checkSlot`
 * dentro da transacao de escrita.
 */
export function getSlots(
  snapshot: AvailabilitySnapshot,
  range: DateRange,
  mode: ServiceMode,
  ctx: AvailabilityContext,
): SlotsResult {
  // Fase 0.
  assertPreconditions(snapshot, mode, ctx)
  const params = resolveEffectiveParams(snapshot)
  const timezone = params.timezone

  const span = spanOfRange(range, timezone)
  const obstacles = buildObstacles(snapshot, span, mode, ctx)

  // Fase 1.
  const noticeFloor = ctx.now + snapshot.professional.minNoticeMinutes * MS_PER_MINUTE
  const advanceCeil = ctx.now + snapshot.professional.maxAdvanceDays * MS_PER_DAY

  const days: SlotsDay[] = []

  for (const date of eachCivilDate(range.from, range.to)) {
    // Fase 2.
    const day = expandWorkingWindows(date, timezone, snapshot.workingHours, snapshot.exceptions)

    if (day.windows.length === 0) {
      days.push({ date, slots: [], closedReason: day.closedReason ?? 'no_working_hours' })
      continue
    }

    const ev: SlotEvaluation = {
      params,
      workingWindows: day.windows,
      obstacles,
      noticeFloor,
      advanceCeil,
      buffersWithinWorkingHours: snapshot.professional.buffersWithinWorkingHours,
    }

    // Fases 4 e 5: candidatos alinhados a grelha dentro do tempo livre de cada janela.
    const dayStart = startOfCivilDay(date, timezone)
    const free = subtract(day.windows, obstacles)
    const slots: Slot[] = []

    for (const window of free) {
      const step = params.granularityMin * MS_PER_MINUTE
      const durationMs = params.durationMin * MS_PER_MINUTE
      for (let t = ceilToGrid(window.from, dayStart, params.granularityMin); ; t += step) {
        if (t + durationMs > window.to) break
        if (evaluateSlot(t, ev) !== null) continue
        const occupancy = occupancyInterval(t, params)
        slots.push({
          start: new Date(t).toISOString(),
          local: formatWallTime(t, timezone),
          occupancy: {
            from: new Date(occupancy.from).toISOString(),
            to: new Date(occupancy.to).toISOString(),
          },
        })
      }
    }

    slots.sort((a, b) => a.start.localeCompare(b.start))

    days.push(
      slots.length > 0
        ? { date, slots }
        : {
            date,
            slots: [],
            closedReason: closedReasonFor(day.windows, obstacles, snapshot, ev),
          },
    )
  }

  return {
    timezone,
    service: {
      durationMin: params.durationMin,
      bufferBeforeMin: params.bufferBeforeMin,
      bufferAfterMin: params.bufferAfterMin,
      priceCents: params.priceCents,
      travelFeeCents: params.travelFeeCents,
    },
    days,
  }
}

/**
 * Porque e que o dia ficou sem slots.
 *
 * Nao e decoracao: alimenta os estados vazios do doc 06 (dizer *porque* nao ha horario
 * converte muito melhor do que uma lista vazia) e e essencial para depurar reclamacoes.
 */
function closedReasonFor(
  windows: readonly Interval[],
  obstacles: readonly Interval[],
  snapshot: ScheduleSnapshot,
  ev: SlotEvaluation,
): ClosedReason {
  const last = windows[windows.length - 1]
  const first = windows[0]

  // Casos-limite 8 e 9: a janela temporal ja nao da para este servico.
  //
  // Conta-se o ULTIMO INICIO possivel (fim da janela menos a duracao), nao o fim da
  // janela: as 18:15, com 2 h de antecedencia e um servico de 1 h que so cabe ate as
  // 19:00, o dia esta fora de prazo — nao "cheio". Dizer "sem horarios livres" a quem
  // chegou tarde manda-o procurar outro profissional em vez de olhar para amanha.
  const durationMs = ev.params.durationMin * MS_PER_MINUTE
  if (last && last.to - durationMs < ev.noticeFloor) return 'past'
  if (first && first.from > ev.advanceCeil) return 'past'

  const covered = subtract(windows, obstacles).length === 0
  if (covered) {
    const timeOffIntervals = snapshot.timeOff.map((o) => ({ from: o.startsAt, to: o.endsAt }))
    if (timeOffIntervals.length > 0 && subtract(windows, timeOffIntervals).length === 0) {
      return 'time_off'
    }
  }
  return 'fully_booked'
}

/**
 * `checkSlot` — a autoridade final, chamada dentro da transacao de escrita.
 *
 * Invariante de consistencia (doc 12, 12.1): para qualquer `t` devolvido por `getSlots`,
 * uma chamada imediata a `checkSlot(t)` sem alteracoes de estado tem de devolver valido.
 * Qualquer divergencia e um bug de severidade maxima.
 */
export function checkSlot(
  snapshot: AvailabilitySnapshot,
  start: Instant,
  mode: ServiceMode,
  ctx: AvailabilityContext,
): { ok: true; params: EffectiveParams; service: Interval; occupancy: Interval } {
  assertPreconditions(snapshot, mode, ctx)
  const params = resolveEffectiveParams(snapshot)
  const timezone = params.timezone
  const date = civilDateOf(start, timezone)

  const service = serviceInterval(start, params)
  const occupancy = occupancyInterval(start, params)
  // Margem suficiente para apanhar vizinhos alargados por deslocacao.
  const span: Interval = {
    from: occupancy.from - MS_PER_DAY,
    to: occupancy.to + MS_PER_DAY,
  }

  // O dia anterior tambem conta: um turno 22:00-02:00 pertence ao dia em que comeca,
  // pelo que um servico as 00:30 e servido pela janela da vespera (doc 12, 12.8).
  const windows = merge([
    ...expandWorkingWindows(previousDate(date), timezone, snapshot.workingHours, snapshot.exceptions).windows,
    ...expandWorkingWindows(date, timezone, snapshot.workingHours, snapshot.exceptions).windows,
  ])

  const ev: SlotEvaluation = {
    params,
    workingWindows: windows,
    obstacles: buildObstacles(snapshot, span, mode, ctx),
    noticeFloor: ctx.now + snapshot.professional.minNoticeMinutes * MS_PER_MINUTE,
    advanceCeil: ctx.now + snapshot.professional.maxAdvanceDays * MS_PER_DAY,
    buffersWithinWorkingHours: snapshot.professional.buffersWithinWorkingHours,
  }

  const rejection = evaluateSlot(start, ev)
  if (rejection) throw new AvailabilityError(rejection, { start: new Date(start).toISOString() })

  return { ok: true, params, service, occupancy }
}

/**
 * `hasAvailability` — o filtro do marketplace (doc 12, 12.9).
 *
 * A quarta operacao publica. NAO calcula slots: responde apenas "ha alguma vaga neste
 * intervalo, e quao cedo". Calcular a disponibilidade completa de 500 profissionais para
 * responder a uma busca e inviavel; a estrategia e filtrar barato e calcular caro so no
 * fim, e esta funcao e a parte barata.
 *
 * Trabalha sobre a agenda ja carregada, sem servico: um servico longo pode nao caber
 * onde ha vaga, e por isso `maxFreeBlockMin` existe — permite descartar sem calcular.
 */
export function hasAvailability(
  snapshot: ScheduleSnapshot,
  range: DateRange,
  ctx: AvailabilityContext,
  options: { minBlockMinutes?: number } = {},
): { available: boolean; firstFreeAt: Instant | null; freeMinutes: number; maxFreeBlockMin: number } {
  const minBlock = options.minBlockMinutes ?? 0
  let firstFreeAt: Instant | null = null
  let freeMinutes = 0
  let maxFreeBlockMin = 0

  for (const date of eachCivilDate(range.from, range.to)) {
    const summary = summarizeDay(snapshot, date, ctx)
    freeMinutes += summary.freeMinutes
    maxFreeBlockMin = Math.max(maxFreeBlockMin, summary.maxFreeBlockMin)

    if (summary.hasFreeSlot && summary.maxFreeBlockMin >= minBlock && firstFreeAt === null) {
      firstFreeAt = summary.firstFreeAt
    }
  }

  return {
    available: firstFreeAt !== null,
    firstFreeAt,
    freeMinutes,
    maxFreeBlockMin,
  }
}

/**
 * Resumo de um dia para `availability_day_index` (doc 12, 12.9).
 *
 * E um filtro do marketplace, nunca uma fonte de exibicao: pode estar desatualizado
 * alguns segundos, e o pior efeito possivel e um profissional aparecer e a etapa 4
 * devolver zero slots.
 */
/**
 * Todos os horarios da grelha de um dia, livres e ocupados.
 *
 * `getSlots` devolve apenas o que se pode marcar, porque e isso que a reserva precisa.
 * O ecra do cliente precisa de mais: uma grelha onde as 10:00 simplesmente NAO APARECEM
 * nao diz se estao ocupadas ou se o dia acaba as 09:00. Mostrar as horas indisponiveis
 * apagadas transforma um vazio inexplicado numa agenda legivel.
 *
 * Percorre a janela de trabalho INTEIRA — e nao apenas o tempo livre — e pergunta a
 * `evaluateSlot` por cada ponto. E o mesmo predicado que decide se uma reserva e aceite,
 * pelo que a grelha nao pode discordar do que a reserva faz.
 */
export type GridState = 'free' | 'taken' | 'past' | 'closed'

export interface GridSlot {
  readonly start: string
  readonly local: string
  readonly state: GridState
}

function gridStateOf(rejection: SlotRejection | null): GridState {
  if (rejection === null) return 'free'
  if (rejection === 'SLOT_TAKEN') return 'taken'
  if (rejection === 'MIN_NOTICE_VIOLATION') return 'past'
  return 'closed'
}

export function getDayGrid(
  snapshot: AvailabilitySnapshot,
  date: CivilDate,
  mode: ServiceMode,
  ctx: AvailabilityContext,
): GridSlot[] {
  assertPreconditions(snapshot, mode, ctx)
  const params = resolveEffectiveParams(snapshot)
  const timezone = params.timezone

  const day = expandWorkingWindows(date, timezone, snapshot.workingHours, snapshot.exceptions)
  if (day.windows.length === 0) return []

  const span: Interval = {
    from: day.windows[0]!.from - MS_PER_DAY,
    to: day.windows[day.windows.length - 1]!.to + MS_PER_DAY,
  }
  const obstacles = buildObstacles(snapshot, span, mode, ctx)

  const ev: SlotEvaluation = {
    params,
    workingWindows: day.windows,
    obstacles,
    noticeFloor: ctx.now + snapshot.professional.minNoticeMinutes * MS_PER_MINUTE,
    advanceCeil: ctx.now + snapshot.professional.maxAdvanceDays * MS_PER_DAY,
    buffersWithinWorkingHours: snapshot.professional.buffersWithinWorkingHours,
  }

  const dayStart = startOfCivilDay(date, timezone)
  const durationMs = params.durationMin * MS_PER_MINUTE
  const step = params.granularityMin * MS_PER_MINUTE
  const grid: GridSlot[] = []

  for (const window of day.windows) {
    for (let t = ceilToGrid(window.from, dayStart, params.granularityMin); ; t += step) {
      // O SERVICO tem de caber na janela — a mesma condicao 5 de `evaluateSlot`. Um
      // ponto que nao cabe nao e um horario ocupado: nao chega a ser um horario.
      if (t + durationMs > window.to) break
      grid.push({
        start: new Date(t).toISOString(),
        local: formatWallTime(t, timezone),
        state: gridStateOf(evaluateSlot(t, ev)),
      })
    }
  }

  grid.sort((a, b) => a.start.localeCompare(b.start))
  return grid
}

export function summarizeDay(
  snapshot: ScheduleSnapshot,
  date: CivilDate,
  ctx: AvailabilityContext,
): { hasFreeSlot: boolean; firstFreeAt: Instant | null; freeMinutes: number; maxFreeBlockMin: number } {
  const timezone = snapshot.professional.timezone
  const day = expandWorkingWindows(date, timezone, snapshot.workingHours, snapshot.exceptions)
  if (day.windows.length === 0) {
    return { hasFreeSlot: false, firstFreeAt: null, freeMinutes: 0, maxFreeBlockMin: 0 }
  }

  const span: Interval = {
    from: day.windows[0]!.from - MS_PER_DAY,
    to: day.windows[day.windows.length - 1]!.to + MS_PER_DAY,
  }
  const free = subtract(day.windows, buildObstacles(snapshot, span, null, ctx))
  const usable = free.filter((i) => i.to > ctx.now)

  return {
    hasFreeSlot: usable.length > 0,
    firstFreeAt: usable.length > 0 ? Math.max(usable[0]!.from, ctx.now) : null,
    freeMinutes: Math.round(totalMinutes(usable)),
    maxFreeBlockMin: Math.round(longestMinutes(usable)),
  }
}
