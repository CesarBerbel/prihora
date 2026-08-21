import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { marketplaceCoverage } from '@/server/admin/queries'
import { VISIBLE_STEPS } from '@/core/onboarding/steps'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Como funciona',
  description:
    'Como a Prihora funciona para quem marca e para quem atende: horarios reais derivados da agenda, reserva em tres toques e lembretes automaticos.',
}

/**
 * A pagina de explicacao, para os dois lados.
 *
 * Os passos do profissional saem de `VISIBLE_STEPS`, e nao de uma lista escrita a mao:
 * o percurso muda (o portfolio ainda nao esta la, por exemplo), e uma pagina publica
 * que anuncia nove passos a quem vai fazer oito e uma promessa quebrada logo no inicio.
 */
export default async function ComoFuncionaPage() {
  const coverage = await marketplaceCoverage(db())

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight text-balance">Como funciona</h1>
      <p className="mt-4 text-lg text-ink-soft">
        Uma ideia so: os horarios que o cliente ve sao os que o profissional tem mesmo
        livres. Tudo o resto sai daqui.
      </p>

      <section className="mt-14">
        <h2 className="text-2xl font-semibold tracking-tight">Para quem marca</h2>

        <ol className="mt-6 space-y-6">
          <Step n={1} title="Encontra quem faz o que procura">
            Pelo link que o profissional partilhou — na bio, num story, num cartao.
            {coverage.open
              ? ' Ou pela busca: se nao houver ninguem no sitio que procurou, mostramos quem esta mais perto e dizemos a que distancia fica.'
              : ' A busca publica ainda nao esta disponivel; por agora chega-se pelo link.'}
          </Step>
          <Step n={2} title="Ve o preco e os horarios antes de perguntar">
            Cada servico tem preco e duracao publicados. Os horarios sao calculados no
            momento em que abre a pagina, ja com os intervalos de limpeza descontados.
          </Step>
          <Step n={3} title="Escolhe a hora e confirma">
            So aqui e que lhe pedimos os dados, e apenas o telemovel ou o email para lhe
            enviar a confirmacao. Nao ha registo antes de escolher horario.
          </Step>
          <Step n={4} title="Recebe confirmacao e lembretes">
            Confirmacao na hora, com o evento para o calendario, e lembretes 24 h e 2 h
            antes — nunca entre as 22h e as 8h. Pode cancelar ou remarcar sozinho, dentro
            do prazo que o profissional definiu.
          </Step>
        </ol>

        <p className="mt-6 rounded-lg bg-brand-soft px-4 py-3 text-sm text-ink-soft">
          Se dois clientes tocarem no mesmo horario ao mesmo tempo, so um o consegue. O
          outro volta a lista de horas com a lista ja atualizada, sem perder o que tinha
          preenchido.
        </p>
      </section>

      <section className="mt-16">
        <h2 className="text-2xl font-semibold tracking-tight">Para quem atende</h2>
        <p className="mt-3 text-ink-soft">
          {VISIBLE_STEPS.length} passos ate a pagina estar no ar, com tudo ja
          pre-preenchido a espera de confirmacao.
        </p>

        <ol className="mt-6 space-y-3">
          {VISIBLE_STEPS.map((step, index) => (
            <li key={step.slug} className="flex gap-4">
              <span className="w-6 shrink-0 text-sm text-ink-faint">{index + 1}.</span>
              <span>
                <span className="font-medium">{step.title}</span>
                {!step.required && (
                  <span className="ml-2 text-sm text-ink-faint">pode saltar</span>
                )}
              </span>
            </li>
          ))}
        </ol>

        <p className="mt-6 text-ink-soft">
          Os servicos, os precos e os horarios da sua area chegam ja preenchidos com o
          que e habitual no setor. Se lhe servirem, confirma; se nao, muda. O objetivo e
          nao ter de escrever nada para ter uma pagina que funciona.
        </p>
      </section>

      <section className="mt-16">
        <h2 className="text-2xl font-semibold tracking-tight">
          De onde vem os horarios
        </h2>
        <p className="mt-4 text-ink-soft">
          Esta e a parte que distingue a Prihora, e vale a pena ser explicita. A
          disponibilidade nunca e escrita por ninguem. E calculada, cada vez que alguem
          abre a pagina, a partir de:
        </p>
        <ul className="mt-4 space-y-2 text-ink-soft">
          <li>· o horario de trabalho da semana;</li>
          <li>· as marcacoes que ja existem, incluindo as lancadas a mao;</li>
          <li>· ferias, folgas e a pausa de almoco;</li>
          <li>· o intervalo de limpeza de cada servico;</li>
          <li>· a antecedencia minima e ate quando aceita marcacoes.</li>
        </ul>
        <p className="mt-4 text-ink-soft">
          Ninguem tem de manter duas agendas em dia. E porque nao ha nada declarado a
          mao, tambem nao ha nada que fique desatualizado sem se dar por isso.
        </p>
      </section>

      <section className="mt-16 border-t border-line pt-10">
        <h2 className="text-2xl font-semibold tracking-tight">Ainda com duvidas?</h2>
        <p className="mt-3 text-ink-soft">
          As perguntas mais frequentes — incluindo preco, cancelamentos e o que acontece
          aos seus dados — estao respondidas na{' '}
          <Link href="/perguntas" className="font-medium text-brand underline">
            pagina de perguntas
          </Link>
          .
        </p>
      </section>
    </main>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-medium text-brand-strong">
        {n}
      </span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-ink-soft">{children}</p>
      </div>
    </li>
  )
}
