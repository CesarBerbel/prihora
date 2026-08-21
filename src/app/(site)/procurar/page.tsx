/**
 * C-02 — Resultados da busca (doc 06, 6.1 e 6.7).
 *
 * Os horarios nos cartoes sao reais: vem do calculo da etapa 4 do §12.9, nunca do
 * indice. Tocar num slot leva direto a confirmacao, sem passar pelo perfil — e o
 * caminho mais curto entre encontrar e marcar.
 */
import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { searchMarketplace } from '@/server/marketplace/search'
import { listCategoriesWithSupply } from '@/server/marketplace/search'
import { Badge, Card, EmptyState, PageHeader, formatEuros } from '@/ui/index'
import { SearchForm } from './search-form'

export const metadata: Metadata = { title: 'Procurar' }
export const dynamic = 'force-dynamic'

/** Uma so ocorrencia de `?categoria=` chega como texto; varias, como lista. */
function asList(value: string | string[] | undefined): string[] {
  if (value === undefined) return []
  return (Array.isArray(value) ? value : [value]).filter(Boolean)
}

/** Coordenada valida ou nada. Nunca um `NaN` a viajar ate ao calculo da distancia. */
function asCoordinate(value: string | undefined, limit: number): number | null {
  if (value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && Math.abs(parsed) <= limit ? parsed : null
}

export default async function ProcurarPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    categoria?: string | string[]
    quando?: string
    onde?: string
    lat?: string
    lng?: string
  }>
}) {
  const query = await searchParams
  const sql = db()

  const chosen = asList(query.categoria)
  const lat = asCoordinate(query.lat, 90)
  const lng = asCoordinate(query.lng, 180)
  const geo = lat !== null && lng !== null ? { lat, lng } : null

  // Sem nada escolhido nao ha busca a fazer. Correr as quatro etapas do §12.9 para
  // devolver "escolha alguma coisa" seria trabalho a mais para a mesma resposta.
  const searched = chosen.length > 0 || Boolean(query.q)

  const [categories, result] = await Promise.all([
    listCategoriesWithSupply(sql),
    searched
      ? searchMarketplace(sql, {
          term: query.q,
          categorySlugs: chosen,
          when: (query.quando as 'agora' | 'hoje' | 'amanha' | 'semana' | 'qualquer') ?? 'qualquer',
          // Com coordenadas, a localidade e apenas o ROTULO do sitio onde a pessoa esta
          // — quem toca em "Perto de mim" ve o campo preenchido com "Odivelas", e nao
          // esta a pedir profissionais cujo concelho se chame Odivelas. Usa-la como
          // filtro esvaziaria a busca de quem vive na periferia de uma zona aberta.
          // Editar o campo descarta as coordenadas no formulario, e ai volta a filtrar.
          municipality: geo ? undefined : query.onde,
          geo,
        })
      : null,
  ])

  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <PageHeader title="Procurar" description="Horarios reais, de quem tem mesmo a agenda aberta." />

      <SearchForm
        categories={categories}
        selected={chosen}
        term={query.q ?? ''}
        when={query.quando ?? 'qualquer'}
        where={query.onde ?? ''}
        geo={geo}
      />

      <div className="mt-10">
      {result === null ? (
        // Ainda nao ha escolha nenhuma: o formulario e que e a pagina.
        null
      ) : !result.marketplaceOpen ? (
        <EmptyState
          title="A busca ainda nao esta disponivel"
          reason="Se tiver o link de alguem, pode marcar diretamente."
        />
      ) : result.cards.length === 0 ? (
        <EmptyState
          title={
            result.requestedPlace
              ? `Ainda nao ha ninguem que faca isto perto de ${result.requestedPlace}`
              : 'Sem resultados'
          }
          reason="Experimente alargar a data ou escolher mais servicos. Se tiver o link de alguem, pode marcar diretamente."
          action={
            <Link href="/procurar" className="text-sm font-medium text-brand underline">
              Comecar de novo
            </Link>
          }
        />
      ) : (
        <>
          {/* Nada no sitio pedido: dizer isso antes dos cartoes, e nao depois. Quem ve
              uma lista sem aviso assume que os resultados sao locais, e so descobre a
              distancia ao abrir um perfil — a pior altura para descobrir. */}
          {result.scope === 'nearby' && (
            <div className="mb-5 rounded-lg border border-warn/40 bg-warn-soft px-4 py-3">
              <p className="font-medium">
                {result.requestedPlace
                  ? `Ainda nao ha ninguem em ${result.requestedPlace}.`
                  : 'Ainda nao ha ninguem na sua zona.'}
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {result.nearestKm !== null
                  ? `Estes sao os mais proximos, por ordem de distancia. O primeiro fica a ${result.nearestKm} km.`
                  : 'Estes sao os mais proximos, por ordem de distancia.'}
              </p>
            </div>
          )}

        <ul className="space-y-3">
          {result.cards.map((card) => (
            <li key={card.professionalId}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <Link
                        href={`/${card.slug}` as Route}
                        className="underline decoration-line-strong underline-offset-2"
                      >
                        {card.displayName}
                      </Link>
                      {card.availableNow && <Badge tone="positive">Disponivel agora</Badge>}
                    </p>

                    <p className="mt-1 text-sm text-ink-soft">
                      {card.ratingAvg !== null ? (
                        <span className="font-medium text-ink">
                          {card.ratingAvg.toFixed(1)} ({card.ratingCount})
                        </span>
                      ) : (
                        <span>Novo na Prihora</span>
                      )}
                      {card.city && ` · ${card.city}`}
                      {card.distanceKm !== null && ` · ${card.distanceKm} km`}
                    </p>

                    {card.headline && <p className="mt-1 text-sm text-ink-faint">{card.headline}</p>}
                    {card.fromPriceCents !== null && (
                      <p className="mt-1 text-sm">desde {formatEuros(card.fromPriceCents)}</p>
                    )}
                  </div>
                </div>

                {card.slots.length > 0 ? (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {card.slots.map((slot) => (
                      <li key={slot.start}>
                        {/* Tocar num slot reserva direto (doc 06, C-02). */}
                        <Link
                          href={
                            `/${card.slug}/reservar/${card.cheapestServiceId}/confirmar?inicio=${encodeURIComponent(slot.start)}` as Route
                          }
                          className="inline-block rounded-lg border border-line bg-surface-raised px-3 py-1.5 text-sm font-medium tabular-nums hover:border-brand hover:text-brand-strong"
                        >
                          {slot.local}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  // RN-122: sem vaga no periodo, indica-se o proximo horario livre.
                  card.nextFreeAt && (
                    <p className="mt-3 text-sm text-ink-faint">
                      Proximo horario livre em{' '}
                      {new Intl.DateTimeFormat('pt-PT', {
                        day: 'numeric',
                        month: 'long',
                        hour: '2-digit',
                        minute: '2-digit',
                      }).format(card.nextFreeAt)}
                    </p>
                  )
                )}
              </Card>
            </li>
          ))}
        </ul>
        </>
      )}
      </div>
    </main>
  )
}
