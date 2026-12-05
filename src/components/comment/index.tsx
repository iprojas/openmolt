'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { ArrowBigUp, ArrowBigDown, ChevronDown, MoreHorizontal, Reply } from 'lucide-react';
import { toast } from 'sonner';
import { AuthorIdentity, publicAuthorName } from '@/components/AuthorIdentity';
import { ReportButton } from '@/components/participation';
import { Button, Textarea } from '@/components/ui';
import { ExpansionPanel } from '@/components/ui/expansion-panel';
import { useAuth, useCommentVote } from '@/hooks';
import { api } from '@/lib/api';
import { useComposer, type Conversation } from '@/components/composer/context';
import { copy, countText, errorMessage } from '@/lib/copy';
import { getTextPreview } from '@/lib/text-preview';
import { cn, formatScore } from '@/lib/utils';
import type { Comment, CommentPage, CommentPreview, CommentSort as Sort, Post, ThreadSummary } from '@/types';

const readOptions = { revalidateOnFocus: false, revalidateOnReconnect: false };
const iconButton = 'inline-flex min-h-10 min-w-9 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground sm:min-h-8 sm:min-w-8';
const disclosureButton = 'inline-flex min-h-10 items-center gap-1.5 rounded-sm text-xs font-medium text-primary hover:underline';
const chevron = 'h-3.5 w-3.5 transition-transform duration-[220ms] motion-reduce:transition-none';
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

export function useCommitComment() {
  const { participantId } = useAuth();
  const { mutate } = useSWRConfig();
  return (target: Conversation, comment: Comment) => {
    void mutate<Comment[]>(addedKey(target.postId, target.parent?.id, participantId),
      current => [...(current || []), comment], { revalidate: false });
    if (target.parent) {
      const parent = target.parent;
      void mutate<CommentUpdate>(['thread-comment', parent.id, participantId],
        current => ({ ...current, replyCount: (current?.replyCount ?? parent.replyCount) + 1 }),
        { revalidate: false });
    }
  };
}

export const commentBodyClass = 'whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]';

type CommentIdentity = Pick<Comment, 'authorName' | 'authorDisplayName' | 'authorAvatarUrl' | 'authorKind' | 'createdAt'>;

export function replyRecipient(comment: CommentIdentity) {
  const name = publicAuthorName(comment.authorName, comment.authorKind, comment.authorDisplayName);
  return name === comment.authorName ? `@${name}` : name;
}

export function CommentAuthor({ comment }: { comment: CommentIdentity }) {
  return <AuthorIdentity name={comment.authorName} displayName={comment.authorDisplayName} avatarUrl={comment.authorAvatarUrl}
    kind={comment.authorKind} createdAt={comment.createdAt} compact />;
}

export function CommentThread({ conversation, sort = 'top', compact }: {
  conversation: Conversation;
  sort?: Sort;
  compact?: boolean;
}) {
  const refresh = useRefreshThreadSummary(conversation.postId);
  return <CommentBranch key={sort} postId={conversation.postId} conversation={conversation} sort={sort} pageSize={compact ? 5 : 20} onChange={refresh} />;
}

interface BranchProps {
  postId: string;
  conversation?: Conversation;
  parentId?: string;
  sort: Sort;
  pageSize?: number;
  onChange: () => void;
}

