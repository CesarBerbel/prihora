'use client'

import { useActionState } from 'react'
import { Button, Card, Field, Input, Notice } from '@/ui/index'
import { confirmAdminCode, sendAdminCode, type AdminLoginState } from './actions'

const INITIAL: AdminLoginState = { step: 'identify' }

export function AdminLoginForm() {
  const [identifyState, identify, identifying] = useActionState(sendAdminCode, INITIAL)
  const [codeState, confirm, confirming] = useActionState(confirmAdminCode, INITIAL)

  const step = codeState.step === 'code' && codeState.message ? 'code' : identifyState.step
  const identifier = codeState.identifier ?? identifyState.identifier ?? ''

  if (step === 'identify') {
    return (
      <Card>
        <form action={identify} className="space-y-4">
          <Field label="Email ou telemovel da conta de equipa">
            <Input
              name="identificador"
              type="text"
              inputMode="email"
              autoComplete="username"
              placeholder="equipa@prihora.pt"
              defaultValue={identifier}
              required
              autoFocus
            />
          </Field>
          {identifyState.message && <Notice>{identifyState.message}</Notice>}
          <Button type="submit" disabled={identifying} className="w-full">
            {identifying ? 'A enviar…' : 'Enviar codigo'}
          </Button>
        </form>
      </Card>
    )
  }

  return (
    <Card>
      <form action={confirm} className="space-y-4">
        <input type="hidden" name="identificador" value={identifier} />

        <Field label="Codigo de seis digitos" hint={identifyState.message}>
          <Input
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            required
            autoFocus
            className="text-center text-lg tracking-[0.4em]"
          />
        </Field>

        {identifyState.devCode && (
          <Notice>
            Ambiente de desenvolvimento: o codigo e <strong>{identifyState.devCode}</strong>.
          </Notice>
        )}
        {codeState.message && <Notice>{codeState.message}</Notice>}

        <Button type="submit" disabled={confirming} className="w-full">
          {confirming ? 'A verificar…' : 'Entrar no backoffice'}
        </Button>
      </form>

      <form action={identify} className="mt-2">
        <input type="hidden" name="identificador" value={identifier} />
        <Button type="submit" variant="ghost" className="w-full" disabled={identifying}>
          Enviar novo codigo
        </Button>
      </form>
    </Card>
  )
}
