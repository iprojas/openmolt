'use client';

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { ArrowBigDown, ArrowBigUp, ChevronDown } from 'lucide-react';
import { ExpansionPanel } from '@/components/ui/expansion-panel';
import { cn, formatScore } from '@/lib/utils';
import type { VoteDirection } from '@/types';

export const conversationActionClass = 'inline-flex min-h-11 min-w-10 shrink-0 items-center justify-center gap-1 rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50 sm:min-w-11';

const interactive = 'a, button, input, select, textarea, label, [contenteditable], [role="button"], [data-conversation-children]';

export function ConversationNode({ postId, commentId, score, userVote, votingDisabled, onVote, onToggle, voteReveal, children }: {
  postId?: string;
  commentId?: string;
  score: number;
  userVote?: VoteDirection;
  votingDisabled: boolean;
  onVote: (direction: 'up' | 'down') => void;
  onToggle?: () => void;
  voteReveal?: { phase: 'entrance' | 'expansion'; delay: string };
  children: ReactNode;
}) {
  return (
    <article data-conversation-node data-post-id={postId} data-comment-id={commentId}
      tabIndex={commentId ? -1 : undefined}
      className="conversation-node grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-2 rounded-sm"
      onClick={onToggle && (event => {
        const { currentTarget, target } = event;
        if (!(target instanceof Element) || target.closest('[data-conversation-node]') !== currentTarget) return;
        if (event.defaultPrevented || target.closest(interactive) || window.getSelection()?.type === 'Range') return;
        onToggle();
      })}>
      <div key={voteReveal?.phase} data-conversation-votes
        className={cn('flex flex-col items-center', voteReveal && 'conversation-votes-reveal')}
        style={voteReveal && { '--vote-reveal-delay': voteReveal.delay } as CSSProperties}>
        <button type="button" aria-label="Votar a favor" aria-pressed={userVote === 'up'} disabled={votingDisabled}
          onClick={() => onVote('up')}
          className={cn('vote-btn vote-btn-up grid h-11 w-10 place-items-center sm:h-8', userVote === 'up' && 'active')}>
          <ArrowBigUp aria-hidden="true" className={cn('h-5 w-5', userVote === 'up' && 'fill-current')} />
        </button>
        <span className={cn('aura text-sm font-medium tabular-nums', score > 0 && 'aura-positive', score < 0 && 'aura-negative')}>
          {formatScore(score)}
        </span>
        <button type="button" aria-label="Votar en contra" aria-pressed={userVote === 'down'} disabled={votingDisabled}
          onClick={() => onVote('down')}
          className={cn('vote-btn vote-btn-down grid h-11 w-10 place-items-center sm:h-8', userVote === 'down' && 'active')}>
          <ArrowBigDown aria-hidden="true" className={cn('h-5 w-5', userVote === 'down' && 'fill-current')} />
        </button>
      </div>
      <div className="min-w-0">{children}</div>
    </article>
  );
}

const wordInterval = 57;
const wordDuration = 180;
const tailDuration = 200;
const maxRevealDuration = 4000;

function getConversationReveal(text: string) {
  const lead = text.match(/^(?:\s*\S+){1,64}/)?.[0] ?? '';
  const words = lead.match(/\s*\S+/g) ?? [];
  const tail = text.slice(lead.length);
  const duration = tail.trim()
    ? maxRevealDuration
    : words.length ? (words.length - 1) * wordInterval + wordDuration : 0;
  return { words, tail, duration };
}

function conversationPrefix(preview: string) {
  return preview.replace(/…$/, '');
}

export function conversationRevealDuration(text: string, preview?: string) {
  const prefix = preview !== undefined ? conversationPrefix(preview) : '';
  if (preview === text || !text.startsWith(prefix)) return 0;
  return getConversationReveal(text.slice(prefix.length)).duration;
}

function milliseconds(value: string) {
  return Number.parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
}

