/**
 * A maquina de passos do onboarding (doc 13, §13.4 e §13.7).
 *
 * Pura de proposito: a decisao de "onde e que esta pessoa deve estar agora" e de
 * "o que e que ainda lhe falta" nao depende de base de dados nem de sessao, e e a
 * mesma no ecra, no lembrete de retoma e nos testes.
 *
 * Tres passos obrigatorios, os outros saltaveis com um botao visivel — nunca escondido
 * (§13.2, principio 2). O momento "aha" e o passo 9; tudo antes existe para la chegar.
 */

export type StepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9

export interface StepDefinition {
  id: StepId
  slug: string
  title: string
  /** Sem estes tres nao ha disponibilidade, logo nao ha produto. */
  required: boolean
  /** O que se perde ao saltar. Mostrado no botao de saltar, sem drama. */
  skipCost?: string
  /** Orcamento de tempo de §13.4, em segundos. Requisito de desenho, nao decoracao. */
  budgetSeconds: number
  /**
   * Passos que existem na especificacao mas ainda nao no produto.
   *
   * §13.3: a barra de progresso reflete o percurso real — nunca mostrar 9 passos a quem
   * so vai fazer 8.
   */
  unavailable?: string
}

export const STEPS: readonly StepDefinition[] = [
  { id: 1, slug: 'registo', title: 'Como te chamas', required: true, budgetSeconds: 45 },
  { id: 2, slug: 'atividade', title: 'O que fazes', required: true, budgetSeconds: 30 },
  {
    id: 3,
    slug: 'onde',
    title: 'Onde atendes',
    required: false,
    skipCost: 'Sem morada nao apareces em buscas por proximidade. O teu link continua a funcionar.',
    budgetSeconds: 45,
  },
  { id: 4, slug: 'servicos', title: 'Servicos e precos', required: true, budgetSeconds: 90 },
  { id: 5, slug: 'horarios', title: 'Quando trabalhas', required: true, budgetSeconds: 60 },
  {
    id: 6,
    slug: 'perfil',
    title: 'A tua apresentacao',
    required: false,
    skipCost: 'Podes acrescentar foto e apresentacao mais tarde, no painel.',
    budgetSeconds: 60,
  },
  {
    id: 7,
    slug: 'portfolio',
    title: 'Trabalhos',
    required: false,
    budgetSeconds: 90,
    // E-07 ainda nao existe: nao ha carregamento de imagens. Mostrar um passo que nao
    // faz nada seria pior do que nao o mostrar.
    unavailable: 'O portfolio chega em breve.',
  },
  {
    id: 8,
    slug: 'politicas',
    title: 'Como aceitas marcacoes',
    required: false,
    skipCost: 'Ficas com confirmacao automatica, 2 h de antecedencia e 12 h para cancelar.',
    budgetSeconds: 30,
  },
  { id: 9, slug: 'publicar', title: 'Publicar', required: true, budgetSeconds: 30 },
] as const

/** O percurso real: sem os passos que ainda nao existem no produto. */
export const VISIBLE_STEPS = STEPS.filter((step) => !step.unavailable)

export function stepBySlug(slug: string): StepDefinition | undefined {
  return VISIBLE_STEPS.find((step) => step.slug === slug)
}

export function stepById(id: number): StepDefinition | undefined {
  return STEPS.find((step) => step.id === id)
}

export interface OnboardingState {
  /** Ultimo passo concluido (0 = nenhum). */
  completedStep: number
  skippedSteps: readonly number[]
  published: boolean
}

/**
 * Onde a pessoa deve retomar (regra O-02).
 *
 * O passo seguinte ao ultimo concluido, saltando os que nao existem no produto.
 */
export function resumeStep(state: OnboardingState): StepDefinition {
  if (state.published) return VISIBLE_STEPS[VISIBLE_STEPS.length - 1]!
  return VISIBLE_STEPS.find((step) => step.id > state.completedStep) ?? VISIBLE_STEPS[0]!
}

/** Posicao no percurso real, para a barra de progresso. */
export function progressOf(step: StepDefinition): { position: number; total: number } {
  return {
    position: positionOf(step),
    total: VISIBLE_STEPS.length,
  }
}

function positionOf(step: StepDefinition): number {
  return VISIBLE_STEPS.findIndex((s) => s.id === step.id) + 1
}

/**
 * Pode avancar para este passo?
 *
 * Navegar para tras e sempre permitido (O-03); para a frente, so ate onde a pessoa
 * retomaria. Sem isto, alguem podia chegar a publicacao sem servicos.
 *
 * A comparacao e feita na POSICAO do percurso real, e nunca em aritmetica sobre os
 * identificadores. Os identificadores seguem a numeracao da especificacao e tem buracos
 * — o passo 7 nao existe no produto — pelo que `step.id <= completedStep + 1` recusava
 * o passo 8 a quem tinha concluido o 6. Como `resumeStep` mandava para esse mesmo passo,
 * o resultado era um ciclo de redirecionamentos.
 *
 * Derivar de `resumeStep` em vez de reimplementar a regra e o que impede as duas de
 * voltarem a divergir.
 */
export function canEnter(step: StepDefinition, state: OnboardingState): boolean {
  if (state.published) return true
  return positionOf(step) <= positionOf(resumeStep(state))
}

/** Requisitos por cumprir antes de poder publicar (passo 9). */
export interface PublishBlockers {
  missingCategory: boolean
  missingServices: boolean
  missingHours: boolean
}

export function canPublish(blockers: PublishBlockers): boolean {
  return !blockers.missingCategory && !blockers.missingServices && !blockers.missingHours
}

export function publishBlockerMessages(blockers: PublishBlockers): string[] {
  const messages: string[] = []
  if (blockers.missingCategory) messages.push('Escolhe a tua atividade principal.')
  if (blockers.missingServices) messages.push('Precisas de pelo menos um servico com preco e duracao.')
  if (blockers.missingHours) messages.push('Precisas de pelo menos um dia de trabalho definido.')
  return messages
}
