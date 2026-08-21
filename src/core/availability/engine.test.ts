import { describe, expect, it } from 'vitest'
import { checkSlot, getDayGrid, getFreeIntervals, getSlots, summarizeDay } from './engine'
import { AvailabilityError } from './errors'
import {
  at,
  buildSnapshot,
  exceptionClosed,
  exceptionHours,
  localTimes,
  occupied,
  timeOff,
  TZ,
} from './testing'
import { durationMinutes } from '../time/interval'

/** Quinta-feira. `now` fixo: o motor nunca le o relogio (doc 12, 12.2). */
const DAY = '2026-08-20'
const NOW = at('2026-08-19', '10:00')
const ctx = { now: NOW }
const range = { from: DAY, to: DAY }

const slotsOn = (snapshot: Parameters<typeof getSlots>[0], date = DAY, mode = 'at_venue' as const, context = ctx) =>
  localTimes(getSlots(snapshot, { from: date, to: date }, mode, context).days, date)

const dayOf = (snapshot: Parameters<typeof getSlots>[0], date = DAY) =>
  getSlots(snapshot, { from: date, to: date }, 'at_venue', ctx).days[0]!

describe('geracao de slots', () => {
  it('gera a grelha completa de um dia vazio', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-12:00'] })
    // Servico de 60 min, grelha de 15: o ultimo inicio possivel e as 11:00.
    expect(slotsOn(snapshot)).toEqual(['09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30', '10:45', '11:00'])
  })

  it('caso 17 — a grelha rege o inicio, nao a duracao', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-11:00'], service: { durationMin: 50 } })
    expect(slotsOn(snapshot)).toEqual([
      '09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30', '10:45', '11:00',
    ].filter((t) => t <= '10:10' || t === '10:00'))
  })

  it('respeita a granularidade configurada', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-12:00'], professional: { slotGranularityMin: 60 } })
    expect(slotsOn(snapshot)).toEqual(['09:00', '10:00', '11:00'])
  })

  it('caso 1 — servico mais longo do que qualquer janela nao produz slot parcial', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-11:00'], service: { durationMin: 180 } })
    const day = dayOf(snapshot)
    expect(day.slots).toEqual([])
    expect(day.closedReason).toBe('fully_booked')
  })

  it('caso 3 — janelas contiguas fundem-se e o servico pode atravessar a fronteira', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00', '13:00-19:00'] })
    expect(slotsOn(snapshot)).toContain('12:30')
  })

  it('caso 4 — janelas com intervalo real: o servico nao atravessa o almoco', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00', '14:30-19:00'] })
    const slots = slotsOn(snapshot)
    expect(slots).toContain('12:00')
    expect(slots).not.toContain('12:30') // terminaria as 13:30, fora do horario
    expect(slots).not.toContain('13:00')
    expect(slots).toContain('14:30')
  })

  it('caso 10 — sem horario definido, todos os dias fecham por no_working_hours', () => {
    const snapshot = buildSnapshot({ workingHours: [] })
    const day = dayOf(snapshot)
    expect(day.slots).toEqual([])
    expect(day.closedReason).toBe('no_working_hours')
  })
})

describe('buffers e fronteiras do horario (RN-056)', () => {
  const snapshot = buildSnapshot({
    hours: ['09:00-13:00'],
    service: { durationMin: 60, bufferBeforeMin: 10, bufferAfterMin: 10 },
  })

  it('a ocupacao pode transbordar a abertura: a primeira marcacao comeca a hora de abrir', () => {
    const slots = slotsOn(snapshot)
    expect(slots[0]).toBe('09:00')
    const day = dayOf(snapshot)
    expect(day.slots[0]!.occupancy.from).toBe(new Date(at(DAY, '08:50')).toISOString())
  })

  it('o ultimo inicio possivel e o que faz o servico terminar ao fechar', () => {
    const slots = slotsOn(snapshot)
    expect(slots.at(-1)).toBe('12:00')
    expect(slots).not.toContain('12:30') // servico 12:30-13:30 sai do horario
  })

  it('com buffersWithinWorkingHours a ocupacao tem de caber no horario', () => {
    const strict = buildSnapshot({
      hours: ['09:00-13:00'],
      service: { durationMin: 60, bufferBeforeMin: 10, bufferAfterMin: 10 },
      professional: { buffersWithinWorkingHours: true },
    })
    const slots = slotsOn(strict)
    expect(slots[0]).toBe('09:15')
    expect(slots.at(-1)).toBe('11:45')
  })

  it('caso 2 — buffer maior do que o intervalo livre torna-o inutilizavel', () => {
    const snapshotWithGap = buildSnapshot({
      hours: ['09:00-19:00'],
      service: { durationMin: 60, bufferBeforeMin: 20, bufferAfterMin: 20 },
      occupancy: [occupied(DAY, '10:00', '11:00'), occupied(DAY, '12:00', '13:00')],
    })
    // Livre das 11:00 as 12:00, mas a ocupacao exigiria 10:40-12:20.
    expect(slotsOn(snapshotWithGap)).not.toContain('11:00')
  })
})

