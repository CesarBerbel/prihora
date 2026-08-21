'use client'

import { useActionState, useState } from 'react'
import { Button, ErrorState, Field, Input, Textarea } from '@/ui/index'
import { skipPerfil, submitPerfil, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

/**
 * Passo 6 — Perfil. Saltavel.
 *
 * §13.13: exigir fotografia e o passo com maior abandono em telemovel. Fica saltavel e
 * relembrado depois. As sugestoes de apresentacao sao editaveis e nao afirmam nada que
 * nao se saiba — afirmacoes quantificadas so entram com dados reais (§13.4).
 */
export function PerfilStep({
  headline,
  bio,
  avatarUrl,
  suggestions,
}: {
  headline: string
  bio: string
  avatarUrl: string
  suggestions: string[]
}) {
  const [result, submit, pending] = useActionState(submitPerfil, IDLE)
  const [text, setText] = useState(bio)

  return (
    <div className="space-y-6">
      <form action={submit} className="space-y-5">
        <Field label="Uma linha sobre ti" hint="Aparece por baixo do teu nome.">
          <Input name="headline" defaultValue={headline} maxLength={80} />
        </Field>

        <Field label="Apresentacao" hint="Escolhe uma sugestao e ajusta, ou escreve de raiz.">
          <Textarea
            name="bio"
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            rows={4}
            maxLength={500}
          />
        </Field>

        <ul className="space-y-2">
          {suggestions.map((suggestion) => (
            <li key={suggestion}>
              <button
                type="button"
                onClick={() => setText(suggestion)}
                className="w-full rounded-lg border border-line px-3 py-2 text-left text-sm text-ink-soft transition-colors hover:border-brand hover:text-ink"
              >
                {suggestion}
              </button>
            </li>
          ))}
        </ul>

        <Field label="Foto (endereco)" hint="O carregamento de imagens chega com o portfolio.">
          <Input name="avatar" type="url" defaultValue={avatarUrl} placeholder="https://…" />
        </Field>

        {result.message && !result.ok && <ErrorState title={result.message} />}

        <Button type="submit" disabled={pending} className="w-full">
          {pending ? 'A guardar…' : 'Continuar'}
        </Button>
      </form>

      <form action={skipPerfil}>
        <Button type="submit" variant="ghost" className="w-full">
          Saltar por agora
        </Button>
        <p className="mt-2 text-center text-sm text-ink-faint">
          Podes acrescentar foto e apresentacao mais tarde, no painel.
        </p>
      </form>
    </div>
  )
}
