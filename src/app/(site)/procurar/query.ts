/**
 * A URL da busca.
 *
 * Vive fora do componente por ser a unica parte com regras proprias: o que entra, o que
 * fica de fora e como se escreve. E o contrato entre o formulario e a pagina de
 * resultados — se estas duas coisas discordarem, a busca faz uma coisa e mostra outra.
 */

export interface GeoPointInput {
  lat: number
  lng: number
}

export interface FormSnapshot {
  chosen: readonly string[]
  term: string
  when: string
  locality: string
  geo: GeoPointInput | null
}

/**
 * Tres casas decimais: cerca de 100 metros.
 *
 * Chega e sobra para ordenar por distancia, que se mede em quilometros, e evita que a
 * posicao exata de alguem entre na URL — e dai nos registos do servidor. A politica de
 * privacidade diz que a localizacao precisa nunca e guardada; enviar as coordenadas com
 * sete casas para as arredondar depois seria cumprir a letra e falhar o proposito.
 */
export function coarse(value: number): number {
  return Math.round(value * 1000) / 1000
}

/**
 * Campos vazios nao entram na URL, e o valor por omissao do "quando" tambem nao.
 *
 * Uma busca partilhada deve mostrar o que foi escolhido e nada mais: `?categoria=unhas`
 * diz-se em voz alta; `?categoria=unhas&q=&onde=&quando=qualquer` nao diz nada de novo e
 * so torna a ligacao ilegivel.
 */
export function toQuery(snapshot: FormSnapshot): string {
  const params = new URLSearchParams()
  for (const slug of snapshot.chosen) params.append('categoria', slug)
  if (snapshot.term.trim()) params.set('q', snapshot.term.trim())
  if (snapshot.when && snapshot.when !== 'qualquer') params.set('quando', snapshot.when)
  if (snapshot.locality.trim()) params.set('onde', snapshot.locality.trim())
  if (snapshot.geo) {
    params.set('lat', String(snapshot.geo.lat))
    params.set('lng', String(snapshot.geo.lng))
  }
  return params.toString()
}
