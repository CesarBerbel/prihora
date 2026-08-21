/**
 * Entrega dos codigos de acesso (RN-002).
 *
 * O canal `sms` fica para a fase 2 (RN-132); ate la, um pedido por telemovel em
 * producao e recusado com uma mensagem clara em vez de desaparecer em silencio.
 */
import { sendMail } from '@/server/mail'
import { AuthError, consoleTransport, type OtpDelivery, type OtpTransport } from './otp'

function emailBody(code: string): { subject: string; text: string; html: string } {
  const subject = `${code} e o seu codigo de acesso`
  const text = [
    `O seu codigo de acesso a Prihora e ${code}.`,
    '',
    'E valido durante 10 minutos e so pode ser usado uma vez.',
    'Se nao foi voce que pediu este codigo, ignore esta mensagem.',
  ].join('\n')

  // Deliberadamente simples: sem imagens, sem ligacoes. Um email transacional cheio de
  // ligacoes e mais dificil de distinguir de uma tentativa de phishing — e este e
  // precisamente o email que da acesso a conta.
  const html = `<!doctype html><html lang="pt-PT"><body style="font-family:system-ui,sans-serif;line-height:1.6;color:#25232c">
<p>O seu codigo de acesso a Prihora e:</p>
<p style="font-size:32px;letter-spacing:8px;font-weight:600;margin:24px 0">${code}</p>
<p>E valido durante 10 minutos e so pode ser usado uma vez.</p>
<p style="color:#6b6873;font-size:14px">Se nao foi voce que pediu este codigo, ignore esta mensagem.</p>
</body></html>`

  return { subject, text, html }
}

const emailTransport: OtpTransport = async ({ identifier, channel, code }: OtpDelivery) => {
  if (channel === 'sms') {
    throw new AuthError(
      'CHANNEL_UNAVAILABLE',
      'De momento so conseguimos enviar o codigo por email. Use o seu endereco de email.',
      503,
    )
  }

  const { subject, text, html } = emailBody(code)
  await sendMail({ to: identifier, subject, text, html })
}

/**
 * O transporte configurado para este ambiente.
 *
 * Resolvido a cada chamada, e nao no arranque, para que os testes possam alterar o
 * ambiente sem reimportar o modulo.
 */
export function otpTransport(): OtpTransport {
  const configured =
    process.env.OTP_TRANSPORT ?? (process.env.NODE_ENV === 'production' ? 'smtp' : 'console')

  // Em desenvolvimento o codigo na consola poupa uma caixa de correio a cada teste.
  if (configured === 'console' && process.env.NODE_ENV !== 'production') return consoleTransport

  return emailTransport
}
