/**
 * Autenticacao por OTP (RN-002) e sessoes, contra a base real.
 *
 * Os criterios de aceite sao os cenarios de US-001: codigo valido, codigo expirado
 * e tentativas excedidas.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import { AuthError, requestOtp, verifyOtp } from '@/server/auth/otp'
import { createSession, resolveSession, revokeSession } from '@/server/auth/session'
import { defaultDestination } from '@/server/auth/destination'
import { closeTestDb, testDb, truncateAll } from './helpers'

let sql: Db
const NOW = Date.parse('2026-08-19T10:00:00Z')
const silent = () => {}

beforeEach(async () => {
  sql = await testDb()
  await truncateAll(sql)
})

afterAll(async () => {
  await closeTestDb()
})

describe('codigo de uso unico', () => {
  it('entra com o codigo correto e cria a conta na primeira vez', async () => {
    const sent = await requestOtp(sql, 'Ana@Exemplo.PT', silent, NOW)
    expect(sent.identifier).toBe('ana@exemplo.pt')
    expect(sent.devCode).toMatch(/^\d{6}$/)

    const identity = await verifyOtp(sql, 'ana@exemplo.pt', sent.devCode!, NOW + 5_000)
    expect(identity.isNewUser).toBe(true)

    // A segunda entrada reconhece a mesma conta.
    const again = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW + 120_000)
    const second = await verifyOtp(sql, 'ana@exemplo.pt', again.devCode!, NOW + 125_000)
    expect(second.userId).toBe(identity.userId)
    expect(second.isNewUser).toBe(false)
  })

  it('normaliza telemoveis portugueses para E.164', async () => {
    const sent = await requestOtp(sql, '912 345 678', silent, NOW)
    expect(sent.identifier).toBe('+351912345678')
    expect(sent.channel).toBe('sms')
  })

  it('recusa um identificador que nao e email nem telemovel', async () => {
    await expect(requestOtp(sql, 'ana', silent, NOW)).rejects.toMatchObject({
      code: 'IDENTIFIER_INVALID',
    })
  })

  it('o codigo expira ao fim de 10 minutos', async () => {
    const sent = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    await expect(
      verifyOtp(sql, 'ana@exemplo.pt', sent.devCode!, NOW + 10 * 60_000 + 1),
    ).rejects.toMatchObject({ code: 'CODE_EXPIRED' })
  })

  it('cinco tentativas erradas bloqueiam durante 15 minutos', async () => {
    await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)

    for (let attempt = 1; attempt <= 4; attempt++) {
      await expect(verifyOtp(sql, 'ana@exemplo.pt', '000000', NOW)).rejects.toMatchObject({
        code: 'CODE_INVALID',
      })
    }

    // A quinta bloqueia e oferece o outro canal (US-001).
    await expect(verifyOtp(sql, 'ana@exemplo.pt', '000000', NOW)).rejects.toMatchObject({
      code: 'TOO_MANY_ATTEMPTS',
      details: { alternativeChannel: 'sms' },
    })

    // E enquanto durar o bloqueio nem um codigo novo pode ser pedido.
    await expect(requestOtp(sql, 'ana@exemplo.pt', silent, NOW + 60_000)).rejects.toMatchObject({
      code: 'TOO_MANY_ATTEMPTS',
    })
  })

  it('so permite reenviar ao fim de 60 segundos', async () => {
    await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    await expect(requestOtp(sql, 'ana@exemplo.pt', silent, NOW + 30_000)).rejects.toMatchObject({
      code: 'RESEND_TOO_SOON',
    })
    await expect(requestOtp(sql, 'ana@exemplo.pt', silent, NOW + 61_000)).resolves.toBeTruthy()
  })

  it('pedir um codigo novo invalida o anterior', async () => {
    const first = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    await requestOtp(sql, 'ana@exemplo.pt', silent, NOW + 61_000)

    await expect(verifyOtp(sql, 'ana@exemplo.pt', first.devCode!, NOW + 62_000)).rejects.toMatchObject({
      code: 'CODE_INVALID',
    })
  })

  it('o codigo nunca fica guardado em claro', async () => {
    const sent = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    const [row] = await sql<{ code_hash: string }[]>`SELECT code_hash FROM otp_codes LIMIT 1`
    expect(row!.code_hash).not.toContain(sent.devCode!)
    expect(row!.code_hash).toHaveLength(64)
  })

  it('um codigo consumido nao serve duas vezes', async () => {
    const sent = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    await verifyOtp(sql, 'ana@exemplo.pt', sent.devCode!, NOW + 1_000)

    await expect(verifyOtp(sql, 'ana@exemplo.pt', sent.devCode!, NOW + 2_000)).rejects.toBeInstanceOf(
      AuthError,
    )
  })
})

describe('sessoes', () => {
  it('resolve o utilizador e o seu perfil profissional', async () => {
    const sent = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    const { userId } = await verifyOtp(sql, 'ana@exemplo.pt', sent.devCode!, NOW)

    const { token } = await createSession(sql, userId, {}, NOW)
    const resolved = await resolveSession(sql, token, NOW + 1_000)
    expect(resolved?.id).toBe(userId)
    expect(resolved?.professionalId).toBeNull()

    await sql`
      INSERT INTO professionals (user_id, slug, display_name, status)
      VALUES (${userId}, 'ana-ribeiro', 'Ana Ribeiro', 'active')
    `
    const withProfile = await resolveSession(sql, token, NOW + 2_000)
    expect(withProfile?.professionalId).not.toBeNull()
  })

  it('o token nunca fica guardado em claro', async () => {
    const sent = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    const { userId } = await verifyOtp(sql, 'ana@exemplo.pt', sent.devCode!, NOW)
    const { token } = await createSession(sql, userId, {}, NOW)

    const [row] = await sql<{ token_hash: string }[]>`SELECT token_hash FROM sessions LIMIT 1`
    expect(row!.token_hash).not.toBe(token)
  })

  it('uma sessao revogada ou expirada deixa de valer', async () => {
    const sent = await requestOtp(sql, 'ana@exemplo.pt', silent, NOW)
    const { userId } = await verifyOtp(sql, 'ana@exemplo.pt', sent.devCode!, NOW)
    const { token } = await createSession(sql, userId, {}, NOW)

    expect(await resolveSession(sql, token, NOW + 31 * 24 * 3_600_000)).toBeNull()

    await revokeSession(sql, token, NOW)
    expect(await resolveSession(sql, token, NOW + 1_000)).toBeNull()
  })

  it('um token inventado nao resolve nada', async () => {
    expect(await resolveSession(sql, 'nao-existe', NOW)).toBeNull()
    expect(await resolveSession(sql, undefined, NOW)).toBeNull()
  })
})

/**
 * Onde alguem aterra depois de entrar sem ter pedido um ecra em concreto.
 *
 * O ramo que estava errado era o do administrador: `/painel` reencaminha quem nao tem
 * perfil de profissional para o onboarding, e um administrador ia parar a criacao de um
 * perfil que nunca vai usar.
 */
