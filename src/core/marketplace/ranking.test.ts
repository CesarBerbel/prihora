import { describe, expect, it } from 'vitest'
import {
  applyAvailabilityFilter,
  DEFAULT_WEIGHTS,
  rankProfessionals,
  scoreCandidate,
  type RankingCandidate,
} from './ranking'

const NOW = Date.parse('2026-08-19T10:00:00Z')
const ctx = { weights: DEFAULT_WEIGHTS, now: NOW, immediateSearch: false }

const base: RankingCandidate = {
  professionalId: 'a',
  matchScore: 1,
  distanceKm: 2,
  hoursToFirstSlot: 24,
  ratingAvg: null,
  ratingCount: 0,
  reliabilityScore: 0.5,
  medianResponseMinutes: 60,
  completenessScore: 70,
  returningClients: 0,
  dormant: false,
  availableNow: false,
  publishedAt: new Date(NOW - 200 * 86_400_000),
  manualBoost: 0,
}

const candidate = (patch: Partial<RankingCandidate>): RankingCandidate => ({ ...base, ...patch })

describe('fatores', () => {
  it('quem esta mais perto pontua mais', () => {
    const perto = scoreCandidate(candidate({ distanceKm: 0.5 }), ctx)
    const longe = scoreCandidate(candidate({ distanceKm: 20 }), ctx)
    expect(perto.factors.proximity).toBeGreaterThan(longe.factors.proximity!)
  })

  it('quem tem vaga mais cedo pontua mais', () => {
    const hoje = scoreCandidate(candidate({ hoursToFirstSlot: 2 }), ctx)
    const semana = scoreCandidate(candidate({ hoursToFirstSlot: 168 }), ctx)
    expect(hoje.factors.availability).toBeGreaterThan(semana.factors.availability!)
    // Sem disponibilidade nenhuma, o fator anula-se.
    expect(scoreCandidate(candidate({ hoursToFirstSlot: null }), ctx).factors.availability).toBe(0)
  })

  it('RN-105 — abaixo de tres avaliacoes a nota nao conta', () => {
    const duas = scoreCandidate(candidate({ ratingAvg: 5, ratingCount: 2 }), ctx)
    const tres = scoreCandidate(candidate({ ratingAvg: 5, ratingCount: 3 }), ctx)
    expect(duas.factors.quality).toBe(0)
    expect(tres.factors.quality).toBeGreaterThan(0)
  })

  it('uma media alta com pouco volume nao vence uma boa com muito', () => {
    // 5,0 com tres avaliacoes contra 4,8 com duzentas.
    const nova = scoreCandidate(candidate({ ratingAvg: 5, ratingCount: 3 }), ctx)
    const estabelecida = scoreCandidate(candidate({ ratingAvg: 4.8, ratingCount: 200 }), ctx)
    expect(estabelecida.factors.quality).toBeGreaterThan(nova.factors.quality!)
  })

  it('RN-113 — a dormencia penaliza', () => {
    const ativo = scoreCandidate(candidate({}), ctx)
    const dormente = scoreCandidate(candidate({ dormant: true }), ctx)
    expect(dormente.score).toBeLessThan(ativo.score)
    expect(dormente.factors.dormancy).toBe(-DEFAULT_WEIGHTS.dormancyPenalty)
  })

  it('RN-053 — o boost de "disponivel agora" so conta em buscas imediatas', () => {
    const semFiltro = scoreCandidate(candidate({ availableNow: true }), ctx)
    const comFiltro = scoreCandidate(candidate({ availableNow: true }), {
      ...ctx,
      immediateSearch: true,
    })
    expect(semFiltro.factors.availableNow).toBe(0)
    expect(comFiltro.factors.availableNow).toBe(DEFAULT_WEIGHTS.availableNowBoost)
  })

  it('RN-125 — quem acabou de publicar tem exposicao protegida, que decai', () => {
    const ontem = scoreCandidate(candidate({ publishedAt: new Date(NOW - 86_400_000) }), ctx)
    const ha20dias = scoreCandidate(candidate({ publishedAt: new Date(NOW - 20 * 86_400_000) }), ctx)
    const ha60dias = scoreCandidate(candidate({ publishedAt: new Date(NOW - 60 * 86_400_000) }), ctx)

    expect(ontem.factors.newcomer).toBeGreaterThan(ha20dias.factors.newcomer!)
    // Passados 30 dias a protecao acaba.
    expect(ha60dias.factors.newcomer).toBe(0)
  })

  it('RN-124 — nao existe nenhum fator de receita', () => {
    const factors = Object.keys(scoreCandidate(base, ctx).factors)
    for (const forbidden of ['paid', 'sponsored', 'revenue', 'plan', 'subscription']) {
      expect(factors).not.toContain(forbidden)
    }
  })
})

describe('ordenacao', () => {
  it('a ordem e determinista para entradas iguais', () => {
    const candidates = [candidate({ professionalId: 'b' }), candidate({ professionalId: 'a' })]
    // Duas chamadas com o mesmo input dao a mesma ordem — nao ha desempate aleatorio.
    expect(rankProfessionals(candidates, ctx).map((r) => r.professionalId)).toEqual(['a', 'b'])
    expect(rankProfessionals(candidates, ctx).map((r) => r.professionalId)).toEqual(['a', 'b'])
  })

  it('quem responde a busca e tem vaga hoje fica a frente de quem nao tem', () => {
    const ranked = rankProfessionals(
      [
        candidate({ professionalId: 'sem-vaga', hoursToFirstSlot: null }),
        candidate({ professionalId: 'com-vaga', hoursToFirstSlot: 3 }),
      ],
      ctx,
    )
    expect(ranked[0]!.professionalId).toBe('com-vaga')
  })

  it('RN-122 — com filtro temporal, quem nao tem vaga nao aparece', () => {
    const candidates = [
      candidate({ professionalId: 'sem-vaga', hoursToFirstSlot: null }),
      candidate({ professionalId: 'com-vaga', hoursToFirstSlot: 3 }),
    ]

    expect(applyAvailabilityFilter(candidates, true).map((c) => c.professionalId)).toEqual([
      'com-vaga',
    ])
    // Sem filtro temporal, aparece — com indicacao do proximo horario livre.
    expect(applyAvailabilityFilter(candidates, false)).toHaveLength(2)
  })

  it('o destaque manual entra como fator explicito e somavel', () => {
    const semDestaque = scoreCandidate(candidate({}), ctx)
    const comDestaque = scoreCandidate(candidate({ manualBoost: 2 }), ctx)
    expect(comDestaque.score - semDestaque.score).toBeCloseTo(2)
  })
})
