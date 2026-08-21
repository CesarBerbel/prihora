/**
 * Envio de email.
 *
 * Um unico ponto de saida para tudo o que a plataforma envia: codigos de acesso e
 * notificacoes transacionais. Em desenvolvimento escreve na consola; em producao usa
 * SMTP, e um arranque em producao sem SMTP configurado falha em vez de mandar mensagens
 * para lado nenhum em silencio.
 */
import { createTransport, type Transporter } from 'nodemailer'

export interface MailAttachment {
  filename: string
  content: string
  contentType: string
}

export interface MailMessage {
  to: string
  subject: string
  text: string
  html?: string
  attachments?: MailAttachment[]
}

let transporter: Transporter | null = null

function smtp(): Transporter {
  if (transporter) return transporter

  const url = process.env.SMTP_URL
  if (!url) {
    throw new Error(
      'MAIL_TRANSPORT=smtp exige SMTP_URL (ex.: smtps://utilizador:senha@smtp.exemplo.pt:465).',
    )
  }

  transporter = createTransport(url)
  return transporter
}

function mode(): 'console' | 'smtp' {
  const configured =
    process.env.MAIL_TRANSPORT ??
    process.env.OTP_TRANSPORT ??
    (process.env.NODE_ENV === 'production' ? 'smtp' : 'console')

  if (configured === 'smtp') return 'smtp'

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'O transporte de email nao pode ser "console" em producao: os codigos de acesso ' +
        'ficariam no registo do servidor e as notificacoes nunca sairiam.',
    )
  }

  return 'console'
}

export const MAIL_FROM = process.env.MAIL_FROM ?? process.env.OTP_FROM ?? 'Prihora <ola@prihora.pt>'

export async function sendMail(message: MailMessage): Promise<void> {
  if (mode() === 'console') {
    console.log(
      [
        '',
        '  ┌─ email ────────────────────────────────',
        `  │ para:    ${message.to}`,
        `  │ assunto: ${message.subject}`,
        ...message.text.split('\n').map((line) => `  │ ${line}`),
        ...(message.attachments ?? []).map((a) => `  │ [anexo] ${a.filename}`),
        '  └────────────────────────────────────────',
        '',
      ].join('\n'),
    )
    return
  }

  await smtp().sendMail({
    from: MAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    ...(message.html ? { html: message.html } : {}),
    ...(message.attachments ? { attachments: message.attachments } : {}),
  })
}

/** Reposicao usada pelos testes, para nao arrastar uma ligacao SMTP entre casos. */
export function resetMailTransport(): void {
  transporter = null
}
