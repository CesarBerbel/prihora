/**
 * Recria a base do zero. Destrutivo por design: so para desenvolvimento e testes.
 */
import '../env'
import { createClient } from './client'
import { migrate } from './migrate'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL nao definida.')
if (process.env.NODE_ENV === 'production') {
  throw new Error('db:reset nunca corre em producao.')
}

const sql = createClient(url, { max: 1 })
try {
  await sql.unsafe('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;').simple()
  const ran = await migrate(sql)
  console.log(`Base recriada: ${ran.length} migracao(oes) aplicadas.`)
} finally {
  await sql.end()
}
