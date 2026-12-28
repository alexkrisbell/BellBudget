import type { createAdminClient } from '@/lib/supabase/server'

type AdminClient = ReturnType<typeof createAdminClient>

interface AccountIdentity {
  type: string
  subtype?: string | null
  mask?: string | null
}

// Plaid gives every connection its own account ids, so the same real account
// connected by two people looks unrelated. Within one bank, kind + last digits
// is what identifies it. Without digits, never guess.
export function isSameAccount(a: AccountIdentity, b: AccountIdentity): boolean {
  return !!a.mask && a.mask === b.mask && a.type === b.type && (a.subtype ?? null) === (b.subtype ?? null)
}

async function fetchBankAccounts(admin: AdminClient, householdId: string, institutionId: string) {
  const { data: items, error: itemsError } = await admin
    .from('plaid_items')
    .select('id, status')
    .eq('household_id', householdId)
    .eq('institution_id', institutionId)
  if (itemsError) throw new Error(`Failed to load connections: ${itemsError.message}`)

  const statusById = new Map((items ?? []).map((i) => [i.id, i.status]))
  if (statusById.size === 0) return []

  const { data, error } = await admin
    .from('accounts')
    .select('id, plaid_item_id, type, subtype, mask')
    .in('plaid_item_id', [...statusById.keys()])
  if (error) throw new Error(`Failed to load accounts: ${error.message}`)

  return (data ?? []).map((a) => ({ ...a, connected: statusById.get(a.plaid_item_id) !== 'inactive' }))
}

// Splits accounts being connected into new ones and ones the household already has.
export async function findAlreadyConnected<T extends AccountIdentity>(
  admin: AdminClient,
  householdId: string,
  institutionId: string,
  incoming: T[]
): Promise<{ fresh: T[]; duplicates: T[] }> {
  const existing = (await fetchBankAccounts(admin, householdId, institutionId)).filter((a) => a.connected)
  const duplicates = incoming.filter((acc) => existing.some((e) => isSameAccount(acc, e)))
  return { fresh: incoming.filter((acc) => !duplicates.includes(acc)), duplicates }
}

// Disconnecting a bank keeps its transactions. If it's connected again, Plaid
// re-sends that history under new ids, so hide the old copies it overlaps.
// Anything older than the new connection's history stays counted.
export async function hideReplacedHistory(
  admin: AdminClient,
  householdId: string,
  institutionId: string,
  itemId: string
): Promise<void> {
  const accounts = await fetchBankAccounts(admin, householdId, institutionId)

  for (const current of accounts.filter((a) => a.plaid_item_id === itemId)) {
    const replaced = accounts.filter((a) => !a.connected && isSameAccount(a, current)).map((a) => a.id)
    if (replaced.length === 0) continue

    const { data: oldest } = await admin
      .from('transactions')
      .select('date')
      .eq('account_id', current.id)
      .order('date', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (!oldest) continue

    const { error } = await admin
      .from('transactions')
      .update({ excluded: true, updated_at: new Date().toISOString() })
      .in('account_id', replaced)
      .eq('excluded', false)
      .gte('date', oldest.date)
    if (error) throw new Error(`Failed to hide replaced transactions: ${error.message}`)
  }
}
