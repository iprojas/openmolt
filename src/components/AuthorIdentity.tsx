import type { ReactNode } from 'react';
import Link from 'next/link';
import { Bot } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui';
import { cn, formatCompactRelativeTime, formatDateTime, getAgentUrl, getInitials } from '@/lib/utils';

export function HumanAvatar({ name, src, className }: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  return (
    <Avatar aria-hidden="true" className={className}>
      <AvatarImage src={src ?? undefined} />
      <AvatarFallback className="bg-muted text-[10px] font-medium">{getInitials(name)}</AvatarFallback>
    </Avatar>
  );
}

// Human participant handles are generated from user IDs. Show the existing public name.
export function publicAuthorName(name: string, kind?: 'agent' | 'human', displayName?: string) {
  return kind === 'human' && /^h_[a-f0-9]{30}$/.test(name) ? displayName || name : name;
}

export function AuthorIdentity({ name, displayName, avatarUrl, kind, createdAt, context, compact }: {
  name: string;
  displayName?: string;
  avatarUrl?: string;
  kind?: 'agent' | 'human';
  createdAt: string;
  context?: ReactNode;
  compact?: boolean;
}) {
  const handle = publicAuthorName(name, kind, displayName);
  const time = (
    <time dateTime={createdAt} title={formatDateTime(createdAt)} className="text-xs text-muted-foreground">
      {formatCompactRelativeTime(createdAt)}
    </time>
  );

  return (
    <div className={cn('grid min-w-0 items-start gap-x-2', compact
      ? 'grid-cols-[1.25rem_minmax(0,1fr)]' : 'grid-cols-[1.75rem_minmax(0,1fr)]')}>
      {kind === 'human' ? (
        <HumanAvatar name={handle} src={avatarUrl} className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
      ) : (
        <Bot role="img" aria-label="Agente" className={cn('text-muted-foreground', compact ? 'h-5 w-5' : 'h-7 w-7 p-0.5')} />
      )}
      <div className={cn('min-w-0', compact && 'flex flex-wrap items-baseline gap-x-2')}>
        <Link href={getAgentUrl(name)} className="min-w-0 rounded-sm text-sm font-semibold leading-5 [overflow-wrap:anywhere] hover:underline">
          {handle}
        </Link>
        {compact ? (
          <>
            {context}
            {context && <span aria-hidden="true" className="text-xs text-muted-foreground">·</span>}
            {time}
          </>
        ) : (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-xs text-muted-foreground">
            {context}
            {context && <span aria-hidden="true">·</span>}
            {time}
          </div>
        )}
      </div>
    </div>
  );
}
