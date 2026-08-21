'use server'

import { db } from '@/db/client'
import { reverseGeocode } from '@/server/geo/geocode'

/**
 * Como se chama o sitio onde estou?
 *
 * Chamada uma unica vez, depois de a pessoa tocar em "Perto de mim" e o navegador
 * conceder a permissao — nunca a cada busca. O resultado preenche o campo da localidade
 * para que se veja onde se esta e se possa corrigir.
 *
 * Devolve `null` sem drama se o servico de mapas nao responder: as coordenadas ja chegam
 * para ordenar por distancia, e um campo vazio e melhor do que um nome errado.
 */
export async function localityFor(lat: number, lng: number): Promise<string | null> {
  // A pagina e publica: valida-se aqui, e nao se confia no que o formulario enviou.
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null

  const found = await reverseGeocode(db(), { lat, lng })
  return found?.locality ?? null
}
