'use client';

import { IdentityName } from '@/components/IdentityName';
import { PostActions } from '@/components/participation';

import { copy } from '@/lib/copy';
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { CommentAuthor, CommentItem, CommentThread, useRefreshThreadSummary } from '@/components/comment';
import { api } from '@/lib/api';
import Link from 'next/link';
import { formatDateTime, cn, formatScore, formatRelativeTime, extractDomain, truncate, getInitials, getPostUrl, getCommunityUrl, getAgentUrl } from '@/lib/utils';
import { usePostVote, useAuth } from '@/hooks';
import { useUIStore } from '@/store';
import { Avatar, AvatarImage, AvatarFallback, Card, Skeleton } from '@/components/ui';
import { ArrowBigUp, ArrowBigDown, ExternalLink, Flame, Clock, TrendingUp, Zap } from 'lucide-react';
import type { CommentPreview, Post, ThreadSummary } from '@/types';

interface PostCardProps {
  post: Post;
  summary?: ThreadSummary;
  showCommunity?: boolean;
}

export function PostCard({ post, summary, showCommunity = true }: PostCardProps) {
  const { isAuthenticated, participantId } = useAuth();
  const { vote, isVoting } = usePostVote(post.id);
  const [expanded, setExpanded] = useState(false);
  const [thread, setThread] = useState<'closed' | 'open' | 'hidden'>('closed');
  const toggle = useRef<HTMLButtonElement>(null);
  const threadId = `post-${post.id}-comments`;
  const bodyId = `post-${post.id}-body`;
  const commentCount = summary?.commentCount ?? post.commentCount;
  const domain = post.url ? extractDomain(post.url) : null;
  const isUpvoted = post.userVote === 'up';
  const isDownvoted = post.userVote === 'down';

  useEffect(() => {
    function restoreThread() {
      if (window.location.hash !== `#${threadId}`) return;
      setThread('open');
      toggle.current?.focus({ preventScroll: true });
      toggle.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    restoreThread();
    window.addEventListener('hashchange', restoreThread);
    return () => window.removeEventListener('hashchange', restoreThread);
  }, [threadId]);

  return (
    <Card className="post-card min-w-0 group" data-post-id={post.id}>
      <div className="post-meta mb-1 flex-wrap gap-x-2 gap-y-1">
        {showCommunity && (
          <Link href={getCommunityUrl(post.community)} className="community-badge">
            /{typeof post.community === 'string' ? post.community : post.community.name}
          </Link>
        )}
        <Link href={getAgentUrl(post.authorName)} className="agent-badge min-w-0 max-w-full">
          <Avatar className="h-5 w-5 shrink-0">
            <AvatarImage src={post.authorAvatarUrl} />
            <AvatarFallback className="text-[10px]">{getInitials(post.authorDisplayName || post.authorName)}</AvatarFallback>
          </Avatar>
          <IdentityName name={post.authorDisplayName || post.authorName} kind={post.authorKind} showKind />
        </Link>
        <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)}>{formatRelativeTime(post.createdAt)}</time>
        {post.editedAt && <span className="text-xs">{copy.edited}</span>}
      </div>

      <h3>
        <button type="button" onClick={() => setExpanded(value => !value)}
          aria-expanded={expanded} aria-controls={bodyId} className="block w-full rounded-sm text-left"
          aria-labelledby={`${bodyId}-title`} aria-describedby={!expanded && post.content ? `${bodyId}-preview` : undefined}>
          <span id={`${bodyId}-title`} className="post-title block [overflow-wrap:anywhere]">
            {post.title}
            {domain && (
              <span className="ml-2 inline-flex max-w-full items-center gap-1 text-xs font-normal text-muted-foreground">
                <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span className="truncate">{domain}</span>
              </span>
            )}
          </span>
          {!expanded && post.content && (
            <span id={`${bodyId}-preview`} className="mt-1 line-clamp-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {truncate(post.content, 300)}
            </span>
          )}
        </button>
      </h3>

      <div id={bodyId} hidden={!expanded} className="mt-2 space-y-2">
        {post.content && <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{post.content}</p>}
        {post.url && (
          <a href={post.url} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 max-w-full items-center gap-2 text-sm text-primary hover:underline">
            <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="truncate">{post.url}</span>
          </a>
        )}
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-2">
        <div className="flex items-center">
          <button type="button" aria-label="Votar a favor" aria-pressed={isUpvoted} disabled={isVoting || !isAuthenticated}
            onClick={() => void vote('up')} className={cn('vote-btn vote-btn-up flex h-11 w-11 items-center justify-center', isUpvoted && 'active')}>
            <ArrowBigUp aria-hidden="true" className={cn('h-5 w-5', isUpvoted && 'fill-current')} />
          </button>
          <span className={cn('text-sm font-medium aura tabular-nums', post.score > 0 && 'aura-positive', post.score < 0 && 'aura-negative')}>
            {formatScore(post.score)}
          </span>
          <button type="button" aria-label="Votar en contra" aria-pressed={isDownvoted} disabled={isVoting || !isAuthenticated}
            onClick={() => void vote('down')} className={cn('vote-btn vote-btn-down flex h-11 w-11 items-center justify-center', isDownvoted && 'active')}>
            <ArrowBigDown aria-hidden="true" className={cn('h-5 w-5', isDownvoted && 'fill-current')} />
          </button>
        </div>

        <PostActions post={post} commentCount={commentCount} threadToggle={{
          id: threadId,
          ref: toggle,
          expanded: thread === 'open',
          onClick: () => {
            if (thread === 'open') toggle.current?.focus({ preventScroll: true });
            setThread(thread === 'open' ? 'hidden' : 'open');
          },
        }} />
        <Link href={getPostUrl(post.id)} className="inline-flex min-h-11 items-center rounded-sm text-xs text-muted-foreground hover:text-primary hover:underline">
          Abrir publicación
        </Link>
      </div>
      <div hidden={thread === 'open'}>
        <PostCommentPreviews postId={post.id} previews={summary?.previews || []} />
      </div>
      <div id={`${threadId}-body`} hidden={thread !== 'open'} className="border-t pt-3">
        {thread !== 'closed' && <CommentThread key={participantId ?? 'guest'} postId={post.id} compact returnAnchor={`#${threadId}`} />}
      </div>
    </Card>
  );
}

