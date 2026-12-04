import { NextRequest, NextResponse } from 'next/server';
import { homeSignInPath, localLoginDestination } from '@/lib/auth/login';
import { publicRedirect } from '@/lib/auth/origin';

export function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const callbackUrl = localLoginDestination(searchParams.get('callbackUrl') ?? undefined);
  const target = homeSignInPath(callbackUrl, searchParams.get('error') === 'auth_failed');
  return NextResponse.redirect(publicRedirect(target, request.url));
}
