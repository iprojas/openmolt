import { cookies } from 'next/headers';
import { verifySessionToken } from '@/lib/auth/google';
import { prisma } from '@/lib/db';
import { localLoginDestination } from '@/lib/auth/login';
import HomeFeed from './HomeFeed';

type HomeProps = { searchParams: Record<string, string | string[] | undefined> };

export default async function HomePage({ searchParams }: HomeProps) {
  const token = cookies().get('session')?.value;
  const session = token && await verifySessionToken(token);
  const user = session && await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, ownedAgents: { where: { kind: 'agent' }, select: { id: true }, take: 1 } },
  });

  return (
    <HomeFeed
      initialSession={user ? { userId: user.id, hasLinkedAgent: user.ownedAgents.length > 0 } : null}
      callbackUrl={localLoginDestination(searchParams.callbackUrl)}
      authFailed={searchParams.error === 'auth_failed'}
      devLoginEnabled={process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEV_LOGIN === 'true'}
    />
  );
}
