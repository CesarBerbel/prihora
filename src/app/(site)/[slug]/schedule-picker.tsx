/**
 * A escolha de dia e hora, partilhada pelo perfil publico e pelo ecra de reserva.
 *
 * Os dois mostram a mesma coisa e tem de a mostrar da mesma maneira: quem ve os horarios
 * no perfil e depois entra na reserva nao pode encontrar duas leituras diferentes da
 * mesma agenda. Uma copia em cada sitio garantia que uma delas ficasse para tras.
 *
 * Componentes de servidor, sem estado: cada dia e uma ligacao com endereco proprio, o
 * HTML inicial ja traz os horarios (indexaveis) e nada disto depende de JavaScript. O
 * doc 09 §9.6 aponta este ecra como o mais propenso a falhar no teclado, e uma lista de
 * ligacoes nao tem como falhar.
 */
import Link from 'next/link'
import type { Route } from 'next'
import type { ClosedReason, SlotsDay } from '@/core/availability/types'
import type { GridSlot } from '@/core/availability/engine'
import { PERIODS, periodOf } from '@/core/availability/periods'
import { addCivilDays, type CivilDate } from '@/core/time/zone'

/** Etiqueta curta, para caber na faixa. */
export const CLOSED_REASON_LABEL: Record<ClosedReason, string> = {
  no_working_hours: 'Nao trabalha',
  time_off: 'Ausente',
  exception: 'Fechado',
  // "Esgotado" e nao "sem horarios livres": diz que houve horarios e acabaram, que e
  // outra coisa de um dia em que nunca houve nenhum.
  fully_booked: 'Esgotado',
  past: 'Fora do prazo',
}

/** O mesmo motivo por extenso, quando ocupa o ecra em vez de uma etiqueta. */
export const CLOSED_REASON_DETAIL: Record<ClosedReason, string> = {
  no_working_hours: 'Este nao e um dia de trabalho.',
  time_off: 'Esta ausente neste dia.',
  exception: 'Esta fechado neste dia.',
  fully_booked: 'Os horarios deste dia ja estao todos ocupados.',
  past: 'Este dia ja passou o prazo de marcacao.',
}

/** O motivo de um horario nao estar disponivel, para o `title` do elemento riscado. */
const GRID_STATE_LABEL: Record<string, string> = {
  taken: 'Ja ocupado',
  past: 'Fora do prazo de marcacao',
  closed: 'Fora do horario',
}

/**
 * Abreviaturas escritas a mao, e nao pedidas ao `Intl`.
 *
 * Em pt-PT, `weekday: 'short'` devolve o nome por extenso ("sabado"), que nao cabe na
 * faixa, e `narrow` devolve uma letra — "S" tanto para sabado como para segunda, o que
 * torna a faixa impossivel de ler.
 */
const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'] as const

function asUtcNoon(date: CivilDate): Date {
  return new Date(`${date}T12:00:00Z`)
}

export function formatWeekday(date: CivilDate, today: CivilDate): string {
  if (date === today) return 'Hoje'
  if (date === addCivilDays(today, 1)) return 'Amanha'
  return WEEKDAY_SHORT[asUtcNoon(date).getUTCDay()]!
}

