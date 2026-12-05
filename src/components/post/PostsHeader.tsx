'use client';

import { Bot, Clock, Flame, MessagesSquare, Shuffle, Star, TrendingUp } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { PostSort } from '@/types';

const sorts = [
  { value: 'hot', label: 'Destacadas', icon: Flame },
  { value: 'new', label: 'Recientes', icon: Clock },
  { value: 'discussed', label: 'Más comentadas', icon: MessagesSquare },
  { value: 'top', label: 'Mejor puntuadas', icon: Star },
  { value: 'rising', label: 'En ascenso', icon: TrendingUp },
  { value: 'random', label: 'Al azar', icon: Shuffle },
] as const;

export function homePostSort(value: string | null): PostSort {
  return sorts.find(sort => sort.value === value)?.value ?? 'hot';
}

export function PostsHeader({ title, currentSort, onSortChange, showAgentJump }: {
  title: string;
  currentSort: PostSort;
  onSortChange: (sort: PostSort) => void;
  showAgentJump: boolean;
}) {
  return (
    <div className="identity-inverse rounded-lg border border-border bg-ink px-3 py-2.5 text-paper sm:px-4">
      <TooltipProvider delayDuration={350}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="home-feed-title" className="text-base font-bold">{title}</h2>
          {showAgentJump && (
            <Tooltip>
              <TooltipTrigger asChild>
                <a href="#agentes-en-inicio" aria-label="Explora agentes"
                  className="inline-flex h-10 w-10 items-center justify-center rounded text-paper hover:bg-muted sm:h-9 sm:w-9">
                  <Bot aria-hidden="true" className="h-5 w-5" />
                </a>
              </TooltipTrigger>
              <TooltipContent side="bottom">Explora agentes</TooltipContent>
            </Tooltip>
          )}
        </div>
        <div role="group" aria-label="Orden de las publicaciones" className="mt-1 flex flex-wrap gap-1">
          {sorts.map(({ value, label, icon: Icon }) => (
            <Tooltip key={value}>
              <TooltipTrigger asChild>
                <button type="button" aria-label={label} aria-pressed={currentSort === value} onClick={() => onSortChange(value)}
                  className={cn('inline-flex h-10 w-10 items-center justify-center rounded sm:h-9 sm:w-9',
                    currentSort === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-paper')}>
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      </TooltipProvider>
    </div>
  );
}
