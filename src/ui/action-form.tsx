'use client'

import { useActionState, type ReactNode } from 'react'
import { ErrorState, Notice } from './index'

export interface ActionResult {
  ok: boolean
  message?: string
}

const IDLE: ActionResult = { ok: true }

/**
 * Formulario ligado a uma server action, com o resultado sempre visivel.
 *
 * O estado pendente chega aos filhos por render prop para que cada ecra decida o que
 * desativar — um botao que nao diz que esta a trabalhar convida ao duplo clique, e o
 * duplo clique e exatamente o que a chave de idempotencia existe para apanhar.
 */
export function ActionForm({
  action,
  children,
  className,
  successTone = 'notice',
}: {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>
  children: (state: { pending: boolean; result: ActionResult }) => ReactNode
  className?: string
  successTone?: 'notice' | 'silent'
}) {
  const [result, submit, pending] = useActionState(action, IDLE)

  return (
    <form action={submit} className={className}>
      {children({ pending, result })}
      {result.message && !result.ok && <ErrorState title={result.message} />}
      {result.message && result.ok && successTone === 'notice' && <Notice>{result.message}</Notice>}
    </form>
  )
}
