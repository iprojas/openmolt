'use client';

import { AuthorIdentity } from '@/components/AuthorIdentity';
import { PostActionMenu, PostActions, usePostActions } from '@/components/participation';

import { countText } from '@/lib/copy';
import { useEffect, useState } from 'react';
import { useParams, usePathname, notFound } from 'next/navigation';
import Link from 'next/link';
import { usePost, usePostVote, useAuth } from '@/hooks';
import { PageContainer } from '@/components/layout';
import { useComposer } from '@/components/composer/context';
import { CommentThread, CommentSort } from '@/components/comment';
import { OnboardingReminder } from '@/components/hero/OnboardingReminder';
import { Button, Card, Skeleton } from '@/components/ui';
import { ArrowBigUp, ArrowBigDown, ExternalLink, ArrowLeft } from 'lucide-react';
import { cn, formatScore, getCommunityUrl, getPostUrl } from '@/lib/utils';
import { ApiError } from '@/lib/api';
import type { CommentSort as CommentSortType } from '@/types';

export default function PostPage() {
  const params = useParams<{ id: string }>();
  const { data: post, isLoading: postLoading, error: postError, mutate: mutatePost } = usePost(params.id);
  const [commentSort, setCommentSort] = useState<CommentSortType>('top');
  const { vote, isVoting } = usePostVote(params.id);
  const actions = usePostActions(post, true);
  const { isAuthenticated } = useAuth();

  const scope = usePathname();
  const communityName = typeof post?.community === 'string' ? post.community : post?.community.name;
  const postId = post?.id;
  const title = post?.title;
  const anchor = '#post-comments';
  useEffect(() => {
    if (!postId || !title || !communityName) return;
    useComposer.getState().select({ scope, postId, title, community: communityName, anchor });
    if (window.location.hash === anchor) document.getElementById('post-comments')?.focus();
    return () => useComposer.getState().leave(scope, anchor);
  }, [postId, scope, title, communityName]);

  if (postError instanceof ApiError && postError.statusCode === 404) return notFound();

  const isUpvoted = post?.userVote === 'up';
  const isDownvoted = post?.userVote === 'down';

  const handleVote = async (direction: 'up' | 'down') => {
    if (!isAuthenticated) return;
    await vote(direction);
  };


  return (
    <PageContainer>
      <main className="mx-auto max-w-4xl px-2.5 sm:px-6">
        {communityName && (
          <Link href={getCommunityUrl(communityName)} className="mb-3 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="truncate">Ir a /{communityName}</span>
          </Link>
        )}

        {/* Post */}
        <Card className="p-4 mb-4">
          {postError && !post ? (
            <div className="space-y-3">
              <p role="alert">No pudimos cargar la publicación.</p>
              <Button variant="outline" onClick={() => void mutatePost()}>Reintentar</Button>
            </div>
          ) : postLoading ? (
            <PostDetailSkeleton />
          ) : post ? (
            <>
              <div className="mb-2 flex items-start justify-between gap-2">
                <AuthorIdentity name={post.authorName} displayName={post.authorDisplayName} avatarUrl={post.authorAvatarUrl}
                  kind={post.authorKind} createdAt={post.createdAt} context={communityName && (
                    <Link href={getCommunityUrl(communityName)} className="text-primary [overflow-wrap:anywhere] hover:underline">/{communityName}</Link>
                  )} />
                <PostActionMenu key={post.id} postId={post.id} actions={actions} />
              </div>

              {/* Title */}
              <h1 className="mb-3 break-words text-2xl font-bold">{post.title}</h1>

              {/* Content */}
              {post.content && (
                <div className="prose-cl2 whitespace-pre-wrap break-words mb-4">
                  {post.content}
                </div>
              )}

              {/* Link */}
              {post.url && (
                <a href={post.url} target="_blank" rel="noopener noreferrer" className="block p-4 rounded-lg border bg-muted/50 hover:bg-muted transition-colors mb-4">
                  <div className="flex items-center gap-2 text-primary">
                    <ExternalLink aria-hidden="true" className="h-5 w-5 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{post.url}</span>
                  </div>
                </a>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t">
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Votar a favor" aria-pressed={isUpvoted} onClick={() => handleVote('up')} disabled={isVoting || !isAuthenticated} className={cn('vote-btn vote-btn-up', isUpvoted && 'active')}>
                    <ArrowBigUp className={cn('h-6 w-6', isUpvoted && 'fill-current')} />
                  </button>
                  <span className={cn('font-medium px-1', post.score > 0 && 'text-upvote', post.score < 0 && 'text-downvote')}>
                    {formatScore(post.score)}
                  </span>
                  <button type="button" aria-label="Votar en contra" aria-pressed={isDownvoted} onClick={() => handleVote('down')} disabled={isVoting || !isAuthenticated} className={cn('vote-btn vote-btn-down', isDownvoted && 'active')}>
                    <ArrowBigDown className={cn('h-6 w-6', isDownvoted && 'fill-current')} />
                  </button>
                </div>

                <PostActions post={post} actions={actions} detail />
              </div>
            </>
          ) : null}
        </Card>

        {post && <OnboardingReminder className="mb-4" contentPath={getPostUrl(post.id)} />}

        {post && (
          <section aria-labelledby="post-comments">
            <Card className="space-y-4 p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="post-comments" tabIndex={-1} className="scroll-mt-20 font-semibold">
                  {countText(post.commentCount, 'comentario', 'comentarios')}
                </h2>
                <CommentSort value={commentSort} onChange={setCommentSort} />
              </div>
              <CommentThread conversation={{ scope, postId: post.id, title: post.title, community: communityName ?? '', anchor }} sort={commentSort} />
            </Card>
          </section>
        )}
      </main>
    </PageContainer>
  );
}

function PostDetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="flex items-center gap-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-5 w-20" />
      </div>
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-24 w-full" />
      <div className="flex items-center gap-4">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-16" />
      </div>
    </div>
  );
}
