/**
 * Algebra de intervalos semiabertos [from, to) sobre instantes UTC em milissegundos.
 *
 * Semiabertos por decisao explicita (doc 12, 12.3): elimina de raiz a classe de bugs
 * em que uma marcacao das 10:00-11:00 e outra das 11:00-12:00 se consideram sobrepostas.
 *
 * Estas funcoes sao puras: sem fuso horario, sem base de dados, sem relogio.
 * Sao o passo 1 da ordem de implementacao (doc 12, 12.15) e a base dos testes de
 * propriedade P6 e P7 (doc 12, 12.14).
 */

/** Instante absoluto em milissegundos desde a epoch UTC. */
export type Instant = number

export interface Interval {
  /** Inicio, inclusivo. */
  readonly from: Instant
  /** Fim, exclusivo. */
  readonly to: Instant
}

export function interval(from: Instant, to: Instant): Interval {
  return { from, to }
}

export function isEmpty(i: Interval): boolean {
  return i.to <= i.from
}

export function durationMs(i: Interval): number {
  return Math.max(0, i.to - i.from)
}

export function durationMinutes(i: Interval): number {
  return durationMs(i) / 60_000
}

/** `a` e `b` partilham pelo menos um instante. Contiguidade (a.to === b.from) nao e sobreposicao. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.from < b.to && b.from < a.to
}

/** `sub` esta inteiramente contido em `outer`. */
export function contains(outer: Interval, sub: Interval): boolean {
  return sub.from >= outer.from && sub.to <= outer.to
}

/** `sub` cabe inteiro em pelo menos um dos intervalos. Usar sempre sobre uma lista ja normalizada. */
export function containsAny(outers: readonly Interval[], sub: Interval): boolean {
  for (const o of outers) if (contains(o, sub)) return true
  return false
}

export function overlapsAny(list: readonly Interval[], x: Interval): boolean {
  for (const i of list) if (overlaps(i, x)) return true
  return false
}

/**
 * Uniao normalizada: ordenada, sem sobreposicoes, sem intervalos vazios.
 *
 * Intervalos meramente contiguos sao fundidos (caso-limite 3 do doc 12, 12.13:
 * 09:00-13:00 e 13:00-19:00 formam uma unica janela e um servico pode atravessar as 13:00).
 */
export function merge(intervals: readonly Interval[]): Interval[] {
  const sorted = intervals.filter((i) => !isEmpty(i)).sort((a, b) => a.from - b.from || a.to - b.to)
  const out: Interval[] = []
  for (const cur of sorted) {
    const last = out[out.length - 1]
    if (last && cur.from <= last.to) {
      if (cur.to > last.to) out[out.length - 1] = { from: last.from, to: cur.to }
    } else {
      out.push({ from: cur.from, to: cur.to })
    }
  }
  return out
}

/**
 * `base` menos `holes`. O resultado e normalizado.
 *
 * Um buraco parcialmente sobreposto remove apenas a parte sobreposta
 * (caso-limite 5 do doc 12, 12.13).
 */
export function subtract(base: readonly Interval[], holes: readonly Interval[]): Interval[] {
  const normalizedHoles = merge(holes)
  const out: Interval[] = []

  for (const b of merge(base)) {
    let cursor = b.from
    for (const h of normalizedHoles) {
      if (h.to <= cursor) continue
      if (h.from >= b.to) break
      if (h.from > cursor) out.push({ from: cursor, to: Math.min(h.from, b.to) })
      cursor = Math.max(cursor, h.to)
      if (cursor >= b.to) break
    }
    if (cursor < b.to) out.push({ from: cursor, to: b.to })
  }

  return out.filter((i) => !isEmpty(i))
}

/** Intersecao de duas listas de intervalos. O resultado e normalizado. */
export function intersect(a: readonly Interval[], b: readonly Interval[]): Interval[] {
  const left = merge(a)
  const right = merge(b)
  const out: Interval[] = []
  let i = 0
  let j = 0

  while (i < left.length && j < right.length) {
    const l = left[i]!
    const r = right[j]!
    const from = Math.max(l.from, r.from)
    const to = Math.min(l.to, r.to)
    if (from < to) out.push({ from, to })
    if (l.to < r.to) i++
    else j++
  }

  return out
}

/** Restringe uma lista a uma janela unica. Atalho para intersect(list, [window]). */
export function clampTo(list: readonly Interval[], window: Interval): Interval[] {
  if (isEmpty(window)) return []
  return intersect(list, [window])
}

/** Alarga um intervalo em minutos de cada lado. Usado para buffers e deslocacao. */
export function expand(i: Interval, beforeMin: number, afterMin: number): Interval {
  return { from: i.from - beforeMin * 60_000, to: i.to + afterMin * 60_000 }
}

/** Soma total de duracao, em minutos. */
export function totalMinutes(list: readonly Interval[]): number {
  return merge(list).reduce((acc, i) => acc + durationMinutes(i), 0)
}

/** Maior bloco contiguo, em minutos. Alimenta `availability_day_index.max_free_block_min`. */
export function longestMinutes(list: readonly Interval[]): number {
  return merge(list).reduce((acc, i) => Math.max(acc, durationMinutes(i)), 0)
}
