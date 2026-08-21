import { describe, expect, it } from 'vitest'
import { formatZones } from './zones'

describe('nomes de zona em texto corrido', () => {
  it('junta com virgulas e um "e" final', () => {
    expect(formatZones([])).toBe('')
    expect(formatZones(['Lisboa'])).toBe('Lisboa')
    expect(formatZones(['Lisboa', 'Porto'])).toBe('Lisboa e Porto')
    expect(formatZones(['Lisboa', 'Porto', 'Braga'])).toBe('Lisboa, Porto e Braga')
  })
})
