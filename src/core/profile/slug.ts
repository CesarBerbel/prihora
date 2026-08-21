/**
 * Regras do link publico (RN-006, RN-007).
 *
 * O slug e o endereco que o profissional imprime em cartoes, cola na bio do Instagram
 * e diz ao telefone. Mudar de endereco tem custo real para ele, por isso as regras
 * existem para o proteger de si proprio, nao para o limitar:
 *
 *   - imutavel nos primeiros 30 dias apos a publicacao;
 *   - no maximo 2 alteracoes por ano;
 *   - o antigo redireciona 301 durante 12 meses.
 */

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$/
export const REDIRECT_MONTHS = 12
const IMMUTABLE_DAYS = 30
const MAX_CHANGES_PER_YEAR = 2
const MS_PER_DAY = 86_400_000

/**
 * As regras de caracteres do slug, aplicadas uma unica vez.
 *
 * Acentos sao reduzidos a letra base ("ines" e nao "in-s"), tudo o que nao e letra nem
 * numero passa a hifen, e sequencias colapsam num so. O hifen inicial e removido porque
 * `SLUG_PATTERN` nao o admite.
 *
 * O hifen FINAL e deixado de proposito, e e essa a diferenca entre esta funcao e
 * `suggestSlug`: ver `typeSlug`.
 */
function toSlugChars(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 60)
}

/** Sugere um slug a partir de um nome. Nunca decide sozinho: e so a proposta inicial. */
export function suggestSlug(name: string): string {
  // O nome pode vir de um email; o dominio nao interessa para o link.
  return toSlugChars(name.replace(/@.*$/, '')).replace(/-+$/, '')
}

/**
 * Normaliza o que esta a ser escrito, tecla a tecla.
 *
 * Existe separada de `suggestSlug` por uma so razao, mas decisiva: quem escreve "ana "
 * ainda vai escrever "ribeiro". Cortar o hifen final aqui faria o hifen desaparecer no
 * momento em que e digitado, e o resultado seria "anaribeiro" — o utilizador carrega no
 * espaco, nao ve nada acontecer, e conclui que a caixa esta avariada.
 *
 * O hifen final so e cortado na submissao, onde ja nao ha mais nada para escrever.
 */
export function typeSlug(input: string): string {
  return toSlugChars(input)
}

/**
 * Normalizacao de submissao — o mesmo que `typeSlug`, mas ja sem hifen final.
 *
 * O servidor aplica-a a tudo o que recebe, e nao apenas ao que veio do formulario: o
 * ecra normaliza o que e escrito, e se o servidor nao normalizasse o mesmo, um pedido
 * feito fora do ecra seguiria regras diferentes das que a pessoa viu.
 *
 * Normalizar nao substitui validar: o que sobra continua a passar por
 * `validateSlugFormat`, que e quem recusa o que for curto de mais ou comprido de mais.
 */
export function finalSlug(input: string): string {
  return typeSlug(input.trim()).replace(/-+$/, '')
}

export type SlugFormatError = 'MUITO_CURTO' | 'MUITO_LONGO' | 'CARACTERES_INVALIDOS'

export function validateSlugFormat(slug: string): SlugFormatError | null {
  if (slug.length < 3) return 'MUITO_CURTO'
  if (slug.length > 60) return 'MUITO_LONGO'
  if (!SLUG_PATTERN.test(slug)) return 'CARACTERES_INVALIDOS'
  return null
}

export const SLUG_FORMAT_MESSAGE: Record<SlugFormatError, string> = {
  MUITO_CURTO: 'O link tem de ter pelo menos 3 caracteres.',
  MUITO_LONGO: 'O link nao pode ter mais de 60 caracteres.',
  CARACTERES_INVALIDOS:
    'So minusculas, numeros e hifens, e nao pode comecar nem acabar em hifen.',
}

export interface SlugChangeState {
  /** `null` enquanto o perfil nunca foi publicado: nesse caso muda-se a vontade. */
  readonly publishedAt: number | null
  /** Alteracoes registadas nos ultimos 12 meses. */
  readonly changesLastYear: number
  readonly now: number
}

export type SlugChangeBlock =
  | { readonly allowed: true; readonly changesLeft: number }
  | { readonly allowed: false; readonly reason: 'DENTRO_DOS_30_DIAS'; readonly availableAt: number }
  | { readonly allowed: false; readonly reason: 'LIMITE_ANUAL' }

export function canChangeSlug(state: SlugChangeState): SlugChangeBlock {
  // Os 30 dias contam-se da publicacao: antes disso ninguem tem o link em lado nenhum.
  // O limite anual, esse, nao tem excecao em RN-006 — vale publicado ou nao, porque
  // tambem protege os redirecionamentos e os indices de busca da rotatividade.
  if (state.publishedAt !== null) {
    const availableAt = state.publishedAt + IMMUTABLE_DAYS * MS_PER_DAY
    if (state.now < availableAt) {
      return { allowed: false, reason: 'DENTRO_DOS_30_DIAS', availableAt }
    }
  }

  if (state.changesLastYear >= MAX_CHANGES_PER_YEAR) {
    return { allowed: false, reason: 'LIMITE_ANUAL' }
  }

  return { allowed: true, changesLeft: MAX_CHANGES_PER_YEAR - state.changesLastYear }
}

/** Ate quando o slug antigo continua a redirecionar. */
export function redirectExpiryFor(now: number): Date {
  const expiry = new Date(now)
  expiry.setUTCMonth(expiry.getUTCMonth() + REDIRECT_MONTHS)
  return expiry
}
