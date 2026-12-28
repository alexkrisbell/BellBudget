import { describe, expect, it } from 'vitest'
import { isSameAccount } from './duplicates'

const checking = { type: 'depository', subtype: 'checking', mask: '1234' }

describe('isSameAccount', () => {
  it('matches the same kind of account with the same digits', () => {
    expect(isSameAccount(checking, { ...checking })).toBe(true)
  })
  it('does not match different digits or a different kind', () => {
    expect(isSameAccount(checking, { ...checking, mask: '9999' })).toBe(false)
    expect(isSameAccount(checking, { ...checking, subtype: 'savings' })).toBe(false)
    expect(isSameAccount(checking, { type: 'credit', subtype: 'credit card', mask: '1234' })).toBe(false)
  })
  it('never guesses when digits are missing', () => {
    expect(isSameAccount({ ...checking, mask: null }, { ...checking, mask: null })).toBe(false)
    expect(isSameAccount({ ...checking, mask: '' }, { ...checking, mask: '' })).toBe(false)
  })
})
