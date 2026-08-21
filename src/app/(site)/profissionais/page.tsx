import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { currentUser } from '@/server/auth/current'
import { marketplaceCoverage } from '@/server/admin/queries'
import { Card } from '@/ui/index'
import { formatZones } from '../zones'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Para profissionais',
  description:
    'Agenda, pagina publica e link de reserva para profissionais de beleza, estetica e bem-estar. Gratuito e pronto em menos de 7 minutos.',
}

/**
 * A pagina que converte profissionais.
 *
 * Escrita a partir da tabela de dores do doc 01 §1.3, e limitada pela fase A de §1.5:
 * a unica coisa que se promete e o que ja funciona no dia 1. Cada linha que aqui esta
 * corresponde a funcionalidade construida — se algo nao existe, ou nao aparece, ou
 * aparece dito como o que e.
 */
export default async function ProfissionaisPage() {
  const sql = db()
  const [user, coverage] = await Promise.all([currentUser(), marketplaceCoverage(sql)])
  const cta = user?.professionalId ? '/painel' : '/onboarding'
  const ctaLabel = user?.professionalId ? 'Ir para o painel' : 'Criar a minha pagina'

  return (
    <main>
      <section className="mx-auto max-w-5xl px-6 pt-16 pb-10">
        <p className="text-sm font-semibold tracking-widest text-brand uppercase">
          Para profissionais
        </p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-balance">
          Trinta mensagens por dia a dizer o mesmo preco.
        </h1>
        <p className="mt-5 max-w-prose text-lg text-ink-soft">
          Enquanto responde, esta a parar o que estava a fazer — e a cliente que esta na
          cadeira nota. A sua pagina da Prihora responde por si: mostra o que faz, quanto
          custa, quanto demora e que horarios tem mesmo livres.
        </p>
        <Link
          href={cta}
          className="mt-8 inline-block rounded-lg bg-brand px-6 py-3 font-medium text-white hover:bg-brand-strong"
        >
          {ctaLabel}
        </Link>
        <p className="mt-3 text-sm text-ink-faint">
          Gratuito. Sem cartao de credito. Menos de 7 minutos ate a pagina estar no ar.
        </p>
      </section>

      <section className="border-y border-line bg-surface-raised">
        <div className="mx-auto max-w-5xl px-6 py-14">
          <h2 className="text-2xl font-semibold tracking-tight">O que resolve</h2>
          <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {PAINS.map((pain) => (
              <div key={pain.pain}>
                <p className="font-medium">{pain.pain}</p>
                <p className="mt-1.5 text-sm text-ink-soft">{pain.fix}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-14">
        <h2 className="text-2xl font-semibold tracking-tight">
          A agenda e sua. Nos so a lemos.
        </h2>
        <p className="mt-4 max-w-prose text-ink-soft">
          Isto e o contrario de como funcionam os marketplaces habituais, e e a razao de
          a Prihora existir. Noutros sitios, o profissional mantem um perfil por
          obrigacao, e a disponibilidade que anuncia e uma declaracao — quando o cliente
          reserva, descobre-se que ja havia compromisso.
        </p>
        <p className="mt-3 max-w-prose text-ink-soft">
          Aqui, os horarios que aparecem sao <strong>derivados</strong> da agenda que ja
          usa para trabalhar. Nao ha nada para manter em duplicado. Se a sua agenda esta
          certa, a sua pagina esta certa — e so deixa de estar se o negocio parar.
        </p>
      </section>

      <section className="border-t border-line bg-surface-raised">
        <div className="mx-auto max-w-5xl px-6 py-14">
          <h2 className="text-2xl font-semibold tracking-tight">Quanto custa</h2>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <Card>
              <p className="font-medium">Hoje, nada.</p>
              <p className="mt-2 text-sm text-ink-soft">
                Agenda, servicos, pagina publica, link de reserva, notificacoes,
                lembretes, clientes, portfolio e relatorios. Tudo o que esta descrito
                nesta pagina esta incluido e nao tem custo.
              </p>
            </Card>
            <Card>
              <p className="font-medium">Depois, ainda nao esta decidido.</p>
              {/* AD-03 e AD-04 continuam em aberto (doc 11). Inventar um preco aqui
                  seria pior do que dizer que ainda nao existe. */}
              <p className="mt-2 text-sm text-ink-soft">
                Havera planos pagos, e o preco ainda nao esta definido — sera decidido
                com quem ja estiver a usar a plataforma, e nao antes. O que fica desde ja
                garantido: avisamos com antecedencia e nada do que hoje usa deixa de
                funcionar sem aviso.
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-14">
        <h2 className="text-2xl font-semibold tracking-tight">
          {coverage.open ? 'A busca publica' : 'A busca publica ainda nao esta disponivel'}
        </h2>
        <p className="mt-4 max-w-prose text-ink-soft">
          {coverage.open
            ? `Responde em qualquer sitio do pais. Onde ainda nao ha ninguem, diz isso a quem procura e mostra os profissionais mais proximos, por ordem de distancia — e ai pode aparecer a alguem de fora da sua zona.${coverage.zones.length > 0 ? ` Por agora, ha mais oferta em ${formatZones(coverage.zones)}.` : ''}`
            : 'A busca publica ainda nao esta disponivel. Ate la, ninguem chega a si por ela — chega pelo seu link.'}
        </p>
        <p className="mt-3 max-w-prose text-ink-soft">
          Nao inflacionamos nada com isso: quando os resultados vem de fora da zona
          procurada, o ecra di-lo e mostra a distancia. E melhor do que um ecra vazio, e
          e honesto — quem so descobre que esta a 300 km ao abrir o perfil descobre-o na
          pior altura, e nao volta.
        </p>
        <p className="mt-3 max-w-prose text-ink-soft">
          A ordem dos resultados depende do que a pessoa procura, da distancia, dos
          horarios que tem livres, das avaliacoes de quem esteve consigo e de responder
          depressa aos pedidos. <strong>Nao ha forma de pagar para subir.</strong>
        </p>
      </section>

      <section className="border-t border-line">
        <div className="mx-auto max-w-5xl px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">
            Ponha a agenda da proxima semana e veja como fica.
          </h2>
          <p className="mx-auto mt-3 max-w-prose text-ink-soft">
            Nao e preciso migrar nada nem avisar ninguem. Se nao servir, apaga a conta
            numa pagina — e pode levar os seus dados consigo antes disso.
          </p>
          <Link
            href={cta}
            className="mt-7 inline-block rounded-lg bg-brand px-7 py-3 font-medium text-white hover:bg-brand-strong"
          >
            {ctaLabel}
          </Link>
        </div>
      </section>
    </main>
  )
}

/** Doc 01, §1.3 — a tabela de dores do profissional, com o que existe hoje para cada. */
const PAINS = [
  {
    pain: 'A agenda esta espalhada entre papel, telemovel e WhatsApp',
    fix: 'Uma so agenda, com dia, semana e mes, e a origem de cada marcacao. As que faz a mao continuam a caber la, e contam para os horarios livres como qualquer outra.',
  },
  {
    pain: 'Responder preco e disponibilidade trinta vezes por dia',
    fix: 'A pagina publica responde 24 horas por dia: servicos, precos, duracoes e horarios reais. Partilha o link uma vez.',
  },
  {
    pain: 'Alguem cancela e fica um buraco na tarde',
    fix: 'O horario volta a ficar livre no momento do cancelamento, sem nada a fazer da sua parte.',
  },
  {
    pain: 'Nao sei de onde vem os meus clientes',
    fix: 'Cada marcacao guarda a origem — link direto, Instagram, QR code ou busca. Ve nos relatorios quais e que trazem mesmo gente.',
  },
  {
    pain: 'O Instagram nao converte em marcacao',
    fix: 'Um link e um QR code proprios, para a bio, para os stories e para o cartao. Quem toca, marca — sem trocar mensagens.',
  },
  {
    pain: 'Nao conheco os numeros do meu negocio',
    fix: 'Ocupacao, faturacao prevista, servicos mais pedidos e quantos clientes voltam. Sem folhas de calculo.',
  },
  {
    pain: 'Quero aprovar antes de confirmar',
    fix: 'Escolhe: confirmacao automatica ou aprovacao pedido a pedido. Em aprovacao, o horario fica reservado enquanto decide, e liberta-se sozinho se nao responder.',
  },
  {
    pain: 'Preciso de tempo entre clientes',
    fix: 'Intervalos de limpeza por servico, ja descontados dos horarios que o cliente ve. E pausa de almoco, ferias e folgas.',
  },
] as const
