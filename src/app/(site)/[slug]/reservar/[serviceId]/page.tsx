/**
 * C-05 — Selecao de data e hora (doc 06, 6.1).
 *
 * Continua sem pedir conta. Cada horario e um link para C-07; e la, e so la, que a
 * identificacao acontece.
 *
 * ## Primeiro o dia, depois a hora
 *
 * A versao anterior punha catorze dias em coluna, cada um com todos os seus horarios.
 * Com uma agenda cheia sao varias centenas de ligacoes numa pagina, e encontrar "quinta
 * a tarde" era percorrer tudo o que vem antes. Pior: nao havia forma de VER onde havia
 * vagas sem rolar ate la.
 *
 * Agora ha duas decisoes em vez de uma longa: primeiro o dia, numa faixa que mostra
 * quantas vagas cada um tem; so depois as horas desse dia, agrupadas em manha, tarde e
 * noite — que e como as pessoas dizem a hora que querem.
 *
 * Nenhum dia vem escolhido de antemao. Abrir ja num dia era comodo para quem queria
 * "hoje ou amanha" e enganador para todos os outros: o ecra enchia-se de horas antes de
 * a pessoa ter dito de que dia estava a falar, que e exactamente o que se queria evitar.
 *
 * Continua tudo em ligacoes e no servidor: cada dia e um endereco proprio, partilhavel,
 * navegavel com Tab e funcional sem JavaScript. Doc 09 §9.6 aponta este ecra como o mais
 * propenso a falhar no teclado, e a forma mais segura de nao falhar e nao inventar um
 * widget onde uma lista de ligacoes chega.
 *
 * Nunca mostra lista vazia sem alternativa (decisao de UX 2): um dia sem horarios diz
 * porque, e aponta para o proximo que tenha.
 */
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import type { Metadata, Route } from 'next'
import type { SlotsDay } from '@/core/availability/types'
import { db } from '@/db/client'
import { getDayGridFor, getSlotsFor } from '@/server/availability/service'
import { loadBookingContext, requiresClientAddress, totalsFor } from '@/server/booking/flow'
import { addCivilDays, civilDateOf, type CivilDate } from '@/core/time/zone'
import {
  CLOSED_REASON_DETAIL,
  DayStrip,
  SlotGrid,
  formatDayLabel,
} from '../../schedule-picker'
import { Card, EmptyState, Notice, PageHeader, formatEuros, formatMinutes } from '@/ui/index'
import { AddressPrompt } from './address-prompt'

export const dynamic = 'force-dynamic'

const WINDOW_DAYS = 14

export const metadata: Metadata = { robots: { index: false, follow: true } }

