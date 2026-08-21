/**
 * Servico de imagens do portfolio (S5).
 *
 * As imagens ja foram re-codificadas sem metadados no carregamento; aqui so se
 * redimensiona para a variante pedida. Sao publicas por natureza — um portfolio existe
 * para ser visto — e por isso podem ser cacheadas agressivamente: o identificador muda
 * quando a imagem muda.
 */
import { db } from '@/db/client'
import { loadImage, renderVariant, VARIANTS, type VariantName } from '@/server/media/images'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Nao encontrado', { status: 404 })

  const requested = new URL(request.url).searchParams.get('t') ?? 'card'
  const variant: VariantName = requested in VARIANTS ? (requested as VariantName) : 'card'

  const image = await loadImage(db(), id)
  if (!image) return new Response('Nao encontrado', { status: 404 })

  const body = await renderVariant(image, variant)

  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': image.contentType,
      // O identificador e imutavel: a mesma imagem devolve sempre os mesmos bytes.
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Length': String(body.byteLength),
    },
  })
}
