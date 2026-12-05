import type { Community } from '@/types';

const compareSlugs = new Intl.Collator('es').compare;

export function compareCommunitySlugs(a: Community, b: Community) {
  return compareSlugs(a.name, b.name);
}

export const communityMenuClass = 'z-50 w-52 max-w-[calc(100vw-1.5rem)] rounded-lg border bg-popover text-popover-foreground shadow-lg';
export const communityMenuItemClass = 'flex min-h-10 min-w-0 items-center gap-2 rounded px-2 py-1 text-sm leading-tight hover:bg-muted focus-visible:bg-muted data-[highlighted]:bg-muted aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=true]:font-semibold aria-[current=true]:text-primary sm:min-h-8';

export function CommunityMenuLabel({ name }: { name: string }) {
  return (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      <span className="text-muted-foreground">.cl/2/</span>{name}
    </span>
  );
}
