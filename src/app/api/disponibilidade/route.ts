/**
 * Leitura publica de disponibilidade.
 *
 * Devolve exatamente o que `getSlots` produz, incluindo `closed_reason` — dizer
 * *porque* nao ha horario converte muito melhor do que uma lista vazia (doc 12, 12.2).
 *
 * Os codigos de erro e os estados HTTP seguem a tabela do doc 12, 12.12: uma condicao
 * prevista nunca sai daqui como 500.
 */
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/db/client'
import { AvailabilityError, isAvailabilityError } from '@/core/availability/errors'
import { getSlotsFor } from '@/server/availability/service'

export const dynamic = 'force-dynamic'

const querySchema = z.object({
  profissional: z.string().uuid(),
  servico: z.string().uuid(),
  de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  modalidade: z.enum(['at_venue', 'at_professional_home', 'at_client_home']).default('at_venue'),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
})

/** Guarda de custo: um intervalo enorme torna a consulta cara sem servir ninguem. */
const MAX_DAYS = 62

export async function GET(request: Request) {
  const url = new URL(request.url)

  const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams))
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'PARAMETROS_INVALIDOS', issues: parsed.error.issues },
      { status: 422 },
    )
  }

  const { profissional, servico, de, ate, modalidade, lat, lng } = parsed.data
  const days = (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000
  if (days < 0 || days > MAX_DAYS) {
    return NextResponse.json(
      { error: 'INTERVALO_INVALIDO', message: `O intervalo tem de ter entre 1 e ${MAX_DAYS + 1} dias.` },
      { status: 422 },
    )
  }

  try {
    const result = await getSlotsFor(
      db(),
      profissional,
      servico,
      { from: de, to: ate },
      modalidade,
      {
        now: Date.now(),
        clientGeo: lat !== undefined && lng !== undefined ? { lat, lng } : null,
      },
    )

    return NextResponse.json(result, {
      // Alinhado com o TTL da cache de leitura (doc 12, 12.10).
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=30' },
    })
  } catch (error) {
    if (isAvailabilityError(error)) {
      return NextResponse.json(error.toJSON(), { status: error.httpStatus })
    }
    throw error
  }
}

export type { AvailabilityError }
