/**
 * Codigo publico da marcacao (RN-067): `PRI-7K3QX`.
 *
 * Alfabeto sem I, L, O, U e sem digitos 0 e 1 — para nao gerar codigos ambiguos ao
 * telefone nem palavras indesejadas. E um identificador de suporte, nao um segredo:
 * a autorizacao continua a ser feita por sessao.
 */
import { randomInt } from 'node:crypto'

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'

export function generateAppointmentCode(): string {
  let out = ''
  for (let i = 0; i < 5; i++) out += ALPHABET[randomInt(ALPHABET.length)]
  return `PRI-${out}`
}
