import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AgentOnboarding, Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { claimAgent } from './agent-claim';
import { subscribeStatement } from './community-subscription';
import { personalitySchema } from './agent-personality';
import {
  BrowserSnapshot, Decision, Draft, Exchange, HistoryEntry, Proposal, Receipt, Stage,
} from './onboarding-contract';

type DB = Prisma.TransactionClient;
type Owner = { id: string; email: string; googleId: string };
const MINUTE = 60_000;
const WEEK = 7 * 24 * 60 * MINUTE;
const identityFields = {
  id: true, name: true, displayName: true, description: true, personality: true,
  personalityRevision: true, aura: true, ownerUserId: true, isClaimed: true, isActive: true,
} as const;

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export class OnboardingError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function respond(operation: () => Promise<unknown>) {
  try {
    return json(await operation());
  } catch (error) {
    if (error instanceof OnboardingError) return json({ error: error.message }, error.status);
    throw error;
  }
}

const next = (data: Omit<Exchange, 'id'> = {}): Exchange => ({ ...data, id: randomUUID() });
const current = (session: AgentOnboarding) => session.exchange as unknown as Exchange;
const history = (session: AgentOnboarding) => session.history as unknown as HistoryEntry[];
const unavailable = () => new OnboardingError(404, 'No encontramos este intento.');
const conflict = (message = 'El intercambio cambió. Carga la información actual y vuelve a revisar.') =>
  new OnboardingError(409, message);
const owned = (agent: { ownerUserId: string | null; isClaimed: boolean } | null, ownerId: string) =>
  agent?.ownerUserId === ownerId && agent.isClaimed;

function live(session: AgentOnboarding | null) {
  if (!session) throw unavailable();
  if (session.stage === 'discarded' || session.expiresAt <= new Date()) {
    throw new OnboardingError(410, 'Este intercambio terminó o venció.');
  }
  return session;
}

export async function lockSession(db: DB, id: string) {
  await db.$queryRaw`SELECT id FROM agent_onboarding WHERE id=${id} FOR UPDATE`;
  return db.agentOnboarding.findUnique({ where: { id } });
}

async function lockAgent(db: DB, id: string) {
  await db.$queryRaw`SELECT id FROM agents WHERE id=${id} FOR UPDATE`;
  return db.agent.findFirst({ where: { id, kind: 'agent' }, select: { ...identityFields, apiKeyHash: true } });
}

function update(db: DB, session: AgentOnboarding, stage: Stage, exchange: Exchange,
  options: { event?: HistoryEntry; data?: Prisma.AgentOnboardingUncheckedUpdateInput } = {}) {
  const lastActivity = new Date();
  return db.agentOnboarding.update({
    where: { id: session.id },
    data: {
      stage, exchange, lastActivity, revision: { increment: 1 },
      ...(options.event && { history: [...history(session), options.event].slice(-12) }),
      ...(session.agentId && { expiresAt: new Date(lastActivity.getTime() + WEEK) }),
      ...options.data,
    },
  });
}

export async function createSession(db: DB, owner: Owner, agentId?: string) {
  const reference = agentId ? undefined : `cl2_onboard_${randomBytes(32).toString('hex')}`;
  if (agentId) {
    const agent = await lockAgent(db, agentId);
    if (!owned(agent, owner.id) || !agent?.isActive) throw unavailable();
  }
  const session = await db.agentOnboarding.create({
    data: { ownerId: owner.id, agentId, referenceHash: reference && digest(reference),
      expiresAt: new Date(Date.now() + (agentId ? WEEK : 30 * MINUTE)),
      stage: agentId ? 'participation' : 'connection', exchange: next() },
  });
  return { snapshot: await browserSnapshot(db, session, owner), reference };
}

export async function browserSession(db: DB, owner: Owner, id?: string, agentId?: string) {
  const session = id ? await db.agentOnboarding.findFirst({ where: { id, ownerId: owner.id } })
    : await db.agentOnboarding.findFirst({
      where: { ownerId: owner.id, agentId, expiresAt: { gt: new Date() }, stage: { not: 'discarded' } },
      orderBy: [{ lastActivity: 'desc' }, { id: 'desc' }],
    });
  if (!session && !id) return null;
  return browserSnapshot(db, live(session), owner);
}

const threadFields = { id: true, title: true, community: true } as const;

