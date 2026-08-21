'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Route } from 'next'
import { localityFor } from './actions'
import { coarse, toQuery, type FormSnapshot, type GeoPointInput } from './query'

/**
 * A busca em duas etapas: primeiro o que se quer, depois onde.
 *
 * A ordem nao e estetica. Perguntar "onde" antes de "o que" obriga a pessoa a decidir
 * uma coisa que ainda nao sabe se importa — e se a resposta for "nao ha ninguem que
 * faca isso", a localidade que escreveu foi trabalho deitado fora. Por isso a segunda
 * etapa so aparece depois de haver pelo menos um cartao escolhido.
 *
 * Os cartoes sao `<input type="checkbox">` escondidos dentro de `<label>`, e nao `<div>`
 * com `onClick`. Assim a selecao multipla funciona com teclado, e um leitor de ecra
 * anuncia "Unhas, caixa de verificacao, marcada" sem que seja preciso escrever um so
 * atributo ARIA.
 *
 * ## Dois modos, decididos por `action`
 *
 * **Na pagina de resultados** (sem `action`) as escolhas aplicam-se sozinhas: tocar num
 * cartao, mudar o "quando" ou pedir "perto de mim" refaz a busca de imediato. Sao
 * escolhas fechadas — ou estao ou nao estao — e ha resultados por baixo a mudar com elas.
 *
 * **Na home** (com `action`) nao. Ali o formulario e um ponto de partida: escolhe-se
 * tudo com calma e so o botao leva a busca. Aplicar em direto seria aplicar sozinho, ja
 * que qualquer alteracao teria de sair da home — o primeiro toque num cartao atirava a
 * pessoa para fora da pagina antes de ela ter dito onde, quando ou o que procura.
 *
 * Nao ha aqui duas regras, portanto: uma pagina que submete para OUTRA nao pode
 * responder a cada alteracao, e e por isso que a mesma condicao decide as duas coisas.
 *
 * ## Escrever espera sempre
 *
 * O texto livre nunca se aplica sozinho, nem na pagina de resultados. Refazer a busca a
 * cada tecla mostraria resultados de "l", "lo", "loi": trabalho do servidor para produzir
 * ecras que ninguem quer ver, e uma lista a saltar por baixo dos dedos. O texto entra ao
 * carregar em Procurar ou ao premir Enter.
 *
 * ## O que o `<form method="get">` continua a garantir
 *
 * Toda a busca vive na URL, e nao em estado escondido: uma busca e partilhavel, o botao
 * "voltar" desfaz uma alteracao de cada vez, e recarregar mostra o mesmo.
 *
 * O que NAO garante e funcionar sem JavaScript. A segunda etapa so aparece depois de
 * haver uma escolha, e essa escolha e estado do cliente — sem JavaScript nao ha etapa 2
 * e, portanto, nao ha botao nenhum. Fica dito porque a forma do codigo sugere o
 * contrario, e nao vale a pena alguem descobrir isso a testar.
 */

export interface CategoryOption {
  slug: string
  name: string
}

type GeoState =
  | { status: 'idle' }
  | { status: 'pedindo' }
  | { status: 'obtida'; lat: number; lng: number }
  | { status: 'recusada' }
  | { status: 'indisponivel' }

