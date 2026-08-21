'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { z } from 'zod'
import { asJson, db } from '@/db/client'
import { ForbiddenError, requireAdminAction } from '@/server/admin/guard'
import { recordAudit } from '@/server/admin/audit'
import { notifyUser } from '@/server/notifications/send'
import {
  createSession,
  IMPERSONATION_TTL_MS,
  readSessionCookie,
  revokeSession,
  setSessionCookie,
} from '@/server/auth/session'

export interface AdminResult {
  ok: boolean
  message?: string
}

function failure(error: unknown): AdminResult {
  if (error instanceof ForbiddenError) return { ok: false, message: error.message }
  if (error instanceof z.ZodError) {
    return { ok: false, message: error.issues[0]?.message ?? 'Dados invalidos.' }
  }
  throw error
}

/* ------------------------------------------------- B2 · estado e verificacao */

/**
 * US-092 e RN-010 — suspender.
 *
 * A suspensao retira o perfil da busca e do marketplace de imediato (o perfil publico
 * so serve `status = 'active'`), mas as marcacoes confirmadas MANTEM-SE: cancelá-las
 * automaticamente puniria clientes que nao fizeram nada. Ficam sinalizadas para suporte
 * na visao geral, e o profissional e notificado com o motivo.
 */
export async function suspendProfessional(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const id = String(form.get('id'))
    const reason = String(form.get('motivo') ?? '').trim()
    if (reason.length < 5) return { ok: false, message: 'Escreva o motivo da suspensao.' }

    const sql = db()
    const [before] = await sql<{ status: string; user_id: string; display_name: string; upcoming: number }[]>`
      SELECT p.status::text AS status, p.user_id, p.display_name,
             (SELECT count(*)::int FROM appointments a
               WHERE a.professional_id = p.id AND a.starts_at >= now()
                 AND a.status::text IN ('requested', 'confirmed', 'in_progress')) AS upcoming
        FROM professionals p WHERE p.id = ${id}
    `
    if (!before) return { ok: false, message: 'Profissional nao encontrado.' }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE professionals
           SET status = 'suspended', suspension_reason = ${reason}, suspended_at = now()
         WHERE id = ${id}
      `
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: 'professional.suspend',
        targetType: 'professional',
        targetId: id,
        before: { status: before.status },
        after: { status: 'suspended', reason, upcoming_appointments: before.upcoming },
      })
    })

    await notifyUser(sql, {
      userId: before.user_id,
      type: 'account_suspended',
      subject: 'O seu perfil foi suspenso',
      text: [
        `O perfil ${before.display_name} foi suspenso e deixou de aparecer na plataforma.`,
        '',
        `Motivo: ${reason}`,
        '',
        before.upcoming > 0
          ? `As ${before.upcoming} marcacao(oes) ja confirmadas mantem-se. Cumpra-as normalmente.`
          : 'Nao tem marcacoes futuras afetadas.',
        '',
        'Responda a este email se quiser contestar.',
      ].join('\n'),
    })

    revalidatePath('/admin/profissionais')
    return {
      ok: true,
      message:
        before.upcoming > 0
          ? `Suspenso. Atencao: ${before.upcoming} marcacao(oes) confirmada(s) mantem-se e precisam de acompanhamento.`
          : 'Suspenso e notificado.',
    }
  } catch (error) {
    return failure(error)
  }
}

export async function reactivateProfessional(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const id = String(form.get('id'))
    const sql = db()

    const [before] = await sql<{ status: string; user_id: string }[]>`
      SELECT status::text AS status, user_id FROM professionals WHERE id = ${id}
    `
    if (!before) return { ok: false, message: 'Profissional nao encontrado.' }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE professionals
           SET status = 'active', suspension_reason = NULL, suspended_at = NULL
         WHERE id = ${id}
      `
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: 'professional.reactivate',
        targetType: 'professional',
        targetId: id,
        before: { status: before.status },
        after: { status: 'active' },
      })
    })

    await notifyUser(sql, {
      userId: before.user_id,
      type: 'account_reactivated',
      subject: 'O seu perfil voltou a estar ativo',
      text: 'O seu perfil foi reativado e volta a aceitar marcacoes.',
    })

    revalidatePath('/admin/profissionais')
    return { ok: true, message: 'Reativado.' }
  } catch (error) {
    return failure(error)
  }
}

