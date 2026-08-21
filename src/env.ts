/**
 * Carrega `.env` para processos fora do Next (migracoes, seeds, testes).
 *
 * O Next ja carrega `.env` sozinho; isto e para os scripts de linha de comandos.
 * Variaveis ja definidas no ambiente vencem sempre sobre o ficheiro.
 */
import { existsSync } from 'node:fs'

let loaded = false

export function loadEnv(file = '.env'): void {
  if (loaded || !existsSync(file)) return
  loaded = true
  process.loadEnvFile(file)
}

loadEnv()
