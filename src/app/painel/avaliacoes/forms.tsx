'use client'

import { useState } from 'react'
import { Button, Field, Textarea } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { replyReview, reportReview } from './actions'

export function ReviewActions({ id, hasReply }: { id: string; hasReply: boolean }) {
  const [mode, setMode] = useState<'reply' | 'report' | null>(null)

  if (!mode) {
    return (
      <div className="flex flex-wrap gap-2">
        {!hasReply && (
          <Button type="button" variant="secondary" onClick={() => setMode('reply')}>
            Responder
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={() => setMode('report')}>
          Contestar
        </Button>
      </div>
    )
  }

  return (
    <ActionForm action={mode === 'reply' ? replyReview : reportReview} className="space-y-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />

          {mode === 'reply' ? (
            <Field label="A sua resposta" hint="Fica publica no seu perfil. So pode responder uma vez.">
              <Textarea name="resposta" required rows={3} maxLength={1000} autoFocus />
            </Field>
          ) : (
            <Field
              label="Porque contesta"
              hint="A equipa analisa. A avaliacao mantem-se visivel enquanto isso."
            >
              <Textarea name="motivo" required rows={3} minLength={10} maxLength={1000} autoFocus />
            </Field>
          )}

          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? 'A enviar…' : 'Enviar'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMode(null)}>
              Cancelar
            </Button>
          </div>
        </>
      )}
    </ActionForm>
  )
}