export function SearchForm({
  categories,
  selected,
  term: termFromUrl,
  when: whenFromUrl,
  where,
  geo: geoFromUrl,
  action,
}: {
  categories: CategoryOption[]
  selected: string[]
  term: string
  when: string
  where: string
  geo: GeoPointInput | null
  /**
   * Para onde submeter. Omitido na propria pagina de resultados; na home aponta para
   * `/procurar`, de modo que o mesmo formulario sirva os dois sitios.
   *
   * Existe para nao haver uma segunda busca escrita a mao na home — duas versoes da
   * mesma coisa divergem, e a que fica desatualizada e sempre a que ninguem olha.
   */
  action?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  /**
   * Aplicar em direto so faz sentido onde ha resultados por baixo para mudar.
   *
   * `action` significa "este formulario submete para outra pagina", e uma pagina que
   * submete para outra nao pode reagir a cada alteracao — reagir seria sair dela.
   */
  const live = action === undefined

  const [chosen, setChosen] = useState<string[]>(selected)
  const [term, setTerm] = useState(termFromUrl)
  const [when, setWhen] = useState(whenFromUrl)
  const [locality, setLocality] = useState(where)
  const [geoState, setGeoState] = useState<GeoState>(
    geoFromUrl ? { status: 'obtida', ...geoFromUrl } : { status: 'idle' },
  )

  /**
   * Reposicao quando a URL muda por fora — o botao "voltar" do navegador.
   *
   * Sem isto, recuar mostrava resultados antigos por baixo de um formulario que ainda
   * exibia as escolhas novas. Ajustar o estado durante a renderizacao, comparando uma
   * chave derivada das propriedades, custa menos do que um efeito — que so correria
   * depois de o ecra errado ja ter aparecido.
   */
  const urlKey = toQuery({
    chosen: selected,
    term: termFromUrl,
    when: whenFromUrl,
    locality: where,
    geo: geoFromUrl,
  })
  const [seenUrl, setSeenUrl] = useState(urlKey)
  if (seenUrl !== urlKey) {
    setSeenUrl(urlKey)
    setChosen(selected)
    setTerm(termFromUrl)
    setWhen(whenFromUrl)
    setLocality(where)
    setGeoState(geoFromUrl ? { status: 'obtida', ...geoFromUrl } : { status: 'idle' })
  }

  const geo = geoState.status === 'obtida' ? { lat: geoState.lat, lng: geoState.lng } : null
  const hasChoice = chosen.length > 0

  /**
   * Aplica uma alteracao e refaz a busca.
   *
   * Recebe os valores novos em vez de os ler do estado: `setChosen` nao e sincrono, e
   * ler o estado logo a seguir daria sempre a escolha anterior.
   *
   * Na pagina de resultados substitui-se a entrada no historico; vindo da home,
   * acrescenta-se uma. Sem essa distincao, quem tocasse em cinco cartoes precisava de
   * cinco "voltar" para sair da busca.
   */
  function apply(changes: Partial<FormSnapshot>) {
    const next: FormSnapshot = { chosen, term, when, locality, geo, ...changes }
    const destination = `${action ?? '/procurar'}?${toQuery(next)}` as Route
    startTransition(() => {
      if (action) router.push(destination)
      else router.replace(destination)
    })
  }

  function toggle(slug: string) {
    const next = chosen.includes(slug) ? chosen.filter((s) => s !== slug) : [...chosen, slug]
    setChosen(next)
    if (live) apply({ chosen: next })
  }

  function askForLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState({ status: 'indisponivel' })
      return
    }

    setGeoState({ status: 'pedindo' })
    // O pedido de permissao e do navegador, e so aparece depois de um toque explicito
    // neste botao. Nunca ao abrir a pagina: quem chega a uma pagina e recebe logo um
    // pedido de localizacao recusa por reflexo, e nao ha segunda oportunidade.
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const point = {
          lat: coarse(position.coords.latitude),
          lng: coarse(position.coords.longitude),
        }
        setGeoState({ status: 'obtida', ...point })

        // Na pagina de resultados a busca parte ja: as coordenadas bastam para ordenar
        // por distancia. O nome do sitio chega a seguir, para a pessoa ver onde esta e
        // poder corrigir — e se o servico de mapas nao responder, fica so o campo por
        // preencher.
        if (live) apply({ geo: point })
        const name = await localityFor(point.lat, point.lng)
        if (name) setLocality(name)
      },
      () => setGeoState({ status: 'recusada' }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    )
  }

  /**
   * Escrever uma localidade descarta as coordenadas.
   *
   * As duas coisas sao alternativas, e a ultima em que se tocou e que manda. Sem esta
   * regra, corrigir o campo para "Cascais" continuaria a ordenar a partir de onde o
   * telemovel disse que a pessoa esta — e ela nao teria como perceber porque.
   */
  function editLocality(value: string) {
    setLocality(value)
    if (geoState.status === 'obtida') setGeoState({ status: 'idle' })
  }

  return (
    <form
      method="get"
      action={action}
      onSubmit={(event) => {
        event.preventDefault()
        apply({})
      }}
      className="space-y-8"
    >
      <fieldset>
        <legend className="text-lg font-medium">O que procura?</legend>
        <p className="mt-1 text-sm text-ink-soft">
          {live ? 'Escolha um ou mais — os resultados atualizam-se sozinhos.' : 'Escolha um ou mais.'}{' '}
          {hasChoice && `${chosen.length} escolhido${chosen.length > 1 ? 's' : ''}.`}
        </p>

        <ul className="mt-4 flex flex-wrap gap-2.5">
          {categories.map((category) => {
            const on = chosen.includes(category.slug)
            return (
              <li key={category.slug}>
                <label
                  className={
                    'block cursor-pointer rounded-full border px-5 py-3 text-sm font-medium transition-colors ' +
                    'focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand ' +
                    (on
                      ? 'border-brand bg-brand text-white'
                      : 'border-line-strong text-ink-soft hover:border-brand hover:text-ink')
                  }
                >
                  <input
                    type="checkbox"
                    name="categoria"
                    value={category.slug}
                    checked={on}
                    onChange={() => toggle(category.slug)}
                    className="sr-only"
                  />
                  {category.name}
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      {/* Etapa 2. So depois de escolher, e nunca antes. */}
      {hasChoice && (
        <div className="space-y-6 border-t border-line pt-8">
          <fieldset>
            <legend className="text-lg font-medium">Onde?</legend>

            <div className="mt-4 flex flex-wrap items-start gap-3">
              <button
                type="button"
                onClick={askForLocation}
                disabled={geoState.status === 'pedindo'}
                className={
                  'rounded-full border px-5 py-3 text-sm font-medium transition-colors ' +
                  (geoState.status === 'obtida'
                    ? 'border-brand bg-brand text-white'
                    : 'border-line-strong text-ink-soft hover:border-brand hover:text-ink')
                }
              >
                {geoState.status === 'pedindo' ? 'A localizar…' : 'Perto de mim'}
              </button>

              <label className="min-w-56 flex-1 text-xs text-ink-faint">
                {geoState.status === 'obtida' ? 'A sua localidade' : 'Ou indique a localidade'}
                <input
                  name="onde"
                  value={locality}
                  onChange={(event) => editLocality(event.currentTarget.value)}
                  placeholder="Lisboa"
                  className="mt-1 w-full rounded-lg border border-line bg-surface-raised px-3 py-2.5 text-sm text-ink"
                />
              </label>
            </div>

            {geo && (
              <>
                <input type="hidden" name="lat" value={geo.lat} />
                <input type="hidden" name="lng" value={geo.lng} />
                <p className="mt-3 text-sm text-positive">
                  {locality
                    ? `A ordenar por distancia a partir de ${locality}.`
                    : 'A ordenar por distancia a partir da sua posicao.'}{' '}
                  A sua posicao exata nao e enviada nem guardada — usamos apenas um ponto
                  aproximado, e so nesta busca. Escreva outra localidade para mudar.
                </p>
              </>
            )}

            {geoState.status === 'recusada' && (
              <p className="mt-3 text-sm text-ink-soft">
                Sem acesso a localizacao. Escreva a localidade ao lado — funciona igual,
                so nao ordena por distancia exacta.
              </p>
            )}

            {geoState.status === 'indisponivel' && (
              <p className="mt-3 text-sm text-ink-soft">
                Este navegador nao permite localizacao. Escreva a localidade ao lado.
              </p>
            )}
          </fieldset>

          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-40 text-xs text-ink-faint">
              Quando
              <select
                name="quando"
                value={when}
                onChange={(event) => {
                  const value = event.currentTarget.value
                  setWhen(value)
                  if (live) apply({ when: value })
                }}
                className="mt-1 w-full rounded-lg border border-line bg-surface-raised px-3 py-2.5 text-sm text-ink"
              >
                <option value="qualquer">Qualquer altura</option>
                <option value="agora">Agora</option>
                <option value="hoje">Hoje</option>
                <option value="amanha">Amanha</option>
                <option value="semana">Esta semana</option>
              </select>
            </label>

            {/* Na pagina de resultados, o botao fica ao lado do campo que o obriga a
                existir: escrever e a unica coisa que nao se aplica sozinha. Na home faz
                tudo, porque ali nada se aplica sozinho. */}
            <label className="min-w-56 flex-1 text-xs text-ink-faint">
              Nome ou palavra-chave <span className="text-ink-faint">(opcional)</span>
              <input
                name="q"
                value={term}
                onChange={(event) => setTerm(event.currentTarget.value)}
                placeholder="gel, loiros, o nome de alguem"
                className="mt-1 w-full rounded-lg border border-line bg-surface-raised px-3 py-2.5 text-sm text-ink"
              />
            </label>

            <button
              type="submit"
              className="rounded-lg bg-brand px-6 py-2.5 text-sm font-medium text-white hover:bg-brand-strong"
            >
              {pending ? 'A procurar…' : 'Procurar'}
            </button>
          </div>

          {/* Anunciado a leitores de ecra: uma lista que muda sozinha tem de dizer que
              esta a mudar, ou quem nao ve o ecra nao tem como saber. Na home nao ha lista
              nenhuma a mudar, e o proprio botao ja diz o que esta a acontecer. */}
          {live && (
            <p className="text-sm text-ink-faint" aria-live="polite">
              {pending ? 'A atualizar resultados…' : ''}
            </p>
          )}
        </div>
      )}
    </form>
  )
}
