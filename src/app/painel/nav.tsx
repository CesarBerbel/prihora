'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Route } from 'next'

/**
 * A navegacao do painel.
 *
 * Passou de oito ligacoes lado a lado a seis pontos, tres deles com submenu. A barra
 * plana ja transbordava com oito, e ia crescer para catorze — no telemovel quebrava em
 * tres linhas e a pessoa procurava "Definicoes" entre "Portfolio" e "Relatorios" sem
 * nenhuma pista de onde devia estar.
 *
 * Cada grupo agrupa por PERGUNTA, e nao por tipo de dados: "o que tenho para fazer"
 * (Agenda), "o que vendo e quando" (Servicos), "quem sou para quem me procura" (Perfil).
 *
 * Um grupo com submenu NAO e uma ligacao: carregar nele abre a lista, em qualquer ponto
 * do rotulo. Os destinos estao dentro.
 */

export interface NavItem {
  href: string
  label: string
  /** Numero ao lado do rotulo — hoje so os pedidos por responder. */
  badge?: number
}

export interface NavGroup {
  label: string
  /**
   * Sem `items`, e para onde a ligacao leva. Com `items`, serve apenas para saber se o
   * grupo esta activo — um titulo que abre uma lista nao e um destino.
   */
  href: string
  items?: NavItem[]
}

export function PanelNav({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname()

  return (
    <nav className="flex flex-1 flex-wrap items-center gap-1">
      {groups.map((group) =>
        group.items && group.items.length > 0 ? (
          <NavMenu key={group.href} group={group} pathname={pathname} />
        ) : (
          <NavLink key={group.href} href={group.href} active={isActive(group.href, pathname)}>
            {group.label}
          </NavLink>
        ),
      )}
    </nav>
  )
}

/**
 * `/painel` e o unico que exige correspondencia exacta.
 *
 * Sem isso, o painel ficava marcado como activo em todas as paginas — que comecam todas
 * por `/painel` — e o realce deixava de dizer onde se esta.
 */
function isActive(href: string, pathname: string): boolean {
  return href === '/painel' ? pathname === href : pathname.startsWith(href)
}

function NavLink({
  href,
  active,
  children,
}: {
  href: string
  active: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      href={href as Route}
      aria-current={active ? 'page' : undefined}
      className={
        'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ' +
        (active ? 'bg-brand-soft text-brand-strong' : 'text-ink-soft hover:text-ink')
      }
    >
      {children}
    </Link>
  )
}

function NavMenu({ group, pathname }: { group: NavGroup; pathname: string }) {
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  const active = group.items!.some((item) => isActive(item.href, pathname)) || isActive(group.href, pathname)
  const pending = group.items!.reduce((sum, item) => sum + (item.badge ?? 0), 0)

  // Fecha ao mudar de pagina: sem isto o menu ficava aberto por cima do ecra novo.
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return

    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={container} className="relative">
      {/*
        Um so alvo, e nao dois.
        A versao anterior tinha o rotulo como ligacao e a seta como interruptor, para
        poupar um clique a quem ja sabia para onde ia. O que poupava era o clique errado:
        dois destinos dentro do mesmo chip, com poucos pixeis a separa-los, e nada no
        ecra a dizer qual era qual. Quem carregava no rotulo esperando ver a lista saltava
        para uma pagina que nao tinha pedido.

        Um titulo que abre uma lista nao e um destino. O destino esta na lista.
      */}
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={
          'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ' +
          (active ? 'bg-brand-soft text-brand-strong' : 'text-ink-soft hover:text-ink')
        }
      >
        {group.label}
        {pending > 0 && (
          <span className="rounded-full bg-warn px-1.5 py-0.5 text-xs text-white tabular-nums">
            {pending}
          </span>
        )}
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className={'size-3 transition-transform ' + (open ? 'rotate-180' : '')}
        >
          <path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={group.label}
          className="absolute left-0 z-20 mt-1 w-56 overflow-hidden rounded-[--radius-card] border border-line bg-surface-raised shadow-lg"
        >
          {group.items!.map((item) => (
            <Link
              key={item.href}
              role="menuitem"
              href={item.href as Route}
              onClick={() => setOpen(false)}
              aria-current={isActive(item.href, pathname) ? 'page' : undefined}
              className={
                'flex items-center justify-between px-4 py-2.5 text-sm transition-colors hover:bg-brand-soft hover:text-ink ' +
                (isActive(item.href, pathname) ? 'font-medium text-brand-strong' : 'text-ink-soft')
              }
            >
              {item.label}
              {item.badge ? (
                <span className="rounded-full bg-warn px-1.5 py-0.5 text-xs text-white tabular-nums">
                  {item.badge}
                </span>
              ) : null}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
