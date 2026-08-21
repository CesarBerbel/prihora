/**
 * Servico de media (S5, doc 09 §9.4 e §9.5).
 *
 * Tres requisitos de seguranca que nao sao negociaveis, e a razao de cada um:
 *
 *   1. **Validacao por magic bytes**, nao por extensao nem por `Content-Type`. Ambos sao
 *      escolhidos por quem carrega o ficheiro.
 *   2. **Remocao de EXIF**, incluindo GPS. Uma foto de um trabalho feito no estudio
 *      carrega as coordenadas do estudio; uma foto tirada em casa da cliente carrega a
 *      morada dela. Publicar isso seria divulgar moradas privadas sem ninguem reparar.
 *   3. **Limite de tamanho** antes de decodificar, para uma imagem pequena mas
 *      descomprimivel nao esgotar a memoria do servidor.
 *
 * O `sharp` re-codifica sempre a partir dos pixels, o que remove TODOS os metadados por
 * construcao — nao ha lista de campos a apagar que possa ficar incompleta.
 */
import sharp from 'sharp'
import type { Db } from '@/db/client'

/** Antes de decodificar. Um MB depois de comprimido pode ser muito mais na memoria. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
export const MAX_DIMENSION = 1600
/** Variantes servidas ao cliente (doc 05: original + tamanhos derivados). */
export const VARIANTS = { thumb: 320, card: 800, full: 1600 } as const

export type VariantName = keyof typeof VARIANTS

export class MediaError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
    this.name = 'MediaError'
  }
}

/** Assinaturas de ficheiro dos formatos aceites. */
const SIGNATURES: { name: string; bytes: number[]; offset: number }[] = [
  { name: 'image/jpeg', bytes: [0xff, 0xd8, 0xff], offset: 0 },
  { name: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47], offset: 0 },
  { name: 'image/webp', bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 },
  { name: 'image/avif', bytes: [0x66, 0x74, 0x79, 0x70], offset: 4 },
]

/** Le o tipo real do ficheiro. Devolve `null` se nao for uma imagem que aceitemos. */
export function detectImageType(buffer: Buffer): string | null {
  for (const signature of SIGNATURES) {
    const slice = buffer.subarray(signature.offset, signature.offset + signature.bytes.length)
    if (slice.length !== signature.bytes.length) continue
    if (signature.bytes.every((byte, index) => slice[index] === byte)) return signature.name
  }
  return null
}

export interface ProcessedImage {
  data: Buffer
  contentType: string
  width: number
  height: number
  byteSize: number
}

/**
 * Normaliza uma imagem carregada: valida, roda pela orientacao EXIF, redimensiona e
 * re-codifica sem metadados.
 *
 * A rotacao acontece ANTES de os metadados serem descartados — de outra forma, uma foto
 * tirada de lado no telemovel ficaria deitada para sempre.
 */
export async function processUpload(buffer: Buffer): Promise<ProcessedImage> {
  if (buffer.byteLength === 0) throw new MediaError('EMPTY', 'Ficheiro vazio.')
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new MediaError('TOO_LARGE', 'A imagem nao pode ter mais de 8 MB.')
  }

  const detected = detectImageType(buffer)
  if (!detected) {
    throw new MediaError('UNSUPPORTED', 'So aceitamos imagens JPEG, PNG, WebP ou AVIF.')
  }

  try {
    const pipeline = sharp(buffer, { limitInputPixels: 50_000_000 })
      // Aplica a orientacao EXIF aos pixels; depois disso a informacao deixa de fazer falta.
      .rotate()
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      // Sem `withMetadata()`: o `sharp` descarta tudo por omissao, incluindo GPS.
      .webp({ quality: 82 })

    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true })

    return {
      data,
      contentType: 'image/webp',
      width: info.width,
      height: info.height,
      byteSize: data.byteLength,
    }
  } catch (error) {
    if (error instanceof MediaError) throw error
    throw new MediaError('DECODE_FAILED', 'Nao conseguimos ler esta imagem.')
  }
}

export async function storeImage(
  sql: Db,
  ownerUserId: string,
  image: ProcessedImage,
): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO media_files (owner_user_id, content_type, byte_size, width, height, data)
    VALUES (${ownerUserId}, ${image.contentType}, ${image.byteSize}, ${image.width},
            ${image.height}, ${image.data})
    RETURNING id
  `
  return row!.id
}

export interface StoredImage {
  data: Buffer
  contentType: string
  width: number
  height: number
}

export async function loadImage(sql: Db, id: string): Promise<StoredImage | null> {
  const [row] = await sql<
    { data: Buffer; content_type: string; width: number; height: number }[]
  >`
    SELECT data, content_type, width, height FROM media_files WHERE id = ${id}
  `
  if (!row) return null
  return { data: row.data, contentType: row.content_type, width: row.width, height: row.height }
}

/** Redimensiona a pedido para a variante servida. */
export async function renderVariant(image: StoredImage, variant: VariantName): Promise<Buffer> {
  const width = VARIANTS[variant]
  if (image.width <= width) return image.data

  return sharp(image.data)
    .resize({ width, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()
}

/** Lado do avatar guardado. Chega para ecras densos sem guardar mais do que se mostra. */
export const AVATAR_SIZE = 512

export interface CropBox {
  /** Canto superior esquerdo e lado, em FRACCOES da menor dimensao util da imagem. */
  x: number
  y: number
  size: number
}

/**
 * Recorta um quadrado e produz o avatar.
 *
 * O recorte vem em fraccoes, e nao em pixeis: o ecra ve a imagem redimensionada a uma
 * largura qualquer, e nao tem como saber a resolucao real. Fraccoes sobrevivem a
 * qualquer escala, e ao facto de o servidor rodar a imagem pela orientacao EXIF depois
 * de o ecra ja a ter mostrado.
 *
 * O recorte e feito sobre a imagem JA RODADA, pela mesma razao: uma foto tirada de lado
 * tem largura e altura trocadas ate a rotacao ser aplicada, e recortar antes disso
 * cortaria o sitio errado.
 */
export async function processAvatar(buffer: Buffer, crop: CropBox): Promise<ProcessedImage> {
  if (buffer.byteLength === 0) throw new MediaError('EMPTY', 'Ficheiro vazio.')
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new MediaError('TOO_LARGE', 'A imagem nao pode ter mais de 8 MB.')
  }
  if (!detectImageType(buffer)) {
    throw new MediaError('UNSUPPORTED', 'So aceitamos imagens JPEG, PNG, WebP ou AVIF.')
  }

  try {
    const rotated = await sharp(buffer, { limitInputPixels: 50_000_000 }).rotate().toBuffer()
    const meta = await sharp(rotated).metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0
    if (width === 0 || height === 0) {
      throw new MediaError('DECODE_FAILED', 'Nao conseguimos ler esta imagem.')
    }

    // O quadrado nao pode sair da imagem, por muito que o ecra tenha pedido.
    const shorter = Math.min(width, height)
    const side = Math.round(clamp(crop.size, 0.05, 1) * shorter)
    const left = Math.round(clamp(crop.x, 0, 1) * (width - side))
    const top = Math.round(clamp(crop.y, 0, 1) * (height - side))

    const { data, info } = await sharp(rotated)
      .extract({ left, top, width: side, height: side })
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true })

    return {
      data,
      contentType: 'image/webp',
      width: info.width,
      height: info.height,
      byteSize: data.byteLength,
    }
  } catch (error) {
    if (error instanceof MediaError) throw error
    throw new MediaError('DECODE_FAILED', 'Nao conseguimos recortar esta imagem.')
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}
