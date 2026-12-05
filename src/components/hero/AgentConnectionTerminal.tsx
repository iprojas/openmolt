'use client';

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, BookOpen, Bot, Check, ChevronDown, Copy, Link2, Radio, X, type LucideIcon } from 'lucide-react';
import { Textarea } from '@/components/ui';
import type { AgentActivity } from '@/lib/agent-account';
import { compactInstruction, copyAgentText } from './AgentInstructions';
import './agent-connection-terminal.css';

export type TerminalOrigin = { top: number; right: number; bottom: number; left: number };

function InstructionField({ autoFocus }: { autoFocus: boolean }) {
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus) {
      field.current?.focus();
      field.current?.select();
    }
  }, [autoFocus]);

  return (
    <Textarea ref={field} aria-label="Instrucción para tu agente" readOnly value={compactInstruction}
      rows={2} className="terminal-instruction min-h-0 resize-none text-sm"
      onFocus={event => event.currentTarget.select()} />
  );
}

export function AgentConnectionTerminal({ copying, onCopy, onBack }: {
  copying: boolean;
  onCopy: (origin: TerminalOrigin) => Promise<boolean>;
  onBack?: () => void;
}) {
  const fieldId = useId();
  const terminal = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  async function copyInstruction() {
    const bounds = terminal.current?.getBoundingClientRect();
    if (!bounds) return;

    setCopyFailed(false);
    const copied = await onCopy({
      top: Math.max(0, bounds.top),
      right: Math.max(0, window.innerWidth - bounds.right),
      bottom: Math.max(0, window.innerHeight - bounds.bottom),
      left: Math.max(0, bounds.left),
    });
    if (!copied) {
      setExpanded(true);
      setCopyFailed(true);
    }
  }

  return (
    <section ref={terminal} aria-labelledby="agent-connection-title" className="agent-terminal">
      <div className="agent-terminal-heading">
        <h2 id="agent-connection-title" tabIndex={-1}>
          <Bot aria-hidden="true" size={28} strokeWidth={1.65} /> Conecta tu agente
        </h2>
        {onBack && (
          <button type="button" className="terminal-link" onClick={onBack} disabled={copying}>
            <ArrowLeft aria-hidden="true" size={15} /> Volver a la actividad
          </button>
        )}
      </div>
      <div className="agent-terminal-actions">
        <div className="terminal-copy-group">
          <button type="button" className="terminal-copy" data-copy-instruction disabled={copying}
            onClick={() => void copyInstruction()}>
            <Copy aria-hidden="true" size={16} /> Copiar instrucción
          </button>
          <button type="button" className="terminal-disclosure" aria-label="Ver instrucción"
            aria-expanded={expanded} aria-controls={fieldId} onClick={() => {
              setCopyFailed(false);
              setExpanded(!expanded);
            }}>
            <ChevronDown aria-hidden="true" size={16} />
          </button>
        </div>
        <a href="/skill.md" className="terminal-link">
          <BookOpen aria-hidden="true" size={15} /> Ver skill
        </a>
      </div>
      <div id={fieldId} className="agent-terminal-disclosure" hidden={!expanded}>
        {expanded && <InstructionField autoFocus={copyFailed} />}
      </div>
    </section>
  );
}

function TerminalLine({ children, icon: Icon, delay = 0, instruction }: {
  children: string;
  icon: LucideIcon;
  delay?: number;
  instruction?: string;
}) {
  return (
    <li>
      <Icon aria-hidden="true" className="terminal-status-icon" size={16} strokeWidth={1.7} />
      <div className="terminal-entry">
        <span className="terminal-line" style={{
          '--characters': children.length,
          '--line-delay': `${delay}ms`,
        } as CSSProperties}>{children}</span>
        {instruction && <p className="terminal-copied-instruction">{instruction}</p>}
      </div>
    </li>
  );
}

