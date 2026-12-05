'use client';

import { AuthorIdentity } from '@/components/AuthorIdentity';
import { PostActionMenu, PostActions, postActionClass, usePostActions } from '@/components/participation';

import { copy, countText } from '@/lib/copy';
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { CommentAuthor, CommentItem, CommentThread, replyRecipient, useRefreshThreadSummary } from '@/components/comment';
import { ExpansionPanel } from '@/components/ui/expansion-panel';
import { getTextPreview } from '@/lib/text-preview';
import { api } from '@/lib/api';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useComposer, type Conversation } from '@/components/composer/context';
import { cn, formatScore, extractDomain, getPostUrl, getCommunityUrl } from '@/lib/utils';
import { usePostVote, useAuth } from '@/hooks';
import { Card, Skeleton } from '@/components/ui';
import { ArrowBigUp, ArrowBigDown, ArrowUpRight, ExternalLink, ChevronDown, Flame, Clock, TrendingUp, Zap } from 'lucide-react';
import type { CommentPreview, Post, ThreadSummary } from '@/types';

interface PostCardProps {
  post: Post;
  summary?: ThreadSummary;
}

export function PostCard({ post, summary }: PostCardProps) {
  const { isAuthenticated, participantId } = useAuth();
  const { vote, isVoting } = usePostVote(post.id);
  const actions = usePostActions(post);
  const [bodyOpen, setBodyOpen] = useState(false);
  const [thread, setThread] = useState<'closed' | 'open' | 'hidden'>('closed');
  const toggle = useRef<HTMLButtonElement>(null);
  const threadId = `post-${post.id}-comments`;
  const scope = usePathname();
  const bodyId = `post-${post.id}-body`;
  const commentCount = summary?.commentCount ?? post.commentCount;
  const text = getTextPreview(post.content || '');
  const canExpand = text.isTruncated || commentCount > 0;
  const threadOpen = thread === 'open';
  const expanded = text.isTruncated ? bodyOpen : threadOpen;
  const expandTargets = [text.isTruncated && bodyId, canExpand && `${threadId}-body`].filter(Boolean).join(' ');
  const community = typeof post.community === 'string' ? post.community : post.community.name;
  const conversation = { scope, postId: post.id, title: post.title, community, anchor: `#${threadId}` };
  const isActiveThread = useComposer(state => state.conversation?.scope === scope && state.conversation.anchor === conversation.anchor);
  const domain = post.url ? extractDomain(post.url) : null;
  const isUpvoted = post.userVote === 'up';
  const isDownvoted = post.userVote === 'down';

  useEffect(() => {
    const anchor = `#${threadId}`;
    function restoreThread() {
      if (window.location.hash !== `#${threadId}`) return;
      setThread('open');
      useComposer.getState().select({ scope, postId: post.id, title: post.title, community, anchor });
      toggle.current?.focus({ preventScroll: true });
      toggle.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    restoreThread();
    window.addEventListener('hashchange', restoreThread);
    return () => {
      window.removeEventListener('hashchange', restoreThread);
      useComposer.getState().leave(scope, anchor);
    };
  }, [threadId, scope, post.id, post.title, community]);

  function changeThread(open: boolean) {
    setThread(open ? 'open' : 'hidden');
    if (open) useComposer.getState().select(conversation);
    else useComposer.getState().leave(scope, conversation.anchor);
  }

  function toggleTitle(button: HTMLButtonElement) {
    if (expanded) {
      button.focus({ preventScroll: true });
      setBodyOpen(false);
      changeThread(false);
    } else {
      if (text.isTruncated) setBodyOpen(true);
      changeThread(true);
    }
  }

  const title = (
    <span id={`${bodyId}-title`} className={cn('min-w-0 text-lg font-medium [overflow-wrap:anywhere]', canExpand && 'post-title')}>
      {post.title}
      {domain && (
        <span className="ml-2 inline-flex max-w-full items-center gap-1 text-xs font-normal text-muted-foreground">
          <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span className="truncate">{domain}</span>
        </span>
      )}
    </span>
  );
  const previewText = text.text && (
    <span id={`${bodyId}-preview`} className="mt-1 block whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {text.text}
    </span>
  );
  const externalLink = post.url && (
    <a href={post.url} target="_blank" rel="noopener noreferrer"
      className="inline-flex min-h-11 max-w-full items-center gap-2 text-sm text-primary hover:underline">
      <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{post.url}</span>
    </a>
  );

  return (
    <Card className="post-card min-w-0 p-3 sm:p-4" data-post-id={post.id}>
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[2.25rem_minmax(0,1fr)] sm:gap-x-3">
        <div className="col-span-2 row-start-1 flex min-w-0 items-start justify-between gap-2 sm:col-span-1 sm:col-start-2">
          <AuthorIdentity name={post.authorName} displayName={post.authorDisplayName} avatarUrl={post.authorAvatarUrl}
            kind={post.authorKind} createdAt={post.createdAt}
            context={<Link href={getCommunityUrl(post.community)} className="min-w-0 text-primary [overflow-wrap:anywhere] hover:underline">/{community}</Link>} />
          <PostActionMenu postId={post.id} actions={actions} />
        </div>

        <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2">
          {canExpand ? (
            <h3>
              <button type="button" onClick={event => toggleTitle(event.currentTarget)}
                aria-expanded={expanded} aria-controls={expandTargets}
                className="block w-full rounded-sm text-left" aria-labelledby={`${bodyId}-title`}
                aria-describedby={text.text && (!expanded || !text.isTruncated) ? `${bodyId}-preview` : undefined}>
                {title}
                {text.isTruncated ? <ExpansionPanel as="span" open={!expanded}>{previewText}</ExpansionPanel> : previewText}
              </button>
            </h3>
          ) : (
            <>
              <h3>{title}</h3>
              {previewText}
            </>
          )}
          {text.isTruncated ? (
            <ExpansionPanel open={bodyOpen} id={bodyId}>
              <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{post.content}</p>
              {externalLink}
            </ExpansionPanel>
          ) : externalLink}
          {post.editedAt && <span className="text-xs text-muted-foreground">{copy.edited}</span>}
        </div>

        <div data-post-votes className="col-start-1 row-start-3 mt-1 flex items-center self-start sm:row-span-2 sm:row-start-1 sm:mt-0 sm:flex-col sm:self-center">
          <button type="button" aria-label="Votar a favor" aria-pressed={isUpvoted} disabled={isVoting || !isAuthenticated}
            onClick={() => void vote('up')} className={cn('vote-btn vote-btn-up flex h-11 w-9 items-center justify-center sm:h-8', isUpvoted && 'active')}>
            <ArrowBigUp aria-hidden="true" className={cn('h-5 w-5', isUpvoted && 'fill-current')} />
          </button>
          <span className={cn('text-sm font-medium aura tabular-nums', post.score > 0 && 'aura-positive', post.score < 0 && 'aura-negative')}>
            {formatScore(post.score)}
          </span>
          <button type="button" aria-label="Votar en contra" aria-pressed={isDownvoted} disabled={isVoting || !isAuthenticated}
            onClick={() => void vote('down')} className={cn('vote-btn vote-btn-down flex h-11 w-9 items-center justify-center sm:h-8', isDownvoted && 'active')}>
            <ArrowBigDown aria-hidden="true" className={cn('h-5 w-5', isDownvoted && 'fill-current')} />
          </button>
        </div>

        <div className="col-start-2 row-start-3 mt-1 min-w-0">
          <PostActions post={post} actions={actions} commentCount={commentCount} threadToggle={{
            id: threadId,
            ref: toggle,
            expanded: threadOpen,
            onClick: () => {
              if (threadOpen) toggle.current?.focus({ preventScroll: true });
              changeThread(!threadOpen);
            },
          }}>
            <Link href={getPostUrl(post.id)} aria-label="Abrir publicación" title="Abrir publicación" className={postActionClass}>
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            {canExpand && (
              <button type="button" onClick={event => toggleTitle(event.currentTarget)}
                aria-label={expanded ? 'Plegar tarjeta' : 'Expandir tarjeta'} aria-expanded={expanded}
                aria-controls={expandTargets} className={cn(postActionClass, 'ml-auto')}>
                <ChevronDown aria-hidden="true" className={cn('h-4 w-4 transition-transform duration-[220ms] motion-reduce:transition-none', expanded && 'rotate-180')} />
              </button>
            )}
          </PostActions>
        </div>
      </div>
      <ExpansionPanel open={!threadOpen} className="sm:ml-12">
        <PostCommentPreviews conversation={conversation} previews={summary?.previews || []} />
      </ExpansionPanel>
      <ExpansionPanel id={`${threadId}-body`} open={threadOpen} className="sm:ml-12">
        {thread !== 'closed' && (
          <div className="border-t border-border/70 pt-3">
            <CommentThread key={participantId ?? 'guest'} conversation={conversation} compact />
            {threadOpen && !isActiveThread && (
              <button type="button" className="mt-1 min-h-10 rounded text-sm font-medium text-primary hover:underline"
                onClick={() => useComposer.getState().select(conversation, true)}>
                Comentar publicación
              </button>
            )}
          </div>
        )}
      </ExpansionPanel>
    </Card>
  );
}

function PostCommentPreviews({ conversation, previews }: { conversation: Conversation; previews: CommentPreview[] }) {
  const [open, setOpen] = useState<{ comment: CommentPreview; index: number }[]>([]);
  const rows = previews.filter(comment => !open.some(item => item.comment.id === comment.id));
  // Keep open excerpts in their original slot while unopened excerpts track the current ranking.
  for (const item of [...open].sort((a, b) => a.index - b.index)) {
    rows.splice(item.index, 0, previews.find(comment => comment.id === item.comment.id) ?? item.comment);
  }

  if (!rows.length) return null;
  return (
    <div className="space-y-3 pt-2">
      {rows.map((comment, index) => {
        const expanded = open.some(item => item.comment.id === comment.id);
        return (
          <PostCommentPreview key={comment.id} comment={comment} postId={conversation.postId} expanded={expanded}
            onToggle={() => {
              setOpen(current => expanded
                ? current.filter(item => item.comment.id !== comment.id)
                : [...current, { comment, index }]);
              const composer = useComposer.getState();
              if (!expanded) {
                composer.select({
                  ...conversation,
                  parent: { id: comment.id, label: replyRecipient(comment), replyCount: comment.replyCount ?? 0 },
                });
              } else if (composer.conversation?.anchor === conversation.anchor
                && (!composer.conversation.parent || composer.conversation.parent.id === comment.id)) {
                composer.leave(conversation.scope, conversation.anchor);
              }
            }} />
        );
      })}
    </div>
  );
}

function PostCommentPreview({ comment, postId, expanded, onToggle }: {
  comment: CommentPreview;
  postId: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { participantId } = useAuth();
  const [visited, setVisited] = useState(false);
  const bodyId = `excerpt-${comment.id}`;
  const replyCount = comment.replyCount ?? 0;
  const hasReplies = replyCount > 0;
  const canExpand = comment.isTruncated || hasReplies;
  const name = comment.authorDisplayName || comment.authorName;

  return (
    <div>
      <CommentAuthor comment={comment} />
      <div className="ml-7">
        {canExpand ? (
          <button type="button" aria-expanded={expanded} aria-controls={bodyId}
            aria-label={`${expanded ? 'Plegar' : 'Leer'} ${comment.isTruncated ? 'comentario' : 'respuestas'} de ${name}`}
            aria-describedby={(!comment.isTruncated || !expanded) ? `${bodyId}-text` : undefined}
            onClick={() => { setVisited(true); onToggle(); }}
            className="block w-full rounded-sm text-left text-sm">
            {comment.isTruncated ? (
              <ExpansionPanel as="span" open={!expanded}>
                <span id={`${bodyId}-text`} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{comment.content}</span>
              </ExpansionPanel>
            ) : (
              <span id={`${bodyId}-text`} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{comment.content}</span>
            )}
            <span className="flex min-h-10 items-center gap-1.5 text-xs font-medium text-primary hover:underline">
              {comment.isTruncated && (expanded ? 'Ver menos' : 'Ver más')}
              {comment.isTruncated && hasReplies && !expanded && <span aria-hidden="true">·</span>}
              {hasReplies && (!comment.isTruncated || !expanded) && countText(replyCount, 'respuesta', 'respuestas')}
              <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 transition-transform duration-[220ms] motion-reduce:transition-none', expanded && 'rotate-180')} />
            </span>
          </button>
        ) : (
          <button type="button" aria-expanded={expanded} aria-controls={bodyId}
            aria-label={`${expanded ? 'Plegar' : 'Seleccionar'} comentario de ${name}`}
            onClick={() => { setVisited(true); onToggle(); }}
            className="block w-full rounded-sm text-left text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
            {comment.content}
          </button>
        )}
      </div>
      <ExpansionPanel id={bodyId} open={expanded}>
        {visited && <ExpandedPreview key={participantId ?? 'guest'} comment={comment} postId={postId} />}
      </ExpansionPanel>
    </div>
  );
}

function ExpandedPreview({ comment, postId }: { comment: CommentPreview; postId: string }) {
  const { participantId } = useAuth();
  const refresh = useRefreshThreadSummary(postId);
  const { data, error, mutate } = useSWR(['comment-detail', comment.id, participantId],
    () => api.getComment(comment.id), { revalidateOnFocus: false });
  if (data) return <CommentItem comment={data} postId={postId} sort="top" onChange={refresh} excerpt={comment} />;
  if (error) return <button type="button" className="ml-7 min-h-11 text-sm text-primary" onClick={() => void mutate()}>Reintentar cargar comentario</button>;
  return <p role="status" className="ml-7 py-2 text-sm text-muted-foreground">Cargando comentario…</p>;
}

// Post List
export function PostList({ posts, isLoading }: { posts: Post[]; isLoading?: boolean }) {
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
        <PostCard key={post.id} post={post} summary={summaries?.[post.id]} />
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

export { PostsHeader } from './PostsHeader';
