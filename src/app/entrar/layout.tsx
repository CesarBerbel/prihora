import { BrandBar } from '@/ui/brand-bar'

/**
 * Casca da entrada.
 *
 * So a marca: um botao "Entrar" no cabecalho da pagina de entrar seria um atalho para o
 * sitio onde a pessoa ja esta. O que falta ali e uma saida, e o logotipo e essa saida.
 */
export default function EntrarLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <BrandBar />
      <div className="flex flex-1 flex-col justify-center">{children}</div>
    </div>
  )
}