export function ConversationText({ content, preview, expanded, className, revealOnExpand = false, revealOnAppearance = false }: {
  content: string;
  preview: string;
  expanded: boolean;
  className?: string;
  revealOnExpand?: boolean;
  revealOnAppearance?: boolean;
}) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const bodyClass = cn('whitespace-pre-wrap text-sm [overflow-wrap:anywhere]', className);
  const entering = revealOnAppearance && !expanded;
  const text = expanded ? content : preview;
  const prefix = entering ? '' : conversationPrefix(preview);
  const reveal = (entering || (revealOnExpand && expanded && content !== preview)) && text.startsWith(prefix);

  useLayoutEffect(() => {
    const element = paragraph.current;
    if (!element || !reveal || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;

    const range = document.createRange();
    const bounds = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const lineHeight = Number.parseFloat(style.lineHeight);
    const duration = milliseconds(style.getPropertyValue('--conversation-reveal-duration').trim());
    if (!lineHeight || !duration || !bounds.height) return;

    const lineBottom = (bottom: number) => Math.min(bounds.height,
      Math.ceil((bottom - bounds.top) / lineHeight) * lineHeight);
    range.selectNodeContents(element.firstChild ?? element);
    let height = entering ? 0 : prefix ? lineBottom(range.getBoundingClientRect().bottom) : 0;
    const words = Array.from(element.querySelectorAll('.conversation-text-word'));
    const delay = words.length ? milliseconds(getComputedStyle(words[0]).animationDelay) : 0;
    const frames: Keyframe[] = [{ height: `${height}px`, offset: 0 }];

    for (const word of words) {
      const nextHeight = lineBottom(word.getBoundingClientRect().bottom);
      if (nextHeight <= height) continue;
      const wordStart = milliseconds(getComputedStyle(word).animationDelay) - delay;
      const start = wordStart / duration;
      if (start > (frames.at(-1)?.offset ?? 0)) frames.push({ height: `${height}px`, offset: start });
      height = nextHeight;
      frames.push({ height: `${height}px`, offset: Math.min(1, (wordStart + 100) / duration) });
    }

    const tail = element.querySelector('.conversation-text-tail');
    if (tail && height < bounds.height) {
      const tailStart = milliseconds(getComputedStyle(tail).animationDelay) - delay;
      const offset = Math.min(1, tailStart / duration);
      if (offset > (frames.at(-1)?.offset ?? 0)) frames.push({ height: `${height}px`, offset });
    }
    if (height === bounds.height && frames.length === 1) return;

    frames.push({ height: `${bounds.height}px`, offset: 1 });
    element.style.overflow = 'hidden';
    const animation = element.animate(frames, { duration, delay, fill: 'backwards' });
    function restoreHeight() {
      window.removeEventListener('resize', restoreHeight);
      animation.cancel();
      element?.style.removeProperty('overflow');
    }
    void animation.finished.then(restoreHeight, () => {});
    window.addEventListener('resize', restoreHeight, { once: true });
    return restoreHeight;
  }, [reveal, entering, prefix, text]);

  if (!reveal && (revealOnExpand || content === preview)) {
    return <p ref={paragraph} className={bodyClass}>{text}</p>;
  }

  if (reveal) {
    const { words, tail, duration } = getConversationReveal(text.slice(prefix.length));
    const phase = entering ? 'entrance' : 'expansion';

    return (
      <p ref={paragraph} className={cn(bodyClass, entering && 'conversation-text-entrance')} style={{
        '--conversation-reveal-duration': `${duration}ms`,
        '--conversation-word-duration': `${wordDuration}ms`,
        '--conversation-tail-duration': `${tailDuration}ms`,
      } as CSSProperties}>
        {prefix}
        {words.map((word, index) => (
          <span key={`${phase}-${index}`} className="conversation-text-word" style={{
            '--word-start': `${index * wordInterval}ms`,
          } as CSSProperties}>{word}</span>
        ))}
        {tail.trim() ? <span key={phase} className="conversation-text-tail">{tail}</span> : tail}
      </p>
    );
  }

  return (
    <>
      <ExpansionPanel open={!expanded}><p className={bodyClass}>{preview}</p></ExpansionPanel>
      <ExpansionPanel open={expanded}><p className={bodyClass}>{content}</p></ExpansionPanel>
    </>
  );
}

export function ConversationChevron({ expanded, controls, label, onToggle }: {
  expanded: boolean;
  controls: string;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button type="button" aria-label={`${expanded ? 'Plegar' : 'Expandir'} ${label}`}
      aria-expanded={expanded} aria-controls={controls} onClick={onToggle}
      className={cn(conversationActionClass, 'ml-auto')}>
      <ChevronDown aria-hidden="true" className={cn('h-4 w-4 transition-transform duration-[220ms] motion-reduce:transition-none', expanded && 'rotate-180')} />
    </button>
  );
}
