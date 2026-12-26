import { describe, expect, it } from 'vitest'
import { fetchAllRows } from './fetchAllRows'

function table(size: number) {
  const rows = Array.from({ length: size }, (_, i) => i)
  return async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null })
}

describe('fetchAllRows', () => {
  it.each([0, 14, 1000, 1051, 2000, 2500])('returns every row exactly once for %i rows', async (size) => {
    const rows = await fetchAllRows(table(size))
    expect(rows).toEqual(Array.from({ length: size }, (_, i) => i))
  })

  it('throws instead of returning a partial result', async () => {
    const failing = async (from: number, to: number) =>
      from === 0 ? table(1500)(from, to) : { data: null, error: { message: 'timeout' } }
    await expect(fetchAllRows(failing)).rejects.toThrow('timeout')
  })
})