/**
 * AD-08 — verificacao manual antes da primeira listagem.
 *
 * Escala mal, e e deliberado: com poucas centenas de profissionais e viavel, e evita o
 * pior risco reputacional de uma plataforma que envia pessoas a moradas privadas.
 */
export async function decideVerification(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const id = String(form.get('id'))
    const decision = String(form.get('decisao'))
    const notes = String(form.get('notas') ?? '').trim() || null

    if (!['verified', 'rejected', 'in_review'].includes(decision)) {
      return { ok: false, message: 'Decisao desconhecida.' }
    }
    if (decision === 'rejected' && !notes) {
      return { ok: false, message: 'Uma rejeicao tem de dizer porque.' }
    }

    const sql = db()
    const [before] = await sql<{ verification_status: string; user_id: string; phone_verified: boolean }[]>`
      SELECT p.verification_status::text AS verification_status, p.user_id,
             (u.phone_verified_at IS NOT NULL) AS phone_verified
        FROM professionals p JOIN users u ON u.id = p.user_id WHERE p.id = ${id}
    `
    if (!before) return { ok: false, message: 'Profissional nao encontrado.' }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE professionals
           SET verification_status = ${decision}::verification_status,
               verification_notes = ${notes},
               verified_at = ${decision === 'verified' ? new Date() : null},
               verified_by = ${admin.id}
         WHERE id = ${id}
      `
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: `professional.verification.${decision}`,
        targetType: 'professional',
        targetId: id,
        before: { verification_status: before.verification_status },
        after: { verification_status: decision, notes },
      })
    })

    if (decision !== 'in_review') {
      await notifyUser(sql, {
        userId: before.user_id,
        type: `verification_${decision}`,
        subject:
          decision === 'verified' ? 'Perfil verificado' : 'O seu perfil precisa de correcoes',
        text:
          decision === 'verified'
            ? 'O seu perfil foi verificado e pode ser listado assim que o score de completude chegar a 70.'
            : `O seu perfil ainda nao pode ser listado.\n\n${notes}`,
      })
    }

    revalidatePath('/admin/moderacao')
    revalidatePath('/admin/profissionais')
    return {
      ok: true,
      message:
        decision === 'verified' && !before.phone_verified
          ? 'Verificado. Atencao: o telemovel deste profissional ainda nao esta confirmado (AD-08).'
          : 'Decisao registada.',
    }
  } catch (error) {
    return failure(error)
  }
}

/** B2 — destaque manual. Entra no ranking como fator explicito e auditavel (RN-124). */
export async function setManualBoost(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const id = String(form.get('id'))
    const boost = z.coerce.number().min(0).max(10).parse(form.get('destaque'))

    const sql = db()
    const [before] = await sql<{ manual_boost: string }[]>`
      SELECT manual_boost FROM professionals WHERE id = ${id}
    `
    if (!before) return { ok: false, message: 'Profissional nao encontrado.' }

    await sql.begin(async (tx) => {
      await tx`UPDATE professionals SET manual_boost = ${boost} WHERE id = ${id}`
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: 'professional.manual_boost',
        targetType: 'professional',
        targetId: id,
        before: { manual_boost: Number(before.manual_boost) },
        after: { manual_boost: boost },
      })
    })

    revalidatePath('/admin/profissionais')
    return { ok: true, message: 'Destaque atualizado.' }
  } catch (error) {
    return failure(error)
  }
}

/* --------------------------------------------------------- B1 · utilizadores */

export async function setUserStatus(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const id = String(form.get('id'))
    const status = String(form.get('estado'))
    const reason = String(form.get('motivo') ?? '').trim() || null

    if (!['active', 'suspended'].includes(status)) return { ok: false, message: 'Estado invalido.' }
    if (status === 'suspended' && !reason) return { ok: false, message: 'Escreva o motivo.' }

    const sql = db()
    const [before] = await sql<{ status: string; roles: string[] }[]>`
      SELECT status::text AS status, roles FROM users WHERE id = ${id}
    `
    if (!before) return { ok: false, message: 'Utilizador nao encontrado.' }
    // Suspender um administrador por engano deixaria a plataforma sem quem a gerisse.
    if (before.roles.includes('admin')) {
      return { ok: false, message: 'Contas de administracao nao se suspendem pela interface.' }
    }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE users
           SET status = ${status}::user_status,
               suspension_reason = ${reason},
               suspended_at = ${status === 'suspended' ? new Date() : null}
         WHERE id = ${id}
      `
      // Uma conta suspensa nao pode continuar a navegar com a sessao que ja tinha.
      if (status === 'suspended') {
        await tx`UPDATE sessions SET revoked_at = now() WHERE user_id = ${id} AND revoked_at IS NULL`
      }
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: `user.${status === 'suspended' ? 'suspend' : 'reactivate'}`,
        targetType: 'user',
        targetId: id,
        before: { status: before.status },
        after: { status, reason },
      })
    })

    revalidatePath('/admin/utilizadores')
    return { ok: true, message: status === 'suspended' ? 'Conta suspensa e sessoes revogadas.' : 'Conta reativada.' }
  } catch (error) {
    return failure(error)
  }
}

