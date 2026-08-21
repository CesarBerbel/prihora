import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listClients, listServices, professionalTimezone } from '@/server/agenda/queries'
import { civilDateOf } from '@/core/time/zone'
import { Card, EmptyState, PageHeader } from '@/ui/index'
import { ManualBookingForm } from '../../manual-booking-form'

export const metadata: Metadata = { title: 'Nova marcacao' }
export const dynamic = 'force-dynamic'

/**
 * P-05 — nova marcacao manual.
 *
 * Saiu da barra lateral da agenda. Ali tinha um terco da largura para pedir servico,
 * cliente, data, hora e notas, e estava ao lado da lista do dia — que e onde a pessoa
 * esta a olhar quando quer VER, e nao quando quer ESCREVER.
 *
 * RN-071: uma marcacao lancada a mao ocupa a agenda como qualquer outra, e por isso
 * conta para os horarios que os clientes veem. Nao e um registo a parte.
 */
export default async function NovaMarcacaoPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string }>
}) {
  const { professionalId } = await requireProfessional('/painel/agenda/nova')
  const sql = db()
  const query = await searchParams

  const [timezone, services, clients] = await Promise.all([
    professionalTimezone(sql, professionalId),
    listServices(sql, professionalId),
    listClients(sql, professionalId),
  ])

  const today = civilDateOf(Date.now(), timezone)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(query.dia ?? '') ? query.dia! : today

  return (
    <>
      <PageHeader
        title="Nova marcacao"
        description="Criada por si. Se a cliente ainda nao existir, escreva o nome e fica na sua base."
        action={
          <Link
            href={`/painel/agenda?dia=${date}` as Route}
            className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
          >
            Voltar a agenda
          </Link>
        }
      />

      {services.filter((s) => s.active).length === 0 ? (
        <EmptyState
          title="Ainda nao ha servicos"
          reason="Uma marcacao precisa de saber o que vai ser feito e quanto tempo demora."
          action={
            <Link href="/painel/servicos/novo" className="text-sm font-medium text-brand underline">
              Criar o primeiro servico
            </Link>
          }
        />
      ) : (
        <div className="max-w-xl">
          <Card>
            <ManualBookingForm date={date} services={services} clients={clients} />
          </Card>

          <p className="mt-4 text-sm text-ink-soft">
            Marcacoes lancadas a mao ocupam a agenda como as outras: o horario deixa de ser
            oferecido aos clientes no momento em que grava.
          </p>
        </div>
      )}
    </>
  )
}
