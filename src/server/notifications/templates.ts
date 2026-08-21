/**
 * Conteudo das notificacoes transacionais (RN-130, RN-131).
 *
 * Em PT-PT, sem imagens e sem ligacoes de marketing. Todas dizem o essencial no
 * assunto, porque muita gente le apenas isso na notificacao do telemovel.
 *
 * RN-133: estas nao sao desativaveis — sao o que torna uma marcacao credivel. As de
 * marketing, que exigem consentimento, vao noutro caminho que ainda nao existe.
 */
import { formatEurosPlain, formatLongDateTime } from './format'

export interface NotificationContext {
  /** Nome de quem recebe. */
  recipientName: string
  professionalName: string
  clientName: string
  serviceName: string
  startsAt: Date
  endsAt: Date
  timezone: string
  code: string
  totalCents: number
  travelFeeCents: number
  locationLine?: string | null
  cancellationWindowHours: number
  cancellationPolicyText?: string | null
  /** Ate quando o profissional tem de responder, em modo aprovacao (RN-063). */
  approvalDeadlineAt?: Date | null
  reason?: string | null
  appointmentUrl: string
  panelUrl: string
}

export interface RenderedNotification {
  subject: string
  text: string
}

export type NotificationTemplate =
  | 'client_booking_confirmed'
  | 'client_booking_requested'
  | 'client_booking_approved'
  | 'client_booking_declined'
  | 'client_booking_expired'
  | 'client_booking_cancelled'
  | 'client_booking_rescheduled'
  | 'client_reminder_24h'
  | 'client_reminder_2h'
  | 'client_review_invite'
  | 'professional_new_booking'
  | 'professional_new_request'
  | 'professional_booking_cancelled'
  | 'professional_booking_rescheduled'
  | 'professional_day_summary'

function when(ctx: NotificationContext): string {
  return formatLongDateTime(ctx.startsAt, ctx.timezone)
}

function money(ctx: NotificationContext): string {
  const total = formatEurosPlain(ctx.totalCents)
  if (ctx.travelFeeCents > 0) {
    return `${total} (inclui ${formatEurosPlain(ctx.travelFeeCents)} de deslocacao)`
  }
  return total
}

function policyLines(ctx: NotificationContext): string[] {
  const lines = [
    `Pode cancelar livremente ate ${ctx.cancellationWindowHours} horas antes.`,
  ]
  if (ctx.cancellationPolicyText) lines.push(ctx.cancellationPolicyText)
  return lines
}

function details(ctx: NotificationContext): string[] {
  return [
    `Servico: ${ctx.serviceName}`,
    `Quando: ${when(ctx)}`,
    ...(ctx.locationLine ? [`Onde: ${ctx.locationLine}`] : []),
    `Total: ${money(ctx)}`,
    `Codigo: ${ctx.code}`,
  ]
}

function body(paragraphs: (string | string[])[]): string {
  return paragraphs
    .map((p) => (Array.isArray(p) ? p.join('\n') : p))
    .join('\n\n')
}

