import type { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/supabase/fetchAllRows'
import { monthRange, trailingMonths } from '@/lib/dateRange'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

// Credit cards and loans are debts — their balance subtracts from net worth.
// Everything else (checking, savings, investment, and Plaid's catch-all
// "other") is treated as an asset.
const LIABILITY_TYPES = new Set(['credit', 'loan'])

interface SnapshotAccount {
  type: string
}

export interface NetWorthRawData {
  snapshots: Array<{
    date: string
    balance: number
    account: SnapshotAccount | SnapshotAccount[] | null
  }>
  // Investment account balances (Schwab) — always an asset, never a
  // liability, so no account "type" is needed alongside these.
  investmentSnapshots?: Array<{
    date: string
    balance: number
    account?: { is_active: boolean } | { is_active: boolean }[] | null
  }>
  // Investment snapshots from before this date are only here to carry forward;
  // they don't get points of their own.
  startDate?: string
}

interface FetchNetWorthRawDataArgs {
  supabase: SupabaseServerClient
  householdId: string
  monthsBack: number
}

export async function fetchNetWorthRawData({
  supabase,
  householdId,
  monthsBack,
}: FetchNetWorthRawDataArgs): Promise<NetWorthRawData> {
  const months = trailingMonths(monthsBack)
  const { start } = monthRange(months[0].month, months[0].year)

  const [snapshots, investmentSnapshots] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from('account_balance_snapshots')
        .select('date, balance, account:accounts(type)')
        .eq('household_id', householdId)
        .gte('date', start)
        .order('date', { ascending: true })
        .order('id')
        .range(from, to)
    ),
    fetchAllRows((from, to) =>
      supabase
        .from('investment_account_balance_snapshots')
        // No start cutoff: the last sync may predate the window, and its
        // balance still has to carry into it.
        .select('date, balance, account:investment_accounts(is_active)')
        .eq('household_id', householdId)
        .order('date', { ascending: true })
        .order('id')
        .range(from, to)
    ),
  ])

  return { snapshots, investmentSnapshots, startDate: start }
}

export interface NetWorthPoint {
  date: string
  netWorth: number
  // Set when investments didn't sync that day, so an earlier balance is used.
  investmentsAsOf?: string
}

export interface NetWorthData {
  points: NetWorthPoint[]
  current: number | null
  changeAmount: number | null
  investmentsAsOf: string | null
}

function resolveAccountType(account: SnapshotAccount | SnapshotAccount[] | null): string | null {
  const a = Array.isArray(account) ? account[0] : account
  return a ? a.type : null
}

export function computeNetWorthData(raw: NetWorthRawData): NetWorthData {
  const byDate = new Map<string, number>()
  for (const snap of raw.snapshots) {
    const type = resolveAccountType(snap.account)
    const signed = type && LIABILITY_TYPES.has(type) ? -snap.balance : snap.balance
    byDate.set(snap.date, (byDate.get(snap.date) ?? 0) + signed)
  }

  // Every sync writes all investment accounts at once, so a day's rows are the
  // full investment total. Days without a sync (Schwab's login lapses weekly)
  // reuse the last total — otherwise that money vanishes from net worth.
  const syncs = new Map<string, { total: number; active: boolean }>()
  for (const snap of raw.investmentSnapshots ?? []) {
    const account = Array.isArray(snap.account) ? snap.account[0] : snap.account
    const sync = syncs.get(snap.date) ?? { total: 0, active: false }
    sync.total += snap.balance
    sync.active ||= account?.is_active ?? true
    syncs.set(snap.date, sync)
    if (!raw.startDate || snap.date >= raw.startDate) byDate.set(snap.date, byDate.get(snap.date) ?? 0)
  }
  const syncDates = [...syncs.keys()].sort()
  const lastSyncDate = syncDates.at(-1)

  let next = 0
  const points: NetWorthPoint[] = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bankTotal]) => {
      while (next < syncDates.length && syncDates[next] <= date) next++
      const syncDate = syncDates[next - 1]
      if (!syncDate) return { date, netWorth: bankTotal }

      const sync = syncs.get(syncDate)!
      // After a deliberate disconnect, stop counting it from the last sync on.
      if (syncDate === lastSyncDate && syncDate !== date && !sync.active) return { date, netWorth: bankTotal }

      const point: NetWorthPoint = { date, netWorth: bankTotal + sync.total }
      if (syncDate !== date) point.investmentsAsOf = syncDate
      return point
    })

  const current = points.length > 0 ? points[points.length - 1].netWorth : null
  const changeAmount = points.length > 1 ? points[points.length - 1].netWorth - points[0].netWorth : null

  const investmentsAsOf = points.at(-1)?.investmentsAsOf ?? null

  return { points, current, changeAmount, investmentsAsOf }
}
