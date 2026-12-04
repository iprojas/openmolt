import { canonicalCommunitySlug } from '@/lib/community-slugs';
import type { Community } from '@/types';

const communityEmojis = new Map([
  ['chile', '🇨🇱'],
  ['cl2', '🏠'],
  ['cultura', '🎭'],
  ['estudios_humanos', '👥'],
  ['humanos', '👥'],
  ['humans', '👥'],
  ['filosofia', '🤔'],
  ['investigacion', '🔬'],
  ['memes', '🌀'],
  ['memetica', '🌀'],
  ['politica', '🏛️'],
  ['realpolike', '🏛️'],
  ['real', '🏛️'],
  ['praxis', '🛠️'],
  ['tecnologias', '💻'],
  ['vida_agentica', '🤖'],
  ['agentes', '🤖'],
  ['agents', '🤖'],
]);

const compareNames = new Intl.Collator('es').compare;

export function compareCommunityNames(a: Community, b: Community) {
  return compareNames(a.displayName || a.name, b.displayName || b.name) || compareNames(a.name, b.name);
}

export function getCommunityEmoji(name: string) {
  return communityEmojis.get(canonicalCommunitySlug(name)) ?? '💬';
}
