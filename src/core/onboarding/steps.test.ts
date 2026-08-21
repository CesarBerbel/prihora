import { describe, expect, it } from 'vitest'
import {
  canEnter,
  canPublish,
  progressOf,
  publishBlockerMessages,
  resumeStep,
  stepById,
  stepBySlug,
  STEPS,
  VISIBLE_STEPS,
} from './steps'
import { defaultLunch, defaultWeek, lunchRule, suggestBios, weeklyHours } from './schedule'

describe('percurso (doc 13, §13.4)', () => {
  it('tres passos obrigatorios, os outros saltaveis', () => {
    const required = STEPS.filter((s) => s.required).map((s) => s.slug)
    // Registo, atividade, servicos, horarios e publicar; os tres do meio sao o minimo
    // para existir disponibilidade.
    expect(required).toEqual(['registo', 'atividade', 'servicos', 'horarios', 'publicar'])

    for (const step of STEPS.filter((s) => !s.required && !s.unavailable)) {
      // Um passo saltavel tem de dizer o que se perde ao salta-lo.
      expect(step.skipCost).toBeTruthy()
    }
  })

  it('o percurso real cabe no orcamento de 7 minutos de §13.4', () => {
    // Nota: a tabela de §13.4 soma 480 s (8 min), embora o texto acima dela declare um
    // orcamento total de 7 minutos — a especificacao contradiz-se em 60 segundos. O
    // percurso que existe no produto (sem o portfolio) soma 390 s e cabe nos dois.
    expect(STEPS.reduce((sum, step) => sum + step.budgetSeconds, 0)).toBe(480)

    const real = VISIBLE_STEPS.reduce((sum, step) => sum + step.budgetSeconds, 0)
    expect(real).toBeLessThanOrEqual(7 * 60)
  })

  it('§13.3 — a barra mostra o percurso real, nao os nove passos', () => {
    expect(STEPS).toHaveLength(9)
    // O portfolio ainda nao existe no produto, por isso nao entra no percurso.
    expect(VISIBLE_STEPS).toHaveLength(8)
    expect(VISIBLE_STEPS.map((s) => s.slug)).not.toContain('portfolio')
    expect(stepById(7)?.unavailable).toBeTruthy()
    expect(stepBySlug('portfolio')).toBeUndefined()
  })

  it('a posicao na barra conta apenas os passos que a pessoa vai fazer', () => {
    expect(progressOf(stepBySlug('registo')!)).toEqual({ position: 1, total: 8 })
    // O passo 8 da especificacao e o 7.o do percurso real.
    expect(progressOf(stepBySlug('politicas')!)).toEqual({ position: 7, total: 8 })
    expect(progressOf(stepBySlug('publicar')!)).toEqual({ position: 8, total: 8 })
  })
})

describe('retoma (O-02, O-03)', () => {
  const state = (completedStep: number, published = false) => ({
    completedStep,
    skippedSteps: [],
    published,
  })

  it('retoma no passo seguinte ao ultimo concluido', () => {
    expect(resumeStep(state(0)).slug).toBe('registo')
    expect(resumeStep(state(4)).slug).toBe('horarios')
  })

  it('salta o passo que nao existe no produto', () => {
    // Concluido o 6, o seguinte seria o portfolio — que nao existe.
    expect(resumeStep(state(6)).slug).toBe('politicas')
  })

  it('quem ja publicou vai para o ultimo passo', () => {
    expect(resumeStep(state(9, true)).slug).toBe('publicar')
  })

  it('O-03 — navegar para tras e sempre permitido; para a frente, nao', () => {
    const meio = state(4)
    expect(canEnter(stepBySlug('atividade')!, meio)).toBe(true)
    expect(canEnter(stepBySlug('horarios')!, meio)).toBe(true)
    // Publicar sem ter passado pelos horarios nao pode acontecer.
    expect(canEnter(stepBySlug('publicar')!, meio)).toBe(false)
  })

  /**
   * A invariante que impede o ciclo de redirecionamentos.
   *
   * A pagina de cada passo faz duas coisas: se `canEnter` recusar, redireciona para
   * `resumeStep`. Se alguma vez existir um estado em que `resumeStep` aponta para um
   * passo que `canEnter` recusa, esse redirecionamento aponta para si proprio e o
   * navegador desiste — foi exactamente o que aconteceu com o passo 8, porque o 7 nao
   * existe no produto e a regra antiga somava 1 ao identificador.
   */
  it('para qualquer estado, e possivel entrar no passo onde se retoma', () => {
    for (let completed = 0; completed <= 9; completed++) {
      for (const published of [false, true]) {
        const current = state(completed, published)
        expect(
          canEnter(resumeStep(current), current),
          `retoma inacessivel com ${completed} concluido(s), publicado=${published}`,
        ).toBe(true)
      }
    }
  })

  it('quem concluiu o passo 6 entra nas politicas, apesar de o 7 nao existir', () => {
    // O caso concreto: o portfolio (7) esta fora do percurso, por isso o passo seguinte
    // ao 6 e o 8. Aritmetica sobre identificadores dava `8 <= 7` e recusava.
    const depoisDoPerfil = state(6)
    expect(resumeStep(depoisDoPerfil).slug).toBe('politicas')
    expect(canEnter(stepBySlug('politicas')!, depoisDoPerfil)).toBe(true)
    // E continua a nao deixar saltar para a publicacao.
    expect(canEnter(stepBySlug('publicar')!, depoisDoPerfil)).toBe(false)
  })
})

