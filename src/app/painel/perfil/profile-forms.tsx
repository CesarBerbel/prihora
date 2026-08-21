'use client'

import { useState } from 'react'
import { Button, Field, Input, Select, Textarea } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { changeSlug, checkSlug, updateLocation, updateProfile, updateVisibility } from './actions'

export function ProfileForm({
  displayName,
  headline,
  bio,
  specialties,
  socialLinks,
}: {
  displayName: string
  headline: string
  bio: string
  specialties: string
  socialLinks: Record<string, string>
}) {
  const [bioLength, setBioLength] = useState(bio.length)

  return (
    <ActionForm action={updateProfile} className="space-y-4">
      {({ pending }) => (
        <>
          <Field label="Nome">
            <Input name="nome" defaultValue={displayName} required maxLength={120} />
          </Field>

          <Field label="Frase de apresentacao" hint="Uma linha, no maximo 80 caracteres.">
            <Input
              name="headline"
              defaultValue={headline}
              maxLength={80}
              placeholder="Cabeleireira em Alvalade, especialista em loiros"
            />
          </Field>

          <Field
            label="Sobre si"
            hint={
              // RN-110: a bio so conta para o score a partir de 80 caracteres.
              bioLength >= 80
                ? `${bioLength} caracteres.`
                : `${bioLength} de 80 caracteres — a partir dai conta para o score do perfil.`
            }
          >
            <Textarea
              name="bio"
              defaultValue={bio}
              rows={5}
              maxLength={4000}
              onChange={(event) => setBioLength(event.currentTarget.value.length)}
              placeholder="Trabalho sozinha, sem pressas, com marcacao."
            />
          </Field>

          <Field label="Especialidades" hint="Separadas por virgulas.">
            <Input name="especialidades" defaultValue={specialties} placeholder="loiros, madeixas" />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Instagram">
              <Input name="instagram" defaultValue={socialLinks.instagram ?? ''} placeholder="@ana" />
            </Field>
            <Field label="Facebook">
              <Input name="facebook" defaultValue={socialLinks.facebook ?? ''} />
            </Field>
            <Field label="Site">
              <Input name="website" defaultValue={socialLinks.website ?? ''} />
            </Field>
          </div>

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A guardar…' : 'Guardar perfil'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}

export function LocationForm({
  location,
}: {
  location: {
    label: string
    address_line1: string
    address_line2: string | null
    postal_code: string
    city: string
    municipality: string | null
    notes_for_client: string | null
    lat: number | null
    lng: number | null
  } | null
}) {
  return (
    <ActionForm action={updateLocation} className="space-y-4">
      {({ pending }) => (
        <>
          <Field label="Nome do local">
            <Input name="etiqueta" defaultValue={location?.label ?? ''} required maxLength={120} placeholder="Estudio Alvalade" />
          </Field>

          <Field label="Morada">
            <Input name="morada" defaultValue={location?.address_line1 ?? ''} required maxLength={200} />
          </Field>

          <Field label="Complemento">
            <Input name="morada2" defaultValue={location?.address_line2 ?? ''} maxLength={200} placeholder="2.o direito" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Codigo postal">
              <Input name="codigo_postal" defaultValue={location?.postal_code ?? ''} required placeholder="1700-345" />
            </Field>
            <Field label="Localidade">
              <Input name="cidade" defaultValue={location?.city ?? ''} required maxLength={120} />
            </Field>
          </div>

          <Field label="Concelho">
            <Input name="concelho" defaultValue={location?.municipality ?? ''} maxLength={120} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitude" hint="Copie do mapa.">
              <Input name="lat" type="number" step="any" defaultValue={location?.lat ?? ''} placeholder="38.7509" />
            </Field>
            <Field label="Longitude">
              <Input name="lng" type="number" step="any" defaultValue={location?.lng ?? ''} placeholder="-9.1373" />
            </Field>
          </div>

          <Field label="Instrucoes de chegada" hint="Campainha, andar, estacionamento.">
            <Textarea name="instrucoes" defaultValue={location?.notes_for_client ?? ''} rows={2} maxLength={500} />
          </Field>

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A guardar…' : 'Guardar morada'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}

/**
 * US-041: verificar antes de alterar.
 *
 * O profissional so tem duas alteracoes por ano — deixar que gaste uma para descobrir
 * que o nome estava ocupado seria desperdicar um recurso escasso dele.
 */
export function SlugForm({
  current,
  allowed,
  blockedReason,
  changesLeft,
}: {
  current: string
  allowed: boolean
  blockedReason: string | null
  changesLeft: number
}) {
  const [slug, setSlug] = useState(current)

  if (!allowed) {
    return (
      <div>
        <p className="text-sm font-medium">Alterar o link</p>
        <p className="mt-1 text-sm text-ink-soft">{blockedReason}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <ActionForm action={checkSlug} className="space-y-3">
        {({ pending }) => (
          <>
            <Field
              label="Alterar o link"
              hint={`${changesLeft} alteracao(oes) disponivel(eis) este ano. O antigo redireciona 12 meses.`}
            >
              <Input
                name="slug"
                value={slug}
                onChange={(event) => setSlug(event.currentTarget.value.toLowerCase())}
                pattern="[a-z0-9-]{3,60}"
                maxLength={60}
              />
            </Field>
            <Button type="submit" variant="secondary" disabled={pending} className="w-full">
              {pending ? 'A verificar…' : 'Verificar disponibilidade'}
            </Button>
          </>
        )}
      </ActionForm>

      <ActionForm action={changeSlug}>
        {({ pending }) => (
          <>
            <input type="hidden" name="slug" value={slug} />
            <Button
              type="submit"
              disabled={pending || slug === current}
              className="w-full"
            >
              {pending ? 'A alterar…' : 'Usar este link'}
            </Button>
          </>
        )}
      </ActionForm>
    </div>
  )
}

export function VisibilityForm({
  visibility,
  listable,
}: {
  visibility: 'listed' | 'link_only'
  listable: boolean
}) {
  return (
    <ActionForm action={updateVisibility} className="space-y-3">
      {({ pending }) => (
        <>
          <Field label="Quem me pode encontrar">
            <Select name="visibilidade" defaultValue={visibility}>
              <option value="link_only">Apenas quem tiver o meu link</option>
              <option value="listed">
                Tambem nas buscas do marketplace{listable ? '' : ' (score ainda insuficiente)'}
              </option>
            </Select>
          </Field>
          <Button type="submit" variant="secondary" disabled={pending} className="w-full">
            {pending ? 'A guardar…' : 'Guardar'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
