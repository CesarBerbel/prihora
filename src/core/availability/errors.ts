/**
 * Codigos de erro do motor de disponibilidade e da reserva (doc 12, 12.12).
 *
 * Os codigos sao contrato publico: aparecem na API, nos testes e nas mensagens
 * da interface. Nunca devolver 500 por uma condicao prevista nesta tabela.
 */

export const AVAILABILITY_ERRORS = {
  SLOT_TAKEN: 409,
  SLOT_INVALID: 422,
  MIN_NOTICE_VIOLATION: 422,
  MAX_ADVANCE_VIOLATION: 422,
  OUT_OF_RADIUS: 422,
  ADDRESS_REQUIRED: 422,
  SERVICE_UNAVAILABLE: 410,
  SERVICE_NOT_OFFERED: 422,
  MODE_NOT_SUPPORTED: 422,
  PROFESSIONAL_UNAVAILABLE: 410,
  BOOKING_LIMIT_REACHED: 429,
  DUPLICATE_BOOKING: 409,
} as const

export type AvailabilityErrorCode = keyof typeof AVAILABILITY_ERRORS

/** Mensagens em PT-PT. Explicam a causa sem revelar limites internos (RN-074). */
const MESSAGES: Record<AvailabilityErrorCode, string> = {
  SLOT_TAKEN: 'Este horario acabou de ser ocupado.',
  SLOT_INVALID: 'Este horario nao esta disponivel.',
  MIN_NOTICE_VIOLATION: 'Este horario esta abaixo da antecedencia minima exigida.',
  MAX_ADVANCE_VIOLATION: 'Ainda nao e possivel marcar tao longe no tempo.',
  OUT_OF_RADIUS: 'A morada indicada esta fora da area de deslocacao.',
  ADDRESS_REQUIRED: 'E preciso indicar a morada para atendimento ao domicilio.',
  SERVICE_UNAVAILABLE: 'Este servico deixou de estar disponivel.',
  SERVICE_NOT_OFFERED: 'Este profissional nao executa este servico.',
  MODE_NOT_SUPPORTED: 'Esta modalidade nao esta disponivel para este servico.',
  PROFESSIONAL_UNAVAILABLE: 'Este profissional nao esta a aceitar marcacoes.',
  BOOKING_LIMIT_REACHED: 'Nao e possivel criar mais marcacoes de momento.',
  DUPLICATE_BOOKING: 'Ja tem uma marcacao que se sobrepoe a este horario.',
}

export class AvailabilityError extends Error {
  readonly code: AvailabilityErrorCode
  readonly httpStatus: number
  readonly details: Record<string, unknown>

  constructor(code: AvailabilityErrorCode, details: Record<string, unknown> = {}) {
    super(MESSAGES[code])
    this.name = 'AvailabilityError'
    this.code = code
    this.httpStatus = AVAILABILITY_ERRORS[code]
    this.details = details
  }

  toJSON() {
    return { error: this.code, message: this.message, details: this.details }
  }
}

export function isAvailabilityError(e: unknown): e is AvailabilityError {
  return e instanceof AvailabilityError
}
