const PAGE_SIZE = 1000

interface Page<T> {
  data: T[] | null
  error: { message: string } | null
}

// Supabase silently caps a query at 1,000 rows, which turns into wrong totals
// once a household has enough history. Use this wherever rows are summed.
// The query must have a unique ordering (e.g. by id) so pages don't overlap.
// Throws on error: a partial result would be a confident-looking wrong number.
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T>>
): Promise<T[]> {
  const rows: T[] = []
  while (true) {
    const { data, error } = await fetchPage(rows.length, rows.length + PAGE_SIZE - 1)
    if (error) throw new Error(`Failed to load rows: ${error.message}`)
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}
