/**
 * Lista de tarefas dos primeiros 14 dias (doc 13, §13.8).
 *
 * Substitui a barra "perfil 55% completo", que §13.13 classifica como anti-padrao:
 * mede o esforco da pessoa, nao o beneficio dela. Cada tarefa diz o que se ganha ao
 * fazer, e a ordem e por impacto — nao por quantos pontos vale.
 *
 * A lista desaparece assim que a completude chega a 70 **e** existe a primeira
 * marcacao. Uma lista de tarefas eterna transforma-se em ruido e passa a ser ignorada.
 */
import type { Completeness } from '../profile/completeness'

export interface ActivationTask {
  key: string
  label: string
  /** O que se ganha. Nunca uma percentagem, nunca uma afirmacao inventada. */
  benefit: string | null
  done: boolean
  href: string
}

export interface ActivationInput {
  completeness: Completeness
  published: boolean
  hasServices: boolean
  /** Marcacoes criadas ate hoje, de qualquer origem. */
  appointments: number
  /** Marcacoes vindas do link direto: prova que o link foi mesmo partilhado. */
  bookingsFromLink: number
  clientRecords: number
}

export function activationTasks(input: ActivationInput): ActivationTask[] {
  const has = (key: string) => input.completeness.items.find((i) => i.key === key)?.done ?? false

  return [
    {
      key: 'publicar',
      label: 'Publicar o perfil',
      benefit: null,
      done: input.published,
      href: '/onboarding/publicar',
    },
    {
      key: 'servicos',
      label: 'Adicionar servicos',
      benefit: null,
      done: input.hasServices,
      href: '/painel/servicos',
    },
    {
      key: 'partilhar',
      label: 'Partilhar o link na tua bio',
      benefit: 'A forma mais rapida de receber a primeira marcacao',
      // Nao ha como saber se o link foi colado; o que se sabe e se ja trouxe alguem.
      done: input.bookingsFromLink > 0,
      href: '/painel/perfil',
    },
    {
      key: 'portfolio',
      label: 'Adicionar 3 fotos de trabalhos',
      benefit: 'Aparecer nas buscas',
      done: has('portfolio'),
      href: '/painel/perfil',
    },
    {
      key: 'avatar',
      label: 'Adicionar foto de perfil',
      benefit: 'Aparecer nas buscas',
      done: has('avatar'),
      href: '/painel/perfil',
    },
    {
      key: 'clientes',
      label: 'Trazer os teus clientes',
      benefit: 'Voltam a marcar sem te mandarem mensagem',
      done: input.clientRecords > 0,
      href: '/painel/clientes',
    },
  ]
}

/**
 * A lista so desaparece quando cumpriu o seu papel: perfil listavel E primeira marcacao.
 *
 * Sem a segunda condicao, um perfil completo mas sem clientes deixaria de receber
 * qualquer empurrao — e a ativacao real acontece na primeira marcacao, nao na publicacao.
 */
export function shouldShowTasks(input: ActivationInput): boolean {
  if (!input.published) return true
  return !(input.completeness.listable && input.appointments > 0)
}
