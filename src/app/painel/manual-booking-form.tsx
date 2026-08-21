'use client'

import { useState } from 'react'
import { Button, Field, Input, Select, Textarea, formatMinutes } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { createManualBooking } from './actions'

interface ServiceOption {
  id: string
  name: string
  durationMin: number
  active: boolean
}

interface ClientOption {
  id: string
  name: string
  phone: string | null
}

export function ManualBookingForm({
  date,
  services,
  clients,
}: {
  date: string
  services: ServiceOption[]
  clients: ClientOption[]
}) {
  const [newClient, setNewClient] = useState(clients.length === 0)
  const active = services.filter((s) => s.active)

  if (active.length === 0) {
    return (
      <p className="text-sm text-ink-soft">
        Crie primeiro um servico: uma marcacao precisa de saber o que vai ser feito e quanto tempo demora.
      </p>
    )
  }

  return (
    <ActionForm action={createManualBooking} className="space-y-4">
      {({ pending }) => (
        <>
          <Field label="Servico">
            <Select name="servico" required>
              {active.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} · {formatMinutes(service.durationMin)}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Data">
              <Input name="data" type="date" defaultValue={date} required />
            </Field>
            <Field label="Hora">
              <Input name="hora" type="time" step={300} required />
            </Field>
          </div>

          {newClient ? (
            <div className="space-y-3">
              <Field label="Nome da cliente">
                <Input name="cliente_nome" required maxLength={120} placeholder="Marta Sousa" />
              </Field>
              <Field label="Telemovel" hint="Opcional, mas e o que permite reconhece-la depois.">
                <Input name="cliente_telefone" type="tel" maxLength={30} placeholder="+351 912 345 678" />
              </Field>
              {clients.length > 0 && (
                <Button type="button" variant="ghost" onClick={() => setNewClient(false)}>
                  Escolher cliente existente
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <Field label="Cliente">
                <Select name="cliente_id" required>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                      {client.phone ? ` · ${client.phone}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="button" variant="ghost" onClick={() => setNewClient(true)}>
                Criar cliente nova
              </Button>
            </div>
          )}

          <Field label="Notas" hint="Privadas. A cliente nunca as ve.">
            <Textarea name="notas" maxLength={1000} rows={2} />
          </Field>

          {/*
            US-061: encaixe deliberado. Apara os buffers vizinhos estritamente o
            necessario — a sobreposicao de dois atendimentos continua impossivel.
          */}
          <label className="flex items-start gap-2 text-sm text-ink-soft">
            <input type="checkbox" name="encaixe" className="mt-0.5" />
            <span>Encaixe: dispensar os intervalos de preparacao para caber neste horario.</span>
          </label>

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A criar…' : 'Criar marcacao'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
