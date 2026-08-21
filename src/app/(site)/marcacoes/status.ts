/**
 * Rotulos dos estados de RN-060 na voz do cliente.
 *
 * Separado dos ecras porque o Next nao permite exportacoes extra num ficheiro de
 * pagina — e porque o mesmo estado tem nomes diferentes de cada lado: o que para a
 * profissional e "cancelada pela cliente" e, para a cliente, "cancelada por si".
 */
export const STATUS_LABEL: Record<
  string,
  { label: string; tone: 'neutral' | 'brand' | 'positive' | 'warn' | 'danger' }
> = {
  requested: { label: 'A aguardar confirmacao', tone: 'warn' },
  confirmed: { label: 'Confirmada', tone: 'brand' },
  in_progress: { label: 'A decorrer', tone: 'brand' },
  completed: { label: 'Concluida', tone: 'positive' },
  cancelled_by_client: { label: 'Cancelada por si', tone: 'neutral' },
  cancelled_by_professional: { label: 'Cancelada pela profissional', tone: 'neutral' },
  declined: { label: 'Recusada', tone: 'neutral' },
  no_show: { label: 'Nao compareceu', tone: 'danger' },
  expired: { label: 'Expirada', tone: 'neutral' },
}