export default async function EscolherHoraPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; serviceId: string }>
  searchParams: Promise<{
    de?: string
    dia?: string
    erro?: string
    morada?: string
    lat?: string
    lng?: string
  }>
}) {
  const [{ slug, serviceId }, query] = await Promise.all([params, searchParams])
  const sql = db()

  const context = await loadBookingContext(sql, slug, serviceId)
  if (!context) notFound()
  if ('redirectTo' in context) permanentRedirect(`/${context.redirectTo}/reservar/${serviceId}`)

  const { profile, service, mode, params: effective } = context
  const totals = totalsFor(effective, mode)

  const today = civilDateOf(Date.now(), profile.timezone)
  const from: CivilDate =
    /^\d{4}-\d{2}-\d{2}$/.test(query.de ?? '') && query.de! >= today ? query.de! : today

  // RN-141: ao domicilio, os horarios dependem da morada — e preciso pedi-la primeiro,
  // porque o tempo de deslocacao entre atendimentos altera o que esta disponivel.
  if (requiresClientAddress(mode) && !query.morada) {
    return (
      <Shell profile={profile} title={service.name} step="Passo 2 de 3">
        <AddressPrompt
          slug={profile.slug}
          serviceId={service.id}
          travelRadiusKm={profile.travelRadiusKm}
          travelFeeCents={effective.travelFeeCents}
        />
      </Shell>
    )
  }

  const availability = await getSlotsFor(
    sql,
    profile.id,
    service.id,
    { from, to: addCivilDays(from, WINDOW_DAYS - 1) },
    mode,
    {
      now: Date.now(),
      clientGeo:
        query.lat && query.lng ? { lat: Number(query.lat), lng: Number(query.lng) } : null,
      clientAddressKey: query.morada ?? null,
    },
  )

  /** O sufixo da morada acompanha todas as ligacoes deste ecra (RN-141, RN-142). */
  const trail = query.morada
    ? `&morada=${encodeURIComponent(query.morada)}&lat=${query.lat}&lng=${query.lng}`
    : ''
  const base = `/${profile.slug}/reservar/${service.id}`
  const dayHref = (date: CivilDate) => `${base}?de=${from}&dia=${date}${trail}` as Route

  const firstOpen = availability.days.find((day) => day.slots.length > 0)

  /**
   * O dia pedido, ou o proximo com vagas.
   *
   * A abrir num dia ja escolhido poupa-se um toque a quem so quer marcar depressa, e a
   * maioria quer o mais cedo possivel. Isto so passou a ser aceitavel depois de os
   * atendimentos serem de hora em hora: com a grelha de quinze minutos, o dia aberto
   * despejava vinte e oito horas no ecra antes de a pessoa ter dito de que dia falava —
   * que era o problema a resolver. Com oito, cabe num relance.
   *
   * O primeiro COM VAGAS, e nao o primeiro da lista: abrir num domingo fechado seria
   * escolher por alguem, e escolher mal.
   */
  const selected: SlotsDay | undefined =
    availability.days.find((day) => day.date === query.dia) ?? firstOpen

  /**
   * A grelha do dia escolhido, com os horarios ocupados incluidos.
   *
   * Mostrar so os livres deixava buracos inexplicados: quem via 09:00 e depois 12:00 nao
   * sabia se as 10:00 estavam ocupadas ou se o dia acabava ali. Um horario apagado, com o
   * motivo a vista, responde sem obrigar ninguem a adivinhar.
   */
  const grid = selected
    ? await getDayGridFor(sql, profile.id, service.id, selected.date, mode, {
        now: Date.now(),
        clientGeo:
          query.lat && query.lng ? { lat: Number(query.lat), lng: Number(query.lng) } : null,
        clientAddressKey: query.morada ?? null,
      })
    : []

  const nextOpen = selected
    ? availability.days.find((day) => day.date > selected.date && day.slots.length > 0)
    : undefined

  return (
    <Shell profile={profile} title={service.name} step="Passo 2 de 3">
      {/* Decisao de UX 4: o preco total esta visivel muito antes do botao de confirmar. */}
      <Card className="mb-5">
        <p className="text-sm text-ink-soft">
          {formatMinutes(effective.durationMin)} ·{' '}
          <strong className="text-ink">{formatEuros(totals.totalCents)}</strong>
          {profile.bookingMode === 'approval' && ' · sujeito a confirmacao da profissional'}
        </p>
      </Card>

      {/* Decisao de UX 3: o contexto sobrevive a um SLOT_TAKEN. */}
      {query.erro === 'SLOT_TAKEN' && (
        <div className="mb-5">
          <Notice>
            Esse horario foi ocupado enquanto confirmava. Os horarios abaixo estao atualizados.
          </Notice>
        </div>
      )}
      {query.erro === 'MIN_NOTICE_VIOLATION' && (
        <div className="mb-5">
          <Notice>
            Esse horario ficou abaixo da antecedencia minima de{' '}
            {formatMinutes(profile.minNoticeMinutes)}. Escolha um mais tarde.
          </Notice>
        </div>
      )}

      {!firstOpen ? (
        <EmptyState
          title="Sem horarios neste periodo"
          reason={`Nao ha horarios livres entre ${formatDay(from)} e ${formatDay(addCivilDays(from, WINDOW_DAYS - 1))}.`}
          action={
            <Link href={`${base}?de=${addCivilDays(from, WINDOW_DAYS)}${trail}` as Route} className="text-sm font-medium text-brand underline">
              Ver as duas semanas seguintes
            </Link>
          }
        />
      ) : (
        <>
          <DayStrip
            days={availability.days}
            today={today}
            selectedDate={selected?.date ?? null}
            href={dayHref}
          />

          <section aria-live="polite">
            <h2 className="text-lg font-medium">
              {selected ? formatDayLabel(selected.date, today) : 'Escolha um dia acima'}
            </h2>

            {!selected ? (
              <p className="mt-2 text-sm text-ink-soft">
                Depois de escolher, mostramos as horas livres desse dia.
              </p>
            ) : grid.some((slot) => slot.state === 'free') ? (
              <div className="mt-4">
                <SlotGrid
                  grid={grid}
                  href={(slot) =>
                    `${base}/confirmar?inicio=${encodeURIComponent(slot.start)}${trail}` as Route
                  }
                />
              </div>
            ) : (
              // Decisao de UX 2: nunca uma lista vazia sem saida.
              <div className="mt-3 rounded-lg border border-line bg-surface-raised px-4 py-4">
                <p className="text-sm text-ink-soft">
                  {CLOSED_REASON_DETAIL[selected?.closedReason ?? 'fully_booked']}
                </p>
                {nextOpen && (
                  <Link href={dayHref(nextOpen.date)} className="mt-2 inline-block text-sm font-medium text-brand underline">
                    Ver {formatDayLabel(nextOpen.date, today).toLocaleLowerCase('pt-PT')}
                  </Link>
                )}
              </div>
            )}
          </section>
        </>
      )}

      <nav className="mt-8 flex items-center justify-between border-t border-line pt-4 text-sm">
        {from > today ? (
          <Link href={`${base}?de=${maxDate(today, addCivilDays(from, -WINDOW_DAYS))}${trail}` as Route} className="font-medium text-brand underline">
            Duas semanas antes
          </Link>
        ) : (
          <span className="text-ink-faint">
            Antecedencia minima: {formatMinutes(profile.minNoticeMinutes)}
          </span>
        )}
        <Link href={`${base}?de=${addCivilDays(from, WINDOW_DAYS)}${trail}` as Route} className="font-medium text-brand underline">
          Duas semanas depois
        </Link>
      </nav>
    </Shell>
  )
}

/** "14 de janeiro", para as mensagens de periodo vazio. */
function formatDay(date: CivilDate): string {
  return new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  )
}

function Shell({
  profile,
  title,
  step,
  children,
}: {
  profile: { slug: string; displayName: string }
  title: string
  step: string
  children: React.ReactNode
}) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      {/*
        Um passo atras explicito, e nao apenas o nome do profissional em ligacao.
        Quem esta a meio de uma reserva e quer trocar de servico nao adivinha que o
        caminho de volta e carregar no nome de quem vai atender.
      */}
      <Link
        href={`/${profile.slug}/reservar` as Route}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-brand"
      >
        <span aria-hidden="true">&larr;</span> Escolher outro servico
      </Link>
      <p className="mb-2 text-sm text-ink-faint">{profile.displayName}</p>
      <PageHeader title={title} description={step} />
      {children}
    </main>
  )
}

function maxDate(a: CivilDate, b: CivilDate): CivilDate {
  return a > b ? a : b
}