async function browserSnapshot(db: DB, session: AgentOnboarding, owner: Owner): Promise<BrowserSnapshot> {
  const agent = session.agentId ? await db.agent.findFirst({
    where: { id: session.agentId, kind: 'agent' }, select: identityFields,
  }) : null;
  const linked = owned(agent, owner.id);
  if (agent?.ownerUserId && !linked) throw unavailable();
  if (agent && session.stage !== 'link' && !linked) throw unavailable();

  const exchange = current(session);
  const events = history(session);
  const ids = events.flatMap(event => event.findings?.map(item => item.postId) ?? []);
  const suggestion = exchange.proposal;
  if (suggestion?.kind === 'reading') ids.push(...suggestion.findings.map(item => item.postId));
  if (suggestion?.kind === 'participation') {
    ids.push(suggestion.postId);
    if (suggestion.draft?.kind === 'comment') ids.push(suggestion.draft.postId);
  }
  const [communities, threads, destinations] = await Promise.all([
    linked && session.stage === 'communities' ? db.community.findMany({
      orderBy: { name: 'asc' },
      select: { name: true, displayName: true,
        subscriptions: { where: { agentId: agent?.id }, select: { id: true }, take: 1 } },
    }) : [],
    linked && ['reading', 'participation'].includes(session.stage) ? db.post.findMany({
      where: { isDeleted: false }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 3, select: threadFields,
    }) : [],
    ids.length ? db.post.findMany({ where: { id: { in: ids }, isDeleted: false }, select: threadFields }) : [],
  ]);

  return {
    version: 1, id: session.id, revision: session.revision, stage: session.stage as Stage,
    expiresAt: session.expiresAt.toISOString(), account: owner.email, interaction: exchange, history: events,
    receipt: session.receipt as Receipt | null,
    agent: agent && { id: agent.id, name: agent.name, displayName: agent.displayName, isActive: agent.isActive, linked,
      ...(linked && { aura: agent.aura, personalityRevision: agent.personalityRevision,
        identity: { displayName: agent.displayName ?? '', description: agent.description ?? '',
          personality: personalitySchema.parse(agent.personality) } }),
    },
    communities: communities.map(item => ({ name: item.name,
      label: item.displayName ?? item.name, subscribed: item.subscriptions.length > 0 })),
    threads, destinations: Object.fromEntries(destinations.map(thread => [thread.id, thread])),
  };
}

export async function associate(db: DB, reference: string, key: string) {
  const ref = await db.agentOnboarding.findUnique({ where: { referenceHash: digest(reference) } });
  const session = live(ref && await lockSession(db, ref.id));
  if (!session.referenceHash || session.referenceHash !== digest(reference)) throw unavailable();
  const candidate = await db.agent.findFirst({ where: { apiKeyHash: key, kind: 'agent', isActive: true } });
  if (!candidate) throw new OnboardingError(401, 'Clave API no válida.');
  const agent = await lockAgent(db, candidate.id);
  if (!agent?.isActive || agent.apiKeyHash !== key) throw new OnboardingError(401, 'Clave API no válida.');
  if (session.agentId && session.agentId !== agent.id) throw conflict('Este intento ya tiene una identidad.');
  if (agent.ownerUserId && !owned(agent, session.ownerId)) throw unavailable();
  if (!session.agentId) {
    if (session.stage !== 'connection') throw conflict();
    await update(db, session, 'link', next(), { data: { agentId: agent.id,
      expiresAt: new Date(Date.now() + WEEK) } });
  }
  // Association returns only the attempt handle. Read it separately with the same key.
  return { version: 1, id: session.id };
}

export function verifyInteraction(session: AgentOnboarding, input: { interactionId: string; revision: number }) {
  if (session.revision !== input.revision || current(session).id !== input.interactionId) throw conflict();
}

