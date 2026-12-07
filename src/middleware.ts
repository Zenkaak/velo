import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';

const PROTECTED_PREFIXES = [
  '/discover',
  '/matches',
  '/messages',
  '/notifications',
  '/profile',
  '/dashboard',
  '/admin',
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (isProtectedPath(request.nextUrl.pathname)) {
      const isTransientError = Boolean(error && typeof error.status === 'number' && error.status >= 500);
      if (!user && !isTransientError) {
        const loginUrl = new URL('/auth', request.url);
        const nextPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
        if (nextPath && nextPath !== '/discover') {
          loginUrl.searchParams.set('next', nextPath);
        }
        return NextResponse.redirect(loginUrl);
      }
      if (
        user &&
        (request.nextUrl.pathname === '/admin' || request.nextUrl.pathname.startsWith('/admin/')) &&
        user.app_metadata?.role !== 'admin'
      ) {
        return NextResponse.redirect(new URL('/discover', request.url));
      }
    }
  } catch {
    // Allow client guard to handle transient auth lookup errors cleanly
  }

  return response;
}

export const config = {
  matcher: [
    '/discover/:path*',
    '/matches/:path*',
    '/messages/:path*',
    '/notifications/:path*',
    '/profile/:path*',
    '/dashboard/:path*',
    '/admin/:path*',
  ],
};
