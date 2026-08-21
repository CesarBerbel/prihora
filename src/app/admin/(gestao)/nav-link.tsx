'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Route } from 'next'

export function AdminNavLink({ href, children }: { href: Route; children: React.ReactNode }) {
  const pathname = usePathname()
  const active = href === '/admin' ? pathname === href : pathname.startsWith(href)

  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={
        'rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors ' +
        (active ? 'bg-brand-soft text-brand-strong' : 'text-ink-soft hover:text-ink')
      }
    >
      {children}
    </Link>
  )
}
