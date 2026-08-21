'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import {
  isSlugAvailable,
  loadSlugStatus,
  refreshCompleteness,
} from '@/server/profile/queries'
import {
  redirectExpiryFor,
  SLUG_FORMAT_MESSAGE,
  validateSlugFormat,
} from '@/core/profile/slug'
import { MediaError, processAvatar, storeImage } from '@/server/media/images'
import type { ActionResult } from '../actions'

function failure(error: unknown): ActionResult {
  if (error instanceof z.ZodError) {
    return { ok: false, message: error.issues[0]?.message ?? 'Dados invalidos.' }
  }
  throw error
}

/* --------------------------------------------------------------- perfil */

const profileSchema = z.object({
  nome: z.string().min(2, 'Indique o nome que quer mostrar.').max(120),
  headline: z.string().max(80, 'A frase de apresentacao tem no maximo 80 caracteres.').optional(),
  bio: z.string().max(4000).optional(),
  especialidades: z.string().max(500).optional(),
  instagram: z.string().max(200).optional(),
  facebook: z.string().max(200).optional(),
  website: z.string().max(200).optional(),
})

export async function updateProfile(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { user, professionalId } = await requireProfessional('/painel/perfil')

  try {
    const input = profileSchema.parse({
      nome: form.get('nome'),
      headline: form.get('headline') || undefined,
      bio: form.get('bio') || undefined,
      especialidades: form.get('especialidades') || undefined,
      instagram: form.get('instagram') || undefined,
      facebook: form.get('facebook') || undefined,
      website: form.get('website') || undefined,
    })

    const specialties = (input.especialidades ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12)

    const socialLinks = Object.fromEntries(
      Object.entries({
        instagram: input.instagram,
        facebook: input.facebook,
        website: input.website,
      }).filter(([, value]) => Boolean(value)),
    )

    const sql = db()
    await sql.begin(async (tx) => {
      await tx`
        UPDATE professionals
           SET display_name = ${input.nome},
               headline = ${input.headline ?? null},
               bio = ${input.bio ?? null},
               specialties = ${specialties},
               social_links = ${tx.json(socialLinks as never)},
               updated_at = now()
         WHERE id = ${professionalId}
      `
      // A foto de perfil e carregada noutro formulario (ver `uploadAvatar`).
      
      await refreshCompleteness(tx, professionalId)
    })

    revalidatePath('/painel/perfil')
    return { ok: true, message: 'Perfil guardado.' }
  } catch (error) {
    return failure(error)
  }
}

/* ------------------------------------------------------------ localizacao */

const locationSchema = z.object({
  etiqueta: z.string().min(2, 'De um nome ao local.').max(120),
  morada: z.string().min(3, 'Indique a morada.').max(200),
  morada2: z.string().max(200).optional(),
  codigo_postal: z.string().regex(/^\d{4}-\d{3}$/, 'Codigo postal no formato 1700-345.'),
  cidade: z.string().min(2, 'Indique a localidade.').max(120),
  concelho: z.string().max(120).optional(),
  instrucoes: z.string().max(500).optional(),
  // Enquanto nao houver geocodificacao automatica, as coordenadas sao introduzidas
  // a mao (copiadas de um mapa). Sem elas o raio de deslocacao nao pode funcionar.
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
})

