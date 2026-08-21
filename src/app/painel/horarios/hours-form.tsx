'use client'

import { Button, Field, Input, Select, Textarea } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { addWorkingHour, removeWorkingHour, updateSettings } from '../actions'

const WEEKDAYS = ['Domingo', 'Segunda', 'Terca', 'Quarta', 'Quinta', 'Sexta', 'Sabado']

export function WorkingHourForm() {
  return (
    <ActionForm action={addWorkingHour} className="space-y-4">
      {({ pending }) => (
        <>
          <Field label="Dia da semana">
            <Select name="dia" defaultValue="1">
              {WEEKDAYS.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Abre">
              <Input name="inicio" type="time" step={300} defaultValue="09:00" required />
            </Field>
            <Field label="Fecha" hint="Antes da abertura = turno noturno.">
              <Input name="fim" type="time" step={300} defaultValue="19:00" required />
            </Field>
          </div>

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A guardar…' : 'Adicionar'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}

export function WorkingHourRemove({ id }: { id: string }) {
  return (
    <ActionForm action={removeWorkingHour} successTone="silent">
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

export function SettingsForm({
  minNoticeMinutes,
  maxAdvanceDays,
  granularityMin,
  bookingMode,
  cancellationWindowHours,
  cancellationPolicyText,
}: {
  minNoticeMinutes: number
  maxAdvanceDays: number
  granularityMin: number
  bookingMode: 'auto' | 'approval'
  cancellationWindowHours: number
  cancellationPolicyText: string
}) {
  return (
    <ActionForm action={updateSettings} className="space-y-4">
      {({ pending }) => (
        <>
          <Field
            label="Antecedencia minima (minutos)"
            hint="Sao 14:00 e exige 120? O primeiro horario oferecido e as 16:00."
          >
            <Input
              name="antecedencia"
              type="number"
              min={0}
              max={43200}
              step={15}
              defaultValue={minNoticeMinutes}
              required
            />
          </Field>

          <Field label="Janela maxima (dias)" hint="Ate quando as clientes podem marcar.">
            <Input name="janela" type="number" min={1} max={365} defaultValue={maxAdvanceDays} required />
          </Field>

          <Field label="Grelha de horarios" hint="De quanto em quanto tempo comecam os atendimentos.">
            <Select name="grelha" defaultValue={String(granularityMin)}>
              <option value="15">15 minutos</option>
              <option value="30">30 minutos</option>
              <option value="60">1 hora</option>
            </Select>
          </Field>

          <Field label="Como aceita marcacoes">
            <Select name="modo" defaultValue={bookingMode}>
              <option value="auto">Confirmacao automatica</option>
              <option value="approval">Preciso de aprovar</option>
            </Select>
          </Field>

          {/* RN-080: a politica e exibida antes da confirmacao e guardada no snapshot. */}
          <Field
            label="Cancelamento livre ate (horas antes)"
            hint="Depois disso a cliente ainda pode cancelar, mas fica registado como tardio."
          >
            <Input
              name="janela_cancelamento"
              type="number"
              min={0}
              max={168}
              defaultValue={cancellationWindowHours}
              required
            />
          </Field>

          <Field label="Politica em palavras" hint="Aparece no perfil publico e fica guardada em cada marcacao.">
            <Textarea
              name="politica"
              rows={3}
              maxLength={1000}
              defaultValue={cancellationPolicyText}
              placeholder="Cancelamentos com menos de 12 horas contam para o historico. Atrasos acima de 15 minutos podem encurtar o atendimento."
            />
          </Field>

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A guardar…' : 'Guardar'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
