'use client';

import type { CSSProperties } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import useSWR from 'swr';
import { ArrowUpRight, ExternalLink, Flame, Clock, TrendingUp, Zap } from 'lucide-react';
import { AuthorIdentity } from '@/components/AuthorIdentity';
import { CommentSort, CommentThread } from '@/components/comment';
import { useComposer } from '@/components/composer/context';
import { ConversationChevron, ConversationNode, ConversationText, conversationRevealDuration } from '@/components/conversation';
import { PostActionMenu, PostActions, postActionClass, usePostActions } from '@/components/participation';
import { Card, Skeleton } from '@/components/ui';
import { ExpansionPanel } from '@/components/ui/expansion-panel';
import { usePostVote, useAuth } from '@/hooks';
import { api } from '@/lib/api';
import { copy } from '@/lib/copy';
import { getTextPreview } from '@/lib/text-preview';
import { cn, extractDomain, getPostUrl, getCommunityUrl } from '@/lib/utils';
import type { CommentSort as Sort, Post, ThreadSummary } from '@/types';

interface PostCardProps {
  post: Post;
  summary?: ThreadSummary;
  detail?: boolean;
}

export function PostCard({ post, summary, detail = false }: PostCardProps) {
  const { isAuthenticated, participantId } = useAuth();
  const { vote, isVoting } = usePostVote(post.id);
  const actions = usePostActions(post, detail);
  const [disclosure, setDisclosure] = useState<'closed' | 'open' | 'hidden'>(detail ? 'open' : 'closed');
  const [sort, setSort] = useState<Sort>('top');
  const commentAction = useRef<HTMLButtonElement>(null);
  const threadId = detail ? 'post-comments' : `post-${post.id}-comments`;
  const contentId = useId();
  const childrenId = `${threadId}-body`;
  const scope = usePathname();
  const commentCount = summary?.commentCount ?? post.commentCount;
  const content = post.content || '';
  const text = getTextPreview(content);
  const canExpand = text.isTruncated || commentCount > 0;
  const expanded = disclosure === 'open';
  const community = typeof post.community === 'string' ? post.community : post.community.name;
  const conversation = { scope, postId: post.id, title: post.title, community, anchor: `#${threadId}` };
  const isActiveThread = useComposer(state => state.conversation?.scope === scope && state.conversation.anchor === conversation.anchor);
  const domain = post.url ? extractDomain(post.url) : null;
  const Title = detail ? 'h1' : 'h3';
  const commentDelay = !detail && expanded && text.isTruncated ? conversationRevealDuration(content, text.text) : 0;

  useEffect(() => {
    const anchor = `#${threadId}`;
    const target = { scope, postId: post.id, title: post.title, community, anchor };
    function restoreThread() {
      if (window.location.hash !== anchor) return;
      setDisclosure('open');
      useComposer.getState().select(target);
      commentAction.current?.focus({ preventScroll: true });
      commentAction.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    if (detail) useComposer.getState().select(target);
    restoreThread();
    window.addEventListener('hashchange', restoreThread);
    return () => {
      window.removeEventListener('hashchange', restoreThread);
      useComposer.getState().leave(scope, anchor);
    };
  }, [detail, threadId, scope, post.id, post.title, community]);

  function toggle() {
    if (expanded) {
      setDisclosure('hidden');
      useComposer.getState().leave(scope, conversation.anchor);
    } else {
      setDisclosure('open');
      useComposer.getState().select(conversation);
    }
  }

  function selectComments() {
    setDisclosure('open');
    useComposer.getState().select(conversation, expanded || !canExpand);
  }

  return (
    <Card className="post-card min-w-0 p-3 sm:p-4" style={{
      '--conversation-thread-delay': `${commentDelay}ms`,
    } as CSSProperties}>
      <ConversationNode postId={post.id} score={post.score} userVote={post.userVote}
        votingDisabled={isVoting || !isAuthenticated} onVote={direction => void vote(direction)}
        onToggle={canExpand ? toggle : undefined}>
        <div className="flex min-w-0 items-start justify-between gap-2">
          <AuthorIdentity name={post.authorName} displayName={post.authorDisplayName} avatarUrl={post.authorAvatarUrl}
            kind={post.authorKind} createdAt={post.createdAt} compact
            context={<Link href={getCommunityUrl(post.community)} className="min-w-0 text-primary [overflow-wrap:anywhere] hover:underline">/{community}</Link>} />
          <PostActionMenu postId={post.id} actions={actions} />
        </div>

        <div id={contentId}>
          <Title className={cn('font-semibold [overflow-wrap:anywhere]', detail ? 'text-xl sm:text-2xl' : 'text-lg')}>
            {post.title}
          </Title>
          {content && <ConversationText content={content} preview={text.text} expanded={expanded} className="mt-2" revealOnExpand={!detail} />}
          {domain && (
            <a href={post.url} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-10 max-w-full items-center gap-1.5 text-sm text-primary hover:underline">
              <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{expanded ? post.url : domain}</span>
            </a>
          )}
          {post.editedAt && <span className="text-xs text-muted-foreground">{copy.edited}</span>}
        </div>

        <PostActions post={post} actions={actions} commentCount={commentCount}
          threadAction={{ id: threadId, ref: commentAction, onClick: selectComments }}>
          {!detail && (
            <Link href={getPostUrl(post.id)} aria-label="Abrir publicación" title="Abrir publicación" className={postActionClass}>
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          )}
          {canExpand && (
            <ConversationChevron expanded={expanded} controls={`${contentId} ${childrenId}`}
              onToggle={toggle} label="publicación" />
          )}
        </PostActions>

        <ExpansionPanel id={childrenId} open={expanded}
          className={cn('conversation-thread', commentDelay > 0 && 'conversation-thread-delayed')}>
          {disclosure !== 'closed' && (commentCount > 0 || detail || isActiveThread) && (
            <div data-conversation-children className="mt-2 border-t border-border/70 pt-3">
              {detail && commentCount > 0 && (
                <div className="mb-2 flex justify-end"><CommentSort value={sort} onChange={setSort} /></div>
              )}
              <CommentThread key={participantId ?? 'guest'} conversation={conversation} sort={sort}
                showComposeAction={!isActiveThread} />
            </div>
          )}
        </ExpansionPanel>
      </ConversationNode>
    </Card>
  );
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
