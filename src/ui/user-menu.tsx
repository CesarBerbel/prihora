'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { Route } from 'next'
import { signOut } from '@/app/entrar/actions'

export interface UserMenuLink {
  href: string
  label: string
}

/**
 * Menu da conta, no cabecalho de qualquer area.
 *
 * Fecha com Escape e ao clicar fora, e devolve o foco ao botao — sem isso, quem navega
 * por teclado fica preso no fim da pagina depois de fechar.
 *
 * Os destinos vem de fora porque dependem de quem esta a ver: um admin nao tem painel
 * de profissional, e um profissional nao tem area administrativa. Decidir aqui dentro
 * obrigaria o menu a conhecer papeis, que e conhecimento do servidor.
 */
export function UserMenu({
  name,
  secondary,
  links,
}: {
  name: string
  secondary?: string | null
  links: readonly UserMenuLink[]
}) {
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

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
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-ink-soft transition-colors hover:bg-brand-soft hover:text-ink"
      >
        <span className="max-w-40 truncate">{name}</span>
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
          aria-label="Conta"
          className="absolute right-0 z-20 mt-1 w-60 overflow-hidden rounded-[--radius-card] border border-line bg-surface-raised shadow-lg"
        >
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-medium">{name}</p>
            {secondary && <p className="mt-0.5 truncate text-xs text-ink-faint">{secondary}</p>}
          </div>

          {links.map((link) => (
            <Link
              key={link.href}
              role="menuitem"
              href={link.href as Route}
              onClick={() => setOpen(false)}
              className="block px-4 py-2.5 text-sm text-ink-soft transition-colors hover:bg-brand-soft hover:text-ink"
            >
              {link.label}
            </Link>
          ))}

          {/*
            Formulario e nao ligacao: terminar sessao muda estado no servidor, e um GET
            que muda estado e apanhado por qualquer pre-carregamento de ligacoes.
          */}
          <form action={signOut} className="border-t border-line">
            <button
              role="menuitem"
              type="submit"
              className="w-full px-4 py-2.5 text-left text-sm text-danger transition-colors hover:bg-danger-soft"
            >
              Terminar sessao
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
