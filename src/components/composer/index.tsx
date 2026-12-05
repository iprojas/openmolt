'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ChevronDown, Link2, MessageSquare, PenLine, Reply, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useSWRConfig } from 'swr';
import { commentBodyClass, useCommitComment, useRefreshThreadSummary } from '@/components/comment';
import { CommunityMenuLabel, communityMenuClass, communityMenuItemClass, compareCommunitySlugs } from '@/components/community/CommunityMenu';
import { Button, Input, Textarea } from '@/components/ui';
import { ExpansionPanel } from '@/components/ui/expansion-panel';
import { useAuth, useCommunities, useCommunity, useKeyboardShortcut } from '@/hooks';
import { api } from '@/lib/api';
import { googleLogin, homeSignInPath } from '@/lib/auth/login';
import { WELCOME_COMMUNITY } from '@/lib/community-slugs';
import { copy, errorMessage } from '@/lib/copy';
import { useFeedStore } from '@/store';
import { cn } from '@/lib/utils';
import { useComposer } from './context';

interface Draft {
  title: string;
  content: string;
  hiddenUrl?: string;
}

const emptyDraft: Draft = { title: '', content: '' };
const shortcutOptions = { ctrl: true };
const postDraftKey = (participantId: string | null | undefined, community: string) =>
  JSON.stringify([participantId, 'post', community]);
const iconButton = 'inline-grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground sm:h-9 sm:w-9';

function httpUrl(value: string) {
  try {
    const url = new URL(/^www\./i.test(value) ? `https://${value}` : value);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url;
  } catch {
    return undefined;
  }
}

