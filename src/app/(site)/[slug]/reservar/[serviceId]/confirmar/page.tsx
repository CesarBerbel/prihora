/**
 * C-07 — Revisao e confirmacao (doc 06, 6.1).
 *
 * O primeiro ecra do fluxo que exige conta: a identificacao acontece aqui, e nunca
 * antes (decisao de UX 1). Quem chega sem sessao e devolvido a este mesmo ponto depois
 * de entrar, com o horario escolhido intacto.
 *
 * Tudo o que o doc 06 exige estar visivel antes do botao: servico, profissional, data,
 * duracao, preco, taxa, morada e politica.
 */
import Link from 'next/link'
import { civilDateOf } from '@/core/time/zone'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import { randomUUID } from 'node:crypto'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { currentUser } from '@/server/auth/current'
import { loadBookingContext, requiresClientAddress, totalsFor } from '@/server/booking/flow'
import { formatLongDateTime, formatTime } from '@/server/notifications/format'
import { Card, EmptyState, PageHeader, formatEuros, formatMinutes } from '@/ui/index'
import { ConfirmForm } from './confirm-form'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function ConfirmarPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; serviceId: string }>
  searchParams: Promise<{ inicio?: string; morada?: string; lat?: string; lng?: string }>
}) {
  const [{ slug, serviceId }, query] = await Promise.all([params, searchParams])
  const startsAt = query.inicio ? Date.parse(query.inicio) : NaN
  if (Number.isNaN(startsAt)) notFound()

  const sql = db()
  const context = await loadBookingContext(sql, slug, serviceId)
  if (!context) notFound()
  if ('redirectTo' in context) {
    permanentRedirect(`/${context.redirectTo}/reservar/${serviceId}/confirmar?inicio=${query.inicio}`)
  }

  const { profile, service, mode, params: effective, locationLine } = context
  // RN-141: ao domicilio sem morada, volta-se a pedi-la em vez de confirmar as cegas.
  if (requiresClientAddress(mode) && !query.morada) {
    redirect(`/${profile.slug}/reservar/${service.id}` as Route)
  }

  const clientAddress = query.morada ?? null

  const totals = totalsFor(effective, mode)
  const user = await currentUser()
  const endsAt = new Date(startsAt + effective.durationMin * 60_000)

  /** O sufixo da morada, partilhado pelo regresso e pela continuacao apos entrar. */
  const addressTrail = clientAddress
    ? `&morada=${encodeURIComponent(clientAddress)}&lat=${query.lat}&lng=${query.lng}`
    : ''

  // C-06: sem sessao, o cliente entra e volta exatamente a este ecra.
  const continueTo =
    `/${profile.slug}/reservar/${service.id}/confirmar?inicio=${encodeURIComponent(query.inicio!)}` +
    addressTrail

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      {/*
        Volta ao dia que estava escolhido, e nao ao inicio da lista. Devolver alguem ao
        primeiro dia com vagas obrigava-o a reencontrar o dia que ja tinha escolhido — e
        a morada, se a reserva for ao domicilio.
      */}
      <Link
        href={`/${profile.slug}/reservar/${service.id}?dia=${civilDateOf(startsAt, profile.timezone)}${addressTrail}` as Route}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-brand"
      >
        <span aria-hidden="true">&larr;</span> Escolher outro horario
      </Link>

      <PageHeader title="Confirmar marcacao" description="Passo 3 de 3" />

      <Card>
        <dl className="space-y-3 text-sm">
          <Row label="Profissional" value={profile.displayName} />
          <Row label="Servico" value={service.name} />
          <Row label="Quando" value={formatLongDateTime(new Date(startsAt), profile.timezone)} />
          <Row
            label="Duracao"
            value={`${formatMinutes(effective.durationMin)} · termina as ${formatTime(endsAt, profile.timezone)}`}
          />
          {/* RN-142: ao domicilio, o que se mostra e a morada da cliente. */}
          {clientAddress ? (
            <Row label="Onde" value={clientAddress} />
          ) : (
            locationLine && <Row label="Onde" value={locationLine} />
          )}
          <Row label="Preco" value={formatEuros(totals.priceCents)} />
          {/* RN-031: a taxa de deslocacao e sempre exibida em separado. */}
          {totals.travelFeeCents > 0 && (
            <Row label="Deslocacao" value={formatEuros(totals.travelFeeCents)} />
          )}
          <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatEuros(totals.totalCents)}</dd>
          </div>
        </dl>
      </Card>

      {/* RN-080: a politica e exibida antes de confirmar e fica guardada no snapshot. */}
      <Card className="mt-4">
        <h2 className="text-sm font-semibold">Politica de cancelamento</h2>
        <p className="mt-2 text-sm text-ink-soft">
          Pode cancelar livremente ate {profile.cancellationWindowHours} horas antes. Depois disso
          o cancelamento continua possivel, mas fica registado como tardio.
        </p>
        {profile.cancellationPolicyText && (
          <p className="mt-2 text-sm whitespace-pre-line text-ink-soft">
            {profile.cancellationPolicyText}
          </p>
        )}
        {profile.bookingMode === 'approval' && (
          <p className="mt-3 text-sm text-ink-soft">
            Esta profissional aprova cada pedido. O horario fica reservado enquanto responde,
            e tem ate 24 horas para o fazer.
          </p>
        )}
      </Card>

      <div className="mt-6">
        {user ? (
          <ConfirmForm
            slug={profile.slug}
            serviceId={service.id}
            startsAtIso={new Date(startsAt).toISOString()}
            requestKey={randomUUID()}
            approval={profile.bookingMode === 'approval'}
            clientAddress={clientAddress}
            lat={query.lat ?? null}
            lng={query.lng ?? null}
          />
        ) : (
          <EmptyState
            title="Falta so identificar-se"
            reason="Enviamos um codigo por email ou telemovel. Nao precisa de criar password."
            action={
              <Link
                href={`/entrar?continuar=${encodeURIComponent(continueTo)}` as Route}
                className="inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-strong"
              >
                Entrar e confirmar
              </Link>
            }
          />
        )}
      </div>
    </main>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  )
}
