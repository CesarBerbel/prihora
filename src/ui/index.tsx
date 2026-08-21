/**
 * Componentes base do design system (marco 0).
 *
 * Inclui deliberadamente estados vazios e de erro: sao o que distingue um painel
 * utilizavel de uma demonstracao, e o doc 06 trata-os como parte do produto.
 */
import type { ComponentProps, ReactNode } from 'react'

function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cx(
        'rounded-[--radius-card] border border-line bg-surface-raised p-5 shadow-sm',
        className,
      )}
      {...props}
    />
  )
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-soft">{description}</p>}
      </div>
      {action}
    </header>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-strong',
  secondary: 'border border-line-strong bg-surface-raised text-ink hover:border-brand',
  ghost: 'text-ink-soft hover:bg-brand-soft hover:text-ink',
  danger: 'border border-danger/40 bg-danger-soft text-danger hover:border-danger',
}

export function Button({
  variant = 'primary',
  className,
  ...props
}: ComponentProps<'button'> & { variant?: ButtonVariant }) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium',
        'transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON_STYLES[variant],
        className,
      )}
      {...props}
    />
  )
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-faint">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  )
}

const CONTROL =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink ' +
  'placeholder:text-ink-faint focus:border-brand focus:outline-none'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx(CONTROL, className)} {...props} />
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cx(CONTROL, className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cx(CONTROL, 'min-h-24', className)} {...props} />
}

export type Tone = 'neutral' | 'brand' | 'positive' | 'warn' | 'danger'

const TONE_STYLES: Record<Tone, string> = {
  neutral: 'bg-line/50 text-ink-soft',
  brand: 'bg-brand-soft text-brand-strong',
  positive: 'bg-positive-soft text-positive',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        TONE_STYLES[tone],
      )}
    >
      {children}
    </span>
  )
}

/**
 * Estado vazio. `reason` existe para dizer *porque* nao ha nada — o doc 06 e explicito
 * em que isso converte muito melhor do que uma lista vazia.
 */
export function EmptyState({
  title,
  reason,
  action,
}: {
  title: string
  reason?: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[--radius-card] border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      {reason && <p className="mx-auto mt-1 max-w-md text-sm text-ink-soft">{reason}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="rounded-[--radius-card] border border-danger/30 bg-danger-soft px-4 py-3">
      <p className="text-sm font-medium text-danger">{title}</p>
      {detail && <p className="mt-1 text-sm text-ink-soft">{detail}</p>}
    </div>
  )
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[--radius-card] border border-warn/30 bg-warn-soft px-4 py-3 text-sm">
      {children}
    </div>
  )
}

/** Valores monetarios em cêntimos de euro, inteiros (convencao global do doc 04). */
export function formatEuros(cents: number): string {
  return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(cents / 100)
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
