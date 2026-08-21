/**
 * Motor de ranking do marketplace (RN-120 a RN-125).
 *
 * Puro: recebe candidatos ja medidos e devolve-os ordenados. A separacao importa porque
 * o ranking decide quem e visto — e uma decisao de negocio que tem de ser explicavel a
 * quem fica em segundo lugar. Uma funcao pura pode ser testada, versionada e mostrada.
 *
 * RN-124: o ranking NUNCA e influenciado por pagamento fora do slot patrocinado
 * explicito. Nao existe aqui nenhum fator de receita, e nao deve passar a existir.
 */

export interface RankingWeights {
  match: number
  proximity: number
  availability: number
  quality: number
  reliability: number
  responsiveness: number
  completeness: number
  recurrence: number
  dormancyPenalty: number
  availableNowBoost: number
  newcomerBoost: number
}

export interface RankingCandidate {
  professionalId: string
  /** 0–1: quao bem responde a busca (servico, categoria, especialidade). */
  matchScore: number
  distanceKm: number | null
  /** Horas ate ao primeiro slot livre no periodo pedido. `null` = sem disponibilidade. */
  hoursToFirstSlot: number | null
  ratingAvg: number | null
  ratingCount: number
  /** 0–1 (RN-120): taxa de confirmacao, cancelamentos e no-shows. */
  reliabilityScore: number | null
  medianResponseMinutes: number | null
  completenessScore: number
  /** Clientes que voltaram a marcar com este profissional. */
  returningClients: number
  dormant: boolean
  availableNow: boolean
  /** RN-125: exposicao inicial protegida durante 30 dias. */
  publishedAt: Date | null
  /** B2: destaque manual, explicito e auditavel. */
  manualBoost: number
}

export interface RankedProfessional {
  professionalId: string
  score: number
  /** Contribuicao de cada fator. Existe para o ranking ser explicavel, nao para depurar. */
  factors: Record<string, number>
}

/** Raio a partir do qual a proximidade deixa de distinguir seja o que for. */
const DISTANCE_HALF_LIFE_KM = 3
/** Doc 04: a nota agregada so conta a partir de 3 avaliacoes (RN-105). */
const MIN_RATINGS = 3
const NEWCOMER_DAYS = 30

/** Decaimento suave: 0 km vale 1, 3 km vale 0,5, 9 km vale 0,25. */
function proximityScore(distanceKm: number | null): number {
  if (distanceKm === null) return 0
  return DISTANCE_HALF_LIFE_KM / (DISTANCE_HALF_LIFE_KM + Math.max(0, distanceKm))
}

/**
 * Quao cedo ha vaga.
 *
 * Hoje vale 1, amanha 0,7, daqui a uma semana 0,2. E o fator que materializa a promessa
 * do produto: quem tem agenda a serio aparece a frente de quem so tem perfil.
 */
function availabilityScore(hoursToFirstSlot: number | null): number {
  if (hoursToFirstSlot === null) return 0
  return 24 / (24 + Math.max(0, hoursToFirstSlot))
}

/**
 * Qualidade ponderada por volume (RN-120).
 *
 * Uma media de 5,0 com tres avaliacoes nao vale o mesmo que 4,8 com duzentas. A
 * ponderacao bayesiana puxa as amostras pequenas para a media geral em vez de as premiar.
 */
function qualityScore(ratingAvg: number | null, ratingCount: number, priorMean = 4.5): number {
  if (ratingAvg === null || ratingCount < MIN_RATINGS) return 0
  const prior = 10
  const weighted = (ratingAvg * ratingCount + priorMean * prior) / (ratingCount + prior)
  return Math.max(0, (weighted - 1) / 4)
}

/** Responder em 15 minutos vale 1; em 4 horas, perto de zero. */
function responsivenessScore(medianResponseMinutes: number | null): number {
  if (medianResponseMinutes === null) return 0
  return 60 / (60 + Math.max(0, medianResponseMinutes))
}

function recurrenceScore(returningClients: number): number {
  return Math.min(1, returningClients / 10)
}

/**
 * RN-125: exposicao inicial protegida durante 30 dias.
 *
 * Mitiga o arranque a frio — sem isto, um profissional novo nunca sai do fim da lista
 * porque nao tem avaliacoes, e nunca tera avaliacoes porque nunca sai do fim da lista.
 */
function newcomerScore(publishedAt: Date | null, now: number): number {
  if (!publishedAt) return 0
  const days = (now - publishedAt.getTime()) / 86_400_000
  if (days < 0 || days > NEWCOMER_DAYS) return 0
  return 1 - days / NEWCOMER_DAYS
}

export interface RankingContext {
  weights: RankingWeights
  now: number
  /** RN-053: o boost de "disponivel agora" so conta em buscas "agora" ou "hoje". */
  immediateSearch: boolean
}

export function scoreCandidate(
  candidate: RankingCandidate,
  ctx: RankingContext,
): RankedProfessional {
  const w = ctx.weights

  const factors: Record<string, number> = {
    match: w.match * candidate.matchScore,
    proximity: w.proximity * proximityScore(candidate.distanceKm),
    availability: w.availability * availabilityScore(candidate.hoursToFirstSlot),
    quality: w.quality * qualityScore(candidate.ratingAvg, candidate.ratingCount),
    reliability: w.reliability * (candidate.reliabilityScore ?? 0),
    responsiveness: w.responsiveness * responsivenessScore(candidate.medianResponseMinutes),
    completeness: w.completeness * (candidate.completenessScore / 100),
    recurrence: w.recurrence * recurrenceScore(candidate.returningClients),
    // RN-113: quem nao mantem a agenda nao pode continuar a prometer disponibilidade.
    dormancy: candidate.dormant ? -w.dormancyPenalty : 0,
    availableNow:
      ctx.immediateSearch && candidate.availableNow ? w.availableNowBoost : 0,
    newcomer: w.newcomerBoost * newcomerScore(candidate.publishedAt, ctx.now),
    manual: candidate.manualBoost,
  }

  return {
    professionalId: candidate.professionalId,
    score: Object.values(factors).reduce((sum, value) => sum + value, 0),
    factors,
  }
}

/**
 * Ordena os candidatos.
 *
 * O desempate final e pelo identificador, e nao aleatorio: uma ordem que muda entre dois
 * pedidos identicos parece avaria a quem procura e torna impossivel investigar uma
 * reclamacao de "porque e que eu apareco em quarto".
 */
export function rankProfessionals(
  candidates: readonly RankingCandidate[],
  ctx: RankingContext,
): RankedProfessional[] {
  return candidates
    .map((candidate) => scoreCandidate(candidate, ctx))
    .sort((a, b) => b.score - a.score || a.professionalId.localeCompare(b.professionalId))
}

/**
 * RN-122: sem slot disponivel no periodo pedido, o profissional nao aparece nos
 * resultados filtrados por disponibilidade — aparece apenas em listagens sem filtro
 * temporal, com indicacao do proximo horario livre.
 */
export function applyAvailabilityFilter(
  candidates: readonly RankingCandidate[],
  filteredByTime: boolean,
): RankingCandidate[] {
  if (!filteredByTime) return [...candidates]
  return candidates.filter((candidate) => candidate.hoursToFirstSlot !== null)
}

export const DEFAULT_WEIGHTS: RankingWeights = {
  match: 3,
  proximity: 2,
  availability: 2.5,
  quality: 1.5,
  reliability: 1,
  responsiveness: 0.5,
  completeness: 0.5,
  recurrence: 0.5,
  dormancyPenalty: 2,
  availableNowBoost: 1.5,
  newcomerBoost: 0.8,
}
