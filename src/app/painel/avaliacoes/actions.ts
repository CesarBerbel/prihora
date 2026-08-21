'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { replyToReview, ReviewError } from '@/server/reviews/reviews'
import type { ActionResult } from '../actions'

/** P8.2 e RN-104: uma resposta publica por avaliacao. Nao ha eliminacao. */
export async function replyReview(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/avaliacoes')
  const text = String(form.get('resposta') ?? '').trim()

  if (text.length < 2) return { ok: false, message: 'Escreva a sua resposta.' }

  try {
    await replyToReview(db(), String(form.get('id')), professionalId, text)
  } catch (error) {
    if (error instanceof ReviewError) return { ok: false, message: error.message }
    throw error
  }

  revalidatePath('/painel/avaliacoes')
  return { ok: true, message: 'Resposta publicada.' }
}

/**
 * P8.3 — contestar uma avaliacao.
 *
 * Nao a esconde: cria uma denuncia para a equipa decidir (RN-106). Deixar o profissional
 * ocultar o que nao gosta esvaziaria a utilidade das avaliacoes para quem procura — uma
 * plataforma onde o avaliado apaga o que nao gosta nao tem avaliacoes, tem publicidade.
 */
export async function reportReview(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { user, professionalId } = await requireProfessional('/painel/avaliacoes')
  const reason = String(form.get('motivo') ?? '').trim()

  if (reason.length < 10) return { ok: false, message: 'Explique porque contesta esta avaliacao.' }

  const sql = db()
  const [review] = await sql<{ id: string }[]>`
    SELECT id FROM reviews WHERE id = ${String(form.get('id'))} AND professional_id = ${professionalId}
  `
  if (!review) return { ok: false, message: 'Avaliacao nao encontrada.' }

  await sql`
    INSERT INTO reports (reporter_user_id, target_type, target_id, reason, description)
    VALUES (${user.id}, 'review', ${review.id}, 'Avaliacao contestada', ${reason})
  `

  revalidatePath('/painel/avaliacoes')
  return {
    ok: true,
    message: 'Contestacao enviada. A avaliacao mantem-se visivel enquanto e analisada.',
  }
}