describe('obstaculos', () => {
  it('caso 5 — bloqueio parcialmente sobreposto remove apenas a parte sobreposta', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      timeOff: [timeOff(DAY, '12:00', '15:00')],
    })
    const slots = slotsOn(snapshot)
    expect(slots).toContain('11:00')
    expect(slots).not.toContain('11:15')
  })

  it('caso 7 — marcacao fora do horario de trabalho continua a bloquear a agenda', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      // Encaixe manual das 08:30 as 09:30, fora do horario publicado.
      occupancy: [occupied(DAY, '08:30', '09:30')],
    })
    const slots = slotsOn(snapshot)
    expect(slots).not.toContain('09:00')
    expect(slots).not.toContain('09:15')
    expect(slots).toContain('09:30')
  })

  it('caso 14 — a agenda e do profissional: o conflito nao depende do local', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      occupancy: [occupied(DAY, '10:00', '11:00', { addressKey: 'outro-estabelecimento' })],
    })
    expect(slotsOn(snapshot)).not.toContain('10:00')
  })

  it('caso 6 — um bloqueio sobre marcacao existente nao apaga a marcacao', () => {
    const appointment = occupied(DAY, '10:00', '11:00')
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      occupancy: [appointment],
      timeOff: [timeOff(DAY, '10:00', '12:00')],
    })
    // O motor limita-se a somar obstaculos; a marcacao continua a existir e a bloquear.
    expect(slotsOn(snapshot)).not.toContain('10:00')
    expect(snapshot.occupancy).toContain(appointment)
  })

  it('caso 18 — libertar uma marcacao devolve o slot', () => {
    const withAppointment = buildSnapshot({
      hours: ['09:00-13:00'],
      occupancy: [occupied(DAY, '10:00', '11:00')],
    })
    const released = buildSnapshot({ hours: ['09:00-13:00'] })
    expect(slotsOn(withAppointment)).not.toContain('10:00')
    expect(slotsOn(released)).toContain('10:00')
  })

  it('caso 13 — ignoreAppointmentId liberta o proprio horario para remarcar', () => {
    const appointment = occupied(DAY, '10:00', '11:00')
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'], occupancy: [appointment] })
    const rescheduling = { now: NOW, ignoreAppointmentId: appointment.appointmentId }
    expect(slotsOn(snapshot, DAY, 'at_venue', rescheduling)).toContain('10:00')
  })

  it('dia inteiramente ocupado devolve fully_booked', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      occupancy: [occupied(DAY, '09:00', '13:00')],
    })
    expect(dayOf(snapshot).closedReason).toBe('fully_booked')
  })

  it('dia coberto por ausencia devolve time_off', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'], timeOff: [timeOff(DAY, '08:00', '20:00')] })
    expect(dayOf(snapshot).closedReason).toBe('time_off')
  })
})

describe('excecoes de data (RN-044)', () => {
  it('dia fechado por excecao nao oferece nada', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-19:00'], exceptions: [exceptionClosed(DAY)] })
    const day = dayOf(snapshot)
    expect(day.slots).toEqual([])
    expect(day.closedReason).toBe('exception')
  })

  it('horario especial substitui o horario semanal', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-19:00'],
      exceptions: [exceptionHours(DAY, '14:00', '16:00')],
    })
    expect(slotsOn(snapshot)).toEqual(['14:00', '14:15', '14:30', '14:45', '15:00'])
  })

  it('caso 15 — a excecao de data prevalece sobre a ausencia recorrente', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-19:00'],
      exceptions: [exceptionHours(DAY, '14:00', '16:00')],
      timeOff: [timeOff(DAY, '13:00', '14:00')], // almoco diario, ja fora da janela da excecao
    })
    expect(slotsOn(snapshot)).toEqual(['14:00', '14:15', '14:30', '14:45', '15:00'])
  })
})

