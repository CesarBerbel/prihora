'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { MediaError, processUpload, storeImage } from '@/server/media/images'
import { refreshCompleteness } from '@/server/profile/queries'
import type { ActionResult } from '../actions'

/**
 * P6 e US-071 — carregar trabalhos.
 *
 * Metadados (titulo, servico) NAO sao pedidos aqui: o doc 13 §13.4 e explicito em que
 * pedi-los no momento do carregamento perde gente. Sao sugeridos depois, com contexto.
 *
 * A moderacao entra em `pending`: o perfil publico so mostra o que foi aprovado, e a
 * fila de B5 ordena por risco.
 */
export async function uploadPortfolioItems(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const { user, professionalId } = await requireProfessional('/painel/portfolio')
  const files = form.getAll('imagens').filter((entry): entry is File => entry instanceof File)

  if (files.length === 0) return { ok: false, message: 'Escolha pelo menos uma imagem.' }
  if (files.length > 10) return { ok: false, message: 'No maximo dez imagens de cada vez.' }

  const sql = db()
  let stored = 0
  const failures: string[] = []

  for (const file of files) {
    if (file.size === 0) continue

    try {
      const processed = await processUpload(Buffer.from(await file.arrayBuffer()))

      await sql.begin(async (tx) => {
        const mediaId = await storeImage(tx as never, user.id, processed)
        await tx`
          INSERT INTO portfolio_items (professional_id, image_url, media_file_id, width, height,
                                       moderation_status, sort_order)
          VALUES (${professionalId}, ${`/media/${mediaId}`}, ${mediaId},
                  ${processed.width}, ${processed.height}, 'pending',
                  COALESCE((SELECT max(sort_order) + 1 FROM portfolio_items
                             WHERE professional_id = ${professionalId}), 0))
        `
      })

      stored++
    } catch (error) {
      if (error instanceof MediaError) failures.push(`${file.name}: ${error.message}`)
      else throw error
    }
  }

  await refreshCompleteness(sql, professionalId)
  revalidatePath('/painel/portfolio')

  if (stored === 0) {
    return { ok: false, message: failures[0] ?? 'Nenhuma imagem foi aceite.' }
  }

  return {
    ok: true,
    message:
      failures.length === 0
        ? `${stored} imagem(ns) carregada(s). Ficam visiveis apos aprovacao.`
        : `${stored} carregada(s). ${failures.length} recusada(s): ${failures[0]}`,
  }
}

/** Metadados sugeridos depois, no painel, com contexto (US-071). */
export async function updatePortfolioItem(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/portfolio')
  const id = String(form.get('id'))
  const title = String(form.get('titulo') ?? '').slice(0, 120) || null
  const serviceId = String(form.get('servico') ?? '') || null

  await db()`
    UPDATE portfolio_items
       SET title = ${title}, service_id = ${serviceId}
     WHERE id = ${id} AND professional_id = ${professionalId}
  `

  revalidatePath('/painel/portfolio')
  return { ok: true, message: 'Guardado.' }
}

export async function setCoverItem(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/portfolio')
  const id = String(form.get('id'))
  const sql = db()

  await sql.begin(async (tx) => {
    await tx`UPDATE portfolio_items SET is_cover = false WHERE professional_id = ${professionalId}`
    await tx`
      UPDATE portfolio_items SET is_cover = true
       WHERE id = ${id} AND professional_id = ${professionalId}
    `
  })

  revalidatePath('/painel/portfolio')
  return { ok: true }
}

export async function deletePortfolioItem(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/portfolio')
  const id = String(form.get('id'))
  const sql = db()

  await sql.begin(async (tx) => {
    const [item] = await tx<{ media_file_id: string | null }[]>`
      DELETE FROM portfolio_items
       WHERE id = ${id} AND professional_id = ${professionalId}
       RETURNING media_file_id
    `
    // O ficheiro so desaparece quando nada o referencia.
    if (item?.media_file_id) {
      await tx`
        DELETE FROM media_files m
         WHERE m.id = ${item.media_file_id}
           AND NOT EXISTS (SELECT 1 FROM portfolio_items p WHERE p.media_file_id = m.id)
      `
    }
  })

  await refreshCompleteness(sql, professionalId)
  revalidatePath('/painel/portfolio')
  return { ok: true, message: 'Removido.' }
}
