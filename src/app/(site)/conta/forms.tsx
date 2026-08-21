'use client'

import { useActionState, useState } from 'react'
import { Button, ErrorState, Field, Input, Notice } from '@/ui/index'
import { requestDeletion, requestExport, updateConsent, type AccountResult } from './actions'
import type { ConsentPurpose } from '@/core/privacy/policy'

const IDLE: AccountResult = { ok: true }

/** Oposicao e limitacao sao imediatas: um interruptor, sem passos intermedios. */
export function ConsentToggle({
  purpose,
  granted,
}: {
  purpose: ConsentPurpose
  granted: boolean
}) {
  const [result, submit, pending] = useActionState(updateConsent, IDLE)

  return (
    <form action={submit} className="shrink-0">
      <input type="hidden" name="finalidade" value={purpose} />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="aceito"
          defaultChecked={granted}
          disabled={pending}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        />
        {granted ? 'Autorizado' : 'Nao autorizado'}
      </label>
      {result.message && !result.ok && <ErrorState title={result.message} />}
    </form>
  )
}

export function ExportButton() {
  return (
    <form action={requestExport}>
      <Button type="submit" variant="secondary">
        Descarregar os meus dados
      </Button>
    </form>
  )
}

/**
 * A eliminacao e irreversivel e nao tem ecra de "desfazer".
 *
 * Por isso exige escrever a palavra: um clique acidental num botao vermelho nao pode
 * anonimizar uma conta.
 */
export function DeleteAccountForm() {
  const [confirming, setConfirming] = useState(false)
  const [result, submit, pending] = useActionState(requestDeletion, IDLE)

  if (!confirming) {
    return (
      <Button type="button" variant="danger" onClick={() => setConfirming(true)}>
        Eliminar a minha conta
      </Button>
    )
  }

  return (
    <form action={submit} className="space-y-3">
      <Notice>
        Isto nao tem volta. Se so quer deixar de receber mensagens, retire as autorizacoes
        acima em vez de eliminar a conta.
      </Notice>

      <Field label="Escreva ELIMINAR para confirmar">
        <Input name="confirmacao" required autoFocus placeholder="ELIMINAR" />
      </Field>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? 'A eliminar…' : 'Eliminar definitivamente'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
          Manter a conta
        </Button>
      </div>
    </form>
  )
}
