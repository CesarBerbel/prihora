/** B4 — Taxonomia: categorias, subcategorias e sinonimos de busca. */
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { listCategories } from '@/server/admin/queries'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'
import { CategoryForm, CategoryRow } from '@/app/admin/forms'

export const metadata: Metadata = { title: 'Categorias', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function CategoriasPage() {
  const user = await requireAdminPage('staff')
  const isAdmin = user.roles.includes('admin')
  const categories = await listCategories(db())
  const parents = categories.filter((c) => c.parentId === null)

  return (
    <>
      <PageHeader
        title="Categorias"
        description="Os sinonimos alimentam a busca por intencao. Dois niveis, no maximo."
      />

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className="space-y-3">
          {categories.length === 0 ? (
            <EmptyState title="Sem categorias" />
          ) : (
            categories.map((category) => (
              <Card key={category.id}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="font-medium">
                    {category.parentName && (
                      <span className="text-ink-faint">{category.parentName} / </span>
                    )}
                    {category.name}
                  </p>
                  <span className="text-xs text-ink-faint">/{category.slug}</span>
                  {!category.active && <Badge tone="neutral">Inativa</Badge>}
                  <span className="text-xs text-ink-faint">
                    {category.professionals} profissional(is) · {category.services} servico(s)
                  </span>
                </div>

                {isAdmin ? (
                  <CategoryRow
                    id={category.id}
                    name={category.name}
                    synonyms={category.synonyms}
                    active={category.active}
                    sortOrder={category.sortOrder}
                  />
                ) : (
                  <p className="text-sm text-ink-soft">
                    {category.synonyms.length > 0
                      ? category.synonyms.join(', ')
                      : 'sem sinonimos'}
                  </p>
                )}
              </Card>
            ))
          )}
        </section>

        {isAdmin && (
          <aside>
            <Card>
              <h2 className="mb-4 text-sm font-semibold">Nova categoria</h2>
              <CategoryForm parents={parents.map((p) => ({ id: p.id, name: p.name }))} />
            </Card>
          </aside>
        )}
      </div>
    </>
  )
}
