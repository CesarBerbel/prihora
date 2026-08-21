import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listUpcomingTimeOff, professionalTimezone } from '@/server/agenda/queries'
import { civilDateOf, formatWallTime } from '@/core/time/zone'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'
import { BlockForm, BlockRemoveButton } from '../block-form'
import { TimeOffForm } from './time-off-form'

export const metadata: Metadata = { title: 'Ausencias e ferias' }
export const dynamic = 'force-dynamic'

const TYPE_LABEL: Record<string, { label: string; tone: 'neutral' | 'warn' | 'brand' }> = {
  block: { label: 'Bloqueio', tone: 'warn' },
  vacation: { label: 'Ferias', tone: 'brand' },
  sick: { label: 'Baixa', tone: 'neutral' },
  holiday: { label: 'Feriado', tone: 'neutral' },
}

/**
 * P-09 — o que me tira da agenda.
 *
 * Havia so o bloqueio de horas, escondido na barra lateral da agenda de um dia. Marcar
 * duas semanas de ferias custava catorze formularios, e bastava esquecer um dia para a
 * agenda continuar a oferece-lo.
 *
 * Duas unidades diferentes, dois formularios: horas dentro de um dia, e dias inteiros.
 * A lista mostra ambos, porque a pergunta de quem chega aqui e uma so.
 */
export default async function AusenciasPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string }>
}) {
  const { professionalId } = await requireProfessional('/painel/ausencias')
  const sql = db()
  const query = await searchParams

  const [timezone, entries] = await Promise.all([
    professionalTimezone(sql, professionalId),
    listUpcomingTimeOff(sql, professionalId),
  ])

  const today = civilDateOf(Date.now(), timezone)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(query.dia ?? '') ? query.dia! : today

  return (
    <>
      <PageHeader
        title="Ausencias e ferias"
        description="O que aqui estiver deixa de ser oferecido. Marcacoes ja confirmadas nao sao afetadas."
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="space-y-3">
          {entries.length === 0 ? (
            <EmptyState
              title="Nada marcado"
              reason="Nao ha bloqueios, folgas nem ferias daqui para a frente. A agenda oferece todo o seu horario de trabalho."
            />
          ) : (
            entries.map((entry) => {
              const kind = TYPE_LABEL[entry.type] ?? { label: entry.type, tone: 'neutral' as const }
              const from = civilDateOf(entry.startsAt.getTime(), timezone)
              // O fim guardado e o inicio do dia seguinte; mostra-se o ultimo dia real.
              const to = civilDateOf(entry.endsAt.getTime() - 1, timezone)
              const wholeDays = entry.type !== 'block'

              return (
                <Card key={entry.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium tabular-nums">
                        {wholeDays
                          ? from === to
                            ? formatDay(from)
                            : `${formatDay(from)} a ${formatDay(to)}`
                          : `${formatDay(from)} · ${formatWallTime(entry.startsAt.getTime(), timezone)}–${formatWallTime(entry.endsAt.getTime(), timezone)}`}
                      </p>
                      <p className="mt-1 text-sm text-ink-soft">
                        {entry.reason ?? 'Sem motivo indicado'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge tone={kind.tone}>{kind.label}</Badge>
                      <BlockRemoveButton id={entry.id} />
                    </div>
                  </div>
                </Card>
              )
            })
          )}
        </section>

        <aside className="space-y-6">
          <Card>
            <h2 className="text-sm font-semibold">Bloquear horas de um dia</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              Uma consulta, um almoco mais longo, uma formacao a tarde.
            </p>
            <BlockForm date={date} />
          </Card>

          <Card>
            <h2 className="text-sm font-semibold">Ferias ou folga</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">Dias inteiros, do primeiro ao ultimo.</p>
            <TimeOffForm date={date} />
          </Card>
        </aside>
      </div>
    </>
  )
}

function formatDay(date: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}
