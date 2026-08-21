import Link from 'next/link'
import { db } from '@/db/client'
import { currentUser } from '@/server/auth/current'
import { listCategoriesWithSupply } from '@/server/marketplace/search'
import { marketplaceCoverage } from '@/server/admin/queries'
import { Card } from '@/ui/index'
import { SearchForm } from './procurar/search-form'
import { formatZones } from './zones'

export const dynamic = 'force-dynamic'

/**
 * C-01 — a home.
 *
 * O doc 06 desenha-a como ecra de descoberta: busca, categorias, quando, onde. Mas a
 * fase A do doc 01 §1.5 e explicita — "oferta primeiro, SEM PROMETER PROCURA" — e hoje
 * a busca so esta aberta onde houve densidade. Uma home so de descoberta seria, para a
 * maioria das visitas, um formulario que nao devolve nada.
 *
 * Por isso a home serve os dois lados, e a ordem muda com a realidade: onde a busca
 * esta aberta, ela vem primeiro; onde nao esta, vem primeiro a proposta ao profissional
 * e a busca nem aparece. Nao ha aqui nenhuma promessa de clientes — o que se promete e
 * o que ja funciona no dia 1: agenda, pagina publica e link de reserva.
 */
export default async function HomePage() {
  const sql = db()
  const [user, coverage, categories] = await Promise.all([
    currentUser(),
    marketplaceCoverage(sql),
    listCategoriesWithSupply(sql),
  ])

  return (
    <main>
      <section className="mx-auto max-w-5xl px-6 pt-16 pb-12">
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          A agenda que trabalha por si, mesmo quando esta a trabalhar.
        </h1>

        <p className="mt-5 max-w-prose text-lg text-ink-soft">
          A Prihora substitui o caderno, o &laquo;manda DM para marcar&raquo; e o link na bio.
          Os seus clientes veem os horarios que tem mesmo livres e marcam sozinhos — sem
          troca de mensagens e sem si a responder.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href={user?.professionalId ? '/painel' : '/onboarding'}
            className="rounded-lg bg-brand px-6 py-3 font-medium text-white hover:bg-brand-strong"
          >
            {user?.professionalId ? 'Ir para o painel' : 'Comecar gratis'}
          </Link>
          <Link
            href="/como-funciona"
            className="rounded-lg border border-line-strong px-6 py-3 font-medium hover:border-brand"
          >
            Ver como funciona
          </Link>
        </div>

        <p className="mt-4 text-sm text-ink-faint">
          Pronto em menos de 7 minutos. Sem cartao de credito.
        </p>
      </section>

      {/* A busca so aparece onde existe. Um formulario que devolve tres resultados
          queima a procura que custou a conquistar (doc 11, R-01). */}
      {coverage.open && (
        <section className="border-y border-line bg-surface-raised">
          <div className="mx-auto max-w-5xl px-6 py-10">
            <h2 className="text-xl font-semibold tracking-tight">Procura um servico?</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Horarios reais, de quem tem mesmo a agenda aberta.
              {coverage.zones.length > 0 &&
                ` Ha mais gente em ${formatZones(coverage.zones)}; noutras zonas mostramos os mais proximos.`}
            </p>

            <div className="mt-6">
              <SearchForm
                action="/procurar"
                categories={categories}
                selected={[]}
                term=""
                when="qualquer"
                where=""
                geo={null}
              />
            </div>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-5xl px-6 py-14">
        <h2 className="text-2xl font-semibold tracking-tight">O que muda no seu dia</h2>

        <div className="mt-8 grid gap-5 sm:grid-cols-3">
          <Card>
            <h3 className="font-medium">Deixa de responder ao mesmo</h3>
            <p className="mt-2 text-sm text-ink-soft">
              Preco, duracao e horarios livres ficam na sua pagina publica. Ela responde
              por si as 23h de domingo, que e quando as pessoas perguntam.
            </p>
          </Card>
          <Card>
            <h3 className="font-medium">Nunca marca duas pessoas a mesma hora</h3>
            <p className="mt-2 text-sm text-ink-soft">
              Os horarios saem da sua agenda real, com os intervalos de limpeza ja
              descontados. Se dois clientes tocam no mesmo horario, so um o consegue.
            </p>
          </Card>
          <Card>
            <h3 className="font-medium">Menos faltas</h3>
            <p className="mt-2 text-sm text-ink-soft">
              Confirmacao na hora e lembretes automaticos 24 h e 2 h antes — nunca de
              madrugada. Sem ser preciso lembrar-se de os enviar.
            </p>
          </Card>
        </div>
      </section>

      <section className="border-t border-line bg-surface-raised">
        <div className="mx-auto max-w-5xl px-6 py-14">
          <div className="flex flex-wrap items-start justify-between gap-8">
            <div className="max-w-prose">
              <h2 className="text-2xl font-semibold tracking-tight">
                E os clientes novos?
              </h2>
              {/* Doc 01 §1.5, fase A: nao prometer procura. O que se pode prometer com
                  verdade e a mecanica — e quando ela abre. */}
              <p className="mt-4 text-ink-soft">
                Chegam devagar, e conforme a zona. A busca ja responde em qualquer
                sitio, mas onde ainda ha pouca gente diz isso mesmo a quem procura e
                mostra quem esta mais perto. Nao contamos com ela para lhe trazer
                clientes ja: o valor imediato e outro — a sua agenda, a sua pagina e o
                seu link de reserva.
              </p>
              <p className="mt-3 text-ink-soft">
                Nao vendemos posicoes na busca. Quando ela abrir, a ordem depende do que
                a pessoa procura, da distancia, da sua disponibilidade real e das
                avaliacoes de quem esteve consigo. Nunca de quanto paga.
              </p>
              <Link
                href="/profissionais"
                className="mt-5 inline-block font-medium text-brand underline"
              >
                O que a Prihora faz por si, em detalhe
              </Link>
            </div>

            <Card className="min-w-64">
              <p className="text-sm font-medium">Estado hoje</p>
              <ul className="mt-3 space-y-2 text-sm text-ink-soft">
                <li>· Agenda e pagina publica: a funcionar</li>
                <li>· Reserva pelo link direto: a funcionar</li>
                <li>
                  ·{' '}
                  {coverage.open
                    ? coverage.zones.length > 0
                      ? `Busca publica: a funcionar, com mais oferta em ${formatZones(coverage.zones)}`
                      : 'Busca publica: a funcionar'
                    : 'Busca publica: ainda nao disponivel'}
                </li>
              </ul>
              <p className="mt-4 text-xs text-ink-faint">
                Dizemos isto na home de proposito. Prometer uma procura que ainda nao
                existe seria a maneira mais rapida de a perder.
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-16 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">
          Experimente com a agenda da proxima semana.
        </h2>
        <p className="mx-auto mt-3 max-w-prose text-ink-soft">
          Cria o perfil, poe os servicos que ja faz e partilha o link. Se nao servir,
          apaga a conta numa pagina — e levamos os seus dados consigo.
        </p>
        <Link
          href={user?.professionalId ? '/painel' : '/onboarding'}
          className="mt-7 inline-block rounded-lg bg-brand px-7 py-3 font-medium text-white hover:bg-brand-strong"
        >
          {user?.professionalId ? 'Ir para o painel' : 'Comecar gratis'}
        </Link>
      </section>
    </main>
  )
}
