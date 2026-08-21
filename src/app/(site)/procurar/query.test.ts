import { describe, expect, it } from 'vitest'
import { coarse, toQuery } from './query'

const base = { chosen: [] as string[], term: '', when: 'qualquer', locality: '', geo: null }

describe('a URL da busca', () => {
  it('nada escolhido nao produz parametros nenhuns', () => {
    expect(toQuery(base)).toBe('')
  })

  it('cada categoria escolhida entra como uma ocorrencia', () => {
    expect(toQuery({ ...base, chosen: ['unhas', 'cabelo'] })).toBe('categoria=unhas&categoria=cabelo')
  })

  it('campos vazios e o "quando" por omissao ficam de fora', () => {
    // Uma busca partilhada deve mostrar o que foi escolhido e nada mais.
    expect(toQuery({ ...base, chosen: ['unhas'], term: '   ', locality: '  ', when: 'qualquer' }))
      .toBe('categoria=unhas')
  })

  it('o texto e a localidade entram sem espacos a volta', () => {
    expect(toQuery({ ...base, term: '  loiros ', locality: ' Braga ' })).toBe('q=loiros&onde=Braga')
  })

  it('as coordenadas viajam com as duas partes ou nenhuma', () => {
    expect(toQuery({ ...base, geo: { lat: 38.756, lng: -9.144 } })).toBe('lat=38.756&lng=-9.144')
    expect(toQuery({ ...base, geo: null })).not.toContain('lat')
  })

  it('a posicao e arredondada a cerca de 100 metros antes de entrar na URL', () => {
    // O que nao e arredondado aqui acaba nos registos do servidor com sete casas.
    expect(coarse(38.7566123)).toBe(38.757)
    expect(coarse(-9.1442987)).toBe(-9.144)
  })

  /**
   * O formulario compara a URL que produziria com a URL em que esta, para saber se o
   * historico mudou por fora. Se a mesma escolha produzisse duas cadeias diferentes,
   * essa comparacao dispararia sozinha e o formulario reporia estado a cada renderizacao.
   */
  it('a mesma escolha produz sempre a mesma cadeia', () => {
    const snapshot = {
      chosen: ['unhas', 'cabelo'],
      term: 'gel',
      when: 'hoje',
      locality: 'Lisboa',
      geo: { lat: 38.756, lng: -9.144 },
    }
    expect(toQuery(snapshot)).toBe(toQuery({ ...snapshot }))
  })
})
