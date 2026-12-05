'use client';

import type { CSSProperties } from 'react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { MessageSquare, MessageSquarePlus, MoreHorizontal, Reply, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { AuthorIdentity, publicAuthorName } from '@/components/AuthorIdentity';
import { ConversationChevron, ConversationNode, ConversationText, conversationActionClass, conversationRevealDuration } from '@/components/conversation';
import { ReportButton } from '@/components/participation';
import { Button, Textarea } from '@/components/ui';
import { ExpansionPanel } from '@/components/ui/expansion-panel';
import { useAuth, useCommentVote } from '@/hooks';
import { api } from '@/lib/api';
import { useComposer, type Conversation } from '@/components/composer/context';
import { copy, countText, errorMessage } from '@/lib/copy';
import { getTextPreview } from '@/lib/text-preview';
import { cn, formatScore } from '@/lib/utils';
import type { Comment, CommentPage, CommentSort as Sort, Post, ThreadSummary } from '@/types';

const commentGrowDuration = 320;
const readOptions = { revalidateOnFocus: false, revalidateOnReconnect: false };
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

function replyRecipient(comment: CommentIdentity) {
  const name = publicAuthorName(comment.authorName, comment.authorKind, comment.authorDisplayName);
  return name === comment.authorName ? `@${name}` : name;
}

function CommentAuthor({ comment }: { comment: CommentIdentity }) {
  return <AuthorIdentity name={comment.authorName} displayName={comment.authorDisplayName} avatarUrl={comment.authorAvatarUrl}
    kind={comment.authorKind} createdAt={comment.createdAt} compact />;
}

export function CommentThread({ conversation, sort = 'top', showComposeAction, open }: {
  conversation: Conversation;
  sort?: Sort;
  showComposeAction: boolean;
  open: boolean;
}) {
  const refresh = useRefreshThreadSummary(conversation.postId);
  return <CommentBranch key={sort} postId={conversation.postId} conversation={conversation} sort={sort}
    onChange={refresh} showComposeAction={showComposeAction} open={open} />;
}

interface BranchProps {
  postId: string;
  conversation: Conversation;
  parentId?: string;
  showComposeAction?: boolean;
  open: boolean;
  sort: Sort;
  onChange: () => void;
}

function CommentBranch({ postId, conversation, parentId, sort, onChange, showComposeAction, open }: BranchProps) {
  const pageSize = 3;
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

  let batchDelay = 0;
  const rows = Array.from(comments.values(), (comment, index) => {
    if (index % pageSize === 0) batchDelay = 0;
    const delay = batchDelay;
    const duration = Math.max(commentGrowDuration, conversationRevealDuration(getTextPreview(comment.content).text));
    batchDelay += duration + 120;
    return { comment, index, delay, duration };
  });
  const openComposer = () => useComposer.getState().select(conversation, true);
  const emptyThread = !!firstPage && comments.size === 0 && !parentId;
  const composeLabel = emptyThread ? 'Inicia la conversación'
    : !parentId && showComposeAction && comments.size > 0 ? 'Comentar publicación' : null;

  return (
    <div ref={branch} data-empty-thread={emptyThread ? '' : undefined} className="min-w-0">
      {rows.map(({ comment, index, delay, duration }) => (
        <div key={comment.id} className="conversation-comment-entrance" data-open={open ? '' : undefined}
          style={{
            '--comment-entrance-delay': index < pageSize
              ? `calc(var(--conversation-thread-delay, 0ms) + ${delay}ms)`
              : `${delay}ms`,
            '--comment-entrance-duration': `${duration}ms`,
            '--comment-grow-duration': `${commentGrowDuration}ms`,
          } as CSSProperties}>
          <div className="conversation-comment-content min-h-0">
            <div className={cn(index > 0 && 'pt-3', index > 0 && !parentId && 'mt-3 border-t border-border/70')}>
              <CommentItem comment={comment} postId={postId} sort={sort} conversation={conversation}
                onChange={onChange} threadOpen={open} />
            </div>
          </div>
        </div>
      ))}
      {!firstPage && (error
        ? <button type="button" className={textButton} onClick={() => void mutate()}>Reintentar cargar comentarios</button>
        : <p role="status" className="py-2 text-sm text-muted-foreground">Cargando comentarios…</p>)}
      {nextCursor && (
        <button type="button" className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded text-xs text-muted-foreground hover:text-foreground"
          aria-disabled={loading} onClick={event => void loadMore(event.currentTarget)}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {loading ? 'Cargando…' : loadError ? 'Reintentar' : parentId ? 'Más respuestas' : 'Más comentarios'}
        </button>
      )}
      {composeLabel && (
        <div className={cn('flex justify-center', !emptyThread && 'mt-3 border-t border-border/70')}>
          <button type="button" onClick={openComposer}
            className="conversation-compose-action inline-flex min-h-6 items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 focus-visible:underline">
            <MessageSquarePlus aria-hidden="true" size={12} />
            {composeLabel}
          </button>
        </div>
      )}
    </div>
  );
}

