'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { clearSessionCookie } from '@/server/auth/session'
import { setConsent } from '@/server/privacy/consents'
import { deleteAccount, sendDeletionNotice } from '@/server/privacy/deletion'
import { deadlineFor, type ConsentPurpose } from '@/core/privacy/policy'
import { asJson } from '@/db/client'

export interface AccountResult {
  ok: boolean
  message?: string
}

async function clientIp(): Promise<string | null> {
  const headerList = await headers()
  return headerList.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
}

/** Oposicao e limitacao: imediatas, por finalidade (doc 09, direitos dos titulares). */
export async function updateConsent(_prev: AccountResult, form: FormData): Promise<AccountResult> {
  const user = await requireUser('/conta')
  const purpose = String(form.get('finalidade')) as ConsentPurpose
  const granted = form.get('aceito') === 'on'

  if (!['marketing', 'analytics', 'precise_location'].includes(purpose)) {
    return { ok: false, message: 'Finalidade desconhecida.' }
  }

  await setConsent(db(), user.id, purpose, granted, { source: 'conta', ip: await clientIp() })

  revalidatePath('/conta')
  return {
    ok: true,
    message: granted ? 'Consentimento registado.' : 'Consentimento retirado.',
  }
}

/**
 * Exportacao (US-110).
 *
 * Feita na hora — o prazo legal e de 30 dias e o alvo interno de 72 h, mas nao ha razao
 * tecnica para esperar. O pedido fica na mesma registado, porque e o registo que torna
 * o cumprimento do prazo demonstravel.
 */
export async function requestExport(): Promise<void> {
  const user = await requireUser('/conta')
  const sql = db()

  await sql`
    INSERT INTO data_requests (user_id, kind, status, due_at, completed_at, ip)
    VALUES (${user.id}, 'export', 'completed', ${deadlineFor(Date.now())}, now(), ${await clientIp()})
  `

  redirect('/conta/exportar')
}

/**
 * Eliminacao (RN-011).
 *
 * O aviso escrito sai ANTES da anonimizacao: depois dela ja nao ha para onde o enviar.
 * A confirmacao por escrito existe porque isto e irreversivel e nao ha ecra de "desfazer".
 */
export async function requestDeletion(_prev: AccountResult, form: FormData): Promise<AccountResult> {
  const user = await requireUser('/conta')
  const confirmation = String(form.get('confirmacao') ?? '').trim().toUpperCase()

  if (confirmation !== 'ELIMINAR') {
    return { ok: false, message: 'Escreva ELIMINAR para confirmar. A operacao nao tem volta.' }
  }

  const sql = db()
  const [request] = await sql<{ id: string }[]>`
    INSERT INTO data_requests (user_id, kind, due_at, ip)
    VALUES (${user.id}, 'deletion', ${deadlineFor(Date.now())}, ${await clientIp()})
    RETURNING id
  `

  try {
    // Recolhido ANTES de anonimizar: depois disso a conta nao tem email nenhum.
    const [contact] = await sql<{ email: string | null }[]>`
      SELECT email FROM users WHERE id = ${user.id}
    `

    const summary = await deleteAccount(sql, user.id)
    await sendDeletionNotice(contact?.email ?? null, summary)

    await sql`
      UPDATE data_requests
         SET status = 'completed', completed_at = now(), summary = ${sql.json(asJson(summary))}
       WHERE id = ${request!.id}
    `
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await sql`
      UPDATE data_requests SET status = 'failed', error = ${message} WHERE id = ${request!.id}
    `
    return { ok: false, message: 'Nao foi possivel concluir. O pedido ficou registado e sera tratado.' }
  }

  await clearSessionCookie()
  redirect('/?conta=eliminada')
}
