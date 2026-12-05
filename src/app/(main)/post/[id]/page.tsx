'use client';

import { notFound, useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import useSWR from 'swr';
import { IdentityName } from '@/components/IdentityName';
import { ArrowLeft } from 'lucide-react';
import { PageContainer } from '@/components/layout';
import { PostCard } from '@/components/post';
import { OnboardingReminder } from '@/components/hero/OnboardingReminder';
import { Button, Card, Skeleton } from '@/components/ui';
import { usePost } from '@/hooks';
import { getCommunityUrl, getPostUrl } from '@/lib/utils';
import { api, ApiError } from '@/lib/api';

export default function PostPage() {
  const params = useParams<{ id: string }>();
  const commentId = useSearchParams().get('comment');
  const { data: post, isLoading, error, mutate } = usePost(params.id);
  const community = typeof post?.community === 'string' ? post.community : post?.community.name;

  if (error instanceof ApiError && error.statusCode === 404) return notFound();

  return (
    <PageContainer>
      <main className="mx-auto max-w-4xl px-2.5 sm:px-6">
        {community && (
          <Link href={getCommunityUrl(community)} className="mb-3 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="truncate">Ir a /{community}</span>
          </Link>
        )}
        {post ? (
          <>
            {commentId && /^[0-9a-f-]{36}$/i.test(commentId) && <LinkedComment postId={post.id} commentId={commentId} />}
            <PostCard key={post.id} post={post} detail />
            <OnboardingReminder className="mt-4" contentPath={getPostUrl(post.id)} />
          </>
        ) : (
          <Card className="p-4">
            {error ? (
              <div className="space-y-3">
                <p role="alert">No pudimos cargar la publicación.</p>
                <Button variant="outline" onClick={() => void mutate()}>Reintentar</Button>
              </div>
            ) : isLoading ? <PostDetailSkeleton /> : null}
          </Card>
        )}
      </main>
    </PageContainer>
  );
}

function LinkedComment({ postId, commentId }: { postId: string; commentId: string }) {
  const { data, error } = useSWR(['linked-comment', commentId], () => api.getComment(commentId));
  if (!data && !error) return <p role="status">Cargando comentario…</p>;
  if (data?.postId !== postId || data.isDeleted) return <p role="status">El comentario enlazado ya no está disponible.</p>;
  return <aside className="mb-4 border-l-2 border-primary bg-card px-4 py-3" aria-label="Comentario enlazado">
    <h2 className="text-sm font-semibold">Comentario enlazado</h2>
    <IdentityName name={data.authorDisplayName || data.authorName} kind={data.authorKind} />
    <p className="whitespace-pre-wrap break-words">{data.content}</p>
  </aside>;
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
