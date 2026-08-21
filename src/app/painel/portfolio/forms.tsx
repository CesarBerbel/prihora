'use client'

import { Button, Field, Input, Select } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import {
  deletePortfolioItem,
  setCoverItem,
  updatePortfolioItem,
  uploadPortfolioItems,
} from './actions'

export function PortfolioUploader() {
  return (
    <ActionForm action={uploadPortfolioItems} className="space-y-4">
      {({ pending }) => (
        <>
          <Field label="Imagens" hint="JPEG, PNG, WebP ou AVIF. Ate 8 MB cada.">
            <input
              type="file"
              name="imagens"
              accept="image/jpeg,image/png,image/webp,image/avif"
              multiple
              required
              className="w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-4 file:py-2 file:text-sm file:font-medium file:text-white"
            />
          </Field>
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A carregar…' : 'Carregar'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}

export function PortfolioItemForm({
  id,
  title,
  serviceId,
  isCover,
  services,
}: {
  id: string
  title: string
  serviceId: string | null
  isCover: boolean
  services: { id: string; name: string }[]
}) {
  return (
    <div className="space-y-2">
      <ActionForm action={updatePortfolioItem} className="space-y-2" successTone="silent">
        {({ pending }) => (
          <>
            <input type="hidden" name="id" value={id} />
            <Input name="titulo" defaultValue={title} placeholder="Titulo (opcional)" maxLength={120} />
            <Select name="servico" defaultValue={serviceId ?? ''}>
              <option value="">Sem servico associado</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" disabled={pending} className="w-full">
              Guardar
            </Button>
          </>
        )}
      </ActionForm>

      <div className="flex gap-2">
        {!isCover && (
          <ActionForm action={setCoverItem} successTone="silent">
            {({ pending }) => (
              <>
                <input type="hidden" name="id" value={id} />
                <Button type="submit" variant="ghost" disabled={pending}>
                  Usar como capa
                </Button>
              </>
            )}
          </ActionForm>
        )}
        <ActionForm action={deletePortfolioItem} successTone="silent">
          {({ pending }) => (
            <>
              <input type="hidden" name="id" value={id} />
              <Button type="submit" variant="ghost" disabled={pending}>
                Remover
              </Button>
            </>
          )}
        </ActionForm>
      </div>
    </div>
  )
}
