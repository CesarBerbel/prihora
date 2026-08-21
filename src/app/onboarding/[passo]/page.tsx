/**
 * O fluxo de onboarding, um passo por ecra (doc 13, §13.2 principio 4).
 *
 * Uma rota unica para todos os passos porque a casca e a mesma — barra de progresso,
 * guarda de retoma, botao de saltar. O que muda e o miolo.
 */
import { notFound, redirect } from 'next/navigation'
import type { Metadata, Route } from 'next'
import QRCode from 'qrcode'
import { db } from '@/db/client'
import { currentUser } from '@/server/auth/current'
import {
  listCategoryOptions,
  loadCatalog,
  loadOnboardingProfile,
  loadWeeklyHours,
} from '@/server/onboarding/queries'
import { computeCompleteness } from '@/core/profile/completeness'
import { loadCompletenessInput } from '@/server/profile/queries'
import { canEnter, progressOf, resumeStep, stepBySlug, VISIBLE_STEPS } from '@/core/onboarding/steps'
import { defaultLunch, defaultWeek, suggestBios, suggestHeadline } from '@/core/onboarding/schedule'
import { StepShell } from '../step-shell'
import { RegistoStep } from '../steps/registo'
import { AtividadeStep } from '../steps/atividade'
import { OndeStep } from '../steps/onde'
import { ServicosStep } from '../steps/servicos'
import { HorariosStep } from '../steps/horarios'
import { PerfilStep } from '../steps/perfil'
import { PoliticasStep } from '../steps/politicas'
import { PublicarStep } from '../steps/publicar'

export const metadata: Metadata = { title: 'Comecar', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export function generateStaticParams() {
  return VISIBLE_STEPS.map((step) => ({ passo: step.slug }))
}

export default async function OnboardingStepPage({
  params,
}: {
  params: Promise<{ passo: string }>
}) {
  const { passo } = await params
  const step = stepBySlug(passo)
  if (!step) notFound()

  const user = await currentUser()
  if (!user) redirect(`/entrar?continuar=${encodeURIComponent(`/onboarding/${passo}`)}` as Route)

  const sql = db()

  // Passo 1 é o unico alcancavel sem perfil criado.
  if (!user.professionalId) {
    if (step.id !== 1) redirect('/onboarding/registo' as Route)
    return (
      <StepShell step={step} progress={progressOf(step)}>
        <RegistoStep defaultName={user.name} />
      </StepShell>
    )
  }

  const profile = await loadOnboardingProfile(sql, user.professionalId)
  if (!profile) notFound()

  // O-02 e O-03: para tras livre, para a frente so ate ao passo seguinte ao concluido.
  if (!canEnter(step, profile.state)) {
    redirect(`/onboarding/${resumeStep(profile.state).slug}` as Route)
  }

  const progress = progressOf(step)

  switch (step.slug) {
    case 'registo':
      return (
        <StepShell step={step} progress={progress}>
          <RegistoStep defaultName={profile.displayName} />
        </StepShell>
      )

    case 'atividade':
      return (
        <StepShell step={step} progress={progress}>
          <AtividadeStep
            categories={await listCategoryOptions(sql)}
            selectedCategoryId={profile.categoryId}
            specialties={profile.specialties}
          />
        </StepShell>
      )

    case 'onde':
      return (
        <StepShell step={step} progress={progress}>
          <OndeStep
            modes={profile.serviceModes}
            city={profile.city}
            travelRadiusKm={profile.travelRadiusKm}
            travelFeeCents={profile.travelFeeCents}
          />
        </StepShell>
      )

    case 'servicos': {
      if (!profile.categoryId) redirect('/onboarding/atividade' as Route)
      return (
        <StepShell step={step} progress={progress}>
          <ServicosStep
            catalog={await loadCatalog(sql, profile.categoryId)}
            alreadyCreated={profile.serviceCount}
          />
        </StepShell>
      )
    }

    case 'horarios': {
      const saved = await loadWeeklyHours(sql, user.professionalId)
      // Na retoma, a grelha reflete o que ja existe; na primeira vez, o padrao da
      // categoria (§13.6).
      const week =
        saved.length > 0
          ? defaultWeek(null).map((day) => {
              const match = saved.find((s) => s.weekday === day.weekday)
              return match
                ? { ...day, enabled: true, start: match.startTime, end: match.endTime }
                : { ...day, enabled: false }
            })
          : defaultWeek(profile.defaultSchedule)

      return (
        <StepShell step={step} progress={progress}>
          <HorariosStep week={week} lunch={defaultLunch(profile.defaultSchedule)} />
        </StepShell>
      )
    }

    case 'perfil':
      return (
        <StepShell step={step} progress={progress}>
          <PerfilStep
            headline={profile.headline ?? suggestHeadline(profile.categoryName ?? '', profile.city)}
            bio={profile.bio ?? ''}
            avatarUrl={profile.avatarUrl ?? ''}
            suggestions={suggestBios(profile.categoryName ?? 'Profissional', profile.city)}
          />
        </StepShell>
      )

    case 'politicas':
      return (
        <StepShell step={step} progress={progress}>
          <PoliticasStep
            bookingMode={profile.bookingMode}
            minNoticeMinutes={profile.minNoticeMinutes}
            cancellationWindowHours={profile.cancellationWindowHours}
          />
        </StepShell>
      )

    case 'publicar': {
      const completeness = computeCompleteness(await loadCompletenessInput(sql, user.professionalId))
      const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://prihora.pt'
      // O QR so faz sentido depois de publicar: antes disso o link devolve 404 (O-07).
      const qrSvg = profile.state.published
        ? await QRCode.toString(`${baseUrl}/${profile.slug}`, {
            type: 'svg',
            margin: 1,
            errorCorrectionLevel: 'M',
          })
        : undefined

      return (
        <StepShell step={step} progress={progress} bare>
          <PublicarStep
            slug={profile.slug}
            displayName={profile.displayName}
            published={profile.state.published}
            blockers={profile.blockers}
            completeness={completeness}
            baseUrl={baseUrl}
            qrSvg={qrSvg}
          />
        </StepShell>
      )
    }

    default:
      notFound()
  }
}