const RENDERERS: Record<NotificationTemplate, (ctx: NotificationContext) => RenderedNotification> = {
  client_booking_confirmed: (ctx) => ({
    subject: `Marcacao confirmada com ${ctx.professionalName} — ${when(ctx)}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `A sua marcacao com ${ctx.professionalName} esta confirmada.`,
      details(ctx),
      policyLines(ctx),
      `Ver ou alterar: ${ctx.appointmentUrl}`,
      'Em anexo vai o evento para adicionar ao seu calendario.',
    ]),
  }),

  client_booking_requested: (ctx) => ({
    subject: `Pedido enviado a ${ctx.professionalName} — ${when(ctx)}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `O seu pedido foi enviado. O horario fica reservado enquanto ${ctx.professionalName} responde.`,
      details(ctx),
      ctx.approvalDeadlineAt
        ? `Se nao houver resposta ate ${formatLongDateTime(ctx.approvalDeadlineAt, ctx.timezone)}, o pedido expira e o horario volta a ficar livre.`
        : 'Recebera resposta em breve.',
      `Acompanhar: ${ctx.appointmentUrl}`,
    ]),
  }),

  client_booking_approved: (ctx) => ({
    subject: `${ctx.professionalName} confirmou a sua marcacao — ${when(ctx)}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `${ctx.professionalName} aceitou o seu pedido. Esta confirmado.`,
      details(ctx),
      policyLines(ctx),
      `Ver ou alterar: ${ctx.appointmentUrl}`,
    ]),
  }),

  client_booking_declined: (ctx) => ({
    subject: `${ctx.professionalName} nao pode neste horario`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `${ctx.professionalName} nao pode aceitar o pedido de ${when(ctx)}.`,
      ctx.reason ? `Motivo: ${ctx.reason}` : '',
      // RN-065: o motivo segue para o cliente junto de alternativas.
      `Ver outros horarios: ${ctx.panelUrl}`,
    ].filter(Boolean) as string[]),
  }),

  client_booking_expired: (ctx) => ({
    subject: 'O seu pedido expirou',
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `Nao houve resposta ao pedido de ${when(ctx)} com ${ctx.professionalName}, por isso o horario voltou a ficar livre.`,
      `Ver horarios disponiveis: ${ctx.panelUrl}`,
    ]),
  }),

  client_booking_cancelled: (ctx) => ({
    subject: `Marcacao cancelada — ${when(ctx)}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `A marcacao de ${when(ctx)} com ${ctx.professionalName} foi cancelada.`,
      ctx.reason ? `Motivo: ${ctx.reason}` : '',
      `Ver horarios disponiveis: ${ctx.panelUrl}`,
    ].filter(Boolean) as string[]),
  }),

  client_booking_rescheduled: (ctx) => ({
    subject: `Marcacao remarcada para ${when(ctx)}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      'A sua marcacao mudou de horario.',
      details(ctx),
      `Ver ou alterar: ${ctx.appointmentUrl}`,
    ]),
  }),

  client_reminder_24h: (ctx) => ({
    subject: `Amanha: ${ctx.serviceName} com ${ctx.professionalName}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `Lembrete da sua marcacao de amanha.`,
      details(ctx),
      policyLines(ctx),
      `Precisa de alterar? ${ctx.appointmentUrl}`,
    ]),
  }),

  client_reminder_2h: (ctx) => ({
    subject: `Daqui a pouco: ${ctx.serviceName} com ${ctx.professionalName}`,
    text: body([
      `A sua marcacao e as ${formatLongDateTime(ctx.startsAt, ctx.timezone)}.`,
      ...(ctx.locationLine ? [`Onde: ${ctx.locationLine}`] : []),
      `Codigo: ${ctx.code}`,
    ]),
  }),

  client_review_invite: (ctx) => ({
    subject: `Como correu com ${ctx.professionalName}?`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `Esteve com ${ctx.professionalName} para ${ctx.serviceName}. A sua opiniao ajuda quem procura.`,
      `Avaliar leva menos de um minuto: ${ctx.appointmentUrl}/avaliar`,
      'Tem 30 dias para o fazer. Se preferir nao avaliar, ignore esta mensagem.',
    ]),
  }),

  professional_new_booking: (ctx) => ({
    subject: `Nova marcacao: ${ctx.clientName} — ${when(ctx)}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `${ctx.clientName} marcou consigo.`,
      details(ctx),
      `Ver na agenda: ${ctx.panelUrl}`,
    ]),
  }),

  professional_new_request: (ctx) => ({
    subject: `Pedido por aprovar: ${ctx.clientName} — ${when(ctx)}`,
    text: body([
      `Ola ${ctx.recipientName || ''},`.trim(),
      `${ctx.clientName} pediu este horario e esta a espera da sua resposta.`,
      details(ctx),
      ctx.approvalDeadlineAt
        ? `Responda ate ${formatLongDateTime(ctx.approvalDeadlineAt, ctx.timezone)}; depois disso o pedido expira sozinho e o horario liberta-se.`
        : '',
      `Aceitar ou recusar: ${ctx.panelUrl}`,
    ].filter(Boolean) as (string | string[])[]),
  }),

  professional_booking_cancelled: (ctx) => ({
    subject: `Cancelamento: ${ctx.clientName} — ${when(ctx)}`,
    text: body([
      `${ctx.clientName} cancelou a marcacao de ${when(ctx)}.`,
      ctx.reason ? `Motivo: ${ctx.reason}` : '',
      'O horario voltou a ficar disponivel.',
      `Ver agenda: ${ctx.panelUrl}`,
    ].filter(Boolean) as string[]),
  }),

  professional_booking_rescheduled: (ctx) => ({
    subject: `Remarcacao: ${ctx.clientName} — agora ${when(ctx)}`,
    text: body([
      `${ctx.clientName} mudou a marcacao de horario.`,
      details(ctx),
      `Ver agenda: ${ctx.panelUrl}`,
    ]),
  }),

  professional_day_summary: (ctx) => ({
    subject: 'Resumo do dia de amanha',
    text: body([`Ver agenda: ${ctx.panelUrl}`]),
  }),
}

export function renderNotification(
  template: NotificationTemplate,
  ctx: NotificationContext,
): RenderedNotification {
  return RENDERERS[template](ctx)
}
