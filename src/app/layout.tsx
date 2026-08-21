import type { Metadata, Viewport } from 'next'
import './globals.css'
import { ImpersonationBanner } from './impersonation-banner'

export const metadata: Metadata = {
  title: {
    default: 'Prihora',
    template: '%s · Prihora',
  },
  description:
    'A sua agenda, o seu portfolio e novos clientes num so lugar. Marcacoes de beleza, estetica e bem-estar com disponibilidade real.',
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#1b1a20' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // PT-PT e a lingua base; EN entra na fase 2 (doc 01).
  return (
    <html lang="pt-PT">
      <body>
        <ImpersonationBanner />
        {children}
      </body>
    </html>
  )
}
