const DAY_MS = 24 * 60 * 60 * 1000

export const SCHWAB_LOGIN_LIFETIME_MS = 7 * DAY_MS

// Two days, so the once-daily cron always gets a chance to warn first.
const WARN_WITHIN_MS = 2 * DAY_MS

export function isSchwabLoginExpiringSoon(refreshTokenExpiresAt: string, now = Date.now()): boolean {
  return new Date(refreshTokenExpiresAt).getTime() - now <= WARN_WITHIN_MS
}

// Schwab wraps the real reason in a nested, escaped JSON string under a
// different top-level error code, so match on the text rather than parsing it.
export function isExpiredSchwabLogin(responseBody: string): boolean {
  return responseBody.includes('invalid_grant')
}
