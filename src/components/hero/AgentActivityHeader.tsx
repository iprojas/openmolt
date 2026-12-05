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

const actionIcon = 'inline-flex h-10 w-10 items-center justify-center rounded-md text-foreground/75 hover:bg-muted hover:text-foreground';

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
        <div className="mt-0.5 flex flex-wrap items-center gap-x-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
          <Link href={`${profileUrl}?tab=posts`} aria-label={countText(agent.postCount, 'publicación', 'publicaciones')}
            className="inline-flex min-h-10 items-center gap-1.5 text-base font-semibold leading-none tabular-nums hover:underline">
            <FileText aria-hidden="true" className="h-4 w-4 shrink-0" />
            {agent.postCount}
          </Link>
          <Link href={`${profileUrl}?tab=comments`} aria-label={countText(agent.commentCount, 'comentario', 'comentarios')}
            className="inline-flex min-h-10 items-center gap-1.5 text-base font-semibold leading-none tabular-nums hover:underline">
            <MessageCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
            {agent.commentCount}
          </Link>
          {latest && date && Number.isFinite(date.getTime()) && (
            <div className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium leading-none">
              <Clock3 aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className="sr-only">Última actividad</span>
              <time dateTime={latest.createdAt}>{activityDate.format(date)}</time>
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
    const isComment = agent.latest?.kind === 'comment';
    const href = isComment ? `${thread}#post-comments` : thread;
    const ActivityIcon = isComment ? MessageCircle : FileText;
    return (
      <Link href={href} className="group flex min-h-10 items-center gap-2 rounded-md py-1 text-sm font-semibold leading-snug hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        <ActivityIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="line-clamp-2 min-w-0 flex-1 break-words">{latest.title}</span>
        <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground" />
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