type CommentUpdate = Partial<Pick<Comment, 'content' | 'isDeleted' | 'score' | 'userVote' | 'replyCount'>>;

function CommentItem({ comment: initial, postId, sort, onChange, conversation, threadOpen }: {
  comment: Comment;
  postId: string;
  sort: Sort;
  onChange: () => void;
  conversation: Conversation;
  threadOpen: boolean;
}) {
  const { agent, isAuthenticated, participantId } = useAuth();
  const { mutate: mutateCache } = useSWRConfig();
  const { vote, isVoting } = useCommentVote(initial.id);
  const { data: update, mutate } = useSWR<CommentUpdate>(['thread-comment', initial.id, participantId], null);
  const comment = { ...initial, ...update };
  const selected = useComposer(state => state.conversation?.scope === conversation.scope
    && state.conversation.anchor === conversation.anchor
    && state.conversation.parent?.id === comment.id);
  const [disclosure, setDisclosure] = useState<'closed' | 'open' | 'hidden'>('closed');
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const contentId = useId();
  const repliesId = useId();
  const replies = useRef<HTMLDivElement>(null);
  const replyCount = comment.replyCount ?? 0;
  const text = getTextPreview(comment.content);
  const expanded = disclosure === 'open';
  const hasReplies = replyCount > 0;
  const replyLabel = countText(replyCount, 'respuesta', 'respuestas');
  const canReply = comment.depth < 10;
  const canExpand = text.isTruncated || hasReplies || canReply;
  const voteReveal = threadOpen && disclosure === 'closed'
    ? { phase: 'entrance' as const, delay: 'calc(var(--comment-entrance-delay) + var(--comment-entrance-duration))' }
    : threadOpen && expanded && text.isTruncated
      ? { phase: 'expansion' as const, delay: `${conversationRevealDuration(comment.content, text.text)}ms` }
      : undefined;

  function toggle() {
    setDisclosure(expanded ? 'hidden' : 'open');
    if (!expanded) return;
    const composer = useComposer.getState();
    const parentId = composer.conversation?.parent?.id;
    if (parentId && composer.conversation?.anchor === conversation.anchor
      && composer.conversation.scope === conversation.scope
      && replies.current?.querySelector(`[data-comment-id="${CSS.escape(parentId)}"]`)) {
      composer.select(conversation);
    }
  }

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
    <ConversationNode commentId={comment.id} score={comment.score} userVote={comment.userVote}
      votingDisabled={isVoting || !isAuthenticated} onVote={direction => void handleVote(direction)}
      voteReveal={voteReveal} onToggle={canExpand ? toggle : undefined}>
      <CommentAuthor comment={comment} />
      <div id={contentId}>
        <ConversationText content={comment.content} preview={text.text} expanded={expanded} className="mt-1"
          revealOnExpand revealOnAppearance={threadOpen && disclosure === 'closed'} />
      </div>
      <div className="comment-actions flex min-w-0 flex-wrap items-center">
        {hasReplies && (
          <span className="inline-flex items-center gap-1 px-1.5 text-xs tabular-nums text-muted-foreground">
            <MessageSquare aria-hidden="true" className="h-4 w-4" />
            <span aria-hidden="true">{replyCount}</span>
            <span className="sr-only">{replyLabel}</span>
          </span>
        )}
        {expanded && canReply && (
          <button type="button" aria-label={copy.reply} title={copy.reply} aria-pressed={selected}
            aria-controls="bottom-composer"
            onClick={() => {
              useComposer.getState().select({
                ...conversation,
                parent: { id: comment.id, label: replyRecipient(comment), replyCount },
              }, true);
            }} className={cn(conversationActionClass, selected && 'bg-muted text-primary')}>
            <Reply aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
        {agent?.id === comment.authorId && (
          <div className="relative">
            <button type="button" aria-label="Más acciones" aria-expanded={menu} onClick={() => setMenu(value => !value)} className={conversationActionClass}>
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
        {canExpand && (
          <ConversationChevron expanded={expanded} controls={`${contentId} ${repliesId}`}
            onToggle={toggle} label={`comentario de ${replyRecipient(comment)}`} />
        )}
      </div>
      {editing && (
        <form className="space-y-2" onSubmit={event => { event.preventDefault(); void changeComment('edit'); }}>
          <Textarea aria-label="Editar comentario" required maxLength={10000} value={draft} onChange={event => setDraft(event.target.value)} />
          <Button type="submit" disabled={saving || !draft.trim()}>Guardar cambios</Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>{copy.cancel}</Button>
        </form>
      )}
      <ExpansionPanel open={expanded} id={repliesId}>
        {hasReplies && disclosure !== 'closed' && (
          <div ref={replies} data-conversation-children className="conversation-replies border-l border-border/70 pl-1 sm:pl-2">
            <CommentBranch postId={postId} conversation={conversation} parentId={comment.id} sort={sort}
              onChange={onChange} open={threadOpen && expanded} />
          </div>
        )}
      </ExpansionPanel>
    </ConversationNode>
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