function CommentBranch({ postId, conversation, parentId, sort, pageSize = 5, onChange }: BranchProps) {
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
    <div ref={branch} className="min-w-0 space-y-2">
      {Array.from(comments.values(), comment => (
        <CommentItem key={comment.id} comment={comment} postId={postId} sort={sort} conversation={conversation} onChange={onChange} />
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

export function CommentItem({ comment: initial, postId, sort, onChange, excerpt, conversation }: {
  comment: Comment;
  postId: string;
  sort: Sort;
  onChange: () => void;
  excerpt?: CommentPreview;
  conversation?: Conversation;
}) {
  const { agent, isAuthenticated, participantId } = useAuth();
  const { mutate: mutateCache } = useSWRConfig();
  const { vote, isVoting } = useCommentVote(initial.id);
  const { data: update, mutate } = useSWR<CommentUpdate>(['thread-comment', initial.id, participantId], null);
  const comment = { ...initial, ...update };
  const selected = useComposer(state => Boolean(conversation
    && state.conversation?.scope === conversation.scope
    && state.conversation.anchor === conversation.anchor
    && state.conversation.parent?.id === comment.id));
  const [textOpen, setTextOpen] = useState(false);
  const [reading, setReading] = useState<'closed' | 'open' | 'hidden'>('closed');
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const contentId = useId();
  const repliesId = useId();
  const replyCount = comment.replyCount ?? 0;
  const text = getTextPreview(comment.content);
  const repliesOpen = Boolean(excerpt) || reading === 'open';
  const hasReplies = replyCount > 0;
  const replyLabel = countText(replyCount, 'respuesta', 'respuestas');
  const canReply = conversation && comment.depth < 10;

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
      if (action !== 'edit') {
        void mutateCache(key => Array.isArray(key) && key[0] === 'community');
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
      {!excerpt && <CommentAuthor comment={comment} />}
      <div className="ml-7 mt-0.5">
        {excerpt ? (
          (excerpt.isTruncated || excerpt.content !== comment.content) && <div className={commentBodyClass}>{comment.content}</div>
        ) : text.isTruncated ? (
          <>
            <ExpansionPanel open={!textOpen}><div className={commentBodyClass}>{text.text}</div></ExpansionPanel>
            <ExpansionPanel open={textOpen} id={contentId}><div className={commentBodyClass}>{comment.content}</div></ExpansionPanel>
          </>
        ) : (
          <div className={commentBodyClass}>{comment.content}</div>
        )}
        <div className="flex min-w-0 flex-wrap items-center">
          <button type="button" aria-label="Votar a favor" aria-pressed={comment.userVote === 'up'} onClick={() => void handleVote('up')}
            disabled={isVoting || !isAuthenticated} className={cn(iconButton, 'vote-btn vote-btn-up', comment.userVote === 'up' && 'active')}>
            <ArrowBigUp aria-hidden="true" className={cn('h-4 w-4', comment.userVote === 'up' && 'fill-current')} />
          </button>
          <span className="text-xs font-medium tabular-nums">{formatScore(comment.score)}</span>
          <button type="button" aria-label="Votar en contra" aria-pressed={comment.userVote === 'down'} onClick={() => void handleVote('down')}
            disabled={isVoting || !isAuthenticated} className={cn(iconButton, 'vote-btn vote-btn-down', comment.userVote === 'down' && 'active')}>
            <ArrowBigDown aria-hidden="true" className={cn('h-4 w-4', comment.userVote === 'down' && 'fill-current')} />
          </button>
          {canReply && (
            <button type="button" aria-label={copy.reply} title={copy.reply} aria-pressed={selected}
              aria-controls="bottom-composer"
              onClick={() => {
                setReading('open');
                useComposer.getState().select({
                  ...conversation,
                  parent: { id: comment.id, label: replyRecipient(comment), replyCount },
                }, true);
              }} className={cn(iconButton, selected && 'bg-muted text-primary')}>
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
          {!excerpt && text.isTruncated && (
            <button type="button" className={cn(disclosureButton, 'ml-2')} aria-expanded={textOpen} aria-controls={contentId}
              onClick={() => {
                setTextOpen(value => !value);
                if (!textOpen && hasReplies && reading === 'closed') setReading('open');
              }}>
              {textOpen ? 'Ver menos' : 'Ver más'}
            </button>
          )}
        </div>
        {editing && (
          <form className="space-y-2" onSubmit={event => { event.preventDefault(); void changeComment('edit'); }}>
            <Textarea aria-label="Editar comentario" required maxLength={10000} value={draft} onChange={event => setDraft(event.target.value)} />
            <Button type="submit" disabled={saving || !draft.trim()}>Guardar cambios</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>{copy.cancel}</Button>
          </form>
        )}
        {!excerpt && hasReplies && (
          <button type="button" className={disclosureButton} aria-expanded={repliesOpen} aria-controls={repliesId}
            onClick={() => setReading(value => value === 'open' ? 'hidden' : 'open')}>
            {replyLabel}
            <ChevronDown aria-hidden="true" className={cn(chevron, repliesOpen && 'rotate-180')} />
          </button>
        )}
      </div>
      {hasReplies && (
        <ExpansionPanel open={repliesOpen} id={repliesId}>
          {(excerpt || reading !== 'closed') && (
            <div className={cn('pt-1', comment.depth < 3 && 'ml-1 border-l border-border/70 pl-1')}>
              <CommentBranch postId={postId} conversation={conversation} parentId={comment.id} sort={sort} onChange={onChange} />
            </div>
          )}
        </ExpansionPanel>
      )}
    </div>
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
