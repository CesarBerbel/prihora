/**
 * Nomes de zona em texto corrido.
 *
 * Vive fora do layout porque um ficheiro de layout so pode exportar o componente e os
 * metadados — qualquer outro export faz o Next recusar a rota.
 */

/** "Lisboa", "Lisboa e Porto", "Lisboa, Porto e Braga". */
export function formatZones(zones: string[]): string {
  if (zones.length <= 1) return zones[0] ?? ''
  return `${zones.slice(0, -1).join(', ')} e ${zones[zones.length - 1]}`
}
