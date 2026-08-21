/**
 * Dados estruturados do perfil publico (M2.11).
 *
 * `BeautySalon` (subtipo de `LocalBusiness`) com `hasOfferCatalog` dos servicos.
 * `aggregateRating` so entra a partir de 3 avaliacoes — publicar uma media de uma
 * unica avaliacao seria enganador para quem procura, e o RN-105 ja o proibe no ecra.
 */
import type { PublicProfile } from '@/server/profile/queries'

const WEEK_DAY_SCHEMA = [
  'https://schema.org/Sunday',
  'https://schema.org/Monday',
  'https://schema.org/Tuesday',
  'https://schema.org/Wednesday',
  'https://schema.org/Thursday',
  'https://schema.org/Friday',
  'https://schema.org/Saturday',
] as const

export interface OpeningHour {
  weekday: number
  startTime: string
  endTime: string
}

export function ProfileJsonLd({
  profile,
  openingHours = [],
  baseUrl = 'https://prihora.pt',
}: {
  profile: PublicProfile
  openingHours?: OpeningHour[]
  baseUrl?: string
}) {
  const url = `${baseUrl}/${profile.slug}`

  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BeautySalon',
    '@id': url,
    name: profile.displayName,
    url,
    ...(profile.headline ? { slogan: profile.headline } : {}),
    ...(profile.bio ? { description: profile.bio } : {}),
    ...(profile.avatarUrl ? { image: profile.avatarUrl } : {}),
    ...(profile.specialties.length > 0 ? { knowsAbout: profile.specialties } : {}),
    ...(Object.values(profile.socialLinks).length > 0
      ? { sameAs: Object.values(profile.socialLinks) }
      : {}),
    priceRange: priceRangeOf(profile),
    currenciesAccepted: 'EUR',
  }

  if (profile.location) {
    data.address = {
      '@type': 'PostalAddress',
      streetAddress: [profile.location.addressLine1, profile.location.addressLine2]
        .filter(Boolean)
        .join(', '),
      postalCode: profile.location.postalCode,
      addressLocality: profile.location.city,
      addressCountry: 'PT',
    }
    if (profile.location.lat !== null && profile.location.lng !== null) {
      data.geo = {
        '@type': 'GeoCoordinates',
        latitude: profile.location.lat,
        longitude: profile.location.lng,
      }
    }
  }

  if (openingHours.length > 0) {
    data.openingHoursSpecification = openingHours.map((hour) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: WEEK_DAY_SCHEMA[hour.weekday],
      opens: hour.startTime,
      closes: hour.endTime,
    }))
  }

  if (profile.services.length > 0) {
    data.hasOfferCatalog = {
      '@type': 'OfferCatalog',
      name: 'Servicos',
      itemListElement: profile.services.map((service) => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: service.name,
          ...(service.description ? { description: service.description } : {}),
          provider: { '@id': url },
        },
        ...(service.priceCents !== null && service.priceType !== 'on_request'
          ? {
              price: (service.priceCents / 100).toFixed(2),
              priceCurrency: 'EUR',
            }
          : {}),
        availability: 'https://schema.org/InStock',
      })),
    }
  }

  // RN-105: sem 3 avaliacoes nao ha nota agregada — nem no ecra, nem nos dados estruturados.
  if (profile.ratingAvg !== null && profile.ratingCount >= 3) {
    data.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: profile.ratingAvg,
      reviewCount: profile.ratingCount,
      bestRating: 5,
      worstRating: 1,
    }
  }

  return (
    <script
      type="application/ld+json"
      // Conteudo gerado por nos a partir de JSON.stringify: nao ha interpolacao de
      // HTML. O escape de `<` evita o unico vetor que resta, um `</script>` no texto.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}

function priceRangeOf(profile: PublicProfile): string {
  const prices = profile.services
    .map((s) => s.priceCents)
    .filter((cents): cents is number => cents !== null)
  if (prices.length === 0) return '€€'
  const min = Math.min(...prices) / 100
  const max = Math.max(...prices) / 100
  return min === max ? `€${min.toFixed(0)}` : `€${min.toFixed(0)}–€${max.toFixed(0)}`
}
