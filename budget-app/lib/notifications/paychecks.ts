const MIN_PAYCHECK_AMOUNT = 500
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

interface PaycheckCandidate {
  amount: number // Plaid convention: money in is negative
  date: string
  pending: boolean
  excluded: boolean
}

// Excluded covers transfers and card payments, which are money in on the card
// but not pay. The age limit keeps a newly connected account's history from
// being announced, and pending deposits wait until they post so each is
// announced once (Plaid gives the posted version a new id).
export function isNewPaycheck(tx: PaycheckCandidate, now = Date.now()): boolean {
  return (
    !tx.excluded &&
    !tx.pending &&
    tx.amount <= -MIN_PAYCHECK_AMOUNT &&
    now - new Date(tx.date).getTime() <= MAX_AGE_MS
  )
}