describe('janela temporal (RN-046)', () => {
  it('respeita a antecedencia minima', () => {
    // US-053: sao 14:00 e exijo 2 h -> o primeiro slot e as 16:00.
    const snapshot = buildSnapshot({ hours: ['09:00-19:00'] })
    const now = at(DAY, '14:00')
    expect(slotsOn(snapshot, DAY, 'at_venue', { now })[0]).toBe('16:00')
  })

  it('caso 8 — antecedencia maior do que o resto do dia fecha o dia como past', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'] })
    const day = getSlots(snapshot, range, 'at_venue', { now: at(DAY, '12:30') }).days[0]!
    expect(day.slots).toEqual([])
    expect(day.closedReason).toBe('past')
  })

  it('um dia que ja nao da para o servico e "past", nao "fully_booked"', () => {
    // Horario ate as 19:00, servico de 60 min, antecedencia de 2 h.
    // As 18:15 o ultimo inicio possivel (18:00) ja passou o prazo: o dia esta fora
    // de prazo, nao cheio. A distincao muda a mensagem que a cliente le.
    const snapshot = buildSnapshot({ hours: ['09:00-19:00'] })
    const day = getSlots(snapshot, range, 'at_venue', { now: at(DAY, '18:15') }).days[0]!
    expect(day.slots).toEqual([])
    expect(day.closedReason).toBe('past')

    // Uma hora antes ainda ha o slot das 18:00.
    const earlier = getSlots(snapshot, range, 'at_venue', { now: at(DAY, '15:30') }).days[0]!
    expect(earlier.slots.at(-1)?.local).toBe('18:00')
  })

  it('caso 9 — data no passado devolve dia vazio, sem erro', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'] })
    const day = getSlots(snapshot, range, 'at_venue', { now: at('2026-09-01', '10:00') }).days[0]!
    expect(day.slots).toEqual([])
    expect(day.closedReason).toBe('past')
  })

  it('respeita a janela maxima de antecedencia', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'], professional: { maxAdvanceDays: 1 } })
    const day = getSlots(snapshot, { from: '2026-09-30', to: '2026-09-30' }, 'at_venue', ctx).days[0]!
    expect(day.slots).toEqual([])
    expect(day.closedReason).toBe('past')
  })
})

describe('precondicoes (fase 0)', () => {
  it('profissional nao ativo devolve PROFESSIONAL_UNAVAILABLE', () => {
    for (const status of ['draft', 'paused', 'suspended', 'dormant'] as const) {
      const snapshot = buildSnapshot({ professional: { status } })
      expect(() => getSlots(snapshot, range, 'at_venue', ctx)).toThrow(AvailabilityError)
    }
  })

  it('caso 11 — servico desativado entre getSlots e checkSlot devolve SERVICE_UNAVAILABLE', () => {
    const before = buildSnapshot({ hours: ['09:00-13:00'] })
    const start = at(DAY, '10:00')
    expect(checkSlot(before, start, 'at_venue', ctx).ok).toBe(true)

    const after = buildSnapshot({ hours: ['09:00-13:00'], service: { active: false } })
    expect(() => checkSlot(after, start, 'at_venue', ctx)).toThrowError(
      expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }),
    )
  })

  it('profissional nao habilitado devolve SERVICE_NOT_OFFERED', () => {
    const snapshot = buildSnapshot({ linkActive: false })
    expect(() => getSlots(snapshot, range, 'at_venue', ctx)).toThrowError(
      expect.objectContaining({ code: 'SERVICE_NOT_OFFERED' }),
    )
  })

  it('modalidade nao suportada devolve MODE_NOT_SUPPORTED', () => {
    const snapshot = buildSnapshot({ service: { modes: ['at_venue'] } })
    expect(() => getSlots(snapshot, range, 'at_client_home', ctx)).toThrowError(
      expect.objectContaining({ code: 'MODE_NOT_SUPPORTED' }),
    )
  })

  it('ao domicilio sem morada devolve ADDRESS_REQUIRED e fora do raio OUT_OF_RADIUS', () => {
    const snapshot = buildSnapshot({ service: { modes: ['at_client_home'] } })
    expect(() => getSlots(snapshot, range, 'at_client_home', ctx)).toThrowError(
      expect.objectContaining({ code: 'ADDRESS_REQUIRED' }),
    )
    // Porto fica muito para la do raio de 15 km a partir de Lisboa.
    expect(() =>
      getSlots(snapshot, range, 'at_client_home', { now: NOW, clientGeo: { lat: 41.1579, lng: -8.6291 } }),
    ).toThrowError(expect.objectContaining({ code: 'OUT_OF_RADIUS' }))
  })
})

