'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { Route } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { loadClientAppointment } from '@/server/booking/client-queries'
import { createReview, ReviewError } from '@/server/reviews/reviews'

export interface ReviewResult {
  ok: boolean
  message?: string
}

/** US-072: so avalia quem tem a marcacao, e uma vez (RN-100). */
export async function submitReview(_prev: ReviewResult, form: FormData): Promise<ReviewResult> {
  const user = await requireUser('/marcacoes')
  const code = String(form.get('codigo'))

  const sql = db()
  const appointment = await loadClientAppointment(sql, user.id, code)
  if (!appointment) return { ok: false, message: 'Marcacao nao encontrada.' }

  const score = (name: string) => Number(form.get(name) ?? 0)
  const ratings = {
    quality: score('qualidade'),
    service: score('atendimento'),
    punctuality: score('pontualidade'),
    result: score('resultado'),
    // RN-102: o ambiente so faz sentido em atendimento no espaco do profissional.
    ...(appointment.mode === 'at_venue' ? { ambience: score('ambiente') } : {}),
  }

  try {
    await createReview(sql, {
      appointmentId: appointment.id,
      clientUserId: user.id,
      ratings,
      comment: String(form.get('comentario') ?? '').slice(0, 1000) || null,
    })
  } catch (error) {
    if (error instanceof ReviewError) return { ok: false, message: error.message }
    throw error
  }

  revalidatePath(`/marcacoes/${code}`)
  redirect(`/marcacoes/${code}?avaliada=1` as Route)
}