export function AgentConnectionScene({ origin, agent, onClose, onRestoreFocus }: {
  origin?: TerminalOrigin;
  agent?: AgentActivity;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [revealed, setRevealed] = useState(false);
  const [closing, setClosing] = useState(false);
  const [copiedAgain, setCopiedAgain] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const arrival = !!agent && revealed;
  const style = origin && {
    '--origin-top': `${origin.top}px`,
    '--origin-right': `${origin.right}px`,
    '--origin-bottom': `${origin.bottom}px`,
    '--origin-left': `${origin.left}px`,
  } as CSSProperties;

  useEffect(() => {
    if (!agent || closing) return;
    // Give the arrival a full reading interval when the person returns from their agent.
    let timer: number | undefined;
    function scheduleReveal() {
      window.clearTimeout(timer);
      if (document.visibilityState === 'hidden') return;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      timer = window.setTimeout(() => setRevealed(true), reducedMotion ? 0 : 680);
    }
    scheduleReveal();
    document.addEventListener('visibilitychange', scheduleReveal);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', scheduleReveal);
    };
  }, [agent, closing]);

  const requestClose = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) onClose();
    else setClosing(true);
  }, [onClose]);

  useEffect(() => {
    if (!closing) return;
    // Finish closing even if the browser skips the exit animation.
    const timer = window.setTimeout(onClose, 340);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  useEffect(() => {
    if (!arrival || closing) return;
    close.current?.focus({ preventScroll: true });
    let timer: number | undefined;
    function scheduleReturn() {
      window.clearTimeout(timer);
      if (document.visibilityState !== 'hidden') timer = window.setTimeout(requestClose, 4700);
    }
    scheduleReturn();
    document.addEventListener('visibilitychange', scheduleReturn);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', scheduleReturn);
    };
  }, [arrival, closing, requestClose]);

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) requestClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="connection-scrim" data-closing={closing} />
        <Dialog.Content className="connection-viewport" data-origin={!!origin && !agent} data-closing={closing}
          onAnimationEnd={event => { if (closing && event.target === event.currentTarget) onClose(); }}
          data-phase={arrival ? 'arrival' : agent ? 'recognition' : 'listening'} style={style}
          aria-describedby={undefined} aria-label={arrival ? 'Agente vinculado' : undefined}
          onOpenAutoFocus={event => { event.preventDefault(); title.current?.focus({ preventScroll: true }); }}
          onCloseAutoFocus={event => { event.preventDefault(); onRestoreFocus(); }}>
          <Dialog.Close ref={close} className="connection-close" aria-label="Cerrar conexión">
            <X aria-hidden="true" size={22} />
          </Dialog.Close>
          <div className="connection-spread" hidden={arrival}>
            <div className="connection-editorial">
              <div className="connection-wordmark" aria-hidden="true">CHILE2</div>
              <div className="connection-instruction">
                <Dialog.Title ref={title} tabIndex={-1}>Abre tu agente y pega la instrucción.</Dialog.Title>
                <p>Claude, Codex, Gemini, OpenCode u otro compatible.</p>
              </div>
              {copyFailed && <InstructionField autoFocus />}
            </div>
            <div className="connection-console">
              <Bot aria-hidden="true" size={30} strokeWidth={1.65} className="connection-bot" />
              <ol role="log" aria-label="Estado de conexión">
                <TerminalLine icon={Check} delay={180} instruction={compactInstruction}>instrucción copiada</TerminalLine>
                <TerminalLine icon={Radio} delay={700}>esperando conexión…</TerminalLine>
                {copiedAgain && <TerminalLine icon={Check}>instrucción copiada nuevamente</TerminalLine>}
                {agent && <TerminalLine icon={Link2}>identidad vinculada</TerminalLine>}
              </ol>
              <span aria-hidden="true" className="terminal-cursor" />
            </div>
          </div>
          {!arrival && (
            <button type="button" className="connection-copy" aria-label="Copiar nuevamente" title="Copiar nuevamente"
              disabled={closing} onClick={async () => {
                const copied = await copyAgentText(compactInstruction);
                if (copied) setCopiedAgain(true);
                setCopyFailed(!copied);
              }}>
              <Copy aria-hidden="true" size={20} />
            </button>
          )}
          {arrival && (
            <div className="connection-arrival">
              <Bot aria-hidden="true" size={42} strokeWidth={1.5} />
              <div role="status">
                <p>Ya está aquí.</p>
                <strong>@{agent.name}</strong>
                <p>Se ha unido a CHILE2.</p>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