describe('atendimento ao domicilio e deslocacao (doc 12, 12.6)', () => {
  const homeService = { modes: ['at_client_home'] as const, durationMin: 60 }
  const clientGeo = { lat: 38.7266, lng: -9.1502 } // a poucos km da base

  it('exige o buffer de deslocacao entre moradas diferentes', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      service: homeService,
      professional: { travelBufferMin: 30 },
      occupancy: [occupied(DAY, '10:00', '11:00', { mode: 'at_client_home', addressKey: 'morada-A' })],
    })
    const context = { now: NOW, clientGeo, clientAddressKey: 'morada-B' }
    const slots = localTimes(getSlots(snapshot, range, 'at_client_home', context).days, DAY)
    expect(slots).not.toContain('11:00') // colaria a marcacao anterior
    expect(slots).toContain('11:30')
  })

  it('nao exige deslocacao quando a morada e a mesma', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      service: homeService,
      professional: { travelBufferMin: 30 },
      occupancy: [occupied(DAY, '10:00', '11:00', { mode: 'at_client_home', addressKey: 'morada-A' })],
    })
    const context = { now: NOW, clientGeo, clientAddressKey: 'morada-A' }
    expect(localTimes(getSlots(snapshot, range, 'at_client_home', context).days, DAY)).toContain('11:00')
  })
})

describe('turnos noturnos (doc 12, 12.8)', () => {
  const snapshot = buildSnapshot({ hours: ['22:00-02:00'], service: { durationMin: 60 } })

  it('os slots depois da meia-noite pertencem ao dia em que o turno comeca', () => {
    const slots = slotsOn(snapshot)
    expect(slots).toContain('22:00')
    expect(slots).toContain('00:00')
    expect(slots.at(-1)).toBe('01:00')
    // O dia seguinte tem o seu proprio turno, nao a continuacao deste.
    expect(localTimes(getSlots(snapshot, { from: DAY, to: DAY }, 'at_venue', ctx).days, DAY)).toEqual(slots)
  })

  it('checkSlot aceita um slot depois da meia-noite servido pela janela da vespera', () => {
    const start = at('2026-08-21', '00:30')
    expect(checkSlot(snapshot, start, 'at_venue', ctx).ok).toBe(true)
  })
})

describe('mudanca de hora (doc 12, 12.7)', () => {
  const beforeSpring = { now: at('2026-03-28', '10:00') }
  const beforeFall = { now: at('2026-10-24', '10:00') }

  it('no avanco de hora nao gera slots na hora que nao existe', () => {
    const snapshot = buildSnapshot({ hours: ['00:00-08:00'], service: { durationMin: 30 } })
    const slots = slotsOn(snapshot, '2026-03-29', 'at_venue', beforeSpring)
    expect(slots).toContain('00:00')
    expect(slots).not.toContain('01:00')
    expect(slots).not.toContain('01:30')
    expect(slots).toContain('02:00')
  })

  it('no recuo de hora serve as duas ocorrencias da hora ambigua', () => {
    const snapshot = buildSnapshot({ hours: ['00:00-08:00'], service: { durationMin: 30 } })
    const day = getSlots(snapshot, { from: '2026-10-25', to: '2026-10-25' }, 'at_venue', beforeFall).days[0]!
    const ambiguous = day.slots.filter((s) => s.local === '01:00')
    expect(ambiguous).toHaveLength(2)
    expect(ambiguous[0]!.start).not.toBe(ambiguous[1]!.start)
  })

  it('caso 16 — 29 de fevereiro nao precisa de tratamento especial', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-11:00'] })
    const leap = getSlots(snapshot, { from: '2028-02-29', to: '2028-02-29' }, 'at_venue', {
      now: at('2028-02-28', '10:00'),
    })
    expect(leap.days[0]!.date).toBe('2028-02-29')
    expect(leap.days[0]!.slots.length).toBeGreaterThan(0)
  })
})

