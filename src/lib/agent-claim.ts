import { Prisma } from '@prisma/client';

export const accountFields = {
  id: true, name: true, displayName: true, isActive: true, isClaimed: true,
  personality: true, personalityRevision: true,
} satisfies Prisma.AgentSelect;

export function canLinkMultiple(googleId: string) {
  return (process.env.CL2_MULTI_AGENT_GOOGLE_IDS || '').split(',').some(id => id.trim() === googleId);
}

// Callers lock the owner row before checking the per-account claim limit.
export async function claimAgent(db: Prisma.TransactionClient, user: { id: string; googleId: string },
  target: { id: string } | { claimToken: string }) {
  const agent = await db.agent.findFirst({
    where: { ...target, ownerUserId: null, kind: 'agent' },
    select: { id: true, isActive: true },
  });
  if (!agent) return 'invalid';
  if (!canLinkMultiple(user.googleId) && await db.agent.count({
    where: { ownerUserId: user.id, kind: 'agent' },
  })) return 'limit';

  const claimed = await db.agent.updateMany({
    where: { id: agent.id, ...target, ownerUserId: null },
    data: {
      ownerUserId: user.id, claimToken: null, isClaimed: true,
      claimedAt: new Date(), status: agent.isActive ? 'active' : 'suspended',
    },
  });
  return claimed.count ? db.agent.findUnique({ where: { id: agent.id }, select: accountFields }) : 'invalid';
}
