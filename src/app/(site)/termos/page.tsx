import Link from 'next/link'
import type { Metadata } from 'next'
import { POLICY_VERSION } from '@/core/privacy/policy'
import { Notice } from '@/ui/index'

export const metadata: Metadata = {
  title: 'Termos de utilizacao',
  description: 'As regras de utilizacao da Prihora, para clientes e para profissionais.',
}

/**
 * Termos de utilizacao.
 *
 * Escritos a partir do que o produto faz mesmo, e nao de um modelo generico. Cada regra
 * aqui corresponde a comportamento implementado — a que nao corresponde esta dita como
 * pendente, em vez de ser afirmada por conveniencia.
 *
 * Os pontos que dependem de decisoes comerciais por tomar (planos pagos, comissao) e de
 * dados societarios que ainda nao existem (entidade, NIF, sede) estao assinalados. Um
 * contrato com espacos por preencher e melhor do que um contrato com espacos
 * preenchidos a adivinhar.
 */
export default function TermosPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Termos de utilizacao</h1>
      <p className="mt-3 text-sm text-ink-faint">Versao {POLICY_VERSION}</p>

      <Notice>
        Estes termos descrevem o funcionamento real da plataforma e ainda nao foram
        revistos por advogado. Os pontos que dependem da constituicao da entidade ou de
        decisoes comerciais por tomar estao assinalados como pendentes, e nao preenchidos
        com texto provisorio.
      </Notice>

      <Section title="1. Quem somos e o que a Prihora faz">
        <p>
          A Prihora e uma plataforma que permite a profissionais de beleza, estetica e
          bem-estar gerir a sua agenda e publicar uma pagina onde os seus clientes marcam
          diretamente.
        </p>
        <p className="mt-3 rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-sm">
          <strong>Pendente:</strong> denominacao social, NIF, sede e contacto formal da
          entidade responsavel, a preencher antes de a plataforma receber clientes reais.
        </p>
      </Section>

      <Section title="2. A Prihora nao presta os servicos">
        <p>
          O contrato de prestacao do servico e entre o cliente e o profissional. A Prihora
          disponibiliza a ferramenta que permite marcar e gerir essa marcacao, e nao e
          parte nesse contrato.
        </p>
        <p className="mt-3">Em concreto, isto quer dizer que a Prihora nao responde por:</p>
        <ul className="mt-3 space-y-1.5">
          <li>· a qualidade, a seguranca ou o resultado do servico prestado;</li>
          <li>· as qualificacoes, licencas ou seguros do profissional;</li>
          <li>· o cumprimento do horario marcado por qualquer uma das partes;</li>
          <li>· o pagamento, que hoje e feito diretamente entre as partes.</li>
        </ul>
      </Section>

      <Section title="3. Contas">
        <p>
          A entrada faz-se por codigo enviado para o telemovel ou o email — nao ha
          palavra-passe. Quem tiver acesso a esse telemovel ou email tem acesso a conta,
          pelo que compete a cada pessoa mante-los seguros.
        </p>
        <p className="mt-3">
          Uma conta pertence a uma pessoa e nao deve ser partilhada. E preciso ter pelo
          menos 18 anos para criar uma conta de profissional.
        </p>
      </Section>

      <Section title="4. Marcacoes, cancelamentos e faltas">
        <p>
          Cada profissional define as suas proprias regras — se confirma automaticamente
          ou aprova pedido a pedido, com quanta antecedencia aceita marcacoes e ate quando
          se pode cancelar sem custo. Essas regras sao mostradas antes de confirmar, e sao
          as que valem.
        </p>
        <p className="mt-3">
          Um pedido a espera de aprovacao reserva o horario enquanto o profissional
          decide, e expira sozinho se nao houver resposta dentro do prazo — para o horario
          nao ficar bloqueado indefinidamente.
        </p>
        <p className="mt-3">
          Cancelamentos fora do prazo, faltas e as suas consequencias sao assunto entre o
          cliente e o profissional. A Prihora regista o que aconteceu e nao cobra nem
          arbitra.
        </p>
      </Section>

      <Section title="5. O que nao e permitido">
        <ul className="space-y-1.5">
          <li>· Publicar servicos que nao presta, precos falsos ou horarios que nao pode cumprir.</li>
          <li>· Usar fotografias de trabalhos que nao sao seus.</li>
          <li>· Criar marcacoes falsas, proprias ou de terceiros, para obter avaliacoes.</li>
          <li>· Pedir a clientes que alterem ou retirem avaliacoes em troca de qualquer coisa.</li>
          <li>· Recolher dados de outras pessoas da plataforma de forma automatizada.</li>
          <li>· Publicar conteudo ilegal, ofensivo ou que identifique terceiros sem autorizacao.</li>
        </ul>
        <p className="mt-3">
          O incumprimento pode levar a suspensao da conta. Uma conta suspensa deixa de
          aparecer publicamente, e as marcacoes futuras sao canceladas com aviso as duas
          partes.
        </p>
      </Section>

      <Section title="6. Avaliacoes">
        <p>
          So pode avaliar quem teve uma marcacao concluida com esse profissional, e uma
          vez por marcacao. Nao ha outra forma de criar uma avaliacao.
        </p>
        <p className="mt-3">
          O profissional pode responder publicamente, uma vez, mas <strong>nao pode
          apagar nem esconder</strong> uma avaliacao. A Prihora so remove avaliacoes que
          violem as regras acima — nunca por serem negativas.
        </p>
      </Section>

      <Section title="7. Conteudo que publica">
        <p>
          As fotografias, os textos e os precos que publica continuam a ser seus. Ao
          publica-los, autoriza a Prihora a mostra-los na sua pagina publica e, quando a
          busca estiver aberta na sua zona, nos resultados de busca. Nada mais.
        </p>
        <p className="mt-3">
          Se apagar o conteudo ou a conta, ele deixa de ser mostrado. O que fica
          conservado, e porque, esta na{' '}
          <Link href="/privacidade" className="text-brand underline">
            politica de privacidade
          </Link>
          .
        </p>
      </Section>

      <Section title="8. Precos e pagamentos">
        <p>
          A utilizacao da plataforma e hoje gratuita para profissionais e para clientes.
        </p>
        <p className="mt-3 rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-sm">
          <strong>Pendente:</strong> os planos pagos e o eventual modelo de comissao ainda
          nao estao definidos. Quando estiverem, serao comunicados com antecedencia e
          nenhuma funcionalidade que hoje utiliza deixara de funcionar sem aviso previo.
          Os pagamentos entre cliente e profissional sao hoje feitos fora da plataforma.
        </p>
      </Section>

      <Section title="9. Disponibilidade do servico">
        <p>
          Fazemos o possivel por manter a plataforma disponivel, mas nao garantimos
          funcionamento ininterrupto. Manutencoes programadas sao anunciadas com
          antecedencia.
        </p>
        <p className="mt-3">
          Se a plataforma estiver indisponivel, as marcacoes ja confirmadas continuam a
          existir — cliente e profissional receberam a confirmacao por email, com os dados
          necessarios para o atendimento acontecer na mesma.
        </p>
      </Section>

      <Section title="10. Terminar">
        <p>
          Pode terminar quando quiser, eliminando a conta na sua area pessoal. Antes disso
          pode exportar tudo. As marcacoes futuras sao canceladas e a outra parte e
          avisada.
        </p>
      </Section>

      <Section title="11. Alteracoes a estes termos">
        <p>
          Alteracoes relevantes sao comunicadas com pelo menos 30 dias de antecedencia. Se
          nao concordar, pode terminar a conta antes de entrarem em vigor, sem qualquer
          custo.
        </p>
      </Section>

      <Section title="12. Lei aplicavel">
        <p>
          Aplica-se a lei portuguesa. Consumidores podem recorrer as entidades de
          resolucao alternativa de litigios de consumo competentes.
        </p>
      </Section>

      <p className="mt-14 border-t border-line pt-6 text-sm text-ink-faint">
        Ver tambem a{' '}
        <Link href="/privacidade" className="text-brand underline">
          politica de privacidade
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