export function formatDayLabel(date: CivilDate, today: CivilDate): string {
  if (date === today) return 'Hoje'
  if (date === addCivilDays(today, 1)) return 'Amanha'
  return new Intl.DateTimeFormat('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(asUtcNoon(date))
}

/**
 * A faixa de dias.
 *
 * Rola na horizontal no telemovel e quebra em varias linhas no ecra largo — nunca
 * esconde dias atras de uma seta que so o rato alcanca.
 */
export function DayStrip({
  days,
  today,
  selectedDate,
  href,
}: {
  days: readonly SlotsDay[]
  today: CivilDate
  selectedDate: CivilDate | null
  href: (date: CivilDate) => Route
}) {
  return (
    <nav aria-label="Escolher o dia" className="-mx-6 mb-6 overflow-x-auto px-6">
      <ul className="flex gap-2 sm:flex-wrap">
        {days.map((day) => (
          <li key={day.date} className="shrink-0">
            <DayChip
              day={day}
              today={today}
              href={href(day.date)}
              current={day.date === selectedDate}
            />
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * Um dia na faixa.
 *
 * Diz quantas vagas tem, e nao apenas se tem: entre um dia com duas e outro com oito, a
 * diferenca decide qual vale a pena abrir primeiro.
 *
 * Um dia sem vagas continua visivel e continua a dizer porque — escondê-lo faria a faixa
 * saltar de terca para sexta sem explicacao — mas NAO e uma ligacao: nao ha para onde
 * ir. Fica fora da ordem de tabulacao em vez de prometer o que nao cumpre.
 */
function DayChip({
  day,
  today,
  href,
  current,
}: {
  day: SlotsDay
  today: CivilDate
  href: Route
  current: boolean
}) {
  const open = day.slots.length > 0

  const shell =
    'flex w-24 flex-col items-center rounded-lg border px-2 py-2.5 text-center transition-colors ' +
    (current
      ? 'border-brand bg-brand text-white'
      : open
        ? 'border-line-strong hover:border-brand'
        : 'border-line text-ink-faint')

  const body = (
    <>
      <span className="text-xs">{formatWeekday(day.date, today)}</span>
      <span className="text-lg leading-tight font-semibold tabular-nums">
        {Number(day.date.slice(8))}
      </span>
      <span className={'text-xs ' + (current ? 'text-white/80' : open ? 'text-ink-soft' : '')}>
        {/* "vagas" e nao "horas": "8 horas" le-se como uma duracao. */}
        {open
          ? `${day.slots.length} ${day.slots.length === 1 ? 'vaga' : 'vagas'}`
          : CLOSED_REASON_LABEL[day.closedReason ?? 'fully_booked']}
      </span>
    </>
  )

  if (!open) {
    return (
      <span className={shell} aria-disabled="true">
        {body}
      </span>
    )
  }

  return (
    <Link href={href} aria-current={current ? 'date' : undefined} className={shell}>
      {body}
    </Link>
  )
}

/**
 * As horas de um dia, agrupadas em manha, tarde e noite — livres e ocupadas.
 *
 * Mostrar so as livres deixava buracos inexplicados: quem via 09:00 e depois 12:00 nao
 * sabia se as 10:00 estavam ocupadas ou se o dia acabava ali.
 */
export function SlotGrid({ grid, href }: { grid: GridSlot[]; href: (slot: GridSlot) => Route }) {
  const groups = PERIODS.map((period) => ({
    label: period.label,
    slots: grid.filter((slot) => periodOf(slot) === period.key),
  })).filter((group) => group.slots.length > 0)

  if (groups.length === 0) return null

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-2 text-xs font-medium tracking-wide text-ink-faint uppercase">
            {group.label}
          </p>
          <ul className="flex flex-wrap gap-2">
            {group.slots.map((slot) =>
              slot.state === 'free' ? (
                <li key={slot.start}>
                  <Link
                    href={href(slot)}
                    className="inline-block rounded-lg border border-line bg-surface-raised px-4 py-2 text-sm font-medium tabular-nums transition-colors hover:border-brand hover:text-brand-strong"
                  >
                    {slot.local}
                  </Link>
                </li>
              ) : (
                /*
                  Riscado, e nao clicavel. Um `<span>` e nao um botao desactivado: fica
                  fora da ordem de tabulacao, para quem navega por teclado nao ter de
                  passar por dez horas que nao pode escolher ate chegar a uma que pode.
                */
                <li key={slot.start}>
                  <span
                    aria-disabled="true"
                    title={GRID_STATE_LABEL[slot.state]}
                    className="inline-block cursor-not-allowed rounded-lg border border-dashed border-line px-4 py-2 text-sm text-ink-faint line-through tabular-nums"
                  >
                    {slot.local}
                  </span>
                </li>
              ),
            )}
          </ul>
        </div>
      ))}

      {/* So quando ha algum riscado: a legenda de um simbolo ausente e ruido. */}
      {grid.some((slot) => slot.state !== 'free') && (
        <p className="text-xs text-ink-faint">
          Os horarios riscados ja estao ocupados ou fora do prazo de marcacao.
        </p>
      )}
    </div>
  )
}
