/**
 * Disponibilidade no perfil publico (M2.6).
 *
 * Componente de servidor de proposito: os horarios tem de estar no HTML inicial, para
 * serem indexaveis e para o primeiro ecra nao depender de JavaScript. A navegacao entre
 * dias e a escolha de servico sao links normais — funcionam sempre, e cada combinacao
 * fica com URL propria e partilhavel.
 *
 * Mostra o MESMO que o ecra de reserva, com os mesmos componentes: faixa de dias, e as
 * horas do dia escolhido agrupadas em manha, tarde e noite, com as ocupadas riscadas.
 * Antes eram duas leituras diferentes da mesma agenda — aqui uma lista corrida de
 * catorze dias cortada nos doze primeiros horarios, la a faixa. Quem via os horarios no
 * perfil e seguia para a reserva encontrava outro ecra, e tinha de reaprende-lo.
 *
 * Nunca se mostra uma lista vazia sem explicacao (doc 06, 6.8): cada dia sem horarios
 * diz *porque*, a partir do `closedReason` que o motor devolve.
 */
import Link from 'next/link'
import type { Route } from 'next'
import type { GridSlot } from '@/core/availability/engine'
import type { SlotsResult } from '@/core/availability/types'
import { addCivilDays, type CivilDate } from '@/core/time/zone'
import { EmptyState, formatMinutes } from '@/ui/index'
import { CLOSED_REASON_DETAIL, DayStrip, SlotGrid, formatDayLabel } from './schedule-picker'

interface ServiceOption {
  id: string
  name: string
  durationMin: number
  modes: string[]
}

export function AvailabilityPanel({
  slug,
  services,
  selectedServiceId,
  from,
  today,
  selectedDate,
  availability,
  grid,
  hasWorkingHours,
  minNoticeMinutes,
  bookingMode,
}: {
  slug: string
  services: ServiceOption[]
  selectedServiceId: string | null
  from: CivilDate
  today: CivilDate
  /** O dia aberto, ou `null` enquanto ninguem escolheu nenhum. */
  selectedDate: CivilDate | null
  availability: SlotsResult | null
  grid: GridSlot[]
  hasWorkingHours: boolean
  minNoticeMinutes: number
  bookingMode: 'auto' | 'approval'
}) {
  if (services.length === 0) {
    return (
      <EmptyState
        title="Ainda sem servicos publicados"
        reason="Assim que houver servicos e horarios, os proximos horarios livres aparecem aqui."
      />
    )
  }

  // doc 06, 6.8: perfil sem horario definido -> CTA desativado com a razao.
  if (!hasWorkingHours) {
    return (
      <EmptyState
        title="Ainda nao publicou horarios"
        reason="Esta profissional ainda nao definiu os dias e horas em que atende, por isso nao ha nada para marcar online."
      />
    )
  }

  const selected = services.find((s) => s.id === selectedServiceId) ?? services[0]!
  const homeOnly = !selected.modes.includes('at_venue') && selected.modes.includes('at_client_home')

  const href = (params: { servico?: string; de?: string; dia?: string }): Route => {
    const query = new URLSearchParams({
      servico: params.servico ?? selected.id,
      de: params.de ?? from,
    })
    if (params.dia) query.set('dia', params.dia)
    return `/${slug}?${query.toString()}#horarios` as Route
  }

  const previousFrom = maxDate(today, addCivilDays(from, -14))
  const canGoBack = from > today

  const day = availability?.days.find((d) => d.date === selectedDate) ?? null
  const nextOpen = availability?.days.find(
    (d) => (!selectedDate || d.date > selectedDate) && d.slots.length > 0,
  )

  return (
    <div id="horarios">
      {services.length > 1 && (
        <ul className="mb-4 flex flex-wrap gap-2">
          {services.map((service) => {
            const active = service.id === selected.id
            return (
              <li key={service.id}>
                {/*
                  Trocar de servico limpa o dia escolhido: um servico mais longo pode
                  nao caber onde o anterior cabia, e manter o dia aberto mostraria a
                  agenda de um servico com o titulo de outro.
                */}
                <Link
                  href={href({ servico: service.id, de: from })}
                  aria-current={active ? 'true' : undefined}
                  className={
                    'inline-block rounded-full px-3 py-1.5 text-sm font-medium transition-colors ' +
                    (active
                      ? 'bg-brand text-white'
                      : 'border border-line text-ink-soft hover:border-brand hover:text-ink')
                  }
                >
                  {service.name}
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <p className="mb-4 text-sm text-ink-soft">
        {selected.name} · {formatMinutes(selected.durationMin)}
        {bookingMode === 'approval' && ' · sujeito a confirmacao'}
      </p>

      {/* RN-141: ao domicilio nao ha horarios sem morada para calcular o raio. */}
      {homeOnly ? (
        <EmptyState
          title="Servico ao domicilio"
          reason="Os horarios dependem da sua morada, para garantir que ha tempo de deslocacao. Indique a morada ao marcar."
        />
      ) : !availability ? (
        <EmptyState title="Sem horarios a mostrar" />
      ) : (
        <>
          <DayStrip
            days={availability.days}
            today={today}
            selectedDate={selectedDate}
            href={(date) => href({ dia: date })}
          />

          <section aria-live="polite">
            <h3 className="font-medium">
              {day ? formatDayLabel(day.date, today) : 'Escolha um dia acima'}
            </h3>

            {!day ? (
              <p className="mt-2 text-sm text-ink-soft">
                Depois de escolher, mostramos as horas livres desse dia.
              </p>
            ) : grid.some((slot) => slot.state === 'free') ? (
              <div className="mt-4">
                <SlotGrid
                  grid={grid}
                  href={(slot) =>
                    `/${slug}/reservar/${selected.id}/confirmar?inicio=${encodeURIComponent(slot.start)}` as Route
                  }
                />
              </div>
            ) : (
              // Decisao de UX 2: nunca uma lista vazia sem saida.
              <div className="mt-3 rounded-lg border border-line bg-surface-raised px-4 py-4">
                <p className="text-sm text-ink-soft">
                  {CLOSED_REASON_DETAIL[day.closedReason ?? 'fully_booked']}
                </p>
                {nextOpen && (
                  <Link
                    href={href({ dia: nextOpen.date })}
                    className="mt-2 inline-block text-sm font-medium text-brand underline"
                  >
                    Ver {formatDayLabel(nextOpen.date, today).toLocaleLowerCase('pt-PT')}
                  </Link>
                )}
              </div>
            )}
          </section>

          <nav className="mt-6 flex items-center justify-between border-t border-line pt-4 text-sm">
            {canGoBack ? (
              <Link href={href({ de: previousFrom })} className="font-medium text-brand underline">
                Duas semanas antes
              </Link>
            ) : (
              <span className="text-ink-faint">
                Marcacao com {formatMinutes(minNoticeMinutes)} de antecedencia minima
              </span>
            )}
            <Link href={href({ de: addCivilDays(from, 14) })} className="font-medium text-brand underline">
              Duas semanas depois
            </Link>
          </nav>
        </>
      )}
    </div>
  )
}

function maxDate(a: CivilDate, b: CivilDate): CivilDate {
  return a > b ? a : b
}
