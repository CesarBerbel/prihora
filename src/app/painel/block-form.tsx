'use client'

import { Button, Field, Input } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { addBlock, removeBlock } from './actions'

/** US-052: bloquear um horario tem de custar dois toques. */
export function BlockForm({ date }: { date: string }) {
  return (
    <ActionForm action={addBlock} className="space-y-4">
      {({ pending }) => (
        <>
          <Field label="Data">
            <Input name="data" type="date" defaultValue={date} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Das">
              <Input name="inicio" type="time" step={300} required />
            </Field>
            <Field label="Ate">
              <Input name="fim" type="time" step={300} required />
            </Field>
          </div>
          <Field label="Motivo" hint="So para si.">
            <Input name="motivo" maxLength={200} placeholder="Almoco, consulta, formacao" />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending} className="w-full">
            {pending ? 'A bloquear…' : 'Bloquear'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}

export function BlockRemoveButton({ id }: { id: string }) {
  return (
    <ActionForm action={removeBlock} successTone="silent">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" variant="ghost" disabled={pending}>
            Remover
          </Button>
        </>
      )}
    </ActionForm>
  )
}
