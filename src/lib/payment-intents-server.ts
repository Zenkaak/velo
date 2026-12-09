import type { SupabaseClient } from '@supabase/supabase-js';

export type IntentRpcError = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
};

export function isMissingRpcSignatureError(error: IntentRpcError | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    /could not find the function/i.test(msg) ||
    /function .* does not exist/i.test(msg)
  );
}

export function formatIntentRpcError(
  error: IntentRpcError | null | undefined,
  opts: {
    provider: 'mpesa_daraja' | 'paystack';
    tier: string;
    durationDays?: number;
  }
): { status: number; message: string } {
  const code = String(error?.code || '');
  const msg = String(error?.message || '');

  if (isMissingRpcSignatureError(error)) {
    return {
      status: 503,
      message:
        'This VELO pass or add-on needs the latest database migration. Choose 1 Week or 1 Month to continue, or push the latest SQL migration.',
    };
  }

  if (
    /invalid velo.*payment intent/i.test(msg) ||
    code === '23514' ||
    /check constraint/i.test(msg) ||
    /payment_intents_duration_days_check/i.test(msg) ||
    /payment_intents_tier_check/i.test(msg)
  ) {
    if (opts.durationDays === 1 || opts.durationDays === 3) {
      return {
        status: 409,
        message:
          '24h and Weekend Passes require the latest database migration. Select 1 Week or 1 Month below to pay now.',
      };
    }
    if (opts.tier === 'first_impressions' || opts.tier === 'weekend_bundle' || opts.tier === 'call_credits') {
      return {
        status: 409,
        message:
          'This add-on requires the latest database migration before checkout.',
      };
    }
    return {
      status: 400,
      message:
        opts.provider === 'mpesa_daraja'
          ? 'Could not validate M-Pesa payment details. Check your phone number and selected plan.'
          : 'Could not validate checkout details. Refresh the page and try again.',
    };
  }

  return {
    status: 500,
    message:
      opts.provider === 'mpesa_daraja'
        ? 'Could not start M-Pesa checkout. Please try again.'
        : 'Could not start checkout. Please try again.',
  };
}

async function syncFallbackAmountMinor(
  admin: SupabaseClient,
  reference: string,
  requestedAmountMinor: number
): Promise<number> {
  const { data } = await admin.rpc('get_velo_payment_intent', { p_reference: reference });
  const row = Array.isArray(data) ? data[0] : null;
  const dbAmount = Number(row?.amount_minor);
  return Number.isFinite(dbAmount) && dbAmount > 0 ? dbAmount : requestedAmountMinor;
}

export async function createMembershipIntentWithFallback(
  admin: SupabaseClient,
  params: {
    userId: string;
    reference: string;
    provider: 'paystack' | 'mpesa_daraja';
    tier: string;
    amountMinor: number;
    durationDays: number;
    customerPhone?: string;
    pppTier?: string;
    autoRenew?: boolean;
  }
): Promise<{ error: IntentRpcError | null }> {
  if (params.provider === 'mpesa_daraja') {
    const { error } = await admin.rpc('create_velo_daraja_payment_intent', {
      p_user_id: params.userId,
      p_reference: params.reference,
      p_tier: params.tier,
      p_amount_minor: params.amountMinor,
      p_duration_days: params.durationDays,
      p_customer_phone: params.customerPhone || '',
    });
    return { error };
  }

  const v6Result = await admin.rpc('create_velo_payment_intent', {
    p_user_id: params.userId,
    p_reference: params.reference,
    p_tier: params.tier,
    p_amount_minor: params.amountMinor,
    p_duration_days: params.durationDays,
    p_ppp_tier: params.pppTier || 'standard',
    p_auto_renew: Boolean(params.autoRenew),
  });
  if (!v6Result.error || !isMissingRpcSignatureError(v6Result.error)) {
    return { error: v6Result.error };
  }

  // Fallback for live DBs still on the v5 5-argument create_velo_payment_intent signature.
  const v5Result = await admin.rpc('create_velo_payment_intent', {
    p_user_id: params.userId,
    p_reference: params.reference,
    p_tier: params.tier,
    p_amount_minor: params.amountMinor,
    p_duration_days: params.durationDays,
  });
  return { error: v5Result.error };
}

