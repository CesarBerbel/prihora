/**
 * Atribuicao de origem (doc 04, 4.5).
 *
 * Base tecnica do modelo de comissao justo. Duas regras estruturam tudo:
 *
 *   RN-091 — a origem e determinada pelo SERVIDOR, a partir do referrer, dos parametros
 *            de campanha e da sessao de navegacao. Nunca por dado enviado pelo cliente:
 *            se o cliente pudesse escolher a origem, escolheria a que nao paga comissao.
 *   RN-092 — existe um registo de primeiro contacto por par (cliente, profissional),
 *            imutavel. E o que permite cobrar so a primeira marcacao (RN-095) e nao
 *            penalizar a desintermediacao posterior, que o doc 11 (R-03) aceita como
 *            inevitavel e desenha o modelo em torno dela.
 */
import { cookies, headers } from 'next/headers'
import type { Queryable } from '@/db/client'
import type { AppointmentSource } from '@/server/booking/create'

const TOUCH_COOKIE = 'prihora_origem'
const TOUCH_TTL_DAYS = 90
/** RN-093: janela de atribuicao entre a descoberta e a reserva. */
const ATTRIBUTION_WINDOW_DAYS = 30
const MAX_TRACKED_PROFESSIONALS = 30

interface VisitTouch {
  /** Origem observada na primeira visita a este profissional. */
  s: AppointmentSource
  /** Instante da primeira visita, em milissegundos. */
  t: number
}

type TouchMap = Record<string, VisitTouch>

/**
 * De onde veio esta visita.
 *
 * Uma chegada a partir de uma pagina interna de descoberta e marketplace; tudo o resto
 * — link colado numa bio, QR, mensagem, acesso direto — e link direto (RN-090).
 */
function detectSource(referer: string | null, url: URL): AppointmentSource {
  const campaign = url.searchParams.get('utm_source') ?? url.searchParams.get('origem')
  if (campaign === 'marketplace') return 'marketplace'
  if (campaign) return 'direct_link'

  if (!referer) return 'direct_link'

  try {
    const from = new URL(referer)
    // So conta como marketplace se vier de uma pagina de descoberta deste mesmo site.
    if (from.host !== url.host) return 'direct_link'
    const path = from.pathname
    if (path === '/' || path.startsWith('/procurar') || path.startsWith('/categorias')) {
      return 'marketplace'
    }
    return 'direct_link'
  } catch {
    return 'direct_link'
  }
}

async function readTouches(): Promise<TouchMap> {
  const raw = (await cookies()).get(TOUCH_COOKIE)?.value
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as TouchMap) : {}
  } catch {
    // Cookie corrompido ou adulterado: descarta-se em silencio. O pior efeito e
    // perder-se uma atribuicao, nunca atribuir mal.
    return {}
  }
}

/**
 * Regista a chegada de um visitante ao perfil de um profissional.
 *
 * Guarda apenas a PRIMEIRA visita a cada profissional: e ela que conta para RN-092.
 * Visitas seguintes nao reescrevem nada, mesmo que venham por outro caminho.
 *
 * Chamado de um Server Component, onde escrever cookies nem sempre e permitido —
 * dai o `catch`: perder um registo de navegacao nunca pode partir a pagina publica.
 */
export async function recordProfileVisit(professionalId: string, now = Date.now()): Promise<void> {
  try {
    const headerList = await headers()
    const host = headerList.get('host') ?? 'localhost'
    const path = headerList.get('x-invoke-path') ?? '/'
    const url = new URL(`http://${host}${path}`)
    for (const [key, value] of new URLSearchParams(headerList.get('x-search-params') ?? '')) {
      url.searchParams.set(key, value)
    }

    const touches = await readTouches()
    if (touches[professionalId]) return

    const fresh = Object.fromEntries(
      Object.entries(touches)
        .filter(([, touch]) => now - touch.t < TOUCH_TTL_DAYS * 86_400_000)
        .slice(-(MAX_TRACKED_PROFESSIONALS - 1)),
    )
    fresh[professionalId] = { s: detectSource(headerList.get('referer'), url), t: now }

    const store = await cookies()
    store.set(TOUCH_COOKIE, JSON.stringify(fresh), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: TOUCH_TTL_DAYS * 86_400,
    })
  } catch {
    // Server Components sem permissao de escrita de cookies: seguir sem registar.
  }
}

export interface ResolvedSource {
  source: AppointmentSource
  /** Verdadeiro na primeira marcacao deste par (cliente, profissional). */
  isFirstBooking: boolean
  /** RN-094. */
  preExistingClient: boolean
  /** RN-095: so a primeira marcacao com origem marketplace e comissionavel. */
  commissionable: boolean
}