/**
 * B1 — impersonacao de suporte.
 *
 * Doc 09, 9.4: exige justificacao escrita, e sempre registada e o utilizador e informado.
 * As tres coisas acontecem aqui, e a sessao dura 30 minutos. Nao se impersona quem tem
 * papel de administracao.
 */
export async function startImpersonation(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  let target: string
  try {
    const admin = await requireAdminAction('admin')
    target = String(form.get('id'))
    const reason = String(form.get('justificacao') ?? '').trim()

    if (reason.length < 10) {
      return { ok: false, message: 'A justificacao tem de descrever o caso de suporte.' }
    }
    if (target === admin.id) return { ok: false, message: 'Nao precisa de se impersonar a si proprio.' }

    const sql = db()
    const [user] = await sql<{ roles: string[]; status: string }[]>`
      SELECT roles, status::text AS status FROM users WHERE id = ${target} AND deleted_at IS NULL
    `
    if (!user) return { ok: false, message: 'Utilizador nao encontrado.' }
    if (user.roles.includes('admin') || user.roles.includes('staff')) {
      return { ok: false, message: 'Contas de administracao nao podem ser impersonadas.' }
    }

    const headerList = await headers()
    const { token, expiresAt } = await createSession(sql, target, {
      userAgent: headerList.get('user-agent'),
      ip: headerList.get('x-forwarded-for'),
      ttlMs: IMPERSONATION_TTL_MS,
      impersonatedBy: admin.id,
      impersonationReason: reason,
    })

    await recordAudit(sql, {
      actorUserId: admin.id,
      action: 'user.impersonate.start',
      targetType: 'user',
      targetId: target,
      after: { reason, expires_at: expiresAt.toISOString() },
    })

    await notifyUser(sql, {
      userId: target,
      type: 'support_access',
      subject: 'O suporte acedeu a sua conta',
      text: [
        `${admin.name || 'A equipa de suporte'} acedeu a sua conta para resolver um caso de apoio.`,
        '',
        `Justificacao: ${reason}`,
        '',
        'O acesso dura no maximo 30 minutos e fica registado. Se nao pediu apoio, responda a este email.',
      ].join('\n'),
    })

    await setSessionCookie(token, expiresAt)
  } catch (error) {
    return failure(error)
  }

  redirect('/')
}

/** Termina a impersonacao: revoga a sessao emprestada e devolve o suporte a si proprio. */
export async function stopImpersonation(): Promise<void> {
  const sql = db()
  const token = await readSessionCookie()
  if (!token) redirect('/')

  const { resolveSession } = await import('@/server/auth/session')
  const session = await resolveSession(sql, token)

  if (session?.impersonatedBy) {
    await recordAudit(sql, {
      actorUserId: session.impersonatedBy.id,
      action: 'user.impersonate.stop',
      targetType: 'user',
      targetId: session.id,
    })
  }

  await revokeSession(sql, token)
  const { clearSessionCookie } = await import('@/server/auth/session')
  await clearSessionCookie()
  redirect('/entrar?continuar=%2Fadmin')
}

