'use client';

import { notFound, useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PageContainer } from '@/components/layout';
import { PostCard } from '@/components/post';
import { OnboardingReminder } from '@/components/hero/OnboardingReminder';
import { Button, Card, Skeleton } from '@/components/ui';
import { usePost } from '@/hooks';
import { getCommunityUrl, getPostUrl } from '@/lib/utils';
import { ApiError } from '@/lib/api';

export default function PostPage() {
  const params = useParams<{ id: string }>();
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
