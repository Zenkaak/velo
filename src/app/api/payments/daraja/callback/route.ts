import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

type CallbackItem = { Name?: string; Value?: string | number };
type StkCallback = {
  MerchantRequestID?: string;
  CheckoutRequestID?: string;
  ResultCode?: number;
  ResultDesc?: string;
  CallbackMetadata?: { Item?: CallbackItem[] };
};

function itemValue(items: CallbackItem[], name: string) {
  return items.find((item) => item.Name === name)?.Value;
}

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('Daraja callback received while Supabase service is unavailable');
    return NextResponse.json({ error: 'Callback processor unavailable.' }, { status: 503 });
  }

  let payload: {
    Body?: { stkCallback?: StkCallback };
  };
  try { payload = await request.json(); } catch {
    return NextResponse.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }

  const callback = payload.Body?.stkCallback;
  const checkoutRequestId = String(callback?.CheckoutRequestID || '');
  if (!checkoutRequestId) return NextResponse.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: rows, error: lookupError } = await admin.rpc('get_velo_daraja_payment_intent', {
    p_checkout_request_id: checkoutRequestId,
  });
  const intent = Array.isArray(rows) ? rows[0] : null;

  if (lookupError) {
    console.error('Daraja payment lookup failed', lookupError.message);
    return NextResponse.json({ error: 'Payment lookup temporarily unavailable.' }, { status: 503 });
  }
  if (!intent) return NextResponse.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  if (Number(callback?.ResultCode) !== 0) {
    await admin.rpc('mark_velo_daraja_payment_failed', {
      p_checkout_request_id: checkoutRequestId,
    });
    return NextResponse.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }

  const items = callback?.CallbackMetadata?.Item || [];
  const amount = Number(itemValue(items, 'Amount'));
  const receipt = String(itemValue(items, 'MpesaReceiptNumber') || '');
  const phone = String(itemValue(items, 'PhoneNumber') || '');

  const expectedPhone = String(intent.customer_phone || '');
  const normalizedPhone = phone.replace(/\D/g, '');
  const validPhone = !normalizedPhone || normalizedPhone === expectedPhone;
  const validAmount = Number.isFinite(amount) && amount === Math.round(Number(intent.amount_minor) / 100);

  if (!receipt || !validAmount || !validPhone) {
    console.error('Daraja callback validation mismatch', {
      checkoutRequestId,
      amountMatches: validAmount,
      phoneMatches: validPhone,
      receiptPresent: Boolean(receipt),
    });
    return NextResponse.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }

  const { data: settled, error: settlementError } = await admin.rpc('settle_velo_daraja_payment', {
    p_checkout_request_id: checkoutRequestId,
    p_receipt_number: receipt,
  });
  if (settlementError || settled !== true) {
    console.error('Daraja payment settlement failed', settlementError?.message || 'not_settleable');
  }

  return NextResponse.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}
