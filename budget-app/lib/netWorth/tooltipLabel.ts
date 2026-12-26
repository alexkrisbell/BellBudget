import type { ReactNode } from 'react'
import { formatShortDate } from '@/lib/utils'

// "Nov 5 (Schwab as of Oct 1)" on days that reuse an older investment balance.
export function netWorthTooltipLabel(
  label: ReactNode,
  payload: ReadonlyArray<{ payload?: { investmentsAsOf?: string } }>
): ReactNode {
  const asOf = payload[0]?.payload?.investmentsAsOf
  return asOf ? `${label} (Schwab as of ${formatShortDate(asOf)})` : label
}