export async function createBoostIntentWithFallback(
  admin: SupabaseClient,
  params: {
    userId: string;
    reference: string;
    provider: 'paystack' | 'mpesa_daraja';
    customerPhone?: string | null;
    boostCount: number;
    amountMinor: number;
    pppTier?: string;
  }
): Promise<{ error: IntentRpcError | null; effectiveAmountMinor: number }> {
  const v6Result = await admin.rpc('create_velo_boost_payment_intent', {
    p_user_id: params.userId,
    p_reference: params.reference,
    p_provider: params.provider,
    p_customer_phone: params.customerPhone ?? null,
    p_boost_count: params.boostCount,
    p_amount_minor: params.amountMinor,
    p_ppp_tier: params.pppTier || 'standard',
  });
  if (!v6Result.error) {
    return { error: null, effectiveAmountMinor: params.amountMinor };
  }
  if (!isMissingRpcSignatureError(v6Result.error)) {
    return { error: v6Result.error, effectiveAmountMinor: params.amountMinor };
  }

  const v5Result = await admin.rpc('create_velo_boost_payment_intent', {
    p_user_id: params.userId,
    p_reference: params.reference,
    p_provider: params.provider,
    p_customer_phone: params.customerPhone ?? null,
    p_boost_count: params.boostCount,
  });
  if (v5Result.error) {
    return { error: v5Result.error, effectiveAmountMinor: params.amountMinor };
  }
  const syncedAmount = await syncFallbackAmountMinor(admin, params.reference, params.amountMinor);
  return { error: null, effectiveAmountMinor: syncedAmount };
}

export async function createSuperLikeIntentWithFallback(
  admin: SupabaseClient,
  params: {
    userId: string;
    reference: string;
    provider: 'paystack' | 'mpesa_daraja';
    customerPhone?: string | null;
    superLikesCount: number;
    amountMinor: number;
    pppTier?: string;
  }
): Promise<{ error: IntentRpcError | null; effectiveAmountMinor: number }> {
  const v6Result = await admin.rpc('create_velo_super_like_payment_intent', {
    p_user_id: params.userId,
    p_reference: params.reference,
    p_provider: params.provider,
    p_customer_phone: params.customerPhone ?? null,
    p_super_likes_count: params.superLikesCount,
    p_amount_minor: params.amountMinor,
    p_ppp_tier: params.pppTier || 'standard',
  });
  if (!v6Result.error) {
    return { error: null, effectiveAmountMinor: params.amountMinor };
  }
  if (!isMissingRpcSignatureError(v6Result.error)) {
    return { error: v6Result.error, effectiveAmountMinor: params.amountMinor };
  }

  const v5Result = await admin.rpc('create_velo_super_like_payment_intent', {
    p_user_id: params.userId,
    p_reference: params.reference,
    p_provider: params.provider,
    p_customer_phone: params.customerPhone ?? null,
    p_super_likes_count: params.superLikesCount,
  });
  if (v5Result.error) {
    return { error: v5Result.error, effectiveAmountMinor: params.amountMinor };
  }
  const syncedAmount = await syncFallbackAmountMinor(admin, params.reference, params.amountMinor);
  return { error: null, effectiveAmountMinor: syncedAmount };
}

export async function createAddonIntent(
  admin: SupabaseClient,
  params: {
    userId: string;
    reference: string;
    provider: 'paystack' | 'mpesa_daraja';
    tier: 'first_impressions' | 'weekend_bundle' | 'call_credits';
    count: number;
    customerPhone?: string | null;
    amountMinor: number;
    pppTier?: string;
  }
): Promise<{ error: IntentRpcError | null }> {
  const { error } = await admin.rpc('create_velo_addon_payment_intent', {
    p_user_id: params.userId,
    p_reference: params.reference,
    p_provider: params.provider,
    p_tier: params.tier,
    p_count: params.count,
    p_customer_phone: params.customerPhone ?? null,
    p_amount_minor: params.amountMinor,
    p_ppp_tier: params.pppTier || 'standard',
  });
  return { error };
}
