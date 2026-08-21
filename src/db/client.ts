/**
 * Ligacao a base de dados.
 *
 * Uma unica instancia por processo. Em desenvolvimento o Next recarrega modulos a
 * cada alteracao, pelo que a instancia e guardada no objeto global — sem isso, cada
 * recarga abriria um novo conjunto de ligacoes ate esgotar o servidor.
 */
import postgres, { type Sql, type TransactionSql } from 'postgres'

export type Db = Sql<Record<string, unknown>>
export type Tx = TransactionSql<Record<string, unknown>>

/**
 * Qualquer coisa que aceite uma consulta: a ligacao ou uma transacao aberta.
 *
 * As funcoes de leitura e escrita aceitam ambas para que a revalidacao da reserva
 * possa correr DENTRO da transacao, que e o ponto central de RN-070.
 */
export type Queryable = Db | Tx

/** Marca um valor como jsonb para o driver. */
export function asJson(value: unknown): Parameters<Db['json']>[0] {
  return value as Parameters<Db['json']>[0]
}

export function createClient(url: string, options: postgres.Options<Record<string, never>> = {}): Db {
  return postgres(url, {
    // Todo o sistema fala UTC; a apresentacao no fuso do profissional acontece na
    // fronteira da interface, nunca na base de dados (doc 12, 12.7).
    types: {},
    transform: { undefined: null },
    onnotice: () => {},
    ...options,
  })
}

declare global {
  // eslint-disable-next-line no-var
  var __prihoraDb: Db | undefined
}

function connectionString(): string {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error(
      'DATABASE_URL nao definida. Copie .env.example para .env e execute `npm run db:up`.',
    )
  }
  return url
}

export function db(): Db {
  if (!globalThis.__prihoraDb) {
    globalThis.__prihoraDb = createClient(connectionString())
  }
  return globalThis.__prihoraDb
}
