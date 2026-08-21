/**
 * Politica de dados: finalidades, bases de licitude e retencao (doc 09 §9.5, doc 05 §5.5).
 *
 * Puro de proposito. Estes valores aparecem em tres sitios — no painel de consentimentos,
 * no texto que acompanha a eliminacao e no trabalho de retencao — e tem de ser os mesmos
 * nos tres. Um prazo escrito no ecra que nao corresponde ao que o job faz e pior do que
 * nao ter prazo nenhum.
 */

/** Versao do texto aceite. Sobe quando as finalidades ou os prazos mudarem. */
export const POLICY_VERSION = '2026-08-01'

export type ConsentPurpose = 'marketing' | 'analytics' | 'precise_location'

export interface PurposeDefinition {
  purpose: ConsentPurpose
  label: string
  description: string
  /** O que deixa de funcionar ao recusar. Vazio = nada. */
  costOfRefusal: string | null
  /**
   * Ja existe alguma coisa no produto que use este consentimento?
   *
   * Perguntar por finalidades que ainda nao existem seria recolher consentimento a
   * mais — e o RGPD trata isso como recolha sem finalidade determinada.
   */
  active: boolean
}

export const CONSENT_PURPOSES: readonly PurposeDefinition[] = [
  {
    purpose: 'marketing',
    label: 'Novidades e dicas por email',
    description:
      'Mensagens ocasionais sobre a plataforma. Nada disto se mistura com os emails das suas marcacoes.',
    costOfRefusal: null,
    // Ainda nao ha comunicacoes de marketing; o registo existe para quando houver.
    active: false,
  },
  {
    purpose: 'analytics',
    label: 'Analise de utilizacao',
    description:
      'Ajuda-nos a perceber que ecras funcionam mal. Recusar nao tira nenhuma funcionalidade.',
    costOfRefusal: null,
    active: false,
  },
  {
    purpose: 'precise_location',
    label: 'Localizacao do dispositivo',
    description:
      'Pedida apenas quando toca em "Perto de mim", e so para ordenar os resultados por distancia. ' +
      'O que sai do seu dispositivo ja vem arredondado a cerca de 100 metros, e nao fica guardado.',
    costOfRefusal: 'Sem isto, a busca ordena pela localidade que escrever.',
    // Passou a existir com a busca por proximidade: o botao "Perto de mim" usa a
    // permissao do navegador. Enquanto esteve a false, nao havia nada por tras.
    active: true,
  },
] as const

/**
 * Tratamentos que NAO dependem de consentimento (doc 09, "Bases de licitude").
 *
 * Listados no ecra para que a ausencia de um interruptor seja uma explicacao, e nao um
 * esquecimento. RN-133: as notificacoes transacionais nao sao desativaveis.
 */
export const CONTRACTUAL_PROCESSING = [
  { label: 'Conta e autenticacao', basis: 'Execucao do contrato' },
  { label: 'Gestao das marcacoes', basis: 'Execucao do contrato' },
  { label: 'Emails de confirmacao, lembrete e cancelamento', basis: 'Execucao do contrato' },
  {
    label: 'Conservacao de marcacoes concluidas',
    basis: 'Obrigacao contabilistica do profissional',
  },
  { label: 'Prevencao de fraude e abuso', basis: 'Interesse legitimo' },
] as const

/** Doc 05, §5.5. Os prazos que o trabalho de retencao aplica. */
export interface RetentionRule {
  key: string
  label: string
  days: number
  reason: string
}

export const RETENTION_RULES: readonly RetentionRule[] = [
  { key: 'otp_codes', label: 'Codigos de acesso', days: 30, reason: 'Seguranca' },
  { key: 'sessions', label: 'Sessoes terminadas', days: 30, reason: 'Seguranca' },
  { key: 'notifications', label: 'Notificacoes enviadas', days: 365, reason: 'Suporte' },
  { key: 'booking_requests', label: 'Chaves de reserva', days: 30, reason: 'Idempotencia' },
  { key: 'audit_log', label: 'Registos de auditoria', days: 3 * 365, reason: 'Seguranca' },
  { key: 'demand_signals', label: 'Sinais de procura', days: 2 * 365, reason: 'Produto' },
] as const

/**
 * O que acontece a cada classe de dados ao eliminar uma conta (doc 09 §9.5).
 *
 * US-110 exige informar por escrito o que e conservado e porque. Este e o texto.
 */
export interface DeletionOutcome {
  label: string
  outcome: 'anonimizado' | 'conservado' | 'eliminado' | 'cancelado'
  detail: string
}

export const DELETION_OUTCOMES: readonly DeletionOutcome[] = [
  {
    label: 'Nome, email e telemovel',
    outcome: 'anonimizado',
    detail: 'Substituidos por um identificador opaco. Deixa de ser possivel associa-los a si.',
  },
  {
    label: 'Marcacoes ja concluidas',
    outcome: 'conservado',
    detail:
      'Mantidas sem os seus dados pessoais, durante 5 anos, por obrigacao contabilistica do profissional.',
  },
  {
    label: 'Marcacoes futuras',
    outcome: 'cancelado',
    detail: 'Canceladas de imediato, e o profissional e avisado.',
  },
  {
    label: 'Avaliacoes que escreveu',
    outcome: 'conservado',
    detail: 'O texto mantem-se, sem autor identificavel.',
  },
  {
    label: 'Favoritos, notas e consentimentos',
    outcome: 'eliminado',
    detail: 'Apagados definitivamente.',
  },
  {
    label: 'Registos de auditoria',
    outcome: 'conservado',
    detail: 'Mantidos com um identificador opaco, por obrigacao de seguranca.',
  },
  {
    label: 'Copias de seguranca',
    outcome: 'eliminado',
    detail: 'Purgadas no ciclo seguinte, no maximo 30 dias.',
  },
] as const

/** Prazo legal de resposta a um pedido de titular. */
export const REQUEST_DEADLINE_DAYS = 30
/** Alvo interno para a exportacao (doc 09). */
export const EXPORT_TARGET_HOURS = 72

export function deadlineFor(now: number): Date {
  return new Date(now + REQUEST_DEADLINE_DAYS * 86_400_000)
}

/**
 * Nome publico de uma conta eliminada.
 *
 * O mesmo texto em todo o lado: um historico que diga "Cliente removido" numa linha e
 * "(sem nome)" noutra parece um erro do sistema, nao uma escolha.
 */
export const ANONYMIZED_NAME = 'Cliente removido'
