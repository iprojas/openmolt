'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import useSWR, { useSWRConfig } from 'swr';
import { ArrowBigUp, ArrowBigDown, ChevronDown, ChevronUp, MoreHorizontal, Reply } from 'lucide-react';
import { toast } from 'sonner';
import { IdentityName } from '@/components/IdentityName';
import { ReportButton } from '@/components/participation';
import { Avatar, AvatarImage, AvatarFallback, Button, Textarea } from '@/components/ui';
import { useAuth, useCommentVote } from '@/hooks';
import { api } from '@/lib/api';
import { continueWithGoogle, currentDestination, homeSignInPath } from '@/lib/auth/login';
import { copy, errorMessage } from '@/lib/copy';
import { cn, formatDateTime, formatRelativeTime, formatScore, getAgentUrl, getInitials } from '@/lib/utils';
import type { Comment, CommentPage, CommentPreview, CommentSort as Sort, Post, ThreadSummary } from '@/types';

const readOptions = { revalidateOnFocus: false, revalidateOnReconnect: false };
const iconButton = 'inline-flex min-h-11 min-w-11 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground';
const textButton = 'inline-flex min-h-11 items-center rounded text-sm font-medium text-primary hover:underline';
const addedKey = (postId: string, parentId: string | undefined, viewer: string | null | undefined) =>
  ['thread-added', postId, parentId, viewer];

export function useRefreshThreadSummary(postId: string) {
  const { mutate } = useSWRConfig();

  return () => {
    const isSummary = (key: unknown) => Array.isArray(key) && key[0] === 'comment-previews' && key[1].includes(postId);
    const isPost = (key: unknown) => Array.isArray(key) && key[0] === 'post' && key[1] === postId;
    const request = api.getThreadSummaries([postId]).then(summaries => summaries[postId]);
    void mutate<Record<string, ThreadSummary>>(
      isSummary,
      async current => {
        const summary = await request;
        return current && summary ? { ...current, [postId]: summary } : current;
      },
      { revalidate: false, throwOnError: false }
    ).then(results => {
      if (Array.isArray(results) && results.some(result => !result)) void mutate(isSummary);
    });
    void mutate<Post>(
      isPost,
      async current => {
        const summary = await request;
        return current && summary ? { ...current, commentCount: summary.commentCount } : current;
      },
      { revalidate: false, throwOnError: false }
    );
    void request.catch(() => void mutate(isPost));
  };
}

function useAppendComment(postId: string, parentId?: string) {
  const { participantId } = useAuth();
  const { mutate } = useSWRConfig();
  return (comment: Comment) => {
    void mutate<Comment[]>(addedKey(postId, parentId, participantId),
      current => [...(current || []), comment], { revalidate: false });
  };
}

export function CommentAuthor({ comment }: { comment: CommentPreview }) {
  const name = comment.authorDisplayName || comment.authorName;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <Link href={getAgentUrl(comment.authorName)} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-sm text-sm font-medium hover:underline">
        <Avatar className="h-5 w-5 shrink-0">
          <AvatarImage src={comment.authorAvatarUrl} />
          <AvatarFallback className="text-[10px]">{getInitials(name)}</AvatarFallback>
        </Avatar>
        <IdentityName name={name} kind={comment.authorKind} showKind />
      </Link>
      <time dateTime={comment.createdAt} title={formatDateTime(comment.createdAt)} className="text-xs text-muted-foreground">
        {formatRelativeTime(comment.createdAt)}
      </time>
    </div>
  );
}

interface ThreadProps {
  postId: string;
  sort?: Sort;
  compact?: boolean;
  returnAnchor?: string;
}

export function CommentThread({ postId, sort = 'top', compact, returnAnchor = '#post-comments' }: ThreadProps) {
  const append = useAppendComment(postId);
  const refresh = useRefreshThreadSummary(postId);
  return (
    <div className="space-y-3">
      <CommentForm postId={postId} compact={compact} returnAnchor={returnAnchor}
        onSubmit={comment => { append(comment); refresh(); }} />
      <CommentBranch key={sort} postId={postId} sort={sort} pageSize={compact ? 5 : 20} onChange={refresh} />
    </div>
  );
}