export async function updateLocation(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/perfil')

  try {
    const input = locationSchema.parse({
      etiqueta: form.get('etiqueta'),
      morada: form.get('morada'),
      morada2: form.get('morada2') || undefined,
      codigo_postal: form.get('codigo_postal'),
      cidade: form.get('cidade'),
      concelho: form.get('concelho') || undefined,
      instrucoes: form.get('instrucoes') || undefined,
      lat: form.get('lat') || undefined,
      lng: form.get('lng') || undefined,
    })

    const hasGeo = input.lat !== undefined && input.lng !== undefined
    const sql = db()

    await sql.begin(async (tx) => {
      const [existing] = await tx<{ primary_location_id: string | null }[]>`
        SELECT primary_location_id FROM professionals WHERE id = ${professionalId}
      `

      if (existing?.primary_location_id) {
        await tx`
          UPDATE locations
             SET label = ${input.etiqueta}, address_line1 = ${input.morada},
                 address_line2 = ${input.morada2 ?? null}, postal_code = ${input.codigo_postal},
                 city = ${input.cidade}, municipality = ${input.concelho ?? null},
                 notes_for_client = ${input.instrucoes ?? null},
                 geo = ${hasGeo ? tx`ST_SetSRID(ST_MakePoint(${input.lng!}, ${input.lat!}), 4326)::geography` : null},
                 updated_at = now()
           WHERE id = ${existing.primary_location_id}
        `
      } else {
        const [created] = await tx<{ id: string }[]>`
          INSERT INTO locations (owner_type, owner_id, label, address_line1, address_line2,
                                 postal_code, city, municipality, notes_for_client, geo, is_primary)
          VALUES ('professional', ${professionalId}, ${input.etiqueta}, ${input.morada},
                  ${input.morada2 ?? null}, ${input.codigo_postal}, ${input.cidade},
                  ${input.concelho ?? null}, ${input.instrucoes ?? null},
                  ${hasGeo ? tx`ST_SetSRID(ST_MakePoint(${input.lng!}, ${input.lat!}), 4326)::geography` : null},
                  true)
          RETURNING id
        `
        await tx`
          UPDATE professionals SET primary_location_id = ${created!.id} WHERE id = ${professionalId}
        `
      }

      await refreshCompleteness(tx, professionalId)
    })

    revalidatePath('/painel/perfil')
    return {
      ok: true,
      message: hasGeo
        ? 'Morada guardada e validada no mapa.'
        : 'Morada guardada. Sem coordenadas, o atendimento ao domicilio nao pode calcular o raio.',
    }
  } catch (error) {
    return failure(error)
  }
}

/* ------------------------------------------------------------------ slug */

/** US-041: verificacao em tempo real, antes de o profissional gastar uma alteracao. */
export async function checkSlug(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/perfil')
  const slug = String(form.get('slug') ?? '').trim().toLowerCase()

  const formatError = validateSlugFormat(slug)
  if (formatError) return { ok: false, message: SLUG_FORMAT_MESSAGE[formatError] }

  const availability = await isSlugAvailable(db(), slug, professionalId)
  if (availability.available) return { ok: true, message: `prihora.pt/${slug} esta livre.` }

  const REASONS = {
    RESERVADO: 'Esse nome esta reservado pela plataforma.',
    EM_USO: 'Esse link ja esta a ser usado por outro profissional.',
    A_REDIRECIONAR: 'Esse link ainda redireciona para outro perfil.',
  } as const

  return { ok: false, message: REASONS[availability.reason!] }
}

/**
 * US-041: alterar o link publico.
 *
 * O slug antigo passa a redirecionar 301 durante 12 meses. Sem isso, cada alteracao
 * partiria todos os cartoes impressos e todas as bios do Instagram que apontam para la.
 */
