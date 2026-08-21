import type { Tone } from '@/ui/index'

/**
 * Os rotulos dos estados e das origens, num so sitio.
 *
 * Vivem fora das paginas porque a agenda, os pedidos e o detalhe da marcacao mostram os
 * mesmos estados. Tres copias divergem — e um estado com nome diferente em dois ecras
 * parece um estado diferente.
 */

/** Rotulos em PT-PT dos estados de RN-060. */
export const STATUS_LABEL: Record<string, { label: string; tone: Tone }> = {
  requested: { label: 'Por aprovar', tone: 'warn' },
  confirmed: { label: 'Confirmada', tone: 'brand' },
  in_progress: { label: 'A decorrer', tone: 'brand' },
  completed: { label: 'Concluida', tone: 'positive' },
  cancelled_by_client: { label: 'Cancelada pela cliente', tone: 'neutral' },
  cancelled_by_professional: { label: 'Cancelada por si', tone: 'neutral' },
  declined: { label: 'Recusada', tone: 'neutral' },
  no_show: { label: 'Nao compareceu', tone: 'danger' },
  expired: { label: 'Expirada', tone: 'neutral' },
}

export function statusOf(status: string): { label: string; tone: Tone } {
  return STATUS_LABEL[status] ?? { label: status, tone: 'neutral' }
}

/** RN-090: a origem e determinada pelo servidor e mostrada em cada marcacao (RN-096). */
export const SOURCE_LABEL: Record<string, string> = {
  marketplace: 'Marketplace',
  direct_link: 'Link direto',
  manual: 'Criada por si',
  repeat: 'Cliente recorrente',
}