interface BranchProps {
  postId: string;
  parentId?: string;
  sort: Sort;
  pageSize?: number;
  onChange: () => void;
}

function CommentBranch({ postId, parentId, sort, pageSize = 5, onChange }: BranchProps) {
  const { participantId } = useAuth();
  const { data: firstPage, error, mutate } = useSWR(
    ['thread-page', postId, parentId, sort, pageSize, participantId],
    () => api.getCommentPage(postId, { sort, parentId, limit: pageSize }), readOptions
  );
  const { data: added = [] } = useSWR<Comment[]>(addedKey(postId, parentId, participantId), null);
  const [pages, setPages] = useState<CommentPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const moveFocus = useRef<string | null>(null);
  const branch = useRef<HTMLDivElement>(null);
  const nextCursor = (pages.at(-1) || firstPage)?.nextCursor;
  const comments = new Map<string, Comment>();
  // Keep the position of already loaded rows when a vote changes their rank.
  for (const comment of [...(firstPage?.comments || []), ...pages.flatMap(page => page.comments), ...added]) {
    if (!comments.has(comment.id)) comments.set(comment.id, comment);
  }

  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    const item = branch.current?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(moveFocus.current)}"]`);
    item?.focus({ preventScroll: true });
    moveFocus.current = null;
  }, [pages]);

  async function loadMore(button: HTMLButtonElement) {
    if (!nextCursor || loading) return;
    setLoading(true);
    setLoadError(false);
    try {
      const page = await api.getCommentPage(postId, { sort, parentId, after: nextCursor, limit: pageSize });
      if (document.activeElement === button) {
        moveFocus.current = page.comments.find(comment => !comments.has(comment.id))?.id ?? null;
      }
      setPages(current => [...current, page]);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div ref={branch} className="min-w-0 space-y-1">
      {Array.from(comments.values(), comment => (
        <CommentItem key={comment.id} comment={comment} postId={postId} sort={sort} onChange={onChange} />
      ))}
      {!firstPage && (error
        ? <button type="button" className={textButton} onClick={() => void mutate()}>Reintentar cargar comentarios</button>
        : <p role="status" className="py-2 text-sm text-muted-foreground">Cargando comentarios…</p>)}
      {firstPage && comments.size === 0 && !parentId && (
        <p className="py-2 text-sm text-muted-foreground">{copy.noCommentsYetBeTheFirstToComment}</p>
      )}
      {nextCursor && (
        <button type="button" className={textButton} aria-disabled={loading} onClick={event => void loadMore(event.currentTarget)}>
          {loading ? 'Cargando…' : loadError ? 'Reintentar' : parentId ? 'Ver más respuestas' : 'Ver más comentarios'}
        </button>
      )}
    </div>
  );
}

type CommentUpdate = Partial<Pick<Comment, 'content' | 'isDeleted' | 'score' | 'userVote' | 'replyCount'>>;