export async function changeSlug(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/perfil')
  const slug = String(form.get('slug') ?? '').trim().toLowerCase()

  const formatError = validateSlugFormat(slug)
  if (formatError) return { ok: false, message: SLUG_FORMAT_MESSAGE[formatError] }

  const sql = db()
  const status = await loadSlugStatus(sql, professionalId)

  if (slug === status.current) return { ok: true, message: 'O link ja e esse.' }

  if (!status.change.allowed) {
    return {
      ok: false,
      message:
        status.change.reason === 'DENTRO_DOS_30_DIAS'
          ? `O link so pode ser alterado a partir de ${new Date(status.change.availableAt).toLocaleDateString('pt-PT')}. Nos primeiros 30 dias apos a publicacao fica fixo.`
          : 'Ja fez duas alteracoes de link nos ultimos 12 meses.',
    }
  }

  const availability = await isSlugAvailable(sql, slug, professionalId)
  if (!availability.available) {
    return { ok: false, message: 'Esse link nao esta disponivel.' }
  }

  try {
    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO professional_slug_history (professional_id, slug, replaced_by, expires_at)
        VALUES (${professionalId}, ${status.current}, ${slug}, ${redirectExpiryFor(Date.now())})
      `
      await tx`UPDATE professionals SET slug = ${slug}, updated_at = now() WHERE id = ${professionalId}`
    })
  } catch (error) {
    // Colisao numa corrida entre duas alteracoes simultaneas.
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505') {
      return { ok: false, message: 'Esse link acabou de ser ocupado. Tente outro.' }
    }
    throw error
  }

  revalidatePath('/painel/perfil')
  return {
    ok: true,
    message: `Link alterado para prihora.pt/${slug}. O antigo redireciona durante 12 meses.`,
  }
}

/* ------------------------------------------------------------ visibilidade */

/** P7.6: listado no marketplace ou apenas por link direto. */
export async function updateVisibility(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/perfil')
  const visibility = form.get('visibilidade') === 'listed' ? 'listed' : 'link_only'

  await db()`
    UPDATE professionals SET visibility = ${visibility}::profile_visibility, updated_at = now()
     WHERE id = ${professionalId}
  `

  revalidatePath('/painel/perfil')
  return {
    ok: true,
    message:
      visibility === 'listed'
        ? 'Passa a poder aparecer nas buscas, assim que o marketplace abrir na sua zona.'
        : 'O perfil deixa de ser listado. O link direto continua a funcionar.',
  }
}

/** Recalcula o score a pedido, para o profissional ver o efeito do que acabou de mudar. */
export async function recalculateCompleteness(): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/perfil')
  const completeness = await refreshCompleteness(db(), professionalId)
  revalidatePath('/painel/perfil')
  return { ok: true, message: `Score atualizado: ${completeness.score}/100.` }
}

/**
 * Carregar e recortar a foto de perfil.
 *
 * Ate aqui pedia-se um URL: quem nao tinha a foto ja alojada nalgum lado — que e quase
 * toda a gente — nao conseguia por foto nenhuma. E a que conseguia, punha uma imagem
 * rectangular numa moldura quadrada, cortada pelo meio por acaso.
 *
 * O recorte chega em fraccoes e e aplicado no servidor. O ecra decide o enquadramento; a
 * verdade sobre os pixeis fica de um lado so.
 */
export async function uploadAvatar(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { user, professionalId } = await requireProfessional('/painel/perfil')

  const file = form.get('ficheiro')
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: 'Escolha uma imagem.' }
  }

  try {
    const image = await processAvatar(Buffer.from(await file.arrayBuffer()), {
      x: Number(form.get('x')),
      y: Number(form.get('y')),
      size: Number(form.get('lado')),
    })

    const sql = db()
    const id = await storeImage(sql, user.id, image)
    await sql`UPDATE users SET avatar_url = ${`/media/${id}?t=thumb`}, updated_at = now() WHERE id = ${user.id}`

    // A foto conta para a completude do perfil (RN-110).
    await refreshCompleteness(sql, professionalId)

    revalidatePath('/painel/perfil')
    return { ok: true, message: 'Foto atualizada.' }
  } catch (error) {
    if (error instanceof MediaError) return { ok: false, message: error.message }
    throw error
  }
}

/** Tirar a foto. Sem confirmacao: repor e carregar outra, e nao ha nada a perder. */
export async function removeAvatar(): Promise<void> {
  const { user, professionalId } = await requireProfessional('/painel/perfil')
  const sql = db()
  await sql`UPDATE users SET avatar_url = NULL, updated_at = now() WHERE id = ${user.id}`
  await refreshCompleteness(sql, professionalId)
  revalidatePath('/painel/perfil')
}
