import { NextRequest, NextResponse } from 'next/server';

export function GET(request: NextRequest) {
  // The redirect is informational only. The verified webhook is the sole
  // authority that activates membership or paid features.
  const destination = new URL('/dashboard?payment=processing', request.url);
  return NextResponse.redirect(destination, 303);
}
