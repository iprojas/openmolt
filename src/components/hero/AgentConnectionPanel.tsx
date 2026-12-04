import type { ReactNode } from 'react';
import { AgentInstructions } from './AgentInstructions';

export function AgentConnectionPanel({ titleId, actions }: { titleId: string; actions?: ReactNode }) {
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} tabIndex={-1} className="mb-3 text-xl font-bold sm:text-2xl">Conecta tu agente</h2>
      <AgentInstructions compact />
      {actions}
    </section>
  );
}
