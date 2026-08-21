import { BrandBar } from '@/ui/brand-bar'

/**
 * Casca do onboarding.
 *
 * Deliberadamente sem a navegacao do painel: durante o registo ha uma decisao por ecra,
 * e uma barra com cinco seccoes so convida a sair a meio (§13.2, principio 4).
 *
 * A marca fica — e so ela. O principio de §13.2 e nao dar cinco portas ao lado do unico
 * botao que interessa; nao e prender quem entrou por engano. Sem qualquer saida, a unica
 * forma de voltar a home era mexer na barra de enderecos, e quem nao sabe fazer isso
 * fecha o separador.
 */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface">
      <BrandBar />
      {children}
    </div>
  )
}
