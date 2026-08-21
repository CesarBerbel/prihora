import Link from 'next/link'
import type { Metadata, Route } from 'next'
import QRCode from 'qrcode'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { loadCompletenessInput, loadSlugStatus } from '@/server/profile/queries'
import { computeCompleteness, missingItems } from '@/core/profile/completeness'
import { Badge, Card, PageHeader } from '@/ui/index'
import { LocationForm, ProfileForm, SlugForm, VisibilityForm } from './profile-forms'
import { AvatarForm } from './avatar-form'

export const metadata: Metadata = { title: 'Perfil publico' }
export const dynamic = 'force-dynamic'

/** Em producao vem de uma variavel de ambiente; em dev o que importa e ser copiavel. */
const PUBLIC_BASE = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://prihora.pt'

export default async function PerfilPage() {
  const { professionalId } = await requireProfessional('/painel/perfil')
  const sql = db()

  const [profileRows, locationRows, slugStatus, completenessInput] = await Promise.all([
    sql<
      {
        display_name: string
        headline: string | null
        bio: string | null
        specialties: string[]
        social_links: Record<string, string>
        visibility: 'listed' | 'link_only'
        published_at: Date | null
        avatar_url: string | null
      }[]
    >`
      SELECT p.display_name, p.headline, p.bio, p.specialties, p.social_links,
             p.visibility, p.published_at, u.avatar_url
        FROM professionals p JOIN users u ON u.id = p.user_id
       WHERE p.id = ${professionalId}
    `,
    sql<
      {
        label: string
        address_line1: string
        address_line2: string | null
        postal_code: string
        city: string
        municipality: string | null
        notes_for_client: string | null
        lat: number | null
        lng: number | null
      }[]
    >`
      SELECT l.label, l.address_line1, l.address_line2, l.postal_code, l.city,
             l.municipality, l.notes_for_client,
             ST_Y(l.geo::geometry) AS lat, ST_X(l.geo::geometry) AS lng
        FROM locations l JOIN professionals p ON p.primary_location_id = l.id
       WHERE p.id = ${professionalId}
    `,
    loadSlugStatus(sql, professionalId),
    loadCompletenessInput(sql, professionalId),
  ])

  const profile = profileRows[0]!
  const location = locationRows[0] ?? null
  const completeness = computeCompleteness(completenessInput)
  const missing = missingItems(completeness)

  const publicUrl = `${PUBLIC_BASE}/${slugStatus.current}`
  // QR em SVG, gerado no servidor: entra no HTML sem pedido extra nem dependencia
  // de JavaScript no cliente (P7.5).
  const qrSvg = await QRCode.toString(publicUrl, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
  })

  return (
    <>
      <PageHeader
        title="Perfil publico"
        description="O que os clientes veem quando abrem o seu link."
        action={
          <Link
            href={`/${slugStatus.current}`}
            className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
          >
            Pre-visualizar
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="space-y-6">
          <Card>
            <h2 className="text-sm font-semibold">Apresentacao</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              O cabecalho do perfil e o que aparece nos resultados de pesquisa.
            </p>
            <ProfileForm
              displayName={profile.display_name}
              headline={profile.headline ?? ''}
              bio={profile.bio ?? ''}
              specialties={profile.specialties.join(', ')}
              socialLinks={profile.social_links ?? {}}
            />
          </Card>

          <Card>
            <h2 className="text-sm font-semibold">Foto de perfil</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              Aparece redonda no perfil e nos resultados. Enquadre-a antes de guardar.
            </p>
            <AvatarForm avatarUrl={profile.avatar_url} />
          </Card>

          <Card>
            <h2 className="text-sm font-semibold">Onde atende</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              A morada aparece no perfil e as instrucoes de chegada evitam telefonemas.
            </p>
            <LocationForm location={location} />
          </Card>
        </section>

        <aside className="space-y-6">
          {/* US-042 e RN-112: dizer sempre o que falta, com accao direta. */}
          <Card>
            {/*
              §13.13 recusa a barra "perfil 55% completo": mede o esforco da pessoa, nao
              o beneficio dela. O titulo e o que se ganha; o numero fica como referencia
              secundaria, porque o limiar do marketplace e literalmente um score e sem
              ele "faltam 15 pontos" nao se percebe.
            */}
            <h2 className="text-sm font-semibold">
              {completeness.listable ? 'Pronto para as buscas' : 'Para aparecer nas buscas'}
            </h2>

            <p className="mt-2 text-sm text-ink-soft">
              {completeness.listable
                ? 'Ja cumpre o minimo para ser listado no marketplace quando ele abrir na sua zona.'
                : missing.length === 1
                  ? 'Falta uma coisa. O seu link direto funciona na mesma, desde ja.'
                  : `Faltam ${missing.length} coisas. O seu link direto funciona na mesma, desde ja.`}
            </p>

            {missing.length > 0 && (
              <ul className="mt-4 space-y-2">
                {missing.map((item) => (
                  <li key={item.key} className="flex items-baseline justify-between gap-3 text-sm">
                    {/* O nucleo nao conhece o tipo de rotas do Next; o destino vem de RN-112. */}
                    <Link href={item.href as Route} className="underline decoration-line-strong underline-offset-2">
                      {item.label}
                      {item.progress && (
                        <span className="text-ink-faint">
                          {' '}
                          ({item.progress.current} de {item.progress.required})
                        </span>
                      )}
                    </Link>
                    <span className="shrink-0 text-ink-faint tabular-nums">+{item.points}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* US-041 e P7.5 */}
          <Card>
            <h2 className="text-sm font-semibold">O seu link</h2>
            <p className="mt-2 font-medium break-all">{publicUrl}</p>

            <div
              className="mt-4 w-40 [&>svg]:h-auto [&>svg]:w-full"
              // SVG gerado localmente pela biblioteca de QR a partir do proprio URL.
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <p className="mt-2 text-sm text-ink-faint">
              Imprima o codigo ou ponha o link na bio do Instagram.
            </p>

            <div className="mt-5 border-t border-line pt-4">
              <SlugForm
                current={slugStatus.current}
                allowed={slugStatus.change.allowed}
                blockedReason={
                  slugStatus.change.allowed
                    ? null
                    : slugStatus.change.reason === 'DENTRO_DOS_30_DIAS'
                      ? `Fixo ate ${new Date(slugStatus.change.availableAt).toLocaleDateString('pt-PT')} — os primeiros 30 dias apos publicar.`
                      : 'Ja usou as duas alteracoes permitidas nos ultimos 12 meses.'
                }
                changesLeft={slugStatus.change.allowed ? slugStatus.change.changesLeft : 0}
              />
            </div>

            {slugStatus.redirects.length > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="text-sm font-medium">Links antigos que ainda funcionam</p>
                <ul className="mt-1 space-y-1 text-sm text-ink-soft">
                  {slugStatus.redirects.map((redirect) => (
                    <li key={redirect.slug}>
                      /{redirect.slug} ate {redirect.expiresAt.toLocaleDateString('pt-PT')}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          {/* P7.6 */}
          <Card>
            <h2 className="text-sm font-semibold">Visibilidade</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              O link direto funciona sempre. Isto decide apenas se pode aparecer nas buscas.
            </p>
            <VisibilityForm visibility={profile.visibility} listable={completeness.listable} />
            {!completeness.listable && profile.visibility === 'listed' && (
              <p className="mt-3 text-sm text-ink-faint">
                <Badge tone="warn">Ainda nao listado</Badge> O score tem de chegar a 70.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </>
  )
}