describe('requisitos de publicacao', () => {
  it('exige atividade, um servico e horario', () => {
    expect(canPublish({ missingCategory: false, missingServices: false, missingHours: false })).toBe(true)
    expect(canPublish({ missingCategory: false, missingServices: true, missingHours: false })).toBe(false)

    const messages = publishBlockerMessages({
      missingCategory: true,
      missingServices: true,
      missingHours: true,
    })
    expect(messages).toHaveLength(3)
  })
})

describe('horario predefinido (§13.6)', () => {
  const unhas = {
    weekdays: [2, 3, 4, 5, 6],
    start: '10:00',
    end: '19:00',
    saturdayEnd: '17:00',
    lunch: ['13:00', '14:00'] as [string, string],
  }

  it('liga terca a sabado e deixa a segunda fechada', () => {
    const week = defaultWeek(unhas)
    expect(week.filter((d) => d.enabled).map((d) => d.weekday)).toEqual([2, 3, 4, 5, 6])
    expect(week[1]!.enabled).toBe(false)
    expect(week[0]!.enabled).toBe(false)
  })

  it('sabado fecha mais cedo quando a categoria o diz', () => {
    const week = defaultWeek(unhas)
    expect(week[6]).toMatchObject({ start: '10:00', end: '17:00' })
    expect(week[2]).toMatchObject({ start: '10:00', end: '19:00' })
  })

  it('a pausa e um bloqueio recorrente nos dias de trabalho', () => {
    const lunch = defaultLunch(unhas)!
    expect(lunch).toMatchObject({ start: '13:00', end: '14:00' })
    expect(lunchRule(lunch)).toBe('FREQ=WEEKLY;BYDAY=TU,WE,TH,FR,SA')
  })

  it('categorias sem pausa nao inventam uma', () => {
    expect(defaultLunch({ weekdays: [2, 3], start: '12:00', end: '20:00' })).toBeNull()
  })

  it('conta as horas semanais ja sem a pausa', () => {
    // Ter a sex: 9 h cada, menos 1 h de almoco = 8 h. Sabado: 7 h menos 1 h = 6 h.
    expect(weeklyHours(defaultWeek(unhas), defaultLunch(unhas))).toBe(38)
  })

  it('sem pausa, conta o horario inteiro', () => {
    const semPausa = { weekdays: [2, 3, 4, 5, 6], start: '12:00', end: '20:00' }
    expect(weeklyHours(defaultWeek(semPausa), defaultLunch(semPausa))).toBe(40)
  })

  it('um horario absurdo produz um numero absurdo, que e o sinal de erro', () => {
    const week = defaultWeek({ weekdays: [2], start: '09:00', end: '11:00' })
    // Quem ve "2 horas por semana" percebe imediatamente que se enganou (§13.5).
    expect(weeklyHours(week, null)).toBe(2)
  })
})

describe('sugestoes de texto', () => {
  it('nunca afirmam nada que nao se saiba', () => {
    const bios = suggestBios('Unhas', 'Lisboa')
    expect(bios).toHaveLength(3)
    for (const bio of bios) {
      expect(bio).toContain('Lisboa')
      // §13.4: afirmacoes quantificadas so entram com dados reais.
      expect(bio).not.toMatch(/\d+\s*%/)
    }
  })
})
