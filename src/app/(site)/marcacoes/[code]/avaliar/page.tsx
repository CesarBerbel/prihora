/**
 * C-13 — Avaliar atendimento (US-072, RN-100 a RN-103).
 *
 * A elegibilidade e verificada no servidor antes de mostrar o formulario: um ecra que
 * so descobre no fim que nao pode ser submetido desperdica o tempo de quem o preencheu.
 */
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { loadClientAppointment } from '@/server/booking/client-queries'
import { checkEligibility } from '@/server/reviews/reviews'
import { EmptyState, PageHeader } from '@/ui/index'
import { ReviewForm } from './form'

export const metadata: Metadata = { title: 'Avaliar', robots: { index: false } }
export const dynamic = 'force-dynamic'

const REASONS: Record<string, string> = {
  nao_concluida: 'So e possivel avaliar depois do atendimento estar concluido.',
  demasiado_cedo: 'A avaliacao abre uma hora depois do atendimento.',
  fora_de_prazo: 'O prazo de 30 dias para avaliar ja passou.',
  ja_avaliada: 'Ja avaliou este atendimento. Cada marcacao tem uma avaliacao.',
  nao_e_sua: 'Marcacao nao encontrada.',
  no_show: 'Uma falta nao da direito a avaliacao.',
}

export default async function AvaliarPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const user = await requireUser(`/marcacoes/${code}/avaliar`)

  const sql = db()
  const appointment = await loadClientAppointment(sql, user.id, decodeURIComponent(code))
  if (!appointment) notFound()

  const eligibility = await checkEligibility(sql, appointment.id, user.id)

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <p className="mb-2 text-sm">
        <Link href={`/marcacoes/${appointment.code}` as Route} className="text-brand underline">
          Voltar a marcacao
        </Link>
      </p>

      <PageHeader
        title="Como correu?"
        description={`${appointment.serviceName} com ${appointment.professionalName}`}
      />

      {!eligibility.eligible ? (
        <EmptyState
          title="Nao e possivel avaliar"
          reason={REASONS[eligibility.reason ?? ''] ?? 'Esta marcacao nao pode ser avaliada.'}
        />
      ) : (
        <ReviewForm code={appointment.code} showAmbience={appointment.mode === 'at_venue'} />
      )}
    </main>
  )
}
