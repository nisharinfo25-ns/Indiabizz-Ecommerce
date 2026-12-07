import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';

const SELLER_HOST_CONFIG = (process.env.NEXT_PUBLIC_SELLER_DOMAIN || 'seller.indiabizz.in').toLowerCase();

function isSellerHost(hostHeader: string | null): boolean {
  const surface = process.env.APP_SURFACE || 'all';
  if (surface === 'seller') return true;
  if (surface === 'customer') return false;
  if (!hostHeader) return false;
  const host = hostHeader.split(':')[0]?.toLowerCase() ?? '';
  return host === SELLER_HOST_CONFIG || host.startsWith('seller.');
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static assets
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/brand') ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/api')
  ) {
    return NextResponse.next();
  }

  const host = request.headers.get('host');
  const sellerHost = isSellerHost(host);
  const surface = process.env.APP_SURFACE || 'all';

  // Strict customer/seller hostname isolation:
  // On customer production domain or APP_SURFACE=customer, block /seller paths completely.
  if (!sellerHost && pathname.startsWith('/seller')) {
    const allowLocalPreview =
      surface === 'all' &&
      (host?.startsWith('localhost') || host?.startsWith('127.0.0.1'));
    if (!allowLocalPreview) {
      return NextResponse.rewrite(new URL('/not-found', request.url));
    }
  }

  // Refresh Supabase SSR session cookie
  let response = NextResponse.next({ request });
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseAnonKey && !supabaseUrl.includes('your-project-ref')) {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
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

  // Hostname-based rewrite for seller subdomain (e.g. seller.indiabizz.in/dashboard -> /seller/dashboard)
  if (sellerHost && !pathname.startsWith('/seller')) {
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