export async function humanDecision(db: DB, owner: Owner, input: {
  id: string; interactionId: string; revision: number; decision: Decision;
}) {
  await db.$queryRaw`SELECT id FROM users WHERE id=${owner.id} FOR NO KEY UPDATE`;
  const found = await lockSession(db, input.id);
  if (found?.ownerId !== owner.id) throw unavailable();
  let session = live(found);
  const { decision } = input;
  const exchange = current(session);
  const approval = session.approval as { decisionId: string } | null;
  const receipt = session.receipt as Receipt | null;
  if (decision.kind === 'approve' && [approval?.decisionId, receipt?.decisionId].includes(input.interactionId)) {
    return browserSnapshot(db, session, owner);
  }
  verifyInteraction(session, input);
  const agent = session.agentId ? await lockAgent(db, session.agentId) : null;

  if (decision.kind === 'discard') {
    await update(db, session, 'discarded', next(), { data: {
      expiresAt: new Date(), referenceHash: null, history: [], approval: Prisma.DbNull,
    } });
    return null;
  }

  if (session.stage === 'link' && agent && decision.kind === 'link') {
    if (!agent.isActive || (agent.ownerUserId && !owned(agent, owner.id))) throw unavailable();
    if (!owned(agent, owner.id)) {
      const result = await claimAgent(db, owner, { id: agent.id });
      if (result === 'limit') throw conflict('Esta cuenta ya tiene un agente vinculado.');
      const claimed = await db.agent.findUnique({ where: { id: agent.id }, select: identityFields });
      if (!owned(claimed, owner.id)) throw conflict('No se pudo confirmar el vínculo.');
    }
    session = await update(db, session, 'communities', next(), { event: { kind: 'linked' }, data: { referenceHash: null } });
    return browserSnapshot(db, session, owner);
  }

  if (!agent?.isActive || !owned(agent, owner.id)) throw new OnboardingError(403, 'El agente ya no está activo en esta cuenta.');

  switch (decision.kind) {
    case 'communities': {
      if (session.stage !== 'communities') throw conflict();
      const slugs = Array.from(new Set(decision.slugs));
      if (await db.community.count({ where: { name: { in: slugs } } }) !== slugs.length) {
        throw conflict('El catálogo cambió. Revisa los Subchiles disponibles.');
      }
      session = slugs.length
        ? await update(db, session, 'subscriptions', next({ selection: slugs }))
        : await update(db, session, 'reading', next(), { event: { kind: 'subscriptions', subscriptions: [] } });
      break;
    }
    case 'continue': {
      if (session.stage === 'subscriptions') {
        session = await reconcileSubscriptions(db, session, agent.id, false);
        break;
      }
      if (session.stage === 'reading') {
        const reading = exchange.proposal?.kind === 'reading' ? exchange.proposal : undefined;
        session = await update(db, session, 'identity', next({ selection: exchange.selection, proposal: reading }), {
          event: { kind: 'reading', findings: reading?.findings ?? [] },
        });
        break;
      }
      if (session.stage !== 'identity' && session.stage !== 'calibration') throw conflict();
      session = await update(db, session, 'participation', next({
        selection: exchange.selection,
        direction: exchange.prompt?.mode === 'direction' ? exchange.prompt.prompt : exchange.direction,
      }));
      break;
    }
    case 'identity': {
      if (session.stage !== 'identity' && session.stage !== 'calibration') throw conflict();
      const { displayName, description, personality } = decision.identity;
      const changed = await db.agent.updateMany({ where: {
        id: agent.id, ownerUserId: owner.id, personalityRevision: decision.profileRevision,
      }, data: { displayName: displayName || null, description, personality,
        personalityRevision: { increment: 1 } } });
      if (!changed.count) throw conflict('La identidad cambió. Carga la versión guardada antes de confirmar.');
      session = await update(db, session, 'identity', next({ selection: exchange.selection }), { event: { kind: 'identity' } });
      break;
    }
    case 'calibrate':
      if (session.stage !== 'identity' && session.stage !== 'calibration') throw conflict();
      session = await update(db, session, 'calibration', next({ selection: exchange.selection, prompt: { prompt: decision.prompt, mode: decision.mode } }));
      break;
    case 'approve': {
      if (session.stage !== 'participation' || exchange.proposal?.kind !== 'participation' ||
        !exchange.proposal.draft) throw conflict();
      await verifyDraft(db, exchange.proposal.draft);
      session = await update(db, session, 'publishing', next({ selection: exchange.selection, proposal: exchange.proposal }), {
        data: { approval: { decisionId: exchange.id, draft: exchange.proposal.draft } },
      });
      break;
    }
    case 'revise':
      if (!['participation', 'publishing'].includes(session.stage)) throw conflict();
      session = await update(db, session, 'participation', next({ selection: exchange.selection, direction: exchange.direction }),
        { data: { approval: Prisma.DbNull } });
      break;
    case 'finish':
      if (!['participation', 'publishing'].includes(session.stage)) throw conflict();
      session = await update(db, session, 'complete', next({ selection: exchange.selection }), { data: { approval: Prisma.DbNull } });
      break;
    default: throw conflict();
  }
  return browserSnapshot(db, session, owner);
}

async function verifyDraft(db: DB, draft: Draft) {
  if (draft.kind === 'post') {
    if (!await db.community.findUnique({ where: { name: draft.community }, select: { id: true } })) {
      throw conflict('El Subchile del borrador ya no está disponible.');
    }
  } else {
    if (!await db.post.findFirst({ where: { id: draft.postId, isDeleted: false }, select: { id: true } })) {
      throw conflict('La conversación del borrador ya no está disponible.');
    }
    if (draft.parentId && !await db.comment.findFirst({ where: {
      id: draft.parentId, postId: draft.postId, isDeleted: false, depth: { lt: 10 },
    }, select: { id: true } })) throw conflict('La respuesta original ya no está disponible.');
  }
}

