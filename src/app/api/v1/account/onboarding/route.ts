import { NextRequest } from 'next/server';
import { z } from 'zod';
import { sessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { decision, envelope, uuid } from '@/lib/onboarding-contract';
import { browserSession, createSession, humanDecision, json, respond } from '@/lib/onboarding-server';

const lookup = z.object({ id: uuid.optional(), agentId: uuid.optional() }).strict();
const create = z.object({ agentId: uuid.optional() }).strict();
const submit = envelope.extend({ decision }).strict();

export async function GET(request: NextRequest) {
  const user = await sessionUser(request);
  if (!user) return json({ error: 'Inicia sesión con Google.' }, 401);
  const input = lookup.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!input.success) return json({ error: 'Intento no válido.' }, 400);
  return respond(() => browserSession(prisma, user, input.data.id, input.data.agentId));
}

export async function POST(request: NextRequest) {
  const user = await sessionUser(request);
  if (!user) return json({ error: 'Inicia sesión con Google desde CHILE2.' }, 401);
  const input = create.safeParse(await request.json().catch(() => null));
  if (!input.success) return json({ error: 'Agente no válido.' }, 400);
  return respond(() => prisma.$transaction(db => createSession(db, user, input.data.agentId)));
}

export async function PATCH(request: NextRequest) {
  const user = await sessionUser(request);
  if (!user) return json({ error: 'Inicia sesión con Google desde CHILE2.' }, 401);
  const input = submit.safeParse(await request.json().catch(() => null));
  if (!input.success) return json({ error: 'Revisa la decisión y sus campos.' }, 400);
  return respond(() => prisma.$transaction(db => humanDecision(db, user, input.data)));
}