describe('destino depois de entrar', () => {
  async function makeUser(email: string, roles: string[], withProfile: boolean): Promise<string> {
    const [user] = await sql<{ id: string }[]>`
      INSERT INTO users (email, name, roles) VALUES (${email}, 'Teste', ${roles}) RETURNING id
    `
    if (withProfile) {
      await sql`
        INSERT INTO professionals (user_id, slug, display_name, status)
        VALUES (${user!.id}, ${email.split('@')[0]}, 'Teste', 'active')
      `
    }
    return user!.id
  }

  it('cada papel aterra onde a sua sessao serve para alguma coisa', async () => {
    expect(await defaultDestination(sql, await makeUser('a@t.pt', ['admin'], false))).toBe('/admin')
    expect(await defaultDestination(sql, await makeUser('s@t.pt', ['staff'], false))).toBe('/admin')
    expect(await defaultDestination(sql, await makeUser('p@t.pt', ['professional'], true))).toBe('/painel')
    expect(await defaultDestination(sql, await makeUser('c@t.pt', ['client'], false))).toBe('/marcacoes')
  })

  it('o backoffice ganha ao painel quando a pessoa e as duas coisas', async () => {
    // Um administrador que tambem tenha perfil vai na mesma para o backoffice: e a area
    // onde as permissoes que tem fazem diferenca, e o painel esta a um clique.
    const id = await makeUser('ap@t.pt', ['admin', 'professional'], true)
    expect(await defaultDestination(sql, id)).toBe('/admin')
  })

  it('um utilizador que ja nao existe nao rebenta o encaminhamento', async () => {
    expect(await defaultDestination(sql, '00000000-0000-0000-0000-000000000000')).toBe('/marcacoes')
  })
})