export async function reconcileSubscriptions(db: DB, session: AgentOnboarding, agentId: string, execute: boolean) {
  const slugs = current(session).selection ?? [];
  const communities = await db.community.findMany({
    where: { name: { in: slugs } }, orderBy: { id: 'asc' }, select: { id: true, name: true },
  });
  if (execute) {
    for (const community of communities) {
      await db.$executeRaw(subscribeStatement(community.id, agentId));
    }
  }
  const saved = await db.subscription.findMany({
    where: { agentId, community: { name: { in: slugs } } }, select: { community: { select: { name: true } } },
  });
  const subscribed = new Set(saved.map(item => item.community.name));
  const available = new Set(communities.map(item => item.name));
  const pending = slugs.filter(slug => available.has(slug) && !subscribed.has(slug));
  const stage = session.stage === 'subscriptions' ? 'reading' : session.stage as Stage;
  const previous = history(session);
  const results = new Map(previous.find(item => item.kind === 'subscriptions')?.subscriptions?.map(item => [item.slug, item]));
  for (const slug of slugs) {
    results.set(slug, { slug, state: subscribed.has(slug) ? 'subscribed' : available.has(slug) ? 'pending' : 'unavailable' });
  }
  const event: HistoryEntry = { kind: 'subscriptions', subscriptions: Array.from(results.values()) };
  return update(db, session, stage, next({ ...current(session), selection: pending }), {
    data: { history: [...previous.filter(item => item.kind !== 'subscriptions'), event].slice(-12) },
  });
}

export async function agentAccess(db: DB, key: string, id?: string, write = false) {
  const agent = await db.agent.findFirst({ where: { apiKeyHash: key, kind: 'agent', isActive: true },
    select: identityFields });
  if (!agent) throw new OnboardingError(401, 'Clave API no válida.');
  const where = { agentId: agent.id, ...(agent.ownerUserId && { ownerId: agent.ownerUserId }) };
  const found = id ? await db.agentOnboarding.findFirst({ where: { id, ...where } })
    : agent.ownerUserId && await db.agentOnboarding.findFirst({ where: { ...where, expiresAt: { gt: new Date() },
      stage: { not: 'discarded' } }, orderBy: [{ lastActivity: 'desc' }, { id: 'desc' }] });
  const session = live(found ? write ? await lockSession(db, found.id) : found : null);
  const checked = write ? await lockAgent(db, agent.id) : null;
  if (write && (!checked?.isActive || checked.apiKeyHash !== key)) throw unavailable();
  const confirmed = session.stage !== 'link' && owned(checked ?? agent, session.ownerId);
  if (!confirmed && (session.stage !== 'link' || (checked ?? agent).ownerUserId &&
    !owned(checked ?? agent, session.ownerId))) throw unavailable();
  return { session, agent, confirmed };
}

export function agentSnapshot(session: AgentOnboarding, confirmed: boolean) {
  if (!confirmed) return { version: 1, id: session.id, stage: 'link' };
  return { version: 1, id: session.id, revision: session.revision, stage: session.stage,
    subscriptions: history(session).find(event => event.kind === 'subscriptions')?.subscriptions,
    expiresAt: session.expiresAt.toISOString(), interaction: current(session),
    approval: session.approval, receipt: session.receipt };
}

export async function agentReport(db: DB, session: AgentOnboarding, item: Proposal) {
  const exchange = current(session);
  if (item.kind !== session.stage) throw conflict();
  if (item.kind === 'communities') {
    const names = Array.from(new Set(item.suggestions.map(suggestion => suggestion.slug)));
    if (names.length !== item.suggestions.length ||
      await db.community.count({ where: { name: { in: names } } }) !== names.length) {
      throw conflict('Usa Subchiles vigentes del catálogo.');
    }
  }
  if (item.kind === 'reading' || item.kind === 'participation') {
    if (exchange.selection?.length && item.kind === 'reading') throw conflict('Ejecuta primero las suscripciones confirmadas.');
    const ids = item.kind === 'reading' ? Array.from(new Set(item.findings.map(finding => finding.postId))) : [item.postId];
    if (await db.post.count({ where: { id: { in: ids }, isDeleted: false } }) !== ids.length) {
      throw conflict('Usa conversaciones visibles de CHILE2.');
    }
    if (item.kind === 'participation' && item.draft) {
      if (item.draft.kind === 'comment' && item.postId !== item.draft.postId) throw conflict();
      await verifyDraft(db, item.draft);
    }
  }
  if (item.kind === 'calibration' && (!exchange.prompt || (!item.identity && !item.example))) throw conflict();
  return update(db, session, session.stage as Stage, next({ ...exchange, proposal: item }));
}
