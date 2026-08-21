/**
 * Cria a base usada pelos testes de integracao, se ainda nao existir.
 *
 * Separada da base de desenvolvimento porque os testes truncam tabelas a cada caso —
 * apontar as duas ao mesmo sitio apagaria os dados de quem esta a trabalhar.
 */
import '../env'
import { createClient } from './client'

const url = process.env.DATABASE_URL
const testUrl = process.env.TEST_DATABASE_URL
if (!url || !testUrl) throw new Error('DATABASE_URL e TEST_DATABASE_URL tem de estar definidas.')

const name = new URL(testUrl).pathname.replace(/^\//, '')
if (!/^[a-z0-9_]+$/.test(name)) throw new Error(`Nome de base invalido: ${name}`)

const sql = createClient(url, { max: 1 })
try {
  const existing = await sql`SELECT 1 FROM pg_database WHERE datname = ${name}`
  if (existing.length > 0) {
    console.log(`Base ${name} ja existe.`)
  } else {
    await sql.unsafe(`CREATE DATABASE ${name}`)
    console.log(`Base ${name} criada.`)
  }
} finally {
  await sql.end()
}