/* ---------------------------------------------------------- B5 · moderacao */

/** US-090: aprovar ou rejeitar com motivo, e toda decisao fica na auditoria. */
export async function moderatePortfolioItem(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const staff = await requireAdminAction('staff')
    const id = String(form.get('id'))
    const decision = String(form.get('decisao'))
    const reason = String(form.get('motivo') ?? '').trim() || null

    if (!['approved', 'rejected'].includes(decision)) return { ok: false, message: 'Decisao invalida.' }
    if (decision === 'rejected' && !reason) return { ok: false, message: 'Uma rejeicao tem de dizer porque.' }

    const sql = db()
    const [before] = await sql<{ moderation_status: string; professional_id: string }[]>`
      SELECT moderation_status::text AS moderation_status, professional_id
        FROM portfolio_items WHERE id = ${id}
    `
    if (!before) return { ok: false, message: 'Item nao encontrado.' }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE portfolio_items SET moderation_status = ${decision}::moderation_status
         WHERE id = ${id}
      `
      await recordAudit(tx, {
        actorUserId: staff.id,
        action: `portfolio.${decision}`,
        targetType: 'portfolio_item',
        targetId: id,
        before: { moderation_status: before.moderation_status },
        after: { moderation_status: decision, reason },
      })
    })

    revalidatePath('/admin/moderacao')
    return { ok: true, message: decision === 'approved' ? 'Aprovado.' : 'Rejeitado.' }
  } catch (error) {
    return failure(error)
  }
}

/* --------------------------------------------------------- B6 · denuncias */

export async function resolveReport(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const staff = await requireAdminAction('staff')
    const id = String(form.get('id'))
    const status = String(form.get('estado'))
    const resolution = String(form.get('resolucao') ?? '').trim() || null

    if (!['in_review', 'resolved', 'dismissed'].includes(status)) {
      return { ok: false, message: 'Estado invalido.' }
    }
    if (status !== 'in_review' && !resolution) {
      return { ok: false, message: 'Descreva o que foi decidido.' }
    }

    const sql = db()
    const [before] = await sql<{ status: string; target_type: string; target_id: string }[]>`
      SELECT status::text AS status, target_type, target_id::text AS target_id
        FROM reports WHERE id = ${id}
    `
    if (!before) return { ok: false, message: 'Denuncia nao encontrada.' }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE reports
           SET status = ${status}::report_status,
               resolution = ${resolution},
               resolved_by = ${status === 'in_review' ? null : staff.id},
               resolved_at = ${status === 'in_review' ? null : new Date()}
         WHERE id = ${id}
      `
      await recordAudit(tx, {
        actorUserId: staff.id,
        action: `report.${status}`,
        targetType: 'report',
        targetId: id,
        before: { status: before.status },
        after: { status, resolution, target: `${before.target_type}:${before.target_id}` },
      })
    })

    revalidatePath('/admin/denuncias')
    return { ok: true, message: 'Denuncia atualizada.' }
  } catch (error) {
    return failure(error)
  }
}

/* --------------------------------------------------------- B4 · taxonomia */

const categorySchema = z.object({
  nome: z.string().min(2, 'Indique o nome.').max(80),
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/, 'Slug invalido: minusculas, numeros e hifens.'),
  parente: z.string().uuid().optional(),
  sinonimos: z.string().max(500).optional(),
  ordem: z.coerce.number().int().min(0).max(999).optional(),
})

