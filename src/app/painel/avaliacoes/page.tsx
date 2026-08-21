/**
 * P8 — Avaliacoes (E-10).
 *
 * O profissional responde uma vez e pode contestar, mas nao pode eliminar (RN-104,
 * RN-106). Uma plataforma onde o avaliado apaga o que nao gosta nao tem avaliacoes,
 * tem publicidade.
 */
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { ratingBreakdown } from '@/server/reviews/reviews'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'
import { ReviewActions } from './forms'

export const metadata: Metadata = { title: 'Avaliacoes' }
export const dynamic = 'force-dynamic'

const CRITERION_LABELS: Record<string, string> = {
  quality: 'Qualidade',
  service: 'Atendimento',
  punctuality: 'Pontualidade',
  ambience: 'Ambiente',
  result: 'Resultado',
}

const STATUS: Record<string, { label: string; tone: 'positive' | 'warn' | 'neutral' }> = {
  published: { label: 'Publicada', tone: 'positive' },
  pending_moderation: { label: 'Em moderacao', tone: 'warn' },
  hidden: { label: 'Oculta', tone: 'neutral' },
}

export default async function AvaliacoesPage() {
  const { professionalId } = await requireProfessional('/painel/avaliacoes')
  const sql = db()

  const [reviews, breakdown, aggregate] = await Promise.all([
    sql<
      {
        id: string
        overall: string
        comment: string | null
        reply_text: string | null
        status: string
        created_at: Date
        client_name: string | null
        code: string
      }[]
    >`
      SELECT r.id, r.overall, r.comment, r.reply_text, r.status::text AS status,
             r.created_at, cr.name AS client_name, a.code
        FROM reviews r
        JOIN appointments a ON a.id = r.appointment_id
        JOIN client_records cr ON cr.id = a.client_record_id
       WHERE r.professional_id = ${professionalId}
       ORDER BY r.created_at DESC LIMIT 100
    `,
    ratingBreakdown(sql, professionalId),
    sql<{ rating_avg: string | null; rating_count: number }[]>`
      SELECT rating_avg, rating_count FROM professionals WHERE id = ${professionalId}
    `,
  ])

  const count = aggregate[0]?.rating_count ?? 0
  const average = aggregate[0]?.rating_avg

  return (
    <>
      <PageHeader
        title="Avaliacoes"
        description="So avalia quem teve um atendimento consigo. Pode responder uma vez a cada uma."
      />

      {count > 0 && (
        <Card className="mb-6">
          <div className="flex flex-wrap items-baseline gap-4">
            <p className="text-3xl font-semibold tabular-nums">
              {average ? Number(average).toFixed(1) : '—'}
            </p>
            <p className="text-sm text-ink-soft">
              {count} avaliacao(oes)
              {/* RN-105: abaixo de tres, o perfil publico ainda nao mostra a nota. */}
              {count < 3 && ' · a nota so aparece no perfil a partir de tres'}
            </p>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            {Object.entries(breakdown)
              .filter(([, value]) => value !== null)
              .map(([key, value]) => (
                <div key={key}>
                  <dt className="text-xs text-ink-faint">{CRITERION_LABELS[key] ?? key}</dt>
                  <dd className="font-medium tabular-nums">{value!.toFixed(1)}</dd>
                </div>
              ))}
          </dl>
        </Card>
      )}

      {reviews.length === 0 ? (
        <EmptyState
          title="Ainda sem avaliacoes"
          reason="A cliente e convidada a avaliar uma hora depois do atendimento concluido."
        />
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <li key={review.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {review.client_name ?? 'Cliente'}
                      <span className="tabular-nums text-ink-soft">
                        {Number(review.overall).toFixed(1)}
                      </span>
                      <Badge tone={STATUS[review.status]?.tone ?? 'neutral'}>
                        {STATUS[review.status]?.label ?? review.status}
                      </Badge>
                    </p>
                    <p className="mt-1 text-xs text-ink-faint">
                      {review.code} · {review.created_at.toLocaleDateString('pt-PT')}
                    </p>

                    {review.comment && <p className="mt-2 text-sm text-ink-soft">{review.comment}</p>}

                    {review.reply_text && (
                      <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
                        <strong>A sua resposta:</strong> {review.reply_text}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4">
                  <ReviewActions id={review.id} hasReply={Boolean(review.reply_text)} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
