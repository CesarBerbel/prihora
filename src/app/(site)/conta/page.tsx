/**
 * C-14 — A minha conta e privacidade (doc 03, M4.9 · doc 09 §9.5).
 *
 * Reune os direitos do titular num sitio so: ver o que e tratado e com que base,
 * escolher por finalidade, exportar e eliminar. Os tratamentos que NAO dependem de
 * consentimento aparecem tambem — para que a ausencia de um interruptor seja uma
 * explicacao e nao um esquecimento.
 */
import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { loadConsents } from '@/server/privacy/consents'
import {
  CONSENT_PURPOSES,
  CONTRACTUAL_PROCESSING,
  DELETION_OUTCOMES,
  POLICY_VERSION,
  RETENTION_RULES,
} from '@/core/privacy/policy'
import { Badge, Card, PageHeader } from '@/ui/index'
import { ConsentToggle, DeleteAccountForm, ExportButton } from './forms'

export const metadata: Metadata = { title: 'A minha conta', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function ContaPage() {
  const user = await requireUser('/conta')
  const sql = db()

  const [consents, requests] = await Promise.all([
    loadConsents(sql, user.id),
    sql<{ kind: string; status: string; created_at: Date; completed_at: Date | null }[]>`
      SELECT kind::text AS kind, status::text AS status, created_at, completed_at
        FROM data_requests WHERE user_id = ${user.id}
       ORDER BY created_at DESC LIMIT 10
    `,
  ])

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <PageHeader
        title="A minha conta"
        description={[user.email, user.phone].filter(Boolean).join(' · ')}
      />

      <nav className="mb-8 flex flex-wrap gap-3 text-sm">
        <Link href="/marcacoes" className="text-brand underline">
          As minhas marcacoes
        </Link>
        {user.professionalId && (
          <Link href="/painel" className="text-brand underline">
            Painel profissional
          </Link>
        )}
      </nav>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
          O que fazemos com os seus dados
        </h2>

        <Card>
          <p className="mb-4 text-sm text-ink-soft">
            Isto acontece porque contratou o servico, e nao depende de autorizacao. Nao pode
            ser desligado sem deixar de usar a plataforma.
          </p>
          <ul className="space-y-2 text-sm">
            {CONTRACTUAL_PROCESSING.map((item) => (
              <li key={item.label} className="flex flex-wrap items-baseline justify-between gap-2">
                <span>{item.label}</span>
                <span className="text-xs text-ink-faint">{item.basis}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
          O que so acontece se autorizar
        </h2>

        <div className="space-y-3">
          {CONSENT_PURPOSES.map((definition) => {
            const state = consents.find((c) => c.purpose === definition.purpose)!
            return (
              <Card key={definition.purpose}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {definition.label}
                      {/* Nao se pede autorizacao para o que ainda nao existe. */}
                      {!definition.active && <Badge tone="neutral">Ainda nao usado</Badge>}
                    </p>
                    <p className="mt-1 text-sm text-ink-soft">{definition.description}</p>
                    {definition.costOfRefusal && (
                      <p className="mt-1 text-xs text-ink-faint">{definition.costOfRefusal}</p>
                    )}
                    {state.grantedAt && state.granted && (
                      <p className="mt-1 text-xs text-ink-faint">
                        Autorizado em {state.grantedAt.toLocaleDateString('pt-PT')}
                      </p>
                    )}
                  </div>

                  <ConsentToggle purpose={definition.purpose} granted={state.granted} />
                </div>
              </Card>
            )
          })}
        </div>

        <p className="mt-3 text-xs text-ink-faint">Versao da politica: {POLICY_VERSION}</p>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
          Levar os seus dados
        </h2>

        <Card>
          <p className="mb-4 text-sm text-ink-soft">
            Recebe tudo o que temos sobre si, num ficheiro que pode guardar ou levar para outro
            lado. O que os profissionais guardam nas fichas deles vai identificado em separado.
          </p>
          <ExportButton />
        </Card>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
          Quanto tempo guardamos
        </h2>

        <Card>
          <ul className="space-y-2 text-sm">
            {RETENTION_RULES.map((rule) => (
              <li key={rule.key} className="flex flex-wrap items-baseline justify-between gap-2">
                <span>{rule.label}</span>
                <span className="text-xs text-ink-faint">
                  {rule.days >= 365 ? `${Math.round(rule.days / 365)} ano(s)` : `${rule.days} dias`} ·{' '}
                  {rule.reason}
                </span>
              </li>
            ))}
            <li className="flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-2">
              <span>Marcacoes concluidas</span>
              <span className="text-xs text-ink-faint">
                5 anos · obrigacao contabilistica do profissional
              </span>
            </li>
          </ul>
        </Card>
      </section>

      {requests.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
            Os seus pedidos
          </h2>
          <Card>
            <ul className="space-y-2 text-sm">
              {requests.map((request, index) => (
                <li key={index} className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>{request.kind === 'export' ? 'Exportacao' : 'Eliminacao'}</span>
                  <span className="text-xs text-ink-faint">
                    {request.created_at.toLocaleDateString('pt-PT')} · {request.status}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
          Eliminar a conta
        </h2>

        <Card className="border-danger/30">
          <p className="text-sm text-ink-soft">
            Os seus dados pessoais sao anonimizados. Isto e o que acontece a cada tipo de dados:
          </p>

          <ul className="mt-3 space-y-2 text-sm">
            {DELETION_OUTCOMES.map((outcome) => (
              <li key={outcome.label}>
                <span className="font-medium">{outcome.label}</span>{' '}
                <Badge
                  tone={
                    outcome.outcome === 'eliminado'
                      ? 'neutral'
                      : outcome.outcome === 'conservado'
                        ? 'warn'
                        : 'brand'
                  }
                >
                  {outcome.outcome}
                </Badge>
                <span className="block text-xs text-ink-faint">{outcome.detail}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 border-t border-line pt-4">
            <DeleteAccountForm />
          </div>
        </Card>
      </section>
    </main>
  )
}
