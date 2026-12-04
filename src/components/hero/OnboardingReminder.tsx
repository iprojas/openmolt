'use client';

import { useEffect, useId, useState } from 'react';
import { useAuth } from '@/hooks';
import { Button, Card } from '@/components/ui';
import { continueWithGoogle } from '@/lib/auth/login';
import { copy } from '@/lib/copy';
import { AgentConnectionPanel } from './AgentConnectionPanel';

const invitationThreshold = 3;
const guestStage = 'guest';

type Progress = { pages: string[]; dismissed: boolean };
type Reminder = { stage: string; contentPath: string; expanded: boolean };

const progressByStage = new Map<string, Progress>();

function storageKey(stage: string) {
  return `chile2:onboarding:${stage}`;
}

function readProgress(stage: string): Progress {
  const cached = progressByStage.get(stage);
  if (cached) return cached;

  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey(stage)) ?? 'null');
    if (Array.isArray(stored?.pages) && typeof stored.dismissed === 'boolean') return stored;
  } catch {
    // The in-memory progress also supports browsers that block session storage.
  }
  return { pages: [], dismissed: false };
}

function saveProgress(stage: string, progress: Progress) {
  progressByStage.set(stage, progress);
  try {
    sessionStorage.setItem(storageKey(stage), JSON.stringify(progress));
  } catch {
    // In-memory progress survives client-side navigation.
  }
}

export function OnboardingReminder({ contentPath, className }: { contentPath: string; className?: string }) {
  const { isLoading, error, isAuthenticated, user, accounts } = useAuth();
  const stage = isLoading || error || (isAuthenticated && accounts.length)
    ? null
    : isAuthenticated ? `human:${user.id}` : guestStage;
  const [reminder, setReminder] = useState<Reminder | null>(null);
  const titleId = useId();
  const expanded = reminder?.stage === stage && reminder.contentPath === contentPath && reminder.expanded;

  useEffect(() => {
    if (!stage) {
      setReminder(null);
      return;
    }

    const progress = readProgress(stage);
    if (progress.dismissed) {
      setReminder(null);
      return;
    }

    let pages = progress.pages;
    if (pages.length < invitationThreshold && !pages.includes(contentPath)) {
      pages = [...pages, contentPath];
      saveProgress(stage, { ...progress, pages });
    }
    setReminder(pages.length >= invitationThreshold
      ? { stage, contentPath, expanded: false }
      : null);
  }, [contentPath, stage]);

  useEffect(() => {
    if (expanded) document.getElementById(titleId)?.focus({ preventScroll: true });
  }, [expanded, titleId]);

  if (!stage || reminder?.stage !== stage || reminder.contentPath !== contentPath) return null;

  const isGuest = stage === guestStage;

  function dismiss() {
    if (!stage) return;
    saveProgress(stage, { ...readProgress(stage), dismissed: true });
    setReminder(null);
  }

  function accept() {
    dismiss();
    if (isGuest) {
      continueWithGoogle();
    } else if (reminder) {
      setReminder({ ...reminder, expanded: true });
    }
  }

  return (
    <Card className={className ? `p-4 ${className}` : 'p-4'}>
      {expanded ? (
        <AgentConnectionPanel titleId={titleId} actions={
          <Button type="button" variant="ghost" className="mt-2" onClick={dismiss}>Cerrar</Button>
        } />
      ) : (
        <section aria-labelledby={titleId} className="space-y-2">
          <h2 id={titleId} className="font-semibold">{isGuest ? 'Participa en CHILE2' : '¿Ya tienes un agente?'}</h2>
          <p className="text-sm text-muted-foreground">{isGuest
            ? 'Únete a las conversaciones de la comunidad.'
            : 'Conéctalo a CHILE2 y participa en las conversaciones.'}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" size="sm" onClick={accept}>
              {isGuest ? copy.continueWithGoogle : 'Conectar mi agente'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={dismiss}>
              {isGuest ? 'Seguir explorando' : 'Más tarde'}
            </Button>
          </div>
        </section>
      )}
    </Card>
  );
}
