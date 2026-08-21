/**
 * C-03 — Perfil publico (doc 06, 6.7).
 *
 * Cada perfil e uma landing page indexavel com JSON-LD: e a base da aquisicao organica,
 * e os clientes que os profissionais trazem pelo link direto sao aquisicao gratuita e
 * recorrente (doc 11, R-06). Tudo o que importa esta no HTML inicial.
 */
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { resolvePublicProfile, type PublicProfile } from '@/server/profile/queries'
import { getDayGridFor, getSlotsFor } from '@/server/availability/service'
import type { GridSlot } from '@/core/availability/engine'
import { civilDateOf, addCivilDays, type CivilDate } from '@/core/time/zone'
import type { SlotsResult } from '@/core/availability/types'
import { Badge, Card, formatEuros, formatMinutes } from '@/ui/index'
import { recordProfileVisit } from '@/server/attribution/touches'
import { listPublicReviews, ratingBreakdown } from '@/server/reviews/reviews'
import { ProfileJsonLd } from './json-ld'
import { AvailabilityPanel } from './availability-panel'

export const dynamic = 'force-dynamic'

/** Quantos dias de disponibilidade servir de uma vez no perfil. */
const PREVIEW_DAYS = 14

const CRITERION_LABELS: Record<string, string> = {
  quality: 'Qualidade',
  service: 'Atendimento',
  punctuality: 'Pontualidade',
  ambience: 'Ambiente',
  result: 'Resultado',
}

const MODE_LABEL: Record<string, string> = {
  at_venue: 'No estudio',
  at_professional_home: 'Em casa da profissional',
  at_client_home: 'Ao domicilio',
}

async function load(slug: string): Promise<PublicProfile> {
  const resolved = await resolvePublicProfile(db(), decodeURIComponent(slug).toLowerCase())
  if (!resolved) notFound()
  // RN-006: o slug antigo redireciona 301 durante 12 meses.
  if ('redirectTo' in resolved) permanentRedirect(`/${resolved.redirectTo}`)
  return resolved.profile
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const resolved = await resolvePublicProfile(db(), decodeURIComponent(slug).toLowerCase())
  if (!resolved || 'redirectTo' in resolved) return { title: 'Perfil nao encontrado' }

  const profile = resolved.profile
  const place = profile.location ? `${profile.location.city}` : 'Portugal'
  const description =
    profile.headline ??
    profile.bio?.slice(0, 155) ??
    `Marque online com ${profile.displayName} em ${place}. Horarios reais, sem trocar mensagens.`

  return {
    title: `${profile.displayName}${profile.headline ? ` — ${profile.headline}` : ''}`,
    description,
    alternates: { canonical: `/${profile.slug}` },
    openGraph: {
      type: 'profile',
      title: profile.displayName,
      description,
      locale: 'pt_PT',
      ...(profile.avatarUrl ? { images: [{ url: profile.avatarUrl }] } : {}),
    },
    // M2.11 e doc 11, R-06: as paginas publicas sao indexaveis desde o dia 1.
    robots: profile.visibility === 'listed' ? { index: true, follow: true } : { index: false, follow: true },
  }
}