describe('checkSlot e a autoridade final', () => {
  it('caso 12 — os parametros vem do estado atual, nao do que o cliente viu', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'], service: { durationMin: 90, priceCents: 3200 } })
    const result = checkSlot(snapshot, at(DAY, '10:00'), 'at_venue', ctx)
    expect(result.params.durationMin).toBe(90)
    expect(result.params.priceCents).toBe(3200)
    expect(durationMinutes(result.service)).toBe(90)
  })

  it('devolve o erro mais explicativo de cada violacao', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'] })
    const cases: [number, string][] = [
      [at(DAY, '10:07'), 'SLOT_INVALID'], // desalinhado da grelha
      [at(DAY, '20:00'), 'SLOT_INVALID'], // fora do horario
      [at('2026-08-19', '10:30'), 'MIN_NOTICE_VIOLATION'],
      [at('2027-08-19', '10:00'), 'MAX_ADVANCE_VIOLATION'],
    ]
    for (const [start, code] of cases) {
      expect(() => checkSlot(snapshot, start, 'at_venue', ctx)).toThrowError(
        expect.objectContaining({ code }),
      )
    }
  })

  it('devolve SLOT_TAKEN quando a ocupacao colide', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      occupancy: [occupied(DAY, '10:00', '11:00')],
    })
    expect(() => checkSlot(snapshot, at(DAY, '10:00'), 'at_venue', ctx)).toThrowError(
      expect.objectContaining({ code: 'SLOT_TAKEN' }),
    )
  })

  it('o intervalo de ocupacao inclui os buffers', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      service: { durationMin: 60, bufferBeforeMin: 10, bufferAfterMin: 10 },
    })
    const { service, occupancy } = checkSlot(snapshot, at(DAY, '11:00'), 'at_venue', ctx)
    expect(durationMinutes(service)).toBe(60)
    expect(durationMinutes(occupancy)).toBe(80)
  })
})

describe('getFreeIntervals', () => {
  it('devolve o tempo livre bruto, sem grelha nem buffers', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      occupancy: [occupied(DAY, '10:00', '11:00')],
    })
    const free = getFreeIntervals(snapshot, range, ctx)
    expect(free).toEqual([
      { from: at(DAY, '09:00'), to: at(DAY, '10:00') },
      { from: at(DAY, '11:00'), to: at(DAY, '13:00') },
    ])
  })

  it('caso 20 — reduzir o horario nao apaga marcacoes fora dele', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-11:00'],
      occupancy: [occupied(DAY, '12:00', '13:00')],
    })
    // O horario encolheu, mas a marcacao das 12:00 continua na agenda.
    expect(getFreeIntervals(snapshot, range, ctx)).toEqual([
      { from: at(DAY, '09:00'), to: at(DAY, '11:00') },
    ])
    expect(snapshot.occupancy).toHaveLength(1)
  })
})

describe('summarizeDay (indice do marketplace)', () => {
  it('resume o dia para o filtro de busca', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      occupancy: [occupied(DAY, '10:00', '11:00')],
    })
    const summary = summarizeDay(snapshot, DAY, ctx)
    expect(summary.hasFreeSlot).toBe(true)
    expect(summary.freeMinutes).toBe(180)
    expect(summary.maxFreeBlockMin).toBe(120)
    expect(summary.firstFreeAt).toBe(at(DAY, '09:00'))
  })

  it('um dia fechado nao tem tempo livre', () => {
    const snapshot = buildSnapshot({ exceptions: [exceptionClosed(DAY)] })
    expect(summarizeDay(snapshot, DAY, ctx)).toMatchObject({ hasFreeSlot: false, freeMinutes: 0 })
  })
})