export async function createCategory(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const input = categorySchema.parse({
      nome: form.get('nome'),
      slug: form.get('slug'),
      parente: form.get('parente') || undefined,
      sinonimos: form.get('sinonimos') || undefined,
      ordem: form.get('ordem') || undefined,
    })

    const synonyms = (input.sinonimos ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)

    const sql = db()

    // Dois niveis apenas (doc 05): uma subcategoria nao pode ter subcategorias.
    if (input.parente) {
      const [parent] = await sql<{ parent_id: string | null }[]>`
        SELECT parent_id FROM categories WHERE id = ${input.parente}
      `
      if (!parent) return { ok: false, message: 'Categoria-mae nao encontrada.' }
      if (parent.parent_id) return { ok: false, message: 'A taxonomia tem apenas dois niveis.' }
    }

    const [existing] = await sql<{ id: string }[]>`SELECT id FROM categories WHERE slug = ${input.slug}`
    if (existing) return { ok: false, message: 'Ja existe uma categoria com esse slug.' }

    await sql.begin(async (tx) => {
      const [created] = await tx<{ id: string }[]>`
        INSERT INTO categories (parent_id, slug, name, synonyms, sort_order)
        VALUES (${input.parente ?? null}, ${input.slug}, ${input.nome}, ${synonyms},
                ${input.ordem ?? 0})
        RETURNING id
      `
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: 'category.create',
        targetType: 'category',
        targetId: created!.id,
        after: { slug: input.slug, name: input.nome, synonyms },
      })
    })

    revalidatePath('/admin/categorias')
    return { ok: true, message: 'Categoria criada.' }
  } catch (error) {
    return failure(error)
  }
}

export async function updateCategory(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const id = String(form.get('id'))
    const name = String(form.get('nome') ?? '').trim()
    const synonyms = String(form.get('sinonimos') ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
    const active = form.get('ativa') === 'on'
    const order = Number(form.get('ordem') ?? 0)

    if (name.length < 2) return { ok: false, message: 'Indique o nome.' }

    const sql = db()
    const [before] = await sql<{ name: string; synonyms: string[]; active: boolean }[]>`
      SELECT name, synonyms, active FROM categories WHERE id = ${id}
    `
    if (!before) return { ok: false, message: 'Categoria nao encontrada.' }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE categories
           SET name = ${name}, synonyms = ${synonyms}, active = ${active},
               sort_order = ${Number.isFinite(order) ? order : 0}
         WHERE id = ${id}
      `
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: 'category.update',
        targetType: 'category',
        targetId: id,
        before: { name: before.name, synonyms: before.synonyms, active: before.active },
        after: { name, synonyms, active },
      })
    })

    revalidatePath('/admin/categorias')
    return { ok: true, message: 'Categoria atualizada.' }
  } catch (error) {
    return failure(error)
  }
}

/* ------------------------------------------------------- B10 · feature flags */

/**
 * O gate de densidade por zona vive aqui (doc 08, 8.3).
 *
 * Cada alteracao fica auditada com o valor anterior: "quem ligou o marketplace em Braga
 * e quando" tem de ter resposta.
 */
export async function updateFeatureFlag(_prev: AdminResult, form: FormData): Promise<AdminResult> {
  try {
    const admin = await requireAdminAction('admin')
    const key = String(form.get('chave'))
    const enabled = form.get('ativa') === 'on'
    const zones = String(form.get('zonas') ?? '')
      .split(',')
      .map((z) => z.trim())
      .filter(Boolean)

    const sql = db()
    const [before] = await sql<{ enabled: boolean; payload: Record<string, unknown> }[]>`
      SELECT enabled, payload FROM feature_flags WHERE key = ${key}
    `
    if (!before) return { ok: false, message: 'Flag desconhecida.' }

    const payload = { ...before.payload, zones }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE feature_flags
           SET enabled = ${enabled}, payload = ${tx.json(asJson(payload))},
               updated_by = ${admin.id}, updated_at = now()
         WHERE key = ${key}
      `
      await recordAudit(tx, {
        actorUserId: admin.id,
        action: 'feature_flag.update',
        targetType: 'feature_flag',
        targetId: key,
        before: { enabled: before.enabled, payload: before.payload },
        after: { enabled, payload },
      })
    })

    revalidatePath('/admin/definicoes')
    return {
      ok: true,
      message: enabled
        ? zones.length > 0
          ? `Ligada em: ${zones.join(', ')}.`
          : 'Ligada em todas as zonas.'
        : 'Desligada.',
    }
  } catch (error) {
    return failure(error)
  }
}
