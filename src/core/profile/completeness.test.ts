import { describe, expect, it } from 'vitest'
import { computeCompleteness, LISTING_THRESHOLD, missingItems } from './completeness'
import {
  canChangeSlug,
  finalSlug,
  redirectExpiryFor,
  suggestSlug,
  typeSlug,
  validateSlugFormat,
} from './slug'

const EMPTY = {
  hasAvatar: false,
  bioLength: 0,
  categoryCount: 0,
  specialtyCount: 0,
  activeServicesWithPrice: 0,
  weekdaysWithHours: 0,
  hasGeocodedLocation: false,
  portfolioItems: 0,
  hasCancellationPolicy: false,
}

const COMPLETE = {
  hasAvatar: true,
  bioLength: 120,
  categoryCount: 1,
  specialtyCount: 2,
  activeServicesWithPrice: 3,
  weekdaysWithHours: 5,
  hasGeocodedLocation: true,
  portfolioItems: 3,
  hasCancellationPolicy: true,
}

describe('score de completude (RN-110)', () => {
  it('um perfil vazio vale zero e nao e listavel', () => {
    const result = computeCompleteness(EMPTY)
    expect(result.score).toBe(0)
    expect(result.listable).toBe(false)
    expect(result.pointsToThreshold).toBe(LISTING_THRESHOLD)
  })

  it('um perfil completo vale exatamente 100', () => {
    const result = computeCompleteness(COMPLETE)
    expect(result.score).toBe(100)
    expect(result.listable).toBe(true)
    expect(result.pointsToThreshold).toBe(0)
    expect(missingItems(result)).toEqual([])
  })

  it('a soma de todos os itens da 100', () => {
    const total = computeCompleteness(EMPTY).items.reduce((sum, item) => sum + item.points, 0)
    expect(total).toBe(100)
  })

  it('atribui os pontos exatos de cada item da tabela', () => {
    const points = (input: Partial<typeof EMPTY>) => computeCompleteness({ ...EMPTY, ...input }).score
    expect(points({ hasAvatar: true })).toBe(10)
    expect(points({ bioLength: 80 })).toBe(10)
    expect(points({ categoryCount: 1, specialtyCount: 1 })).toBe(10)
    expect(points({ activeServicesWithPrice: 3 })).toBe(20)
    expect(points({ weekdaysWithHours: 3 })).toBe(20)
    expect(points({ hasGeocodedLocation: true })).toBe(10)
    expect(points({ portfolioItems: 3 })).toBe(15)
    expect(points({ hasCancellationPolicy: true })).toBe(5)
  })

  it('exige os limiares completos, nao o progresso parcial', () => {
    const partial = computeCompleteness({
      ...EMPTY,
      bioLength: 79,
      activeServicesWithPrice: 2,
      weekdaysWithHours: 2,
      portfolioItems: 2,
      categoryCount: 1, // sem especialidade
    })
    expect(partial.score).toBe(0)
  })

  it('US-042 — com 55 pontos indica exatamente o que falta', () => {
    // Bio, categoria, servicos e horarios: 10 + 10 + 20 + 20 = 60. Tiramos a bio.
    const result = computeCompleteness({
      ...EMPTY,
      categoryCount: 1,
      specialtyCount: 1,
      activeServicesWithPrice: 3,
      weekdaysWithHours: 3,
      hasCancellationPolicy: true,
    })
    expect(result.score).toBe(55)
    expect(result.listable).toBe(false)
    expect(result.pointsToThreshold).toBe(15)

    const missing = missingItems(result)
    expect(missing.map((i) => i.key)).toEqual(['bio', 'avatar', 'localizacao', 'portfolio'])
    // Cada item aponta para onde se resolve (RN-112).
    for (const item of missing) expect(item.href).toMatch(/^\/painel\//)
  })

  it('o limiar de listagem e 70 (RN-061, RN-111)', () => {
    const at70 = computeCompleteness({
      ...EMPTY,
      hasAvatar: true,
      bioLength: 80,
      activeServicesWithPrice: 3,
      weekdaysWithHours: 3,
      hasGeocodedLocation: true,
    })
    expect(at70.score).toBe(70)
    expect(at70.listable).toBe(true)
  })
})

describe('link publico (RN-006, RN-007)', () => {
  it('sugere um slug legivel a partir do nome', () => {
    expect(suggestSlug('Ana Ribeiro')).toBe('ana-ribeiro')
    expect(suggestSlug('Studio Béla & Cia.')).toBe('studio-bela-cia')
    expect(suggestSlug('ana@exemplo.pt')).toBe('ana')
  })

  it('normaliza enquanto se escreve: espaco vira hifen', () => {
    expect(typeSlug('Ana Ribeiro')).toBe('ana-ribeiro')
    expect(typeSlug('Studio Béla & Cia.')).toBe('studio-bela-cia-')
    // Maiusculas, acentos e pontuacao resolvem-se todos da mesma maneira.
    expect(typeSlug('Inês Côrte-Real')).toBe('ines-corte-real')
    // Hifen inicial nunca chega a aparecer: SLUG_PATTERN nao o admite.
    expect(typeSlug('  ana')).toBe('ana')
    expect(typeSlug('ana'.padEnd(80, 'x')).length).toBe(60)
  })

  it('o hifen final sobrevive a escrita e desaparece na submissao', () => {
    // Esta e a unica diferenca entre as duas, e a razao de existirem separadas: quem
    // escreveu "ana " ainda vai escrever "ribeiro". Se `typeSlug` cortasse aqui, o
    // hifen desaparecia no instante em que e digitado e o resultado era "anaribeiro".
    expect(typeSlug('ana ')).toBe('ana-')
    expect(typeSlug('ana ') + typeSlug('ribeiro')).toBe('ana-ribeiro')

    // Na submissao ja nao ha nada por escrever, por isso corta-se.
    expect(finalSlug('ana ')).toBe('ana')
    expect(finalSlug('ana - ')).toBe('ana')
  })

  it('o servidor normaliza o mesmo que o ecra', () => {
    // As duas caixas tem de concordar: um pedido feito fora do formulario nao pode
    // seguir regras diferentes das que a pessoa viu ao escrever.
    for (const input of ['Ana Ribeiro', 'ana  ribeiro', ' Ana_Ribeiro ', 'Ana--Ribeiro']) {
      expect(finalSlug(input)).toBe('ana-ribeiro')
      expect(validateSlugFormat(finalSlug(input))).toBeNull()
    }
  })

  it('recusa formatos invalidos', () => {
    expect(validateSlugFormat('ab')).toBe('MUITO_CURTO')
    expect(validateSlugFormat('a'.repeat(61))).toBe('MUITO_LONGO')
    expect(validateSlugFormat('Ana-Ribeiro')).toBe('CARACTERES_INVALIDOS')
    expect(validateSlugFormat('-ana')).toBe('CARACTERES_INVALIDOS')
    expect(validateSlugFormat('ana-')).toBe('CARACTERES_INVALIDOS')
    expect(validateSlugFormat('ana ribeiro')).toBe('CARACTERES_INVALIDOS')
    expect(validateSlugFormat('ana-ribeiro')).toBeNull()
  })

  const NOW = Date.parse('2026-08-19T10:00:00Z')
  const day = 86_400_000

  it('antes de publicar nao ha periodo de carencia, mas o limite anual mantem-se', () => {
    expect(canChangeSlug({ publishedAt: null, changesLastYear: 0, now: NOW })).toMatchObject({
      allowed: true,
    })
    // RN-006 nao abre excecao ao limite de 2 por ano para perfis por publicar.
    expect(canChangeSlug({ publishedAt: null, changesLastYear: 2, now: NOW })).toMatchObject({
      allowed: false,
      reason: 'LIMITE_ANUAL',
    })
  })

  it('e imutavel nos primeiros 30 dias apos a publicacao', () => {
    const publishedAt = NOW - 10 * day
    const result = canChangeSlug({ publishedAt, changesLastYear: 0, now: NOW })
    expect(result).toMatchObject({ allowed: false, reason: 'DENTRO_DOS_30_DIAS' })
    if (!result.allowed && result.reason === 'DENTRO_DOS_30_DIAS') {
      expect(result.availableAt).toBe(publishedAt + 30 * day)
    }
  })

  it('permite no maximo duas alteracoes por ano', () => {
    const publishedAt = NOW - 200 * day
    expect(canChangeSlug({ publishedAt, changesLastYear: 0, now: NOW })).toEqual({
      allowed: true,
      changesLeft: 2,
    })
    expect(canChangeSlug({ publishedAt, changesLastYear: 1, now: NOW })).toEqual({
      allowed: true,
      changesLeft: 1,
    })
    expect(canChangeSlug({ publishedAt, changesLastYear: 2, now: NOW })).toMatchObject({
      allowed: false,
      reason: 'LIMITE_ANUAL',
    })
  })

  it('o redirecionamento do slug antigo dura 12 meses', () => {
    expect(redirectExpiryFor(NOW).toISOString()).toBe('2027-08-19T10:00:00.000Z')
  })
})
