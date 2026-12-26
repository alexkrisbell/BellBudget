import type { createAdminClient } from '@/lib/supabase/server'
import type { SchwabTokenResponse } from './oauth'

type AdminClient = ReturnType<typeof createAdminClient>

interface TokenVaultIds {
  access_token_vault_id: string
  refresh_token_vault_id: string
}

// supabase.rpc() resolves with { error } instead of throwing, so an unchecked
// call makes a failed save look like a successful reconnect.
export async function updateSchwabTokens(
  admin: AdminClient,
  ids: TokenVaultIds,
  tokens: SchwabTokenResponse
): Promise<void> {
  const { error: refreshError } = await admin.rpc('vault_update_schwab_token', {
    p_secret_id: ids.refresh_token_vault_id,
    p_token: tokens.refresh_token,
  })
  if (refreshError) throw new Error(`Failed to save Schwab refresh token: ${refreshError.message}`)

  const { error: accessError } = await admin.rpc('vault_update_schwab_token', {
    p_secret_id: ids.access_token_vault_id,
    p_token: tokens.access_token,
  })
  if (accessError) throw new Error(`Failed to save Schwab access token: ${accessError.message}`)
}
