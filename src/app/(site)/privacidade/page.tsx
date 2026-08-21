import Link from 'next/link'
import type { Metadata } from 'next'
import {
  CONSENT_PURPOSES,
  CONTRACTUAL_PROCESSING,
  DELETION_OUTCOMES,
  EXPORT_TARGET_HOURS,
  POLICY_VERSION,
  REQUEST_DEADLINE_DAYS,
  RETENTION_RULES,
} from '@/core/privacy/policy'
import { Notice } from '@/ui/index'

export const metadata: Metadata = {
  title: 'Politica de privacidade',
  description: 'Que dados a Prihora trata, com que fundamento, durante quanto tempo e que direitos tem.',
}

/**
 * A politica de privacidade.
 *
 * O corpo e RENDERIZADO a partir de `@/core/privacy/policy`, que e o mesmo modulo que
 * alimenta o painel de consentimentos, o texto da eliminacao de conta e o trabalho de
 * retencao. Nao ha aqui prazos escritos a mao: um prazo publicado que nao corresponde ao
 * que o sistema faz e pior do que nao publicar prazo nenhum — e nao e so uma imprecisao,
 * e uma declaracao falsa perante o titular dos dados.
 *
 * O que fica por decidir esta assinalado como tal, e nao preenchido com texto plausivel.
 */
