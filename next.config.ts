import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  experimental: { typedRoutes: true },
  // O perfil publico e uma landing page indexavel (doc 11, R-06): nunca bloquear indexacao aqui.
  poweredByHeader: false,
}

export default config