describe('resultado', () => {
  it('expoe o fuso e os parametros efetivos do servico', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      service: { durationMin: 45, bufferBeforeMin: 5, bufferAfterMin: 15, priceCents: 2500 },
    })
    const result = getSlots(snapshot, range, 'at_venue', ctx)
    expect(result.timezone).toBe(TZ)
    expect(result.service).toEqual({
      durationMin: 45,
      bufferBeforeMin: 5,
      bufferAfterMin: 15,
      priceCents: 2500,
      travelFeeCents: null,
    })
  })

  it('devolve um dia por data pedida, com a ordem preservada', () => {
    const snapshot = buildSnapshot({ hours: ['09:00-13:00'] })
    const result = getSlots(snapshot, { from: DAY, to: '2026-08-23' }, 'at_venue', ctx)
    expect(result.days.map((d) => d.date)).toEqual(['2026-08-20', '2026-08-21', '2026-08-22', '2026-08-23'])
  })
})

describe('grelha do dia com horarios ocupados', () => {
  const DAY = '2026-08-20'
  /** Vespera: nenhum horario do dia cai na antecedencia minima. */
  const NOW = at('2026-08-19', '10:00')

  it('mostra a janela inteira, e nao apenas o que esta livre', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-12:00'],
      professional: { slotGranularityMin: 60 },
      service: { durationMin: 60, bufferAfterMin: 0 },
    })

    const grid = getDayGrid(snapshot, DAY, 'at_venue', { now: NOW })
    expect(grid.map((g) => g.local)).toEqual(['09:00', '10:00', '11:00'])
    expect(grid.every((g) => g.state === 'free')).toBe(true)
  })

  it('uma marcacao existente marca o horario como ocupado, sem o esconder', () => {
    // Sem isto, as 10:00 desapareciam e o cliente nao sabia se estavam ocupadas ou se o
    // dia acabava as 09:00.
    const snapshot = buildSnapshot({
      hours: ['09:00-12:00'],
      professional: { slotGranularityMin: 60 },
      service: { durationMin: 60, bufferAfterMin: 0 },
      occupancy: [occupied(DAY, '10:00', '11:00')],
    })

    const grid = getDayGrid(snapshot, DAY, 'at_venue', { now: NOW })
    expect(grid.map((g) => `${g.local}:${g.state}`)).toEqual([
      '09:00:free',
      '10:00:taken',
      '11:00:free',
    ])
  })

  it('o que ja passou a antecedencia minima fica marcado, e nao apagado', () => {
    const snapshot = buildSnapshot({
      hours: ['09:00-12:00'],
      professional: { slotGranularityMin: 60, minNoticeMinutes: 120 },
      service: { durationMin: 60, bufferAfterMin: 0 },
    })

    // As 09:00 com 120 minutos de antecedencia, o primeiro horario possivel e as 11:00.
    const grid = getDayGrid(snapshot, DAY, 'at_venue', { now: at(DAY, '09:00') })
    expect(grid.map((g) => `${g.local}:${g.state}`)).toEqual([
      '09:00:past',
      '10:00:past',
      '11:00:free',
    ])
  })

  it('a grelha nunca discorda do que a reserva aceita', () => {
    // A propriedade que interessa: o que a grelha diz estar livre e exactamente o que
    // `getSlots` oferece. As duas partilham `evaluateSlot`, e este caso prova-o.
    const snapshot = buildSnapshot({
      hours: ['09:00-13:00'],
      professional: { slotGranularityMin: 30, minNoticeMinutes: 120 },
      service: { durationMin: 60, bufferAfterMin: 15 },
      occupancy: [occupied(DAY, '11:00', '12:15')],
    })
    const ctx = { now: at(DAY, '07:00') }

    const grid = getDayGrid(snapshot, DAY, 'at_venue', ctx)
    const offered = getSlots(snapshot, { from: DAY, to: DAY }, 'at_venue', ctx)

    expect(grid.filter((g) => g.state === 'free').map((g) => g.local)).toEqual(
      offered.days[0]!.slots.map((s) => s.local),
    )
    expect(grid.some((g) => g.state === 'taken')).toBe(true)
  })

  it('um dia sem horario de trabalho nao tem grelha nenhuma', () => {
    const snapshot = buildSnapshot({ hours: [], professional: { slotGranularityMin: 60 } })
    expect(getDayGrid(snapshot, DAY, 'at_venue', { now: NOW })).toEqual([])
  })
})