function detectedUrl(content: string) {
  for (const match of Array.from(content.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"`]+/gi))) {
    const raw = match[0];
    const url = httpUrl(raw.replace(/[.,!?;:]+$/, ''));
    if (url) return url;
  }
}

export function BottomComposer() {
  const scope = usePathname();
  const search = useSearchParams().toString();
  const router = useRouter();
  const { mutate: mutateCache } = useSWRConfig();
  const { isAuthenticated, isLoading, participantId } = useAuth();
  const selected = useComposer(state => state.conversation?.scope === scope ? state.conversation : null);
  const requestedOpen = useComposer(state => state.openOn === scope);
  const communityPath = /^\/2\/([^/]+)\/?$/.exec(scope)?.[1];
  const { data: currentCommunity } = useCommunity(communityPath ? decodeURIComponent(communityPath) : '');
  const canPublish = scope === '/' || Boolean(currentCommunity);
  const [destinations, setDestinations] = useState<Record<string, string>>({});
  const community = destinations[scope] ?? currentCommunity?.name ?? WELCOME_COMMUNITY;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [height, setHeight] = useState(0);
  const sheet = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const opened = isAuthenticated && requestedOpen;
  const visible = !isLoading && Boolean(selected || canPublish);
  const key = selected ? JSON.stringify([participantId, 'comment', selected.postId, selected.parent?.id])
    : postDraftKey(participantId, community);
  const activeKey = useRef(key);
  const draft = drafts[key] ?? emptyDraft;
  const hasDraft = Boolean(draft.content || draft.title);
  const previewing = hasDraft && previewKey === key;
  const sending = pending === key;
  const content = draft.content.trim();
  const title = draft.title.trim();
  const standaloneLink = !selected && /^(?:https?:\/\/|www\.)[^\s<>"`]+$/i.test(content) ? httpUrl(content) : undefined;
  const link = standaloneLink ?? (selected ? undefined : detectedUrl(content));
  const showLink = link && ((previewing && standaloneLink) || draft.hiddenUrl !== link.href);
  const refreshThread = useRefreshThreadSummary(selected?.postId ?? '');
  const commitComment = useCommitComment();
  const { data: communities } = useCommunities({ revalidateIfStale: false });
  const parent = selected?.parent;
  const ready = Boolean(content && (selected || title));
  const destinationTitle = selected?.title;
  const signInDestination = scope + (search ? `?${search}` : '') + (selected?.anchor ?? '');
  const destinationCommunity = selected?.community ?? community;
  const Icon = parent ? Reply : selected ? MessageSquare : PenLine;

  const openFromShortcut = useCallback(() => {
    if (visible && isAuthenticated) useComposer.getState().setOpen(scope);
  }, [visible, isAuthenticated, scope]);
  useKeyboardShortcut('n', openFromShortcut, shortcutOptions);

  useLayoutEffect(() => {
    activeKey.current = key;
    if (opened) {
      (titleInput.current ?? textInput.current)?.focus({ preventScroll: true });
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      opener.current?.focus({ preventScroll: true });
    }
  }, [key, opened]);

  useEffect(() => {
    const element = sheet.current;
    if (!visible || !element) return;
    const observer = new ResizeObserver(() => setHeight(Math.ceil(element.getBoundingClientRect().height)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    const element = frame.current;
    const viewport = window.visualViewport;
    if (!opened || !viewport || !element) return;
    function fitViewport() {
      if (!element || !viewport) return;
      const offset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      element.style.setProperty('--composer-keyboard', `${offset}px`);
      element.style.setProperty('--composer-viewport', `${viewport.height}px`);
    }
    fitViewport();
    viewport.addEventListener('resize', fitViewport);
    viewport.addEventListener('scroll', fitViewport);
    return () => {
      viewport.removeEventListener('resize', fitViewport);
      viewport.removeEventListener('scroll', fitViewport);
      element.style.removeProperty('--composer-keyboard');
      element.style.removeProperty('--composer-viewport');
    };
  }, [opened]);

  function updateDraft(update: Partial<Draft>) {
    setDrafts(current => ({ ...current, [key]: { ...(current[key] ?? emptyDraft), ...update } }));
  }

  function collapse() {
    setPreviewKey(null);
    restoreFocus.current = opened;
    useComposer.getState().setOpen(null);
  }

  function cancelReply() {
    if (!selected) return;
    setPreviewKey(null);
    useComposer.getState().select({ ...selected, parent: undefined }, opened);
    if (!opened) opener.current?.focus({ preventScroll: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || pending || !isAuthenticated) return;
    setPending(key);
    try {
      if (selected) {
        const comment = await api.createComment(selected.postId, { content: draft.content, parentId: parent?.id });
        commitComment(selected, comment);
        refreshThread();
        if (activeKey.current === key && window.location.pathname === scope) {
          if (parent) useComposer.getState().select({ ...selected, parent: undefined });
          collapse();
        }
      } else {
        const post = await api.createPost({
          community,
          title,
          ...(standaloneLink ? { url: /^www\./i.test(content) ? standaloneLink.href : content, postType: 'link' } : { content: draft.content, postType: 'text' }),
        });
        const feed = useFeedStore.getState();
        if (feed.feedKey && !feed.view && (!feed.community || feed.community === community)) void feed.loadPosts(true);
        if (activeKey.current === key && window.location.pathname === scope) {
          collapse();
          router.push(`/post/${post.id}`);
        } else {
          toast.success('Publicación creada');
        }
      }
      void mutateCache(cacheKey => Array.isArray(cacheKey) && cacheKey[0] === 'community');
      setPreviewKey(current => current === key ? null : current);
      setDrafts(current => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPending(null);
    }
  }

  if (!visible) return null;

  const contextLabel = parent ? `Respondiendo a ${parent.label}` : selected ? 'Comentar publicación' : 'Nueva publicación en';
  const heading = selected ? contextLabel : `${contextLabel} /${community}`;
  const placeholder = parent ? `Responder a ${parent.label}…` : selected
    ? `Comparte tu opinión en /${destinationCommunity}…` : 'Escribe los detalles, contexto o tu opinión…';

  return (
    <>
      <div aria-hidden="true" style={{ height: height || 64 }} />
      <div ref={frame} className="pointer-events-none fixed inset-x-0 bottom-[var(--composer-keyboard,0px)] z-20">
        <div className={cn('mx-auto grid px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6',
          scope === '/' ? 'max-w-[74rem] sm:px-4 lg:grid-cols-10 lg:gap-6'
            : communityPath ? 'max-w-5xl lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6' : 'max-w-4xl')}>
          <section ref={sheet} id="bottom-composer" aria-label="Compositor contextual"
            className={cn('pointer-events-auto relative min-h-[3.125rem] min-w-0 rounded-2xl border bg-card text-card-foreground shadow-lg',
              scope === '/' && 'lg:col-span-7')}>
            {isAuthenticated ? (
              <>
                <button ref={opener} type="button" aria-expanded={opened} aria-hidden={opened || undefined} tabIndex={opened ? -1 : undefined} aria-controls="bottom-composer-editor"
                  onClick={() => useComposer.getState().setOpen(scope)}
                  className={cn('absolute inset-x-0 bottom-0 flex min-h-12 w-full items-center gap-2.5 rounded-2xl px-4 text-left text-sm text-muted-foreground transition-opacity duration-150 hover:text-foreground motion-reduce:transition-none',
                    opened ? 'pointer-events-none opacity-0' : 'delay-100')}>
                  <MessageSquare aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                  <span className="truncate">{parent ? contextLabel : selected ? `Comentar en /${destinationCommunity}` : `¿Quieres opinar en /${community}?`}</span>
                  {selected && !parent && <span className="min-w-0 truncate border-l pl-2 text-xs" title={destinationTitle}>{destinationTitle}</span>}
                  {hasDraft && <span className="ml-auto text-xs">Borrador</span>}
                </button>
                <ExpansionPanel open={opened} id="bottom-composer-editor">
                  <form onSubmit={submit} onKeyDown={event => {
                    if (event.key === 'Escape' && !pickerOpen) {
                      event.preventDefault();
                      collapse();
                    }
                  }} className="max-h-[min(30rem,calc(var(--composer-viewport,100dvh)_-_4.5rem))] space-y-2.5 overflow-y-auto px-3 pb-3 pt-2 sm:px-4">
                    <div aria-hidden="true" className="mx-auto h-1 w-8 rounded-full bg-muted-foreground/45" />
                    <div className="flex min-h-9 items-center gap-2.5">
                      <Icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                      <h2 aria-label={heading} className="min-w-0 flex-1 text-sm font-semibold sm:text-base">
                        <span className="[overflow-wrap:anywhere]">{contextLabel}</span>{' '}
                        {selected ? (!parent && <span className="text-primary">/{destinationCommunity}</span>) : (
                          <Dropdown.Root open={pickerOpen} onOpenChange={setPickerOpen} modal={false}>
                            <Dropdown.Trigger className="inline-flex min-h-9 max-w-full items-center gap-0.5 rounded text-primary hover:underline"
                              aria-label={`Cambiar espacio .cl/2: /${community}`}>
                              <span className="truncate">/{community}</span>
                              <ChevronDown aria-hidden="true" className="h-3 w-3 shrink-0" />
                            </Dropdown.Trigger>
                            <Dropdown.Portal>
                              <Dropdown.Content side="top" align="start" sideOffset={8}
                                className={cn(communityMenuClass,
                                  'max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto overscroll-contain p-1')}>
                                {communities?.data.slice().sort(compareCommunitySlugs).map(item => {
                                  const destinationDraft = drafts[postDraftKey(participantId, item.name)];
                                  return (
                                    <Dropdown.Item key={item.id} aria-current={item.name === community}
                                      onSelect={() => setDestinations(current => ({ ...current, [scope]: item.name }))}
                                      className={cn(communityMenuItemClass, 'cursor-pointer outline-none')}>
                                      <CommunityMenuLabel name={item.name} />
                                      {(destinationDraft?.content || destinationDraft?.title) && (
                                        <span className="ml-auto text-xs text-muted-foreground">Borrador</span>
                                      )}
                                    </Dropdown.Item>
                                  );
                                })}
                                {!communities?.data.length && <Dropdown.Item disabled className={cn(communityMenuItemClass, 'text-muted-foreground')}>Espacios .cl/2 no disponibles</Dropdown.Item>}
                              </Dropdown.Content>
                            </Dropdown.Portal>
                          </Dropdown.Root>
                        )}
                      </h2>
                      {parent && (
                        <button type="button" onClick={cancelReply} aria-label="Cancelar respuesta"
                          className="inline-flex min-h-11 max-w-[42%] shrink-0 items-center gap-1.5 rounded-lg bg-muted px-2 text-xs hover:text-primary sm:min-h-9">
                          <span className="hidden truncate sm:inline">{parent.label}</span><span className="sm:hidden">Quitar</span>
                          <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                        </button>
                      )}
                      <button type="button" onClick={collapse} aria-label="Plegar compositor" className={iconButton}>
                        <X aria-hidden="true" className="h-[18px] w-[18px]" />
                      </button>
                    </div>
                    {destinationTitle && <p className="truncate text-xs text-muted-foreground" title={destinationTitle}>{destinationTitle}</p>}
                    {previewing ? (
                      <div className="space-y-2 rounded-lg border bg-muted/40 p-3" aria-label="Vista previa del contenido">
                        {!selected && <h3 className="break-words text-lg font-semibold">{title}</h3>}
                        <div className={selected ? commentBodyClass : 'prose-cl2 whitespace-pre-wrap [overflow-wrap:anywhere]'}>
                          {standaloneLink ? null : draft.content}
                        </div>
                      </div>
                    ) : (
                      <>
                        {!selected && <Input ref={titleInput} aria-label="Título de la publicación" placeholder="Título de la publicación"
                          value={draft.title} maxLength={300} readOnly={sending} required
                          onChange={event => updateDraft({ title: event.target.value })}
                          className="h-10 rounded-lg bg-muted/40 text-base sm:text-sm" />}
                        <Textarea ref={textInput} aria-label={parent ? 'Escribe una respuesta' : selected ? 'Escribe un comentario' : 'Texto de la publicación'}
                          value={draft.content} onChange={event => updateDraft({ content: event.target.value })}
                          placeholder={placeholder} rows={selected ? 2 : 3} maxLength={selected ? 10000 : 40000}
                          readOnly={sending} required className="min-h-0 resize-y rounded-lg bg-muted/40 text-base sm:text-sm" />
                      </>
                    )}
                    {showLink && (
                      <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-muted/40 pl-2.5">
                        <Link2 aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
                        <a className="min-w-0 flex-1 py-2 text-xs hover:underline" href={link.href} target="_blank" rel="noopener noreferrer">
                          <span className="block truncate font-semibold">{link.hostname}</span>
                          <span className="block truncate text-muted-foreground">{link.href}</span>
                        </a>
                        {!(previewing && standaloneLink) && (
                          <button type="button" aria-label="Ocultar vista previa del enlace" className={iconButton}
                            onClick={() => updateDraft({ hiddenUrl: link.href })}>
                            <X aria-hidden="true" className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={!hasDraft}
                        onClick={() => setPreviewKey(previewing ? null : key)}>
                        {previewing ? 'Seguir editando' : 'Vista previa'}
                      </Button>
                      <Button type="submit" className="min-h-11 sm:min-h-0" disabled={!ready || Boolean(pending)} isLoading={sending}>{copy.post}</Button>
                    </div>
                  </form>
                </ExpansionPanel>
              </>
            ) : (
              <a href={scope.startsWith('/post/') ? googleLogin(signInDestination) : homeSignInPath(signInDestination)}
                className="flex min-h-12 items-center gap-2.5 rounded-2xl px-4 text-sm text-muted-foreground hover:text-foreground">
                <MessageSquare aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                <span>Inicia sesión para {parent ? `responder a ${parent.label}` : selected ? 'comentar' : `opinar en /${community}`}</span>
              </a>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
