/**
 * Exportacao de dados do titular (US-110, doc 09 §9.5 — acesso e portabilidade).
 *
 * A separacao em duas partes nao e cosmetica: AD-05 esta por decidir, e a posicao
 * provavel e que a Prihora seja responsavel pelos dados de conta e utilizacao, mas
 * responsavel conjunta ou subcontratante dos dados que o PROFISSIONAL guarda sobre os
 * seus proprios clientes (notas privadas, ficha, historico importado).
 *
 * Construir ja separado e a leitura conservadora: sobrevive a qualquer das respostas
 * juridicas, e refazer depois custa muito mais do que separar agora.
 */
import type { Db } from '@/db/client'
import { POLICY_VERSION } from '@/core/privacy/policy'

export interface DataExport {
  gerado_em: string
  versao_da_politica: string
  aviso: string
  /** Dados de que a Prihora e responsavel. */
  a_sua_conta: Record<string, unknown>
  /** Dados que profissionais guardam sobre si, e de que sao eles os responsaveis. */
  dados_guardados_por_profissionais: Record<string, unknown>[]
}

export async function buildDataExport(sql: Db, userId: string): Promise<DataExport> {
  const [user] = await sql<
    {
      id: string
      email: string | null
      phone: string | null
      name: string
      locale: string
      timezone: string
      roles: string[]
      status: string
      created_at: Date
      anonymized_at: Date | null
    }[]
  >`
    SELECT id, email, phone, name, locale, timezone, roles, status::text AS status,
           created_at, anonymized_at
      FROM users WHERE id = ${userId}
  `
  if (!user) throw new Error(`Utilizador nao encontrado: ${userId}`)

  const [appointments, consents, notifications, sessions, favorites, professional, clientRecords] =
    await Promise.all([
      sql<
        {
          code: string
          status: string
          source: string
          starts_at: Date
          ends_at: Date
          total_cents: number
          snapshot: Record<string, unknown>
          notes_client: string | null
          professional: string
        }[]
      >`
        SELECT a.code, a.status::text AS status, a.source::text AS source,
               a.starts_at, a.ends_at, a.total_cents, a.snapshot, a.notes_client,
               p.display_name AS professional
          FROM appointments a JOIN professionals p ON p.id = a.professional_id
         WHERE a.client_user_id = ${userId}
         ORDER BY a.starts_at DESC
      `,
      sql<{ purpose: string; granted: boolean; granted_at: Date | null; revoked_at: Date | null; policy_version: string }[]>`
        SELECT purpose::text AS purpose, granted, granted_at, revoked_at, policy_version
          FROM consents WHERE user_id = ${userId}
      `,
      sql<{ type: string; channel: string; delivery_status: string; created_at: Date }[]>`
        SELECT type, channel, delivery_status, created_at
          FROM notifications WHERE user_id = ${userId}
         ORDER BY created_at DESC LIMIT 500
      `,
      sql<{ created_at: Date; last_seen_at: Date; ip: string | null; user_agent: string | null }[]>`
        SELECT created_at, last_seen_at, ip::text AS ip, user_agent
          FROM sessions WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 100
      `,
      sql<{ professional: string; created_at: Date }[]>`
        SELECT p.display_name AS professional, f.created_at
          FROM favorites f JOIN professionals p ON p.id = f.professional_id
         WHERE f.client_user_id = ${userId}
      `,
      sql<{ slug: string; display_name: string; status: string; published_at: Date | null }[]>`
        SELECT slug, display_name, status::text AS status, published_at
          FROM professionals WHERE user_id = ${userId}
      `,
      // A ficha que cada profissional mantem sobre esta pessoa. E deles, nao nossa —
      // por isso sai numa seccao propria, com o responsavel identificado.
      sql<
        {
          professional: string
          name: string
          phone: string | null
          email: string | null
          notes: string | null
          stats: Record<string, unknown>
          source: string
          created_at: Date
        }[]
      >`
        SELECT p.display_name AS professional, cr.name, cr.phone, cr.email, cr.notes,
               cr.stats, cr.source::text AS source, cr.created_at
          FROM client_records cr JOIN professionals p ON p.id = cr.professional_id
         WHERE cr.user_id = ${userId}
      `,
    ])

  return {
    gerado_em: new Date().toISOString(),
    versao_da_politica: POLICY_VERSION,
    aviso:
      'A primeira parte reune os dados de que a Prihora e responsavel. A segunda reune o que cada ' +
      'profissional guarda sobre si na sua propria ficha de cliente — esses dados sao da ' +
      'responsabilidade do profissional, e pode exercer os seus direitos junto dele.',
    a_sua_conta: {
      identificacao: {
        nome: user.name,
        email: user.email,
        telemovel: user.phone,
        idioma: user.locale,
        fuso_horario: user.timezone,
        papeis: user.roles,
        estado: user.status,
        criada_em: user.created_at,
        anonimizada_em: user.anonymized_at,
      },
      perfil_profissional: professional[0] ?? null,
      marcacoes: appointments,
      consentimentos: consents,
      notificacoes_enviadas: notifications,
      sessoes: sessions,
      favoritos: favorites,
    },
    dados_guardados_por_profissionais: clientRecords.map((record) => ({
      responsavel_pelo_tratamento: record.professional,
      ficha: {
        nome: record.name,
        telemovel: record.phone,
        email: record.email,
        // As notas privadas do profissional sao dados pessoais do titular e entram na
        // exportacao — o que nao entra e a visibilidade delas para o cliente no produto.
        notas_do_profissional: record.notes,
        estatisticas: record.stats,
        origem: record.source,
        criada_em: record.created_at,
      },
    })),
  }
}

/**
 * Versao legivel da exportacao.
 *
 * O doc 09 pede "JSON + PDF legivel". O JSON e o formato portavel; isto e a parte
 * legivel, em texto simples — que abre em qualquer lado e nao exige leitor de PDF.
 */
export function renderReadableExport(data: DataExport): string {
  const lines: string[] = [
    'OS SEUS DADOS NA PRIHORA',
    `Gerado em ${new Date(data.gerado_em).toLocaleString('pt-PT')}`,
    '',
    data.aviso,
    '',
    '─────────────────────────────────────────',
    'A SUA CONTA',
    '─────────────────────────────────────────',
    '',
  ]

  const identity = data.a_sua_conta.identificacao as Record<string, unknown>
  for (const [key, value] of Object.entries(identity)) {
    lines.push(`${key.replace(/_/g, ' ')}: ${format(value)}`)
  }

  const appointments = data.a_sua_conta.marcacoes as { code: string; status: string; starts_at: Date; professional: string }[]
  lines.push('', `Marcacoes (${appointments.length})`, '')
  for (const appointment of appointments) {
    lines.push(
      `  ${appointment.code} · ${new Date(appointment.starts_at).toLocaleString('pt-PT')} · ` +
        `${appointment.professional} · ${appointment.status}`,
    )
  }

  if (data.dados_guardados_por_profissionais.length > 0) {
    lines.push(
      '',
      '─────────────────────────────────────────',
      'DADOS GUARDADOS POR PROFISSIONAIS',
      '─────────────────────────────────────────',
      '',
    )
    for (const entry of data.dados_guardados_por_profissionais) {
      lines.push(`Responsavel: ${entry.responsavel_pelo_tratamento}`)
      for (const [key, value] of Object.entries(entry.ficha as Record<string, unknown>)) {
        lines.push(`  ${key.replace(/_/g, ' ')}: ${format(value)}`)
      }
      lines.push('')
    }
  }

  return lines.join('\n')
}

function format(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (value instanceof Date) return value.toLocaleString('pt-PT')
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}
