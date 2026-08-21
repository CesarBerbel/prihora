import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listWorkingHours } from '@/server/agenda/queries'
import { Card, EmptyState, PageHeader } from '@/ui/index'
import { WorkingHourForm, WorkingHourRemove } from './hours-form'

export const metadata: Metadata = { title: 'Horarios' }
export const dynamic = 'force-dynamic'

/** 0 = domingo, como em `working_hours.weekday`. */
const WEEKDAYS = [
  'Domingo',
  'Segunda',
  'Terca',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sabado',
] as const

export default async function HorariosPage() {
  const { professionalId } = await requireProfessional('/painel/horarios')
  const sql = db()

  const [hours, settingsRows] = await Promise.all([
    listWorkingHours(sql, professionalId),
    sql<
      {
        min_notice_minutes: number
        max_advance_days: number
        slot_granularity_min: number
        booking_mode: 'auto' | 'approval'
        cancellation_window_hours: number
        cancellation_policy_text: string | null
        timezone: string
      }[]
    >`
      SELECT min_notice_minutes, max_advance_days, slot_granularity_min, booking_mode,
             cancellation_window_hours, cancellation_policy_text, timezone
        FROM professionals WHERE id = ${professionalId}
    `,
  ])

  const settings = settingsRows[0]!

  return (
    <>
      <PageHeader
        title="Horario da semana"
        description={`Horas locais de ${settings.timezone}. Continuam certas depois da mudanca de hora.`}
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="space-y-3">
          {hours.length === 0 && (
            <EmptyState
              title="Sem horario de trabalho"
              reason="Sem horario definido nenhum dia oferece slots, e o perfil nao entra no marketplace."
            />
          )}

          {WEEKDAYS.map((label, weekday) => {
            const dayHours = hours.filter((h) => h.weekday === weekday)
            if (dayHours.length === 0) return null

            return (
              <Card key={weekday}>
                <p className="text-sm font-medium">{label}</p>
                <ul className="mt-2 space-y-1">
                  {dayHours.map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="tabular-nums">
                        {entry.startTime} – {entry.endTime}
                        {entry.endTime <= entry.startTime && (
                          <span className="ml-2 text-xs text-ink-faint">termina no dia seguinte</span>
                        )}
                      </span>
                      <WorkingHourRemove id={entry.id} />
                    </li>
                  ))}
                </ul>
              </Card>
            )
          })}
        </section>

        <aside className="space-y-6">
          <Card>
            <h2 className="text-sm font-semibold">Adicionar intervalo</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              Pode ter varios por dia: 09:00–13:00 e 14:30–19:00 deixam o almoco de fora.
            </p>
            <WorkingHourForm />
          </Card>

          <Card>
            <h2 className="text-sm font-semibold">Regras de marcacao</h2>
            <p className="mt-1 mb-3 text-sm text-ink-soft">
              Antecedencia, grelha, modo de aprovacao e politica de cancelamento.
            </p>
            <Link href="/painel/definicoes" className="text-sm font-medium text-brand underline">
              Abrir definicoes
            </Link>
          </Card>
        </aside>
      </div>
    </>
  )
}
