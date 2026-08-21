/**
 * B8 — Suporte: linha do tempo do utilizador.
 *
 * Junta marcacoes, transicoes de estado, notificacoes enviadas e accoes de suporte numa
 * ordem so. E o ecra que responde a "o que aconteceu a esta pessoa" sem obrigar quem
 * esta ao telefone a saltar entre cinco tabelas.
 */
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { loadUser, loadUserTimeline } from '@/server/admin/queries'
import { listAudit } from '@/server/admin/audit'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'
import { ImpersonateForm, UserStatusForm } from '@/app/admin/forms'

export const metadata: Metadata = { title: 'Utilizador', robots: { index: false } }
export const dynamic = 'force-dynamic'

const KIND_LABEL = {
  appointment: 'Marcacao',
  appointment_event: 'Estado',
  notification: 'Notificacao',
  audit: 'Suporte',
} as const

export default async function UtilizadorPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPage('staff')
  const { id } = await params
  const sql = db()

  const user = await loadUser(sql, id)
  if (!user) notFound()

  const [timeline, audit] = await Promise.all([
    loadUserTimeline(sql, id),
    listAudit(sql, { targetType: 'user', targetId: id, limit: 30 }),
  ])

  const isAdmin = admin.roles.includes('admin')

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/admin/utilizadores" className="text-brand underline">
          Utilizadores
        </Link>
      </p>

      <PageHeader
        title={user.name || '(sem nome)'}
        description={[user.email, user.phone].filter(Boolean).join(' · ') || 'sem contacto'}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {user.status === 'suspended' && <Badge tone="danger">Conta suspensa</Badge>}
            {user.professionalSlug && (
              <Link href={`/${user.professionalSlug}` as Route} className="text-sm text-brand underline">
                ver perfil publico
              </Link>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section>
          <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
            Linha do tempo
          </h2>
          {timeline.length === 0 ? (
            <EmptyState title="Sem atividade registada" />
          ) : (
            <ol className="space-y-2">
              {timeline.map((entry, index) => (
                <li key={`${entry.kind}-${index}`}>
                  <Card className="py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm">
                        <span className="text-ink-faint">{KIND_LABEL[entry.kind]}</span>{' '}
                        <span className="font-medium">{entry.title}</span>
                        {entry.detail && <span className="text-ink-soft"> · {entry.detail}</span>}
                      </p>
                      <p className="text-xs text-ink-faint tabular-nums">
                        {entry.at.toLocaleString('pt-PT')}
                      </p>
                    </div>
                  </Card>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-6">
          {isAdmin && (
            <Card>
              <h2 className="mb-3 text-sm font-semibold">Conta</h2>
              {user.suspensionReason && (
                <p className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                  {user.suspensionReason}
                </p>
              )}
              <div className="space-y-4">
                <UserStatusForm id={user.id} status={user.status} />
                {user.status === 'active' && !user.roles.includes('admin') && (
                  <ImpersonateForm id={user.id} name={user.name || 'este utilizador'} />
                )}
              </div>
            </Card>
          )}

          <Card>
            <h2 className="mb-3 text-sm font-semibold">Accoes de suporte</h2>
            {audit.length === 0 ? (
              <p className="text-sm text-ink-faint">Nenhuma.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {audit.map((entry) => (
                  <li key={entry.id}>
                    <p className="font-medium">{entry.action}</p>
                    <p className="text-xs text-ink-faint">
                      {entry.actorName ?? 'sistema'} · {entry.createdAt.toLocaleString('pt-PT')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </>
  )
}
