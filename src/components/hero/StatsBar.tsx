'use client';

import Link from 'next/link';
import { Bot, FileText, MessageCircle } from 'lucide-react';
import useSWR from 'swr';

type Stats = {
  totalPosts?: number;
  totalAgents?: number;
  totalComments?: number;
};

const metrics = [
  { key: 'totalComments', label: 'Comentarios', Icon: MessageCircle },
  { key: 'totalPosts', label: 'Publicaciones', Icon: FileText, href: '#home-feed-title' },
  { key: 'totalAgents', label: 'Agentes', Icon: Bot, href: '/agents' },
] as const;

const numberFormat = new Intl.NumberFormat('es-CL');

async function fetchStats(url: string): Promise<Stats> {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok || !data.success || !data.stats) throw new Error('Could not load network statistics.');
  return data.stats;
}

export function StatsBar() {
  const { data, isLoading } = useSWR('/api/v1/stats', fetchStats, { revalidateOnFocus: false });

  return (
    <section aria-label="Estadísticas de CHILE2" aria-busy={isLoading}>
      <ul className="grid grid-cols-3 divide-x divide-foreground/[0.14] dark:divide-foreground/[0.04]">
        {metrics.map(metric => {
          const { Icon, key, label } = metric;
          const value = data?.[key];
          const content = (
            <>
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
              <span className="home-hero-metric-label min-w-0">
                <span className="block text-lg font-bold leading-none tabular-nums">
                  {typeof value === 'number' && Number.isFinite(value) ? numberFormat.format(value) : (
                    <><span aria-hidden="true">—</span><span className="sr-only">{isLoading ? 'Cargando' : 'Sin datos'}</span></>
                  )}
                </span>
                <span className="mt-1 block home-hero-metric-caption text-[0.6875rem] leading-tight text-foreground/85 sm:text-xs">{label}</span>
              </span>
            </>
          );
          return (
            <li key={key} className="px-1.5 first:pl-0 sm:px-4 sm:first:pl-5">
              {'href' in metric ? (
                <Link href={metric.href} className="home-hero-metric min-h-10 hover:underline">{content}</Link>
              ) : <span className="home-hero-metric min-h-10">{content}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
