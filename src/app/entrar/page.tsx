import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Entrar' }

export default async function EntrarPage({
  searchParams,
}: {
  searchParams: Promise<{ continuar?: string }>
}) {
  const { continuar } = await searchParams

  /**
   * Nao ha registo separado: o mesmo codigo entra e cria a conta.
   *
   * Isso e bom — uma password a menos — mas deixa a pagina sem forma de responder a quem
   * chega a pensar "ainda nao tenho conta". Pior: a ligacao que essa pessoa clica traz-a
   * de volta aqui, e sem mudar nada no ecra parece que o clique nao fez nada.
   *
   * Por isso a pagina muda de titulo quando o destino e o onboarding: e o mesmo
   * formulario, mas quem clicou ve que chegou onde queria.
   */
  const registering = continuar === '/onboarding'

  return (
    // A marca ja esta na faixa do cabecalho; repeti-la aqui seria dize-la duas vezes.
    <main className="mx-auto w-full max-w-md px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">
        {registering ? 'Criar a sua pagina' : 'Entrar'}
      </h1>
      <p className="mt-2 text-sm text-ink-soft">
        {registering
          ? 'Comece por confirmar quem e. Enviamos um codigo de seis digitos para o seu email ou telemovel — nao ha password nenhuma para inventar.'
          : 'Sem passwords. Enviamos um codigo de seis digitos para o seu email ou telemovel.'}
      </p>

      <div className="mt-8">
        {/*
          Vazio quando nao veio destino nenhum, e nao '/painel'.
          Um valor por omissao aqui anulava o encaminhamento por papel do servidor: com
          '/painel' preenchido, a accao de entrada tomava-o por um pedido explicito e
          mandava para la toda a gente, incluindo quem nem perfil de profissional tem.
        */}
        <LoginForm continuar={continuar ?? ''} />
      </div>

      {!registering && (
        <p className="mt-8 border-t border-line pt-6 text-sm text-ink-soft">
          Ainda nao tem conta? Escreva o seu email acima — criamos a conta ao entrar. Se
          quer receber marcacoes,{' '}
          <Link
            href={'/entrar?continuar=%2Fonboarding' as Route}
            className="font-medium text-brand underline"
          >
            crie a sua pagina
          </Link>
          : leva menos de 7 minutos e nao precisa de cartao.
        </p>
      )}
    </main>
  )
}
