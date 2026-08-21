'use client'

import { useActionState, useState } from 'react'
import { Button, ErrorState, Input } from '@/ui/index'
import { weekdayName, weeklyHours, type LunchBreak, type WeekdayHours } from '@/core/onboarding/schedule'
import { submitHorarios, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

/**
 * Passo 5 — Horarios (§13.4).
 *
 * A grelha chega preenchida com o padrao da categoria; a pessoa desliga dias e ajusta
 * horas. O total de horas semanais e mostrado ao vivo porque torna concreto o que
 * acabou de configurar — e e o primeiro sinal de erro: quem ve "4 horas por semana"
 * percebe imediatamente que se enganou.
 */
export function HorariosStep({ week, lunch }: { week: WeekdayHours[]; lunch: LunchBreak | null }) {
  const [result, submit, pending] = useActionState(submitHorarios, IDLE)
  const [days, setDays] = useState<WeekdayHours[]>(week)
  const [wantsLunch, setWantsLunch] = useState(lunch !== null)
  const [lunchWindow, setLunchWindow] = useState(lunch ?? { start: '13:00', end: '14:00', weekdays: [] })

  function update(weekday: number, patch: Partial<WeekdayHours>) {
    setDays((current) => current.map((d) => (d.weekday === weekday ? { ...d, ...patch } : d)))
  }

  /** "Copiar para os restantes dias" num unico toque (§13.4). */
  function copyToAll(from: WeekdayHours) {
    setDays((current) =>
      current.map((d) => (d.enabled ? { ...d, start: from.start, end: from.end } : d)),
    )
  }

  const enabledWeekdays = days.filter((d) => d.enabled).map((d) => d.weekday)
  const hours = weeklyHours(days, wantsLunch ? { ...lunchWindow, weekdays: enabledWeekdays } : null)

  return (
    <form action={submit} className="space-y-5">
      <ul className="space-y-2">
        {days.map((day) => (
          <li
            key={day.weekday}
            className={
              'flex flex-wrap items-center gap-3 rounded-[--radius-card] border px-3 py-2 ' +
              (day.enabled ? 'border-line' : 'border-line/60 bg-surface')
            }
          >
            <label className="flex w-28 items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                name={`ativo-${day.weekday}`}
                checked={day.enabled}
                onChange={(event) => update(day.weekday, { enabled: event.currentTarget.checked })}
              />
              {weekdayName(day.weekday)}
            </label>

            {day.enabled ? (
              <>
                <Input
                  name={`inicio-${day.weekday}`}
                  type="time"
                  step={300}
                  value={day.start}
                  onChange={(event) => update(day.weekday, { start: event.currentTarget.value })}
                  className="w-28"
                />
                <span className="text-ink-faint">–</span>
                <Input
                  name={`fim-${day.weekday}`}
                  type="time"
                  step={300}
                  value={day.end}
                  onChange={(event) => update(day.weekday, { end: event.currentTarget.value })}
                  className="w-28"
                />
                <button
                  type="button"
                  onClick={() => copyToAll(day)}
                  className="text-xs text-brand underline"
                >
                  copiar para os outros
                </button>
              </>
            ) : (
              <span className="text-sm text-ink-faint">fechado</span>
            )}
          </li>
        ))}
      </ul>

      <div className="rounded-[--radius-card] border border-line px-4 py-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            name="almoco"
            checked={wantsLunch}
            onChange={(event) => setWantsLunch(event.currentTarget.checked)}
          />
          Pausa de almoco
        </label>

        {wantsLunch && (
          <div className="mt-2 flex items-center gap-3">
            <Input
              name="almoco_inicio"
              type="time"
              step={300}
              value={lunchWindow.start}
              onChange={(event) =>
                setLunchWindow((c) => ({ ...c, start: event.currentTarget.value }))
              }
              className="w-28"
            />
            <span className="text-ink-faint">–</span>
            <Input
              name="almoco_fim"
              type="time"
              step={300}
              value={lunchWindow.end}
              onChange={(event) => setLunchWindow((c) => ({ ...c, end: event.currentTarget.value }))}
              className="w-28"
            />
          </div>
        )}
      </div>

      {/* O numero que torna concreto o que acabou de ser configurado. */}
      <p className="text-sm text-ink-soft">
        Com estes horarios tens{' '}
        <strong className="text-ink tabular-nums">{hours} horas</strong> disponiveis por semana.
      </p>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <Button type="submit" disabled={pending || enabledWeekdays.length === 0} className="w-full">
        {pending ? 'A guardar…' : 'Continuar'}
      </Button>
    </form>
  )
}
