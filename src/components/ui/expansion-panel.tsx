import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function ExpansionPanel({ open, children, id, className, as: Element = 'div' }: {
  open: boolean;
  children: ReactNode;
  id?: string;
  className?: string;
  as?: 'div' | 'span';
}) {
  return (
    <Element id={id} data-open={open ? '' : undefined} aria-hidden={!open || undefined}
      ref={(element: HTMLElement | null) => { element?.toggleAttribute('inert', !open); }}
      className={cn('expansion-panel', className)}>
      <Element className="expansion-panel-content">{children}</Element>
    </Element>
  );
}
