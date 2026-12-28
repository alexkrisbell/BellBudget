import { after } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { plaidClient } from '@/lib/plaid/client'
import { syncTransactions } from '@/lib/plaid/sync'
import { assertCanConnectNewAccount, ConnectionLimitError } from '@/lib/plaid/limits'
import { findAlreadyConnected } from '@/lib/plaid/duplicates'
import { updateAccountBalances } from '@/lib/plaid/balances'

interface ExchangeTokenBody {
  public_token: string
  institution_id: string
  institution_name: string
  accounts: Array<{
    id: string // plaid account id
    name: string
    official_name?: string | null
    type: string
    subtype?: string | null
    mask?: string | null
    balances?: { current?: number | null; available?: number | null }
  }>
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Fetch household
  const { data: member } = await supabase
    .from('household_members')
    .select('household_id')
    .eq('user_id', user.id)
    .single()

  if (!member) {
    return Response.json({ error: 'No household found.' }, { status: 400 })
  }

  const body: ExchangeTokenBody = await request.json()
  const { public_token, institution_id, institution_name, accounts } = body

  if (!public_token || !institution_id || !institution_name) {
    return Response.json({ error: 'Missing required fields.' }, { status: 400 })
  }

  try {
    const admin = createAdminClient()

    // Connecting via this endpoint always means a fresh institution connection
    // (reconnecting an existing, expired item goes through the separate
    // update-mode flow in create-link-token instead), so it's safe to gate here.
    await assertCanConnectNewAccount(admin, member.household_id)

    // e.g. both spouses connecting the same joint account, which would count
    // every transaction twice.
    const { fresh, duplicates } = await findAlreadyConnected(
      admin,
      member.household_id,
      institution_id,
      accounts
    )
    if (accounts.length > 0 && fresh.length === 0) {
      return Response.json(
        { error: `These ${institution_name} accounts are already connected in your household, so there's nothing to add.` },
        { status: 409 }
      )
    }

    // Exchange public token for access token
    const exchangeResponse = await plaidClient.itemPublicTokenExchange({
      public_token,
    })
    const { access_token, item_id } = exchangeResponse.data

    // Check if this exact Plaid item is already stored (e.g. duplicate click).
    // Dedup on plaid_item_id (not institution_id) so that two household members
    // can each connect their own accounts at the same bank.
    const { data: existingItem } = await admin
      .from('plaid_items')
      .select('id, access_token_vault_id')
      .eq('household_id', member.household_id)
      .eq('plaid_item_id', item_id)
      .neq('status', 'inactive')
      .maybeSingle()

    let plaidItemId: string

    if (existingItem) {
      // Update the vault with the new access token (handles re-auth and accidental re-connects)
      const { error: vaultError } = await admin.rpc('vault_update_plaid_token', {
        p_secret_id: existingItem.access_token_vault_id,
        p_access_token: access_token,
      })
      if (vaultError) {
        console.error('Vault update error:', vaultError)
        return Response.json({ error: 'Failed to securely store access token.' }, { status: 500 })
      }

      await admin
        .from('plaid_items')
        .update({
          plaid_item_id: item_id,
          institution_name,
          status: 'active',
          cursor: null,
          connected_by_user_id: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingItem.id)

      const accountRows = fresh.map((acc) => ({
        household_id: member.household_id,
        plaid_item_id: existingItem.id,
        plaid_account_id: acc.id,
        name: acc.name,
        official_name: acc.official_name ?? null,
        type: acc.type,
        subtype: acc.subtype ?? null,
        mask: acc.mask ?? null,
        is_active: true,
      }))

      await admin
        .from('accounts')
        .upsert(accountRows, { onConflict: 'plaid_account_id', ignoreDuplicates: false })

      plaidItemId = existingItem.id
    } else {
      // First time connecting this institution — store token and create new plaid_item
      const { data: vaultId, error: vaultError } = await admin.rpc('vault_store_plaid_token', {
        p_access_token: access_token,
        p_item_id: item_id,
      })

      if (vaultError || !vaultId) {
        console.error('Vault error:', vaultError)
        return Response.json({ error: 'Failed to securely store access token.' }, { status: 500 })
      }

      const { data: plaidItem, error: itemError } = await admin
        .from('plaid_items')
        .insert({
          household_id: member.household_id,
          plaid_item_id: item_id,
          access_token_vault_id: vaultId,
          institution_id,
          institution_name,
          status: 'active',
          connected_by_user_id: user.id,
        })
        .select()
        .single()

      if (itemError || !plaidItem) {
        console.error('plaid_item insert error:', itemError)
        return Response.json({ error: 'Failed to save account connection.' }, { status: 500 })
      }

      const accountRows = fresh.map((acc) => ({
        household_id: member.household_id,
        plaid_item_id: plaidItem.id,
        plaid_account_id: acc.id,
        name: acc.name,
        official_name: acc.official_name ?? null,
        type: acc.type,
        subtype: acc.subtype ?? null,
        mask: acc.mask ?? null,
        is_active: true,
      }))

      const { error: accError } = await admin
        .from('accounts')
        .upsert(accountRows, { onConflict: 'plaid_account_id', ignoreDuplicates: false })

      if (accError) {
        console.error('accounts upsert error:', accError)
      }

      plaidItemId = plaidItem.id
    }

    // Fetch real balances immediately (Plaid Link metadata doesn't include them)
    try {
      await updateAccountBalances(admin, member.household_id, access_token)
    } catch (err) {
      // Non-critical — balances will refresh on next sync
      console.error('Initial balance fetch failed:', err)
    }

    // after() keeps the function alive until the first sync finishes
    after(() =>
      syncTransactions(plaidItemId).catch((err) =>
        console.error('Sync failed for item', plaidItemId, err)
      )
    )

    return Response.json(
      { plaid_item_id: plaidItemId, already_connected: duplicates.map((acc) => acc.name) },
      { status: existingItem ? 200 : 201 }
    )
  } catch (err) {
    if (err instanceof ConnectionLimitError) {
      return Response.json({ error: err.message }, { status: 429 })
    }
    console.error('Exchange token error:', err)
    return Response.json({ error: 'Failed to connect account.' }, { status: 500 })
  }
}
