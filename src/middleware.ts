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

function hasSupabaseSessionCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some(cookie => cookie.name.startsWith('sb-') && cookie.name.includes('auth-token') && Boolean(cookie.value));
}

function buildLoginRedirect(request: NextRequest) {
  const loginUrl = new URL('/auth', request.url);
  const nextPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  if (nextPath && nextPath !== '/discover') {
    loginUrl.searchParams.set('next', nextPath);
  }
  return NextResponse.redirect(loginUrl);
}

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return NextResponse.next();
  }

  const protectedPath = isProtectedPath(request.nextUrl.pathname);

  // Instant 0ms redirect when visitor has no Supabase auth cookie at all
  if (protectedPath && !hasSupabaseSessionCookie(request)) {
    return buildLoginRedirect(request);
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

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const authResult = await Promise.race([
      supabase.auth.getUser(),
      new Promise<{ data: { user: null }; error: { status: number } }>(resolve => {
        timeoutId = setTimeout(
          () => resolve({ data: { user: null }, error: { status: 504 } }),
          2500
        );
      }),
    ]);

    const {
      data: { user },
      error,
    } = authResult;

    if (protectedPath) {
      const isTransientError = Boolean(error && typeof error.status === 'number' && error.status >= 500);
      if (!user && !isTransientError) {
        return buildLoginRedirect(request);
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
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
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
