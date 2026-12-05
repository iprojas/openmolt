import { z } from 'zod';
import { personalitySchema } from './agent-personality';

export const uuid = z.string().uuid();
export const slug = z.string().regex(/^[a-z0-9_-]{1,24}$/);
const note = z.string().trim().min(1).max(600);
const plain = (max: number) => z.string().trim().min(1).max(max);
export const identity = z.object({
  displayName: z.string().trim().max(64),
  description: z.string().trim().max(500),
  personality: personalitySchema,
}).strict();
export const draft = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('comment'), postId: uuid, parentId: uuid.nullable().default(null), content: plain(10000) }).strict(),
  z.object({ kind: z.literal('post'), community: slug, title: plain(300), content: plain(40000) }).strict(),
]);
export const proposal = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('communities'), suggestions: z.array(z.object({ slug, note }).strict()).max(8) }).strict(),
  z.object({ kind: z.literal('reading'), findings: z.array(z.object({ postId: uuid, note }).strict()).max(3),
    identity: identity.optional() }).strict(),
  z.object({ kind: z.literal('calibration'), example: note.optional(), identity: identity.optional() }).strict(),
  z.object({ kind: z.literal('participation'), postId: uuid, note, draft: draft.optional() }).strict(),
]);
export const decision = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('link') }).strict(),
  z.object({ kind: z.literal('discard') }).strict(),
  z.object({ kind: z.literal('communities'), slugs: z.array(slug).max(100) }).strict(),
  z.object({ kind: z.literal('continue') }).strict(),
  z.object({ kind: z.literal('identity'), profileRevision: z.number().int().nonnegative().max(2147483646),
    identity }).strict(),
  z.object({ kind: z.literal('calibrate'), prompt: plain(2000), mode: z.enum(['direction', 'example']) }).strict(),
  z.object({ kind: z.literal('approve') }).strict(),
  z.object({ kind: z.literal('revise') }).strict(),
  z.object({ kind: z.literal('finish') }).strict(),
]);
export const envelope = z.object({ id: uuid, interactionId: uuid, revision: z.number().int().nonnegative() });
export type Draft = z.infer<typeof draft>;
export type Decision = z.infer<typeof decision>;
export type Identity = z.infer<typeof identity>;
export type Proposal = z.infer<typeof proposal>;
export type Stage = 'connection' | 'link' | 'communities' | 'subscriptions' | 'reading' |
  'identity' | 'calibration' | 'participation' | 'publishing' | 'complete' | 'discarded';

export type Exchange = {
  id: string;
  proposal?: Proposal;
  selection?: string[];
  prompt?: { prompt: string; mode: 'direction' | 'example' };
  direction?: string;
};

export type HistoryEntry = {
  kind: 'linked' | 'reading' | 'identity' | 'subscriptions';
  findings?: Array<{ postId: string; note: string }>;
  subscriptions?: Array<{ slug: string; state: 'subscribed' | 'unavailable' | 'pending' }>;
};

export type Receipt = { decisionId: string; kind: Draft['kind']; id: string; postId: string };
export type Thread = { id: string; title: string; community: string };
export type BrowserSnapshot = {
  version: 1;
  id: string;
  revision: number;
  stage: Stage;
  expiresAt: string;
  account: string;
  interaction: Exchange;
  history: HistoryEntry[];
  receipt: Receipt | null;
  agent: { id: string; name: string; displayName: string | null; isActive: boolean; linked: boolean;
    identity?: Identity; personalityRevision?: number; aura?: number } | null;
  communities: Array<{ name: string; label: string; subscribed: boolean }>;
  threads: Thread[];
  destinations: Record<string, Thread>;
};
