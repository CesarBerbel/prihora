'use client'

import { useActionState, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { Route } from 'next'
import { Button, Card, ErrorState, Field, Input, Notice } from '@/ui/index'
import { missingItems, type Completeness } from '@/core/profile/completeness'
import { typeSlug } from '@/core/profile/slug'
import { publishBlockerMessages, type PublishBlockers } from '@/core/onboarding/steps'
import { checkOnboardingSlug, publishProfile, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

/**
 * Passo 9 — Publicar. O momento "aha" (§13.2, principio 1).
 *
 * A pessoa ve a sua propria pagina, com o seu nome, e um link para partilhar. Tudo o
 * resto do onboarding existe para chegar aqui, e por isso este ecra nao compete com
 * nada — nem barra de progresso, nem percentagens.
 *
 * §13.4: com completude < 70 a mensagem e sobre APARECER NAS BUSCAS, nunca sobre
 * percentagens, e deixa claro que o link direto ja funciona desde ja.
 */
export function PublicarStep({
  slug,
  displayName,
  published,
  blockers,
  completeness,
  baseUrl = 'https://prihora.pt',
  qrSvg,
}: {
  slug: string
  displayName: string
  published: boolean
  blockers: PublishBlockers
  completeness: Completeness
  baseUrl?: string
  qrSvg?: string
}) {
  const [checkResult, check, checking] = useActionState(checkOnboardingSlug, IDLE)
  const [publishResult, publish, publishing] = useActionState(publishProfile, IDLE)
  const [value, setValue] = useState(slug)

  // Normalizar o texto move o cursor para o fim, porque o navegador trata a escrita
  // programatica de `value` como substituicao total. Sem isto, corrigir uma gralha no
  // meio do link atirava o cursor para o fim a cada tecla.
  const inputRef = useRef<HTMLInputElement>(null)
  const caretRef = useRef<number | null>(null)

  useLayoutEffect(() => {
    const caret = caretRef.current
    caretRef.current = null
    if (caret !== null) inputRef.current?.setSelectionRange(caret, caret)
  })

  function handleSlugChange(event: React.ChangeEvent<HTMLInputElement>) {
    const raw = event.currentTarget.value
    const position = event.currentTarget.selectionStart ?? raw.length
    // O cursor fica onde o texto ja normalizado a sua esquerda termina. Normalizar o
    // prefixo, em vez de deslocar por diferenca de comprimento, acerta tambem quando
    // varios espacos seguidos colapsam num unico hifen.
    caretRef.current = typeSlug(raw.slice(0, position)).length
    setValue(typeSlug(raw))
  }

  const blocked = publishBlockerMessages(blockers)
  const missing = missingItems(completeness)
  const url = `${baseUrl}/${published ? slug : value}`

  if (published) {
    return (
      <div className="space-y-6 py-6 text-center">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">O teu perfil esta no ar</h1>
          <p className="mt-2 text-ink-soft">Partilha este link e comeca a receber marcacoes.</p>
        </div>

        <Card>
          <p className="font-medium break-all">{url}</p>

          {qrSvg && (
            <div
              className="mx-auto mt-4 w-44 [&>svg]:h-auto [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          )}

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              href={`/${slug}` as Route}
              className="rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-strong"
            >
              Ver o meu perfil
            </Link>
            <Link
              href="/painel"
              className="rounded-lg border border-line-strong px-5 py-2.5 text-sm font-medium hover:border-brand"
            >
              Ir para a agenda
            </Link>
          </div>
        </Card>

        {/* §13.4: falar de aparecer nas buscas, nunca de percentagens. */}
        {!completeness.listable && missing.length > 0 && (
          <Card className="text-left">
            <p className="text-sm font-medium">
              Falta{missing.length > 1 ? 'm' : ''} {missing.length} coisa
              {missing.length > 1 ? 's' : ''} para apareceres nas buscas:
            </p>
            <ul className="mt-2 space-y-1 text-sm text-ink-soft">
              {missing.map((item) => (
                <li key={item.key}>· {item.label}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-ink-faint">
              O teu link direto ja funciona desde agora — isto e so para a busca.
            </p>
            <Link
              href="/painel/perfil"
              className="mt-3 inline-block text-sm font-medium text-brand underline"
            >
              Fazer agora
            </Link>
          </Card>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6 py-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Falta um passo</h1>
        <p className="mt-2 text-ink-soft">
          Escolhe o teu link e publica. Podes melhorar tudo o resto depois.
        </p>
      </div>

      {blocked.length > 0 && (
        <ErrorState
          title="Ainda nao da para publicar"
          detail={blocked.join(' ')}
        />
      )}

      <Card>
        <form action={check} className="space-y-3">
          <Field label="O teu link" hint={`Fica ${baseUrl}/${value || 'o-teu-nome'}`}>
            <Input
              ref={inputRef}
              name="slug"
              value={value}
              onChange={handleSlugChange}
              // O texto ja so pode conter caracteres validos; o padrao continua a
              // barrar o que a normalizacao nao resolve — comecar ou acabar em hifen.
              pattern="[a-z0-9][a-z0-9-]{1,58}[a-z0-9]"
              maxLength={60}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
            />
          </Field>
          <Button type="submit" variant="secondary" disabled={checking} className="w-full">
            {checking ? 'A verificar…' : 'Verificar se esta livre'}
          </Button>
          {checkResult.message && !checkResult.ok && <ErrorState title={checkResult.message} />}
          {checkResult.message && checkResult.ok && <Notice>{checkResult.message}</Notice>}
        </form>
      </Card>

      <form action={publish}>
        <input type="hidden" name="slug" value={value} />
        {publishResult.message && !publishResult.ok && <ErrorState title={publishResult.message} />}
        <Button type="submit" disabled={publishing || blocked.length > 0} className="mt-3 w-full">
          {publishing ? 'A publicar…' : `Publicar o perfil de ${displayName}`}
        </Button>
      </form>
    </div>
  )
}
