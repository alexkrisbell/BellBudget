import { describe, expect, it } from 'vitest'
import { isExpiredSchwabLogin, isSchwabLoginExpiringSoon } from './expiry'

const now = Date.parse('2026-12-26T12:00:00Z')

describe('isSchwabLoginExpiringSoon', () => {
  it('is false early in the 7-day window', () => {
    expect(isSchwabLoginExpiringSoon('2027-01-02T12:00:00Z', now)).toBe(false)
  })
  it('is true within two days of expiry', () => {
    expect(isSchwabLoginExpiringSoon('2026-12-28T11:00:00Z', now)).toBe(true)
  })
  it('is true once expired', () => {
    expect(isSchwabLoginExpiringSoon('2026-12-25T12:00:00Z', now)).toBe(true)
  })
})

describe('isExpiredSchwabLogin', () => {
  it('recognizes the nested invalid_grant Schwab returns for an expired login', () => {
    const body = '{"error":"unsupported_token_type","error_description":"400 Bad Request: \\"{\\"error_description\\":\\"Refresh token is invalid, expired or revoked\\",\\"error\\":\\"invalid_grant\\"}\\""}'
    expect(isExpiredSchwabLogin(body)).toBe(true)
  })
  it('does not treat other failures as an expired login', () => {
    expect(isExpiredSchwabLogin('{"error":"invalid_client"}')).toBe(false)
    expect(isExpiredSchwabLogin('Service Unavailable')).toBe(false)
  })
})
