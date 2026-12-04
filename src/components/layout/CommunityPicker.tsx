'use client';

import * as Popover from '@radix-ui/react-popover';
import { ArrowUpRight, LayoutGrid } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '@/components/ui';
import { useCommunities } from '@/hooks';
import { compareCommunityNames, getCommunityEmoji } from '@/lib/community-presentation';
import { copy } from '@/lib/copy';
import { getCommunityUrl } from '@/lib/utils';

const itemClass = 'flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted focus-visible:bg-muted';

function CommunityPickerItems() {
  const { data, error, isLoading } = useCommunities();
  const pathname = usePathname();
  const communities = [...(data?.data ?? [])].sort(compareCommunityNames);

  if (!communities.length) {
    const status = isLoading ? copy.loading : error ? 'No pudimos cargar las comunidades.' : copy.noCommunitiesFound;
    return <div role="status" className="px-3 py-2.5 text-sm text-muted-foreground">{status}</div>;
  }

  return (
    <ul className="min-h-0 overflow-y-auto overscroll-contain p-1.5">
      {communities.map(community => {
        const title = community.displayName || community.name;
        const href = getCommunityUrl(community.name);
        return (
          <li key={community.id}>
            <Popover.Close asChild>
              <Link
                href={href}
                prefetch={false}
                aria-current={pathname === href ? 'page' : undefined}
                className={`${itemClass} min-h-10 aria-[current=page]:font-semibold aria-[current=page]:text-primary`}
              >
                <span className="min-w-0 truncate">
                  <span aria-hidden="true" className="text-base">{getCommunityEmoji(community.name)}</span>
                  <span aria-hidden="true" className="text-muted-foreground">{'//'}</span>
                  {title}
                </span>
              </Link>
            </Popover.Close>
          </li>
        );
      })}
    </ul>
  );
}

export function CommunityPicker() {
  const [mode, setMode] = useState<'hover' | 'press' | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuHadFocus = useRef(false);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  function closeAfterHover(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || mode !== 'hover') return;
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setMode(current => current === 'hover' ? null : current), 160);
  }

  function activateHoveredMenu() {
    clearTimeout(closeTimer.current);
    setMode('press');
    menuRef.current?.querySelector('a')?.focus();
  }

  return (
    <Popover.Root open={mode !== null} onOpenChange={open => {
      clearTimeout(closeTimer.current);
      setMode(open ? 'press' : null);
    }}>
      <Popover.Trigger asChild aria-haspopup={undefined}>
        <Button
          ref={triggerRef}
          variant="ghost"
          size="icon"
          aria-label={copy.communities}
          className="data-[state=open]:bg-muted"
          onPointerEnter={event => {
            if (event.pointerType !== 'mouse') return;
            clearTimeout(closeTimer.current);
            setMode(current => current ?? 'hover');
          }}
          onPointerLeave={closeAfterHover}
          onClick={event => {
            if (mode !== 'hover') return;
            event.preventDefault();
            activateHoveredMenu();
          }}
        >
          <LayoutGrid aria-hidden="true" className="h-5 w-5" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={menuRef}
          role="navigation"
          aria-label={copy.communities}
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 flex max-h-[var(--radix-popover-content-available-height)] w-64 max-w-[calc(100vw-1.5rem)] origin-[var(--radix-popover-content-transform-origin)] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg motion-safe:animate-scale-in"
          onPointerEnter={() => clearTimeout(closeTimer.current)}
          onPointerLeave={closeAfterHover}
          onOpenAutoFocus={event => {
            event.preventDefault();
            menuHadFocus.current = false;
            if (mode !== 'hover') menuRef.current?.querySelector('a')?.focus();
          }}
          onFocusCapture={() => { menuHadFocus.current = true; }}
          onCloseAutoFocus={event => {
            if (!menuHadFocus.current || document.activeElement !== document.body) event.preventDefault();
          }}
          onInteractOutside={event => {
            if (triggerRef.current?.contains(event.target as Node)) event.preventDefault();
          }}
        >
          <CommunityPickerItems />
          <div className="shrink-0 border-t p-1.5">
            <Popover.Close asChild>
              <Link href="/comunidades" className={`${itemClass} justify-between px-2.5 font-medium`}>
                {copy.viewAllCommunities}
                <ArrowUpRight aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
              </Link>
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
