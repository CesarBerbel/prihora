/**
 * Ficheiro de calendario da marcacao (M4.8, US-021).
 *
 * Gerado a mao e nao por biblioteca: o formato e pequeno, estavel desde 1998, e o
 * unico risco real — linhas mal dobradas ou caracteres por escapar — resolve-se em
 * vinte linhas que se podem ler de uma vez.
 */

export interface CalendarEvent {
  /** Codigo publico da marcacao (RN-067); torna o evento estavel entre reenvios. */
  code: string
  summary: string
  description?: string
  location?: string
  startsAt: Date
  endsAt: Date
  organizerName: string
  organizerEmail?: string
  /** Marcacoes canceladas continuam a ser enviadas, para o calendario as remover. */
  cancelled?: boolean
  /** Sobe a cada alteracao; o cliente de calendario so aceita atualizacoes se subir. */
  sequence?: number
  createdAt?: Date
}

function stamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** RFC 5545: `\`, `;`, `,` escapados e quebras de linha como `\n` literal. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** Linhas com mais de 75 octetos tem de ser dobradas com um espaco a iniciar. */
function fold(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line

  const out: string[] = []
  let current = ''
  for (const char of line) {
    if (Buffer.byteLength(current + char, 'utf8') > 74) {
      out.push(current)
      current = ' '
    }
    current += char
  }
  out.push(current)
  return out.join('\r\n')
}

export function buildCalendarEvent(event: CalendarEvent): string {
  const created = event.createdAt ?? new Date()

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Prihora//Marcacoes//PT',
    'CALSCALE:GREGORIAN',
    `METHOD:${event.cancelled ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:${event.code}@prihora.pt`,
    `DTSTAMP:${stamp(created)}`,
    `DTSTART:${stamp(event.startsAt)}`,
    `DTEND:${stamp(event.endsAt)}`,
    `SEQUENCE:${event.sequence ?? 0}`,
    `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    `SUMMARY:${escapeText(event.summary)}`,
    ...(event.description ? [`DESCRIPTION:${escapeText(event.description)}`] : []),
    ...(event.location ? [`LOCATION:${escapeText(event.location)}`] : []),
    `ORGANIZER;CN=${escapeText(event.organizerName)}:mailto:${event.organizerEmail ?? 'ola@prihora.pt'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]

  return `${lines.map(fold).join('\r\n')}\r\n`
}
