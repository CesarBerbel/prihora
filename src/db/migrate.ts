/**
 * Migrador. Aplica os ficheiros `.sql` de `src/db/migrations` por ordem de nome,
 * cada um numa transacao, e regista o que ja correu.
 *
 * Guarda o checksum: um ficheiro ja aplicado que mude de conteudo e um erro, nao
 * um aviso. Migracoes editadas depois de aplicadas produzem ambientes divergentes,
 * que e a forma mais cara de descobrir um bug.
 */
import '../env'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createClient, type Db } from './client'

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations')

function checksum(content: string): string {
  return createHash('sha256').update(content.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16)
}

export async function migrate(sql: Db, { log = true }: { log?: boolean } = {}): Promise<string[]> {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name        text PRIMARY KEY,
      checksum    text NOT NULL,
      applied_at  timestamptz NOT NULL DEFAULT now()
    )
  `

  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort()
  const applied = new Map(
    (await sql<{ name: string; checksum: string }[]>`SELECT name, checksum FROM schema_migrations`).map(
      (r) => [r.name, r.checksum],
    ),
  )

  const ran: string[] = []

  for (const file of files) {
    const content = await readFile(join(MIGRATIONS_DIR, file), 'utf8')
    const sum = checksum(content)
    const previous = applied.get(file)

    if (previous !== undefined) {
      if (previous !== sum) {
        throw new Error(
          `A migracao ${file} ja foi aplicada mas o conteudo mudou. ` +
            'Crie uma migracao nova em vez de editar uma ja aplicada.',
        )
      }
      continue
    }

    await sql.begin(async (tx) => {
      await tx.unsafe(content).simple()
      await tx`INSERT INTO schema_migrations (name, checksum) VALUES (${file}, ${sum})`
    })

    ran.push(file)
    if (log) console.log(`  aplicada  ${file}`)
  }

  return ran
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL nao definida.')
  const sql = createClient(url, { max: 1 })
  try {
    const ran = await migrate(sql)
    console.log(ran.length === 0 ? 'Base de dados ja atualizada.' : `${ran.length} migracao(oes) aplicadas.`)
  } finally {
    await sql.end()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