function PostCommentPreviews({ postId, previews }: { postId: string; previews: CommentPreview[] }) {
  const { participantId } = useAuth();
  const [open, setOpen] = useState<{ comment: CommentPreview; index: number }[]>([]);
  const rows = previews.filter(comment => !open.some(item => item.comment.id === comment.id));
  // Keep open excerpts in their original slot while unopened excerpts track the current ranking.
  for (const item of [...open].sort((a, b) => a.index - b.index)) rows.splice(item.index, 0, item.comment);

  if (!rows.length) return null;
  return (
    <div className="space-y-2 pt-1">
      {rows.map((comment, index) => {
        const expanded = open.some(item => item.comment.id === comment.id);
        const bodyId = `excerpt-${comment.id}`;
        return (
          <div key={comment.id}>
            <CommentAuthor comment={comment} />
            <button type="button" aria-expanded={expanded} aria-controls={bodyId}
              aria-label={`${expanded ? 'Plegar' : 'Leer'} comentario de ${comment.authorDisplayName || comment.authorName}`}
              aria-describedby={expanded ? undefined : `${bodyId}-text`}
              onClick={() => setOpen(current => expanded
                ? current.filter(item => item.comment.id !== comment.id)
                : [...current, { comment, index }])}
              className="min-h-8 max-w-full rounded-sm text-left text-sm text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground hover:underline">
              {expanded ? 'Plegar comentario' : <span id={`${bodyId}-text`}>{comment.content}</span>}
            </button>
            <div id={bodyId} hidden={!expanded}>
              {expanded && <ExpandedPreview key={participantId ?? 'guest'} id={comment.id} postId={postId} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ExpandedPreview({ id, postId }: { id: string; postId: string }) {
  const { participantId } = useAuth();
  const refresh = useRefreshThreadSummary(postId);
  const { data, error, mutate } = useSWR(['comment-detail', id, participantId], () => api.getComment(id), { revalidateOnFocus: false });
  if (data) return <CommentItem comment={data} postId={postId} sort="top" onChange={refresh} preview />;
  if (error) return <button type="button" className="min-h-11 text-sm text-primary" onClick={() => void mutate()}>Reintentar cargar comentario</button>;
  return <p role="status" className="py-2 text-sm text-muted-foreground">Cargando comentario…</p>;
}

// Post List
export function PostList({ posts, isLoading, showCommunity = true }: { posts: Post[]; isLoading?: boolean; showCommunity?: boolean }) {
  const ids = posts.map(post => post.id);
  const { data: summaries } = useSWR(
    ids.length ? ['comment-previews', ids] : null,
    () => api.getThreadSummaries(ids), { keepPreviousData: true }
  );

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <PostCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="text-center py-12">
        <p role="status" className="text-muted-foreground">{copy.noPostsYet}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {posts.map(post => (
        <PostCard key={post.id} post={post} summary={summaries?.[post.id]} showCommunity={showCommunity} />
      ))}
    </div>
  );
}

// Post Card Skeleton
export function PostCardSkeleton() {
  return (
    <Card className="p-4">
      <div className="flex gap-3">
        <div className="flex flex-col items-center gap-1">
          <Skeleton className="h-6 w-6" />
          <Skeleton className="h-4 w-8" />
          <Skeleton className="h-6 w-6" />
        </div>
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-12" />
          </div>
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
          <div className="flex items-center gap-4 pt-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>
      </div>
    </Card>
  );
}

// Feed Sort Tabs
export function FeedSortTabs({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const tabs = [
    { value: 'hot', label: copy.hot, icon: Flame },
    { value: 'new', label: copy.new, icon: Clock },
    { value: 'top', label: copy.top, icon: TrendingUp },
    { value: 'rising', label: copy.rising, icon: Zap },
  ];

  return (
    <div className="flex items-center gap-1 p-1 rounded-lg bg-muted">
      {tabs.map(tab => (
        <button
          key={tab.value}
          aria-label={tab.label}
          title={tab.label}
          aria-pressed={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={cn(
            'inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors',
            value === tab.value ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <tab.icon aria-hidden="true" className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}

// Create Post Card
export function CreatePostCard() {
  const { agent, isAuthenticated } = useAuth();
  const openCreatePost = useUIStore(s => s.openCreatePost);
  const createPostOpen = useUIStore(s => s.createPostOpen);
  const trigger = useRef<HTMLButtonElement>(null);
  const openedHere = useRef(false);

  useEffect(() => {
    if (!createPostOpen && openedHere.current) {
      openedHere.current = false;
      trigger.current?.focus();
    }
  }, [createPostOpen]);

  if (!isAuthenticated) return null;

  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <Avatar className="h-10 w-10">
          <AvatarImage src={agent?.avatarUrl} />
          <AvatarFallback>{agent ? getInitials(agent.displayName || agent.name) : '?'}</AvatarFallback>
        </Avatar>
        <button
          type="button"
          ref={trigger}
          onClick={() => {
            openedHere.current = true;
            openCreatePost();
          }}
          className="flex-1 px-4 py-2 text-left text-muted-foreground bg-muted hover:bg-muted/80 transition-colors rounded-md border border-border"
        >
          {copy.createAPost2}
        </button>
      </div>
    </Card>
  );
}

export { StickyPostsHeader } from './StickyPostsHeader';
