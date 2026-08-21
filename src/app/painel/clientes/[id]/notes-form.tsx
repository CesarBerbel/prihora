'use client'

import { Button, Textarea } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { saveClientNotes } from '../../actions'

export function ClientNotesForm({ id, notes }: { id: string; notes: string }) {
  return (
    <ActionForm action={saveClientNotes} className="space-y-3">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <Textarea name="notas" defaultValue={notes} rows={8} maxLength={4000} />
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A guardar…' : 'Guardar notas'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
