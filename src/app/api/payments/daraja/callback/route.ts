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


async function verifyDarajaPayment(checkoutRequestId: string) {
  const consumerKey = process.env.DARAJA_CONSUMER_KEY || '';
  const consumerSecret = process.env.DARAJA_CONSUMER_SECRET || '';
  const passkey = process.env.DARAJA_PASSKEY || '';
  const shortcode = process.env.DARAJA_BUSINESS_SHORTCODE || '';
  const environment = process.env.DARAJA_ENVIRONMENT === 'sandbox' ? 'sandbox' : 'production';
  const baseUrl = environment === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
  if (!consumerKey || !consumerSecret || !passkey || !shortcode) throw new Error('Daraja verification is not configured');

  const basic = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const auth = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${basic}` }, cache: 'no-store', signal: AbortSignal.timeout(12000),
  });
  const authBody = await auth.json().catch(() => ({}));
  if (!auth.ok || !authBody.access_token) throw new Error('Daraja verification authentication failed');

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const timestamp = `${date.year}${date.month}${date.day}${date.hour}${date.minute}${date.second}`;
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');

  const response = await fetch(`${baseUrl}/mpesa/stkpushquery/v1/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authBody.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: shortcode, Password: password, Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId,
    }),
    cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || String(result.ResponseCode) !== '0' || String(result.ResultCode) !== '0') {
    throw new Error('Daraja transaction query did not confirm payment');
  }
  return true;
}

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
    await admin.rpc('record_velo_daraja_payment_failure', {
      p_checkout_request_id: checkoutRequestId,
      p_result_code: Number(callback?.ResultCode ?? -1),
      p_result_description: String(callback?.ResultDesc || 'Safaricom reported that the payment was not completed.').slice(0, 500),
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

  try {
    await verifyDarajaPayment(checkoutRequestId);
  } catch (error) {
    console.error('Daraja verification pending', error instanceof Error ? error.message : 'unknown_error');
    return NextResponse.json({ error: 'Payment verification is temporarily unavailable.' }, { status: 503 });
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
