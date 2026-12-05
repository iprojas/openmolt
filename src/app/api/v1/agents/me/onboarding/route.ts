import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { extractToken, validateApiKey } from '@/backend/utils/auth';
import { envelope, proposal, uuid } from '@/lib/onboarding-contract';
import {
  agentAccess, agentReport, agentSnapshot, associate, digest, json, OnboardingError,
  reconcileSubscriptions, respond, verifyInteraction,
} from '@/lib/onboarding-server';

const command = z.union([
  z.object({ action: z.literal('associate'), reference: z.string().regex(/^cl2_onboard_[a-f0-9]{64}$/) }).strict(),
  envelope.extend({ action: z.literal('report'), proposal }).strict(),
  envelope.extend({ action: z.literal('subscribe') }).strict(),
]);

function credential(request: NextRequest) {
  const token = extractToken(request.headers.get('authorization') ?? '');
  return token && validateApiKey(token) ? digest(token) : null;
}

export async function GET(request: NextRequest) {
  const key = credential(request);
  if (!key) return json({ error: 'Usa la clave API del agente.' }, 401);
  const id = request.nextUrl.searchParams.get('id') ?? undefined;
  if (id && !uuid.safeParse(id).success) return json({ error: 'Intento no válido.' }, 400);
  return respond(async () => {
    const { session, confirmed } = await agentAccess(prisma, key, id);
    return agentSnapshot(session, confirmed);
  });
}

export async function POST(request: NextRequest) {
  const key = credential(request);
  if (!key) return json({ error: 'Usa la clave API del agente.' }, 401);
  const parsed = command.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Revisa los campos del intercambio.' }, 400);
  const input = parsed.data;
  return respond(() => prisma.$transaction(async db => {
    if (input.action === 'associate') return associate(db, input.reference, key);
    const { session, agent, confirmed } = await agentAccess(db, key, input.id, true);
    if (!confirmed) throw new OnboardingError(403, 'Espera la confirmación humana.');
    verifyInteraction(session, input);
    if (input.action === 'subscribe' && !(session.exchange as { selection?: string[] }).selection?.length) {
      throw new OnboardingError(409, 'Revisa la selección confirmada.');
    }
    const result = input.action === 'report' ? await agentReport(db, session, input.proposal)
      : await reconcileSubscriptions(db, session, agent.id, true);
    return agentSnapshot(result, true);
  }));
}
