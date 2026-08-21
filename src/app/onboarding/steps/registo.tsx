'use client'

import { useActionState } from 'react'
import { Button, ErrorState, Field, Input } from '@/ui/index'
import { submitRegisto, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

/**
 * Passo 1 — Registo.
 *
 * Uma frase e um campo. §13.13 recusa o ecra de boas-vindas com carrossel: toda a gente
 * salta e acrescenta 15 s de atrito.
 */
export function RegistoStep({ defaultName }: { defaultName: string }) {
  const [result, submit, pending] = useActionState(submitRegisto, IDLE)

  return (
    <form action={submit} className="space-y-5">
      <p className="text-ink-soft">
        Em poucos minutos ficas com a tua agenda online e um link para partilhar.
      </p>

      <Field label="O nome que os clientes veem" hint="Pode ser o teu nome ou o do teu espaco.">
        <Input name="nome" defaultValue={defaultName} required maxLength={120} autoFocus placeholder="Ana Ribeiro" />
      </Field>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? 'A guardar…' : 'Continuar'}
      </Button>
    </form>
  )
}
