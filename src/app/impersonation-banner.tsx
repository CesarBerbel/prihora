import { currentUser } from '@/server/auth/current'
import { stopImpersonation } from '@/app/admin/actions'

/**
 * Aviso permanente durante uma sessao de suporte.
 *
 * Quem esta a impersonar tem de o ver em todos os ecras: sem isto, e facil esquecer e
 * escrever uma nota ou cancelar uma marcacao julgando estar na propria conta. O
 * utilizador tambem foi informado por email (doc 09, 9.4) — o banner e a segunda metade.
 */
export async function ImpersonationBanner() {
  const user = await currentUser()
  if (!user?.impersonatedBy) return null

  return (
    <div className="sticky top-0 z-50 bg-warn text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-2 text-sm">
        <p>
          Sessao de suporte: esta a ver a plataforma como{' '}
          <strong>{user.name || user.email || 'este utilizador'}</strong>, aberta por{' '}
          {user.impersonatedBy.name}. Expira em 30 minutos.
        </p>
        <form action={stopImpersonation}>
          <button
            type="submit"
            className="rounded-lg bg-white/20 px-3 py-1 font-medium hover:bg-white/30"
          >
            Terminar
          </button>
        </form>
      </div>
    </div>
  )
}
