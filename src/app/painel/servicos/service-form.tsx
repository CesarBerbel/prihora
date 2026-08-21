'use client'

import { Button, Field, Input, Select } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { createService, toggleService } from '../actions'

export function ServiceForm() {
  return (
    <ActionForm action={createService} className="space-y-4">
      {({ pending }) => (
        <>
          <Field label="Nome">
            <Input name="nome" required maxLength={120} placeholder="Manicure em gel" />
          </Field>

          <Field label="Duracao (minutos)" hint="Entre 5 minutos e 8 horas, em multiplos de 5.">
            <Input name="duracao" type="number" min={5} max={480} step={5} defaultValue={60} required />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo de preco">
              <Select name="tipo_preco" defaultValue="fixed">
                <option value="fixed">Valor exato</option>
                <option value="from">Desde</option>
                <option value="on_request">A combinar</option>
              </Select>
            </Field>
            <Field label="Preco (EUR)">
              <Input name="preco" type="number" min={0} step="0.01" placeholder="28.00" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Preparacao antes (min)" hint="Deixe vazio para herdar.">
              <Input name="buffer_antes" type="number" min={0} max={120} step={5} />
            </Field>
            <Field label="Limpeza depois (min)">
              <Input name="buffer_depois" type="number" min={0} max={120} step={5} />
            </Field>
          </div>

          <fieldset>
            <legend className="mb-1 block text-sm font-medium">Onde atende</legend>
            <div className="space-y-1 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="modalidades" value="at_venue" defaultChecked />
                No estudio
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="modalidades" value="at_professional_home" />
                Em sua casa
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="modalidades" value="at_client_home" />
                Ao domicilio da cliente
              </label>
            </div>
          </fieldset>

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A criar…' : 'Criar servico'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}

export function ServiceToggle({ id, active }: { id: string; active: boolean }) {
  return (
    <ActionForm action={toggleService} successTone="silent">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" variant="secondary" disabled={pending}>
            {active ? 'Desativar' : 'Ativar'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
