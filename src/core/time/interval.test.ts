import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  clampTo,
  contains,
  containsAny,
  intersect,
  longestMinutes,
  merge,
  overlaps,
  subtract,
  totalMinutes,
  type Interval,
} from './interval'

const M = 60_000
const iv = (fromMin: number, toMin: number): Interval => ({ from: fromMin * M, to: toMin * M })

/** Gerador de intervalos nao vazios, em minutos, dentro de um dia. */
const arbInterval = fc
  .tuple(fc.integer({ min: 0, max: 1440 }), fc.integer({ min: 1, max: 240 }))
  .map(([from, len]) => iv(from, from + len))

const arbIntervals = fc.array(arbInterval, { maxLength: 12 })

describe('overlaps', () => {
  it('trata intervalos contiguos como nao sobrepostos', () => {
    // A razao de ser dos intervalos semiabertos (doc 12, 12.3).
    expect(overlaps(iv(600, 660), iv(660, 720))).toBe(false)
  })

  it('deteta sobreposicao parcial em qualquer sentido', () => {
    expect(overlaps(iv(600, 660), iv(630, 690))).toBe(true)
    expect(overlaps(iv(630, 690), iv(600, 660))).toBe(true)
  })

  it('deteta contencao', () => {
    expect(overlaps(iv(600, 720), iv(620, 640))).toBe(true)
  })
})

describe('contains', () => {
  it('aceita fronteiras coincidentes', () => {
    expect(contains(iv(540, 780), iv(540, 780))).toBe(true)
    expect(contains(iv(540, 780), iv(540, 600))).toBe(true)
  })

  it('recusa transbordo', () => {
    expect(contains(iv(540, 780), iv(720, 810))).toBe(false)
  })

  it('containsAny procura em toda a lista', () => {
    const windows = [iv(540, 780), iv(870, 1140)]
    expect(containsAny(windows, iv(900, 960))).toBe(true)
    // Caso-limite 4: o servico nao pode atravessar o intervalo entre janelas.
    expect(containsAny(windows, iv(770, 890))).toBe(false)
  })
})

describe('merge', () => {
  it('funde intervalos contiguos', () => {
    // Caso-limite 3: 09:00-13:00 e 13:00-19:00 formam uma unica janela.
    expect(merge([iv(540, 780), iv(780, 1140)])).toEqual([iv(540, 1140)])
  })

  it('mantem separados intervalos com folga real', () => {
    // Caso-limite 4: 09:00-13:00 e 14:30-19:00.
    expect(merge([iv(540, 780), iv(870, 1140)])).toEqual([iv(540, 780), iv(870, 1140)])
  })

  it('descarta intervalos vazios e invertidos', () => {
    expect(merge([iv(600, 600), { from: 10, to: 5 }, iv(540, 600)])).toEqual([iv(540, 600)])
  })

  it('normaliza independentemente da ordem de entrada', () => {
    fc.assert(
      fc.property(arbIntervals, (list) => {
        const shuffled = [...list].reverse()
        expect(merge(shuffled)).toEqual(merge(list))
      }),
    )
  })
})

describe('subtract', () => {
  it('remove apenas a parte sobreposta', () => {
    // Caso-limite 5.
    expect(subtract([iv(540, 780)], [iv(700, 900)])).toEqual([iv(540, 700)])
  })

  it('parte um intervalo em dois', () => {
    expect(subtract([iv(540, 1140)], [iv(780, 870)])).toEqual([iv(540, 780), iv(870, 1140)])
  })

  it('devolve vazio quando o buraco cobre tudo', () => {
    expect(subtract([iv(540, 780)], [iv(0, 1440)])).toEqual([])
  })

  it('P6 — nunca produz intervalos negativos, invertidos ou vazios', () => {
    fc.assert(
      fc.property(arbIntervals, arbIntervals, (base, holes) => {
        for (const r of subtract(merge(base), merge(holes))) {
          expect(r.to).toBeGreaterThan(r.from)
        }
      }),
    )
  })

  it('P7 — a ordem de aplicacao dos obstaculos nao altera o resultado', () => {
    fc.assert(
      fc.property(arbIntervals, arbIntervals, (base, holes) => {
        const forward = subtract(base, holes)
        const backward = subtract(base, [...holes].reverse())
        expect(forward).toEqual(backward)
      }),
    )
  })

  it('o resultado nunca interseta os buracos', () => {
    fc.assert(
      fc.property(arbIntervals, arbIntervals, (base, holes) => {
        const free = subtract(base, holes)
        for (const f of free) {
          for (const h of holes) expect(overlaps(f, h)).toBe(false)
        }
      }),
    )
  })

  it('o resultado esta sempre contido na base', () => {
    fc.assert(
      fc.property(arbIntervals, arbIntervals, (base, holes) => {
        const merged = merge(base)
        for (const f of subtract(base, holes)) {
          expect(merged.some((b) => contains(b, f))).toBe(true)
        }
      }),
    )
  })
})

describe('intersect', () => {
  it('devolve a parte comum', () => {
    expect(intersect([iv(540, 780)], [iv(700, 900)])).toEqual([iv(700, 780)])
  })

  it('e comutativo', () => {
    fc.assert(
      fc.property(arbIntervals, arbIntervals, (a, b) => {
        expect(intersect(a, b)).toEqual(intersect(b, a))
      }),
    )
  })

  it('clampTo restringe a uma janela', () => {
    expect(clampTo([iv(0, 1440)], iv(540, 780))).toEqual([iv(540, 780)])
    expect(clampTo([iv(0, 1440)], iv(10, 10))).toEqual([])
  })
})

describe('metricas', () => {
  it('soma e maior bloco alimentam o indice de dias', () => {
    const free = [iv(540, 780), iv(870, 1140)]
    expect(totalMinutes(free)).toBe(510)
    expect(longestMinutes(free)).toBe(270)
  })
})
