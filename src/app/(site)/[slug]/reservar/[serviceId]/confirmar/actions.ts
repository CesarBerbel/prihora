'use server'

import { redirect } from 'next/navigation'
import type { Route } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { AvailabilityError, isAvailabilityError } from '@/core/availability/errors'
import { createBooking } from '@/server/booking/create'
import { loadBookingContext } from '@/server/booking/flow'
import { observedSource, recordAttribution, resolveSource } from '@/server/attribution/touches'
import { notifyBothSides } from '@/server/notifications/send'
import { civilDateOf } from '@/core/time/zone'

export interface ConfirmResult {
  ok: boolean
  message?: string
}

/**
 * C-07 → C-08: a confirmacao (US-021, US-022).
 *
 * A revalidacao atomica acontece dentro de `createBooking` (RN-070). Aqui trata-se do
 * que fazer com cada resultado, e a regra que manda e a decisao de UX 3 do doc 06:
 * um `SLOT_TAKEN` devolve o cliente a escolha de hora **do mesmo dia**, com os horarios
 * atualizados e sem lhe pedir nada de novo.
 */
export async function confirmBooking(_prev: ConfirmResult, form: FormData): Promise<ConfirmResult> {
  const slug = String(form.get('slug'))
  const serviceId = String(form.get('servico'))
  const startsAtIso = String(form.get('inicio'))
  const notes = String(form.get('notas') ?? '').slice(0, 1000)
  // Gerada no cliente e estavel enquanto o formulario estiver aberto: e o que impede
  // que um duplo clique ou uma retentativa de rede criem duas marcacoes (doc 12, 12.11).
  const requestKey = String(form.get('chave'))
  const clientAddress = String(form.get('morada') ?? '') || null
  const lat = Number(form.get('lat'))
  const lng = Number(form.get('lng'))

  const startsAt = Date.parse(startsAtIso)
  if (Number.isNaN(startsAt)) return { ok: false, message: 'Horario invalido.' }

  const user = await requireUser(
    `/${slug}/reservar/${serviceId}/confirmar?inicio=${encodeURIComponent(startsAtIso)}`,
  )

  const sql = db()
  const context = await loadBookingContext(sql, slug, serviceId)
  if (!context || 'redirectTo' in context) return { ok: false, message: 'Servico indisponivel.' }

  // RN-004: um profissional nao reserva consigo proprio.
  if (user.professionalId === context.profile.id) {
    return { ok: false, message: 'Nao pode reservar no seu proprio perfil.' }
  }

  const observed = await observedSource(context.profile.id)
  const resolved = await resolveSource(sql, {
    professionalId: context.profile.id,
    clientUserId: user.id,
    observed,
  })

  let code: string
  try {
    const created = await createBooking(sql, {
      professionalId: context.profile.id,
      serviceId: context.service.id,
      startsAt,
      mode: context.mode,
      // RN-091: determinada pelo servidor, nunca pelo que o formulario enviou.
      source: resolved.source,
      requestKey,
      actor: { type: 'client', userId: user.id },
      client: {
        userId: user.id,
        name: user.name || user.email || 'Cliente',
        phone: user.phone,
        email: user.email,
      },
      locationId: context.locationId,
      notesClient: notes || null,
      // RN-141 e RN-142: a morada fica guardada na marcacao; a chave e o que o motor
      // usa para decidir se ha deslocacao entre atendimentos vizinhos.
      ...(clientAddress
        ? {
            clientAddress: { key: clientAddress, full: clientAddress },
            clientGeo:
              Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null,
          }
        : {}),
    })

    code = created.code

    await recordAttribution(sql, {
      professionalId: context.profile.id,
      clientUserId: user.id,
      appointmentId: created.id,
      resolved,
    })

    // Depois do commit, e sem poder derrubar a marcacao se falhar (RN-135).
    await notifyBothSides(
      sql,
      created.id,
      created.status === 'requested'
        ? { client: 'client_booking_requested', professional: 'professional_new_request' }
        : { client: 'client_booking_confirmed', professional: 'professional_new_booking' },
    )
  } catch (error) {
    if (isAvailabilityError(error)) {
      return handleBookingError(error, {
        slug,
        serviceId,
        startsAt,
        timezone: context.profile.timezone,
        clientAddress,
        lat,
        lng,
      })
    }
    throw error
  }

  redirect(`/marcacoes/${code}?novo=1` as Route)
}

/**
 * Cada codigo de erro tem um destino util (doc 12, 12.12 e doc 06, 6.8).
 *
 * Os que se resolvem escolhendo outra hora devolvem o cliente a C-05 no mesmo dia;
 * os restantes ficam no ecra de confirmacao com a explicacao.
 */
function handleBookingError(
  error: AvailabilityError,
  ctx: {
    slug: string
    serviceId: string
    startsAt: number
    timezone: string
    clientAddress: string | null
    lat: number
    lng: number
  },
): ConfirmResult {
  const backToTimes = new Set(['SLOT_TAKEN', 'SLOT_INVALID', 'MIN_NOTICE_VIOLATION'])

  if (backToTimes.has(error.code)) {
    const day = civilDateOf(ctx.startsAt, ctx.timezone)

    // `dia` alem de `de`: sem ele, C-05 abria a janela naquele dia mas selecionava o
    // primeiro com vagas — que, se aquele acabou de encher, e outro. A pessoa perdia o
    // dia que tinha escolhido sem perceber porque.
    //
    // E a morada volta com ela. Sem isto, quem reserva ao domicilio caia outra vez no
    // pedido de morada e tinha de a reescrever — e a decisao de UX 3 do doc 06 e
    // precisamente que o contexto sobrevive a um SLOT_TAKEN.
    const address =
      ctx.clientAddress && Number.isFinite(ctx.lat) && Number.isFinite(ctx.lng)
        ? `&morada=${encodeURIComponent(ctx.clientAddress)}&lat=${ctx.lat}&lng=${ctx.lng}`
        : ''

    redirect(
      `/${ctx.slug}/reservar/${ctx.serviceId}?de=${day}&dia=${day}&erro=${error.code}${address}` as Route,
    )
  }

  return { ok: false, message: error.message }
}
