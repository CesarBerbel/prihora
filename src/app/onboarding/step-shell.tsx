import Link from 'next/link'
import type { Route } from 'next'
import type { StepDefinition } from '@/core/onboarding/steps'
import { VISIBLE_STEPS } from '@/core/onboarding/steps'

/**
 * Barra de progresso e titulo.
 *
 * §13.3: mostra o percurso real. Nunca "9 passos" a quem so vai fazer 8, e nunca
 * "perfil 55% completo" — isso mede o esforco da pessoa, nao o beneficio dela (§13.13).
 */
export function StepShell({
  step,
  progress,
  children,
  bare,
}: {
  step: StepDefinition
  progress: { position: number; total: number }
  children: React.ReactNode
  /** O passo 9 e o momento "aha": sem barra nem ruido a competir com ele. */
  bare?: boolean
}) {
  const previous = VISIBLE_STEPS[progress.position - 2]

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-6 py-8">
      {!bare && (
        <header className="mb-6">
          <div className="mb-4 flex items-center gap-3">
            {previous ? (
              <Link
                href={`/onboarding/${previous.slug}` as Route}
                aria-label="Passo anterior"
                className="text-sm text-ink-soft hover:text-ink"
              >
                ←
              </Link>
            ) : (
              <span className="text-sm text-ink-faint">←</span>
            )}
            <div
              className="h-1 flex-1 overflow-hidden rounded-full bg-line"
              role="img"
              aria-label={`Passo ${progress.position} de ${progress.total}`}
            >
              <div
                className="h-full bg-brand transition-all"
                style={{ width: `${(progress.position / progress.total) * 100}%` }}
              />
            </div>
            <span className="text-xs text-ink-faint tabular-nums">
              {progress.position}/{progress.total}
            </span>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight">{step.title}</h1>
        </header>
      )}

      <div className="flex-1">{children}</div>
    </main>
  )
}
