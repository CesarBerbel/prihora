/**
 * M4.8 — Adicionar ao calendario.
 *
 * Servido como descarga em vez de anexo para quem marcou no telemovel e nao abriu o
 * email. O conteudo e exatamente o mesmo que segue nas notificacoes.
 */
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { loadClientAppointment } from '@/server/booking/client-queries'
import { buildCalendarEvent } from '@/server/notifications/ics'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const user = await requireUser(`/marcacoes/${code}`)

  const appointment = await loadClientAppointment(db(), user.id, decodeURIComponent(code))
  if (!appointment) return new Response('Marcacao nao encontrada', { status: 404 })

  const cancelled = !['requested', 'confirmed', 'in_progress'].includes(appointment.status)

  const body = buildCalendarEvent({
    code: appointment.code,
    summary: `${appointment.serviceName} — ${appointment.professionalName}`,
    description: `Marcacao ${appointment.code} na Prihora.`,
    location: appointment.locationLine ?? undefined,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    organizerName: appointment.professionalName,
    cancelled,
    sequence: appointment.rescheduleCount,
  })

  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${appointment.code}.ics"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
