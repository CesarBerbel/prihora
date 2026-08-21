/**
 * Formatacao partilhada por emails e ecras do cliente.
 *
 * Sempre no fuso do profissional: e o fuso em que o atendimento acontece, e mostrar
 * "14:00" a quem esta noutro pais e depois recebe-lo as 15:00 seria pior do que inutil.
 */

export function formatEurosPlain(cents: number): string {
  return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(cents / 100)
}

export function formatLongDateTime(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  }).format(date)
}

export function formatShortDateTime(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  }).format(date)
}

export function formatTime(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  }).format(date)
}
