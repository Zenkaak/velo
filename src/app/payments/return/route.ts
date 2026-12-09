import { NextRequest, NextResponse } from 'next/server';

export function GET(request: NextRequest) {
  // The redirect is informational only. The verified webhook/status route is
  // the sole authority that activates membership or paid features.
  const destination = new URL('/profile', request.url);
  destination.searchParams.set('payment', 'processing');
  const rawRef = request.nextUrl.searchParams.get('reference') || request.nextUrl.searchParams.get('trxref') || '';
  if (/^VELO_(?:[a-f0-9]{32}|(?:SUPER|BOOST|IMPRESSION|BUNDLE)_[a-f0-9]{32})$/i.test(rawRef)) {
    destination.searchParams.set('reference', rawRef);
  }
  return NextResponse.redirect(destination, 303);
}
