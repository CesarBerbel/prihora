'use client'

import { Button, Field, Input } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { addTimeOff } from '../actions'

/**
 * Ferias e folgas: dias inteiros.
 *
 * O ultimo dia esta incluido, e o rotulo di-lo. Sem isso, metade das pessoas marca
 * ate ao dia seguinte por seguranca e a outra metade descobre no proprio dia que a
 * agenda continuou a oferecer horas.
 */
export function TimeOffForm({ date }: { date: string }) {
  return (
    <ActionForm action={addTimeOff} className="space-y-4">
      {({ pending }) => (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Do dia">
              <Input name="inicio" type="date" defaultValue={date} required />
            </Field>
            <Field label="Ate ao dia" hint="Inclusive.">
              <Input name="fim" type="date" defaultValue={date} required />
            </Field>
          </div>
          <Field label="Motivo" hint="So para si.">
            <Input name="motivo" maxLength={200} placeholder="Ferias, formacao, familia" />
          </Field>
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A marcar…' : 'Marcar ausencia'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
