/**
 * C-08 e C-10 — Marcacao criada e detalhe da marcacao (doc 06, 6.1).
 *
 * O mesmo ecra serve os dois momentos: logo apos criar mostra a confirmacao e o
 * ficheiro de calendario; depois disso e a pagina de referencia da marcacao, com a
 * politica e as accoes que ainda fazem sentido.
 */
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { cancellationTerms, loadClientAppointment } from '@/server/booking/client-queries'
import { formatLongDateTime } from '@/server/notifications/format'
import { Badge, Card, Notice, PageHeader, formatEuros, formatMinutes } from '@/ui/index'
import { STATUS_LABEL } from '../status'
import { CancelForm } from './cancel-form'

export const metadata: Metadata = { title: 'Marcacao', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function MarcacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>
  searchParams: Promise<{ novo?: string; remarcada?: string; avaliada?: string }>
}) {
  const [{ code }, query] = await Promise.all([params, searchParams])
  const user = await requireUser(`/marcacoes/${code}`)

  const appointment = await loadClientAppointment(db(), user.id, decodeURIComponent(code))
  if (!appointment) notFound()

  const terms = cancellationTerms(appointment)
  const status = STATUS_LABEL[appointment.status] ?? {
    label: appointment.status,
    tone: 'neutral' as const,
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <p className="mb-2 text-sm">
        <Link href="/marcacoes" className="text-brand underline">
          As minhas marcacoes
        </Link>
      </p>

      <PageHeader
        title={
          query.novo === '1'
            ? appointment.status === 'requested'
              ? 'Pedido enviado'
              : 'Marcacao confirmada'
            : appointment.serviceName
        }
        description={`${appointment.professionalName} · ${appointment.code}`}
        action={<Badge tone={status.tone}>{status.label}</Badge>}
      />

      {query.avaliada === '1' && (
        <div className="mb-5">
          <Notice>Obrigado pela avaliacao. Se escreveu um comentario, fica publico apos moderacao.</Notice>
        </div>
      )}

      {query.remarcada === '1' && (
        <div className="mb-5">
          <Notice>Marcacao remarcada. A profissional foi notificada.</Notice>
        </div>
      )}

      {/* C-08, modo aprovacao: o prazo de resposta tem de estar visivel (RN-063). */}
      {appointment.status === 'requested' && appointment.approvalDeadlineAt && (
        <div className="mb-5">
          <Notice>
            O horario esta reservado enquanto {appointment.professionalName} responde. Se nao
            houver resposta ate{' '}
            {formatLongDateTime(appointment.approvalDeadlineAt, appointment.timezone)}, o pedido
            expira e o horario volta a ficar livre.
          </Notice>
        </div>
      )}

      <Card>
        <dl className="space-y-3 text-sm">
          <Row label="Servico" value={appointment.serviceName} />
          <Row
            label="Quando"
            value={formatLongDateTime(appointment.startsAt, appointment.timezone)}
          />
          <Row label="Duracao" value={formatMinutes(appointment.durationMin)} />
          {appointment.locationLine && <Row label="Onde" value={appointment.locationLine} />}
          <Row label="Preco" value={formatEuros(appointment.priceCents)} />
          {appointment.travelFeeCents > 0 && (
            <Row label="Deslocacao" value={formatEuros(appointment.travelFeeCents)} />
          )}
          <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatEuros(appointment.totalCents)}</dd>
          </div>
        </dl>

        {appointment.notesClient && (
          <p className="mt-4 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
            A sua nota: {appointment.notesClient}
          </p>
        )}

        {appointment.cancellationReason && (
          <p className="mt-4 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
            Motivo: {appointment.cancellationReason}
          </p>
        )}
      </Card>

      {/* M4.8: adicionar ao calendario. */}
      {['requested', 'confirmed', 'in_progress'].includes(appointment.status) && (
        <p className="mt-4 text-sm">
          <a
            href={`/marcacoes/${appointment.code}/calendario`}
            className="font-medium text-brand underline"
          >
            Adicionar ao calendario (.ics)
          </a>
        </p>
      )}

      <Card className="mt-4">
        <h2 className="text-sm font-semibold">Politica de cancelamento</h2>
        <p className="mt-2 text-sm text-ink-soft">
          Cancelamento livre ate {appointment.cancellationWindowHours} horas antes.
        </p>
        {appointment.cancellationPolicyText && (
          <p className="mt-2 text-sm whitespace-pre-line text-ink-soft">
            {appointment.cancellationPolicyText}
          </p>
        )}
      </Card>

      {(terms.canCancel || terms.canReschedule) && (
        <div className="mt-6 space-y-4">
          {terms.canReschedule && (
            <Link
              href={`/marcacoes/${appointment.code}/alterar` as Route}
              className="inline-block rounded-lg border border-line-strong px-5 py-2.5 text-sm font-medium hover:border-brand"
            >
              Remarcar
            </Link>
          )}
          {!terms.canReschedule && appointment.rescheduleCount >= 2 && (
            <p className="text-sm text-ink-faint">
              Ja remarcou esta marcacao duas vezes. Para mudar de novo, cancele e crie uma nova.
            </p>
          )}

          {terms.canCancel && (
            <CancelForm
              code={appointment.code}
              withinFreeWindow={terms.withinFreeWindow}
              hoursUntilStart={Math.round(terms.hoursUntilStart)}
              freeWindowHours={appointment.cancellationWindowHours}
            />
          )}
        </div>
      )}

      {appointment.status === 'completed' && (
        <p className="mt-6 text-sm">
          {/* US-072: a avaliacao abre 1 h depois e fecha aos 30 dias (RN-101). */}
          <Link
            href={`/marcacoes/${appointment.code}/avaliar` as Route}
            className="font-medium text-brand underline"
          >
            Avaliar este atendimento
          </Link>
        </p>
      )}

      {appointment.status === 'completed' && appointment.serviceId && (
        <p className="mt-6 text-sm">
          {/* M4.6 e US-032: a nova marcacao fica com origem "repeat". */}
          <Link
            href={`/${appointment.professionalSlug}/reservar/${appointment.serviceId}` as Route}
            className="font-medium text-brand underline"
          >
            Agendar novamente
          </Link>
        </p>
      )}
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
