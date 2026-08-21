/**
 * Score de completude do perfil (RN-110).
 *
 * Puro de proposito: o painel mostra sempre o que falta para o proximo patamar, com
 * accao direta para cada item (RN-112), e o marketplace usa o mesmo numero para decidir
 * a listagem (RN-061, RN-111). Se fossem dois calculos, divergiriam — e o profissional
 * veria "faltam 15 pontos" ao lado de "o seu perfil nao esta listado" sem perceber porque.
 */

export interface CompletenessInput {
  readonly hasAvatar: boolean
  readonly bioLength: number
  readonly categoryCount: number
  readonly specialtyCount: number
  /** Servicos ativos com preco e duracao definidos. */
  readonly activeServicesWithPrice: number
  /** Dias da semana distintos com pelo menos um intervalo de trabalho. */
  readonly weekdaysWithHours: number
  readonly hasGeocodedLocation: boolean
  readonly portfolioItems: number
  readonly hasCancellationPolicy: boolean
}

export interface CompletenessItem {
  readonly key: string
  readonly label: string
  readonly points: number
  readonly done: boolean
  /** Para onde levar o profissional para resolver o item (RN-112). */
  readonly href: string
  /** Progresso quando o item e contavel, para mostrar "2 de 3". */
  readonly progress?: { readonly current: number; readonly required: number }
}

export interface Completeness {
  readonly score: number
  readonly items: readonly CompletenessItem[]
  /** RN-061: limiar de listagem no marketplace. */
  readonly listable: boolean
  /** Pontos que faltam para atingir o limiar; 0 quando ja la esta. */
  readonly pointsToThreshold: number
}

/** RN-111. */
export const LISTING_THRESHOLD = 70

export function computeCompleteness(input: CompletenessInput): Completeness {
  const items: CompletenessItem[] = [
    {
      key: 'avatar',
      label: 'Foto de perfil',
      points: 10,
      done: input.hasAvatar,
      href: '/painel/perfil',
    },
    {
      key: 'bio',
      label: 'Apresentacao com pelo menos 80 caracteres',
      points: 10,
      done: input.bioLength >= 80,
      href: '/painel/perfil',
      progress: { current: input.bioLength, required: 80 },
    },
    {
      key: 'categoria',
      label: 'Uma categoria e uma especialidade',
      points: 10,
      done: input.categoryCount >= 1 && input.specialtyCount >= 1,
      href: '/painel/perfil',
    },
    {
      key: 'servicos',
      label: 'Tres servicos ativos com preco e duracao',
      points: 20,
      done: input.activeServicesWithPrice >= 3,
      href: '/painel/servicos',
      progress: { current: input.activeServicesWithPrice, required: 3 },
    },
    {
      key: 'horarios',
      label: 'Horario definido em pelo menos tres dias',
      points: 20,
      done: input.weekdaysWithHours >= 3,
      href: '/painel/horarios',
      progress: { current: input.weekdaysWithHours, required: 3 },
    },
    {
      key: 'localizacao',
      label: 'Morada validada no mapa',
      points: 10,
      done: input.hasGeocodedLocation,
      href: '/painel/perfil',
    },
    {
      key: 'portfolio',
      label: 'Tres trabalhos no portfolio',
      points: 15,
      done: input.portfolioItems >= 3,
      href: '/painel/perfil',
      progress: { current: input.portfolioItems, required: 3 },
    },
    {
      key: 'politicas',
      label: 'Politica de cancelamento definida',
      points: 5,
      done: input.hasCancellationPolicy,
      href: '/painel/horarios',
    },
  ]

  const score = items.reduce((sum, item) => sum + (item.done ? item.points : 0), 0)

  return {
    score,
    items,
    listable: score >= LISTING_THRESHOLD,
    pointsToThreshold: Math.max(0, LISTING_THRESHOLD - score),
  }
}

/**
 * O que falta, do mais barato ao mais caro em esforco relativo ao que vale.
 *
 * Ordenar por pontos apenas mandaria o profissional carregar tres fotos antes de
 * escrever uma linha de apresentacao. A ordem aqui e por pontos-por-esforco, definida
 * a mao — e uma decisao de produto, nao um calculo.
 */
const EFFORT_ORDER = ['politicas', 'categoria', 'bio', 'avatar', 'localizacao', 'horarios', 'servicos', 'portfolio']

export function missingItems(completeness: Completeness): CompletenessItem[] {
  return completeness.items
    .filter((item) => !item.done)
    .sort((a, b) => EFFORT_ORDER.indexOf(a.key) - EFFORT_ORDER.indexOf(b.key))
}
