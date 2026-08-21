'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import {
  activateAvailableNow,
  AvailableNowError,
  DEFAULT_WINDOW_HOURS,
  endAvailableNow,
} from '@/server/marketplace/available-now'
import type { ActionResult } from '../actions'

/**
 * US-054 — ficar disponivel agora.
 *
 * RN-052: a ativacao nao cria disponibilidade. Se nao houver vaga, a recusa explica
 * porque — e essa explicacao e o que impede a funcionalidade de virar ruido.
 */
export async function activateNow(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/relatorios')
  const hours = Number(form.get('horas') ?? DEFAULT_WINDOW_HOURS)

  try {
    const activation = await activateAvailableNow(
      db(),
      professionalId,
      Number.isFinite(hours) ? hours : DEFAULT_WINDOW_HOURS,
    )

    revalidatePath('/painel/relatorios')
    return {
      ok: true,
      message: `Esta em destaque ate as ${new Intl.DateTimeFormat('pt-PT', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(activation.endsAt)}.`,
    }
  } catch (error) {
    if (error instanceof AvailableNowError) return { ok: false, message: error.message }
    throw error
  }
}

export async function deactivateNow(_prev: ActionResult, _form: FormData): Promise<ActionResult> {
  const { professionalId } = await requireProfessional('/painel/relatorios')
  await endAvailableNow(db(), professionalId, 'manual')

  revalidatePath('/painel/relatorios')
  return { ok: true, message: 'Destaque terminado.' }
}