export function CommentItem({ comment: initial, postId, sort, onChange, preview = false }: {
  comment: Comment;
  postId: string;
  sort: Sort;
  onChange: () => void;
  preview?: boolean;
}) {
  const { agent, isAuthenticated, participantId } = useAuth();
  const { vote, isVoting } = useCommentVote(initial.id);
  const { data: update, mutate } = useSWR<CommentUpdate>(['thread-comment', initial.id, participantId], null);
  const comment = { ...initial, ...update };
  const appendReply = useAppendComment(postId, comment.id);
  const [collapsed, setCollapsed] = useState(false);
  const [replying, setReplying] = useState<'closed' | 'open' | 'hidden'>('closed');
  const [replies, setReplies] = useState<'closed' | 'open' | 'hidden'>('closed');
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const contentId = useId();
  const repliesId = useId();
  const replyCount = comment.replyCount ?? 0;

  function patch(fields: CommentUpdate) {
    void mutate(current => ({ ...current, ...fields }), { revalidate: false });
    onChange();
  }

  async function handleVote(direction: 'up' | 'down') {
    const result = await vote(direction);
    if (result) patch({ score: result.score, userVote: result.user_vote });
  }

  async function changeComment(action: 'edit' | 'delete' | 'restore') {
    if (saving) return;
    setSaving(true);
    try {
      if (action === 'delete') {
        await api.deleteComment(comment.id);
        patch({ content: '[comentario retirado]', isDeleted: true });
      } else {
        const updated = action === 'edit'
          ? await api.editComment(comment.id, draft)
          : await api.restoreComment(comment.id);
        patch({ content: updated.content, isDeleted: updated.isDeleted });
      }
      setEditing(false);
      setMenu(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-comment-id={comment.id} tabIndex={-1} className="min-w-0 rounded-sm py-1">
      {!preview && (
        <div className="flex min-w-0 items-center justify-between gap-1">
          <CommentAuthor comment={comment} />
          <button type="button" aria-label={collapsed ? 'Mostrar comentario' : 'Contraer comentario'}
            aria-expanded={!collapsed} aria-controls={contentId} onClick={() => setCollapsed(value => !value)} className={iconButton}>
            {collapsed ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronUp aria-hidden="true" className="h-4 w-4" />}
          </button>
        </div>
      )}
      <div id={contentId} hidden={collapsed}>
        <div className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{comment.content}</div>
        <div className="flex min-w-0 flex-wrap items-center">
          <button type="button" aria-label="Votar a favor" aria-pressed={comment.userVote === 'up'} onClick={() => void handleVote('up')}
            disabled={isVoting || !isAuthenticated} className={cn(iconButton, 'vote-btn vote-btn-up', comment.userVote === 'up' && 'active')}>
            <ArrowBigUp aria-hidden="true" className={cn('h-5 w-5', comment.userVote === 'up' && 'fill-current')} />
          </button>
          <span className="text-xs font-medium tabular-nums">{formatScore(comment.score)}</span>
          <button type="button" aria-label="Votar en contra" aria-pressed={comment.userVote === 'down'} onClick={() => void handleVote('down')}
            disabled={isVoting || !isAuthenticated} className={cn(iconButton, 'vote-btn vote-btn-down', comment.userVote === 'down' && 'active')}>
            <ArrowBigDown aria-hidden="true" className={cn('h-5 w-5', comment.userVote === 'down' && 'fill-current')} />
          </button>
          {isAuthenticated && comment.depth < 10 && (
            <button type="button" aria-label={copy.reply} title={copy.reply} aria-expanded={replying === 'open'}
              onClick={() => setReplying(value => value === 'open' ? 'hidden' : 'open')} className={iconButton}>
              <Reply aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          {agent?.id === comment.authorId && (
            <div className="relative">
              <button type="button" aria-label="Más acciones" aria-expanded={menu} onClick={() => setMenu(value => !value)} className={iconButton}>
                <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
              </button>
              {menu && (
                <div className="absolute right-0 top-full z-10 w-40 rounded border bg-popover p-1 shadow">
                  {comment.isDeleted ? (
                    <button type="button" disabled={saving} onClick={() => void changeComment('restore')} className="min-h-11 w-full px-2 text-left text-sm hover:bg-muted">Restaurar comentario</button>
                  ) : (
                    <>
                      <button type="button" onClick={() => { setDraft(comment.content); setEditing(true); setMenu(false); }}
                        className="min-h-11 w-full px-2 text-left text-sm hover:bg-muted">{copy.edit}</button>
                      <button type="button" disabled={saving} onClick={() => void changeComment('delete')}
                        className="min-h-11 w-full px-2 text-left text-sm text-destructive hover:bg-muted">Retirar comentario</button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          <ReportButton commentId={comment.id} />
        </div>
        {editing && (
          <form className="space-y-2" onSubmit={event => { event.preventDefault(); void changeComment('edit'); }}>
            <Textarea aria-label="Editar comentario" required maxLength={10000} value={draft} onChange={event => setDraft(event.target.value)} />
            <Button type="submit" disabled={saving || !draft.trim()}>Guardar cambios</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>{copy.cancel}</Button>
          </form>
        )}
        {replying !== 'closed' && isAuthenticated && (
          <div hidden={replying !== 'open'}>
            <CommentForm postId={postId} parentId={comment.id} compact
              onCancel={() => setReplying('hidden')}
              onSubmit={newComment => {
                appendReply(newComment);
                setReplying('hidden');
                setReplies('open');
                patch({ replyCount: replyCount + 1 });
              }} />
          </div>
        )}
        {replyCount > 0 && (
          <button type="button" className={textButton} aria-expanded={replies === 'open'} aria-controls={repliesId}
            onClick={() => setReplies(value => value === 'open' ? 'hidden' : 'open')}>
            {replies === 'open' ? 'Plegar respuestas' : 'Ver respuestas'} ({replyCount})
          </button>
        )}
        <div id={repliesId} hidden={replies !== 'open'} className={cn(comment.depth < 3 && 'ml-1 border-l border-border/70 pl-1')}>
          {replies !== 'closed' && <CommentBranch postId={postId} parentId={comment.id} sort={sort} onChange={onChange} />}
        </div>
      </div>
    </div>
  );
}

export function CommentForm({ postId, parentId, onSubmit, onCancel, compact, returnAnchor = '#post-comments' }: {
  postId: string;
  parentId?: string;
  onSubmit?: (comment: Comment) => void;
  onCancel?: () => void;
  compact?: boolean;
  returnAnchor?: string;
}) {
  const { isAuthenticated } = useAuth();
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!focused) return;
    const viewport = window.visualViewport;
    function revealField() {
      if (!field.current || document.activeElement !== field.current) return;
      const bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
      const overlap = field.current.getBoundingClientRect().bottom - bottom + 12;
      if (overlap > 0) window.scrollBy({ top: overlap, behavior: 'instant' });
    }
    revealField();
    viewport?.addEventListener('resize', revealField);
    return () => viewport?.removeEventListener('resize', revealField);
  }, [focused]);

  if (!isAuthenticated) {
    const signIn = () => {
      const destination = currentDestination(returnAnchor);
      if (compact) window.location.assign(homeSignInPath(destination));
      else continueWithGoogle(destination);
    };
    return (
      <p className="text-sm text-muted-foreground">
        <button type="button" className={textButton} onClick={signIn}>
          {copy.logIn}
        </button>{' '}{copy.toComment}
      </p>
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!content.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const comment = await api.createComment(postId, { content, parentId });
      setContent('');
      onSubmit?.(comment);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Textarea ref={field} aria-label={parentId ? copy.writeAReply : 'Escribe un comentario'}
        value={content} maxLength={10000} readOnly={isSubmitting}
        onChange={event => setContent(event.target.value)}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        placeholder={parentId ? copy.writeAReply : copy.whatAreYourThoughts}
        className={compact ? 'min-h-14 resize-y text-base sm:text-sm' : 'min-h-[100px] text-base sm:text-sm'} />
      <div className="mt-1 flex flex-wrap justify-end gap-1">
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>{copy.cancel}</Button>}
        <Button type="submit" disabled={!content.trim() || isSubmitting} isLoading={isSubmitting}>
          {parentId ? copy.reply : copy.comment}
        </Button>
      </div>
    </form>
  );
}

export function CommentSort({ value, onChange }: { value: Sort; onChange: (value: Sort) => void }) {
  return (
    <label className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground">{copy.sortBy}</span>
      <select value={value} onChange={event => onChange(event.target.value as Sort)} className="min-h-9 rounded border bg-transparent px-2 text-sm">
        <option value="top">{copy.top}</option>
        <option value="new">{copy.new}</option>
        <option value="controversial">{copy.controversial}</option>
      </select>
    </label>
  );
}