/**
 * Decide a origem de uma marcacao e devolve o que dela decorre.
 *
 * Ordem deliberada, que segue RN-092 a RN-095:
 *   1. ja existe primeiro contacto? a origem dele manda dentro da janela de atribuicao;
 *   2. o profissional ja tinha este cliente na base? entao e cliente dele (RN-094);
 *   3. caso contrario, vale a navegacao observada.
 */
export async function resolveSource(
  sql: Queryable,
  args: {
    professionalId: string
    clientUserId: string | null
    /** Origem observada na navegacao, vinda de `recordProfileVisit`. */
    observed: AppointmentSource
    now?: number
  },
): Promise<ResolvedSource> {
  const now = args.now ?? Date.now()

  // Sem conta nao ha par (cliente, profissional) a que prender a atribuicao.
  if (!args.clientUserId) {
    return {
      source: args.observed,
      isFirstBooking: true,
      preExistingClient: false,
      commissionable: false,
    }
  }

  const [existing] = await sql<
    {
      first_source: AppointmentSource
      first_seen_at: Date
      first_appointment_id: string | null
      pre_existing_client: boolean
    }[]
  >`
    SELECT first_source, first_seen_at, first_appointment_id, pre_existing_client
      FROM attribution_touches
     WHERE client_user_id = ${args.clientUserId} AND professional_id = ${args.professionalId}
  `

  if (existing) {
    const withinWindow =
      now - existing.first_seen_at.getTime() <= ATTRIBUTION_WINDOW_DAYS * 86_400_000

    // RN-093: descobriu no marketplace e reservou pelo link direto dentro de 30 dias?
    // A marcacao e atribuida ao marketplace.
    const source =
      existing.first_source === 'marketplace' && withinWindow ? 'marketplace' : args.observed

    const isFirstBooking = existing.first_appointment_id === null

    return {
      source,
      isFirstBooking,
      preExistingClient: existing.pre_existing_client,
      // RN-095: so a primeira, e so se a origem for marketplace e o cliente nao for
      // ja do profissional.
      commissionable: isFirstBooking && source === 'marketplace' && !existing.pre_existing_client,
    }
  }

  // RN-094: prova por correspondencia de telemovel ou email no registo de clientes.
  //
  // So contam fichas que o profissional trouxe consigo — criadas a mao ou importadas.
  // Uma ficha nascida de uma reserva na plataforma nao prova que o cliente ja era dele;
  // prova o contrario. Sem esta distincao, a primeira reserva de qualquer cliente
  // criaria a sua propria prova de que ele ja era do profissional.
  const [known] = await sql<{ id: string }[]>`
    SELECT cr.id
      FROM client_records cr
      JOIN users u ON u.id = ${args.clientUserId}
     WHERE cr.professional_id = ${args.professionalId}
       AND cr.source <> 'booking'
       AND (
         cr.user_id = u.id
         OR (cr.phone IS NOT NULL AND cr.phone = u.phone)
         OR (cr.email IS NOT NULL AND cr.email = u.email)
       )
     LIMIT 1
  `

  const preExistingClient = Boolean(known)
  const source: AppointmentSource = preExistingClient ? 'direct_link' : args.observed

  return {
    source,
    isFirstBooking: true,
    preExistingClient,
    commissionable: source === 'marketplace' && !preExistingClient,
  }
}

/**
 * Grava o primeiro contacto, se ainda nao existir, e liga-o a marcacao que o originou.
 *
 * `ON CONFLICT DO NOTHING` no primeiro contacto: e imutavel por definicao (RN-092), e o
 * trigger da base recusa qualquer tentativa de o reescrever.
 */
export async function recordAttribution(
  sql: Queryable,
  args: {
    professionalId: string
    clientUserId: string | null
    appointmentId: string
    resolved: ResolvedSource
    now?: number
  },
): Promise<void> {
  if (!args.clientUserId) return
  const now = args.now ?? Date.now()

  await sql`
    INSERT INTO attribution_touches
      (client_user_id, professional_id, first_source, first_seen_at,
       first_appointment_id, pre_existing_client)
    VALUES (${args.clientUserId}, ${args.professionalId}, ${args.resolved.source}::appointment_source,
            ${new Date(now)}, ${args.appointmentId}, ${args.resolved.preExistingClient})
    ON CONFLICT (client_user_id, professional_id) DO NOTHING
  `

  // Se o primeiro contacto ja existia sem marcacao associada, esta e a que o concretiza.
  await sql`
    UPDATE attribution_touches
       SET first_appointment_id = ${args.appointmentId}
     WHERE client_user_id = ${args.clientUserId}
       AND professional_id = ${args.professionalId}
       AND first_appointment_id IS NULL
  `
}

/** Origem observada para este profissional na navegacao atual. */
export async function observedSource(professionalId: string): Promise<AppointmentSource> {
  const touches = await readTouches()
  return touches[professionalId]?.s ?? 'direct_link'
}
