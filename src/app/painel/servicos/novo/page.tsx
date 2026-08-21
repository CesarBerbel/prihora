import Link from 'next/link'
import type { Metadata } from 'next'
import { requireProfessional } from '@/server/auth/current'
import { Card, PageHeader } from '@/ui/index'
import { ServiceForm } from '../service-form'

export const metadata: Metadata = { title: 'Novo servico' }
export const dynamic = 'force-dynamic'

/**
 * Novo servico, em ecra proprio.
 *
 * Estava no fim da lista de servicos, a competir com ela: quem ia consultar precos via um
 * formulario vazio, e quem ia criar tinha de percorrer a lista toda para chegar la.
 */
export default async function NovoServicoPage() {
  await requireProfessional('/painel/servicos/novo')

  return (
    <>
      <PageHeader
        title="Novo servico"
        description="Preco e duracao ficam publicos. O intervalo de limpeza e so seu, mas conta para a agenda."
        action={
          <Link
            href="/painel/servicos"
            className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
          >
            Voltar aos servicos
          </Link>
        }
      />

      <div className="max-w-xl">
        <Card>
          <ServiceForm />
        </Card>
      </div>
    </>
  )
}