export default async function PerfilPublicoPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ servico?: string; de?: string; dia?: string }>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const profile = await load(slug)

  // RN-090 e RN-091: a origem e observada pelo servidor no momento da chegada, e nao
  // deduzida no fim a partir do que o formulario disser.
  await recordProfileVisit(profile.id)

  const selectedService =
    profile.services.find((s) => s.id === query.servico) ?? profile.services[0] ?? null

  const today = civilDateOf(Date.now(), profile.timezone)
  const from: CivilDate = /^\d{4}-\d{2}-\d{2}$/.test(query.de ?? '') && query.de! >= today ? query.de! : today

  // A disponibilidade so e calculada quando ha o que calcular: sem servico ou sem
  // horario publicado, o dia seria sempre vazio e a consulta desperdicada.
  let availability: SlotsResult | null = null
  let grid: GridSlot[] = []
  /**
   * O dia pedido, se houver; caso contrario o proximo com vagas — decidido abaixo,
   * depois de a disponibilidade ser conhecida.
   */
  let selectedDate: CivilDate | null = /^\d{4}-\d{2}-\d{2}$/.test(query.dia ?? '')
    ? query.dia!
    : null

  if (selectedService && profile.hasWorkingHours) {
    const mode = selectedService.modes.includes('at_venue')
      ? 'at_venue'
      : (selectedService.modes[0] as 'at_professional_home' | 'at_client_home')

    // Ao domicilio exige morada para calcular o raio (RN-141); nesse caso o perfil
    // nao mostra horarios, mostra a explicacao.
    if (mode !== 'at_client_home') {
      availability = await getSlotsFor(
        db(),
        profile.id,
        selectedService.id,
        { from, to: addCivilDays(from, PREVIEW_DAYS - 1) },
        mode,
        { now: Date.now() },
      )

      // O primeiro COM VAGAS, e nao o primeiro da lista: abrir num domingo fechado seria
      // escolher por alguem, e escolher mal.
      if (!selectedDate) {
        selectedDate = availability.days.find((d) => d.slots.length > 0)?.date ?? null
      }

      if (selectedDate && availability.days.some((d) => d.date === selectedDate)) {
        grid = await getDayGridFor(
          db(),
          profile.id,
          selectedService.id,
          selectedDate,
          mode,
          { now: Date.now() },
        )
      }
    }
  }

  // M2.5: avaliacoes verificadas, com a resposta do profissional quando existe.
  const [reviews, breakdown] = await Promise.all([
    listPublicReviews(db(), profile.id, 10),
    ratingBreakdown(db(), profile.id),
  ])

  return (
    <main className="mx-auto max-w-3xl px-6 pt-8 pb-28">
      <ProfileJsonLd profile={profile} openingHours={profile.openingHours} />

      {/* Cabecalho (M2.2) */}
      <header className="flex flex-wrap items-start gap-5">
        {profile.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={profile.avatarUrl}
            alt=""
            className="size-20 shrink-0 rounded-full object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex size-20 shrink-0 items-center justify-center rounded-full bg-brand-soft text-2xl font-semibold text-brand-strong"
          >
            {profile.displayName.slice(0, 1)}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{profile.displayName}</h1>
          {profile.headline && <p className="mt-1 text-ink-soft">{profile.headline}</p>}

          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
            {/* RN-105: abaixo de 3 avaliacoes nao ha nota agregada. */}
            {profile.ratingAvg !== null ? (
              <span className="font-medium text-ink">
                {profile.ratingAvg.toFixed(1)} ({profile.ratingCount})
              </span>
            ) : (
              <Badge tone="brand">
                Novo na Prihora
                {profile.completedAppointments > 0 &&
                  ` · ${profile.completedAppointments} atendimento(s)`}
              </Badge>
            )}
            {profile.location && <span>· {profile.location.city}</span>}
            {profile.categories.map((c) => (
              <span key={c.slug}>· {c.name}</span>
            ))}
          </p>

          {profile.specialties.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {profile.specialties.map((specialty) => (
                <li key={specialty}>
                  <Badge>{specialty}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      {profile.bio && (
        <p className="mt-6 leading-relaxed whitespace-pre-line text-ink-soft">{profile.bio}</p>
      )}

      {/* Servicos (M2.3) */}
      <Section title="Servicos">
        {profile.services.length === 0 ? (
          <p className="text-sm text-ink-soft">
            Esta profissional ainda nao publicou servicos.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {profile.services.map((service) => (
              <li key={service.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{service.name}</p>
                  {service.description && (
                    <p className="mt-0.5 text-sm text-ink-soft">{service.description}</p>
                  )}
                  <p className="mt-0.5 text-sm text-ink-faint">
                    {formatMinutes(service.durationMin)} ·{' '}
                    {service.modes.map((m) => MODE_LABEL[m] ?? m).join(', ')}
                  </p>
                </div>
                <p className="font-medium tabular-nums">{formatPrice(service)}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* Portfolio (M2.4) */}
      {profile.portfolio.length > 0 && (
        <Section title="Trabalhos">
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {profile.portfolio.map((item) => (
              <li key={item.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${item.imageUrl}?t=thumb`}
                  alt={item.title ?? `Trabalho de ${profile.displayName}`}
                  className="aspect-square w-full rounded-lg object-cover"
                  loading="lazy"
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* Disponibilidade (M2.6) */}
      <Section title="Proximos horarios">
        <AvailabilityPanel
          slug={profile.slug}
          services={profile.services}
          selectedServiceId={selectedService?.id ?? null}
          from={from}
          today={today}
          selectedDate={selectedDate}
          availability={availability}
          grid={grid}
          hasWorkingHours={profile.hasWorkingHours}
          minNoticeMinutes={profile.minNoticeMinutes}
          bookingMode={profile.bookingMode}
        />
      </Section>

      {/* Avaliacoes (M2.5) */}
      {reviews.length > 0 && (
        <Section title={`Avaliacoes (${profile.ratingCount})`}>
          {/* RN-105: a nota agregada e as medias por criterio so a partir de 3. */}
          {profile.ratingAvg !== null && (
            <dl className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              {Object.entries(breakdown)
                .filter(([, value]) => value !== null)
                .map(([key, value]) => (
                  <div key={key}>
                    <dt className="text-xs text-ink-faint">{CRITERION_LABELS[key] ?? key}</dt>
                    <dd className="font-medium tabular-nums">{value!.toFixed(1)}</dd>
                  </div>
                ))}
            </dl>
          )}

          <ul className="divide-y divide-line">
            {reviews.map((review) => (
              <li key={review.id} className="py-3">
                <p className="text-sm font-medium">
                  {review.clientName}
                  <span className="ml-2 tabular-nums text-ink-soft">{review.overall.toFixed(1)}</span>
                  <span className="ml-2 text-xs text-ink-faint">
                    {review.createdAt.toLocaleDateString('pt-PT')}
                  </span>
                </p>
                {review.comment && <p className="mt-1 text-sm text-ink-soft">{review.comment}</p>}
                {review.replyText && (
                  <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
                    <strong>{profile.displayName}:</strong> {review.replyText}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* Onde (M2.7) */}
      {profile.location && (
        <Section title="Onde">
          <p className="font-medium">{profile.location.label}</p>
          <p className="mt-1 text-sm text-ink-soft">
            {profile.location.addressLine1}
            {profile.location.addressLine2 && `, ${profile.location.addressLine2}`}
            <br />
            {profile.location.postalCode} {profile.location.city}
          </p>
          {profile.location.notesForClient && (
            <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
              {profile.location.notesForClient}
            </p>
          )}
          {profile.location.lat !== null && profile.location.lng !== null && (
            <a
              className="mt-3 inline-block text-sm font-medium text-brand underline"
              href={`https://www.openstreetmap.org/?mlat=${profile.location.lat}&mlon=${profile.location.lng}#map=17/${profile.location.lat}/${profile.location.lng}`}
              target="_blank"
              rel="noreferrer"
            >
              Ver no mapa
            </a>
          )}
        </Section>
      )}

      {/* Politicas (M2.8) — visiveis antes de reservar, e guardadas no snapshot (RN-066) */}
      <Section title="Politicas">
        <ul className="space-y-1.5 text-sm text-ink-soft">
          <li>
            Cancelamento livre ate <strong className="text-ink">{profile.cancellationWindowHours} horas</strong> antes.
          </li>
          <li>
            Antecedencia minima para marcar:{' '}
            <strong className="text-ink">{formatMinutes(profile.minNoticeMinutes)}</strong>.
          </li>
          <li>
            Marcacoes ate <strong className="text-ink">{profile.maxAdvanceDays} dias</strong> de antecedencia.
          </li>
          {profile.bookingMode === 'approval' && (
            <li>As marcacoes ficam a aguardar confirmacao da profissional.</li>
          )}
        </ul>
        {profile.cancellationPolicyText && (
          <p className="mt-3 whitespace-pre-line text-sm text-ink-soft">
            {profile.cancellationPolicyText}
          </p>
        )}
      </Section>

      {/* Redes e partilha (M2.9) */}
      {Object.keys(profile.socialLinks).length > 0 && (
        <Section title="Onde mais encontrar">
          <ul className="flex flex-wrap gap-3 text-sm">
            {Object.entries(profile.socialLinks).map(([key, value]) => (
              <li key={key}>
                <a
                  className="font-medium text-brand underline"
                  href={normalizeSocialUrl(key, value)}
                  target="_blank"
                  rel="me noreferrer"
                >
                  {key}
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <footer className="mt-12 border-t border-line pt-6 text-sm text-ink-faint">
        Agenda gerida na Prihora. Os horarios acima sao os que a profissional tem mesmo livres.
      </footer>

      {/* M2.10: CTA de reserva persistente. */}
      {profile.services.length > 0 && profile.hasWorkingHours && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface-raised/95 px-6 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <p className="hidden text-sm text-ink-soft sm:block">
              {profile.bookingMode === 'approval'
                ? 'Pedido sujeito a confirmacao'
                : 'Confirmacao imediata'}
            </p>
            <Link
              href={`/${profile.slug}/reservar` as Route}
              className="flex-1 rounded-lg bg-brand px-5 py-2.5 text-center text-sm font-medium text-white hover:bg-brand-strong sm:flex-none"
            >
              Marcar
            </Link>
          </div>
        </div>
      )}
    </main>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">{title}</h2>
      <Card>{children}</Card>
    </section>
  )
}

/** RN-022: `from` exibe-se como "desde X"; `on_request` nao mostra valor. */
function formatPrice(service: { priceType: string; priceCents: number | null }): string {
  if (service.priceType === 'on_request' || service.priceCents === null) return 'a combinar'
  if (service.priceType === 'from') return `desde ${formatEuros(service.priceCents)}`
  return formatEuros(service.priceCents)
}

function normalizeSocialUrl(key: string, value: string): string {
  if (value.startsWith('http://') || value.startsWith('https://')) return value
  if (key === 'instagram') return `https://instagram.com/${value.replace(/^@/, '')}`
  if (key === 'facebook') return `https://facebook.com/${value.replace(/^@/, '')}`
  return `https://${value}`
}
