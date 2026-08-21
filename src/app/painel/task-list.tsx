import Link from 'next/link'
import type { Route } from 'next'
import type { ActivationTask } from '@/core/onboarding/tasks'
import { Card } from '@/ui/index'

/**
 * §13.8 — "Para receberes mais marcacoes".
 *
 * Tarefas com o beneficio explicito, ordenadas por impacto. Nunca uma percentagem:
 * §13.13 recusa "perfil 55% completo" porque mede o esforco da pessoa, nao o beneficio.
 */
export function TaskList({ tasks }: { tasks: ActivationTask[] }) {
  const pending = tasks.filter((task) => !task.done)
  if (pending.length === 0) return null

  return (
    <Card className="mb-6">
      <h2 className="text-sm font-semibold">Para receberes mais marcacoes</h2>

      <ul className="mt-3 space-y-2">
        {tasks.map((task) => (
          <li key={task.key} className="flex items-start gap-2.5 text-sm">
            <span
              aria-hidden
              className={
                'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border text-[10px] ' +
                (task.done ? 'border-positive bg-positive text-white' : 'border-line-strong')
              }
            >
              {task.done ? '✓' : ''}
            </span>

            <span className="min-w-0">
              {task.done ? (
                <span className="text-ink-faint line-through">{task.label}</span>
              ) : (
                <Link href={task.href as Route} className="font-medium underline decoration-line-strong underline-offset-2">
                  {task.label}
                </Link>
              )}
              {!task.done && task.benefit && (
                <span className="block text-xs text-ink-faint">{task.benefit}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
