import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listClients } from '@/server/agenda/queries'
import { Card, EmptyState, PageHeader, formatEuros } from '@/ui/index'

export const metadata: Metadata = { title: 'Clientes' }
export const dynamic = 'force-dynamic'

export default async function ClientesPage() {
  const { professionalId } = await requireProfessional('/painel/clientes')
  const clients = await listClients(db(), professionalId)

  return (
    <>
      <PageHeader
        title="Clientes"
        description="A sua base. As notas sao privadas e nunca sao visiveis para a cliente."
      />

      {clients.length === 0 ? (
        <EmptyState
          title="Ainda sem clientes"
          reason="Cada marcacao cria automaticamente a ficha da cliente, com ou sem conta Prihora."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {clients.map((client) => {
            const stats = client.stats as Record<string, unknown>
            const total = Number(stats.total_appointments ?? 0)
            const spent = Number(stats.total_spent_cents ?? 0)

            return (
              <li key={client.id}>
                <Link href={`/painel/clientes/${client.id}`} className="block">
                  <Card className="transition-colors hover:border-brand">
                    <p className="font-medium">{client.name}</p>
                    <p className="mt-1 text-sm text-ink-soft">
                      {client.phone ?? client.email ?? 'Sem contacto'}
                    </p>
                    <p className="mt-2 text-sm text-ink-faint">
                      {total} atendimento(s) · {formatEuros(spent)}
                    </p>
                  </Card>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
