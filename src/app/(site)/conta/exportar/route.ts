/**
 * Descarga da exportacao (US-110).
 *
 * Serve os dois formatos que o doc 09 pede: JSON portavel e uma versao legivel. O
 * cabecalho impede qualquer cache — isto e o conjunto completo dos dados pessoais de
 * uma pessoa, e nao pode ficar num intermediario.
 */
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { buildDataExport, renderReadableExport } from '@/server/privacy/export'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const user = await requireUser('/conta')
  const format = new URL(request.url).searchParams.get('formato')

  const data = await buildDataExport(db(), user.id)
  const stamp = new Date().toISOString().slice(0, 10)

  const readable = format === 'texto'
  const body = readable ? renderReadableExport(data) : JSON.stringify(data, null, 2)

  return new Response(body, {
    headers: {
      'Content-Type': readable ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="prihora-dados-${stamp}.${readable ? 'txt' : 'json'}"`,
      'Cache-Control': 'private, no-store, max-age=0',
    },
  })
}