export default function PrivacidadePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Politica de privacidade</h1>
      <p className="mt-3 text-sm text-ink-faint">Versao {POLICY_VERSION}</p>

      <Notice>
        Esta politica descreve o que o sistema faz hoje, e os prazos aqui publicados sao
        os mesmos que o sistema aplica. Nao foi revista por advogado: a qualificacao
        juridica de alguns tratamentos esta em analise, e os pontos afetados estao
        assinalados ao longo do texto.
      </Notice>

      <Section title="Quem trata os seus dados">
        <p>
          A Prihora, para os dados da sua conta, da utilizacao da plataforma e da busca
          publica.
        </p>
        <p className="mt-3">
          Para as notas que um profissional escreve sobre os seus proprios clientes —
          ficha, historico, observacoes privadas — a qualificacao{' '}
          <strong>esta por fixar</strong>: sera responsabilidade conjunta ou a Prihora
          como subcontratante do profissional. Enquanto nao estiver decidido, esses dados
          sao tratados de forma separada nas operacoes de exportacao e de eliminacao,
          para que qualquer das respostas continue possivel sem migrar nada.
        </p>
      </Section>

      <Section title="O que tratamos sem lhe perguntar, e porque">
        <p>
          Estes tratamentos nao dependem de consentimento, e por isso nao tem
          interruptor. A lista existe para que a ausencia de um interruptor seja uma
          explicacao, e nao um esquecimento.
        </p>
        <Table
          head={['Tratamento', 'Fundamento']}
          rows={CONTRACTUAL_PROCESSING.map((p) => [p.label, p.basis])}
        />
        <p className="mt-4">
          Os emails de confirmacao, lembrete e cancelamento entram aqui: sao o que torna
          uma marcacao credivel, e nao se desligam. Mensagens de marketing sao outra
          coisa, dependem de consentimento e nunca se misturam com estas.
        </p>
      </Section>

      <Section title="O que so tratamos com o seu consentimento">
        <Table
          head={['Finalidade', 'O que e', 'Se recusar', 'Estado']}
          rows={CONSENT_PURPOSES.map((p) => [
            p.label,
            p.description,
            p.costOfRefusal ?? 'Nao perde nada.',
            p.active ? 'Em uso' : 'Ainda nao usado',
          ])}
        />
        <p className="mt-4">
          As finalidades marcadas como <em>ainda nao usado</em> estao previstas mas nao
          tem nada a funcionar por tras. Enquanto for assim, nao lhe pedimos
          consentimento para elas — pedir autorizacao para uma finalidade que nao existe
          seria recolher dados sem finalidade determinada.
        </p>
      </Section>

      <Section title="Durante quanto tempo">
        <Table
          head={['Dados', 'Prazo', 'Porque']}
          rows={RETENTION_RULES.map((r) => [
            r.label,
            r.days >= 365 ? `${Math.round(r.days / 365)} ano(s)` : `${r.days} dias`,
            r.reason,
          ])}
        />
        <p className="mt-4">
          As marcacoes concluidas sao conservadas 5 anos, sem os seus dados pessoais,
          porque o profissional tem obrigacoes contabilisticas sobre os servicos que
          prestou. Estes prazos sao aplicados por um processo automatico, e nao por
          decisao caso a caso.
        </p>
      </Section>

      <Section title="Os seus direitos">
        <Table
          head={['Direito', 'Como o exerce', 'Prazo']}
          rows={[
            ['Aceder e levar os dados', 'Exportacao a partir da sua conta', `${REQUEST_DEADLINE_DAYS} dias (alvo: ${EXPORT_TARGET_HOURS} h)`],
            ['Corrigir', 'Edicao direta no perfil', 'Imediato'],
            ['Apagar', 'Eliminacao de conta, na sua conta', `${REQUEST_DEADLINE_DAYS} dias`],
            ['Opor-se ou limitar', 'Painel de consentimentos, por finalidade', 'Imediato'],
          ]}
        />
        <p className="mt-4">
          Tudo isto se faz sozinho, na{' '}
          <Link href="/conta" className="text-brand underline">
            sua conta
          </Link>
          , sem escrever a ninguem. Tem tambem o direito de reclamar junto da CNPD.
        </p>
      </Section>

      <Section title="A ordem dos resultados da busca">
        <p>
          A ordem e calculada automaticamente, mas nao produz efeitos juridicos sobre
          ninguem e os criterios sao publicos: correspondencia com o que foi procurado,
          distancia, disponibilidade real, avaliacoes verificadas, fiabilidade e rapidez
          de resposta. <strong>Nao existe nenhum fator de receita</strong> — nao ha forma
          de pagar para subir. Um profissional que discorde da sua posicao pode contestar.
        </p>
      </Section>

      <Section title="Se eliminar a conta">
        <p>
          Nem tudo pode ser apagado, e e melhor sabe-lo antes. Isto e exactamente o que
          acontece a cada tipo de dado:
        </p>
        <Table
          head={['Dados', 'O que acontece', 'Detalhe']}
          rows={DELETION_OUTCOMES.map((o) => [o.label, o.outcome, o.detail])}
        />
      </Section>

      <Section title="Privacidade por construcao">
        <p>Algumas decisoes que estao no desenho do sistema, e nao numa promessa:</p>
        <ul className="mt-3 space-y-2">
          <li>· A morada completa do cliente so e revelada ao profissional apos confirmacao.</li>
          <li>· O telemovel do cliente so e visivel em marcacoes confirmadas.</li>
          <li>· As notas privadas do profissional nunca sao mostradas ao cliente nem indexadas.</li>
          <li>
            · A localizacao do dispositivo so e pedida quando toca em &laquo;Perto de
            mim&raquo;, sai ja arredondada a cerca de 100 metros e nao e guardada. Para
            escrever o nome da sua localidade no campo, perguntamos ao servico de mapas
            por uma area de cerca de 1 km — nunca pela sua posicao.
          </li>
          <li>
            · Os metadados das fotografias (incluindo a localizacao onde foram tiradas)
            sao removidos no carregamento: as imagens sao reconvertidas, e a copia
            publicada nao chega a ter esses campos.
          </li>
        </ul>
      </Section>

      <Section title="Quem mais toca nos seus dados">
        <p>
          Trabalhamos com fornecedores para alojamento, envio de email e conversao de
          moradas em coordenadas. A conversao de moradas usa o servico OpenStreetMap
          Nominatim.
        </p>
        <p className="mt-3">
          O <strong>registo completo e atualizado de subcontratantes ainda nao esta
          publicado</strong>, porque a infraestrutura de producao nao esta contratada.
          Sera publicado nesta pagina antes de a plataforma receber clientes reais, com
          indicacao das transferencias fora do Espaco Economico Europeu, se as houver.
        </p>
      </Section>

      <Section title="Alteracoes">
        <p>
          Esta pagina tem versao ({POLICY_VERSION}), e a versao que aceitou fica
          registada na sua conta. Se as finalidades ou os prazos mudarem, a versao sobe e
          e-lhe pedido que veja o que mudou — nao se altera uma politica em silencio.
        </p>
      </Section>

      <p className="mt-14 border-t border-line pt-6 text-sm text-ink-faint">
        Ver tambem os{' '}
        <Link href="/termos" className="text-brand underline">
          termos de utilizacao
        </Link>{' '}
        e a{' '}
        <Link href="/cookies" className="text-brand underline">
          politica de cookies
        </Link>
        .
      </p>
    </main>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-4 text-ink-soft">{children}</div>
    </section>
  )
}

function Table({ head, rows }: { head: string[]; rows: readonly (readonly string[])[] }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-md border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line-strong">
            {head.map((cell) => (
              <th key={cell} className="py-2 pr-4 font-medium text-ink">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-b border-line align-top">
              {row.map((cell, index) => (
                <td key={index} className="py-2.5 pr-4">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
