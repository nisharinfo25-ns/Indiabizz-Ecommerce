import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { readServerSupabaseEnv, SUPABASE_COOKIE_OPTIONS } from '@/lib/supabase/config';

function isSellerSubdomain(hostHeader: string | null): boolean {
  const surface = process.env.APP_SURFACE || 'all';
  if (surface === 'seller') return true;
  if (surface === 'customer') return false;
  if (!hostHeader) return false;
  const sellerDomain = process.env.NEXT_PUBLIC_SELLER_DOMAIN?.toLowerCase();
  const host = hostHeader.split(':')[0]?.toLowerCase() ?? '';
  return Boolean((sellerDomain && host === sellerDomain) || host.startsWith('seller.'));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/brand') ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/api')
  ) {
    return NextResponse.next();
  }

  const host = request.headers.get('host');
  const sellerSubdomain = isSellerSubdomain(host);
  const surface = process.env.APP_SURFACE || 'all';

  // If explicitly deployed as customer-only surface, hide /seller routes
  if (surface === 'customer' && pathname.startsWith('/seller')) {
    return NextResponse.rewrite(new URL('/not-found', request.url));
  }

  // Refresh Supabase SSR session cookie
  let response = NextResponse.next({ request });
  const { url: supabaseUrl, anonKey: supabaseAnonKey, isConfigured } = readServerSupabaseEnv();

  if (isConfigured) {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookieOptions: SUPABASE_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    });
    await supabase.auth.getUser();
  }

  // On standard Vercel URL (*.vercel.app) or localhost:
  // Customer routes stay at /..., and Seller Administration Portal is accessed at /seller/login & /seller/dashboard.
  // If an optional seller.* subdomain is ever used, rewrite /... -> /seller/... transparently.
  if (sellerSubdomain && !pathname.startsWith('/seller')) {
    const targetPath = pathname === '/' ? '/seller/dashboard' : `/seller${pathname}`;
    const url = request.nextUrl.clone();
    url.pathname = targetPath;
    return NextResponse.rewrite(url);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
