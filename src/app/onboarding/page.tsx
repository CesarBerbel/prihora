/**
 * Entrada do fluxo: encaminha para onde a pessoa ficou (O-02).
 *
 * O estado vive no servidor, por isso a retoma funciona em qualquer dispositivo (O-04).
 */
import { redirect } from 'next/navigation'
import type { Route } from 'next'
import { db } from '@/db/client'
import { currentUser } from '@/server/auth/current'
import { loadOnboardingProfile } from '@/server/onboarding/queries'
import { resumeStep } from '@/core/onboarding/steps'

export const dynamic = 'force-dynamic'

export default async function OnboardingPage() {
  const user = await currentUser()
  if (!user) redirect('/entrar?continuar=%2Fonboarding')
  if (!user.professionalId) redirect('/onboarding/registo')

  const profile = await loadOnboardingProfile(db(), user.professionalId)
  if (!profile) redirect('/onboarding/registo')

  redirect(`/onboarding/${resumeStep(profile.state).slug}` as Route)
}
