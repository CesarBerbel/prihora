import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { Card, PageHeader } from '@/ui/index'
import { SettingsForm } from '../horarios/hours-form'

export const metadata: Metadata = { title: 'Definicoes de marcacao' }
export const dynamic = 'force-dynamic'

/**
 * P-17 — as regras de marcacao.
 *
 * Estavam numa coluna estreita dentro de "Horarios", ao lado da grelha da semana. Sao
 * duas perguntas diferentes: "quando trabalho" e "como aceito marcacoes". Quem queria
 * mudar o modo de aprovacao nao tinha razao nenhuma para procurar em Horarios, e o
 * formulario mais denso do painel vivia comprimido a um terco do ecra.
 */
export default async function DefinicoesPage() {
  const { professionalId } = await requireProfessional('/painel/definicoes')

  const [settings] = await db()<
    {
      min_notice_minutes: number
      max_advance_days: number
      slot_granularity_min: number
      booking_mode: 'auto' | 'approval'
      cancellation_window_hours: number
      cancellation_policy_text: string | null
    }[]
  >`
    SELECT min_notice_minutes, max_advance_days, slot_granularity_min, booking_mode,
           cancellation_window_hours, cancellation_policy_text
      FROM professionals WHERE id = ${professionalId}
  `

  return (
    <>
      <PageHeader
        title="Definicoes de marcacao"
        description="Definem o que e oferecido aos clientes — nunca o que ja esta marcado."
      />

      <div className="max-w-xl">
        <Card>
          <SettingsForm
            minNoticeMinutes={settings!.min_notice_minutes}
            maxAdvanceDays={settings!.max_advance_days}
            granularityMin={settings!.slot_granularity_min}
            bookingMode={settings!.booking_mode}
            cancellationWindowHours={settings!.cancellation_window_hours}
            cancellationPolicyText={settings!.cancellation_policy_text ?? ''}
          />
        </Card>

        <p className="mt-4 text-sm text-ink-soft">
          Alterar estas regras nao mexe em marcacoes existentes: cada uma guarda a politica
          que estava em vigor quando foi feita.{' '}
          <Link href="/painel/horarios" className="font-medium text-brand underline">
            O horario da semana define-se noutro sitio
          </Link>
          .
        </p>
      </div>
    </>
  )
}
