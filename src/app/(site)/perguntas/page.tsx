import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { marketplaceCoverage } from '@/server/admin/queries'
import { formatZones } from '../zones'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Perguntas frequentes',
  description:
    'Preco, cancelamentos, dados pessoais e como funciona a busca publica da Prihora.',
}

/**
 * As perguntas que se fazem mesmo, respondidas sem rodeios.
 *
 * Duas regras ao escrever esta pagina: nenhuma resposta promete o que nao existe, e as
 * que dependem de uma decisao por tomar dizem-no em vez de inventar. Uma FAQ que mente
 * so adia a conversa para o suporte.
 */
export default async function PerguntasPage() {
  const coverage = await marketplaceCoverage(db())

  const groups: { title: string; items: { q: string; a: React.ReactNode }[] }[] = [
    {
      title: 'Para profissionais',
      items: [
        {
          q: 'Quanto custa?',
          a: (
            <>
              Hoje nao custa nada, e tudo o que esta descrito no site esta incluido.
              Havera planos pagos mais tarde, mas o preco <strong>ainda nao esta
              decidido</strong> — vai ser definido com quem ja estiver a usar a
              plataforma. Avisamos com antecedencia, e nada do que hoje usa deixa de
              funcionar sem aviso.
            </>
          ),
        },
        {
          q: 'Tenho de mudar a forma como trabalho?',
          a: 'Nao. As marcacoes que continuar a receber por telefone ou por mensagem lanca-as a mao no painel, e contam para os horarios livres exactamente como as outras. A Prihora nao precisa de ser o unico canal para ser util.',
        },
        {
          q: 'Alguem pode marcar num horario em que nao posso?',
          a: 'Nao. Os horarios sao calculados a partir da sua agenda, das ferias, das folgas, da pausa de almoco e dos intervalos entre servicos. O que nao esta livre nao aparece — e se dois clientes tocarem no mesmo horario ao mesmo tempo, so um o consegue.',
        },
        {
          q: 'Quero aprovar os pedidos antes de confirmar. Da?',
          a: 'Da. Escolhe entre confirmacao automatica e aprovacao pedido a pedido. Em modo aprovacao, o horario fica reservado enquanto decide e liberta-se sozinho se nao responder dentro do prazo — para o cliente nao ficar a espera indefinidamente.',
        },
        {
          q: 'Posso desistir e levar os meus dados?',
          a: (
            <>
              Sim. Exporta tudo a partir da{' '}
              <Link href="/conta" className="text-brand underline">
                sua conta
              </Link>{' '}
              e elimina-a na mesma pagina. O que fica conservado, e porque, esta escrito
              na{' '}
              <Link href="/privacidade" className="text-brand underline">
                politica de privacidade
              </Link>
              .
            </>
          ),
        },
        {
          q: 'Posso pagar para aparecer mais acima na busca?',
          a: 'Nao existe essa possibilidade, e nao e uma questao de politica comercial — nao ha nenhum fator de receita no calculo da ordem. A ordem depende do que a pessoa procura, da distancia, dos horarios livres, das avaliacoes e de responder depressa aos pedidos.',
        },
      ],
    },
    {
      title: 'Para quem marca',
      items: [
        {
          q: 'Preciso de criar conta para marcar?',
          a: 'So depois de escolher o horario, e apenas com telemovel ou email — recebe um codigo, sem palavra-passe. Ver precos e horarios nao exige conta nenhuma.',
        },
        {
          q: 'Posso cancelar ou remarcar?',
          a: 'Pode, sozinho, ate ao prazo que cada profissional definiu — em regra 12 horas antes. Passado esse prazo o botao continua la, mas avisa que ja esta fora do prazo, porque do outro lado ha um horario que ja nao se consegue preencher.',
        },
        {
          q: 'Os horarios que vejo estao mesmo livres?',
          a: 'Sim. Sao calculados no momento em que abre a pagina, a partir da agenda real do profissional. Nao ha nenhuma lista escrita a mao que possa estar desatualizada.',
        },
        {
          q: 'As avaliacoes sao de verdade?',
          a: 'So pode avaliar quem teve uma marcacao concluida, e uma vez por marcacao. Nao e uma deteccao de avaliacoes falsas: e o que as torna impossiveis. O profissional pode responder publicamente, mas nao pode apagar nenhuma.',
        },
        {
          q: 'Quem ve a minha morada?',
          a: 'Se marcar um servico ao domicilio, a morada completa so e revelada ao profissional depois de a marcacao estar confirmada. Antes disso, so serve para calcular a distancia.',
        },
      ],
    },
    {
      title: 'Sobre a plataforma',
      items: [
        {
          q: 'A busca funciona em todo o pais?',
          a: coverage.open
            ? `Responde em qualquer sitio. Onde nao houver ninguem, diz isso e mostra os profissionais mais proximos, por ordem de distancia — para ver logo se compensa. Por agora ha mais gente em ${coverage.zones.length > 0 ? formatZones(coverage.zones) : 'algumas zonas'}.`
            : 'A busca publica ainda nao esta disponivel. Ate la chega-se a cada profissional pelo link que ele partilha, e isso ja funciona.',
        },
        {
          q: 'Procurei na minha zona e nao havia ninguem. Porque me mostraram gente longe?',
          a: 'Porque a alternativa era um ecra vazio, que nao ajuda ninguem. Mostramos quem esta mais perto, dizemos a quantos quilometros fica e avisamos que na sua zona ainda nao ha ninguem. O que nunca fazemos e mostrar resultados distantes sem dizer que o sao — quem descobre a distancia so ao abrir o perfil descobre-a na pior altura.',
        },
        {
          q: 'A Prihora fica com uma comissao das marcacoes?',
          a: 'Hoje nao. Se vier a existir, sera sobre clientes que a plataforma trouxe de novo — nunca sobre os que o profissional ja tinha e trouxe consigo. O modelo ainda nao esta decidido.',
        },
        {
          q: 'Que linguas e que zonas?',
          a: 'Portugues de Portugal, e Portugal continental e ilhas. Os horarios respeitam o fuso de cada profissional, incluindo as mudancas de hora.',
        },
      ],
    },
  ]

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Perguntas frequentes</h1>
      <p className="mt-4 text-lg text-ink-soft">
        Se a resposta que procura nao estiver aqui, ela devia estar — diga-nos.
      </p>

      {groups.map((group) => (
        <section key={group.title} className="mt-14">
          <h2 className="text-2xl font-semibold tracking-tight">{group.title}</h2>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            {group.items.map((item) => (
              <div key={item.q} className="py-5">
                <dt className="font-medium">{item.q}</dt>
                <dd className="mt-2 text-ink-soft">{item.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </main>
  )
}
