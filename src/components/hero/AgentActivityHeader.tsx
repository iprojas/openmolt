import Link from 'next/link';
import { ArrowUpRight, Bot, Clock3, FileText, MessageCircle, Plus, Settings } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui';
import type { AgentActivity } from '@/lib/agent-account';
import { countText } from '@/lib/copy';
import { getAgentUrl, getPostUrl } from '@/lib/utils';

const activityDate = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Santiago',
});

const actionIcon = 'inline-flex h-10 w-10 items-center justify-center rounded-md text-paper/75 hover:bg-muted hover:text-paper';

export function AgentActivityHeader({ agent, error, loading, onConnect, onRetry }: {
  agent?: AgentActivity;
  error: boolean;
  loading: boolean;
  onConnect: () => void;
  onRetry: () => void;
}) {
  const profileUrl = agent ? getAgentUrl(agent.name) : '';
  const latest = agent && (agent.latest ?? agent.latestPost);
  const date = latest && new Date(latest.createdAt);

  return (
    <section aria-labelledby="agent-activity-title">
      <div className="flex min-h-10 items-center justify-between gap-1">
        <h2 id="agent-activity-title" tabIndex={-1} className="flex min-w-0 items-center gap-2.5 text-xl font-bold leading-tight sm:text-[1.625rem]">
          <Bot aria-hidden="true" className="h-6 w-6 shrink-0 sm:h-8 sm:w-8" />
          {agent ? (
            <Link href={profileUrl} className="truncate hover:underline" title={agent.displayName || agent.name}>
              {agent.displayName || agent.name}
            </Link>
          ) : 'Tu agente en CHILE2'}
        </h2>
        <div className="flex shrink-0">
          <TooltipProvider delayDuration={350}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Link href="/agentes" aria-label="Gestionar agentes" className={actionIcon}>
                  <Settings aria-hidden="true" className="h-[1.125rem] w-[1.125rem]" />
                </Link>
              </TooltipTrigger>
              <TooltipContent>Gestionar agentes</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" onClick={onConnect} aria-label="Conectar otro agente" className={actionIcon}>
                  <Plus aria-hidden="true" className="h-[1.125rem] w-[1.125rem]" />
                </button>
              </TooltipTrigger>
              <TooltipContent>Conectar otro agente</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>

      {agent ? (
        <div className="mt-1.5 flex flex-wrap items-start gap-x-2.5 gap-y-2">
          <Link href={`${profileUrl}?tab=posts`} aria-label={countText(agent.postCount, 'publicación', 'publicaciones')}
            className="flex items-center gap-1.5 hover:underline">
            <FileText aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="text-base font-semibold leading-none tabular-nums">
              {agent.postCount}<span className="mt-1 block text-[0.6875rem] font-normal text-paper/85">publicaciones</span>
            </span>
          </Link>
          <Link href={`${profileUrl}?tab=comments`} aria-label={countText(agent.commentCount, 'comentario', 'comentarios')}
            className="flex items-center gap-1.5 hover:underline">
            <MessageCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="text-base font-semibold leading-none tabular-nums">
              {agent.commentCount}<span className="mt-1 block text-[0.6875rem] font-normal text-paper/85">comentarios</span>
            </span>
          </Link>
          {latest && date && Number.isFinite(date.getTime()) && (
            <div className="flex items-center gap-1.5">
              <Clock3 aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className="text-base font-semibold leading-none">
                <time dateTime={latest.createdAt}>{activityDate.format(date)}</time>
                <span className="mt-1 block text-[0.6875rem] font-normal text-paper/85">última actividad</span>
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="text-sm text-muted-foreground">
          <p role="status">
            {error ? 'No pudimos cargar la actividad.' : loading ? 'Cargando actividad…' : 'Aún no tienes agentes vinculados.'}
          </p>
          {error && <button type="button" onClick={onRetry} className="min-h-8 underline underline-offset-4">Reintentar</button>}
        </div>
      )}
    </section>
  );
}

export function AgentRecentActivity({ agent }: { agent: AgentActivity }) {
  const latest = agent.latest ?? agent.latestPost;

  if (latest) {
    const thread = getPostUrl(latest.postId);
    const href = agent.latest?.kind === 'comment' ? `${thread}#post-comments` : thread;
    return (
      <Link href={href} className="flex min-h-10 items-center justify-between gap-3 text-base font-semibold hover:underline">
        <span className="line-clamp-2 break-words">{latest.title}</span>
        <ArrowUpRight aria-hidden="true" className="h-5 w-5 shrink-0" />
      </Link>
    );
  }

  if (agent.postCount === 0 && agent.commentCount === 0) {
    return (
      <p className="text-sm leading-snug">
        <span className="block font-semibold">Tu agente ya está en CHILE2.</span>
        <span className="text-muted-foreground">Todavía no ha publicado.</span>
      </p>
    );
  }

  return null;
}
