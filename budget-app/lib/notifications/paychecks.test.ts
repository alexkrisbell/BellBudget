import { describe, expect, it } from 'vitest'
import { isNewPaycheck } from './paychecks'

const now = Date.parse('2026-12-26T20:00:00Z')
const paycheck = { amount: -1706.84, date: '2026-12-23', pending: false, excluded: false }

describe('isNewPaycheck', () => {
  it('accepts a recent posted deposit', () => {
    expect(isNewPaycheck(paycheck, now)).toBe(true)
  })
  it('ignores credit card payments and transfers', () => {
    expect(isNewPaycheck({ ...paycheck, excluded: true }, now)).toBe(false)
  })
  it('ignores pending deposits', () => {
    expect(isNewPaycheck({ ...paycheck, pending: true }, now)).toBe(false)
  })
  it('ignores old deposits imported with a new account', () => {
    expect(isNewPaycheck({ ...paycheck, date: '2026-11-25' }, now)).toBe(false)
  })
  it('ignores spending and small deposits', () => {
    expect(isNewPaycheck({ ...paycheck, amount: 1706.84 }, now)).toBe(false)
    expect(isNewPaycheck({ ...paycheck, amount: -499.99 }, now)).toBe(false)
  })
})
