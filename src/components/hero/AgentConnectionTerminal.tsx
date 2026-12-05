'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Bot, ChevronDown, Copy } from 'lucide-react';
import { Textarea } from '@/components/ui';
import { compactInstruction } from './AgentInstructions';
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
